/**
 * SortWise Civic — Role-Based Workspaces, Sanitation Worker Field Operations,
 * Verification Queue, Corrective Actions & Municipal Reporting Types.
 *
 * Source Provenance Principle:
 * Every record explicitly preserves its origin (citizen report, sanitation-worker observation,
 * AI waste classification, field-inspector observation, officially verified finding,
 * municipal administrative decision, or corrective-action record).
 * AI classifications are never automatically treated as verified municipal findings.
 */

import type { DataClassification, MunicipalRole, WardEscalationPathway } from './municipal';
import type { OperationalWasteCategory } from './operations';

// ============================================================================
// EXPLICIT SOURCE PROVENANCE
// ============================================================================

export type RecordProvenanceSource =
  | 'CITIZEN_REPORT'
  | 'SANITATION_WORKER_OBSERVATION'
  | 'AI_WASTE_CLASSIFICATION'
  | 'FIELD_INSPECTOR_OBSERVATION'
  | 'OFFICIALLY_VERIFIED_FINDING'
  | 'MUNICIPAL_ADMIN_DECISION'
  | 'CORRECTIVE_ACTION_RECORD';

export const PROVENANCE_SOURCE_LABELS: Record<RecordProvenanceSource, string> = {
  CITIZEN_REPORT: 'Citizen-submitted report',
  SANITATION_WORKER_OBSERVATION: 'Sanitation-worker observation',
  AI_WASTE_CLASSIFICATION: 'AI-generated classification (unverified)',
  FIELD_INSPECTOR_OBSERVATION: 'Field-inspector observation',
  OFFICIALLY_VERIFIED_FINDING: 'Officially verified finding',
  MUNICIPAL_ADMIN_DECISION: 'Municipal administrative decision',
  CORRECTIVE_ACTION_RECORD: 'Corrective-action record',
};

// ============================================================================
// SANITATION WORKER DAILY COLLECTION ACTIVITY
// ============================================================================

export type DailyCollectionOutcome =
  | 'SEGREGATED_COLLECTED'
  | 'MIXED_WASTE_COLLECTED'
  | 'PARTIALLY_COLLECTED'
  | 'MISSED_ROUTE_STOP'
  | 'BIN_OVERFLOW_CLEARED'
  | 'BIN_OVERFLOW_REPORTED';

export const DAILY_COLLECTION_OUTCOME_LABELS: Record<DailyCollectionOutcome, string> = {
  SEGREGATED_COLLECTED: 'Segregated waste collected',
  MIXED_WASTE_COLLECTED: 'Mixed-waste collection observed',
  PARTIALLY_COLLECTED: 'Partially completed beat',
  MISSED_ROUTE_STOP: 'Missed collection stop',
  BIN_OVERFLOW_CLEARED: 'Overflowing bin cleared',
  BIN_OVERFLOW_REPORTED: 'Overflowing bin flagged',
};

export interface CollectionActivityRecord {
  recordId: string;
  municipalityId: string;
  wardNumber: number;
  wardName: string;
  zoneNumber: number;
  collectionAreaId: string;
  collectionAreaName: string;
  workerUserId: string;
  workerName: string;
  workerEmail: string;
  recordedAt: string; // ISO 8601
  shiftDate: string; // YYYY-MM-DD
  outcome: DailyCollectionOutcome;
  wasteCategory: OperationalWasteCategory;
  collectionPointsCovered: number;
  segregatedPointsCount: number;
  nonSegregatedPointsCount: number;
  /** Privacy-safe non-PII point reference (e.g., "Beat-A3 / Lane 4 Junction"), never resident personal names */
  collectionPointRef?: string;
  remarks: string;
  photoEvidenceDataUrl?: string;
  provenanceSource: 'SANITATION_WORKER_OBSERVATION';
  dataClassification: DataClassification;
  isSimulated: boolean;
}

// ============================================================================
// SANITATION WORKER FIELD OBSERVATIONS
// ============================================================================

export type WorkerObservationType =
  | 'MIXED_WASTE_COLLECTION'
  | 'NON_SEGREGATION_COLLECTION_POINT'
  | 'OVERFLOWING_COMMUNITY_BIN'
  | 'MISSED_COLLECTION'
  | 'ILLEGAL_DUMPING'
  | 'RECURRING_SEGREGATION_PROBLEM'
  | 'HAZARDOUS_SANITARY_CONTAMINATION';

