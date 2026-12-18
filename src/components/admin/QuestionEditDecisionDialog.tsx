"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Copy, Pencil } from "lucide-react";
import {
  forcedNewQuestionIds,
  setQuestionEditDecisionHandler,
  type QuestionEditChoice,
  type QuestionEditConflict,
  type QuestionEditDecisionRequest,
  type QuestionEditDecisions,
  type QuestionUsageCampaign,
  type QuestionUsageFragebogen,
  type QuestionUsageModule,
} from "@/lib/question-edit-decisions";

const CHANGE_LABELS: Record<string, string> = {
  text: "Text",
  type: "Fragetyp",
  required: "Pflichtfrage",
  config: "Antworten/Einstellungen",
  photoTagIds: "Foto-Tags",
  attachments: "Bilder",
  scoring: "Bewertung",
  rules: "Bedingungen",
  redSurvey: "RED-Frage",
  singleChoiceAvailability: "Verfügbarkeitsfrage",
  singleChoiceAvailabilityType: "Verfügbarkeitsfrage",
  chains: "Handelsketten",
};

function scopeLabel(scope: string, sectionKeywords: string[] = []): string {
  if (scope === "kuehler") return "Kühlerinventur";
  if (scope === "mhd") return "MHD";
  if (scope === "durcharbeit") return "Durcharbeit";
  if (sectionKeywords.includes("flex")) return "Flex";
  if (sectionKeywords.includes("billa")) return "Billa";
  return "Standard";
}

function formatDate(value: string | null): string {
  if (!value) return "";
  const [year, month, day] = value.split("-");
  return `${day}.${month}.${year}`;
}

function campaignBadgeText(campaign: QuestionUsageCampaign): string {
  if (campaign.state === "scheduled") return `geplant ab ${formatDate(campaign.startDate)}`;
  if (campaign.scheduleType === "scheduled" && campaign.endDate) return `läuft bis ${formatDate(campaign.endDate)}`;
  return "läuft";
}

function liveCampaignCount(forms: QuestionUsageFragebogen[]): number {
  return forms.reduce((sum, form) => sum + form.campaigns.filter((campaign) => campaign.state === "active").length, 0);
}

function usedElsewhere(question: QuestionEditConflict): boolean {
  return question.otherModules.length > 0 || question.otherSpezialIn.length > 0;
}

function defaultChoice(question: QuestionEditConflict): QuestionEditChoice {
  return usedElsewhere(question) ? "new" : "edit";
}

function CampaignBadge({ campaign }: { campaign: QuestionUsageCampaign }) {
  const live = campaign.state === "active";
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 4,
        padding: "2px 7px",
        borderRadius: 999,
        fontSize: 10,
        fontWeight: 600,
        color: live ? "#15803d" : "#b45309",
        backgroundColor: live ? "rgba(22,163,74,0.09)" : "rgba(217,119,6,0.10)",
        whiteSpace: "nowrap",
      }}
    >
      <span style={{ width: 5, height: 5, borderRadius: 999, backgroundColor: live ? "#16a34a" : "#d97706" }} />
      {campaign.name} · {campaignBadgeText(campaign)}
    </span>
  );
}

function FormLine({ form }: { form: QuestionUsageFragebogen }) {
  return (
    <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6, fontSize: 11, color: "rgba(0,0,0,0.7)" }}>
      <span style={{ fontWeight: 600 }}>{form.name}</span>
      {form.campaigns.length > 0
        ? form.campaigns.map((campaign, index) => <CampaignBadge key={`${campaign.name}-${index}`} campaign={campaign} />)
        : <span style={{ fontSize: 10, color: "rgba(0,0,0,0.4)" }}>in keiner laufenden oder geplanten Kampagne</span>}
    </div>
  );
}

