/**
 * Stage 3E: Dewas Municipal Waste Intelligence & Decision-Support Service.
 *
 * Consolidates existing Stage 3A (Data Registry), Stage 3B (Ward Administration & RBAC),
 * Stage 3C (Ward Operations & Field Inspections), Stage 3D (Civic Waste Issues), and
 * consented privacy-safe household/AI observations without duplicating underlying records.
 *
 * Integrity & Privacy Guarantees:
 * - Server-verifiable RBAC (`MUNICIPAL_INTELLIGENCE_VIEW`) & ward jurisdiction enforcement.
 * - Strict separation between LIVE_NON_SIMULATED and SIMULATED_SANDBOX views.
 * - Minimum aggregation threshold (>= 10 unique consented contributors) for ward-level household metrics.
 * - Zero unverified tonnage fabrication from scan, issue, or inspection counts.
 * - Zero GPS or IP geolocation inference; provisional ward mappings visibly marked.
 * - Strictly separate Public Transparency Dashboard projection for citizens.
 */

import {
  DataClassification,
  hasMunicipalPermission,
  MunicipalRole,
  RegisteredDataset,
  WardMasterRecord,
} from '../../../core/types/municipal';
import {
  FieldInspectionCategory,
  FieldInspectionRecord,
  INSPECTION_CATEGORY_LABELS,
  OPERATIONAL_WASTE_CATEGORY_LABELS,
  OperationalWasteCategory,
} from '../../../core/types/operations';
import {
  CIVIC_ISSUE_CATEGORY_INFO,
  CivicIssueCategory,
  MunicipalIssueReport,
} from '../../../core/types/issues';
import {
  CivicIssuesHotspotsIntelligence,
  CollectionFieldOperationsIntelligence,
  ConsentedHouseholdActivityRecord,
  DataGapItem,
  DataQualityCoverageIntelligence,
  DatasetSummaryItem,
  DecisionSupportIntelligence,
  DecisionSupportRecommendation,
  HistoricalOfficialTonnageEntry,
  HotspotEvidenceLabel,
  IntelligenceDataMode,
  IntelligenceFilterOptions,
  MetricProvenanceMetadata,
  MINIMUM_HOUSEHOLD_AGGREGATION_THRESHOLD,
  MunicipalIntelligenceBundle,
  MunicipalOverviewIntelligence,
  PublicTransparencyDashboardData,
  WardDataCoverageStatus,
  WardEquityIntelligence,
  WardPerformanceRow,
  WasteCategoryBreakdownItem,
  WasteCompositionIntelligence,
  WasteHotspotSignal,
} from '../../../core/types/intelligence';
import { municipalDataRegistry } from '../../../core/services/MunicipalDataRegistry';
import {
  AUTHORIZED_PLATFORM_OWNER_EMAIL,
  municipalAdministration,
} from '../../../core/services/MunicipalAdministrationService';
import { wardOperations } from '../operations/WardOperationsService';
import { civicIssuesService } from '../issues/CivicIssuesService';

const ALL_WASTE_CATEGORIES: OperationalWasteCategory[] = [
  'wet',
  'dry',
  'sanitary',
  'domestic_hazardous',
  'special_care',
  'mixed',
  'unclassified',
];

const HOTSPOT_LABEL_DISPLAY: Record<HotspotEvidenceLabel, string> = {
  REPORTED_ISSUE_CONCENTRATION: 'Reported issue concentration',
  REPEATED_CITIZEN_REPORTS: 'Repeated citizen reports',
  INSPECTION_CONFIRMED_OBSERVATION: 'Inspection-confirmed observation',
  VERIFIED_MUNICIPAL_HOTSPOT: 'Verified municipal hotspot',
};

const ADVISORY_NOTICE = 'Suggested action for municipal review — not an official instruction.' as const;

const DEMONSTRATION_DISCLAIMER =
  'Competition Pilot Demonstration — Dewas Municipal Waste Intelligence (45 Wards, SWM Rules 2026). ' +
  'Not officially adopted, authorized, or live-integrated with Dewas Municipal Corporation.';

function isValidIsoTimestamp(ts?: string | null): boolean {
  if (!ts || typeof ts !== 'string') return false;
  const ms = Date.parse(ts);
  return !Number.isNaN(ms) && ms > 0;
}

function toDayKey(ts?: string | null): string | null {
  if (!isValidIsoTimestamp(ts)) return null;
  return new Date(ts as string).toISOString().slice(0, 10);
}

function parseDateRangeBounds(startDate?: string, endDate?: string): { startMs: number; endMs: number } {
  let startMs = 0;
  if (startDate && startDate.trim()) {
    const parsed = startDate.includes('T')
      ? Date.parse(startDate)
      : Date.parse(`${startDate.trim()}T00:00:00.000Z`);
    if (!Number.isNaN(parsed)) startMs = parsed;
  }

  let endMs = Number.MAX_SAFE_INTEGER;
  if (endDate && endDate.trim()) {
    const parsed = endDate.includes('T')
      ? Date.parse(endDate)
      : Date.parse(`${endDate.trim()}T23:59:59.999Z`);
    if (!Number.isNaN(parsed)) endMs = parsed;
  }

  return { startMs, endMs };
}

function formatReportingPeriod(startDate?: string, endDate?: string): string {
  if (startDate && endDate) return `${startDate} to ${endDate}`;
  if (startDate) return `From ${startDate} onwards`;
  if (endDate) return `Up to ${endDate}`;
  return 'All available records in selected mode';
}

function isSimulatedInspection(insp: FieldInspectionRecord): boolean {
  return Boolean(insp.isSimulated || insp.dataClassification === 'SIMULATED');
}

function isSimulatedIssue(iss: MunicipalIssueReport): boolean {
  return Boolean(iss.isSimulated || iss.dataClassification === 'SIMULATED');
}

function computeSafeResolutionTime(issues: MunicipalIssueReport[]): {
  averageHours: number | null;
  sampleSize: number;
  excludedCount: number;
} {
  let sumHours = 0;
  let sampleSize = 0;
  let excludedCount = 0;

  for (const iss of issues) {
    if (iss.currentStatus !== 'RESOLVED') continue;
    const subTs = iss.submittedAt;
    const resTs = iss.resolutionDetails?.resolvedAt;

    if (!isValidIsoTimestamp(subTs) || !isValidIsoTimestamp(resTs)) {
      excludedCount++;
      continue;
    }

    const diffMs = Date.parse(resTs!) - Date.parse(subTs);
    if (diffMs < 0) {
      excludedCount++;
      continue;
    }

    sumHours += diffMs / (1000 * 60 * 60);
    sampleSize++;
  }

  return {
    averageHours: sampleSize > 0 ? Math.round((sumHours / sampleSize) * 10) / 10 : null,
    sampleSize,
    excludedCount,
  };
}

