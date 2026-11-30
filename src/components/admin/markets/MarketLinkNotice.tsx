"use client";
import { useId, useState } from "react";
import { ChevronDown } from "lucide-react";
import noticeStyles from "./MarketLinkNotice.module.css";
import type {
  LinkedMarket,
  MarketManagementLink,
} from "@/lib/markets/marketManagementLinks";
import styles from "./MarketLinkDrawer.module.css";
export function MarketLinkNotice({
  link,
  canManage,
  onUnlink,
}: {
  link: NonNullable<LinkedMarket["managementLink"]>;
  canManage: boolean;
  onUnlink: (link: MarketManagementLink) => Promise<void>;
}) {
  const contentId = useId();
  const [expanded, setExpanded] = useState(false);
  const [confirm, setConfirm] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState<string | null>(null);
  async function end() {
    setBusy(true);
    setError(null);
    try {
      await onUnlink(link);
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Verknüpfung konnte nicht aufgehoben werden.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className={noticeStyles.disclosure}>
      <button
        type="button"
        className={noticeStyles.toggle}
        aria-expanded={expanded}
        aria-controls={contentId}
        disabled={busy}
        onClick={() => {
          setExpanded((value) => !value);
          setConfirm(false);
        }}
      >
        Verknüpfte Einträge
        <ChevronDown size={12} aria-hidden="true" />
      </button>
      <div id={contentId} hidden={!expanded} className={noticeStyles.content}>
        <p style={{ margin: 0 }}>
          Zwei Originaleinträge, eine gemeinsame Marktansicht. Allgemeine
          Marktdaten und Besuchsfrequenz stammen vom Universumsmarkt.
          Verplanungen und Auswertungen verwenden weiterhin die ursprünglichen
          Einträge.
        </p>
        <div style={{ marginTop: 8 }}>
          Universum: {link.universe.name}
          <span style={{ display: "block", fontSize: 9, color: "#94949d" }}>
            Flex {link.universe.flexNumber || "—"} · Stammnr. Coke{" "}
            {link.universe.cokeMasterNumber || "—"}
          </span>
          <br />
          Kühler: {link.cooler.name}
          <span style={{ display: "block", fontSize: 9, color: "#94949d" }}>
            Stammnr.{" "}
            {link.cooler.kuehlerStammnr || link.cooler.cokeMasterNumber || "—"}
          </span>
        </div>
        {canManage && !confirm && (
          <button
            className={styles.secondary}
            style={{ marginTop: 10, fontSize: 10 }}
            onClick={() => setConfirm(true)}
          >
            Verknüpfung aufheben
          </button>
        )}
        {confirm && (
          <div
            style={{
              border: "1px solid #e5d6d6",
              padding: 12,
              borderRadius: 8,
              marginTop: 10,
            }}
          >
            <p style={{ margin: "0 0 10px" }}>
              Beide Einträge wieder einzeln anzeigen? Abgaben und Fotos bleiben
              unverändert.
            </p>
            {error && (
              <p role="alert" style={{ color: "#b91c1c" }}>
                {error}
              </p>
            )}
            <div
              style={{
                display: "flex",
                gap: 8,
                justifyContent: "flex-end",
                flexWrap: "wrap",
              }}
            >
              <button
                className={styles.secondary}
                disabled={busy}
                onClick={() => setConfirm(false)}
              >
                Abbrechen
              </button>
              <button
                className={styles.primary}
                disabled={busy}
                onClick={() => void end()}
              >
                {busy ? "Wird aufgehoben …" : "Aufheben bestätigen"}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
