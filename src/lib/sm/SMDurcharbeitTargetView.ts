import type { SMDurcharbeitTarget } from "@/types/smSMDurcharbeitCampaign";
import { SMDurcharbeitVisitReference, smVisitResumeHref } from "./SMDurcharbeitVisitReference";

export function SMDurcharbeitMonthLabel(month: string) {
  return new Intl.DateTimeFormat("de-AT", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${month}T12:00:00Z`));
}

export function SMDurcharbeitTargetProgress(targets: SMDurcharbeitTarget[]) {
  const required = targets.filter(target => target.eligibility === "required");
  return { required: required.length, completed: required.filter(target => target.completed).length };
}

export type SMDurcharbeitTour = { campaignId: string; name: string; startDate: string; endDate: string; targets: SMDurcharbeitTarget[] };

/** Like GM campaigns, every running tour stands on its own: progress and lists are never summed across tours. */
export function SMDurcharbeitTours(targets: SMDurcharbeitTarget[]): SMDurcharbeitTour[] {
  const tours = new Map<string, SMDurcharbeitTour>();
  for (const target of targets) {
    const tour = tours.get(target.campaignId) ?? { campaignId: target.campaignId, name: target.campaignName, startDate: target.startDate, endDate: target.endDate, targets: [] };
    tour.targets.push(target);
    tours.set(target.campaignId, tour);
  }
  return [...tours.values()].sort((a, b) => a.startDate.localeCompare(b.startDate) || a.name.localeCompare(b.name, "de-AT") || a.campaignId.localeCompare(b.campaignId));
}

/** "07.12.–23.12.2026"; the year appears once unless the tour crosses a year. */
export function SMDurcharbeitTourPeriod(tour: Pick<SMDurcharbeitTour, "startDate" | "endDate">) {
  const [startYear, startMonth, startDay] = tour.startDate.split("-"), [endYear, endMonth, endDay] = tour.endDate.split("-");
  return `${startDay}.${startMonth}.${startYear === endYear ? "" : startYear}–${endDay}.${endMonth}.${endYear}`;
}

/** Preserve the established start/resume/history boundaries when moving the list. */
export function SMDurcharbeitTargetAction(target: SMDurcharbeitTarget, currentMonth: string) {
  const ownHistory = target.latestVisitSmUserId === target.smUserId ? target.latestVisitId
    : target.campaignCompletion?.smUserId === target.smUserId ? target.campaignCompletion.visitId : null;
  const visitId = target.draftVisitId ?? (!target.available ? ownHistory : null);
  const label = target.draftVisitId ? target.available ? "Fortsetzen" : "Entwurf ansehen"
    : visitId ? "Ansehen"
      : target.available ? target.completed ? target.completedThisMonth === false ? "Erledigt · Weiterer Besuch" : "Folgebesuch" : "Starten"
        : target.eligibility === "waived" ? "Ausgenommen"
          : target.month > currentMonth ? "Geplant"
            : target.month < currentMonth ? target.completed ? "Erledigt" : "Nicht erledigt"
              : target.campaignStatus === "paused" ? "Pausiert" : "Geschlossen";
  return {
    label,
    href: visitId ? smVisitResumeHref(SMDurcharbeitVisitReference(visitId))
      : target.available ? `/sm/durcharbeit-besuch?targetId=${encodeURIComponent(target.id)}` : null,
  };
}
