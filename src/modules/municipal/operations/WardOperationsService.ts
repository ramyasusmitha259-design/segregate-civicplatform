/**
 * Dewas Ward Operations & Field Inspection Service.
 * Implements Stage 3C Operational Observation and Field Inspection Management.
 * Regulatory Baseline: Solid Waste Management Rules, 2026 (SWM 2026).
 */

import {
  FieldInspectionRecord,
  FieldInspectionCategory,
  OperationalWasteCategory,
  FieldCollectionStatus,
  FieldSegregationStatus,
  InspectionSeverity,
  InspectionReviewStatus,
  SupportingEvidence,
  FieldInspectionAuditEntry,
} from '../../../core/types/operations';
import { MunicipalRole, hasMunicipalPermission } from '../../../core/types/municipal';
import {
  municipalAdministration,
  AUTHORIZED_PLATFORM_OWNER_EMAIL,
} from '../../../core/services/MunicipalAdministrationService';
import { INITIAL_FIELD_INSPECTIONS } from './dewasOperationsSeed';
import { getMunicipalPersistenceAdapter } from '../../../core/services/MunicipalPersistenceAdapter';

export interface InspectionFilterOptions {
  wardNumber?: number | 'ALL';
  category?: FieldInspectionCategory | 'ALL';
  reviewStatus?: InspectionReviewStatus | 'ALL';
  severity?: InspectionSeverity | 'ALL';
  startDate?: string;
  endDate?: string;
  search?: string;
}

export class WardOperationsService {
  private inspections: Map<string, FieldInspectionRecord> = new Map();
  private initialized: boolean = false;

  constructor() {
    this.initialize();
  }

  public initialize(): void {
    if (this.initialized) return;

    const adapter = getMunicipalPersistenceAdapter();
    if (adapter) {
      try {
        const parsed = adapter.read<FieldInspectionRecord[]>('inspections');
        if (Array.isArray(parsed) && parsed.length > 0) {
          this.inspections.clear();
          parsed.forEach((insp: FieldInspectionRecord) => this.inspections.set(insp.inspectionId, insp));
          this.initialized = true;
          return;
        }
      } catch (e) {
        console.warn('Failed to load operations state from persistence adapter, falling back to seed:', e);
      }
    }

    this.resetToSeed();
    this.initialized = true;
  }

  public reloadFromPersistence(): void {
    this.initialized = false;
    this.initialize();
  }

  private resetToSeed(): void {
    this.inspections.clear();
    INITIAL_FIELD_INSPECTIONS.forEach((insp) => {
      this.inspections.set(insp.inspectionId, { ...insp });
    });
    this.persist();
  }

  private persist(): void {
    const adapter = getMunicipalPersistenceAdapter();
    if (!adapter) return;
    try {
      const list = Array.from(this.inspections.values());
      adapter.write('inspections', list);
    } catch (e) {
      console.error('Failed to persist ward operations to server persistence adapter:', e);
    }
  }

  // ==========================================================================
  // ACCESS CONTROL & WARD SCOPING
  // ==========================================================================

  public canAccessInspection(actorEmail: string, inspection: FieldInspectionRecord): boolean {
    const role = municipalAdministration.getUserRoleByEmail(actorEmail);
    if (!hasMunicipalPermission(role, 'WARD_OPERATIONS_VIEW')) {
      return false;
    }
    return municipalAdministration.canUserAccessWardNumber(actorEmail, inspection.wardNumber);
  }

  // ==========================================================================
  // INSPECTION QUERY & RETRIEVAL
  // ==========================================================================

