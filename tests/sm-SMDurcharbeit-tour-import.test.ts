import assert from "node:assert/strict";
import test from "node:test";
import {
  chooseTourSheet, detectTourColumns, emptyTourDecisions, matchTourPlanner, parseTourRows, resolveTour,
  tourAddressKey, tourAutoSkipReason, tourPostalCode, tourStreet, type TourRegistryMarket,
} from "../src/lib/sm/SMDurcharbeitTourImport";

// Synthetic registry and tour list. They mimic the irregularities of real tour lists (uppercase addresses,
// missing market names, numeric PLZ, "Str." abbreviations, TOP/Stiege suffixes, duplicates, closed markets).
const registry: TourRegistryMarket[] = [
  { id: "spar-a", name: "SPAR M Synthetikstadt, Probegasse", chain: "SPAR Supermarkt", address: "Probegasse 39", postalCode: "1010", city: "Wien",
    sourceVertriebstyp: "SPAR Supermarkt", sourceFirmaBetrieb: "SPAR M Synthetikstadt, Probegasse", sourceStrasse: "Probegasse 39", sourcePlz: "1010", sourceOrt: "Wien" },
  { id: "billa-b", name: "BILLA · TESTSTRASSE 1", chain: "BILLA", address: "Teststraße 1", postalCode: "1010", city: "Wien" },
  { id: "billa-c", name: "BILLA PLUS · MUSTERWEG 4", chain: "BILLA PLUS", address: "Musterweg 4", postalCode: "1030", city: "Wien" },
  { id: "billa-twin-1", name: "BILLA · ZWILLINGSWEG 18A", chain: "BILLA", address: "ZWILLINGSWEG 18A", postalCode: "1220", city: "WIEN",
    sourceVertriebstyp: "BILLA", sourceStrasse: "ZWILLINGSWEG 18A", sourcePlz: "1220", sourceOrt: "WIEN" },
  { id: "billa-twin-2", name: "BILLA · ZWILLINGSWEG 18A", chain: "BILLA", address: "ZWILLINGSWEG 18A", postalCode: "1220", city: "WIEN",
    sourceVertriebstyp: "BILLA", sourceStrasse: "ZWILLINGSWEG 18A", sourcePlz: "1220", sourceOrt: "WIEN" },
  { id: "spar-closed", name: "SPAR SM Ruhedorf", chain: "SPAR Supermarkt", address: "Ruheplatz 4", postalCode: "4111", city: "Ruhedorf" },
  { id: "spar-other-number", name: "SPAR SM Nummernhausen", chain: "SPAR Supermarkt", address: "Hauptplatz 2", postalCode: "5020", city: "Salzburg" },
];
const people = [
  { id: "doris", firstName: "Doris", lastName: "Probefeld" }, { id: "andreas", firstName: "Andreas", lastName: "Probefeld" },
  { id: "schober", firstName: "Max", lastName: "Synthober" }, { id: "steinmassl", firstName: "Eva", lastName: "Steinmaßl" },
];
const header = ["Vertriebstyp", "Firma/Betrieb", "Straße", "PLZ", "Ort", "Verplanung", "Info"];
const sheetRows = [
  header,
  ["SPAR Supermarkt", "SPAR M Synthetikstadt, Probegasse", "Probegasse 39", 1010, "Wien", "Synthober", ""],
  ["BILLA", "", "TESTSTRASSE 1, TOP 3", 1010, "WIEN", "Probefeld Doris und Andreas", ""],
  ["BILLA PLUS", "", "MUSTERWEG 4, STIEGE 2", "1030", "WIEN", "Probefeld Doris und Andreas", ""],
  ["BILLA", "", "ZWILLINGSWEG 18A", 1220, "WIEN", "Synthober", "Markt doppelt"],
  ["BILLA", "", "ZWILLINGSWEG 18A", 1220, "WIEN", "Steinmassl", ""],
  ["SPAR Supermarkt", "SPAR SM Ruhedorf", "Ruheplatz 4", 4111, "Ruhedorf", "Steinmaßl", "Markt auf dauer geschlossen"],
  ["SPAR Supermarkt", "SPAR SM Nummernhausen", "Hauptplatz 9", 5020, "Salzburg", "Steinmaßl", ""],
  ["BILLA PLUS", "", "NIRGENDWOSTR. 25", 9500, "VILLACH", "Unbekannt", ""],
  ["", "", "", "", "", "", ""],
];

