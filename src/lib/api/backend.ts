"use client";

import { kurtiDisplayPayload, type KurtiPerson } from "@/lib/kurti-identity";

import { saveSmPhotoJob, type SmPhotoUploadJob } from "@/lib/sm/photoUpload";

import { getCustomerAdminPageKeyForPath } from "@/lib/auth/customerPageKey";

import { visibleSmAssignments } from "@/lib/sm/assignmentVisibility";
import { smVisitApiPath, SMDurcharbeitVisitId } from "@/lib/sm/SMDurcharbeitVisitReference";
import type { SMDurcharbeitTarget, SMDurcharbeitTargetPreview } from "@/types/smSMDurcharbeitCampaign";
import type { SmManagementApi, SmManagementReport, SmManagementList, SmManagementDetail, SmManagementHistory, SmAdminPhotoReceipt } from "@/types/smManagement";
import type { SmPhotoArchiveApi } from "@/types/smPhotoArchive";
import type { GMRecord } from "@/types/gebietsmanager";
import type { SMRecord } from "@/types/shelfmerchandiser";
import type {
  CreateSmMarketInput,
  ImportSmMarketsInput,
  ManualSmMarketUserMatchResult,
  SmMarketImportSummary,
  SmMarketRecord,
  SmMarketUserSyncResult,
  UpdateSmMarketInput,
} from "@/types/smMarkets";
import type { KuehlerUnitRecord, MarketRecord } from "@/types/markets";
import type { Fragebogen, Module, Question, SingleChoiceAvailabilityType } from "@/types/fragebogen";
import type {
  Campaign,
  CampaignMarketAssignmentInput,
  CampaignMarketOverlapConflict,
  CreateCampaignInput,
  UpdateCampaignInput,
} from "@/types/campaign";
import type { PraemienGmBonusSummary, PraemienQuarter, PraemienSourceRef } from "@/types/praemien";
import type { ColumnMapping, ImportDatasetType, ImportSummary, KuehlerUpdateIdentifier, MarketUpdateSnapshotPreview } from "@/utils/marketImport";
import type { IppQuestionAuditRow } from "@/types/ipp";
import type { CreateLagerInput, LagerRecord, UpdateLagerInput } from "@/types/lager";
import type { RedMonthConfig, RedMonthCurrentPayload, RedMonthPeriod, RedMonthYear } from "@/types/red-month";
import type { SmModule, SmQuestionnaireCatalogScope, SmQuestionnaire } from "@/types/smQuestionnaire";
import type {
  AdminGmPlanningVisit,
  CreateSmPlanningAssignmentInput,
  CreateSmPlanningSeriesInput,
  SmGlobalQuestionnaireConfiguration,
  SmPlanningAssignment,
  SmPlanningMutationResult,
  SmPlanningReassignmentScope,
  SmTimeChangeRequest,
  UpdateSmPlanningAssignmentInput,
} from "@/types/smPlanning";
import type { SmAdminMessagesPayload, SmInboxMessage } from "@/types/smMessages";
import type { SmVisitAnswer, SmVisitPayload, SmVisitReceipt } from "@/types/smVisit";
import type { SmDashboardPayload, SmDashboardQuery, SmHomeDashboardPayload } from "@/types/smDashboard";
import type {
  SmActivityAnswerChangeRequest,
  SmActivitySubmissionDeleteRequest,
  SmAdminTimeChangeRequest,
  SmCompletedActivitySummary,
} from "@/types/smActivity";
import { emitClientTelemetry } from "@/lib/clientTelemetry";
import {
  LEGACY_AUTH_STORAGE_KEY,
  clearAllAuthSessions,
  emitAuthSessionChanged,
  readActiveAuthSession,
  readActiveAuthSessionWithTarget,
  saveActiveAuthSession,
  subscribeToAuthSessionChanges,
  type AuthSessionPayload,
  type KundePagePermissions,
} from "@/lib/auth/sessionRegistry";
import {
  isSmOfflineCacheTimestampFresh,
  sanitizeSmVisitPayloadForPersistentCache,
} from "@/lib/sm/privacyCache";

import { withQuestionEditDecisions } from "@/lib/question-edit-decisions";

export type LoginRole = "gm" | "sm" | "admin" | "sm_admin" | "kunde";
export type { AuthSessionPayload };

const BACKEND_URL = (process.env.NEXT_PUBLIC_BACKEND_URL ?? "http://localhost:4000").replace(/\/$/, "");
export const AUTH_STORAGE_KEY = LEGACY_AUTH_STORAGE_KEY;

export class BackendApiError extends Error {
  status: number;
  code: string | null;
  data: unknown;

  constructor(message: string, status: number, code: string | null, data: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.data = data;
  }
}

export class BackendTimeoutError extends Error {
  constructor(message = "Die Anfrage hat zu lange gedauert. Bitte erneut versuchen.") {
    super(message);
    this.name = "BackendTimeoutError";
  }
}

type BackendUser = {
  id: string;
  role: "admin" | "sm_admin" | "gm" | "sm" | "kunde";
  email: string;
  firstName: string;
  lastName: string;
  phone?: string | null;
  address?: string | null;
  city?: string | null;
  postalCode?: string | null;
  region?: string | null;
  travelTimeEnabled?: boolean | null;
  isBillaGm?: boolean | null;
  isSupplementalGm?: boolean | null;
  ipp?: number | null;
  ippSampleCount?: number | null;
  createdAt?: string;
  updatedAt?: string;
  isActive?: boolean;
  deletedAt?: string | null;
  anonymizedAt?: string | null;
  permissions?: KundePagePermissions | null;
};

type BackendMarket = {
  id: string;
  updatedAt?: string | null;
  standardMarketNumber?: string | null;
  cokeMasterNumber?: string | null;
  flexNumber?: string | null;
  name: string;
  dbName?: string | null;
  address: string;
  postalCode: string;
  city: string;
  region: string;
  emEh?: string | null;
  employee?: string | null;
  currentGmName?: string | null;
  visitFrequencyPerYear?: number | null;
  infoFlag?: boolean | null;
  infoNote?: string | null;
  universeMarket?: boolean | null;
  marketType?: "universum" | "kuehler" | "both" | null;
  kuehlerStammnr?: string | null;
  isActive?: boolean | null;
  importSourceFileName?: string | null;
  importedAt?: string | null;
  plannedToId?: string | null;
  plannedByActiveStandardGmName?: string | null;
  nextSmVisitDate?: string | null;
  activeNowCampaigns?: Array<{
    campaignId: string;
    campaignName: string;
    section: "standard" | "flex" | "kuehler" | "mhd" | "billa" | "durcharbeit";
    targetVisitCount?: number | null;
    submittedVisitCount?: number | null;
    isComplete?: boolean | null;
  }>;
  isDeleted?: boolean | null;
};

type BackendKuehlerUnit = {
  id: string;
  marketId: string;
  name?: string | null;
  employee?: string | null;
  kuehlerInternalId?: string | null;
  kuehlerBd?: string | null;
  kuehlerAnzahlKsAmStandort?: number | null;
  kuehlerSerialNumber?: string | null;
  kuehlerTechnicalIdentNo?: string | null;
  kuehlerModel?: string | null;
  importSourceFileName?: string | null;
  importedAt?: string | null;
  isDeleted?: boolean | null;
  createdAt?: string | null;
  updatedAt?: string | null;
};

type BackendLager = {
  id: string;
  address: string;
  postalCode: string;
  city: string;
  gmUserIds?: string[] | null;
  gmNames?: string[] | null;
  gmUserId: string | null;
  gmName: string | null;
  createdAt: string;
  updatedAt: string;
};

type BackendPhotoTag = {
  id: string;
  label: string;
  deletedAt?: string | null;
};

type BackendCampaignHistory = {
  id: string;
  fromFragebogenId: string | null;
  toFragebogenId: string;
  changedAt: string;
};

type BackendCampaign = {
  id: string;
  name: string;
  section: Campaign["section"];
  assignedGmUserId?: string | null;
  assignedGmName?: string | null;
  currentFragebogenId: string | null;
  currentFragebogenName: string | null;
  status: Campaign["status"];
  scheduleType: Campaign["scheduleType"];
  startDate: string | null;
  endDate: string | null;
  marketIds: string[];
  assignments?: Array<{
    id: string;
    marketId: string;
    gmUserId: string | null;
    gmName: string | null;
    assignmentSlot?: number;
    visitTargetCount?: number;
    currentVisitsCount?: number;
  }>;
  history: BackendCampaignHistory[];
  createdAt: string;
  updatedAt: string;
};

type BackendRedMonthPeriod = {
  id: string;
  redPeriodId?: string | null;
  redMonthYearId?: string | null;
  label: string;
  periodIndexFromAnchor: number;
  periodIndex?: number;
  start: string;
  end: string;
  lookupEnd?: string;
  year: number;
  status?: "draft" | "active" | "locked";
  isCurrent: boolean;
  daysUntilEnd: number;
};

type BackendRedMonthConfig = {
  redMonthYearId?: string | null;
  redYear?: number | null;
  anchorStart: string;
  cycleWeeks: number[];
  periodCount?: number;
  timezone: string;
  status?: "draft" | "active" | "locked";
  updatedAt: string | null;
};

type BackendRedMonthYear = {
  id: string;
  redMonthYearId?: string;
  redYear: number;
  anchorStart: string;
  cycleWeeks: number[];
  periodCount: number;
  timezone: string;
  status: "draft" | "active" | "locked";
  createdAt: string;
  updatedAt: string;
};

type BackendCampaignMarketVisitSummary = {
  marketId: string;
  hasSubmittedVisit: boolean;
  sessionId: string | null;
  kuehlerUnitId: string | null;
  kuehlerInternalId: string | null;
  kuehlerTechnicalIdentNo: string | null;
  startedAt: string | null;
  submittedAt: string | null;
  durationMinutes: number | null;
  gmUserId: string | null;
  gmName: string | null;
  sections: Array<{
    id: string;
    section: "standard" | "flex" | "billa" | "kuehler" | "mhd" | "durcharbeit";
    campaignId: string;
    fragebogenId: string | null;
    fragebogenName: string;
    orderIndex: number;
    questions: Array<{
      id: string;
      questionId: string;
      moduleId: string;
      moduleName: string;
      type: "single" | "yesno" | "yesnomulti" | "multiple" | "likert" | "text" | "numeric" | "slider" | "photo" | "matrix";
      text: string;
      required: boolean;
      singleChoiceAvailability: boolean | null;
      singleChoiceAvailabilityType: SingleChoiceAvailabilityType | null;
      config: Record<string, unknown>;
      rules: Array<Record<string, unknown>>;
      chains: string[];
      appliesToMarketChain: boolean;
      visibility: {
        isHiddenByChain: boolean;
        isHiddenByRule: boolean;
        isVisibleAtSubmit: boolean;
      };
      answer: {
        id: string;
        changedAt?: string | null;
        answerStatus: "unanswered" | "answered" | "invalid" | "hidden_by_rule" | "skipped";
        valueText: string | null;
        valueNumber: string | null;
        valueJson: Record<string, unknown> | null;
        isValid: boolean;
        validationError: string | null;
        version: number;
        options: Array<{ optionRole: "top" | "sub"; optionValue: string; orderIndex: number }>;
        matrixCells: Array<{
          rowKey: string;
          columnKey: string;
          cellValueText: string | null;
          cellValueDate: string | null;
          cellSelected: boolean | null;
          orderIndex: number;
        }>;
        photos: Array<{
          id: string;
          storageBucket: string;
          storagePath: string;
          inherited?: boolean;
          sourceSessionId?: string;
          sourceAnswerId?: string;
          signedUrl?: string | null;
          signedUrlExpiresAt?: string | null;
          mimeType: string | null;
          byteSize: number | null;
          widthPx: number | null;
          heightPx: number | null;
          sha256: string | null;
          tags: Array<{
            id: string;
            photoTagId: string | null;
            photoTagLabelSnapshot: string;
          }>;
        }>;
      } | null;
      comment: string;
    }>;
  }>;
};

type BackendIppListRow = {
  id: string;
  marketId: string;
  marketName: string;
  chain: string;
  postalCode: string;
  city: string;
  region: string;
  gmName: string;
  redMonatLabel: string;
  redPeriodStart: string;
  redPeriodEnd: string;
  redPeriodYear: number;
  marketIpp: number | string;
  includedInAverage: boolean;
  isFinalized: boolean;
  sourceSubmissionCount: number;
  contributingQuestionCount: number;
};

type BackendIppDetailRecord = BackendIppListRow & {
  sourceSubmissionCount: number;
  contributingQuestionCount: number;
  questionRows: IppQuestionAuditRow[];
};

export function getAuthPrincipalKey(session: AuthSessionPayload | null): string | null {
  if (!session) return null;
  return `${session.user.id}:${session.user.role}`;
}

function removeStorageKeysWithPrefix(storage: Storage | null, prefix: string): void {
  if (!storage) return;
  const keysToRemove: string[] = [];
  for (let index = 0; index < storage.length; index += 1) {
    const key = storage.key(index);
    if (!key) continue;
    if (key.startsWith(prefix)) {
      keysToRemove.push(key);
    }
  }
  for (const key of keysToRemove) {
    storage.removeItem(key);
  }
}

function purgeAuthScopedClientState(options?: { emit?: boolean }): void {
  daySessionStartsInFlight.clear();
  if (typeof window !== "undefined") {
    try {
      removeStorageKeysWithPrefix(window.sessionStorage, GM_KPI_SUMMARY_CACHE_PREFIX);
      window.sessionStorage.removeItem(LEGACY_GM_KPI_SUMMARY_CACHE_KEY);
      removeStorageKeysWithPrefix(window.sessionStorage, GM_VISIT_PRELOAD_CACHE_PREFIX);
      removeStorageKeysWithPrefix(window.sessionStorage, GM_ACTIVE_VISIT_HANDOFF_CACHE_PREFIX);
      removeStorageKeysWithPrefix(window.sessionStorage, SM_VISIT_PRELOAD_CACHE_PREFIX);
      removeStorageKeysWithPrefix(window.localStorage, SM_VISIT_PRELOAD_CACHE_PREFIX);
      removeStorageKeysWithPrefix(window.localStorage, SM_VISIT_PENDING_ANSWERS_PREFIX);
      removeStorageKeysWithPrefix(window.localStorage, SM_PLANNING_ASSIGNMENTS_CACHE_PREFIX);
      window.localStorage.removeItem("admin_market_visits_v1");
      window.localStorage.removeItem("admin_photo_tag_pool_v1");
      removeStorageKeysWithPrefix(window.localStorage, "admin_photo_tag_pool_v2:");
      removeStorageKeysWithPrefix(window.localStorage, "gm_day_session_local_v1:");
      removeStorageKeysWithPrefix(window.localStorage, "sm-visit-start:");
    } catch {
      // noop
    }
  }
  clearInMemoryGmVisitPreloadCache();
  clearInMemorySmVisitPreloadCache();
  clearInMemorySmVisitPendingAnswers();
  if (options?.emit !== false) {
    emitAuthSessionChanged("cache-purge");
  }
}

export function resolveRoleHomePath(role: "admin" | "sm_admin" | "gm" | "sm" | "kunde"): string {
  if (role === "sm_admin") return "/admin/sm/dashboard";
  if (role === "admin" || role === "kunde") return "/admin";
  if (role === "gm") return "/gm";
  return "/sm";
}

export function subscribeAuthSession(listener: () => void): () => void {
  return subscribeToAuthSessionChanges(listener);
}

export function saveAuthSession(payload: AuthSessionPayload, options?: { remember?: boolean }) {
  const beforePrincipal = getAuthPrincipalKey(readAuthSession());
  saveActiveAuthSession(payload, options);
  const afterPrincipal = getAuthPrincipalKey(readAuthSession());
  if (beforePrincipal !== afterPrincipal) {
    purgeAuthScopedClientState({ emit: false });
    emitAuthSessionChanged("identity-switch");
  }
}

export function clearAuthSession(options?: { emit?: boolean }) {
  clearAllAuthSessions({ emit: false });
  purgeAuthScopedClientState({ emit: false });
  if (options?.emit !== false) {
    emitAuthSessionChanged("logout");
  }
}

export function logoutCurrentUser() {
  clearAuthSession();
}

let authSessionObserverInstalled = false;
let lastObservedPrincipalKey: string | null = null;

function ensureAuthSessionObserver(): void {
  if (authSessionObserverInstalled || typeof window === "undefined") return;
  authSessionObserverInstalled = true;
  lastObservedPrincipalKey = getAuthPrincipalKey(readAuthSession());
  subscribeToAuthSessionChanges(() => {
    const nextPrincipal = getAuthPrincipalKey(readAuthSession());
    if (nextPrincipal !== lastObservedPrincipalKey) {
      purgeAuthScopedClientState({ emit: false });
      lastObservedPrincipalKey = nextPrincipal;
    }
  });
}

export function readAuthSession(): AuthSessionPayload | null {
  ensureAuthSessionObserver();
  return readActiveAuthSession();
}

export function getAccessToken(): string | null {
  return readAuthSession()?.session.accessToken ?? null;
}

export async function loginWithBackend(input: {
  email: string;
  password: string;
  role?: LoginRole;
}): Promise<AuthSessionPayload> {
  const res = await fetch(`${BACKEND_URL}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string } & Partial<AuthSessionPayload>;
  if (!res.ok || !data.user || !data.session) {
    throw new Error(data.error ?? "Login fehlgeschlagen.");
  }
  return data as AuthSessionPayload;
}

export async function fetchCurrentAuthUser(): Promise<AuthSessionPayload["user"]> {
  const data = (await authedFetch("/auth/me", { cache: "no-store" })) as {
    user?: AuthSessionPayload["user"];
  };
  if (!data.user) throw new Error("Aktueller Benutzer konnte nicht geladen werden.");
  return data.user;
}

export type EmployeeAgreementSection = {
  title: string;
  body: string[];
};

export type EmployeeAgreementPayload = {
  agreement: {
    key: string;
    version: string;
    title: string;
    hash: string;
    effectiveDate: string;
    sections: EmployeeAgreementSection[];
  };
  accepted: boolean;
  acceptance: {
    acceptedAt: string;
    version: string;
    hash: string;
  } | null;
};

export async function fetchCurrentEmployeeAgreement(): Promise<EmployeeAgreementPayload> {
  return (await authedFetch("/employee-agreement/current", { cache: "no-store" })) as EmployeeAgreementPayload;
}

export async function acceptCurrentEmployeeAgreement(version: string): Promise<EmployeeAgreementPayload["acceptance"]> {
  const data = (await authedFetch("/employee-agreement/accept", {
    method: "POST",
    body: JSON.stringify({ version }),
  })) as {
    accepted?: boolean;
    acceptance?: EmployeeAgreementPayload["acceptance"];
  };
  if (!data.accepted || !data.acceptance) {
    throw new Error("Vereinbarung konnte nicht gespeichert werden.");
  }
  return data.acceptance;
}

function mapBackendUserToGmRecord(user: BackendUser, oneTimePassword?: string): GMRecord {
  const ippValue = Number(user.ipp ?? 0);
  const ippSampleCountValue = Number(user.ippSampleCount ?? 0);
  return {
    id: user.id,
    firstName: user.firstName,
    lastName: user.lastName,
    email: user.email,
    phone: user.phone ?? "",
    address: user.address ?? "",
    city: user.city ?? "",
    postalCode: user.postalCode ?? "",
    region: user.region ?? "",
    isBillaGm: Boolean(user.isBillaGm ?? false),
    isSupplementalGm: Boolean(user.isSupplementalGm ?? false),
    isActive: Boolean(user.isActive ?? true),
    deletedAt: user.deletedAt ?? null,
    anonymizedAt: user.anonymizedAt ?? null,
    ipp: Number.isFinite(ippValue) ? ippValue : 0,
    ippSampleCount: Number.isFinite(ippSampleCountValue) && ippSampleCountValue > 0 ? Math.trunc(ippSampleCountValue) : 0,
    createdAt: user.createdAt ?? new Date().toISOString(),
    password: oneTimePassword,
  };
}

function mapBackendUserToSmRecord(user: BackendUser, oneTimePassword?: string): SMRecord {
  return {
    id: user.id,
    firstName: user.firstName,
    lastName: user.lastName,
    email: user.email,
    isActive: Boolean(user.isActive ?? true),
    travelTimeEnabled: Boolean(user.travelTimeEnabled),
    visitCount: 0,
    createdAt: user.createdAt ?? new Date().toISOString(),
    password: oneTimePassword,
  };
}

export type AdminUserRecord = {
  id: string;
  role: AdminAccountRole;
  email: string;
  firstName: string;
  lastName: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
};

export type AdminAccountRole = "admin" | "sm_admin";

export type CreateAdminUserInput = {
  role?: AdminAccountRole;
  firstName: string;
  lastName: string;
  email: string;
};

export type CustomerPermissionAction = "read" | "write" | "update";
export type CustomerPagePermissions = Record<string, CustomerPermissionAction[]>;

export type CustomerAccessUserRecord = {
  id: string;
  role: "kunde";
  email: string;
  firstName: string;
  lastName: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  permissions: CustomerPagePermissions;
};

export type CreateCustomerAccessUserInput = {
  firstName: string;
  lastName: string;
  email: string;
  isActive: boolean;
  permissions: CustomerPagePermissions;
};

export type UpdateCustomerAccessUserInput = CreateCustomerAccessUserInput & {
  id: string;
};

export type DsarRequestType =
  | "access"
  | "rectification"
  | "erasure"
  | "restriction"
  | "portability"
  | "objection"
  | "mixed";

export type DsarRequestStatus =
  | "open"
  | "identity_check"
  | "collecting"
  | "decision"
  | "responded"
  | "closed"
  | "cancelled";

export type DsarRequestRecord = {
  id: string;
  requestType: DsarRequestType;
  status: DsarRequestStatus;
  intakeChannel: string;
  requesterName: string;
  requesterEmail: string;
  requesterUserId: string | null;
  subjectUserId: string | null;
  subjectNameSnapshot: string;
  subjectEmailSnapshot: string;
  subjectRoleSnapshot: string | null;
  requestSummary: string;
  assignedToUserId: string | null;
  receivedAt: string;
  dueAt: string;
  extendedUntil: string | null;
  extensionReason: string | null;
  identityVerifiedAt: string | null;
  identityVerifiedByUserId: string | null;
  decisionSummary: string | null;
  legalBlockers: string | null;
  responseChannel: string | null;
  responseSentAt: string | null;
  responseSentByUserId: string | null;
  exportPackageSummary: Record<string, unknown> | null;
  createdByUserId: string | null;
  createdAt: string;
  updatedAt: string;
};

export type DsarDataPackageCategory = {
  key: string;
  label: string;
  count: number;
  retention: string;
  actionHint: string;
};

export type DsarDataPackage = {
  generatedAt: string;
  subject: {
    id: string;
    role: string;
    name: string;
    email: string;
    phone: string | null;
    address: string | null;
    postalCode: string | null;
    city: string | null;
    region: string | null;
    isActive: boolean;
    deletedAt: string | null;
    anonymizedAt: string | null;
    createdAt: string;
    updatedAt: string;
  } | null;
  categories: DsarDataPackageCategory[];
  limitations: string[];
};

export type CreateDsarRequestInput = {
  requestType: DsarRequestType;
  intakeChannel?: string;
  requesterName: string;
  requesterEmail: string;
  requesterUserId?: string | null;
  subjectUserId?: string | null;
  subjectName?: string;
  subjectEmail?: string;
  subjectRole?: string | null;
  requestSummary?: string;
  assignedToUserId?: string | null;
};

export type UpdateDsarRequestInput = {
  status?: DsarRequestStatus;
  assignedToUserId?: string | null;
  identityVerified?: boolean;
  extendedUntil?: string | null;
  extensionReason?: string | null;
  decisionSummary?: string | null;
  legalBlockers?: string | null;
  responseChannel?: string | null;
  responseSentAt?: string | null;
  exportPackageSummary?: Record<string, unknown> | null;
};

function mapBackendUserToAdminRecord(user: BackendUser): AdminUserRecord {
  return {
    id: user.id,
    role: user.role === "sm_admin" ? "sm_admin" : "admin",
    email: user.email,
    firstName: user.firstName,
    lastName: user.lastName,
    isActive: Boolean(user.isActive ?? true),
    createdAt: user.createdAt ?? new Date().toISOString(),
    updatedAt: user.updatedAt ?? user.createdAt ?? new Date().toISOString(),
    deletedAt: user.deletedAt ?? null,
  };
}

function normalizeCustomerPermissions(input: unknown): CustomerPagePermissions {
  if (!input || typeof input !== "object" || Array.isArray(input)) return {};
  return Object.entries(input as Record<string, unknown>).reduce<CustomerPagePermissions>((acc, [pageKey, rawActions]) => {
    if (!Array.isArray(rawActions)) return acc;
    const actions = rawActions.filter((entry): entry is CustomerPermissionAction =>
      entry === "read" || entry === "write" || entry === "update",
    );
    if (actions.length > 0) {
      acc[pageKey] = Array.from(new Set(actions));
    }
    return acc;
  }, {});
}

function mapBackendUserToCustomerAccessRecord(user: BackendUser): CustomerAccessUserRecord {
  return {
    id: user.id,
    role: "kunde",
    email: user.email,
    firstName: user.firstName,
    lastName: user.lastName,
    isActive: Boolean(user.isActive ?? true),
    createdAt: user.createdAt ?? new Date().toISOString(),
    updatedAt: user.updatedAt ?? user.createdAt ?? new Date().toISOString(),
    deletedAt: user.deletedAt ?? null,
    permissions: normalizeCustomerPermissions(user.permissions),
  };
}

function mapBackendMarketToMarketRecord(market: BackendMarket): MarketRecord {
  const marketType =
    market.marketType === "kuehler" || market.marketType === "both" || market.marketType === "universum"
      ? market.marketType
      : market.universeMarket
        ? "universum"
        : "kuehler";
  return {
    id: market.id,
    updatedAt: market.updatedAt ?? undefined,
    name: market.name,
    dbName: market.dbName ?? "",
    address: market.address,
    postalCode: market.postalCode,
    city: market.city,
    region: market.region,
    emEh: market.emEh ?? "",
    currentGmName: market.currentGmName ?? "",
    plannedByActiveStandardGmName: market.plannedByActiveStandardGmName ?? null,
    visitFrequencyPerYear: market.visitFrequencyPerYear ?? 0,
    infoFlag: Boolean(market.infoFlag ?? false),
    flexNumber: market.flexNumber ?? "",
    cokeMasterNumber: market.cokeMasterNumber ?? "",
    standardMarketNumber: market.standardMarketNumber ?? "",
    employee: market.employee ?? "",
    universeMarket: Boolean(market.universeMarket ?? false),
    marketType,
    kuehlerStammnr: market.kuehlerStammnr ?? "",
    isActive: Boolean(market.isActive ?? true),
    infoNote: market.infoNote ?? "",
    ipp: null,
    importSourceFileName: market.importSourceFileName ?? "",
    importedAt: market.importedAt ?? new Date().toISOString(),
    plannedToId: market.plannedToId ?? null,
    isDeleted: Boolean(market.isDeleted ?? false),
  };
}

function mapBackendKuehlerUnitToRecord(unit: BackendKuehlerUnit): KuehlerUnitRecord {
  return {
    id: unit.id,
    marketId: unit.marketId,
    name: unit.name ?? "",
    employee: unit.employee ?? "",
    kuehlerInternalId: unit.kuehlerInternalId ?? null,
    kuehlerBd: unit.kuehlerBd ?? null,
    kuehlerAnzahlKsAmStandort:
      unit.kuehlerAnzahlKsAmStandort == null ? null : Number(unit.kuehlerAnzahlKsAmStandort),
    kuehlerSerialNumber: unit.kuehlerSerialNumber ?? null,
    kuehlerTechnicalIdentNo: unit.kuehlerTechnicalIdentNo ?? null,
    kuehlerModel: unit.kuehlerModel ?? null,
    importSourceFileName: unit.importSourceFileName ?? "",
    importedAt: unit.importedAt ?? new Date().toISOString(),
    isDeleted: Boolean(unit.isDeleted ?? false),
    createdAt: unit.createdAt ?? undefined,
    updatedAt: unit.updatedAt ?? undefined,
  };
}

function mapBackendLagerToLagerRecord(input: BackendLager): LagerRecord {
  const gmUserIds = Array.isArray(input.gmUserIds)
    ? Array.from(
        new Set(
          input.gmUserIds.filter((entry): entry is string => typeof entry === "string" && entry.length > 0),
        ),
      )
    : input.gmUserId
      ? [input.gmUserId]
      : [];
  const gmNames = Array.isArray(input.gmNames)
    ? Array.from(
        new Set(
          input.gmNames
            .filter((entry): entry is string => typeof entry === "string")
            .map((entry) => entry.trim())
            .filter((entry) => entry.length > 0),
        ),
      )
    : input.gmName
      ? [input.gmName]
      : [];
  return {
    id: input.id,
    address: input.address,
    postalCode: input.postalCode,
    city: input.city,
    gmUserIds,
    gmNames,
    gmUserId: gmUserIds[0] ?? input.gmUserId ?? null,
    gmName: gmNames[0] ?? input.gmName ?? null,
    createdAt: input.createdAt,
    updatedAt: input.updatedAt,
  };
}

function normalizeLagerGmUserIds(input: { gmUserIds?: string[]; gmUserId?: string | null }): string[] {
  return Array.from(
    new Set(
      (Array.isArray(input.gmUserIds) ? input.gmUserIds : input.gmUserId ? [input.gmUserId] : [])
        .filter((entry): entry is string => typeof entry === "string")
        .map((entry) => entry.trim())
        .filter((entry) => entry.length > 0),
    ),
  );
}

function mapBackendRedMonthPeriod(period: BackendRedMonthPeriod): RedMonthPeriod {
  return {
    id: period.id,
    redPeriodId: period.redPeriodId ?? period.id ?? null,
    redMonthYearId: period.redMonthYearId ?? null,
    label: period.label,
    periodIndexFromAnchor: Number(period.periodIndexFromAnchor ?? 0),
    periodIndex: Number(period.periodIndex ?? Number(period.periodIndexFromAnchor ?? 0) + 1),
    start: period.start,
    end: period.end,
    lookupEnd: period.lookupEnd ?? period.end,
    year: Number(period.year ?? 0),
    status: period.status ?? "active",
    isCurrent: Boolean(period.isCurrent),
    daysUntilEnd: Number(period.daysUntilEnd ?? 0),
  };
}

function mapBackendRedMonthConfig(config: BackendRedMonthConfig): RedMonthConfig {
  return {
    redMonthYearId: config.redMonthYearId ?? null,
    redYear: typeof config.redYear === "number" ? config.redYear : null,
    anchorStart: config.anchorStart,
    cycleWeeks: Array.isArray(config.cycleWeeks) ? config.cycleWeeks.map((entry) => Number(entry)).filter((entry) => Number.isFinite(entry) && entry > 0) : [],
    periodCount: Number(config.periodCount ?? 13),
    timezone: config.timezone,
    status: config.status ?? "active",
    updatedAt: config.updatedAt ?? null,
  };
}

function mapBackendRedMonthYear(year: BackendRedMonthYear): RedMonthYear {
  return {
    id: year.id,
    redMonthYearId: year.redMonthYearId ?? year.id,
    redYear: Number(year.redYear ?? 0),
    anchorStart: year.anchorStart,
    cycleWeeks: Array.isArray(year.cycleWeeks) ? year.cycleWeeks.map((entry) => Number(entry)).filter((entry) => Number.isFinite(entry) && entry > 0) : [],
    periodCount: Number(year.periodCount ?? 13),
    timezone: year.timezone,
    status: year.status,
    createdAt: year.createdAt,
    updatedAt: year.updatedAt,
  };
}

function shouldTrackClientAction(path: string, method: string): boolean {
  const normalizedMethod = method.toUpperCase();
  if (path.startsWith("/telemetry/events")) return false;
  if (normalizedMethod !== "GET") return true;
  return path === "/markets/gm/visit-start" || path === "/gm/bonus-summary" || path === "/gm/kpi-summary";
}

function buildClientActionName(path: string, method: string): string {
  const methodPart = method.toLowerCase();
  const pathPart = path
    .replace(/^\/+/, "")
    .replace(/[^a-zA-Z0-9/:-]+/g, "-")
    .replace(/\//g, "_")
    .replace(/_+/g, "_")
    .slice(0, 80);
  return `ui_api_${methodPart}_${pathPart || "root"}`;
}

function isAuthFailureStatus(status: number, code: string | null): boolean {
  if (status === 401) return true;
  if (status !== 403) return false;
  if (!code) return false;
  return code.startsWith("auth_") || code === "account_inactive" || code === "forbidden";
}

function handleAuthExpired(reason: string): void {
  clearAuthSession({ emit: false });
  emitAuthSessionChanged(reason);
}

function getKundePageKeyHeader(): Record<string, string> {
  if (typeof window === "undefined") return {};
  const pageKey = getCustomerAdminPageKeyForPath(window.location.pathname);
  return pageKey ? { "x-coke-spark-page-key": pageKey } : {};
}

async function authedFetch(path: string, init: RequestInit = {}, timeoutMs = 30000, ownerGuard?: { isCurrent(): boolean }) {
  const assertOwner = () => {
    if (ownerGuard && !ownerGuard.isCurrent()) throw new Error("Der angemeldete Zugang hat sich geändert.");
  };
  assertOwner();
  const token = getAccessToken();
  if (!token) {
    handleAuthExpired("missing-access-token");
    throw new Error("Nicht eingeloggt. Bitte erneut anmelden.");
  }

  // Monthly execution/time actions retain the initiating principal through refresh/retry.
  const automaticOwnerGuard = !ownerGuard && (path.startsWith("/sm/smdurcharbeit/")
    || /^\/sm\/smdurcharbeit-times(?:[/?]|$)/.test(path)
    || /^\/admin\/sm-smdurcharbeit-(?:campaigns|times)(?:[/?]|$)/.test(path)) ? createSmRequestOwnerGuard() : null;
  ownerGuard ??= automaticOwnerGuard ?? undefined;

  const controller = new AbortController();
  const abortFromCaller = () => controller.abort();
  if (init.signal?.aborted) abortFromCaller();
  else init.signal?.addEventListener("abort", abortFromCaller, { once: true });
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  const startedAtMs = Date.now();
  const method = String(init.method ?? "GET").toUpperCase();
  const shouldTrack = shouldTrackClientAction(path, method);

  const requestWithToken = (accessToken: string) => {
    assertOwner();
    return fetch(`${BACKEND_URL}${path}`, {
      ...init,
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`,
        ...getKundePageKeyHeader(),
        ...(init.headers ?? {}),
      },
    });
  };

  try {
    let telemetryToken = token;
    let res = await requestWithToken(token);
    let data = await res.json().catch(() => ({}));
    assertOwner();
    let refreshedAfter401 = false;

    if (res.status === 401) {
      const refreshed = await refreshAuthSession(ownerGuard, ownerGuard ? controller.signal : undefined);
      assertOwner();
      if (refreshed) {
        telemetryToken = refreshed.session.accessToken;
        res = await requestWithToken(refreshed.session.accessToken);
        data = await res.json().catch(() => ({}));
        assertOwner();
        refreshedAfter401 = true;
      }
    }

    if (!res.ok) {
      const code = typeof data?.code === "string" ? data.code : null;
      if (isAuthFailureStatus(res.status, code)) {
        handleAuthExpired(`api-auth-failed:${res.status}`);
      }
      if (shouldTrack) {
        emitClientTelemetry({
          backendUrl: BACKEND_URL,
          accessToken: telemetryToken,
          event: {
            event: `${buildClientActionName(path, method)}_failed`,
            action: `${method} ${path}`,
            result: "failure",
            statusCode: res.status,
            durationMs: Date.now() - startedAtMs,
            details: {
              path,
              method,
              retriedAfter401: refreshedAfter401,
              errorCode: code,
            },
          },
        });
      }
      const msg = typeof data?.error === "string" ? data.error : "Backend request failed.";
      throw new BackendApiError(msg, res.status, code, data);
    }

    if (shouldTrack) {
      emitClientTelemetry({
        backendUrl: BACKEND_URL,
        accessToken: telemetryToken,
        event: {
          event: `${buildClientActionName(path, method)}_success`,
          action: `${method} ${path}`,
          result: "success",
          statusCode: res.status,
          durationMs: Date.now() - startedAtMs,
          details: {
            path,
            method,
            retriedAfter401: refreshedAfter401,
          },
        },
      });
    }

    return data;
  } catch (error) {
    if (shouldTrack && !(error instanceof BackendApiError) && (!ownerGuard || ownerGuard.isCurrent())) {
      emitClientTelemetry({
        backendUrl: BACKEND_URL,
        accessToken: token,
        event: {
          event: `${buildClientActionName(path, method)}_failed`,
          action: `${method} ${path}`,
          result: "failure",
          durationMs: Date.now() - startedAtMs,
          details: {
            path,
            method,
            errorName: error instanceof Error ? error.name : typeof error,
          },
        },
      });
    }
    if (error instanceof DOMException && error.name === "AbortError") {
      throw new BackendTimeoutError();
    }
    throw error;
  } finally {
    clearTimeout(timeoutId);
    init.signal?.removeEventListener("abort", abortFromCaller);
    automaticOwnerGuard?.dispose();
  }
}

