import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';

// End-to-end check of the Tourimport campaign flow on the disposable 3037/4037 preview.
// Start backend/tests/SMDurcharbeit-import-preview.ts and a production build of this checkout without environment files first.
// The status marker is required before any login or write. Every person, market and tour row is synthetic.
const origin = 'http://127.0.0.1:3037', api = 'http://127.0.0.1:4037';
const status = async () => (await fetch(api + '/__synthetic/status')).json();
const fixture = await status();
assert.equal(fixture.kind, 'sm-da-campaign-import-disposable');
assert.equal(fixture.now, '2026-12-03T10:00:00Z', 'Start from a freshly started preview');
const require = createRequire(import.meta.url);
const XLSX = require('xlsx');
const { chromium, expect } = createRequire(process.env.PLAYWRIGHT_MODULE ?? process.env.HOME + '/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/package.json')('playwright/test');
const output = process.env.SCREENSHOT_DIR ?? tmpdir() + '/coke-sm-da-tourimport';
await mkdir(output, { recursive: true });

// Synthetic tour list with the quirks of real lists: decoy sheet first, missing names, numeric PLZ, TOP/Stiege suffixes,
// abbreviations, a closed market, a temporarily closed market, twins in the registry and an address that is not in it.
const header = ['Vertriebstyp', 'Firma/Betrieb', 'Straße', 'PLZ', 'Ort', 'Verplanung', 'Info'];
const tour = [header,
  ['SPAR Supermarkt', 'SPAR M Synthetikstadt, Probegasse', 'Probegasse 39', 1010, 'Wien', 'Synthober', ''],
  ['BILLA', '', 'TESTSTRASSE 1, TOP 3', 1010, 'WIEN', 'Probefeld Doris und Andreas', ''],
  ['BILLA PLUS', '', 'MUSTERWEG 4, STIEGE 2', '1030', 'WIEN', 'Probefeld Doris und Andreas', ''],
  ['BILLA', '', 'ZWILLINGSWEG 18A', 1220, 'WIEN', 'Synthober', 'Markt doppelt in Liste'],
  ['SPAR Supermarkt', 'SPAR SM Ruhedorf', 'Ruheplatz 4', 4111, 'Ruhedorf', 'Steinmaßl', 'Markt auf dauer geschlossen'],
  ['SPAR Supermarkt', 'SPAR SM Nummernhausen', 'Hauptplatz 9', 5020, 'Salzburg', 'Steinmassl', ''],
  ['EUROSPAR', '', 'Synthetikweg 7', 8010, 'Graz', 'Steinmaßl', ''],
  ['MPREIS', 'MPREIS Probeweg', 'Probeweg 12', 6020, 'Innsbruck', 'Synthober', ''],
  ['BILLA', '', 'BEISPIELGASSE 5', 1100, 'WIEN', 'Neumann', ''],
  ['ADEG', 'ADEG Dorfplatz', 'Dorfplatz 1', 3100, 'St. Pölten', 'Synthober', 'Markt geschlossen /ab 17.12. wieder besuchen'],
  ['BILLA', '', 'RINGSTR. 22', 2700, 'WIENER NEUSTADT', 'Neumann', ''],
  ['BILLA PLUS', '', 'NIRGENDWOSTR. 25', 9500, 'VILLACH', 'Steinmaßl', ''],
  ['BILLA PLUS', '', 'NIRGENDWOSTR. 25', 9500, 'VILLACH', 'Steinmaßl', 'zweite Zeile'],
  ['', '', '', '', '', '', ''],
];
const workbook = XLSX.utils.book_new();
XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([['FILIALE NR.', 'KETTE', 'PLZ', 'ORT', 'ADRESSE'], ['1', 'BILLA', '1010', 'Wien', 'Teststraße 1']]), 'REWE');
XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(tour), 'Gesamt');
XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([[...header.slice(0, 5), 'EM/EH', 'Info', '', 'Verplanung']]), 'Gesamt Reserve');
const tourFile = output + '/synthetische-tourliste.xlsx';
XLSX.writeFile(workbook, tourFile);

