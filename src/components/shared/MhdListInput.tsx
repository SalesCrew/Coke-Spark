"use client";

import { useRef, useState, type KeyboardEvent } from "react";
import { Check } from "lucide-react";
import {
  formatMhdValue,
  getMhdFollowingColumns,
  getMhdListProgress,
  isMhdValueValid,
  MHD_NOT_AVAILABLE,
  mhdCellKey,
  parseMhdDate,
  setMhdCells,
  type MhdListValues,
} from "@/lib/mhd-list";

const styles = `
  .mhd-list { container-type: inline-size; max-width: 620px; --mhd: #7C3AED; --mhd-soft: rgba(124,58,237,0.07); --mhd-line: rgba(124,58,237,0.25); }
  .mhd-list-progress { display: flex; justify-content: space-between; gap: 8px; margin-bottom: 6px; font-size: 10px; font-weight: 600; color: rgba(0,0,0,0.45); }
  .mhd-list-progress strong { color: var(--mhd); font-weight: 700; }
  .mhd-list-bar { height: 3px; border-radius: 99px; background: var(--mhd-soft); overflow: hidden; margin-bottom: 8px; }
  .mhd-list-bar > div { height: 100%; border-radius: 99px; background: var(--mhd); transition: width 0.25s ease; }
  .mhd-list-row { display: grid; grid-template-columns: minmax(0, 1fr) repeat(var(--mhd-columns), 74px) 104px; align-items: center; gap: 6px; padding: 6px 0; border-top: 1px solid rgba(0,0,0,0.05); }
  .mhd-list-head { border-top: none; padding: 2px 0 4px; font-size: 9px; font-weight: 600; color: rgba(0,0,0,0.4); text-align: center; }
  .mhd-list-name { font-size: 12px; font-weight: 600; line-height: 1.3; color: rgba(0,0,0,0.75); overflow-wrap: anywhere; }
  .mhd-list-row[data-missing="true"] .mhd-list-name { color: rgba(0,0,0,0.38); }
  .mhd-list-row input { width: 100%; min-width: 0; box-sizing: border-box; height: 32px; padding: 0 4px; border: none; outline: none; border-radius: 8px; text-align: center; font-size: 12px; font-weight: 600; font-variant-numeric: tabular-nums; color: rgba(0,0,0,0.75); background: rgba(0,0,0,0.03); box-shadow: inset 0 0 0 1px rgba(0,0,0,0.08); }
  .mhd-list-row input::placeholder { color: rgba(0,0,0,0.25); font-weight: 500; font-size: 10px; }
  .mhd-list-row input[data-filled="true"] { color: var(--mhd); background: var(--mhd-soft); box-shadow: inset 0 0 0 1px var(--mhd-line); }
  .mhd-list-row input:focus { background: #fff; box-shadow: inset 0 0 0 1.5px var(--mhd); }
  .mhd-list-row input[aria-invalid="true"] { color: #DC2626; background: rgba(220,38,38,0.05); box-shadow: inset 0 0 0 1.5px rgba(220,38,38,0.5); }
  .mhd-list-row input:disabled { opacity: 0.5; }
  .mhd-list-missing { display: inline-flex; align-items: center; justify-content: center; gap: 4px; height: 32px; padding: 0 6px; border: none; border-radius: 8px; cursor: pointer; font-size: 9.5px; font-weight: 600; white-space: nowrap; color: rgba(0,0,0,0.42); background: rgba(0,0,0,0.03); box-shadow: inset 0 0 0 1px rgba(0,0,0,0.06); }
  .mhd-list-missing[aria-pressed="true"] { color: #fff; background: rgba(75,85,99,0.92); box-shadow: none; }
  .mhd-list-error { grid-column: 1 / -1; margin: 0; font-size: 10px; font-weight: 600; color: #DC2626; }
  @container (max-width: 430px) {
    .mhd-list-row { grid-template-columns: repeat(var(--mhd-columns), minmax(0, 1fr)) 104px; }
    .mhd-list-name { grid-column: 1 / -1; }
    .mhd-list-head .mhd-list-name { display: none; }
  }
`;

type Draft = { key: string; text: string; followingColumns: string[] };

