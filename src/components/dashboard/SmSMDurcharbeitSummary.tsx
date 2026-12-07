"use client";

import Link from "next/link";
import { ChevronRight, ClipboardCheck } from "lucide-react";
import { useSmSMDurcharbeitTargets } from "@/hooks/useSmSMDurcharbeitTargets";
import { SMDurcharbeitTargetProgress, SMDurcharbeitTourPeriod, SMDurcharbeitTours } from "@/lib/sm/SMDurcharbeitTargetView";

export function SmSMDurcharbeitSummary() {
  const { loaded, error } = useSmSMDurcharbeitTargets();
  // Only tours running today arrive here; each one is shown on its own and never summed with another.
  const tours = loaded ? SMDurcharbeitTours(loaded.targets) : [];
  if (loaded && !error && tours.length === 0) return null;
  const compact = tours.length > 1;
  return <Link href="/sm/durcharbeit" aria-label="Durcharbeit-Märkte öffnen" aria-describedby="sm-durcharbeit-summary" data-sm-durcharbeit-entry
    className="flex min-h-[160px] w-full flex-1 flex-col justify-between gap-6 rounded-xl bg-white p-4 text-left shadow-[0_2px_8px_rgba(0,0,0,.04)] transition-colors hover:bg-blue-50/50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 [@media(max-height:700px)]:min-h-[108px] [@media(max-height:700px)]:gap-2 [@media(max-height:700px)]:py-3">
    <span className="flex items-center gap-3">
      <ClipboardCheck size={18} className="shrink-0 text-blue-600" />
      <span className="flex-1 text-[14px] font-semibold text-gray-900">Durcharbeit</span>
      <ChevronRight size={16} className="shrink-0 text-gray-500" />
    </span>
    <span id="sm-durcharbeit-summary" className="block text-[12px] leading-5 text-gray-600">
      {error ? "Aktueller Stand nicht erreichbar"
        : loaded ? <span className={`block ${compact ? "space-y-4 [@media(max-height:700px)]:space-y-2" : ""}`}>
          {tours.map(tour => {
            const progress = SMDurcharbeitTargetProgress(tour.targets);
            return <span key={tour.campaignId} className="block" data-sm-durcharbeit-tour={tour.campaignId}>
              <span className="flex items-baseline justify-between gap-3"><span className="min-w-0 truncate font-medium text-gray-700">{tour.name}</span><span className="shrink-0 tabular-nums">{SMDurcharbeitTourPeriod(tour)}</span></span>
              {progress.required ? <>
                <span className="mt-1 flex items-baseline gap-2"><span className={`${compact ? "text-[20px] leading-7" : "text-[24px] leading-8"} font-semibold tracking-tight text-gray-900 [@media(max-height:700px)]:text-[20px] [@media(max-height:700px)]:leading-6`}>{progress.completed}</span><span>von {progress.required} erledigt</span></span>
                <span className={`${compact ? "mt-2" : "mt-3"} block h-1 overflow-hidden rounded-full bg-gray-100 [@media(max-height:700px)]:mt-2`} aria-hidden="true"><span className="block h-full rounded-full bg-blue-600" style={{ width: `${100 * progress.completed / progress.required}%` }} /></span>
              </> : <span className="mt-1 block">Keine offenen Märkte</span>}
            </span>;
          })}
        </span> : <span role="status" className="block space-y-2 motion-safe:animate-pulse"><span className="block h-3 w-28 rounded bg-gray-100" /><span className="block h-6 w-36 rounded bg-gray-100" /><span className="sr-only">Durcharbeit wird geladen</span></span>}
    </span>
  </Link>;
}
