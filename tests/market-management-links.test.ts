import { test } from "node:test";
import assert from "node:assert/strict";
import {
  groupMarketDirectory,
  expandMarketDirectory,
  originalMarketMembers,
  marketCandidateMatches,
  type MarketManagementLink,
} from "../src/lib/markets/marketManagementLinks";
import type { MarketRecord } from "../src/types/markets";
const universe: MarketRecord = {
  id: "universe",
  name: "Universum Original",
  dbName: "Billa",
  address: "Testgasse 1",
  postalCode: "8010",
  city: "Musterstadt",
  region: "Süd",
  emEh: "EH",
  currentGmName: "GM A",
  visitFrequencyPerYear: 12,
  infoFlag: false,
  flexNumber: "FLEX-1",
  cokeMasterNumber: "",
  standardMarketNumber: "STD-1",
  employee: "Team A",
  universeMarket: true,
  marketType: "universum",
  kuehlerStammnr: "",
  isActive: true,
  infoNote: "Originalnotiz",
  ipp: 97.5,
  importSourceFileName: "universe.xlsx",
  importedAt: "2026-10-01T00:00:00Z",
  updatedAt: "2026-11-01T00:00:00Z",
};
const cooler: MarketRecord = {
  ...universe,
  id: "cooler",
  name: "Kühler Original",
  address: "Testgasse 01",
  marketType: "kuehler",
  universeMarket: false,
  flexNumber: "",
  standardMarketNumber: "",
  kuehlerStammnr: "COKE-1",
  cokeMasterNumber: "COKE-1",
  employee: "Team B",
  currentGmName: "GM B",
  ipp: null,
  infoNote: "Andere Originalnotiz",
  updatedAt: "2026-11-02T00:00:00Z",
};
const link: MarketManagementLink = {
  id: "link",
  universeMarketId: universe.id,
  coolerMarketId: cooler.id,
  displayNameSource: "universum",
  revision: 1,
  operationId: "op",
  createdAt: "2026-11-30",
  endedAt: null,
};
test("common directory projects classification without mutating either original record", () => {
  const originals = structuredClone([universe, cooler]);
  const view = groupMarketDirectory([universe, cooler], [link]);
  assert.equal(view.length, 1);
  assert.equal(view[0].marketType, "both");
  assert.equal(view[0].cokeMasterNumber, cooler.cokeMasterNumber);
  assert.equal(view[0].flexNumber, universe.flexNumber);
  assert.equal(view[0].ipp, universe.ipp);
  assert.deepEqual([universe, cooler], originals);
  assert.deepEqual(originalMarketMembers(view[0]), originals);
});
test("name selection affects only display; each editor receives its exact original ID and revision", () => {
  const view = groupMarketDirectory(
    [universe, cooler],
    [{ ...link, displayNameSource: "kuehler" }],
  );
  assert.equal(view[0].id, universe.id);
  assert.equal(view[0].name, cooler.name);
  assert.equal(view[0].managementLink?.universe, universe);
  assert.equal(view[0].managementLink?.cooler, cooler);
  assert.equal(view[0].managementLink?.cooler.updatedAt, cooler.updatedAt);
  assert.equal(view[0].managementLink?.universe.cokeMasterNumber, "");
});
test("management export expands both raw identities once for safe import roundtrips", () => {
  const view = groupMarketDirectory([universe, cooler], [link]);
  assert.deepEqual(expandMarketDirectory(view), [universe, cooler]);
  assert.deepEqual(expandMarketDirectory([...view, cooler]), [
    universe,
    cooler,
  ]);
  assert.deepEqual(
    groupMarketDirectory(
      [universe, cooler],
      [{ ...link, endedAt: "2026-12-01", revision: 2 }],
    ),
    [universe, cooler],
  );
});
test("incomplete membership never hides remaining records; candidate lookup preserves identities", () => {
  assert.deepEqual(groupMarketDirectory([cooler], [link]), [cooler]);
  assert.equal(marketCandidateMatches(universe, cooler, "COKE-1"), true);
  assert.equal(
    marketCandidateMatches(universe, cooler, "GM-Not-A-Market"),
    false,
  );
  assert.equal(marketCandidateMatches(universe, universe, ""), false);
  assert.equal(
    marketCandidateMatches(universe, { ...cooler, marketType: "both" }, ""),
    false,
  );
});
