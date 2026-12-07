import assert from "node:assert/strict";
import test from "node:test";
import { SMDurcharbeitTargetProgress, SMDurcharbeitTourPeriod, SMDurcharbeitTours } from "../src/lib/sm/SMDurcharbeitTargetView";
import type { SMDurcharbeitTarget } from "../src/types/smSMDurcharbeitCampaign";

// Synthetic targets only.
const target = (id: string, campaignId: string, campaignName: string, startDate: string, endDate: string, completed: boolean, eligibility: "required" | "waived" = "required") => ({
  id, revision: 1, campaignId, campaignName, campaignStatus: "published", startDate, endDate, month: "2026-12-01",
  market: { id: `market-${id}`, internalId: id, name: `Markt ${id}`, chain: "Spar", address: "Beispielgasse 1", postalCode: "1010", city: "Wien", region: "Ost" },
  smUserId: "sm", smName: "Synthetische SM", eligibility, waiverReason: null, completed, available: true,
  draftVisitId: null, latestVisitId: null, latestSubmissionId: null, latestVisitSmUserId: null, completedAt: null, visitCount: 0,
}) as SMDurcharbeitTarget;

test("running tours are grouped and counted on their own, never summed", () => {
  const tours = SMDurcharbeitTours([
    target("r1", "rewe", "REWE DA Tour 3", "2026-12-14", "2026-12-30", false),
    target("s1", "spar", "SPAR DA Tour 3", "2026-12-07", "2026-12-23", true),
    target("s2", "spar", "SPAR DA Tour 3", "2026-12-07", "2026-12-23", false),
    target("s3", "spar", "SPAR DA Tour 3", "2026-12-07", "2026-12-23", false, "waived"),
  ]);
  assert.deepEqual(tours.map(tour => tour.name), ["SPAR DA Tour 3", "REWE DA Tour 3"], "Ordered by start date");
  assert.deepEqual(tours.map(tour => SMDurcharbeitTargetProgress(tour.targets)), [{ required: 2, completed: 1 }, { required: 1, completed: 0 }]);
  assert.deepEqual(SMDurcharbeitTours([]), []);
});

test("tour period reads like the admin list", () => {
  assert.equal(SMDurcharbeitTourPeriod({ startDate: "2026-12-07", endDate: "2026-12-23" }), "07.12.–23.12.2026");
  assert.equal(SMDurcharbeitTourPeriod({ startDate: "2026-12-28", endDate: "2027-01-15" }), "28.12.2026–15.01.2027");
});
