// Matches Kühler import rows to markets via the cooler's equipment number (Equip.-Nr. / kuehler_internal_id).
// Same normalization as the backend lookup (backend/src/lib/kuehler-unit-lookup.ts).

export type KuehlerUnitMarketMatch = { internalId: string; marketId: string };

export function normalizeKuehlerEquipNr(value: unknown): string {
  const compact = String(value ?? "").trim().replace(/\s+/g, "").toUpperCase();
  return /^\d+\.0+$/.test(compact) ? compact.replace(/\.0+$/, "") : compact;
}

/** Equip.-Nr. → market id, only for numbers that belong to exactly one market. */
export function buildMarketIdByEquipNr(units: KuehlerUnitMarketMatch[]): Map<string, string> {
  const marketIdsByEquipNr = new Map<string, Set<string>>();
  for (const unit of units) {
    const key = normalizeKuehlerEquipNr(unit.internalId);
    if (!key || !unit.marketId) continue;
    const bucket = marketIdsByEquipNr.get(key) ?? new Set<string>();
    bucket.add(unit.marketId);
    marketIdsByEquipNr.set(key, bucket);
  }
  const result = new Map<string, string>();
  for (const [key, marketIds] of marketIdsByEquipNr) {
    if (marketIds.size === 1) result.set(key, Array.from(marketIds)[0] as string);
  }
  return result;
}

export function distinctKuehlerEquipNrs(values: Array<string | undefined | null>): string[] {
  return Array.from(new Set(values.map((value) => normalizeKuehlerEquipNr(value)).filter(Boolean))).sort();
}

export type KuehlerRowMarketPick = {
  status: "matched" | "ambiguous" | "unmatched";
  marketId: string | null;
  candidateIds: string[];
  reason: "kuehler_stammnr" | "kuehler_equip" | "none";
};

/**
 * Decides the market of one Kühler import row.
 * The Stammnr wins when it points to exactly one market. Otherwise the market that holds the cooler
 * (found via Equip.-Nr.) is used, as long as it is one of the Stammnr candidates or there are none.
 * `equipMarketId` must already be limited to markets that may be assigned (active).
 */
export function pickKuehlerRowMarket(stammnrCandidateIds: string[], equipMarketId: string | null): KuehlerRowMarketPick {
  const candidateIds = Array.from(new Set(stammnrCandidateIds));
  if (candidateIds.length === 1) {
    return { status: "matched", marketId: candidateIds[0] as string, candidateIds, reason: "kuehler_stammnr" };
  }
  if (equipMarketId && (candidateIds.length === 0 || candidateIds.includes(equipMarketId))) {
    return { status: "matched", marketId: equipMarketId, candidateIds: [equipMarketId], reason: "kuehler_equip" };
  }
  if (candidateIds.length > 1) {
    return { status: "ambiguous", marketId: null, candidateIds, reason: "kuehler_stammnr" };
  }
  return { status: "unmatched", marketId: null, candidateIds: [], reason: "none" };
}
