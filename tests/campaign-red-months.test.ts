import assert from "node:assert/strict";
import { test } from "node:test";
import type { RedMonthPeriod } from "../src/types/red-month";
import {
  findCampaignRedMonth,
  getCampaignRedMonthRange,
  getMissingNextRedYear,
  groupCampaignRedMonthsByYear,
  selectCampaignRedMonths,
} from "../src/lib/campaign-red-months";

function period(year: number, index: number, start: string, end: string, status: RedMonthPeriod["status"] = "active"): RedMonthPeriod {
  return {
    id: `${year}-${index}`,
    redPeriodId: `${year}-${index}`,
    redMonthYearId: `year-${year}`,
    label: `RED ${String(index).padStart(2, "0")} / ${year}`,
    periodIndexFromAnchor: index - 1,
    periodIndex: index,
    start,
    end,
    lookupEnd: end,
    year,
    status,
    isCurrent: false,
    daysUntilEnd: 0,
  };
}

// Synthetic calendar shaped like 2026/2027 (4/4/5, 12 RED months); only the turn of the year matters here.
const red11of2026 = period(2026, 11, "2026-11-02", "2026-11-27");
const red12of2026 = period(2026, 12, "2026-11-30", "2027-01-01");
const red01of2027 = period(2027, 1, "2027-01-04", "2027-01-29");
const red02of2027 = period(2027, 2, "2027-02-01", "2027-02-26");
const red12of2027 = period(2027, 12, "2027-11-29", "2027-12-31");

test("in December the range reaches to the end of next year", () => {
  assert.deepEqual(getCampaignRedMonthRange(new Date(2026, 11, 21, 10)), { from: "2026-12-21", to: "2027-12-31" });
});

test("next year's RED months are offered and ended or draft months are not", () => {
  const range = { from: "2026-12-21", to: "2027-12-31" };
  const draft2028 = period(2028, 1, "2028-01-03", "2028-01-28", "draft");
  const offered = selectCampaignRedMonths([red02of2027, red01of2027, red12of2026, red11of2026, draft2028], range);
  assert.deepEqual(offered.map((entry) => entry.label), ["RED 12 / 2026", "RED 01 / 2027", "RED 02 / 2027"]);
});

test("RED 12/2026 keeps its real end in January instead of being cut at 31.12.", () => {
  const offered = selectCampaignRedMonths([red12of2026], { from: "2026-12-21", to: "2027-12-31" });
  assert.equal(offered[0].end, "2027-01-01");
});

test("months are grouped by RED year, not by the calendar year of their end", () => {
  const groups = groupCampaignRedMonthsByYear([red12of2026, red01of2027, red02of2027]);
  assert.deepEqual(groups.map((group) => [group.year, group.periods.map((entry) => entry.periodIndex)]), [[2026, [12]], [2027, [1, 2]]]);
});

test("a chosen RED month stays selected by its exact dates", () => {
  const offered = [red12of2026, red01of2027];
  assert.equal(findCampaignRedMonth(offered, "2027-01-04", "2027-01-29")?.label, "RED 01 / 2027");
  assert.equal(findCampaignRedMonth(offered, "2027-01-04", "2027-01-30"), undefined);
  assert.equal(findCampaignRedMonth(offered, "", ""), undefined);
});

test("the hint names the next RED year only when the calendar runs out soon", () => {
  assert.equal(getMissingNextRedYear([red12of2026], "2026-12-21"), 2027);
  assert.equal(getMissingNextRedYear([red12of2026, red01of2027, red12of2027], "2026-12-21"), null);
  assert.equal(getMissingNextRedYear([red12of2027], "2027-11-15"), 2028);
  assert.equal(getMissingNextRedYear([], "2026-12-21"), null);
});
