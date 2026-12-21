import type { RedMonthPeriod } from "@/types/red-month";

export type CampaignRedMonthGroup = { year: number; periods: RedMonthPeriod[] };

// Below this many days of remaining RED calendar, the wizard points to the missing next RED year.
const NEXT_YEAR_HINT_DAYS = 90;

function toLocalYmd(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

function addDaysYmd(ymd: string, days: number): string {
  const date = new Date(`${ymd}T12:00:00`);
  date.setDate(date.getDate() + days);
  return toLocalYmd(date);
}

/**
 * RED months a new campaign can start in: from the running RED month (today) up to the end of
 * next calendar year, so campaigns for the next RED year can be planned ahead and start by date.
 */
export function getCampaignRedMonthRange(now: Date): { from: string; to: string } {
  return { from: toLocalYmd(now), to: `${now.getFullYear() + 1}-12-31` };
}

/** Offered RED months in date order, without months that already ended or lie outside the range. */
export function selectCampaignRedMonths(
  periods: RedMonthPeriod[],
  range: { from: string; to: string },
): RedMonthPeriod[] {
  const unique = new Map<string, RedMonthPeriod>();
  for (const period of periods) {
    if (period.status === "draft") continue;
    if (period.end < range.from || period.start > range.to) continue;
    unique.set(period.id, period);
  }
  return [...unique.values()].sort((left, right) => left.start.localeCompare(right.start) || left.id.localeCompare(right.id));
}

/** Groups RED months by their RED year (RED 12/2026 stays in 2026 even if it ends in January). */
export function groupCampaignRedMonthsByYear(periods: RedMonthPeriod[]): CampaignRedMonthGroup[] {
  const groups: CampaignRedMonthGroup[] = [];
  for (const period of periods) {
    const last = groups[groups.length - 1];
    if (last && last.year === period.year) last.periods.push(period);
    else groups.push({ year: period.year, periods: [period] });
  }
  return groups;
}

/** The RED month whose dates a campaign uses, so a chosen month stays highlighted. */
export function findCampaignRedMonth(
  periods: RedMonthPeriod[],
  startDate: string,
  endDate: string,
): RedMonthPeriod | undefined {
  if (!startDate || !endDate) return undefined;
  return periods.find((period) => period.start === startDate && period.end === endDate);
}

/**
 * The RED year that is still missing when the offered RED months run out soon, else null.
 * Draft years are not offered, so this also covers a next RED year that is created but not activated.
 */
export function getMissingNextRedYear(periods: RedMonthPeriod[], todayYmd: string): number | null {
  if (periods.length === 0) return null;
  const last = periods[periods.length - 1];
  if (last.end > addDaysYmd(todayYmd, NEXT_YEAR_HINT_DAYS)) return null;
  return last.year + 1;
}
