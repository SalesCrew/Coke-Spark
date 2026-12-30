import assert from "node:assert/strict";
import test from "node:test";
import { formatDuration, parseSmDuration, smDurationOptions } from "../src/lib/sm/plannedDuration";

const minutes = (text: string) => { const result = parseSmDuration(text); return result && "value" in result ? Number(result.value) : null; };

test("3,5 h is selectable and the list continues up to 8 h", () => {
  const labels = smDurationOptions("90").map((option) => option.label);
  assert.deepEqual(labels.slice(0, 9), ["45 Min", "1 h", "1,25 h", "1,5 h", "1,75 h", "2 h", "2,5 h", "3 h", "3,5 h"]);
  assert.equal(labels.at(-1), "8 h");
});

test("a stored or typed time outside the usual steps stays visible in order", () => {
  const options = smDurationOptions("200");
  assert.deepEqual(options.slice(7, 10).map((option) => option.label), ["3 h", "3 h 20 Min", "3,5 h"]);
  assert.equal(smDurationOptions("210").length, smDurationOptions("").length);
});

test("typed times are read as hours, clock time or minutes", () => {
  const cases: Array<[string, number]> = [["3,5", 210], ["3.5", 210], [" 3,25 h ", 195], ["3,", 180], ["4", 240], ["0,5", 30], [",5", 30], ["3:15", 195], ["3 h 15", 195], ["3h 15min", 195], ["3:05", 185], ["45 Min", 45], ["210min", 210], ["2 Stunden", 120], ["2 Std.", 120], ["3,33", 200], ["24", 1440]];
  for (const [text, expected] of cases) assert.equal(minutes(text), expected, text);
});

test("unusable entries explain themselves instead of guessing", () => {
  assert.equal(parseSmDuration("  "), null);
  for (const text of ["abc", "0", "35", "25", "3:75", "3:1", "-2", "1441 min", "3,5,1", "24:30"]) assert.ok("error" in parseSmDuration(text)!, text);
  assert.match((parseSmDuration("45") as { error: string }).error, /45 Min/);
});

test("labels keep the established format", () => {
  assert.deepEqual([45, 60, 75, 90, 105, 210, 200].map(formatDuration), ["45 Min", "1 h", "1,25 h", "1,5 h", "1,75 h", "3,5 h", "3 h 20 Min"]);
});
