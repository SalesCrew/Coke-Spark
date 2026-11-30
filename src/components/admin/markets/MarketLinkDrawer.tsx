"use client";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Link2,
  Loader2,
  Search,
  X,
  AlertTriangle,
} from "lucide-react";
import type { MarketRecord } from "@/types/markets";
import {
  BackendApiError,
  previewMarketManagementLink,
  commitMarketManagementLink,
} from "@/lib/api/backend";
import {
  marketCandidateMatches,
  type MarketLinkPreview,
  type MarketManagementLink,
} from "@/lib/markets/marketManagementLinks";
import styles from "./MarketLinkDrawer.module.css";

type Props = {
  market: MarketRecord;
  candidates: MarketRecord[];
  initialQuery?: string;
  hasUnsavedChanges?: boolean;
  onClose: () => void;
  onLinked: (link: MarketManagementLink, preview: MarketLinkPreview) => void;
};
export function MarketLinkDrawer({
  market,
  candidates,
  initialQuery = "",
  hasUnsavedChanges = false,
  onClose,
  onLinked,
}: Props) {
  const [query, setQuery] = useState(initialQuery),
    [candidate, setCandidate] = useState<MarketRecord | null>(null);
  const [preview, setPreview] = useState<MarketLinkPreview | null>(null),
    [step, setStep] = useState<"choose" | "compare" | "confirm">("choose");
  const [nameSource, setNameSource] = useState<"universum" | "kuehler">(
      "universum",
    ),
    [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState<string | null>(null),
    [stale, setStale] = useState(false),
    [closing, setClosing] = useState(false);
  const operation = useRef(crypto.randomUUID()),
    panel = useRef<HTMLElement>(null),
    errorBox = useRef<HTMLDivElement>(null),
    busyRef = useRef(false);
  const close = () => {
    if (busyRef.current) return;
    if (closing) {
      setClosing(false);
      return;
    }
    if (preview || candidate) setClosing(true);
    else onClose();
  };
  const closeRef = useRef(close);
  closeRef.current = close;
  useEffect(() => {
    const active = document.activeElement as HTMLElement | null,
      root = panel.current?.parentElement;
    if (!root) return;
    const others = [...document.body.children]
      .filter((el) => el !== root)
      .map((el) => ({
        el: el as HTMLElement,
        inert: (el as HTMLElement).inert,
      }));
    others.forEach(({ el }) => {
      el.inert = true;
    });
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    panel.current?.focus();
    const keys = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        closeRef.current();
        return;
      }
      if (e.key !== "Tab") return;
      const nodes = [
        ...root.querySelectorAll<HTMLElement>(
          'button:not(:disabled),input:not(:disabled),[tabindex="0"]',
        ),
      ].filter(
        (n) =>
          n.tabIndex >= 0 && n.getClientRects().length && !n.closest("[inert]"),
      );
      if (!nodes.length) {
        e.preventDefault();
        return;
      }
      const first = nodes[0],
        last = nodes.at(-1);
      if (
        e.shiftKey &&
        (document.activeElement === first ||
          !root.contains(document.activeElement))
      ) {
        e.preventDefault();
        last?.focus();
      } else if (
        !e.shiftKey &&
        (document.activeElement === last ||
          !root.contains(document.activeElement))
      ) {
        e.preventDefault();
        first?.focus();
      }
    };
    document.addEventListener("keydown", keys, true);
    return () => {
      others.forEach(({ el, inert }) => {
        el.inert = inert;
      });
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", keys, true);
      if (active?.isConnected) active.focus();
    };
  }, []);
  useEffect(() => {
    if (error) errorBox.current?.focus();
  }, [error]);
  useEffect(() => {
    panel.current?.focus();
  }, [step]);
  useEffect(() => {
    if (closing)
      panel.current
        ?.querySelector<HTMLButtonElement>("[role=alertdialog] button")
        ?.focus();
  }, [closing]);
  async function load(row: MarketRecord) {
    busyRef.current = true;
    setBusy(true);
    setError(null);
    try {
      const data = await previewMarketManagementLink([market.id, row.id]);
      setCandidate(row);
      setPreview(data);
      setStale(false);
      setConfirmed(false);
      setStep("compare");
      operation.current = crypto.randomUUID();
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Vergleich konnte nicht geladen werden.",
      );
    } finally {
      setBusy(false);
      busyRef.current = false;
    }
  }
  async function save() {
    if (!preview || !confirmed || busyRef.current || stale) return;
    busyRef.current = true;
    setBusy(true);
    setError(null);
    try {
      const result = await commitMarketManagementLink({
        marketIds: [preview.universe.id, preview.cooler.id],
        fingerprint: preview.fingerprint,
        operationId: operation.current,
        displayNameSource: nameSource,
        confirmSameLocation: true,
      });
      onLinked(result.link, preview);
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Verknüpfung konnte nicht gespeichert werden.",
      );
      if (e instanceof BackendApiError && e.status === 409) setStale(true);
    } finally {
      setBusy(false);
      busyRef.current = false;
    }
  }
  const choices = candidates.filter((row) =>
    marketCandidateMatches(market, row, query),
  );
  const columns = preview ? [preview.universe, preview.cooler] : [];
  const selectedName =
    preview &&
    (nameSource === "universum" ? preview.universe.name : preview.cooler.name);
  return createPortal(
    <div className={styles.overlay}>
      <button
        tabIndex={-1}
        aria-hidden="true"
        className={styles.backdrop}
        onClick={close}
        disabled={busy}
      />
      <section
        ref={panel}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="market-link-title"
        className={styles.panel}
      >
        <header inert={closing} className={styles.header}>
          <div>
            <span className={styles.eyebrow}>UNIVERSUM + KÜHLER</span>
            <h2 id="market-link-title">
              {step === "choose"
                ? "Markteinträge abgleichen"
                : step === "compare"
                  ? "Einträge vergleichen"
                  : "Abgleich bestätigen"}
            </h2>
          </div>
          <button
            className={styles.icon}
            onClick={close}
            disabled={busy}
            aria-label="Abgleich schließen"
          >
            <X size={16} />
          </button>
        </header>
        <div inert={closing} className={styles.steps} aria-label="Fortschritt">
          {["Auswählen", "Vergleichen", "Bestätigen"].map((label, i) => (
            <span
              key={label}
              aria-current={
                ["choose", "compare", "confirm"][i] === step
                  ? "step"
                  : undefined
              }
            >
              <b>{i + 1}</b>
              {label}
            </span>
          ))}
        </div>
        <div inert={closing} className={styles.body}>
          {error && (
            <div
              ref={errorBox}
              tabIndex={-1}
              role="alert"
              className={styles.error}
            >
              {error}
              {stale && candidate && (
                <button
                  className={styles.secondary}
                  disabled={busy}
                  onClick={() => void load(candidate)}
                >
                  Aktuellen Vergleich laden
                </button>
              )}
            </div>
          )}
          {step === "choose" && (
            <>
              <p>
                Gehören ein Universumsmarkt und ein Kühlermarkt zum selben
                Standort? Hier kannst du sie in der Marktübersicht gemeinsam
                anzeigen.
              </p>
              <div className={styles.origin}>
                <span className={styles.eyebrow}>AUSGEWÄHLTER EINTRAG</span>
                <strong>{market.name}</strong>
                <span>
                  {market.address} · {market.postalCode} {market.city}
                </span>
              </div>
              <label className={styles.search}>
                <Search size={14} />
                <input
                  autoComplete="off"
                  aria-label="Zweiten Markteintrag suchen"
                  placeholder="Name, Adresse oder Nummer suchen …"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
              </label>
              <span className={styles.eyebrow}>
                {market.marketType === "universum"
                  ? "KÜHLERMARKT"
                  : "UNIVERSUMSMARKT"}{" "}
                AUSWÄHLEN · {choices.length}
              </span>
              <div className={styles.choices}>
                {choices.slice(0, 50).map((row) => (
                  <button
                    className={styles.choice}
                    key={row.id}
                    disabled={busy}
                    onClick={() => void load(row)}
                  >
                    <div>
                      <strong>{row.name}</strong>
                      <span>
                        {row.address} · {row.postalCode} {row.city}
                      </span>
                      <span>
                        {row.marketType === "universum"
                          ? `Flex ${row.flexNumber}`
                          : `Stammnr. ${row.kuehlerStammnr || row.cokeMasterNumber}`}
                      </span>
                    </div>
                    <ArrowRight size={14} />
                  </button>
                ))}
                {!choices.length && (
                  <p>
                    Keine passenden Einträge gefunden. Bereits verknüpfte Märkte
                    werden nicht angeboten.
                  </p>
                )}
                {choices.length > 50 && <p>Bitte die Suche eingrenzen.</p>}
              </div>
            </>
          )}
          {preview && step === "compare" && (
            <>
              <p>
                Prüfe beide Einträge. Die ursprünglichen Nummern, Zuordnungen
                und Abgaben bleiben erhalten.
              </p>
              <div className={styles.comparison}>
                {columns.map((row, i) => {
                  const counts = preview.counts.find(
                    (c) => c.marketId === row.id,
                  );
                  return (
                    <div key={row.id} className={styles.column}>
                      <span className={styles.type}>
                        {i === 0 ? "Universum" : "Kühler"}
                      </span>
                      <h3>{row.name}</h3>
                      <dl>
                        {[
                          ["Adresse", row.address],
                          ["PLZ / Ort", `${row.postalCode} ${row.city}`],
                          ["Flex-Nummer", row.flexNumber || "—"],
                          [
                            "Stammnr. Coke",
                            row.cokeMasterNumber || row.kuehlerStammnr || "—",
                          ],
                          [
                            "Standardmarkt Nr.",
                            row.standardMarketNumber || "—",
                          ],
                          ["Zuordnung", row.currentGmName || "—"],
                        ].map(([key, value]) => (
                          <div key={key}>
                            <dt>{key}</dt>
                            <dd>{value}</dd>
                          </div>
                        ))}
                      </dl>
                      <div className={styles.counts}>
                        {counts?.visits ?? 0} Abgaben · {counts?.photos ?? 0}{" "}
                        Fotos
                        <br />
                        {counts?.coolers ?? 0} Kühler · {counts?.drafts ?? 0}{" "}
                        laufende Fragebögen
                      </div>
                    </div>
                  );
                })}
              </div>
              <fieldset className={styles.names}>
                <legend>Name in der Marktübersicht</legend>
                {columns.map((row, i) => (
                  <label key={row.id}>
                    <input
                      type="radio"
                      name="market-display-name"
                      value={i === 0 ? "universum" : "kuehler"}
                      checked={
                        nameSource === (i === 0 ? "universum" : "kuehler")
                      }
                      onChange={() => {
                        setNameSource(i === 0 ? "universum" : "kuehler");
                        operation.current = crypto.randomUUID();
                      }}
                    />
                    {row.name}
                  </label>
                ))}
                <small>
                  Die Namen der Originaleinträge werden nicht geändert.
                </small>
              </fieldset>
              {preview.warnings.map((w) => (
                <div className={styles.warning} key={w}>
                  <AlertTriangle size={14} />
                  <span>{w}</span>
                </div>
              ))}
              {preview.planning.length > 0 && (
                <div className={styles.plans}>
                  <strong>Bestehende Verplanungen bleiben bestehen</strong>
                  {preview.planning.map((p, i) => (
                    <div key={`${p.campaignId}-${p.marketId}-${i}`}>
                      {p.campaignName} · {p.gmName || "ohne GM"} · Soll{" "}
                      {p.target}
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
          {preview && step === "confirm" && (
            <>
              {hasUnsavedChanges && (
                <div className={styles.warning}>
                  <AlertTriangle size={14} />
                  <span>
                    Deine noch nicht gespeicherte Markteingabe wird nicht
                    übernommen. Beim Abbrechen bleibt sie im Formular; beim
                    Verknüpfen wird der gespeicherte Stand verwendet.
                  </span>
                </div>
              )}
              <div className={styles.summary}>
                <div className={styles.linkIcon}>
                  <Link2 size={22} />
                </div>
                <span className={styles.eyebrow}>GEMEINSAMER MARKTEINTRAG</span>
                <h3>{selectedName}</h3>
                <span>Universum + Kühler</span>
              </div>
              <p>
                In „Märkte“ erscheint ein gemeinsamer Eintrag. Die Historie
                zeigt weiterhin jede ursprüngliche Abgabe einzeln.
              </p>
              <ul className={styles.guarantees}>
                <li>
                  <Check size={14} />
                  Antworten, Kommentare und Fotos bleiben am Original.
                </li>
                <li>
                  <Check size={14} />
                  Laufende Besuche und Verplanungen bleiben erhalten.
                </li>
                <li>
                  <Check size={14} />
                  Boni, Auswertungen und Importregeln bleiben unverändert.
                </li>
                <li>
                  <Check size={14} />
                  Die Verknüpfung lässt sich wieder aufheben.
                </li>
              </ul>
              <label className={styles.confirm}>
                <input
                  type="checkbox"
                  checked={confirmed}
                  disabled={busy || stale}
                  onChange={(e) => setConfirmed(e.target.checked)}
                />
                <span>
                  Ich habe geprüft, dass beide Einträge denselben Standort
                  betreffen.
                </span>
              </label>
            </>
          )}
        </div>
        <footer inert={closing} className={styles.footer}>
          {step !== "choose" && (
            <button
              className={styles.secondary}
              disabled={busy}
              onClick={() => {
                setStep(step === "confirm" ? "compare" : "choose");
                setConfirmed(false);
              }}
            >
              <ArrowLeft size={13} />
              Zurück
            </button>
          )}
          <span />
          {step === "choose" ? (
            <button
              className={styles.secondary}
              disabled={busy}
              onClick={close}
            >
              Abbrechen
            </button>
          ) : step === "compare" ? (
            <button
              className={styles.primary}
              disabled={busy || stale}
              onClick={() => setStep("confirm")}
            >
              Weiter
              <ArrowRight size={13} />
            </button>
          ) : (
            <button
              className={styles.primary}
              disabled={busy || !confirmed || stale}
              onClick={() => void save()}
            >
              {busy ? (
                <Loader2 size={14} className={styles.spin} />
              ) : (
                <Link2 size={14} />
              )}{" "}
              {busy ? "Wird gespeichert …" : "Einträge verknüpfen"}
            </button>
          )}
        </footer>
        {closing && (
          <div
            className={styles.dismiss}
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="market-link-discard"
          >
            <h3 id="market-link-discard">Abgleich verlassen?</h3>
            <p>
              Es wurde noch nichts verknüpft. Deine Markteingabe bleibt
              erhalten.
            </p>
            <div>
              <button
                className={styles.secondary}
                onClick={() => setClosing(false)}
              >
                Weiter prüfen
              </button>
              <button className={styles.primary} onClick={onClose}>
                Abgleich verlassen
              </button>
            </div>
          </div>
        )}
      </section>
    </div>,
    document.body,
  );
}
