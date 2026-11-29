/**
 * Stage 3E: Dewas Municipal Waste Intelligence & Public Transparency Data Contracts.
 * Scope: Dewas Municipal Corporation, Madhya Pradesh, India (45 Wards).
 * Regulatory Baseline: Solid Waste Management Rules, 2026 (SWM 2026).
 *
 * Core Principles:
 * - Strict separation between LIVE / NON-SIMULATED data and SIMULATED WARD SANDBOX.
 * - Full source classification provenance on every metric, chart, and recommendation.
 * - Privacy-first aggregation threshold (>= 10 consented contributors for ward-level household stats).
 * - Zero unverified tonnage fabrication from scan, issue, or inspection counts.
 * - Zero GPS or IP-based geolocation inference.
 */

import {
  DataClassification,
  MunicipalDataCategory,
  MunicipalRole,
  MunicipalVerificationStatus,
  WardVerificationStatus,
} from './municipal';
import {
  FieldInspectionCategory,
  InspectionReviewStatus,
  OperationalWasteCategory,
} from './operations';
import { CivicIssueCategory } from './issues';

export const MINIMUM_HOUSEHOLD_AGGREGATION_THRESHOLD = 10;

export type IntelligenceDataMode = 'LIVE_NON_SIMULATED' | 'SIMULATED_SANDBOX';

export interface IntelligenceFilterOptions {
  mode: IntelligenceDataMode;
  startDate?: string; // YYYY-MM-DD
  endDate?: string;   // YYYY-MM-DD
  wardNumber?: number | 'ALL' | 'UNASSIGNED';
  dataClassification?: DataClassification | 'ALL';
  recordCategory?: 'ALL' | 'INSPECTIONS' | 'ISSUES' | 'DATASETS' | 'HOUSEHOLD';
  inspectionCategory?: FieldInspectionCategory | 'ALL';
  reviewStatus?: InspectionReviewStatus | 'ALL';
  issueCategory?: CivicIssueCategory | 'ALL';
}

export interface MetricProvenanceMetadata {
  title: string;
  whatIsMeasured: string;
  includedRecordsDescription: string;
  unit: string;
  reportingPeriod: string;
  sourceClassifications: DataClassification[];
  limitations: string[];
}

/**
 * Privacy-safe representation of consented household sorting / AI scan activity
 * passed into the intelligence engine. Never carries user email, phone, or household name.
 */
export interface ConsentedHouseholdActivityRecord {
  recordId: string;
  /** Pseudonymous salted/hashed contributor bucket key used ONLY to count >= 10 unique threshold */
  anonymousContributorKey: string;
  timestamp: string; // ISO 8601
  /** Voluntary self-selected municipality (defaults to dewas-dmc-mp when omitted in legacy records) */
  municipalityId?: string;
  /** Voluntary self-selected ward (null if not provided; never GPS/IP inferred) */
  voluntaryWardNumber: number | null;
  wasteCategory: OperationalWasteCategory;
  sourceClassification: 'CITIZEN_REPORTED' | 'AI_OBSERVED';
  activityType: 'AI_SCAN' | 'HOUSEHOLD_SORTING_ACTION';
  consentedForMunicipalAggregation: boolean;
}

// ============================================================================
// MODULE 1: MUNICIPAL OVERVIEW
// ============================================================================

export interface DatasetSummaryItem {
  datasetId: string;
  datasetName: string;
  category: MunicipalDataCategory;
  sourceOrganisation: string;
  dataClassification: DataClassification;
  referencePeriod: string;
  lastUpdated: string;
  verificationStatus: MunicipalVerificationStatus;
  recordsCount: number;
  measurementUnit: string;
  isHistorical: boolean;
  warnings: string[];
}

export interface MunicipalOverviewIntelligence {
  provenance: MetricProvenanceMetadata;
  dataMode: IntelligenceDataMode;
  totalRegisteredWards: number;
  accessibleWardsCount: number;
  wardsWithOperationalRecordsCount: number;
  provisionalWardsCount: number;
  verifiedWardsCount: number;

  // Distinct entity counts — NEVER conflated
  totalFieldInspections: number;
  inspectionsAwaitingReview: number;
  inspectionsReviewed: number;
  inspectionsVerifiedOfficial: number;

