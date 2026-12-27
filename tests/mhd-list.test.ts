import assert from "node:assert/strict";
import test from "node:test";
import * as XLSX from "xlsx";
import {
  formatMhdValue, getMhdFollowingColumns, getMhdListProgress, getValidMhdValues, MHD_NOT_AVAILABLE,
  mhdValuesFromCells, parseMhdDate, parseMhdListValues, setMhdCells,
} from "../src/lib/mhd-list";
import { parseMhdTemplate, readMhdTemplate } from "../src/lib/mhd-list-template";

const today = new Date("2026-12-17T09:00:00Z");
const rows = ["Coke Reg. 0,5L PET", "Coke Zero 0,5L PET"];
const columns = ["vorne", "hinten"];
const sizes: Array<[string, string[]]> = [
  ["0,5L PET", ["Coke Reg.", "Coke Zero", "Coke Light", "Fanta Orange", "Sprite", "Mezzo Mix"]],
  ["1L PET", ["Coke Reg.", "Coke Zero", "Coke Light", "Fanta Orange", "Sprite"]],
  ["1,5L PET", ["Coke Reg.", "Coke Zero", "Coke Light", "Fanta Orange", "Sprite", "Mezzo Mix"]],
  ["0,5L PET", ["Cappy Orange gspritzt", "Cappy Apfel gespritzt", "Cappy Ice Fruit"]],
  ["0,33 CAN", ["Coke Reg.", "Coke Zero"]],
];
/** The paper form of the MHD check, rebuilt from the photo on the task. */
const products = sizes.flatMap(([size, names]) => names.map((name) => `${name} ${size}`));
const form = [
  ["Stammnummer", "Produkt", "", "Mindestens haltbar bis", "Geprüft am"],
  ...products.flatMap((product) => columns.map((position) => ["", product, position, "", ""])),
];
const asFile = (sheets: Record<string, unknown[][]>, bookType: "xlsx" | "biff8" = "xlsx") => {
  const workbook = XLSX.utils.book_new();
  for (const [name, content] of Object.entries(sheets)) XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(content), name);
  return new File([XLSX.write(workbook, { type: "array", bookType })], "Blanko.xlsx");
};

test("dates can be typed the way they are written on the paper form", () => {
  for (const input of ["3.2.27", "03.02.27", "03.02.2027", "3/2/27", "3,2,27", "3-2-27", "3 2 27", " 3. 2. 27 ", "030227", "03022027", "2027-02-03"]) {
    assert.equal(parseMhdDate(input, today), "2027-02-03", input);
  }
  for (const input of ["", "3.2", "3.2.2", "3.2.202", "30.2.27", "3.13.27", "0.2.27", "30227", "3.2.20", "3.2.72", "morgen", "nicht vorhanden"]) {
    assert.equal(parseMhdDate(input, today), null, input);
  }
  assert.equal(parseMhdDate("29.2.28", today), "2028-02-29");
  assert.equal(formatMhdValue("2027-02-03"), "03.02.2027");
  assert.equal(formatMhdValue("2027-02-03", "short"), "03.02.27");
  assert.equal(formatMhdValue(MHD_NOT_AVAILABLE), MHD_NOT_AVAILABLE);
});

test("the back row follows the front row until it has its own date", () => {
  const [row] = rows;
  assert.deepEqual(getMhdFollowingColumns(row, columns, {}), ["hinten"]);
  const same = setMhdCells({}, row, columns, "2027-02-03");
  assert.deepEqual(getMhdFollowingColumns(row, columns, same), ["hinten"]);
  assert.deepEqual(getMhdFollowingColumns(row, columns, setMhdCells(same, row, ["hinten"], "2027-03-01")), []);
  assert.deepEqual(setMhdCells(same, row, columns, ""), {});
});

test("a product is done with a date or as not available in every column", () => {
  const progress = (values: Record<string, string>) => getMhdListProgress(rows, columns, values);
  assert.deepEqual(progress({}), { total: 2, done: 0, hasInvalidDate: false });
  const half = setMhdCells(setMhdCells({}, rows[0], columns, "2027-02-03"), rows[1], ["vorne"], "2027-04-06");
  assert.deepEqual(progress(half), { total: 2, done: 1, hasInvalidDate: false });
  assert.deepEqual(progress(setMhdCells(half, rows[1], columns, MHD_NOT_AVAILABLE)), { total: 2, done: 2, hasInvalidDate: false });
  assert.deepEqual(progress(setMhdCells(half, rows[1], ["hinten"], "3.13.27")), { total: 2, done: 1, hasInvalidDate: true });
});