  public getInspections(actorEmail: string, filters?: InspectionFilterOptions): FieldInspectionRecord[] {
    this.initialize();
    const role = municipalAdministration.getUserRoleByEmail(actorEmail);

    if (!hasMunicipalPermission(role, 'WARD_OPERATIONS_VIEW')) {
      throw new Error(`Unauthorized: Role '${role}' lacks permission to view ward operations.`);
    }

    const all = Array.from(this.inspections.values()).sort(
      (a, b) => new Date(b.inspectionTimestamp).getTime() - new Date(a.inspectionTimestamp).getTime()
    );

    return all.filter((insp) => {
      // 1. Strict ward jurisdiction check
      if (!municipalAdministration.canUserAccessWardNumber(actorEmail, insp.wardNumber)) {
        return false;
      }

      if (!filters) return true;

      // 2. Filters
      if (filters.wardNumber && filters.wardNumber !== 'ALL' && insp.wardNumber !== filters.wardNumber) {
        return false;
      }

      if (filters.category && filters.category !== 'ALL' && insp.category !== filters.category) {
        return false;
      }

      if (filters.reviewStatus && filters.reviewStatus !== 'ALL' && insp.reviewStatus !== filters.reviewStatus) {
        return false;
      }

      if (filters.severity && filters.severity !== 'ALL' && insp.severity !== filters.severity) {
        return false;
      }

      if (filters.startDate) {
        const startMs = new Date(filters.startDate).getTime();
        const inspMs = new Date(insp.inspectionTimestamp).getTime();
        if (inspMs < startMs) return false;
      }

      if (filters.endDate) {
        const endMs = filters.endDate.includes('T')
          ? new Date(filters.endDate).getTime()
          : new Date(`${filters.endDate}T23:59:59.999Z`).getTime();
        const inspMs = new Date(insp.inspectionTimestamp).getTime();
        if (inspMs > endMs) return false;
      }

      if (filters.search && filters.search.trim()) {
        const q = filters.search.toLowerCase().trim();
        const match =
          insp.inspectionId.toLowerCase().includes(q) ||
          insp.wardName.toLowerCase().includes(q) ||
          insp.observationDetails.toLowerCase().includes(q) ||
          insp.inspectorName.toLowerCase().includes(q) ||
          insp.inspectorRemarks.toLowerCase().includes(q);
        if (!match) return false;
      }

      return true;
    });
  }

  public getInspectionById(inspectionId: string, actorEmail: string): FieldInspectionRecord | null {
    this.initialize();
    const insp = this.inspections.get(inspectionId);
    if (!insp) return null;

    if (!this.canAccessInspection(actorEmail, insp)) {
      throw new Error(`Unauthorized: Insufficient jurisdiction to access inspection record in Ward ${insp.wardNumber}.`);
    }

    return { ...insp };
  }

  /**
   * Internal read-only status snapshot helper used by Stage 3D CivicIssuesService
   * to keep linkedInspection metadata synchronized with current Stage 3C review state.
   */
  public getLinkedInspectionLiveStatus(inspectionId: string): {
    inspectionId: string;
    category: FieldInspectionCategory;
    reviewStatus: InspectionReviewStatus;
    severity: InspectionSeverity;
    dataClassification: FieldInspectionRecord['dataClassification'];
    isSimulated: boolean;
  } | null {
    this.initialize();
    const insp = this.inspections.get(inspectionId);
    if (!insp) return null;
    return {
      inspectionId: insp.inspectionId,
      category: insp.category,
      reviewStatus: insp.reviewStatus,
      severity: insp.severity,
      dataClassification: insp.dataClassification,
      isSimulated: insp.isSimulated,
    };
  }

  // ==========================================================================
  // INSPECTION SUBMISSION
  // ==========================================================================