  totalCivicIssues: number;
  citizenReportedIssuesCount: number;
  simulatedIssuesCount: number;
  issuesAwaitingAction: number;
  issuesResolved: number;
  issuesReopened: number;
  averageResolutionHours: number | null;
  resolutionTimeSampleSize: number;
  resolutionTimeExcludedCount: number;

  // Household & Establishment distinct participation counters
  consentedHouseholdActionsCount: number;
  consentedAiScanObservationsCount: number;
  uniqueConsentedContributorsCount: number;
  householdParticipationThresholdMet: boolean;
  establishmentReportsCount: number;
  householdReportsCount: number;

  // Data-source & verification summary
  classificationBreakdown: Record<DataClassification, number>;
  datasetsSummary: DatasetSummaryItem[];
  hasLiveOperationalRecords: boolean;
}

// ============================================================================
// MODULE 2: WARD PERFORMANCE & EQUITY
// ============================================================================

export type WardDataCoverageStatus = 'SUFFICIENT_OBSERVATIONS' | 'INSUFFICIENT_DATA' | 'NO_RECORDS';

export interface WardPerformanceRow {
  wardNumber: number;
  officialWardName: string;
  administrativeIdentifier: string | null;
  zoneNumber: number;
  wardVerificationStatus: WardVerificationStatus;
  isProvisionalMapping: boolean;

  // Stage 3C Field Inspections
  inspectionsSubmitted: number;
  inspectionsReviewed: number;
  inspectionsVerifiedOfficial: number;
  collectionCompletedObs: number;
  collectionPartialObs: number;
  collectionMissedObs: number;
  mixedCollectionObs: number;

  // Stage 3D Civic Issues
  civicIssuesReported: number;
  citizenReportedIssues: number;
  simulatedIssues: number;
  openIssues: number;
  resolvedIssues: number;
  reopenedIssues: number;

  // Household segregation participation (strictly gated by >= 10 threshold)
  householdContributorsCount: number;
  householdParticipationAvailable: boolean;
  householdSortingActionsCount: number | null; // null when suppressed (< 10 contributors)
  householdSuppressionNotice: string | null;

  // Responsible equity / coverage evaluation (no raw complaint ranking)
  dataCoverageStatus: WardDataCoverageStatus;
  coverageNote: string;
  sourceClassificationsPresent: DataClassification[];
}

export interface WardEquityIntelligence {
  provenance: MetricProvenanceMetadata;
  verifiedGisBoundariesAvailable: boolean;
  gisUnavailableNotice: string;
  privacyThresholdMinContributors: number;
  wards: WardPerformanceRow[];
  unassignedWardIssuesCount: number;
  equityDisclaimer: string;
}

// ============================================================================
// MODULE 3: WASTE COMPOSITION INTELLIGENCE
// ============================================================================

export interface WasteCategoryBreakdownItem {
  category: OperationalWasteCategory;
  label: string;
  citizenReportedIssueCount: number;
  aiObservedScanCount: number;
  fieldInspectionSubmittedCount: number;
  fieldInspectionVerifiedCount: number;
  simulatedRecordCount: number;
  totalObservationsCount: number;
}

export interface HistoricalOfficialTonnageEntry {
  zoneNumber: number;
  wardRange: string;
  wetWasteTpd: number;
  dryWasteTpd: number;
  domesticHazardousTpd: number;
  totalGenerationTpd: number;
  sourceDocument: string;
  reportingPeriod: string;
  dataClassification: 'HISTORICAL_OFFICIAL';
}

export interface WasteCompositionIntelligence {
  provenance: MetricProvenanceMetadata;
  tonnageConversionPrevented: true;
  tonnageIntegrityNotice: string;
  categories: WasteCategoryBreakdownItem[];
  sourceDistribution: {
    citizenReported: number;
    aiObserved: number;
    fieldInspectionSubmitted: number;
    fieldInspectionVerifiedOfficial: number;
    simulated: number;
  };
  observationTrend: Array<{
    date: string;
    citizenReported: number;
    fieldInspections: number;
    aiObserved: number;
    simulated: number;
  }>;
  historicalOfficialBaseline: {
    available: boolean;
    datasetName: string;
    reportingPeriod: string;
    unit: string;
    disclaimer: string;
    totalTpd: number | null;
    zones: HistoricalOfficialTonnageEntry[];
  };
}

