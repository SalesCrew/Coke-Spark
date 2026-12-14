// Synthetic API on 4037 for password-recovery-browser.mjs: the real /auth routes on a disposable PGlite database,
// plus a stand-in for Supabase Auth with its one-time links, pauses and error codes. No production configuration.
import { createRequire } from "node:module";
import { randomBytes, randomUUID } from "node:crypto";
import { supplementalFixture } from "../backend/tests/gm-supplemental-fixture.ts";
import { isolatedModule } from "../backend/tests/isolated-module.ts";
import * as schema from "../backend/src/lib/schema.ts";

const require = createRequire(new URL("../backend/package.json", import.meta.url));
const express = require("express"), cors = require("cors"), { createClient } = require("@supabase/supabase-js"), { eq } = require("drizzle-orm");
const front = "http://127.0.0.1:3037", api = "http://127.0.0.1:4037";

const { database } = await supplementalFixture();
type Account = { id: string; email: string; password: string; banned?: boolean; mailedAt?: number };
const accounts = new Map<string, Account>(), sessions = new Map<string, string>(), refreshTokens = new Map<string, string>();
const links = new Map<string, { accountId: string; expiresAt: number; verifier?: string }>();
let outbox: Array<{ to: string; link: string; defaultLink: string; codeLink: string }> = [], mode = "ok";
const calls: string[] = [];

for (const role of ["gm", "sm", "admin", "sm_admin", "kunde", "gm_deaktiviert"]) {
  const account = { id: randomUUID(), email: `${role}@example.test`, password: "Altes-Passwort-1", banned: role === "gm_deaktiviert" };
  accounts.set(account.id, account);
  await database.insert(schema.users).values({ id: randomUUID(), supabaseAuthId: account.id, role: (role === "gm_deaktiviert" ? "gm" : role) as "gm", email: account.email, firstName: "Synthetic", lastName: role, isActive: !account.banned });
}
const byEmail = (email: string) => [...accounts.values()].find((account) => account.email === String(email).toLowerCase());
const fail = (res: any, status: number, error_code: string, msg: string) => res.status(status).json({ code: status, error_code, msg });
const publicUser = (account: Account) => ({ id: account.id, aud: "authenticated", role: "authenticated", email: account.email, app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() });
function openSession(account: Account) {
  const exp = Math.floor(Date.now() / 1000) + 3600, part = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const access_token = [part({ alg: "HS256", typ: "JWT" }), part({ sub: account.id, exp, session_id: randomUUID() }), randomBytes(32).toString("base64url")].join("."), refresh_token = randomUUID();
  sessions.set(access_token, account.id); refreshTokens.set(refresh_token, account.id);
  return { access_token, refresh_token, token_type: "bearer", expires_in: 3600, expires_at: exp, user: publicUser(account) };
}
const sessionAccount = (req: any) => accounts.get(sessions.get(String(req.get("authorization") ?? "").replace(/^Bearer /, "")) ?? "");
/** Every link works once. */
function useLink(token: string) {
  const link = links.get(token); links.delete(token);
  return link && link.expiresAt > Date.now() ? link : null;
}