type CampaignOverlapErrorPayload = {
  code?: string;
  conflicts?: CampaignMarketOverlapConflict[];
};

type PraemienWaveStatus = "draft" | "active" | "archived";

type BackendPraemienThreshold = {
  id: string;
  label: string;
  minPoints: number;
  rewardEur: number;
};

type BackendPraemienSourceRef = {
  id: string;
  sectionType: PraemienSourceRef["sectionType"];
  fragebogenId: string;
  fragebogenName: string;
  moduleId: string;
  moduleName: string;
  questionId: string;
  questionText: string;
  scoringKey: string;
  boniValue: number;
  isFactorMode: boolean;
  displayLabel: string;
  distributionFreqRule?: "lt8" | "gt8";
};

type BackendPraemienPillar = {
  id: string;
  name: string;
  description: string;
  color: string;
  isManual: boolean;
  payoutMode: "highest_tier" | "sum_earned_tiers";
  targetPoints: number | null;
  rewardEur: number;
  maxRewardEur: number;
  metrics: Array<{
    id: string;
    key: string;
    label: string;
    unit: "points" | "percent" | "count" | "currency";
    valueSource: "contribution_points" | "contribution_percent" | "quality_zeiterfassung" | "quality_reporting" | "quality_accuracy" | "quality_average" | "flex_total_points" | "flex_component";
    sourceKey?: string | null;
    orderIndex: number;
  }>;
  tiers: Array<{
    id: string;
    label: string;
    orderIndex: number;
    rewardEur: number;
    conditions: Array<{
      id: string;
      metricKey: string;
      operator: "gte" | "lte" | "eq";
      thresholdValue: number;
      orderIndex: number;
    }>;
  }>;
  sourceRefs: BackendPraemienSourceRef[];
};

type BackendPraemienQualitySubmission = {
  gmId: string;
  gmName: string;
  scores: {
    zeiterfassung: number;
    reporting: number;
    accuracy: number;
  };
  totalPoints: number;
  note?: string;
  updatedAt: string;
};

type BackendPraemienFlexSubmission = {
  gmId: string;
  gmName: string;
  totalPoints: number;
  componentValues: Record<string, number>;
  note?: string;
  updatedAt: string;
};

type BackendPraemienPillarOverride = {
  id: string;
  pillarId: string;
  gmId: string;
  gmName: string;
  points: number;
  note?: string;
  updatedAt: string;
};

type BackendPraemienWave = {
  id: string;
  name: string;
  year: number;
  quarter: 1 | 2 | 3 | 4;
  status: PraemienWaveStatus;
  startDate: string;
  endDate: string;
  description: string;
  timezone: string;
  rewardModel: "global_thresholds" | "pillar_targets" | "pillar_tiers";
  thresholds: BackendPraemienThreshold[];
  pillars: BackendPraemienPillar[];
  qualitySubmissions: BackendPraemienQualitySubmission[];
  flexSubmissions: BackendPraemienFlexSubmission[];
  pillarOverrides: BackendPraemienPillarOverride[];
  createdAt: string;
  updatedAt: string;
};

export type PraemienWaveSummary = {
  id: string;
  name: string;
  year: number;
  quarter: 1 | 2 | 3 | 4;
  status: PraemienWaveStatus;
  startDate: string;
  endDate: string;
  description: string;
  timezone: string;
  rewardModel: "global_thresholds" | "pillar_targets" | "pillar_tiers";
  createdAt: string;
  updatedAt: string;
};

type BackendPraemienSourceCatalogRow = {
  key: string;
  sectionType: PraemienSourceRef["sectionType"];
  fragebogenId: string | null;
  fragebogenName: string;
  moduleId: string | null;
  moduleName: string;
  questionId: string;
  questionText: string;
  scoringKey?: string;
  scoreKey?: string;
  boniValue: number;
  isFactorMode: boolean;
  displayLabel: string;
};

type PraemienWaveWriteMetadata = {
  name?: string;
  year?: number;
  quarter?: 1 | 2 | 3 | 4;
  status?: PraemienWaveStatus;
  startDate?: string;
  endDate?: string;
  description?: string;
  timezone?: string;
  rewardModel?: "global_thresholds" | "pillar_targets" | "pillar_tiers";
  expectedUpdatedAt?: string;
};

type PraemienThresholdWrite = {
  id?: string;
  label: string;
  orderIndex: number;
  minPoints: number;
  rewardEur: number;
};

type PraemienPillarWrite = {
  id?: string;
  name: string;
  description?: string;
  color?: string;
  orderIndex: number;
  isManual?: boolean;
  payoutMode: "highest_tier" | "sum_earned_tiers";
  targetPoints?: number | null;
  rewardEur?: number;
  maxRewardEur: number;
  metrics: Array<{
    id?: string;
    key: string;
    label: string;
    unit: "points" | "percent" | "count" | "currency";
    valueSource: "contribution_points" | "contribution_percent" | "quality_zeiterfassung" | "quality_reporting" | "quality_accuracy" | "quality_average" | "flex_total_points" | "flex_component";
    sourceKey?: string | null;
    orderIndex: number;
  }>;
  tiers: Array<{
    id?: string;
    label: string;
    orderIndex: number;
    rewardEur: number;
    conditions: Array<{
      id?: string;
      metricKey: string;
      operator: "gte" | "lte" | "eq";
      thresholdValue: number;
      orderIndex: number;
    }>;
  }>;
};

type PraemienSourceWrite = {
  id?: string;
  pillarId: string;
  sectionType: PraemienSourceRef["sectionType"];
  fragebogenId?: string | null;
  fragebogenName?: string;
  moduleId?: string | null;
  moduleName?: string;
  questionId: string;
  questionText?: string;
  scoringKey?: string;
  scoreKey?: string;
  displayLabel?: string;
  isFactorMode?: boolean;
  boniValue: number;
  distributionFreqRule?: "lt8" | "gt8" | null;
};

type PraemienQualityWrite = {
  id?: string;
  gmUserId: string;
  zeiterfassung: number;
  reporting: number;
  accuracy: number;
  note?: string | null;
};

type PraemienFlexWrite = {
  id?: string;
  gmUserId: string;
  totalPoints: number;
  componentValues?: Record<string, number>;
  note?: string | null;
};

function buildPraemienSourceCatalogKey(input: {
  sectionType: PraemienSourceRef["sectionType"];
  fragebogenId: string | null;
  moduleId: string | null;
  questionId: string;
  scoringKey: string;
}): string {
  return [input.sectionType, input.fragebogenId ?? "", input.moduleId ?? "", input.questionId, input.scoringKey].join("__");
}

export function getCampaignOverlapConflicts(error: unknown): CampaignMarketOverlapConflict[] {
  if (!(error instanceof BackendApiError)) return [];
  if (error.code !== "campaign_market_overlap") return [];
  const payload = error.data as CampaignOverlapErrorPayload;
  return Array.isArray(payload?.conflicts) ? payload.conflicts : [];
}

function mapPraemienWaveToQuarter(wave: BackendPraemienWave): PraemienQuarter {
  return {
    id: wave.id,
    name: wave.name,
    year: wave.year,
    quarter: wave.quarter,
    status: wave.status,
    startDate: wave.startDate,
    endDate: wave.endDate,
    description: wave.description ?? "",
    rewardModel: wave.rewardModel ?? "global_thresholds",
    timezone: wave.timezone,
    thresholds: (wave.thresholds ?? []).map((entry) => ({
      id: entry.id,
      label: entry.label,
      minPoints: Number(entry.minPoints ?? 0),
      rewardEur: Number(entry.rewardEur ?? 0),
    })),
    pillars: (wave.pillars ?? []).map((pillar) => ({
      id: pillar.id,
      name: pillar.name,
      description: pillar.description ?? "",
      color: pillar.color ?? "#DC2626",
      isManual: Boolean(pillar.isManual),
      payoutMode: pillar.payoutMode ?? "highest_tier",
      targetPoints: pillar.targetPoints == null ? null : Number(pillar.targetPoints),
      rewardEur: Number(pillar.rewardEur ?? 0),
      maxRewardEur: Number(pillar.maxRewardEur ?? 0),
      metrics: (pillar.metrics ?? []).map((metric) => ({
        id: metric.id,
        key: metric.key,
        label: metric.label,
        unit: metric.unit,
        valueSource: metric.valueSource,
        sourceKey: metric.sourceKey ?? null,
        orderIndex: Number(metric.orderIndex ?? 0),
      })),
      tiers: (pillar.tiers ?? []).map((tier) => ({
        id: tier.id,
        label: tier.label,
        orderIndex: Number(tier.orderIndex ?? 0),
        rewardEur: Number(tier.rewardEur ?? 0),
        conditions: (tier.conditions ?? []).map((condition) => ({
          id: condition.id,
          metricKey: condition.metricKey,
          operator: condition.operator,
          thresholdValue: Number(condition.thresholdValue ?? 0),
          orderIndex: Number(condition.orderIndex ?? 0),
        })),
      })),
      sourceRefs: (pillar.sourceRefs ?? []).map((source) => ({
        id: source.id,
        catalogKey: buildPraemienSourceCatalogKey({
          sectionType: source.sectionType,
          fragebogenId: source.fragebogenId ?? null,
          moduleId: source.moduleId ?? null,
          questionId: source.questionId,
          scoringKey: source.scoringKey,
        }),
        sectionType: source.sectionType,
        fragebogenId: source.fragebogenId ?? "",
        fragebogenName: source.fragebogenName ?? "",
        moduleId: source.moduleId ?? "",
        moduleName: source.moduleName ?? "",
        questionId: source.questionId,
        questionText: source.questionText ?? "",
        scoringKey: source.scoringKey,
        boniValue: Number(source.boniValue ?? 0),
        isFactorMode: Boolean(source.isFactorMode),
        displayLabel: source.displayLabel ?? "",
        distributionFreqRule: source.distributionFreqRule,
      })),
    })),
    qualitySubmissions: (wave.qualitySubmissions ?? []).map((entry) => ({
      gmId: entry.gmId,
      gmName: entry.gmName ?? "",
      scores: {
        zeiterfassung: Number(entry.scores?.zeiterfassung ?? 0),
        reporting: Number(entry.scores?.reporting ?? 0),
        accuracy: Number(entry.scores?.accuracy ?? 0),
      },
      totalPoints: Number(entry.totalPoints ?? 0),
      note: entry.note ?? undefined,
      updatedAt: entry.updatedAt,
    })),
    flexSubmissions: (wave.flexSubmissions ?? []).map((entry) => ({
      gmId: entry.gmId,
      gmName: entry.gmName ?? "",
      totalPoints: Number(entry.totalPoints ?? 0),
      componentValues: entry.componentValues ?? {},
      note: entry.note ?? undefined,
      updatedAt: entry.updatedAt,
    })),
    pillarOverrides: (wave.pillarOverrides ?? []).map((entry) => ({
      id: entry.id,
      pillarId: entry.pillarId,
      gmId: entry.gmId,
      gmName: entry.gmName ?? "",
      points: Number(entry.points ?? 0),
      note: entry.note ?? undefined,
      updatedAt: entry.updatedAt,
    })),
    createdAt: wave.createdAt,
    updatedAt: wave.updatedAt,
  };
}

export async function fetchAdminPraemienWaves(input?: {
  year?: number;
  status?: PraemienWaveStatus;
  limit?: number;
  offset?: number;
  includeInitial?: boolean;
}): Promise<{
  waves: PraemienWaveSummary[];
  limit: number;
  offset: number;
  total: number;
  initialWave: PraemienQuarter | null;
}> {
  const params = new URLSearchParams();
  if (input?.year != null) params.set("year", String(input.year));
  if (input?.status) params.set("status", input.status);
  if (input?.limit != null) params.set("limit", String(input.limit));
  if (input?.offset != null) params.set("offset", String(input.offset));
  if (input?.includeInitial != null) params.set("includeInitial", input.includeInitial ? "true" : "false");
  const query = params.toString();
  const data = (await authedFetch(`/admin/praemien/waves${query ? `?${query}` : ""}`)) as {
    waves: PraemienWaveSummary[];
    limit: number;
    offset: number;
    total: number;
    initialWave?: BackendPraemienWave | null;
  };
  return {
    waves: data.waves,
    limit: data.limit,
    offset: data.offset,
    total: data.total,
    initialWave: data.initialWave ? mapPraemienWaveToQuarter(data.initialWave) : null,
  };
}

export async function fetchAdminPraemienWave(waveId: string): Promise<PraemienQuarter> {
  const data = (await authedFetch(`/admin/praemien/waves/${waveId}`)) as { wave: BackendPraemienWave };
  return mapPraemienWaveToQuarter(data.wave);
}

export async function createAdminPraemienWave(input: {
  name: string;
  year: number;
  quarter: 1 | 2 | 3 | 4;
  status?: PraemienWaveStatus;
  startDate: string;
  endDate: string;
  description?: string;
  timezone?: string;
  rewardModel?: "global_thresholds" | "pillar_targets" | "pillar_tiers";
  thresholds?: PraemienThresholdWrite[];
  pillars?: PraemienPillarWrite[];
}): Promise<PraemienQuarter> {
  const data = (await authedFetch("/admin/praemien/waves", {
    method: "POST",
    body: JSON.stringify(input),
  })) as { wave: BackendPraemienWave };
  return mapPraemienWaveToQuarter(data.wave);
}

