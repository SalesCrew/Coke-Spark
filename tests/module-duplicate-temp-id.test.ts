import test from "node:test";
import assert from "node:assert/strict";

function storage() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
    removeItem: (key: string) => { values.delete(key); },
  };
}

const MODULE_ID = "7d3c2a10-0000-4000-8000-000000000001";

// Synthetic only: fetch is stubbed, no network request and no environment file is used.
async function withApi(run: (api: typeof import("../src/lib/api/backend"), calls: Array<{ url: string; init?: RequestInit }>) => Promise<void>) {
  const localStorage = storage(), sessionStorage = storage();
  localStorage.setItem("coke_spark_auth_v1", JSON.stringify({
    user: { id: "synthetic-admin", role: "admin", email: "preview@example.test", firstName: "Admin", lastName: "Test" },
    session: { accessToken: "synthetic", refreshToken: "synthetic", expiresAt: null },
  }));
  const originalWindow = globalThis.window, originalFetch = globalThis.fetch;
  Object.defineProperty(globalThis, "window", { configurable: true, value: { localStorage, sessionStorage, location: { pathname: "/admin/fragebogen" }, addEventListener() {}, removeEventListener() {} } });
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), init });
    const module = { id: "7d3c2a10-0000-4000-8000-000000000002", name: "Kopie von Standard", description: "", questions: [], createdAt: "2026-12-18T10:00:00.000Z", usedInCount: 0, revision: 1 };
    return new Response(JSON.stringify({ module }), { status: 201, headers: { "Content-Type": "application/json" } });
  };
  try {
    await run(await import("../src/lib/api/backend"), calls);
  } finally {
    globalThis.fetch = originalFetch;
    Object.defineProperty(globalThis, "window", { configurable: true, value: originalWindow });
  }
}

test("saving a module that still has a temporary ID is stopped before any request", async () => {
  await withApi(async (api, calls) => {
    await assert.rejects(
      api.updateModuleBackend("main", { id: "mod-dup-1797590414854", name: "Kopie von Standard", description: "", questions: [], createdAt: "2026-12-18T10:40:14.854Z", usedInCount: 0, revision: 23 }),
      /noch nicht fertig angelegt/,
    );
    assert.equal(calls.filter((call) => call.url.includes("/admin/modules/")).length, 0);
  });
});

test("duplicating a standard module copies it on the server and returns the copy with its real ID", async () => {
  await withApi(async (api, calls) => {
    const copy = await api.duplicateModuleBackend("main", MODULE_ID, "main", ["standard"]);
    const moduleCalls = calls.filter((call) => call.url.includes("/admin/modules/"));
    assert.equal(moduleCalls.length, 1);
    assert.match(moduleCalls[0]!.url, new RegExp(`/admin/modules/main/${MODULE_ID}/duplicate$`));
    assert.equal(moduleCalls[0]!.init?.method, "POST");
    assert.deepEqual(JSON.parse(String(moduleCalls[0]!.init?.body)), { targetScope: "main", sectionKeywords: ["standard"] });
    assert.match(copy.id, /^[0-9a-f-]{36}$/);
  });
});
