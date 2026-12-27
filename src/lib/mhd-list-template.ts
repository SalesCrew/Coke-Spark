import { MHD_DEFAULT_COLUMNS } from "./mhd-list";

export type MhdTemplate = {
  products: string[];
  columns: string[];
  /** Rows of the sheet that repeat a product and position that was already read. */
  duplicateRows: number;
  /** Texts below "Produkt" without a position, such as the market address under the table. */
  skippedTexts: string[];
};

type SheetRows = { name: string; rows: unknown[][] };

const clean = (value: unknown): string => String(value ?? "").replace(/\s+/g, " ").trim();
const normalize = (value: unknown): string => clean(value).toLocaleLowerCase("de");
const isProductHeader = (value: unknown): boolean => /^(produkt|artikel)(e|name|bezeichnung)?$/.test(normalize(value));
const isPosition = (value: unknown): boolean => /^(vorne|vorn|hinten|mitte|oben|unten|links|rechts)$/.test(normalize(value));

function findHeader(sheets: SheetRows[]) {
  for (const sheet of sheets) {
    for (const [rowIndex, row] of sheet.rows.slice(0, 40).entries()) {
      const productColumn = row.findIndex(isProductHeader);
      if (productColumn >= 0) return { rows: sheet.rows.slice(rowIndex + 1), productColumn };
    }
  }
  return null;
}

/** Reads the paper form: a "Produkt" column and next to it an optional position column ("vorne"/"hinten"). */
export function parseMhdTemplate(sheets: SheetRows[]): MhdTemplate {
  const header = findHeader(sheets);
  if (!header) throw new Error("In der Datei wurde keine Spalte „Produkt“ gefunden.");

  const { rows, productColumn } = header;
  const width = Math.max(0, ...rows.map((row) => row.length));
  const positionCounts = Array.from({ length: width }, (_, column) =>
    column === productColumn ? 0 : rows.filter((row) => isPosition(row[column])).length);
  const positionColumn = positionCounts.indexOf(Math.max(1, ...positionCounts));

  const products = new Map<string, string>();
  const columns = new Map<string, string>();
  const seen = new Set<string>();
  const skippedTexts: string[] = [];
  let duplicateRows = 0;
  let previousProduct = "";
  for (const row of rows) {
    const position = positionColumn >= 0 && isPosition(row[positionColumn]) ? clean(row[positionColumn]) : "";
    // Merged product cells only carry the name in their first row.
    const product = clean(row[productColumn]) || (position ? previousProduct : "");
    if (!product || isProductHeader(product)) continue;
    if (positionColumn >= 0 && !position) {
      skippedTexts.push(product);
      continue;
    }
    previousProduct = product;

    const key = `${normalize(product)}|${normalize(position)}`;
    if (seen.has(key)) duplicateRows += 1;
    seen.add(key);
    if (!products.has(normalize(product))) products.set(normalize(product), product);
    if (position && !columns.has(normalize(position))) columns.set(normalize(position), position);
  }
  if (products.size === 0) throw new Error("Unter der Spalte „Produkt“ stehen keine Produkte.");
  return {
    products: Array.from(products.values()),
    columns: columns.size > 0 ? Array.from(columns.values()) : MHD_DEFAULT_COLUMNS,
    duplicateRows,
    skippedTexts,
  };
}

export async function readMhdTemplate(file: File): Promise<MhdTemplate> {
  const XLSX = await import("xlsx");
  let sheets: SheetRows[];
  try {
    const workbook = XLSX.read(await file.arrayBuffer(), { type: "array" });
    sheets = workbook.SheetNames.map((name) => ({
      name,
      rows: XLSX.utils.sheet_to_json<unknown[]>(workbook.Sheets[name], { header: 1, defval: "", raw: false }),
    }));
  } catch {
    throw new Error("Die Datei konnte nicht gelesen werden. Bitte eine Excel-Datei auswählen.");
  }
  return parseMhdTemplate(sheets);
}