function ModuleUsage({ module }: { module: QuestionUsageModule }) {
  return (
    <div style={{ padding: "8px 10px", borderRadius: 8, backgroundColor: "rgba(0,0,0,0.025)", display: "flex", flexDirection: "column", gap: 5 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11.5, fontWeight: 700, color: "#1a1a1a" }}>
        Modul „{module.name}“
        <span style={{ fontSize: 9.5, fontWeight: 600, color: "rgba(0,0,0,0.45)", padding: "1px 6px", borderRadius: 4, backgroundColor: "rgba(0,0,0,0.05)" }}>
          {scopeLabel(module.scope, module.sectionKeywords)}
        </span>
      </div>
      {module.fragebogen.length > 0
        ? module.fragebogen.map((form) => <FormLine key={form.id} form={form} />)
        : <div style={{ fontSize: 10.5, color: "rgba(0,0,0,0.4)" }}>in keinem Fragebogen</div>}
    </div>
  );
}

function ChoiceOption({
  selected,
  disabled,
  onSelect,
  icon,
  title,
  children,
  tone,
}: {
  selected: boolean;
  disabled?: boolean;
  onSelect: () => void;
  icon: React.ReactNode;
  title: string;
  children: React.ReactNode;
  tone: "new" | "edit";
}) {
  const accent = tone === "new" ? "#2563eb" : "#DC2626";
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      disabled={disabled}
      onClick={onSelect}
      style={{
        flex: 1,
        minWidth: 0,
        textAlign: "left",
        padding: "10px 12px",
        borderRadius: 9,
        border: "none",
        cursor: disabled ? "not-allowed" : "pointer",
        backgroundColor: selected ? (tone === "new" ? "rgba(37,99,235,0.05)" : "rgba(220,38,38,0.045)") : "#fff",
        boxShadow: selected ? `0 0 0 1.5px ${accent}` : "0 0 0 1px rgba(0,0,0,0.10)",
        opacity: disabled && !selected ? 0.45 : 1,
        display: "flex",
        flexDirection: "column",
        gap: 5,
        transition: "box-shadow 0.12s ease, background-color 0.12s ease",
      }}
    >
      <span style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 12, fontWeight: 700, color: selected ? accent : "#1a1a1a" }}>
        <span
          style={{
            width: 14,
            height: 14,
            borderRadius: 999,
            flexShrink: 0,
            boxShadow: `inset 0 0 0 ${selected ? 4 : 1.5}px ${selected ? accent : "rgba(0,0,0,0.25)"}`,
          }}
        />
        {icon}
        {title}
      </span>
      <span style={{ fontSize: 10.5, lineHeight: 1.55, color: "rgba(0,0,0,0.55)" }}>{children}</span>
    </button>
  );
}

