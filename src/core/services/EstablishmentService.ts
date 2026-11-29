/**
 * Segregate Platform — Business & Establishment Waste Service.
 * Manages commercial, industrial, healthcare, institutional, and residential bulk waste profiles,
 * daily waste handovers, sanitation worker collection verifications, and compliance inspections.
 *
 * Enforces:
 * - Multi-municipality isolation (Dewas, Ujjain, etc.)
 * - Ward-level jurisdiction scoping for inspectors and ward officers
 * - Privacy protection (no leakage of private business contact info to unauthenticated users)
 * - Strict non-conversion of weight and transparent self-reported vs verified indicators
 */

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
  BwgEligibilityStatus,
  BwgCriteriaAssessment,
  BwgRegistrationDetails,
  OnSiteProcessingRecord,
  OnSiteProcessingType,
  ExtendedBwgResponsibilityRecord,
  PlasticRecyclerTransferRecord,
  BwgCertificateRecord,
  WasteStreamInventoryRecord,
  WasteQuantityReconciliation,
  SegregationComplianceAudit,
  evaluateBwgCriteria,
} from '../types/establishment';
import { municipalAdministration, DEFAULT_PILOT_MUNICIPALITY_ID } from './MunicipalAdministrationService';
import { isPlatformOwnerEmail } from '../config/platformOwner';
import { getMunicipalPersistenceAdapter } from './MunicipalPersistenceAdapter';
import {
  INITIAL_DEWAS_ESTABLISHMENTS,
  INITIAL_DEWAS_HANDOVERS,
  INITIAL_DEWAS_ESTABLISHMENT_INSPECTIONS,
  INITIAL_DEWAS_ON_SITE_PROCESSING,
  INITIAL_DEWAS_EPR_AGREEMENTS,
  INITIAL_DEWAS_BWG_CERTIFICATES,
  INITIAL_DEWAS_STREAM_INVENTORIES,
  INITIAL_DEWAS_RECYCLER_TRANSFERS,
} from '../../modules/municipal/dewasEstablishmentSeed';

export interface PersistedEstablishmentState {
  establishments: EstablishmentRecord[];
  handovers: WasteHandoverRecord[];
  inspections: EstablishmentInspectionRecord[];
  onSiteProcessing?: OnSiteProcessingRecord[];
  eprAgreements?: ExtendedBwgResponsibilityRecord[];
  recyclerTransfers?: PlasticRecyclerTransferRecord[];
  bwgCertificates?: BwgCertificateRecord[];
  streamInventories?: WasteStreamInventoryRecord[];
}

export class EstablishmentService {
  private establishments: Map<string, EstablishmentRecord> = new Map();
  private handovers: Map<string, WasteHandoverRecord> = new Map();
  private inspections: Map<string, EstablishmentInspectionRecord> = new Map();
  private onSiteProcessing: Map<string, OnSiteProcessingRecord> = new Map();
  private eprAgreements: Map<string, ExtendedBwgResponsibilityRecord> = new Map();
  private recyclerTransfers: Map<string, PlasticRecyclerTransferRecord> = new Map();
  private bwgCertificates: Map<string, BwgCertificateRecord> = new Map();
  private streamInventories: Map<string, WasteStreamInventoryRecord> = new Map();

  constructor() {
    this.reloadFromPersistence();
  }

  private committedState: PersistedEstablishmentState | null = null;

  private restoreState(stored: Partial<PersistedEstablishmentState>): void {
    this.establishments.clear();
    this.handovers.clear();
    this.inspections.clear();
    this.onSiteProcessing.clear();
    this.eprAgreements.clear();
    this.recyclerTransfers.clear();
    this.bwgCertificates.clear();
    this.streamInventories.clear();

    const state = structuredClone(stored);
    (state.establishments || []).forEach((e) => this.establishments.set(e.establishmentId, e));
    (state.handovers || []).forEach((h) => this.handovers.set(h.handoverId, h));
    (state.inspections || []).forEach((i) => this.inspections.set(i.inspectionId, i));
    (state.onSiteProcessing || []).forEach((p) => this.onSiteProcessing.set(p.recordId, p));
    (state.eprAgreements || []).forEach((a) => this.eprAgreements.set(a.agreementId, a));
    (state.recyclerTransfers || []).forEach((t) => this.recyclerTransfers.set(t.transferId, t));
    (state.bwgCertificates || []).forEach((c) => this.bwgCertificates.set(c.certificateId, c));
    (state.streamInventories || []).forEach((inv) => this.streamInventories.set(inv.inventoryId, inv));
  }

  public reloadFromPersistence(): void {
    const adapter = getMunicipalPersistenceAdapter();
    const stored = adapter?.read<PersistedEstablishmentState>('establishments');
    if (stored) {
      this.restoreState(stored);
      this.committedState = stored;
      return;
    }

    this.restoreState({});
    this.committedState = null;

    // Default Seed Baseline
    INITIAL_DEWAS_ESTABLISHMENTS.forEach((e) => this.establishments.set(e.establishmentId, { ...e }));
    INITIAL_DEWAS_HANDOVERS.forEach((h) => this.handovers.set(h.handoverId, { ...h }));
    INITIAL_DEWAS_ESTABLISHMENT_INSPECTIONS.forEach((i) => this.inspections.set(i.inspectionId, { ...i }));
    INITIAL_DEWAS_ON_SITE_PROCESSING.forEach((p) => this.onSiteProcessing.set(p.recordId, { ...p }));
    INITIAL_DEWAS_EPR_AGREEMENTS.forEach((a) => this.eprAgreements.set(a.agreementId, { ...a }));
    INITIAL_DEWAS_RECYCLER_TRANSFERS.forEach((t) => this.recyclerTransfers.set(t.transferId, { ...t }));
    INITIAL_DEWAS_BWG_CERTIFICATES.forEach((c) => this.bwgCertificates.set(c.certificateId, { ...c }));
    INITIAL_DEWAS_STREAM_INVENTORIES.forEach((inv) => this.streamInventories.set(inv.inventoryId, { ...inv }));
    this.persist();
  }

  private persist(): void {
    const adapter = getMunicipalPersistenceAdapter();
    if (!adapter) return;
    const snapshot: PersistedEstablishmentState = structuredClone({
      establishments: Array.from(this.establishments.values()),
      handovers: Array.from(this.handovers.values()),
      inspections: Array.from(this.inspections.values()),
      onSiteProcessing: Array.from(this.onSiteProcessing.values()),
      eprAgreements: Array.from(this.eprAgreements.values()),
      recyclerTransfers: Array.from(this.recyclerTransfers.values()),
      bwgCertificates: Array.from(this.bwgCertificates.values()),
      streamInventories: Array.from(this.streamInventories.values()),
    });
    try {
      adapter.write('establishments', snapshot);
      this.committedState = snapshot;
    } catch (error) {
      this.restoreState(this.committedState ?? {});
      throw error;
    }
  }

  private persistEstablishments(): void {
    this.persist();
  }

  private persistHandovers(): void {
    this.persist();
  }

  private persistInspections(): void {
    this.persist();
  }

  private persistOnSiteProcessing(): void {
    this.persist();
  }

  private persistEprAgreements(): void {
    this.persist();
  }

  private persistBwgCertificates(): void {
    this.persist();
  }

  // ============================================================================
  // ACCESS CONTROL & SCOPING
  // ============================================================================

  private isAuthorizedToAccessEstablishment(
    establishment: EstablishmentRecord,
    actorEmail: string
  ): boolean {
    const normActor = actorEmail.toLowerCase().trim();
    if (!normActor) return false;
    if (isPlatformOwnerEmail(normActor)) return true;

    // Direct establishment manager or contact
    if (
      establishment.managerEmail.toLowerCase().trim() === normActor ||
      establishment.authorizedContact.email.toLowerCase().trim() === normActor
    ) {
      return true;
    }

    // Municipal staff jurisdiction checks
    const staff = municipalAdministration.getUserByEmail(normActor);
    if (!staff) return false;

    // Cross-municipality isolation: staff can never access other municipalities
    if (staff.municipalityId !== establishment.municipalityId) {
      return false;
    }

    // Platform-wide or municipality-wide roles
    if (
      staff.role === 'PLATFORM_OWNER' ||
      staff.role === 'SUPER_ADMIN' ||
      staff.role === 'MUNICIPAL_ADMIN' ||
      staff.role === 'SANITATION_HEAD'
    ) {
      return true;
    }

    // Ward-scoped staff: check if assigned to this ward
    return municipalAdministration.canUserAccessWardNumber(
      normActor,
      establishment.wardNumber,
      establishment.municipalityId
    );
  }

