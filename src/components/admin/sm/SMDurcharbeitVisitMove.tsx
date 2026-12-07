"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowDown, LoaderCircle } from "lucide-react";
import { AdminDropdown } from "@/components/admin/AdminFilterControls";
import { requestSMDurcharbeitCampaign } from "@/lib/api/backend";
import type { SMDurcharbeitTarget, SMDurcharbeitVisitMovePreview } from "@/types/smSMDurcharbeitCampaign";
import styles from "./SMDurcharbeitCampaignWorkspace.module.css";

const viennaDate = new Intl.DateTimeFormat("de-AT", { timeZone: "Europe/Vienna", day: "2-digit", month: "2-digit", year: "numeric" });
const viennaTime = new Intl.DateTimeFormat("de-AT", { timeZone: "Europe/Vienna", hour: "2-digit", minute: "2-digit" });
function visitTime(preview: SMDurcharbeitVisitMovePreview) {
  const start = preview.visit.startedAt ? new Date(preview.visit.startedAt) : null, end = preview.visit.completedAt ? new Date(preview.visit.completedAt) : null;
  if (!start) return preview.visit.submittedAt ? viennaDate.format(new Date(preview.visit.submittedAt)) : "Ohne Zeit";
  return `${viennaDate.format(start)}, ${viennaTime.format(start)}${end ? `–${viennaTime.format(end)}` : ""}`;
}
const count = (value: number, one: string, many: string) => `${value.toLocaleString("de-AT")} ${value === 1 ? one : many}`;

/**
 * Admin correction (meeting 24.11.2026): the SM recorded a visit at the wrong market. The admin picks the market that
 * was actually visited, sees exactly what moves, and confirms with a reason. Field staff never see this.
 */
export function SMDurcharbeitVisitMove({ source, targets, busy, canUpdate, reason, onReasonChange, onCancel, onConfirm }: {
  source: SMDurcharbeitTarget; targets: SMDurcharbeitTarget[]; busy: boolean; canUpdate: boolean;
  reason: string; onReasonChange: (value: string) => void; onCancel: () => void; onConfirm: (preview: SMDurcharbeitVisitMovePreview) => void;
}) {
  const [destination, setDestination] = useState("");
  const [preview, setPreview] = useState<SMDurcharbeitVisitMovePreview | null>(null);
  const [loading, setLoading] = useState(false), [previewError, setPreviewError] = useState<string | null>(null);
  const candidates = useMemo(() => targets
    .filter(target => target.id !== source.id && target.eligibility === "required" && !target.completed && !target.draftVisitId)
    .sort((a, b) => a.market.name.localeCompare(b.market.name, "de-AT"))
    .map(target => ({ value: target.id, label: target.market.name, description: `${target.market.address} · ${target.market.postalCode} ${target.market.city} · ${target.smName}` })), [targets, source.id]);

  useEffect(() => {
    if (!destination || !source.latestVisitId) { setPreview(null); setPreviewError(null); return; }
    let current = true; setLoading(true); setPreview(null); setPreviewError(null);
    requestSMDurcharbeitCampaign<SMDurcharbeitVisitMovePreview>(`/targets/${source.id}/move-visit/preview`, { visitId: source.latestVisitId, destinationTargetId: destination }, "POST")
      .then(result => { if (current) setPreview(result); })
      .catch(error => { if (current) setPreviewError(error instanceof Error ? error.message : "Die Vorschau konnte nicht geladen werden."); })
      .finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [destination, source.id, source.latestVisitId]);

  return <>
    <p className="mb-4 text-[11px] leading-relaxed text-gray-500">
      Erfasst bei <span className="font-semibold text-gray-700">{source.market.name}</span> · {source.market.address}, {source.market.city}
      {source.completedAt ? ` · ${viennaDate.format(new Date(source.completedAt))}` : ""}
    </p>
    <div className="space-y-4">
      <div>
        <p className="mb-1.5 text-[10px] font-semibold text-gray-500">Tatsächlich besuchter Markt</p>
        {candidates.length
          ? <AdminDropdown value={destination} options={candidates} onChange={setDestination} ariaLabel="Tatsächlich besuchten Markt auswählen" placeholder="Offenen Markt dieser Kampagne wählen" searchable disabled={busy} />
          : <p className="text-[11px] text-gray-500">In diesem Monat gibt es keinen offenen Markt, auf den der Besuch umgehängt werden kann.</p>}
      </div>
      {loading ? <div role="status" className="flex items-center gap-2 text-[11px] text-gray-500"><LoaderCircle size={13} className="motion-safe:animate-spin" />Vorschau wird geladen</div> : null}
      {previewError ? <p role="alert" className="text-[11px] leading-relaxed text-red-700">{previewError}</p> : null}
      {preview ? <section aria-label="Was sich ändert" className="rounded-lg border border-black/[.06] bg-gray-50/70 p-3">
        <div className="flex items-start gap-2.5">
          <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-gray-300" aria-hidden />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[12px] font-semibold text-gray-800">{preview.source.market.name}</p>
            <p className="text-[11px] text-gray-500">{preview.source.staysCompleted ? "Bleibt erledigt, weil es dort noch einen weiteren Besuch gibt" : "Wird wieder offen"}</p>
          </div>
        </div>
        <ArrowDown size={13} className="my-1.5 ml-[1px] text-gray-400" aria-hidden />
        <div className="flex items-start gap-2.5">
          <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-emerald-500" aria-hidden />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[12px] font-semibold text-gray-800">{preview.destination.market.name}</p>
            <p className="text-[11px] text-gray-500">Wird mit diesem Besuch erledigt</p>
          </div>
        </div>
        <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 border-t border-black/[.05] pt-3 text-[11px]">
          <dt className="text-gray-500">SM</dt><dd className="text-gray-800">{preview.visit.smName}</dd>
          <dt className="text-gray-500">Besuch</dt><dd className="text-gray-800">{visitTime(preview)}</dd>
          <dt className="text-gray-500">Übertragen</dt><dd className="text-gray-800">{count(preview.visit.answeredCount, "Antwort", "Antworten")} · {count(preview.visit.photoCount, "Foto", "Fotos")} · Besuchszeit</dd>
        </dl>
        {preview.destination.plannedForOtherSm ? <p className="mt-3 rounded-md bg-amber-50 px-2.5 py-2 text-[11px] leading-relaxed text-amber-800">
          {preview.destination.market.name} ist für {preview.destination.plannedSmName} geplant. Der Besuch bleibt bei {preview.visit.smName}; die Planung des Markts ändert sich nicht.
        </p> : null}
      </section> : null}
      <div>
        <p className="mb-1.5 text-[10px] font-semibold text-gray-500">Begründung</p>
        <input value={reason} aria-label="Grund für das Umhängen" onChange={event => onReasonChange(event.target.value)} placeholder="z. B. SM war tatsächlich am anderen Markt" className={styles.field} />
      </div>
    </div>
    <p className="mt-4 text-[11px] leading-relaxed text-gray-500">Der falsch erfasste Besuch zählt danach nicht mehr, bleibt aber im Verlauf nachvollziehbar. Fotos werden nicht gelöscht.</p>
    <footer className="mt-5 flex justify-end gap-2">
      <button type="button" disabled={busy} onClick={onCancel} className={styles.secondary}>Abbrechen</button>
      <button type="button" disabled={!canUpdate || busy || !preview || reason.trim().length < 3} onClick={() => { if (preview) onConfirm(preview); }} className={styles.primary}>Besuch umhängen</button>
    </footer>
  </>;
}