  public submitInspection(
    input: {
      wardNumber: number;
      category: FieldInspectionCategory;
      observationDetails: string;
      wasteCategory: OperationalWasteCategory;
      collectionStatus: FieldCollectionStatus;
      segregationStatus: FieldSegregationStatus;
      severity: InspectionSeverity;
      supportingEvidence?: SupportingEvidence;
      inspectorRemarks?: string;
      /**
       * Explicitly preserves whether this inspection originates from a simulated
       * demonstration workflow (`true`) or a live/non-simulated operational workflow (`false`, default).
       */
      isSimulated?: boolean;
    },
    actorEmail: string
  ): FieldInspectionRecord {
    this.initialize();
    const role = municipalAdministration.getUserRoleByEmail(actorEmail);

    // Permission check
    if (!hasMunicipalPermission(role, 'FIELD_INSPECTION_RECORD')) {
      throw new Error(`Unauthorized: Role '${role}' lacks permission to submit field inspection records.`);
    }

    // Ward jurisdiction check
    if (!municipalAdministration.canUserAccessWardNumber(actorEmail, input.wardNumber)) {
      throw new Error(`Unauthorized: You are not assigned to Ward ${input.wardNumber} and cannot record inspections there.`);
    }

    // Required fields validation
    if (!input.wardNumber || input.wardNumber < 1 || input.wardNumber > 45) {
      throw new Error('Valid ward number (1-45) is required.');
    }
    if (!input.category) {
      throw new Error('Inspection category is required.');
    }
    if (!input.observationDetails || !input.observationDetails.trim()) {
      throw new Error('Structured observation details are required.');
    }
    if (!input.wasteCategory) {
      throw new Error('Waste category is required.');
    }
    if (!input.collectionStatus) {
      throw new Error('Collection status observation is required.');
    }
    if (!input.segregationStatus) {
      throw new Error('Segregation status observation is required.');
    }
    if (!input.severity) {
      throw new Error('Severity / priority rating is required.');
    }

    const ward = municipalAdministration.getWardByNumber(input.wardNumber);
    const wardName = ward ? ward.officialWardName : `Ward ${input.wardNumber}`;
    const zoneNumber = ward ? ward.zoneNumber : 1;
    const staffUser = municipalAdministration.getUserByEmail(actorEmail);

    const now = new Date().toISOString();
    const inspectionId = `insp-dewas-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`;

    const initialAudit: FieldInspectionAuditEntry = {
      id: `aud-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`,
      timestamp: now,
      actorEmail,
      actorRole: role,
      actionType: 'INSPECTION_SUBMITTED',
      targetInspectionId: inspectionId,
      reason: 'Field inspection submitted from ward beat monitoring.',
    };

    // Preserve true workflow origin:
    // - Simulated workflow => isSimulated: true, dataClassification: 'SIMULATED'
    // - Non-simulated operational workflow => isSimulated: false, dataClassification: 'CITIZEN_REPORTED' (unverified operational observation; NEVER auto-VERIFIED_OFFICIAL)
    const isSimulatedRecord = input.isSimulated === true;
    const initialClassification = isSimulatedRecord ? 'SIMULATED' : 'CITIZEN_REPORTED';

    const newRecord: FieldInspectionRecord = {
      inspectionId,
      municipalityId: 'dewas-dmc-mp',
      municipalityName: 'Dewas Municipal Corporation',
      wardNumber: input.wardNumber,
      wardName,
      zoneNumber,
      inspectorId: staffUser ? staffUser.userId : `usr-${actorEmail.split('@')[0]}`,
      inspectorName: staffUser ? staffUser.displayName : actorEmail,
      inspectorEmail: actorEmail,
      inspectorRole: role,
      inspectionTimestamp: now,
      category: input.category,
      observationDetails: input.observationDetails.trim(),
      wasteCategory: input.wasteCategory,
      collectionStatus: input.collectionStatus,
      segregationStatus: input.segregationStatus,
      severity: input.severity,
      supportingEvidence: input.supportingEvidence,
      inspectorRemarks: input.inspectorRemarks?.trim() || '',
      dataClassification: initialClassification,
      reviewStatus: 'PENDING_REVIEW',
      isSimulated: isSimulatedRecord,
      lastUpdated: now,
      auditHistory: [initialAudit],
    };

    this.inspections.set(inspectionId, newRecord);
    this.persist();
    return { ...newRecord };
  }

  // ==========================================================================
  // INSPECTION REVIEW & VERIFICATION LIFECYCLE
  // ==========================================================================

