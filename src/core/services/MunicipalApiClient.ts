/**
 * Centralized Authenticated API Client for the Dewas Municipal Waste Intelligence Pilot.
 *
 * Architecture Note (Stage 4B):
 * - All Stage 3A–3E and Public Transparency UI components communicate exclusively with
 *   server-side `/api/municipal/*` and `/api/public/transparency` endpoints via this client.
 * - Attaches Firebase ID Bearer tokens for authenticated requests without trusting any
 *   client-selected persona or role overrides.
 * - Never falls back silently to browser localStorage or client-side service singletons.
 */

import { User as FirebaseUser } from 'firebase/auth';
import { auth } from '../../lib/firebase/config';
import {
  RegisteredDataset,
  MunicipalDataCategory,
  DataClassification,
  MunicipalVerificationStatus,
  DatasetImportAudit,
  IngestionPreview,
  MunicipalityProfile,
  WardMasterRecord,
  MunicipalUserProfile,
  WardAssignmentRecord,
  WorkerAssignmentRecord,
  MunicipalAdminAuditEntry,
  MunicipalRole,
  AssignableStaffRole,
  MunicipalPermissionKey,
  WorkspaceType,
  MunicipalZone,
  CollectionArea,
  MunicipalDesignation,
  WardEscalationPathway,
} from '../types/municipal';
import {
  CollectionActivityRecord,
  DailyCollectionOutcome,
  WorkerFieldObservation,
  WorkerObservationType,
  ObservationVerificationStatus,
  CorrectiveActionRecord,
  CorrectiveActionStatus,
  WardMonitoringDashboardPayload,
  MunicipalOverviewDashboardPayload,
  PeriodicMunicipalReport,
} from '../types/workspaces';
import {
  FieldInspectionRecord,
  FieldInspectionCategory,
  OperationalWasteCategory,
  FieldCollectionStatus,
  FieldSegregationStatus,
  InspectionSeverity,
  InspectionReviewStatus,
  SupportingEvidence,
} from '../types/operations';
import {
  MunicipalIssueReport,
  PublicIssueTrackingView,
  MunicipalIssueAuditEntry,
  CivicIssueCategory,
  CivicIssueStatus,
  CivicIssuePriority,
  ReportingEntityType,
  CitizenFeedbackStatus,
  CivicIssueContactInfo,
  CivicIssueEvidence,
} from '../types/issues';
import {
  MunicipalIntelligenceBundle,
  IntelligenceDataMode,
  IntelligenceFilterOptions,
  DataQualityCoverageIntelligence,
  DecisionSupportIntelligence,
  PublicTransparencyDashboardData,
} from '../types/intelligence';
import type { InspectionFilterOptions } from '../../modules/municipal/operations/WardOperationsService';
import type { CivicIssueFilters, CivicIssueMetrics } from '../../modules/municipal/issues/CivicIssuesService';
import {
  EstablishmentRecord,
  EstablishmentMainCategory,
  EstablishmentRegistrationStatus,
  EstablishmentOperatingStatus,
  WasteHandoverRecord,
  EstablishmentInspectionRecord,
  EstablishmentDashboardPayload,
  EstablishmentWasteStreamProfile,
  ESTABLISHMENT_CATEGORIES,
  SPECIALIZED_STREAM_REGISTRY,
  OnSiteProcessingRecord,
  ExtendedBwgResponsibilityRecord,
  PlasticRecyclerTransferRecord,
  BwgCertificateRecord,
  WasteStreamInventoryRecord,
} from '../types/establishment';

export type InspectionReviewAction = 'SET_UNDER_REVIEW' | 'APPROVE_VERIFY' | 'REQUEST_ACTION' | 'REJECT';

export interface WardOperationalMetrics {
  totalInspections: number;
  inspectionsByWard: Record<number, number>;
  inspectionsByCategory: Record<string, number>;
  collectionStatusDistribution: Record<string, number>;
  segregationStatusDistribution: Record<string, number>;
  severityDistribution: Record<string, number>;
  mixedWasteObservationsCount: number;
  collectionMissedCount: number;
  openOperationalIssues: number;
  pendingReviewCount: number;
  verifiedCount: number;
  simulatedCount: number;
}

export class MunicipalApiError extends Error {
  public readonly status: number;
  public readonly code?: string;
  public readonly details?: unknown;

  constructor(status: number, message: string, code?: string, details?: unknown) {
    super(message);
    this.name = 'MunicipalApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }

  public get isUnauthorized(): boolean {
    return this.status === 401;
  }

  public get isForbidden(): boolean {
    return this.status === 403;
  }
}

export interface MunicipalAccessProfile {
  userId?: string;
  displayName?: string;
  email: string;
  role: MunicipalRole;
  designationTitle?: string;
  municipalityId?: string;
  municipalityName?: string;
  permissions: MunicipalPermissionKey[];
  allowedWorkspaces?: WorkspaceType[];
  isMunicipalStaff: boolean;
  accessibleWardNumbers: number[];
  assignedZoneNumbers?: number[];
  assignedCollectionAreas?: CollectionArea[];
  responsibilities?: string[];
  supervisor?: {
    userId: string;
    displayName: string;
    designationTitle: string;
    email: string;
  } | null;
  persistenceNotice: string;
  environmentNotice: string;
}

export interface HouseholdParticipationAnalyticsStatus {
  enabled: boolean;
  consentedRecordCount: number;
  disclosure: string;
}

export interface PublicMunicipalitySummary {
  municipalityId: string;
  municipalityName: string;
  state: string;
  district: string;
  localBodyType: string;
  administrativeStatus: string;
  registeredWardCount: number;
  administrativeZonesCount?: number;
  isDefaultPilot: boolean;
}

export interface PublicWardSummary {
  wardNumber: number;
  officialWardName: string;
  zoneNumber: number | null;
  status: string;
}

async function resolveBearerToken(user?: FirebaseUser | null): Promise<string | null> {
  const activeUser = user ?? auth?.currentUser ?? null;
  if (!activeUser) return null;
  try {
    return await activeUser.getIdToken();
  } catch {
    return null;
  }
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
  body?: unknown;
  user?: FirebaseUser | null;
  requireAuth?: boolean;
  extraHeaders?: Record<string, string>;
}

async function requestJson<T>(url: string, options: RequestOptions = {}): Promise<T> {
  const { method = 'GET', body, user, requireAuth = true, extraHeaders } = options;
  const headers: Record<string, string> = {
    Accept: 'application/json',
    ...(extraHeaders || {}),
  };

  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  const token = await resolveBearerToken(user);
  if (requireAuth && !token) {
    throw new MunicipalApiError(
      401,
      'Sign in with an authorized account to access Municipal Pilot endpoints.'
    );
  }
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  let response: Response;
  try {
    response = await fetch(url, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch (err: any) {
    throw new MunicipalApiError(
      0,
      err?.message || 'Unable to reach the Segregate server. Check your connection and try again.'
    );
  }

  let data: any = null;
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    try {
      data = await response.json();
    } catch {
      data = null;
    }
  } else {
    const text = await response.text().catch(() => '');
    data = text ? { error: text.slice(0, 200) } : null;
  }

  if (!response.ok) {
    const fallbackMsg =
      response.status === 401
        ? 'Authentication required. Please sign in again.'
        : response.status === 403
        ? 'Access denied. Your account does not hold the required municipal permission.'
        : `Server request failed (HTTP ${response.status}).`;
    throw new MunicipalApiError(
      response.status,
      data?.error || fallbackMsg,
      data?.code,
      data
    );
  }

  return data as T;
}

function buildQueryString(params: Record<string, string | number | undefined | null>): string {
  const qs = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') {
      qs.set(k, String(v));
    }
  });
  const encoded = qs.toString();
  return encoded ? `?${encoded}` : '';
}

