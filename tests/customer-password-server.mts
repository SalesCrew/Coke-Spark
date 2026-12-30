// Only real customer routes with disposable synthetic PostgreSQL and auth replacement.
import { createRequire } from "node:module";
import { createSMDurcharbeitFixture } from "../backend/tests/SMDurcharbeit-fixture.ts";
import { installCustomerAccessRoutes } from "../backend/tests/customer-access-fixture.ts";
const require = createRequire(new URL("../backend/package.json", import.meta.url));
const express = require("express"), cors = require("cors"), request = require("supertest");
const f = await createSMDurcharbeitFixture();
const auth = await installCustomerAccessRoutes(f.app, f);
const app = express(); app.use(cors({ origin: "http://127.0.0.1:3037" })); app.use(express.json());
const actor = { id: f.admin, role: "admin", email: "admin@preview.test", firstName: "Synthetic", lastName: "Admin" };
const login = { user: actor, session: { accessToken: "synthetic-admin", refreshToken: "synthetic-refresh", expiresAt: null } };
for (const [firstName, lastName] of [["Anna", "Musterfrau"], ["Ben", "Beispiel"]]) await request(f.app).post("/admin/kunden-users").auth("synthetic-admin", { type: "bearer" }).send({ firstName, lastName, email: firstName.toLowerCase() + "@preview.test", permissions: { gm_dashboard: ["read"], sm_dashboard: ["read"] } }).expect(201);
app.get("/__synthetic/identity", (_req: unknown, res: any) => res.json({ synthetic: true, login }));
app.get("/__synthetic/state", async (_req: unknown, res: any) => res.json({ synthetic: true, passwordUpdates: auth.passwordUpdates,
  users: await f.database.select().from(f.schema.users), access: await f.database.select().from(f.schema.kundeUsers) }));
app.post("/__synthetic/fail-password-update", (_req: unknown, res: any) => { auth.failNextPasswordUpdate(); res.json({ synthetic: true }); });
app.post("/telemetry/events", (_req: unknown, res: any) => res.sendStatus(204));
app.get("/auth/me", (_req: unknown, res: any) => res.json({ user: actor }));
app.use(f.app);
app.listen(4037, "127.0.0.1", () => console.log("Synthetic customer credentials API on4037; no production configuration."));