  // ============================================================================
  // ESTABLISHMENT REGISTRATION & QUERIES
  // ============================================================================

  public getEstablishments(
    actorEmail: string,
    filters?: {
      municipalityId?: string;
      wardNumber?: number;
      category?: EstablishmentMainCategory;
      registrationStatus?: EstablishmentRegistrationStatus;
      search?: string;
    }
  ): EstablishmentRecord[] {
    const normActor = actorEmail.toLowerCase().trim();
    const staff = municipalAdministration.getUserByEmail(normActor);
    const targetMuni = filters?.municipalityId || staff?.municipalityId || DEFAULT_PILOT_MUNICIPALITY_ID;

    // Security check: staff querying different municipality is rejected
    if (staff && staff.municipalityId && filters?.municipalityId && staff.municipalityId !== filters.municipalityId) {
      if (!isPlatformOwnerEmail(normActor) && staff.role !== 'SUPER_ADMIN') {
        throw new Error('Forbidden: Cross-municipality establishment access denied.');
      }
    }

    return Array.from(this.establishments.values()).filter((est) => {
      // Municipality filter
      if (est.municipalityId !== targetMuni) return false;

      // Access authorization
      if (!this.isAuthorizedToAccessEstablishment(est, normActor)) {
        return false;
      }

      // Ward filter
      if (filters?.wardNumber !== undefined && est.wardNumber !== filters.wardNumber) {
        return false;
      }

      // Category filter
      if (filters?.category && est.mainCategory !== filters.category) {
        return false;
      }

      // Registration status filter
      if (filters?.registrationStatus && est.registrationStatus !== filters.registrationStatus) {
        return false;
      }

      // Search query
      if (filters?.search) {
        const q = filters.search.toLowerCase().trim();
        const matchName = est.name.toLowerCase().includes(q);
        const matchReg = est.registrationNumber.toLowerCase().includes(q);
        const matchLoc = est.locality.toLowerCase().includes(q);
        const matchSub = est.subcategory.toLowerCase().includes(q);
        if (!matchName && !matchReg && !matchLoc && !matchSub) return false;
      }

      return true;
    });
  }

  public getEstablishmentById(establishmentId: string, actorEmail: string): EstablishmentRecord {
    const est = this.establishments.get(establishmentId);
    if (!est) {
      throw new Error(`Establishment with ID "${establishmentId}" not found.`);
    }

    if (!this.isAuthorizedToAccessEstablishment(est, actorEmail)) {
      throw new Error('Forbidden: You do not have permission to view this establishment.');
    }

    return est;
  }

  public registerEstablishment(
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
    actorEmail: string
  ): EstablishmentRecord {
    const normActor = actorEmail.toLowerCase().trim();
    if (!payload.name || payload.name.trim().length === 0) {
      throw new Error('Validation failed: Establishment name is required.');
    }
    if (!payload.mainCategory || !ESTABLISHMENT_CATEGORIES[payload.mainCategory]) {
      throw new Error(`Validation failed: Invalid establishment category "${payload.mainCategory}".`);
    }
    if (!payload.wardNumber || payload.wardNumber < 1) {
      throw new Error('Validation failed: A valid ward number is required.');
    }
    if (!payload.authorizedContact?.fullName || !payload.authorizedContact?.email) {
      throw new Error('Validation failed: Authorized contact name and email are required.');
    }

    const municipalityId = payload.municipalityId || DEFAULT_PILOT_MUNICIPALITY_ID;
    const muni = municipalAdministration.getMunicipalityProfile(municipalityId);
    const ward = municipalAdministration.getWardByNumber(payload.wardNumber, municipalityId);
    if (!ward) {
      throw new Error(`Validation failed: Ward ${payload.wardNumber} is not registered in ${muni.municipalityName}.`);
    }

    const now = new Date().toISOString();
    const estCount = this.establishments.size + 1;
    const establishmentId = `est-${municipalityId.split('-')[0]}-${Date.now().toString(36)}-${Math.random().toString(36).substring(2, 6)}`;
    const registrationNumber = `EST-${municipalityId.toUpperCase().slice(0, 3)}-W${payload.wardNumber}-${String(estCount).padStart(3, '0')}`;

    // SWM 2026 Criteria Assessment
    const profiles = payload.wasteProfiles || [];
    const totalDailyKg =
      payload.dailyWasteGenerationKg !== undefined
        ? payload.dailyWasteGenerationKg
        : profiles.reduce((sum, p) => sum + (p.estimatedQuantityPerDayKg || 0), 0);

    const criteriaAssessment = evaluateBwgCriteria({
      floorAreaSqM: payload.floorAreaSqM,
      waterConsumptionLitresPerDay: payload.waterConsumptionLitresPerDay,
      dailyWasteGenerationKg: totalDailyKg,
    });

    const isBulkWasteGenerator = criteriaAssessment.qualifiesForBwg || payload.mainCategory === 'RESIDENTIAL_COMMUNITY';
    let bwgEligibilityStatus: BwgEligibilityStatus = 'NOT_ELIGIBLE';
    if (isBulkWasteGenerator) {
      bwgEligibilityStatus = payload.submitForVerification ? 'AWAITING_VERIFICATION' : 'SELF_REPORTED';
    }

    const bwgDetails: BwgRegistrationDetails = {
      eligibilityStatus: bwgEligibilityStatus,
      criteriaAssessment,
      onSiteProcessingDeclared: Boolean(payload.onSiteProcessingDeclared),
      onSiteProcessingType: payload.onSiteProcessingType || (payload.onSiteProcessingDeclared ? 'COMPOSTING_AEROBIC' : 'NONE'),
      onSiteCapacityKgPerDay: payload.onSiteCapacityKgPerDay,
      extendedResponsibilityPartner: payload.extendedResponsibilityPartner,
    };

    const newEst: EstablishmentRecord = {
      establishmentId,
      registrationNumber,
      name: payload.name.trim(),
      mainCategory: payload.mainCategory,
      subcategory: payload.subcategory || ESTABLISHMENT_CATEGORIES[payload.mainCategory].defaultSubcategories[0],
      municipalityId,
      municipalityName: muni.municipalityName,
      wardNumber: payload.wardNumber,
      wardName: ward.officialWardName,
      zoneNumber: ward.zoneNumber,
      address: payload.address || 'Address on file',
      locality: payload.locality || `${ward.officialWardName} sector`,
      authorizedContact: {
        fullName: payload.authorizedContact.fullName.trim(),
        designation: payload.authorizedContact.designation?.trim() || 'Authorized Representative',
        email: payload.authorizedContact.email.toLowerCase().trim(),
        phoneNumber: payload.authorizedContact.phoneNumber || '+91 00000 00000',
        preferredContactMethod: payload.authorizedContact.preferredContactMethod || 'EMAIL',
      },
      managerEmail: normActor || payload.authorizedContact.email.toLowerCase().trim(),
      operatingStatus: 'ACTIVE',
      registrationStatus: payload.submitForVerification ? 'SUBMITTED' : 'DRAFT',
      isBulkWasteGenerator,
      bwgDetails,
      wasteProfiles: profiles,
      collectionSchedule: {
        frequency: payload.collectionFrequency || 'DAILY',
        preferredTimeSlot: payload.preferredTimeSlot || 'MORNING_07_10',
        specialHandlingRequired: ESTABLISHMENT_CATEGORIES[payload.mainCategory].requiresSpecializedHandling,
      },
      dataClassification: 'CITIZEN_REPORTED',
      isSimulated: false,
      createdAt: now,
      lastUpdatedAt: now,
    };

    this.establishments.set(establishmentId, newEst);
    this.persistEstablishments();
    return newEst;
  }

