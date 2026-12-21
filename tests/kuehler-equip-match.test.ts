import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  buildMarketIdByEquipNr,
  distinctKuehlerEquipNrs,
  normalizeKuehlerEquipNr,
  pickKuehlerRowMarket,
} from "../src/lib/kuehler-equip-match";

test("Equip.-Nr. is normalized like the backend lookup", () => {
  assert.equal(normalizeKuehlerEquipNr(" 57194712 "), "57194712");
  assert.equal(normalizeKuehlerEquipNr("57194712.0"), "57194712");
  assert.equal(normalizeKuehlerEquipNr("eq 77"), "EQ77");
  assert.equal(normalizeKuehlerEquipNr(undefined), "");
  assert.deepEqual(distinctKuehlerEquipNrs(["2", " 1", "1", "", undefined, "2.0"]), ["1", "2"]);
});

test("an Equip.-Nr. on two markets is not used", () => {
  const map = buildMarketIdByEquipNr([
    { internalId: "100", marketId: "m-a" },
    { internalId: "100", marketId: "m-a" },
    { internalId: "200", marketId: "m-a" },
    { internalId: "200", marketId: "m-b" },
  ]);
  assert.deepEqual(Array.from(map.entries()), [["100", "m-a"]]);
});

test("a single Stammnr match keeps priority over the cooler's market", () => {
  assert.deepEqual(pickKuehlerRowMarket(["m-stamm"], "m-equip"), {
    status: "matched", marketId: "m-stamm", candidateIds: ["m-stamm"], reason: "kuehler_stammnr",
  });
});

test("an outdated Stammnr is resolved through the cooler's market", () => {
  assert.deepEqual(pickKuehlerRowMarket([], "m-equip"), {
    status: "matched", marketId: "m-equip", candidateIds: ["m-equip"], reason: "kuehler_equip",
  });
});

test("an ambiguous Stammnr is resolved only when the cooler's market is a candidate", () => {
  assert.equal(pickKuehlerRowMarket(["m-a", "m-b"], "m-b").marketId, "m-b");
  assert.equal(pickKuehlerRowMarket(["m-a", "m-b"], "m-c").status, "ambiguous");
  assert.deepEqual(pickKuehlerRowMarket(["m-a", "m-b"], null).candidateIds, ["m-a", "m-b"]);
});

test("without Stammnr match and without usable cooler the row stays unmatched", () => {
  assert.deepEqual(pickKuehlerRowMarket([], null), { status: "unmatched", marketId: null, candidateIds: [], reason: "none" });
});

test("the campaign wizard maps an Equip.-Nr. column and uses the cooler lookup", () => {
  const source = readFileSync(new URL("../src/app/admin/fbmanagement/neu/page.tsx", import.meta.url), "utf8");
  assert.match(source, /fields\.push\(\{ key: "equip", label: "Equip\.-Nr\.", required: false \}\)/);
  assert.match(source, /if \(!name && !equipNr\) \{ skipped\+\+; return; \}/);
  assert.match(source, /lookupKuehlerUnitMarkets\(equipLookupKey\.split\("\|"\)\)/);
  assert.match(source, /pickKuehlerRowMarket\(/);
  assert.match(source, /equipLookup === "loading"\);/);
});