export async function patchAdminPraemienWave(waveId: string, input: PraemienWaveWriteMetadata): Promise<PraemienQuarter> {
  const data = (await authedFetch(`/admin/praemien/waves/${waveId}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  })) as { wave: BackendPraemienWave };
  return mapPraemienWaveToQuarter(data.wave);
}

export async function replaceAdminPraemienThresholds(
  waveId: string,
  input: { thresholds: PraemienThresholdWrite[]; expectedUpdatedAt?: string },
): Promise<PraemienQuarter> {
  const data = (await authedFetch(`/admin/praemien/waves/${waveId}/thresholds`, {
    method: "PUT",
    body: JSON.stringify(input),
  })) as { wave: BackendPraemienWave };
  return mapPraemienWaveToQuarter(data.wave);
}

export async function replaceAdminPraemienPillars(
  waveId: string,
  input: { pillars: PraemienPillarWrite[]; expectedUpdatedAt?: string },
): Promise<PraemienQuarter> {
  const data = (await authedFetch(`/admin/praemien/waves/${waveId}/pillars`, {
    method: "PUT",
    body: JSON.stringify(input),
  })) as { wave: BackendPraemienWave };
  return mapPraemienWaveToQuarter(data.wave);
}

export async function replaceAdminPraemienSources(
  waveId: string,
  input: { sources: PraemienSourceWrite[]; expectedUpdatedAt?: string },
): Promise<PraemienQuarter> {
  const data = (await authedFetch(`/admin/praemien/waves/${waveId}/sources`, {
    method: "PUT",
    body: JSON.stringify(input),
  })) as { wave: BackendPraemienWave };
  return mapPraemienWaveToQuarter(data.wave);
}

export async function replaceAdminPraemienQualityScores(
  waveId: string,
  input: { qualityScores: PraemienQualityWrite[]; expectedUpdatedAt?: string },
): Promise<PraemienQuarter> {
  const data = (await authedFetch(`/admin/praemien/waves/${waveId}/quality-scores`, {
    method: "PUT",
    body: JSON.stringify(input),
  })) as { wave: BackendPraemienWave };
  return mapPraemienWaveToQuarter(data.wave);
}

export async function replaceAdminPraemienFlexScores(
  waveId: string,
  input: { flexScores: PraemienFlexWrite[]; expectedUpdatedAt?: string },
): Promise<PraemienQuarter> {
  const data = (await authedFetch(`/admin/praemien/waves/${waveId}/flex-scores`, {
    method: "PUT",
    body: JSON.stringify(input),
  })) as { wave: BackendPraemienWave };
  return mapPraemienWaveToQuarter(data.wave);
}

export async function replaceAdminPraemienPillarOverrides(
  waveId: string,
  input: {
    pillarOverrides: Array<{
      id?: string;
      pillarId: string;
      gmUserId: string;
      points: number;
      note?: string | null;
    }>;
    expectedUpdatedAt?: string;
  },
): Promise<PraemienQuarter> {
  const data = (await authedFetch(`/admin/praemien/waves/${waveId}/pillar-overrides`, {
    method: "PUT",
    body: JSON.stringify(input),
  })) as { wave: BackendPraemienWave };
  return mapPraemienWaveToQuarter(data.wave);
}

export async function fetchAdminPraemienSources(): Promise<Array<BackendPraemienSourceCatalogRow & { scoringKey: string }>> {
  const data = (await authedFetch("/admin/praemien/sources")) as { sources?: BackendPraemienSourceCatalogRow[] };
  return (data.sources ?? []).map((row) => ({
    ...row,
    scoringKey: row.scoringKey ?? row.scoreKey ?? "",
  }));
}

export async function deleteAdminPraemienWave(waveId: string): Promise<{ ok: boolean; waveId: string }> {
  return (await authedFetch(`/admin/praemien/waves/${waveId}/delete`, {
    method: "PATCH",
    body: JSON.stringify({}),
  })) as { ok: boolean; waveId: string };
}

export async function fetchGmBonusSummary(): Promise<PraemienGmBonusSummary> {
  const data = (await authedFetch("/markets/gm/bonus-summary", { cache: "no-store" })) as Partial<PraemienGmBonusSummary>;
  return {
    hasActiveWave: Boolean(data.hasActiveWave),
    waveId: data.waveId ?? null,
    waveName: data.waveName ?? null,
    year: typeof data.year === "number" ? data.year : null,
    quarter: typeof data.quarter === "number" ? data.quarter : null,
    startDate: data.startDate ?? null,
    endDate: data.endDate ?? null,
    rewardModel: data.rewardModel ?? null,
    managedModel: Boolean(data.managedModel),
    revision: data.revision,
    calculatedAt: data.calculatedAt,
    pending: Boolean(data.pending),
    totalPoints: Number(data.totalPoints ?? 0),
    totalMaxPoints: Number(data.totalMaxPoints ?? 0),
    currentRewardEur: Number(data.currentRewardEur ?? 0),
    fullRewardEur: Number(data.fullRewardEur ?? 0),
    goals: Array.isArray(data.goals)
      ? data.goals.map((goal) => ({
          pillarId: String(goal.pillarId ?? ""),
          name: String(goal.name ?? ""),
          color: String(goal.color ?? "#DC2626"),
          points: Number(goal.points ?? 0),
          maxPoints: Number(goal.maxPoints ?? 0),
          percent: Number(goal.percent ?? 0),
          isManual: Boolean(goal.isManual),
          isPending: Boolean(goal.isPending),
          earnedRewardEur: Number(goal.earnedRewardEur ?? 0),
          maxRewardEur: Number(goal.maxRewardEur ?? 0),
          metricValues: goal.metricValues ?? {},
          metricDetails: Array.isArray(goal.metricDetails) ? goal.metricDetails : undefined,
          achievedTierLabels: Array.isArray(goal.achievedTierLabels) ? goal.achievedTierLabels.map(String) : [],
          nextTierLabel: goal.nextTierLabel ?? null,
        }))
      : [],
    thresholds: Array.isArray(data.thresholds)
      ? data.thresholds.map((entry) => ({
          label: String(entry.label ?? ""),
          minPoints: Number(entry.minPoints ?? 0),
          rewardEur: Number(entry.rewardEur ?? 0),
        }))
      : [],
  };
}

export type GmKpiSummary = {
  ippAllTimeAvg: number;
  ippSampleCount: number;
  bonusCumulativeEur: number;
  lastComputedAt: string;
};

export type GmProfilePhoto = {
  storageBucket: string;
  storagePath: string;
  signedUrl: string;
  expiresAt: string;
};

export type GmProfilePayload = {
  profile: {
    id: string;
    firstName: string;
    lastName: string;
    email: string;
    phone: string;
    address: string;
    city: string;
    postalCode: string;
    region: string;
    isBillaGm: boolean;
    profilePhoto: GmProfilePhoto | null;
    createdAt: string;
    updatedAt: string;
  };
  stats: {
    redPeriod: {
      redPeriodId: string | null;
      redMonthYearId: string | null;
      label: string;
      startDate: string;
      endDate: string;
      redYear: number;
    };
    currentRedVisitCount: number;
    allTimeVisitCount: number;
    latestVisit: {
      id: string;
      startedAt: string | null;
      submittedAt: string | null;
      marketName: string;
      marketAddress: string;
    } | null;
    ippAllTimeAvg: number;
    ippSampleCount: number;
    bonusCumulativeEur: number;
    weekWorkMinutes: number;
    averageWorkdayMin: number;
    trackedWeekDays: number;
  };
};

const LEGACY_GM_KPI_SUMMARY_CACHE_KEY = "gm_kpi_summary_v1";
const GM_KPI_SUMMARY_CACHE_PREFIX = "gm_kpi_summary_v2:";

function getGmKpiSummaryCacheKey(userId: string): string {
  return `${GM_KPI_SUMMARY_CACHE_PREFIX}${userId}`;
}

export function readCachedGmKpiSummary(): GmKpiSummary | null {
  if (typeof window === "undefined") return null;
  const activeUserId = readAuthSession()?.user.id;
  if (!activeUserId) return null;
  let raw: string | null = null;
  try {
    raw = window.sessionStorage.getItem(getGmKpiSummaryCacheKey(activeUserId));
    if (!raw) {
      const legacy = window.sessionStorage.getItem(LEGACY_GM_KPI_SUMMARY_CACHE_KEY);
      if (legacy) {
        raw = legacy;
        window.sessionStorage.setItem(getGmKpiSummaryCacheKey(activeUserId), legacy);
        window.sessionStorage.removeItem(LEGACY_GM_KPI_SUMMARY_CACHE_KEY);
      }
    }
  } catch {
    return null;
  }
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<GmKpiSummary>;
    if (!parsed) return null;
    const lastComputedAt = typeof parsed.lastComputedAt === "string" ? parsed.lastComputedAt : "";
    if (!lastComputedAt) return null;
    return {
      ippAllTimeAvg: Number(parsed.ippAllTimeAvg ?? 0),
      ippSampleCount: Number(parsed.ippSampleCount ?? 0),
      bonusCumulativeEur: Number(parsed.bonusCumulativeEur ?? 0),
      lastComputedAt,
    };
  } catch {
    return null;
  }
}

export function writeCachedGmKpiSummary(summary: GmKpiSummary): void {
  if (typeof window === "undefined") return;
  const activeUserId = readAuthSession()?.user.id;
  if (!activeUserId) return;
  try {
    window.sessionStorage.setItem(getGmKpiSummaryCacheKey(activeUserId), JSON.stringify(summary));
    window.sessionStorage.removeItem(LEGACY_GM_KPI_SUMMARY_CACHE_KEY);
  } catch {
    // noop
  }
}

let gmKpiSummaryRequest = 0;

export async function fetchGmKpiSummary(): Promise<GmKpiSummary> {
  const request = ++gmKpiSummaryRequest;
  const owner = readAuthSession()?.user.id;
  const data = (await authedFetch("/markets/gm/kpi-summary", { cache: "no-store" })) as Partial<GmKpiSummary>;
  const normalized: GmKpiSummary = {
    ippAllTimeAvg: Number(data.ippAllTimeAvg ?? 0),
    ippSampleCount: Number(data.ippSampleCount ?? 0),
    bonusCumulativeEur: Number(data.bonusCumulativeEur ?? 0),
    lastComputedAt: typeof data.lastComputedAt === "string" && data.lastComputedAt.length > 0
      ? data.lastComputedAt
      : new Date(0).toISOString(),
  };
  if (request === gmKpiSummaryRequest && readAuthSession()?.user.id === owner) {
    writeCachedGmKpiSummary(normalized);
  }
  return normalized;
}

export async function fetchGmProfile(): Promise<GmProfilePayload> {
  return (await authedFetch("/gm/profile", { cache: "no-store" })) as GmProfilePayload;
}

export type GmTextSettingsPayload = {
  textScalePercent: number;
  updatedAt: string | null;
};

export async function fetchGmTextSettings(): Promise<GmTextSettingsPayload> {
  return (await authedFetch("/gm/settings/text-scale", { cache: "no-store" })) as GmTextSettingsPayload;
}

export async function updateGmTextSettings(input: { textScalePercent: number }): Promise<GmTextSettingsPayload> {
  return (await authedFetch("/gm/settings/text-scale", {
    method: "PATCH",
    body: JSON.stringify(input),
  })) as GmTextSettingsPayload;
}

export async function fetchSmTextSettings(): Promise<GmTextSettingsPayload> {
  return (await authedFetch("/sm/settings/text-scale", { cache: "no-store" })) as GmTextSettingsPayload;
}

export async function updateSmTextSettings(input: { textScalePercent: number }): Promise<GmTextSettingsPayload> {
  return (await authedFetch("/sm/settings/text-scale", {
    method: "PATCH",
    body: JSON.stringify(input),
  })) as GmTextSettingsPayload;
}

export async function presignGmProfilePhoto(input: {
  extension?: string;
  mimeType?: string;
}): Promise<{ upload: { bucket: string; path: string; signedUrl: string; token: string } }> {
  return (await authedFetch("/gm/profile/photo/presign", {
    method: "POST",
    body: JSON.stringify(input),
  })) as { upload: { bucket: string; path: string; signedUrl: string; token: string } };
}

export async function commitGmProfilePhoto(input: {
  storageBucket: string;
  storagePath: string;
  mimeType?: string;
  byteSize?: number;
}): Promise<{ ok: boolean; profilePhoto: GmProfilePhoto | null }> {
  return (await authedFetch("/gm/profile/photo/commit", {
    method: "POST",
    body: JSON.stringify(input),
  })) as { ok: boolean; profilePhoto: GmProfilePhoto | null };
}

export async function updateOwnPasswordWithCurrent(input: {
  currentPassword: string;
  newPassword: string;
}): Promise<void> {
  await authedFetch("/auth/password", {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

async function refreshAuthSession(ownerGuard?: { isCurrent(): boolean }, signal?: AbortSignal): Promise<AuthSessionPayload | null> {
  const assertOwner = () => {
    if (ownerGuard && !ownerGuard.isCurrent()) throw new Error("Der angemeldete Zugang hat sich geändert.");
  };
  assertOwner();
  const currentSession = readActiveAuthSessionWithTarget();
  if (!currentSession?.payload.session.refreshToken) {
    handleAuthExpired("refresh-missing-token");
    return null;
  }

  const res = await fetch(`${BACKEND_URL}/auth/refresh`, {
    method: "POST",
    ...(signal ? { signal } : {}),
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ refreshToken: currentSession.payload.session.refreshToken }),
  });

  const data = (await res.json().catch(() => ({}))) as { error?: string } & Partial<AuthSessionPayload>;
  assertOwner();
  if (!res.ok || !data.user || !data.session) {
    handleAuthExpired("refresh-failed");
    return null;
  }

  if (
    data.user.id !== currentSession.payload.user.id ||
    data.user.role !== currentSession.payload.user.role
  ) {
    handleAuthExpired("refresh-identity-mismatch");
    return null;
  }

  const refreshed = data as AuthSessionPayload;
  saveAuthSession(refreshed, { remember: currentSession.remember });
  return refreshed;
}

const DIRECTORY_CACHE_TTL_MS = 60_000;

let gmUsersDirectoryCache: { expiresAt: number; data: GMRecord[] } | null = null;
let gmUsersDirectoryInFlight: Promise<GMRecord[]> | null = null;
let smUsersDirectoryCache: { expiresAt: number; data: SMRecord[] } | null = null;
let smUsersDirectoryInFlight: Promise<SMRecord[]> | null = null;
let marketsDirectoryCache: { expiresAt: number; data: MarketRecord[] } | null = null;
let marketsDirectoryInFlight: Promise<MarketRecord[]> | null = null;

function invalidateGmUsersDirectoryCache(): void {
  gmUsersDirectoryCache = null;
  gmUsersDirectoryInFlight = null;
}

function invalidateSmUsersDirectoryCache(): void {
  smUsersDirectoryCache = null;
  smUsersDirectoryInFlight = null;
}

function invalidateMarketsDirectoryCache(): void {
  marketsDirectoryCache = null;
  marketsDirectoryInFlight = null;
}

export async function fetchGmUsers(): Promise<GMRecord[]> {
  const now = Date.now();
  if (gmUsersDirectoryCache && gmUsersDirectoryCache.expiresAt > now) {
    return gmUsersDirectoryCache.data;
  }
  if (gmUsersDirectoryInFlight) {
    return gmUsersDirectoryInFlight;
  }

  gmUsersDirectoryInFlight = (async () => {
    try {
      const data = (await authedFetch("/admin/users?role=gm")) as { users?: BackendUser[] };
      const users = (data.users ?? []).map((u) => mapBackendUserToGmRecord(u));
      gmUsersDirectoryCache = { data: users, expiresAt: Date.now() + DIRECTORY_CACHE_TTL_MS };
      return users;
    } catch (error) {
      if (gmUsersDirectoryCache) return gmUsersDirectoryCache.data;
      throw error;
    }
  })().finally(() => {
    gmUsersDirectoryInFlight = null;
  });

  return gmUsersDirectoryInFlight;
}

export async function fetchSmUsers(options?: { force?: boolean }): Promise<SMRecord[]> {
  const now = Date.now();
  if (!options?.force && smUsersDirectoryCache && smUsersDirectoryCache.expiresAt > now) {
    return smUsersDirectoryCache.data;
  }
  if (!options?.force && smUsersDirectoryInFlight) {
    return smUsersDirectoryInFlight;
  }

  smUsersDirectoryInFlight = (async () => {
    try {
      const data = (await authedFetch("/admin/users?role=sm")) as { users?: BackendUser[] };
      const users = (data.users ?? []).map((u) => mapBackendUserToSmRecord(u));
      smUsersDirectoryCache = { data: users, expiresAt: Date.now() + DIRECTORY_CACHE_TTL_MS };
      return users;
    } catch (error) {
      if (smUsersDirectoryCache) return smUsersDirectoryCache.data;
      throw error;
    }
  })().finally(() => {
    smUsersDirectoryInFlight = null;
  });

  return smUsersDirectoryInFlight;
}

export async function fetchSmMarkets(SMDurcharbeitMarketScope: "standard" | "SMDurcharbeit" | "all" = "standard"): Promise<SmMarketRecord[]> {
  const data = (await authedFetch(`/admin/sm-markets${SMDurcharbeitMarketScope === "standard" ? "" : `?SMDurcharbeitMarketScope=${SMDurcharbeitMarketScope}`}`, { cache: "no-store" }, 60_000)) as {
    markets?: SmMarketRecord[];
  };
  return data.markets ?? [];
}

export async function fetchSmPlanningAssignments(from: string, to: string): Promise<SmPlanningAssignment[]> {
  const data = (await authedFetch(
    `/admin/sm-planning/assignments?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`,
    { cache: "no-store" },
    60_000,
  )) as { assignments?: SmPlanningAssignment[] };
  return data.assignments ?? [];
}

export async function fetchSmGlobalQuestionnaireConfiguration(): Promise<SmGlobalQuestionnaireConfiguration> {
  return (await authedFetch("/admin/sm-planning/questionnaire-assignment", { cache: "no-store" })) as SmGlobalQuestionnaireConfiguration;
}

export async function updateSmGlobalQuestionnaireAssignment(questionnaireTemplateId: string): Promise<SmGlobalQuestionnaireConfiguration & { replayed: boolean }> {
  const response = (await authedFetch("/admin/sm-planning/questionnaire-assignment", {
    method: "PUT",
    body: JSON.stringify({ questionnaireTemplateId }),
  })) as SmGlobalQuestionnaireConfiguration & { replayed: boolean };
  SMDurcharbeitOptionCache.clear();
  return response;
}

export async function fetchMySmPlanningAssignments(from: string, to: string): Promise<SmPlanningAssignment[]> {
  const guard = createSmRequestOwnerGuard();
  try {
    const data = (await authedFetch(
    `/sm/planning/assignments?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`,
    { cache: "no-store" },
    60_000,
  )) as { assignments?: SmPlanningAssignment[] };
    if (!guard.isCurrent()) throw new Error("Der angemeldete Zugang hat sich geändert.");
    return visibleSmAssignments(data.assignments ?? []);
  } finally { guard.dispose(); }
}

export async function fetchMySmProfile(): Promise<import("@/types/smProfile").SmProfilePayload> {
  const guard = createSmRequestOwnerGuard();
  try {
    const data = (await authedFetch("/sm/planning/profile", { cache: "no-store" })) as import("@/types/smProfile").SmProfilePayload;
    if (!guard.isCurrent()) throw new Error("Der angemeldete Zugang hat sich geändert.");
    return data;
  } finally {
    guard.dispose();
  }
}

// Remember an intervening identity switch too (A → B → A), without treating token refresh as a new owner.
function createSmRequestOwnerGuard() {
  const principal = getAuthPrincipalKey(readAuthSession());
  let changed = false;
  const dispose = subscribeAuthSession(() => { if (getAuthPrincipalKey(readAuthSession()) !== principal) changed = true; });
  return { isCurrent: () => !changed && getAuthPrincipalKey(readAuthSession()) === principal, dispose };
}

export async function fetchAdminGmPlanningVisits(from: string, to: string): Promise<AdminGmPlanningVisit[]> {
  const data = (await authedFetch(
    `/admin/sm-planning/gm-visits?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`,
    { cache: "no-store" },
    60_000,
  )) as { visits?: AdminGmPlanningVisit[] };
  return data.visits ?? [];
}

export const SM_HOME_DASHBOARD_CHANGED_EVENT = "sm-home-dashboard-changed";

export async function fetchMySmHomeDashboard(): Promise<SmHomeDashboardPayload> {
  return (await authedFetch("/sm/dashboard", { cache: "no-store" }, 15_000)) as SmHomeDashboardPayload;
}

/** Separate namespace and the same principal guard used by the existing visit queue. */
export async function requestSMDurcharbeitCampaign<T>(path: string, body?: unknown, method = "GET", admin = true): Promise<T> {
  const guard = createSmRequestOwnerGuard();
  try {
    const result = await authedFetch(`${admin ? "/admin/sm-smdurcharbeit-campaigns" : "/sm/smdurcharbeit"}${path}`,
      { cache: "no-store", method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }, 30_000, guard);
    if (!guard.isCurrent()) throw new Error("Der angemeldete Zugang hat sich geändert.");
    return result as T;
  } finally { guard.dispose(); }
}
export function fetchMySMDurcharbeitTargets(month?: string) {
  return requestSMDurcharbeitCampaign<import("@/types/smSMDurcharbeitCampaign").SMDurcharbeitTargetList>(`/targets${month ? `?month=${encodeURIComponent(month)}` : ""}`, undefined, "GET", false);
}
export function fetchMySMDurcharbeitTarget(targetId: string) {
  return requestSMDurcharbeitCampaign<SMDurcharbeitTargetPreview>(`/targets/${encodeURIComponent(targetId)}`, undefined, "GET", false);
}
export async function startMySMDurcharbeitTarget(targetId: string, input: { expectedRevision: number; followUp: boolean;
  mode: "timer" | "manual"; travelMinutes: number | null; clientSubmissionToken: string }) {
  const result = await requestSMDurcharbeitCampaign<{ visitId: string; submissionId: string; replayed: boolean }>(`/targets/${encodeURIComponent(targetId)}/start`, input, "POST", false);
  if (typeof window !== "undefined") window.dispatchEvent(new Event(SM_HOME_DASHBOARD_CHANGED_EVENT));
  return result;
}

export async function requestMySmPlanningTimeChange(assignmentId: string, input: {
  expectedRevision?: number;
  kind: "time_change" | "deletion";
  requestedStartedAt: string | null;
  requestedCompletedAt: string | null;
  reason: string;
  clientRequestToken: string;
}): Promise<{ request: SmTimeChangeRequest; replayed: boolean }> {
  const SMDurcharbeitId = SMDurcharbeitVisitId(assignmentId);
  if (SMDurcharbeitId && !input.expectedRevision) throw new Error("Der aktuelle Zeitstand fehlt. Bitte neu laden.");
  const { expectedRevision, ...standardInput } = input;
  return (await authedFetch(SMDurcharbeitId ? `/sm/smdurcharbeit-times/${encodeURIComponent(SMDurcharbeitId)}/requests` : `/sm/planning/assignments/${encodeURIComponent(assignmentId)}/time-change-requests`, {
    method: "POST",
    body: JSON.stringify(SMDurcharbeitId ? input : standardInput),
  })) as { request: SmTimeChangeRequest; replayed: boolean };
}

export async function approveAdminSmPlanningTimeChangeRequest(requestId: string, adminNote?: string): Promise<{ request: SmTimeChangeRequest; replayed: boolean }> {
  return (await authedFetch(`/admin/sm-planning/time-change-requests/${encodeURIComponent(requestId)}/approve`, {
    method: "POST",
    body: JSON.stringify({ ...(adminNote?.trim() ? { adminNote: adminNote.trim() } : {}) }),
  })) as { request: SmTimeChangeRequest; replayed: boolean };
}

export async function rejectAdminSmPlanningTimeChangeRequest(requestId: string, adminNote?: string): Promise<{ request: SmTimeChangeRequest; replayed: boolean }> {
  return (await authedFetch(`/admin/sm-planning/time-change-requests/${encodeURIComponent(requestId)}/reject`, {
    method: "POST",
    body: JSON.stringify({ ...(adminNote?.trim() ? { adminNote: adminNote.trim() } : {}) }),
  })) as { request: SmTimeChangeRequest; replayed: boolean };
}

export async function fetchSmVisit(assignmentId: string): Promise<SmVisitPayload> {
  const guard = createSmRequestOwnerGuard();
  try {
    const payload = (await authedFetch(`${smVisitApiPath(assignmentId)}`, { cache: "no-store" })) as SmVisitPayload;
    if (!guard.isCurrent()) throw new Error("Der angemeldete Zugang hat sich geändert.");
    return payload;
  } catch (error) {
    if (guard.isCurrent() && error instanceof BackendApiError && error.code === "sm_visit_assignment_cancelled") {
      clearSmVisitPreloadCache(assignmentId);
    }
    throw error;
  } finally { guard.dispose(); }
}

export async function fetchMySmCompletedActivities(limit = 80): Promise<SmCompletedActivitySummary[]> {
  const response = (await authedFetch(`/sm/activity/completed?limit=${encodeURIComponent(String(limit))}`, { cache: "no-store" })) as { visits?: SmCompletedActivitySummary[] };
  return response.visits ?? [];
}

export async function fetchMySmActivityRequests(): Promise<{ answerRequests: SmActivityAnswerChangeRequest[]; deleteRequests: SmActivitySubmissionDeleteRequest[] }> {
  const response = (await authedFetch("/sm/activity/requests", { cache: "no-store" })) as { answerRequests?: SmActivityAnswerChangeRequest[]; deleteRequests?: SmActivitySubmissionDeleteRequest[] };
  return { answerRequests: response.answerRequests ?? [], deleteRequests: response.deleteRequests ?? [] };
}

export async function requestMySmActivityAnswerChange(input: {
  submissionId: string;
  submissionQuestionId: string;
  answer: SmVisitAnswer;
  commentOnly?: boolean;
  expectedAnswerVersion?: number;
  requestedAnswerSummary?: string;
  reason: string;
  clientRequestToken: string;
}): Promise<{ request: { id: string; status: "pending" }; replayed: boolean }> {
  return (await authedFetch(`/sm/activity/submissions/${encodeURIComponent(input.submissionId)}/questions/${encodeURIComponent(input.submissionQuestionId)}/change-requests`, {
    method: "POST",
    body: JSON.stringify({ answer: input.answer, commentOnly: input.commentOnly, expectedAnswerVersion: input.expectedAnswerVersion, requestedAnswerSummary: input.requestedAnswerSummary, reason: input.reason, clientRequestToken: input.clientRequestToken }),
  })) as { request: { id: string; status: "pending" }; replayed: boolean };
}

export async function requestMySmActivitySubmissionDelete(input: { submissionId: string; reason: string; clientRequestToken: string }): Promise<{ request: { id: string; status: "pending" }; replayed: boolean }> {
  return (await authedFetch(`/sm/activity/submissions/${encodeURIComponent(input.submissionId)}/delete-requests`, {
    method: "POST",
    body: JSON.stringify({ reason: input.reason, clientRequestToken: input.clientRequestToken }),
  })) as { request: { id: string; status: "pending" }; replayed: boolean };
}

export async function fetchAdminSmActivityRequests(): Promise<{ answerRequests: SmActivityAnswerChangeRequest[]; deleteRequests: SmActivitySubmissionDeleteRequest[]; timeRequests: SmAdminTimeChangeRequest[] }> {
  const guard = createSmRequestOwnerGuard();
  try {
    const response = (await authedFetch("/admin/sm-activity/requests", { cache: "no-store" })) as { answerRequests?: SmActivityAnswerChangeRequest[]; deleteRequests?: SmActivitySubmissionDeleteRequest[]; timeRequests?: SmAdminTimeChangeRequest[] };
    if (!guard.isCurrent()) throw new Error("Der angemeldete Zugang hat sich geändert.");
    return { answerRequests: response.answerRequests ?? [], deleteRequests: response.deleteRequests ?? [], timeRequests: response.timeRequests ?? [] };
  } finally { guard.dispose(); }
}

export async function reviewAdminSmAnswerChangeRequest(requestId: string, decision: "approve" | "reject", adminNote?: string): Promise<{ request: { id: string; status: string }; replayed: boolean }> {
  return (await authedFetch(`/admin/sm-activity/answer-change-requests/${encodeURIComponent(requestId)}/${decision}`, {
    method: "POST",
    body: JSON.stringify({ ...(adminNote?.trim() ? { adminNote: adminNote.trim() } : {}) }),
  })) as { request: { id: string; status: string }; replayed: boolean };
}

export async function reviewAdminSmSubmissionDeleteRequest(requestId: string, decision: "approve" | "reject", adminNote?: string): Promise<{ request: { id: string; status: string }; replayed: boolean }> {
  return (await authedFetch(`/admin/sm-activity/submission-delete-requests/${encodeURIComponent(requestId)}/${decision}`, {
    method: "POST",
    body: JSON.stringify({ ...(adminNote?.trim() ? { adminNote: adminNote.trim() } : {}) }),
  })) as { request: { id: string; status: string }; replayed: boolean };
}

const SM_VISIT_PRELOAD_CACHE_PREFIX = "sm_visit_preload_v1:";
const SM_VISIT_PENDING_ANSWERS_PREFIX = "sm_visit_pending_answers_v1:";
const SM_PLANNING_ASSIGNMENTS_CACHE_PREFIX = "sm_planning_assignments_v1:";

type SmPlanningAssignmentsCacheEnvelope = {
  ownerUserId: string;
  from: string;
  to: string;
  createdAtMs: number;
  assignments: SmPlanningAssignment[];
};

function getSmPlanningAssignmentsCacheKey(userId: string, from: string, to: string): string {
  return `${SM_PLANNING_ASSIGNMENTS_CACHE_PREFIX}${userId}:${from}:${to}`;
}

export function setMySmPlanningAssignmentsCache(from: string, to: string, assignments: SmPlanningAssignment[]): void {
  const ownerUserId = getActiveAuthUserId();
  if (!ownerUserId || typeof window === "undefined") return;
  for (const assignment of assignments) if (assignment.status === "cancelled") clearSmVisitPreloadCache(assignment.id);
  const envelope: SmPlanningAssignmentsCacheEnvelope = { ownerUserId, from, to, createdAtMs: Date.now(), assignments: visibleSmAssignments(assignments) };
  try {
    window.localStorage.setItem(getSmPlanningAssignmentsCacheKey(ownerUserId, from, to), JSON.stringify(envelope));
  } catch {
    // A cached questionnaire can still be resumed from its exact URL when schedule storage is unavailable.
  }
}

export function readMySmPlanningAssignmentsCache(from: string, to: string): SmPlanningAssignment[] | null {
  const ownerUserId = getActiveAuthUserId();
  if (!ownerUserId || typeof window === "undefined") return null;
  const key = getSmPlanningAssignmentsCacheKey(ownerUserId, from, to);
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SmPlanningAssignmentsCacheEnvelope>;
    const createdAtMs = Number(parsed.createdAtMs ?? 0);
    const valid = parsed.ownerUserId === ownerUserId
      && parsed.from === from
      && parsed.to === to
      && isSmOfflineCacheTimestampFresh(createdAtMs)
      && Array.isArray(parsed.assignments)
      && parsed.assignments.every((assignment) => Boolean(assignment?.id && assignment?.effective?.workDate));
    if (!valid) {
      window.localStorage.removeItem(key);
      return null;
    }
    const assignments = parsed.assignments as SmPlanningAssignment[];
    for (const assignment of assignments) if (assignment.status === "cancelled") clearSmVisitPreloadCache(assignment.id);
    return visibleSmAssignments(assignments);
  } catch {
    try { window.localStorage.removeItem(key); } catch { /* noop */ }
    return null;
  }
}

export function clearMySmPlanningAssignmentsCache(): void {
  const ownerUserId = getActiveAuthUserId();
  if (!ownerUserId || typeof window === "undefined") return;
  const ownerPrefix = `${SM_PLANNING_ASSIGNMENTS_CACHE_PREFIX}${ownerUserId}:`;
  const keysToRemove: string[] = [];
  try {
    for (let index = 0; index < window.localStorage.length; index += 1) {
      const key = window.localStorage.key(index);
      if (key?.startsWith(ownerPrefix)) keysToRemove.push(key);
    }
    for (const key of keysToRemove) window.localStorage.removeItem(key);
  } catch {
    // A fresh server read still restores the authoritative assignment state.
  }
}

type SmVisitPreloadCacheEnvelope = {
  ownerUserId: string;
  assignmentId: string;
  createdAtMs: number;
  payload: SmVisitPayload;
};

const smVisitPreloadMemoryCache: Record<string, SmVisitPreloadCacheEnvelope> = {};

function clearInMemorySmVisitPreloadCache(): void {
  for (const key of Object.keys(smVisitPreloadMemoryCache)) {
    delete smVisitPreloadMemoryCache[key];
  }
}

function getSmVisitPreloadMemoryKey(userId: string, assignmentId: string): string {
  return `${userId}:${assignmentId}`;
}

function getSmVisitPreloadCacheKey(userId: string, assignmentId: string): string {
  return `${SM_VISIT_PRELOAD_CACHE_PREFIX}${userId}:${assignmentId}`;
}

function isValidSmVisitPreloadPayload(payload: unknown, assignmentId: string): payload is SmVisitPayload {
  if (!payload || typeof payload !== "object") return false;
  const candidate = payload as Partial<SmVisitPayload>;
  return candidate.assignment?.id === assignmentId
    && Array.isArray(candidate.sections)
    && Boolean(candidate.answers && typeof candidate.answers === "object")
    && Boolean(candidate.answerVersions && typeof candidate.answerVersions === "object")
    && Boolean(candidate.photoFiles && typeof candidate.photoFiles === "object");
}

export function setSmVisitPreloadCache(assignmentId: string, payload: SmVisitPayload): void {
  const userId = getActiveAuthUserId();
  if (!userId || !isValidSmVisitPreloadPayload(payload, assignmentId)) return;
  const envelope: SmVisitPreloadCacheEnvelope = {
    ownerUserId: userId,
    assignmentId,
    createdAtMs: Date.now(),
    payload,
  };
  smVisitPreloadMemoryCache[getSmVisitPreloadMemoryKey(userId, assignmentId)] = envelope;
  if (typeof window === "undefined") return;
  const persistentEnvelope: SmVisitPreloadCacheEnvelope = {
    ...envelope,
    payload: sanitizeSmVisitPayloadForPersistentCache(payload),
  };
  const serialized = JSON.stringify(persistentEnvelope);
  try { window.sessionStorage.setItem(getSmVisitPreloadCacheKey(userId, assignmentId), serialized); } catch { /* noop */ }
  try { window.localStorage.setItem(getSmVisitPreloadCacheKey(userId, assignmentId), serialized); } catch { /* noop */ }
}

export function readSmVisitPreloadCache(assignmentId: string): SmVisitPayload | null {
  const userId = getActiveAuthUserId();
  if (!userId) return null;
  const memoryKey = getSmVisitPreloadMemoryKey(userId, assignmentId);
  const inMemory = smVisitPreloadMemoryCache[memoryKey];
  if (inMemory) {
    if (
      inMemory.ownerUserId === userId
      && inMemory.assignmentId === assignmentId
      && isSmOfflineCacheTimestampFresh(inMemory.createdAtMs)
      && isValidSmVisitPreloadPayload(inMemory.payload, assignmentId)
    ) {
      return inMemory.payload;
    }
    delete smVisitPreloadMemoryCache[memoryKey];
  }
  if (typeof window === "undefined") return null;
  const storageKey = getSmVisitPreloadCacheKey(userId, assignmentId);
  let raw: string | null = null;
  try { raw = window.sessionStorage.getItem(storageKey); } catch { /* noop */ }
  if (!raw) {
    try { raw = window.localStorage.getItem(storageKey); } catch { /* noop */ }
  }
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<SmVisitPreloadCacheEnvelope>;
    const createdAtMs = Number(parsed.createdAtMs ?? 0);
    if (
      parsed.ownerUserId !== userId
      || parsed.assignmentId !== assignmentId
      || !isSmOfflineCacheTimestampFresh(createdAtMs)
      || !isValidSmVisitPreloadPayload(parsed.payload, assignmentId)
    ) {
      try { window.sessionStorage.removeItem(storageKey); } catch { /* noop */ }
      try { window.localStorage.removeItem(storageKey); } catch { /* noop */ }
      return null;
    }
    const envelope = parsed as SmVisitPreloadCacheEnvelope;
    smVisitPreloadMemoryCache[memoryKey] = envelope;
    return envelope.payload;
  } catch {
    try { window.sessionStorage.removeItem(storageKey); } catch { /* noop */ }
    try { window.localStorage.removeItem(storageKey); } catch { /* noop */ }
    return null;
  }
}

export function clearSmVisitPreloadCache(assignmentId: string): void {
  const userId = getActiveAuthUserId();
  if (!userId) return;
  delete smVisitPreloadMemoryCache[getSmVisitPreloadMemoryKey(userId, assignmentId)];
  if (typeof window === "undefined") return;
  try { window.sessionStorage.removeItem(getSmVisitPreloadCacheKey(userId, assignmentId)); } catch { /* noop */ }
  try { window.localStorage.removeItem(getSmVisitPreloadCacheKey(userId, assignmentId)); } catch { /* noop */ }
}

export type SmVisitPendingAnswerMutation = {
  assignmentId: string;
  submissionQuestionId: string;
  answer: SmVisitAnswer;
  expectedAnswerVersion: number;
  clientMutationToken: string;
  queuedAtMs: number;
};

type SmVisitPendingAnswersEnvelope = {
  ownerUserId: string;
  assignmentId: string;
  updatedAtMs: number;
  mutations: Record<string, SmVisitPendingAnswerMutation>;
};

const smVisitPendingAnswersMemoryCache: Record<string, SmVisitPendingAnswersEnvelope> = {};

function clearInMemorySmVisitPendingAnswers(): void {
  for (const key of Object.keys(smVisitPendingAnswersMemoryCache)) delete smVisitPendingAnswersMemoryCache[key];
}

function getSmVisitPendingAnswersKey(userId: string, assignmentId: string): string {
  return `${SM_VISIT_PENDING_ANSWERS_PREFIX}${userId}:${assignmentId}`;
}

function readSmVisitPendingAnswersEnvelope(assignmentId: string): SmVisitPendingAnswersEnvelope | null {
  const userId = getActiveAuthUserId();
  if (!userId) return null;
  const storageKey = getSmVisitPendingAnswersKey(userId, assignmentId);
  const memory = smVisitPendingAnswersMemoryCache[storageKey];
  if (
    memory?.ownerUserId === userId
    && memory.assignmentId === assignmentId
    && isSmOfflineCacheTimestampFresh(memory.updatedAtMs)
  ) return memory;
  if (memory) delete smVisitPendingAnswersMemoryCache[storageKey];
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SmVisitPendingAnswersEnvelope>;
    const fallbackUpdatedAtMs = Object.values(parsed.mutations ?? {}).reduce(
      (latest, mutation) => Math.max(latest, Number((mutation as Partial<SmVisitPendingAnswerMutation>)?.queuedAtMs ?? 0)),
      0,
    );
    const updatedAtMs = Number(parsed.updatedAtMs ?? fallbackUpdatedAtMs);
    if (
      parsed.ownerUserId !== userId
      || parsed.assignmentId !== assignmentId
      || !parsed.mutations
      || typeof parsed.mutations !== "object"
      || !isSmOfflineCacheTimestampFresh(updatedAtMs)
    ) {
      window.localStorage.removeItem(storageKey);
      return null;
    }
    const envelope = { ...parsed, updatedAtMs } as SmVisitPendingAnswersEnvelope;
    smVisitPendingAnswersMemoryCache[storageKey] = envelope;
    return envelope;
  } catch {
    try { window.localStorage.removeItem(storageKey); } catch { /* noop */ }
    return null;
  }
}

function writeSmVisitPendingAnswersEnvelope(envelope: SmVisitPendingAnswersEnvelope): void {
  const storageKey = getSmVisitPendingAnswersKey(envelope.ownerUserId, envelope.assignmentId);
  if (Object.keys(envelope.mutations).length === 0) {
    delete smVisitPendingAnswersMemoryCache[storageKey];
    if (typeof window !== "undefined") {
      try { window.localStorage.removeItem(storageKey); } catch { /* noop */ }
    }
    return;
  }
  smVisitPendingAnswersMemoryCache[storageKey] = envelope;
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(envelope));
  } catch {
    // The in-memory queue still protects the current open visit.
  }
}

export function readSmVisitPendingAnswers(assignmentId: string): SmVisitPendingAnswerMutation[] {
  return Object.values(readSmVisitPendingAnswersEnvelope(assignmentId)?.mutations ?? {})
    .sort((left, right) => left.queuedAtMs - right.queuedAtMs);
}

export function queueSmVisitPendingAnswer(input: SmVisitPendingAnswerMutation): SmVisitPendingAnswerMutation {
  const userId = getActiveAuthUserId();
  if (!userId || typeof window === "undefined") return input;
  const current = readSmVisitPendingAnswersEnvelope(input.assignmentId);
  const existing = current?.mutations[input.submissionQuestionId];
  const next: SmVisitPendingAnswerMutation = {
    ...input,
    expectedAnswerVersion: existing?.expectedAnswerVersion ?? input.expectedAnswerVersion,
  };
  writeSmVisitPendingAnswersEnvelope({
    ownerUserId: userId,
    assignmentId: input.assignmentId,
    updatedAtMs: Date.now(),
    mutations: { ...(current?.mutations ?? {}), [input.submissionQuestionId]: next },
  });
  return next;
}

export function updateSmVisitPendingAnswerVersion(assignmentId: string, submissionQuestionId: string, expectedAnswerVersion: number): void {
  const current = readSmVisitPendingAnswersEnvelope(assignmentId);
  const mutation = current?.mutations[submissionQuestionId];
  if (!current || !mutation) return;
  writeSmVisitPendingAnswersEnvelope({
    ...current,
    updatedAtMs: Date.now(),
    mutations: { ...current.mutations, [submissionQuestionId]: { ...mutation, expectedAnswerVersion } },
  });
}

export function removeSmVisitPendingAnswer(assignmentId: string, submissionQuestionId: string, clientMutationToken?: string): void {
  const current = readSmVisitPendingAnswersEnvelope(assignmentId);
  const mutation = current?.mutations[submissionQuestionId];
  if (!current || !mutation || clientMutationToken && mutation.clientMutationToken !== clientMutationToken) return;
  const mutations = { ...current.mutations };
  delete mutations[submissionQuestionId];
  writeSmVisitPendingAnswersEnvelope({ ...current, updatedAtMs: Date.now(), mutations });
}

export function clearSmVisitPendingAnswers(assignmentId: string): void {
  const userId = getActiveAuthUserId();
  if (!userId) return;
  delete smVisitPendingAnswersMemoryCache[getSmVisitPendingAnswersKey(userId, assignmentId)];
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(getSmVisitPendingAnswersKey(userId, assignmentId));
  } catch {
    // noop
  }
}

export function getSmVisitStartTokenStorageKey(assignmentId: string): string {
  const userId = getActiveAuthUserId() ?? "anon";
  return `sm-visit-start:${userId}:${assignmentId}`;
}

export async function startSmVisit(assignmentId: string, input: {
  SMDurcharbeitExpectedSelectionRevision?: string;
  mode: "timer" | "manual";
  travelMinutes?: number | null;
  clientSubmissionToken: string;
}): Promise<SmVisitPayload> {
  return (await authedFetch(`${smVisitApiPath(assignmentId)}/start`, {
    method: "POST",
    body: JSON.stringify(input),
  })) as SmVisitPayload;
}

export async function saveSmVisitAnswer(assignmentId: string, submissionQuestionId: string, answer: SmVisitAnswer, input: { expectedAnswerVersion: number; clientMutationToken: string }): Promise<{ saved: boolean; answerVersion: number }> {
  return (await authedFetch(`${smVisitApiPath(assignmentId)}/answers/${encodeURIComponent(submissionQuestionId)}`, {
    method: "PUT",
    body: JSON.stringify({ answer, ...input }),
  })) as { saved: boolean; answerVersion: number };
}

export async function updateSmVisitTiming(assignmentId: string, input: { travelMinutes?: number | null; manualVisitMinutes?: number | null }): Promise<SmVisitPayload> {
  return (await authedFetch(`${smVisitApiPath(assignmentId)}/timing`, {
    method: "PATCH",
    body: JSON.stringify(input),
  })) as SmVisitPayload;
}

export async function submitSmVisit(assignmentId: string, input: { actualMinutes?: number; visitStartedAt?: string; visitCompletedAt?: string } = {}): Promise<SmVisitReceipt> {
  const data = (await authedFetch(`${smVisitApiPath(assignmentId)}/submit`, {
    method: "POST",
    body: JSON.stringify({ clientMutationToken: crypto.randomUUID(), ...input }),
  })) as { receipt: SmVisitReceipt };
  if (typeof window !== "undefined") window.dispatchEvent(new Event(SM_HOME_DASHBOARD_CHANGED_EVENT));
  return data.receipt;
}

async function smManagementFetch(path: string, init: RequestInit = {}, base = "/admin/sm-activity/completed"): Promise<unknown> {
  const guard = createSmRequestOwnerGuard();
  try {
    const result = await authedFetch(`${base}${path}`, { cache: "no-store", ...init }, 30_000, guard);
    if (!guard.isCurrent()) throw new Error("Der angemeldete Zugang hat sich geändert.");
    return result;
  } finally { guard.dispose(); }
}

export const smPhotoArchiveApi: SmPhotoArchiveApi = (() => {
  const queryString = (query: object) => {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(query)) if (value !== undefined && value !== "") params.set(key, String(value));
    return params.toString();
  };
  const request = async <T,>(path: string, init: RequestInit = {}): Promise<T> => {
    const guard = createSmRequestOwnerGuard();
    try {
      const result = await authedFetch(`/admin/sm-photos${path}`, { cache: "no-store", ...init }, 30_000, guard);
      if (!guard.isCurrent()) throw new Error("Der angemeldete Zugang hat sich geändert.");
      return result as T;
    } finally { guard.dispose(); }
  };
  return {
    list: query => request(`?${queryString(query)}`),
    facets: query => request(`/facets?${queryString(query)}`),
    urls: ids => request("/signed-urls", { method: "POST", body: JSON.stringify({ ids }) }),
    export: query => request(`/export?${queryString(query)}`),
  };
})();

export function createSmManagementApi(base = "/admin/sm-activity/completed", campaignReview = false): SmManagementApi {
const request = (path: string, init?: RequestInit) => smManagementFetch(path, init, base);
return {
  ...(!campaignReview ? { report: async (query: import("@/types/smManagement").SmManagementReportQuery) => {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(query)) if (value !== undefined && value !== "") params.set(key, String(value));
    return await request(`/report?${params}`) as SmManagementReport;
  } } : {}),
  list: async query => {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(query)) if (value !== undefined && value !== "" && !(campaignReview && ["from", "to", "SMDurcharbeitCampaignId", "SMDurcharbeitMonth", "SMDurcharbeitCatalogScope"].includes(key))) params.set(key, String(value));
    return await request(`?${params}`) as SmManagementList;
  },
  detail: async id => await request(`/${encodeURIComponent(id)}`) as SmManagementDetail,
  history: async (id, questionId, cursor) => await request(`/${encodeURIComponent(id)}/history?questionId=${encodeURIComponent(questionId)}${cursor ? `&cursorVersion=${cursor}` : ""}`) as SmManagementHistory,
  correct: async (id, input) => await request(`/${encodeURIComponent(id)}/corrections`, { method: "POST", body: JSON.stringify(input) }) as Awaited<ReturnType<SmManagementApi["correct"]>>,
  upload: async (id, questionId, file) => {
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size <= 0 || file.size > 20 * 1024 * 1024) {
      throw new Error("Bitte wähle ein JPG-, PNG- oder WebP-Foto mit maximal 20 MB.");
    }
    const guard = createSmRequestOwnerGuard();
    try {
    const prepared = await request(`/${encodeURIComponent(id)}/photos/upload-url`, { method: "POST",
      body: JSON.stringify({ questionId, originalFileName: file.name, mimeType: file.type, byteSize: file.size }) }) as {
        receipt: SmAdminPhotoReceipt; upload: { signedUrl: string; path: string; token: string; bucket: string };
      };
    if (!guard.isCurrent()) throw new Error("Der angemeldete Zugang hat sich geändert.");
    const response = await fetch(prepared.upload.signedUrl, { method: "PUT", headers: { "Content-Type": file.type }, body: file, signal: AbortSignal.timeout(60_000) });
    if (!response.ok) throw new Error("Das Foto konnte nicht vollständig hochgeladen werden. Bitte versuche es erneut.");
    if (!guard.isCurrent()) throw new Error("Der angemeldete Zugang hat sich geändert.");
    return prepared.receipt;
    } finally { guard.dispose(); }
  },
};
}
export const smManagementApi = createSmManagementApi();

export async function requestPraemienWorkspace<T>(path: string, body?: unknown, method = 'GET'): Promise<T> {
  return await authedFetch(`/admin/praemien/workspace${path}`, { method, cache: 'no-store', ...(body === undefined ? {} : { body: JSON.stringify(body) }) }) as T;
}

export async function requestGmDashboard<T>(path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  return await authedFetch(`/admin/gm-dashboard${path}`, { ...(body === undefined ? {} : { method: "POST", body: JSON.stringify(body) }), ...(signal ? { signal } : {}) }) as T;
}

export async function discardSmVisit(assignmentId: string): Promise<{ ok: true; assignmentId: string; status: "planned" | "confirmed" | "open" }> {
  return (await authedFetch(`${smVisitApiPath(assignmentId)}`, {
    method: "DELETE",
    body: JSON.stringify({ confirmation: "SOFT_DELETE_SM_VISIT" }),
  })) as { ok: true; assignmentId: string; status: "planned" | "confirmed" | "open" };
}

export async function initializeSmVisitPhoto(assignmentId: string, submissionQuestionId: string): Promise<{ answerId: string }> {
  return (await authedFetch(`${smVisitApiPath(assignmentId)}/photos/initialize`, {
    method: "POST",
    body: JSON.stringify({ submissionQuestionId }),
  })) as { answerId: string };
}

export async function presignSmVisitPhoto(assignmentId: string, answerId: string, extension: string): Promise<{ upload: { bucket: string; path: string; signedUrl: string; token: string } }> {
  return (await authedFetch(`${smVisitApiPath(assignmentId)}/photos/presign`, {
    method: "POST",
    body: JSON.stringify({ answerId, extension }),
  })) as { upload: { bucket: string; path: string; signedUrl: string; token: string } };
}

export type SmVisitPhotoCommitItem = {
  storageBucket: "sm-visit-photos";
  storagePath: string;
  originalFileName?: string;
  mimeType: "image/jpeg" | "image/png" | "image/webp";
  byteSize: number;
};

export async function commitSmVisitPhotos(assignmentId: string, input: {
  answerId: string;
  photos: SmVisitPhotoCommitItem[];
}): Promise<{ fileIds: string[] }> {
  return (await authedFetch(`${smVisitApiPath(assignmentId)}/photos/commit`, {
    method: "POST",
    body: JSON.stringify(input),
  }, 120_000)) as { fileIds: string[] };
}

export async function cleanupSmVisitPhotoUpload(assignmentId: string, input: { answerId: string; storageBucket: "sm-visit-photos"; storagePath: string }): Promise<void> {
  await authedFetch(`${smVisitApiPath(assignmentId)}/photos/cleanup`, {
    method: "POST",
    body: JSON.stringify(input),
  }, 120_000);
}

export async function saveSmVisitPhotoJob(assignmentId: string, questionId: string, job: SmPhotoUploadJob, onRetry?: (attempt: number) => void): Promise<void> {
  const principal = getAuthPrincipalKey(readAuthSession());
  if (!principal) throw new Error("Nicht eingeloggt. Bitte erneut anmelden.");
  job.ownerKey ??= principal;
  if (job.ownerKey !== principal) throw new Error("Der angemeldete Zugang hat sich geändert.");
  const guard = createSmRequestOwnerGuard();
  const path = smVisitApiPath(assignmentId);
  try {
    await saveSmPhotoJob(job, {
      isCurrent: guard.isCurrent,
      initialize: () => authedFetch(`${path}/photos/initialize`, { method: "POST", body: JSON.stringify({ submissionQuestionId: questionId }) }, 30_000, guard) as Promise<{ answerId: string }>,
      presign: (answerId, extension) => authedFetch(`${path}/photos/presign`, { method: "POST", body: JSON.stringify({ answerId, extension }) }, 30_000, guard) as Promise<{ upload: { path: string; signedUrl: string } }>,
      commit: (answerId, photo) => authedFetch(`${path}/photos/commit`, { method: "POST", body: JSON.stringify({ answerId, photos: [photo] }) }, 120_000, guard),
      onRetry,
    });
  } catch (error) {
    if (guard.isCurrent()) emitClientTelemetry({ backendUrl: BACKEND_URL, accessToken: getAccessToken() ?? "", event: {
      event: "ui_sm_visit_photo_transfer_failed", action: "SM photo upload", result: "failure",
      details: { assignmentId, questionId, phase: job.uploaded ? "commit" : job.photo ? "transfer" : "prepare",
        byteSize: job.prepared?.size ?? job.source.size, errorName: error instanceof Error ? error.name : typeof error },
    } });
    throw error;
  } finally { guard.dispose(); }
}

export async function deleteSmVisitPhoto(assignmentId: string, fileId: string): Promise<void> {
  await authedFetch(`${smVisitApiPath(assignmentId)}/photos/${encodeURIComponent(fileId)}`, { method: "DELETE" });
}

export async function fetchAdminSmMessages(): Promise<SmAdminMessagesPayload> {
  return (await authedFetch("/admin/sm-messages", { cache: "no-store" })) as SmAdminMessagesPayload;
}

export async function sendAdminSmMessage(input: {
  subject: string;
  body: string;
  recipientIds: string[];
  idempotencyKey: string;
  visibleAfterReadDays: number;
}): Promise<{ messageId: string; replayed: boolean }> {
  return (await authedFetch("/admin/sm-messages", {
    method: "POST",
    body: JSON.stringify(input),
  })) as { messageId: string; replayed: boolean };
}

export async function fetchSmMessages(): Promise<SmInboxMessage[]> {
  const guard = createSmRequestOwnerGuard();
  try {
    const data = (await authedFetch("/sm/messages", { cache: "no-store" }, 30_000, guard)) as { messages?: SmInboxMessage[] };
    if (!guard.isCurrent()) throw new Error("Der angemeldete Zugang hat sich geändert.");
    return data.messages ?? [];
  } finally { guard.dispose(); }
}

export const SM_MESSAGES_CHANGED_EVENT = "sm-messages-changed";

export async function fetchSmMessageUnreadCount(): Promise<number> {
  const guard = createSmRequestOwnerGuard();
  try {
    const data = (await authedFetch("/sm/messages/unread-count", { cache: "no-store" }, 30_000, guard)) as { unreadCount: number };
    if (!guard.isCurrent()) throw new Error("Der angemeldete Zugang hat sich geändert.");
    if (!Number.isSafeInteger(data.unreadCount) || data.unreadCount < 0) throw new Error("Der Nachrichtenstand ist ungültig.");
    return data.unreadCount;
  } finally { guard.dispose(); }
}

export async function fetchSmInbox(cursor?: string): Promise<import("@/types/smMessages").SmInboxPage> {
  const guard = createSmRequestOwnerGuard();
  try {
    const data = (await authedFetch(`/sm/messages/inbox${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ""}`, { cache: "no-store" }, 30_000, guard)) as import("@/types/smMessages").SmInboxPage;
    if (!guard.isCurrent()) throw new Error("Der angemeldete Zugang hat sich geändert.");
    return data;
  } finally { guard.dispose(); }
}

export async function markSmMessageRead(messageId: string): Promise<{ messageId: string; readAt: string; alreadyRead: boolean }> {
  const guard = createSmRequestOwnerGuard();
  try {
    const result = (await authedFetch(`/sm/messages/${encodeURIComponent(messageId)}/read`, {
      method: "POST",
    }, 30_000, guard)) as { messageId: string; readAt: string; alreadyRead: boolean };
    if (!guard.isCurrent()) throw new Error("Der angemeldete Zugang hat sich geändert.");
    if (typeof window !== "undefined") window.dispatchEvent(new Event(SM_MESSAGES_CHANGED_EVENT));
    return result;
  } finally { guard.dispose(); }
}

export async function createSmPlanningAssignment(input: CreateSmPlanningAssignmentInput): Promise<{ assignmentId: string; replayed: boolean; holidayAdjustment?: SmPlanningAssignment["holidayAdjustment"] }> {
  const payload: CreateSmPlanningAssignmentInput = {
    ...(input.SMDurcharbeitMarketScope ? { SMDurcharbeitMarketScope: input.SMDurcharbeitMarketScope } : {}),
    ...(input.SMDurcharbeitQuestionnaireOverrideVersionId !== undefined ? { SMDurcharbeitQuestionnaireOverrideVersionId: input.SMDurcharbeitQuestionnaireOverrideVersionId } : {}),
    smMarketId: input.smMarketId,
    smUserId: input.smUserId,
    workDate: input.workDate,
    plannedMinutes: input.plannedMinutes,
    idempotencyKey: input.idempotencyKey,
    ...(input.flatRateCents !== undefined ? { flatRateCents: input.flatRateCents } : {}),
  };
  return (await authedFetch("/admin/sm-planning/assignments", {
    method: "POST",
    body: JSON.stringify(payload),
  })) as { assignmentId: string; replayed: boolean };
}

export async function createSmPlanningSeries(input: CreateSmPlanningSeriesInput): Promise<{ seriesId: string; count: number; replayed: boolean; holidayAdjustedCount?: number }> {
  const payload: CreateSmPlanningSeriesInput = {
    smMarketId: input.smMarketId,
    smUserId: input.smUserId,
    plannedMinutes: input.plannedMinutes,
    frequency: input.frequency,
    weekdays: input.weekdays,
    validFrom: input.validFrom,
    validTo: input.validTo,
    idempotencyKey: input.idempotencyKey,
    ...(input.flatRateCents !== undefined ? { flatRateCents: input.flatRateCents } : {}),
  };
  return (await authedFetch("/admin/sm-planning/series", {
    method: "POST",
    body: JSON.stringify(payload),
  })) as { seriesId: string; count: number; replayed: boolean };
}

type SMDurcharbeitOptionsPayload = { options: import("@/types/smPlanning").SmGlobalQuestionnaireOption[]; centralQuestionnaire: string | null; SMDurcharbeitCentralQuestionnaire: import("@/types/smPlanning").SmGlobalQuestionnaireOption | null };
const SMDurcharbeitOptionCache = new Map<string, { at: number; value: Promise<SMDurcharbeitOptionsPayload> }>();
export function fetchSMDurcharbeitQuestionnaireOptions(workDate: string) {
  const key = `${getActiveAuthUserId() ?? "anon"}:${workDate}`;
  const cached = SMDurcharbeitOptionCache.get(key);
  if (cached && Date.now() - cached.at < 30_000) return cached.value;
  const guard = createSmRequestOwnerGuard();
  const value: Promise<SMDurcharbeitOptionsPayload> = authedFetch(`/admin/sm-planning/SMDurcharbeit-questionnaire-options?workDate=${encodeURIComponent(workDate)}`, { cache: "no-store" })
    .then(data => {
      if (!guard.isCurrent()) throw new Error("Der angemeldete Zugang hat sich geändert.");
      return data as SMDurcharbeitOptionsPayload;
    })
    .catch(error => { if (SMDurcharbeitOptionCache.get(key)?.value === value) SMDurcharbeitOptionCache.delete(key); throw error; })
    .finally(() => guard.dispose());
  for (const [cachedKey, entry] of SMDurcharbeitOptionCache) if (Date.now() - entry.at >= 30_000) SMDurcharbeitOptionCache.delete(cachedKey);
  if (SMDurcharbeitOptionCache.size >= 32) SMDurcharbeitOptionCache.delete(SMDurcharbeitOptionCache.keys().next().value!);
  SMDurcharbeitOptionCache.set(key, { at: Date.now(), value });
  return value;
}

export async function updateSmPlanningAssignment(id: string, input: UpdateSmPlanningAssignmentInput): Promise<SmPlanningMutationResult> {
  return (await authedFetch(`/admin/sm-planning/assignments/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  })) as SmPlanningMutationResult;
}

