"use client";

import { useRef, useState } from "react";
import { FileSpreadsheet, Upload } from "lucide-react";
import { readMhdTemplate, type MhdTemplate } from "@/lib/mhd-list-template";

const accent = "#7C3AED";
const buttonBase = {
  display: "inline-flex", alignItems: "center", gap: 5, padding: "5px 11px", borderRadius: 7, border: "none",
  cursor: "pointer", fontSize: 10, fontWeight: 600,
} as const;
const primaryButton = {
  ...buttonBase, color: "#fff", background: "linear-gradient(to bottom, #8b5cf6, #7C3AED)",
  boxShadow: "inset 0 1px 0.6px rgba(255,255,255,0.33), 0 0 0 1px #6d28d9",
} as const;
const secondaryButton = {
  ...buttonBase, color: "rgba(0,0,0,0.5)", background: "#fff", boxShadow: "inset 0 0 0 1px rgba(0,0,0,0.1)",
} as const;

const countProducts = (count: number) => (count === 1 ? "1 Produkt" : `${count} Produkte`);

/** Reads the products from the Excel form and shows them before they replace the current list. */
export function MhdListUpload({ currentProducts, onApply }: {
  currentProducts: string[];
  onApply: (template: Pick<MhdTemplate, "products" | "columns">) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<{ fileName: string; template: MhdTemplate } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const currentCount = currentProducts.filter((product) => product.trim()).length;

  const readFile = async (file: File) => {
    setPreview(null);
    setError(null);
    try {
      setPreview({ fileName: file.name, template: await readMhdTemplate(file) });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Die Datei konnte nicht gelesen werden.");
    }
  };

  const notes = preview ? [
    ...(currentCount > 0 ? [`Ersetzt die bisherige Liste (${countProducts(currentCount)}).`] : []),
    ...(preview.template.duplicateRows > 0 ? [`${preview.template.duplicateRows} doppelte Zeilen zusammengefasst.`] : []),
    ...(preview.template.skippedTexts.length > 0 ? [`Ohne Position und deshalb nicht übernommen: ${preview.template.skippedTexts.join(", ")}`] : []),
  ] : [];

  return (
    <div style={{ marginBottom: 14 }}>
      <input
        ref={inputRef}
        type="file"
        accept=".xlsx,.xls"
        aria-label="Excel mit MHD-Produkten"
        style={{ display: "none" }}
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void readFile(file);
        }}
      />
      {!preview && (
        <div style={{ display: "flex", alignItems: "center", gap: 9, flexWrap: "wrap" }}>
          <button type="button" style={primaryButton} onClick={() => inputRef.current?.click()}>
            <Upload size={11} strokeWidth={2.2} />
            Excel hochladen
          </button>
          <span style={{ fontSize: 10, color: "rgba(0,0,0,0.4)" }}>Liest die Produkte aus der Spalte „Produkt“.</span>
        </div>
      )}
      {error && <p role="alert" style={{ margin: "7px 0 0", fontSize: 10, fontWeight: 600, color: "#DC2626" }}>{error}</p>}
      {preview && (
        <div style={{ borderRadius: 9, padding: 11, background: "rgba(124,58,237,0.04)", boxShadow: "inset 0 0 0 1px rgba(124,58,237,0.2)" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11, fontWeight: 600, color: "#374151" }}>
            <FileSpreadsheet size={13} strokeWidth={1.8} color={accent} style={{ flexShrink: 0 }} />
            <span style={{ overflowWrap: "anywhere" }}>{preview.fileName}</span>
          </div>
          <p style={{ margin: "5px 0 7px", fontSize: 10, color: "rgba(0,0,0,0.5)" }}>
            <strong style={{ color: accent }}>{countProducts(preview.template.products.length)}</strong>, jeweils {preview.template.columns.join(" und ")}
          </p>
          <ol style={{ margin: 0, padding: "0 0 0 24px", maxHeight: 190, overflowY: "auto", listStyle: "decimal", fontSize: 10.5, lineHeight: 1.65, color: "#374151" }}>
            {preview.template.products.map((product) => <li key={product}>{product}</li>)}
          </ol>
          {notes.map((note) => <p key={note} style={{ margin: "6px 0 0", fontSize: 10, color: "#92400e" }}>{note}</p>)}
          <div style={{ display: "flex", gap: 7, marginTop: 10 }}>
            <button type="button" style={primaryButton} onClick={() => { onApply(preview.template); setPreview(null); }}>
              {countProducts(preview.template.products.length)} übernehmen
            </button>
            <button type="button" style={secondaryButton} onClick={() => setPreview(null)}>Abbrechen</button>
          </div>
        </div>
      )}
    </div>
  );
}
