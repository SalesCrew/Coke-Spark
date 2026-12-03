/**
 * Tour list import for Durcharbeit campaigns. Pure functions only: no I/O, no React.
 *
 * Tour lists carry no market IDs. Rows are matched against the Durcharbeit market registry using every
 * available field (registry source text, PLZ, street + house number, city, name, chain). Manual decisions
 * are keyed by a normalized address (markets) or the normalized Verplanung text (SMs), so fixing one row
 * fixes every identical row.
 */

export type TourRegistryMarket = {
  id: string; name: string; address: string; postalCode: string; city: string; chain: string; region?: string | null;
  assignedSmUserId?: string | null; sourcePerson?: string | null;
  sourceVertriebstyp?: string | null; sourceFirmaBetrieb?: string | null; sourceStrasse?: string | null;
  sourcePlz?: string | null; sourceOrt?: string | null; sourceEmEh?: string | null;
};
export type TourPerson = { id: string; firstName: string | null; lastName: string | null };
export type TourField = "chain" | "name" | "address" | "postalCode" | "city" | "planner" | "info";
export type TourColumns = Partial<Record<TourField, number>>;
export const TOUR_REQUIRED_FIELDS: TourField[] = ["address", "postalCode", "city", "planner"];
export const TOUR_FIELD_LABELS: Record<TourField, string> = {
  chain: "Vertriebstyp / Kette", name: "Firma / Marktname", address: "Straße", postalCode: "PLZ", city: "Ort", planner: "Verplanung (SM)", info: "Info / Kommentar",
};

export type TourRow = {
  rowNumber: number; chain: string; name: string; address: string; postalCode: string; city: string; planner: string; info: string;
  /** Rows with the same address key are treated as the same market for manual linking. */
  addressKey: string; plannerKey: string;
};
export type TourMarketCandidate = { marketId: string; score: number; reasons: string[] };
export type TourMarketStatus = "matched" | "review" | "unmatched" | "skipped" | "duplicate";
export type TourMarketResolution = {
  row: TourRow; status: TourMarketStatus; marketId: string | null; candidates: TourMarketCandidate[];
  source: "exact" | "auto" | "manual" | null; skipReason: string | null; duplicateOfRow: number | null; plannerConflict: boolean;
};
export type TourPlannerStatus = "matched" | "ambiguous" | "unmatched";
export type TourPlannerResolution = {
  plannerKey: string; planner: string; rowCount: number; status: TourPlannerStatus; smUserId: string | null;
  candidates: string[]; source: "auto" | "manual" | null;
};
export type TourDecisions = {
  /** addressKey → registry market ID chosen by hand. */
  markets: Record<string, string>;
  /** addressKey → true (skip) / false (include despite an automatic skip). */
  skips: Record<string, boolean>;
  /** plannerKey → SM user ID chosen by hand. */
  planners: Record<string, string>;
  /** registry market ID → SM chosen for this one market (e.g. a duplicate row with a different Verplanung). */
  marketSms: Record<string, string>;
};
export const emptyTourDecisions = (): TourDecisions => ({ markets: {}, skips: {}, planners: {}, marketSms: {} });

// ── Normalization ─────────────────────────────────────────────

export function tourText(value: unknown): string {
  return String(value ?? "").toLocaleLowerCase("de-AT")
    .replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss")
    .normalize("NFKD").replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, " ").trim();
}

/** Excel stores PLZ as numbers; keep exactly four digits when present. */
export function tourPostalCode(value: unknown): string {
  const digits = String(value ?? "").replace(/\.0+$/, "").replace(/\D/g, "");
  return digits.length >= 4 ? digits.slice(0, 4) : digits;
}

const STREET_SUFFIXES: Array<[RegExp, string]> = [[/strasse\b/g, "str"], [/\bstr\b/g, "str"]];