function QuestionCard({
  question,
  index,
  total,
  ownerLabel,
  choice,
  forced,
  onChoose,
}: {
  question: QuestionEditConflict;
  index: number;
  total: number;
  ownerLabel: string;
  choice: QuestionEditChoice;
  forced: boolean;
  onChoose: (choice: QuestionEditChoice) => void;
}) {
  const effective: QuestionEditChoice = forced ? "new" : choice;
  const textChanged = question.textBefore !== question.textAfter;
  const changeLabels = Array.from(new Set(question.changes.map((key) => CHANGE_LABELS[key] ?? key)));
  const liveElsewhere = liveCampaignCount([
    ...question.otherModules.flatMap((module) => module.fragebogen),
    ...question.otherSpezialIn,
  ]);
  return (
    <div style={{ borderRadius: 12, boxShadow: "0 0 0 1px rgba(0,0,0,0.08)", padding: 14, display: "flex", flexDirection: "column", gap: 11 }}>
      <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
        {total > 1 && <div style={{ fontSize: 10, fontWeight: 600, color: "rgba(0,0,0,0.35)" }}>Frage {index + 1} von {total}</div>}
        {textChanged ? (
          <>
            <div style={{ fontSize: 11, color: "rgba(0,0,0,0.45)", textDecoration: "line-through", lineHeight: 1.45 }}>{question.textBefore}</div>
            <div style={{ fontSize: 13, fontWeight: 700, color: "#1a1a1a", lineHeight: 1.4 }}>{question.textAfter}</div>
          </>
        ) : (
          <div style={{ fontSize: 13, fontWeight: 700, color: "#1a1a1a", lineHeight: 1.4 }}>{question.textAfter}</div>
        )}
        <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginTop: 2 }}>
          <span style={{ fontSize: 10, color: "rgba(0,0,0,0.45)" }}>Geändert:</span>
          {changeLabels.map((label) => (
            <span key={label} style={{ fontSize: 10, fontWeight: 600, color: "rgba(0,0,0,0.6)", padding: "1px 6px", borderRadius: 4, backgroundColor: "rgba(0,0,0,0.05)" }}>
              {label}
            </span>
          ))}
        </div>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        <div style={{ fontSize: 10.5, fontWeight: 700, color: "rgba(0,0,0,0.55)", textTransform: "uppercase", letterSpacing: "0.04em" }}>
          Diese Frage (gleiche ID) steckt auch in
        </div>
        {usedElsewhere(question) ? (
          <>
            {question.otherModules.map((module) => <ModuleUsage key={module.id} module={module} />)}
            {question.otherSpezialIn.map((form) => (
              <div key={form.id} style={{ padding: "8px 10px", borderRadius: 8, backgroundColor: "rgba(0,0,0,0.025)", display: "flex", flexDirection: "column", gap: 4 }}>
                <div style={{ fontSize: 11.5, fontWeight: 700, color: "#1a1a1a" }}>Spezialfrage im Fragebogen „{form.name}“</div>
                <FormLine form={form} />
              </div>
            ))}
          </>
        ) : (
          <div style={{ fontSize: 11, color: "rgba(0,0,0,0.5)" }}>Nirgends sonst – nur in {ownerLabel}.</div>
        )}
      </div>

      <div role="radiogroup" style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <ChoiceOption
          tone="new"
          selected={effective === "new"}
          onSelect={() => onChoose("new")}
          icon={<Copy size={12} strokeWidth={2} />}
          title="Als neue Frage anlegen"
        >
          Nur in {ownerLabel} wird die Frage durch die geänderte Version ersetzt. Die Originalfrage bleibt überall sonst unverändert.
          {" "}Neue Frage = neue ID: Prämien-Zuordnung und Vorbelegung aus dem Vorquartal hängen an der alten Frage.
        </ChoiceOption>
        <ChoiceOption
          tone="edit"
          selected={effective === "edit"}
          disabled={forced}
          onSelect={() => onChoose("edit")}
          icon={<Pencil size={12} strokeWidth={2} />}
          title="Diese Frage überall bearbeiten"
        >
          {usedElsewhere(question)
            ? "Die Änderung gilt sofort überall, wo diese Frage steckt (siehe oben). Die ID bleibt gleich."
            : "Die Frage wird direkt geändert. Die ID bleibt gleich, Prämien-Zuordnung und Vorbelegung bleiben erhalten."}
        </ChoiceOption>
      </div>

      {forced && (
        <div style={{ fontSize: 10.5, color: "#1d4ed8", lineHeight: 1.5 }}>
          Wird automatisch neu angelegt: Ihre Bedingung zeigt auf eine Frage, die du als neue Frage anlegst.
        </div>
      )}
      {effective === "new" && question.ruleDependents.length > 0 && (
        <div style={{ fontSize: 10.5, color: "#1d4ed8", lineHeight: 1.5 }}>
          Wird mit neu angelegt, weil ihre Bedingung auf diese Frage zeigt: {question.ruleDependents.map((dependent) => `„${dependent.text}“`).join(", ")}
        </div>
      )}
      {effective === "edit" && liveElsewhere > 0 && (
        <div style={{ display: "flex", gap: 7, alignItems: "flex-start", padding: "8px 10px", borderRadius: 8, backgroundColor: "rgba(220,38,38,0.06)", color: "#b91c1c", fontSize: 11, fontWeight: 600, lineHeight: 1.5 }}>
          <AlertTriangle size={13} strokeWidth={2} style={{ flexShrink: 0, marginTop: 1 }} />
          Läuft gerade in {liveElsewhere === 1 ? "einer Kampagne" : `${liveElsewhere} Kampagnen`} an anderer Stelle: GLs sehen dort ab sofort die geänderte Frage.
        </div>
      )}
    </div>
  );
}

