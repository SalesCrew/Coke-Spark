"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, ArrowLeft, ArrowRight, Check, FileSpreadsheet, LoaderCircle, Search, Upload, X } from "lucide-react";
import { useCustomerPageAccess } from "@/hooks/useCustomerPageAccess";
import { AdminDatePicker, AdminDropdown, AdminFilterControlStyles, SMDurcharbeitFilterTheme, type AdminDropdownOption } from "@/components/admin/AdminFilterControls";
import { requestSMDurcharbeitCampaign } from "@/lib/api/backend";
import { subscribeToAuthSessionChanges } from "@/lib/auth/sessionRegistry";
import {
  chooseTourSheet, emptyTourDecisions, parseTourRows, resolveTour, TOUR_FIELD_LABELS, TOUR_REQUIRED_FIELDS, tourColumnsComplete, tourRowsWithAddress,
  type TourColumns, type TourDecisions, type TourField, type TourMarketResolution, type TourMarketStatus, type TourSheet,
} from "@/lib/sm/SMDurcharbeitTourImport";
import type { SMDurcharbeitCampaign, SMDurcharbeitCampaignOptions, SMDurcharbeitPublicationPreview } from "@/types/smSMDurcharbeitCampaign";
import { SMDurcharbeitQuestionnairePicker } from "./SMDurcharbeitQuestionnairePicker";

const AC = "#2563EB", AC_BG = "rgba(37,99,235,0.06)", AC_BORDER = "rgba(37,99,235,0.20)";
const STEPS = [
  { id: 1, label: "Details", sub: "Name, Zeitraum & Fragebogen" },
  { id: 2, label: "Tourliste", sub: "Excel importieren" },
  { id: 3, label: "Märkte", sub: "Märkte zuordnen" },
  { id: 4, label: "SMs", sub: "Shelf Merchandiser zuordnen" },
  { id: 5, label: "Übersicht", sub: "Prüfen & erstellen" },
];
const FIELD_ORDER: TourField[] = ["chain", "name", "address", "postalCode", "city", "planner", "info"];
const STATUS_META: Record<TourMarketStatus, { label: string; color: string; bg: string }> = {
  matched: { label: "Zugeordnet", color: "#16a34a", bg: "rgba(22,163,74,0.08)" },
  review: { label: "Prüfen", color: "#d97706", bg: "rgba(217,119,6,0.1)" },
  unmatched: { label: "Ohne Treffer", color: "#DC2626", bg: "rgba(220,38,38,0.08)" },
  skipped: { label: "Ausgelassen", color: "rgba(0,0,0,0.45)", bg: "rgba(0,0,0,0.05)" },
  duplicate: { label: "Doppelt", color: "rgba(0,0,0,0.45)", bg: "rgba(0,0,0,0.05)" },
};
const label9: CSSProperties = { fontSize: 9, fontWeight: 700, color: "rgba(0,0,0,0.3)", letterSpacing: "0.09em", textTransform: "uppercase" };
const secondaryButton: CSSProperties = {
  display: "inline-flex", alignItems: "center", gap: 6, padding: "7px 14px", fontSize: 11, fontWeight: 600, borderRadius: 7, border: "none", cursor: "pointer",
  background: "linear-gradient(to bottom, #ffffff, #f5f5f5)", color: "rgba(0,0,0,0.6)",
  boxShadow: "inset 0 1px 0.6px rgba(255,255,255,0.9), inset 0 -1px 0 rgba(0,0,0,0.04), 0 0 0 1px rgba(0,0,0,0.10), 0 1px 4px rgba(0,0,0,0.07)",
};
const primaryButton: CSSProperties = {
  display: "inline-flex", alignItems: "center", gap: 6, padding: "9px 18px", fontSize: 12, fontWeight: 600, borderRadius: 8, border: "none", cursor: "pointer",
  color: "#fff", background: "linear-gradient(#2563EB,#1D4ED8)", boxShadow: "inset 0 1px .6px rgba(255,255,255,.33),0 0 0 1px #1E40AF,0 1px 6px rgba(37,99,235,.18)",
};
const disabledStyle = (style: CSSProperties, disabled: boolean): CSSProperties => disabled ? { ...style, opacity: 0.45, cursor: "not-allowed" } : style;

