import assert from "node:assert/strict";
import test from "node:test";
import * as XLSX from "xlsx";
import * as StyledXLSX from "xlsx-js-style";
import { appendFbManagementCampaignSheets, prepareFbManagementExportVisitRow } from "../src/lib/exports/planningExports";
import type { CampaignMarketVisitSummary } from "../src/lib/api/backend";
import type { Campaign } from "../src/types/campaign";

const products = ["Coke Reg. 0,5L PET", "Coke Zero 0,5L PET", "Cappy Ice Fruit 0,5L PET"];
const config = { matrixSubtype: "mhd", rows: products, columns: ["vorne", "hinten"] };
type Cell = [product: string, position: string, date: string | null, text: string | null];
const cells: Cell[] = [
  [products[0], "vorne", "2027-02-03", null],
  [products[0], "hinten", "2027-02-10", null],
  [products[1], "vorne", "2027-05-01", null],
  [products[2], "vorne", null, "nicht vorhanden"],
  [products[2], "hinten", null, "nicht vorhanden"],
];
const campaign = { id: "campaign", name: "MHD Kontrolle", section: "mhd" } as Campaign;
const market = {
  id: "market", chain: "Testkette", name: "Testmarkt", address: "Teststraße 1", city: "Steyr", region: "Nord",
  cokeMasterNumber: "", kuehlerStammnr: "", stammnr: "0012345", standardMarketNumber: "", flexNumber: "",
} as unknown as Parameters<typeof prepareFbManagementExportVisitRow>[0]["market"];

const visit = (questionConfig: Record<string, unknown>, matrixCells: Cell[]) => ({
  hasSubmittedVisit: true, sessionId: "session", marketId: "market", gmUserId: "gm", gmName: "Test GM", durationMinutes: 30,
  // 23:30 UTC is already the next day in Vienna.
  startedAt: "2026-12-16T23:30:00Z", submittedAt: "2026-12-17T00:00:00Z",
  sections: [{
    id: "section", section: "mhd", campaignId: "campaign", fragebogenName: "MHD",
    questions: [{
      id: "visit-question", questionId: "question", type: "matrix", text: "MHD Kontrolle", config: questionConfig, comment: "",
      answer: {
        id: "answer", answerStatus: "answered", isValid: true, valueText: null, valueNumber: null, valueJson: null, options: [], photos: [],
        matrixCells: matrixCells.map(([rowKey, columnKey, cellValueDate, cellValueText], orderIndex) => ({ rowKey, columnKey, cellValueDate, cellValueText, cellSelected: null, orderIndex })),
      },
    }],
  }],
}) as unknown as CampaignMarketVisitSummary;

function exportWorkbook(summary: CampaignMarketVisitSummary) {
  const row = prepareFbManagementExportVisitRow({ visit: summary, market, campaignId: "campaign", campaignName: campaign.name, allowedQuestionIds: new Set(["question"]) })!;
  const question = { key: "question", question: "MHD Kontrolle", kind: "value" as const };
  const wb = StyledXLSX.utils.book_new();
  appendFbManagementCampaignSheets({
    XLSX: StyledXLSX, wb, campaigns: [campaign], preparedRows: [row],
    questionCatalog: { questions: [question], questionsByCampaignId: { campaign: [question] }, questionIdsByCampaignId: { campaign: ["question"] } },
  });
  return XLSX.read(StyledXLSX.write(wb, { type: "buffer", bookType: "xlsx", cellStyles: true }), { type: "buffer", cellNF: true });
}
/** Dates must be real Excel dates in the format of the paper form, not text. */
function shown(cell: XLSX.CellObject | undefined): string {
  if (cell?.t !== "n") return String(cell?.v ?? "");
  assert.equal(cell.z, "dd.mm.yyyy");
  return new Date((Number(cell.v) - 25569) * 86400000).toLocaleDateString("de-AT", { timeZone: "UTC", day: "2-digit", month: "2-digit", year: "numeric" });
}
const rowsOf = (wb: XLSX.WorkBook, sheet: string) => XLSX.utils.sheet_to_json<string[]>(wb.Sheets[sheet], { header: 1, defval: "", raw: false });

test("the MHD sheet has the columns of the paper form and one row per product and position", () => {
  const wb = exportWorkbook(visit(config, cells));
  assert.deepEqual(wb.SheetNames, ["Einsätze", "MHD"]);
  const [, , , header, ...rows] = rowsOf(wb, "MHD");
  assert.deepEqual(header, ["Stammnummer", "Markt", "Produkt", "vorne/hinten", "Mindestens haltbar bis", "Geprüft am", "GM"]);
  const display = (column: string, index: number) => shown(wb.Sheets.MHD[`${column}${index + 5}`]);
  assert.deepEqual(rows.map((row, index) => [row[2], row[3], display("E", index)]), [
    [products[0], "vorne", "03.02.2027"], [products[0], "hinten", "10.02.2027"],
    [products[1], "vorne", "01.05.2027"], [products[1], "hinten", ""],
    [products[2], "vorne", "nicht vorhanden"], [products[2], "hinten", "nicht vorhanden"],
  ]);
  rows.forEach((row, index) => assert.deepEqual([row[0], display("F", index), row[6]], ["0012345", "17.12.2026", "Test GM"]));
  assert.match(rows[0][1], /Testmarkt/);
});

test("the answer column of the visit only carries a short summary", () => {
  const text = JSON.stringify(rowsOf(exportWorkbook(visit(config, cells)), "Einsätze"));
  assert.match(text, /2 von 3 Produkten erledigt, davon 1 nicht vorhanden \(siehe Blatt „MHD“\)/);
  assert.doesNotMatch(text, /2027-02-03/);
});

test("other matrix questions and unanswered lists do not create an MHD sheet", () => {
  const dates = exportWorkbook(visit({ ...config, matrixSubtype: "datum" }, cells.slice(0, 1)));
  assert.deepEqual(dates.SheetNames, ["Einsätze"]);
  assert.match(JSON.stringify(rowsOf(dates, "Einsätze")), /Coke Reg\. 0,5L PET \/ vorne: 2027-02-03/);
  assert.deepEqual(exportWorkbook(visit(config, [])).SheetNames, ["Einsätze"]);
});