  public updateEstablishment(
    establishmentId: string,
    updates: Partial<EstablishmentRecord>,
    actorEmail: string
  ): EstablishmentRecord {
    const est = this.getEstablishmentById(establishmentId, actorEmail);
    const now = new Date().toISOString();

    if (updates.name) est.name = updates.name.trim();
    if (updates.subcategory) est.subcategory = updates.subcategory;
    if (updates.address) est.address = updates.address;
    if (updates.locality) est.locality = updates.locality;
    if (updates.operatingStatus) est.operatingStatus = updates.operatingStatus;
    if (updates.wasteProfiles) {
      est.wasteProfiles = updates.wasteProfiles;
      const totalDailyKg = est.wasteProfiles.reduce((sum, p) => sum + (p.estimatedQuantityPerDayKg || 0), 0);
      est.isBulkWasteGenerator = totalDailyKg >= 100 || est.mainCategory === 'RESIDENTIAL_COMMUNITY';
    }
    if (updates.collectionSchedule) {
      est.collectionSchedule = { ...est.collectionSchedule, ...updates.collectionSchedule };
    }
    if (updates.authorizedContact) {
      est.authorizedContact = { ...est.authorizedContact, ...updates.authorizedContact };
    }

    // Status transition to SUBMITTED if currently DRAFT and requested
    if (updates.registrationStatus === 'SUBMITTED' && est.registrationStatus === 'DRAFT') {
      est.registrationStatus = 'SUBMITTED';
    }

    est.lastUpdatedAt = now;
    this.establishments.set(establishmentId, est);
    this.persistEstablishments();
    return est;
  }

  public verifyEstablishment(
    establishmentId: string,
    actorEmail: string,
    remarks: string
  ): EstablishmentRecord {
    const normActor = actorEmail.toLowerCase().trim();
    const staff = municipalAdministration.getUserByEmail(normActor);
    const isOwner = isPlatformOwnerEmail(normActor);

    if (!isOwner && (!staff || !municipalAdministration.verifyPermission(normActor, 'ESTABLISHMENT_VERIFY'))) {
      throw new Error('Forbidden: Only authorized ward officers or municipal administrators can verify establishments.');
    }

    const est = this.establishments.get(establishmentId);
    if (!est) throw new Error(`Establishment "${establishmentId}" not found.`);

    if (!isOwner && staff && staff.municipalityId !== est.municipalityId) {
      throw new Error('Forbidden: Cross-municipality establishment verification denied.');
    }

    const now = new Date().toISOString();
    est.registrationStatus = 'VERIFIED';
    est.verificationDetails = {
      verifiedByEmail: normActor,
      verifiedByName: staff?.displayName || (isOwner ? 'Platform Administrator' : normActor),
      verifiedByRole: staff?.role || 'PLATFORM_OWNER',
      verifiedAt: now,
      remarks: remarks?.trim() || 'On-site segregation setup and operational waste profile verified.',
    };
    est.dataClassification = 'VERIFIED_OFFICIAL';
    est.lastUpdatedAt = now;

    this.establishments.set(establishmentId, est);
    this.persistEstablishments();
    return est;
  }

  public rejectEstablishment(
    establishmentId: string,
    actorEmail: string,
    reason: string
  ): EstablishmentRecord {
    const normActor = actorEmail.toLowerCase().trim();
    const staff = municipalAdministration.getUserByEmail(normActor);
    const isOwner = isPlatformOwnerEmail(normActor);

    if (!isOwner && (!staff || !municipalAdministration.verifyPermission(normActor, 'ESTABLISHMENT_VERIFY'))) {
      throw new Error('Forbidden: Only authorized officials can reject establishment registrations.');
    }

    const est = this.establishments.get(establishmentId);
    if (!est) throw new Error(`Establishment "${establishmentId}" not found.`);

    const now = new Date().toISOString();
    est.registrationStatus = 'REJECTED';
    est.rejectionDetails = {
      rejectedByEmail: normActor,
      rejectedAt: now,
      reason: reason?.trim() || 'Establishment waste registration did not meet minimum criteria or boundary jurisdiction.',
    };
    est.lastUpdatedAt = now;

    this.establishments.set(establishmentId, est);
    this.persistEstablishments();
    return est;
  }

  // ============================================================================
  // WASTE HANDOVER LOGGING & CONFIRMATION
  // ============================================================================

  public logHandover(
    establishmentId: string,
    payload: {
      wasteStreamScope: 'MUNICIPAL_STANDARD' | 'SPECIALIZED_REGULATED';
      wasteCategory: any;
      streamName: string;
      quantityReportedKg: number;
      quantityUnit?: 'KG' | 'LITRES' | 'BAGS' | 'DRUMS' | 'TONNES';
      establishmentRemarks?: string;
    },
    actorEmail: string
  ): WasteHandoverRecord {
    const est = this.getEstablishmentById(establishmentId, actorEmail);
    if (!payload.streamName || !payload.wasteCategory) {
      throw new Error('Validation failed: Waste stream name and category are required.');
    }
    if (typeof payload.quantityReportedKg !== 'number' || payload.quantityReportedKg <= 0) {
      throw new Error('Validation failed: Handover quantity must be greater than zero.');
    }

    const now = new Date().toISOString();
    const handoverId = `hnd-${Date.now().toString(36)}-${Math.random().toString(36).substring(2, 6)}`;

    const handover: WasteHandoverRecord = {
      handoverId,
      establishmentId: est.establishmentId,
      establishmentName: est.name,
      municipalityId: est.municipalityId,
      wardNumber: est.wardNumber,
      handoverTimestamp: now,
      date: now.slice(0, 10),
      wasteStreamScope: payload.wasteStreamScope,
      wasteCategory: payload.wasteCategory,
      streamName: payload.streamName,
      quantityReportedKg: Math.round(payload.quantityReportedKg * 10) / 10,
      quantityUnit: payload.quantityUnit || 'KG',
      handoverStatus: 'PENDING_WORKER_CONFIRMATION',
      reportedByEmail: actorEmail,
      reportedByName: est.authorizedContact.fullName,
      establishmentRemarks: payload.establishmentRemarks?.trim(),
      provenanceSource: 'ESTABLISHMENT_SELF_REPORTED',
      dataClassification: 'CITIZEN_REPORTED',
      isSimulated: est.isSimulated,
    };

    this.handovers.set(handoverId, handover);
    this.persistHandovers();
    return handover;
  }

  public getHandovers(establishmentId: string, actorEmail: string): WasteHandoverRecord[] {
    const est = this.getEstablishmentById(establishmentId, actorEmail);
    return Array.from(this.handovers.values())
      .filter((h) => h.establishmentId === est.establishmentId)
      .sort((a, b) => new Date(b.handoverTimestamp).getTime() - new Date(a.handoverTimestamp).getTime());
  }

  public confirmHandoverByWorker(
    handoverId: string,
    actorEmail: string,
    payload: {
      compliance: 'FULL_COMPLIANCE' | 'PARTIAL_CONTAMINATION' | 'COMMINGLED_REJECTED';
      remarks?: string;
      vehicleNumber?: string;
    }
  ): WasteHandoverRecord {
    const handover = this.handovers.get(handoverId);
    if (!handover) throw new Error(`Handover record "${handoverId}" not found.`);

    const normActor = actorEmail.toLowerCase().trim();
    const staff = municipalAdministration.getUserByEmail(normActor);
    const isOwner = isPlatformOwnerEmail(normActor);

    if (!isOwner && (!staff || (staff.role !== 'SANITATION_WORKER' && staff.role !== 'FIELD_SUPERVISOR' && !staff.role.includes('ADMIN')))) {
      throw new Error('Forbidden: Only sanitation workers, supervisors, or administrators can confirm handovers.');
    }

    handover.handoverStatus =
      payload.compliance === 'COMMINGLED_REJECTED' ? 'REJECTED_CONTAMINATED' : 'CONFIRMED_COLLECTED';
    handover.segregationComplianceObserved = payload.compliance;
    handover.collectorRemarks = payload.remarks?.trim() || 'Handover verified and loaded into route tipper.';
    handover.collectionVehicleNumber = payload.vehicleNumber || 'MP-41-DA-1024';
    handover.workerUserId = staff?.userId || 'worker-staff';
    handover.workerName = staff?.displayName || normActor;
    handover.workerEmail = normActor;
    handover.provenanceSource = 'SANITATION_WORKER_OBSERVATION';

    this.handovers.set(handoverId, handover);
    this.persistHandovers();
    return handover;
  }

