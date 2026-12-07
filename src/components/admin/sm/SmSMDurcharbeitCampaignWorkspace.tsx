"use client";

import { useCustomerPageAccess } from "@/hooks/useCustomerPageAccess";

import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { CalendarDays, Check, ClipboardCheck, LoaderCircle, Search, UserRound, X } from "lucide-react";
import { AdminControlPortal, AdminDatePicker, AdminDropdown, AdminFilterControlStyles, SMDurcharbeitFilterTheme } from "@/components/admin/AdminFilterControls";
import { createSmManagementApi, requestSMDurcharbeitCampaign } from "@/lib/api/backend";
import { subscribeToAuthSessionChanges } from "@/lib/auth/sessionRegistry";
import type { SMDurcharbeitCampaign, SMDurcharbeitCampaignDraft, SMDurcharbeitCampaignOptions, SMDurcharbeitMonthlySummary, SMDurcharbeitPublicationPreview, SMDurcharbeitTarget } from "@/types/smSMDurcharbeitCampaign";
import { SMDurcharbeitVisitReview } from "./SMDurcharbeitVisitReview";
import { SmManagementDrawer } from "./SmFbManagementWorkspace";
import { SMDurcharbeitPlanningExport } from "./SMDurcharbeitPlanningExport";
import { SMDurcharbeitMonthlyReport } from "./SMDurcharbeitMonthlyReport";
import { SMDurcharbeitCampaignHistory } from "./SMDurcharbeitCampaignHistory";
import { SMDurcharbeitCampaignMarketsEditor } from "./SMDurcharbeitCampaignMarketsEditor";
import { filterSMDurcharbeitMarkets, updateSMDurcharbeitMarketSelection } from "@/lib/sm/SMDurcharbeitMarketSelection";
import styles from "./SMDurcharbeitCampaignWorkspace.module.css";
import { SMDurcharbeitQuestionnairePicker } from "./SMDurcharbeitQuestionnairePicker";
import { SMDurcharbeitOwnerTransfer } from "./SMDurcharbeitOwnerTransfer";
import { SMDurcharbeitQuestionnaireUpdate } from "./SMDurcharbeitQuestionnaireUpdate";
import { SMDurcharbeitVisitMove } from "./SMDurcharbeitVisitMove";
import { SMDurcharbeitRowMenu } from "./SMDurcharbeitRowMenu";
import type { SMDurcharbeitTransferPreview } from "@/types/smSMDurcharbeitTransfer";