  public reviewInspection(
    inspectionId: string,
    action: 'APPROVE_VERIFY' | 'REJECT' | 'REQUEST_ACTION' | 'SET_UNDER_REVIEW',
    reviewRemarks: string,
    actorEmail: string
  ): FieldInspectionRecord {
    this.initialize();
    const role = municipalAdministration.getUserRoleByEmail(actorEmail);
    const current = this.inspections.get(inspectionId);

    if (!current) {
      throw new Error(`Inspection record '${inspectionId}' not found.`);
    }

    if (!this.canAccessInspection(actorEmail, current)) {
      throw new Error(`Unauthorized: Insufficient jurisdiction for Ward ${current.wardNumber}.`);
    }

    if (!reviewRemarks || !reviewRemarks.trim()) {
      throw new Error('Mandatory review remarks are required for any review or verification adjudication.');
    }

    // Role-permission verification:
    // Only PLATFORM_OWNER or MUNICIPAL_ADMIN can grant official verification status!
    if (action === 'APPROVE_VERIFY') {
      if (!hasMunicipalPermission(role, 'FIELD_INSPECTION_VERIFY')) {
        throw new Error(`Forbidden: Role '${role}' lacks 'FIELD_INSPECTION_VERIFY' authority to certify official inspections.`);
      }
    } else {
      if (!hasMunicipalPermission(role, 'FIELD_INSPECTION_REVIEW')) {
        throw new Error(`Forbidden: Role '${role}' lacks 'FIELD_INSPECTION_REVIEW' authority.`);
      }
    }

    const now = new Date().toISOString();
    let newReviewStatus: InspectionReviewStatus;
    let auditAction: FieldInspectionAuditEntry['actionType'];
    let newClassification = current.dataClassification;

    if (action === 'APPROVE_VERIFY') {
      newReviewStatus = 'VERIFIED';
      auditAction = 'INSPECTION_VERIFIED';
      // Only genuine non-simulated operational records promote to VERIFIED_OFFICIAL.
      // Simulated demonstration records stay SIMULATED so sandbox data never poses as official records.
      newClassification = current.isSimulated ? 'SIMULATED' : 'VERIFIED_OFFICIAL';
    } else if (action === 'REJECT') {
      newReviewStatus = 'REJECTED';
      auditAction = 'INSPECTION_REJECTED';
    } else if (action === 'REQUEST_ACTION') {
      newReviewStatus = 'ACTION_REQUIRED';
      auditAction = 'REMEDIATION_TRIGGERED';
    } else {
      newReviewStatus = 'UNDER_REVIEW';
      auditAction = 'INSPECTION_REVIEWED';
    }

    const auditEntry: FieldInspectionAuditEntry = {
      id: `aud-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`,
      timestamp: now,
      actorEmail,
      actorRole: role,
      actionType: auditAction,
      targetInspectionId: inspectionId,
      previousValues: {
        reviewStatus: current.reviewStatus,
        dataClassification: current.dataClassification,
      },
      newValues: {
        reviewStatus: newReviewStatus,
        dataClassification: newClassification,
      },
      reason: reviewRemarks.trim(),
    };

    const updated: FieldInspectionRecord = {
      ...current,
      reviewStatus: newReviewStatus,
      dataClassification: newClassification,
      reviewedBy: actorEmail,
      reviewedAt: now,
      reviewRemarks: reviewRemarks.trim(),
      lastUpdated: now,
      auditHistory: [auditEntry, ...current.auditHistory],
    };

    this.inspections.set(inspectionId, updated);
    this.persist();
    return { ...updated };
  }

  // ==========================================================================
  // EDIT INSPECTION
  // ==========================================================================