export class MunicipalIntelligenceService {
  /**
   * Authoritative role & jurisdiction-scoped intelligence bundle for municipal personnel.
   * Strictly denies CITIZEN access and enforces ward boundaries for Ward Officers & Sanitary Inspectors.
   */
  public getMunicipalIntelligence(
    actorEmail: string,
    rawFilters?: Partial<IntelligenceFilterOptions>,
    consentedHouseholdActivity: ConsentedHouseholdActivityRecord[] = []
  ): MunicipalIntelligenceBundle {
    municipalDataRegistry.initialize();
    municipalAdministration.initialize();
    wardOperations.initialize();
    civicIssuesService.initialize();

    const actorRole: MunicipalRole = municipalAdministration.getUserRoleByEmail(actorEmail);
    if (!hasMunicipalPermission(actorRole, 'MUNICIPAL_INTELLIGENCE_VIEW')) {
      throw new Error(
        `Forbidden: Role '${actorRole}' is not authorized to access internal Municipal Waste Intelligence analytics.`
      );
    }

    const mode: IntelligenceDataMode =
      rawFilters?.mode === 'SIMULATED_SANDBOX' ? 'SIMULATED_SANDBOX' : 'LIVE_NON_SIMULATED';

    if (mode === 'SIMULATED_SANDBOX' && !hasMunicipalPermission(actorRole, 'MUNICIPAL_SIMULATED_SANDBOX_VIEW')) {
      throw new Error(`Forbidden: Role '${actorRole}' is not authorized to inspect the Simulated Ward Sandbox.`);
    }

    const filters: IntelligenceFilterOptions = {
      mode,
      startDate: rawFilters?.startDate?.trim() || undefined,
      endDate: rawFilters?.endDate?.trim() || undefined,
      wardNumber: rawFilters?.wardNumber ?? 'ALL',
      dataClassification: rawFilters?.dataClassification ?? 'ALL',
      recordCategory: rawFilters?.recordCategory ?? 'ALL',
      inspectionCategory: rawFilters?.inspectionCategory ?? 'ALL',
      reviewStatus: rawFilters?.reviewStatus ?? 'ALL',
      issueCategory: rawFilters?.issueCategory ?? 'ALL',
    };

    // Enforce ward-level filter restriction if caller attempts to filter an out-of-jurisdiction ward
    if (typeof filters.wardNumber === 'number') {
      if (!municipalAdministration.canUserAccessWardNumber(actorEmail, filters.wardNumber)) {
        throw new Error(
          `Unauthorized: Role '${actorRole}' does not have jurisdiction over Ward ${filters.wardNumber}.`
        );
      }
    }
    if (
      filters.wardNumber === 'UNASSIGNED' &&
      actorRole !== 'PLATFORM_OWNER' &&
      actorRole !== 'MUNICIPAL_ADMIN'
    ) {
      throw new Error(
        `Unauthorized: Role '${actorRole}' cannot access unassigned-ward records outside assigned ward jurisdiction.`
      );
    }

    const profile = municipalAdministration.getMunicipalityProfile();
    const allWards: WardMasterRecord[] = municipalAdministration.getAllWards();
    const accessibleWards = allWards.filter((w) =>
      municipalAdministration.canUserAccessWardNumber(actorEmail, w.wardNumber)
    );
    const accessibleWardSet = new Set(accessibleWards.map((w) => w.wardNumber));

    const { startMs, endMs } = parseDateRangeBounds(filters.startDate, filters.endDate);
    const reportingPeriod = formatReportingPeriod(filters.startDate, filters.endDate);

    // ----------------------------------------------------------------------
    // 1. Pull datasets from Stage 3A (no duplication)
    // ----------------------------------------------------------------------
    const allDatasets = municipalDataRegistry.getAllDatasets();
    const datasetsForMode = allDatasets.filter((ds) => {
      if (mode === 'SIMULATED_SANDBOX') {
        return (
          ds.dataClassification === 'SIMULATED' ||
          ds.dataClassification === 'VERIFIED_OFFICIAL' ||
          ds.dataClassification === 'HISTORICAL_OFFICIAL' ||
          ds.dataClassification === 'ESTIMATED'
        );
      }
      return ds.dataClassification !== 'SIMULATED';
    });
    const datasetSummaries = datasetsForMode.map((ds) => this.buildDatasetSummary(ds));

    // ----------------------------------------------------------------------
    // 2. Pull Stage 3C Field Inspections (strictly jurisdiction- & mode-scoped)
    // ----------------------------------------------------------------------
    const rawInspections = wardOperations.getInspections(actorEmail);
    const modeInspections = rawInspections.filter((insp) =>
      mode === 'SIMULATED_SANDBOX' ? isSimulatedInspection(insp) : !isSimulatedInspection(insp)
    );

    const filteredInspections = modeInspections.filter((insp) => {
      if (filters.recordCategory && filters.recordCategory !== 'ALL' && filters.recordCategory !== 'INSPECTIONS') {
        return false;
      }
      if (typeof filters.wardNumber === 'number' && insp.wardNumber !== filters.wardNumber) return false;
      if (filters.wardNumber === 'UNASSIGNED') return false;
      if (filters.dataClassification && filters.dataClassification !== 'ALL' && insp.dataClassification !== filters.dataClassification) {
        return false;
      }
      if (filters.inspectionCategory && filters.inspectionCategory !== 'ALL' && insp.category !== filters.inspectionCategory) {
        return false;
      }
      if (filters.reviewStatus && filters.reviewStatus !== 'ALL' && insp.reviewStatus !== filters.reviewStatus) {
        return false;
      }
      if (isValidIsoTimestamp(insp.inspectionTimestamp)) {
        const ts = Date.parse(insp.inspectionTimestamp);
        if (ts < startMs || ts > endMs) return false;
      } else if (filters.startDate || filters.endDate) {
        return false;
      }
      return true;
    });

    // ----------------------------------------------------------------------
    // 3. Pull Stage 3D Civic Issues (strictly jurisdiction- & mode-scoped)
    // ----------------------------------------------------------------------
    const rawIssues = civicIssuesService.getIssues(actorEmail);
    const modeIssues = rawIssues.filter((iss) =>
      mode === 'SIMULATED_SANDBOX' ? isSimulatedIssue(iss) : !isSimulatedIssue(iss)
    );

    const filteredIssues = modeIssues.filter((iss) => {
      if (filters.recordCategory && filters.recordCategory !== 'ALL' && filters.recordCategory !== 'ISSUES') {
        return false;
      }
      if (typeof filters.wardNumber === 'number' && iss.wardNumber !== filters.wardNumber) return false;
      if (filters.wardNumber === 'UNASSIGNED' && iss.wardNumber !== null) return false;
      if (filters.dataClassification && filters.dataClassification !== 'ALL' && iss.dataClassification !== filters.dataClassification) {
        return false;
      }
      if (filters.issueCategory && filters.issueCategory !== 'ALL' && iss.category !== filters.issueCategory) {
        return false;
      }
      if (isValidIsoTimestamp(iss.submittedAt)) {
        const ts = Date.parse(iss.submittedAt);
        if (ts < startMs || ts > endMs) return false;
      } else if (filters.startDate || filters.endDate) {
        return false;
      }
      return true;
    });

    // ----------------------------------------------------------------------
    // 4. Filter Consented Household / AI Activity (strictly LIVE mode only, never leaks PII)
    // ----------------------------------------------------------------------
    const filteredHousehold: ConsentedHouseholdActivityRecord[] =
      mode === 'SIMULATED_SANDBOX'
        ? [] // Simulated sandbox strictly separates live citizen/AI telemetry
        : consentedHouseholdActivity.filter((rec) => {
            if (!rec.consentedForMunicipalAggregation) return false;
            if (filters.recordCategory && filters.recordCategory !== 'ALL' && filters.recordCategory !== 'HOUSEHOLD') {
              return false;
            }
            if (rec.voluntaryWardNumber !== null && !accessibleWardSet.has(rec.voluntaryWardNumber)) {
              return false;
            }
            if (
              rec.voluntaryWardNumber === null &&
              actorRole !== 'PLATFORM_OWNER' &&
              actorRole !== 'MUNICIPAL_ADMIN'
            ) {
              return false;
            }
            if (typeof filters.wardNumber === 'number' && rec.voluntaryWardNumber !== filters.wardNumber) {
              return false;
            }
            if (filters.wardNumber === 'UNASSIGNED' && rec.voluntaryWardNumber !== null) {
              return false;
            }
            if (
              filters.dataClassification &&
              filters.dataClassification !== 'ALL' &&
              rec.sourceClassification !== filters.dataClassification
            ) {
              return false;
            }
            if (isValidIsoTimestamp(rec.timestamp)) {
              const ts = Date.parse(rec.timestamp);
              if (ts < startMs || ts > endMs) return false;
            } else if (filters.startDate || filters.endDate) {
              return false;
            }
            return true;
          });

    // ----------------------------------------------------------------------
    // 5. Build all 7 Intelligence Modules
    // ----------------------------------------------------------------------
    const overview = this.buildOverview(
      mode,
      reportingPeriod,
      allWards,
      accessibleWards,
      filteredInspections,
      filteredIssues,
      filteredHousehold,
      datasetSummaries
    );

    const wardEquity = this.buildWardEquity(
      mode,
      reportingPeriod,
      accessibleWards,
      allDatasets,
      filteredInspections,
      filteredIssues,
      filteredHousehold,
      filters.wardNumber
    );

    const wasteComposition = this.buildWasteComposition(
      mode,
      reportingPeriod,
      allDatasets,
      filteredInspections,
      filteredIssues,
      filteredHousehold
    );

    const issuesAndHotspots = this.buildIssuesAndHotspots(
      mode,
      reportingPeriod,
      filteredIssues,
      filteredInspections
    );

    const fieldOperations = this.buildFieldOperations(
      mode,
      reportingPeriod,
      filteredInspections
    );

    const decisionSupport = this.buildDecisionSupport(
      mode,
      reportingPeriod,
      accessibleWards,
      filteredInspections,
      filteredIssues,
      wardEquity
    );

    const dataQuality = this.buildDataQuality(
      mode,
      reportingPeriod,
      allDatasets,
      datasetSummaries,
      rawInspections,
      rawIssues,
      consentedHouseholdActivity
    );

    return {
      generatedAt: new Date().toISOString(),
      actorRole,
      municipalityId: profile.municipalityId,
      municipalityName: profile.municipalityName,
      dataMode: mode,
      appliedFilters: filters,
      demonstrationDisclaimer: DEMONSTRATION_DISCLAIMER,
      overview,
      wardEquity,
      wasteComposition,
      issuesAndHotspots,
      fieldOperations,
      decisionSupport,
      dataQuality,
    };
  }