function QuestionEditDecisionDialog({
  request,
  onConfirm,
  onCancel,
}: {
  request: QuestionEditDecisionRequest;
  onConfirm: (decisions: QuestionEditDecisions) => void;
  onCancel: () => void;
}) {
  const [choices, setChoices] = useState<QuestionEditDecisions>(() =>
    Object.fromEntries(request.questions.map((question) => [question.id, request.previous?.[question.id] ?? defaultChoice(question)])),
  );
  const forced = useMemo(() => forcedNewQuestionIds(request.questions, choices), [request.questions, choices]);
  const { context } = request;
  const ownerLabel = context.kind === "module"
    ? (context.id ? `diesem Modul „${context.name}“` : `dem neuen Modul „${context.name}“`)
    : (context.id ? `diesem Fragebogen „${context.name}“` : `dem neuen Fragebogen „${context.name}“`);
  const ownerLive = liveCampaignCount(context.fragebogen);

  useEffect(() => {
    function handleKey(event: KeyboardEvent) {
      if (event.key === "Escape") onCancel();
    }
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, [onCancel]);

  const setAll = (choice: QuestionEditChoice) =>
    setChoices(Object.fromEntries(request.questions.map((question) => [question.id, choice])));

  const confirm = () => {
    const result: QuestionEditDecisions = {};
    for (const question of request.questions) result[question.id] = forced.has(question.id) ? "new" : choices[question.id] ?? defaultChoice(question);
    onConfirm(result);
  };

  const count = request.questions.length;
  return (
    <div
      onClick={onCancel}
      style={{ position: "fixed", inset: 0, zIndex: 10200, backgroundColor: "rgba(0,0,0,0.45)", display: "flex", alignItems: "center", justifyContent: "center" }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="question-edit-decision-title"
        onClick={(event) => event.stopPropagation()}
        style={{
          backgroundColor: "#fff",
          borderRadius: 14,
          boxShadow: "0 24px 64px rgba(0,0,0,0.16), 0 4px 16px rgba(0,0,0,0.06)",
          width: 680,
          maxWidth: "94vw",
          maxHeight: "88vh",
          display: "flex",
          flexDirection: "column",
        }}
      >
        <div style={{ padding: "22px 24px 14px", borderBottom: "1px solid rgba(0,0,0,0.06)", display: "flex", flexDirection: "column", gap: 8 }}>
          <div id="question-edit-decision-title" style={{ fontSize: 15, fontWeight: 700, color: "#1a1a1a", letterSpacing: "-0.02em" }}>
            {count === 1 ? "Du änderst eine bestehende Frage" : `Du änderst ${count} bestehende Fragen`}
          </div>
          <div style={{ fontSize: 11.5, color: "rgba(0,0,0,0.55)", lineHeight: 1.6 }}>
            Jede Frage hat eine feste ID und kann in mehreren Modulen stecken. Wähle je Frage: nur hier als neue Frage anlegen
            oder die Frage überall bearbeiten. Ohne Auswahl wird nichts gespeichert.
          </div>
          <div style={{ padding: "9px 11px", borderRadius: 9, backgroundColor: "rgba(0,0,0,0.03)", display: "flex", flexDirection: "column", gap: 5 }}>
            <div style={{ fontSize: 11.5, fontWeight: 700, color: "#1a1a1a" }}>
              Du speicherst {context.kind === "module" ? "das Modul" : "den Fragebogen"} „{context.name}“
            </div>
            {context.kind === "module" && (
              context.fragebogen.length > 0 ? (
                <>
                  <div style={{ fontSize: 10.5, color: "rgba(0,0,0,0.5)" }}>
                    Dieses Modul steckt in {context.fragebogen.length === 1 ? "diesem Fragebogen" : `${context.fragebogen.length} Fragebögen`} – dort gilt die Änderung in beiden Fällen:
                  </div>
                  {context.fragebogen.map((form) => <FormLine key={form.id} form={form} />)}
                </>
              ) : (
                <div style={{ fontSize: 10.5, color: "rgba(0,0,0,0.5)" }}>
                  {context.id ? "Dieses Modul steckt noch in keinem Fragebogen." : "Neues Modul, noch in keinem Fragebogen."}
                </div>
              )
            )}
            {context.kind === "fragebogen" && context.fragebogen.map((form) => <FormLine key={form.id} form={form} />)}
            {ownerLive > 0 && (
              <div style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 10.5, fontWeight: 600, color: "#b91c1c" }}>
                <AlertTriangle size={12} strokeWidth={2} />
                Läuft gerade – GLs sehen die Änderung hier sofort, egal welche Option du wählst.
              </div>
            )}
          </div>
          {count > 1 && (
            <div style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 10.5, color: "rgba(0,0,0,0.45)" }}>
              Für alle:
              <button type="button" onClick={() => setAll("new")} style={bulkButtonStyle}>neue Frage</button>
              <button type="button" onClick={() => setAll("edit")} style={bulkButtonStyle}>überall bearbeiten</button>
            </div>
          )}
        </div>

        <div style={{ padding: "14px 24px", overflowY: "auto", display: "flex", flexDirection: "column", gap: 12 }}>
          {request.questions.map((question, index) => (
            <QuestionCard
              key={question.id}
              question={question}
              index={index}
              total={count}
              ownerLabel={ownerLabel}
              choice={choices[question.id] ?? defaultChoice(question)}
              forced={forced.has(question.id)}
              onChoose={(choice) => setChoices((previous) => ({ ...previous, [question.id]: choice }))}
            />
          ))}
        </div>

        <div style={{ padding: "12px 24px 18px", borderTop: "1px solid rgba(0,0,0,0.06)", display: "flex", gap: 8, justifyContent: "flex-end" }}>
          <button
            type="button"
            onClick={onCancel}
            style={{
              padding: "8px 16px", borderRadius: 8, border: "none",
              background: "linear-gradient(to bottom, #ffffff, #f5f5f5)",
              boxShadow: "inset 0 1px 0.6px rgba(255,255,255,0.9), inset 0 -1px 0 rgba(0,0,0,0.04), 0 0 0 1px rgba(0,0,0,0.10), 0 1px 4px rgba(0,0,0,0.07)",
              cursor: "pointer", fontSize: 11, fontWeight: 600, color: "rgba(0,0,0,0.5)",
            }}
          >
            Abbrechen
          </button>
          <button
            type="button"
            onClick={confirm}
            style={{
              padding: "8px 18px", borderRadius: 8, border: "none",
              background: "linear-gradient(to bottom, #DC2626, #b91c1c)",
              boxShadow: "inset 0 1px 0.6px rgba(255,255,255,0.33), inset 0 -1px 0 rgba(255,255,255,0.15), 0 0 0 1px #a91b1b, 0 1px 6px rgba(180,20,20,0.14)",
              cursor: "pointer", fontSize: 11, fontWeight: 600, color: "#fff",
            }}
          >
            Mit dieser Auswahl speichern
          </button>
        </div>
      </div>
    </div>
  );
}