  public editInspection(
    inspectionId: string,
    updates: Partial<Pick<FieldInspectionRecord, 'observationDetails' | 'severity' | 'collectionStatus' | 'segregationStatus' | 'inspectorRemarks'>>,
    actorEmail: string,
    reason: string
  ): FieldInspectionRecord {
    this.initialize();
    const role = municipalAdministration.getUserRoleByEmail(actorEmail);
    const current = this.inspections.get(inspectionId);

    if (!current) {
      throw new Error(`Inspection record '${inspectionId}' not found.`);
    }

    if (!this.canAccessInspection(actorEmail, current)) {
      throw new Error(`Unauthorized: Insufficient jurisdiction for Ward ${current.wardNumber}.`);
    }

    // Verified records cannot be modified without verification authority
    if (current.reviewStatus === 'VERIFIED' && !hasMunicipalPermission(role, 'FIELD_INSPECTION_VERIFY')) {
      throw new Error('Forbidden: Cannot modify a verified inspection record without verification authority.');
    }

    if (!reason || !reason.trim()) {
      throw new Error('A mandatory reason is required for editing inspection records.');
    }

    const now = new Date().toISOString();
    const auditEntry: FieldInspectionAuditEntry = {
      id: `aud-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`,
      timestamp: now,
      actorEmail,
      actorRole: role,
      actionType: 'INSPECTION_EDITED',
      targetInspectionId: inspectionId,
      previousValues: { ...current },
      newValues: updates,
      reason: reason.trim(),
    };

    const updated: FieldInspectionRecord = {
      ...current,
      ...updates,
      lastUpdated: now,
      auditHistory: [auditEntry, ...current.auditHistory],
    };

    this.inspections.set(inspectionId, updated);
    this.persist();
    return { ...updated };
  }

  // ==========================================================================
  // OPERATIONAL METRICS & OVERVIEW
  // ==========================================================================

  public getOperationalMetrics(actorEmail: string) {
    this.initialize();
    const accessible = this.getInspections(actorEmail);

    const totalInspections = accessible.length;
    const inspectionsByWard: Record<number, number> = {};
    const inspectionsByCategory: Record<string, number> = {};
    const collectionStatusDistribution: Record<string, number> = {};
    const segregationStatusDistribution: Record<string, number> = {};
    const severityDistribution: Record<string, number> = {};

    let mixedWasteObservationsCount = 0;
    let collectionMissedCount = 0;
    let openOperationalIssues = 0;
    let pendingReviewCount = 0;
    let verifiedCount = 0;
    let simulatedCount = 0;

    accessible.forEach((insp) => {
      // By ward
      inspectionsByWard[insp.wardNumber] = (inspectionsByWard[insp.wardNumber] || 0) + 1;

      // By category
      inspectionsByCategory[insp.category] = (inspectionsByCategory[insp.category] || 0) + 1;

      // Statuses
      collectionStatusDistribution[insp.collectionStatus] =
        (collectionStatusDistribution[insp.collectionStatus] || 0) + 1;
      segregationStatusDistribution[insp.segregationStatus] =
        (segregationStatusDistribution[insp.segregationStatus] || 0) + 1;
      severityDistribution[insp.severity] = (severityDistribution[insp.severity] || 0) + 1;

      // Mixed waste count
      if (
        insp.collectionStatus === 'MIXED_WASTE_COLLECTED' ||
        insp.segregationStatus === 'COMMINGLED_UNSEGREGATED' ||
        insp.category === 'MIXED_WASTE_COLLECTION'
      ) {
        mixedWasteObservationsCount++;
      }

      // Missed collection count
      if (insp.collectionStatus === 'COLLECTION_MISSED') {
        collectionMissedCount++;
      }

      // Open operational issues (High/Critical or Action Required)
      if (insp.severity === 'HIGH' || insp.severity === 'CRITICAL' || insp.reviewStatus === 'ACTION_REQUIRED') {
        openOperationalIssues++;
      }

      // Review statuses
      if (insp.reviewStatus === 'PENDING_REVIEW') pendingReviewCount++;
      if (insp.reviewStatus === 'VERIFIED') verifiedCount++;
      if (insp.isSimulated) simulatedCount++;
    });

    return {
      totalInspections,
      inspectionsByWard,
      inspectionsByCategory,
      collectionStatusDistribution,
      segregationStatusDistribution,
      severityDistribution,
      mixedWasteObservationsCount,
      collectionMissedCount,
      openOperationalIssues,
      pendingReviewCount,
      verifiedCount,
      simulatedCount,
    };
  }

  public resetToBaselineSeed(actorEmail: string): void {
    const role = municipalAdministration.getUserRoleByEmail(actorEmail);
    if (!hasMunicipalPermission(role, 'MUNICIPAL_PILOT_CREATE_CONFIG')) {
      throw new Error('Unauthorized');
    }
    this.resetToSeed();
  }
}

export const wardOperations = new WardOperationsService();
