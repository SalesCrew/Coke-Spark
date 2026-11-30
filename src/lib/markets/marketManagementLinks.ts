import type { MarketRecord } from "@/types/markets";

export type MarketManagementLink = {
  id: string;
  universeMarketId: string;
  coolerMarketId: string;
  displayNameSource: "universum" | "kuehler";
  revision: number;
  operationId: string;
  createdAt: string;
  endedAt: string | null;
};
export type LinkedMarket = MarketRecord & {
  managementLink?: MarketManagementLink & {
    universe: MarketRecord;
    cooler: MarketRecord;
  };
};
export type MarketLinkPreview = {
  universe: MarketRecord;
  cooler: MarketRecord;
  fingerprint: string;
  counts: Array<{
    marketId: string;
    visits: number;
    answers: number;
    photos: number;
    coolers: number;
    drafts: number;
  }>;
  planning: Array<{
    marketId: string;
    campaignId: string;
    campaignName: string;
    section: string;
    gmName: string;
    target: number;
  }>;
  warnings: string[];
};
export type MarketHistoryPage = {
  visits: Array<{
    sessionId: string;
    marketId: string;
    marketName: string;
    gmName: string;
    submittedAt: string | null;
    occurredAt: string;
    startedAt: string;
    sections: Array<{
      section: string;
      campaignId: string;
      fragebogenName: string;
    }>;
    answerCount: number;
    photoCount: number;
  }>;
  hasMore: boolean;
  nextCursor: { beforeAt: string; beforeId: string } | null;
};
/** A display projection ONLY. Never send a projected row to an existing write API. */
export function groupMarketDirectory(
  rows: MarketRecord[],
  links: MarketManagementLink[],
): LinkedMarket[] {
  const byId = new Map(rows.map((row) => [row.id, row]));
  const byUniverse = new Map(
    links
      .filter((l) => !l.endedAt)
      .map((link) => [link.universeMarketId, link]),
  );
  const hidden = new Set(
    links
      .filter(
        (l) =>
          !l.endedAt &&
          byId.has(l.universeMarketId) &&
          byId.has(l.coolerMarketId),
      )
      .map((l) => l.coolerMarketId),
  );
  return rows
    .filter((row) => !hidden.has(row.id))
    .map((universe) => {
      const link = byUniverse.get(universe.id),
        cooler = link && byId.get(link.coolerMarketId);
      if (!link || !cooler) return universe;
      return {
        ...universe,
        name:
          link.displayNameSource === "kuehler" ? cooler.name : universe.name,
        marketType: "both",
        kuehlerStammnr: cooler.kuehlerStammnr,
        cokeMasterNumber: cooler.cokeMasterNumber,
        managementLink: { ...link, universe, cooler },
      };
    });
}
export function originalMarketMembers(row: LinkedMarket): MarketRecord[] {
  return row.managementLink
    ? [row.managementLink.universe, row.managementLink.cooler]
    : [row];
}
export function expandMarketDirectory(rows: LinkedMarket[]): MarketRecord[] {
  return [
    ...new Map(
      rows.flatMap(originalMarketMembers).map((row) => [row.id, row]),
    ).values(),
  ];
}
export function marketCandidateMatches(
  left: MarketRecord,
  right: MarketRecord,
  query: string,
) {
  if (
    left.id === right.id ||
    left.marketType === "both" ||
    right.marketType === "both" ||
    left.marketType === right.marketType
  )
    return false;
  const hay = [
    right.name,
    right.address,
    right.postalCode,
    right.city,
    right.flexNumber,
    right.cokeMasterNumber,
    right.kuehlerStammnr,
  ]
    .join(" ")
    .toLocaleLowerCase("de-AT");
  return hay.includes(query.trim().toLocaleLowerCase("de-AT"));
}