function today() { return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Vienna", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()); }
function quarterEnd(start: string) { const end = new Date(`${start}T12:00:00Z`); end.setUTCMonth(Math.floor(end.getUTCMonth() / 3) * 3 + 3, 0); return end.toISOString().slice(0, 10); }
function dateName(date: string) { return new Intl.DateTimeFormat("de-AT", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC" }).format(new Date(`${date}T12:00:00Z`)); }
function monthName(month: string) { return new Intl.DateTimeFormat("de-AT", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${month}T12:00:00Z`)); }
function columnLetter(index: number) { let result = "", n = index + 1; while (n > 0) { const rem = (n - 1) % 26; result = String.fromCharCode(65 + rem) + result; n = Math.floor((n - 1) / 26); } return result; }

async function readTourWorkbook(file: File): Promise<TourSheet[]> {
  const XLSX = await import("xlsx");
  const workbook = XLSX.read(await file.arrayBuffer(), { type: "array" });
  return workbook.SheetNames.map(name => ({
    name,
    rows: (XLSX.utils.sheet_to_json(workbook.Sheets[name]!, { header: 1, defval: "" }) as unknown[][])
      .map(row => row.map(cell => (cell == null ? "" : String(cell)))),
  }));
}

function Pill({ status, children }: { status: TourMarketStatus; children?: ReactNode }) {
  const meta = STATUS_META[status];
  return <span style={{ fontSize: 9, fontWeight: 600, padding: "2px 8px", borderRadius: 20, background: meta.bg, color: meta.color, whiteSpace: "nowrap" }}>{children ?? meta.label}</span>;
}
function Notice({ tone = "warn", children }: { tone?: "warn" | "error" | "info"; children: ReactNode }) {
  const color = tone === "error" ? "#DC2626" : tone === "info" ? AC : "#b45309";
  const bg = tone === "error" ? "rgba(220,38,38,0.06)" : tone === "info" ? AC_BG : "rgba(217,119,6,0.07)";
  return <div role={tone === "error" ? "alert" : undefined} style={{ display: "flex", alignItems: "flex-start", gap: 8, padding: "9px 12px", borderRadius: 8, background: bg, border: `1px solid ${bg}` }}>
    <AlertTriangle size={12} strokeWidth={2} color={color} style={{ flexShrink: 0, marginTop: 1 }} />
    <span style={{ fontSize: 11, color, fontWeight: 500, lineHeight: 1.5 }}>{children}</span>
  </div>;
}
function StepHeading({ title, sub }: { title: string; sub: string }) {
  return <div style={{ marginBottom: 22 }}>
    <h2 style={{ fontSize: 18, fontWeight: 700, color: "#1a1a1a", letterSpacing: "-0.02em", margin: 0 }}>{title}</h2>
    <p style={{ fontSize: 12, color: "rgba(0,0,0,0.42)", margin: "6px 0 0", lineHeight: 1.5 }}>{sub}</p>
  </div>;
}
function FieldLabel({ children }: { children: ReactNode }) {
  return <p style={{ fontSize: 10, fontWeight: 600, color: "rgba(0,0,0,0.5)", margin: "0 0 6px" }}>{children}</p>;
}

export function SMDurcharbeitCampaignImportWizard() {
  const router = useRouter();
  const { canWrite } = useCustomerPageAccess();
  const [step, setStep] = useState(1);
  const [options, setOptions] = useState<SMDurcharbeitCampaignOptions | null>(null), [loadError, setLoadError] = useState<string | null>(null);
  const [name, setName] = useState(""), [startDate, setStartDate] = useState(today), [endDate, setEndDate] = useState(() => quarterEnd(today()));
  const [questionnaireVersionId, setQuestionnaireVersionId] = useState("");
  const [fileName, setFileName] = useState(""), [sheets, setSheets] = useState<TourSheet[]>([]), [sheetName, setSheetName] = useState("");
  const [columns, setColumns] = useState<TourColumns>({}), [parsing, setParsing] = useState(false), [parseError, setParseError] = useState<string | null>(null);
  const [decisions, setDecisions] = useState<TourDecisions>(emptyTourDecisions);
  const [created, setCreated] = useState<SMDurcharbeitCampaign | null>(null), [preview, setPreview] = useState<SMDurcharbeitPublicationPreview | null>(null);
  const [confirmOverlap, setConfirmOverlap] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null);
  const pending = useRef(false);

  const load = useCallback(() => {
    setLoadError(null);
    requestSMDurcharbeitCampaign<SMDurcharbeitCampaignOptions>("/options")
      .then(setOptions).catch(cause => setLoadError(cause instanceof Error ? cause.message : "Märkte und SMs konnten nicht geladen werden."));
  }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => subscribeToAuthSessionChanges(() => { setOptions(null); setCreated(null); setPreview(null); load(); }), [load]);

  const sheet = sheets.find(row => row.name === sheetName) ?? null;
  const rows = useMemo(() => sheet && tourColumnsComplete(columns) ? parseTourRows(sheet.rows, columns) : [], [sheet, columns]);
  const resolution = useMemo(() => options && rows.length ? resolveTour(rows, options.markets, options.people, decisions) : null, [options, rows, decisions]);
  const peopleById = useMemo(() => new Map(options?.people.map(person => [person.id, `${person.firstName} ${person.lastName}`.trim()]) ?? []), [options]);
  const marketsById = useMemo(() => new Map(options?.markets.map(market => [market.id, market]) ?? []), [options]);

  const detailsValid = Boolean(name.trim() && questionnaireVersionId && startDate && endDate && startDate <= endDate);
  const importValid = rows.length > 0;
  const marketsValid = Boolean(resolution && resolution.counts.review === 0 && resolution.counts.unmatched === 0 && resolution.roster.length);
  const smsValid = Boolean(resolution?.counts.ready);
  const stepValid = [detailsValid, importValid, marketsValid, smsValid, true][step - 1] ?? false;

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setParsing(true); setParseError(null);
    try {
      const parsed = await readTourWorkbook(file);
      const chosen = chooseTourSheet(parsed);
      if (!chosen.sheet) throw new Error("Die Datei enthält keine Tabellenblätter.");
      setFileName(file.name); setSheets(parsed); setSheetName(chosen.sheet.name); setColumns(chosen.columns); setDecisions(emptyTourDecisions());
      setCreated(null); setPreview(null);
    } catch (cause) { setParseError(cause instanceof Error ? cause.message : "Die Datei konnte nicht gelesen werden."); }
    finally { setParsing(false); }
  };
  const chooseSheet = (next: string) => {
    const found = sheets.find(row => row.name === next);
    setSheetName(next); setColumns(found ? chooseTourSheet([found]).columns : {}); setDecisions(emptyTourDecisions());
  };

  const act = async (action: () => Promise<void>) => {
    if (pending.current) return; pending.current = true; setBusy(true); setError(null);
    try { await action(); } catch (cause) { setError(cause instanceof Error ? cause.message : "Die Kampagne konnte nicht gespeichert werden."); }
    finally { pending.current = false; setBusy(false); }
  };
  const draftBody = () => ({ name: name.trim(), startDate, endDate, questionnaireVersionId, rosterSource: "import", rosterDraft: resolution?.roster ?? [] });
  const saveDraft = async () => {
    // Re-saving after a change updates the same draft instead of creating a second one.
    const response = created
      ? await requestSMDurcharbeitCampaign<{ campaign: SMDurcharbeitCampaign }>(`/${created.id}`, { ...draftBody(), rosterSource: undefined, expectedRevision: created.revision }, "PATCH")
      : await requestSMDurcharbeitCampaign<{ campaign: SMDurcharbeitCampaign }>("", draftBody(), "POST");
    setCreated(response.campaign);
    return response.campaign;
  };
  const prepare = () => act(async () => {
    const campaign = await saveDraft();
    setPreview(await requestSMDurcharbeitCampaign<SMDurcharbeitPublicationPreview>(`/${campaign.id}/preview`)); setConfirmOverlap(false);
  });
  const publish = () => act(async () => {
    if (!preview) return;
    await requestSMDurcharbeitCampaign(`/${preview.campaign.id}/publish`, { expectedRevision: preview.campaign.revision, previewToken: preview.previewToken, confirmOverlap }, "POST");
    router.push(`/admin/sm/durcharbeit-verplanung?campaign=${encodeURIComponent(preview.campaign.id)}`);
  });
  const keepDraft = () => act(async () => { const campaign = await saveDraft(); router.push(`/admin/sm/durcharbeit-verplanung?campaign=${encodeURIComponent(campaign.id)}`); });
  // Any change after the draft was saved invalidates the reviewed publication preview.
  useEffect(() => { setPreview(null); }, [name, startDate, endDate, questionnaireVersionId, decisions, sheetName, columns]);

  if (!canWrite) return <div style={{ padding: 28 }}><Notice tone="error">Für diese Seite fehlt die Berechtigung zum Erstellen von Kampagnen.</Notice></div>;

  return <SMDurcharbeitFilterTheme enabled><AdminFilterControlStyles />
    <div style={{ display: "flex", flexDirection: "column", minHeight: "calc(100vh - 80px)", padding: 28, overflowX: "hidden" }}>
      <div style={{ display: "flex", flex: 1, minWidth: 0 }}>
        <nav aria-label="Schritte" style={{ width: 220, flexShrink: 0, background: "#fff", borderRadius: 14, border: "1px solid rgba(0,0,0,0.06)", boxShadow: "0 2px 12px rgba(0,0,0,0.05)", padding: "28px 16px", display: "flex", flexDirection: "column", gap: 4, alignSelf: "flex-start", position: "sticky", top: 28 }}>
          <span style={{ ...label9, color: "rgba(0,0,0,0.28)", padding: "0 8px", marginBottom: 10 }}>Schritte</span>
          {STEPS.map(item => {
            const done = item.id < step, current = item.id === step;
            return <button key={item.id} type="button" disabled={!done || busy} onClick={() => setStep(item.id)} aria-current={current ? "step" : undefined}
              style={{ display: "flex", alignItems: "center", gap: 12, padding: 10, borderRadius: 9, border: "none", textAlign: "left", cursor: done ? "pointer" : "default", background: current ? AC_BG : "transparent" }}>
              <span style={{ width: 26, height: 26, borderRadius: "50%", flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center", background: done || current ? AC : "rgba(0,0,0,0.07)" }}>
                {done ? <Check size={11} strokeWidth={2.5} color="#fff" /> : <span style={{ fontSize: 11, fontWeight: 700, color: current ? "#fff" : "rgba(0,0,0,0.4)" }}>{item.id}</span>}
              </span>
              <span><span style={{ display: "block", fontSize: 12, fontWeight: current ? 700 : 500, color: current || done ? "#1a1a1a" : "rgba(0,0,0,0.4)" }}>{item.label}</span>
                <span style={{ display: "block", fontSize: 10, color: "rgba(0,0,0,0.28)", marginTop: 1 }}>{item.sub}</span></span>
            </button>;
          })}
          <div style={{ margin: "16px 10px 0", height: 3, borderRadius: 99, background: "rgba(0,0,0,0.05)", overflow: "hidden" }}>
            <div style={{ height: "100%", borderRadius: 99, background: AC, width: `${((step - 1) / (STEPS.length - 1)) * 100}%`, transition: "width 0.35s cubic-bezier(0.4,0,0.2,1)" }} />
          </div>
          <span style={{ fontSize: 10, color: "rgba(0,0,0,0.28)", fontWeight: 500, padding: "4px 10px 0" }}>Schritt {step} von {STEPS.length}</span>
        </nav>
        <div style={{ flex: 1, minWidth: 0, paddingLeft: 20, display: "flex", flexDirection: "column", gap: 16 }}>
          <section style={{ background: "#fff", borderRadius: 14, border: `1px solid ${AC_BORDER}`, boxShadow: `0 2px 12px rgba(0,0,0,0.05), 0 0 0 3px ${AC_BG}`, padding: "32px 36px", flex: 1, minWidth: 0 }}>
            {loadError ? <div style={{ marginBottom: 16 }}><Notice tone="error">{loadError} <button type="button" onClick={load} style={{ ...secondaryButton, marginLeft: 8, padding: "3px 10px" }}>Neu laden</button></Notice></div> : null}
            {step === 1 ? <>
              <StepHeading title="Kampagnendetails" sub="Die Kampagne ist zwischen Beginn und Ende für die zugeordneten SMs sichtbar. Nach dem Enddatum ist sie automatisch inaktiv." />
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 18, maxWidth: 760 }}>
                <div style={{ gridColumn: "1 / -1" }}><FieldLabel>Name</FieldLabel>
                  <input aria-label="Kampagnenname" value={name} onChange={event => setName(event.target.value)} placeholder="z. B. Durcharbeit Q1 2027" maxLength={200}
                    style={{ width: "100%", height: 36, padding: "0 12px", fontSize: 12, borderRadius: 8, border: "1px solid rgba(0,0,0,0.1)", outline: "none" }} /></div>
                <div><FieldLabel>Beginn</FieldLabel><AdminDatePicker value={startDate} onChange={setStartDate} ariaLabel="Kampagnenbeginn" /></div>
                <div><FieldLabel>Ende</FieldLabel><AdminDatePicker value={endDate} minDate={startDate} onChange={setEndDate} ariaLabel="Kampagnenende" /></div>
                <div style={{ gridColumn: "1 / -1" }}><FieldLabel>Fragebogen</FieldLabel>
                  <SMDurcharbeitQuestionnairePicker value={questionnaireVersionId} questionnaires={options?.questionnaires ?? []} onChange={setQuestionnaireVersionId} ariaLabel="Durcharbeit-Fragebogen" disabled={!options} /></div>
              </div>
              {startDate > endDate ? <div style={{ marginTop: 16 }}><Notice tone="error">Das Enddatum liegt vor dem Beginn.</Notice></div> : null}
            </> : null}

            {step === 2 ? <>
              <StepHeading title="Tourliste importieren" sub="Excel mit Vertriebstyp, Firma/Betrieb, Straße, PLZ, Ort und Verplanung. Marktnamen dürfen fehlen; dann wird über die Adresse zugeordnet." />
              {!sheets.length ? <label onDragOver={event => event.preventDefault()} onDrop={event => { event.preventDefault(); void onFile(event.dataTransfer.files[0]); }}
                style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 12, padding: "46px 20px", borderRadius: 14, border: `1.5px dashed ${AC_BORDER}`, background: AC_BG, cursor: "pointer", textAlign: "center" }}>
                <span style={{ width: 44, height: 44, borderRadius: 12, background: "#fff", display: "flex", alignItems: "center", justifyContent: "center", boxShadow: "0 1px 4px rgba(0,0,0,0.08)" }}>
                  {parsing ? <LoaderCircle size={18} color={AC} className="motion-safe:animate-spin" /> : <FileSpreadsheet size={18} color={AC} />}
                </span>
                <span style={{ fontSize: 13, fontWeight: 600, color: "#1a1a1a" }}>{parsing ? "Datei wird gelesen…" : "Excel-Datei hier ablegen"}</span>
                <span style={{ fontSize: 11, color: "rgba(0,0,0,0.35)" }}>oder klicken zum Auswählen · .xlsx, .xls, .csv</span>
                <span style={secondaryButton}><Upload size={11} />Datei auswählen</span>
                <input aria-label="Tourliste auswählen" type="file" accept=".xlsx,.xls,.csv" style={{ display: "none" }} onChange={event => { void onFile(event.target.files?.[0]); event.target.value = ""; }} />
              </label> : <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 14px", borderRadius: 10, background: "rgba(0,0,0,0.02)", border: "1px solid rgba(0,0,0,0.06)" }}>
                  <FileSpreadsheet size={13} color="rgba(0,0,0,0.45)" />
                  <span style={{ fontSize: 12, fontWeight: 600, color: "#1a1a1a", flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{fileName}</span>
                  <div style={{ width: 220 }}><AdminDropdown value={sheetName} options={sheets.map(row => ({ value: row.name, label: row.name, description: `${Math.max(row.rows.length - 1, 0)} Zeilen` }))} onChange={chooseSheet} ariaLabel="Tabellenblatt" placeholder="Tabellenblatt" /></div>
                  <button type="button" aria-label="Andere Datei wählen" onClick={() => { setSheets([]); setSheetName(""); setColumns({}); setFileName(""); setDecisions(emptyTourDecisions()); }} style={{ ...secondaryButton, padding: 6 }}><X size={12} /></button>
                </div>
                <div>
                  <p style={{ ...label9, margin: "0 0 8px" }}>Spaltenzuweisung</p>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))", gap: 10 }}>
                    {FIELD_ORDER.map(field => {
                      const header = sheet?.rows[0] ?? [];
                      const optionsForField: AdminDropdownOption[] = [{ value: "", label: TOUR_REQUIRED_FIELDS.includes(field) ? "Nicht zugewiesen" : "Nicht verwenden" },
                        ...header.map((cell, index) => ({ value: String(index), label: `${columnLetter(index)} · ${cell || "(leer)"}` }))];
                      const missing = TOUR_REQUIRED_FIELDS.includes(field) && columns[field] === undefined;
                      return <div key={field}><FieldLabel>{TOUR_FIELD_LABELS[field]}{TOUR_REQUIRED_FIELDS.includes(field) ? " *" : ""}</FieldLabel>
                        <AdminDropdown value={columns[field] === undefined ? "" : String(columns[field])} options={optionsForField} ariaLabel={`Spalte für ${TOUR_FIELD_LABELS[field]}`} placeholder="Spalte wählen"
                          onChange={value => { setColumns(current => { const next = { ...current }; if (value === "") delete next[field]; else next[field] = Number(value); return next; }); setDecisions(emptyTourDecisions()); }} />
                        {missing ? <p style={{ fontSize: 10, color: "#DC2626", margin: "4px 0 0" }}>Pflichtspalte</p> : null}
                      </div>;
                    })}
                  </div>
                </div>
                {sheet ? <div style={{ border: "1px solid rgba(0,0,0,0.08)", borderRadius: 12, overflow: "auto", maxHeight: 300 }}>
                  <table style={{ borderCollapse: "collapse", fontSize: 10, minWidth: "100%" }}>
                    <thead><tr>{(sheet.rows[0] ?? []).map((cell, index) => {
                      const field = FIELD_ORDER.find(key => columns[key] === index);
                      return <th key={index} style={{ position: "sticky", top: 0, background: field ? AC_BG : "#f8f8f8", color: field ? AC : "rgba(0,0,0,0.55)", padding: "6px 8px", textAlign: "left", whiteSpace: "nowrap", borderBottom: "1px solid rgba(0,0,0,0.08)" }}>
                        {columnLetter(index)} · {cell || "(leer)"}{field ? <span style={{ display: "block", fontSize: 8, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.06em" }}>{TOUR_FIELD_LABELS[field]}</span> : null}</th>;
                    })}</tr></thead>
                    <tbody>{sheet.rows.slice(1, 9).map((row, rowIndex) => <tr key={rowIndex}>{(sheet.rows[0] ?? []).map((_cell, index) => <td key={index} style={{ padding: "4px 8px", borderBottom: "1px solid rgba(0,0,0,0.04)", whiteSpace: "nowrap", color: row[index] ? "#374151" : "rgba(0,0,0,0.2)" }}>{row[index] || "–"}</td>)}</tr>)}</tbody>
                  </table>
                </div> : null}
                {tourColumnsComplete(columns) ? <p style={{ fontSize: 11, color: "rgba(0,0,0,0.5)", margin: 0 }}>{rows.length} Zeilen erkannt.</p>
                  : <Notice>Bitte Straße, PLZ, Ort und Verplanung zuweisen.</Notice>}
              </div>}
              {parseError ? <div style={{ marginTop: 12 }}><Notice tone="error">{parseError}</Notice></div> : null}
            </> : null}

            {step === 3 && resolution && options ? <MarketStep resolution={resolution} rows={rows} options={options} marketsById={marketsById} decisions={decisions} setDecisions={setDecisions} /> : null}
            {step === 4 && resolution && options ? <PlannerStep resolution={resolution} options={options} peopleById={peopleById} marketsById={marketsById} decisions={decisions} setDecisions={setDecisions} /> : null}
            {step === 5 && resolution && options ? <>
              <StepHeading title="Übersicht" sub="Erst nach dem Veröffentlichen sehen die SMs ihre Märkte. Der Durcharbeit-Marktbestand und laufende Kampagnen bleiben unverändert." />
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 18 }}>
                {[{ label: "Kampagne", value: name.trim() }, { label: "Zeitraum", value: `${dateName(startDate)} – ${dateName(endDate)}` }, { label: "Märkte", value: resolution.roster.length.toLocaleString("de-AT") },
                  { label: "SMs", value: new Set(resolution.roster.map(row => row.smUserId)).size.toLocaleString("de-AT") }, { label: "Ausgelassen", value: (resolution.counts.skipped + resolution.counts.duplicate).toLocaleString("de-AT") }]
                  .map(item => <div key={item.label} style={{ flex: "1 1 140px", padding: "13px 12px", borderRadius: 10, background: "rgba(0,0,0,0.02)", border: "1px solid rgba(0,0,0,0.045)" }}>
                    <div style={{ ...label9, fontSize: 8, color: "rgba(0,0,0,0.25)", marginBottom: 7 }}>{item.label}</div>
                    <div style={{ fontSize: 15, fontWeight: 700, color: "#1a1a1a", letterSpacing: "-0.02em", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{item.value}</div>
                  </div>)}
              </div>
              <div style={{ padding: "14px 16px", borderRadius: 10, background: "rgba(0,0,0,0.025)", border: "1px solid rgba(0,0,0,0.05)" }}>
                <p style={{ ...label9, margin: "0 0 12px" }}>Märkte je Shelf Merchandiser</p>
                {[...resolution.roster.reduce((map, row) => map.set(row.smUserId ?? "", (map.get(row.smUserId ?? "") ?? 0) + 1), new Map<string, number>())]
                  .sort((a, b) => b[1] - a[1]).map(([id, count]) => <div key={id} style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10 }}>
                    <span style={{ fontSize: 11, color: "rgba(0,0,0,0.55)", fontWeight: 500, width: 180, flexShrink: 0 }}>{peopleById.get(id) ?? "Ohne SM"}</span>
                    <div style={{ flex: 1, height: 4, borderRadius: 99, background: "rgba(0,0,0,0.06)", overflow: "hidden" }}><div style={{ width: `${(count / resolution.roster.length) * 100}%`, height: "100%", background: AC, borderRadius: 99 }} /></div>
                    <span style={{ fontSize: 11, fontWeight: 600, color: "rgba(0,0,0,0.5)", width: 40, textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{count}</span>
                  </div>)}
              </div>
              {preview ? <div style={{ marginTop: 18, display: "flex", flexDirection: "column", gap: 10 }}>
                <Notice tone="info">{preview.marketCount} Märkte · {preview.months.map(monthName).join(", ")} · {preview.targetCount} Monatsziele. Der Entwurf ist gespeichert und für SMs noch nicht sichtbar.</Notice>
                {preview.unresolved.length ? <Notice tone="error">{preview.unresolved.length} Märkten fehlt ein aktiver SM. Bitte im Schritt SMs prüfen.</Notice> : null}
                {preview.overlapping.length || preview.legacy.length ? <label style={{ display: "flex", alignItems: "flex-start", gap: 8, fontSize: 11, color: "rgba(0,0,0,0.6)", lineHeight: 1.5 }}>
                  <input type="checkbox" checked={confirmOverlap} onChange={event => setConfirmOverlap(event.target.checked)} style={{ marginTop: 2, accentColor: AC }} />
                  {new Set(preview.overlapping.map(row => row.marketId)).size} Märkte sind im selben Zeitraum bereits in {[...new Set(preview.overlapping.map(row => row.name))].join(", ") || "keiner Kampagne"}; {preview.legacy.length} offene datierte Einsätze. Ich bestätige, dass dies separate Verpflichtungen sind.
                </label> : null}
                {preview.questionnaireRequiresActivation ? <Notice tone="info">Der gewählte Fragebogen wird mit der Kampagne aktiviert.</Notice> : null}
              </div> : null}
            </> : null}
            {error ? <div style={{ marginTop: 16 }}><Notice tone="error">{error}</Notice></div> : null}
          </section>
          <footer style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, paddingBottom: 4 }}>
            <button type="button" disabled={busy} onClick={() => step > 1 ? setStep(step - 1) : router.push("/admin/sm/durcharbeit-verplanung")} style={disabledStyle({ ...secondaryButton, padding: "9px 18px", fontSize: 12 }, busy)}>
              <ArrowLeft size={13} />{step === 1 ? "Abbrechen" : "Zurück"}
            </button>
            {step < 5 ? <button type="button" disabled={!stepValid || !options} onClick={() => setStep(step + 1)} style={disabledStyle(primaryButton, !stepValid || !options)}>Weiter<ArrowRight size={13} /></button>
              : <div style={{ display: "flex", gap: 8 }}>
                <button type="button" disabled={busy || !smsValid} onClick={() => void keepDraft()} style={disabledStyle({ ...secondaryButton, padding: "9px 18px", fontSize: 12 }, busy || !smsValid)}>Als Entwurf speichern</button>
                {preview ? <button type="button" disabled={busy || Boolean(preview.unresolved.length) || Boolean((preview.overlapping.length || preview.legacy.length) && !confirmOverlap)} onClick={() => void publish()}
                  style={disabledStyle(primaryButton, busy || Boolean(preview.unresolved.length) || Boolean((preview.overlapping.length || preview.legacy.length) && !confirmOverlap))}>{busy ? <LoaderCircle size={13} className="motion-safe:animate-spin" /> : <Check size={13} />}Veröffentlichen</button>
                  : <button type="button" disabled={busy || !smsValid} onClick={() => void prepare()} style={disabledStyle(primaryButton, busy || !smsValid)}>{busy ? <LoaderCircle size={13} className="motion-safe:animate-spin" /> : null}Kampagne prüfen</button>}
              </div>}
          </footer>
        </div>
      </div>
    </div>
  </SMDurcharbeitFilterTheme>;
}

type MarketsById = Map<string, SMDurcharbeitCampaignOptions["markets"][number]>;
type Resolution = NonNullable<ReturnType<typeof resolveTour>>;
const MARKET_FILTERS: Array<{ value: "open" | TourMarketStatus | "all"; label: string }> = [
  { value: "open", label: "Offen" }, { value: "all", label: "Alle" }, { value: "matched", label: "Zugeordnet" },
  { value: "skipped", label: "Ausgelassen" }, { value: "duplicate", label: "Doppelt" },
];

function MarketStep({ resolution, rows, options, marketsById, decisions, setDecisions }: {
  resolution: Resolution; rows: ReturnType<typeof parseTourRows>; options: SMDurcharbeitCampaignOptions; marketsById: MarketsById;
  decisions: TourDecisions; setDecisions: (update: (current: TourDecisions) => TourDecisions) => void;
}) {
  const open = resolution.counts.review + resolution.counts.unmatched;
  const [filter, setFilter] = useState<(typeof MARKET_FILTERS)[number]["value"]>(open ? "open" : "all");
  const [query, setQuery] = useState(""), [limit, setLimit] = useState(120), [editing, setEditing] = useState<string | null>(null);
  const search = query.trim().toLocaleLowerCase("de-AT");
  const visible = resolution.markets.filter(row => (filter === "all" || (filter === "open" ? row.status === "review" || row.status === "unmatched" : row.status === filter))
    && (!search || `${row.row.chain} ${row.row.name} ${row.row.address} ${row.row.postalCode} ${row.row.city} ${row.row.planner} ${row.row.info}`.toLocaleLowerCase("de-AT").includes(search)));
  const allMarketOptions = useMemo(() => options.markets.map(market => ({ value: market.id, label: market.name, description: `${market.address} · ${market.postalCode} ${market.city}` })), [options.markets]);
  const marketOptionsFor = (row: TourMarketResolution): AdminDropdownOption[] => {
    const suggested = row.candidates.map(candidate => marketsById.get(candidate.marketId)).filter(Boolean).map(market => ({ value: market!.id, label: market!.name, description: `${market!.address} · ${market!.postalCode} ${market!.city}`, recommended: true }));
    const ids = new Set(suggested.map(option => option.value));
    return [...suggested, ...allMarketOptions.filter(option => !ids.has(option.value))];
  };
  const link = (row: TourMarketResolution, marketId: string) => { setDecisions(current => ({ ...current, markets: { ...current.markets, [row.row.addressKey]: marketId }, skips: { ...current.skips, [row.row.addressKey]: false } })); setEditing(null); };
  const toggleSkip = (row: TourMarketResolution) => setDecisions(current => ({ ...current, skips: { ...current.skips, [row.row.addressKey]: row.status !== "skipped" } }));
  const counts: Record<string, number> = { open, all: resolution.counts.total, matched: resolution.counts.matched, skipped: resolution.counts.skipped, duplicate: resolution.counts.duplicate };
  return <>
    <StepHeading title="Märkte zuordnen" sub="Jede Zeile wird mit dem Durcharbeit-Marktbestand abgeglichen (Adresse, PLZ, Ort, Name, Kette). Eine manuelle Zuordnung gilt für alle Zeilen mit derselben Adresse." />
    <div style={{ display: "flex", gap: 8, marginBottom: 16, flexWrap: "wrap" }}>
      {[{ label: "Zugeordnet", value: resolution.counts.matched, color: "#16a34a" }, { label: "Prüfen", value: resolution.counts.review, color: "#d97706" }, { label: "Ohne Treffer", value: resolution.counts.unmatched, color: "#DC2626" },
        { label: "Ausgelassen", value: resolution.counts.skipped, color: "rgba(0,0,0,0.5)" }, { label: "Doppelt", value: resolution.counts.duplicate, color: "rgba(0,0,0,0.5)" }].map(item =>
        <div key={item.label} style={{ flex: "1 1 110px", padding: "12px", borderRadius: 10, background: "rgba(0,0,0,0.02)", border: "1px solid rgba(0,0,0,0.045)" }}>
          <div style={{ ...label9, fontSize: 8, color: "rgba(0,0,0,0.25)", marginBottom: 6 }}>{item.label}</div>
          <div style={{ fontSize: 18, fontWeight: 700, color: item.value ? item.color : "rgba(0,0,0,0.25)", letterSpacing: "-0.03em", lineHeight: 1 }}>{item.value}</div>
        </div>)}
    </div>
    {open ? <div style={{ marginBottom: 12 }}><Notice>{open} Zeilen brauchen eine Entscheidung: Markt aus dem Durcharbeit-Marktbestand wählen oder auslassen.</Notice></div> : null}
    <div style={{ background: "rgba(0,0,0,0.025)", border: "1px solid rgba(0,0,0,0.07)", borderRadius: 14, overflow: "hidden" }}>
      <div style={{ padding: "10px 14px", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
        <span style={label9}>Zeilen der Tourliste</span>
        <div role="group" aria-label="Zeilen filtern" style={{ display: "flex", gap: 3, background: "rgba(0,0,0,0.06)", borderRadius: 8, padding: 3 }}>
          {MARKET_FILTERS.map(item => <button key={item.value} type="button" aria-pressed={filter === item.value} onClick={() => { setFilter(item.value); setLimit(120); }}
            style={{ padding: "4px 10px", fontSize: 10, fontWeight: 600, borderRadius: 6, border: "none", cursor: "pointer", background: filter === item.value ? "#fff" : "transparent", color: filter === item.value ? "#1a1a1a" : "rgba(0,0,0,0.45)", boxShadow: filter === item.value ? "0 1px 3px rgba(0,0,0,0.08)" : "none" }}>
            {item.label} ({counts[item.value] ?? 0})</button>)}
        </div>
      </div>
      <div style={{ background: "#fff", margin: "0 8px 8px", borderRadius: 10, border: "1px solid rgba(0,0,0,0.06)", overflow: "hidden" }}>
        <label style={{ display: "flex", alignItems: "center", gap: 8, padding: "10px 14px", borderBottom: "1px solid rgba(0,0,0,0.05)" }}>
          <Search size={12} color="rgba(0,0,0,0.4)" />
          <input aria-label="Zeilen durchsuchen" value={query} onChange={event => { setQuery(event.target.value); setLimit(120); }} placeholder="Markt, Adresse, PLZ, Ort oder Verplanung suchen" style={{ flex: 1, border: "none", outline: "none", fontSize: 11, background: "transparent" }} />
        </label>
        {visible.slice(0, limit).map(row => {
          const market = row.marketId ? marketsById.get(row.marketId) : null, same = tourRowsWithAddress(rows, row.row.addressKey);
          const needsChoice = row.status === "review" || row.status === "unmatched";
          return <div key={row.row.rowNumber} style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 14px", borderBottom: "1px solid rgba(0,0,0,0.04)", flexWrap: "wrap" }}>
            <span style={{ fontSize: 9, fontWeight: 600, color: "rgba(0,0,0,0.3)", width: 30, fontVariantNumeric: "tabular-nums" }}>Z{row.row.rowNumber}</span>
            <div style={{ flex: "1 1 260px", minWidth: 0 }}>
              <div style={{ fontSize: 12, fontWeight: 650, color: "#1a1a1a", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{row.row.name || row.row.chain || "Ohne Marktname"}</div>
              <div style={{ fontSize: 10, color: "rgba(0,0,0,0.46)", marginTop: 3 }}>{row.row.address} · {row.row.postalCode} {row.row.city}{row.row.planner ? ` · ${row.row.planner}` : ""}</div>
              {row.row.info ? <div style={{ fontSize: 10, color: "#b45309", marginTop: 3 }}>Info: {row.row.info}</div> : null}
            </div>
            <ArrowRight size={12} color="rgba(0,0,0,0.25)" />
            <div style={{ flex: "1 1 260px", minWidth: 0 }}>
              {needsChoice || editing === row.row.addressKey ? <AdminDropdown value={row.source === "manual" ? row.marketId ?? "" : ""} options={marketOptionsFor(row)} onChange={value => link(row, value)}
                ariaLabel={`Markt für Zeile ${row.row.rowNumber} wählen`} placeholder={row.status === "review" ? `${row.candidates.length} mögliche Märkte – wählen` : "Markt aus dem Marktbestand wählen"} searchable />
                : market ? <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 11, fontWeight: 600, color: row.status === "skipped" || row.status === "duplicate" ? "rgba(0,0,0,0.4)" : "#1a1a1a", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{market.name}</div>
                  <div style={{ fontSize: 10, color: "rgba(0,0,0,0.42)", marginTop: 3 }}>{market.address} · {market.postalCode} {market.city}{row.source === "exact" ? " · identisch" : row.source === "manual" ? " · manuell" : ""}</div>
                </div> : <span style={{ fontSize: 10, color: "rgba(0,0,0,0.35)" }}>Kein Markt</span>}
              {row.duplicateOfRow ? <div style={{ fontSize: 10, color: "rgba(0,0,0,0.42)", marginTop: 3 }}>Gleicher Markt wie Zeile {row.duplicateOfRow}{row.plannerConflict ? " · andere Verplanung" : ""}</div> : null}
              {same > 1 && row.source === "manual" && row.status !== "duplicate" ? <div style={{ fontSize: 10, color: AC, marginTop: 3 }}>Gilt für {same} gleiche Zeilen</div> : null}
            </div>
            <Pill status={row.status}>{row.status === "skipped" && row.skipReason ? row.skipReason : undefined}</Pill>
            <div style={{ display: "flex", gap: 6 }}>
              {!needsChoice && row.status !== "duplicate" ? <button type="button" onClick={() => setEditing(editing === row.row.addressKey ? null : row.row.addressKey)} style={{ ...secondaryButton, padding: "4px 9px", fontSize: 10 }}>{editing === row.row.addressKey ? "Fertig" : "Ändern"}</button> : null}
              {row.status !== "duplicate" ? <button type="button" onClick={() => toggleSkip(row)} style={{ ...secondaryButton, padding: "4px 9px", fontSize: 10 }}>{row.status === "skipped" ? "Einbeziehen" : "Auslassen"}</button> : null}
            </div>
          </div>;
        })}
        {!visible.length ? <p style={{ padding: 24, textAlign: "center", fontSize: 11, color: "rgba(0,0,0,0.4)", margin: 0 }}>{filter === "open" ? "Alle Zeilen sind entschieden." : "Keine passenden Zeilen."}</p> : null}
        {visible.length > limit ? <div style={{ padding: 12 }}><button type="button" onClick={() => setLimit(limit + 120)} style={secondaryButton}>Weitere Zeilen · {limit}/{visible.length}</button></div> : null}
      </div>
    </div>
    {decisions && Object.keys(decisions.markets).length ? <p style={{ fontSize: 10, color: "rgba(0,0,0,0.4)", marginTop: 10 }}>{Object.keys(decisions.markets).length} manuelle Zuordnungen · neue Märkte werden hier nicht angelegt.</p> : null}
  </>;
}

function PlannerStep({ resolution, options, peopleById, marketsById, decisions, setDecisions }: {
  resolution: Resolution; options: SMDurcharbeitCampaignOptions; peopleById: Map<string, string>; marketsById: MarketsById;
  decisions: TourDecisions; setDecisions: (update: (current: TourDecisions) => TourDecisions) => void;
}) {
  const peopleOptions = (candidates: string[]): AdminDropdownOption[] => {
    const first = candidates.filter(id => peopleById.has(id)).map(id => ({ value: id, label: peopleById.get(id)!, recommended: true }));
    return [...first, ...options.people.filter(person => !candidates.includes(person.id)).map(person => ({ value: person.id, label: `${person.firstName} ${person.lastName}`.trim() }))];
  };
  const conflicts = resolution.markets.filter(row => row.status === "matched" && row.plannerConflict);
  return <>
    <StepHeading title="Shelf Merchandiser zuordnen" sub="Jede Verplanung aus der Tourliste wird einmal zugeordnet und gilt für alle ihre Märkte. Die Zuordnung gilt nur für diese Kampagne; der Durcharbeit-Marktbestand bleibt unverändert." />
    <div style={{ background: "rgba(0,0,0,0.025)", border: "1px solid rgba(0,0,0,0.07)", borderRadius: 14, overflow: "hidden" }}>
      <div style={{ padding: "10px 14px", display: "flex", justifyContent: "space-between" }}>
        <span style={label9}>Verplanung</span>
        <span style={{ fontSize: 9, fontWeight: 600, color: "rgba(0,0,0,0.35)" }}>{resolution.planners.length} Einträge · {resolution.counts.plannersOpen} offen</span>
      </div>
      <div style={{ background: "#fff", margin: "0 8px 8px", borderRadius: 10, border: "1px solid rgba(0,0,0,0.06)" }}>
        {resolution.planners.map(planner => <div key={planner.plannerKey} style={{ display: "flex", alignItems: "center", gap: 14, padding: "12px 14px", borderBottom: "1px solid rgba(0,0,0,0.04)", flexWrap: "wrap" }}>
          <span style={{ width: 7, height: 7, borderRadius: "50%", background: planner.smUserId ? "#16a34a" : planner.status === "ambiguous" ? "#d97706" : "#DC2626", flexShrink: 0 }} />
          <div style={{ flex: "1 1 220px", minWidth: 0 }}>
            <div style={{ fontSize: 12, fontWeight: 650, color: "#1a1a1a" }}>{planner.planner || "Ohne Verplanung"}</div>
            <div style={{ fontSize: 10, color: "rgba(0,0,0,0.42)", marginTop: 3 }}>{planner.rowCount} Märkte · {planner.source === "manual" ? "manuell gewählt" : planner.smUserId ? "automatisch erkannt" : planner.status === "ambiguous" ? "mehrere mögliche SMs" : "kein passender SM"}</div>
          </div>
          <div style={{ width: 260 }}>
            <AdminDropdown value={planner.smUserId ?? ""} options={peopleOptions(planner.candidates)} searchable ariaLabel={`SM für ${planner.planner}`} placeholder="SM wählen"
              onChange={value => setDecisions(current => ({ ...current, planners: { ...current.planners, [planner.plannerKey]: value } }))} />
          </div>
        </div>)}
      </div>
    </div>
    {conflicts.length ? <div style={{ marginTop: 18 }}>
      <p style={{ ...label9, margin: "0 0 8px" }}>Doppelte Märkte mit unterschiedlicher Verplanung</p>
      <div style={{ border: "1px solid rgba(0,0,0,0.07)", borderRadius: 12 }}>
        {conflicts.map(row => {
          const market = marketsById.get(row.marketId!), assigned = decisions.marketSms[row.marketId!] ?? resolution.roster.find(entry => entry.smMarketId === row.marketId)?.smUserId ?? "";
          return <div key={row.row.rowNumber} style={{ display: "flex", alignItems: "center", gap: 14, padding: "10px 14px", borderBottom: "1px solid rgba(0,0,0,0.04)", flexWrap: "wrap" }}>
            <div style={{ flex: "1 1 220px", minWidth: 0 }}><div style={{ fontSize: 12, fontWeight: 600 }}>{market?.name}</div><div style={{ fontSize: 10, color: "rgba(0,0,0,0.42)", marginTop: 3 }}>Zeile {row.row.rowNumber}: {row.row.planner} · weitere Zeilen mit anderer Verplanung</div></div>
            <div style={{ width: 260 }}><AdminDropdown value={assigned} options={peopleOptions([])} searchable ariaLabel={`SM für ${market?.name ?? "Markt"}`} placeholder="SM wählen"
              onChange={value => setDecisions(current => ({ ...current, marketSms: { ...current.marketSms, [row.marketId!]: value } }))} /></div>
          </div>;
        })}
      </div>
    </div> : null}
  </>;
}