const auth = express.Router();
auth.use((req: any, _res: any, next: () => void) => { calls.push(`${req.method} ${req.path}`); next(); });
auth.post("/recover", (req: any, res: any) => {
  if (!/^\S+@\S+\.\S+$/.test(req.body.email)) return fail(res, 400, "validation_failed", "Unable to validate email address: invalid format");
  const account = byEmail(req.body.email);
  if (!account) return res.json({});
  if (mode === "smtp-down") return fail(res, 500, "unexpected_failure", "Error sending recovery email");
  if (mode === "rate-limit") return fail(res, 429, "over_email_send_rate_limit", "email rate limit exceeded");
  const wait = Math.ceil(((account.mailedAt ?? 0) + 60_000 - Date.now()) / 1000);
  if (wait > 0) return fail(res, 429, "over_email_send_rate_limit", `For security purposes, you can only request this after ${wait} seconds.`);
  account.mailedAt = Date.now();
  const token = randomBytes(28).toString("hex");
  links.set(token, { accountId: account.id, expiresAt: Date.now() + 3600_000 });
  const target = String(req.query.redirect_to ?? front);
  outbox.push({ to: account.email, link: `${front}/auth/reset-password?token_hash=${token}&type=recovery`,
    defaultLink: `${api}/auth/v1/verify?token=${token}&type=recovery&redirect_to=${encodeURIComponent(target)}`, codeLink: `${front}/auth/reset-password?code=${token}` });
  return res.json({});
});
auth.get("/verify", (req: any, res: any) => {
  const link = useLink(String(req.query.token)), target = String(req.query.redirect_to);
  if (!link) return res.redirect(303, `${target}#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired`);
  const session = openSession(accounts.get(link.accountId)!);
  return res.redirect(303, `${target}#access_token=${session.access_token}&expires_at=${session.expires_at}&expires_in=3600&refresh_token=${session.refresh_token}&token_type=bearer&type=recovery`);
});
auth.post("/verify", (req: any, res: any) => {
  const link = req.body.type === "recovery" ? useLink(req.body.token_hash) : null;
  if (!link) return fail(res, 403, "otp_expired", "Email link is invalid or has expired");
  const account = accounts.get(link.accountId)!;
  return account.banned ? fail(res, 403, "user_banned", "User is banned") : res.json(openSession(account));
});
auth.post("/token", (req: any, res: any) => {
  if (req.query.grant_type === "pkce") {
    const link = req.body.code_verifier === "synthetic-verifier" ? useLink(req.body.auth_code) : null;
    return link ? res.json(openSession(accounts.get(link.accountId)!)) : fail(res, 404, "flow_state_not_found", "invalid flow state, no valid flow state found");
  }
  if (req.query.grant_type === "refresh_token") {
    const account = accounts.get(refreshTokens.get(req.body.refresh_token) ?? "");
    return account ? res.json(openSession(account)) : fail(res, 400, "refresh_token_not_found", "Invalid Refresh Token");
  }
  const account = byEmail(req.body.email);
  return account && !account.banned && account.password === req.body.password ? res.json(openSession(account)) : fail(res, 400, "invalid_credentials", "Invalid login credentials");
});
auth.get("/user", (req: any, res: any) => { const account = sessionAccount(req); return account ? res.json(publicUser(account)) : fail(res, 403, "session_not_found", "Session not found"); });
auth.put("/user", (req: any, res: any) => {
  const account = sessionAccount(req);
  if (!account) return fail(res, 403, "session_not_found", "Session not found");
  if (req.body.password === account.password) return fail(res, 422, "same_password", "New password should be different from the old password.");
  account.password = req.body.password;
  return res.json(publicUser(account));
});
auth.post("/logout", (req: any, res: any) => {
  if (mode === "logout-down") return fail(res, 500, "unexpected_failure", "Logout failed");
  const id = sessionAccount(req)?.id;
  for (const store of [sessions, refreshTokens]) for (const [token, accountId] of store) if (accountId === id) store.delete(token);
  return res.sendStatus(204);
});

const supabaseAnon = createClient(api, "synthetic-anon", { auth: { persistSession: false, autoRefreshToken: false } });
const { authRouter } = await isolatedModule<typeof import("../backend/src/routes/auth.ts")>(new URL("../backend/src/routes/auth.ts", import.meta.url), {
  "../lib/db.js": { db: database }, "../lib/schema.js": schema, "../lib/supabase.js": { supabaseAnon, supabaseAdmin: supabaseAnon },
  "../lib/kunde-access.js": { getKundePermissionsForUser: async () => ({ gm_dashboard: ["read"] }) },
  "../lib/logger.js": { logAction() {}, markErrorAsLogged() {}, startActionTimer: () => 0, getRequestLogMeta: () => ({}), logger: {}, serializeError: String },
  "../middleware/auth.js": { requireAuth: () => async (req: any, res: any, next: () => void) => {
    const account = sessionAccount(req);
    const [user] = account ? await database.select().from(schema.users).where(eq(schema.users.supabaseAuthId, account.id)) : [];
    if (!user) return res.status(401).json({ error: "Invalid access token.", code: "auth_invalid_access_token" });
    req.authUser = { role: user.role, appUserId: user.id }; next();
  } },
});

const app = express();
app.use(cors({ origin: front })); app.use(express.json());
app.get("/__synthetic/state", (_req: any, res: any) => res.json({ synthetic: true, outbox, calls, openSessions: sessions.size }));
app.post("/__synthetic/reset", (req: any, res: any) => {
  mode = req.body.mode ?? "ok"; outbox = []; calls.length = 0;
  for (const account of accounts.values()) { account.mailedAt = undefined; if (req.body.passwords) account.password = "Altes-Passwort-1"; }
  res.json({ synthetic: true });
});
app.post("/__synthetic/expire-links", (_req: any, res: any) => { for (const link of links.values()) link.expiresAt = 0; res.json({ synthetic: true }); });
app.use("/auth/v1", auth);
app.use("/auth", authRouter);
app.use((_req: any, res: any) => res.status(404).json({ error: "Not part of this synthetic preview." }));
app.listen(4037, "127.0.0.1", () => console.log("Synthetic password recovery API on 4037; no production configuration."));