const bulkButtonStyle: React.CSSProperties = {
  padding: "3px 9px",
  borderRadius: 6,
  border: "none",
  backgroundColor: "rgba(0,0,0,0.05)",
  color: "rgba(0,0,0,0.65)",
  fontSize: 10.5,
  fontWeight: 600,
  cursor: "pointer",
};

/** Mount once in the admin layout: every module/questionnaire save can ask through it. */
export function QuestionEditDecisionHost() {
  const [request, setRequest] = useState<QuestionEditDecisionRequest | null>(null);
  const resolverRef = useRef<((decisions: QuestionEditDecisions | null) => void) | null>(null);

  useEffect(() => setQuestionEditDecisionHandler((next) => new Promise<QuestionEditDecisions | null>((resolve) => {
    resolverRef.current?.(null);
    resolverRef.current = resolve;
    setRequest(next);
  })), []);

  const finish = useCallback((decisions: QuestionEditDecisions | null) => {
    const resolve = resolverRef.current;
    resolverRef.current = null;
    setRequest(null);
    resolve?.(decisions);
  }, []);

  useEffect(() => () => {
    resolverRef.current?.(null);
    resolverRef.current = null;
  }, []);

  if (!request) return null;
  return (
    <QuestionEditDecisionDialog
      key={request.questions.map((question) => question.id).join(",")}
      request={request}
      onConfirm={(decisions) => finish(decisions)}
      onCancel={() => finish(null)}
    />
  );
}
