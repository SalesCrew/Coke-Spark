# SM Durcharbeit: Besuch vom falschen Markt umhängen (Admin-Korrektur)

Stand 07.12.2026 · Release auf Prod am 07.12.2026 (Backend Railway, dann Frontend Vercel). Keine Migration, keine Datenänderung.

## Anlass

SIMPL-Karte „Probleme bei Märkte“ und Meeting vom 24.11.2026. Eine SM hat die Antworten eines tatsächlich besuchten Markts beim falschen Markt eingetragen. Dadurch gilt ein nicht besuchter Markt als erledigt.

**Gewünscht:**

- Der falsche Markt wird wieder geöffnet.
- Die Abgabe samt Antworten gehört dem richtigen Markt.
- Es ist eine reine Admin-Funktion: keine Selbstkorrektur durch Feldmitarbeiter, kein Antragsweg.

## Bedienung

Ort: `/admin/sm/durcharbeit-verplanung`, in der Marktliste des Monats.

1. Bei einem Markt mit Besuch in diesem Monat das Drei-Punkte-Menü rechts in der Zeile öffnen und **„Markt korrigieren“** wählen.
2. Den tatsächlich besuchten Markt wählen. Angeboten werden nur offene Märkte derselben Kampagne im selben Monat: nicht ausgenommen, nicht erledigt, kein laufender Besuch.
3. Die Vorschau zeigt:
   - welcher Markt wieder offen wird (oder erledigt bleibt, wenn es dort weitere Besuche gibt);
   - welcher Markt erledigt wird;
   - SM, Besuchszeit, Anzahl der Antworten und Fotos.
   - Ist der richtige Markt für eine andere SM geplant, gibt es einen Hinweis. Der Besuch bleibt bei der SM, die ihn gemacht hat; die Planung des Markts ändert sich nicht.
4. Begründung eingeben (mindestens 3 Zeichen) und **„Besuch umhängen“** klicken.

Die Funktion ist nur für Admin und SM-Admin verfügbar. Kundenzugänge sehen den Button nicht und bekommen vom Backend 403.

## Was technisch passiert

Backend: `backend/src/sm-SMDurcharbeit-visit-move.shared.ts`. Die Routen liegen in `backend/src/routes/sm-SMDurcharbeit-campaigns.ts`:

- `POST /admin/sm-smdurcharbeit-campaigns/targets/:targetId/move-visit/preview`
- `POST /admin/sm-smdurcharbeit-campaigns/targets/:targetId/move-visit` (verlangt `confirmation: "MOVE_SMDURCHARBEIT_VISIT"` sowie die Revisionen beider Monatsziele aus der Vorschau)

**Keine Migration.** Besuchsidentitäten sind per Trigger unveränderlich (`20261009133000_SMDurcharbeit_context_integrity`), deshalb wird nichts umgeschrieben. Stattdessen läuft alles in einer Transaktion. Gesperrt wird in derselben Reihenfolge wie überall: zuerst die Kampagne, dann beide Monatsziele.

1. **Neuer Besuch am richtigen Markt.** Er ist eine 1:1-Kopie mit diesem Inhalt:
   - Fragebogen-Abschnitte und Fragen, aktuelle Antworten mit Punkten, Optionen und Matrixzellen;
   - Abgabezeit und Besuchszeiten;
   - die Marktangaben des richtigen Markts.
2. **Fotos.** Die Foto-Metadaten werden auf die neuen Antworten kopiert und zeigen auf dieselben gespeicherten Dateien. Es wird kein Foto kopiert oder gelöscht.
3. **Zeit.** Die Besuchszeit wandert mit. Der alte Zeiteintrag bleibt in der Historie, zählt aber nicht mehr.
4. **Original.** Die falsche Abgabe wird ungültig gesetzt, genauso wie bei einer genehmigten SM-Löschanfrage. Sie bekommt den Status `invalidated` und den Grund „Falscher Markt, übertragen auf …“. Die Zeilen bleiben erhalten.
5. **Monatsstand und Verlauf.** Der Monatsstand beider Märkte wird neu berechnet. Beide Märkte bekommen einen Verlaufseintrag (`visit_moved_to_other_market` / `visit_moved_from_other_market`), der auf den jeweils anderen verweist.
6. **SM-Zuordnung.** Ist der richtige Markt für eine andere SM geplant, wird für die besuchende SM eine Monats-Zuordnung angelegt. Die Planung des Markts bleibt dabei unverändert.

**Abgelehnt wird die Korrektur, wenn:**

- der richtige Markt in einer anderen Kampagne oder einem anderen Monat liegt;
- er ausgenommen oder gelöscht ist;
- er in der Kampagne schon erledigt ist;
- dort gerade ein Besuch läuft;
- zum Besuch eine offene Anfrage der SM besteht (Zeit, Antwort, Löschung);
- sich der Stand seit der Vorschau geändert hat;
- die Rolle nicht Admin oder SM-Admin ist.

Abgeschlossene Monate und beendete Kampagnen sind **erlaubt**, weil falsche Märkte oft erst später auffallen. Jede Korrektur ist im Verlauf protokolliert.

## Tests (nur synthetische Daten, Wegwerf-PGlite)

- `npm run test:SMDurcharbeit-visit-move` (Backend): 6/6.
  - Vorschau ohne Änderungen.
  - Rechte, Begründung, veralteter Stand, erledigter Zielmarkt und andere Kampagne werden abgelehnt.
  - Umhängen samt Antworten, Foto, Zeit und Verlauf.
  - Der falsche Markt ist für die SM wieder offen und besuchbar.
  - Umhängen auf einen Markt einer anderen SM.
- Durcharbeit-Suite danach: nur die 6 vorbestehenden Fehler (`market-sm-user` 1, `markets` 1, `monthly` 3, `sm-user-backfill` 1).
- Browser-Vorschau: Backend `tests/SMDurcharbeit-visit-move-preview.ts` auf 4037, Frontend auf 3037.

## Marktliste: Aktionen und Filter

Im selben Release wurden die Zeilenaktionen der Marktliste (SM wechseln, Antworten prüfen, Markt korrigieren, Entwurf verwerfen, Marktstatus) in ein Drei-Punkte-Menü rechts je Zeile verschoben (`SMDurcharbeitRowMenu.tsx`). Suche, SM-Filter und Status-Tabs stehen jetzt gemeinsam in einer Werkzeugleiste direkt über der Liste. Ein aktiver SM-Filter ist blau markiert und lässt sich mit × entfernen.

## Offen

- **GM-Kontext:** Ob die Funktion auch dort kommt, ist laut Meeting noch zu spezifizieren und hier nicht gebaut.
- **Eva-Marias konkreter Fall:** Die echten Märkte sind unbekannt. Die Korrektur macht ein Admin selbst über die Oberfläche.
