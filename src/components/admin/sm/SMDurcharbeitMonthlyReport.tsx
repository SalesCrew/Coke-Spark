"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ChevronDown } from "lucide-react";
import { AdminDropdown } from "@/components/admin/AdminFilterControls";
import { getAuthPrincipalKey, readAuthSession, requestSMDurcharbeitCampaign, subscribeAuthSession } from "@/lib/api/backend";
import type { SMDurcharbeitCampaign, SMDurcharbeitReport, SMDurcharbeitTarget } from "@/types/smSMDurcharbeitCampaign";

import styles from "./SMDurcharbeitCampaignWorkspace.module.css";

const ownerKey = () => getAuthPrincipalKey(readAuthSession());
const noOwner = () => null;
const button = styles.secondary;
const percent = (value: number | null) => value === null ? "—" : `${value.toLocaleString("de-AT", { maximumFractionDigits: 1 })} %`;

export function SMDurcharbeitMonthlyReport({ campaign, month, targets, reloadKey }: {
  campaign: SMDurcharbeitCampaign; month: string; targets: SMDurcharbeitTarget[]; reloadKey: number;
}) {
  const owner = useSyncExternalStore(subscribeAuthSession, ownerKey, noOwner);
  return owner ? <Report key={`${owner}:${campaign.id}:${campaign.revision}:${month}:${reloadKey}`} campaign={campaign} month={month} targets={targets} /> : null;
}

function Report({ campaign, month, targets }: { campaign: SMDurcharbeitCampaign; month: string; targets: SMDurcharbeitTarget[] }) {
  const [open, setOpen] = useState(false), [sm, setSm] = useState(""), [retry, setRetry] = useState(0);
  const [report, setReport] = useState<SMDurcharbeitReport | null>(null), [error, setError] = useState<string | null>(null);
  const generation = useRef(0);
  useEffect(() => {
    if (!open) return;
    const requests = generation, request = ++requests.current; setReport(null); setError(null);
    requestSMDurcharbeitCampaign<SMDurcharbeitReport>(`/${campaign.id}/results?month=${encodeURIComponent(month)}${sm ? `&smUserId=${encodeURIComponent(sm)}` : ""}`)
      .then(result => { if (request === generation.current) setReport(result); })
      .catch(failure => { if (request === generation.current) setError(failure instanceof Error ? failure.message : "Auswertung konnte nicht geladen werden."); });
    return () => { requests.current++; };
  }, [campaign.id, month, open, retry, sm]);
  const people = [...new Map(targets.flatMap(target => target.smUserId ? [[target.smUserId, { value: target.smUserId, label: target.smName }] as const] : [])).values()];
  return <details className={styles.disclosure} onToggle={event => { setOpen(event.currentTarget.open); }}>
    <summary className={styles.disclosureHeader}>Monatsauswertung<ChevronDown size={13} /></summary>
    {open ? <div className={styles.disclosureBody}>
      <header className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="w-[220px]"><AdminDropdown value={sm} options={[{ value: "", label: "Alle SMs" }, ...people]} onChange={value => { generation.current++; setReport(null); setSm(value); }} ariaLabel="SM für Monatsauswertung" placeholder="Alle SMs" /></div>
      </header>
      <p className="mb-4 text-[11px] leading-5 text-gray-600">Abdeckung: Kampagnenstand bis zum ausgewählten Monat. Antworten, tatsächliche Besuche und Zeiten beziehen sich auf diesen Monat; frühere Besuche werden nicht erneut gezählt.</p>
      {error ? <p role="alert" className="text-[11px] text-red-700">{error} <button type="button" onClick={() => setRetry(value => value + 1)} className="ml-2 underline">Erneut laden</button></p> : null}
      {!report && !error ? <div role="status" className="space-y-3 motion-safe:animate-pulse"><span className="sr-only">Monatsauswertung wird geladen</span><div className="h-10 rounded-lg bg-gray-50" /><div className="h-24 rounded-lg bg-gray-50" /></div> : null}
      {report ? <>
        <div className={styles.reportMetrics}>{[
          ["Abdeckung der Kampagne", `${report.summary.completed}/${report.summary.required} · ${percent(report.summary.coveragePercentage)}`],
          ["Tatsächliche Besuche", String(report.summary.physicalVisits)], ["Istzeit", `${report.summary.actualMinutes} Min`],
          ["Foto-Originale", String(report.summary.availablePhotoUploads)],
        ].map(([label, value]) => <div key={label}><p className="text-[10px] leading-4 text-gray-600">{label}</p><p className={styles.reportMetricValue}>{value}</p></div>)}</div>
        <div className="divide-y divide-black/[.06]">{report.questionResults.map(question => <div key={`${question.questionVersionId}:${question.questionCode}`} className="py-4 first:pt-0 last:pb-0">
          <div className="flex flex-wrap items-start justify-between gap-2"><h4 className="text-[12px] font-semibold leading-5 text-gray-800">{question.text}</h4><p className="text-[10px] tabular-nums text-gray-600">{question.answered}/{question.applicable} beantwortet</p></div>
          {question.distribution.length ? <div className="mt-3 space-y-2">{question.distribution.map(option => <div key={option.code} className="grid grid-cols-[minmax(60px,1fr)_minmax(60px,2fr)_75px] items-center gap-3 text-[10px]"><span className="break-words text-gray-600">{option.label}</span><div className="h-1.5 overflow-hidden rounded-full bg-gray-100"><div className="h-full rounded-full bg-blue-500" style={{ width: `${option.percentage ?? 0}%` }} /></div><span className="text-right tabular-nums text-gray-600">{option.count} · {percent(option.percentage)}</span></div>)}</div>
            : question.average !== null ? <p className="mt-2 text-[11px] text-gray-600">Durchschnitt: {question.average.toLocaleString("de-AT", { maximumFractionDigits: 2 })}</p>
              : <p className="mt-2 text-[11px] text-gray-600">Einzelantworten im Excel Export und FB Management.</p>}
          {question.type === "multiple" ? <p className="mt-2 text-[10px] leading-4 text-gray-600">Mehrfachauswahl · Summe kann über 100 % liegen.</p> : null}
        </div>)}</div>
        {!report.questionResults.length ? <p className="text-[11px] text-gray-600">Noch keine gültigen Monatsantworten für diese Auswahl.</p> : null}
        <p className="mt-4 text-[10px] leading-4 text-gray-600">{report.summary.waived} Märkte ausgenommen · {report.summary.travelMinutes} Min Fahrtzeit · {report.summary.validQuestionnaireVisits} Besuche mit gültigen Antworten</p>
      </> : null}
    </div> : null}
  </details>;
}