export async function rescheduleSmPlanningAssignment(id: string, input: { workDate: string; expectedUpdatedAt: string; reason?: string }): Promise<SmPlanningMutationResult> {
  return (await authedFetch(`/admin/sm-planning/assignments/${encodeURIComponent(id)}/reschedule`, {
    method: "POST",
    body: JSON.stringify(input),
  })) as SmPlanningMutationResult;
}

export async function reassignSmPlanningAssignment(id: string, input: { smUserId: string; scope: SmPlanningReassignmentScope; expectedUpdatedAt: string; reason: string }): Promise<{ affectedCount: number; skippedCount: number; updatedAt: string }> {
  return (await authedFetch(`/admin/sm-planning/assignments/${encodeURIComponent(id)}/reassign`, {
    method: "POST",
    body: JSON.stringify(input),
  })) as { affectedCount: number; skippedCount: number; updatedAt: string };
}

export async function previewSmPlanningReassignment(id: string, smUserId: string): Promise<{ effectiveFromDate: string; affectedCount: number; skippedCount: number }> {
  return (await authedFetch(`/admin/sm-planning/assignments/${encodeURIComponent(id)}/reassign-preview?smUserId=${encodeURIComponent(smUserId)}`, {
    cache: "no-store",
  })) as { effectiveFromDate: string; affectedCount: number; skippedCount: number };
}

export async function cancelSmPlanningAssignment(id: string, input: { expectedUpdatedAt: string; reason: string }): Promise<SmPlanningMutationResult> {
  return (await authedFetch(`/admin/sm-planning/assignments/${encodeURIComponent(id)}/cancel`, {
    method: "POST",
    body: JSON.stringify(input),
  })) as SmPlanningMutationResult;
}

export async function restoreSmPlanningAssignment(id: string, input: { expectedUpdatedAt: string; reason: string }): Promise<SmPlanningMutationResult> {
  return (await authedFetch(`/admin/sm-planning/assignments/${encodeURIComponent(id)}/restore`, {
    method: "POST",
    body: JSON.stringify(input),
  })) as SmPlanningMutationResult;
}

export async function submitSmPlanningActualTime(id: string, input: { actualMinutes: number; correctionReason?: string }): Promise<{ submissionId: string; revisionNumber: number; actualMinutes: number; replayed: boolean }> {
  return (await authedFetch(`/admin/sm-planning/assignments/${encodeURIComponent(id)}/time`, {
    method: "POST",
    body: JSON.stringify(input),
  })) as { submissionId: string; revisionNumber: number; actualMinutes: number; replayed: boolean };
}

export async function importSmMarkets(input: ImportSmMarketsInput, SMDurcharbeit = false): Promise<{
  markets: SmMarketRecord[];
  summary: SmMarketImportSummary;
}> {
  const data = (await authedFetch(SMDurcharbeit ? "/admin/sm-markets/SMDurcharbeit/import" : "/admin/sm-markets/import", {
    method: "POST",
    body: JSON.stringify(input),
  }, 300_000)) as { markets?: SmMarketRecord[]; summary: SmMarketImportSummary };
  return { markets: data.markets ?? [], summary: data.summary };
}

export async function syncSmMarketUsers(): Promise<SmMarketUserSyncResult> {
  return (await authedFetch("/admin/sm-markets/sync-sm-users", {
    method: "POST",
  }, 120_000)) as SmMarketUserSyncResult;
}

export async function manuallyMatchSmMarketUsers(input: { marketIds: string[]; smUserId: string }): Promise<ManualSmMarketUserMatchResult> {
  return (await authedFetch("/admin/sm-markets/sync-sm-users/manual", {
    method: "POST",
    body: JSON.stringify(input),
  }, 120_000)) as ManualSmMarketUserMatchResult;
}

export async function createSmMarket(input: CreateSmMarketInput, SMDurcharbeit = false): Promise<SmMarketRecord> {
  const data = (await authedFetch(SMDurcharbeit ? "/admin/sm-markets/SMDurcharbeit" : "/admin/sm-markets", {
    method: "POST",
    body: JSON.stringify(input),
  })) as { market: SmMarketRecord };
  return data.market;
}

export async function fetchSmMarketDeactivationPreview(id: string): Promise<import("@/types/smMarkets").SmMarketDeactivationPreview> {
  return authedFetch(`/admin/sm-markets/${encodeURIComponent(id)}/deactivation-preview`, { method: "GET" }) as Promise<import("@/types/smMarkets").SmMarketDeactivationPreview>;
}

export async function correctAdminSmVisitTime(id: string, input: {
  expectedRevision?: number;
  expectedVisitId: string; expectedStartedAt: string | null; expectedCompletedAt: string | null;
  visitStartedAt: string; visitCompletedAt: string; reason: string;
}): Promise<{ replayed: boolean; actualMinutes: number; revisionNumber: number }> {
  const SMDurcharbeitId = SMDurcharbeitVisitId(id);
  if (SMDurcharbeitId) {
    if (!input.expectedRevision) throw new Error("Der aktuelle Zeitstand fehlt. Bitte neu laden.");
    const result = await authedFetch(`/admin/sm-smdurcharbeit-times/${encodeURIComponent(SMDurcharbeitId)}`, { method: "PATCH", body: JSON.stringify(input) }) as { time: { actualMinutes: number; revisionNumber: number } };
    return { replayed: false, actualMinutes: result.time.actualMinutes, revisionNumber: result.time.revisionNumber };
  }
  const { expectedRevision, ...standardInput } = input;
  return (await authedFetch(`/admin/sm-planning/assignments/${encodeURIComponent(id)}/visit-time`, {
    method: "PATCH",
    body: JSON.stringify(standardInput),
  })) as { replayed: boolean; actualMinutes: number; revisionNumber: number };
}

export async function fetchSMDurcharbeitTimes(from: string, to: string, admin = false): Promise<import("@/types/smSMDurcharbeitTime").SMDurcharbeitTimeEntry[]> {
  const guard = createSmRequestOwnerGuard();
  try {
    const result = await authedFetch(`${admin ? "/admin/sm-smdurcharbeit-times" : "/sm/smdurcharbeit-times"}?${new URLSearchParams({ from, to })}`, { cache: "no-store" }) as { entries: import("@/types/smSMDurcharbeitTime").SMDurcharbeitTimeEntry[] };
    if (!guard.isCurrent()) throw new Error("Der angemeldete Zugang hat sich geändert.");
    return result.entries;
  } finally { guard.dispose(); }
}
export async function reviewAdminSMDurcharbeitTimeRequest(requestId: string, decision: "approve" | "reject", adminNote?: string) {
  return authedFetch(`/admin/sm-smdurcharbeit-times/requests/${encodeURIComponent(requestId)}/${decision}`, { method: "POST", body: JSON.stringify({ ...(adminNote?.trim() ? { adminNote: adminNote.trim() } : {}) }) });
}
export async function fetchSMDurcharbeitTimeHistory(visitId: string, admin: boolean, beforeRevision?: number) {
  const params = new URLSearchParams();
  if (beforeRevision) params.set("beforeRevision", String(beforeRevision));
  return await authedFetch(`${admin ? "/admin/sm-smdurcharbeit-times" : "/sm/smdurcharbeit-times"}/${encodeURIComponent(visitId)}/history${params.size ? `?${params}` : ""}`, { cache: "no-store" }) as import("@/types/smSMDurcharbeitTime").SMDurcharbeitTimeHistory;
}

export async function fetchSmSeriesDetails(id: string): Promise<import("@/types/smPlanning").SmSeriesDetails> {
  return await authedFetch(`/admin/sm-planning/series/${encodeURIComponent(id)}`, { cache: "no-store" }) as import("@/types/smPlanning").SmSeriesDetails;
}
export async function previewSmSeriesChange(id: string, change: import("@/types/smPlanning").SmSeriesChange): Promise<import("@/types/smPlanning").SmSeriesPreview> {
  return await authedFetch(`/admin/sm-planning/series/${encodeURIComponent(id)}/preview`, { method: "POST", body: JSON.stringify(change) }) as import("@/types/smPlanning").SmSeriesPreview;
}
export async function changeSmSeries(id: string, input: { change: import("@/types/smPlanning").SmSeriesChange; previewToken: string; reason: string }): Promise<import("@/types/smPlanning").SmSeriesPreview> {
  return await authedFetch(`/admin/sm-planning/series/${encodeURIComponent(id)}/change`, { method: "POST", body: JSON.stringify(input) }) as import("@/types/smPlanning").SmSeriesPreview;
}

export async function deactivateSmMarket(id: string, input: { previewToken: string; resolutions: import("@/types/smMarkets").SmDeactivationResolution[] }): Promise<import("@/types/smMarkets").SmMarketDeactivationResult> {
  const result = await authedFetch(`/admin/sm-markets/${encodeURIComponent(id)}/deactivate`, { method: "POST", body: JSON.stringify(input) }) as import("@/types/smMarkets").SmMarketDeactivationResult;
  clearMySmPlanningAssignmentsCache();
  return result;
}

export async function updateSmMarket(id: string, input: UpdateSmMarketInput): Promise<SmMarketRecord> {
  const data = (await authedFetch(`/admin/sm-markets/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  })) as { market: SmMarketRecord };
  return data.market;
}

export async function updateSMDurcharbeitMarketOwner(id: string, input: { SMDurcharbeitSmUserId: string | null; expectedUpdatedAt: string }): Promise<SmMarketRecord> {
  const owner = createSmRequestOwnerGuard();
  try {
    const data = await authedFetch(`/admin/sm-markets/SMDurcharbeit/${encodeURIComponent(id)}/owner`, {
      method: "PATCH", body: JSON.stringify(input),
    }, 30_000, owner) as { market: SmMarketRecord };
    return data.market;
  } finally { owner.dispose(); }
}

export async function requestSMDurcharbeitDefaultOwnerTransfer<T>(input: {
  SMDurcharbeitSmUserId: string; sourceSmUserId?: string; reason: string;
  markets: Array<{ id: string; expectedUpdatedAt: string }>; previewToken?: string;
}, preview = false): Promise<T> {
  const owner = createSmRequestOwnerGuard();
  try {
    const result = await authedFetch(`/admin/sm-markets/SMDurcharbeit/owners${preview ? "/preview" : ""}`, {
      method: preview ? "POST" : "PATCH", body: JSON.stringify(input),
    }, 30_000, owner) as T;
    if (!owner.isCurrent()) throw new Error("Der angemeldete Zugang hat sich geändert.");
    return result;
  } finally { owner.dispose(); }
}

export async function softDeleteSmMarket(id: string): Promise<void> {
  await authedFetch(`/admin/sm-markets/${encodeURIComponent(id)}/delete`, {
    method: "PATCH",
  });
}

export async function fetchAdminUsers(role: AdminAccountRole = "admin"): Promise<AdminUserRecord[]> {
  const data = (await authedFetch(`/admin/users?role=${encodeURIComponent(role)}`)) as { users?: BackendUser[] };
  return (data.users ?? []).filter((user) => user.role === role).map((user) => mapBackendUserToAdminRecord(user));
}

export async function createAdminUser(
  payload: CreateAdminUserInput,
): Promise<{ user: AdminUserRecord; oneTimePassword: string | null }> {
  const data = (await authedFetch("/admin/users", {
    method: "POST",
    body: JSON.stringify({
      role: payload.role ?? "admin",
      firstName: payload.firstName,
      lastName: payload.lastName,
      email: payload.email,
    }),
  })) as { user: BackendUser; oneTimePassword?: string };
  return {
    user: mapBackendUserToAdminRecord(data.user),
    oneTimePassword: data.oneTimePassword ?? null,
  };
}

export async function deactivateAdminUser(userId: string): Promise<{ ok: boolean; alreadyInactive?: boolean }> {
  return (await authedFetch(`/admin/users/${userId}/deactivate`, {
    method: "PATCH",
  })) as { ok: boolean; alreadyInactive?: boolean };
}

export async function anonymizeGmUser(userId: string): Promise<{ ok: boolean; alreadyAnonymized?: boolean; authDeleted?: boolean; authDeleteError?: string | null; user: GMRecord | null }> {
  const data = (await authedFetch(`/admin/users/${userId}/anonymize`, {
    method: "PATCH",
  })) as { ok: boolean; alreadyAnonymized?: boolean; authDeleted?: boolean; authDeleteError?: string | null; user?: BackendUser };
  return {
    ok: data.ok,
    alreadyAnonymized: data.alreadyAnonymized,
    authDeleted: data.authDeleted,
    authDeleteError: data.authDeleteError,
    user: data.user ? mapBackendUserToGmRecord(data.user) : null,
  };
}

export async function fetchCustomerAccessUsers(): Promise<CustomerAccessUserRecord[]> {
  const data = (await authedFetch("/admin/kunden-users", { cache: "no-store" })) as { users?: BackendUser[] };
  return (data.users ?? [])
    .filter((user) => user.role === "kunde")
    .map((user) => mapBackendUserToCustomerAccessRecord(user));
}

export async function createCustomerAccessUser(
  payload: CreateCustomerAccessUserInput,
): Promise<{ user: CustomerAccessUserRecord; oneTimePassword: string | null }> {
  const guard = createSmRequestOwnerGuard();
  try {
    const data = (await authedFetch("/admin/kunden-users", {
      method: "POST", body: JSON.stringify(payload),
    }, 30_000, guard)) as { user: BackendUser; oneTimePassword?: string };
    return { user: mapBackendUserToCustomerAccessRecord(data.user), oneTimePassword: data.oneTimePassword ?? null };
  } finally { guard.dispose(); }
}

export async function resetCustomerAccessPassword(id: string, newPassword: string): Promise<void> {
  const guard = createSmRequestOwnerGuard();
  try {
    await authedFetch(`/admin/kunden-users/${encodeURIComponent(id)}/password`, {
      method: "POST", body: JSON.stringify({ newPassword }),
    }, 30_000, guard);
  } finally { guard.dispose(); }
}

export async function updateCustomerAccessUser(payload: UpdateCustomerAccessUserInput): Promise<CustomerAccessUserRecord> {
  const data = (await authedFetch(`/admin/kunden-users/${payload.id}`, {
    method: "PATCH",
    body: JSON.stringify({
      firstName: payload.firstName,
      lastName: payload.lastName,
      email: payload.email,
      isActive: payload.isActive,
      permissions: payload.permissions,
    }),
  })) as { user: BackendUser };
  return mapBackendUserToCustomerAccessRecord(data.user);
}

export async function deactivateCustomerAccessUser(userId: string): Promise<{ ok: boolean }> {
  return (await authedFetch(`/admin/kunden-users/${userId}/deactivate`, {
    method: "PATCH",
  })) as { ok: boolean };
}

export async function fetchDsarRequests(params: { status?: DsarRequestStatus; search?: string } = {}): Promise<DsarRequestRecord[]> {
  const query = new URLSearchParams();
  if (params.status) query.set("status", params.status);
  if (params.search?.trim()) query.set("search", params.search.trim());
  const suffix = query.toString() ? `?${query.toString()}` : "";
  const data = (await authedFetch(`/admin/dsar${suffix}`, { cache: "no-store" })) as { requests?: DsarRequestRecord[] };
  return data.requests ?? [];
}

export async function createDsarRequest(payload: CreateDsarRequestInput): Promise<DsarRequestRecord> {
  const data = (await authedFetch("/admin/dsar", {
    method: "POST",
    body: JSON.stringify(payload),
  })) as { request: DsarRequestRecord };
  return data.request;
}

export async function updateDsarRequest(id: string, payload: UpdateDsarRequestInput): Promise<DsarRequestRecord> {
  const data = (await authedFetch(`/admin/dsar/${id}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  })) as { request: DsarRequestRecord };
  return data.request;
}

export async function fetchDsarDataPackage(id: string): Promise<DsarDataPackage> {
  const data = (await authedFetch(`/admin/dsar/${id}/package`, { cache: "no-store" })) as { package: DsarDataPackage };
  return data.package;
}

export async function createGmUser(
  payload: Omit<GMRecord, "id" | "createdAt" | "password" | "ipp"> & { ipp?: number },
): Promise<GMRecord> {
  const data = (await authedFetch("/admin/users", {
    method: "POST",
    body: JSON.stringify({
      role: "gm",
      firstName: payload.firstName,
      lastName: payload.lastName,
      email: payload.email,
      phone: payload.phone,
      address: payload.address,
      city: payload.city,
      postalCode: payload.postalCode,
      region: payload.region,
      isBillaGm: Boolean(payload.isBillaGm ?? false),
      isSupplementalGm: Boolean(payload.isSupplementalGm ?? false),
      ipp: payload.ipp,
    }),
  })) as { user: BackendUser; oneTimePassword?: string };
  const next = mapBackendUserToGmRecord(data.user, data.oneTimePassword);
  invalidateGmUsersDirectoryCache();
  return next;
}

export async function updateGmUser(payload: GMRecord, options?: { updateStatus?: boolean }): Promise<GMRecord> {
  const data = (await authedFetch(`/admin/users/${payload.id}`, {
    method: "PATCH",
    body: JSON.stringify({
      firstName: payload.firstName,
      lastName: payload.lastName,
      email: payload.email,
      phone: payload.phone,
      address: payload.address,
      city: payload.city,
      postalCode: payload.postalCode,
      region: payload.region,
      isBillaGm: Boolean(payload.isBillaGm ?? false),
      isSupplementalGm: Boolean(payload.isSupplementalGm ?? false),
      ...(options?.updateStatus ? { isActive: payload.isActive } : {}),
      ipp: payload.ipp,
    }),
  })) as { user: BackendUser };
  const next = mapBackendUserToGmRecord(data.user);
  invalidateGmUsersDirectoryCache();
  return next;
}

export interface SpecialArthurFilterEntry {
  id: string;
  matchValue: string;
  createdAt?: string;
}

export async function fetchSpecialArthurFilter(gmUserId: string): Promise<SpecialArthurFilterEntry[]> {
  const data = (await authedFetch(`/admin/users/${gmUserId}/special-arthur-filter`, {
    cache: "no-store",
  })) as { entries?: SpecialArthurFilterEntry[] };
  return data.entries ?? [];
}

export async function replaceSpecialArthurFilter(
  gmUserId: string,
  matchValues: string[],
): Promise<SpecialArthurFilterEntry[]> {
  const data = (await authedFetch(`/admin/users/${gmUserId}/special-arthur-filter`, {
    method: "PUT",
    body: JSON.stringify({ matchValues }),
  })) as { entries?: SpecialArthurFilterEntry[] };
  return data.entries ?? [];
}

export async function createSmUser(payload: Omit<SMRecord, "id" | "createdAt" | "password" | "visitCount">): Promise<SMRecord> {
  const data = (await authedFetch("/admin/users", {
    method: "POST",
    body: JSON.stringify({
      role: "sm",
      firstName: payload.firstName,
      lastName: payload.lastName,
      email: payload.email,
      isActive: payload.isActive,
      travelTimeEnabled: payload.travelTimeEnabled,
    }),
  })) as { user: BackendUser; oneTimePassword?: string };
  const next = mapBackendUserToSmRecord(data.user, data.oneTimePassword);
  invalidateSmUsersDirectoryCache();
  return next;
}

export async function updateSmUser(payload: SMRecord): Promise<SMRecord> {
  const data = (await authedFetch(`/admin/users/${payload.id}`, {
    method: "PATCH",
    body: JSON.stringify({
      firstName: payload.firstName,
      lastName: payload.lastName,
      email: payload.email,
      isActive: payload.isActive,
      travelTimeEnabled: payload.travelTimeEnabled,
    }),
  })) as { user: BackendUser };
  const next = mapBackendUserToSmRecord(data.user);
  invalidateSmUsersDirectoryCache();
  return next;
}

export async function fetchAdminLager(): Promise<LagerRecord[]> {
  const data = (await authedFetch("/admin/lager")) as { lagers?: BackendLager[] };
  return (data.lagers ?? []).map((entry) => mapBackendLagerToLagerRecord(entry));
}

export async function createAdminLager(input: CreateLagerInput): Promise<LagerRecord> {
  const gmUserIds = normalizeLagerGmUserIds(input);
  const data = (await authedFetch("/admin/lager", {
    method: "POST",
    body: JSON.stringify({
      address: input.address,
      postalCode: input.postalCode,
      city: input.city,
      gmUserIds,
      gmUserId: gmUserIds[0] ?? null,
    }),
  })) as { lager: BackendLager };
  return mapBackendLagerToLagerRecord(data.lager);
}

export async function updateAdminLager(input: UpdateLagerInput): Promise<LagerRecord> {
  const gmUserIds = normalizeLagerGmUserIds(input);
  const data = (await authedFetch(`/admin/lager/${input.id}`, {
    method: "PATCH",
    body: JSON.stringify({
      address: input.address,
      postalCode: input.postalCode,
      city: input.city,
      gmUserIds,
      gmUserId: gmUserIds[0] ?? null,
    }),
  })) as { lager: BackendLager };
  return mapBackendLagerToLagerRecord(data.lager);
}

type ImportMarketsInput = {
  importType: ImportDatasetType;
  kuehlerUpdateIdentifier?: KuehlerUpdateIdentifier;
  allowMissingCokeMasterNumber?: boolean;
  fileName: string;
  sheetName: string;
  rows: string[][];
  mapping: ColumnMapping;
  snapshotToken?: string;
  confirmSnapshot?: boolean;
};

export async function previewMarketSnapshot(input: ImportMarketsInput): Promise<MarketUpdateSnapshotPreview> {
  const data = (await authedFetch("/admin/markets/import/preview", {
    method: "POST",
    body: JSON.stringify(input),
  }, 300000)) as { preview: MarketUpdateSnapshotPreview };
  return data.preview;
}

export type NormalizeMarketRegionsResult = {
  ok: boolean;
  processedCount: number;
  updatedCount: number;
  unchangedCount: number;
  unmatchedCount: number;
  unmatched: Array<{
    marketId: string;
    marketName: string;
    region: string;
    normalizedToken: string;
  }>;
  allowedRegions: string[];
};

export async function fetchMarkets(options?: { forceFresh?: boolean }): Promise<MarketRecord[]> {
  const forceFresh = Boolean(options?.forceFresh);
  const now = Date.now();
  if (!forceFresh && marketsDirectoryCache && marketsDirectoryCache.expiresAt > now) {
    return marketsDirectoryCache.data;
  }
  if (!forceFresh && marketsDirectoryInFlight) {
    return marketsDirectoryInFlight;
  }

  const request = (async () => {
    try {
      const data = (await authedFetch("/markets", forceFresh ? { cache: "no-store" } : {}, 60000)) as { markets?: BackendMarket[] };
      const markets = (data.markets ?? []).map((market) => mapBackendMarketToMarketRecord(market));
      marketsDirectoryCache = { data: markets, expiresAt: Date.now() + DIRECTORY_CACHE_TTL_MS };
      return markets;
    } catch (error) {
      if (!forceFresh && marketsDirectoryCache) return marketsDirectoryCache.data;
      throw error;
    }
  })();

  if (forceFresh) {
    return request;
  }

  marketsDirectoryInFlight = request.finally(() => {
    marketsDirectoryInFlight = null;
  });

  return marketsDirectoryInFlight;
}

export async function fetchGmAssignedActiveCampaignMarkets(): Promise<MarketRecord[]> {
  const data = (await authedFetch("/markets/gm/assigned-active", { cache: "no-store" })) as { markets?: BackendMarket[] };
  return (data.markets ?? []).map((market) => mapBackendMarketToMarketRecord(market));
}

export type GmStartMarket = {
  market: MarketRecord;
  nextSmVisitDate: string | null;
  activeNowCampaigns: Array<{
    campaignId: string;
    campaignName: string;
    section: "standard" | "flex" | "kuehler" | "mhd" | "billa" | "durcharbeit";
    targetVisitCount?: number | null;
    submittedVisitCount?: number | null;
    isComplete?: boolean | null;
  }>;
};

export type GmMarketDetailSection = "standard" | "flex" | "kuehler" | "mhd" | "billa" | "durcharbeit";

export type GmMarketDetailActiveCampaign = {
  campaignId: string;
  campaignName: string;
  section: GmMarketDetailSection;
  targetVisitCount: number;
  submittedVisitCount: number;
  isComplete: boolean;
  isStartable: boolean;
};

export type GmMarketDetailDraft = {
  sessionId: string;
  startedAt: string;
  campaignIds: string[];
  campaignNames: string[];
};

export type GmMarketPastVisitSection = {
  section: GmMarketDetailSection;
  campaignId: string;
  campaignName: string;
  fragebogenName: string;
  answeredQuestionCount: number;
  photoCount: number;
  commentCount: number;
};

export type GmMarketPastVisit = {
  sessionId: string;
  startedAt: string;
  submittedAt: string;
  durationMinutes: number | null;
  sections: GmMarketPastVisitSection[];
};

export type GmMarketDetailPayload = {
  period: {
    startDate: string;
    endDate: string;
  };
  market: MarketRecord;
  activeCampaigns: GmMarketDetailActiveCampaign[];
  kuehlerTechnicalIdentNos: string[];
  drafts: GmMarketDetailDraft[];
  pastVisits: GmMarketPastVisit[];
};

export type GmKuehlerMhdProgressMarket = {
  marketId: string;
  visitNumber?: number;
  campaignId: string;
  campaignName: string;
  kuehlerUnitId?: string | null;
  kuehlerNumber?: string | null;
  kuehlerTechnicalIdentNo?: string | null;
  chain: string;
  address: string;
  stammnr: string | null;
  done: boolean;
  doneAt: string | null;
};

export type GmKuehlerMhdProgressSection = {
  current: number;
  total: number;
  percent: number;
  startDate: string;
  endDate: string;
  markets: GmKuehlerMhdProgressMarket[];
};

export type GmKuehlerMhdProgressPayload = {
  kuehler: GmKuehlerMhdProgressSection;
  mhd: GmKuehlerMhdProgressSection;
  durcharbeit: GmKuehlerMhdProgressSection;
  generatedAt: string;
  timezone: string;
  periodFallback: {
    startDate: string;
    endDate: string;
  };
};

type TimedApiCache<T> = {
  data: T | null;
  expiresAt: number;
  promise: Promise<T> | null;
};

const GM_START_MARKETS_CACHE_TTL_MS = 45_000;
const GM_PROGRESS_CACHE_TTL_MS = 30_000;

const gmAssignedStartMarketsCache: TimedApiCache<GmStartMarket[]> = {
  data: null,
  expiresAt: 0,
  promise: null,
};

const gmFlexStartMarketsCache: TimedApiCache<GmStartMarket[]> = {
  data: null,
  expiresAt: 0,
  promise: null,
};

const gmKuehlerMhdProgressCache: TimedApiCache<GmKuehlerMhdProgressPayload> = {
  data: null,
  expiresAt: 0,
  promise: null,
};

function cloneGmStartMarkets(rows: GmStartMarket[]): GmStartMarket[] {
  return rows.map((row) => ({
    ...row,
    market: { ...row.market },
    activeNowCampaigns: row.activeNowCampaigns.map((campaign) => ({ ...campaign })),
  }));
}

function cloneGmKuehlerMhdProgress(payload: GmKuehlerMhdProgressPayload): GmKuehlerMhdProgressPayload {
  return {
    ...payload,
    kuehler: {
      ...payload.kuehler,
      markets: payload.kuehler.markets.map((market) => ({ ...market })),
    },
    mhd: {
      ...payload.mhd,
      markets: payload.mhd.markets.map((market) => ({ ...market })),
    },
    durcharbeit: {
      ...payload.durcharbeit,
      markets: payload.durcharbeit.markets.map((market) => ({ ...market })),
    },
    periodFallback: { ...payload.periodFallback },
  };
}

async function readTimedApiCache<T>(
  cache: TimedApiCache<T>,
  ttlMs: number,
  loader: () => Promise<T>,
  clone: (value: T) => T,
  options?: { force?: boolean },
): Promise<T> {
  const now = Date.now();
  if (!options?.force && cache.data && cache.expiresAt > now) return clone(cache.data);
  if (!options?.force && cache.promise) return clone(await cache.promise);
  const request = loader()
    .then((value) => {
      // A slower previous refresh must not replace the latest cached month data.
      if (cache.promise === request) {
        cache.data = value;
        cache.expiresAt = Date.now() + ttlMs;
      }
      return value;
    })
    .finally(() => {
      if (cache.promise === request) cache.promise = null;
    });
  cache.promise = request;
  return clone(await request);
}

export async function fetchGmAssignedStartMarkets(options?: { force?: boolean }): Promise<GmStartMarket[]> {
  return readTimedApiCache(
    gmAssignedStartMarketsCache,
    GM_START_MARKETS_CACHE_TTL_MS,
    async () => {
      const data = (await authedFetch("/markets/gm/assigned-active", { cache: "no-store" })) as { markets?: BackendMarket[] };
      return (data.markets ?? []).map((market) => ({
        market: mapBackendMarketToMarketRecord(market),
        nextSmVisitDate: market.nextSmVisitDate ?? null,
        activeNowCampaigns: market.activeNowCampaigns ?? [],
      }));
    },
    cloneGmStartMarkets,
    options,
  );
}

export async function fetchGmMarketDetail(marketId: string): Promise<GmMarketDetailPayload> {
  const data = (await authedFetch(`/markets/gm/${encodeURIComponent(marketId)}/detail`, { cache: "no-store" })) as Omit<
    GmMarketDetailPayload,
    "market"
  > & { market: BackendMarket };
  return {
    ...data,
    market: mapBackendMarketToMarketRecord(data.market),
  };
}

export async function fetchGmFlexStartMarkets(): Promise<GmStartMarket[]> {
  return readTimedApiCache(
    gmFlexStartMarketsCache,
    GM_START_MARKETS_CACHE_TTL_MS,
    async () => {
      const data = (await authedFetch("/markets/gm/flex-start-markets")) as { markets?: BackendMarket[] };
      return (data.markets ?? []).map((market) => ({
        market: mapBackendMarketToMarketRecord(market),
        nextSmVisitDate: market.nextSmVisitDate ?? null,
        activeNowCampaigns: market.activeNowCampaigns ?? [],
      }));
    },
    cloneGmStartMarkets,
  );
}

export async function fetchGmKuehlerMhdProgress(options?: { force?: boolean }): Promise<GmKuehlerMhdProgressPayload> {
  return readTimedApiCache(
    gmKuehlerMhdProgressCache,
    GM_PROGRESS_CACHE_TTL_MS,
    async () => (await authedFetch("/markets/gm/kuehler-mhd-progress", { cache: "no-store" })) as GmKuehlerMhdProgressPayload,
    cloneGmKuehlerMhdProgress,
    options,
  );
}

export type GmVisitStartSection = {
  section: "standard" | "flex" | "billa" | "kuehler" | "mhd" | "durcharbeit";
  campaignId: string;
  campaignName: string;
  fragebogenId: string;
  fragebogenName: string;
  questions: Array<{
    id: string;
    questionId?: string;
    type: "single" | "yesno" | "yesnomulti" | "multiple" | "likert" | "text" | "numeric" | "slider" | "photo" | "matrix";
    text: string;
    required: boolean;
    singleChoiceAvailability?: boolean | null;
    singleChoiceAvailabilityType?: SingleChoiceAvailabilityType | null;
    config: Record<string, unknown>;
    rules: Array<{
      id?: string;
      triggerQuestionId: string;
      operator: string;
      triggerValue: string;
      triggerValueMax: string;
      action: "hide" | "show";
      targetQuestionIds: string[];
    }>;
    scoring: Record<string, { ipp?: number; zweitplatzierung?: number; mitbewerberabfrage?: number; boni?: number }>;
    chains?: string[];
    appliesToMarketChain?: boolean;
    options?: string[];
    moduleId: string;
    moduleName: string;
  }>;
};

