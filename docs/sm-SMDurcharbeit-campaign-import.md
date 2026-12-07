# SM Durcharbeit: Kampagne aus Tourliste (Tourimport)

Stand 2026-12-04 · Release auf Prod am 04.12.2026: Migration `20261204092425 smdurcharbeit_campaign_import_roster`, Backend `5216025`, Frontend mit diesem Stand auf master.

## Ziel

`/admin/sm/durcharbeit-verplanung` folgt Layout und Logik von GM FB-Management:

- links die Kampagnenliste mit Umschalter Aktiv/Inaktiv;
- daneben die Kampagnenkarte in voller Breite mit Monat, Fortschritt, SM-Balken und Aktionen;
- darunter die Märkte des Monats.

Neue Kampagnen entstehen nur über „Neue Kampagne“ (`/admin/sm/durcharbeit-verplanung/neu`). Das ist ein Assistent mit fünf Schritten:

1. **Details:** Name, Beginn, Ende, Fragebogen. Nach dem Enddatum ist die Kampagne automatisch inaktiv.
2. **Tourliste:** Excel/CSV einlesen.
   - Das erste Blatt mit Straße, PLZ, Ort und Verplanung wird automatisch gewählt.
   - Spalten werden über die Kopfzeile erkannt und können umgestellt werden.
3. **Märkte:** Jede Zeile wird mit dem Durcharbeit-Marktbestand abgeglichen. Offene Zeilen werden manuell verbunden oder ausgelassen.
4. **SMs:** Jede Verplanung wird einmal einem SM zugeordnet.
5. **Übersicht:** Entwurf speichern, Vorschau prüfen und veröffentlichen. Überschneidungen mit laufenden Kampagnen müssen bestätigt werden.

Der bisherige Button „Kampagne erstellen“ ist entfernt; er erstellte Kampagnen aus dem Marktbestand. Bestehende Registry-Entwürfe bleiben bearbeitbar.

## Abgleich (`src/lib/sm/SMDurcharbeitTourImport.ts`, rein clientseitig)

### Märkte

Die Tourliste hat keine Markt-IDs. Bewertet werden PLZ, Straße und Hausnummer, Ort, Name und Kette.

- **Normalisierung**
  - Umlaute und ß; „Str.“, „Straße“ und „strasse“ werden gleich behandelt.
  - Zusätze wie TOP und Stiege werden entfernt.
  - Eine numerische PLZ wird erkannt.
- **Fehlender Marktname:** Dann wird nur über die Adresse abgeglichen.
- **Zeilen ohne Straße:** Sie werden nie zusammengelegt.
- **Automatische Zuordnung**
  - Ab Score 75 und mit mindestens 10 Punkten Abstand zum zweitbesten Markt.
  - Eine abweichende Hausnummer wird nie automatisch zugeordnet.
- **Zum Prüfen:** Score zwischen 45 und 75, z. B. bei zwei gleichen Registry-Einträgen.
- **Ohne Treffer:** Die Zeile wird manuell verbunden, nur mit Märkten aus dem Durcharbeit-Marktbestand. Neue Märkte werden hier nie angelegt.
- **Eine Entscheidung gilt für alle Zeilen mit derselben Adresse.**
  - Weitere Zeilen desselben Markts werden als „Doppelt“ markiert.
  - Abweichende Verplanungen werden gemeldet und können je Markt entschieden werden.
- **„Markt auf Dauer geschlossen“** (auch „dauerhaft“ oder „endgültig“) wird automatisch ausgelassen.
  - Die Zeile bleibt sichtbar und kann mit „Einbeziehen“ wieder aufgenommen werden.
  - Vorübergehend geschlossene Märkte bleiben in der Kampagne.

### SMs

- Abgleich über den Nachnamen, bei Gleichstand zusätzlich über den Vornamen. ß und ss gelten als gleich.
- Zusammengesetzte Einträge (z. B. „Nachname Vorname und Vorname“) und unbekannte Namen bleiben offen.
- Eine Auswahl gilt für alle Zeilen dieser Verplanung.

## Datenmodell (Backend)

Migration `supabase/migrations/20261203160000_SMDurcharbeit_campaign_import_roster.sql`:

- `sm_smdurcharbeit_campaigns.roster_source`: `registry` oder `import`. Der Wert ist nach dem Anlegen fest; eine Änderung liefert 409 `smdurcharbeit_roster_source_fixed`.
- `sm_smdurcharbeit_campaign_markets.default_sm_user_id` und `default_source_person`: der SM aus dem Tourimport, nur für diese Kampagne.

Effektiver SM eines Monatsziels:

1. die Monatsvertretung, falls vorhanden;
2. sonst der Kampagnenstandard aus dem Import;
3. sonst der SM aus dem Marktbestand.

Registry-Kampagnen haben keinen Kampagnenstandard und verhalten sich unverändert.

Weitere Regeln:

- Der Import schreibt nie in `sm_smdurcharbeit_markets` oder `sm_markets`.
- Monatsvertretung, Märkte bearbeiten und Verlängern verwenden beim Import den Kampagnenstandard.
- Neue Märkte in Importkampagnen bekommen ihren SM direkt im Editor.

## Laufende Kampagne

Eine Kampagne, die mit dem alten Weg erstellt wurde (`roster_source = registry`), läuft unverändert weiter:

- Sie folgt weiterhin dem Marktbestand.
- Besuche, Antworten und Historie bleiben unverändert.
- Neue Besuche sind weiterhin möglich.