  // ============================================================================
  // COMPLIANCE INSPECTIONS
  // ============================================================================

  public recordInspection(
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
    actorEmail: string
  ): EstablishmentInspectionRecord {
    const normActor = actorEmail.toLowerCase().trim();
    const staff = municipalAdministration.getUserByEmail(normActor);
    const isOwner = isPlatformOwnerEmail(normActor);

    if (!isOwner && (!staff || !municipalAdministration.verifyPermission(normActor, 'FIELD_INSPECTION_RECORD'))) {
      throw new Error('Forbidden: Only Sanitary Inspectors or Ward Officers can record establishment inspections.');
    }

    const est = this.establishments.get(establishmentId);
    if (!est) throw new Error(`Establishment "${establishmentId}" not found.`);

    if (!isOwner && staff && staff.municipalityId !== est.municipalityId) {
      throw new Error('Forbidden: Cross-municipality establishment inspection denied.');
    }

    const now = new Date().toISOString();
    const inspectionId = `insp-est-${Date.now().toString(36)}-${Math.random().toString(36).substring(2, 6)}`;
    const hasCorrectiveActions = Boolean(payload.correctiveActionsRequired && payload.correctiveActionsRequired.trim().length > 0);

    const inspection: EstablishmentInspectionRecord = {
      inspectionId,
      establishmentId: est.establishmentId,
      establishmentName: est.name,
      municipalityId: est.municipalityId,
      wardNumber: est.wardNumber,
      wardName: est.wardName,
      zoneNumber: est.zoneNumber,
      inspectionDate: payload.inspectionDate || now.slice(0, 10),
      inspectedAt: now,
      inspectorEmail: normActor,
      inspectorName: staff?.displayName || (isOwner ? 'Platform Inspector' : normActor),
      inspectorRole: staff?.role || 'SANITARY_INSPECTOR',
      segregationPracticesObserved: payload.segregationPracticesObserved,
      onSiteCompostingStatus: payload.onSiteCompostingStatus,
      sanitaryWasteSeparationObserved: payload.sanitaryWasteSeparationObserved,
      specializedHazardousSeparationObserved: payload.specializedHazardousSeparationObserved,
      findingsSummary: payload.findingsSummary.trim(),
      correctiveActionsRequired: payload.correctiveActionsRequired?.trim(),
      targetClosureDate: payload.targetClosureDate,
      linkedCorrectiveActionId: payload.linkedCorrectiveActionId,
      closureStatus: hasCorrectiveActions ? 'CORRECTIVE_ACTION_REQUIRED' : 'CLOSED',
      closedAt: hasCorrectiveActions ? undefined : now,
      closedByEmail: hasCorrectiveActions ? undefined : normActor,
      closureVerificationRemarks: hasCorrectiveActions ? undefined : 'Inspection completed with no outstanding violations.',
      dataClassification: 'VERIFIED_OFFICIAL',
      isSimulated: est.isSimulated,
    };

    this.inspections.set(inspectionId, inspection);
    this.persistInspections();
    return inspection;
  }

  public getInspections(establishmentId: string, actorEmail: string): EstablishmentInspectionRecord[] {
    const est = this.getEstablishmentById(establishmentId, actorEmail);
    return Array.from(this.inspections.values())
      .filter((i) => i.establishmentId === est.establishmentId)
      .sort((a, b) => new Date(b.inspectedAt).getTime() - new Date(a.inspectedAt).getTime());
  }

  public closeInspection(
    inspectionId: string,
    actorEmail: string,
    remarks: string
  ): EstablishmentInspectionRecord {
    const normActor = actorEmail.toLowerCase().trim();
    const staff = municipalAdministration.getUserByEmail(normActor);
    const isOwner = isPlatformOwnerEmail(normActor);

    if (!isOwner && (!staff || !municipalAdministration.verifyPermission(normActor, 'FIELD_INSPECTION_REVIEW'))) {
      throw new Error('Forbidden: Only authorized supervisory officials can close establishment inspections.');
    }

    const insp = this.inspections.get(inspectionId);
    if (!insp) throw new Error(`Inspection "${inspectionId}" not found.`);

    insp.closureStatus = 'CLOSED';
    insp.closedAt = new Date().toISOString();
    insp.closedByEmail = normActor;
    insp.closureVerificationRemarks = remarks?.trim() || 'Corrective action verified resolved on site.';

    this.inspections.set(inspectionId, insp);
    this.persistInspections();
    return insp;
  }

  // ============================================================================
  // BULK WASTE GENERATOR (BWG) & EXTENDED RESPONSIBILITY
  // ============================================================================

  public assessBwgEligibility(params: {
    floorAreaSqM?: number;
    waterConsumptionLitresPerDay?: number;
    dailyWasteGenerationKg?: number;
  }): BwgCriteriaAssessment {
    return evaluateBwgCriteria(params);
  }

  public applyForBwgRegistration(
    establishmentId: string,
    payload: {
      floorAreaSqM?: number;
      waterConsumptionLitresPerDay?: number;
      dailyWasteGenerationKg?: number;
      onSiteProcessingDeclared?: boolean;
      onSiteProcessingType?: OnSiteProcessingType;
      onSiteCapacityKgPerDay?: number;
      extendedResponsibilityPartner?: string;
    },
    actorEmail: string
  ): EstablishmentRecord {
    const est = this.getEstablishmentById(establishmentId, actorEmail);
    const profiles = est.wasteProfiles || [];
    const totalDailyKg =
      payload.dailyWasteGenerationKg !== undefined
        ? payload.dailyWasteGenerationKg
        : profiles.reduce((sum, p) => sum + (p.estimatedQuantityPerDayKg || 0), 0);

    const assessment = evaluateBwgCriteria({
      floorAreaSqM: payload.floorAreaSqM !== undefined ? payload.floorAreaSqM : est.bwgDetails?.criteriaAssessment.floorAreaSqM,
      waterConsumptionLitresPerDay:
        payload.waterConsumptionLitresPerDay !== undefined
          ? payload.waterConsumptionLitresPerDay
          : est.bwgDetails?.criteriaAssessment.waterConsumptionLitresPerDay,
      dailyWasteGenerationKg: totalDailyKg,
    });

    const isBulkWasteGenerator = assessment.qualifiesForBwg || est.mainCategory === 'RESIDENTIAL_COMMUNITY';
    // Submitting an application transitions establishment to AWAITING_VERIFICATION pending field audit
    const eligibilityStatus: BwgEligibilityStatus = 'AWAITING_VERIFICATION';

    est.isBulkWasteGenerator = isBulkWasteGenerator;
    est.bwgDetails = {
      eligibilityStatus,
      criteriaAssessment: assessment,
      onSiteProcessingDeclared: Boolean(payload.onSiteProcessingDeclared),
      onSiteProcessingType: payload.onSiteProcessingType,
      onSiteCapacityKgPerDay: payload.onSiteCapacityKgPerDay,
      extendedResponsibilityPartner: payload.extendedResponsibilityPartner,
    };
    est.lastUpdatedAt = new Date().toISOString();

    this.establishments.set(establishmentId, est);
    this.persistEstablishments();
    return est;
  }