export const municipalApiClient = {
  // ============================================================================
  // ACCESS & PERMISSIONS
  // ============================================================================

  async getMyMunicipalAccess(user?: FirebaseUser | null): Promise<MunicipalAccessProfile> {
    return requestJson<MunicipalAccessProfile>('/api/municipal/admin/me', { user, requireAuth: true });
  },

  // ============================================================================
  // STAGE 3A: MUNICIPAL DATA REGISTRY
  // ============================================================================

  async listDatasets(
    user?: FirebaseUser | null,
    category?: MunicipalDataCategory | 'ALL'
  ): Promise<{
    datasets: RegisteredDataset[];
    totalCount: number;
    userRole: MunicipalRole;
    canManageDatasets: boolean;
    persistenceNotice: string;
  }> {
    const qs = buildQueryString({ category: category && category !== 'ALL' ? category : undefined });
    return requestJson(`/api/municipal/datasets${qs}`, { user, requireAuth: true });
  },

  async getDataset(datasetId: string, user?: FirebaseUser | null): Promise<{ dataset: RegisteredDataset; userRole: MunicipalRole }> {
    return requestJson(`/api/municipal/datasets/${encodeURIComponent(datasetId)}`, { user, requireAuth: true });
  },

  async getDatasetAudit(
    datasetId: string,
    user?: FirebaseUser | null
  ): Promise<{ datasetId: string; auditHistory: DatasetImportAudit[]; userRole: MunicipalRole }> {
    return requestJson(`/api/municipal/datasets/${encodeURIComponent(datasetId)}/audit`, { user, requireAuth: true });
  },

  async registerDataset(
    payload: {
      datasetName: string;
      category: MunicipalDataCategory;
      sourceOrganisation: string;
      sourceDocument: string;
      sourceUrl: string;
      geographicCoverage?: string;
      reportingPeriodStart: string;
      reportingPeriodEnd: string;
      measurementUnit: string;
      dataClassification: DataClassification;
      notes?: string;
      initialRecords?: Record<string, any>[];
    },
    user?: FirebaseUser | null
  ): Promise<{ success: boolean; dataset: RegisteredDataset }> {
    return requestJson('/api/municipal/datasets', { method: 'POST', body: payload, user, requireAuth: true });
  },

  async updateDatasetMetadata(
    datasetId: string,
    updates: Partial<RegisteredDataset>,
    user?: FirebaseUser | null
  ): Promise<{ success: boolean; dataset: RegisteredDataset }> {
    return requestJson(`/api/municipal/datasets/${encodeURIComponent(datasetId)}`, {
      method: 'PUT',
      body: { updates },
      user,
      requireAuth: true,
    });
  },

  async importDatasetCsv(
    datasetId: string,
    payload: { csvText?: string; fileName?: string; records?: Record<string, any>[]; notes?: string },
    user?: FirebaseUser | null
  ): Promise<{ success: boolean; dataset: RegisteredDataset; preview?: IngestionPreview }> {
    return requestJson(`/api/municipal/datasets/${encodeURIComponent(datasetId)}/import`, {
      method: 'POST',
      body: payload,
      user,
      requireAuth: true,
    });
  },

  async updateDatasetStatus(
    datasetId: string,
    verificationStatus: MunicipalVerificationStatus,
    reviewNote?: string,
    user?: FirebaseUser | null
  ): Promise<{ success: boolean; dataset: RegisteredDataset }> {
    return requestJson(`/api/municipal/datasets/${encodeURIComponent(datasetId)}/status`, {
      method: 'POST',
      body: { verificationStatus, reviewNote },
      user,
      requireAuth: true,
    });
  },

  async resetDatasetsToBaseline(user?: FirebaseUser | null): Promise<{ success: boolean; datasets: RegisteredDataset[] }> {
    return requestJson('/api/municipal/datasets/reset', { method: 'POST', body: {}, user, requireAuth: true });
  },

  // ============================================================================
  // STAGE 3B: MUNICIPAL ADMINISTRATION & WARD MASTER
  // ============================================================================

  async getMunicipalityProfile(user?: FirebaseUser | null): Promise<{
    profile: MunicipalityProfile;
    userRole: MunicipalRole;
    persistenceNotice: string;
  }> {
    return requestJson('/api/municipal/admin/profile', { user, requireAuth: true });
  },

  async updateMunicipalityProfile(
    updates: Partial<MunicipalityProfile>,
    reason: string,
    user?: FirebaseUser | null
  ): Promise<{ success: boolean; profile: MunicipalityProfile }> {
    return requestJson('/api/municipal/admin/profile', {
      method: 'PUT',
      body: { updates, reason },
      user,
      requireAuth: true,
    });
  },

  async getAdminWards(user?: FirebaseUser | null): Promise<{
    wards: WardMasterRecord[];
    totalCount: number;
    userRole: MunicipalRole;
  }> {
    return requestJson('/api/municipal/admin/wards', { user, requireAuth: true });
  },

  async updateAdminWard(
    wardNumber: number,
    updates: Partial<WardMasterRecord>,
    reason: string,
    user?: FirebaseUser | null
  ): Promise<{ success: boolean; ward: WardMasterRecord }> {
    return requestJson(`/api/municipal/admin/wards/${wardNumber}`, {
      method: 'PUT',
      body: { updates, reason },
      user,
      requireAuth: true,
    });
  },

  async getAdminStaff(user?: FirebaseUser | null): Promise<{ staff: MunicipalUserProfile[]; userRole: MunicipalRole }> {
    return requestJson('/api/municipal/admin/staff', { user, requireAuth: true });
  },

  async getAdminAssignments(user?: FirebaseUser | null): Promise<{
    assignments: WardAssignmentRecord[];
    userRole: MunicipalRole;
  }> {
    return requestJson('/api/municipal/admin/assignments', { user, requireAuth: true });
  },

  async createAdminAssignment(
    payload: {
      userId: string;
      role: 'WARD_OFFICER' | 'SANITARY_INSPECTOR';
      assignedWards: number[];
      assignedZones: number[];
      effectiveFrom: string;
      reason: string;
    },
    user?: FirebaseUser | null
  ): Promise<{ success: boolean; assignment: WardAssignmentRecord }> {
    return requestJson('/api/municipal/admin/assignments', {
      method: 'POST',
      body: payload,
      user,
      requireAuth: true,
    });
  },

  async revokeAdminAssignment(
    assignmentId: string,
    reason: string,
    user?: FirebaseUser | null
  ): Promise<{ success: boolean; assignment: WardAssignmentRecord }> {
    return requestJson(`/api/municipal/admin/assignments/${encodeURIComponent(assignmentId)}/revoke`, {
      method: 'POST',
      body: { reason },
      user,
      requireAuth: true,
    });
  },

  async getAdminAuditLogs(user?: FirebaseUser | null): Promise<{ auditLogs: MunicipalAdminAuditEntry[] }> {
    return requestJson('/api/municipal/admin/audit-logs', { user, requireAuth: true });
  },

  async getRoleMatrix(): Promise<{
    matrix: Record<string, string[]>;
    descriptions: Record<string, string>;
    enforcementNotice: string;
  }> {
    return requestJson('/api/municipal/admin/role-matrix', { requireAuth: false });
  },

  // ============================================================================
  // STAGE 3C: WARD OPERATIONS & FIELD INSPECTIONS
  // ============================================================================

  async getInspections(
    filters?: InspectionFilterOptions,
    user?: FirebaseUser | null
  ): Promise<{ inspections: FieldInspectionRecord[]; totalCount: number; userRole: MunicipalRole }> {
    const qs = buildQueryString({
      wardNumber: filters?.wardNumber,
      category: filters?.category,
      reviewStatus: filters?.reviewStatus,
      severity: filters?.severity,
      startDate: filters?.startDate,
      endDate: filters?.endDate,
      search: filters?.search,
    });
    return requestJson(`/api/municipal/operations/inspections${qs}`, { user, requireAuth: true });
  },

  async getInspectionById(
    inspectionId: string,
    user?: FirebaseUser | null
  ): Promise<{ inspection: FieldInspectionRecord }> {
    return requestJson(`/api/municipal/operations/inspections/${encodeURIComponent(inspectionId)}`, {
      user,
      requireAuth: true,
    });
  },

  async submitInspection(
    payload: {
      wardNumber: number;
      category: FieldInspectionCategory;
      observationDetails: string;
      wasteCategory: OperationalWasteCategory;
      collectionStatus: FieldCollectionStatus;
      segregationStatus: FieldSegregationStatus;
      severity: InspectionSeverity;
      supportingEvidence?: SupportingEvidence;
      inspectorRemarks?: string;
      isSimulated?: boolean;
    },
    user?: FirebaseUser | null
  ): Promise<{ success: boolean; inspection: FieldInspectionRecord }> {
    return requestJson('/api/municipal/operations/inspections', {
      method: 'POST',
      body: payload,
      user,
      requireAuth: true,
    });
  },

  async reviewInspection(
    inspectionId: string,
    action: InspectionReviewAction,
    reviewRemarks: string,
    user?: FirebaseUser | null
  ): Promise<{ success: boolean; inspection: FieldInspectionRecord }> {
    return requestJson(`/api/municipal/operations/inspections/${encodeURIComponent(inspectionId)}/review`, {
      method: 'POST',
      body: { action, reviewRemarks },
      user,
      requireAuth: true,
    });
  },

  async editInspection(
    inspectionId: string,
    updates: Partial<FieldInspectionRecord>,
    reason: string,
    user?: FirebaseUser | null
  ): Promise<{ success: boolean; inspection: FieldInspectionRecord }> {
    return requestJson(`/api/municipal/operations/inspections/${encodeURIComponent(inspectionId)}`, {
      method: 'PUT',
      body: { updates, reason },
      user,
      requireAuth: true,
    });
  },

  async getOperationalMetrics(
    user?: FirebaseUser | null
  ): Promise<{ metrics: WardOperationalMetrics; userRole: MunicipalRole }> {
    return requestJson('/api/municipal/operations/metrics', { user, requireAuth: true });
  },

  // ============================================================================
  // STAGE 3D: CIVIC WASTE ISSUES (CITIZEN + MUNICIPAL)
  // ============================================================================

  async submitCitizenIssue(
    payload: {
      municipalityId?: string;
      category: CivicIssueCategory;
      title: string;
      description: string;
      wasteCategory: OperationalWasteCategory;
      wardNumber?: number | null;
      locality?: string;
      reportingEntityType: ReportingEntityType;
      affectedEstablishmentName?: string;
      observedAt?: string;
      contactInfo?: CivicIssueContactInfo;
      supportingEvidence?: CivicIssueEvidence;
      citizenRemarks?: string;
      isSimulatedDemo?: boolean;
    },
    user?: FirebaseUser | null
  ): Promise<{
    success: boolean;
    issueId: string;
    trackingToken: string;
    tracking: PublicIssueTrackingView;
  }> {
    return requestJson('/api/municipal/issues', {
      method: 'POST',
      body: payload,
      user,
      requireAuth: false,
    });
  },

  async trackCitizenIssue(
    issueId: string,
    trackingToken: string
  ): Promise<{ tracking: PublicIssueTrackingView }> {
    return requestJson('/api/municipal/issues/track', {
      method: 'POST',
      body: { issueId, trackingToken },
      requireAuth: false,
    });
  },

  async submitCitizenFeedback(
    issueId: string,
    trackingToken: string,
    feedbackStatus: CitizenFeedbackStatus,
    comments?: string
  ): Promise<{ success: boolean; tracking: PublicIssueTrackingView }> {
    return requestJson(`/api/municipal/issues/${encodeURIComponent(issueId)}/feedback`, {
      method: 'POST',
      body: { trackingToken, feedbackStatus, comments },
      requireAuth: false,
    });
  },

  async getIssues(
    filters?: CivicIssueFilters,
    user?: FirebaseUser | null
  ): Promise<{ issues: MunicipalIssueReport[]; count: number; userRole: MunicipalRole }> {
    const qs = buildQueryString({
      municipalityId: filters?.municipalityId,
      wardNumber: filters?.wardNumber,
      category: filters?.category,
      status: filters?.status,
      priority: filters?.priority,
      reportingEntityType: filters?.reportingEntityType,
      dataClassification: filters?.dataClassification,
      searchQuery: filters?.searchQuery,
      startDate: filters?.startDate,
      endDate: filters?.endDate,
    });
    return requestJson(`/api/municipal/issues${qs}`, { user, requireAuth: true });
  },

  async getIssueById(
    issueId: string,
    user?: FirebaseUser | null
  ): Promise<{ issue: MunicipalIssueReport; userRole: MunicipalRole }> {
    return requestJson(`/api/municipal/issues/${encodeURIComponent(issueId)}`, { user, requireAuth: true });
  },

  async transitionIssue(
    issueId: string,
    newStatus: CivicIssueStatus,
    justification: string,
    publicMessage?: string,
    user?: FirebaseUser | null
  ): Promise<{ success: boolean; issue: MunicipalIssueReport }> {
    return requestJson(`/api/municipal/issues/${encodeURIComponent(issueId)}/transition`, {
      method: 'POST',
      body: { newStatus, justification, publicMessage },
      user,
      requireAuth: true,
    });
  },

  async assignIssue(
    issueId: string,
    targetStaffEmail: string,
    instructions: string,
    user?: FirebaseUser | null
  ): Promise<{ success: boolean; issue: MunicipalIssueReport }> {
    return requestJson(`/api/municipal/issues/${encodeURIComponent(issueId)}/assign`, {
      method: 'POST',
      body: { targetStaffEmail, instructions },
      user,
      requireAuth: true,
    });
  },

  async updateIssuePriority(
    issueId: string,
    priority: CivicIssuePriority,
    justification: string,
    user?: FirebaseUser | null
  ): Promise<{ success: boolean; issue: MunicipalIssueReport }> {
    return requestJson(`/api/municipal/issues/${encodeURIComponent(issueId)}/priority`, {
      method: 'POST',
      body: { priority, justification },
      user,
      requireAuth: true,
    });
  },

  async linkIssueInspection(
    issueId: string,
    inspectionId: string,
    summary?: string,
    user?: FirebaseUser | null
  ): Promise<{ success: boolean; issue: MunicipalIssueReport }> {
    return requestJson(`/api/municipal/issues/${encodeURIComponent(issueId)}/link-inspection`, {
      method: 'POST',
      body: { inspectionId, summary },
      user,
      requireAuth: true,
    });
  },

  async createAndLinkIssueInspection(
    issueId: string,
    payload: {
      category: FieldInspectionCategory;
      observationDetails: string;
      wasteCategory: OperationalWasteCategory;
      collectionStatus: FieldCollectionStatus;
      segregationStatus: FieldSegregationStatus;
      severity: InspectionSeverity;
      inspectorRemarks?: string;
    },
    user?: FirebaseUser | null
  ): Promise<{ success: boolean; issue: MunicipalIssueReport; inspection: FieldInspectionRecord }> {
    return requestJson(`/api/municipal/issues/${encodeURIComponent(issueId)}/create-inspection`, {
      method: 'POST',
      body: payload,
      user,
      requireAuth: true,
    });
  },

  async markIssueDuplicate(
    issueId: string,
    primaryIssueId: string,
    reason: string,
    user?: FirebaseUser | null
  ): Promise<{ success: boolean; issue: MunicipalIssueReport }> {
    return requestJson(`/api/municipal/issues/${encodeURIComponent(issueId)}/duplicate`, {
      method: 'POST',
      body: { primaryIssueId, reason },
      user,
      requireAuth: true,
    });
  },

  async addIssueRemark(
    issueId: string,
    remark: string,
    user?: FirebaseUser | null
  ): Promise<{ success: boolean; issue: MunicipalIssueReport }> {
    return requestJson(`/api/municipal/issues/${encodeURIComponent(issueId)}/remark`, {
      method: 'POST',
      body: { remark },
      user,
      requireAuth: true,
    });
  },

  async getIssueMetrics(
    dataClassification: DataClassification | 'ALL' = 'ALL',
    user?: FirebaseUser | null
  ): Promise<{ metrics: CivicIssueMetrics; userRole: MunicipalRole }> {
    const qs = buildQueryString({ dataClassification });
    return requestJson(`/api/municipal/issues-metrics${qs}`, { user, requireAuth: true });
  },

  async getIssueAuditLogs(
    user?: FirebaseUser | null
  ): Promise<{ auditLogs: MunicipalIssueAuditEntry[]; count: number; userRole: MunicipalRole }> {
    return requestJson('/api/municipal/issues-audit-logs', { user, requireAuth: true });
  },

  // ============================================================================
  // STAGE 3E: MUNICIPAL WASTE INTELLIGENCE & PUBLIC TRANSPARENCY
  // ============================================================================

  async getMunicipalIntelligence(
    filters: IntelligenceFilterOptions,
    user?: FirebaseUser | null
  ): Promise<{
    intelligence: MunicipalIntelligenceBundle;
    userRole: MunicipalRole;
    persistenceNotice: string;
    householdParticipationAnalytics: HouseholdParticipationAnalyticsStatus;
  }> {
    const qs = buildQueryString({
      mode: filters.mode,
      startDate: filters.startDate,
      endDate: filters.endDate,
      wardNumber: filters.wardNumber,
      dataClassification: filters.dataClassification,
      recordCategory: filters.recordCategory,
      inspectionCategory: filters.inspectionCategory,
      reviewStatus: filters.reviewStatus,
      issueCategory: filters.issueCategory,
    });
    return requestJson(`/api/municipal/intelligence${qs}`, { user, requireAuth: true });
  },

  async getIntelligenceDataQuality(
    mode: IntelligenceDataMode,
    user?: FirebaseUser | null
  ): Promise<{ dataQuality: DataQualityCoverageIntelligence; dataMode: IntelligenceDataMode; userRole: MunicipalRole }> {
    return requestJson(`/api/municipal/intelligence/data-quality${buildQueryString({ mode })}`, {
      user,
      requireAuth: true,
    });
  },

  async getIntelligenceRecommendations(
    mode: IntelligenceDataMode,
    user?: FirebaseUser | null
  ): Promise<{ decisionSupport: DecisionSupportIntelligence; dataMode: IntelligenceDataMode; userRole: MunicipalRole }> {
    return requestJson(`/api/municipal/intelligence/recommendations${buildQueryString({ mode })}`, {
      user,
      requireAuth: true,
    });
  },

  async listPublicMunicipalities(): Promise<{
    municipalities: PublicMunicipalitySummary[];
    defaultMunicipalityId: string;
  }> {
    return requestJson('/api/public/municipalities', { requireAuth: false });
  },

  async listPublicMunicipalityWards(municipalityId: string): Promise<{
    municipalityId: string;
    municipalityName: string;
    wards: PublicWardSummary[];
    totalCount: number;
  }> {
    return requestJson(`/api/public/municipalities/${encodeURIComponent(municipalityId)}/wards`, {
      requireAuth: false,
    });
  },

  async getPublicTransparency(
    mode: IntelligenceDataMode = 'LIVE_NON_SIMULATED',
    municipalityId?: string
  ): Promise<{
    transparency: PublicTransparencyDashboardData;
    persistenceNotice: string;
    householdParticipationAnalytics: HouseholdParticipationAnalyticsStatus;
  }> {
    return requestJson(`/api/public/transparency${buildQueryString({ mode, municipalityId })}`, {
      requireAuth: false,
    });
  },

  // ============================================================================
  // SORTWISE CIVIC WORKSPACES: MULTI-MUNICIPALITY, FLEXIBLE STAFFING,
  // WORKER OPERATIONS, VERIFICATION QUEUE, CORRECTIVE ACTIONS & REPORTING
  // ============================================================================

  async listMunicipalities(user?: FirebaseUser | null): Promise<{
    municipalities: MunicipalityProfile[];
    canManageMultiple: boolean;
    userRole: MunicipalRole;
  }> {
    return requestJson('/api/municipal/civic/municipalities', { user, requireAuth: true });
  },

  async createMunicipality(
    payload: {
      municipalityId: string;
      municipalityName: string;
      state: string;
      district: string;
      localBodyType: string;
      headquartersAddress: string;
      registeredWardCount?: number;
      administrativeZonesCount?: number;
      reason: string;
    },
    user?: FirebaseUser | null
  ): Promise<{ success: boolean; municipality: MunicipalityProfile }> {
    return requestJson('/api/municipal/civic/municipalities', { method: 'POST', body: payload, user, requireAuth: true });
  },

  async listZones(
    municipalityId?: string,
    user?: FirebaseUser | null
  ): Promise<{ zones: MunicipalZone[]; municipalityId: string; userRole: MunicipalRole }> {
    return requestJson(`/api/municipal/civic/zones${buildQueryString({ municipalityId })}`, { user, requireAuth: true });
  },

  async createZone(
    payload: {
      municipalityId?: string;
      zoneNumber: number;
      zoneName: string;
      wardNumbers: number[];
      supervisorUserIds?: string[];
      reason: string;
    },
    user?: FirebaseUser | null
  ): Promise<{ success: boolean; zone: MunicipalZone }> {
    return requestJson('/api/municipal/civic/zones', { method: 'POST', body: payload, user, requireAuth: true });
  },

  async listCollectionAreas(
    params?: { municipalityId?: string; wardNumber?: number },
    user?: FirebaseUser | null
  ): Promise<{ collectionAreas: CollectionArea[]; municipalityId: string; userRole: MunicipalRole }> {
    return requestJson(`/api/municipal/civic/collection-areas${buildQueryString(params || {})}`, {
      user,
      requireAuth: true,
    });
  },

  async createCollectionArea(
    payload: {
      municipalityId?: string;
      wardNumber: number;
      areaName: string;
      routeCode: string;
      areaType: CollectionArea['areaType'];
      estimatedCollectionPoints?: number;
      supervisorUserId?: string;
      reason: string;
    },
    user?: FirebaseUser | null
  ): Promise<{ success: boolean; collectionArea: CollectionArea }> {
    return requestJson('/api/municipal/civic/collection-areas', { method: 'POST', body: payload, user, requireAuth: true });
  },

  async listDesignations(
    municipalityId?: string,
    user?: FirebaseUser | null
  ): Promise<{ designations: MunicipalDesignation[]; municipalityId: string; userRole: MunicipalRole }> {
    return requestJson(`/api/municipal/civic/designations${buildQueryString({ municipalityId })}`, {
      user,
      requireAuth: true,
    });
  },

  async createDesignation(
    payload: {
      municipalityId?: string;
      title: string;
      functionalRole: MunicipalRole;
      escalationTier: number;
      description: string;
      reason: string;
    },
    user?: FirebaseUser | null
  ): Promise<{ success: boolean; designation: MunicipalDesignation }> {
    return requestJson('/api/municipal/civic/designations', { method: 'POST', body: payload, user, requireAuth: true });
  },

  async registerStaffMember(
    payload: {
      displayName: string;
      email: string;
      phone?: string;
      role: AssignableStaffRole;
      designationId?: string;
      designationTitle?: string;
      municipalityId?: string;
      assignedWardNumbers?: number[];
      assignedZoneNumbers?: number[];
      assignedCollectionAreaIds?: string[];
      supervisorUserId?: string;
      responsibilities?: string[];
      reason: string;
    },
    user?: FirebaseUser | null
  ): Promise<{ success: boolean; staffMember: MunicipalUserProfile }> {
    return requestJson('/api/municipal/civic/staff', { method: 'POST', body: payload, user, requireAuth: true });
  },

  async reassignStaffMember(
    payload: {
      userId: string;
      role: AssignableStaffRole;
      assignedWards: number[];
      assignedZones: number[];
      effectiveFrom?: string;
      designationTitle?: string;
      replaceExistingActive?: boolean;
      reason: string;
    },
    user?: FirebaseUser | null
  ): Promise<{ success: boolean; assignment: WardAssignmentRecord }> {
    return requestJson('/api/municipal/civic/staff/reassign', { method: 'POST', body: payload, user, requireAuth: true });
  },

  async listWorkerAssignments(
    params?: { municipalityId?: string; workerUserId?: string },
    user?: FirebaseUser | null
  ): Promise<{ workerAssignments: WorkerAssignmentRecord[]; municipalityId: string; userRole: MunicipalRole }> {
    return requestJson(`/api/municipal/civic/worker-assignments${buildQueryString(params || {})}`, {
      user,
      requireAuth: true,
    });
  },

  async assignWorker(
    payload: {
      workerUserId: string;
      wardNumbers: number[];
      collectionAreaIds: string[];
      supervisorUserId: string;
      responsibilities: string[];
      shiftWindow?: string;
      effectiveFrom?: string;
      reason: string;
    },
    user?: FirebaseUser | null
  ): Promise<{ success: boolean; workerAssignment: WorkerAssignmentRecord }> {
    return requestJson('/api/municipal/civic/worker-assignments', { method: 'POST', body: payload, user, requireAuth: true });
  },

  async getWardEscalationPath(
    wardNumber: number,
    municipalityId?: string,
    user?: FirebaseUser | null
  ): Promise<{ escalationPathway: WardEscalationPathway; userRole: MunicipalRole }> {
    return requestJson(
      `/api/municipal/civic/wards/${wardNumber}/escalation-path${buildQueryString({ municipalityId })}`,
      { user, requireAuth: true }
    );
  },

  async listCollectionRecords(
    params?: { municipalityId?: string; wardNumber?: number; onlyMine?: boolean },
    user?: FirebaseUser | null
  ): Promise<{ records: CollectionActivityRecord[]; count: number; userRole: MunicipalRole }> {
    return requestJson(
      `/api/municipal/civic/collections${buildQueryString({
        municipalityId: params?.municipalityId,
        wardNumber: params?.wardNumber,
        onlyMine: params?.onlyMine ? 'true' : undefined,
      })}`,
      { user, requireAuth: true }
    );
  },

  async logCollectionRecord(
    payload: {
      municipalityId?: string;
      wardNumber: number;
      collectionAreaId?: string;
      collectionAreaName?: string;
      outcome: DailyCollectionOutcome;
      wasteCategory: OperationalWasteCategory;
      collectionPointsCovered: number;
      segregatedPointsCount: number;
      nonSegregatedPointsCount: number;
      collectionPointRef?: string;
      remarks: string;
      photoEvidenceDataUrl?: string;
    },
    user?: FirebaseUser | null
  ): Promise<{ success: boolean; record: CollectionActivityRecord }> {
    return requestJson('/api/municipal/civic/collections', { method: 'POST', body: payload, user, requireAuth: true });
  },

  async listWorkerObservations(
    params?: {
      municipalityId?: string;
      wardNumber?: number;
      zoneNumber?: number;
      verificationStatus?: ObservationVerificationStatus | 'ALL';
      wasteCategory?: OperationalWasteCategory | 'ALL';
      onlyMine?: boolean;
    },
    user?: FirebaseUser | null
  ): Promise<{ observations: WorkerFieldObservation[]; count: number; userRole: MunicipalRole }> {
    return requestJson(
      `/api/municipal/civic/observations${buildQueryString({
        municipalityId: params?.municipalityId,
        wardNumber: params?.wardNumber,
        zoneNumber: params?.zoneNumber,
        verificationStatus: params?.verificationStatus,
        wasteCategory: params?.wasteCategory,
        onlyMine: params?.onlyMine ? 'true' : undefined,
      })}`,
      { user, requireAuth: true }
    );
  },

  async submitWorkerObservation(
    payload: {
      municipalityId?: string;
      wardNumber: number;
      collectionAreaId?: string;
      collectionAreaName?: string;
      locationRef: string;
      observationType: WorkerObservationType;
      wasteCategory: OperationalWasteCategory;
      severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
      recurringSpot?: boolean;
      remarks: string;
      photoEvidenceDataUrl?: string;
      photoMimeType?: string;
    },
    user?: FirebaseUser | null
  ): Promise<{ success: boolean; observation: WorkerFieldObservation }> {
    return requestJson('/api/municipal/civic/observations', { method: 'POST', body: payload, user, requireAuth: true });
  },

  async verifyWorkerObservation(
    observationId: string,
    payload: { decision: 'VERIFIED' | 'REJECTED' | 'DUPLICATE'; reason: string; duplicateOfObservationId?: string },
    user?: FirebaseUser | null
  ): Promise<{ success: boolean; observation: WorkerFieldObservation }> {
    return requestJson(`/api/municipal/civic/observations/${encodeURIComponent(observationId)}/verify`, {
      method: 'POST',
      body: payload,
      user,
      requireAuth: true,
    });
  },

  async listCorrectiveActions(
    params?: { municipalityId?: string; wardNumber?: number; status?: CorrectiveActionStatus | 'ALL'; onlyAssignedToMe?: boolean },
    user?: FirebaseUser | null
  ): Promise<{ actions: CorrectiveActionRecord[]; count: number; userRole: MunicipalRole }> {
    return requestJson(
      `/api/municipal/civic/actions${buildQueryString({
        municipalityId: params?.municipalityId,
        wardNumber: params?.wardNumber,
        status: params?.status,
        onlyAssignedToMe: params?.onlyAssignedToMe ? 'true' : undefined,
      })}`,
      { user, requireAuth: true }
    );
  },

  async createCorrectiveAction(
    payload: {
      municipalityId?: string;
      wardNumber: number;
      collectionAreaName?: string;
      sourceType: CorrectiveActionRecord['sourceType'];
      sourceRecordId: string;
      title: string;
      instructions: string;
      wasteCategory: OperationalWasteCategory;
      priority: 'LOW' | 'MEDIUM' | 'HIGH';
      assignedToUserId: string;
      deadlineDate: string;
      beforeConditionSummary: string;
    },
    user?: FirebaseUser | null
  ): Promise<{ success: boolean; action: CorrectiveActionRecord }> {
    return requestJson('/api/municipal/civic/actions', { method: 'POST', body: payload, user, requireAuth: true });
  },

  async updateCorrectiveAction(
    actionId: string,
    payload: {
      status: CorrectiveActionStatus;
      completionRemarks?: string;
      afterConditionSummary?: string;
      completionEvidenceDataUrl?: string;
      escalationReason?: string;
    },
    user?: FirebaseUser | null
  ): Promise<{ success: boolean; action: CorrectiveActionRecord }> {
    return requestJson(`/api/municipal/civic/actions/${encodeURIComponent(actionId)}`, {
      method: 'PUT',
      body: payload,
      user,
      requireAuth: true,
    });
  },

  async getWardMonitoringDashboard(
    params?: {
      municipalityId?: string;
      wardNumber?: number;
      zoneNumber?: number;
      wasteCategory?: OperationalWasteCategory | 'ALL';
      startDate?: string;
      endDate?: string;
    },
    user?: FirebaseUser | null
  ): Promise<{ dashboard: WardMonitoringDashboardPayload; persistenceNotice: string; userRole: MunicipalRole }> {
    return requestJson(`/api/municipal/civic/ward-dashboard${buildQueryString(params || {})}`, {
      user,
      requireAuth: true,
    });
  },

  async getMunicipalOverviewDashboard(
    params?: {
      municipalityId?: string;
      wardNumber?: number;
      zoneNumber?: number;
      wasteCategory?: OperationalWasteCategory | 'ALL';
      startDate?: string;
      endDate?: string;
    },
    user?: FirebaseUser | null
  ): Promise<{ dashboard: MunicipalOverviewDashboardPayload; persistenceNotice: string; userRole: MunicipalRole }> {
    return requestJson(`/api/municipal/civic/municipal-dashboard${buildQueryString(params || {})}`, {
      user,
      requireAuth: true,
    });
  },

  async generatePeriodicReport(
    payload: { municipalityId?: string; cadence: 'MONTHLY' | 'QUARTERLY'; periodStart?: string; periodEnd?: string },
    user?: FirebaseUser | null
  ): Promise<{ success: boolean; report: PeriodicMunicipalReport }> {
    return requestJson('/api/municipal/civic/reports/generate', {
      method: 'POST',
      body: payload,
      user,
      requireAuth: true,
    });
  },

  // ============================================================================
  // BUSINESS & ESTABLISHMENT WORKSPACE METHODS
  // ============================================================================

  async getEstablishmentCategories(): Promise<{
    categories: typeof ESTABLISHMENT_CATEGORIES;
    specializedStreams: typeof SPECIALIZED_STREAM_REGISTRY;
  }> {
    return requestJson('/api/municipal/establishments/categories', { requireAuth: false });
  },

  async listEstablishments(
    params?: {
      municipalityId?: string;
      wardNumber?: number;
      category?: EstablishmentMainCategory;
      registrationStatus?: EstablishmentRegistrationStatus;
      search?: string;
    },
    user?: FirebaseUser | null
  ): Promise<{ establishments: EstablishmentRecord[]; count: number; userRole: MunicipalRole }> {
    return requestJson(`/api/municipal/establishments${buildQueryString(params || {})}`, {
      user,
      requireAuth: true,
    });
  },

  async getEstablishment(
    establishmentId: string,
    user?: FirebaseUser | null
  ): Promise<{ establishment: EstablishmentRecord; userRole: MunicipalRole }> {
    return requestJson(`/api/municipal/establishments/${encodeURIComponent(establishmentId)}`, {
      user,
      requireAuth: true,
    });
  },

  async registerEstablishment(
    payload: {
      name: string;
      mainCategory: EstablishmentMainCategory;
      subcategory: string;
      municipalityId?: string;
      wardNumber: number;
      address: string;
      locality: string;
      authorizedContact: {
        fullName: string;
        designation: string;
        email: string;
        phoneNumber: string;
        preferredContactMethod?: 'EMAIL' | 'PHONE' | 'WHATSAPP';
      };
      floorAreaSqM?: number;
      waterConsumptionLitresPerDay?: number;
      dailyWasteGenerationKg?: number;
      onSiteProcessingDeclared?: boolean;
      onSiteProcessingType?: any;
      onSiteCapacityKgPerDay?: number;
      extendedResponsibilityPartner?: string;
      wasteProfiles?: EstablishmentWasteStreamProfile[];
      collectionFrequency?: 'DAILY' | 'ALTERNATE_DAY' | 'WEEKLY' | 'SPECIAL_TRIP';
      preferredTimeSlot?: 'MORNING_07_10' | 'AFTERNOON_13_16' | 'EVENING_17_20';
      submitForVerification?: boolean;
    },
    user?: FirebaseUser | null
  ): Promise<{ success: boolean; establishment: EstablishmentRecord }> {
    return requestJson('/api/municipal/establishments', {
      method: 'POST',
      body: payload,
      user,
      requireAuth: true,
    });
  },

  async updateEstablishment(
    establishmentId: string,
    updates: Partial<EstablishmentRecord>,
    user?: FirebaseUser | null
  ): Promise<{ success: boolean; establishment: EstablishmentRecord }> {
    return requestJson(`/api/municipal/establishments/${encodeURIComponent(establishmentId)}`, {
      method: 'PUT',
      body: { updates },
      user,
      requireAuth: true,
    });
  },

  async verifyEstablishment(
    establishmentId: string,
    remarks: string,
    user?: FirebaseUser | null
  ): Promise<{ success: boolean; establishment: EstablishmentRecord }> {
    return requestJson(`/api/municipal/establishments/${encodeURIComponent(establishmentId)}/verify`, {
      method: 'POST',
      body: { remarks },
      user,
      requireAuth: true,
    });
  },

  async rejectEstablishment(
    establishmentId: string,
    reason: string,
    user?: FirebaseUser | null
  ): Promise<{ success: boolean; establishment: EstablishmentRecord }> {
    return requestJson(`/api/municipal/establishments/${encodeURIComponent(establishmentId)}/reject`, {
      method: 'POST',
      body: { reason },
      user,
      requireAuth: true,
    });
  },

  async listEstablishmentHandovers(
    establishmentId: string,
    user?: FirebaseUser | null
  ): Promise<{ handovers: WasteHandoverRecord[]; count: number; userRole: MunicipalRole }> {
    return requestJson(`/api/municipal/establishments/${encodeURIComponent(establishmentId)}/handovers`, {
      user,
      requireAuth: true,
    });
  },

  async logEstablishmentHandover(
    establishmentId: string,
    payload: {
      wasteStreamScope: 'MUNICIPAL_STANDARD' | 'SPECIALIZED_REGULATED';
      wasteCategory: any;
      streamName: string;
      quantityReportedKg: number;
      quantityUnit?: 'KG' | 'LITRES' | 'BAGS' | 'DRUMS' | 'TONNES';
      establishmentRemarks?: string;
    },
    user?: FirebaseUser | null
  ): Promise<{ success: boolean; handover: WasteHandoverRecord }> {
    return requestJson(`/api/municipal/establishments/${encodeURIComponent(establishmentId)}/handovers`, {
      method: 'POST',
      body: payload,
      user,
      requireAuth: true,
    });
  },

  async confirmEstablishmentHandover(
    handoverId: string,
    payload: {
      compliance: 'FULL_COMPLIANCE' | 'PARTIAL_CONTAMINATION' | 'COMMINGLED_REJECTED';
      remarks?: string;
      vehicleNumber?: string;
    },
    user?: FirebaseUser | null
  ): Promise<{ success: boolean; handover: WasteHandoverRecord }> {
    return requestJson(`/api/municipal/establishments/handovers/${encodeURIComponent(handoverId)}/confirm`, {
      method: 'POST',
      body: payload,
      user,
      requireAuth: true,
    });
  },

  async listEstablishmentInspections(
    establishmentId: string,
    user?: FirebaseUser | null
  ): Promise<{ inspections: EstablishmentInspectionRecord[]; count: number; userRole: MunicipalRole }> {
    return requestJson(`/api/municipal/establishments/${encodeURIComponent(establishmentId)}/inspections`, {
      user,
      requireAuth: true,
    });
  },

  async recordEstablishmentInspection(
    establishmentId: string,
    payload: {
      inspectionDate?: string;
      segregationPracticesObserved: 'EXCELLENT_100_SEGREGATION' | 'SATISFACTORY' | 'POOR_MIXED_STREAM' | 'CRITICAL_HAZARD_MIX';
      onSiteCompostingStatus?: 'ACTIVE_OPERATIONAL' | 'ABSENT_REQUIRED' | 'NOT_APPLICABLE';
      sanitaryWasteSeparationObserved: boolean;
      specializedHazardousSeparationObserved: boolean;
      findingsSummary: string;
      correctiveActionsRequired?: string;
      targetClosureDate?: string;
      linkedCorrectiveActionId?: string;
    },
    user?: FirebaseUser | null
  ): Promise<{ success: boolean; inspection: EstablishmentInspectionRecord }> {
    return requestJson(`/api/municipal/establishments/${encodeURIComponent(establishmentId)}/inspections`, {
      method: 'POST',
      body: payload,
      user,
      requireAuth: true,
    });
  },

  async closeEstablishmentInspection(
    inspectionId: string,
    remarks: string,
    user?: FirebaseUser | null
  ): Promise<{ success: boolean; inspection: EstablishmentInspectionRecord }> {
    return requestJson(`/api/municipal/establishments/inspections/${encodeURIComponent(inspectionId)}/close`, {
      method: 'POST',
      body: { remarks },
      user,
      requireAuth: true,
    });
  },

  async getEstablishmentDashboard(
    establishmentId: string,
    user?: FirebaseUser | null
  ): Promise<{ dashboard: EstablishmentDashboardPayload; userRole: MunicipalRole }> {
    return requestJson(`/api/municipal/establishments/${encodeURIComponent(establishmentId)}/dashboard`, {
      user,
      requireAuth: true,
    });
  },

  async getMunicipalEstablishmentsOverview(
    municipalityId?: string,
    user?: FirebaseUser | null
  ): Promise<{
    overview: {
      municipalityId: string;
      totalRegistered: number;
      verifiedCount: number;
      pendingCount: number;
      bulkGeneratorsCount: number;
      byCategory: { category: EstablishmentMainCategory; label: string; count: number }[];
      recentInspections: EstablishmentInspectionRecord[];
      unresolvedInspectionsCount: number;
    };
    userRole: MunicipalRole;
  }> {
    return requestJson(`/api/municipal/establishments/overview${buildQueryString({ municipalityId })}`, {
      user,
      requireAuth: true,
    });
  },

  async applyForBwgRegistration(
    establishmentId: string,
    payload: {
      floorAreaSqM?: number;
      waterConsumptionLitresPerDay?: number;
      dailyWasteGenerationKg?: number;
      onSiteProcessingDeclared?: boolean;
      onSiteProcessingType?: any;
      onSiteCapacityKgPerDay?: number;
      extendedResponsibilityPartner?: string;
    },
    user?: FirebaseUser | null
  ): Promise<{ establishment: EstablishmentRecord }> {
    return requestJson(`/api/municipal/establishments/${encodeURIComponent(establishmentId)}/bwg-apply`, {
      method: 'POST',
      body: payload,
      user,
      requireAuth: true,
    });
  },

  async verifyBwgRegistration(
    establishmentId: string,
    payload: {
      certificateNumber?: string;
      validUntilDate?: string;
      remarks: string;
      onSiteProcessingCertified?: boolean;
      onSiteProcessingDetails?: string;
    },
    user?: FirebaseUser | null
  ): Promise<{ establishment: EstablishmentRecord; certificate: BwgCertificateRecord }> {
    return requestJson(`/api/municipal/establishments/${encodeURIComponent(establishmentId)}/bwg-verify`, {
      method: 'POST',
      body: payload,
      user,
      requireAuth: true,
    });
  },

  async recordOfficialCertificate(
    establishmentId: string,
    payload: {
      certificateNumber: string;
      officialPortalReferenceNumber: string;
      documentUploadReference?: string;
      validUntilDate?: string;
      remarks?: string;
      onSiteProcessingCertified?: boolean;
      onSiteProcessingDetails?: string;
    },
    user?: FirebaseUser | null
  ): Promise<{ success: boolean; establishment: EstablishmentRecord; certificate: BwgCertificateRecord }> {
    return requestJson(`/api/municipal/establishments/${encodeURIComponent(establishmentId)}/certificates/record`, {
      method: 'POST',
      body: payload,
      user,
      requireAuth: true,
    });
  },

  async rejectBwgApplication(
    establishmentId: string,
    reason: string,
    user?: FirebaseUser | null
  ): Promise<{ success: boolean; establishment: EstablishmentRecord }> {
    return requestJson(`/api/municipal/establishments/${encodeURIComponent(establishmentId)}/bwg-reject`, {
      method: 'POST',
      body: { reason },
      user,
      requireAuth: true,
    });
  },

  async verifyQrToken(
    qrToken: string
  ): Promise<{
    isValid: boolean;
    isSimulated: boolean;
    certificateNumber?: string;
    certificateTitle?: string;
    establishmentId?: string;
    establishmentName?: string;
    municipalityName?: string;
    wardNumber?: number;
    issuingAuthority?: string;
    issuedDate?: string;
    validUntilDate?: string;
    criteriaMetDescription?: string;
    status?: string;
    statutoryDisclaimer: string;
  }> {
    return requestJson(`/api/municipal/certificates/verify-qr/${encodeURIComponent(qrToken)}`, {
      method: 'GET',
      requireAuth: false,
    });
  },

  async logOnSiteProcessing(
    establishmentId: string,
    payload: {
      processingDate: string;
      processingType: any;
      feedstockWetWasteKg: number;
      outputCompostKg?: number;
      biogasYieldCubicMetres?: number;
      operatorName: string;
      operatorNotes?: string;
    },
    user?: FirebaseUser | null
  ): Promise<{ record: OnSiteProcessingRecord }> {
    return requestJson(`/api/municipal/establishments/${encodeURIComponent(establishmentId)}/on-site-processing`, {
      method: 'POST',
      body: payload,
      user,
      requireAuth: true,
    });
  },

  async registerBwgResponsibilityAgreement(
    establishmentId: string,
    payload: any,
    user?: FirebaseUser | null
  ): Promise<{ agreement: ExtendedBwgResponsibilityRecord }> {
    return requestJson(`/api/municipal/establishments/${encodeURIComponent(establishmentId)}/epr-agreements`, {
      method: 'POST',
      body: payload,
      user,
      requireAuth: true,
    });
  },

  async listStreamInventories(
    establishmentId: string,
    user?: FirebaseUser | null
  ): Promise<{ inventories: WasteStreamInventoryRecord[]; count: number; userRole: MunicipalRole }> {
    return requestJson(`/api/municipal/establishments/${encodeURIComponent(establishmentId)}/inventory`, {
      user,
      requireAuth: true,
    });
  },

  async recordStreamInventory(
    establishmentId: string,
    payload: {
      date: string;
      streamId: string;
      openingStockKg: number;
      wasteGeneratedKg: number;
      quantityHandedOverKg: number;
      destinationType: 'MUNICIPAL_DRY_COMPACTOR' | 'MUNICIPAL_WET_TIPPER' | 'AUTHORIZED_RECYCLER' | 'ON_SITE_PROCESSING' | 'CORRAL_STORAGE';
      destinationEntityName: string;
      measurementMethod?: 'PLATFORM_SCALE' | 'TIPPER_WEIGHBRIDGE' | 'ESTIMATED_BIN_COUNT';
      reconciliationNotes?: string;
    },
    user?: FirebaseUser | null
  ): Promise<{ success: boolean; inventory: WasteStreamInventoryRecord }> {
    return requestJson(`/api/municipal/establishments/${encodeURIComponent(establishmentId)}/inventory`, {
      method: 'POST',
      body: payload,
      user,
      requireAuth: true,
    });
  },

  async listPlasticRecyclerTransfers(
    establishmentId: string,
    user?: FirebaseUser | null
  ): Promise<{ transfers: PlasticRecyclerTransferRecord[]; count: number; userRole: MunicipalRole }> {
    return requestJson(`/api/municipal/establishments/${encodeURIComponent(establishmentId)}/recycler-transfers`, {
      user,
      requireAuth: true,
    });
  },

  async recordPlasticRecyclerTransfer(
    establishmentId: string,
    payload: {
      agreementId?: string;
      recyclerName: string;
      recyclerAddress: string;
      recyclerContact: string;
      spcbRegistrationNumber: string;
      cpcbEprPortalRegistrationNumber?: string;
      materialCategory: 'PWM_CATEGORY_III_FLEXIBLE_LDPE' | 'PWM_CATEGORY_I_RIGID' | 'PWM_CATEGORY_II_FLEXIBLE_SINGLE_LAYER' | 'PWM_CATEGORY_IV_SHEET';
      materialDescription: string;
      transferDate: string;
      quantityTransferredKg: number;
      weighmentReceiptNumber: string;
      consignmentFormNumber?: string;
      eprCreditCertificateRef?: string;
    },
    user?: FirebaseUser | null
  ): Promise<{ success: boolean; transfer: PlasticRecyclerTransferRecord }> {
    return requestJson(`/api/municipal/establishments/${encodeURIComponent(establishmentId)}/recycler-transfers`, {
      method: 'POST',
      body: payload,
      user,
      requireAuth: true,
    });
  },
};
