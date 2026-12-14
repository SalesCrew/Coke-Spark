"use client";

import { Inter_Tight } from "next/font/google";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, CheckCircle2, Eye, EyeOff, KeyRound, Loader2 } from "lucide-react";
import {
  newPasswordProblem,
  OFFLINE,
  passwordSaveError,
  readRecoveryLink,
  RECOVERY_LINK_EXPIRED,
  RECOVERY_LINK_MISSING,
} from "@/lib/auth/passwordRecovery";
import { createClient, createRecoveryClient } from "@/lib/supabase/client";
import "../../../components/login.css";

const loginFont = Inter_Tight({
  subsets: ["latin"],
  weight: ["300", "400", "500", "600", "700"],
});

type ResetStage = "checking" | "ready" | "saving" | "done" | "invalid";

type Recovery = {
  supabase: ReturnType<typeof createRecoveryClient>;
  /** Still to be verified, which uses the link up. Null once a recovery session exists. */
  tokenHash: string | null;
  invalid: string | null;
};

async function openRecoveryLink(): Promise<Recovery> {
  const link = readRecoveryLink(window.location.search, window.location.hash);
  // Keep the one-time token out of the address bar, the history and any later referrer.
  window.history.replaceState(window.history.state, "", window.location.pathname);

  // A `?code=` link needs the verifier that the older request page stored in this browser's cookies.
  const supabase = link.kind === "code" ? createClient() : createRecoveryClient();
  if (link.kind === "token") return { supabase, tokenHash: link.tokenHash, invalid: null };
  if (link.kind === "missing") return { supabase, tokenHash: null, invalid: RECOVERY_LINK_MISSING };
  if (link.kind === "expired") return { supabase, tokenHash: null, invalid: RECOVERY_LINK_EXPIRED };

  const { error } = link.kind === "code"
    ? await supabase.auth.exchangeCodeForSession(link.code)
    : await supabase.auth.setSession({ access_token: link.accessToken, refresh_token: link.refreshToken });
  if (error) return { supabase, tokenHash: null, invalid: error.status === 0 ? OFFLINE : RECOVERY_LINK_EXPIRED };
  return { supabase, tokenHash: null, invalid: null };
}