export function MhdListInput({ rows, columns, values, onChange }: {
  rows: string[];
  columns: string[];
  values: MhdListValues;
  onChange: (values: MhdListValues) => void;
}) {
  const listRef = useRef<HTMLDivElement>(null);
  // Undoing "nicht vorhanden" brings back the dates that were entered before.
  const replacedDates = useRef<Record<string, MhdListValues>>({});
  const [draft, setDraft] = useState<Draft | null>(null);
  const { total, done } = getMhdListProgress(rows, columns, values);

  const changeDate = (row: string, column: string, input: string) => {
    if (!draft) return;
    const text = input.replaceAll(",", ".");
    setDraft({ ...draft, text });
    const date = parseMhdDate(text);
    const isComplete = date !== null || text.trim() === "";
    onChange(setMhdCells(values, row, isComplete ? [column, ...draft.followingColumns] : [column], date ?? text.trim()));
  };

  const toggleMissing = (row: string, isMissing: boolean) => {
    if (isMissing) {
      onChange({ ...setMhdCells(values, row, columns, ""), ...replacedDates.current[row] });
      delete replacedDates.current[row];
      return;
    }
    replacedDates.current[row] = Object.fromEntries(
      columns.map((column) => mhdCellKey(row, column)).filter((key) => values[key]).map((key) => [key, values[key]]),
    );
    onChange(setMhdCells(values, row, columns, MHD_NOT_AVAILABLE));
  };

  const focusNextEmpty = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    const inputs = Array.from(listRef.current?.querySelectorAll("input") ?? []);
    const next = inputs.slice(inputs.indexOf(event.currentTarget) + 1).find((input) => !input.disabled && !input.value);
    if (next) next.focus();
    else event.currentTarget.blur();
  };

  return (
    <div ref={listRef} className="mhd-list" style={{ "--mhd-columns": columns.length } as React.CSSProperties}>
      <style>{styles}</style>
      <div className="mhd-list-progress" role="status">
        <span><strong>{done}</strong> von {total} Produkten erledigt</span>
        <span>{done < total ? `Noch ${total - done} offen` : "Alles erledigt"}</span>
      </div>
      <div className="mhd-list-bar"><div style={{ width: `${total > 0 ? (done / total) * 100 : 0}%` }} /></div>
      <div className="mhd-list-row mhd-list-head" aria-hidden="true">
        <span className="mhd-list-name" />
        {columns.map((column) => <span key={column}>{column}</span>)}
        <span />
      </div>
      {rows.map((row) => {
        const isMissing = columns.every((column) => values[mhdCellKey(row, column)] === MHD_NOT_AVAILABLE);
        const hasError = columns.some((column) => {
          const key = mhdCellKey(row, column);
          return draft?.key !== key && Boolean(values[key]) && !isMhdValueValid(values[key]);
        });
        return (
          <div key={row} className="mhd-list-row" data-missing={isMissing}>
            <span className="mhd-list-name">{row}</span>
            {columns.map((column, columnIndex) => {
              const key = mhdCellKey(row, column);
              const value = values[key] ?? "";
              const isEditing = draft?.key === key;
              return (
                <input
                  key={column}
                  type="text"
                  inputMode="decimal"
                  enterKeyHint="next"
                  autoComplete="off"
                  aria-label={`${row}, ${column}: mindestens haltbar bis`}
                  aria-invalid={!isEditing && value !== "" && !isMhdValueValid(value)}
                  data-filled={isMhdValueValid(value) && !isMissing}
                  disabled={isMissing}
                  placeholder={isMissing ? "–" : column}
                  value={isMissing ? "" : isEditing ? draft.text : formatMhdValue(value, "short")}
                  onFocus={(event) => {
                    setDraft({
                      key,
                      text: formatMhdValue(value, "short"),
                      followingColumns: columnIndex === 0 ? getMhdFollowingColumns(row, columns, values) : [],
                    });
                    event.currentTarget.select();
                  }}
                  onChange={(event) => changeDate(row, column, event.target.value)}
                  onBlur={() => setDraft(null)}
                  onKeyDown={focusNextEmpty}
                />
              );
            })}
            <button type="button" className="mhd-list-missing" aria-pressed={isMissing} onClick={() => toggleMissing(row, isMissing)}>
              {isMissing && <Check size={10} strokeWidth={3} />}
              {MHD_NOT_AVAILABLE}
            </button>
            {hasError && <p className="mhd-list-error" role="alert">Datum prüfen, zum Beispiel 3.2.27</p>}
          </div>
        );
      })}
    </div>
  );
}