  public verifyBwgRegistration(
    establishmentId: string,
    payload: {
      certificateNumber?: string;
      validUntilDate?: string;
      remarks: string;
      onSiteProcessingCertified?: boolean;
      onSiteProcessingDetails?: string;
    },
    actorEmail: string
  ): { establishment: EstablishmentRecord; certificate: BwgCertificateRecord } {
    const normActor = actorEmail.toLowerCase().trim();
    const staff = municipalAdministration.getUserByEmail(normActor);
    const isOwner = isPlatformOwnerEmail(normActor);

    if (!isOwner && (!staff || !municipalAdministration.verifyPermission(normActor, 'ESTABLISHMENT_VERIFY'))) {
      throw new Error('Forbidden: Only authorized ward officers or municipal administrators can verify BWG registrations.');
    }

    const est = this.establishments.get(establishmentId);
    if (!est) throw new Error(`Establishment "${establishmentId}" not found.`);

    if (!isOwner && staff && staff.municipalityId !== est.municipalityId) {
      throw new Error('Forbidden: Cross-municipality BWG verification denied.');
    }

    const now = new Date().toISOString();
    const certNumber =
      payload.certificateNumber ||
      `BWG-${est.municipalityId.toUpperCase().slice(0, 3)}-2026-W${String(est.wardNumber).padStart(2, '0')}-${est.establishmentId.slice(-3)}`;
    const validUntil =
      payload.validUntilDate ||
      new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

    const certificate: BwgCertificateRecord = {
      certificateId: `cert-bwg-${Date.now().toString(36)}-${Math.random().toString(36).substring(2, 6)}`,
      certificateNumber: certNumber,
      certificateTitle: est.isSimulated ? 'SIMULATED – NOT AN OFFICIAL CERTIFICATE' : 'Recorded Municipal EBWGR Reference',
      isSimulated: est.isSimulated,
      officialPortalReferenceNumber: (payload as any).officialPortalReferenceNumber || (est.isSimulated ? `DEMO-${certNumber}` : undefined),
      documentUploadReference: (payload as any).documentUploadReference,
      establishmentId: est.establishmentId,
      establishmentName: est.name,
      municipalityId: est.municipalityId,
      municipalityName: est.municipalityName,
      wardNumber: est.wardNumber,
      issuingAuthority: `${est.municipalityName} — Health & Sanitation Dept`,
      issuedByEmail: normActor,
      issuedByName: staff?.displayName || (isOwner ? 'Platform Administrator' : normActor),
      issuedByRole: staff?.role || 'SANITATION_HEAD',
      issuedDate: now.slice(0, 10),
      validUntilDate: validUntil,
      criteriaMetDescription: est.bwgDetails?.criteriaAssessment.assessmentSummary || 'Solid waste generation ≥ 100 kg/day',
      onSiteProcessingCertified: Boolean(payload.onSiteProcessingCertified || est.bwgDetails?.onSiteProcessingDeclared),
      onSiteProcessingDetails: payload.onSiteProcessingDetails,
      status: 'ACTIVE_VALID',
      qrVerificationToken: `QR-${certNumber}-VERIFIED`,
      statutoryDisclaimer:
        'STATUTORY NOTICE: Under SWM Rules 2026, formal EBWGR certificates are generated exclusively by the authorized local body / State Pollution Control Board through the centralized government portal. This platform maintains municipal operational and verification records.',
    };

    est.isBulkWasteGenerator = true;
    est.bwgDetails = {
      ...(est.bwgDetails || {
        criteriaAssessment: evaluateBwgCriteria({
          dailyWasteGenerationKg: est.wasteProfiles.reduce((sum, p) => sum + (p.estimatedQuantityPerDayKg || 0), 0),
        }),
        onSiteProcessingDeclared: Boolean(payload.onSiteProcessingCertified),
      }),
      eligibilityStatus: 'VERIFIED',
      bwgCertificateNumber: certNumber,
      certificateIssuedAt: now,
      certificateValidUntil: `${validUntil}T23:59:59.000Z`,
      verifiedByEmail: normActor,
      verifiedByName: staff?.displayName || (isOwner ? 'Platform Administrator' : normActor),
      verifiedByRole: staff?.role || 'SANITATION_HEAD',
      verifiedAt: now,
      verificationRemarks: payload.remarks?.trim() || 'Verified compliant with SWM 2026 bulk waste generator requirements.',
    };
    est.lastUpdatedAt = now;

    this.establishments.set(establishmentId, est);
    this.bwgCertificates.set(certificate.certificateId, certificate);
    this.persist();

    return { establishment: est, certificate };
  }

  public recordOfficialCertificate(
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
    actorEmail: string
  ): { establishment: EstablishmentRecord; certificate: BwgCertificateRecord } {
    const normActor = actorEmail.toLowerCase().trim();
    const staff = municipalAdministration.getUserByEmail(normActor);
    const isOwner = isPlatformOwnerEmail(normActor);

    if (!isOwner && (!staff || !municipalAdministration.verifyPermission(normActor, 'ESTABLISHMENT_VERIFY'))) {
      throw new Error('Forbidden: Only authorized ward officers or municipal administrators can record official certificates.');
    }

    const est = this.establishments.get(establishmentId);
    if (!est) throw new Error(`Establishment "${establishmentId}" not found.`);

    if (!isOwner && staff && staff.municipalityId !== est.municipalityId) {
      throw new Error('Forbidden: Cross-municipality certificate recording denied.');
    }

    if (!payload.certificateNumber?.trim() || !payload.officialPortalReferenceNumber?.trim()) {
      throw new Error('Validation failed: Certificate number and official government portal reference number are required.');
    }

    const now = new Date().toISOString();
    const certNumber = payload.certificateNumber.trim();
    const validUntil =
      payload.validUntilDate ||
      new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

    const certificate: BwgCertificateRecord = {
      certificateId: `cert-bwg-${Date.now().toString(36)}-${Math.random().toString(36).substring(2, 6)}`,
      certificateNumber: certNumber,
      certificateTitle: 'Recorded Municipal EBWGR Reference',
      isSimulated: false,
      officialPortalReferenceNumber: payload.officialPortalReferenceNumber.trim(),
      documentUploadReference: payload.documentUploadReference?.trim(),
      establishmentId: est.establishmentId,
      establishmentName: est.name,
      municipalityId: est.municipalityId,
      municipalityName: est.municipalityName,
      wardNumber: est.wardNumber,
      issuingAuthority: `${est.municipalityName} — Health & Sanitation Dept`,
      issuedByEmail: normActor,
      issuedByName: staff?.displayName || (isOwner ? 'Platform Administrator' : normActor),
      issuedByRole: staff?.role || 'SANITATION_HEAD',
      issuedDate: now.slice(0, 10),
      validUntilDate: validUntil,
      criteriaMetDescription: est.bwgDetails?.criteriaAssessment.assessmentSummary || 'Solid waste generation ≥ 100 kg/day',
      onSiteProcessingCertified: Boolean(payload.onSiteProcessingCertified || est.bwgDetails?.onSiteProcessingDeclared),
      onSiteProcessingDetails: payload.onSiteProcessingDetails,
      status: 'ACTIVE_VALID',
      qrVerificationToken: `QR-${certNumber}-OFFICIAL`,
      statutoryDisclaimer:
        'OFFICIALLY RECORDED REFERENCE: Under SWM Rules 2026, this reference corresponds to an authentic EBWGR certificate issued through the centralized government portal. Segregate verifies municipal operational alignment.',
    };

    est.isBulkWasteGenerator = true;
    est.bwgDetails = {
      ...(est.bwgDetails || {
        criteriaAssessment: evaluateBwgCriteria({
          dailyWasteGenerationKg: est.wasteProfiles.reduce((sum, p) => sum + (p.estimatedQuantityPerDayKg || 0), 0),
        }),
        onSiteProcessingDeclared: Boolean(payload.onSiteProcessingCertified),
      }),
      eligibilityStatus: 'VERIFIED',
      bwgCertificateNumber: certNumber,
      certificateIssuedAt: now,
      certificateValidUntil: `${validUntil}T23:59:59.000Z`,
      verifiedByEmail: normActor,
      verifiedByName: staff?.displayName || (isOwner ? 'Platform Administrator' : normActor),
      verifiedByRole: staff?.role || 'SANITATION_HEAD',
      verifiedAt: now,
      verificationRemarks: payload.remarks?.trim() || 'Official EBWGR portal reference recorded and verified.',
    };
    est.lastUpdatedAt = now;

    this.establishments.set(establishmentId, est);
    this.bwgCertificates.set(certificate.certificateId, certificate);
    this.persist();

    return { establishment: est, certificate };
  }

