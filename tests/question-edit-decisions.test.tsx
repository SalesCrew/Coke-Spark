import test from "node:test";
import assert from "node:assert/strict";
import {
  forcedNewQuestionIds,
  QuestionEditCancelledError,
  setQuestionEditDecisionHandler,
  withQuestionEditDecisions,
  type QuestionEditConflict,
  type QuestionEditDecisionRequest,
} from "../src/lib/question-edit-decisions";

const conflict = (id: string, changes: Partial<QuestionEditConflict> = {}): QuestionEditConflict => ({
  id, textBefore: "Jack & Coke im Regal?", textAfter: "Monster im Regal?", changes: ["text"], otherModules: [], otherSpezialIn: [], ruleDependents: [], ...changes,
});

const decisionError = (questions: QuestionEditConflict[]) => Object.assign(new Error("Du änderst eine bestehende Frage."), {
  status: 409,
  code: "question_edit_decision_required",
  data: { error: "Du änderst eine bestehende Frage.", code: "question_edit_decision_required", context: { kind: "module", scope: "main", id: "m", name: "Kopie", fragebogen: [] }, questions },
});

test("a save that needs a decision asks once and is sent again with the chosen decisions", async () => {
  const asked: QuestionEditDecisionRequest[] = [];
  const unregister = setQuestionEditDecisionHandler(async (request) => {
    asked.push(request);
    return { q1: "new" };
  });
  try {
    const sent: unknown[] = [];
    const result = await withQuestionEditDecisions(async (decisions) => {
      sent.push(decisions);
      if (!decisions) throw decisionError([conflict("q1")]);
      return "saved";
    });
    assert.equal(result, "saved");
    assert.deepEqual(sent, [undefined, { q1: "new" }]);
    assert.equal(asked.length, 1);
    assert.equal(asked[0]!.context.name, "Kopie");
  } finally {
    unregister();
  }
});

test("cancelling saves nothing and keeps the editor open with a clear message", async () => {
  const unregister = setQuestionEditDecisionHandler(async () => null);
  try {
    let calls = 0;
    await assert.rejects(
      withQuestionEditDecisions(async () => {
        calls += 1;
        throw decisionError([conflict("q1")]);
      }),
      (error: unknown) => error instanceof QuestionEditCancelledError && /Nicht gespeichert/.test(error.message),
    );
    assert.equal(calls, 1);
  } finally {
    unregister();
  }
});

test("other errors pass through unchanged", async () => {
  const boom = new Error("Modul wurde inzwischen geändert");
  await assert.rejects(withQuestionEditDecisions(async () => { throw boom; }), boom);
});

test("a question whose condition points at a question saved as new is locked to new", () => {
  const questions = [conflict("target", { ruleDependents: [{ id: "trigger", text: "Display platziert?" }] }), conflict("trigger")];
  assert.deepEqual([...forcedNewQuestionIds(questions, { target: "new", trigger: "edit" })], ["trigger"]);
  assert.deepEqual([...forcedNewQuestionIds(questions, { target: "edit", trigger: "edit" })], []);
});