export type GmVisitStartPayload = {
  market: {
    id: string;
    name: string;
    address: string;
    postalCode: string;
    city: string;
  };
  sections: GmVisitStartSection[];
};

export type GmVisitSessionReadPayload = {
  session: {
    id: string;
    status: "draft" | "submitted" | "cancelled";
    startedAt: string;
    submittedAt: string | null;
    kuehlerUnitId?: string | null;
    kuehlerNumber?: string | null;
  };
  market: {
    id: string;
    name: string;
    address: string;
    postalCode: string;
    city: string;
  };
  sections: Array<{
    id: string;
    section: "standard" | "flex" | "billa" | "kuehler" | "mhd" | "durcharbeit";
    campaignId: string;
    campaignName: string;
    fragebogenId: string | null;
    fragebogenName: string;
    orderIndex: number;
    questions: Array<{
      id: string;
      questionId?: string;
      type: "single" | "yesno" | "yesnomulti" | "multiple" | "likert" | "text" | "numeric" | "slider" | "photo" | "matrix";
      text: string;
      required: boolean;
      singleChoiceAvailability?: boolean | null;
      singleChoiceAvailabilityType?: SingleChoiceAvailabilityType | null;
      config: Record<string, unknown>;
      rules: Array<Record<string, unknown>>;
      chains?: string[];
      appliesToMarketChain?: boolean;
      moduleId?: string;
      moduleName?: string;
      answer: {
        id: string;
        answerStatus: "unanswered" | "answered" | "invalid";
        valueText: string | null;
        valueNumber: string | null;
        valueJson: Record<string, unknown> | null;
        isValid: boolean;
        validationError: string | null;
        version: number;
        options: Array<{ optionRole: "top" | "sub"; optionValue: string; orderIndex: number }>;
        matrixCells: Array<{
          rowKey: string;
          columnKey: string;
          cellValueText: string | null;
          cellValueDate: string | null;
          cellSelected: boolean | null;
          orderIndex: number;
        }>;
        photos: Array<{
          id: string;
          storageBucket: string;
          storagePath: string;
          inherited?: boolean;
          sourceSessionId?: string;
          sourceAnswerId?: string;
          signedUrl?: string | null;
          signedUrlExpiresAt?: string | null;
          mimeType: string | null;
          byteSize: number | null;
          widthPx: number | null;
          heightPx: number | null;
          sha256: string | null;
          tags: Array<{
            id: string;
            photoTagId: string | null;
            photoTagLabelSnapshot: string;
          }>;
        }>;
      } | null;
      comment: string;
    }>;
  }>;
};

export type GmCompletedVisitSummary = {
  id: string;
  startedAt: string;
  submittedAt: string | null;
  durationMinutes: number | null;
  kuehlerUnitId?: string | null;
  kuehlerNumber?: string | null;
  market: {
    id: string;
    name: string;
    address: string;
    postalCode: string;
    city: string;
  };
  sections: Array<{
    id: string;
    section: "standard" | "flex" | "billa" | "kuehler" | "mhd" | "durcharbeit";
    campaignId: string;
    campaignName: string;
    fragebogenName: string;
    questionCount: number;
    answeredCount: number;
    photoCount: number;
  }>;
  totals: {
    questionCount: number;
    answeredCount: number;
    photoCount: number;
  };
};
export type GmVisitAnswerChangeRequestResult = {
  ok: boolean;
  request: {
    id: string;
    status: "pending" | "approved" | "rejected" | "cancelled";
    createdAt: string;
    updatedAt: string;
  } | null;
};
export type VisitSessionDeleteRequest = {
  id: string;
  status: "pending" | "approved" | "rejected" | "cancelled";
  createdAt: string;
  updatedAt: string;
  reviewedByUserId: string | null;
  reviewedAt: string | null;
  adminNote: string | null;
  visitSessionId: string;
  requestNote: string | null;
  campaignSummary: string;
  sectionSummary: string;
  gm: {
    id: string;
    name: string;
    email: string;
    region: string | null;
  };
  market: {
    id: string;
    name: string;
    address: string;
    postalCode: string;
    city: string;
    region: string | null;
  };
  session: {
    id: string;
    startedAt: string | null;
    submittedAt: string | null;
  };
};
export type GmVisitSessionDeleteRequest = VisitSessionDeleteRequest;
export type AdminVisitSessionDeleteRequest = VisitSessionDeleteRequest & { SMDurcharbeitCatalogScope?: import("@/types/smSMDurcharbeit").SMDurcharbeitCatalogScope | null };
export type GmVisitSessionDeleteRequestResult = {
  ok: boolean;
  request: {
    id: string;
    status: "pending" | "approved" | "rejected" | "cancelled";
    createdAt: string;
    updatedAt: string;
  } | null;
};
export type AdminAnswerChangeRequest = {
  SMDurcharbeitCatalogScope?: import("@/types/smSMDurcharbeit").SMDurcharbeitCatalogScope | null;
  id: string;
  status: "pending" | "approved" | "rejected" | "cancelled";
  createdAt: string;
  updatedAt: string;
  reviewedByUserId: string | null;
  reviewedAt: string | null;
  adminNote: string | null;
  visitSessionId: string;
  visitSessionQuestionId: string;
  visitAnswerId: string | null;
  questionType: "single" | "yesno" | "yesnomulti" | "multiple" | "likert" | "text" | "numeric" | "slider" | "photo" | "matrix";
  questionText: string;
  currentAnswerSnapshot: Record<string, unknown>;
  requestedAnswerPayload: Record<string, unknown>;
  requestedAnswerSummary: string;
  requestNote: string | null;
  autoApplicable: boolean;
  autoApplicabilityError: string | null;
  gm: {
    id: string;
    name: string;
    email: string;
    region: string | null;
  };
  market: {
    id: string;
    name: string;
    address: string;
    postalCode: string;
    city: string;
    region: string | null;
  };
  session: {
    id: string;
    startedAt: string | null;
    submittedAt: string | null;
  };
  section: {
    section: "standard" | "flex" | "billa" | "kuehler" | "mhd" | "durcharbeit";
    campaignId: string;
    campaignName: string;
    fragebogenName: string;
  };
};
export type GmAnswerChangeRequest = AdminAnswerChangeRequest;

export type TimeEntryChangeRequestStatus = "pending" | "approved" | "rejected" | "cancelled";
export type TimeEntryChangeRequestSourceKind = "day_start" | "day_end" | "day_km" | "marktbesuch" | "pause" | "zusatzzeit";
export type TimeEntryChangeRequest = {
  id: string;
  SMDurcharbeitVisitId?: string;
  daySessionId: string;
  gmUserId: string;
  sourceKind: TimeEntryChangeRequestSourceKind;
  sourceId: string;
  workDate: string;
  timezone: string;
  title: string;
  subtitle: string | null;
  requestedActivityType:
    | "sonderaufgabe"
    | "arztbesuch"
    | "werkstatt"
    | "homeoffice"
    | "schulung"
    | "lager"
    | "hoteluebernachtung"
    | "heimfahrt"
    | null;
  originalStartAt: string;
  originalEndAt: string;
  requestedStartAt: string;
  requestedEndAt: string;
  originalStartKm: number | null;
  originalEndKm: number | null;
  requestedStartKm: number | null;
  requestedEndKm: number | null;
  requestNote: string | null;
  status: TimeEntryChangeRequestStatus;
  reviewedByUserId: string | null;
  reviewedAt: string | null;
  appliedAt: string | null;
  adminNote: string | null;
  createdAt: string;
  updatedAt: string;
  gm: {
    id: string;
    name: string;
    email: string;
    region: string | null;
  } | null;
};

export type GmTimeEntryChangeRequestResult = {
  ok: boolean;
  request: TimeEntryChangeRequest | null;
};

export type CampaignMarketVisitSummary = BackendCampaignMarketVisitSummary;
export type CampaignMarketVisitStatus = {
  rowId?: string;
  marketId: string;
  visitNumber?: number;
  kuehlerUnitId?: string | null;
  kuehlerNumber?: string | null;
  kuehlerTechnicalIdentNo?: string | null;
  targetVisitCount: number;
  submittedVisitCount: number;
  isComplete: boolean;
  hasSubmittedVisit: boolean;
  sessionId: string | null;
  startedAt: string | null;
  submittedAt: string | null;
  durationMinutes: number | null;
  gmUserId: string | null;
  gmName: string | null;
};
export type CampaignMarketVisitStatusBatch = {
  campaignId: string;
  markets: CampaignMarketVisitStatus[];
};
export type CampaignMarketVisitExportIndexItem = {
  campaignId: string;
  marketId: string;
  sessionId: string;
  gmUserId: string | null;
  gmName: string | null;
  startedAt: string;
  submittedAt: string | null;
};
export type AdminPhotoCampaignType = "standard" | "flex" | "billa" | "kuehler" | "mhd" | "durcharbeit" | "sonderaufgabe";
export type AdminPhotoArchiveFilters = {
  page?: number;
  pageSize?: number;
  search?: string;
  campaignId?: string;
  campaignType?: AdminPhotoCampaignType;
  dateFrom?: string;
  dateTo?: string;
  week?: string;
  marketId?: string;
  region?: string;
  city?: string;
  postalCode?: string;
  chain?: string;
  chains?: string[];
  gmUserId?: string;
  tagId?: string;
  tagLabel?: string;
  tagIds?: string[];
  tagLabels?: string[];
  questionId?: string;
  moduleId?: string;
};
export type AdminPhotoArchiveItem = {
  id: string;
  source?: "visit" | "special_assignment";
  revision?: number | null;
  timeEntry?: {id:string;endAt:string|null} | null;
  visitAnswerId: string | null;
  visitSessionId: string | null;
  storageBucket: string;
  storagePath: string;
  signedUrl: string | null;
  signedUrlExpiresAt: string;
  mimeType: string | null;
  byteSize: number | null;
  widthPx: number | null;
  heightPx: number | null;
  sha256: string | null;
  uploadedAt: string | null;
  tags: Array<{ id: string; photoTagId: string | null; label: string }>;
  question: {
    id: string | null;
    visitQuestionId: string | null;
    text: string;
    moduleId: string | null;
    moduleName: string;
    sectionName: string;
  };
  campaign: {
    id: string | null;
    name: string;
    type: AdminPhotoCampaignType;
    startDate: string | null;
    endDate: string | null;
  };
  market: {
    id: string | null;
    name: string;
    standardMarketNumber: string | null;
    cokeMasterNumber: string | null;
    kuehlerStammnr: string | null;
    address: string;
    postalCode: string;
    city: string;
    region: string;
    chain: string;
  };
  gm: { id: string; name: string };
  visit: {
    startedAt: string | null;
    submittedAt: string | null;
    durationMinutes: number | null;
  };
  comment: string;
};
export type AdminPhotoArchiveFacets = {
  campaigns: Array<{ id: string; name: string; type: AdminPhotoCampaignType }>;
  gms: Array<{ id: string; name: string }>;
  tags: Array<{ id: string | null; label: string }>;
  regions: string[];
  chains: string[];
};
export type AdminPhotoArchiveResponse = {
  photos: AdminPhotoArchiveItem[];
  total: number;
  page: number;
  pageSize: number;
  stats: { visitedMarkets: number; campaigns: number };
  facets?: AdminPhotoArchiveFacets;
};
export type AdminPhotoSignedUrlVariant = "preview" | "original";
export type AdminPhotoSignedUrl = {
  photoId: string;
  variant: AdminPhotoSignedUrlVariant;
  signedUrl: string | null;
  expiresAt: string;
};
export type CampaignVisitAnswerPatchResult = {
  answerId: string;
  answerStatus: "unanswered" | "answered" | "invalid" | "hidden_by_rule" | "skipped";
  isValid: boolean;
  validationError: string | null;
};
export type CampaignVisitAnswerPatchMissingRequired = {
  visitQuestionId: string;
  questionId: string;
  questionText: string;
  questionType: string;
};
export type AdminIppListRow = Omit<BackendIppListRow, "marketIpp"> & { marketIpp: number };
export type AdminIppDetailRecord = Omit<BackendIppDetailRecord, "marketIpp"> & { marketIpp: number };
export type AdminIppAdjustmentEvent = {
  id: string;
  revisionNumber: number;
  requestId: string;
  gmUserId: string;
  redPeriodId: string;
  eventType: "set" | "clear";
  correctedIpp: number | null;
  baseCalculatedIpp: number;
  baseSampleCount: number;
  baseFingerprint: string;
  baseScope?: "regular" | "legacy";
  reason: string;
  createdByUserId: string;
  createdByName: string;
  createdAt: string;
};
export type AdminIppGmPeriodRow = {
  gmUserId: string;
  gmName: string;
  region: string;
  redPeriodId: string;
  redPeriodLabel: string;
  redPeriodYear: number;
  periodIndex: number;
  periodStart: string;
  periodEnd: string;
  calculatedIpp: number;
  effectiveIpp: number;
  difference: number;
  marketSampleCount: number;
  zeroOrUnscoredMarketCount: number;
  sourceSubmissionCount: number;
  baseFingerprint: string;
  calculationSource: "finalized" | "live" | "live_fallback" | "no_data";
  adjustment: AdminIppAdjustmentEvent | null;
  adjustmentIsStale: boolean;
  /** Latest stored correction event, also a reset or one not applied in this view. Optional for older backends. */
  latestRevisionNumber?: number | null;
};
export type AdminIppPeriodOption = {
  id: string;
  redYear: number;
  periodIndex: number;
  label: string;
  startDate: string;
  endDate: string;
  isCurrent: boolean;
};
export type TimeTrackingActivityType =
  | "sonderaufgabe"
  | "arztbesuch"
  | "werkstatt"
  | "homeoffice"
  | "schulung"
  | "lager"
  | "hotel"
  | "hoteluebernachtung";

export type TimeTrackingEntry = {
  id: string;
  gmUserId: string;
  marketId: string | null;
  activityType: string;
  clientEntryToken: string | null;
  startAt: string | null;
  endAt: string | null;
  comment: string | null;
  status: "draft" | "submitted" | "cancelled";
  submittedAt: string | null;
  cancelledAt: string | null;
  durationMin: number | null;
  doctorConfirmation: {
    isRequired: boolean;
    isUploaded: boolean;
    uploadedAt: string | null;
    fileName: string | null;
  } | null;
};

export type DaySessionStatus = "draft" | "started" | "ended" | "submitted" | "cancelled";

export type DaySession = {
  mileage?: import("@/types/gmMileage").MileageState | null;
  id: string;
  gmUserId: string;
  workDate: string;
  timezone: string;
  status: DaySessionStatus;
  dayStartedAt: string | null;
  dayEndedAt: string | null;
  startKm: number | null;
  endKm: number | null;
  startKmDeferred: boolean;
  endKmDeferred: boolean;
  isStartKmCompleted: boolean;
  isEndKmCompleted: boolean;
  comment: string | null;
  submittedAt: string | null;
  cancelledAt: string | null;
};

export type DaySessionCurrentPayload = {
  session: DaySession | null;
  gate: {
    dayStarted: boolean;
    startKmPending: boolean;
    endKmPending: boolean;
    pauseOpen: boolean;
    staleDayOpen?: boolean;
  };
};

export type GmDashboardCriticalPayload = {
  serverTime: string;
  daySession: DaySessionCurrentPayload;
  activeVisit: {
    sessionId: string;
    startedAt: string;
    marketId: string;
    marketName: string;
    marketAddress: string;
    marketPostalCode: string | null;
    marketCity: string | null;
    campaignIds: string[];
    campaignNames: string[];
  } | null;
  activeTimeTrackingDrafts: TimeTrackingEntry[];
  redPeriod: {
    redPeriodId: string | null;
    label: string;
    startDate: string;
    endDate: string;
    daysUntilEnd: number;
  } | null;
};

export type GmKurtiMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  createdAt: string;
  expiresAt: string;
};

export type GmKurtiMessagesPayload = {
  messages: GmKurtiMessage[];
  configured: boolean;
  expiresAt: string | null;
};

export type GmKurtiReplyPayload = {
  messages: GmKurtiMessage[];
  assistantMessage: GmKurtiMessage | null;
  expiresAt: string | null;
};

export type AdminKurtiChartSpec = {
  type: "line" | "bar";
  title: string;
  subtitle: string | null;
  xLabel: string | null;
  yLabel: string | null;
  valueFormat: "number" | "decimal" | "percent" | "currency";
  series: Array<{
    key: string;
    label: string;
  }>;
  points: Array<{
    label: string;
    values: Array<{
      seriesKey: string;
      value: number | null;
    }>;
  }>;
};

export type AdminKurtiVisualizationTone = "red" | "slate" | "amber" | "emerald" | "blue" | "violet" | "cyan" | "pink";
export type AdminKurtiVisualizationValueFormat = "number" | "decimal" | "percent" | "currency" | "duration_minutes" | "duration_hours";

type AdminKurtiVisualizationBase = {
  title: string;
  subtitle: string | null;
  sourceLabel: string | null;
  timeframe: string | null;
  note: string | null;
};

export type AdminKurtiSeriesVisualization = AdminKurtiVisualizationBase & {
  kind: "series";
  variant: "line" | "area" | "bar" | "stacked_bar" | "horizontal_bar" | "combo";
  xLabel: string | null;
  yLabel: string | null;
  valueFormat: AdminKurtiVisualizationValueFormat;
  showLegend: boolean;
  series: Array<{ key: string; label: string; display: "line" | "area" | "bar"; tone: AdminKurtiVisualizationTone }>;
  points: Array<{ label: string; values: Array<number | null> }>;
  referenceLines: Array<{ label: string; value: number }>;
};

export type AdminKurtiCompositionVisualization = AdminKurtiVisualizationBase & {
  kind: "composition";
  variant: "donut" | "pie" | "funnel";
  valueFormat: AdminKurtiVisualizationValueFormat;
  centerLabel: string | null;
  items: Array<{ label: string; value: number; tone: AdminKurtiVisualizationTone }>;
};

export type AdminKurtiScatterVisualization = AdminKurtiVisualizationBase & {
  kind: "scatter";
  xLabel: string;
  yLabel: string;
  xFormat: AdminKurtiVisualizationValueFormat;
  yFormat: AdminKurtiVisualizationValueFormat;
  series: Array<{ key: string; label: string; tone: AdminKurtiVisualizationTone }>;
  points: Array<{ label: string; seriesKey: string; x: number; y: number; size: number | null }>;
};

export type AdminKurtiHeatmapVisualization = AdminKurtiVisualizationBase & {
  kind: "heatmap";
  valueFormat: AdminKurtiVisualizationValueFormat;
  xLabels: string[];
  rows: Array<{ label: string; values: Array<number | null> }>;
};

export type AdminKurtiMetricsVisualization = AdminKurtiVisualizationBase & {
  kind: "metrics";
  columns: "2" | "3" | "4";
  items: Array<{
    label: string;
    value: number | null;
    displayValue: string | null;
    valueFormat: AdminKurtiVisualizationValueFormat;
    delta: number | null;
    deltaLabel: string | null;
    progress: number | null;
    status: "neutral" | "positive" | "warning" | "critical";
  }>;
};

export type AdminKurtiTableVisualization = AdminKurtiVisualizationBase & {
  kind: "table";
  columns: Array<{ key: string; label: string; align: "left" | "center" | "right" }>;
  rows: Array<{ label: string; values: Array<string | null>; status: "neutral" | "positive" | "warning" | "critical" }>;
};

export type AdminKurtiTimelineVisualization = AdminKurtiVisualizationBase & {
  kind: "timeline";
  items: Array<{
    date: string;
    label: string;
    description: string | null;
    value: string | null;
    status: "completed" | "active" | "pending" | "warning" | "critical";
  }>;
};

export type AdminKurtiRadarVisualization = AdminKurtiVisualizationBase & {
  kind: "radar";
  valueFormat: AdminKurtiVisualizationValueFormat;
  maximum: number | null;
  axes: string[];
  series: Array<{ label: string; tone: AdminKurtiVisualizationTone; values: number[] }>;
};

export type AdminKurtiDistributionVisualization = AdminKurtiVisualizationBase & {
  kind: "distribution";
  variant: "histogram" | "box_plot";
  xLabel: string;
  valueFormat: AdminKurtiVisualizationValueFormat;
  binCount: number | null;
  showOutliers: boolean;
  series: Array<{ label: string; tone: AdminKurtiVisualizationTone; values: number[] }>;
};

export type AdminKurtiWaterfallVisualization = AdminKurtiVisualizationBase & {
  kind: "waterfall";
  valueFormat: AdminKurtiVisualizationValueFormat;
  startLabel: string;
  startValue: number;
  steps: Array<{ label: string; value: number }>;
  endLabel: string;
  showConnectors: boolean;
};

export type AdminKurtiTreemapVisualization = AdminKurtiVisualizationBase & {
  kind: "treemap";
  valueFormat: AdminKurtiVisualizationValueFormat;
  items: Array<{ label: string; value: number; tone: AdminKurtiVisualizationTone }>;
};

export type AdminKurtiVisualization =
  | AdminKurtiSeriesVisualization
  | AdminKurtiCompositionVisualization
  | AdminKurtiScatterVisualization
  | AdminKurtiHeatmapVisualization
  | AdminKurtiMetricsVisualization
  | AdminKurtiTableVisualization
  | AdminKurtiTimelineVisualization
  | AdminKurtiRadarVisualization
  | AdminKurtiDistributionVisualization
  | AdminKurtiWaterfallVisualization
  | AdminKurtiTreemapVisualization;

export type AdminKurtiExcelExportKind =
  | "zeiterfassung"
  | "zeitenaufstellung"
  | "diaeten"
  | "maerkte"
  | "gebietsmanager"
  | "shelf_merchandiser"
  | "lager"
  | "fragebogen_standard"
  | "fragebogen_flex"
  | "fragebogen_billa"
  | "fragebogen_kuehler"
  | "fragebogen_mhd"
  | "fragebogen_durcharbeit"
  | "fotoarchiv";

export type AdminKurtiExcelExport = {
  id: string;
  kind: AdminKurtiExcelExportKind;
  title: string;
  description: string | null;
  filters: {
    dateFrom: string | null;
    dateTo: string | null;
    gmUserIds: string[];
    gmNames: string[];
    regions: string[];
    campaignIds: string[];
    campaignNames: string[];
    marketIds: string[];
    marketSearch: string | null;
    sections: Array<"standard" | "flex" | "billa" | "kuehler" | "mhd" | "durcharbeit">;
    statuses: string[];
    search: string | null;
    includeLive: boolean;
  };
};

export type AdminKurtiMessage = GmKurtiMessage & {
  charts?: AdminKurtiChartSpec[];
  visualizations?: AdminKurtiVisualization[];
  exports?: AdminKurtiExcelExport[];
  smExports?: SmKurtiExport[];
};

export type AdminKurtiMessagesPayload = {
  messages: AdminKurtiMessage[];
  configured: boolean;
  expiresAt: string | null;
  capabilities: {
    readOnly: boolean;
    crossGm: boolean;
    toolCount: number;
    memoryMinutes: number;
  };
};

export type AdminKurtiReplyPayload = {
  messages: AdminKurtiMessage[];
  assistantMessage: AdminKurtiMessage | null;
  expiresAt: string | null;
};

export type AdminKurtiWindowLayoutInput = {
  panel: { x: number; y: number; width: number; height: number };
  bubble: { x: number; y: number };
  bubbleDismissed: boolean;
  isCollapsed: boolean;
};

export type AdminKurtiWindowLayout = AdminKurtiWindowLayoutInput & {
  updatedAt: string;
};

export type AdminKurtiWindowLayoutPayload = {
  layout: AdminKurtiWindowLayout | null;
};

export type DayPause = {
  id: string;
  daySessionId: string;
  gmUserId: string;
  pauseStartedAt: string;
  pauseEndedAt: string | null;
};

export type TodaySubmissionKind = "day" | "markt" | "zusatz" | "pause";

export type TodaySubmissionItem = {
  id: string;
  kind: TodaySubmissionKind;
  submittedAt: string;
  label: string;
  timeText: string;
};

export type AdminZeiterfassungSessionEntry = {
  id: string;
  kind: "marktbesuch" | "pause" | "zusatzzeit";
  startTime: string;
  endTime: string;
  durationMin: number;
  marketName?: string;
  marketAddress?: string;
  subtype?: string;
  comment?: string;
  doctorConfirmation?: {
    isRequired: boolean;
    isUploaded: boolean;
    uploadedAt: string | null;
    fileName: string | null;
  };
  questionnaireType?: string;
  questionnaireTypes?: string[];
};

export type AdminZeiterfassungTimelineSegment = {
  id: string;
  kind: "anfahrt" | "fahrtzeit" | "marktbesuch" | "pause" | "zusatzzeit" | "heimfahrt";
  start: string;
  end: string;
  durationMin: number;
  title: string;
  subtitle?: string;
  subtype?: string;
  comment?: string;
  doctorConfirmation?: {
    isRequired: boolean;
    isUploaded: boolean;
    uploadedAt: string | null;
    fileName: string | null;
  };
  questionnaireType?: string;
};

export type AdminZeiterfassungSession = {
  mileage?: import("@/types/gmMileage").MileageState | null;
  id: string;
  date: string;
  gmId: string;
  gmName: string;
  region: string;
  status: "started" | "ended" | "submitted";
  isLive: boolean;
  timezone: string;
  startTime: string;
  endTime: string;
  startKm: number | null;
  endKm: number | null;
  entries: AdminZeiterfassungSessionEntry[];
  timeline: AdminZeiterfassungTimelineSegment[];
  stats: {
    arbeitstag: number;
    pauseMin: number;
    reineArbeitszeit: number;
    kmGefahren: number | null;
    marktbesuche: number;
    zusatz: number;
  };
  hasCompleteKm: boolean;
};

export type TodaySubmissionsPayload = {
  items: TodaySubmissionItem[];
  timeline?: AdminZeiterfassungTimelineSegment[];
  stats?: AdminZeiterfassungSession["stats"] | null;
  session?: {
    id: string;
    date: string;
    status: "started" | "ended" | "submitted";
    startTime: string;
    endTime: string;
    startKm: number | null;
    endKm: number | null;
  } | null;
};

export type GmZeiterfassungPayload = {
  sessions: AdminZeiterfassungSession[];
  aggregate: AdminZeiterfassungAggregateRow | null;
  meta: {
    from: string;
    to: string;
    includeLive: boolean;
    timezone: string;
    totalSessions: number;
  };
};

export type DaySessionReviewEdit = {
  kind: "day_start" | "day_end" | "marktbesuch" | "pause" | "zusatzzeit";
  segmentId: string;
  startTime: string;
  endTime: string;
};

export type AdminZeiterfassungAggregateRow = {
  gmId: string;
  gmName: string;
  region: string;
  currentKwNumber: number;
  currentKwReineArbeitszeitMin: number;
  totalReineArbeitszeitMin: number;
  averageWorkdayMin: number;
  totalKmDriven: number;
  privatnutzungKm: number;
  trackedDays: number;
  liveSessionCount: number;
  visibleSessionCount: number;
};

export type AdminDiaetenExportPayload = {
  month: number;
  year: number;
  timezone: string;
  range: {
    from: string;
    to: string;
    next: string;
  };
  gls: Array<{
    gmId: string;
    firstName: string;
    lastName: string;
    dayTrackings: Array<{
      id: string;
      date: string;
      dayStartAt: string | null;
      dayEndAt: string | null;
      startKm: number | null;
      endKm: number | null;
    }>;
    marketVisits: Array<{
      id: string;
      createdAt: string;
      startAt: string;
      endAt: string;
      marketName: string;
      marketAddress: string;
      marketCity: string;
      marketPostalCode: string;
    }>;
    zusatzEntries: Array<{
      id: string;
      entryDate: string;
      reason: string;
      reasonLabel: string;
      startAt: string;
      endAt: string;
      isWorkTimeDeduction: boolean;
      marketName: string | null;
      location: string | null;
      schulungOrt: string | null;
    }>;
    pauses: Array<{
      id: string;
      date: string;
      startAt: string;
      endAt: string;
    }>;
  }>;
};

export type AdminZeitenaufstellungExportRow = {
  targetObject: string;
  customerNumber: string;
  visitDate: string;
  visitStartTime: string;
  person: string;
  imageCount: number;
  travelDurationMin: number | null;
  visitDurationMin: number | null;
  calculatedFillDurationMin: number;
  comment: string;
  notEvaluable: boolean;
  reason: string;
  questionnaire: string;
};

export type AdminZeitenaufstellungExportPayload = {
  rows: AdminZeitenaufstellungExportRow[];
  meta: {
    from: string;
    to: string;
    timezone: string;
    totalRows: number;
  };
};

export async function fetchGmVisitStartPayload(
  marketId: string,
  campaignIds: string[],
  options: { kuehlerUnitId?: string | null } = {},
): Promise<GmVisitStartPayload> {
  const params = new URLSearchParams({
    marketId,
    campaignIds: campaignIds.join(","),
  });
  if (options.kuehlerUnitId) params.set("kuehlerUnitId", options.kuehlerUnitId);
  return (await authedFetch(`/markets/gm/visit-sessions/start-payload?${params.toString()}`, { cache: "no-store" })) as GmVisitStartPayload;
}

export type GmVisitSessionPayload = GmVisitStartPayload & {
  session: {
    id: string;
    status: "draft" | "submitted" | "cancelled";
    startedAt: string;
    kuehlerUnitId?: string | null;
  };
};

export type GmVisitPreloadCachePayload = GmVisitSessionReadPayload;

const GM_VISIT_PRELOAD_CACHE_PREFIX = "gm_visit_preload_v2:";
const GM_VISIT_START_PRELOAD_CACHE_PREFIX = "gm_visit_start_preload_v1:";
const GM_ACTIVE_VISIT_HANDOFF_CACHE_PREFIX = "gm_active_visit_handoff_v1:";
const GM_VISIT_PRELOAD_CACHE_TTL_MS = 10 * 60 * 1000;
const GM_ACTIVE_VISIT_HANDOFF_CACHE_TTL_MS = 2 * 60 * 1000;

type GmVisitPreloadCacheEnvelope = {
  ownerUserId: string;
  sessionId: string;
  createdAtMs: number;
  payload: GmVisitPreloadCachePayload;
};

const gmVisitPreloadMemoryCache: Record<string, GmVisitPreloadCacheEnvelope> = {};

type GmVisitStartPreloadCacheEnvelope = {
  ownerUserId: string;
  marketId: string;
  campaignIds: string[];
  kuehlerUnitId?: string | null;
  createdAtMs: number;
  payload: GmVisitStartPayload;
};

const gmVisitStartPreloadMemoryCache: Record<string, GmVisitStartPreloadCacheEnvelope> = {};

type GmActiveVisitHandoffCacheEnvelope = {
  ownerUserId: string;
  sessionId: string;
  createdAtMs: number;
  payload: GmVisitSessionReadPayload;
};

const gmActiveVisitHandoffMemoryCache: Record<string, GmActiveVisitHandoffCacheEnvelope> = {};

function clearInMemoryGmVisitPreloadCache(): void {
  for (const key of Object.keys(gmVisitPreloadMemoryCache)) {
    delete gmVisitPreloadMemoryCache[key];
  }
  for (const key of Object.keys(gmVisitStartPreloadMemoryCache)) {
    delete gmVisitStartPreloadMemoryCache[key];
  }
  for (const key of Object.keys(gmActiveVisitHandoffMemoryCache)) {
    delete gmActiveVisitHandoffMemoryCache[key];
  }
}

function getActiveAuthUserId(): string | null {
  return readAuthSession()?.user.id ?? null;
}

function getGmVisitPreloadMemoryKey(sessionId: string, userId: string): string {
  return `${userId}:${sessionId}`;
}

function normalizeVisitPreloadCampaignIds(campaignIds: string[]): string[] {
  return Array.from(new Set(campaignIds.map((id) => id.trim()).filter(Boolean))).sort();
}

function normalizeVisitPreloadKuehlerUnitId(kuehlerUnitId?: string | null): string {
  return typeof kuehlerUnitId === "string" ? kuehlerUnitId.trim() : "";
}

function getGmVisitStartPreloadMemoryKey(
  userId: string,
  marketId: string,
  campaignIds: string[],
  kuehlerUnitId?: string | null,
): string {
  return `${userId}:${marketId}:${normalizeVisitPreloadCampaignIds(campaignIds).join(",")}:${normalizeVisitPreloadKuehlerUnitId(kuehlerUnitId)}`;
}

function getGmActiveVisitHandoffMemoryKey(userId: string): string {
  return userId;
}

function getGmActiveVisitHandoffCacheKey(): string {
  const userId = getActiveAuthUserId();
  return userId ? `${GM_ACTIVE_VISIT_HANDOFF_CACHE_PREFIX}${userId}` : `${GM_ACTIVE_VISIT_HANDOFF_CACHE_PREFIX}anon`;
}

export function getGmVisitStartPreloadCacheKey(
  marketId: string,
  campaignIds: string[],
  kuehlerUnitId?: string | null,
): string {
  const userId = getActiveAuthUserId();
  const campaignKey = normalizeVisitPreloadCampaignIds(campaignIds).join(",");
  const unitKey = normalizeVisitPreloadKuehlerUnitId(kuehlerUnitId);
  return userId
    ? `${GM_VISIT_START_PRELOAD_CACHE_PREFIX}${userId}:${marketId}:${campaignKey}:${unitKey}`
    : `${GM_VISIT_START_PRELOAD_CACHE_PREFIX}anon:${marketId}:${campaignKey}:${unitKey}`;
}

export function getGmVisitPreloadCacheKey(sessionId: string): string {
  const userId = getActiveAuthUserId();
  return userId ? `${GM_VISIT_PRELOAD_CACHE_PREFIX}${userId}:${sessionId}` : `${GM_VISIT_PRELOAD_CACHE_PREFIX}anon:${sessionId}`;
}

export function setGmVisitPreloadCache(payload: GmVisitPreloadCachePayload): void {
  const sessionId = payload?.session?.id;
  if (!sessionId) return;
  const userId = getActiveAuthUserId();
  if (!userId) return;
  const envelope: GmVisitPreloadCacheEnvelope = {
    ownerUserId: userId,
    sessionId,
    createdAtMs: Date.now(),
    payload,
  };
  gmVisitPreloadMemoryCache[getGmVisitPreloadMemoryKey(sessionId, userId)] = envelope;
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(getGmVisitPreloadCacheKey(sessionId), JSON.stringify(envelope));
  } catch {
    // Keep in-memory cache as best-effort fallback.
  }
}

export function readGmVisitPreloadCache(sessionId: string): GmVisitPreloadCachePayload | null {
  const userId = getActiveAuthUserId();
  if (!userId) return null;
  const memoryKey = getGmVisitPreloadMemoryKey(sessionId, userId);
  const inMemory = gmVisitPreloadMemoryCache[memoryKey];
  if (inMemory) {
    if (
      inMemory.ownerUserId === userId &&
      Date.now() - inMemory.createdAtMs <= GM_VISIT_PRELOAD_CACHE_TTL_MS &&
      Array.isArray(inMemory.payload.sections) &&
      inMemory.payload.session?.id === sessionId
    ) {
      return inMemory.payload;
    }
    delete gmVisitPreloadMemoryCache[memoryKey];
  }
  if (typeof window === "undefined") return null;
  const key = getGmVisitPreloadCacheKey(sessionId);
  let raw: string | null = null;
  try {
    raw = window.sessionStorage.getItem(key);
  } catch {
    return null;
  }
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<GmVisitPreloadCacheEnvelope>;
    if (!parsed || parsed.sessionId !== sessionId || parsed.ownerUserId !== userId) {
      window.sessionStorage.removeItem(key);
      return null;
    }
    const createdAtMs = Number(parsed.createdAtMs ?? 0);
    if (!Number.isFinite(createdAtMs) || Date.now() - createdAtMs > GM_VISIT_PRELOAD_CACHE_TTL_MS) {
      window.sessionStorage.removeItem(key);
      return null;
    }
    const payload = parsed.payload;
    if (!payload || payload.session?.id !== sessionId || !Array.isArray(payload.sections)) {
      window.sessionStorage.removeItem(key);
      return null;
    }
    return payload;
  } catch {
    window.sessionStorage.removeItem(key);
    return null;
  }
}