  public rejectBwgApplication(
    establishmentId: string,
    reason: string,
    actorEmail: string
  ): EstablishmentRecord {
    const normActor = actorEmail.toLowerCase().trim();
    const staff = municipalAdministration.getUserByEmail(normActor);
    const isOwner = isPlatformOwnerEmail(normActor);

    if (!isOwner && (!staff || !municipalAdministration.verifyPermission(normActor, 'ESTABLISHMENT_VERIFY'))) {
      throw new Error('Forbidden: Only authorized ward officers or municipal administrators can reject BWG applications.');
    }

    const est = this.establishments.get(establishmentId);
    if (!est) throw new Error(`Establishment "${establishmentId}" not found.`);

    if (!isOwner && staff && staff.municipalityId !== est.municipalityId) {
      throw new Error('Forbidden: Cross-municipality BWG rejection denied.');
    }

    const now = new Date().toISOString();
    est.isBulkWasteGenerator = false;
    if (est.bwgDetails) {
      est.bwgDetails.eligibilityStatus = 'APPLICATION_REJECTED';
      est.bwgDetails.verificationRemarks = reason?.trim() || 'BWG application rejected upon field inspection.';
      est.bwgDetails.verifiedAt = now;
      est.bwgDetails.verifiedByEmail = normActor;
      est.bwgDetails.verifiedByName = staff?.displayName || (isOwner ? 'Platform Administrator' : normActor);
    }
    est.lastUpdatedAt = now;

    // Update any pending certificate
    const pendingCert = Array.from(this.bwgCertificates.values()).find(
      (c) => c.establishmentId === establishmentId && (c.status === 'APPLICATION_SUBMITTED' || c.status === 'PENDING_VERIFICATION')
    );
    if (pendingCert) {
      pendingCert.status = 'APPLICATION_REJECTED';
      pendingCert.rejectionReason = reason?.trim();
      this.bwgCertificates.set(pendingCert.certificateId, pendingCert);
    }

    this.establishments.set(establishmentId, est);
    this.persist();
    return est;
  }

  public verifyQrToken(qrToken: string): {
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
  } {
    const cleanToken = (qrToken || '').trim();
    const cert = Array.from(this.bwgCertificates.values()).find(
      (c) => c.qrVerificationToken === cleanToken || c.certificateNumber === cleanToken
    );

    if (!cert) {
      return {
        isValid: false,
        isSimulated: false,
        statutoryDisclaimer:
          'INVALID OR UNVERIFIED TOKEN: No municipal certificate record matches this QR token. Under SWM Rules 2026, formal EBWGR registrations are verified through the centralized municipal portal.',
      };
    }

    return {
      isValid: true,
      isSimulated: cert.isSimulated,
      certificateNumber: cert.certificateNumber,
      certificateTitle: cert.isSimulated ? 'SIMULATED – NOT AN OFFICIAL CERTIFICATE' : 'Recorded Municipal EBWGR Reference',
      establishmentId: cert.establishmentId,
      establishmentName: cert.establishmentName,
      municipalityName: cert.municipalityName,
      wardNumber: cert.wardNumber,
      issuingAuthority: cert.issuingAuthority,
      issuedDate: cert.issuedDate,
      validUntilDate: cert.validUntilDate,
      criteriaMetDescription: cert.criteriaMetDescription,
      status: cert.status,
      statutoryDisclaimer:
        cert.statutoryDisclaimer ||
        'STATUTORY NOTICE: Under SWM Rules 2026, formal EBWGR certificates are generated exclusively by the authorized local body / State Pollution Control Board through the centralized government portal. This platform maintains municipal operational and verification records.',
    };
  }

  // ============================================================================
  // ON-SITE PROCESSING & COMPOSTING
  // ============================================================================

  public logOnSiteProcessing(
    establishmentId: string,
    payload: {
      processingDate: string;
      processingType: OnSiteProcessingType;
      feedstockWetWasteKg: number;
      outputCompostKg?: number;
      biogasYieldCubicMetres?: number;
      operatorName: string;
      operatorNotes?: string;
    },
    actorEmail: string
  ): OnSiteProcessingRecord {
    const est = this.getEstablishmentById(establishmentId, actorEmail);
    if (!payload.processingDate) throw new Error('Processing date is required.');
    if (!payload.feedstockWetWasteKg || payload.feedstockWetWasteKg <= 0) {
      throw new Error('Valid feedstock wet waste quantity in kg is required.');
    }

    const now = new Date().toISOString();
    const recordId = `proc-${est.establishmentId.slice(-3)}-${Date.now().toString(36)}`;
    const record: OnSiteProcessingRecord = {
      recordId,
      establishmentId: est.establishmentId,
      establishmentName: est.name,
      municipalityId: est.municipalityId,
      wardNumber: est.wardNumber,
      processingDate: payload.processingDate,
      processingType: payload.processingType,
      feedstockWetWasteKg: Math.round(payload.feedstockWetWasteKg * 10) / 10,
      outputCompostKg: payload.outputCompostKg ? Math.round(payload.outputCompostKg * 10) / 10 : undefined,
      biogasYieldCubicMetres: payload.biogasYieldCubicMetres ? Math.round(payload.biogasYieldCubicMetres * 10) / 10 : undefined,
      operationalStatus: 'NORMAL_OPTIMAL',
      operatorName: payload.operatorName?.trim() || 'On-site Plant Operator',
      operatorNotes: payload.operatorNotes?.trim(),
      verificationStatus: 'SELF_LOGGED',
      isSimulated: est.isSimulated,
    };

    this.onSiteProcessing.set(recordId, record);
    this.persistOnSiteProcessing();
    return record;
  }

  public getOnSiteProcessingRecords(
    establishmentId: string,
    actorEmail: string
  ): OnSiteProcessingRecord[] {
    const est = this.getEstablishmentById(establishmentId, actorEmail);
    return Array.from(this.onSiteProcessing.values())
      .filter((p) => p.establishmentId === est.establishmentId)
      .sort((a, b) => new Date(b.processingDate).getTime() - new Date(a.processingDate).getTime());
  }

  // ============================================================================
  // EPR & RECYCLER TIE-UPS
  // ============================================================================

  public registerBwgResponsibilityAgreement(
    establishmentId: string,
    payload: Omit<ExtendedBwgResponsibilityRecord, 'agreementId'>,
    actorEmail: string
  ): ExtendedBwgResponsibilityRecord {
    const est = this.getEstablishmentById(establishmentId, actorEmail);
    if (!payload.authorizedProcessorName) throw new Error('Authorized processor name is required.');
    if (!payload.processorRegistrationNumber) throw new Error('Processor registration number is required.');

    const agreementId = `agr-${est.establishmentId.slice(-3)}-${Date.now().toString(36)}`;
    const agreement: ExtendedBwgResponsibilityRecord = {
      agreementId,
      establishmentId: est.establishmentId,
      authorizedProcessorName: payload.authorizedProcessorName.trim(),
      processorRegistrationNumber: payload.processorRegistrationNumber.trim(),
      authorizedWasteStream: payload.authorizedWasteStream,
      agreementValidityStart: payload.agreementValidityStart,
      agreementValidityEnd: payload.agreementValidityEnd,
      manifestTrackingMechanism: payload.manifestTrackingMechanism.trim(),
      verificationStatus: payload.verificationStatus || 'PENDING_WARD_REVIEW',
      notes: payload.notes?.trim(),
    };

    this.eprAgreements.set(agreementId, agreement);
    this.persistEprAgreements();
    return agreement;
  }

  public getBwgResponsibilityAgreements(
    establishmentId: string,
    actorEmail: string
  ): ExtendedBwgResponsibilityRecord[] {
    const est = this.getEstablishmentById(establishmentId, actorEmail);
    return Array.from(this.eprAgreements.values())
      .filter((a) => a.establishmentId === est.establishmentId);
  }

  public getBwgCertificates(
    establishmentId: string,
    actorEmail: string
  ): BwgCertificateRecord[] {
    const est = this.getEstablishmentById(establishmentId, actorEmail);
    return Array.from(this.bwgCertificates.values())
      .filter((c) => c.establishmentId === est.establishmentId)
      .sort((a, b) => new Date(b.issuedDate).getTime() - new Date(a.issuedDate).getTime());
  }

  // ============================================================================
  // STREAM-BY-STREAM INVENTORY TRACKING & DOCK BALING
  // ============================================================================