const browser = await chromium.launch({ headless: true });
const failures = [], outside = [];
const adminHeaders = { Authorization: 'Bearer synthetic-sm-admin' };
const get = async (path, token = 'synthetic-sm-admin') => { const r = await fetch(api + path, { headers: { Authorization: `Bearer ${token}` } }); assert.equal(r.status, 200, path); return r.json(); };
const send = async (method, path, body, token = 'synthetic-sm-admin') => fetch(api + path, { method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const setClock = async now => { const r = await fetch(api + '/__synthetic/clock', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ now }) }); assert.equal(r.status, 200); };
const root = '/admin/sm-smdurcharbeit-campaigns';
const owners = async (campaignId, month) => Object.fromEntries((await get(`${root}/${campaignId}/targets?month=${month}`)).targets.map(row => [row.market.id, row.smUserId]));
async function context(email, viewport, now) {
  const ctx = await browser.newContext({ viewport, locale: 'de-AT', timezoneId: 'Europe/Vienna' });
  await ctx.route('**/*', route => {
    const url = new URL(route.request().url());
    if ([origin, api].includes(url.origin) || ['data:', 'blob:'].includes(url.protocol)) return route.continue();
    outside.push(url.origin); return route.abort();
  });
  const session = await (await fetch(api + '/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: 'preview' }) })).json();
  await ctx.addInitScript(session => { if (location.origin !== 'http://127.0.0.1:3037') return; if (!localStorage.getItem('auth_active_v2')) localStorage.setItem('coke_spark_auth_v1', JSON.stringify(session)); }, session);
  await ctx.clock.setFixedTime(new Date(now));
  ctx.on('page', page => page.on('pageerror', error => failures.push(error.stack)));
  return ctx;
}
const choose = async (page, label, option, search) => {
  await page.getByRole('button', { name: label, exact: true }).click();
  const list = page.getByRole('listbox', { name: label });
  if (search) await list.getByRole('textbox').fill(search);
  await list.getByRole('option').filter({ hasText: option }).first().click();
};
const pickDay = async (page, label, day) => {
  await page.getByRole('button', { name: label, exact: true }).click();
  const dialog = page.getByRole('dialog', { name: `${label} auswählen` });
  for (let i = 0; i < 12 && !(await dialog.getByRole('button', { name: day }).count()); i++) await dialog.getByRole('button', { name: 'Nächster Monat' }).click();
  await dialog.getByRole('button', { name: day }).click();
};
const ids = fixture.markets, people = fixture.people;

try {
  // 1. The running campaign is shown in the new FB-style page exactly as before.
  const admin = await context('sm-admin@preview.test', { width: 1440, height: 1000 }, '2026-12-03T10:00:00Z');
  const page = await admin.newPage();
  await page.goto(origin + '/admin/sm/durcharbeit-verplanung');
  const list = page.getByRole('complementary', { name: 'Durcharbeit-Kampagnen' });
  await expect(list.getByRole('button', { name: /Durcharbeit Q4 2026 \(laufend\)/ })).toBeVisible({ timeout: 90000 });
  await expect(page.getByRole('switch', { name: /Kampagne/ })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Durcharbeit Q4 2026 (laufend)' })).toBeVisible();
  assert.equal(await page.getByRole('button', { name: 'Kampagne erstellen', exact: true }).count(), 0, 'The registry-based create flow is replaced by the import wizard');
  await page.screenshot({ path: output + '/01-laufende-kampagne.png', animations: 'disabled' });
  console.log('PASS: the running registry campaign is listed and selected in the new layout');

  // 2. Neue Kampagne: details.
  await page.getByRole('link', { name: 'Neue Kampagne' }).click();
  await page.waitForURL('**/admin/sm/durcharbeit-verplanung/neu');
  await page.getByRole('textbox', { name: 'Kampagnenname' }).fill('Synthetische Tour Q1 2027');
  await pickDay(page, 'Kampagnenbeginn', /01\. Jänner 2027/);
  await pickDay(page, 'Kampagnenende', /31\. März 2027/);
  await choose(page, 'Durcharbeit-Fragebogen', 'Synthetische Durcharbeit Q1');
  await page.screenshot({ path: output + '/02-details.png', animations: 'disabled' });
  await page.getByRole('button', { name: 'Weiter' }).click();

  // 3. Tourliste: the sheet with every required column is chosen automatically.
  await page.getByLabel('Tourliste auswählen').setInputFiles(tourFile);
  await expect(page.getByText('13 Zeilen erkannt.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Tabellenblatt', exact: true })).toContainText('Gesamt');
  await page.screenshot({ path: output + '/03-tourliste.png', animations: 'disabled' });
  await page.getByRole('button', { name: 'Weiter' }).click();

  // 4. Märkte: open rows, manual linking with propagation, closed markets skipped.
  const filters = page.getByRole('group', { name: 'Zeilen filtern' });
  await expect(filters.getByRole('button', { name: 'Offen (4)' })).toHaveAttribute('aria-pressed', 'true');
  await expect(filters.getByRole('button', { name: 'Ausgelassen (1)' })).toBeVisible();
  await page.screenshot({ path: output + '/04-maerkte-offen.png', animations: 'disabled', fullPage: true });
  await choose(page, 'Markt für Zeile 13 wählen', 'BILLA PLUS Villach Ersatzallee', 'Villach');
  await expect(page.getByRole('button', { name: 'Markt für Zeile 14 wählen' })).toHaveCount(0, { timeout: 5000 });
  await choose(page, 'Markt für Zeile 5 wählen', /^BILLA · ZWILLINGSWEG 18A(?! \(Filiale)/);
  await choose(page, 'Markt für Zeile 7 wählen', 'SPAR SM Nummernhausen');
  await expect(page.getByText('Alle Zeilen sind entschieden.')).toBeVisible();
  await filters.getByRole('button', { name: /^Alle/ }).click();
  await expect(page.getByText('Gilt für 2 gleiche Zeilen')).toBeVisible();
  await expect(page.getByText('Gleicher Markt wie Zeile 13')).toBeVisible();
  await expect(page.getByText('Markt auf Dauer geschlossen', { exact: true })).toBeVisible();
  await expect(filters.getByRole('button', { name: 'Doppelt (1)' })).toBeVisible();
  await page.screenshot({ path: output + '/05-maerkte-entschieden.png', animations: 'disabled', fullPage: true });
  console.log('PASS: one manual link fixes every identical row; closed markets are skipped but visible');
  await page.getByRole('button', { name: 'Weiter' }).click();

  // 5. SMs: surname matches are automatic, composite and unknown names are chosen once for all their rows.
  await expect(page.getByText('4 Einträge · 2 offen')).toBeVisible();
  await choose(page, 'SM für Probefeld Doris und Andreas', 'Doris Probefeld');
  await choose(page, 'SM für Neumann', 'Local SM');
  await expect(page.getByText('4 Einträge · 0 offen')).toBeVisible();
  await page.screenshot({ path: output + '/06-sms.png', animations: 'disabled', fullPage: true });
  console.log('PASS: SM names are fuzzy-matched; one choice applies to every row of a Verplanung');
  await page.getByRole('button', { name: 'Weiter' }).click();

  // 6. Übersicht, draft, preview and publication with explicit overlap confirmation.
  await page.getByRole('button', { name: 'Kampagne prüfen' }).click();
  await expect(page.getByText(/11 Märkte · Jänner 2027, Februar 2027, März 2027 · 33 Monatsziele/)).toBeVisible();
  const publish = page.getByRole('button', { name: 'Veröffentlichen' });
  await expect(publish).toBeDisabled();
  await page.getByRole('checkbox').check();
  await page.screenshot({ path: output + '/07-uebersicht.png', animations: 'disabled', fullPage: true });
  await publish.click();
  await page.waitForURL(/\/admin\/sm\/durcharbeit-verplanung\?campaign=/);
  const campaignId = new URL(page.url()).searchParams.get('campaign');
  await expect(page.getByRole('heading', { name: 'Synthetische Tour Q1 2027' })).toBeVisible({ timeout: 30000 });
  await expect(page.locator('main').getByText('Tourimport').first()).toBeVisible();
  await page.screenshot({ path: output + '/08-neue-kampagne.png', animations: 'disabled' });

  const campaigns = (await get(root)).campaigns;
  const created = campaigns.find(row => row.id === campaignId);
  assert.equal(created.rosterSource, 'import'); assert.equal(created.status, 'published');
  assert.equal(created.startDate, '2027-01-01'); assert.equal(created.endDate, '2027-03-31');
  const expected = {
    [ids['spar-probegasse']]: people.max, [ids['billa-teststrasse']]: people.doris, [ids['billaplus-musterweg']]: people.doris,
    [ids['billa-twin-1']]: people.max, [ids['spar-nummernhausen']]: people.eva, [ids['eurospar-graz']]: people.eva, [ids['mpreis-innsbruck']]: people.max,
    [ids['billa-beispielgasse']]: fixture.employee, [ids['adeg-dorfplatz']]: people.max, [ids['billa-ringstrasse']]: fixture.employee, [ids['billaplus-villach']]: people.eva,
  };
  for (const month of ['2027-01-01', '2027-02-01', '2027-03-01']) assert.deepEqual(await owners(campaignId, month), expected);
  let state = await status();
  assert.ok(state.historyUnchanged && state.registryUnchanged && state.legacyTargetsUnchanged, JSON.stringify(state));
  const legacyJanuary = await owners(fixture.legacyCampaignId, '2027-01-01');
  assert.equal(legacyJanuary[ids['billa-teststrasse']], fixture.employee, 'The running campaign still follows the registry, not the import');
  console.log('PASS: publication stores the imported SMs; registry, history and the running campaign are unchanged');

  // 7. The running campaign is still selectable and shows its December progress.
  await list.getByRole('button', { name: /Durcharbeit Q4 2026 \(laufend\)/ }).click();
  await expect(page.getByRole('heading', { name: 'Durcharbeit Q4 2026 (laufend)' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Monatsziele der Durcharbeit-Kampagne' })).toContainText('BILLA · TESTSTRASSE 1');
  await page.screenshot({ path: output + '/09-laufende-kampagne-danach.png', animations: 'disabled' });

  // 8. January: both campaigns run side by side. Doris sees her tour on the phone; the running campaign still accepts visits.
  await setClock('2027-01-12T09:00:00Z');
  const doris = (await get('/sm/smdurcharbeit/targets', 'synthetic-doris')).targets;
  assert.deepEqual(doris.map(row => row.market.id).sort(), [ids['billa-teststrasse'], ids['billaplus-musterweg']].sort());
  assert.ok(doris.every(row => row.campaignId === campaignId));
  const phone = await context('synthetic-doris@preview.test', { width: 390, height: 844 }, '2027-01-12T09:00:00Z');
  const sm = await phone.newPage();
  await sm.goto(origin + '/sm/durcharbeit');
  await expect(sm.getByText(/TESTSTRASSE 1/).first()).toBeVisible({ timeout: 90000 });
  await sm.screenshot({ path: output + '/10-sm-handy-januar.png', animations: 'disabled' });
  const employeeTargets = (await get('/sm/smdurcharbeit/targets', 'synthetic-sm')).targets;
  const legacyTarget = employeeTargets.find(row => row.campaignId === fixture.legacyCampaignId && row.market.id === ids['billa-teststrasse']);
  assert.ok(legacyTarget, 'The running campaign keeps its January target for its registry SM');
  const started = await send('POST', `/sm/smdurcharbeit/targets/${legacyTarget.id}/start`, { expectedRevision: legacyTarget.revision, followUp: false, mode: 'manual', clientSubmissionToken: crypto.randomUUID() }, 'synthetic-sm');
  assert.equal(started.status, 201, 'A visit can still be started in the running campaign');
  console.log('PASS: in January the imported tour and the running campaign work side by side');

  // 9. After the end date the imported campaign is inactive and hidden from SMs.
  await setClock('2027-04-05T09:00:00Z');
  assert.equal((await get('/sm/smdurcharbeit/targets', 'synthetic-doris')).targets.filter(row => row.campaignId === campaignId).length, 0);
  const late = await context('sm-admin@preview.test', { width: 1440, height: 1000 }, '2027-04-05T09:00:00Z');
  const after = await late.newPage();
  await after.goto(origin + '/admin/sm/durcharbeit-verplanung');
  const lateList = after.getByRole('complementary', { name: 'Durcharbeit-Kampagnen' });
  // Both campaigns have ended by April, so the list opens on "Inaktiv" by itself.
  const toggle = lateList.getByRole('button', { name: /^(Aktiv|Inaktiv)$/ });
  await expect(lateList.getByRole('button', { name: /Synthetische Tour Q1 2027/ })).toBeVisible({ timeout: 90000 });
  await expect(toggle).toHaveText('Inaktiv'); await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await expect(lateList.getByRole('button', { name: /Durcharbeit Q4 2026 \(laufend\)/ })).toBeVisible();
  await lateList.getByRole('button', { name: /Synthetische Tour Q1 2027/ }).click();
  await expect(after.getByRole('heading', { name: 'Synthetische Tour Q1 2027' })).toBeVisible();
  await expect(after.locator('main').getByText('Inaktiv', { exact: true }).first()).toBeVisible();
  await after.screenshot({ path: output + '/11-nach-enddatum-inaktiv.png', animations: 'disabled' });
  await toggle.click();
  await expect(lateList.getByText(/Keine aktiven Kampagnen/)).toBeVisible();
  console.log('PASS: after the end date the imported campaign is inactive');

  assert.deepEqual(failures, []);
  assert.deepEqual([...new Set(outside)], []);
  console.log(`PASS: no page errors and no requests outside 3037/4037 · screenshots in ${output}`);
} finally {
  await browser.close();
}