export function clearGmVisitPreloadCache(sessionId: string): void {
  const userId = getActiveAuthUserId();
  if (userId) {
    delete gmVisitPreloadMemoryCache[getGmVisitPreloadMemoryKey(sessionId, userId)];
  }
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(getGmVisitPreloadCacheKey(sessionId));
  } catch {
    // noop
  }
}

export function setGmVisitStartPreloadCache(input: {
  marketId: string;
  campaignIds: string[];
  kuehlerUnitId?: string | null;
  payload: GmVisitStartPayload;
}): void {
  const userId = getActiveAuthUserId();
  if (!userId || !Array.isArray(input.payload.sections)) return;
  const normalizedCampaignIds = normalizeVisitPreloadCampaignIds(input.campaignIds);
  const envelope: GmVisitStartPreloadCacheEnvelope = {
    ownerUserId: userId,
    marketId: input.marketId,
    campaignIds: normalizedCampaignIds,
    kuehlerUnitId: normalizeVisitPreloadKuehlerUnitId(input.kuehlerUnitId) || null,
    createdAtMs: Date.now(),
    payload: input.payload,
  };
  gmVisitStartPreloadMemoryCache[getGmVisitStartPreloadMemoryKey(userId, input.marketId, normalizedCampaignIds, input.kuehlerUnitId)] = envelope;
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(getGmVisitStartPreloadCacheKey(input.marketId, normalizedCampaignIds, input.kuehlerUnitId), JSON.stringify(envelope));
  } catch {
    // Keep in-memory cache as best-effort fallback.
  }
}

export function readGmVisitStartPreloadCache(input: {
  marketId: string;
  campaignIds: string[];
  kuehlerUnitId?: string | null;
}): GmVisitStartPayload | null {
  const userId = getActiveAuthUserId();
  if (!userId) return null;
  const normalizedCampaignIds = normalizeVisitPreloadCampaignIds(input.campaignIds);
  const normalizedKuehlerUnitId = normalizeVisitPreloadKuehlerUnitId(input.kuehlerUnitId);
  const memoryKey = getGmVisitStartPreloadMemoryKey(userId, input.marketId, normalizedCampaignIds, normalizedKuehlerUnitId);
  const inMemory = gmVisitStartPreloadMemoryCache[memoryKey];
  if (inMemory) {
    if (
      inMemory.ownerUserId === userId &&
      inMemory.marketId === input.marketId &&
      inMemory.campaignIds.join(",") === normalizedCampaignIds.join(",") &&
      normalizeVisitPreloadKuehlerUnitId(inMemory.kuehlerUnitId) === normalizedKuehlerUnitId &&
      Date.now() - inMemory.createdAtMs <= GM_VISIT_PRELOAD_CACHE_TTL_MS &&
      Array.isArray(inMemory.payload.sections)
    ) {
      return inMemory.payload;
    }
    delete gmVisitStartPreloadMemoryCache[memoryKey];
  }
  if (typeof window === "undefined") return null;
  const key = getGmVisitStartPreloadCacheKey(input.marketId, normalizedCampaignIds, normalizedKuehlerUnitId);
  let raw: string | null = null;
  try {
    raw = window.sessionStorage.getItem(key);
  } catch {
    return null;
  }
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<GmVisitStartPreloadCacheEnvelope>;
    const parsedCampaignIds = Array.isArray(parsed.campaignIds)
      ? normalizeVisitPreloadCampaignIds(parsed.campaignIds.filter((entry): entry is string => typeof entry === "string"))
      : [];
    if (
      !parsed ||
      parsed.ownerUserId !== userId ||
      parsed.marketId !== input.marketId ||
      parsedCampaignIds.join(",") !== normalizedCampaignIds.join(",") ||
      normalizeVisitPreloadKuehlerUnitId(parsed.kuehlerUnitId) !== normalizedKuehlerUnitId
    ) {
      window.sessionStorage.removeItem(key);
      return null;
    }
    const createdAtMs = Number(parsed.createdAtMs ?? 0);
    if (!Number.isFinite(createdAtMs) || Date.now() - createdAtMs > GM_VISIT_PRELOAD_CACHE_TTL_MS) {
      window.sessionStorage.removeItem(key);
      return null;
    }
    const payload = parsed.payload;
    if (!payload || !Array.isArray(payload.sections)) {
      window.sessionStorage.removeItem(key);
      return null;
    }
    return payload;
  } catch {
    window.sessionStorage.removeItem(key);
    return null;
  }
}

export function clearGmVisitStartPreloadCache(input: {
  marketId: string;
  campaignIds: string[];
  kuehlerUnitId?: string | null;
}): void {
  const userId = getActiveAuthUserId();
  const normalizedCampaignIds = normalizeVisitPreloadCampaignIds(input.campaignIds);
  const normalizedKuehlerUnitId = normalizeVisitPreloadKuehlerUnitId(input.kuehlerUnitId);
  if (userId) {
    delete gmVisitStartPreloadMemoryCache[getGmVisitStartPreloadMemoryKey(userId, input.marketId, normalizedCampaignIds, normalizedKuehlerUnitId)];
  }
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(getGmVisitStartPreloadCacheKey(input.marketId, normalizedCampaignIds, normalizedKuehlerUnitId));
  } catch {
    // noop
  }
}

export function setLatestActiveGmVisitHandoff(payload: GmVisitSessionReadPayload): void {
  const userId = getActiveAuthUserId();
  const sessionId = payload?.session?.id;
  if (!userId || !sessionId || payload.session.status !== "draft" || payload.session.submittedAt) return;
  const envelope: GmActiveVisitHandoffCacheEnvelope = {
    ownerUserId: userId,
    sessionId,
    createdAtMs: Date.now(),
    payload,
  };
  gmActiveVisitHandoffMemoryCache[getGmActiveVisitHandoffMemoryKey(userId)] = envelope;
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(getGmActiveVisitHandoffCacheKey(), JSON.stringify(envelope));
  } catch {
    // Keep in-memory cache as best-effort fallback.
  }
}

export function readLatestActiveGmVisitHandoff(): GmVisitSessionReadPayload | null {
  const userId = getActiveAuthUserId();
  if (!userId) return null;
  const memoryKey = getGmActiveVisitHandoffMemoryKey(userId);
  const inMemory = gmActiveVisitHandoffMemoryCache[memoryKey];
  if (inMemory) {
    if (
      inMemory.ownerUserId === userId &&
      Date.now() - inMemory.createdAtMs <= GM_ACTIVE_VISIT_HANDOFF_CACHE_TTL_MS &&
      inMemory.payload.session?.id === inMemory.sessionId &&
      inMemory.payload.session.status === "draft" &&
      !inMemory.payload.session.submittedAt
    ) {
      return inMemory.payload;
    }
    delete gmActiveVisitHandoffMemoryCache[memoryKey];
  }
  if (typeof window === "undefined") return null;
  const key = getGmActiveVisitHandoffCacheKey();
  let raw: string | null = null;
  try {
    raw = window.sessionStorage.getItem(key);
  } catch {
    return null;
  }
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<GmActiveVisitHandoffCacheEnvelope>;
    const createdAtMs = Number(parsed.createdAtMs ?? 0);
    const payload = parsed.payload;
    if (
      !parsed ||
      parsed.ownerUserId !== userId ||
      !parsed.sessionId ||
      !Number.isFinite(createdAtMs) ||
      Date.now() - createdAtMs > GM_ACTIVE_VISIT_HANDOFF_CACHE_TTL_MS ||
      !payload ||
      payload.session?.id !== parsed.sessionId ||
      payload.session.status !== "draft" ||
      payload.session.submittedAt
    ) {
      window.sessionStorage.removeItem(key);
      return null;
    }
    return payload;
  } catch {
    window.sessionStorage.removeItem(key);
    return null;
  }
}

export function clearLatestActiveGmVisitHandoff(sessionId?: string): void {
  const userId = getActiveAuthUserId();
  if (userId) {
    const memoryKey = getGmActiveVisitHandoffMemoryKey(userId);
    const inMemory = gmActiveVisitHandoffMemoryCache[memoryKey];
    if (!sessionId || inMemory?.sessionId === sessionId) {
      delete gmActiveVisitHandoffMemoryCache[memoryKey];
    }
  }
  if (typeof window === "undefined") return;
  const key = getGmActiveVisitHandoffCacheKey();
  try {
    if (!sessionId) {
      window.sessionStorage.removeItem(key);
      return;
    }
    const raw = window.sessionStorage.getItem(key);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Partial<GmActiveVisitHandoffCacheEnvelope>;
    if (parsed.sessionId === sessionId) {
      window.sessionStorage.removeItem(key);
    }
  } catch {
    window.sessionStorage.removeItem(key);
  }
}

export async function fetchGmVisitSession(sessionId: string, options?: { resumeQuarterAnswers?: boolean }): Promise<GmVisitSessionReadPayload> {
  const path = `/markets/gm/visit-sessions/${sessionId}`;
  const payload = (await authedFetch(path, { cache: "no-store" })) as GmVisitSessionReadPayload;
  if (options?.resumeQuarterAnswers && payload.session.status === "draft") {
    await authedFetch(`${path}/resume-quarter-answers`, { method: "POST" });
    // Another resume may have recovered fields since our first read. Always
    // hydrate after the write, even when this request reports zero insertions.
    return (await authedFetch(path, { cache: "no-store" })) as GmVisitSessionReadPayload;
  }
  return payload;
}

export async function syncGmVisitSessionSpezialfragen(
  sessionId: string,
): Promise<{ ok: boolean; addedQuestionCount: number }> {
  return (await authedFetch(`/markets/gm/visit-sessions/${sessionId}/spezialfragen/sync`, {
    method: "POST",
  })) as { ok: boolean; addedQuestionCount: number };
}

export async function fetchGmCompletedVisitSessions(input: { limit?: number } = {}): Promise<GmCompletedVisitSummary[]> {
  const params = new URLSearchParams();
  if (input.limit) params.set("limit", String(input.limit));
  const query = params.toString();
  const response = (await authedFetch(
    `/markets/gm/visit-sessions/completed${query ? `?${query}` : ""}`,
    { cache: "no-store" },
  )) as { visits?: GmCompletedVisitSummary[] };
  return response.visits ?? [];
}

export async function requestGmVisitAnswerChange(input: {
  sessionId: string;
  visitQuestionId: string;
  requestedAnswerPayload: Record<string, unknown>;
  requestedAnswerSummary: string;
  requestNote?: string;
}): Promise<GmVisitAnswerChangeRequestResult> {
  return (await authedFetch(`/markets/gm/visit-sessions/${input.sessionId}/change-requests`, {
    method: "POST",
    body: JSON.stringify({
      visitQuestionId: input.visitQuestionId,
      requestedAnswerPayload: input.requestedAnswerPayload,
      requestedAnswerSummary: input.requestedAnswerSummary,
      ...(input.requestNote?.trim() ? { requestNote: input.requestNote.trim() } : {}),
    }),
  })) as GmVisitAnswerChangeRequestResult;
}

export async function fetchGmAnswerChangeRequests(): Promise<GmAnswerChangeRequest[]> {
  const response = (await authedFetch("/markets/gm/visit-sessions/change-requests", {
    cache: "no-store",
  })) as { requests?: GmAnswerChangeRequest[] };
  return response.requests ?? [];
}

export async function requestGmVisitSessionDelete(input: {
  sessionId: string;
  requestNote?: string;
}): Promise<GmVisitSessionDeleteRequestResult> {
  return (await authedFetch(`/markets/gm/visit-sessions/${input.sessionId}/delete-request`, {
    method: "POST",
    body: JSON.stringify({
      ...(input.requestNote?.trim() ? { requestNote: input.requestNote.trim() } : {}),
    }),
  })) as GmVisitSessionDeleteRequestResult;
}

export async function fetchGmVisitSessionDeleteRequests(): Promise<GmVisitSessionDeleteRequest[]> {
  const response = (await authedFetch("/markets/gm/visit-sessions/delete-requests", {
    cache: "no-store",
  })) as { requests?: GmVisitSessionDeleteRequest[] };
  return response.requests ?? [];
}

export async function fetchGmTimeEntryChangeRequests(input: { from?: string; to?: string } = {}): Promise<TimeEntryChangeRequest[]> {
  const params = new URLSearchParams();
  if (input.from) params.set("from", input.from);
  if (input.to) params.set("to", input.to);
  const query = params.toString();
  const response = (await authedFetch(`/day-session/time-change-requests${query ? `?${query}` : ""}`, {
    cache: "no-store",
  })) as { requests?: TimeEntryChangeRequest[] };
  return response.requests ?? [];
}

export async function requestGmTimeEntryChange(input: {
  sessionId: string;
  kind: TimeEntryChangeRequestSourceKind;
  segmentId: string;
  requestedStartTime?: string;
  requestedEndTime?: string;
  requestedStartKm?: number;
  requestedEndKm?: number;
  requestNote?: string;
}): Promise<GmTimeEntryChangeRequestResult> {
  return (await authedFetch("/day-session/time-change-requests", {
    method: "POST",
    body: JSON.stringify({
      sessionId: input.sessionId,
      kind: input.kind,
      segmentId: input.segmentId,
      ...(input.requestedStartTime !== undefined ? { requestedStartTime: input.requestedStartTime } : {}),
      ...(input.requestedEndTime !== undefined ? { requestedEndTime: input.requestedEndTime } : {}),
      ...(input.requestedStartKm !== undefined ? { requestedStartKm: input.requestedStartKm } : {}),
      ...(input.requestedEndKm !== undefined ? { requestedEndKm: input.requestedEndKm } : {}),
      ...(input.requestNote?.trim() ? { requestNote: input.requestNote.trim() } : {}),
    }),
  })) as GmTimeEntryChangeRequestResult;
}

export async function requestGmAdditionalTimeEntry(input: {
  sessionId: string;
  activityType: Exclude<TimeTrackingActivityType, "hotel">;
  requestedStartTime: string;
  requestedEndTime: string;
  comment?: string;
  requestNote?: string;
}): Promise<GmTimeEntryChangeRequestResult> {
  return (await authedFetch("/day-session/time-change-requests/zusatzzeit", {
    method: "POST",
    body: JSON.stringify({
      sessionId: input.sessionId,
      activityType: input.activityType,
      requestedStartTime: input.requestedStartTime,
      requestedEndTime: input.requestedEndTime,
      ...(input.comment?.trim() ? { comment: input.comment.trim() } : {}),
      ...(input.requestNote?.trim() ? { requestNote: input.requestNote.trim() } : {}),
    }),
  })) as GmTimeEntryChangeRequestResult;
}

export async function fetchAdminAnswerChangeRequests(): Promise<AdminAnswerChangeRequest[]> {
  const response = (await authedFetch("/admin/campaigns/answer-change-requests", {
    cache: "no-store",
  })) as { requests?: AdminAnswerChangeRequest[] };
  return response.requests ?? [];
}

export async function fetchAdminVisitSessionDeleteRequests(): Promise<AdminVisitSessionDeleteRequest[]> {
  const response = (await authedFetch("/admin/campaigns/visit-session-delete-requests", {
    cache: "no-store",
  })) as { requests?: AdminVisitSessionDeleteRequest[] };
  return response.requests ?? [];
}

export async function fetchAdminTimeEntryChangeRequests(): Promise<TimeEntryChangeRequest[]> {
  const response = (await authedFetch("/admin/time-change-requests", {
    cache: "no-store",
  })) as { requests?: TimeEntryChangeRequest[] };
  return response.requests ?? [];
}

export async function approveAdminAnswerChangeRequest(
  requestId: string,
  input: { adminNote?: string } = {},
): Promise<{ ok: boolean; request: { id: string; status: "approved" }; answerId?: string }> {
  return (await authedFetch(`/admin/campaigns/answer-change-requests/${requestId}/approve`, {
    method: "PATCH",
    body: JSON.stringify(input),
  })) as { ok: boolean; request: { id: string; status: "approved" }; answerId?: string };
}

export async function rejectAdminAnswerChangeRequest(
  requestId: string,
  input: { adminNote?: string } = {},
): Promise<{ ok: boolean; request: { id: string; status: "rejected"; updatedAt?: string } }> {
  return (await authedFetch(`/admin/campaigns/answer-change-requests/${requestId}/reject`, {
    method: "PATCH",
    body: JSON.stringify(input),
  })) as { ok: boolean; request: { id: string; status: "rejected"; updatedAt?: string } };
}

export async function approveAdminVisitSessionDeleteRequest(
  requestId: string,
  input: { adminNote?: string } = {},
): Promise<{ ok: boolean; request: { id: string; status: "approved" }; sessionId?: string }> {
  return (await authedFetch(`/admin/campaigns/visit-session-delete-requests/${requestId}/approve`, {
    method: "PATCH",
    body: JSON.stringify(input),
  })) as { ok: boolean; request: { id: string; status: "approved" }; sessionId?: string };
}

export async function rejectAdminVisitSessionDeleteRequest(
  requestId: string,
  input: { adminNote?: string } = {},
): Promise<{ ok: boolean; request: { id: string; status: "rejected"; updatedAt?: string } }> {
  return (await authedFetch(`/admin/campaigns/visit-session-delete-requests/${requestId}/reject`, {
    method: "PATCH",
    body: JSON.stringify(input),
  })) as { ok: boolean; request: { id: string; status: "rejected"; updatedAt?: string } };
}

export async function approveAdminTimeEntryChangeRequest(
  requestId: string,
  input: { adminNote?: string } = {},
): Promise<{ ok: boolean; request: TimeEntryChangeRequest | null }> {
  return (await authedFetch(`/admin/time-change-requests/${requestId}/approve`, {
    method: "PATCH",
    body: JSON.stringify(input),
  })) as { ok: boolean; request: TimeEntryChangeRequest | null };
}

export async function rejectAdminTimeEntryChangeRequest(
  requestId: string,
  input: { adminNote?: string } = {},
): Promise<{ ok: boolean; request: TimeEntryChangeRequest | null }> {
  return (await authedFetch(`/admin/time-change-requests/${requestId}/reject`, {
    method: "PATCH",
    body: JSON.stringify(input),
  })) as { ok: boolean; request: TimeEntryChangeRequest | null };
}

export async function fetchActiveGmVisitSession(input: {
  marketId: string;
  campaignIds: string[];
  kuehlerUnitId?: string | null;
}): Promise<GmVisitSessionPayload | { session: null }> {
  const params = new URLSearchParams({
    marketId: input.marketId,
    campaignIds: input.campaignIds.join(","),
  });
  if (input.kuehlerUnitId) params.set("kuehlerUnitId", input.kuehlerUnitId);
  return (await authedFetch(`/markets/gm/visit-sessions/active?${params.toString()}`, { cache: "no-store" })) as GmVisitSessionPayload | { session: null };
}

export async function fetchLatestActiveGmVisitSession(): Promise<GmVisitSessionPayload | { session: null }> {
  return (await authedFetch("/markets/gm/visit-sessions/latest-active", { cache: "no-store" })) as GmVisitSessionPayload | { session: null };
}

export async function createGmVisitSession(input: {
  marketId: string;
  campaignIds: string[];
  kuehlerUnitId?: string | null;
  clientSessionToken?: string;
  startedAt?: string;
}): Promise<GmVisitSessionPayload> {
  return (await authedFetch("/markets/gm/visit-sessions", {
    method: "POST",
    body: JSON.stringify(input),
  })) as GmVisitSessionPayload;
}

export async function cancelGmVisitSession(sessionId: string): Promise<{ ok: boolean; sessionId: string; status: "cancelled" }> {
  return (await authedFetch(`/markets/gm/visit-sessions/${sessionId}`, {
    method: "DELETE",
  })) as { ok: boolean; sessionId: string; status: "cancelled" };
}

export async function updateGmVisitSessionStart(
  sessionId: string,
  input: { startedAt: string },
): Promise<{ ok: boolean; session: { id: string; status: "draft"; startedAt: string; submittedAt: null } }> {
  return (await authedFetch(`/markets/gm/visit-sessions/${sessionId}/start`, {
    method: "PATCH",
    body: JSON.stringify({ startedAt: input.startedAt }),
  })) as { ok: boolean; session: { id: string; status: "draft"; startedAt: string; submittedAt: null } };
}

export async function saveGmVisitAnswer(input: {
  sessionId: string;
  visitQuestionId: string;
  answer?: unknown;
  comment?: string;
}): Promise<{ ok: boolean; result: { answerId: string; answerStatus: string; isValid: boolean; validationError: string | null } }> {
  return (await authedFetch(`/markets/gm/visit-sessions/${input.sessionId}/answers`, {
    method: "PATCH",
    body: JSON.stringify({
      visitQuestionId: input.visitQuestionId,
      answer: input.answer,
      comment: input.comment,
    }),
  })) as { ok: boolean; result: { answerId: string; answerStatus: string; isValid: boolean; validationError: string | null } };
}

export async function submitGmVisitSession(
  sessionId: string,
  input?: { startedAt?: string; submittedAt?: string },
): Promise<{ ok: boolean; sessionId: string; status: "submitted" }> {
  return (await authedFetch(`/markets/gm/visit-sessions/${sessionId}/submit`, {
    method: "POST",
    body: JSON.stringify({
      ...(input?.startedAt ? { startedAt: input.startedAt } : {}),
      ...(input?.submittedAt ? { submittedAt: input.submittedAt } : {}),
    }),
  })) as { ok: boolean; sessionId: string; status: "submitted" };
}

export async function presignGmVisitPhoto(input: {
  sessionId: string;
  visitAnswerId: string;
  extension?: string;
}): Promise<{ upload: { bucket: string; path: string; signedUrl: string; token: string } }> {
  return (await authedFetch(`/markets/gm/visit-sessions/${input.sessionId}/photos/presign`, {
    method: "POST",
    body: JSON.stringify({
      visitAnswerId: input.visitAnswerId,
      extension: input.extension,
    }),
  })) as { upload: { bucket: string; path: string; signedUrl: string; token: string } };
}

export async function commitGmVisitPhotos(input: {
  sessionId: string;
  visitAnswerId: string;
  mode?: "replace" | "append";
  photos: Array<{
    storageBucket: string;
    storagePath: string;
    mimeType?: string;
    byteSize?: number;
    widthPx?: number;
    heightPx?: number;
    sha256?: string;
    photoTagIds?: string[];
  }>;
}): Promise<{ ok: boolean }> {
  const { sessionId, visitAnswerId, photos, mode } = input;
  return (await authedFetch(`/markets/gm/visit-sessions/${sessionId}/photos/commit`, {
    method: "POST",
    body: JSON.stringify({ visitAnswerId, photos, ...(mode ? { mode } : {}) }),
  })) as { ok: boolean };
}

export async function deleteGmVisitPhoto(input: {
  sessionId: string;
  visitAnswerId: string;
  storagePath: string;
}): Promise<{ ok: boolean }> {
  const { sessionId, visitAnswerId, storagePath } = input;
  return (await authedFetch(`/markets/gm/visit-sessions/${sessionId}/photos/delete`, {
    method: "POST",
    body: JSON.stringify({ visitAnswerId, storagePath }),
  })) as { ok: boolean };
}

export async function updateInheritedGmVisitPhotoTags(input: {
  sessionId: string;
  photos: Array<{ photoId: string; photoTagIds: string[] }>;
}): Promise<{ ok: boolean }> {
  return (await authedFetch(`/markets/gm/visit-sessions/${input.sessionId}/inherited-photos/tags`, {
    method: "PATCH",
    body: JSON.stringify({ photos: input.photos }),
  })) as { ok: boolean };
}

export async function deleteInheritedGmVisitPhoto(input: {
  sessionId: string;
  photoId: string;
}): Promise<{ ok: boolean }> {
  return (await authedFetch(`/markets/gm/visit-sessions/${input.sessionId}/inherited-photos/delete`, {
    method: "POST",
    body: JSON.stringify({ photoId: input.photoId }),
  })) as { ok: boolean };
}

export async function importMarkets(input: ImportMarketsInput): Promise<{ markets: MarketRecord[]; summary: ImportSummary }> {
  const data = (await authedFetch("/admin/markets/import", {
    method: "POST",
    body: JSON.stringify(input),
  }, 300000)) as { markets?: BackendMarket[]; summary: ImportSummary };

  const result = {
    markets: (data.markets ?? []).map((market) => mapBackendMarketToMarketRecord(market)),
    summary: data.summary,
  };
  invalidateMarketsDirectoryCache();
  return result;
}

export async function patchAdminZeiterfassungSegment(input: {
  sessionId: string;
  segmentKind: "marktbesuch" | "pause" | "zusatzzeit";
  segmentId: string;
  startTime?: string;
  endTime?: string;
  comment?: string | null;
}): Promise<{ ok: boolean }> {
  return (await authedFetch(`/admin/zeiterfassung/segments/${encodeURIComponent(input.segmentKind)}/${encodeURIComponent(input.segmentId)}`, {
    method: "PATCH",
    body: JSON.stringify({
      sessionId: input.sessionId,
      ...(input.startTime !== undefined ? { startTime: input.startTime } : {}),
      ...(input.endTime !== undefined ? { endTime: input.endTime } : {}),
      ...(input.comment !== undefined ? { comment: input.comment } : {}),
    }),
  })) as { ok: boolean };
}

export async function softDeleteAdminZeiterfassungPause(input: {
  sessionId: string;
  pauseId: string;
}): Promise<{ ok: boolean; pauseId: string }> {
  return (await authedFetch(`/admin/zeiterfassung/pauses/${encodeURIComponent(input.pauseId)}`, {
    method: "DELETE",
    body: JSON.stringify({
      sessionId: input.sessionId,
      confirmation: "SOFT_DELETE_PAUSE",
    }),
  })) as { ok: boolean; pauseId: string };
}

export async function softDeleteAdminZeiterfassungEntry(input: {
  sessionId: string;
  entryId: string;
}): Promise<{ ok: boolean; entryId: string }> {
  return (await authedFetch(`/admin/zeiterfassung/entries/${encodeURIComponent(input.entryId)}`, {
    method: "DELETE",
    body: JSON.stringify({
      sessionId: input.sessionId,
      confirmation: "SOFT_DELETE_TIME_ENTRY",
    }),
  })) as { ok: boolean; entryId: string };
}

export async function patchAdminZeiterfassungDaySession(input: {
  sessionId: string;
  startTime?: string;
  endTime?: string;
  startKm?: number;
  endKm?: number;
}): Promise<{ ok: boolean }> {
  return (await authedFetch(`/admin/zeiterfassung/day-sessions/${encodeURIComponent(input.sessionId)}`, {
    method: "PATCH",
    body: JSON.stringify({
      ...(input.startTime !== undefined ? { startTime: input.startTime } : {}),
      ...(input.endTime !== undefined ? { endTime: input.endTime } : {}),
      ...(input.startKm !== undefined ? { startKm: input.startKm } : {}),
      ...(input.endKm !== undefined ? { endKm: input.endKm } : {}),
    }),
  })) as { ok: boolean };
}

export async function softDeleteAdminZeiterfassungDaySession(input: {
  sessionId: string;
}): Promise<{
  ok: boolean;
  sessionId: string;
  counts: { visits: number; pauses: number; entries: number; changeRequests: number };
}> {
  return (await authedFetch(`/admin/zeiterfassung/day-sessions/${encodeURIComponent(input.sessionId)}`, {
    method: "DELETE",
    body: JSON.stringify({ confirmation: "SOFT_DELETE_DAY" }),
  })) as {
    ok: boolean;
    sessionId: string;
    counts: { visits: number; pauses: number; entries: number; changeRequests: number };
  };
}

export async function normalizeAllMarketRegions(input?: {
  batchSize?: number;
  reportLimit?: number;
}): Promise<NormalizeMarketRegionsResult> {
  return (await authedFetch("/admin/markets/normalize-regions", {
    method: "POST",
    body: JSON.stringify({
      batchSize: input?.batchSize,
      reportLimit: input?.reportLimit,
    }),
  }, 300000)) as NormalizeMarketRegionsResult;
}

export async function createMarket(payload: MarketRecord): Promise<MarketRecord> {
  const data = (await authedFetch("/admin/markets", {
    method: "POST",
    body: JSON.stringify({
      standardMarketNumber: payload.standardMarketNumber,
      cokeMasterNumber: payload.cokeMasterNumber,
      flexNumber: payload.flexNumber,
      name: payload.name,
      dbName: payload.dbName,
      address: payload.address,
      postalCode: payload.postalCode,
      city: payload.city,
      region: payload.region,
      emEh: payload.emEh,
      employee: payload.employee,
      currentGmName: payload.currentGmName,
      visitFrequencyPerYear: payload.visitFrequencyPerYear,
      infoFlag: payload.infoFlag,
      infoNote: payload.infoNote,
      universeMarket: payload.universeMarket,
      marketType: payload.marketType,
      kuehlerStammnr: payload.kuehlerStammnr,
      isActive: payload.isActive,
      importSourceFileName: payload.importSourceFileName,
      importedAt: payload.importedAt,
      plannedToId: payload.plannedToId ?? null,
    }),
  })) as { market: BackendMarket };

  const next = mapBackendMarketToMarketRecord(data.market);
  invalidateMarketsDirectoryCache();
  return next;
}

export async function updateMarket(payload: MarketRecord, expectedUpdatedAt?: string): Promise<MarketRecord> {
  const data = (await authedFetch(`/admin/markets/${payload.id}`, {
    method: "PATCH",
    body: JSON.stringify({
      expectedUpdatedAt,
      standardMarketNumber: payload.standardMarketNumber,
      cokeMasterNumber: payload.cokeMasterNumber,
      flexNumber: payload.flexNumber,
      name: payload.name,
      dbName: payload.dbName,
      address: payload.address,
      postalCode: payload.postalCode,
      city: payload.city,
      region: payload.region,
      emEh: payload.emEh,
      employee: payload.employee,
      currentGmName: payload.currentGmName,
      visitFrequencyPerYear: payload.visitFrequencyPerYear,
      infoFlag: payload.infoFlag,
      infoNote: payload.infoNote,
      universeMarket: payload.universeMarket,
      marketType: payload.marketType,
      kuehlerStammnr: payload.kuehlerStammnr,
      isActive: payload.isActive,
      importSourceFileName: payload.importSourceFileName,
      importedAt: payload.importedAt,
      plannedToId: payload.plannedToId ?? null,
    }),
  })) as { market: BackendMarket };

  const next = mapBackendMarketToMarketRecord(data.market);
  invalidateMarketsDirectoryCache();
  return next;
}

export async function updateMarketUniverseMarket(
  marketId: string,
  universeMarket: boolean,
): Promise<{ id: string; universeMarket: boolean }> {
  const data = (await authedFetch(`/admin/markets/${encodeURIComponent(marketId)}/universe-market`, {
    method: "PATCH",
    body: JSON.stringify({ universeMarket }),
  })) as { market: { id: string; universeMarket: boolean } };

  invalidateMarketsDirectoryCache();
  return data.market;
}

export async function softDeleteMarket(marketId: string): Promise<void> {
  await authedFetch(`/admin/markets/${marketId}/delete`, { method: "PATCH" });
  invalidateMarketsDirectoryCache();
}

export async function hardDeleteMarket(marketId: string): Promise<void> {
  await authedFetch(`/admin/markets/${marketId}/hard-delete`, { method: "DELETE" });
  invalidateMarketsDirectoryCache();
}

const KUEHLER_UNIT_LOOKUP_CHUNK = 5000;

/** Read-only: which market holds the cooler with each equipment number (Equip.-Nr.). */
export async function lookupKuehlerUnitMarkets(internalIds: string[]): Promise<Array<{ internalId: string; marketId: string }>> {
  const units: Array<{ internalId: string; marketId: string }> = [];
  for (let start = 0; start < internalIds.length; start += KUEHLER_UNIT_LOOKUP_CHUNK) {
    const chunk = internalIds.slice(start, start + KUEHLER_UNIT_LOOKUP_CHUNK);
    const data = (await authedFetch("/admin/markets/kuehler-units/lookup", {
      method: "POST",
      body: JSON.stringify({ internalIds: chunk }),
    })) as { units?: Array<{ internalId?: unknown; marketId?: unknown }> };
    for (const unit of data.units ?? []) {
      if (typeof unit.internalId === "string" && typeof unit.marketId === "string") {
        units.push({ internalId: unit.internalId, marketId: unit.marketId });
      }
    }
  }
  return units;
}

export async function fetchMarketKuehlerUnits(marketId: string): Promise<KuehlerUnitRecord[]> {
  const data = (await authedFetch(`/admin/markets/${marketId}/kuehler-units`)) as {
    units?: BackendKuehlerUnit[];
  };
  return (data.units ?? []).map((unit) => mapBackendKuehlerUnitToRecord(unit));
}

export type WriteKuehlerUnitInput = {
  marketId: string;
  name?: string;
  employee?: string;
  kuehlerInternalId?: string | null;
  kuehlerBd?: string | null;
  kuehlerAnzahlKsAmStandort?: number | null;
  kuehlerSerialNumber?: string | null;
  kuehlerTechnicalIdentNo?: string | null;
  kuehlerModel?: string | null;
  importSourceFileName?: string;
  importedAt?: string;
};

export async function createMarketKuehlerUnit(input: WriteKuehlerUnitInput): Promise<KuehlerUnitRecord> {
  const data = (await authedFetch(`/admin/markets/${input.marketId}/kuehler-units`, {
    method: "POST",
    body: JSON.stringify({
      name: input.name ?? "",
      employee: input.employee ?? "",
      kuehlerInternalId: input.kuehlerInternalId ?? undefined,
      kuehlerBd: input.kuehlerBd ?? undefined,
      kuehlerAnzahlKsAmStandort: input.kuehlerAnzahlKsAmStandort ?? undefined,
      kuehlerSerialNumber: input.kuehlerSerialNumber ?? undefined,
      kuehlerTechnicalIdentNo: input.kuehlerTechnicalIdentNo ?? undefined,
      kuehlerModel: input.kuehlerModel ?? undefined,
      importSourceFileName: input.importSourceFileName ?? "",
      importedAt: input.importedAt,
    }),
  })) as { unit: BackendKuehlerUnit };
  return mapBackendKuehlerUnitToRecord(data.unit);
}

export async function updateMarketKuehlerUnit(
  input: WriteKuehlerUnitInput & { unitId: string; isDeleted?: boolean },
): Promise<KuehlerUnitRecord> {
  const data = (await authedFetch(`/admin/markets/${input.marketId}/kuehler-units/${input.unitId}`, {
    method: "PATCH",
    body: JSON.stringify({
      name: input.name,
      employee: input.employee,
      kuehlerInternalId: input.kuehlerInternalId ?? undefined,
      kuehlerBd: input.kuehlerBd ?? undefined,
      kuehlerAnzahlKsAmStandort: input.kuehlerAnzahlKsAmStandort ?? undefined,
      kuehlerSerialNumber: input.kuehlerSerialNumber ?? undefined,
      kuehlerTechnicalIdentNo: input.kuehlerTechnicalIdentNo ?? undefined,
      kuehlerModel: input.kuehlerModel ?? undefined,
      importSourceFileName: input.importSourceFileName,
      importedAt: input.importedAt,
      isDeleted: input.isDeleted,
    }),
  })) as { unit: BackendKuehlerUnit };
  return mapBackendKuehlerUnitToRecord(data.unit);
}

