// Passwort vergessen, end to end and synthetic only. Needs password-recovery-server.mts on 4037 and this app on 3037.
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";

const { chromium } = createRequire(process.env.PLAYWRIGHT_PACKAGE ?? `${process.env.HOME}/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/package.json`)("playwright");
const front = "http://127.0.0.1:3037", api = "http://127.0.0.1:4037";
const output = resolve(process.env.PASSWORD_RECOVERY_OUTPUT ?? "outputs/password-recovery-synthetic");
mkdirSync(output, { recursive: true });
const post = (path, body = {}) => fetch(`${api}/__synthetic/${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
const state = async () => (await fetch(`${api}/__synthetic/state`)).json();
assert.equal((await state()).synthetic, true);

const browser = await chromium.launch(), external = [], pageErrors = [];
async function device(viewport = { width: 1280, height: 800 }) {
  const context = await browser.newContext({ viewport });
  await context.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if ([front, api].includes(url.origin) || ["blob:", "data:"].includes(url.protocol)) return route.continue();
    external.push(url.origin); return route.abort();
  });
  const page = await context.newPage(); page.setDefaultTimeout(15_000);
  page.on("pageerror", (error) => pageErrors.push(`${new URL(page.url()).pathname}: ${error.message}`));
  return { context, page };
}
async function requestLink(page, email) {
  await page.goto(`${front}/auth/passwort-vergessen`);
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: /Link senden/ }).click();
}
const sentNote = "Wenn es zu dieser Adresse ein Konto gibt, ist der Link unterwegs. Schau auch im Spam-Ordner nach.";
async function save(page, password, confirmation = password) {
  await page.getByLabel("Neues Passwort", { exact: true }).fill(password);
  await page.getByLabel("Passwort bestätigen", { exact: true }).fill(confirmation);
  await page.getByRole("button", { name: "Passwort speichern" }).click();
}
const form = (page) => page.getByRole("button", { name: "Passwort speichern" });
const done = (page) => page.getByText("Passwort wurde geändert. Du kannst dich jetzt einloggen.").waitFor();
const expired = (page) => page.getByText("Dieser Link ist abgelaufen oder wurde schon verwendet. Fordere einfach einen neuen an.").waitFor();
const alert = (page) => page.locator(".cs-help[role=alert]").innerText();
async function login(page, email, password) {
  await page.locator("#cs-email").fill(email); await page.locator("#cs-pass").fill(password);
  await page.getByRole("button", { name: /Sign in/ }).click();
}
async function freshLink(email, kind = "link") {
  await post("reset");
  const { context, page } = await device(); await requestLink(page, email); await page.getByText(sentNote).waitFor(); await context.close();
  return (await state()).outbox[0][kind];
}
const passed = [];
async function check(name, run) { await run(); passed.push(name); console.log(`ok ${name}`); }

try {
  await post("reset", { passwords: true });
  const landings = { gm: "/gm", sm: "/sm", admin: "/admin", sm_admin: "/admin/sm/dashboard", kunde: "/datenschutz/admin" };
  for (const [role, landing] of Object.entries(landings)) {
    await check(`${role}: request, new password on another device, old password dead, login lands on ${landing}`, async () => {
      const email = `${role}@example.test`, password = `Neues-Passwort-${role}`;
      const first = await device(); await first.page.goto(front);
      await first.page.locator("#cs-email").fill(email);
      if (role === "gm") await first.page.screenshot({ path: `${output}/1-login.png` });
      await first.page.getByRole("button", { name: "Passwort vergessen?" }).click();
      await first.page.waitForURL("**/auth/passwort-vergessen**");
      assert.equal(await first.page.getByLabel("Email").inputValue(), email);
      await first.page.getByRole("button", { name: /Link senden/ }).click(); await first.page.getByText(sentNote).waitFor();
      if (role === "gm") await first.page.screenshot({ path: `${output}/2-link-angefordert.png` });
      const mail = (await state()).outbox.at(-1); assert.equal(mail.to, email);

      const { page, context } = await device(role === "sm" ? { width: 390, height: 844 } : undefined);
      await page.goto(mail.link); await form(page).waitFor();
      assert.equal(page.url(), `${front}/auth/reset-password`, "token leaves the address bar");
      if (role === "gm") await page.screenshot({ path: `${output}/3-neues-passwort.png` });
      if (role === "sm") await page.screenshot({ path: `${output}/3-neues-passwort-handy.png` });
      await save(page, password); await done(page);
      if (role === "gm") await page.screenshot({ path: `${output}/4-gespeichert.png` });
      assert.deepEqual(await page.evaluate(() => [Object.keys(localStorage).filter((key) => key.startsWith("sb-")), document.cookie]), [[], ""], "no recovery session is stored");
      await page.getByRole("button", { name: "Zum Login", exact: true }).click(); await page.waitForURL(`${front}/`);
      await login(page, email, "Altes-Passwort-1"); await page.getByText("Invalid credentials.").waitFor();
      await login(page, email, password); await page.waitForURL((url) => url.pathname === landing);
      await first.context.close(); await context.close();
    });
  }

  await check("opening the link does not use it up, saving does", async () => {
    const link = await freshLink("gm@example.test");
    for (let scan = 0; scan < 3; scan += 1) { const { page, context } = await device(); await page.goto(link); await form(page).waitFor(); await context.close(); }
    assert.equal((await state()).calls.filter((call) => call.endsWith("/verify")).length, 0);
    const { page, context } = await device(); await page.goto(link); await save(page, "Einmal-Passwort-1"); await done(page);
    await page.goto(link); await save(page, "Zweites-Passwort-2"); await expired(page);
    await page.screenshot({ path: `${output}/5-link-verbraucht.png` });
    await page.getByRole("button", { name: "Neuen Link anfordern" }).click(); await page.waitForURL("**/auth/passwort-vergessen"); await context.close();
  });
  await check("expired link", async () => {
    const link = await freshLink("sm@example.test"); await post("expire-links");
    const { page, context } = await device(); await page.goto(link); await save(page, "Neues-Passwort-9"); await expired(page); await context.close();
  });
  await check("typing mistakes and the old password keep the link usable", async () => {
    const link = await freshLink("admin@example.test"), { page, context } = await device(); await page.goto(link);
    await save(page, "kurz"); assert.match(await alert(page), /mindestens 8/);
    await save(page, "Passwort-A-1", "Passwort-B-1"); assert.match(await alert(page), /stimmen nicht überein/);
    await save(page, "Neues-Passwort-admin"); await page.getByText("Das neue Passwort muss sich vom bisherigen unterscheiden.").waitFor();
    await save(page, "Ganz-Anderes-1"); await done(page); await context.close();
  });
  await check("a failed sign-out after saving is not reported as a failed save", async () => {
    const link = await freshLink("admin@example.test"), { page, context } = await device(); await post("reset", { mode: "logout-down" });
    await page.goto(link); await save(page, "Ganz-Anderes-2"); await done(page); await context.close();
  });
  await check("offline while saving keeps the form and the link", async () => {
    const link = await freshLink("admin@example.test"), { page, context } = await device(); await page.goto(link); await form(page).waitFor();
    await context.setOffline(true); await save(page, "Ganz-Anderes-3"); await page.getByText("Keine Verbindung.", { exact: false }).waitFor();
    await context.setOffline(false); await save(page, "Ganz-Anderes-3"); await done(page); await context.close();
  });
  await check("deactivated account", async () => {
    const link = await freshLink("gm_deaktiviert@example.test"), { page, context } = await device(); await page.goto(link);
    await save(page, "Neues-Passwort-9"); await page.getByText("Dieses Konto ist deaktiviert.", { exact: false }).waitFor(); await context.close();
  });
  await check("links from the current default template work, also via the start page", async () => {
    for (const viaStart of [false, true]) {
      let link = await freshLink("kunde@example.test", "defaultLink");
      if (viaStart) link = link.replace(encodeURIComponent(`${front}/auth/reset-password`), encodeURIComponent(`${front}/`));
      const { page, context } = await device(); await page.goto(link); await page.waitForURL(`${front}/auth/reset-password`); await form(page).waitFor();
      await save(page, `Standard-Link-${viaStart}`); await done(page);
      await page.goto(link); await page.waitForURL(`${front}/auth/reset-password`); await expired(page); await context.close();
    }
  });
  await check("older ?code= link in the browser that requested it", async () => {
    const link = await freshLink("sm_admin@example.test", "codeLink"), { page, context } = await device();
    await context.addCookies([{ name: "sb-127-auth-token-code-verifier", value: encodeURIComponent('"synthetic-verifier/PASSWORD_RECOVERY"'), url: front }]);
    await page.goto(link); await form(page).waitFor(); assert.equal(page.url(), `${front}/auth/reset-password`);
    await save(page, "Alter-Code-Link-1"); await done(page); await context.close();
  });
  await check("unknown address, repeated request and known address look the same", async () => {
    const texts = [];
    for (const email of ["gm@example.test", "gm@example.test", "niemand@example.test"]) {
      if (!texts.length) await post("reset");
      const { page, context } = await device(); await requestLink(page, email); await page.getByText(sentNote).waitFor();
      texts.push((await page.locator(".cs-form-card").innerText()).replace(/in \d+ s/, "in N s")); await context.close();
    }
    assert.equal(new Set(texts).size, 1); assert.equal((await state()).outbox.length, 1);
  });
  await check("delivery failure, too many requests and an invalid address are explained in German", async () => {
    for (const [mode, email, text] of [["smtp-down", "gm@example.test", /keine E-Mails verschickt/], ["rate-limit", "gm@example.test", /zu viele Links/], ["ok", "keine-adresse", /gültige E-Mail/]]) {
      await post("reset", { mode }); const { page, context } = await device(); await requestLink(page, email);
      await page.locator(".cs-help[role=alert]").waitFor(); assert.match(await alert(page), text); assert.equal(await page.getByText(sentNote).count(), 0);
      if (mode === "smtp-down") await page.screenshot({ path: `${output}/6-versandfehler.png` }); await context.close();
    }
  });
  await check("page without a link, and browser back never brings the token back", async () => {
    const link = await freshLink("gm@example.test"), { page, context } = await device();
    await page.goto(`${front}/auth/reset-password`); await page.getByText("Öffne den Link aus deiner E-Mail", { exact: false }).waitFor();
    await page.goto(link); await form(page).waitFor(); await page.getByRole("button", { name: "Zurück zum Login" }).click(); await page.waitForURL(`${front}/`);
    await page.goBack(); await page.waitForURL("**/auth/reset-password"); assert.ok(!page.url().includes("token")); await context.close();
  });
  assert.deepEqual(external, []); assert.deepEqual(pageErrors.filter((message) => message.startsWith("/auth/") || message.startsWith("/:")), []);
  console.log(`${passed.length} checks passed. Page errors on landing pages without synthetic data: ${pageErrors.length}`);
} catch (error) {
  console.error("FAILED after", passed.length, "checks", { external, pageErrors });
  for (const context of browser.contexts()) for (const page of context.pages()) console.error(page.url(), (await page.locator("body").innerText().catch(() => "")).slice(-600));
  throw error;
} finally { await browser.close(); }