test("normalization handles numeric PLZ, Straße abbreviations and address suffixes", () => {
  assert.equal(tourPostalCode(1010), "1010"); assert.equal(tourPostalCode("1010.0"), "1010"); assert.equal(tourPostalCode(" A-1030 "), "1030");
  assert.deepEqual(tourStreet("TESTSTRASSE 1, TOP 3"), { street: "teststr", number: "1" });
  assert.deepEqual(tourStreet("Teststraße 1"), { street: "teststr", number: "1" });
  assert.deepEqual(tourStreet("Test Str. 1"), { street: "teststr", number: "1" });
  assert.deepEqual(tourStreet("Fred-Probe-Platz 4, Stiege 3"), { street: "fredprobeplatz", number: "4" });
  assert.equal(tourAddressKey("HAUPTSTRASSE 315-325", 2231), tourAddressKey("Hauptstraße 315-325", "2231"));
  assert.notEqual(tourAddressKey("", 1010, "Markt A"), tourAddressKey("", 1010, "Markt B"), "Rows without a street never share one decision");
  assert.equal(tourAutoSkipReason("Markt auf dauer geschlossen"), "Markt auf Dauer geschlossen");
  assert.equal(tourAutoSkipReason("Markt geschlossen /ab 17.12. wieder besuchen"), null, "Temporarily closed markets stay in the campaign");
});

test("the first sheet naming every required column is chosen and columns are detected by header text", () => {
  const sheets = [
    { name: "REWE", rows: [["FILIALE NR.", "KETTE", "PLZ", "ORT", "ADRESSE"], ["1", "BILLA", "1010", "Wien", "Teststraße 1"]] },
    { name: "Gesamt", rows: sheetRows.map(row => row.map(String)) },
    { name: "Gesamt Reserve", rows: [[...header.slice(0, 5), "EM/EH", "Info", "", "Verplanung"]] },
  ];
  const chosen = chooseTourSheet(sheets);
  assert.equal(chosen.sheet?.name, "Gesamt");
  assert.deepEqual(chosen.columns, { chain: 0, name: 1, address: 2, postalCode: 3, city: 4, planner: 5, info: 6 });
  assert.deepEqual(detectTourColumns(["KETTE", "ADRESSE", "PLZ", "ORT", "Kommentar"]), { chain: 0, address: 1, postalCode: 2, city: 3, info: 4 });
});

test("SM names are matched by surname; composite names stay open for a decision", () => {
  assert.deepEqual(matchTourPlanner("Synthober", people), { status: "matched", smUserId: "schober", candidates: ["schober"] });
  assert.equal(matchTourPlanner("Steinmassl", people).smUserId, "steinmassl", "ß and ss are equal");
  assert.equal(matchTourPlanner("Doris Probefeld", people).smUserId, "doris");
  const both = matchTourPlanner("Probefeld Doris und Andreas", people);
  assert.equal(both.status, "ambiguous"); assert.deepEqual(both.candidates.sort(), ["andreas", "doris"]);
  assert.equal(matchTourPlanner("Unbekannt", people).status, "unmatched");
});

test("a whole list resolves exact, fuzzy, duplicate, closed and unknown rows", () => {
  const rows = parseTourRows(sheetRows, chooseTourSheet([{ name: "Gesamt", rows: sheetRows.map(row => row.map(String)) }]).columns);
  assert.equal(rows.length, 8, "Empty rows are ignored");
  const result = resolveTour(rows, registry, people, emptyTourDecisions());
  const byRow = Object.fromEntries(result.markets.map(row => [row.row.rowNumber, row]));
  assert.equal(byRow[2]!.marketId, "spar-a"); assert.equal(byRow[2]!.source, "exact");
  assert.equal(byRow[3]!.marketId, "billa-b"); assert.equal(byRow[3]!.source, "auto", "Missing name, uppercase and TOP suffix still match by address");
  assert.equal(byRow[4]!.marketId, "billa-c");
  assert.equal(byRow[5]!.status, "review"); assert.deepEqual(byRow[5]!.candidates.slice(0, 2).map(c => c.marketId).sort(), ["billa-twin-1", "billa-twin-2"]);
  assert.equal(byRow[7]!.status, "skipped"); assert.equal(byRow[7]!.marketId, "spar-closed");
  assert.equal(byRow[8]!.status, "review", "A different house number is never matched automatically");
  assert.equal(byRow[9]!.status, "unmatched");
  assert.equal(result.counts.ready, false);
  assert.deepEqual(result.planners.find(p => p.planner.startsWith("Probefeld"))?.rowCount, 2);
});