// ============================================================================
// MODULE 4: CIVIC ISSUES & WASTE HOTSPOTS
// ============================================================================

export type HotspotEvidenceLabel =
  | 'REPORTED_ISSUE_CONCENTRATION'
  | 'REPEATED_CITIZEN_REPORTS'
  | 'INSPECTION_CONFIRMED_OBSERVATION'
  | 'VERIFIED_MUNICIPAL_HOTSPOT';

export interface WasteHotspotSignal {
  signalId: string;
  wardNumber: number | null;
  wardName: string;
  localityHint: string;
  primaryCategory: CivicIssueCategory;
  evidenceLabel: HotspotEvidenceLabel;
  evidenceLabelDisplay: string;
  issueCount: number;
  openIssueCount: number;
  reopenedIssueCount: number;
  linkedInspectionCount: number;
  verifiedInspectionCount: number;
  supportingIssueIds: string[];
  supportingInspectionIds: string[];
  sourceClassifications: DataClassification[];
  justification: string;
}

export interface CivicIssuesHotspotsIntelligence {
  provenance: MetricProvenanceMetadata;
  totalIssues: number;
  citizenReportedCount: number;
  simulatedCount: number;
  pendingCount: number;
  assignedCount: number;
  actionInitiatedCount: number;
  resolvedCount: number;
  reopenedCount: number;
  rejectedCount: number;
  duplicateCount: number;
  averageResolutionHours: number | null;
  resolutionTimeSampleSize: number;
  resolutionTimeExcludedCount: number;
  byCategory: Array<{ category: CivicIssueCategory; label: string; count: number; openCount: number }>;
  byWard: Array<{ wardNumber: number | null; wardName: string; totalCount: number; openCount: number; resolvedCount: number }>;
  resolutionTrend: Array<{ date: string; submitted: number; resolved: number; reopened: number }>;
  hotspotSignals: WasteHotspotSignal[];
  geolocationNotice: string;
}

// ============================================================================
// MODULE 5: COLLECTION & FIELD OPERATIONS
// ============================================================================

export interface CollectionFieldOperationsIntelligence {
  provenance: MetricProvenanceMetadata;
  totalInspections: number;
  awaitingReviewCount: number;
  underReviewCount: number;
  actionRequiredCount: number;
  verifiedOfficialCount: number;
  rejectedCount: number;

  // Structured field observations (explicitly split into submitted vs verified)
  collectionCompletedSubmitted: number;
  collectionCompletedVerified: number;
  collectionPartialSubmitted: number;
  collectionPartialVerified: number;
  collectionMissedSubmitted: number;
  collectionMissedVerified: number;
  mixedWasteCollectionSubmitted: number;
  mixedWasteCollectionVerified: number;
  segregatedCollectionSubmitted: number;
  segregatedCollectionVerified: number;
  overflowingBinObservations: number;
  openDumpingObservations: number;

  byCategory: Array<{
    category: FieldInspectionCategory;
    label: string;
    submittedCount: number;
    verifiedCount: number;
  }>;
  byWard: Array<{
    wardNumber: number;
    wardName: string;
    submittedCount: number;
    verifiedCount: number;
    awaitingReviewCount: number;
    missedCollectionCount: number;
    mixedCollectionCount: number;
  }>;
  efficiencyDenominatorNotice: string;
}

// ============================================================================
// MODULE 6: DECISION SUPPORT & RECOMMENDED ACTIONS
// ============================================================================

export type RecommendationPatternType =
  | 'REPEATED_MISSED_COLLECTION'
  | 'RECURRING_MIXED_WASTE'
  | 'HIGH_UNRESOLVED_ISSUES'
  | 'INSPECTION_REVIEW_BACKLOG'
  | 'REPEATED_OVERFLOWING_BINS'
  | 'INSUFFICIENT_WARD_DATA'
  | 'FIELD_VERIFICATION_OR_IEC_NEEDED';

export interface DecisionSupportRecommendation {
  recommendationId: string;
  patternType: RecommendationPatternType;
  identifiedPattern: string;
  priorityLevel: 'HIGH' | 'MEDIUM' | 'LOW';
  supportingDataSummary: string;
  supportingRecordIds: string[];
  relevantWards: number[];
  sourceClassifications: DataClassification[];
  reportingPeriod: string;
  confidenceOrLimitations: string;
  suggestedAction: string;
  advisoryNotice: 'Suggested action for municipal review — not an official instruction.';
}