  public recordStreamInventory(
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
    actorEmail: string
  ): WasteStreamInventoryRecord {
    const est = this.getEstablishmentById(establishmentId, actorEmail);
    const stream = est.wasteProfiles.find((p) => p.streamId === payload.streamId);
    const streamName = stream?.streamName || 'General Waste Stream';
    const operationalCategory = stream?.operationalCategory || 'dry';

    const openingStockKg = Math.round(Number(payload.openingStockKg) * 10) / 10;
    const wasteGeneratedKg = Math.round(Number(payload.wasteGeneratedKg) * 10) / 10;
    const quantityHandedOverKg = Math.round(Number(payload.quantityHandedOverKg) * 10) / 10;
    const closingStockKg = Math.max(0, Math.round((openingStockKg + wasteGeneratedKg - quantityHandedOverKg) * 10) / 10);

    const inventoryId = `inv-${est.establishmentId.slice(-3)}-${Date.now().toString(36)}`;
    const inventory: WasteStreamInventoryRecord = {
      inventoryId,
      establishmentId: est.establishmentId,
      establishmentName: est.name,
      municipalityId: est.municipalityId,
      wardNumber: est.wardNumber,
      date: payload.date || new Date().toISOString().slice(0, 10),
      streamId: payload.streamId,
      streamName,
      operationalCategory,
      openingStockKg,
      wasteGeneratedKg,
      quantityHandedOverKg,
      closingStockKg,
      destinationType: payload.destinationType,
      destinationEntityName: payload.destinationEntityName.trim(),
      measurementMethod: payload.measurementMethod || 'PLATFORM_SCALE',
      reconciliationNotes:
        payload.reconciliationNotes?.trim() ||
        `Opening ${openingStockKg} kg + Gen ${wasteGeneratedKg} kg - Handover ${quantityHandedOverKg} kg = Closing ${closingStockKg} kg.`,
      isSimulated: est.isSimulated,
    };

    this.streamInventories.set(inventoryId, inventory);
    this.persist();
    return inventory;
  }

  public getStreamInventories(
    establishmentId: string,
    actorEmail: string
  ): WasteStreamInventoryRecord[] {
    const est = this.getEstablishmentById(establishmentId, actorEmail);
    return Array.from(this.streamInventories.values())
      .filter((inv) => inv.establishmentId === est.establishmentId)
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }

  // ============================================================================
  // PLASTIC RECYCLER TRANSFERS & EPR DOCUMENTATION (PWM RULES)
  // ============================================================================

  public recordPlasticRecyclerTransfer(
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
    actorEmail: string
  ): PlasticRecyclerTransferRecord {
    const est = this.getEstablishmentById(establishmentId, actorEmail);
    if (!payload.recyclerName?.trim() || !payload.spcbRegistrationNumber?.trim()) {
      throw new Error('Validation failed: Recycler name and SPCB authorization number are required.');
    }
    if (!payload.quantityTransferredKg || payload.quantityTransferredKg <= 0) {
      throw new Error('Validation failed: Transferred quantity must be greater than zero.');
    }

    const transferId = `rec-trans-${est.establishmentId.slice(-3)}-${Date.now().toString(36)}`;
    const transfer: PlasticRecyclerTransferRecord = {
      transferId,
      establishmentId: est.establishmentId,
      establishmentName: est.name,
      agreementId: payload.agreementId,
      recyclerName: payload.recyclerName.trim(),
      recyclerAddress: payload.recyclerAddress.trim(),
      recyclerContact: payload.recyclerContact.trim(),
      spcbRegistrationNumber: payload.spcbRegistrationNumber.trim(),
      cpcbEprPortalRegistrationNumber: payload.cpcbEprPortalRegistrationNumber?.trim(),
      materialCategory: payload.materialCategory,
      materialDescription: payload.materialDescription.trim(),
      transferDate: payload.transferDate,
      quantityTransferredKg: Math.round(payload.quantityTransferredKg * 10) / 10,
      weighmentReceiptNumber: payload.weighmentReceiptNumber.trim(),
      consignmentFormNumber: payload.consignmentFormNumber?.trim(),
      eprCreditCertificateRef: payload.eprCreditCertificateRef?.trim(),
      verificationStatus: 'PENDING_WARD_REVIEW',
      statutoryEprDisclaimer:
        'CRITICAL NOTICE: Private recycler bilateral agreements and commercial buybacks do not constitute automatic statutory EPR fulfilment under the Plastic Waste Management Rules. Formal EPR liability discharge requires verified EPR certificates generated through the centralized CPCB online portal.',
      isSimulated: est.isSimulated,
    };

    this.recyclerTransfers.set(transferId, transfer);
    this.persist();
    return transfer;
  }

  public getPlasticRecyclerTransfers(
    establishmentId: string,
    actorEmail: string
  ): PlasticRecyclerTransferRecord[] {
    const est = this.getEstablishmentById(establishmentId, actorEmail);
    return Array.from(this.recyclerTransfers.values())
      .filter((t) => t.establishmentId === est.establishmentId)
      .sort((a, b) => new Date(b.transferDate).getTime() - new Date(a.transferDate).getTime());
  }

  // ============================================================================
  // DASHBOARD AGGREGATIONS
  // ============================================================================