export default function ResetPasswordPage() {
  const router = useRouter();
  const recovery = useRef<Promise<Recovery> | null>(null);
  const [stage, setStage] = useState<ResetStage>("checking");
  const [error, setError] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  useEffect(() => {
    let mounted = true;
    recovery.current ??= openRecoveryLink();
    recovery.current.then(
      ({ invalid }) => {
        if (!mounted) return;
        setStage(invalid ? "invalid" : "ready");
        setError(invalid);
      },
      () => {
        if (!mounted) return;
        setStage("invalid");
        setError(RECOVERY_LINK_EXPIRED);
      },
    );
    return () => {
      mounted = false;
    };
  }, []);

  const handleSave = async (event: React.FormEvent) => {
    event.preventDefault();
    const problem = newPasswordProblem(password, confirmPassword);
    setError(problem);
    if (problem || !recovery.current) return;

    setStage("saving");
    try {
      const current = await recovery.current;
      const { supabase } = current;
      if (current.tokenHash) {
        const { error: verifyError } = await supabase.auth.verifyOtp({ type: "recovery", token_hash: current.tokenHash });
        if (verifyError) throw verifyError;
        current.tokenHash = null;
      }
      const { error: updateError } = await supabase.auth.updateUser({ password });
      if (updateError) throw updateError;
      // The password is saved at this point, so a failed sign-out must not look like a failed save.
      await supabase.auth.signOut().catch(() => undefined);
      setStage("done");
    } catch (err) {
      const { linkDead, message } = passwordSaveError(err as Parameters<typeof passwordSaveError>[0]);
      setStage(linkDead ? "invalid" : "ready");
      setError(message);
    }
  };

  const goToLogin = () => router.push("/");

  return (
    <div className={`${loginFont.className} cs-login-page`}>
      <aside className="cs-brand">
        <div className="cs-brand-hero">
          <div className="cs-eyebrow"><span className="dot" />Secure Reset</div>
          <h1 className="cs-headline">
            Coke Spark
            <em>New key.</em>
          </h1>
          <p className="cs-sub">Setze dein neues Passwort und melde dich danach wie gewohnt an.</p>
        </div>
        <div className="cs-brand-foot">
          <span>© 2026 Merchandising Company. Internal use only.</span>
        </div>
      </aside>

      <main className="cs-login-pane">
        <section className="cs-scaffold">
          <header className="cs-form-head">
            <button
              type="button"
              onClick={goToLogin}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 7,
                width: "fit-content",
                border: "none",
                background: "transparent",
                color: "rgba(255,255,255,0.76)",
                fontSize: 12,
                fontWeight: 600,
                cursor: "pointer",
                padding: 0,
                marginBottom: 18,
              }}
            >
              <ArrowLeft size={14} />
              Zurück zum Login
            </button>
            <h2 className="cs-form-title">Neues Passwort</h2>
            <p className="cs-form-sub">Gib dein neues Passwort ein und bestätige es einmal.</p>
          </header>

          <div className="cs-form-card">
            {stage === "checking" && (
              <div className="cs-help" style={{ justifyContent: "center", color: "rgba(0,0,0,0.62)" }}>
                <Loader2 size={15} className="animate-spin" />
                Link wird geprüft...
              </div>
            )}

            {stage === "invalid" && (
              <div className="cs-fields">
                <div className="cs-help" role="alert">{error}</div>
                <button
                  type="button"
                  className="cs-primary"
                  onClick={() => router.push("/auth/passwort-vergessen")}
                >
                  <span className="cs-primary-label">Neuen Link anfordern</span>
                </button>
              </div>
            )}

            {(stage === "ready" || stage === "saving") && (
              <form onSubmit={handleSave} className="cs-fields" noValidate>
                <div className="cs-field">
                  <label htmlFor="new-password" className="cs-label">Neues Passwort</label>
                  <div className={"cs-input-wrap" + (error ? " has-error" : "")}>
                    <span className="cs-input-icon">
                      <KeyRound size={16} strokeWidth={1.8} />
                    </span>
                    <input
                      id="new-password"
                      className="cs-input"
                      type={showPassword ? "text" : "password"}
                      autoComplete="new-password"
                      placeholder="Mindestens 8 Zeichen"
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                    />
                    <button type="button" className="cs-input-action" onClick={() => setShowPassword((value) => !value)} aria-label="Passwort anzeigen">
                      {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                </div>

                <div className="cs-field">
                  <label htmlFor="confirm-password" className="cs-label">Passwort bestätigen</label>
                  <div className={"cs-input-wrap" + (error ? " has-error" : "")}>
                    <span className="cs-input-icon">
                      <KeyRound size={16} strokeWidth={1.8} />
                    </span>
                    <input
                      id="confirm-password"
                      className="cs-input"
                      type={showConfirm ? "text" : "password"}
                      autoComplete="new-password"
                      placeholder="Passwort wiederholen"
                      value={confirmPassword}
                      onChange={(event) => setConfirmPassword(event.target.value)}
                    />
                    <button type="button" className="cs-input-action" onClick={() => setShowConfirm((value) => !value)} aria-label="Bestätigung anzeigen">
                      {showConfirm ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                </div>

                {error && <div className="cs-help" role="alert">{error}</div>}

                <button type="submit" className={"cs-primary" + (stage === "saving" ? " loading" : "")} disabled={stage === "saving"}>
                  <span className="cs-primary-label">{stage === "saving" ? "Speichert..." : "Passwort speichern"}</span>
                  <span className="cs-spinner" aria-hidden="true" />
                </button>
              </form>
            )}

            {stage === "done" && (
              <div className="cs-fields">
                <div className="cs-help" role="status" style={{ color: "#047857", background: "rgba(16,185,129,0.08)", borderColor: "rgba(16,185,129,0.2)" }}>
                  <CheckCircle2 size={14} />
                  Passwort wurde geändert. Du kannst dich jetzt einloggen.
                </div>
                <button type="button" className="cs-primary" onClick={goToLogin}>
                  <span className="cs-primary-label">Zum Login</span>
                </button>
              </div>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