export interface DecisionSupportIntelligence {
  provenance: MetricProvenanceMetadata;
  recommendations: DecisionSupportRecommendation[];
  advisoryBanner: string;
}

// ============================================================================
// DATA QUALITY & COVERAGE PANEL (SECTION 12)
// ============================================================================

export interface DataGapItem {
  gapId: string;
  domain: string;
  severity: 'HIGH' | 'MEDIUM' | 'LOW';
  description: string;
  impactOnDecisions: string;
}

export interface DataQualityCoverageIntelligence {
  provenance: MetricProvenanceMetadata;
  registeredDatasetsCount: number;
  verifiedDatasetsCount: number;
  historicalDatasetsCount: number;
  citizenReportedRecordsCount: number;
  aiObservedRecordsCount: number;
  simulatedRecordsCount: number;
  recordsMissingWardCount: number;
  recordsIncompleteTimestampCount: number;
  recordsAwaitingVerificationCount: number;
  mostRecentDatasetUpdate: string | null;
  oldestDatasetReference: string | null;
  absenceOfReportsDisclaimer: string;
  datasets: DatasetSummaryItem[];
  dataGaps: DataGapItem[];
}

// ============================================================================
// COMPLETE AUTHORIZED MUNICIPAL INTELLIGENCE BUNDLE
// ============================================================================

export interface MunicipalIntelligenceBundle {
  generatedAt: string;
  actorRole: MunicipalRole;
  municipalityId: string;
  municipalityName: string;
  dataMode: IntelligenceDataMode;
  appliedFilters: IntelligenceFilterOptions;
  demonstrationDisclaimer: string;
  overview: MunicipalOverviewIntelligence;
  wardEquity: WardEquityIntelligence;
  wasteComposition: WasteCompositionIntelligence;
  issuesAndHotspots: CivicIssuesHotspotsIntelligence;
  fieldOperations: CollectionFieldOperationsIntelligence;
  decisionSupport: DecisionSupportIntelligence;
  dataQuality: DataQualityCoverageIntelligence;
}

// ============================================================================
// PUBLIC TRANSPARENCY DASHBOARD (SECTION 13 — CITIZEN SAFE)
// ============================================================================

export interface PublicTransparencyDashboardData {
  generatedAt: string;
  municipalityId: string;
  municipalityName: string;
  municipalityState?: string;
  municipalityDistrict?: string;
  dataMode: IntelligenceDataMode;
  pilotPortalDisclaimer: string;
  privacyNotice: string;
  sourceClassificationsIncluded: DataClassification[];

  // Approved aggregated issue statistics (zero individual reports, zero PII, zero tokens)
  aggregatedIssues: {
    totalReported: number;
    citizenReportedCount: number;
    simulatedCount: number;
    pendingVerificationCount?: number;
    verifiedAssignedCount?: number;
    resolvedCount: number;
    inProgressCount: number;
    rejectedCount?: number;
    duplicateCount?: number;
    reopenedCount?: number;
    resolutionRatePercent: number | null;
    averageResolutionHours: number | null;
    byCategory: Array<{ category: CivicIssueCategory; label: string; count: number }>;
  };

  // Reporting participation trend (aggregated daily counts only)
  participationTrend: Array<{
    date: string;
    reportedCount: number;
    resolvedCount: number;
  }>;

  // General ward progress ONLY where privacy threshold (>= 10 contributors) is met
  wardProgressPrivacyThreshold: number;
  wardProgressEligibleWards: Array<{
    wardNumber: number;
    wardName: string;
    consentedHouseholdActionsCount: number;
    sourceClassification: 'CITIZEN_REPORTED';
    disclaimer: string;
  }>;
  suppressedWardsCount: number;

  // Publicly approved official / historical dataset references
  publiclyApprovedDatasets: Array<{
    datasetName: string;
    sourceOrganisation: string;
    sourceDocument?: string;
    sourceUrl?: string;
    dataClassification: DataClassification;
    referencePeriod: string;
    measurementUnit: string;
    isHistorical: boolean;
  }>;

  // General SWM 2026 citizen awareness pointers (4 distinct streams)
  swmAwarenessGuidance: Array<{
    stream: string;
    binColor: string;
    summary: string;
  }>;
}
