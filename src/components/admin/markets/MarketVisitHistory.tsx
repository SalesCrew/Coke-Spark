"use client";
import { useEffect, useState } from "react";
import { fetchMarketManagementHistory } from "@/lib/api/backend";
import type { MarketHistoryPage } from "@/lib/markets/marketManagementLinks";
export function MarketVisitHistory({
  marketId,
  linkId,
}: {
  marketId: string;
  linkId?: string;
}) {
  const [data, setData] = useState<MarketHistoryPage | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState<string | null>(null),
    [retry, setRetry] = useState(0);
  useEffect(() => {
    let live = true;
    setData(null);
    setBusy(true);
    setError(null);
    void fetchMarketManagementHistory(marketId, undefined, linkId)
      .then((d) => {
        if (live) setData(d);
      })
      .catch((e) => {
        if (live)
          setError(
            e instanceof Error
              ? e.message
              : "Verlauf konnte nicht geladen werden.",
          );
      })
      .finally(() => {
        if (live) setBusy(false);
      });
    return () => {
      live = false;
    };
  }, [marketId, linkId, retry]);
  async function more() {
    if (!data?.nextCursor || busy) return;
    setBusy(true);
    setError(null);
    try {
      const next = await fetchMarketManagementHistory(
        marketId,
        data.nextCursor,
        linkId,
      );
      setData((old) =>
        old ? { ...next, visits: [...old.visits, ...next.visits] } : next,
      );
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Weitere Besuche konnten nicht geladen werden.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div style={{ fontSize: 11, lineHeight: 1.6 }}>
      <p style={{ color: "#888892", margin: "0 0 16px" }}>
        {linkId
          ? "Abgaben beider Originaleinträge."
          : "Abgaben dieses Markteintrags."}{" "}
        Markt, Zeitpunkt und Fragebogen bleiben zu jeder Abgabe erhalten.
      </p>
      {error && (
        <div role="alert" style={{ color: "#b91c1c", marginBottom: 12 }}>
          {error}{" "}
          <button onClick={() => (data ? void more() : setRetry((n) => n + 1))}>
            Erneut laden
          </button>
        </div>
      )}
      {data?.visits.map((v) => (
        <article
          key={v.sessionId}
          style={{
            background: "#fff",
            border: "1px solid #e6e6eb",
            borderRadius: 10,
            padding: 13,
            marginBottom: 8,
          }}
        >
          <strong>
            {new Date(v.occurredAt).toLocaleString("de-AT", {
              dateStyle: "medium",
              timeStyle: "short",
            })}
          </strong>
          {!v.submittedAt && (
            <div style={{ fontSize: 9, color: "#898993" }}>
              Besuchsstart · Abgabezeit nicht gespeichert
            </div>
          )}
          <div>{v.gmName || "Ehemaliger Mitarbeiter"}</div>
          <div style={{ color: "#898993", fontSize: 10, marginTop: 5 }}>
            Originalmarkt: {v.marketName}
          </div>
          {v.sections.map((s, i) => (
            <div
              key={`${s.campaignId}-${i}`}
              style={{ fontSize: 10, marginTop: 4 }}
            >
              {s.fragebogenName || s.section}
            </div>
          ))}
          <div style={{ fontSize: 10, color: "#898993", marginTop: 7 }}>
            {v.answerCount} Antworten · {v.photoCount} Fotos
          </div>
        </article>
      ))}
      {busy && <p role="status">Besuche werden geladen …</p>}
      {data && !data.visits.length && (
        <p>Noch keine abgegebenen Besuche vorhanden.</p>
      )}
      {data?.hasMore && (
        <button
          disabled={busy}
          onClick={() => void more()}
          style={{
            font: "inherit",
            padding: "8px 12px",
            border: "1px solid #ddd",
            borderRadius: 8,
            background: "#fff",
            cursor: "pointer",
          }}
        >
          Weitere Besuche laden
        </button>
      )}
    </div>
  );
}
