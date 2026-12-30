// Preview-only server. Real GM routes on a disposable PGlite DB; no app entry point.
import { createRequire } from "node:module";
import { randomUUID, createHash } from "node:crypto";
import { createDayStartFixture } from "../backend/tests/gm-day-start-fixture.ts";
const require = createRequire(new URL("../backend/package.json", import.meta.url));
const express = require("express"), cors = require("cors"), request = require("supertest"), { eq, and } = require("drizzle-orm");
const f = await createDayStartFixture(); f.setNow(new Date().toISOString());
const admin = (method: "get" | "post", path: string) => request(f.visitApp)[method](path).auth("synthetic-gm-admin", { type: "bearer" });
const module = (await admin("post", "/admin/modules/main").send({ name: "Synthetische Kontrolle", questions: [{ type: "numeric", text: "Wie viele Displays sind vorhanden?", required: false, config: { min: 0, max: 99 }, rules: [], scoring: {} }] }).expect(201)).body.module;
const form = (await admin("post", "/admin/fragebogen/main").send({ name: "Synthetischer Standardfragebogen", status: "active", moduleIds: [module.id] }).expect(201)).body.fragebogen;
const campaign = randomUUID();
await f.database.insert(f.schema.campaigns).values({ id: campaign, name: "Synthetische Kampagne", section: "standard", status: "active", scheduleType: "always", currentFragebogenId: form.id });
await f.database.insert(f.schema.campaignMarketAssignments).values({ campaignId: campaign, marketId: f.ids.market, gmUserId: f.ids.gm });
const historical = (await request(f.visitApp).post("/gm/visit-sessions").auth("synthetic-gm", { type: "bearer" }).send({ marketId: f.ids.market, campaignIds: [campaign], clientSessionToken: "synthetic-history" }).expect(201)).body;
await request(f.visitApp).patch(`/gm/visit-sessions/${historical.session.id}/answers`).auth("synthetic-gm", { type: "bearer" }).send({ visitQuestionId: historical.sections[0].questions[0].id, answer: 2, comment: "Originale Testantwort" }).expect(200);
const historicalAnswer = (await f.database.select().from(f.schema.visitAnswers))[0]!;
await f.database.insert(f.schema.visitAnswerPhotos).values({ visitAnswerId: historicalAnswer.id, storageBucket: "synthetic", storagePath: "preserved/original.jpg" });
await f.database.update(f.schema.visitSessions).set({ status: "submitted", submittedAt: new Date() }).where(eq(f.schema.visitSessions.id, historical.session.id));
const login = { user: { id: f.ids.gm, role: "gm", email: "gm@preview.test", firstName: "Synthetic", lastName: "GM" }, session: { accessToken: "synthetic-gm", refreshToken: "synthetic-refresh", expiresAt: null } };
const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Vienna", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
let startCalls = 0;
const app = express(); app.use(cors({ origin: "http://127.0.0.1:3037" })); app.use(express.json());
app.use((req: any, _res: any, next: () => void) => { f.setNow(new Date().toISOString()); if (req.method === "POST" && req.path === "/day-session/start") startCalls++; next(); });
app.post("/auth/login", (_req: any, res: any) => res.json(login));
app.get("/auth/me", (_req: any, res: any) => res.json({ user: login.user }));
app.get("/employee-agreement/current", (_req: any, res: any) => res.json({ accepted: true, agreement: { key: "synthetic", version: "1", title: "Synthetic", hash: "synthetic", effectiveDate: today, sections: [] }, acceptance: { acceptedAt: new Date().toISOString(), version: "1", hash: "synthetic" } }));
app.get("/__synthetic/identity", (_req: any, res: any) => res.json({ synthetic: true, login, campaign, marketId: f.ids.market, historicalSessionId: historical.session.id,
  visitUrl: `/gm/marktbesuch?chain=Billa&address=Testgasse%201&marketId=${f.ids.market}&campaignIds=${campaign}` }));