/** Street name and house number of the primary address (text after a comma, TOP, Stiege etc. is ignored). */
export function tourStreet(value: unknown): { street: string; number: string } {
  const primary = String(value ?? "").split(/[,;/(]/)[0] ?? "";
  let text = tourText(primary)
    .replace(/\b(top|stiege|stg|tuer|eg|og|lokal|geschaeft|shop)\b.*$/, "")
    .trim();
  for (const [pattern, replacement] of STREET_SUFFIXES) text = text.replace(pattern, replacement);
  const match = /^(.*?)(?:\s+(\d+[a-z]?(?:\s*\d+[a-z]?)?))?\s*$/.exec(text);
  const street = (match?.[1] ?? text).replace(/(\w)\s+(str|gasse|weg|platz|ring|allee|zeile|kai|laende)\b/g, "$1$2").replace(/\s+/g, "");
  const number = (match?.[2] ?? "").replace(/\s+/g, "-");
  return { street, number };
}

export function tourAddressKey(address: unknown, postalCode: unknown, name?: unknown): string {
  const { street, number } = tourStreet(address);
  // Without a street the name is the only stable identity; never let all address-less rows share one decision.
  return street ? `${tourPostalCode(postalCode)}|${street}|${number}` : `${tourPostalCode(postalCode)}|name:${tourText(name)}`;
}

/** Name tokens without the words that appear in almost every market name. */
const NAME_NOISE = new Set(["spar", "billa", "plus", "merkur", "markt", "supermarkt", "sm", "m", "eh", "em", "filiale", "kaufleute", "gmbh", "co", "kg", "der", "die", "das", "am", "an", "im", "in", "und", "wien"]);
function nameTokens(value: unknown): string[] {
  return tourText(value).split(" ").filter(token => token.length > 1 && !NAME_NOISE.has(token));
}

export function tourChainFamily(value: unknown): string {
  const text = tourText(value);
  if (/\bspar\b|eurospar|interspar/.test(text)) return "spar";
  if (/\bbilla\b|merkur|\bbipa\b/.test(text)) return "billa";
  if (/\bpenny\b/.test(text)) return "penny";
  if (/\bhofer\b/.test(text)) return "hofer";
  if (/\bmpreis\b/.test(text)) return "mpreis";
  if (/\badeg\b/.test(text)) return "adeg";
  return text.split(" ")[0] ?? "";
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length; if (!b.length) return a.length;
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    for (let j = 1; j <= b.length; j++) current[j] = Math.min(previous[j]! + 1, current[j - 1]! + 1, previous[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
    previous = current;
  }
  return previous[b.length]!;
}
export function tourSimilarity(a: string, b: string): number {
  if (!a || !b) return 0;
  return 1 - levenshtein(a, b) / Math.max(a.length, b.length);
}
function tokenOverlap(a: string[], b: string[]): number {
  if (!a.length || !b.length) return 0;
  const right = new Set(b);
  const hits = a.filter(token => right.has(token) || [...right].some(other => other.length >= 5 && token.length >= 5 && tourSimilarity(token, other) >= 0.85)).length;
  return hits / Math.max(a.length, b.length);
}

// ── Workbook helpers ──────────────────────────────────────────

const HEADER_SYNONYMS: Record<TourField, RegExp> = {
  chain: /^(vertriebstyp|kette|handelskette|vertriebsschiene|banner|chain)$/,
  name: /^(firma betrieb|firma|betrieb|markt|marktname|name|filiale|filialname|geschaeft)$/,
  address: /^(strasse|str|adresse|anschrift|address|strasse hausnummer|strasse nr)$/,
  postalCode: /^(plz|postleitzahl|zip)$/,
  city: /^(ort|stadt|gemeinde|city)$/,
  planner: /^(verplanung|sm|shelf merchandiser|merchandiser|mitarbeiter|mitarbeiterin|betreuer|betreuung|zustaendig|tour)$/,
  info: /^(info|information|kommentar|bemerkung|anmerkung|hinweis|notiz)$/,
};

export function detectTourColumns(header: unknown[]): TourColumns {
  const columns: TourColumns = {};
  header.forEach((cell, index) => {
    const text = tourText(cell);
    if (!text) return;
    for (const field of Object.keys(HEADER_SYNONYMS) as TourField[]) {
      if (columns[field] === undefined && HEADER_SYNONYMS[field].test(text)) { columns[field] = index; break; }
    }
  });
  return columns;
}

export function tourColumnsComplete(columns: TourColumns): boolean {
  return TOUR_REQUIRED_FIELDS.every(field => columns[field] !== undefined);
}

export type TourSheet = { name: string; rows: string[][] };
/** First sheet whose header names every required column; otherwise the first sheet with the most of them. */
export function chooseTourSheet(sheets: TourSheet[]): { sheet: TourSheet | null; columns: TourColumns } {
  let best: { sheet: TourSheet | null; columns: TourColumns; score: number } = { sheet: sheets[0] ?? null, columns: sheets[0] ? detectTourColumns(sheets[0].rows[0] ?? []) : {}, score: -1 };
  for (const sheet of sheets) {
    const columns = detectTourColumns(sheet.rows[0] ?? []);
    if (tourColumnsComplete(columns)) return { sheet, columns };
    const score = TOUR_REQUIRED_FIELDS.filter(field => columns[field] !== undefined).length;
    if (score > best.score) best = { sheet, columns, score };
  }
  return { sheet: best.sheet, columns: best.columns };
}

export function parseTourRows(rows: unknown[][], columns: TourColumns): TourRow[] {
  const cell = (row: unknown[], field: TourField) => columns[field] === undefined ? "" : String(row[columns[field]!] ?? "").replace(/\s+/g, " ").trim();
  return rows.slice(1).flatMap((row, index) => {
    if (!row.some(value => String(value ?? "").trim())) return [];
    const parsed = {
      rowNumber: index + 2, chain: cell(row, "chain"), name: cell(row, "name"), address: cell(row, "address"),
      postalCode: tourPostalCode(cell(row, "postalCode")), city: cell(row, "city"), planner: cell(row, "planner"), info: cell(row, "info"),
    };
    if (!parsed.address && !parsed.name && !parsed.postalCode) return [];
    return [{ ...parsed, addressKey: tourAddressKey(parsed.address, parsed.postalCode, parsed.name), plannerKey: tourText(parsed.planner) }];
  });
}

// ── Market matching ───────────────────────────────────────────

/** Rows the list itself marks as permanently closed are left out unless the user includes them. */
export function tourAutoSkipReason(info: string): string | null {
  const text = tourText(info);
  if (/(auf dauer|dauerhaft|endgueltig|permanent)\s+geschlossen/.test(text)) return "Markt auf Dauer geschlossen";
  return null;
}

type PreparedMarket = {
  market: TourRegistryMarket; postalCode: string; city: string; family: string; streets: Array<{ street: string; number: string }>;
  names: string[]; exactKeys: Set<string>;
};
function exactKey(chain: unknown, address: unknown, postalCode: unknown, city: unknown) {
  return [tourText(chain), tourText(address), tourPostalCode(postalCode), tourText(city)].join("|");
}
export function prepareTourMarkets(markets: TourRegistryMarket[]): PreparedMarket[] {
  return markets.map(market => {
    const addresses = [market.sourceStrasse, market.address].filter(Boolean);
    return {
      market, postalCode: tourPostalCode(market.sourcePlz || market.postalCode), city: tourText(market.sourceOrt || market.city),
      family: tourChainFamily(market.sourceVertriebstyp || market.chain || market.name),
      streets: addresses.map(tourStreet), names: [...new Set([...nameTokens(market.sourceFirmaBetrieb), ...nameTokens(market.name)])],
      exactKeys: new Set([
        exactKey(market.sourceVertriebstyp, market.sourceStrasse, market.sourcePlz, market.sourceOrt),
        exactKey(market.chain, market.address, market.postalCode, market.city),
      ]),
    };
  });
}

export function scoreTourMarket(row: TourRow, prepared: PreparedMarket): TourMarketCandidate {
  const reasons: string[] = [];
  if (prepared.exactKeys.has(exactKey(row.chain, row.address, row.postalCode, row.city))) return { marketId: prepared.market.id, score: 100, reasons: ["Identisch mit Marktbestand"] };
  let score = 0;
  const street = tourStreet(row.address);
  if (row.postalCode && row.postalCode === prepared.postalCode) { score += 30; reasons.push("PLZ"); }
  else if (row.postalCode && prepared.postalCode && row.postalCode.slice(0, 2) !== prepared.postalCode.slice(0, 2)) score -= 30;
  const streetScore = Math.max(0, ...prepared.streets.map(other => tourSimilarity(street.street, other.street)));
  if (streetScore >= 0.6) { score += Math.round(35 * streetScore); reasons.push(streetScore === 1 ? "Straße" : "Straße ähnlich"); }
  if (street.number) {
    if (prepared.streets.some(other => other.number && other.number === street.number)) { score += 20; reasons.push("Hausnummer"); }
    else if (prepared.streets.some(other => other.number && other.number.split("-")[0] === street.number.split("-")[0])) { score += 12; reasons.push("Hausnummer"); }
    else if (prepared.streets.some(other => other.number)) score -= 20;
  }
  const city = tourText(row.city);
  if (city && (city === prepared.city || tourSimilarity(city, prepared.city) >= 0.85 || city.startsWith(prepared.city) || prepared.city.startsWith(city))) { score += 8; reasons.push("Ort"); }
  const names = nameTokens(row.name);
  if (names.length && prepared.names.length) {
    const overlap = tokenOverlap(names, prepared.names);
    if (overlap > 0) { score += Math.round(15 * overlap); reasons.push("Name"); }
  }
  const family = tourChainFamily(row.chain || row.name);
  if (family && prepared.family) {
    if (family === prepared.family) { score += 5; reasons.push("Kette"); } else score -= 25;
  }
  return { marketId: prepared.market.id, score: Math.max(0, Math.min(99, score)), reasons };
}

export const TOUR_AUTO_MATCH_SCORE = 75;
export const TOUR_REVIEW_SCORE = 45;

type TourMarketIndex = { all: PreparedMarket[]; byPostalCode: Map<string, PreparedMarket[]>; byStreet: Map<string, PreparedMarket[]> };
export function indexTourMarkets(prepared: PreparedMarket[]): TourMarketIndex {
  const byPostalCode = new Map<string, PreparedMarket[]>(), byStreet = new Map<string, PreparedMarket[]>();
  const add = (map: Map<string, PreparedMarket[]>, key: string, market: PreparedMarket) => { if (key) map.set(key, [...(map.get(key) ?? []), market]); };
  for (const market of prepared) { add(byPostalCode, market.postalCode, market); for (const street of new Set(market.streets.map(s => s.street))) add(byStreet, street, market); }
  return { all: prepared, byPostalCode, byStreet };
}

export function matchTourMarket(row: TourRow, markets: PreparedMarket[] | TourMarketIndex): { status: "matched" | "review" | "unmatched"; marketId: string | null; candidates: TourMarketCandidate[]; exact: boolean } {
  // Same PLZ or same street first; a full scan only when neither exists (e.g. a PLZ typo with a renamed street).
  let pool: PreparedMarket[];
  if (Array.isArray(markets)) pool = markets;
  else {
    const street = tourStreet(row.address);
    const sameStreet = (markets.byStreet.get(street.street) ?? []).filter(market => !street.number || market.streets.some(other => other.street === street.street && other.number === street.number));
    const near = new Set([...(markets.byPostalCode.get(row.postalCode) ?? []), ...sameStreet]);
    pool = near.size ? [...near] : markets.all;
  }
  const candidates = pool.map(market => scoreTourMarket(row, market)).filter(candidate => candidate.score >= 25)
    .sort((a, b) => b.score - a.score || a.marketId.localeCompare(b.marketId)).slice(0, 5);
  const [best, next] = candidates;
  if (!best || best.score < TOUR_REVIEW_SCORE) return { status: "unmatched", marketId: null, candidates, exact: false };
  const exact = best.score === 100 && (!next || next.score < 100);
  if (exact || (best.score >= TOUR_AUTO_MATCH_SCORE && (!next || best.score - next.score >= 10))) return { status: "matched", marketId: best.marketId, candidates, exact };
  return { status: "review", marketId: null, candidates, exact: false };
}

// ── SM matching ───────────────────────────────────────────────

const PLANNER_NOISE = new Set(["und", "u", "bzw", "oder", "sm", "team", "tour", "frau", "herr", "hr", "fr"]);
export function matchTourPlanner(planner: string, people: TourPerson[]): { status: TourPlannerStatus; smUserId: string | null; candidates: string[] } {
  const tokens = tourText(planner).split(" ").filter(token => token.length > 1 && !PLANNER_NOISE.has(token));
  if (!tokens.length) return { status: "unmatched", smUserId: null, candidates: [] };
  const same = (a: string, b: string) => a === b || (a.length >= 5 && b.length >= 5 && levenshtein(a, b) <= 1);
  const scored = people.map(person => {
    const last = tourText(person.lastName).split(" ").filter(Boolean), first = tourText(person.firstName).split(" ").filter(Boolean);
    const lastHit = last.length > 0 && last.every(part => tokens.some(token => same(token, part)));
    const firstHit = first.length > 0 && first.some(part => tokens.some(token => same(token, part)));
    return { id: person.id, lastHit, firstHit };
  });
  const byLast = scored.filter(person => person.lastHit);
  if (byLast.length === 1) return { status: "matched", smUserId: byLast[0]!.id, candidates: [byLast[0]!.id] };
  if (byLast.length > 1) {
    const both = byLast.filter(person => person.firstHit);
    if (both.length === 1) return { status: "matched", smUserId: both[0]!.id, candidates: byLast.map(person => person.id) };
    return { status: "ambiguous", smUserId: null, candidates: (both.length ? both : byLast).map(person => person.id) };
  }
  const byFirst = scored.filter(person => person.firstHit);
  return { status: byFirst.length ? "ambiguous" : "unmatched", smUserId: null, candidates: byFirst.slice(0, 5).map(person => person.id) };
}

// ── Whole-list resolution ─────────────────────────────────────

export type TourResolution = {
  markets: TourMarketResolution[]; planners: TourPlannerResolution[];
  roster: Array<{ smMarketId: string; smUserId: string | null; sourcePerson: string | null }>;
  counts: Record<TourMarketStatus, number> & { total: number; plannersOpen: number; ready: boolean };
};

export function resolveTour(rows: TourRow[], registry: TourRegistryMarket[], people: TourPerson[], decisions: TourDecisions): TourResolution {
  const prepared = indexTourMarkets(prepareTourMarkets(registry)), known = new Set(registry.map(market => market.id));
  const activePeople = new Set(people.map(person => person.id));
  const automatic = new Map<string, ReturnType<typeof matchTourMarket>>();
  const firstByMarket = new Map<string, TourMarketResolution>();
  const markets: TourMarketResolution[] = rows.map(row => {
    const manualSkip = decisions.skips[row.addressKey];
    const autoSkip = tourAutoSkipReason(row.info);
    const skipReason = manualSkip === true ? "Manuell ausgelassen" : manualSkip === false ? null : autoSkip;
    const manual = decisions.markets[row.addressKey];
    let match = automatic.get(row.addressKey + "|" + tourText(row.name) + "|" + tourText(row.chain));
    if (!match) { match = matchTourMarket(row, prepared); automatic.set(row.addressKey + "|" + tourText(row.name) + "|" + tourText(row.chain), match); }
    const marketId = manual && known.has(manual) ? manual : match.marketId;
    const source = manual && known.has(manual) ? "manual" as const : match.marketId ? (match.exact ? "exact" as const : "auto" as const) : null;
    const status: TourMarketStatus = skipReason ? "skipped" : marketId ? "matched" : match.status === "review" ? "review" : "unmatched";
    return { row, status, marketId, candidates: match.candidates, source, skipReason, duplicateOfRow: null, plannerConflict: false };
  });
  for (const resolution of markets) {
    if (resolution.status !== "matched" || !resolution.marketId) continue;
    const first = firstByMarket.get(resolution.marketId);
    if (!first) { firstByMarket.set(resolution.marketId, resolution); continue; }
    resolution.status = "duplicate"; resolution.duplicateOfRow = first.row.rowNumber;
    if (first.row.plannerKey !== resolution.row.plannerKey) { first.plannerConflict = true; resolution.plannerConflict = true; }
  }
  const included = markets.filter(resolution => resolution.status === "matched");
  const plannerRows = new Map<string, { planner: string; rowCount: number }>();
  for (const resolution of included) {
    const entry = plannerRows.get(resolution.row.plannerKey) ?? { planner: resolution.row.planner, rowCount: 0 };
    entry.rowCount++; plannerRows.set(resolution.row.plannerKey, entry);
  }
  const planners = [...plannerRows].map(([plannerKey, entry]): TourPlannerResolution => {
    const manual = decisions.planners[plannerKey];
    if (manual && activePeople.has(manual)) return { plannerKey, planner: entry.planner, rowCount: entry.rowCount, status: "matched", smUserId: manual, candidates: [manual], source: "manual" };
    const match = matchTourPlanner(entry.planner, people);
    return { plannerKey, planner: entry.planner, rowCount: entry.rowCount, ...match, source: match.smUserId ? "auto" : null };
  }).sort((a, b) => Number(a.status === "matched") - Number(b.status === "matched") || b.rowCount - a.rowCount || a.planner.localeCompare(b.planner, "de-AT"));
  const plannerById = new Map(planners.map(planner => [planner.plannerKey, planner]));
  const roster = included.map(resolution => {
    const override = decisions.marketSms[resolution.marketId!];
    const smUserId = override && activePeople.has(override) ? override : plannerById.get(resolution.row.plannerKey)?.smUserId ?? null;
    return { smMarketId: resolution.marketId!, smUserId, sourcePerson: resolution.row.planner || null };
  });
  const counts = { matched: 0, review: 0, unmatched: 0, skipped: 0, duplicate: 0, total: markets.length, plannersOpen: planners.filter(planner => !planner.smUserId).length, ready: false };
  for (const resolution of markets) counts[resolution.status]++;
  counts.ready = counts.review === 0 && counts.unmatched === 0 && roster.length > 0 && roster.every(row => row.smUserId);
  return { markets, planners, roster, counts };
}

/** How many rows a manual market decision would affect (same normalized address). */
export function tourRowsWithAddress(rows: TourRow[], addressKey: string): number {
  return rows.filter(row => row.addressKey === addressKey).length;
}
