/** Where the e-mailed "Passwort vergessen" link lands, for every role. */
export const RECOVERY_PATH = "/auth/reset-password";

export type RecoveryLink =
  | { kind: "token"; tokenHash: string }
  | { kind: "session"; accessToken: string; refreshToken: string }
  | { kind: "code"; code: string }
  | { kind: "expired" }
  | { kind: "missing" };

/**
 * Our e-mail template sends `?token_hash=…&type=recovery`. That token is verified only when the new password is
 * submitted, so link scanners (Outlook Safe Links) cannot use it up. Supabase's default template verifies first and
 * returns the session, or an error, in the URL fragment; links from before November 2026 carry `?code=`.
 */
export function readRecoveryLink(search: string, hash: string): RecoveryLink {
  const query = new URLSearchParams(search);
  const fragment = new URLSearchParams(hash.replace(/^#/, ""));
  const type = (query.get("type") ?? fragment.get("type"))?.toLowerCase();

  const tokenHash = query.get("token_hash");
  if (tokenHash && (!type || type === "recovery")) return { kind: "token", tokenHash };

  const accessToken = fragment.get("access_token");
  const refreshToken = fragment.get("refresh_token");
  if (accessToken && refreshToken) return { kind: "session", accessToken, refreshToken };

  const code = query.get("code");
  if (code) return { kind: "code", code };

  const failed = [query, fragment].some((params) => params.has("error") || params.has("error_code"));
  if (failed || tokenHash || type === "recovery") return { kind: "expired" };
  return { kind: "missing" };
}

export const RECOVERY_LINK_EXPIRED = "Dieser Link ist abgelaufen oder wurde schon verwendet. Fordere einfach einen neuen an.";
export const RECOVERY_LINK_MISSING = "Öffne den Link aus deiner E-Mail, um ein neues Passwort festzulegen.";
const ACCOUNT_DISABLED = "Dieses Konto ist deaktiviert. Bitte wende dich an deine Administration.";
export const OFFLINE = "Keine Verbindung. Prüfe dein Internet und versuche es noch einmal.";

type AuthFailure = { name?: string; status?: number; code?: string; message?: string };

/** Message for a failed link request, or null when the page should show its normal "sent" state. */
export function recoveryRequestError(error: AuthFailure): string | null {
  // Supabase applies this pause only to addresses that have an account, and a mail is already on its way to them.
  if (/after \d+ seconds?/i.test(error.message ?? "")) return null;
  if (error.status === 429 || error.code?.startsWith("over_")) {
    return "Gerade wurden zu viele Links angefordert. Bitte versuche es in ein paar Minuten noch einmal.";
  }
  if (error.code === "validation_failed" || error.code === "email_address_invalid") {
    return "Bitte gib eine gültige E-Mail-Adresse ein.";
  }
  if (error.status === 0) return OFFLINE;
  return "Gerade können keine E-Mails verschickt werden. Bitte versuche es später noch einmal oder wende dich an deine Administration.";
}

/** A failed save either ends the link for good or leaves the form open for another try. */
export function passwordSaveError(error: AuthFailure): { linkDead: boolean; message: string } {
  if (error.code === "user_banned") return { linkDead: true, message: ACCOUNT_DISABLED };
  if (error.code === "same_password") return { linkDead: false, message: "Das neue Passwort muss sich vom bisherigen unterscheiden." };
  if (error.code === "weak_password") return { linkDead: false, message: "Dieses Passwort ist zu schwach. Nimm ein längeres mit Buchstaben, Zahlen und Sonderzeichen." };
  if (error.status === 429) return { linkDead: false, message: "Gerade gab es zu viele Versuche. Bitte warte ein paar Minuten und speichere dann noch einmal." };
  if (error.status === 0) return { linkDead: false, message: OFFLINE };
  if (error.status === 401 || error.status === 403 || error.name === "AuthSessionMissingError") {
    return { linkDead: true, message: RECOVERY_LINK_EXPIRED };
  }
  return { linkDead: false, message: "Das Passwort konnte nicht gespeichert werden. Bitte versuche es noch einmal." };
}

export function newPasswordProblem(password: string, confirmation: string): string | null {
  if (password.length < 8) return "Bitte mindestens 8 Zeichen verwenden.";
  // Supabase stores at most 72 bytes of a password and rejects longer ones.
  if (new TextEncoder().encode(password).length > 72) return "Das Passwort ist zu lang. Bitte höchstens 72 Zeichen verwenden.";
  if (password !== confirmation) return "Passwörter stimmen nicht überein.";
  return null;
}
