// MHD-Liste: a matrix question with one row per product and one column per shelf position.
// A cell holds an ISO date, the text below, or what the user typed as long as it is not a valid date yet.

export const MHD_LIST_SUBTYPE = "mhd";
export const MHD_NOT_AVAILABLE = "nicht vorhanden";
export const MHD_DEFAULT_COLUMNS = ["vorne", "hinten"];

export type MhdListValues = Record<string, string>;

export function isMhdList(config: { matrixSubtype?: unknown } | null | undefined): boolean {
  return config?.matrixSubtype === MHD_LIST_SUBTYPE;
}

export function mhdCellKey(row: string, column: string): string {
  return `${row}: ${column}`;
}

const isoDate = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Accepts what people write on the paper form: 3.2.27, 03.02.2027, 3/2/27 or 030227. */
export function parseMhdDate(input: string, today = new Date()): string | null {
  const text = input.trim();
  const iso = isoDate.exec(text);
  const match = iso
    ? [text, iso[3], iso[2], iso[1]]
    : /^(\d{1,2})[.,/\- ]+(\d{1,2})[.,/\- ]+(\d{4}|\d{2})$/.exec(text) ?? /^(\d{2})(\d{2})(\d{4}|\d{2})$/.exec(text);
  if (!match) return null;
  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = match[3].length === 2 ? 2000 + Number(match[3]) : Number(match[3]);
  // Catches typos such as 3.2.72 and the unfinished "3.2.20" on the way to "3.2.2027".
  if (year < today.getFullYear() - 3 || year > today.getFullYear() + 10) return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function formatMhdValue(value: string, year: "short" | "full" = "full"): string {
  const match = isoDate.exec(value);
  if (!match) return value;
  return `${match[3]}.${match[2]}.${year === "short" ? match[1].slice(2) : match[1]}`;
}

export function isMhdValueValid(value: string | undefined): boolean {
  return value === MHD_NOT_AVAILABLE || isoDate.test(value ?? "");
}

export function parseMhdListValues(answer: unknown): MhdListValues {
  let source = answer;
  if (typeof answer === "string") {
    try {
      source = JSON.parse(answer);
    } catch {
      return {};
    }
  }
  if (!source || typeof source !== "object" || Array.isArray(source)) return {};
  return Object.fromEntries(
    Object.entries(source).filter((entry): entry is [string, string] => typeof entry[1] === "string" && entry[1] !== ""),
  );
}

export function mhdValuesFromCells(
  cells: Array<{ rowKey: string; columnKey: string; cellValueDate: string | null; cellValueText: string | null }>,
): MhdListValues {
  return Object.fromEntries(
    cells
      .map((cell) => [mhdCellKey(cell.rowKey, cell.columnKey), cell.cellValueDate ?? cell.cellValueText ?? ""])
      .filter(([, value]) => value !== ""),
  );
}

export function getMhdListProgress(rows: string[], columns: string[], values: MhdListValues) {
  const rowValues = rows.map((row) => columns.map((column) => values[mhdCellKey(row, column)]));
  return {
    total: rows.length,
    done: rowValues.filter((entries) => entries.every(isMhdValueValid)).length,
    hasInvalidDate: rowValues.some((entries) => entries.some((value) => Boolean(value) && !isMhdValueValid(value))),
  };
}

/** The filled cells in the order of the form, without unfinished input; null when nothing is filled in yet. */
export function getValidMhdValues(rows: string[], columns: string[], values: MhdListValues): MhdListValues | null {
  const entries = rows
    .flatMap((row) => columns.map((column) => mhdCellKey(row, column)))
    .filter((key) => isMhdValueValid(values[key]))
    .map((key) => [key, values[key]]);
  return entries.length > 0 ? Object.fromEntries(entries) : null;
}

/** Columns that take over the date of the first column: still empty, or the same as the first column so far. */
export function getMhdFollowingColumns(row: string, columns: string[], values: MhdListValues): string[] {
  const first = values[mhdCellKey(row, columns[0])];
  return columns.slice(1).filter((column) => {
    const value = values[mhdCellKey(row, column)];
    return !value || value === first;
  });
}

export function setMhdCells(values: MhdListValues, row: string, columns: string[], value: string): MhdListValues {
  const next = { ...values };
  for (const column of columns) {
    if (value) next[mhdCellKey(row, column)] = value;
    else delete next[mhdCellKey(row, column)];
  }
  return next;
}
