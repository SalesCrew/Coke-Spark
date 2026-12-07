"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { Check, ChevronRight, RotateCcw, Search } from "lucide-react";
import { AdminDropdown, AdminFilterControlStyles, SMDurcharbeitFilterTheme } from "@/components/admin/AdminFilterControls";
import { getAuthPrincipalKey, readAuthSession, subscribeAuthSession } from "@/lib/api/backend";
import { useSmSMDurcharbeitTargets } from "@/hooks/useSmSMDurcharbeitTargets";
import { smHomeDate } from "@/lib/sm/homeDashboard";
import { SMDurcharbeitTargetAction, SMDurcharbeitTargetProgress, SMDurcharbeitTourPeriod, SMDurcharbeitTours } from "@/lib/sm/SMDurcharbeitTargetView";
import type { SMDurcharbeitTarget } from "@/types/smSMDurcharbeitCampaign";

const ownerKey = () => getAuthPrincipalKey(readAuthSession());
const noOwner = () => null;
const focus = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600";

export function SmSMDurcharbeitTargets() {
  const owner = useSyncExternalStore(subscribeAuthSession, ownerKey, noOwner);
  return <TargetList key={owner ?? "signed-out"} />;
}

function TargetList() {
  const [campaignId, setCampaignId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [showExcluded, setShowExcluded] = useState(false);
  const [display, setDisplay] = useState({ key: "", count: 50 });
  const { state, loaded, error, reload } = useSmSMDurcharbeitTargets();
  const currentMonth = state?.currentMonth ?? `${smHomeDate().slice(0, 7)}-01`;
  // Only tours running today arrive here. Each tour is its own list with its own progress, like a GM campaign.
  const tours = useMemo(() => SMDurcharbeitTours(loaded?.targets ?? []), [loaded?.targets]);
  const tour = tours.find(row => row.campaignId === campaignId) ?? tours[0] ?? null;
  const targets = [...(tour?.targets ?? [])].sort((a, b) =>
    Number(a.eligibility === "waived") - Number(b.eligibility === "waived") || Number(a.completed) - Number(b.completed) || Number(Boolean(b.draftVisitId)) - Number(Boolean(a.draftVisitId)) || a.market.name.localeCompare(b.market.name, "de-AT") || a.id.localeCompare(b.id));
  const excludedCount = targets.filter(target => target.eligibility === "waived").length;
  const visibleTargets = targets.filter(target => (target.eligibility === "required" || showExcluded) && `${target.market.name} ${target.market.address} ${target.market.postalCode} ${target.market.city}`.toLocaleLowerCase("de-AT").includes(search.trim().toLocaleLowerCase("de-AT")));
  const displayKey = `${tour?.campaignId ?? ""}:${search}:${showExcluded}`;
  const displayCount = display.key === displayKey ? display.count : 50;
  const progress = SMDurcharbeitTargetProgress(targets);

  return <section aria-label="Durcharbeit der laufenden Kampagnen">
    <AdminFilterControlStyles />
    {tour ? <div className="mb-5 grid gap-3">
      {tours.length > 1 ? <div><p className="mb-1.5 text-[11px] font-medium text-gray-600">Kampagne</p><SMDurcharbeitFilterTheme enabled><AdminDropdown value={tour?.campaignId ?? ""} options={tours.map(row => ({ value: row.campaignId, label: `${row.name} · ${SMDurcharbeitTourPeriod(row)}` }))} onChange={setCampaignId} ariaLabel="Durcharbeit-Kampagne" placeholder="Kampagne" /></SMDurcharbeitFilterTheme></div> : null}
      <label className="flex min-h-11 items-center gap-2.5 rounded-lg border border-black/[.08] bg-white px-3 focus-within:border-blue-500">
        <Search size={16} className="shrink-0 text-gray-500" /><input aria-label="Durcharbeit-Markt suchen" value={search} onChange={event => setSearch(event.target.value)} placeholder="Markt oder Adresse suchen" className="min-w-0 flex-1 bg-transparent text-[16px] text-gray-800 sm:text-[12px] outline-none placeholder:text-gray-500" />
      </label>
      {excludedCount ? <label className="flex cursor-pointer items-center gap-2 text-[11px] text-gray-500"><input type="checkbox" checked={showExcluded} onChange={event => setShowExcluded(event.target.checked)} className="accent-blue-600" />Ausgenommene Märkte anzeigen ({excludedCount})</label> : null}
    </div> : null}

    {tour ? <div className="mb-5" aria-label="Kampagnenfortschritt" data-sm-durcharbeit-tour={tour.campaignId}>
      <div className="mb-2 flex items-baseline justify-between gap-3"><h2 className="min-w-0 truncate text-[13px] font-semibold text-gray-900">{tour.name}</h2><span className="shrink-0 text-[11px] tabular-nums text-gray-600">{progress.completed} von {progress.required} erledigt</span></div>
      <p className="mb-2 text-[11px] tabular-nums text-gray-600">{SMDurcharbeitTourPeriod(tour)}</p>
      {progress.required ? <div role="progressbar" aria-label={`Erledigte Märkte · ${tour.name}`} aria-valuemin={0} aria-valuemax={progress.required} aria-valuenow={progress.completed} className="h-1 overflow-hidden rounded-full bg-gray-200"><div className="h-full rounded-full bg-blue-600" style={{ width: `${progress.completed / progress.required * 100}%` }} /></div> : null}
    </div> : null}

    {error ? <div className="mb-4 rounded-xl bg-white p-4"><p role="alert" className="text-[12px] leading-5 text-red-700">{error}{loaded ? " Der letzte geladene Stand wird angezeigt." : ""}</p><button type="button" onClick={reload} className={`mt-2 flex min-h-10 items-center gap-2 rounded-lg text-[12px] font-semibold text-blue-700 ${focus}`}><RotateCcw size={14} />Erneut laden</button></div> : null}
    {!loaded && !error ? <div className="space-y-6 rounded-xl bg-white p-4" role="status"><span className="sr-only">Durcharbeit wird geladen</span>{[0, 1, 2].map(id => <div key={id} className="space-y-2 motion-safe:animate-pulse"><span className="block h-3 w-3/4 rounded bg-gray-100" /><span className="block h-2 w-1/2 rounded bg-gray-100" /></div>)}</div>
      : !loaded ? null
        : !tour ? <div className="rounded-xl bg-white px-4 py-8"><p className="text-[13px] font-semibold text-gray-800">Keine laufende Durcharbeit</p><p className="mt-1 text-[12px] leading-5 text-gray-600">Aktuell läuft keine Durcharbeit-Kampagne für dich.</p></div>
        : !visibleTargets.length ? <div className="rounded-xl bg-white px-4 py-8"><p className="text-[13px] font-semibold text-gray-800">{search.trim() ? "Keine passenden Märkte" : "Keine offenen Märkte"}</p><p className="mt-1 text-[12px] leading-5 text-gray-600">{search.trim() ? "Versuche einen anderen Marktnamen oder eine Adresse." : "In dieser Kampagne sind dir keine Märkte zugewiesen."}</p></div>
          : <ul className="overflow-hidden rounded-xl bg-white shadow-[0_2px_8px_rgba(0,0,0,.025)]">
            {visibleTargets.slice(0, displayCount).map(target => <TargetRow key={target.id} target={target} currentMonth={currentMonth} />)}
            {visibleTargets.length > displayCount ? <li className="px-4 py-2"><button type="button" onClick={() => setDisplay({ key: displayKey, count: displayCount + 50 })} className={`min-h-11 rounded-lg text-[12px] font-semibold text-blue-700 ${focus}`}>Weitere Märkte anzeigen · {displayCount}/{visibleTargets.length}</button></li> : null}
          </ul>}
  </section>;
}

function TargetRow({ target, currentMonth }: { target: SMDurcharbeitTarget; currentMonth: string }) {
  const action = SMDurcharbeitTargetAction(target, currentMonth);
  const content = <>
    <span className="min-w-0 flex-1"><span className="block text-[13px] font-semibold leading-5 text-gray-900">{target.market.name}</span><span className="mt-1 block text-[11px] leading-4 text-gray-600">{target.market.address} · {target.market.postalCode} {target.market.city}</span>
      <span className={`mt-2 flex items-center gap-1.5 text-[11px] font-medium ${action.href ? "text-blue-700" : "text-gray-600"}`}>{target.completed ? <Check size={12} /> : null}{action.label}</span>
    </span>
    {action.href ? <ChevronRight size={16} className="shrink-0 text-gray-500" /> : null}
  </>;
  const rowStyle = `flex min-h-[88px] w-full items-center gap-3 px-4 py-4 text-left ${focus}`;
  return <li className="border-b border-black/[.05] last:border-0">{action.href
    ? <Link href={action.href} className={`${rowStyle} transition-colors hover:bg-blue-50/40`}>{content}</Link>
    : <div aria-disabled="true" className={rowStyle}>{content}</div>}</li>;
}
