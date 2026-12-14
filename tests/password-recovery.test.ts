import assert from "node:assert/strict";
import { test } from "node:test";
import { newPasswordProblem, passwordSaveError, readRecoveryLink, recoveryRequestError } from "../src/lib/auth/passwordRecovery";

test("the e-mailed token_hash link is recognised without verifying it", () => {
  assert.deepEqual(readRecoveryLink("?token_hash=abc&type=recovery", ""), { kind: "token", tokenHash: "abc" });
  assert.deepEqual(readRecoveryLink("?token_hash=abc", ""), { kind: "token", tokenHash: "abc" });
  assert.deepEqual(readRecoveryLink("?token_hash=abc&type=signup", ""), { kind: "expired" });
});

test("links from Supabase's default template and older ?code= links keep working", () => {
  assert.deepEqual(readRecoveryLink("", "#access_token=a&refresh_token=r&expires_in=3600&type=recovery"), { kind: "session", accessToken: "a", refreshToken: "r" });
  assert.deepEqual(readRecoveryLink("?code=c", ""), { kind: "code", code: "c" });
});

test("used links are told apart from a page opened without any link", () => {
  const otpExpired = "error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired";
  assert.deepEqual(readRecoveryLink("", `#${otpExpired}`), { kind: "expired" });
  assert.deepEqual(readRecoveryLink(`?${otpExpired}`, ""), { kind: "expired" });
  assert.deepEqual(readRecoveryLink("", "#type=recovery"), { kind: "expired" });
  assert.deepEqual(readRecoveryLink("", ""), { kind: "missing" });
  assert.deepEqual(readRecoveryLink("?email=a%40b.at", "#top"), { kind: "missing" });
});

test("request errors are German and never say that an account exists", () => {
  // Supabase answers unknown addresses with success, so its per-address pause must look the same.
  assert.equal(recoveryRequestError({ status: 429, code: "over_email_send_rate_limit", message: "For security purposes, you can only request this after 42 seconds." }), null);
  assert.match(recoveryRequestError({ status: 429, code: "over_email_send_rate_limit", message: "email rate limit exceeded" })!, /zu viele Links/);
  assert.match(recoveryRequestError({ status: 400, code: "validation_failed" })!, /gültige E-Mail/);
  assert.match(recoveryRequestError({ status: 0, message: "Failed to fetch" })!, /Keine Verbindung/);
  const undelivered = [
    { status: 500, code: "unexpected_failure", message: "Error sending recovery email" },
    { status: 504, message: "Gateway Timeout" },
    { status: 400, code: "email_address_not_authorized", message: "Email address not authorized" },
  ];
  for (const error of undelivered) assert.match(recoveryRequestError(error)!, /keine E-Mails verschickt/);
});

test("only a dead link closes the form; everything else can be retried", () => {
  const dead = [{ status: 403, code: "otp_expired" }, { status: 400, name: "AuthSessionMissingError" }, { status: 401, code: "bad_jwt" }];
  for (const error of dead) assert.deepEqual([passwordSaveError(error).linkDead, /abgelaufen/.test(passwordSaveError(error).message)], [true, true]);
  assert.match(passwordSaveError({ status: 403, code: "user_banned" }).message, /deaktiviert/);

  assert.match(passwordSaveError({ status: 422, code: "same_password" }).message, /unterscheiden/);
  assert.match(passwordSaveError({ status: 422, code: "weak_password" }).message, /zu schwach/);
  const retryable = [{ status: 422, code: "same_password" }, { status: 422, code: "weak_password" }, { status: 429 }, { status: 0 }, { status: 500 }, {}];
  for (const error of retryable) assert.equal(passwordSaveError(error).linkDead, false);
});

test("new passwords need 8 characters and fit Supabase's limit", () => {
  assert.equal(newPasswordProblem("x".repeat(8), "x".repeat(8)), null);
  assert.match(newPasswordProblem("x".repeat(7), "x".repeat(7))!, /mindestens 8/);
  assert.equal(newPasswordProblem("x".repeat(72), "x".repeat(72)), null);
  assert.match(newPasswordProblem("ü".repeat(37), "ü".repeat(37))!, /zu lang/);
  assert.match(newPasswordProblem("x".repeat(8), "y".repeat(8))!, /stimmen nicht überein/);
});
