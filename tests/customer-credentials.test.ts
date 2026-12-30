import assert from "node:assert/strict";
import test from "node:test";

const storage = () => { const data = new Map<string, string>(); return { get length() { return data.size; },
  key: (i: number) => [...data.keys()][i] ?? null, getItem: (key: string) => data.get(key) ?? null,
  setItem: (key: string, value: string) => { data.set(key, value); }, removeItem: (key: string) => { data.delete(key); }, clear: () => data.clear(),
  snapshot: () => JSON.stringify([...data]) }; };

test("customer credentials remain in volatile, principal-scoped memory until acknowledged", async () => {
  const previous = globalThis.window;
  const fake = Object.assign(new EventTarget(), { localStorage: storage(), sessionStorage: storage() });
  Object.defineProperty(globalThis, "window", { value: fake, configurable: true });
  try {
    const auth = await import("../src/lib/auth/sessionRegistry"), vault = await import("../src/lib/auth/customerCredentials");
    const login = (id: string, role: "admin" | "sm_admin" | "kunde" = "admin") => auth.saveActiveAuthSession({ user: { id, role, email: id + "@preview.test", firstName: "Synthetic", lastName: id }, session: { accessToken: "synthetic", refreshToken: "synthetic-refresh", expiresAt: null } }, { remember: true });
    login("A"); const owner = vault.customerCredentialOwner();
    vault.retainCustomerCredential("one", { password: "Synthetic-private-one", status: "ready" }, owner);
    vault.retainCustomerCredential("two", { password: "Synthetic-private-two", status: "ready" }, owner);
    assert.equal(vault.readCustomerCredential("one")?.password, "Synthetic-private-one");
    assert.equal(vault.readCustomerCredential("two")?.password, "Synthetic-private-two");
    assert.ok(!fake.localStorage.snapshot().includes("Synthetic-private")); assert.ok(!fake.sessionStorage.snapshot().includes("Synthetic-private"));
    vault.acknowledgeCustomerCredential("one"); assert.equal(vault.readCustomerCredential("one"), null);
    assert.equal(vault.readCustomerCredential("two")?.password, "Synthetic-private-two");
    vault.retainCustomerCredential("two", { password: "Synthetic-candidate", status: "retry" }, owner);
    vault.acknowledgeCustomerCredential("two"); assert.equal(vault.readCustomerCredential("two")?.status, "retry", "Unconfirmed resets retain their candidate for a safe retry");
    login("B"); assert.equal(vault.readCustomerCredential("two"), null);
    login("A"); assert.notEqual(vault.customerCredentialOwner(), owner);
    assert.equal(vault.retainCustomerCredential("one", { password: "Late reply", status: "ready" }, owner), false);
    login("SMAdmin", "sm_admin"); const smOwner = vault.customerCredentialOwner(); assert.ok(smOwner);
    assert.equal(vault.retainCustomerCredential("one", { password: "SM admin test", status: "ready" }, smOwner), true);
    auth.clearAllAuthSessions(); assert.equal(vault.readCustomerCredential("one"), null);
    login("Customer", "kunde"); assert.equal(vault.customerCredentialOwner(), null);
    assert.equal(vault.retainCustomerCredential("one", { password: "Denied", status: "ready" }, smOwner), false);
    const passwords = Array.from({ length: 100 }, () => vault.generateCustomerPassword());
    assert.equal(new Set(passwords).size, passwords.length);
    for (const password of passwords) { assert.equal(password.length, 20); assert.match(password, /[a-z]/); assert.match(password, /[A-Z]/); assert.match(password, /[0-9]/); assert.match(password, /[!@#$%*\-_+]/); }
  } finally {
    if (previous === undefined) Reflect.deleteProperty(globalThis, "window");
    else Object.defineProperty(globalThis, "window", { value: previous, configurable: true });
  }
});