  public getEstablishmentDashboard(
    establishmentId: string,
    actorEmail: string
  ): EstablishmentDashboardPayload {
    const establishment = this.getEstablishmentById(establishmentId, actorEmail);
    const handovers = this.getHandovers(establishmentId, actorEmail);
    const inspections = this.getInspections(establishmentId, actorEmail);

    const totalHandoversLogged = handovers.length;
    const totalWasteReportedKg = Math.round(handovers.reduce((sum, h) => sum + h.quantityReportedKg, 0) * 10) / 10;

    // Segregation Compliance Audit: Transparent Numerator & Denominator
    const verifiedCompliantCount = handovers.filter(
      (h) => h.handoverStatus === 'CONFIRMED_COLLECTED' && h.segregationComplianceObserved === 'FULL_COMPLIANCE'
    ).length;
    const unverifiedPendingCount = handovers.filter(
      (h) => h.handoverStatus === 'PENDING_WORKER_CONFIRMATION'
    ).length;
    const nonCompliantCount = handovers.filter(
      (h) =>
        h.segregationComplianceObserved === 'PARTIAL_CONTAMINATION' ||
        h.segregationComplianceObserved === 'COMMINGLED_REJECTED' ||
        h.handoverStatus === 'REJECTED_CONTAMINATED'
    ).length;

    const totalEvaluated = verifiedCompliantCount + nonCompliantCount;
    const insufficientEvidence = totalEvaluated === 0;
    const complianceRatePct =
      totalEvaluated > 0 ? Math.round((verifiedCompliantCount / totalEvaluated) * 1000) / 10 : null;

    let evidenceSummary = '';
    if (insufficientEvidence) {
      evidenceSummary =
        totalHandoversLogged > 0
          ? `Pending Worker Audit: 0 of ${totalHandoversLogged} handovers evaluated — insufficient evidence to certify segregation compliance.`
          : 'No Handover Records Logged: Insufficient evidence to evaluate segregation compliance.';
    } else {
      evidenceSummary = `${verifiedCompliantCount} of ${totalEvaluated} worker-audited handovers confirmed compliant (${complianceRatePct}%). Pending verification: ${unverifiedPendingCount}, Contaminated/Rejected: ${nonCompliantCount}.`;
    }

    const complianceAudit: SegregationComplianceAudit = {
      totalHandoversLogged,
      verifiedCompliantCount,
      unverifiedPendingCount,
      nonCompliantCount,
      insufficientEvidence,
      complianceRatePct,
      evidenceSummary,
    };

    // Waste Quantity Reconciliation
    const estimatedDailyGenerationKg = Math.round(
      establishment.wasteProfiles.reduce((sum, p) => sum + (p.estimatedQuantityPerDayKg || 0), 0) * 10
    ) / 10;
    const scheduledMunicipalDailyKg = Math.round(
      establishment.wasteProfiles
        .filter((p) => p.scope === 'MUNICIPAL_STANDARD' && p.frequency === 'DAILY')
        .reduce((sum, p) => sum + (p.estimatedQuantityPerDayKg || 0), 0) * 10
    ) / 10;
    const periodicRecyclerStreamKg = Math.round(
      establishment.wasteProfiles
        .filter((p) => p.frequency !== 'DAILY' || p.scope === 'SPECIALIZED_REGULATED')
        .reduce((sum, p) => sum + (p.estimatedQuantityPerDayKg || 0), 0) * 10
    ) / 10;

    const workerConfirmedHandoverKg = Math.round(
      handovers
        .filter((h) => h.handoverStatus === 'CONFIRMED_COLLECTED')
        .reduce((sum, h) => sum + h.quantityReportedKg, 0) * 10
    ) / 10;

    const onSiteProcessingRecords = this.getOnSiteProcessingRecords(establishmentId, actorEmail);
    const onSiteProcessedDailyKg = Math.round(
      onSiteProcessingRecords.reduce((sum, p) => sum + (p.feedstockWetWasteKg || 0), 0) * 10
    ) / 10;

    const eprAgreements = this.getBwgResponsibilityAgreements(establishmentId, actorEmail);
    const recyclerTransfers = this.getPlasticRecyclerTransfers(establishmentId, actorEmail);
    const certificates = this.getBwgCertificates(establishmentId, actorEmail);
    const streamInventories = this.getStreamInventories(establishmentId, actorEmail);

    const totalOpeningStockKg = Math.round(
      streamInventories.reduce((sum, inv) => sum + (inv.openingStockKg || 0), 0) * 10
    ) / 10;
    const totalClosingStockKg = Math.round(
      streamInventories.reduce((sum, inv) => sum + (inv.closingStockKg || 0), 0) * 10
    ) / 10;

    let reconciliationNotes = '';
    if (handovers.length > 0) {
      const dates = Array.from(new Set(handovers.map((h) => h.date)));
      const cycleDate = dates[0] || 'Current Cycle';
      reconciliationNotes = `Daily municipal collection cycle on ${cycleDate}: ${totalWasteReportedKg} kg collected across ${handovers.length} scheduled stream(s) (${workerConfirmedHandoverKg} kg confirmed by assigned Safai Mitra). ${
        periodicRecyclerStreamKg > 0
          ? `Remaining ${periodicRecyclerStreamKg} kg/day baseline consists of periodic/specialized streams (e.g. baled recyclables) accumulated on-site for scheduled recycler pickup.`
          : 'All estimated streams accounted for in daily collection.'
      } Inventory balance: ${totalOpeningStockKg} kg opening stock + ${estimatedDailyGenerationKg} kg generated - ${totalWasteReportedKg} kg handed over = ${totalClosingStockKg} kg closing stock in segregated corrals/drums.`;
    } else {
      reconciliationNotes = `Estimated baseline: ${estimatedDailyGenerationKg} kg/day across ${establishment.wasteProfiles.length} registered stream(s). Awaiting initial daily handover entry.`;
    }

    const reconciliation: WasteQuantityReconciliation = {
      reportingPeriod: handovers.length > 0 ? `Daily Collection Cycle (${handovers[0].date})` : 'Daily Operational Baseline',
      estimatedDailyGenerationKg,
      scheduledMunicipalDailyKg,
      periodicRecyclerStreamKg,
      actualHandoverReportedKg: totalWasteReportedKg,
      workerConfirmedHandoverKg,
      wasteProcessedOnSiteKg: onSiteProcessedDailyKg,
      quantityUnit: 'KG',
      totalOpeningStockKg,
      totalClosingStockKg,
      reconciliationNotes,
    };

    const openInspectionsCount = inspections.filter((i) => i.closureStatus !== 'CLOSED').length;
    const pendingCorrectiveActionsCount = inspections.filter(
      (i) => i.closureStatus === 'CORRECTIVE_ACTION_REQUIRED' || i.closureStatus === 'CORRECTIVE_ACTION_SUBMITTED'
    ).length;
    const missedCollectionsReported = handovers.filter(
      (h) => h.handoverStatus === 'MISSED_COLLECTION_REPORTED'
    ).length;

    const bwgEligibilityStatus: BwgEligibilityStatus =
      establishment.bwgDetails?.eligibilityStatus ||
      (establishment.isBulkWasteGenerator ? 'AWAITING_VERIFICATION' : 'NOT_ELIGIBLE');

    const upcomingSchedules = establishment.wasteProfiles.map((wp) => ({
      stream: wp.streamName,
      frequency: wp.frequency,
      nextEstimatedDate: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
      instructions: wp.authorizedDisposalRoute,
    }));

    return {
      establishment,
      metrics: {
        totalHandoversLogged,
        totalWasteReportedKg,
        segregatedHandoverRatePct: complianceRatePct,
        openInspectionsCount,
        pendingCorrectiveActionsCount,
        missedCollectionsReported,
        bwgEligibilityStatus,
        onSiteProcessedDailyKg,
        reconciliation,
        complianceAudit,
      },
      recentHandovers: handovers.slice(0, 10),
      inspections,
      onSiteProcessingRecords,
      eprAgreements,
      recyclerTransfers,
      certificates,
      streamInventories,
      upcomingSchedules,
      regulatoryNotice:
        'SWM 2026 Operational Coordination Note: Registration and handover logs in Segregate assist municipal route planning and collection tracking. Under SWM Rules 2026, formal EBWGR certificates and EPR clearances are issued exclusively through centralized government portals.',
    };
  }

  public getMunicipalEstablishmentsOverview(
    municipalityId: string,
    actorEmail: string
  ): {
    municipalityId: string;
    totalRegistered: number;
    verifiedCount: number;
    pendingCount: number;
    bulkGeneratorsCount: number;
    verifiedBwgCount: number;
    awaitingVerificationBwgCount: number;
    totalOnSiteProcessedDailyKg: number;
    byCategory: { category: EstablishmentMainCategory; label: string; count: number }[];
    recentInspections: EstablishmentInspectionRecord[];
    unresolvedInspectionsCount: number;
  } {
    const normActor = actorEmail.toLowerCase().trim();
    const staff = municipalAdministration.getUserByEmail(normActor);
    const isOwner = isPlatformOwnerEmail(normActor);

    if (!isOwner && staff && staff.municipalityId !== municipalityId) {
      throw new Error('Forbidden: Cross-municipality access denied.');
    }

    const allInMuni = Array.from(this.establishments.values()).filter(
      (e) => e.municipalityId === municipalityId
    );

    const verifiedCount = allInMuni.filter((e) => e.registrationStatus === 'VERIFIED').length;
    const pendingCount = allInMuni.filter(
      (e) => e.registrationStatus === 'PENDING_VERIFICATION' || e.registrationStatus === 'SUBMITTED'
    ).length;
    const bulkGeneratorsCount = allInMuni.filter((e) => e.isBulkWasteGenerator).length;
    const verifiedBwgCount = allInMuni.filter(
      (e) => e.bwgDetails?.eligibilityStatus === 'VERIFIED'
    ).length;
    const awaitingVerificationBwgCount = allInMuni.filter(
      (e) =>
        e.bwgDetails?.eligibilityStatus === 'AWAITING_VERIFICATION' ||
        e.bwgDetails?.eligibilityStatus === 'SELF_REPORTED'
    ).length;

    const totalOnSiteProcessedDailyKg = Math.round(
      Array.from(this.onSiteProcessing.values())
        .filter((p) => p.municipalityId === municipalityId)
        .reduce((sum, p) => sum + (p.feedstockWetWasteKg || 0), 0) * 10
    ) / 10;

    const byCategory = (Object.keys(ESTABLISHMENT_CATEGORIES) as EstablishmentMainCategory[]).map((cat) => ({
      category: cat,
      label: ESTABLISHMENT_CATEGORIES[cat].shortLabel,
      count: allInMuni.filter((e) => e.mainCategory === cat).length,
    }));

    const recentInspections = Array.from(this.inspections.values())
      .filter((i) => i.municipalityId === municipalityId)
      .sort((a, b) => new Date(b.inspectedAt).getTime() - new Date(a.inspectedAt).getTime())
      .slice(0, 10);

    const unresolvedInspectionsCount = Array.from(this.inspections.values()).filter(
      (i) => i.municipalityId === municipalityId && i.closureStatus !== 'CLOSED'
    ).length;

    return {
      municipalityId,
      totalRegistered: allInMuni.length,
      verifiedCount,
      pendingCount,
      bulkGeneratorsCount,
      verifiedBwgCount,
      awaitingVerificationBwgCount,
      totalOnSiteProcessedDailyKg,
      byCategory,
      recentInspections,
      unresolvedInspectionsCount,
    };
  }
}

export const establishmentService = new EstablishmentService();