const primary = styles.primary;
const secondary = styles.secondary;
const field = styles.field;
function today() { return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Vienna", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()); }
function monthName(month: string) { return new Intl.DateTimeFormat("de-AT", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${month}T12:00:00Z`)); }
function dateName(date: string) { return new Intl.DateTimeFormat("de-AT", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC" }).format(new Date(`${date}T12:00:00Z`)); }
type CampaignTone = "active" | "planned" | "paused" | "inactive" | "draft" | "archived";
/** Inactive = archived or past its end date; such campaigns live in the "Inaktiv" list like on FB Management. */
function campaignState(campaign: SMDurcharbeitCampaign): { label: string; tone: CampaignTone; inactive: boolean } {
  if (campaign.status === "draft") return { label: "Entwurf", tone: "draft", inactive: false };
  if (campaign.status === "archived") return { label: "Archiviert", tone: "archived", inactive: true };
  if (today() > campaign.endDate) return { label: "Inaktiv", tone: "inactive", inactive: true };
  if (campaign.status === "paused") return { label: "Pausiert", tone: "paused", inactive: false };
  if (today() < campaign.startDate) return { label: "Geplant", tone: "planned", inactive: false };
  return { label: "Aktiv", tone: "active", inactive: false };
}
const TARGET_FILTERS = [
  { value: "required", label: "Aktiv" }, { value: "open", label: "Offen" }, { value: "completed", label: "Erledigt" },
  { value: "waived", label: "Ausgenommen" }, { value: "all", label: "Alle" },
] as const;
type TargetFilter = (typeof TARGET_FILTERS)[number]["value"];
function campaignMonths(campaign: SMDurcharbeitCampaign) {
  const result: string[] = [];
  for (let date = new Date(`${campaign.startDate.slice(0, 7)}-01T12:00:00Z`); date.toISOString().slice(0, 7) <= campaign.endDate.slice(0, 7) && result.length < 24; date.setUTCMonth(date.getUTCMonth() + 1)) result.push(date.toISOString().slice(0, 10));
  return result;
}
function defaultMonth(campaign: SMDurcharbeitCampaign) {
  const months = campaignMonths(campaign), current = `${today().slice(0, 7)}-01`;
  if (months.includes(current)) return current;
  return current > (months[months.length - 1] ?? current) ? months[months.length - 1] ?? current : months[0] ?? current;
}
function Field({ label, children }: { label: string; children: ReactNode }) { return <div><p className="mb-1.5 text-[10px] font-semibold text-gray-500">{label}</p>{children}</div>; }
function CampaignDialog({ title, children, onClose, error }: { title: string; children: ReactNode; onClose: () => void; error: string | null }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [portalContainer, setPortalContainer] = useState<HTMLElement | null>(null);
  useEffect(() => { const dialog = ref.current; setPortalContainer(dialog); dialog?.showModal(); return () => { dialog?.close(); }; }, []);
  return <dialog ref={ref} aria-labelledby={titleId} onCancel={event => { event.preventDefault(); onClose(); }} className="m-auto max-h-[90dvh] w-[min(520px,calc(100vw-32px))] overflow-y-auto rounded-xl border border-black/[.06] bg-white p-5 shadow-2xl backdrop:bg-slate-950/20 [scrollbar-width:thin] [scrollbar-color:#d4d8de_transparent]">
    <header className="mb-4 flex items-center justify-between gap-3"><h2 id={titleId} className="text-[14px] font-semibold text-gray-900">{title}</h2><button type="button" onClick={onClose} aria-label="Dialog schließen" className="flex h-7 w-7 items-center justify-center rounded-lg bg-gray-50 text-gray-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"><X size={14} /></button></header>{error ? <p role="alert" className="mb-4 text-[11px] leading-relaxed text-red-700">{error}</p> : null}<AdminControlPortal container={portalContainer}>{children}</AdminControlPortal>
  </dialog>;
}

export function SmSMDurcharbeitCampaignWorkspace() {
  const { canWrite, canUpdate, isCustomer } = useCustomerPageAccess();
  const [campaigns, setCampaigns] = useState<SMDurcharbeitCampaign[]>([]), [options, setOptions] = useState<SMDurcharbeitCampaignOptions | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null), [month, setMonth] = useState(() => `${today().slice(0, 7)}-01`);
  const [draft, setDraft] = useState<SMDurcharbeitCampaignDraft | null>(null), [query, setQuery] = useState("");
  const [result, setResult] = useState<{ targets: SMDurcharbeitTarget[]; summary: SMDurcharbeitMonthlySummary } | null>(null);
  const [loading, setLoading] = useState(true), [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0), [preview, setPreview] = useState<SMDurcharbeitPublicationPreview | null>(null), [confirmOverlap, setConfirmOverlap] = useState(false);
  const [editTarget, setEditTarget] = useState<SMDurcharbeitTarget | null>(null), [editEligibility, setEditEligibility] = useState<"required" | "waived">("required"), [editScope, setEditScope] = useState("month");
  const [reason, setReason] = useState(""), [extend, setExtend] = useState(false), [endDate, setEndDate] = useState("");
  const [marketDisplay, setMarketDisplay] = useState({ key: "", count: 100 });
  const [targetDisplay, setTargetDisplay] = useState({ key: "", count: 100 });
  const [cancelTarget, setCancelTarget] = useState<SMDurcharbeitTarget | null>(null);
  // Admin correction of a visit recorded at the wrong market. Never offered to customer accounts.
  const [moveSource, setMoveSource] = useState<SMDurcharbeitTarget | null>(null);
  const [stateAction, setStateAction] = useState<SMDurcharbeitCampaign["status"] | null>(null);
  const [periodEdit, setPeriodEdit] = useState(false), [futureVersion, setFutureVersion] = useState("");
  const [marketEditor, setMarketEditor] = useState(false), [marketChain, setMarketChain] = useState("");
  const [view, setView] = useState("targets");
  const [review, setReview] = useState<{ campaignId: string; month: string; id: string } | null>(null);
  const closeReview = useCallback(() => setReview(null), []);
  const reviewApi = useMemo(() => createSmManagementApi(`/admin/sm-smdurcharbeit-campaigns/${selectedId}/review/${month}`, true), [selectedId, month]);
  const [targetFilter, setTargetFilter] = useState<TargetFilter>("required");
  const [showInactive, setShowInactive] = useState(false), [targetQuery, setTargetQuery] = useState(""), [smFilter, setSmFilter] = useState("");
  // A freshly imported campaign opens directly after publication (?campaign=<id>).
  const requestedCampaign = useRef<string | null>(typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("campaign"));
  const selectedRef = useRef<string | null>(null);
  const [changeSmTarget, setChangeSmTarget] = useState<SMDurcharbeitTarget | null>(null), [monthSm, setMonthSm] = useState("automatic");
  const [transfer, setTransfer] = useState(false);
  const pending = useRef(false), selected = campaigns.find(campaign => campaign.id === selectedId) ?? null;
  selectedRef.current = selectedId;
  const reload = useCallback(() => setReloadKey(key => key + 1), []);
  useEffect(() => subscribeToAuthSessionChanges(() => { setReview(null); setCampaigns([]); setOptions(null); setResult(null); setDraft(null); setSelectedId(null); setPreview(null); setMarketEditor(false); setChangeSmTarget(null); setMoveSource(null); reload(); }), [reload]);
  useEffect(() => {
    let current = true; setLoading(true);
    Promise.all([requestSMDurcharbeitCampaign<{ campaigns: SMDurcharbeitCampaign[] }>(""), requestSMDurcharbeitCampaign<SMDurcharbeitCampaignOptions>("/options")])
      .then(([list, options]) => {
        if (!current) return; setCampaigns(list.campaigns); setOptions(options); setError(null);
        if (selectedRef.current && list.campaigns.some(campaign => campaign.id === selectedRef.current)) return;
        const requested = requestedCampaign.current; requestedCampaign.current = null;
        const next = list.campaigns.find(campaign => campaign.id === requested)
          ?? list.campaigns.find(campaign => campaign.status === "published" && !campaignState(campaign).inactive)
          ?? list.campaigns.find(campaign => !campaignState(campaign).inactive) ?? list.campaigns[0] ?? null;
        setSelectedId(next?.id ?? null);
        if (next) { setMonth(defaultMonth(next)); setShowInactive(campaignState(next).inactive); }
      })
      .catch(error => { if (current) setError(error instanceof Error ? error.message : "Kampagnen konnten nicht geladen werden."); })
      .finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [reloadKey]);
  useEffect(() => {
    if (!selected || selected.status === "draft") { setResult(null); return; }
    let current = true; setResult(null);
    requestSMDurcharbeitCampaign<{ targets: SMDurcharbeitTarget[]; summary: SMDurcharbeitMonthlySummary }>(`/${selected.id}/targets?month=${encodeURIComponent(month)}`)
      .then(result => { if (current) setResult(result); }).catch(error => { if (current) setError(error instanceof Error ? error.message : "Monatsziele konnten nicht geladen werden."); });
    return () => { current = false; };
  }, [selected, month, reloadKey]);
  const act = async (action: () => Promise<void>) => {
    if (pending.current) return; pending.current = true; setBusy(true); setError(null);
    try { await action(); } catch (error) { setError(error instanceof Error ? error.message : "Die Änderung konnte nicht gespeichert werden."); }
    finally { pending.current = false; setBusy(false); }
  };
  const choose = (campaign: SMDurcharbeitCampaign) => {
    setReview(null);
    setSelectedId(campaign.id); setDraft(campaign.status === "draft" && (canWrite || canUpdate) ? { name: campaign.name, startDate: campaign.startDate, endDate: campaign.endDate, questionnaireVersionId: campaign.questionnaireVersionId, rosterDraft: campaign.rosterDraft, rosterSource: campaign.rosterSource ?? "registry" } : null);
    setMonth(defaultMonth(campaign)); setShowInactive(campaignState(campaign).inactive); setSmFilter(""); setTargetQuery(""); setError(null);
  };
  const rosterByMarket = useMemo(() => new Map(draft?.rosterDraft.map(row => [row.smMarketId, row]) ?? []), [draft?.rosterDraft]);
  const visibleMarkets = useMemo(() => filterSMDurcharbeitMarkets(options?.markets ?? [], marketChain, query), [options?.markets, marketChain, query]);
  const marketChains = [{ value: "", label: "Alle Handelsketten" }, ...[...new Set(options?.markets.map(row => row.chain).filter(Boolean) ?? [])].sort((a, b) => a.localeCompare(b, "de-AT")).map(value => ({ value, label: value }))];
  const marketDisplayKey = `${selectedId ?? "new"}:${marketChain}:${query}`;
  const marketDisplayCount = marketDisplay.key === marketDisplayKey ? marketDisplay.count : 100;
  const targetSearch = targetQuery.trim().toLocaleLowerCase("de-AT");
  const matchesFilter = (target: SMDurcharbeitTarget, filter: TargetFilter) => filter === "all" ? true : filter === "waived" ? target.eligibility === "waived"
    : target.eligibility === "required" && (filter === "required" || (filter === "completed" ? target.completed : !target.completed));
  const visibleTargets = result?.targets.filter(target => matchesFilter(target, targetFilter) && (!smFilter || (target.smUserId ?? "") === smFilter)
    && (!targetSearch || `${target.market.name} ${target.market.address} ${target.market.postalCode} ${target.market.city} ${target.smName}`.toLocaleLowerCase("de-AT").includes(targetSearch))) ?? [];
  const tabCounts = Object.fromEntries(TARGET_FILTERS.map(item => [item.value, result?.targets.filter(target => matchesFilter(target, item.value)).length ?? 0])) as Record<TargetFilter, number>;
  const smRows = useMemo(() => {
    const rows = new Map<string, { id: string; name: string; completed: number; total: number }>();
    for (const target of result?.targets ?? []) {
      if (target.eligibility !== "required") continue;
      const id = target.smUserId ?? "", row = rows.get(id) ?? { id, name: target.smName, completed: 0, total: 0 };
      row.total++; if (target.completed) row.completed++; rows.set(id, row);
    }
    return [...rows.values()].sort((a, b) => b.total - a.total || a.name.localeCompare(b.name, "de-AT"));
  }, [result]);
  const listedCampaigns = campaigns.filter(campaign => campaignState(campaign).inactive === showInactive);
  const targetDisplayKey = `${selectedId}:${month}:${targetFilter}:${smFilter}:${targetSearch}`;
  const targetDisplayCount = targetDisplay.key === targetDisplayKey ? targetDisplay.count : 100;
  const updateRoster = (marketId: string, checked = true) => {
    if (!draft) return;
    const next = new Map(draft.rosterDraft.map(row => [row.smMarketId, row]));
    if (!checked) next.delete(marketId); else next.set(marketId, { smMarketId: marketId, smUserId: options?.markets.find(market => market.id === marketId)?.assignedSmUserId ?? null });
    setDraft({ ...draft, rosterDraft: [...next.values()] });
  };
  const selectFiltered = (action: "include" | "exclude" | "only") => {
    if (!draft || !options) return;
    const ids = updateSMDurcharbeitMarketSelection(new Set(draft.rosterDraft.map(row => row.smMarketId)), visibleMarkets.map(row => row.id), action);
    setDraft({ ...draft, rosterDraft: [...ids].map(smMarketId => rosterByMarket.get(smMarketId) ?? { smMarketId, smUserId: options.markets.find(row => row.id === smMarketId)?.assignedSmUserId ?? null }) });
  };
  const saveDraft = async () => {
    if (!draft || !(selectedId ? canUpdate : canWrite)) return;
    await act(async () => {
      const response = await requestSMDurcharbeitCampaign<{ campaign: SMDurcharbeitCampaign }>(selected?.status === "draft" ? `/${selected.id}` : "", { ...draft, ...(selected?.status === "draft" ? { expectedRevision: selected.revision } : {}) }, selected?.status === "draft" ? "PATCH" : "POST");
      setSelectedId(response.campaign.id); setDraft(null); reload();
    });
  };
  const showPreview = () => { if (selected) void act(async () => { setPreview(await requestSMDurcharbeitCampaign<SMDurcharbeitPublicationPreview>(`/${selected.id}/preview`)); setConfirmOverlap(false); }); };
  const peopleById = new Map(options?.people.map(person => [person.id, `${person.firstName} ${person.lastName}`.trim()]));
  const editableMonths = selected ? campaignMonths(selected).filter(value => value >= `${today().slice(0, 7)}-01`) : [];
  const importedCampaign = selected?.rosterSource === "import";
  const monthDefaultSm = options?.people.find(person => person.id === (changeSmTarget?.campaignDefaultSmUserId ?? options?.markets.find(market => market.id === changeSmTarget?.market.id)?.assignedSmUserId));
  const state = selected ? campaignState(selected) : null;
  const switchable = Boolean(selected && canUpdate && ["published", "paused"].includes(selected.status) && selected.endDate >= today());
  const currentMonthStart = `${today().slice(0, 7)}-01`;
  const required = result?.summary.required ?? 0, completed = result?.summary.completed ?? 0;
  const pct = required ? Math.round((completed / required) * 100) : 0;
  const level = (value: number) => value >= 80 ? "high" : value > 0 ? "mid" : "low";
  const editableCurrent = Boolean(selected && canUpdate && ["published", "paused"].includes(selected.status) && selected.endDate >= today() && month >= currentMonthStart);
  return <SMDurcharbeitFilterTheme enabled><AdminFilterControlStyles /><SMDurcharbeitPlanningExport /><div className={styles.workspace}>
    {error ? <div className="mb-3 flex items-center justify-between gap-3 rounded-lg border border-red-100 bg-white px-4 py-3"><p role="alert" className="text-[11px] leading-relaxed text-red-700">{error}</p><button type="button" disabled={busy} onClick={reload} className={secondary}>Neu laden</button></div> : null}
    <div className={styles.fbShell}><div className={styles.fbInner}>
      <aside aria-label="Durcharbeit-Kampagnen" className={styles.fbList}>
        <div className={styles.fbListHeader}>
          <h2 className={styles.fbLabel}>Kampagnen</h2>
          <button type="button" className={styles.fbToggle} data-inactive={showInactive} aria-pressed={showInactive} onClick={() => setShowInactive(value => !value)}>{showInactive ? "Inaktiv" : "Aktiv"}</button>
        </div>
        <div className={styles.fbListScroll}>
          {loading && !campaigns.length ? <div role="status" className={`${styles.loading} motion-safe:animate-pulse`}><span className="sr-only">Kampagnen werden geladen</span>{[0, 1, 2].map(i => <div key={i} className={styles.loadingRow} />)}</div>
            : !listedCampaigns.length ? <p className={styles.empty}>{showInactive ? "Keine inaktiven Kampagnen." : "Keine aktiven Kampagnen. Neue Kampagnen über „Neue Kampagne“ importieren."}</p>
            : listedCampaigns.map(campaign => {
              const info = campaignState(campaign), isSelected = selectedId === campaign.id;
              const itemPct = isSelected && result && result.summary.required ? Math.round((result.summary.completed / result.summary.required) * 100) : null;
              return <button key={campaign.id} type="button" disabled={busy} aria-pressed={isSelected} onClick={() => choose(campaign)} className={styles.fbItem}>
                <span className={styles.fbItemTop}><span className={styles.fbItemName}><span className={styles.fbDot} data-tone={info.tone} /><span>{campaign.name}</span></span><span className={styles.fbItemTag}>{itemPct === null ? info.label : `${itemPct}%`}</span></span>
                {itemPct !== null ? <span className={styles.fbBar}><span style={{ width: `${itemPct}%` }} /></span> : null}
                <span className={styles.fbItemMeta}>{itemPct !== null && result ? `${result.summary.completed.toLocaleString("de-AT")} / ${result.summary.required.toLocaleString("de-AT")} · ` : ""}{dateName(campaign.startDate)} – {dateName(campaign.endDate)}{campaign.rosterSource === "import" ? " · Tourimport" : ""}</span>
              </button>;
            })}
        </div>
      </aside>
      <section className={styles.fbDetail} aria-label="Kampagnendetails">
        <div className={styles.fbCompactPicker}><AdminDropdown
          value={selectedId ?? ""}
          options={campaigns.map(campaign => ({ value: campaign.id, label: campaign.name, description: `${campaignState(campaign).label} · ${dateName(campaign.startDate)} – ${dateName(campaign.endDate)}` }))}
          onChange={id => { const campaign = campaigns.find(row => row.id === id); if (campaign) choose(campaign); }}
          ariaLabel="Durcharbeit-Kampagne auswählen" placeholder={loading ? "Kampagnen werden geladen…" : "Kampagne auswählen"} disabled={busy || loading || !campaigns.length} searchable
        /></div>
        {draft ? <div className={`${styles.surface} ${styles.draft}`}><h2 className={styles.draftHeading}><ClipboardCheck size={16} className="text-blue-600" />Kampagnenentwurf</h2><div className={styles.fields}><Field label="Name"><input aria-label="Kampagnenname" value={draft.name} onChange={event => setDraft({ ...draft, name: event.target.value })} className={field} /></Field><Field label="Fragebogen"><SMDurcharbeitQuestionnairePicker value={draft.questionnaireVersionId} questionnaires={options?.questionnaires ?? []} onChange={questionnaireVersionId => setDraft({ ...draft, questionnaireVersionId })} ariaLabel="Durcharbeit-Fragebogen" disabled={busy} /></Field><Field label="Beginn"><AdminDatePicker value={draft.startDate} onChange={startDate => setDraft({ ...draft, startDate })} ariaLabel="Kampagnenbeginn" /></Field><Field label="Ende"><AdminDatePicker value={draft.endDate} minDate={draft.startDate} onChange={endDate => setDraft({ ...draft, endDate })} ariaLabel="Kampagnenende" /></Field></div>
          {draft.rosterSource === "import" ? <p className="mt-5 border-t border-black/[.06] pt-4 text-[11px] leading-relaxed text-gray-600">{draft.rosterDraft.length} Märkte und ihre SMs stammen aus dem Tourimport und bleiben unverändert. Für eine andere Liste bitte über „Neue Kampagne“ neu importieren.</p> : <>
          <div className={styles.draftMarketsHeader}><h3 className="text-[12px] font-semibold text-gray-700">Märkte <span className="ml-1 text-gray-600">{draft.rosterDraft.length}</span></h3><div className="flex flex-wrap gap-2"><button type="button" disabled={busy || !options || !visibleMarkets.length} onClick={() => selectFiltered("include")} className={secondary}>{marketChain || query.trim() ? "Gefilterte Märkte auswählen" : "Alle Märkte auswählen"}</button>{marketChain || query.trim() ? <button type="button" disabled={busy || !visibleMarkets.length} onClick={() => selectFiltered("only")} className={secondary}>Nur diese Märkte</button> : null}<button type="button" disabled={busy || !visibleMarkets.length} onClick={() => selectFiltered("exclude")} className={secondary}>Auswahl aufheben</button></div></div>
          <p className="mt-2 text-[11px] text-gray-500">Der SM wird automatisch aus der gespeicherten Verplanung im Durcharbeit-Marktbestand übernommen.</p>
          <div className={styles.draftMarketFilters}><AdminDropdown value={marketChain} options={marketChains} onChange={setMarketChain} ariaLabel="Handelskette der Entwurfsmarktauswahl" placeholder="Alle Handelsketten" disabled={busy} /><label className={styles.search}><Search size={12} className="text-gray-600" /><input aria-label="Durcharbeit-Märkte suchen" value={query} onChange={event => setQuery(event.target.value)} placeholder="Markt, Adresse oder Verplanung suchen" className="min-w-0 flex-1 bg-transparent text-[11px] outline-none" /></label></div>
          <div className={styles.marketList}>{visibleMarkets.slice(0, marketDisplayCount).map(market => { const row = rosterByMarket.get(market.id); return <div key={market.id} className="flex flex-wrap items-center gap-3 border-b border-black/[.04] px-3 py-2.5 last:border-0"><input type="checkbox" aria-label={`${market.name} auswählen`} checked={Boolean(row)} disabled={busy} onChange={event => updateRoster(market.id, event.target.checked)} className="accent-blue-600" /><div className="min-w-[180px] flex-1"><p className="text-[11px] font-semibold text-gray-700">{market.name}</p><p className="mt-0.5 text-[10px] text-gray-600">{market.address} · {market.postalCode} {market.city}</p>{market.sourcePerson ? <p className="mt-0.5 text-[10px] text-gray-600">Verplanung: {market.sourcePerson}</p> : null}</div><p className={`text-[11px] ${market.assignedSmUserId && peopleById.has(market.assignedSmUserId) ? "text-gray-600" : "text-red-700"}`}>{market.assignedSmUserId && peopleById.get(market.assignedSmUserId) || "Keine gültige SM-ID hinterlegt"}</p></div>; })}{!visibleMarkets.length ? <p className="p-4 text-[11px] text-gray-600">Keine passenden Durcharbeit-Märkte.</p> : null}</div>
          {visibleMarkets.length > marketDisplayCount ? <button type="button" className={`${secondary} mt-3`} onClick={() => setMarketDisplay({ key: marketDisplayKey, count: marketDisplayCount + 100 })}>Weitere Märkte · {marketDisplayCount}/{visibleMarkets.length}</button> : null}
          </>}
          <footer className={styles.draftFooter}><button type="button" disabled={busy} onClick={() => setDraft(null)} className={secondary}>Abbrechen</button><button type="button" disabled={!(selectedId ? canUpdate : canWrite) || (busy || !draft.name.trim() || !draft.questionnaireVersionId)} onClick={() => void saveDraft()} className={primary}>{busy ? <LoaderCircle size={12} className="motion-safe:animate-spin" /> : <Check size={12} />}Entwurf speichern</button></footer>
        </div> : selected && state ? <div className={styles.fbCard}><div className={styles.fbCardInner}>
          <div className={styles.fbHead}>
            <div className="min-w-0">
              <h2 className={styles.fbTitle}>{selected.name}</h2>
              <div className={styles.fbSwitchRow}>
                <button type="button" role="switch" aria-checked={selected.status === "published" && !state.inactive} aria-label={selected.status === "paused" ? "Kampagne fortsetzen" : "Kampagne pausieren"} disabled={!switchable || busy} className={styles.fbSwitch}
                  onClick={() => { setStateAction(selected.status === "paused" ? "published" : "paused"); setReason(""); }}><span /></button>
                Kampagne aktiv
              </div>
            </div>
            <div className={styles.fbHeadMeta}>
              {selected.rosterSource === "import" ? <span className={styles.fbSource}>Tourimport</span> : null}
              <span className="inline-flex items-center gap-1"><CalendarDays size={11} />{dateName(selected.startDate)} – {dateName(selected.endDate)}</span>
              <span className={styles.fbPillStatus} data-tone={state.tone}>{state.label}</span>
            </div>
          </div>
          {selected.status === "draft" ? <>
            <p className="text-[12px] leading-6 text-gray-600">Der Entwurf ist für SMs noch nicht sichtbar. Vor der Veröffentlichung werden SM-Zuordnungen und Überschneidungen geprüft.</p>
            <div className={styles.fbStats}>
              <div className={styles.fbStat}><div className={styles.fbStatLabel}>Märkte</div><div className={styles.fbStatValue}>{selected.rosterDraft.length.toLocaleString("de-AT")}</div></div>
              <div className={styles.fbStat}><div className={styles.fbStatLabel}>Monate</div><div className={styles.fbStatValue}>{campaignMonths(selected).length}</div></div>
              <div className={styles.fbStat}><div className={styles.fbStatLabel}>SMs</div><div className={styles.fbStatValue}>{new Set(selected.rosterDraft.map(row => row.smUserId).filter(Boolean)).size}</div></div>
            </div>
            <div className={styles.fbActions}>
              <button type="button" onClick={() => choose(selected)} className={secondary} disabled={!canUpdate}>Bearbeiten</button>
              <button type="button" disabled={!canUpdate || busy} onClick={showPreview} className={primary}>Vorschau &amp; Veröffentlichen</button>
            </div>
          </> : <>
            <div>
              <div className={styles.fbProgressTop}>
                {result ? <><span className={styles.fbBig}>{completed.toLocaleString("de-AT")}</span><span className={styles.fbBigSub}>/ {required.toLocaleString("de-AT")} Märkte · {monthName(month)}</span><span className={styles.fbPct} data-level={level(pct)}>{pct}%</span></>
                  : <span className="h-8 w-48 rounded-lg bg-gray-100 motion-safe:animate-pulse"><span className="sr-only">Monatsstand wird geladen</span></span>}
              </div>
              <div className={styles.fbProgress} data-level={level(pct)}><span style={{ width: `${pct}%` }} /></div>
            </div>
            <div className={styles.fbStats} aria-live="polite">
              <div className={styles.fbMonth}><span className={styles.fbStatLabel}>Kampagnenmonat</span><AdminDropdown value={month} options={campaignMonths(selected).map(value => ({ value, label: monthName(value) }))} onChange={value => { setReview(null); setMonth(value); }} ariaLabel="Kampagnenmonat" placeholder="Monat auswählen" /></div>
              {[{ label: "Erledigt", value: result?.summary.completed, accent: true }, { label: "Offen", value: result ? result.summary.required - result.summary.completed : undefined },
                { label: "Ausgenommen", value: result?.summary.waived }, { label: "Tatsächliche Besuche", value: result?.summary.physicalVisits }].map(item =>
                <div key={item.label} className={styles.fbStat}><div className={styles.fbStatLabel}>{item.label}</div><div className={styles.fbStatValue} data-accent={Boolean(item.accent)}>{item.value === undefined ? "…" : item.value.toLocaleString("de-AT")}</div></div>)}
            </div>
            <div className={styles.fbRegion}>
              <div className={styles.fbRegionHead}><span className={styles.fbLabel}>Shelf Merchandiser</span><span className={styles.fbMuted}>{smRows.length} SMs · {monthName(month)}</span></div>
              {!result ? <div className="space-y-3 motion-safe:animate-pulse">{[0, 1, 2].map(i => <div key={i} className="h-3 rounded bg-gray-100" />)}</div>
                : !smRows.length ? <p className="text-[11px] text-gray-500">Keine aktiven Märkte in diesem Monat.</p>
                : smRows.map(row => { const value = row.total ? Math.round((row.completed / row.total) * 100) : 0; return <div key={row.id} className={styles.fbSmRow}>
                  <button type="button" className={styles.fbSmName} title={`Nur Märkte von ${row.name} anzeigen`} onClick={() => setSmFilter(current => current === row.id ? "" : row.id)}>{row.name}</button>
                  <div className={styles.fbSmBar} data-level={level(value)}><span style={{ width: `${value}%` }} /></div>
                  <span className={styles.fbSmValue}><span>{row.completed}/{row.total}</span><span>{value}%</span></span>
                </div>; })}
            </div>
            {selected.status !== "archived" ? <div className={styles.fbActions}>
              <button type="button" disabled={!canUpdate || busy || !options || !editableMonths.length || selected.endDate < today()} onClick={() => setMarketEditor(true)} className={secondary}>Märkte bearbeiten</button>
              {editableCurrent ? <button type="button" className={secondary} disabled={busy || !result?.targets.length} onClick={() => setTransfer(true)}>SM austauschen</button> : null}
              {month > currentMonthStart ? <button type="button" disabled={busy} onClick={() => { setPeriodEdit(true); setFutureVersion(""); setReason(""); }} className={secondary}>Fragebogen für diesen Monat</button> : null}
              <button type="button" disabled={!canUpdate || busy} onClick={() => { setExtend(true); setEndDate(selected.endDate); setReason(""); }} className={secondary}>Verlängern</button>
              <button type="button" disabled={!canUpdate || busy} onClick={() => { setStateAction("archived"); setReason(""); }} className={secondary}>Archivieren</button>
            </div> : null}
          </>}
        </div></div> : !loading ? <div className={styles.fbEmptyState}>{campaigns.length ? "Kampagne auswählen." : "Noch keine Durcharbeit-Kampagnen. Über „Neue Kampagne“ eine Tourliste importieren."}</div> : null}
      </section>
    </div></div>
    {selected && selected.status !== "draft" && !draft ? <section className={`${styles.fbMarkets} mt-3`} aria-label="Kampagnenmonat">
      <div className={styles.fbMarketsHead}>
        <div className={styles.fbMarketsHeadLeft}>
          <span className={styles.fbLabel}>Märkte im {monthName(month)}</span>
          <span className={styles.fbMuted}>{result ? `${result.targets.length} Märkte · ${result.summary.physicalVisits} Besuche` : "Wird geladen…"}</span>
        </div>
        <div className={styles.fbTabs} role="group" aria-label="Ansicht im Kampagnenmonat"><button type="button" aria-pressed={view === "targets"} onClick={() => setView("targets")}>Monatsziele</button><button type="button" aria-pressed={view === "visits"} onClick={() => setView("visits")}>Abgeschlossene Besuche</button></div>
      </div>
      <div className={styles.fbMarketsInner}>
        {view === "targets" ? <>
          {editableCurrent && selected ? <SMDurcharbeitQuestionnaireUpdate key={`${selected.id}:${month}`} campaignId={selected.id} campaignName={selected.name} month={month} revision={selected.revision} canUpdate={canUpdate} onUpdated={reload} onBusyChange={setBusy} /> : null}
          <div className={styles.fbFilterBar} role="search" aria-label="Märkte im Monat filtern">
            <label className={styles.fbSearch}><Search size={12} aria-hidden /><input aria-label="Märkte im Monat durchsuchen" value={targetQuery} onChange={event => setTargetQuery(event.target.value)} placeholder="Markt, Adresse oder Ort suchen" />
              {targetQuery ? <button type="button" className={styles.fbClear} aria-label="Suche leeren" onClick={() => setTargetQuery("")}><X size={11} aria-hidden /></button> : null}
            </label>
            <div className={styles.fbSmFilter} data-active={smFilter ? true : undefined}>
              <UserRound size={12} className={styles.fbSmIcon} aria-hidden />
              <AdminDropdown value={smFilter} options={[{ value: "", label: "Alle SMs" }, ...smRows.map(row => ({ value: row.id, label: row.name, description: `${row.total} ${row.total === 1 ? "Markt" : "Märkte"}` }))]} onChange={setSmFilter} ariaLabel="Nach SM filtern" placeholder="Alle SMs" searchable />
              {smFilter ? <button type="button" className={styles.fbClear} aria-label="SM-Filter entfernen" onClick={() => setSmFilter("")}><X size={11} aria-hidden /></button> : null}
            </div>
            <div className={`${styles.fbTabs} ${styles.fbStatusTabs}`} role="group" aria-label="Marktstatus">
              {TARGET_FILTERS.map(item => <button key={item.value} type="button" aria-pressed={targetFilter === item.value} onClick={() => setTargetFilter(item.value)}>{item.label}<span>{result ? tabCounts[item.value] : "…"}</span></button>)}
            </div>
          </div>
          {!result ? <div role="status" className={`${styles.loading} motion-safe:animate-pulse`}>{[0, 1, 2].map(id => <div key={id} className={styles.loadingRow} />)}</div>
            : <div className={styles.scrollRegion} role="region" aria-label="Monatsziele der Durcharbeit-Kampagne" tabIndex={0}>
              <ul className={styles.fbRows}>{visibleTargets.slice(0, targetDisplayCount).map(target => {
                const tone = target.eligibility === "waived" ? "waived" : target.completed ? "active" : target.draftVisitId ? "planned" : "neutral";
                return <li key={target.id} className={styles.fbRow}>
                  <span className={styles.fbRowDot} data-tone={tone} />
                  <div className={styles.fbRowMain}><div className={styles.fbRowName}>{target.market.name}</div><div className={styles.fbRowAddress}>{target.market.address} · {target.market.postalCode} {target.market.city}</div></div>
                  <span className={styles.fbRowSm}>{target.smName}{target.SMDurcharbeitSmOverride ? <small>Nur {monthName(target.month)}</small> : null}</span>
                  <span className={styles.fbRowCity}>{target.visitCount ? `${target.visitCount} ${target.visitCount === 1 ? "Besuch" : "Besuche"}` : target.market.city}</span>
                  <span className={styles.fbBadge}><span data-tone={tone}>{target.eligibility === "waived" ? "Ausgenommen" : target.completed ? "Erledigt" : target.draftVisitId ? "In Arbeit" : "Offen"}</span></span>
                  <SMDurcharbeitRowMenu label={`Aktionen für ${target.market.name}`} items={[
                    ...(selected.status !== "archived" && selected.endDate >= today() && target.month >= currentMonthStart && !target.completed && !target.draftVisitId ? [{ key: "sm", label: "SM wechseln", disabled: !canUpdate || busy, onSelect: () => { setChangeSmTarget(target); setMonthSm(target.SMDurcharbeitSmOverride ? target.smUserId ?? "automatic" : "automatic"); setReason(""); setError(null); } }] : []),
                    ...(target.latestSubmissionId ? [{ key: "review", label: "Antworten prüfen", onSelect: () => setReview({ campaignId: selected.id, month, id: target.latestSubmissionId! }) }] : []),
                    ...(!isCustomer && target.latestVisitId && target.completedThisMonth ? [{ key: "move", label: "Markt korrigieren", disabled: !canUpdate || busy, onSelect: () => { setMoveSource(target); setReason(""); setError(null); } }] : []),
                    ...(target.draftVisitId ? [{ key: "draft", label: "Entwurf verwerfen", disabled: !canUpdate || busy, onSelect: () => { setCancelTarget(target); setReason(""); } }] : []),
                    ...(selected.status !== "archived" && target.month >= currentMonthStart ? [{ key: "status", label: "Marktstatus", disabled: !canUpdate || busy, onSelect: () => { setEditTarget(target); setEditEligibility(target.eligibility); setEditScope("month"); setReason(""); } }] : []),
                  ]} />
                </li>;
              })}</ul>
              {visibleTargets.length > targetDisplayCount ? <div className="p-4"><button type="button" className={secondary} onClick={() => setTargetDisplay({ key: targetDisplayKey, count: targetDisplayCount + 100 })}>Weitere Märkte · {targetDisplayCount}/{visibleTargets.length}</button></div> : null}
              {!visibleTargets.length ? <p className={styles.empty}>Keine passenden Märkte in diesem Monat.</p> : null}
            </div>}
        </> : <SMDurcharbeitVisitReview key={`${selected.id}:${month}`} api={reviewApi} month={month} reloadKey={reloadKey} onOpen={id => setReview({ campaignId: selected.id, month, id })} />}
      </div>
    </section> : null}
    {selected && selected.status !== "draft" && !draft && result ? <div className="mt-3"><SMDurcharbeitMonthlyReport campaign={selected} month={month} targets={result.targets} reloadKey={reloadKey} /></div> : null}
    {selected && !draft ? <div className="mt-3"><SMDurcharbeitCampaignHistory campaignId={selected.id} revision={selected.revision + reloadKey} /></div> : null}
    {review && selectedId === review.campaignId && month === review.month ? <SmManagementDrawer key={`${review.campaignId}:${review.month}:${review.id}`} campaignReview id={review.id} api={reviewApi} onClose={closeReview} onSaved={reload} onTimeSaved={reload} /> : null}
    {preview ? <CampaignDialog error={error} title="Kampagne veröffentlichen" onClose={() => { if (!busy) setPreview(null); }}><p className="text-[12px] font-semibold text-gray-800">{preview.campaign.name}</p><p className="mt-2 text-[11px] leading-relaxed text-gray-500">{preview.marketCount} Märkte · {preview.months.map(monthName).join(", ")} · {preview.targetCount} Monatsziele</p>{preview.unresolved.length ? <p className="mt-4 text-[11px] text-red-700">{preview.unresolved.length} Märkten fehlt ein aktiver SM. {preview.rosterSource === "import" ? "Bitte die SM-Zuordnung des Tourimports prüfen." : "Bitte die Verplanung im Durcharbeit-Marktbestand prüfen."}</p> : null}{preview.overlapping.length || preview.legacy.length ? <label className="mt-4 flex items-start gap-2 text-[11px] leading-relaxed text-gray-600"><input type="checkbox" checked={confirmOverlap} onChange={event => setConfirmOverlap(event.target.checked)} className="mt-0.5 accent-blue-600" />{preview.overlapping.length} Überschneidungen mit Kampagnen und {preview.legacy.length} offenen datierten Einsätzen. Ich bestätige, dass dies separate Verpflichtungen sind.</label> : null}{preview.questionnaireRequiresActivation ? <p className="mt-3 text-[11px] text-blue-700">Der gewählte Fragebogen wird mit der Kampagne aktiviert.</p> : null}<p className="mt-4 text-[10px] leading-relaxed text-gray-600">Nach der Veröffentlichung sehen zugewiesene SMs ihre Märkte. Die Kampagne erzeugt keine geplanten Besuchstage oder Sollzeiten.</p><footer className="mt-5 flex justify-end gap-2"><button type="button" disabled={busy} onClick={() => setPreview(null)} className={secondary}>Abbrechen</button><button type="button" disabled={!canUpdate || (busy || Boolean(preview.unresolved.length) || Boolean((preview.overlapping.length || preview.legacy.length) && !confirmOverlap))} onClick={() => void act(async () => { await requestSMDurcharbeitCampaign(`/${preview.campaign.id}/publish`, { expectedRevision: preview.campaign.revision, previewToken: preview.previewToken, confirmOverlap }, "POST"); setPreview(null); reload(); })} className={primary}>Veröffentlichen</button></footer></CampaignDialog> : null}
    {editTarget ? <CampaignDialog error={error} title="Marktstatus bearbeiten" onClose={() => { if (!busy) setEditTarget(null); }}><p className="mb-4 text-[11px] text-gray-500">{editTarget.market.name} · {monthName(editTarget.month)}</p><div className="space-y-4"><Field label="Verpflichtung"><AdminDropdown value={editEligibility} options={[{ value: "required", label: "Besuch erforderlich" }, { value: "waived", label: "Markt ausnehmen" }]} onChange={value => setEditEligibility(value as "required" | "waived")} ariaLabel="Monatsverpflichtung" placeholder="Status" /></Field><Field label="Zeitraum"><AdminDropdown value={editScope} options={[{ value: "month", label: "Nur dieser Kalendermonat" }, { value: "future", label: "Ab diesem Kalendermonat" }]} onChange={setEditScope} ariaLabel="Änderungszeitraum" placeholder="Zeitraum" /></Field><Field label="Begründung"><input aria-label="Grund der Marktstatusänderung" value={reason} onChange={event => setReason(event.target.value)} className={field} /></Field></div><p className="mt-4 text-[10px] leading-relaxed text-gray-600">Laufende Entwürfe sind geschützt. Frühere Besuche behalten ihren ursprünglichen SM und ihre Antworten.</p><footer className="mt-5 flex justify-end gap-2"><button type="button" disabled={busy} onClick={() => setEditTarget(null)} className={secondary}>Abbrechen</button><button type="button" disabled={!canUpdate || (busy || reason.trim().length < 3)} onClick={() => void act(async () => { await requestSMDurcharbeitCampaign(`/targets/${editTarget.id}`, { expectedRevision: editTarget.revision, eligibility: editEligibility, scope: editScope, reason }, "PATCH"); setEditTarget(null); reload(); })} className={primary}>Speichern</button></footer></CampaignDialog> : null}
    {changeSmTarget && options ? <CampaignDialog error={error} title={`SM wechseln · ${monthName(changeSmTarget.month)}`} onClose={() => { if (!busy) setChangeSmTarget(null); }}>
      <p className="mb-4 text-[11px] text-gray-600">{changeSmTarget.market.name}</p>
      <div className="space-y-4">
        <Field label="Shelf Merchandiser"><AdminDropdown value={monthSm} options={[{ value: "automatic", label: importedCampaign ? "SM aus dem Tourimport verwenden" : "Marktstandard verwenden", description: monthDefaultSm ? `${monthDefaultSm.firstName} ${monthDefaultSm.lastName}` : "Kein aktiver Marktstandard" }, ...options.people.map(person => ({ value: person.id, label: `${person.firstName} ${person.lastName}` }))]} onChange={setMonthSm} ariaLabel="SM für diesen Durcharbeit-Monat" placeholder="SM auswählen" searchable disabled={busy} /></Field>
        <Field label="Begründung"><input aria-label="Grund des SM-Wechsels" value={reason} onChange={event => setReason(event.target.value)} className={field} /></Field>
      </div>
      <p className="mt-4 text-[11px] leading-relaxed text-gray-500">Gilt nur für {monthName(changeSmTarget.month)} in dieser Kampagne. Danach gilt wieder {importedCampaign ? "der SM aus dem Tourimport" : "der Marktstandard"}. Die Zuordnung im Marktbestand bleibt unverändert.</p>
      <footer className="mt-5 flex justify-end gap-2"><button type="button" disabled={busy} onClick={() => setChangeSmTarget(null)} className={secondary}>Abbrechen</button><button type="button" className={primary} disabled={!canUpdate || busy || reason.trim().length < 3 || (monthSm === "automatic" && !monthDefaultSm) || monthSm === (changeSmTarget.SMDurcharbeitSmOverride ? changeSmTarget.smUserId : "automatic")} onClick={() => void act(async () => { await requestSMDurcharbeitCampaign(`/targets/${changeSmTarget.id}/owner`, { expectedRevision: changeSmTarget.revision, SMDurcharbeitSmUserId: monthSm === "automatic" ? null : monthSm, reason }, "PATCH"); setChangeSmTarget(null); reload(); })}>SM speichern</button></footer>
    </CampaignDialog> : null}
    {cancelTarget?.draftVisitId ? <CampaignDialog error={error} title="Laufenden Entwurf verwerfen" onClose={() => { if (!busy) setCancelTarget(null); }}><p className="mb-4 text-[11px] leading-relaxed text-gray-500">{cancelTarget.market.name} · {monthName(cancelTarget.month)} · {cancelTarget.smName}</p><Field label="Begründung"><input value={reason} aria-label="Grund für das Verwerfen" onChange={event => setReason(event.target.value)} className={field} /></Field><p className="mt-4 text-[11px] leading-relaxed text-gray-500">Die noch nicht abgeschlossenen Antworten dieses Besuchs werden verworfen. Bereits abgeschlossene Besuche, ihr Monatsstand, Fotos und Zeiten bleiben erhalten. Dieser Schritt wird im Verlauf protokolliert.</p><footer className="mt-5 flex justify-end gap-2"><button type="button" disabled={busy} onClick={() => setCancelTarget(null)} className={secondary}>Abbrechen</button><button type="button" disabled={!canUpdate || (busy || reason.trim().length < 3)} onClick={() => void act(async () => { await requestSMDurcharbeitCampaign(`/targets/${cancelTarget.id}/cancel-draft`, { expectedRevision: cancelTarget.revision, visitId: cancelTarget.draftVisitId, reason, confirmation: "CANCEL_SMDURCHARBEIT_DRAFT" }, "POST"); setCancelTarget(null); reload(); })} className={primary}>Entwurf verwerfen</button></footer></CampaignDialog> : null}
    {moveSource && selected ? <CampaignDialog error={error} title="Besuch auf richtigen Markt umhängen" onClose={() => { if (!busy) setMoveSource(null); }}>
      <SMDurcharbeitVisitMove source={moveSource} targets={result?.targets ?? []} busy={busy} canUpdate={canUpdate} reason={reason} onReasonChange={setReason} onCancel={() => setMoveSource(null)}
        onConfirm={preview => void act(async () => { await requestSMDurcharbeitCampaign(`/targets/${moveSource.id}/move-visit`, { visitId: preview.visit.id, destinationTargetId: preview.destination.targetId,
          expectedRevision: preview.source.revision, expectedDestinationRevision: preview.destination.revision, reason, confirmation: "MOVE_SMDURCHARBEIT_VISIT" }, "POST"); setMoveSource(null); reload(); })} />
    </CampaignDialog> : null}
    {extend && selected ? <CampaignDialog error={error} title="Kampagne verlängern" onClose={() => { if (!busy) setExtend(false); }}><div className="space-y-4"><Field label="Neues Enddatum"><AdminDatePicker value={endDate} minDate={selected.endDate} onChange={setEndDate} ariaLabel="Neues Kampagnenende" /></Field><Field label="Begründung"><input aria-label="Grund der Verlängerung" value={reason} onChange={event => setReason(event.target.value)} className={field} /></Field>{selected.status === "paused" ? <p className="text-[11px] text-gray-500">Die Kampagne bleibt pausiert. Zum Freigeben anschließend Fortsetzen wählen.</p> : null}</div><p className="mt-4 text-[10px] text-gray-600">Bestehende Monate bleiben erhalten. Zusätzliche Monate beginnen mit leeren Antworten. Die SM-Zuordnung kommt {selected.rosterSource === "import" ? "aus dem Tourimport dieser Kampagne" : "aus dem Durcharbeit-Marktbestand"}.</p><footer className="mt-5 flex justify-end gap-2"><button type="button" disabled={busy} onClick={() => setExtend(false)} className={secondary}>Abbrechen</button><button type="button" disabled={!canUpdate || (busy || reason.trim().length < 3 || endDate <= selected.endDate)} onClick={() => void act(async () => { await requestSMDurcharbeitCampaign(`/${selected.id}/extend`, { expectedRevision: selected.revision, endDate, reason, reactivate: false }, "POST"); setExtend(false); reload(); })} className={primary}>Verlängern</button></footer></CampaignDialog> : null}
    {stateAction && selected ? <CampaignDialog error={error} title={stateAction === "archived" ? "Kampagne archivieren" : stateAction === "paused" ? "Kampagne pausieren" : "Kampagne fortsetzen"} onClose={() => { if (!busy) setStateAction(null); }}><Field label="Begründung"><input aria-label="Grund der Statusänderung" value={reason} onChange={event => setReason(event.target.value)} className={field} /></Field><p className="mt-3 text-[11px] leading-relaxed text-gray-500">{stateAction === "paused" ? "Die Kampagne wird für SM vollständig ausgeblendet, bis du sie über Fortsetzen wieder freigibst. " : stateAction === "published" ? "Die Kampagne wird für die zugewiesenen SM wieder sichtbar. " : ""}Der Verlauf, gespeicherte Antworten, Fotos und Zeiten bleiben erhalten.</p><footer className="mt-5 flex justify-end gap-2"><button type="button" disabled={busy} onClick={() => setStateAction(null)} className={secondary}>Abbrechen</button><button type="button" disabled={busy || reason.trim().length < 3} onClick={() => void act(async () => { await requestSMDurcharbeitCampaign(`/${selected.id}/state`, { expectedRevision: selected.revision, status: stateAction, reason }, "PATCH"); setStateAction(null); reload(); })} className={primary}>Bestätigen</button></footer></CampaignDialog> : null}
    {periodEdit && selected ? <CampaignDialog error={error} title={`Fragebogen · ${monthName(month)}`} onClose={() => { if (!busy) setPeriodEdit(false); }}><div className="space-y-4"><Field label="Neue veröffentlichte Version"><SMDurcharbeitQuestionnairePicker value={futureVersion} questionnaires={options?.questionnaires ?? []} onChange={setFutureVersion} ariaLabel="Zukünftiger Fragebogen" disabled={busy} releaseOnSave /></Field><Field label="Begründung"><input value={reason} aria-label="Grund des Fragebogenwechsels" onChange={event => setReason(event.target.value)} className={field} /></Field></div><p className="mt-3 text-[10px] leading-relaxed text-gray-600">Der Wechsel ist nur möglich, solange in diesem zukünftigen Monat noch kein Besuch gestartet wurde.</p><footer className="mt-5 flex justify-end gap-2"><button type="button" disabled={busy} onClick={() => setPeriodEdit(false)} className={secondary}>Abbrechen</button><button type="button" disabled={!canUpdate || (busy || !futureVersion || reason.trim().length < 3)} onClick={() => void act(async () => { const data = await requestSMDurcharbeitCampaign<{ periods: Array<{ id: string; month: string }> }>(`/${selected.id}/periods`); const period = data.periods.find(period => period.month === month); if (!period) throw new Error("Kalendermonat nicht gefunden."); await requestSMDurcharbeitCampaign(`/${selected.id}/periods/${period.id}/questionnaire`, { expectedRevision: selected.revision, questionnaireVersionId: futureVersion, reason }, "PATCH"); setPeriodEdit(false); reload(); })} className={primary}>Speichern</button></footer></CampaignDialog> : null}
    {marketEditor && selected && options && editableMonths.length ? <SMDurcharbeitCampaignMarketsEditor campaign={selected} options={options} months={editableMonths} initialMonth={editableMonths.includes(month) ? month : editableMonths[0]} onClose={() => setMarketEditor(false)} onSaved={() => { setMarketEditor(false); reload(); }} /> : null}
    {transfer && canUpdate && selected && options && result ? <SMDurcharbeitOwnerTransfer key={`${selected.id}:${month}`} context="campaign" campaignName={selected.name} month={month}
      rows={result.targets.map(target => ({ id: target.market.id, name: target.market.name, detail: `${target.market.address} · ${target.market.city}`, smUserId: target.smUserId, smName: target.smName,
        unavailableReason: target.completed ? "Bereits erledigt" : target.draftVisitId ? "Besuch läuft" : target.eligibility !== "required" ? "Markt ausgenommen" : null }))}
      people={options.people.map(person => ({ id: person.id, name: `${person.firstName} ${person.lastName}`.trim() }))} onClose={() => setTransfer(false)}
      onPreview={input => requestSMDurcharbeitCampaign<SMDurcharbeitTransferPreview>(`/${selected.id}/owners/preview`, { ...input, expectedRevision: selected.revision, month }, "POST")}
      onSave={async (input, previewToken) => { await requestSMDurcharbeitCampaign(`/${selected.id}/owners`, { ...input, expectedRevision: selected.revision, month, previewToken }, "PATCH"); setTransfer(false); reload(); }} /> : null}
  </div></SMDurcharbeitFilterTheme>;
}
