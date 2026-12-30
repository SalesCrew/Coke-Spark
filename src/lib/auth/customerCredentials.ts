"use client";

import { readActiveAuthSession, subscribeToAuthSessionChanges } from "./sessionRegistry";

export type CustomerCredential = { password: string; status: "ready" | "pending" | "retry" };
const credentials = new Map<string, CustomerCredential>();
const listeners = new Set<() => void>();
let owner: string | null = null;
let ownerEpoch = 0;
let observing = false;
const emit = () => { for (const listener of listeners) listener(); };

function synchronizeOwner() {
  const user = readActiveAuthSession()?.user;
  const next = user && (user.role === "admin" || user.role === "sm_admin") ? `${user.id}:${user.role}` : null;
  if (next === owner) return;
  owner = next;
  ownerEpoch++;
  credentials.clear();
  emit();
}

/** Volatile, owner-scoped memory only: never browser storage, logs or database. */
export function customerCredentialOwner(): string | null {
  if (typeof window === "undefined") return null;
  if (!observing) { observing = true; subscribeToAuthSessionChanges(synchronizeOwner); }
  synchronizeOwner();
  return owner ? `${owner}:${ownerEpoch}` : null;
}

export function readCustomerCredential(id: string | null): CustomerCredential | null {
  return customerCredentialOwner() && id ? credentials.get(id) ?? null : null;
}

export function retainCustomerCredential(id: string, credential: CustomerCredential, expectedOwner: string | null): boolean {
  if (!expectedOwner || customerCredentialOwner() !== expectedOwner) return false;
  credentials.set(id, credential);
  emit();
  return true;
}

export function acknowledgeCustomerCredential(id: string) {
  if (customerCredentialOwner() && credentials.get(id)?.status === "ready") { credentials.delete(id); emit(); }
}

export function subscribeCustomerCredentials(listener: () => void) {
  customerCredentialOwner(); listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function generateCustomerPassword(): string {
  const groups = ["abcdefghjkmnpqrstuvwxyz", "ABCDEFGHJKMNPQRSTUVWXYZ", "23456789", "!@#$%*-_+"];
  const randomIndex = (length: number) => {
    const bytes = new Uint8Array(1), limit = 256 - 256 % length;
    do { globalThis.crypto.getRandomValues(bytes); } while (bytes[0]! >= limit);
    return bytes[0]! % length;
  };
  const all = groups.join("");
  const chars = groups.map(group => group[randomIndex(group.length)]!);
  while (chars.length < 20) chars.push(all[randomIndex(all.length)]!);
  for (let i = chars.length - 1; i > 0; i--) { const j = randomIndex(i + 1); [chars[i], chars[j]] = [chars[j]!, chars[i]!]; }
  return chars.join("");
}
