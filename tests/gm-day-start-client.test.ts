import assert from "node:assert/strict";
import test from "node:test";

const storage = () => {
  const values = new Map<string, string>();
  return { get length() { return values.size; }, key: (i: number) => [...values.keys()][i] ?? null,
    getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value); },
    removeItem: (key: string) => { values.delete(key); }, clear: () => values.clear() };
};
const deferred = <T,>() => { let resolve!: (value: T) => void; let reject!: (error: Error) => void;
  const promise = new Promise<T>((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };
const settle = async () => { for (let i = 0; i < 20; i++) await new Promise<void>(done => setImmediate(done)); };

test("GM day start client: one pending request per owner and start, with recoverable errors", { timeout: 10_000 }, async t => {
  assert.equal(process.env.DATABASE_URL, undefined); assert.equal(process.env.SUPABASE_SERVICE_ROLE_KEY, undefined);
  const previous = { window: globalThis.window, fetch: globalThis.fetch, url: process.env.NEXT_PUBLIC_BACKEND_URL };
  const fakeWindow = Object.assign(new EventTarget(), { localStorage: storage(), sessionStorage: storage(), location: { pathname: "/gm" } });
  Object.defineProperty(globalThis, "window", { configurable: true, value: fakeWindow });
  process.env.NEXT_PUBLIC_BACKEND_URL = "https://synthetic-day-start.invalid";
  const calls: Array<{ path: string; init?: RequestInit; result: ReturnType<typeof deferred<Response>> }> = [];
  globalThis.fetch = async (url, init) => {
    assert.ok(String(url).startsWith("https://synthetic-day-start.invalid/"));
    const path = new URL(String(url)).pathname;
    if (path === "/telemetry/events") return new Response(null, { status: 202 });
    const result = deferred<Response>(); calls.push({ path, init, result }); return result.promise;
  };
  const login = (id: string, token = `synthetic-${id}`) => ({ user: { id, role: "gm" as const, email: `${id}@preview.test`, firstName: "Test", lastName: id },
    session: { accessToken: token, refreshToken: `synthetic-refresh-${id}`, expiresAt: null } });
  const reply = (index: number, body: unknown, status = 200) => calls[index]!.result.resolve(new Response(JSON.stringify(body), { status }));
  const input = { timezone: "Europe/Vienna", startedAt: "2026-11-23T08:00:00Z" };
  try {
    const api = await import("../src/lib/api/backend");
    const owner = (id: string) => api.saveAuthSession(login(id), { remember: true });
    await t.test("click and simultaneous snapshot reconciliation share one response", async () => {
      owner("A"); const index = calls.length;
      const click = api.startDaySession(input), reconciliation = api.startDaySession({ ...input });
      assert.equal(calls.length, index + 1); assert.equal(calls[index]!.path, "/day-session/start");
      assert.deepEqual(JSON.parse(String(calls[index]!.init?.body)), input);
      reply(index, { session: { id: "original-day", dayStartedAt: input.startedAt, startKm: 0 } });
      const [a, b] = await Promise.all([click, reconciliation]); assert.deepEqual(a, b); assert.equal(a.session.startKm, 0);
      const next = api.startDaySession(input); assert.equal(calls.length, index + 2);
      reply(index + 1, { session: { id: "original-day" } }); await next;
    });
    await t.test("network and server failures reach every caller and allow a fresh retry", async () => {
      for (const failure of ["network", "server"] as const) {
        owner("A"); const index = calls.length, one = api.startDaySession(input), two = api.startDaySession(input);
        const a = assert.rejects(one, /Synthetic interruption/), b = assert.rejects(two, /Synthetic interruption/);
        if (failure === "network") calls[index]!.result.reject(new Error("Synthetic interruption"));
        else reply(index, { error: "Synthetic interruption" }, 503);
        await Promise.all([a, b]); assert.equal(calls.length, index + 1);
        const retry = api.startDaySession(input); reply(index + 1, { session: { id: "recovered" } });
        assert.equal((await retry).session.id, "recovered");
      }
    });
    await t.test("account switches do not reuse pending starts or replay them using another account", async () => {
      owner("A"); const index = calls.length, a = api.startDaySession(input);
      const rejected = assert.rejects(a, /Zugang hat sich geändert/);
      owner("B"); const b = api.startDaySession(input);
      owner("A"); const retryA = api.startDaySession(input);
      const rejectedB = assert.rejects(b, /Zugang hat sich geändert/);
      reply(index, { error: "Expired" }, 401); reply(index + 1, { session: { id: "B" } });
      await Promise.all([rejected, rejectedB]);
      const sameRetry = api.startDaySession(input); assert.equal(calls.length, index + 3, "Old cleanup cannot remove the new owner's pending request");
      reply(index + 2, { session: { id: "new-A" } });
      assert.equal((await retryA).session.id, "new-A"); await sameRetry;
      assert.equal(calls.length, index + 3, "No old-account refresh or mutation replay");
    });
    await t.test("same-owner token refresh performs only one refresh and one retry", async () => {
      owner("A"); const index = calls.length, a = api.startDaySession(input), b = api.startDaySession(input);
      reply(index, { error: "Expired" }, 401); await settle();
      assert.equal(calls[index + 1]!.path, "/auth/refresh"); reply(index + 1, login("A", "synthetic-new-A")); await settle();
      assert.equal(calls.length, index + 3);
      assert.equal((calls[index + 2]!.init?.headers as Record<string, string>).Authorization, "Bearer synthetic-new-A");
      reply(index + 2, { session: { id: "same-day" } }); assert.deepEqual(await a, await b);
    });
    await t.test("different offline snapshots are never conflated", async () => {
      owner("A"); const index = calls.length;
      const a = api.startDaySession(input), b = api.startDaySession({ ...input, startedAt: "2026-11-22T22:59:00Z" });
      assert.equal(calls.length, index + 2);
      reply(index, { session: { id: "today" } }); reply(index + 1, { session: { id: "open-yesterday" } });
      assert.notEqual((await a).session.id, (await b).session.id);
    });
  } finally {
    globalThis.fetch = previous.fetch;
    if (previous.window === undefined) Reflect.deleteProperty(globalThis, "window");
    else Object.defineProperty(globalThis, "window", { configurable: true, value: previous.window });
    if (previous.url === undefined) delete process.env.NEXT_PUBLIC_BACKEND_URL;
    else process.env.NEXT_PUBLIC_BACKEND_URL = previous.url;
  }
});
