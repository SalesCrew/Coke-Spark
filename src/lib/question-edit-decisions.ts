// A question has one ID and can be reused in several modules (and questionnaires as
// Spezialfrage). Editing it changes it everywhere, so the backend refuses to save an edit
// of a saved question until the admin chooses per question:
//   "new"  – save the edited version as a new question in this module/questionnaire only;
//            the original stays unchanged everywhere else.
//   "edit" – really edit this question everywhere it is used.

export const QUESTION_EDIT_DECISION_REQUIRED = "question_edit_decision_required";

export type QuestionEditChoice = "new" | "edit";
export type QuestionEditDecisions = Record<string, QuestionEditChoice>;

export type QuestionUsageCampaign = {
  name: string;
  state: "active" | "scheduled";
  scheduleType: "always" | "scheduled";
  startDate: string | null;
  endDate: string | null;
};

export type QuestionUsageFragebogen = {
  id: string;
  name: string;
  scope: string;
  status: string;
  campaigns: QuestionUsageCampaign[];
};

export type QuestionUsageModule = {
  id: string;
  name: string;
  scope: string;
  sectionKeywords: string[];
  fragebogen: QuestionUsageFragebogen[];
};

export type QuestionEditConflict = {
  id: string;
  textBefore: string;
  textAfter: string;
  changes: string[];
  otherModules: QuestionUsageModule[];
  otherSpezialIn: QuestionUsageFragebogen[];
  /** Questions in the same save whose conditions point at this one; they become new too when this one does. */
  ruleDependents: Array<{ id: string; text: string }>;
};

export type QuestionEditContext = {
  kind: "module" | "fragebogen";
  scope: string;
  id: string | null;
  name: string;
  /** Questionnaires that show the edited module, or the edited questionnaire itself. */
  fragebogen: QuestionUsageFragebogen[];
};

export type QuestionEditDecisionRequest = {
  message: string;
  context: QuestionEditContext;
  questions: QuestionEditConflict[];
  /** Choices from an earlier round, used as preselection. */
  previous?: QuestionEditDecisions;
};

type Handler = (request: QuestionEditDecisionRequest) => Promise<QuestionEditDecisions | null>;

let handler: Handler | null = null;

/** The admin layout registers the dialog here. Returns an unregister function. */
export function setQuestionEditDecisionHandler(next: Handler): () => void {
  handler = next;
  return () => {
    if (handler === next) handler = null;
  };
}

export class QuestionEditCancelledError extends Error {
  constructor() {
    super("Nicht gespeichert: Du hast die Auswahl abgebrochen. Deine Änderungen sind noch im Editor.");
    this.name = "QuestionEditCancelledError";
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object";
}

/** Reads the backend's "please decide" answer from a failed save, or null for any other error. */
export function questionEditDecisionRequest(error: unknown): QuestionEditDecisionRequest | null {
  if (!isRecord(error) || error.code !== QUESTION_EDIT_DECISION_REQUIRED) return null;
  const data = error.data;
  if (!isRecord(data) || !isRecord(data.context) || !Array.isArray(data.questions)) return null;
  return {
    message: typeof data.error === "string" ? data.error : String(error.message ?? ""),
    context: data.context as QuestionEditContext,
    questions: data.questions as QuestionEditConflict[],
  };
}

/** Ids that become new automatically because a condition points at a question chosen as new. */
export function forcedNewQuestionIds(questions: QuestionEditConflict[], decisions: QuestionEditDecisions): Set<string> {
  const forced = new Set<string>();
  for (const question of questions) {
    if (decisions[question.id] !== "new") continue;
    for (const dependent of question.ruleDependents) {
      if (decisions[dependent.id] !== "new") forced.add(dependent.id);
    }
  }
  return forced;
}

/**
 * Runs a save. If the backend asks for a decision, shows the dialog and sends the save again
 * with the chosen decisions. Cancelling the dialog saves nothing.
 */
export async function withQuestionEditDecisions<T>(
  send: (decisions: QuestionEditDecisions | undefined) => Promise<T>,
): Promise<T> {
  let decisions: QuestionEditDecisions | undefined;
  for (let round = 0; round < 3; round += 1) {
    try {
      return await send(decisions);
    } catch (error) {
      const request = questionEditDecisionRequest(error);
      if (!request || !handler) throw error;
      const chosen = await handler({ ...request, previous: decisions });
      if (!chosen) throw new QuestionEditCancelledError();
      decisions = { ...(decisions ?? {}), ...chosen };
    }
  }
  return send(decisions);
}