Das ist sowohl im Integrationstest als auch im Browsertest geprüft.

## SM-Ansicht: jede Kampagne für sich (Fix vom 07.12.2026)

**Anlass:** Am 07.12. zeigte die SM-Startseite „35 von 70 erledigt“. Die Dezember-Ziele der beendeten SPAR DA Tour 2 (19.11.–04.12., schon erledigt) wurden mit der neuen Tour 3 zusammengezählt.

**Regel**, wie bei GM-Kampagnen:

- Eine Kampagne existiert für den SM nur, solange sie läuft: veröffentlicht und heute (Wiener Zeit) zwischen Beginn und Ende.
- Kampagnen werden nie zusammengezählt oder gemischt.

**Backend:** `GET /sm/smdurcharbeit/targets` filtert mit `SMDurcharbeitCampaignRunningOn(heute)`.

- Kampagnen, die beendet sind oder noch nicht begonnen haben, kommen nicht mehr zurück, auch nicht über `?month=`.
- `months` enthält nur Monate laufender Kampagnen.

**Startseite (Karte „Durcharbeit“):**

- je laufender Kampagne eine eigene Zeile mit Name, Zeitraum und „X von Y erledigt“;
- keine Monatssumme.

**Marktliste `/sm/durcharbeit`:**

- immer genau eine Kampagne;
- bei mehreren laufenden Kampagnen eine Auswahl ohne „Alle Kampagnen“;
- kein Monatsfilter mehr.

**Unverändert:**

- Admin-Auswertung pro Kampagne und Monat.
- Erledigt-Stand über den Monatswechsel innerhalb einer Kampagne.
- Besuchshistorie des SM unter Aktivität.
- Offene Entwürfe.

**Tests (synthetisch):**

- `npm run test:SMDurcharbeit-running-tours` (Backend): Tour 2 → Tour 3 → zwei gleichzeitige Touren → Ende um Mitternacht in Wien.
- `npm run test:sm-durcharbeit-tours-view` (Frontend-Gruppierung).
- Browser-Vorschau: `tests/SMDurcharbeit-running-tours-preview.ts` auf 4037.

## Verifikation (nur isolierte, synthetische Daten)

- **Abgleich:** `npm run test:sm-durcharbeit-tour-import`, 6 Tests. Abgedeckt sind Normalisierung, Blattwahl, SM-Abgleich, ganze Liste, Weitergabe von Entscheidungen und Duplikate sowie 600×600 Zeilen in unter 4 s.
- **Backend:** `npm run test:SMDurcharbeit-campaign-import` (Backend-Verzeichnis), 10 Tests, Wegwerf-PGlite. Abgedeckt sind:
  - atomare Validierung;
  - fester Import-Typ;
  - Überschneidung nur mit Bestätigung;
  - Kampagnenstandards;
  - Marktbestand bleibt unverändert;
  - Monatsvertretung kehrt zum Import zurück;
  - Markt hinzufügen;
  - SM-Sicht mit gepinntem SM;
  - Verlängern;
  - nach Ende eingefroren.
- **Browser E2E:** `tests/SMDurcharbeit-campaign-import.browser.mjs` gegen die Vorschau 3037/4037.
  - Backend: `cd backend && env -i PATH="$PATH" HOME="$HOME" NODE_ENV=test node node_modules/tsx/dist/cli.mjs tests/SMDurcharbeit-import-preview.ts`
  - Frontend: Quellkopie ohne Umgebungsdateien, `NEXT_PUBLIC_BACKEND_URL=http://127.0.0.1:4037 next build --webpack && next start --hostname 127.0.0.1 --port 3037`
  - Der Test erzeugt eine synthetische Tourliste mit den typischen Eigenheiten echter Listen.
  - Geprüft wird der Wechsel vom alten zum neuen Weg:
    - die laufende Kampagne vorher und nachher;
    - Import, manuelle Zuordnung mit Weitergabe, SM-Auswahl und Veröffentlichung;
    - unveränderter Marktbestand und unveränderte Historie;
    - SM-Ansicht am Handy im Jänner;
    - weiterer Besuch in der laufenden Kampagne;
    - „Inaktiv“ nach dem Enddatum.
  - Es gibt keine Requests außerhalb von 3037/4037.
- **Echte Tourliste:** nur lokal im Speicher bewertet, gegen das Reserve-Blatt derselben Datei als Ersatz-Marktbestand, ohne Datenbank.
  - Von 427 Zeilen werden 413 automatisch zugeordnet, ohne falsche Adresszuordnung.
  - 6 Zeilen sind zu prüfen (doppelte Einträge im Bestand), 3 sind ohne Treffer.
  - 4 Zeilen werden automatisch ausgelassen, 1 ist doppelt.
  - Eine zusammengesetzte Verplanung bleibt zur Auswahl offen.
  - Gegen den echten Marktbestand ist das noch nicht geprüft; das wäre eine Nur-Lese-Abfrage auf Prod und braucht eine eigene Freigabe.

## Offen / Freigaben

- Release am 04.12.2026 in der Reihenfolge Migration, Backend (Railway), Frontend (Vercel); vom Nutzer ausdrücklich freigegeben. Keine Datenänderung außer der additiven Migration.
- Der Abgleich der echten Tourliste mit dem echten Marktbestand passiert erst beim ersten echten Import in der App.
- Sechs bestehende Durcharbeit-Backend-Tests schlagen schon auf dem Ausgangsstand `c8f2403` mit identischen Meldungen fehl. Sie sind nicht Teil dieser Änderung.