export const WORKER_OBSERVATION_TYPE_LABELS: Record<WorkerObservationType, string> = {
  MIXED_WASTE_COLLECTION: 'Mixed-waste collection',
  NON_SEGREGATION_COLLECTION_POINT: 'Non-segregated collection point (privacy-safe ref)',
  OVERFLOWING_COMMUNITY_BIN: 'Overflowing community bin',
  MISSED_COLLECTION: 'Missed waste collection',
  ILLEGAL_DUMPING: 'Illegal / open dumping',
  RECURRING_SEGREGATION_PROBLEM: 'Recurring segregation problem',
  HAZARDOUS_SANITARY_CONTAMINATION: 'Sanitary or hazardous contamination',
};

export type ObservationVerificationStatus =
  | 'PENDING_VERIFICATION'
  | 'VERIFIED'
  | 'REJECTED'
  | 'DUPLICATE'
  | 'CORRECTIVE_ACTION_ASSIGNED'
  | 'RESOLVED';

export interface WorkerObservationVerification {
  verifiedAt: string;
  verifiedByEmail: string;
  verifiedByName: string;
  verifiedByRole: MunicipalRole;
  decision: 'VERIFIED' | 'REJECTED' | 'DUPLICATE';
  reason: string;
  duplicateOfObservationId?: string;
}

export interface WorkerFieldObservation {
  observationId: string;
  municipalityId: string;
  wardNumber: number;
  wardName: string;
  zoneNumber: number;
  collectionAreaId?: string;
  collectionAreaName: string;
  /** Privacy-safe street/landmark/cluster reference without personal household identities */
  locationRef: string;
  observationType: WorkerObservationType;
  wasteCategory: OperationalWasteCategory;
  severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  recurringSpot: boolean;
  remarks: string;
  photoEvidenceDataUrl?: string;
  photoMimeType?: string;
  submittedByUserId: string;
  submittedByName: string;
  submittedByEmail: string;
  submittedByRole: MunicipalRole;
  submittedAt: string;
  routedToUserId: string | null;
  routedToName: string;
  routedToDesignation: string;
  routingMode: 'WARD_OFFICIAL' | 'ZONAL_ESCALATION' | 'MUNICIPAL_ESCALATION';
  verificationStatus: ObservationVerificationStatus;
  verification?: WorkerObservationVerification;
  linkedCorrectiveActionId?: string;
  provenanceSource: RecordProvenanceSource;
  dataClassification: DataClassification;
  isSimulated: boolean;
  lastUpdatedAt: string;
}

// ============================================================================
// CORRECTIVE ACTION MANAGEMENT & ESCALATIONS
// ============================================================================

export type CorrectiveActionStatus =
  | 'ASSIGNED'
  | 'IN_PROGRESS'
  | 'COMPLETED'
  | 'VERIFIED_CLOSED'
  | 'ESCALATED';

export const CORRECTIVE_ACTION_STATUS_LABELS: Record<CorrectiveActionStatus, string> = {
  ASSIGNED: 'Assigned',
  IN_PROGRESS: 'In Progress',
  COMPLETED: 'Completed (Pending Verification)',
  VERIFIED_CLOSED: 'Verified & Closed',
  ESCALATED: 'Escalated to Supervisor',
};

export interface CorrectiveActionHistoryEntry {
  id: string;
  timestamp: string;
  actorEmail: string;
  actorRole: MunicipalRole;
  action: 'CREATED' | 'STATUS_UPDATED' | 'EVIDENCE_UPLOADED' | 'ESCALATED' | 'VERIFIED_CLOSED';
  notes: string;
  previousStatus?: CorrectiveActionStatus;
  newStatus?: CorrectiveActionStatus;
}

export interface CorrectiveActionRecord {
  actionId: string;
  municipalityId: string;
  wardNumber: number;
  wardName: string;
  zoneNumber: number;
  collectionAreaName?: string;
  sourceType: 'CITIZEN_REPORT' | 'SANITATION_WORKER_OBSERVATION' | 'FIELD_INSPECTION';
  sourceRecordId: string;
  title: string;
  instructions: string;
  wasteCategory: OperationalWasteCategory;
  priority: 'LOW' | 'MEDIUM' | 'HIGH';
  assignedToUserId: string;
  assignedToName: string;
  assignedToEmail: string;
  assignedToRole: MunicipalRole;
  assignedByEmail: string;
  assignedByRole: MunicipalRole;
  assignedAt: string;
  deadlineDate: string; // YYYY-MM-DD
  status: CorrectiveActionStatus;
  beforeConditionSummary: string;
  afterConditionSummary?: string;
  completionRemarks?: string;
  completionEvidenceDataUrl?: string;
  completedAt?: string;
  verifiedByEmail?: string;
  verifiedAt?: string;
  escalatedToUserId?: string;
  escalatedToName?: string;
  escalatedToDesignation?: string;
  escalationReason?: string;
  escalatedAt?: string;
  provenanceSource: 'CORRECTIVE_ACTION_RECORD';
  dataClassification: DataClassification;
  isSimulated: boolean;
  history: CorrectiveActionHistoryEntry[];
  lastUpdatedAt: string;
}