  /**
   * Public Transparency Dashboard (Section 13) — Citizen-Safe Projection.
   * Excludes ALL household IDs, individual citizen reports, personal contact info,
   * internal remarks, staff names/emails, raw photos, tracking tokens, internal audits,
   * and unverified ward rankings.
   */
  public getPublicTransparencyDashboard(
    mode: IntelligenceDataMode = 'LIVE_NON_SIMULATED',
    consentedHouseholdActivity: ConsentedHouseholdActivityRecord[] = [],
    municipalityId?: string
  ): PublicTransparencyDashboardData {
    municipalDataRegistry.initialize();
    municipalAdministration.initialize();
    civicIssuesService.initialize();

    const targetMunicipalityId =
      typeof municipalityId === 'string' && municipalityId.trim()
        ? municipalityId.trim().toLowerCase()
        : 'dewas-dmc-mp';

    const profile = municipalAdministration.getMunicipalityById(targetMunicipalityId);
    if (!profile) {
      throw new Error(`NotFound: Municipality '${targetMunicipalityId}' is not registered.`);
    }

    const allWards = municipalAdministration.getAllWards(targetMunicipalityId);
    const wardNameMap = new Map(allWards.map((w) => [w.wardNumber, w.officialWardName]));

    // Internal system-level aggregation strictly scoped to the selected municipality (never exposes individual records!)
    const allIssues = civicIssuesService.getIssues(AUTHORIZED_PLATFORM_OWNER_EMAIL, {
      municipalityId: targetMunicipalityId,
    });
    const scopedIssues = allIssues.filter((iss) =>
      mode === 'SIMULATED_SANDBOX' ? isSimulatedIssue(iss) : !isSimulatedIssue(iss)
    );

    const citizenReportedCount = scopedIssues.filter((i) => i.dataClassification === 'CITIZEN_REPORTED').length;
    const simulatedCount = scopedIssues.filter((i) => i.dataClassification === 'SIMULATED').length;
    const resolvedCount = scopedIssues.filter((i) => i.currentStatus === 'RESOLVED').length;
    const inProgressCount = scopedIssues.filter(
      (i) =>
        i.currentStatus === 'SUBMITTED' ||
        i.currentStatus === 'RECEIVED' ||
        i.currentStatus === 'UNDER_REVIEW' ||
        i.currentStatus === 'ASSIGNED' ||
        i.currentStatus === 'ACTION_INITIATED' ||
        i.currentStatus === 'REOPENED'
    ).length;
    const pendingVerificationCount = scopedIssues.filter(
      (i) => i.currentStatus === 'SUBMITTED' || i.currentStatus === 'RECEIVED'
    ).length;
    const verifiedAssignedCount = scopedIssues.filter(
      (i) => i.currentStatus === 'ASSIGNED' || i.currentStatus === 'ACTION_INITIATED'
    ).length;
    const reopenedCount = scopedIssues.filter((i) => i.currentStatus === 'REOPENED').length;
    const rejectedCount = scopedIssues.filter((i) => i.currentStatus === 'REJECTED').length;
    const duplicateCount = scopedIssues.filter((i) => i.currentStatus === 'DUPLICATE').length;

    const resolutionStats = computeSafeResolutionTime(scopedIssues);
    const nonDuplicateOrRejected = scopedIssues.filter(
      (i) => i.currentStatus !== 'DUPLICATE' && i.currentStatus !== 'REJECTED'
    ).length;

    const resolutionRatePercent =
      nonDuplicateOrRejected > 0
        ? Math.round((resolvedCount / nonDuplicateOrRejected) * 1000) / 10
        : null;

    // Aggregated category counts only
    const categoryCounts = new Map<CivicIssueCategory, number>();
    for (const iss of scopedIssues) {
      categoryCounts.set(iss.category, (categoryCounts.get(iss.category) || 0) + 1);
    }
    const byCategory = Array.from(categoryCounts.entries())
      .map(([category, count]) => ({
        category,
        label: CIVIC_ISSUE_CATEGORY_INFO[category]?.label || category,
        count,
      }))
      .sort((a, b) => b.count - a.count);

    // Daily aggregated participation trend (zero individual entries)
    const dayMap = new Map<string, { reportedCount: number; resolvedCount: number }>();
    for (const iss of scopedIssues) {
      const subDay = toDayKey(iss.submittedAt);
      if (subDay) {
        const cur = dayMap.get(subDay) || { reportedCount: 0, resolvedCount: 0 };
        cur.reportedCount++;
        dayMap.set(subDay, cur);
      }
      if (iss.currentStatus === 'RESOLVED' && iss.resolutionDetails?.resolvedAt) {
        const resDay = toDayKey(iss.resolutionDetails.resolvedAt);
        if (resDay) {
          const cur = dayMap.get(resDay) || { reportedCount: 0, resolvedCount: 0 };
          cur.resolvedCount++;
          dayMap.set(resDay, cur);
        }
      }
    }

    // Include continuous zero-activity calendar dates within the detected reporting period
    if (dayMap.size > 0) {
      const sortedKeys = Array.from(dayMap.keys()).sort();
      const firstDateStr = sortedKeys[0];
      const lastDateStr = sortedKeys[sortedKeys.length - 1];
      const cur = new Date(`${firstDateStr}T00:00:00.000Z`);
      const end = new Date(`${lastDateStr}T00:00:00.000Z`);
      while (cur <= end) {
        const dStr = cur.toISOString().slice(0, 10);
        if (!dayMap.has(dStr)) {
          dayMap.set(dStr, { reportedCount: 0, resolvedCount: 0 });
        }
        cur.setUTCDate(cur.getUTCDate() + 1);
      }
    }

    const participationTrend = Array.from(dayMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, counts]) => ({ date, ...counts }));

    // Privacy-threshold-gated ward progress (>= 10 unique consented contributors), scoped to selected municipality
    const wardContributors = new Map<number, Set<string>>();
    const wardActionCounts = new Map<number, number>();
    if (mode === 'LIVE_NON_SIMULATED') {
      for (const rec of consentedHouseholdActivity) {
        const recMuni = rec.municipalityId || 'dewas-dmc-mp';
        if (recMuni !== targetMunicipalityId) continue;
        if (!rec.consentedForMunicipalAggregation || rec.voluntaryWardNumber === null) continue;
        if (rec.activityType !== 'HOUSEHOLD_SORTING_ACTION') continue;
        if (!wardContributors.has(rec.voluntaryWardNumber)) {
          wardContributors.set(rec.voluntaryWardNumber, new Set());
        }
        wardContributors.get(rec.voluntaryWardNumber)!.add(rec.anonymousContributorKey);
        wardActionCounts.set(rec.voluntaryWardNumber, (wardActionCounts.get(rec.voluntaryWardNumber) || 0) + 1);
      }
    }

    const wardProgressEligibleWards: PublicTransparencyDashboardData['wardProgressEligibleWards'] = [];
    let suppressedWardsCount = 0;
    for (const [wardNum, contributors] of wardContributors.entries()) {
      if (contributors.size >= MINIMUM_HOUSEHOLD_AGGREGATION_THRESHOLD) {
        wardProgressEligibleWards.push({
          wardNumber: wardNum,
          wardName: wardNameMap.get(wardNum) || `Ward ${wardNum}`,
          consentedHouseholdActionsCount: wardActionCounts.get(wardNum) || 0,
          sourceClassification: 'CITIZEN_REPORTED',
          disclaimer:
            'Aggregated self-reported household sorting actions from >= 10 consented participants. Not an independently verified municipal audit.',
        });
      } else {
        suppressedWardsCount++;
      }
    }
    wardProgressEligibleWards.sort((a, b) => a.wardNumber - b.wardNumber);

    // Publicly approved official / historical datasets filtered to the selected municipality
    const muniNameLower = profile.municipalityName.toLowerCase();
    const muniDistrictLower = (profile.district || '').toLowerCase();
    const muniIdLower = profile.municipalityId.toLowerCase();

    const approvedDatasets = municipalDataRegistry
      .getAllDatasets()
      .filter((ds) => {
        if (
          ds.verificationStatus !== 'VERIFIED' ||
          (ds.dataClassification !== 'VERIFIED_OFFICIAL' && ds.dataClassification !== 'HISTORICAL_OFFICIAL')
        ) {
          return false;
        }
        const coverage = (ds.geographicCoverage || '').toLowerCase();
        const dsIdLower = (ds.datasetId || '').toLowerCase();
        return (
          coverage.includes(muniNameLower) ||
          (muniDistrictLower.length > 0 && coverage.includes(muniDistrictLower)) ||
          dsIdLower.startsWith(`${muniIdLower}-`) ||
          (muniIdLower === 'dewas-dmc-mp' && dsIdLower.startsWith('dewas-'))
        );
      })
      .map((ds) => ({
        datasetName: ds.datasetName,
        sourceOrganisation: ds.sourceOrganisation,
        sourceDocument: ds.sourceDocument || undefined,
        sourceUrl: ds.sourceUrl && /^https?:\/\//i.test(ds.sourceUrl) ? ds.sourceUrl : undefined,
        dataClassification: ds.dataClassification,
        referencePeriod: `${ds.reportingPeriodStart} to ${ds.reportingPeriodEnd}`,
        measurementUnit: ds.measurementUnit,
        isHistorical: ds.dataClassification === 'HISTORICAL_OFFICIAL',
      }));

    const sourceClassificationsIncluded = Array.from(
      new Set<DataClassification>([
        ...(mode === 'SIMULATED_SANDBOX' ? (['SIMULATED'] as DataClassification[]) : []),
        ...(citizenReportedCount > 0 ? (['CITIZEN_REPORTED'] as DataClassification[]) : []),
        ...approvedDatasets.map((d) => d.dataClassification),
      ])
    );

    return {
      generatedAt: new Date().toISOString(),
      municipalityId: profile.municipalityId,
      municipalityName: profile.municipalityName,
      municipalityState: profile.state,
      municipalityDistrict: profile.district,
      dataMode: mode,
      pilotPortalDisclaimer:
        `Public Competition Pilot Demonstration for ${profile.municipalityName} (SWM Rules 2026). This is NOT an official ${profile.municipalityName} government portal.`,
      privacyNotice:
        `Privacy-Protected Aggregated View: Zero household identities, personal contacts, individual complaints, internal municipal remarks, staff details, photographs, tracking tokens, or internal audit logs are exposed. Ward-level household stats require at least ${MINIMUM_HOUSEHOLD_AGGREGATION_THRESHOLD} consented contributors.`,
      sourceClassificationsIncluded,
      aggregatedIssues: {
        totalReported: scopedIssues.length,
        citizenReportedCount,
        simulatedCount,
        pendingVerificationCount,
        verifiedAssignedCount,
        resolvedCount,
        inProgressCount,
        rejectedCount,
        duplicateCount,
        reopenedCount,
        resolutionRatePercent,
        averageResolutionHours: resolutionStats.averageHours,
        byCategory,
      },
      participationTrend,
      wardProgressPrivacyThreshold: MINIMUM_HOUSEHOLD_AGGREGATION_THRESHOLD,
      wardProgressEligibleWards,
      suppressedWardsCount,
      publiclyApprovedDatasets: approvedDatasets,
      swmAwarenessGuidance: [
        {
          stream: 'Wet Waste – Biodegradable',
          binColor: 'Green Bin / Wet Container (varies by ULB)',
          summary:
            'Fruit and vegetable peels, cooked food scraps, tea leaves, flowers, and garden trimmings. Drain excess liquid and keep free of plastic bags for composting.',
        },
        {
          stream: 'Dry Waste – Recyclable',
          binColor: 'Blue Bin / Dry Container (varies by ULB)',
          summary:
            'Clean, dry paper, cardboard, plastics, glass bottles, and metal cans. Rinse food residue and keep dry before handover for recycling.',
        },
        {
          stream: 'Sanitary Waste',
          binColor: 'Wrapped & Marked with Red Cross',
          summary:
            'Sanitary pads, diapers, condoms, and soiled bandages. Wrap securely in newspaper or biodegradable pouches and mark clearly with a red cross for separate collection.',
        },
        {
          stream: 'Special Care Waste',
          binColor: 'Isolated Special-Care / Domestic Hazardous Container',
          summary:
            'Used batteries, CFL/LED bulbs, expired medicines, paint cans, e-waste, and sharp broken glass. Keep strictly isolated from wet/dry waste and hand over to authorized collection points.',
        },
      ],
    };
  }

  // ==========================================================================
  // PRIVATE BUILDERS FOR EACH INTELLIGENCE MODULE
  // ==========================================================================

  private buildDatasetSummary(ds: RegisteredDataset): DatasetSummaryItem {
    const warnings: string[] = [];
    const isHistorical = ds.dataClassification === 'HISTORICAL_OFFICIAL';
    if (isHistorical) {
      warnings.push(
        `Historical official reference (${ds.reportingPeriodStart} to ${ds.reportingPeriodEnd}) — must not be represented as current live data.`
      );
    }
    if (ds.verificationStatus !== 'VERIFIED') {
      warnings.push(`Dataset verification status is ${ds.verificationStatus}; not yet certified for statutory reporting.`);
    }
    if (!ds.recordsCount || ds.recordsCount === 0) {
      warnings.push('No tabular records currently ingested for this dataset.');
    }
    const lastUpdMs = Date.parse(ds.lastUpdated || ds.uploadedAt);
    const ageDays = Number.isNaN(lastUpdMs) ? null : Math.floor((Date.now() - lastUpdMs) / (1000 * 60 * 60 * 24));
    if (ageDays !== null && ageDays > 365 && !isHistorical) {
      warnings.push(`Metadata last updated ${ageDays} days ago; freshness review recommended.`);
    }

    return {
      datasetId: ds.datasetId,
      datasetName: ds.datasetName,
      category: ds.category,
      sourceOrganisation: ds.sourceOrganisation,
      dataClassification: ds.dataClassification,
      referencePeriod: `${ds.reportingPeriodStart} to ${ds.reportingPeriodEnd}`,
      lastUpdated: ds.lastUpdated || ds.uploadedAt,
      verificationStatus: ds.verificationStatus,
      recordsCount: ds.recordsCount || 0,
      measurementUnit: ds.measurementUnit,
      isHistorical,
      warnings,
    };
  }

  private buildOverview(
    mode: IntelligenceDataMode,
    reportingPeriod: string,
    allWards: WardMasterRecord[],
    accessibleWards: WardMasterRecord[],
    inspections: FieldInspectionRecord[],
    issues: MunicipalIssueReport[],
    householdRecords: ConsentedHouseholdActivityRecord[],
    datasetsSummary: DatasetSummaryItem[]
  ): MunicipalOverviewIntelligence {
    const wardsWithRecords = new Set<number>();
    inspections.forEach((i) => wardsWithRecords.add(i.wardNumber));
    issues.forEach((i) => {
      if (i.wardNumber !== null) wardsWithRecords.add(i.wardNumber);
    });
    householdRecords.forEach((h) => {
      if (h.voluntaryWardNumber !== null) wardsWithRecords.add(h.voluntaryWardNumber);
    });

    const classificationBreakdown: Record<DataClassification, number> = {
      VERIFIED_OFFICIAL: 0,
      HISTORICAL_OFFICIAL: 0,
      CITIZEN_REPORTED: 0,
      AI_OBSERVED: 0,
      ESTIMATED: 0,
      SIMULATED: 0,
    };

    for (const insp of inspections) {
      classificationBreakdown[insp.dataClassification] =
        (classificationBreakdown[insp.dataClassification] || 0) + 1;
    }
    for (const iss of issues) {
      classificationBreakdown[iss.dataClassification] =
        (classificationBreakdown[iss.dataClassification] || 0) + 1;
    }
    for (const hh of householdRecords) {
      classificationBreakdown[hh.sourceClassification] =
        (classificationBreakdown[hh.sourceClassification] || 0) + 1;
    }

    const resolutionStats = computeSafeResolutionTime(issues);
    const uniqueContributors = new Set(householdRecords.map((h) => h.anonymousContributorKey));
    const householdActions = householdRecords.filter((h) => h.activityType === 'HOUSEHOLD_SORTING_ACTION');
    const aiScans = householdRecords.filter((h) => h.activityType === 'AI_SCAN');

    const establishmentReportsCount = issues.filter((i) => i.reportingEntityType !== 'CITIZEN_HOUSEHOLD').length;
    const householdReportsCount = issues.filter((i) => i.reportingEntityType === 'CITIZEN_HOUSEHOLD').length;

    const sourceClassifications = (Object.keys(classificationBreakdown) as DataClassification[]).filter(
      (k) => classificationBreakdown[k] > 0
    );

    const hasLiveOperationalRecords =
      inspections.length > 0 || issues.length > 0 || householdRecords.length > 0;

    return {
      provenance: {
        title: 'Municipal Executive Overview',
        whatIsMeasured:
          'Jurisdiction-scoped counts of registered wards, Stage 3C field inspections, Stage 3D civic issues, and consented household segregation activity.',
        includedRecordsDescription:
          mode === 'SIMULATED_SANDBOX'
            ? 'Includes ONLY explicitly simulated demonstration sandbox records.'
            : 'Includes ONLY non-simulated records (verified official, historical official, citizen-reported, and consented AI-observed records).',
        unit: 'Distinct Record Counts (Wards / Inspections / Issues / Actions)',
        reportingPeriod,
        sourceClassifications:
          sourceClassifications.length > 0
            ? sourceClassifications
            : mode === 'SIMULATED_SANDBOX'
            ? ['SIMULATED']
            : ['VERIFIED_OFFICIAL', 'HISTORICAL_OFFICIAL'],
        limitations: [
          'Counts of civic reports, field inspections, household actions, and establishment reports are strictly separate and non-interchangeable.',
          'Citizen self-reported sorting actions do not represent independently verified municipal performance.',
          'Absence of operational records in a ward does not indicate absence of waste-management issues.',
        ],
      },
      dataMode: mode,
      totalRegisteredWards: allWards.length,
      accessibleWardsCount: accessibleWards.length,
      wardsWithOperationalRecordsCount: wardsWithRecords.size,
      provisionalWardsCount: accessibleWards.filter((w) => w.verificationStatus === 'PROVISIONAL').length,
      verifiedWardsCount: accessibleWards.filter((w) => w.verificationStatus === 'VERIFIED').length,

      totalFieldInspections: inspections.length,
      inspectionsAwaitingReview: inspections.filter((i) => i.reviewStatus === 'PENDING_REVIEW').length,
      inspectionsReviewed: inspections.filter((i) => i.reviewStatus !== 'PENDING_REVIEW').length,
      inspectionsVerifiedOfficial: inspections.filter(
        (i) => i.reviewStatus === 'VERIFIED' && i.dataClassification === 'VERIFIED_OFFICIAL'
      ).length,

      totalCivicIssues: issues.length,
      citizenReportedIssuesCount: issues.filter((i) => i.dataClassification === 'CITIZEN_REPORTED').length,
      simulatedIssuesCount: issues.filter((i) => i.dataClassification === 'SIMULATED').length,
      issuesAwaitingAction: issues.filter(
        (i) =>
          i.currentStatus === 'SUBMITTED' ||
          i.currentStatus === 'RECEIVED' ||
          i.currentStatus === 'UNDER_REVIEW' ||
          i.currentStatus === 'ASSIGNED' ||
          i.currentStatus === 'REOPENED'
      ).length,
      issuesResolved: issues.filter((i) => i.currentStatus === 'RESOLVED').length,
      issuesReopened: issues.filter((i) => i.currentStatus === 'REOPENED').length,
      averageResolutionHours: resolutionStats.averageHours,
      resolutionTimeSampleSize: resolutionStats.sampleSize,
      resolutionTimeExcludedCount: resolutionStats.excludedCount,

      consentedHouseholdActionsCount: householdActions.length,
      consentedAiScanObservationsCount: aiScans.length,
      uniqueConsentedContributorsCount: uniqueContributors.size,
      householdParticipationThresholdMet:
        uniqueContributors.size >= MINIMUM_HOUSEHOLD_AGGREGATION_THRESHOLD,
      establishmentReportsCount,
      householdReportsCount,

      classificationBreakdown,
      datasetsSummary,
      hasLiveOperationalRecords,
    };
  }

  private buildWardEquity(
    mode: IntelligenceDataMode,
    reportingPeriod: string,
    accessibleWards: WardMasterRecord[],
    allDatasets: RegisteredDataset[],
    inspections: FieldInspectionRecord[],
    issues: MunicipalIssueReport[],
    householdRecords: ConsentedHouseholdActivityRecord[],
    wardFilter?: number | 'ALL' | 'UNASSIGNED'
  ): WardEquityIntelligence {
    const gisDataset = allDatasets.find(
      (d) =>
        d.category === 'WARD_BOUNDARIES_GIS' &&
        d.verificationStatus === 'VERIFIED' &&
        d.dataClassification === 'VERIFIED_OFFICIAL' &&
        d.recordsCount > 0
    );

    const wardsToInclude =
      typeof wardFilter === 'number'
        ? accessibleWards.filter((w) => w.wardNumber === wardFilter)
        : accessibleWards;

    const rows: WardPerformanceRow[] = wardsToInclude.map((w) => {
      const wInsp = inspections.filter((i) => i.wardNumber === w.wardNumber);
      const wIssues = issues.filter((i) => i.wardNumber === w.wardNumber);
      const wHousehold = householdRecords.filter(
        (h) => h.voluntaryWardNumber === w.wardNumber && h.activityType === 'HOUSEHOLD_SORTING_ACTION'
      );

      const contributorSet = new Set(wHousehold.map((h) => h.anonymousContributorKey));
      const thresholdMet = contributorSet.size >= MINIMUM_HOUSEHOLD_AGGREGATION_THRESHOLD;

      const totalObs = wInsp.length + wIssues.length + (thresholdMet ? wHousehold.length : 0);
      let dataCoverageStatus: WardDataCoverageStatus = 'NO_RECORDS';
      let coverageNote = 'No operational records in selected mode/period; do not infer issue-free performance.';
      if (totalObs >= 2) {
        dataCoverageStatus = 'SUFFICIENT_OBSERVATIONS';
        coverageNote = `${wInsp.length} field inspection(s) and ${wIssues.length} civic report(s) available for contextual review.`;
      } else if (totalObs === 1) {
        dataCoverageStatus = 'INSUFFICIENT_DATA';
        coverageNote = 'Insufficient sample size (single record); avoid drawing comparative conclusions.';
      }

      const sources = new Set<DataClassification>();
      wInsp.forEach((i) => sources.add(i.dataClassification));
      wIssues.forEach((i) => sources.add(i.dataClassification));
      if (thresholdMet) sources.add('CITIZEN_REPORTED');

      return {
        wardNumber: w.wardNumber,
        officialWardName: w.officialWardName,
        administrativeIdentifier: w.verificationStatus === 'VERIFIED' ? w.administrativeIdentifier : null,
        zoneNumber: w.zoneNumber,
        wardVerificationStatus: w.verificationStatus,
        isProvisionalMapping: w.verificationStatus !== 'VERIFIED',

        inspectionsSubmitted: wInsp.length,
        inspectionsReviewed: wInsp.filter((i) => i.reviewStatus !== 'PENDING_REVIEW').length,
        inspectionsVerifiedOfficial: wInsp.filter(
          (i) => i.reviewStatus === 'VERIFIED' && i.dataClassification === 'VERIFIED_OFFICIAL'
        ).length,
        collectionCompletedObs: wInsp.filter((i) => i.collectionStatus === 'COLLECTION_COMPLETED').length,
        collectionPartialObs: wInsp.filter((i) => i.collectionStatus === 'COLLECTION_PARTIALLY_COMPLETED').length,
        collectionMissedObs: wInsp.filter((i) => i.collectionStatus === 'COLLECTION_MISSED').length,
        mixedCollectionObs: wInsp.filter((i) => i.collectionStatus === 'MIXED_WASTE_COLLECTED').length,

        civicIssuesReported: wIssues.length,
        citizenReportedIssues: wIssues.filter((i) => i.dataClassification === 'CITIZEN_REPORTED').length,
        simulatedIssues: wIssues.filter((i) => i.dataClassification === 'SIMULATED').length,
        openIssues: wIssues.filter(
          (i) =>
            i.currentStatus !== 'RESOLVED' &&
            i.currentStatus !== 'REJECTED' &&
            i.currentStatus !== 'DUPLICATE'
        ).length,
        resolvedIssues: wIssues.filter((i) => i.currentStatus === 'RESOLVED').length,
        reopenedIssues: wIssues.filter((i) => i.currentStatus === 'REOPENED').length,

        householdContributorsCount: thresholdMet ? contributorSet.size : 0, // Never expose exact small-group count < 10
        householdParticipationAvailable: thresholdMet,
        householdSortingActionsCount: thresholdMet ? wHousehold.length : null,
        householdSuppressionNotice: thresholdMet
          ? null
          : contributorSet.size > 0
          ? `Suppressed to protect household privacy (< ${MINIMUM_HOUSEHOLD_AGGREGATION_THRESHOLD} consented contributors).`
          : 'No consented ward-level household data available.',

        dataCoverageStatus,
        coverageNote,
        sourceClassificationsPresent: Array.from(sources),
      };
    });

    const unassignedWardIssuesCount = issues.filter((i) => i.wardNumber === null).length;

    return {
      provenance: {
        title: 'Ward Performance & Equity Comparison (Dewas 45-Ward Master)',
        whatIsMeasured:
          'Side-by-side operational observations, field inspections, civic reports, and privacy-gated household participation across accessible Dewas wards.',
        includedRecordsDescription:
          'All wards within caller jurisdiction from Stage 3B Ward Master joined with filtered Stage 3C & 3D observations.',
        unit: 'Counts per Ward (Non-Ranked Contextual Comparison)',
        reportingPeriod,
        sourceClassifications: Array.from(
          new Set(rows.flatMap((r) => r.sourceClassificationsPresent))
        ),
        limitations: [
          'Wards are deliberately NOT ranked by raw complaint volume — higher citizen reporting often reflects stronger awareness and participation rather than worse performance.',
          `Household-level ward participation is suppressed whenever fewer than ${MINIMUM_HOUSEHOLD_AGGREGATION_THRESHOLD} unique consented contributors exist.`,
          'Provisional ward identifiers are visibly marked and await official DMC administrative gazette verification.',
        ],
      },
      verifiedGisBoundariesAvailable: Boolean(gisDataset),
      gisUnavailableNotice:
        'Verified GIS ward boundary polygons are not yet registered in Stage 3A Municipal Data Registry. Displaying structured Ward Comparison Table instead of fabricated map coordinates.',
      privacyThresholdMinContributors: MINIMUM_HOUSEHOLD_AGGREGATION_THRESHOLD,
      wards: rows,
      unassignedWardIssuesCount,
      equityDisclaimer:
        'Responsible Comparison Policy: Never rank wards by raw complaint counts alone. Interpret counts alongside data coverage, inspection frequency, and citizen reporting participation.',
    };
  }

  private buildWasteComposition(
    mode: IntelligenceDataMode,
    reportingPeriod: string,
    allDatasets: RegisteredDataset[],
    inspections: FieldInspectionRecord[],
    issues: MunicipalIssueReport[],
    householdRecords: ConsentedHouseholdActivityRecord[]
  ): WasteCompositionIntelligence {
    const categories: WasteCategoryBreakdownItem[] = ALL_WASTE_CATEGORIES.map((cat) => {
      const citizenReportedIssueCount = issues.filter(
        (i) => i.wasteCategory === cat && i.dataClassification === 'CITIZEN_REPORTED'
      ).length;
      const aiObservedScanCount = householdRecords.filter(
        (h) => h.wasteCategory === cat && h.sourceClassification === 'AI_OBSERVED'
      ).length;
      const fieldInspectionSubmittedCount = inspections.filter(
        (i) => i.wasteCategory === cat && !isSimulatedInspection(i) && i.dataClassification !== 'VERIFIED_OFFICIAL'
      ).length;
      const fieldInspectionVerifiedCount = inspections.filter(
        (i) =>
          i.wasteCategory === cat &&
          i.reviewStatus === 'VERIFIED' &&
          i.dataClassification === 'VERIFIED_OFFICIAL'
      ).length;
      const simulatedRecordCount =
        issues.filter((i) => i.wasteCategory === cat && isSimulatedIssue(i)).length +
        inspections.filter((i) => i.wasteCategory === cat && isSimulatedInspection(i)).length;

      return {
        category: cat,
        label: OPERATIONAL_WASTE_CATEGORY_LABELS[cat],
        citizenReportedIssueCount,
        aiObservedScanCount,
        fieldInspectionSubmittedCount,
        fieldInspectionVerifiedCount,
        simulatedRecordCount,
        totalObservationsCount:
          citizenReportedIssueCount +
          aiObservedScanCount +
          fieldInspectionSubmittedCount +
          fieldInspectionVerifiedCount +
          simulatedRecordCount,
      };
    });

    const sourceDistribution = {
      citizenReported: categories.reduce((s, c) => s + c.citizenReportedIssueCount, 0) +
        householdRecords.filter((h) => h.sourceClassification === 'CITIZEN_REPORTED').length,
      aiObserved: categories.reduce((s, c) => s + c.aiObservedScanCount, 0),
      fieldInspectionSubmitted: categories.reduce((s, c) => s + c.fieldInspectionSubmittedCount, 0),
      fieldInspectionVerifiedOfficial: categories.reduce((s, c) => s + c.fieldInspectionVerifiedCount, 0),
      simulated: categories.reduce((s, c) => s + c.simulatedRecordCount, 0),
    };

    // Observation time-series trend
    const trendMap = new Map<
      string,
      { citizenReported: number; fieldInspections: number; aiObserved: number; simulated: number }
    >();
    const addTrend = (
      day: string | null,
      key: 'citizenReported' | 'fieldInspections' | 'aiObserved' | 'simulated'
    ) => {
      if (!day) return;
      const cur = trendMap.get(day) || { citizenReported: 0, fieldInspections: 0, aiObserved: 0, simulated: 0 };
      cur[key]++;
      trendMap.set(day, cur);
    };

    for (const iss of issues) {
      addTrend(toDayKey(iss.submittedAt), isSimulatedIssue(iss) ? 'simulated' : 'citizenReported');
    }
    for (const insp of inspections) {
      addTrend(toDayKey(insp.inspectionTimestamp), isSimulatedInspection(insp) ? 'simulated' : 'fieldInspections');
    }
    for (const hh of householdRecords) {
      addTrend(toDayKey(hh.timestamp), hh.sourceClassification === 'AI_OBSERVED' ? 'aiObserved' : 'citizenReported');
    }

    const observationTrend = Array.from(trendMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, vals]) => ({ date, ...vals }));

    // Historical Official Baseline (DEP 2021 — ONLY validated source with measured TPD quantities)
    const depDataset = allDatasets.find(
      (ds) =>
        ds.category === 'WASTE_GENERATION' &&
        ds.dataClassification === 'HISTORICAL_OFFICIAL' &&
        ds.verificationStatus === 'VERIFIED' &&
        Array.isArray(ds.records) &&
        ds.records.length > 0
    );

    const zones: HistoricalOfficialTonnageEntry[] = depDataset?.records
      ? depDataset.records.map((r: any) => ({
          zoneNumber: Number(r.zone_number) || 0,
          wardRange: String(r.ward_range || ''),
          wetWasteTpd: Number(r.wet_waste_tpd) || 0,
          dryWasteTpd: Number(r.dry_waste_tpd) || 0,
          domesticHazardousTpd: Number(r.domestic_hazardous_tpd) || 0,
          totalGenerationTpd: Number(r.total_generation_tpd) || 0,
          sourceDocument: depDataset.sourceDocument,
          reportingPeriod: `${depDataset.reportingPeriodStart} to ${depDataset.reportingPeriodEnd}`,
          dataClassification: 'HISTORICAL_OFFICIAL',
        }))
      : [];

    const totalTpd =
      zones.length > 0
        ? Math.round(zones.reduce((s, z) => s + z.totalGenerationTpd, 0) * 10) / 10
        : null;

    const classificationsPresent: DataClassification[] = [];
    if (sourceDistribution.citizenReported > 0) classificationsPresent.push('CITIZEN_REPORTED');
    if (sourceDistribution.aiObserved > 0) classificationsPresent.push('AI_OBSERVED');
    if (sourceDistribution.fieldInspectionVerifiedOfficial > 0) classificationsPresent.push('VERIFIED_OFFICIAL');
    if (sourceDistribution.simulated > 0) classificationsPresent.push('SIMULATED');
    if (zones.length > 0) classificationsPresent.push('HISTORICAL_OFFICIAL');

    return {
      provenance: {
        title: 'Waste Composition Intelligence (7-Stream SWM 2026 Taxonomy)',
        whatIsMeasured:
          'Observation counts across wet, dry, sanitary, domestic hazardous, special-care, mixed, and unclassified waste streams, strictly separated by source classification.',
        includedRecordsDescription:
          'Aggregates Stage 3C inspections, Stage 3D civic issues, and consented AI scans by count only; Historical DEP 2021 TPD shown separately.',
        unit: 'Observation Counts (NO kg/tonne conversion from counts)',
        reportingPeriod,
        sourceClassifications: classificationsPresent,
        limitations: [
          'Scan counts, item counts, issue counts, and field inspection counts are NEVER converted into kilograms or tonnes.',
          'AI-observed scan categories are automated estimates and are NOT ground-truth municipal waste composition.',
          'Weight figures (TPD) appear ONLY for the Historical Official 2021 Dewas District Environment Plan and must not be read as current daily tonnage.',
        ],
      },
      tonnageConversionPrevented: true,
      tonnageIntegrityNotice:
        'Measurement Integrity Guardrail Active: Observation counts (scans, reports, inspections) are strictly displayed as counts and never extrapolated into kg or tonnes. Validated weight quantities are shown solely from the Historical Official DEP 2021 filing.',
      categories,
      sourceDistribution,
      observationTrend,
      historicalOfficialBaseline: {
        available: zones.length > 0,
        datasetName: depDataset?.datasetName || 'No validated historical tonnage dataset registered',
        reportingPeriod: depDataset
          ? `${depDataset.reportingPeriodStart} to ${depDataset.reportingPeriodEnd}`
          : 'Unavailable',
        unit: depDataset?.measurementUnit || 'Tonnes per Day (TPD)',
        disclaimer:
          'HISTORICAL OFFICIAL (Calendar Year 2021): Published in MPPCB Dewas District Environment Plan 2021. Must NOT be presented as current live weighbridge tonnage.',
        totalTpd,
        zones,
      },
    };
  }

  private buildIssuesAndHotspots(
    mode: IntelligenceDataMode,
    reportingPeriod: string,
    issues: MunicipalIssueReport[],
    inspections: FieldInspectionRecord[]
  ): CivicIssuesHotspotsIntelligence {
    const resolutionStats = computeSafeResolutionTime(issues);

    // By Category
    const catMap = new Map<CivicIssueCategory, { count: number; openCount: number }>();
    for (const iss of issues) {
      const cur = catMap.get(iss.category) || { count: 0, openCount: 0 };
      cur.count++;
      if (
        iss.currentStatus !== 'RESOLVED' &&
        iss.currentStatus !== 'REJECTED' &&
        iss.currentStatus !== 'DUPLICATE'
      ) {
        cur.openCount++;
      }
      catMap.set(iss.category, cur);
    }
    const byCategory = Array.from(catMap.entries())
      .map(([category, v]) => ({
        category,
        label: CIVIC_ISSUE_CATEGORY_INFO[category]?.label || category,
        count: v.count,
        openCount: v.openCount,
      }))
      .sort((a, b) => b.count - a.count);

    // By Ward
    const wardMap = new Map<
      string,
      { wardNumber: number | null; wardName: string; totalCount: number; openCount: number; resolvedCount: number }
    >();
    for (const iss of issues) {
      const key = iss.wardNumber === null ? 'UNASSIGNED' : String(iss.wardNumber);
      const cur = wardMap.get(key) || {
        wardNumber: iss.wardNumber,
        wardName: iss.wardNumber === null ? 'Unassigned / Unknown Ward' : iss.wardName || `Ward ${iss.wardNumber}`,
        totalCount: 0,
        openCount: 0,
        resolvedCount: 0,
      };
      cur.totalCount++;
      if (iss.currentStatus === 'RESOLVED') cur.resolvedCount++;
      else if (iss.currentStatus !== 'REJECTED' && iss.currentStatus !== 'DUPLICATE') cur.openCount++;
      wardMap.set(key, cur);
    }
    const byWard = Array.from(wardMap.values()).sort((a, b) => b.totalCount - a.totalCount);

    // Resolution Trend
    const dayMap = new Map<string, { submitted: number; resolved: number; reopened: number }>();
    for (const iss of issues) {
      const subDay = toDayKey(iss.submittedAt);
      if (subDay) {
        const cur = dayMap.get(subDay) || { submitted: 0, resolved: 0, reopened: 0 };
        cur.submitted++;
        dayMap.set(subDay, cur);
      }
      if (iss.currentStatus === 'RESOLVED' && iss.resolutionDetails?.resolvedAt) {
        const resDay = toDayKey(iss.resolutionDetails.resolvedAt);
        if (resDay) {
          const cur = dayMap.get(resDay) || { submitted: 0, resolved: 0, reopened: 0 };
          cur.resolved++;
          dayMap.set(resDay, cur);
        }
      }
      if (iss.currentStatus === 'REOPENED') {
        const updDay = toDayKey(iss.lastUpdatedAt);
        if (updDay) {
          const cur = dayMap.get(updDay) || { submitted: 0, resolved: 0, reopened: 0 };
          cur.reopened++;
          dayMap.set(updDay, cur);
        }
      }
    }
    const resolutionTrend = Array.from(dayMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, vals]) => ({ date, ...vals }));

    // Hotspot Signal Grouping (Strict Evidence Labeling — NEVER calls unverified citizen reports an official hotspot!)
    const groupMap = new Map<string, MunicipalIssueReport[]>();
    for (const iss of issues) {
      if (iss.currentStatus === 'REJECTED') continue;
      const wardKey = iss.wardNumber === null ? 'UNASSIGNED' : String(iss.wardNumber);
      const groupKey = `${wardKey}::${iss.category}`;
      const list = groupMap.get(groupKey) || [];
      list.push(iss);
      groupMap.set(groupKey, list);
    }

    const hotspotSignals: WasteHotspotSignal[] = [];
    for (const [groupKey, groupIssues] of groupMap.entries()) {
      const sample = groupIssues[0];
      const matchingInspections =
        sample.wardNumber === null
          ? []
          : inspections.filter(
              (insp) =>
                insp.wardNumber === sample.wardNumber &&
                (groupIssues.some((gi) => gi.linkedInspection?.inspectionId === insp.inspectionId) ||
                  (sample.category === 'OPEN_WASTE_DUMPING' && insp.category === 'OPEN_DUMPING') ||
                  (sample.category === 'OVERFLOWING_COMMUNITY_BINS' && insp.category === 'OVERFLOWING_BINS') ||
                  (sample.category === 'MIXED_WASTE_COLLECTION' && insp.category === 'MIXED_WASTE_COLLECTION') ||
                  (sample.category === 'MISSED_DOOR_TO_DOOR_COLLECTION' && insp.category === 'DOOR_TO_DOOR_COLLECTION'))
            );

      const verifiedInspections = matchingInspections.filter(
        (insp) => insp.reviewStatus === 'VERIFIED' && insp.dataClassification === 'VERIFIED_OFFICIAL'
      );

      // Include signal if multiple related reports OR confirmed by inspection OR reopened
      const openIssueCount = groupIssues.filter(
        (i) => i.currentStatus !== 'RESOLVED' && i.currentStatus !== 'DUPLICATE'
      ).length;
      const reopenedIssueCount = groupIssues.filter((i) => i.currentStatus === 'REOPENED').length;

      if (groupIssues.length < 2 && matchingInspections.length === 0 && reopenedIssueCount === 0) {
        continue;
      }

      // Strict Evidence Escalation Rule:
      // 1. VERIFIED_MUNICIPAL_HOTSPOT ONLY when backed by at least 1 VERIFIED_OFFICIAL inspection!
      // 2. INSPECTION_CONFIRMED_OBSERVATION when backed by an inspection (pending/under review/simulated)
      // 3. REPEATED_CITIZEN_REPORTS when >= 2 citizen reports without inspection confirmation
      // 4. REPORTED_ISSUE_CONCENTRATION otherwise
      let evidenceLabel: HotspotEvidenceLabel = 'REPORTED_ISSUE_CONCENTRATION';
      let justification = '';
      if (verifiedInspections.length > 0) {
        evidenceLabel = 'VERIFIED_MUNICIPAL_HOTSPOT';
        justification = `Backed by ${verifiedInspections.length} verified official Stage 3C inspection(s) alongside ${groupIssues.length} civic report(s).`;
      } else if (matchingInspections.length > 0) {
        evidenceLabel = 'INSPECTION_CONFIRMED_OBSERVATION';
        justification = `Corroborated by ${matchingInspections.length} field inspection observation(s) (awaiting or in review) and ${groupIssues.length} civic report(s). Not yet certified as an official hotspot.`;
      } else if (groupIssues.length >= 2) {
        evidenceLabel = 'REPEATED_CITIZEN_REPORTS';
        justification = `${groupIssues.length} self-reported civic issues in this category/ward without field inspection verification yet.`;
      } else {
        evidenceLabel = 'REPORTED_ISSUE_CONCENTRATION';
        justification = 'Reopened or recurring self-reported issue requiring field verification.';
      }

      const sources = new Set<DataClassification>();
      groupIssues.forEach((i) => sources.add(i.dataClassification));
      matchingInspections.forEach((i) => sources.add(i.dataClassification));

      hotspotSignals.push({
        signalId: `sig-${groupKey.replace(/[^a-zA-Z0-9]/g, '-')}`,
        wardNumber: sample.wardNumber,
        wardName: sample.wardNumber === null ? 'Unassigned Ward' : sample.wardName || `Ward ${sample.wardNumber}`,
        localityHint: sample.locality || 'Self-reported ward area (no GPS captured)',
        primaryCategory: sample.category,
        evidenceLabel,
        evidenceLabelDisplay: HOTSPOT_LABEL_DISPLAY[evidenceLabel],
        issueCount: groupIssues.length,
        openIssueCount,
        reopenedIssueCount,
        linkedInspectionCount: matchingInspections.length,
        verifiedInspectionCount: verifiedInspections.length,
        supportingIssueIds: groupIssues.map((i) => i.issueId),
        supportingInspectionIds: matchingInspections.map((i) => i.inspectionId),
        sourceClassifications: Array.from(sources),
        justification,
      });
    }

    hotspotSignals.sort((a, b) => b.verifiedInspectionCount - a.verifiedInspectionCount || b.issueCount - a.issueCount);

    const sources = Array.from(new Set(issues.map((i) => i.dataClassification)));

    return {
      provenance: {
        title: 'Civic Waste Issues & Evidence-Gated Hotspot Signals',
        whatIsMeasured:
          'Stage 3D civic waste issue lifecycle distribution, resolution duration (valid timestamps only), and evidence-gated recurring problem clusters.',
        includedRecordsDescription:
          mode === 'SIMULATED_SANDBOX'
            ? 'Simulated demonstration civic issues only.'
            : 'Non-simulated citizen-reported civic issues only.',
        unit: 'Issue Counts & Hours (Resolution Time)',
        reportingPeriod,
        sourceClassifications: sources.length > 0 ? sources : mode === 'SIMULATED_SANDBOX' ? ['SIMULATED'] : ['CITIZEN_REPORTED'],
        limitations: [
          'Unverified citizen reports are NEVER labeled as an "Official Municipal Hotspot" — official hotspot status requires a verified Stage 3C field inspection.',
          'Locations are voluntary self-reported ward/locality text only; no GPS or IP geolocation inference is used.',
          'Issues with missing or invalid resolution timestamps are excluded from average resolution time calculation.',
        ],
      },
      totalIssues: issues.length,
      citizenReportedCount: issues.filter((i) => i.dataClassification === 'CITIZEN_REPORTED').length,
      simulatedCount: issues.filter((i) => i.dataClassification === 'SIMULATED').length,
      pendingCount: issues.filter(
        (i) => i.currentStatus === 'SUBMITTED' || i.currentStatus === 'RECEIVED' || i.currentStatus === 'UNDER_REVIEW'
      ).length,
      assignedCount: issues.filter((i) => i.currentStatus === 'ASSIGNED').length,
      actionInitiatedCount: issues.filter((i) => i.currentStatus === 'ACTION_INITIATED').length,
      resolvedCount: issues.filter((i) => i.currentStatus === 'RESOLVED').length,
      reopenedCount: issues.filter((i) => i.currentStatus === 'REOPENED').length,
      rejectedCount: issues.filter((i) => i.currentStatus === 'REJECTED').length,
      duplicateCount: issues.filter((i) => i.currentStatus === 'DUPLICATE').length,
      averageResolutionHours: resolutionStats.averageHours,
      resolutionTimeSampleSize: resolutionStats.sampleSize,
      resolutionTimeExcludedCount: resolutionStats.excludedCount,
      byCategory,
      byWard,
      resolutionTrend,
      hotspotSignals,
      geolocationNotice:
        'Voluntary Self-Reported Location Only: No automatic GPS coordinates or IP-based geolocation inference is performed.',
    };
  }

  private buildFieldOperations(
    mode: IntelligenceDataMode,
    reportingPeriod: string,
    inspections: FieldInspectionRecord[]
  ): CollectionFieldOperationsIntelligence {
    const isVerified = (i: FieldInspectionRecord) =>
      i.reviewStatus === 'VERIFIED' && i.dataClassification === 'VERIFIED_OFFICIAL';

    const catMap = new Map<FieldInspectionCategory, { submittedCount: number; verifiedCount: number }>();
    const wardMap = new Map<
      number,
      {
        wardNumber: number;
        wardName: string;
        submittedCount: number;
        verifiedCount: number;
        awaitingReviewCount: number;
        missedCollectionCount: number;
        mixedCollectionCount: number;
      }
    >();

    for (const insp of inspections) {
      const c = catMap.get(insp.category) || { submittedCount: 0, verifiedCount: 0 };
      c.submittedCount++;
      if (isVerified(insp)) c.verifiedCount++;
      catMap.set(insp.category, c);

      const w = wardMap.get(insp.wardNumber) || {
        wardNumber: insp.wardNumber,
        wardName: insp.wardName,
        submittedCount: 0,
        verifiedCount: 0,
        awaitingReviewCount: 0,
        missedCollectionCount: 0,
        mixedCollectionCount: 0,
      };
      w.submittedCount++;
      if (isVerified(insp)) w.verifiedCount++;
      if (insp.reviewStatus === 'PENDING_REVIEW') w.awaitingReviewCount++;
      if (insp.collectionStatus === 'COLLECTION_MISSED') w.missedCollectionCount++;
      if (insp.collectionStatus === 'MIXED_WASTE_COLLECTED' || insp.category === 'MIXED_WASTE_COLLECTION') {
        w.mixedCollectionCount++;
      }
      wardMap.set(insp.wardNumber, w);
    }

    const byCategory = Array.from(catMap.entries())
      .map(([category, v]) => ({
        category,
        label: INSPECTION_CATEGORY_LABELS[category] || category,
        submittedCount: v.submittedCount,
        verifiedCount: v.verifiedCount,
      }))
      .sort((a, b) => b.submittedCount - a.submittedCount);

    const byWard = Array.from(wardMap.values()).sort((a, b) => a.wardNumber - b.wardNumber);
    const sources = Array.from(new Set(inspections.map((i) => i.dataClassification)));

    return {
      provenance: {
        title: 'Collection & Field Operations Intelligence (Stage 3C)',
        whatIsMeasured:
          'Field inspection counts broken down by collection outcome, stream segregation, overflowing bins, open dumping, and administrative verification status.',
        includedRecordsDescription:
          mode === 'SIMULATED_SANDBOX'
            ? 'Simulated demonstration field inspections only.'
            : 'Non-simulated Stage 3C field inspection observations only.',
        unit: 'Field Inspection Counts (Submitted vs Verified)',
        reportingPeriod,
        sourceClassifications: sources.length > 0 ? sources : mode === 'SIMULATED_SANDBOX' ? ['SIMULATED'] : ['VERIFIED_OFFICIAL'],
        limitations: [
          'Inspector-submitted observations are strictly separated from independently verified municipal outcomes.',
          'Actual door-to-door collection efficiency (%) is NOT claimed because no verified denominator of total scheduled collection beats/trips is connected.',
        ],
      },
      totalInspections: inspections.length,
      awaitingReviewCount: inspections.filter((i) => i.reviewStatus === 'PENDING_REVIEW').length,
      underReviewCount: inspections.filter((i) => i.reviewStatus === 'UNDER_REVIEW').length,
      actionRequiredCount: inspections.filter((i) => i.reviewStatus === 'ACTION_REQUIRED').length,
      verifiedOfficialCount: inspections.filter(isVerified).length,
      rejectedCount: inspections.filter((i) => i.reviewStatus === 'REJECTED').length,

      collectionCompletedSubmitted: inspections.filter((i) => i.collectionStatus === 'COLLECTION_COMPLETED').length,
      collectionCompletedVerified: inspections.filter(
        (i) => i.collectionStatus === 'COLLECTION_COMPLETED' && isVerified(i)
      ).length,
      collectionPartialSubmitted: inspections.filter(
        (i) => i.collectionStatus === 'COLLECTION_PARTIALLY_COMPLETED'
      ).length,
      collectionPartialVerified: inspections.filter(
        (i) => i.collectionStatus === 'COLLECTION_PARTIALLY_COMPLETED' && isVerified(i)
      ).length,
      collectionMissedSubmitted: inspections.filter((i) => i.collectionStatus === 'COLLECTION_MISSED').length,
      collectionMissedVerified: inspections.filter(
        (i) => i.collectionStatus === 'COLLECTION_MISSED' && isVerified(i)
      ).length,
      mixedWasteCollectionSubmitted: inspections.filter(
        (i) => i.collectionStatus === 'MIXED_WASTE_COLLECTED' || i.category === 'MIXED_WASTE_COLLECTION'
      ).length,
      mixedWasteCollectionVerified: inspections.filter(
        (i) =>
          (i.collectionStatus === 'MIXED_WASTE_COLLECTED' || i.category === 'MIXED_WASTE_COLLECTION') &&
          isVerified(i)
      ).length,
      segregatedCollectionSubmitted: inspections.filter((i) => i.collectionStatus === 'SEGREGATED_COLLECTED').length,
      segregatedCollectionVerified: inspections.filter(
        (i) => i.collectionStatus === 'SEGREGATED_COLLECTED' && isVerified(i)
      ).length,
      overflowingBinObservations: inspections.filter((i) => i.category === 'OVERFLOWING_BINS').length,
      openDumpingObservations: inspections.filter((i) => i.category === 'OPEN_DUMPING').length,

      byCategory,
      byWard,
      efficiencyDenominatorNotice:
        'Collection Efficiency Percentage Intentionally Withheld: Calculating true citywide or ward collection efficiency requires a verified denominator of total scheduled collection routes/trips per day, which is not yet connected.',
    };
  }

  private buildDecisionSupport(
    mode: IntelligenceDataMode,
    reportingPeriod: string,
    accessibleWards: WardMasterRecord[],
    inspections: FieldInspectionRecord[],
    issues: MunicipalIssueReport[],
    wardEquity: WardEquityIntelligence
  ): DecisionSupportIntelligence {
    const recommendations: DecisionSupportRecommendation[] = [];

    // 1. Repeated / Missed Collection Patterns
    const missedIssues = issues.filter((i) => i.category === 'MISSED_DOOR_TO_DOOR_COLLECTION' && i.currentStatus !== 'REJECTED');
    const missedInspections = inspections.filter((i) => i.collectionStatus === 'COLLECTION_MISSED');
    if (missedIssues.length > 0 || missedInspections.length > 0) {
      const wards = Array.from(
        new Set([
          ...missedIssues.map((i) => i.wardNumber).filter((w): w is number => w !== null),
          ...missedInspections.map((i) => i.wardNumber),
        ])
      ).sort((a, b) => a - b);
      const sources = Array.from(
        new Set([...missedIssues.map((i) => i.dataClassification), ...missedInspections.map((i) => i.dataClassification)])
      );
      recommendations.push({
        recommendationId: 'rec-missed-collection',
        patternType: 'REPEATED_MISSED_COLLECTION',
        identifiedPattern: 'Door-to-door collection disruption signals detected',
        priorityLevel: missedIssues.length + missedInspections.length >= 2 ? 'HIGH' : 'MEDIUM',
        supportingDataSummary: `${missedIssues.length} missed-collection civic report(s) and ${missedInspections.length} missed-collection field inspection observation(s) recorded.`,
        supportingRecordIds: [...missedIssues.map((i) => i.issueId), ...missedInspections.map((i) => i.inspectionId)],
        relevantWards: wards,
        sourceClassifications: sources,
        reportingPeriod,
        confidenceOrLimitations:
          missedInspections.some((i) => i.dataClassification === 'VERIFIED_OFFICIAL')
            ? 'Supported by verified field inspection(s); check vehicle breakdown logs.'
            : 'Based on self-reported civic issues and/or unverified or simulated observations; verify against daily tipper beat sheets.',
        suggestedAction:
          'Review daily tipper beat deployment in the affected ward(s) and verify backup collection coverage with the Zonal Ward Officer.',
        advisoryNotice: ADVISORY_NOTICE,
      });
    }

    // 2. Recurring Mixed-Waste Observations
    const mixedIssues = issues.filter(
      (i) =>
        (i.category === 'MIXED_WASTE_COLLECTION' || i.category === 'IMPROPER_WASTE_SEGREGATION' || i.wasteCategory === 'mixed') &&
        i.currentStatus !== 'REJECTED'
    );
    const mixedInspections = inspections.filter(
      (i) =>
        i.collectionStatus === 'MIXED_WASTE_COLLECTED' ||
        i.segregationStatus === 'COMMINGLED_UNSEGREGATED' ||
        i.category === 'MIXED_WASTE_COLLECTION'
    );
    if (mixedIssues.length > 0 || mixedInspections.length > 0) {
      const wards = Array.from(
        new Set([
          ...mixedIssues.map((i) => i.wardNumber).filter((w): w is number => w !== null),
          ...mixedInspections.map((i) => i.wardNumber),
        ])
      ).sort((a, b) => a - b);
      const sources = Array.from(
        new Set([...mixedIssues.map((i) => i.dataClassification), ...mixedInspections.map((i) => i.dataClassification)])
      );
      recommendations.push({
        recommendationId: 'rec-mixed-waste',
        patternType: 'RECURRING_MIXED_WASTE',
        identifiedPattern: 'Mixed-waste collection or source-segregation breakdown observed',
        priorityLevel: mixedInspections.length > 0 ? 'HIGH' : 'MEDIUM',
        supportingDataSummary: `${mixedIssues.length} mixed/segregation civic issue(s) and ${mixedInspections.length} field inspection(s) flagging commingled streams.`,
        supportingRecordIds: [...mixedIssues.map((i) => i.issueId), ...mixedInspections.map((i) => i.inspectionId)],
        relevantWards: wards,
        sourceClassifications: sources,
        reportingPeriod,
        confidenceOrLimitations:
          'Requires verification of whether commingling occurred at household handover or during collection-vehicle loading.',
        suggestedAction:
          'Conduct targeted spot-checks of partitioned collection tippers and schedule focused SWM 2026 source-segregation outreach with bulk generators and RWAs.',
        advisoryNotice: ADVISORY_NOTICE,
      });
    }

    // 3. Inspection Review Backlog
    const pendingInspections = inspections.filter((i) => i.reviewStatus === 'PENDING_REVIEW');
    if (pendingInspections.length > 0) {
      const wards = Array.from(new Set(pendingInspections.map((i) => i.wardNumber))).sort((a, b) => a - b);
      const sources = Array.from(new Set(pendingInspections.map((i) => i.dataClassification)));
      recommendations.push({
        recommendationId: 'rec-inspection-backlog',
        patternType: 'INSPECTION_REVIEW_BACKLOG',
        identifiedPattern: 'Field inspection verification backlog awaiting administrative review',
        priorityLevel: pendingInspections.length >= 3 ? 'HIGH' : 'MEDIUM',
        supportingDataSummary: `${pendingInspections.length} submitted Stage 3C field inspection(s) remain in PENDING_REVIEW status.`,
        supportingRecordIds: pendingInspections.map((i) => i.inspectionId),
        relevantWards: wards,
        sourceClassifications: sources,
        reportingPeriod,
        confidenceOrLimitations:
          'Unreviewed inspections cannot be elevated to Verified Official findings or used to confirm hotspot interventions.',
        suggestedAction:
          'Prioritize administrative review and evidence validation of queued field inspections in Stage 3C Ward Operations.',
        advisoryNotice: ADVISORY_NOTICE,
      });
    }

    // 4. Open / Unresolved & Reopened Issues Backlog
    const unresolvedIssues = issues.filter(
      (i) =>
        i.currentStatus === 'SUBMITTED' ||
        i.currentStatus === 'RECEIVED' ||
        i.currentStatus === 'UNDER_REVIEW' ||
        i.currentStatus === 'ASSIGNED' ||
        i.currentStatus === 'REOPENED'
    );
    if (unresolvedIssues.length > 0) {
      const reopenedCount = unresolvedIssues.filter((i) => i.currentStatus === 'REOPENED').length;
      const wards = Array.from(
        new Set(unresolvedIssues.map((i) => i.wardNumber).filter((w): w is number => w !== null))
      ).sort((a, b) => a - b);
      const sources = Array.from(new Set(unresolvedIssues.map((i) => i.dataClassification)));
      recommendations.push({
        recommendationId: 'rec-unresolved-issues',
        patternType: 'HIGH_UNRESOLVED_ISSUES',
        identifiedPattern:
          reopenedCount > 0
            ? 'Unresolved and reopened civic waste issues require follow-up'
            : 'Open civic waste issues awaiting assignment or completion',
        priorityLevel: reopenedCount > 0 || unresolvedIssues.length >= 3 ? 'HIGH' : 'MEDIUM',
        supportingDataSummary: `${unresolvedIssues.length} open civic issue(s) (${reopenedCount} reopened) pending field action or resolution sign-off.`,
        supportingRecordIds: unresolvedIssues.map((i) => i.issueId),
        relevantWards: wards,
        sourceClassifications: sources,
        reportingPeriod,
        confidenceOrLimitations:
          'Includes self-reported citizen issues (or simulated demo issues in Sandbox mode); confirm field closure before resolving.',
        suggestedAction:
          'Review open/reopened issues in Stage 3D Civic Issues Management and link Stage 3C field inspections where on-site verification is needed.',
        advisoryNotice: ADVISORY_NOTICE,
      });
    }

    // 5. Overflowing Bins & Open Dumping Signals
    const binOrDumpIssues = issues.filter(
      (i) =>
        (i.category === 'OVERFLOWING_COMMUNITY_BINS' || i.category === 'OPEN_WASTE_DUMPING') &&
        i.currentStatus !== 'REJECTED' &&
        i.currentStatus !== 'RESOLVED'
    );
    const binOrDumpInsp = inspections.filter(
      (i) => i.category === 'OVERFLOWING_BINS' || i.category === 'OPEN_DUMPING'
    );
    if (binOrDumpIssues.length > 0 || binOrDumpInsp.length > 0) {
      const wards = Array.from(
        new Set([
          ...binOrDumpIssues.map((i) => i.wardNumber).filter((w): w is number => w !== null),
          ...binOrDumpInsp.map((i) => i.wardNumber),
        ])
      ).sort((a, b) => a - b);
      const sources = Array.from(
        new Set([...binOrDumpIssues.map((i) => i.dataClassification), ...binOrDumpInsp.map((i) => i.dataClassification)])
      );
      recommendations.push({
        recommendationId: 'rec-overflow-dumping',
        patternType: 'REPEATED_OVERFLOWING_BINS',
        identifiedPattern: 'Secondary bin overflow or open dumping observations flagged',
        priorityLevel: binOrDumpInsp.length > 0 ? 'HIGH' : 'MEDIUM',
        supportingDataSummary: `${binOrDumpIssues.length} open bin-overflow/dumping report(s) and ${binOrDumpInsp.length} field inspection observation(s).`,
        supportingRecordIds: [...binOrDumpIssues.map((i) => i.issueId), ...binOrDumpInsp.map((i) => i.inspectionId)],
        relevantWards: wards,
        sourceClassifications: sources,
        reportingPeriod,
        confidenceOrLimitations:
          'Verify secondary compactor lifting frequency and commercial market closing schedules before altering bin capacity.',
        suggestedAction:
          'Dispatch secondary clearance vehicle inspection to affected secondary points and evaluate lifting frequency.',
        advisoryNotice: ADVISORY_NOTICE,
      });
    }

    // 6. Wards with Insufficient / Missing Operational Data
    const noDataWards = wardEquity.wards.filter((w) => w.dataCoverageStatus === 'NO_RECORDS');
    if (noDataWards.length > 0) {
      recommendations.push({
        recommendationId: 'rec-insufficient-ward-data',
        patternType: 'INSUFFICIENT_WARD_DATA',
        identifiedPattern: 'Coverage gap: Wards with zero operational records in selected period',
        priorityLevel: noDataWards.length > accessibleWards.length * 0.5 ? 'MEDIUM' : 'LOW',
        supportingDataSummary: `${noDataWards.length} of ${accessibleWards.length} accessible ward(s) currently have no inspections or civic reports in ${mode === 'SIMULATED_SANDBOX' ? 'Simulated Sandbox' : 'Live Non-Simulated'} mode.`,
        supportingRecordIds: noDataWards.slice(0, 10).map((w) => `WARD-${w.wardNumber}`),
        relevantWards: noDataWards.map((w) => w.wardNumber),
        sourceClassifications: ['VERIFIED_OFFICIAL'],
        reportingPeriod,
        confidenceOrLimitations:
          'Absence of records does NOT imply clean or problem-free wards — it indicates an observational visibility gap.',
        suggestedAction:
          'Schedule baseline Stage 3C routine field inspections across unmonitored wards to establish equitable coverage.',
        advisoryNotice: ADVISORY_NOTICE,
      });
    }

    return {
      provenance: {
        title: 'Explainable Decision Support & Recommended Actions',
        whatIsMeasured:
          'Rule-based operational pattern detection linked directly to underlying Stage 3B wards, Stage 3C inspections, and Stage 3D civic issues.',
        includedRecordsDescription:
          'Deterministic rules evaluated strictly over currently filtered, jurisdiction-scoped records. Zero generative AI fabrication.',
        unit: 'Traceable Advisory Items',
        reportingPeriod,
        sourceClassifications: Array.from(new Set(recommendations.flatMap((r) => r.sourceClassifications))),
        limitations: [
          'Every item is advisory for municipal review and is NOT an official instruction or statutory directive.',
          'Recommendations reflect only available evidence in the selected mode and reporting period.',
        ],
      },
      recommendations,
      advisoryBanner:
        'All recommendations below are explainable, rule-based operational suggestions traceable to underlying records. Suggested action for municipal review — not an official instruction.',
    };
  }

  private buildDataQuality(
    mode: IntelligenceDataMode,
    reportingPeriod: string,
    allDatasets: RegisteredDataset[],
    datasetSummaries: DatasetSummaryItem[],
    allAccessibleInspections: FieldInspectionRecord[],
    allAccessibleIssues: MunicipalIssueReport[],
    allHouseholdRecords: ConsentedHouseholdActivityRecord[]
  ): DataQualityCoverageIntelligence {
    const scopedInspections = allAccessibleInspections.filter((i) =>
      mode === 'SIMULATED_SANDBOX' ? isSimulatedInspection(i) : !isSimulatedInspection(i)
    );
    const scopedIssues = allAccessibleIssues.filter((i) =>
      mode === 'SIMULATED_SANDBOX' ? isSimulatedIssue(i) : !isSimulatedIssue(i)
    );
    const scopedHousehold = mode === 'SIMULATED_SANDBOX' ? [] : allHouseholdRecords.filter((h) => h.consentedForMunicipalAggregation);

    const missingWardCount =
      scopedIssues.filter((i) => i.wardNumber === null).length +
      scopedHousehold.filter((h) => h.voluntaryWardNumber === null).length;

    const incompleteTimestampCount =
      scopedIssues.filter(
        (i) =>
          !isValidIsoTimestamp(i.submittedAt) ||
          (i.currentStatus === 'RESOLVED' && !isValidIsoTimestamp(i.resolutionDetails?.resolvedAt))
      ).length +
      scopedInspections.filter((i) => !isValidIsoTimestamp(i.inspectionTimestamp)).length +
      scopedHousehold.filter((h) => !isValidIsoTimestamp(h.timestamp)).length;

    const awaitingVerificationCount =
      scopedInspections.filter((i) => i.reviewStatus === 'PENDING_REVIEW' || i.reviewStatus === 'UNDER_REVIEW').length +
      allDatasets.filter((d) => d.verificationStatus === 'PENDING_REVIEW').length;

    const updateTimestamps = allDatasets
      .map((d) => d.lastUpdated || d.uploadedAt)
      .filter((t) => isValidIsoTimestamp(t))
      .sort();

    const refStarts = allDatasets
      .map((d) => d.reportingPeriodStart)
      .filter(Boolean)
      .sort();

    const dataGaps: DataGapItem[] = [];

    if (!allDatasets.some((d) => d.category === 'WARD_BOUNDARIES_GIS' && d.recordsCount > 0)) {
      dataGaps.push({
        gapId: 'gap-gis-boundaries',
        domain: 'Ward Boundaries & GIS Geometry',
        severity: 'MEDIUM',
        description: 'No verified GIS ward polygon boundary dataset is registered for Dewas.',
        impactOnDecisions: 'Geographic map rendering is intentionally disabled; ward comparison uses tabular register views.',
      });
    }

    if (!allDatasets.some((d) => d.category === 'DOOR_TO_DOOR_COLLECTION' && d.verificationStatus === 'VERIFIED')) {
      dataGaps.push({
        gapId: 'gap-scheduled-collection-denominator',
        domain: 'Door-to-Door Collection Schedules & Vehicle Telemetry',
        severity: 'HIGH',
        description: 'No verified daily scheduled collection beats/trips dataset is connected.',
        impactOnDecisions: 'Collection efficiency percentages cannot be credibly computed without a verified schedule denominator.',
      });
    }

    if (!allDatasets.some((d) => d.category === 'PROCESSING_DISPOSAL_FACILITIES' && d.dataClassification === 'VERIFIED_OFFICIAL')) {
      dataGaps.push({
        gapId: 'gap-live-weighbridge',
        domain: 'Current Weighbridge / MRF Throughput (TPD)',
        severity: 'HIGH',
        description: 'Only Historical Official DEP 2021 waste generation figures exist; no live weighbridge or MRF logs are connected.',
        impactOnDecisions: 'Current citywide waste tonnage cannot be reported; counts are never converted into weight.',
      });
    }

    if (mode === 'LIVE_NON_SIMULATED' && scopedInspections.length === 0 && scopedIssues.length === 0) {
      dataGaps.push({
        gapId: 'gap-live-operational-records',
        domain: 'Live Non-Simulated Field & Civic Operational Records',
        severity: 'HIGH',
        description:
          'No live non-simulated Stage 3C inspections or Stage 3D citizen issue submissions currently exist in this session.',
        impactOnDecisions:
          'Live operational metrics honestly show zero records. Switch to Simulated Ward Sandbox to inspect demonstration analytics or submit live records.',
      });
    }

    if (missingWardCount > 0) {
      dataGaps.push({
        gapId: 'gap-missing-ward-links',
        domain: 'Unassigned Ward Associations',
        severity: 'LOW',
        description: `${missingWardCount} record(s) have no voluntary ward assignment.`,
        impactOnDecisions: 'Excluded from per-ward comparisons and retained in municipal-wide admin triage queue.',
      });
    }

    return {
      provenance: {
        title: 'Data Quality, Provenance & Coverage Audit',
        whatIsMeasured:
          'Completeness, freshness, verification backlog, classification split, and structural data gaps across Stages 3A–3D.',
        includedRecordsDescription:
          'Audits registered datasets, accessible inspections, accessible civic issues, and consented household records.',
        unit: 'Counts & ISO Timestamps',
        reportingPeriod,
        sourceClassifications: Array.from(new Set(allDatasets.map((d) => d.dataClassification))),
        limitations: [
          'A lack of reports or inspections in a ward MUST NOT be interpreted as evidence that the ward has no waste-management problems.',
        ],
      },
      registeredDatasetsCount: allDatasets.length,
      verifiedDatasetsCount: allDatasets.filter((d) => d.verificationStatus === 'VERIFIED').length,
      historicalDatasetsCount: allDatasets.filter((d) => d.dataClassification === 'HISTORICAL_OFFICIAL').length,
      citizenReportedRecordsCount:
        allAccessibleIssues.filter((i) => i.dataClassification === 'CITIZEN_REPORTED').length +
        allHouseholdRecords.filter((h) => h.consentedForMunicipalAggregation && h.sourceClassification === 'CITIZEN_REPORTED').length,
      aiObservedRecordsCount: allHouseholdRecords.filter(
        (h) => h.consentedForMunicipalAggregation && h.sourceClassification === 'AI_OBSERVED'
      ).length,
      simulatedRecordsCount:
        allAccessibleInspections.filter(isSimulatedInspection).length +
        allAccessibleIssues.filter(isSimulatedIssue).length +
        allDatasets.filter((d) => d.dataClassification === 'SIMULATED').length,
      recordsMissingWardCount: missingWardCount,
      recordsIncompleteTimestampCount: incompleteTimestampCount,
      recordsAwaitingVerificationCount: awaitingVerificationCount,
      mostRecentDatasetUpdate: updateTimestamps.length > 0 ? updateTimestamps[updateTimestamps.length - 1] : null,
      oldestDatasetReference: refStarts.length > 0 ? refStarts[0] : null,
      absenceOfReportsDisclaimer:
        'Important Methodological Principle: A lack of citizen reports or field inspections in a ward must NEVER be interpreted as evidence that the ward has no waste-management problems.',
      datasets: datasetSummaries,
      dataGaps,
    };
  }
}

export const municipalIntelligenceService = new MunicipalIntelligenceService();