app.get("/__synthetic/state", async (_req: any, res: any) => {
  const answers = await f.database.select().from(f.schema.visitAnswers), photos = await f.database.select().from(f.schema.visitAnswerPhotos);
  const original = { answer: answers.find(row => row.id === historicalAnswer.id), photos: photos.filter(row => row.visitAnswerId === historicalAnswer.id) };
  res.json({ synthetic: true, startCalls, days: await f.current(), answers, failures: f.failures,
    historyDigest: createHash("sha256").update(JSON.stringify(original)).digest("hex") });
});
app.post("/__synthetic/reset", async (_req: any, res: any) => {
  // Only this disposable preview DB is reachable. Historical test answers/photos stay intact.
  await f.database.delete(f.schema.gmDaySessions).where(and(eq(f.schema.gmDaySessions.gmUserId, f.ids.gm), eq(f.schema.gmDaySessions.workDate, today)));
  startCalls = 0; res.json({ synthetic: true });
});
app.use(f.app);
app.use("/markets", (req: any, res: any, next: () => void) => req.path.startsWith("/gm/visit-sessions") ? f.visitApp(req, res, next) : next());
app.get("/gm/dashboard/critical", async (_req: any, res: any) => {
  const daySession = (await request(f.app).get("/day-session/current").auth("synthetic-gm", { type: "bearer" }).expect(200)).body;
  res.json({ serverTime: new Date().toISOString(), daySession, activeVisit: null, activeTimeTrackingDrafts: [], redPeriod: null });
});
for (const path of ["/gm/briefings", "/gm/action-briefings"]) app.get(path, (_req: any, res: any) => res.json({ items: [], unreadCount: 0 }));
app.get("/time-tracking/photo-tags", (_req: any, res: any) => res.json({ tags: [] }));
app.get("/gm/settings/text-scale", (_req: any, res: any) => res.json({ scale: 1 }));
for (const path of ["/markets/gm", "/markets/gm/assigned-active", "/markets/gm/flex-start-markets"]) app.get(path, (_req: any, res: any) => res.json({ markets: [] }));
app.get("/markets/gm/stats", (_req: any, res: any) => res.json({ visited: 0, total: 0 }));
app.get("/markets/gm/kpi-summary", (_req: any, res: any) => res.json({ ippAllTimeAvg: 90, ippSampleCount: 5, bonusCumulativeEur: 100, lastComputedAt: new Date().toISOString() }));
app.get("/markets/gm/bonus-summary", (_req: any, res: any) => res.json({ hasActiveWave: false, goals: [] }));
app.get("/markets/gm/kuehler-mhd-progress", (_req: any, res: any) => res.json({ kuehler: { current: 0, total: 0, percent: 0, markets: [] }, mhd: { current: 0, total: 0, percent: 0, markets: [] }, durcharbeit: { current: 0, total: 0, percent: 0, markets: [] } }));
const period = { id: "synthetic-red", label: "RED Vorschau", start: today.slice(0, 7) + "-01", end: today.slice(0, 7) + "-30", year: Number(today.slice(0, 4)), isCurrent: true, status: "active", periodIndex: 1, daysUntilEnd: 7 };
app.get("/red-month/current", (_req: any, res: any) => res.json({ current: period, config: { anchorStart: today.slice(0, 4) + "-01-01", cycleWeeks: [4, 4, 5], timezone: "Europe/Vienna" } }));
app.get("/admin/kurti/layout", (_req: any, res: any) => res.json({ layout: null }));
app.get("/time-tracking/entries/draft/active", (_req: any, res: any) => res.json({ entries: [] }));
app.post("/telemetry/events", (_req: any, res: any) => res.sendStatus(204));
app.listen(4037, "127.0.0.1", () => console.log("Synthetic GM day-start and visit API on 4037; disposable PGlite only."));