function normalizeQuestion(input: Question): Question {
  return {
    ...input,
    redSurvey: Object.prototype.hasOwnProperty.call(input, "redSurvey") ? (input.redSurvey ?? null) : null,
    singleChoiceAvailability: Object.prototype.hasOwnProperty.call(input, "singleChoiceAvailability")
      ? (input.singleChoiceAvailability ?? null)
      : null,
    singleChoiceAvailabilityType: Object.prototype.hasOwnProperty.call(input, "singleChoiceAvailabilityType")
      ? (input.singleChoiceAvailabilityType ?? null)
      : null,
    rules: input.rules ?? [],
    scoring: input.scoring ?? {},
    config: input.config ?? {},
  };
}

function normalizeModule(input: Module): Module {
  return {
    ...input,
    description: input.description ?? "",
    questions: (input.questions ?? []).map(normalizeQuestion),
    createdAt: input.createdAt ?? new Date().toISOString(),
    usedInCount: input.usedInCount ?? 0,
    revision: typeof input.revision === "number" && Number.isInteger(input.revision) && input.revision > 0
      ? input.revision
      : 1,
  };
}

function normalizeFragebogen(input: Fragebogen): Fragebogen {
  return {
    ...input,
    description: input.description ?? "",
    moduleIds: input.moduleIds ?? [],
    markets: input.markets ?? [],
    scheduleType: input.scheduleType ?? "always",
    sectionKeywords: input.sectionKeywords ? Array.from(new Set(input.sectionKeywords)) : undefined,
    createdAt: input.createdAt ?? new Date().toISOString(),
    status: input.status ?? "inactive",
    spezialfragen: (input.spezialfragen ?? []).map(normalizeQuestion),
    nurEinmalAusfuellbar: input.nurEinmalAusfuellbar ?? false,
  };
}

type FragebogenWritePayload = {
  id?: string;
  name: string;
  description: string;
  moduleIds: string[];
  scheduleType: "always" | "scheduled";
  startDate?: string;
  endDate?: string;
  status: "active" | "scheduled" | "inactive";
  sectionKeywords?: Array<"standard" | "flex" | "billa">;
  nurEinmalAusfuellbar?: boolean;
  spezialfragen?: Question[];
  createdAt?: string;
  updatedAt?: string;
  moduleRemovalConfirmed?: boolean;
};

const fragebogenModuleIdRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function toFragebogenWritePayload(
  fragebogen: Fragebogen & { sectionKeywords?: Array<"standard" | "flex" | "billa"> },
): FragebogenWritePayload {
  const moduleIds = Array.from(new Set(fragebogen.moduleIds ?? []));
  const invalidModuleIds = moduleIds.filter((id) => !fragebogenModuleIdRegex.test(id));
  if (invalidModuleIds.length > 0) {
    throw new Error("Fragebogen konnte nicht gespeichert werden: Mindestens ein Modul ist noch nicht persistiert.");
  }

  return {
    id: fragebogen.id,
    name: fragebogen.name,
    description: fragebogen.description ?? "",
    moduleIds,
    scheduleType: fragebogen.scheduleType ?? "always",
    startDate: fragebogen.startDate,
    endDate: fragebogen.endDate,
    status: fragebogen.status ?? "inactive",
    sectionKeywords: fragebogen.sectionKeywords,
    nurEinmalAusfuellbar: fragebogen.nurEinmalAusfuellbar ?? false,
    spezialfragen: fragebogen.spezialfragen ?? [],
    createdAt: fragebogen.createdAt,
    updatedAt: fragebogen.updatedAt,
    moduleRemovalConfirmed: fragebogen.moduleRemovalConfirmed,
  };
}

function normalizeCampaign(input: BackendCampaign): Campaign {
  const startDate = input.startDate ?? null;
  const endDate = input.endDate ?? null;
  return {
    id: input.id,
    name: input.name,
    section: input.section,
    assignedGmUserId: input.assignedGmUserId ?? null,
    assignedGmName: input.assignedGmName ?? null,
    currentFragebogenId: input.currentFragebogenId ?? null,
    currentFragebogenName: input.currentFragebogenName ?? null,
    status: input.status,
    scheduleType: input.scheduleType,
    startDate,
    endDate,
    marketIds: Array.from(new Set(input.marketIds ?? [])),
    assignments: (input.assignments ?? []).map((assignment) => ({
      id: assignment.id,
      marketId: assignment.marketId,
      gmUserId: assignment.gmUserId ?? null,
      gmName: assignment.gmName ?? null,
      assignmentSlot: assignment.assignmentSlot ?? 1,
      visitTargetCount: assignment.visitTargetCount ?? 1,
      currentVisitsCount: assignment.currentVisitsCount ?? 0,
    })),
    history: (input.history ?? []).map((entry) => ({
      id: entry.id,
      fromFragebogenId: entry.fromFragebogenId ?? null,
      toFragebogenId: entry.toFragebogenId,
      changedAt: entry.changedAt,
    })),
    createdAt: input.createdAt,
    updatedAt: input.updatedAt,
  };
}

export type FragebogenScope = "main" | "kuehler" | "mhd" | "durcharbeit";

export async function fetchPhotoTags(): Promise<BackendPhotoTag[]> {
  const data = (await authedFetch("/admin/photo-tags")) as { tags?: BackendPhotoTag[] };
  return data.tags ?? [];
}

export async function fetchMarketChains(): Promise<string[]> {
  const data = (await authedFetch("/admin/markets/chains")) as { chains?: string[] };
  if (!Array.isArray(data.chains)) return [];
  return Array.from(
    new Set(
      data.chains
        .filter((entry): entry is string => typeof entry === "string")
        .map((entry) => entry.trim())
        .filter((entry) => entry.length > 0),
    ),
  );
}

export async function createPhotoTag(label: string): Promise<BackendPhotoTag> {
  const data = (await authedFetch("/admin/photo-tags", {
    method: "POST",
    body: JSON.stringify({ label }),
  })) as { tag: BackendPhotoTag };
  return data.tag;
}

export async function updatePhotoTag(tagId: string, patch: { label?: string; deleted?: boolean }): Promise<BackendPhotoTag> {
  const data = (await authedFetch(`/admin/photo-tags/${tagId}`, {
    method: "PATCH",
    body: JSON.stringify(patch),
  })) as { tag: BackendPhotoTag };
  return data.tag;
}

export async function fetchModules(scope: FragebogenScope): Promise<Module[]> {
  const data = (await authedFetch(`/admin/modules/${scope}`)) as { modules?: Module[] };
  return (data.modules ?? []).map(normalizeModule);
}

export async function createModule(scope: FragebogenScope, module: Module & { sectionKeywords?: Array<"standard" | "flex" | "billa"> }): Promise<Module> {
  return withQuestionEditDecisions(async (questionEditDecisions) => {
    const data = (await authedFetch(`/admin/modules/${scope}`, {
      method: "POST",
      body: JSON.stringify(questionEditDecisions ? { ...module, questionEditDecisions } : module),
    })) as { module: Module };
    return normalizeModule(data.module);
  });
}

type ModuleSaveStatusResponse = {
  status: "pending" | "completed" | "failed";
  resultRevision?: number | null;
  module?: Module;
  code?: string;
  error?: string;
};

const moduleSaveInFlight = new Map<string, { payload: string; promise: Promise<Module> }>();

function waitForModuleSavePoll(delayMs: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, delayMs));
}

async function recoverModuleSave(
  scope: FragebogenScope,
  moduleId: string,
  mutationToken: string,
): Promise<Module> {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    if (attempt > 0) await waitForModuleSavePoll(750 + attempt * 250);
    let status: ModuleSaveStatusResponse;
    try {
      status = (await authedFetch(
        `/admin/modules/${scope}/${moduleId}/save-status/${mutationToken}`,
        {},
        5000,
      )) as ModuleSaveStatusResponse;
    } catch (error) {
      const transient = error instanceof BackendTimeoutError
        || (error instanceof BackendApiError && (error.status === 404 || error.status >= 500));
      if (transient && attempt < 7) continue;
      throw error;
    }
    if (status.status === "completed" && status.module) return normalizeModule(status.module);
    if (status.status === "failed") {
      throw new BackendApiError(
        status.error ?? "Modul konnte nicht gespeichert werden.",
        409,
        status.code ?? "module_save_failed",
        status,
      );
    }
  }
  throw new Error("Der Speichervorgang läuft noch. Bitte nicht erneut speichern und das Modul in Kürze neu laden.");
}

const SAVED_MODULE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function performModuleUpdate(
  scope: FragebogenScope,
  module: Module & { sectionKeywords?: Array<"standard" | "flex" | "billa"> },
): Promise<Module> {
  // A module that is still being created has a temporary ID; the server would refuse it as
  // "Ungültige Modul-ID." before it could ask about edited questions.
  if (!SAVED_MODULE_ID.test(module.id)) {
    throw new Error("Dieses Modul ist noch nicht fertig angelegt. Bitte die Seite neu laden und das Modul erneut öffnen.");
  }
  if (typeof module.revision !== "number" || !Number.isInteger(module.revision) || module.revision < 1) {
    throw new Error("Das Modul muss vor dem Speichern neu geladen werden.");
  }
  return withQuestionEditDecisions(async (questionEditDecisions) => {
    // Every attempt is a new save request, so it gets its own token.
    const mutationToken = crypto.randomUUID();
    try {
      const data = (await authedFetch(`/admin/modules/${scope}/${module.id}`, {
        method: "PATCH",
        body: JSON.stringify({ ...module, mutationToken, ...(questionEditDecisions ? { questionEditDecisions } : {}) }),
      })) as { module?: Module; status?: "pending" };
      if (data.module) return normalizeModule(data.module);
      return recoverModuleSave(scope, module.id, mutationToken);
    } catch (error) {
      if (!(error instanceof BackendTimeoutError)) throw error;
      return recoverModuleSave(scope, module.id, mutationToken);
    }
  });
}

export function updateModuleBackend(
  scope: FragebogenScope,
  module: Module & { sectionKeywords?: Array<"standard" | "flex" | "billa"> },
): Promise<Module> {
  const key = `${scope}:${module.id}`;
  const payload = JSON.stringify(module);
  const existing = moduleSaveInFlight.get(key);
  if (existing) {
    if (existing.payload === payload) return existing.promise;
    return Promise.reject(new Error("Dieses Modul wird bereits gespeichert. Bitte kurz warten."));
  }
  const promise = performModuleUpdate(scope, module).finally(() => {
    if (moduleSaveInFlight.get(key)?.promise === promise) moduleSaveInFlight.delete(key);
  });
  moduleSaveInFlight.set(key, { payload, promise });
  return promise;
}

export async function deleteModuleBackend(scope: FragebogenScope, moduleId: string): Promise<void> {
  await authedFetch(`/admin/modules/${scope}/${moduleId}/delete`, { method: "PATCH" });
}

export async function setModuleCatalogInactive(scope: FragebogenScope, moduleId: string, inactive: boolean): Promise<{ id: string; catalogInactive: boolean }> {
  const data = (await authedFetch(`/admin/modules/${scope}/${moduleId}/catalog-state`, {
    method: "PATCH",
    body: JSON.stringify({ inactive }),
  })) as { module: { id: string; catalogInactive: boolean } };
  return data.module;
}

export async function duplicateModuleBackend(
  sourceScope: FragebogenScope,
  moduleId: string,
  targetScope: FragebogenScope,
  sectionKeywords?: Array<"standard" | "flex" | "billa">,
): Promise<Module> {
  const data = (await authedFetch(`/admin/modules/${sourceScope}/${moduleId}/duplicate`, {
    method: "POST",
    body: JSON.stringify({ targetScope, sectionKeywords }),
  })) as { module: Module };
  return normalizeModule(data.module);
}

export async function fetchFragebogen(scope: FragebogenScope): Promise<Fragebogen[]> {
  const data = (await authedFetch(`/admin/fragebogen/${scope}`)) as { fragebogen?: Fragebogen[] };
  return (data.fragebogen ?? []).map(normalizeFragebogen);
}

export async function fetchFragebogenCampaignUsage(scope: FragebogenScope): Promise<import("@/lib/fragebogen-campaign-usage").QuestionnaireCampaignUsage[]> {
  const data = (await authedFetch(`/admin/fragebogen/${scope}/campaign-usage`, { cache: "no-store" })) as { campaigns: import("@/lib/fragebogen-campaign-usage").QuestionnaireCampaignUsage[] };
  if (!Array.isArray(data.campaigns)) throw new Error("Kampagnenverwendung konnte nicht geladen werden.");
  return data.campaigns;
}

export async function fetchSpezialfragenLibrary(scope: FragebogenScope = "main"): Promise<Question[]> {
  const data = (await authedFetch(`/admin/spezialfragen?scope=${encodeURIComponent(scope)}`)) as { spezialfragen?: Question[] };
  return (data.spezialfragen ?? []).map(normalizeQuestion);
}

export async function createFragebogen(
  scope: FragebogenScope,
  fragebogen: Fragebogen & { sectionKeywords?: Array<"standard" | "flex" | "billa"> },
): Promise<Fragebogen> {
  const payload = toFragebogenWritePayload(fragebogen);
  return withQuestionEditDecisions(async (questionEditDecisions) => {
    const data = (await authedFetch(`/admin/fragebogen/${scope}`, {
      method: "POST",
      body: JSON.stringify(questionEditDecisions ? { ...payload, questionEditDecisions } : payload),
    })) as { fragebogen: Fragebogen };
    return normalizeFragebogen(data.fragebogen);
  });
}

export async function updateFragebogenBackend(
  scope: FragebogenScope,
  fragebogen: Fragebogen & { sectionKeywords?: Array<"standard" | "flex" | "billa"> },
): Promise<Fragebogen> {
  const payload = toFragebogenWritePayload(fragebogen);
  const data = await withQuestionEditDecisions((questionEditDecisions) => authedFetch(`/admin/fragebogen/${scope}/${fragebogen.id}`, {
    method: "PATCH",
    body: JSON.stringify(questionEditDecisions ? { ...payload, questionEditDecisions } : payload),
  }));
  const persisted = data && typeof data === "object" && "fragebogen" in data
    ? (data as { fragebogen?: Fragebogen }).fragebogen
    : undefined;

  // A successful PATCH has already committed the submitted state. Keep the
  // editor usable if an intermediary returns an empty/non-JSON success body.
  return normalizeFragebogen(persisted ?? fragebogen);
}

export async function deleteFragebogenBackend(scope: FragebogenScope, fragebogenId: string): Promise<void> {
  await authedFetch(`/admin/fragebogen/${scope}/${fragebogenId}/delete`, { method: "PATCH" });
}

export async function duplicateFragebogenBackend(
  sourceScope: FragebogenScope,
  fragebogenId: string,
  targetScope: FragebogenScope,
  options?: {
    sectionKeywords?: Array<"standard" | "flex" | "billa">;
    duplicateModulesToTargetSection?: boolean;
  },
): Promise<Fragebogen> {
  const data = (await authedFetch(`/admin/fragebogen/${sourceScope}/${fragebogenId}/duplicate`, {
    method: "POST",
    body: JSON.stringify({
      targetScope,
      sectionKeywords: options?.sectionKeywords,
      duplicateModulesToTargetSection: options?.duplicateModulesToTargetSection,
    }),
  })) as { fragebogen: Fragebogen };
  return normalizeFragebogen(data.fragebogen);
}

export async function duplicateFragebogenToDurcharbeitBackend(
  sourceScope: FragebogenScope,
  fragebogenId: string,
): Promise<{ fragebogen: Fragebogen; modules: Module[] }> {
  const data = (await authedFetch(`/admin/fragebogen/${sourceScope}/${fragebogenId}/duplicate`, {
    method: "POST",
    body: JSON.stringify({ targetScope: "durcharbeit" }),
  })) as { fragebogen: Fragebogen; modules?: Module[] };

  return {
    fragebogen: normalizeFragebogen(data.fragebogen),
    modules: (data.modules ?? []).map(normalizeModule),
  };
}

export async function fetchCampaigns(): Promise<Campaign[]> {
  const data = (await authedFetch("/admin/campaigns")) as { campaigns?: BackendCampaign[] };
  return (data.campaigns ?? []).map(normalizeCampaign);
}

export async function fetchCampaignAssignedMarkets(campaignIds: string[], includeSubmittedHistory = false): Promise<MarketRecord[]> {
  const uniqueCampaignIds = Array.from(new Set(campaignIds.map((entry) => entry.trim()).filter(Boolean)));
  if (uniqueCampaignIds.length === 0) return [];
  const params = new URLSearchParams({ campaignIds: uniqueCampaignIds.join(",") });
  if (includeSubmittedHistory) params.set("includeSubmittedHistory", "true");
  const data = (await authedFetch(`/admin/campaigns/assigned-markets?${params.toString()}`)) as { markets?: BackendMarket[] };
  return (data.markets ?? []).map((market) => mapBackendMarketToMarketRecord(market));
}

const PHOTO_ARCHIVE_HEADERS = {"X-Photo-Archive-Version":"2"};

export async function fetchAdminPhotos(input: AdminPhotoArchiveFilters = {}): Promise<AdminPhotoArchiveResponse> {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(input)) {
    if (value == null) continue;
    const serialized = String(value).trim();
    if (!serialized) continue;
    params.set(key, serialized);
  }
  const query = params.toString();
  return (await authedFetch(`/admin/photos${query ? `?${query}` : ""}`, {headers:PHOTO_ARCHIVE_HEADERS}, 30000)) as AdminPhotoArchiveResponse;
}

export async function fetchAdminPhotoFacets(): Promise<AdminPhotoArchiveFacets> {
  const data = (await authedFetch("/admin/photos/facets", {headers:PHOTO_ARCHIVE_HEADERS}, 30000)) as {
    facets?: AdminPhotoArchiveFacets;
  };
  return data.facets ?? { campaigns: [], gms: [], tags: [], regions: [], chains: [] };
}

export async function fetchAdminPhotoSignedUrls(
  photoIds: string[],
  variant: AdminPhotoSignedUrlVariant,
): Promise<AdminPhotoSignedUrl[]> {
  const uniquePhotoIds = Array.from(new Set(photoIds.map((entry) => entry.trim()).filter(Boolean))).slice(0, 40);
  if (uniquePhotoIds.length === 0) return [];
  const data = (await authedFetch("/admin/photos/signed-urls", {
    method: "POST",
    headers:PHOTO_ARCHIVE_HEADERS,
    body: JSON.stringify({ photoIds: uniquePhotoIds, variant }),
  }, 30000)) as {
    urls?: AdminPhotoSignedUrl[];
  };
  return data.urls ?? [];
}

function photoExportFilename(response: Response): string {
  const disposition = response.headers.get("content-disposition") ?? "";
  const encodedMatch = disposition.match(/filename\*=UTF-8''([^;]+)/i);
  if (encodedMatch?.[1]) {
    try {
      return decodeURIComponent(encodedMatch[1].trim());
    } catch {
      // Fall through to the plain filename and deterministic fallback.
    }
  }
  const plainMatch = disposition.match(/filename="?([^";]+)"?/i);
  return plainMatch?.[1]?.trim() || `CokeSpark_Fotoexport_${new Date().toISOString().slice(0, 10)}.zip`;
}

async function fetchAdminPhotoExportResponse(filters: AdminPhotoArchiveFilters): Promise<Response> {
  const firstToken = getAccessToken();
  if (!firstToken) {
    handleAuthExpired("missing-access-token");
    throw new Error("Nicht eingeloggt. Bitte erneut anmelden.");
  }
  const { page: _page, pageSize: _pageSize, ...exportFilters } = filters;
  const request = (accessToken: string) => fetch(`${BACKEND_URL}/admin/photos/export`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...PHOTO_ARCHIVE_HEADERS,
      Authorization: `Bearer ${accessToken}`,
      ...getKundePageKeyHeader(),
    },
    body: JSON.stringify({ filters: exportFilters }),
  });

  let response = await request(firstToken);
  if (response.status === 401) {
    const refreshed = await refreshAuthSession();
    if (refreshed) response = await request(refreshed.session.accessToken);
  }
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    const code = typeof data?.code === "string" ? data.code : null;
    if (isAuthFailureStatus(response.status, code)) {
      handleAuthExpired(`api-auth-failed:${response.status}`);
    }
    throw new BackendApiError(
      typeof data?.error === "string" ? data.error : "Fotoarchiv-Export konnte nicht erstellt werden.",
      response.status,
      code,
      data,
    );
  }
  return response;
}

export async function downloadAdminPhotoArchiveZip(
  filters: AdminPhotoArchiveFilters,
): Promise<{ downloaded: boolean; filename: string | null }> {
  type SaveFileHandle = {
    createWritable: () => Promise<WritableStream<Uint8Array>>;
  };
  type SaveFilePickerWindow = Window & {
    showSaveFilePicker?: (options: {
      suggestedName: string;
      types: Array<{ description: string; accept: Record<string, string[]> }>;
    }) => Promise<SaveFileHandle>;
  };

  const suggestedName = `CokeSpark_Fotoexport_${new Date().toISOString().slice(0, 10)}.zip`;
  const isKunde = readAuthSession()?.user.role === "kunde";
  const picker = isKunde ? undefined : (window as SaveFilePickerWindow).showSaveFilePicker;
  let fileHandle: SaveFileHandle | null = null;
  if (typeof picker === "function") {
    try {
      fileHandle = await picker({
        suggestedName,
        types: [{ description: "ZIP-Archiv", accept: { "application/zip": [".zip"] } }],
      });
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") {
        return { downloaded: false, filename: null };
      }
      // Browsers may expose the picker even when the selected filesystem is
      // read-only. Falling back to a regular browser download is more reliable.
      fileHandle = null;
    }
  }

  let response = await fetchAdminPhotoExportResponse(filters);
  const filename = photoExportFilename(response);
  if (fileHandle && response.body) {
    try {
      const writable = await fileHandle.createWritable();
      await response.body.pipeTo(writable);
      return { downloaded: true, filename };
    } catch {
      // The response may already be partially consumed. Request it again and
      // let the browser save the ZIP through its normal download mechanism.
      response = await fetchAdminPhotoExportResponse(filters);
    }
  }

  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
  return { downloaded: true, filename };
}

export async function fetchAdminPhotoDetail(photoId: string): Promise<AdminPhotoArchiveItem> {
  const data = (await authedFetch(`/admin/photos/${encodeURIComponent(photoId)}`, {headers:PHOTO_ARCHIVE_HEADERS}, 30000)) as {
    photo?: AdminPhotoArchiveItem;
  };
  if (!data.photo) {
    throw new BackendApiError("Foto konnte nicht geladen werden.", 500, "photo_detail_missing", data);
  }
  return data.photo;
}

export async function updateAdminPhotoTags(photoId: string, photoTagIds: string[], expectedRevision?: number): Promise<AdminPhotoArchiveItem["tags"]> {
  const data = (await authedFetch(`/admin/photos/${encodeURIComponent(photoId)}/tags`, {
    method: "PATCH",
    headers:PHOTO_ARCHIVE_HEADERS,
    body: JSON.stringify({ photoTagIds: Array.from(new Set(photoTagIds)), expectedRevision }),
  })) as { tags?: AdminPhotoArchiveItem["tags"] };
  return data.tags ?? [];
}

export async function fetchCampaignMarketVisitStatuses(
  campaignIds: string[],
  dateRange?: { dateFrom?: string; dateTo?: string },
): Promise<CampaignMarketVisitStatusBatch[]> {
  const uniqueCampaignIds = Array.from(new Set(campaignIds.map((entry) => entry.trim()).filter(Boolean)));
  if (uniqueCampaignIds.length === 0) return [];
  const params = new URLSearchParams({ campaignIds: uniqueCampaignIds.join(",") });
  if (dateRange?.dateFrom) params.set("dateFrom", dateRange.dateFrom);
  if (dateRange?.dateTo) params.set("dateTo", dateRange.dateTo);
  const data = (await authedFetch(`/admin/campaigns/market-visit-status?${params.toString()}`)) as {
    campaigns?: CampaignMarketVisitStatusBatch[];
  };
  return data.campaigns ?? [];
}

export async function fetchCampaignMarketVisitExportIndex(
  campaignIds: string[],
  dateRange?: { dateFrom?: string; dateTo?: string },
): Promise<CampaignMarketVisitExportIndexItem[]> {
  const uniqueCampaignIds = Array.from(new Set(campaignIds.map((entry) => entry.trim()).filter(Boolean)));
  if (uniqueCampaignIds.length === 0) return [];
  const params = new URLSearchParams({ campaignIds: uniqueCampaignIds.join(",") });
  if (dateRange?.dateFrom) params.set("dateFrom", dateRange.dateFrom);
  if (dateRange?.dateTo) params.set("dateTo", dateRange.dateTo);
  const data = (await authedFetch(`/admin/campaigns/market-visit-export-index?${params.toString()}`, {}, 60000)) as {
    visits?: CampaignMarketVisitExportIndexItem[];
  };
  return data.visits ?? [];
}

export async function fetchCampaignMarketVisitExportDetails(input: {
  campaignId: string;
  visits: Array<{ marketId: string; sessionId: string }>;
}): Promise<CampaignMarketVisitSummary[]> {
  if (input.visits.length === 0) return [];
  const data = (await authedFetch(
    `/admin/campaigns/${encodeURIComponent(input.campaignId)}/market-visits/export-details`,
    {
      method: "POST",
      body: JSON.stringify({ visits: input.visits }),
    },
    60000,
  )) as {
    markets?: BackendCampaignMarketVisitSummary[];
  };
  return data.markets ?? [];
}

export async function fetchCampaignMarketVisitSummaries(
  campaignId: string,
  options?: { timeoutMs?: number },
): Promise<CampaignMarketVisitSummary[]> {
  const data = (await authedFetch(
    `/admin/campaigns/${campaignId}/market-visits`,
    {},
    options?.timeoutMs ?? 30000,
  )) as {
    markets?: BackendCampaignMarketVisitSummary[];
  };
  return data.markets ?? [];
}

export async function fetchCampaignMarketVisitDetail(
  input: { campaignId: string; marketId: string; sessionId?: string | null; includePhotoSignedUrls?: boolean },
  options?: { timeoutMs?: number },
): Promise<CampaignMarketVisitSummary> {
  const params = new URLSearchParams();
  if (input.sessionId) params.set("sessionId", input.sessionId);
  if (input.includePhotoSignedUrls === false) params.set("includePhotoSignedUrls", "false");
  const query = params.toString() ? `?${params.toString()}` : "";
  const data = (await authedFetch(
    `/admin/campaigns/${encodeURIComponent(input.campaignId)}/markets/${encodeURIComponent(input.marketId)}/visit-detail${query}`,
    {},
    options?.timeoutMs ?? 30000,
  )) as {
    market?: BackendCampaignMarketVisitSummary;
  };
  if (!data.market) {
    throw new BackendApiError("Besuchsdetails konnten nicht geladen werden.", 500, "visit_detail_missing", data);
  }
  return data.market;
}

export async function deleteAdminCampaignVisitPhoto(input: {
  sessionId: string;
  photoId: string;
}): Promise<{ ok: boolean }> {
  return (await authedFetch(
    `/admin/campaigns/visit-sessions/${encodeURIComponent(input.sessionId)}/photos/${encodeURIComponent(input.photoId)}`,
    { method: "DELETE" },
    30000,
  )) as { ok: boolean };
}

export async function patchCampaignVisitAnswer(input: {
  sessionId: string;
  visitQuestionId: string;
  answer: unknown;
  comment?: string;
}): Promise<{ ok: boolean; result: CampaignVisitAnswerPatchResult }> {
  const data = (await authedFetch(`/admin/campaigns/visit-sessions/${encodeURIComponent(input.sessionId)}/answers`, {
    method: "PATCH",
    body: JSON.stringify({
      visitQuestionId: input.visitQuestionId,
      answer: input.answer,
      ...(input.comment !== undefined ? { comment: input.comment } : {}),
    }),
  })) as { ok: boolean; result: CampaignVisitAnswerPatchResult };
  return data;
}

export async function createCampaign(input: CreateCampaignInput): Promise<Campaign> {
  const data = (await authedFetch("/admin/campaigns", {
    method: "POST",
    body: JSON.stringify(input),
  })) as { campaign: BackendCampaign };
  return normalizeCampaign(data.campaign);
}

export async function updateCampaign(campaignId: string, patch: UpdateCampaignInput): Promise<Campaign> {
  const data = (await authedFetch(`/admin/campaigns/${campaignId}`, {
    method: "PATCH",
    body: JSON.stringify(patch),
  })) as { campaign: BackendCampaign };
  return normalizeCampaign(data.campaign);
}

export async function extendCampaignEndDate(campaign: Pick<Campaign, "id" | "endDate" | "updatedAt">, endDate: string): Promise<Pick<Campaign, "id" | "endDate" | "status" | "updatedAt">> {
  const data = (await authedFetch(`/admin/campaigns/${campaign.id}/extend`, {
    method: "PATCH",
    body: JSON.stringify({ endDate, expectedEndDate: campaign.endDate, expectedUpdatedAt: campaign.updatedAt }),
  })) as { campaign: Pick<Campaign, "id" | "endDate" | "status" | "updatedAt"> };
  return data.campaign;
}

export async function deleteCampaign(campaignId: string): Promise<void> {
  await authedFetch(`/admin/campaigns/${campaignId}/delete`, { method: "PATCH" });
}

export async function hardDeleteCampaign(campaignId: string, confirmationText: string): Promise<void> {
  await authedFetch(`/admin/campaigns/${campaignId}/hard-delete`, {
    method: "DELETE",
    body: JSON.stringify({ confirmationText }),
  });
}

export async function assignCampaignMarkets(campaignId: string, marketIds: string[]): Promise<Campaign> {
  const data = (await authedFetch(`/admin/campaigns/${campaignId}/markets`, {
    method: "POST",
    body: JSON.stringify({ marketIds }),
  })) as { campaign: BackendCampaign };
  return normalizeCampaign(data.campaign);
}

export async function assignCampaignMarketAssignments(
  campaignId: string,
  assignments: CampaignMarketAssignmentInput[],
  additionId?: string,
): Promise<Campaign> {
  const data = (await authedFetch(`/admin/campaigns/${campaignId}/markets`, {
    method: "POST",
    body: JSON.stringify({ assignments, ...(additionId ? { additionId } : {}) }),
  })) as { campaign: BackendCampaign };
  return normalizeCampaign(data.campaign);
}

export async function migrateCampaignMarkets(
  campaignId: string,
  moves: Array<{ marketId: string; fromCampaignId: string; gmUserId?: string | null; reason?: string }>,
): Promise<Campaign> {
  const data = (await authedFetch(`/admin/campaigns/${campaignId}/markets/migrate`, {
    method: "POST",
    body: JSON.stringify({ moves }),
  })) as { campaign: BackendCampaign };
  return normalizeCampaign(data.campaign);
}

export async function reassignCampaignGms(
  campaignId: string,
  reassignments: Array<{ fromGmUserId: string; toGmUserId: string }>,
): Promise<Campaign> {
  const data = (await authedFetch(`/admin/campaigns/${campaignId}/gm-reassignments`, {
    method: "PATCH",
    body: JSON.stringify({ reassignments }),
  })) as { campaign: BackendCampaign };
  return normalizeCampaign(data.campaign);
}

export async function reassignCampaignVisit(
  campaignId: string,
  assignmentId: string,
  input: { toGmUserId: string; expectedGmUserId: string | null; expectedVisitTargetCount: number; visitNumber: number },
): Promise<Campaign> {
  const data = (await authedFetch(
    `/admin/campaigns/${encodeURIComponent(campaignId)}/assignment-visits/${encodeURIComponent(assignmentId)}`,
    { method: "PATCH", body: JSON.stringify(input) },
  )) as { campaign: BackendCampaign };
  return normalizeCampaign(data.campaign);
}

export async function fetchCampaignVisitProgress(campaignId: string): Promise<{
  completedByAssignmentId: Record<string, number>;
  startedByAssignmentId: Record<string, number>;
}> {
  const data = (await authedFetch(`/admin/campaigns/${encodeURIComponent(campaignId)}/assignment-visits`)) as {
    completedByAssignmentId?: Record<string, number>;
    startedByAssignmentId?: Record<string, number>;
  };
  return {
    completedByAssignmentId: data.completedByAssignmentId ?? {},
    startedByAssignmentId: data.startedByAssignmentId ?? {},
  };
}

export async function setFlexCampaignAudience(
  campaignId: string,
  gmUserId: string | null,
): Promise<Campaign> {
  const data = (await authedFetch(`/admin/campaigns/${campaignId}/flex-audience`, {
    method: "PATCH",
    body: JSON.stringify({ gmUserId }),
  })) as { campaign: BackendCampaign };
  return normalizeCampaign(data.campaign);
}

export async function removeCampaignMarket(campaignId: string, marketId: string, additionId?: string): Promise<Campaign> {
  const data = (await authedFetch(`/admin/campaigns/${campaignId}/markets/${marketId}/delete`, {
    method: "PATCH",
    ...(additionId ? { body: JSON.stringify({ additionId }) } : {}),
  })) as { campaign: BackendCampaign };
  return normalizeCampaign(data.campaign);
}

export async function switchCampaignFragebogen(campaignId: string, toFragebogenId: string): Promise<Campaign> {
  const data = (await authedFetch(`/admin/campaigns/${campaignId}/fragebogen/switch`, {
    method: "POST",
    body: JSON.stringify({ toFragebogenId }),
  })) as { campaign: BackendCampaign };
  return normalizeCampaign(data.campaign);
}

export async function fetchAdminIppRows(): Promise<{
  rows: AdminIppListRow[];
  filters: {
    regions: string[];
    gms: string[];
    chains: string[];
    redMonats: string[];
  };
}> {
  const data = (await authedFetch("/admin/ipp")) as {
    rows?: BackendIppListRow[];
    filters?: {
      regions?: string[];
      gms?: string[];
      chains?: string[];
      redMonats?: string[];
    };
  };
  return {
    rows: (data.rows ?? []).map((row) => ({
      ...row,
      marketIpp: Number(row.marketIpp ?? 0),
    })),
    filters: {
      regions: data.filters?.regions ?? [],
      gms: data.filters?.gms ?? [],
      chains: data.filters?.chains ?? [],
      redMonats: data.filters?.redMonats ?? [],
    },
  };
}

export async function fetchAdminIppDetail(marketId: string, periodStart: string): Promise<AdminIppDetailRecord> {
  const params = new URLSearchParams({ periodStart });
  const data = (await authedFetch(`/admin/ipp/${marketId}/detail?${params.toString()}`)) as {
    record: BackendIppDetailRecord;
  };
  return {
    ...data.record,
    marketIpp: Number(data.record.marketIpp ?? 0),
  };
}

function normalizeAdminIppAdjustmentEvent(event: AdminIppAdjustmentEvent): AdminIppAdjustmentEvent {
  return {
    ...event,
    revisionNumber: Number(event.revisionNumber),
    correctedIpp: event.correctedIpp == null ? null : Number(event.correctedIpp),
    baseCalculatedIpp: Number(event.baseCalculatedIpp ?? 0),
    baseSampleCount: Number(event.baseSampleCount ?? 0),
  };
}

function normalizeAdminIppGmPeriodRow(row: AdminIppGmPeriodRow): AdminIppGmPeriodRow {
  return {
    ...row,
    calculatedIpp: Number(row.calculatedIpp ?? 0),
    effectiveIpp: Number(row.effectiveIpp ?? 0),
    difference: Number(row.difference ?? 0),
    marketSampleCount: Number(row.marketSampleCount ?? 0),
    zeroOrUnscoredMarketCount: Number(row.zeroOrUnscoredMarketCount ?? 0),
    sourceSubmissionCount: Number(row.sourceSubmissionCount ?? 0),
    adjustment: row.adjustment ? normalizeAdminIppAdjustmentEvent(row.adjustment) : null,
  };
}

