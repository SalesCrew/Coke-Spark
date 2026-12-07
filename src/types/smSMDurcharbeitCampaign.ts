export type SMDurcharbeitCampaign = {
  id: string; name: string; status: "draft" | "published" | "paused" | "archived";
  startDate: string; endDate: string; questionnaireVersionId: string; revision: number;
  rosterDraft: Array<{ smMarketId: string; smUserId: string | null; sourcePerson?: string | null }>;
  /** registry: SMs follow the Durcharbeit market registry. import: SMs come from the campaign's imported tour list. */
  rosterSource?: "registry" | "import";
  createdAt: string; updatedAt: string;
};
export type SMDurcharbeitTarget = {
  id: string; revision: number; campaignId: string; campaignName: string; campaignStatus: SMDurcharbeitCampaign["status"];
  startDate: string; endDate: string; month: string;
  market: { id: string; internalId: string; name: string; chain: string; address: string; postalCode: string; city: string; region: string };
  smUserId: string | null; smName: string; eligibility: "required" | "waived"; waiverReason: string | null;
  SMDurcharbeitSmOverride?: boolean;
  /** SM from the campaign's imported tour list; null when the campaign follows the registry. */
  campaignDefaultSmUserId?: string | null;
  /** Campaign coverage is independent of month-local execution and answers. */
  completedThisMonth?: boolean;
  campaignCompletion?: { targetId: string; visitId: string; submissionId: string; smUserId: string; month: string; submittedAt: string } | null;
  completed: boolean; available: boolean; draftVisitId: string | null; latestVisitId: string | null; latestSubmissionId: string | null;
  latestVisitSmUserId: string | null;
  completedAt: string | null; visitCount: number;
};
export type SMDurcharbeitTargetList = { month: string; currentMonth: string; months: string[]; targets: SMDurcharbeitTarget[] };
export type SMDurcharbeitQuestionnaireOption = { id: string; templateId: string; name: string; versionNumber: number;
  effectiveFrom: string | null; effectiveTo: string | null; templateStatus?: "active" | "inactive" };
export type SMDurcharbeitCampaignOptions = {
  markets: Array<{ id: string; name: string; address: string; postalCode: string; city: string; region: string; chain: string;
    assignedSmUserId: string | null; sourcePerson: string | null;
    sourceVertriebstyp?: string | null; sourceFirmaBetrieb?: string | null; sourceStrasse?: string | null;
    sourcePlz?: string | null; sourceOrt?: string | null; sourceEmEh?: string | null }>;
  people: Array<{ id: string; firstName: string; lastName: string }>;
  questionnaires: SMDurcharbeitQuestionnaireOption[];
  selectedQuestionnaire?: SMDurcharbeitQuestionnaireOption | null;
};
export type SMDurcharbeitTargetPreview = { target: SMDurcharbeitTarget; questionnaire: { name: string; versionNumber: number };
  profile: { travelTimeEnabled: boolean } };
export type SMDurcharbeitMonthlySummary = { required: number; completed: number; waived: number; physicalVisits: number };
export type SMDurcharbeitQuestionnaireUpdatePreview = {
  campaignId: string; campaignRevision: number; month: string; available: boolean; previewToken: string;
  current: { id: string; name: string; versionNumber: number; questionCount: number };
  next: { id: string | null; name: string; versionNumber: number; questionCount: number };
  requiresPublication: boolean;
  changes: { added: number; removed: number; changed: number };
  preserved: { drafts: number; completed: number };
};
export type SMDurcharbeitCampaignDraft = Pick<SMDurcharbeitCampaign, "name" | "startDate" | "endDate" | "questionnaireVersionId" | "rosterDraft"> & { rosterSource?: "registry" | "import" };
export type SMDurcharbeitPublicationPreview = { campaign: SMDurcharbeitCampaign; months: string[]; marketCount: number; targetCount: number;
  questionnaireRequiresActivation?: boolean;
  unresolved: string[]; overlapping: Array<{ id: string; name: string; marketId: string }>; legacy: Array<{ id: string; marketId: string; workDate: string }>; previewToken: string;
  rosterSource?: "registry" | "import" };
export type SMDurcharbeitMarketEdit = { expectedRevision: number; month: string; scope: "month" | "future"; reason: string;
  roster: Array<{ smMarketId: string; smUserId?: string }> };
export type SMDurcharbeitMarketEditPreview = {
  previewToken: string; changedTargets: number; overlapping: number; legacy: number;
  months: Array<{ month: string; required: number; excluded: number; added: number; included: number; removed: number; protected: number }>;
  protected: Array<{ targetId: string; marketId: string; name: string; month: string; reason: "in_progress" | "completed" }>;
};
export type SMDurcharbeitReportAnswer = {
  targetId: string; smName: string; sourceSubmissionId: string | null; sourceAnswerId: string | null;
  question: { id: string; submissionId: string; questionVersionId: string; questionVersionNumber?: number; questionCodeSnapshot: string;
    questionTypeSnapshot: string; questionTextSnapshot: string; answerOptionsSnapshot: Array<Record<string, unknown>>;
    configSnapshot?: Record<string, unknown>; isApplicable?: boolean; optionalCommentEnabled?: boolean };
  answer: { id: string; answerState: string; answerVersion: number; valueJson: import("./smVisit").SmVisitAnswer | null; answeredAt: string | null } | null;
};
export type SMDurcharbeitReport = {
  month: string; targets: SMDurcharbeitTarget[];
  summary: SMDurcharbeitMonthlySummary & { coveragePercentage: number | null; latestSubmissions: number;
    validQuestionnaireVisits: number; actualMinutes: number; travelMinutes: number; availablePhotoUploads: number };
  questionResults: Array<{ questionVersionId: string; questionCode: string; text: string; type: string;
    applicable: number; answered: number; unanswered: number; average: number | null;
    distribution: Array<{ code: string; label: string; count: number; percentage: number | null }> }>;
  answers: SMDurcharbeitReportAnswer[];
  /** Opt-in export data; every valid physical visit, not just the latest monthly submission. */
  visitAnswers?: SMDurcharbeitReportAnswer[];
  physicalVisits: Array<{ id: string; targetId: string; submissionId: string; smUserId: string; smName: string; marketName: string;
    marketAddress?: string; marketPostalCode?: string; marketCity?: string; questionnaireName?: string; questionnaireVersion?: number;
    questionnaireValid: boolean; submittedAt: string; originalStartedAt: string | null; originalCompletedAt: string | null;
    startedAt: string | null; completedAt: string | null; actualMinutes: number | null; travelMinutes: number | null; timeRevision: number | null }>;
};
/** Admin correction preview: a visit recorded at the wrong market moves to the market actually visited. */
export type SMDurcharbeitVisitMovePreview = {
  month: string;
  campaign: { id: string; name: string };
  visit: { id: string; submissionId: string; smUserId: string; smName: string; submittedAt: string | null; startedAt: string | null; completedAt: string | null;
    answeredCount: number; photoCount: number };
  source: { targetId: string; revision: number; market: SMDurcharbeitMovedMarket; staysCompleted: boolean };
  destination: { targetId: string; revision: number; market: SMDurcharbeitMovedMarket; plannedSmUserId: string; plannedSmName: string; plannedForOtherSm: boolean };
};
export type SMDurcharbeitMovedMarket = { name: string; address: string; postalCode: string; city: string };