test("only finished entries are sent, in the order of the form", () => {
  const values = { "Coke Zero 0,5L PET: vorne": "2027-04-06", "Coke Reg. 0,5L PET: hinten": "3.2", "Coke Reg. 0,5L PET: vorne": "2027-02-03", "Altes Produkt: vorne": "2027-02-03" };
  assert.equal(JSON.stringify(getValidMhdValues(rows, columns, values)), JSON.stringify({ "Coke Reg. 0,5L PET: vorne": "2027-02-03", "Coke Zero 0,5L PET: vorne": "2027-04-06" }));
  assert.equal(getValidMhdValues(rows, columns, { "Coke Reg. 0,5L PET: vorne": "3.2" }), null);
});

test("stored cells and answers are read back, broken answers count as empty", () => {
  assert.deepEqual(mhdValuesFromCells([
    { rowKey: rows[0], columnKey: "vorne", cellValueDate: "2027-02-03", cellValueText: null },
    { rowKey: rows[0], columnKey: "hinten", cellValueDate: null, cellValueText: MHD_NOT_AVAILABLE },
    { rowKey: rows[1], columnKey: "vorne", cellValueDate: null, cellValueText: null },
  ]), { "Coke Reg. 0,5L PET: vorne": "2027-02-03", "Coke Reg. 0,5L PET: hinten": MHD_NOT_AVAILABLE });
  assert.deepEqual(parseMhdListValues('{"a: vorne":"2027-02-03","a: hinten":""}'), { "a: vorne": "2027-02-03" });
  for (const broken of [undefined, "", "{", "[]", "null", ["x"], 3]) assert.deepEqual(parseMhdListValues(broken), {});
});

test("the paper form becomes 22 products with front and back, as xlsx and as xls", async () => {
  for (const bookType of ["xlsx", "biff8"] as const) {
    assert.deepEqual(await readMhdTemplate(asFile({ Tabelle1: form }, bookType)), { products, columns, duplicateRows: 0, skippedTexts: [] });
  }
  assert.equal(products.length, 22);
});

test("title lines, other sheets, merged product cells, repeated headers and notes do not get in the way", async () => {
  const template = await readMhdTemplate(asFile({
    Info: [["MHD Kontrolle"]],
    Liste: [
      ["MHD Kontrolle 2027"], [],
      ["Stammnummer", " Produkt ", "Position", "Mindestens haltbar bis", "Geprüft am"],
      ["", "Coke  Reg. 0,5L PET", "vorne", "3.2.27"],
      ["", "", "hinten"],
      ["Stammnummer", "Produkt", "Position"],
      ["", "Coke Zero 0,5L PET", "Vorne"],
      ["", "coke zero 0,5L PET", "hinten"],
      ["", "Coke Zero 0,5L PET", "hinten"],
      [],
      ["", "4400 Steyr, Teststraße 1"],
    ],
  }));
  assert.deepEqual(template, { products: rows, columns, duplicateRows: 1, skippedTexts: ["4400 Steyr, Teststraße 1"] });
});

test("a plain product list gets front and back, other positions are taken over", () => {
  assert.deepEqual(parseMhdTemplate([{ name: "A", rows: [["Artikel"], ["Coke"], ["Fanta"], ["Coke"]] }]), { products: ["Coke", "Fanta"], columns, duplicateRows: 1, skippedTexts: [] });
  assert.deepEqual(parseMhdTemplate([{ name: "A", rows: [["Produkt", ""], ["Coke", "oben"], ["Coke", "unten"]] }]).columns, ["oben", "unten"]);
});

test("unusable files are explained", async () => {
  await assert.rejects(readMhdTemplate(asFile({ A: [["Name", "Datum"], ["Coke", "3.2.27"]] })), /keine Spalte „Produkt“/);
  await assert.rejects(readMhdTemplate(asFile({ A: [["Produkt"], [""]] })), /keine Produkte/);
  await assert.rejects(readMhdTemplate(new File([new Uint8Array([0x50, 0x4b, 3, 4, 1, 2, 3])], "kaputt.xlsx")), /konnte nicht gelesen werden/);
});