test("one manual decision fixes every identical row; duplicates and SM conflicts are explicit", () => {
  const rows = parseTourRows(sheetRows, { chain: 0, name: 1, address: 2, postalCode: 3, city: 4, planner: 5, info: 6 });
  const decisions = emptyTourDecisions();
  decisions.markets[rows.find(row => row.rowNumber === 5)!.addressKey] = "billa-twin-1";
  let result = resolveTour(rows, registry, people, decisions);
  const twins = result.markets.filter(row => row.row.address === "ZWILLINGSWEG 18A");
  assert.deepEqual(twins.map(row => [row.status, row.marketId]), [["matched", "billa-twin-1"], ["duplicate", "billa-twin-1"]]);
  assert.equal(twins[1]!.duplicateOfRow, 5); assert.ok(twins.every(row => row.plannerConflict), "Different Verplanung on duplicate rows is flagged");
  decisions.markets[rows.find(row => row.rowNumber === 8)!.addressKey] = "spar-other-number";
  decisions.markets[rows.find(row => row.rowNumber === 9)!.addressKey] = "not-in-registry";
  result = resolveTour(rows, registry, people, decisions);
  assert.equal(result.markets.find(row => row.row.rowNumber === 9)!.status, "unmatched", "Only registry markets can be linked");
  decisions.skips[rows.find(row => row.rowNumber === 9)!.addressKey] = true;
  decisions.planners["probefeld doris und andreas"] = "doris";
  decisions.marketSms["billa-twin-1"] = "steinmassl";
  result = resolveTour(rows, registry, people, decisions);
  assert.equal(result.counts.ready, true);
  assert.deepEqual(result.roster, [
    { smMarketId: "spar-a", smUserId: "schober", sourcePerson: "Synthober" },
    { smMarketId: "billa-b", smUserId: "doris", sourcePerson: "Probefeld Doris und Andreas" },
    { smMarketId: "billa-c", smUserId: "doris", sourcePerson: "Probefeld Doris und Andreas" },
    { smMarketId: "billa-twin-1", smUserId: "steinmassl", sourcePerson: "Synthober" },
    { smMarketId: "spar-other-number", smUserId: "steinmassl", sourcePerson: "Steinmaßl" },
  ]);
  decisions.skips[rows.find(row => row.rowNumber === 7)!.addressKey] = false;
  result = resolveTour(rows, registry, people, decisions);
  assert.ok(result.roster.some(row => row.smMarketId === "spar-closed"), "An automatically skipped market can be included by hand");
});

test("matching 600 rows against 600 registry markets stays fast enough for the browser", () => {
  const big = Array.from({ length: 600 }, (_, i) => ({ id: `m${i}`, name: `SPAR SM Ort${i}`, chain: "SPAR Supermarkt", address: `Synthetikgasse ${i + 1}`, postalCode: String(1000 + (i % 900)), city: `Ort${i}` }));
  const rows = parseTourRows([header, ...big.map(row => [row.chain, row.name, row.address, row.postalCode, row.city, "Synthober", ""])], { chain: 0, name: 1, address: 2, postalCode: 3, city: 4, planner: 5, info: 6 });
  const started = performance.now();
  const result = resolveTour(rows, big, people, emptyTourDecisions());
  assert.equal(result.counts.matched, 600);
  assert.ok(performance.now() - started < 4000, `took ${Math.round(performance.now() - started)}ms`);
});