export async function fetchAdminIppGmPeriods(periodStart?: string): Promise<{
  periods: AdminIppPeriodOption[];
  selectedPeriod: AdminIppPeriodOption;
  rows: AdminIppGmPeriodRow[];
  canEdit: boolean;
}> {
  const params = new URLSearchParams();
  if (periodStart) params.set("periodStart", periodStart);
  const data = (await authedFetch(`/admin/ipp/gm-periods${params.size ? `?${params.toString()}` : ""}`)) as {
    periods: AdminIppPeriodOption[];
    selectedPeriod: AdminIppPeriodOption;
    rows: AdminIppGmPeriodRow[];
    canEdit: boolean;
  };
  return { ...data, rows: (data.rows ?? []).map(normalizeAdminIppGmPeriodRow) };
}

export async function fetchAdminIppAdjustmentHistory(gmUserId: string, redPeriodId: string): Promise<AdminIppAdjustmentEvent[]> {
  const params = new URLSearchParams({ redPeriodId });
  const data = (await authedFetch(`/admin/ipp/gm-periods/${gmUserId}/history?${params.toString()}`)) as {
    events?: AdminIppAdjustmentEvent[];
  };
  return (data.events ?? []).map(normalizeAdminIppAdjustmentEvent);
}

export async function saveAdminIppAdjustment(input: {
  gmUserId: string;
  requestId: string;
  redPeriodId: string;
  correctedIpp: number;
  reason: string;
  expectedBaseFingerprint: string;
  expectedLatestRevisionNumber: number | null;
}): Promise<AdminIppGmPeriodRow> {
  const { gmUserId, ...body } = input;
  const data = (await authedFetch(`/admin/ipp/gm-periods/${gmUserId}/adjustments`, {
    method: "POST",
    body: JSON.stringify(body),
  })) as { row: AdminIppGmPeriodRow };
  return normalizeAdminIppGmPeriodRow(data.row);
}

export async function clearAdminIppAdjustment(input: {
  gmUserId: string;
  requestId: string;
  redPeriodId: string;
  reason: string;
  expectedBaseFingerprint: string;
  expectedLatestRevisionNumber: number;
}): Promise<AdminIppGmPeriodRow> {
  const { gmUserId, ...body } = input;
  const data = (await authedFetch(`/admin/ipp/gm-periods/${gmUserId}/adjustments/clear`, {
    method: "POST",
    body: JSON.stringify(body),
  })) as { row: AdminIppGmPeriodRow };
  return normalizeAdminIppGmPeriodRow(data.row);
}

export async function fetchCurrentRedMonth(): Promise<RedMonthCurrentPayload> {
  const data = (await authedFetch("/red-month/current", { cache: "no-store" })) as {
    current: BackendRedMonthPeriod;
    config: BackendRedMonthConfig;
  };
  return {
    current: mapBackendRedMonthPeriod(data.current),
    config: mapBackendRedMonthConfig(data.config),
  };
}

export async function fetchRedMonthCalendar(input?: { from?: string; to?: string }): Promise<RedMonthPeriod[]> {
  const params = new URLSearchParams();
  if (input?.from) params.set("from", input.from);
  if (input?.to) params.set("to", input.to);
  const query = params.toString();
  const data = (await authedFetch(`/red-month/calendar${query ? `?${query}` : ""}`)) as {
    periods?: BackendRedMonthPeriod[];
  };
  return (data.periods ?? []).map(mapBackendRedMonthPeriod);
}

export async function fetchRedMonthYears(): Promise<{ years: RedMonthYear[]; current: RedMonthPeriod | null }> {
  const data = (await authedFetch("/admin/red-month/years")) as {
    years?: BackendRedMonthYear[];
    current?: BackendRedMonthPeriod;
  };
  return {
    years: (data.years ?? []).map(mapBackendRedMonthYear),
    current: data.current ? mapBackendRedMonthPeriod(data.current) : null,
  };
}

export async function previewRedMonthYear(input: {
  redYear: number;
  anchorStart: string;
  cycleWeeks: number[];
  periodCount: number;
  timezone?: string;
  yearId?: string;
}): Promise<{ periods: RedMonthPeriod[]; overlap: string | null }> {
  const data = (await authedFetch("/admin/red-month/years/preview", {
    method: "POST",
    body: JSON.stringify(input),
  })) as {
    periods?: BackendRedMonthPeriod[];
    overlap?: unknown;
  };
  return {
    periods: (data.periods ?? []).map(mapBackendRedMonthPeriod),
    overlap: typeof data.overlap === "string" && data.overlap.trim() ? data.overlap : null,
  };
}

export async function createRedMonthYear(input: {
  redYear: number;
  anchorStart: string;
  cycleWeeks: number[];
  periodCount: number;
  timezone?: string;
  status?: "draft" | "active" | "locked";
}): Promise<{ year: RedMonthYear; periods: RedMonthPeriod[] }> {
  const data = (await authedFetch("/admin/red-month/years", {
    method: "POST",
    body: JSON.stringify(input),
  })) as {
    year: BackendRedMonthYear;
    periods?: BackendRedMonthPeriod[];
  };
  return {
    year: mapBackendRedMonthYear(data.year),
    periods: (data.periods ?? []).map(mapBackendRedMonthPeriod),
  };
}

export async function updateRedMonthYear(id: string, input: {
  anchorStart: string;
  cycleWeeks: number[];
  periodCount: number;
  timezone?: string;
}): Promise<{ year: RedMonthYear; periods: RedMonthPeriod[] }> {
  const data = (await authedFetch(`/admin/red-month/years/${id}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  })) as {
    year: BackendRedMonthYear;
    periods?: BackendRedMonthPeriod[];
  };
  return {
    year: mapBackendRedMonthYear(data.year),
    periods: (data.periods ?? []).map(mapBackendRedMonthPeriod),
  };
}

export async function activateRedMonthYear(id: string): Promise<RedMonthYear> {
  const data = (await authedFetch(`/admin/red-month/years/${id}/activate`, {
    method: "POST",
  })) as {
    year: BackendRedMonthYear;
  };
  return mapBackendRedMonthYear(data.year);
}

export async function updateRedMonthConfig(input: {
  anchorStart: string;
  cycleWeeks: number[];
  timezone?: string;
}): Promise<RedMonthCurrentPayload> {
  const data = (await authedFetch("/admin/red-month/config", {
    method: "PATCH",
    body: JSON.stringify(input),
  })) as {
    current: BackendRedMonthPeriod;
    config: BackendRedMonthConfig;
  };
  return {
    current: mapBackendRedMonthPeriod(data.current),
    config: mapBackendRedMonthConfig(data.config),
  };
}

export async function startTimeTrackingDraft(input: {
  activityType: TimeTrackingActivityType;
  startAt: string;
  endAt?: string;
  marketId?: string | null;
  clientEntryToken?: string;
}): Promise<{ entry: TimeTrackingEntry }> {
  return (await authedFetch("/time-tracking/entries/draft/start", {
    method: "POST",
    body: JSON.stringify({
      activityType: input.activityType,
      startAt: input.startAt,
      endAt: input.endAt,
      marketId: input.marketId ?? null,
      clientEntryToken: input.clientEntryToken,
    }),
  })) as { entry: TimeTrackingEntry };
}

export async function endTimeTrackingDraft(entryId: string, input: {
  endAt: string;
}): Promise<{ entry: TimeTrackingEntry }> {
  return (await authedFetch(`/time-tracking/entries/${entryId}/draft/end`, {
    method: "PATCH",
    body: JSON.stringify({
      endAt: input.endAt,
    }),
  })) as { entry: TimeTrackingEntry };
}

export async function commentTimeTrackingDraft(entryId: string, input: {
  comment?: string | null;
}): Promise<{ entry: TimeTrackingEntry }> {
  return (await authedFetch(`/time-tracking/entries/${entryId}/draft/comment`, {
    method: "PATCH",
    body: JSON.stringify({
      comment: input.comment ?? null,
    }),
  })) as { entry: TimeTrackingEntry };
}

export async function presignTimeTrackingDoctorConfirmation(input: {
  entryId: string;
  extension?: string;
  mimeType?: string;
  fileName?: string;
}): Promise<{ upload: { bucket: string; path: string; signedUrl: string; token: string } }> {
  return (await authedFetch(`/time-tracking/entries/${input.entryId}/doctor-confirmation/presign`, {
    method: "POST",
    body: JSON.stringify({
      extension: input.extension,
      mimeType: input.mimeType,
      fileName: input.fileName,
    }),
  })) as { upload: { bucket: string; path: string; signedUrl: string; token: string } };
}

export async function commitTimeTrackingDoctorConfirmation(input: {
  entryId: string;
  storageBucket: string;
  storagePath: string;
  fileName?: string;
  mimeType?: string;
  byteSize?: number;
}): Promise<{ entry: TimeTrackingEntry }> {
  return (await authedFetch(`/time-tracking/entries/${input.entryId}/doctor-confirmation/commit`, {
    method: "POST",
    body: JSON.stringify({
      storageBucket: input.storageBucket,
      storagePath: input.storagePath,
      fileName: input.fileName,
      mimeType: input.mimeType,
      byteSize: input.byteSize,
    }),
  })) as { entry: TimeTrackingEntry };
}

export async function uploadTimeTrackingDoctorConfirmation(entryId: string, file: File): Promise<{ entry: TimeTrackingEntry }> {
  const extension = (file.name.split(".").pop() ?? "jpg").toLowerCase();
  const presign = await presignTimeTrackingDoctorConfirmation({
    entryId,
    extension,
    mimeType: file.type || undefined,
    fileName: file.name,
  });
  const uploadResponse = await fetch(presign.upload.signedUrl, {
    method: "PUT",
    headers: {
      "content-type": file.type || "application/octet-stream",
    },
    body: file,
  });
  if (!uploadResponse.ok) {
    throw new Error("Arztbestätigung konnte nicht hochgeladen werden.");
  }
  return commitTimeTrackingDoctorConfirmation({
    entryId,
    storageBucket: presign.upload.bucket,
    storagePath: presign.upload.path,
    fileName: file.name,
    mimeType: file.type || undefined,
    byteSize: file.size,
  });
}

export async function fetchTimeTrackingDoctorConfirmation(entryId: string): Promise<{
  doctorConfirmation: {
    signedUrl: string;
    expiresAt: string;
    fileName: string | null;
    mimeType: string | null;
  };
}> {
  return (await authedFetch(`/time-tracking/entries/${entryId}/doctor-confirmation`)) as {
    doctorConfirmation: {
      signedUrl: string;
      expiresAt: string;
      fileName: string | null;
      mimeType: string | null;
    };
  };
}

export async function submitTimeTrackingEntry(entryId: string): Promise<{ entry: TimeTrackingEntry }> {
  return (await authedFetch(`/time-tracking/entries/${entryId}/submit`, {
    method: "POST",
    body: JSON.stringify({}),
  })) as { entry: TimeTrackingEntry };
}

export async function cancelTimeTrackingEntry(entryId: string): Promise<{ entry: TimeTrackingEntry }> {
  return (await authedFetch(`/time-tracking/entries/${entryId}/cancel`, {
    method: "PATCH",
    body: JSON.stringify({}),
  })) as { entry: TimeTrackingEntry };
}

export async function fetchActiveTimeTrackingDrafts(input?: { gmUserId?: string }): Promise<{
  entries: TimeTrackingEntry[];
  offlineContract?: {
    idempotentTokenField: string;
    retryGuidance: string;
  };
}> {
  const params = new URLSearchParams();
  if (input?.gmUserId) params.set("gmUserId", input.gmUserId);
  const query = params.toString();
  return (await authedFetch(`/time-tracking/entries/draft/active${query ? `?${query}` : ""}`)) as {
    entries: TimeTrackingEntry[];
    offlineContract?: {
      idempotentTokenField: string;
      retryGuidance: string;
    };
  };
}

export async function fetchCurrentDaySession(): Promise<DaySessionCurrentPayload> {
  return (await authedFetch("/day-session/current")) as DaySessionCurrentPayload;
}

export async function fetchGmDashboardCritical(): Promise<GmDashboardCriticalPayload> {
  return (await authedFetch("/gm/dashboard/critical", { cache: "no-store" })) as GmDashboardCriticalPayload;
}

function kurtiRequestOwner() {
  const owner = getAuthPrincipalKey(readAuthSession());
  return { isCurrent: () => !!owner && owner === getAuthPrincipalKey(readAuthSession()) };
}

function displayKurtiReply(payload: unknown) {
 const data=payload as {people?:KurtiPerson[]};return kurtiDisplayPayload(payload,data.people??[]);
}
export async function fetchKurtiPeople(workspace:"gm"|"sm",audience:"worker"|"admin"):Promise<{people:KurtiPerson[]}> {
 const base=audience==="admin"?(workspace==="sm"?"/admin/sm-kurti":"/admin/kurti"):`/${workspace}/kurti`;
 return await authedFetch(`${base}/people`,{cache:"no-store"},30000,kurtiRequestOwner()) as {people:KurtiPerson[]};
}
export async function fetchGmKurtiMessages(workspace: "gm" | "sm" = "gm"): Promise<GmKurtiMessagesPayload> {
  return displayKurtiReply(await authedFetch(`/${workspace}/kurti/messages`, { cache: "no-store" }, 30000, kurtiRequestOwner())) as GmKurtiMessagesPayload;
}

// Allow the server's five-minute budget plus a short buffer for its response.
const KURTI_CHAT_TIMEOUT_MS = 310_000;

export async function sendGmKurtiMessage(message: string, workspace: "gm" | "sm" = "gm"): Promise<GmKurtiReplyPayload> {
  return displayKurtiReply(await authedFetch(`/${workspace}/kurti/messages`, {
    method: "POST",
    body: JSON.stringify({ message }),
  }, KURTI_CHAT_TIMEOUT_MS, kurtiRequestOwner())) as GmKurtiReplyPayload;
}

export async function fetchAdminKurtiMessages(workspace: "gm" | "sm" = "gm"): Promise<AdminKurtiMessagesPayload> {
  return displayKurtiReply(await authedFetch(workspace === "sm" ? "/admin/sm-kurti/messages" : "/admin/kurti/messages", { cache: "no-store" }, 30000, kurtiRequestOwner())) as AdminKurtiMessagesPayload;
}

export async function fetchAdminKurtiWindowLayout(): Promise<AdminKurtiWindowLayoutPayload> {
  return (await authedFetch("/admin/kurti/layout", { cache: "no-store" })) as AdminKurtiWindowLayoutPayload;
}

export async function saveAdminKurtiWindowLayout(
  layout: AdminKurtiWindowLayoutInput,
): Promise<AdminKurtiWindowLayoutPayload> {
  return (await authedFetch("/admin/kurti/layout", {
    method: "PUT",
    body: JSON.stringify(layout),
  })) as AdminKurtiWindowLayoutPayload;
}

export async function sendAdminKurtiMessage(message: string, workspace: "gm" | "sm" = "gm"): Promise<AdminKurtiReplyPayload> {
  return displayKurtiReply(await authedFetch(workspace === "sm" ? "/admin/sm-kurti/messages" : "/admin/kurti/messages", {
    method: "POST",
    body: JSON.stringify({ message }),
  }, KURTI_CHAT_TIMEOUT_MS, kurtiRequestOwner())) as AdminKurtiReplyPayload;
}

export async function fetchTodaySubmissions(): Promise<TodaySubmissionsPayload> {
  return (await authedFetch("/day-session/today-submissions", { cache: "no-store" })) as TodaySubmissionsPayload;
}

export async function fetchGmZeiterfassung(input?: {
  from?: string;
  to?: string;
  includeLive?: boolean;
  timezone?: string;
}): Promise<GmZeiterfassungPayload> {
  const params = new URLSearchParams();
  if (input?.from) params.set("from", input.from);
  if (input?.to) params.set("to", input.to);
  if (typeof input?.includeLive === "boolean") params.set("includeLive", input.includeLive ? "true" : "false");
  if (input?.timezone) params.set("timezone", input.timezone);
  const query = params.toString();
  return (await authedFetch(`/day-session/zeiterfassung${query ? `?${query}` : ""}`)) as GmZeiterfassungPayload;
}

export async function fetchAdminZeiterfassungDays(input?: {
  from?: string;
  to?: string;
  gmUserIds?: string[];
  region?: string;
  search?: string;
  includeLive?: boolean;
  timezone?: string;
}): Promise<{
  sessions: AdminZeiterfassungSession[];
  meta: {
    from: string;
    to: string;
    includeLive: boolean;
    timezone: string;
    totalSessions: number;
  };
}> {
  const params = new URLSearchParams();
  if (input?.from) params.set("from", input.from);
  if (input?.to) params.set("to", input.to);
  if (input?.gmUserIds && input.gmUserIds.length > 0) params.set("gmUserIds", input.gmUserIds.join(","));
  if (input?.region) params.set("region", input.region);
  if (input?.search) params.set("search", input.search);
  if (typeof input?.includeLive === "boolean") params.set("includeLive", input.includeLive ? "true" : "false");
  if (input?.timezone) params.set("timezone", input.timezone);
  const query = params.toString();
  return (await authedFetch(`/admin/zeiterfassung/days${query ? `?${query}` : ""}`)) as {
    sessions: AdminZeiterfassungSession[];
    meta: {
      from: string;
      to: string;
      includeLive: boolean;
      timezone: string;
      totalSessions: number;
    };
  };
}

export async function fetchAdminZeiterfassungGmAggregates(input?: {
  from?: string;
  to?: string;
  gmUserIds?: string[];
  region?: string;
  search?: string;
  includeLive?: boolean;
  timezone?: string;
}): Promise<{
  rows: AdminZeiterfassungAggregateRow[];
  meta: {
    from: string;
    to: string;
    includeLive: boolean;
    timezone: string;
    totalGms: number;
  };
}> {
  const params = new URLSearchParams();
  if (input?.from) params.set("from", input.from);
  if (input?.to) params.set("to", input.to);
  if (input?.gmUserIds && input.gmUserIds.length > 0) params.set("gmUserIds", input.gmUserIds.join(","));
  if (input?.region) params.set("region", input.region);
  if (input?.search) params.set("search", input.search);
  if (typeof input?.includeLive === "boolean") params.set("includeLive", input.includeLive ? "true" : "false");
  if (input?.timezone) params.set("timezone", input.timezone);
  const query = params.toString();
  return (await authedFetch(`/admin/zeiterfassung/gm-aggregates${query ? `?${query}` : ""}`)) as {
    rows: AdminZeiterfassungAggregateRow[];
    meta: {
      from: string;
      to: string;
      includeLive: boolean;
      timezone: string;
      totalGms: number;
    };
  };
}

export async function fetchAdminDiaetenExport(input: {
  from: string;
  to: string;
  timezone?: string;
}): Promise<AdminDiaetenExportPayload> {
  const params = new URLSearchParams({ from: input.from, to: input.to });
  if (input.timezone) params.set("timezone", input.timezone);
  return (await authedFetch(`/admin/zeiterfassung/diaeten-export?${params.toString()}`, {
    cache: "no-store",
  })) as AdminDiaetenExportPayload;
}

export async function fetchAdminZeitenaufstellungExport(input: {
  from: string;
  to: string;
  timezone?: string;
}): Promise<AdminZeitenaufstellungExportPayload> {
  const params = new URLSearchParams({ from: input.from, to: input.to });
  if (input.timezone) params.set("timezone", input.timezone);
  return (await authedFetch(`/admin/zeiterfassung/zeitenaufstellung-export?${params.toString()}`, {
    cache: "no-store",
  }, 60000)) as AdminZeitenaufstellungExportPayload;
}

const daySessionStartsInFlight = new Map<string, Promise<{ session: DaySession }>>();

export async function startDaySession(input?: { timezone?: string; startedAt?: string }): Promise<{ session: DaySession }> {
  const key = JSON.stringify([getAuthPrincipalKey(readAuthSession()), input?.timezone ?? null, input?.startedAt ?? null]);
  const pending = daySessionStartsInFlight.get(key);
  if (pending) return pending;
  const guard = createSmRequestOwnerGuard();
  const request = (authedFetch("/day-session/start", {
    method: "POST",
    body: JSON.stringify({ timezone: input?.timezone, startedAt: input?.startedAt }),
  }, 30_000, guard) as Promise<{ session: DaySession }>).finally(() => {
    guard.dispose();
    if (daySessionStartsInFlight.get(key) === request) daySessionStartsInFlight.delete(key);
  });
  daySessionStartsInFlight.set(key, request);
  return request;
}

export async function startDayPause(): Promise<{ pause: DayPause }> {
  return (await authedFetch("/day-session/pause/start", {
    method: "POST",
    body: JSON.stringify({}),
  })) as { pause: DayPause };
}

export async function endDayPause(): Promise<{ pause: DayPause }> {
  return (await authedFetch("/day-session/pause/end", {
    method: "POST",
    body: JSON.stringify({}),
  })) as { pause: DayPause };
}

export async function createManualDayPause(input: { startAt: string; endAt: string }): Promise<{ pause: DayPause }> {
  return (await authedFetch("/day-session/pause/manual", {
    method: "POST",
    body: JSON.stringify(input),
  })) as { pause: DayPause };
}

export async function setDaySessionStartKm(km: number): Promise<{ session: DaySession }> {
  return (await authedFetch("/day-session/start-km", {
    method: "PATCH",
    body: JSON.stringify({ km }),
  })) as { session: DaySession };
}

export async function deferDaySessionStartKm(): Promise<{ session: DaySession }> {
  return (await authedFetch("/day-session/start-km/defer", {
    method: "PATCH",
    body: JSON.stringify({}),
  })) as { session: DaySession };
}

export async function endDaySession(input?: { endAt?: string; endTime?: string }): Promise<{ session: DaySession }> {
  const payload: { endAt?: string; endTime?: string } = {};
  if (input?.endAt !== undefined) payload.endAt = input.endAt;
  if (input?.endTime !== undefined) payload.endTime = input.endTime;
  return (await authedFetch("/day-session/end", {
    method: "PATCH",
    body: JSON.stringify(payload),
  })) as { session: DaySession };
}

export async function reopenEndedDaySession(): Promise<{ session: DaySession }> {
  return (await authedFetch("/day-session/end/reopen", {
    method: "PATCH",
    body: JSON.stringify({}),
  })) as { session: DaySession };
}

export async function setDaySessionEndKm(km: number): Promise<{ session: DaySession }> {
  return (await authedFetch("/day-session/end-km", {
    method: "PATCH",
    body: JSON.stringify({ km }),
  })) as { session: DaySession };
}

export async function deferDaySessionEndKm(): Promise<{ session: DaySession }> {
  return (await authedFetch("/day-session/end-km/defer", {
    method: "PATCH",
    body: JSON.stringify({}),
  })) as { session: DaySession };
}

export async function submitDaySession(input?: {
  comment?: string;
  reviewEdits?: DaySessionReviewEdit[];
}): Promise<{ session: DaySession }> {
  return (await authedFetch("/day-session/submit", {
    method: "POST",
    body: JSON.stringify({
      comment: input?.comment,
      reviewEdits: input?.reviewEdits,
    }),
  })) as { session: DaySession };
}

export async function patchDaySessionReviewEdits(input: {
  sessionId: string;
  edits: DaySessionReviewEdit[];
}): Promise<{ ok: true }> {
  return (await authedFetch("/day-session/review-edits", {
    method: "PATCH",
    body: JSON.stringify(input),
  })) as { ok: true };
}

export async function cancelDaySession(): Promise<{ session: DaySession }> {
  return (await authedFetch("/day-session/cancel", {
    method: "PATCH",
    body: JSON.stringify({}),
  })) as { session: DaySession };
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function smCatalogQuery(scope?: SmQuestionnaireCatalogScope): string {
  return scope ? `?scope=${scope}` : "";
}

type SmQuestionnaireWorkspace = {
  modules: SmModule[];
  questionnaires: SmQuestionnaire[];
};

const smQuestionnaireWorkspaceInFlight = new Map<string, Promise<SmQuestionnaireWorkspace>>();

export async function fetchSmQuestionnaireWorkspace(scope?: SmQuestionnaireCatalogScope): Promise<SmQuestionnaireWorkspace> {
  const key = scope ?? "all";
  const current = smQuestionnaireWorkspaceInFlight.get(key);
  if (current) return current;
  const request = authedFetch(`/admin/sm-questionnaires/workspace${smCatalogQuery(scope)}`, { cache: "no-store" }) as Promise<SmQuestionnaireWorkspace>;
  smQuestionnaireWorkspaceInFlight.set(key, request);
  try {
    return await request;
  } finally {
    if (smQuestionnaireWorkspaceInFlight.get(key) === request) smQuestionnaireWorkspaceInFlight.delete(key);
  }
}

export async function fetchSmDashboard(input: SmDashboardQuery): Promise<SmDashboardPayload> {
  const params = new URLSearchParams({ from: input.from, to: input.to });
  if (input.region) params.set("region", input.region);
  if (input.chain) params.set("chain", input.chain);
  if (input.smUserId) params.set("smUserId", input.smUserId);
  if (input.marketId) params.set("marketId", input.marketId);
  if (input.SMDurcharbeitCatalogScope) params.set("SMDurcharbeitCatalogScope", input.SMDurcharbeitCatalogScope);
  return (await authedFetch(`/admin/sm-dashboard?${params.toString()}`, { cache: "no-store" })) as SmDashboardPayload;
}

export async function saveSmQuestionnaireModule(module: SmModule, scope: SmQuestionnaireCatalogScope = "standard"): Promise<SmModule> {
  const persisted = UUID_PATTERN.test(module.id);
  const response = await authedFetch((persisted ? `/admin/sm-questionnaires/modules/${module.id}` : "/admin/sm-questionnaires/modules") + smCatalogQuery(scope), {
    method: persisted ? "PATCH" : "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(module),
  }) as { module: SmModule };
  SMDurcharbeitOptionCache.clear();
  return response.module;
}

export async function deleteSmQuestionnaireModule(id: string, scope: SmQuestionnaireCatalogScope = "standard"): Promise<void> {
  await authedFetch(`/admin/sm-questionnaires/modules/${id}/delete${smCatalogQuery(scope)}`, { method: "PATCH" });
  SMDurcharbeitOptionCache.clear();
}

export async function saveSmQuestionnaire(questionnaire: SmQuestionnaire, scope: SmQuestionnaireCatalogScope = "standard"): Promise<SmQuestionnaire> {
  const persisted = UUID_PATTERN.test(questionnaire.id);
  const response = await authedFetch((persisted ? `/admin/sm-questionnaires/questionnaires/${questionnaire.id}` : "/admin/sm-questionnaires/questionnaires") + smCatalogQuery(scope), {
    method: persisted ? "PATCH" : "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(questionnaire),
  }) as { questionnaire: SmQuestionnaire };
  SMDurcharbeitOptionCache.clear();
  return response.questionnaire;
}

export async function deleteSmQuestionnaire(id: string, scope: SmQuestionnaireCatalogScope = "standard"): Promise<void> {
  await authedFetch(`/admin/sm-questionnaires/questionnaires/${id}/delete${smCatalogQuery(scope)}`, { method: "PATCH" });
  SMDurcharbeitOptionCache.clear();
}

export async function fetchMileageContext(input: { sessionId: string; from: string; to: string }): Promise<import("@/types/gmMileage").MileageContext> {
  return await authedFetch(`/admin/zeiterfassung/mileage/context?${new URLSearchParams(input)}`) as import("@/types/gmMileage").MileageContext;
}
export async function previewMileageCorrection(input: import("@/types/gmMileage").MileageCorrection): Promise<import("@/types/gmMileage").MileagePreview> {
  return await authedFetch("/admin/zeiterfassung/mileage/preview", { method: "POST", body: JSON.stringify(input) }) as import("@/types/gmMileage").MileagePreview;
}
export async function applyMileageCorrection(input: import("@/types/gmMileage").MileageCorrection): Promise<{ ok: boolean; count: number }> {
  return await authedFetch("/admin/zeiterfassung/mileage/apply", { method: "POST", body: JSON.stringify(input) }) as { ok: boolean; count: number };
}
export async function saveDayVehicleChange(input: { segments: import("@/types/gmMileage").MileageSegment[]; beforeWork: boolean }): Promise<{ session: DaySession }> {
  return await authedFetch("/day-session/vehicle-change", { method: "POST", body: JSON.stringify(input) }) as { session: DaySession };
}

export type SmKurtiExport = {
 id:string; dataset:"markets"|"planning"|"targets"|"visits"|"times"|"answers";title:string;
 filters:{from:string|null;to:string|null;smUserId:string|null;marketId:string|null;scope:"standard"|"SMDurcharbeit"|null;
 search:string|null;region:string|null;chain:string|null;campaignId:string|null;month:string|null};
};
export async function fetchSmKurtiExport(spec:SmKurtiExport):Promise<{title:string;filters:SmKurtiExport["filters"];generatedAt:string;rows:Record<string,unknown>[]}>
 {return await authedFetch("/admin/sm-kurti/export",{method:"POST",body:JSON.stringify(spec)},120000,kurtiRequestOwner()) as {title:string;filters:SmKurtiExport["filters"];generatedAt:string;rows:Record<string,unknown>[]};}
/** GM briefings retain the initiating account through authentication refreshes and retries. */
export async function requestGmBriefings<T>(path: string, body?: unknown, method = "GET"): Promise<T> {
  const owner = getAuthPrincipalKey(readAuthSession());
  return authedFetch(path, { method, cache: "no-store", ...(body === undefined ? {} : { body: JSON.stringify(body) }) }, 30_000, { isCurrent: () => !!owner && owner === getAuthPrincipalKey(readAuthSession()) });
}
export async function uploadGmBriefingPdf(file: File, operationId: string, replace?: { id: string; revision: number }, channel: "weekly" | "action" = "weekly"): Promise<import('@/types/gmBriefings').BriefingDraft> {
  const owner = getAuthPrincipalKey(readAuthSession());
  const base = channel === "action" ? "/admin/gm-action-briefings" : "/admin/gm-briefings";
  return authedFetch(replace ? `${base}/${replace.id}/pdf` : `${base}/upload`, { method: replace ? 'PATCH' : 'POST', cache: 'no-store', body: file,
    headers: { 'Content-Type': 'application/pdf', 'x-pdf-filename': encodeURIComponent(file.name), 'x-operation-id': operationId, ...(replace ? { 'x-draft-revision': String(replace.revision) } : {}) } }, 600_000, { isCurrent: () => !!owner && owner === getAuthPrincipalKey(readAuthSession()) });
}

function timeEntryPhotoOwner() {
  const owner = getAuthPrincipalKey(readAuthSession());
  return { isCurrent: () => !!owner && owner === getAuthPrincipalKey(readAuthSession()) };
}
export async function fetchTimeEntryPhotoTags(): Promise<{tags: import("@/types/timeEntryPhotos").TimeEntryPhotoTag[]}> {
  return await authedFetch("/time-tracking/photo-tags", {cache:"no-store"}, 30_000, timeEntryPhotoOwner()) as {tags: import("@/types/timeEntryPhotos").TimeEntryPhotoTag[]};
}
export async function fetchTimeTrackingPhotos(entryId: string): Promise<import("@/types/timeEntryPhotos").TimeEntryPhotoCollection> {
  return await authedFetch(`/time-tracking/entries/${encodeURIComponent(entryId)}/photos`, {cache:"no-store"}, 30_000, timeEntryPhotoOwner()) as import("@/types/timeEntryPhotos").TimeEntryPhotoCollection;
}
export async function fetchTimeTrackingEntry(entryId: string): Promise<{ entry: TimeTrackingEntry }> {
  return await authedFetch(`/time-tracking/entries/${encodeURIComponent(entryId)}`, {cache:"no-store"}, 30_000, timeEntryPhotoOwner()) as {entry: TimeTrackingEntry};
}
export async function uploadTimeTrackingPhoto(entryId: string, id: string, file: File): Promise<import("@/types/timeEntryPhotos").TimeEntryPhotoCollection> {
  return await authedFetch(`/time-tracking/entries/${encodeURIComponent(entryId)}/photos`, {method:"POST",body:file,headers:{"Content-Type":file.type || "image/jpeg","x-operation-id":id,"x-photo-filename":encodeURIComponent(file.name)}}, 120_000, timeEntryPhotoOwner()) as import("@/types/timeEntryPhotos").TimeEntryPhotoCollection;
}
export async function setTimeTrackingPhotoTags(entryId: string, photoId: string, expectedRevision: number, tagIds: string[]): Promise<import("@/types/timeEntryPhotos").TimeEntryPhotoCollection> {
  return await authedFetch(`/time-tracking/entries/${encodeURIComponent(entryId)}/photos/${encodeURIComponent(photoId)}`, {method:"PATCH",body:JSON.stringify({expectedRevision,tagIds})},30_000,timeEntryPhotoOwner()) as import("@/types/timeEntryPhotos").TimeEntryPhotoCollection;
}
export async function removeTimeTrackingPhoto(entryId: string, photoId: string, expectedRevision: number): Promise<import("@/types/timeEntryPhotos").TimeEntryPhotoCollection> {
  return await authedFetch(`/time-tracking/entries/${encodeURIComponent(entryId)}/photos/${encodeURIComponent(photoId)}`, {method:"DELETE",body:JSON.stringify({expectedRevision})},30_000,timeEntryPhotoOwner()) as import("@/types/timeEntryPhotos").TimeEntryPhotoCollection;
}

// Management-only links. Original GM market endpoints and IDs remain unchanged.
export async function fetchMarketManagementLinks() {
  return (await authedFetch("/admin/markets/consolidations", {
    cache: "no-store",
  })) as {
    enabled: boolean;
    canManage: boolean;
    links: import("@/lib/markets/marketManagementLinks").MarketManagementLink[];
  };
}
export async function previewMarketManagementLink(marketIds: [string, string]) {
  const data = (await authedFetch("/admin/markets/consolidations/preview", {
    method: "POST",
    body: JSON.stringify({ marketIds }),
  })) as Omit<
    import("@/lib/markets/marketManagementLinks").MarketLinkPreview,
    "universe" | "cooler"
  > & { universe: BackendMarket; cooler: BackendMarket };
  return {
    ...data,
    universe: mapBackendMarketToMarketRecord(data.universe),
    cooler: mapBackendMarketToMarketRecord(data.cooler),
  };
}
export async function commitMarketManagementLink(input: {
  marketIds: [string, string];
  fingerprint: string;
  operationId: string;
  displayNameSource: "universum" | "kuehler";
  confirmSameLocation: true;
}) {
  return (await authedFetch("/admin/markets/consolidations/commit", {
    method: "POST",
    body: JSON.stringify(input),
  })) as {
    link: import("@/lib/markets/marketManagementLinks").MarketManagementLink;
    alreadyLinked: boolean;
  };
}
export async function endMarketManagementLink(id: string, revision: number) {
  return await authedFetch(`/admin/markets/consolidations/${id}/end`, {
    method: "POST",
    body: JSON.stringify({ revision }),
  });
}
export async function fetchMarketManagementHistory(
  marketId: string,
  cursor?: { beforeAt: string; beforeId: string },
  linkId?: string,
) {
  const q = new URLSearchParams({
    marketId,
    ...cursor,
    ...(linkId ? { linkId } : {}),
  });
  return (await authedFetch(`/admin/markets/consolidations/history?${q}`, {
    cache: "no-store",
  })) as import("@/lib/markets/marketManagementLinks").MarketHistoryPage;
}
