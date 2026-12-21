import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import type { Fragebogen } from "../src/types/fragebogen";
import { BillaFragebogenEditor } from "../src/components/admin/BillaFragebogenEditor";
import { KuehlerFragebogenEditor } from "../src/components/admin/KuehlerFragebogenEditor";
import { MhdFragebogenEditor } from "../src/components/admin/MhdFragebogenEditor";

// The backend refuses a questionnaire save (409 fragebogen_stale_version) unless the
// editor sends the version it opened. Every questionnaire editor must send it and
// show a failed save instead of swallowing it.
const editors = ["FragebogenEditor", "FlexFragebogenEditor", "BillaFragebogenEditor", "KuehlerFragebogenEditor", "MhdFragebogenEditor"];

for (const editor of editors) {
  test(`${editor} sends the opened version and shows a failed save`, () => {
    const source = readFileSync(new URL(`../src/components/admin/${editor}.tsx`, import.meta.url), "utf8");
    assert.match(source, /updatedAt: existingFragebogen\?\.updatedAt,/);
    assert.match(source, /moduleRemovalConfirmed: Boolean\(existingFragebogen\?\.moduleIds\.length && selectedModules\.length === 0\)/);
    assert.match(source, /catch \(error\) \{\s*setSaveError\(/);
    assert.match(source, /role="alert"/);
  });
}

const fragebogen: Fragebogen = {
  id: "fb-1",
  name: "Testfragebogen",
  description: "",
  moduleIds: ["modul-nicht-geladen"],
  markets: [],
  scheduleType: "always",
  createdAt: "2026-12-01T00:00:00.000Z",
  updatedAt: "2026-12-21T13:02:13.123Z",
  status: "active",
  nurEinmalAusfuellbar: false,
  spezialfragen: [],
};

for (const [label, Editor] of [["Billa", BillaFragebogenEditor], ["Kühler", KuehlerFragebogenEditor], ["MHD", MhdFragebogenEditor]] as const) {
  test(`${label} editor keeps an assignment whose module is not loaded and blocks saving`, () => {
    const html = renderToStaticMarkup(<Editor existingFragebogen={fragebogen} availableModules={[]} onSave={async () => {}} onClose={() => {}} />);
    assert.match(html, /Zugeordnete Module sind noch nicht geladen/);
    assert.match(html, /Modul nicht geladen/);
    assert.match(html, /<button[^>]*disabled=""[^>]*>Speichern<\/button>/);
  });
}