// ============================================================================
// WARD & MUNICIPAL MONITORING AGGREGATIONS (WITH EXPLICIT DEFINITIONS)
// ============================================================================

export interface MetricDefinitionNote {
  metricKey: string;
  label: string;
  formula: string;
  dataSource: string;
  interpretationGuardrail: string;
}

export interface RecurringHotspotEntry {
  locationKey: string;
  wardNumber: number;
  wardName: string;
  collectionAreaName: string;
  observationCount: number;
  dominantCategory: string;
  openActionsCount: number;
  dataClassification: DataClassification;
}

export interface WardPerformanceRow {
  wardNumber: number;
  wardName: string;
  zoneNumber: number;
  citizenReportsCount: number;
  verifiedCitizenIssuesCount: number;
  workerObservationsCount: number;
  verifiedWorkerObservationsCount: number;
  mixedWasteObservationsCount: number;
  segregationIssuesCount: number;
  pendingVerificationCount: number;
  pendingCorrectiveActionsCount: number;
  completedCorrectiveActionsCount: number;
  resolvedCitizenIssuesCount: number;
  segregatedCollectionRatePct: number | null; // null when zero collection stops logged
  escalationPathway: WardEscalationPathway;
}

export interface WardMonitoringDashboardPayload {
  municipalityId: string;
  municipalityName: string;
  scopedWardNumbers: number[];
  includesDemoData: boolean;
  demoDataNotice: string;
  kpis: {
    totalCitizenReports: number;
    verifiedCitizenIssues: number;
    totalWorkerObservations: number;
    verifiedWorkerObservations: number;
    wasteSegregationIssues: number;
    mixedWasteObservations: number;
    pendingVerification: number;
    pendingCorrectiveActions: number;
    resolvedCitizenIssues: number;
    completedCorrectiveActions: number;
    resolvedIssuesAndActions: number;
    escalatedActions: number;
    segregatedCollectionRatePct: number | null;
  };
  hotspots: RecurringHotspotEntry[];
  wardBreakdown: WardPerformanceRow[];
  historicalTrends: {
    periodLabel: string;
    citizenReports: number;
    workerObservations: number;
    verifiedFindings: number;
    resolvedCount: number;
  }[];
  metricDefinitions: MetricDefinitionNote[];
}

export interface MunicipalOverviewDashboardPayload extends WardMonitoringDashboardPayload {
  totalWards: number;
  totalZones: number;
  activeSanitationWorkers: number;
  registeredOfficials: number;
  wardsWithoutDedicatedOfficial: number;
  correctiveActionCompletionRatePct: number | null;
  zonesSummary: {
    zoneNumber: number;
    zoneName: string;
    wardCount: number;
    citizenReports: number;
    workerObservations: number;
    pendingCorrectiveActions: number;
    escalatedCount: number;
  }[];
}

export interface PeriodicMunicipalReport {
  reportId: string;
  municipalityId: string;
  municipalityName: string;
  cadence: 'MONTHLY' | 'QUARTERLY';
  periodStart: string;
  periodEnd: string;
  generatedAt: string;
  generatedByEmail: string;
  generatedByRole: MunicipalRole;
  includesDemoData: boolean;
  demoDataDisclosure: string;
  summary: {
    totalCitizenReports: number;
    verifiedIssuesCount: number;
    workerObservationsCount: number;
    fieldInspectionsCount: number;
    correctiveActionsCreated: number;
    correctiveActionsCompleted: number;
    resolvedCitizenIssues: number;
    segregatedCollectionRatePct: number | null;
  };
  wardComparison: WardPerformanceRow[];
  recurringHotspots: RecurringHotspotEntry[];
  resourceRecommendations: string[];
  metricDefinitions: MetricDefinitionNote[];
}
