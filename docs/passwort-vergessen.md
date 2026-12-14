# Passwort vergessen

Ein gemeinsamer Ablauf für GM, SM, Admin, SM-Admin und Kunde über Supabase Auth, ohne eigenen Backend-Endpunkt.

1. `/auth/passwort-vergessen` fordert den Link an. Unbekannte Adressen und die 60-Sekunden-Pause von Supabase sehen gleich aus wie ein normaler Versand.
2. Der Link öffnet `/auth/reset-password?token_hash=…&type=recovery`. Das Token verschwindet sofort aus der Adresszeile und wird erst beim Speichern geprüft. Mail-Scanner verbrauchen es deshalb nicht.
3. Nach dem Speichern werden alle Sitzungen beendet, die Anmeldung läuft wie gewohnt.

Links der Supabase-Standardvorlage (`#access_token=…`) und ältere `?code=`-Links funktionieren weiter.

## Supabase-Einstellungen

- Eigenes SMTP muss aktiv sein. Ohne eigenes SMTP liefert Supabase nur an Mitglieder des Supabase-Teams.
- Site URL `https://coke-spark.vercel.app`, Redirect URL `https://coke-spark.vercel.app/auth/reset-password`.
- Vorlage „Reset Password“: `docs/supabase-mail-passwort-vergessen.html`, Betreff „Neues Passwort für Coke Spark“. Erst einsetzen, wenn diese Version live ist; ältere Versionen zeigen bei `token_hash` „Link ungültig“.
- Die Mail nennt eine Gültigkeit von 1 Stunde. Das muss zur „Email OTP Expiration“ (3600 Sekunden) passen.

## Tests, nur synthetisch

- `npm run test:password-recovery`
- Browser: `tests/password-recovery-server.mts` auf 4037, App mit `NEXT_PUBLIC_*` auf `http://127.0.0.1:4037` gebaut und auf 3037 gestartet, dann `node tests/password-recovery-browser.mjs`.
