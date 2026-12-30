// Actual GM UI on3037 → actual API routes on4037 → disposable synthetic DB.
const assert = require('node:assert/strict');
const { createRequire } = require('node:module');
const { mkdirSync, writeFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { chromium, webkit } = createRequire(process.env.HOME + '/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/package.json')('playwright');
for (const key of ['DATABASE_URL', 'SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY']) if (process.env[key]) throw Error('Production configuration forbidden');
const front = 'http://127.0.0.1:3037', api = 'http://127.0.0.1:4037';
const output = resolve(process.env.GM_DAY_START_OUTPUT || 'outputs/gm-day-start-synthetic'); mkdirSync(output, { recursive: true });
const state = async () => (await fetch(api + '/__synthetic/state')).json();
const until = async predicate => { for (let i = 0; i < 100; i++) { const value = await state(); if (predicate(value)) return value; await new Promise(r => setTimeout(r, 100)); } throw Error('Expected synthetic database state did not arrive'); };
(async () => {
  const info = await (await fetch(api + '/__synthetic/identity')).json(); assert.equal(info.synthetic, true);
  const results = [];
  for (const [engine, mode] of [[webkit, 'delayed'], [chromium, 'delayed'], [webkit, 'retry']]) {
    if (process.env.GM_DAY_START_CASE && `${engine.name()}-${mode}` !== process.env.GM_DAY_START_CASE) continue;
    await fetch(api + '/__synthetic/reset', { method: 'POST' });
    const original = await state();
    const browser = await engine.launch({ headless: true, ...(engine === chromium ? { args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] } : {}) });
    const page = await browser.newPage({ viewport: { width: 1024, height: 1366 }, hasTouch: true, ...(engine === webkit ? { isMobile: true } : {}) });
    page.setDefaultTimeout(25000);
    const errors = [], external = [], requests = [], failedResponses = [];
    let release, started;
    const pending = new Promise(r => { release = r; }), began = new Promise(r => { started = r; });
    let startCount = 0, connected = mode !== 'retry';
    try {
      page.on('pageerror', e => errors.push(e.message));
      page.on('response', r => { if (r.status() >= 400) failedResponses.push({ url: r.url(), status: r.status() }); });
      await page.context().addInitScript(login => localStorage.setItem('coke_spark_auth_v1', JSON.stringify(login)), info.login);
      await page.route('**/*', r => {
        const u = new URL(r.request().url());
        if ([front, api].includes(u.origin) || ['blob:', 'data:'].includes(u.protocol)) return r.continue();
        external.push(u.origin); return r.abort();
      });
      await page.route(api + '/day-session/start', async r => {
        startCount++; requests.push(JSON.parse(r.request().postData() || '{}')); started();
        if (!connected) return r.fulfill({ status: 503, json: { error: 'Synthetic connection interruption' } });
        if (startCount === 1) await pending;
        return r.continue();
      });
      await page.goto(front + '/gm', { waitUntil: 'domcontentloaded' });
      await page.getByRole('button', { name: 'START', exact: true }).first().click();
      await began;
      await page.getByText('KM-Stand eingeben', { exact: true }).waitFor();
      const kmInput = page.locator('input[inputmode="numeric"]').first();
      await kmInput.fill('24500');
      if (mode === 'retry') {
        await page.getByText(/Tagesstart ist lokal gesichert/).waitFor();
        connected = true;
        await page.evaluate(() => window.dispatchEvent(new Event('online')));
        release();
      } else {
        await page.waitForTimeout(700);
        assert.equal(startCount, 1, 'Click and automatic snapshot reconciliation share one pending POST');
        release();
      }
      await until(s => s.days.length === 1);
      await page.getByRole('button', { name: 'KM-Stand speichern', exact: true }).waitFor();
      assert.equal(await kmInput.inputValue(), '24500', 'Delayed synchronization preserves the typed KM value');
      await page.getByRole('button', { name: 'KM-Stand speichern', exact: true }).click();
      const saved = await until(s => s.days[0]?.startKm === 24500 && s.days[0]?.isStartKmCompleted);
      const id = saved.days[0].id, startedAt = saved.days[0].dayStartedAt;
      assert.equal(startedAt, new Date(requests[0].startedAt).toISOString());
      await page.getByRole('button', { name: 'STOP', exact: true }).waitFor();
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.getByRole('button', { name: 'STOP', exact: true }).waitFor();
      const restored = await state(); assert.equal(restored.days[0].id, id); assert.equal(restored.days[0].dayStartedAt, startedAt);
      assert.equal(restored.historyDigest, original.historyDigest); assert.deepEqual(restored.failures, []);
      await page.screenshot({ path: resolve(output, `${engine.name()}-${mode}-day-start.png`), fullPage: true });
      await page.goto(front + info.visitUrl, { waitUntil: 'domcontentloaded' });
      await page.waitForLoadState('networkidle');
      const question = page.getByText('Wie viele Displays sind vorhanden?', { exact: true }).first();
      // A fresh visit asks for timer mode before showing the questionnaire.
      const timer = page.getByRole('button', { name: 'Timer starten', exact: true });
      await Promise.race([question.waitFor(), timer.waitFor()]);
      if (await timer.isVisible()) await timer.click();
      await question.waitFor();
      const answer = page.getByPlaceholder('0', { exact: true });
      const expected = mode === 'retry' ? 9 : engine === chromium ? 8 : 7;
      await answer.fill(String(expected));
      await until(s => s.answers.some(a => a.visitSessionId !== info.historicalSessionId && Number(a.valueNumber) === expected));
      await page.screenshot({ path: resolve(output, `${engine.name()}-${mode}-questionnaire.png`), fullPage: true });
      const after = await state(); assert.equal(after.historyDigest, original.historyDigest);
      assert.deepEqual(errors, []); assert.deepEqual(external, []);
      results.push({ engine: engine.name(), mode, startCount, dayId: id, preservedHistory: true, pageErrors: errors });
      console.log(JSON.stringify(results.at(-1)));
    } catch (error) {
      await page.screenshot({ path: resolve(output, `${engine.name()}-${mode}-failure.png`), fullPage: true }).catch(() => {});
      console.error(JSON.stringify({ errors, external, startCount, failedResponses, body: (await page.locator('body').innerText()).slice(-3500) }));
      throw error;
    } finally { release(); await browser.close(); }
  }
  writeFileSync(resolve(output, 'results.json'), JSON.stringify(results, null, 2));
})().catch(error => { console.error(error); process.exitCode = 1; });
