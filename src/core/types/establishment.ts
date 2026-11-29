/**
 * Segregate Platform — Business & Establishment Waste Management Types.
 * Extends the municipal solid waste platform to commercial, industrial,
 * healthcare, educational, residential community, and institutional waste generators.
 *
 * Statutory Alignment: Solid Waste Management Rules, 2026 (SWM 2026).
 * Special Handling Pathways: Segregates specialized streams (industrial hazardous,
 * biomedical, e-waste, battery, C&D) from standard municipal solid waste streams.
 */

import type { DataClassification, MunicipalRole } from './municipal';
import type { OperationalWasteCategory } from './operations';

// ============================================================================
// 1. ESTABLISHMENT PRIMARY CATEGORIES & SUBCATEGORIES
// ============================================================================

export type EstablishmentMainCategory =
  | 'COMMERCIAL'
  | 'INDUSTRIAL'
  | 'EDUCATIONAL'
  | 'HEALTHCARE'
  | 'RESIDENTIAL_COMMUNITY'
  | 'PUBLIC_INSTITUTIONAL';

export interface EstablishmentCategoryMetadata {
  id: EstablishmentMainCategory;
  name: string;
  shortLabel: string;
  description: string;
  iconName: string;
  defaultSubcategories: string[];
  requiresSpecializedHandling: boolean;
  typicalBulkGenerator: boolean;
}

export const ESTABLISHMENT_CATEGORIES: Record<EstablishmentMainCategory, EstablishmentCategoryMetadata> = {
  COMMERCIAL: {
    id: 'COMMERCIAL',
    name: 'Commercial Establishment',
    shortLabel: 'Commercial',
    description: 'Retail shops, restaurants, hotels, malls, offices, and commercial markets.',
    iconName: 'Store',
    defaultSubcategories: [
      'Retail Shop',
      'Restaurant & Food Outlet',
      'Hotel & Lodge',
      'Supermarket & Shopping Mall',
      'Office & Commercial Complex',
      'Market & Commercial Center',
    ],
    requiresSpecializedHandling: false,
    typicalBulkGenerator: true,
  },
  INDUSTRIAL: {
    id: 'INDUSTRIAL',
    name: 'Industrial Establishment',
    shortLabel: 'Industrial',
    description: 'Manufacturing units, processing factories, industrial estates, and warehouses.',
    iconName: 'Factory',
    defaultSubcategories: [
      'Manufacturing Unit',
      'Processing Facility',
      'Warehouse & Logistics Hub',
      'Industrial Estate Unit',
      'Engineering Workshop',
    ],
    requiresSpecializedHandling: true,
    typicalBulkGenerator: true,
  },
  EDUCATIONAL: {
    id: 'EDUCATIONAL',
    name: 'Educational Institution',
    shortLabel: 'Educational',
    description: 'Schools, colleges, universities, hostels, and academic training centers.',
    iconName: 'GraduationCap',
    defaultSubcategories: [
      'Primary / Secondary School',
      'College / Degree Institute',
      'University Campus',
      'Training Center / Academy',
      'Student Residential Hostel',
    ],
    requiresSpecializedHandling: false,
    typicalBulkGenerator: true,
  },
  HEALTHCARE: {
    id: 'HEALTHCARE',
    name: 'Healthcare Establishment',
    shortLabel: 'Healthcare',
    description: 'Hospitals, nursing homes, diagnostic labs, clinics, and veterinary centers.',
    iconName: 'Cross',
    defaultSubcategories: [
      'Hospital (>50 beds)',
      'Nursing Home / Clinic (<50 beds)',
      'Diagnostic Laboratory',
      'Dental / Specialty Clinic',
      'Veterinary Facility',
    ],
    requiresSpecializedHandling: true,
    typicalBulkGenerator: true,
  },
  RESIDENTIAL_COMMUNITY: {
    id: 'RESIDENTIAL_COMMUNITY',
    name: 'Residential Community / Bulk Association',
    shortLabel: 'Residential Community',
    description: 'Apartment complexes, gated societies, housing colonies, and resident welfare associations.',
    iconName: 'Home',
    defaultSubcategories: [
      'Apartment Complex (>50 units)',
      'Gated Villa Community',
      'Housing Society / RWA',
      'Township Residential Sector',
    ],
    requiresSpecializedHandling: false,
    typicalBulkGenerator: true,
  },
  PUBLIC_INSTITUTIONAL: {
    id: 'PUBLIC_INSTITUTIONAL',
    name: 'Public & Institutional Establishment',
    shortLabel: 'Public / Institutional',
    description: 'Government offices, public institutions, transport terminals, and community centers.',
    iconName: 'Landmark',
    defaultSubcategories: [
      'Government / Collectorate Office',
      'Transport Terminal / Railway / Bus Station',
      'Community Hall / Event Venue',
      'Sports Complex / Stadium',
      'Religious / Pilgrimage Center',
    ],
    requiresSpecializedHandling: false,
    typicalBulkGenerator: true,
  },
};

// ============================================================================
// 2. REGISTRATION & OPERATIONAL STATUSES
// ============================================================================

export type EstablishmentRegistrationStatus =
  | 'DRAFT'
  | 'SUBMITTED'
  | 'PENDING_VERIFICATION'
  | 'VERIFIED'
  | 'REJECTED'
  | 'SUSPENDED';

export type EstablishmentOperatingStatus =
  | 'ACTIVE'
  | 'SEASONAL'
  | 'TEMPORARILY_CLOSED'
  | 'INACTIVE';

export const ESTABLISHMENT_REGISTRATION_STATUS_INFO: Record<
  EstablishmentRegistrationStatus,
  { label: string; badgeColor: string; description: string }
> = {
  DRAFT: {
    label: 'Draft Registration',
    badgeColor: 'bg-slate-800 text-slate-300 border-slate-700',
    description: 'Initial registration in progress. Not yet submitted for municipal verification.',
  },
  SUBMITTED: {
    label: 'Submitted for Review',
    badgeColor: 'bg-blue-950 text-blue-300 border-blue-700/60',
    description: 'Submitted by establishment representative; awaiting ward office intake triage.',
  },
  PENDING_VERIFICATION: {
    label: 'Pending Field Verification',
    badgeColor: 'bg-amber-950 text-amber-300 border-amber-700/60',
    description: 'Under review by Sanitary Inspector for on-site segregation setup verification.',
  },
  VERIFIED: {
    label: 'Verified Establishment',
    badgeColor: 'bg-emerald-950 text-emerald-300 border-emerald-600/70',
    description: 'Profile, waste streams, and on-site segregation confirmed by ward official.',
  },
  REJECTED: {
    label: 'Registration Rejected',
    badgeColor: 'bg-rose-950 text-rose-300 border-rose-700/60',
    description: 'Application rejected due to incomplete profile or jurisdictional boundary issues.',
  },
  SUSPENDED: {
    label: 'Suspended / Non-Compliant',
    badgeColor: 'bg-purple-950 text-purple-300 border-purple-700/60',
    description: 'Temporarily suspended due to recurring non-segregation or unclosed violations.',
  },
};

// ============================================================================
// 3. SPECIALIZED WASTE STREAMS (BEYOND 4 HOUSEHOLD STREAMS)
// ============================================================================

export type SpecializedWasteStreamCategory =
  | 'INDUSTRIAL_HAZARDOUS'
  | 'BIOMEDICAL_INFECTIOUS'
  | 'ELECTRONIC_EWASTE'
  | 'LEAD_ACID_BATTERY'
  | 'CONSTRUCTION_DEMOLITION_CD'
  | 'USED_OIL_CHEMICAL'
  | 'PLASTIC_BULK_PACKAGING';

export interface SpecializedStreamHandlingPath {
  category: SpecializedWasteStreamCategory;
  name: string;
  governingRules: string;
  mandatoryAuthorisedDisposal: boolean;
  permittedInMunicipalTipper: false;
  handlingGuidance: string;
  requiredDocumentation: string;
}

export const SPECIALIZED_STREAM_REGISTRY: Record<SpecializedWasteStreamCategory, SpecializedStreamHandlingPath> = {
  INDUSTRIAL_HAZARDOUS: {
    category: 'INDUSTRIAL_HAZARDOUS',
    name: 'Industrial Hazardous Waste',
    governingRules: 'Hazardous and Other Wastes Rules, 2016',
    mandatoryAuthorisedDisposal: true,
    permittedInMunicipalTipper: false,
    handlingGuidance: 'Store in color-coded leak-proof containers on impermeable flooring. Hand over exclusively to authorized Common Hazardous Waste Treatment, Storage, and Disposal Facility (CHWTSDF).',
    requiredDocumentation: 'Manifest Form 10 / State Pollution Control Board Authorization',
  },
  BIOMEDICAL_INFECTIOUS: {
    category: 'BIOMEDICAL_INFECTIOUS',
    name: 'Biomedical & Clinical Infectious Waste',
    governingRules: 'Bio-Medical Waste Management Rules, 2016',
    mandatoryAuthorisedDisposal: true,
    permittedInMunicipalTipper: false,
    handlingGuidance: 'Color-coded barcoded puncture-proof bags (Yellow/Red/White/Blue). Hand over strictly to Common Biomedical Waste Treatment Facility (CBWTF).',
    requiredDocumentation: 'CBWTF Barcode Manifest & Consignment Note',
  },
  ELECTRONIC_EWASTE: {
    category: 'ELECTRONIC_EWASTE',
    name: 'Bulk E-Waste & Electrical Equipment',
    governingRules: 'E-Waste (Management) Rules, 2022',
    mandatoryAuthorisedDisposal: true,
    permittedInMunicipalTipper: false,
    handlingGuidance: 'Store intact without dismantling or burning. Hand over to registered Producer Responsibility Organisations (PRO) or authorized recyclers.',
    requiredDocumentation: 'Authorized Dismantler / Recycler EPR Handover Certificate',
  },
  LEAD_ACID_BATTERY: {
    category: 'LEAD_ACID_BATTERY',
    name: 'Waste Batteries (Lead Acid / Li-Ion)',
    governingRules: 'Battery Waste Management Rules, 2022',
    mandatoryAuthorisedDisposal: true,
    permittedInMunicipalTipper: false,
    handlingGuidance: 'Store dry terminals insulated. Mandatory return to authorized battery dealer or certified refurbisher.',
    requiredDocumentation: 'Form II Buy-back / Authorized Recycler Chit',
  },
  CONSTRUCTION_DEMOLITION_CD: {
    category: 'CONSTRUCTION_DEMOLITION_CD',
    name: 'Construction & Demolition (C&D) Waste',
    governingRules: 'Construction and Demolition Waste Management Rules, 2016',
    mandatoryAuthorisedDisposal: true,
    permittedInMunicipalTipper: false,
    handlingGuidance: 'Store partitioned within site perimeter. Schedule dedicated municipal bulk hauling to certified C&D processing facility; do not mix with MSW.',
    requiredDocumentation: 'C&D Processing Facility Weighment Slip',
  },
  USED_OIL_CHEMICAL: {
    category: 'USED_OIL_CHEMICAL',
    name: 'Spent Industrial Lubricants & Solvents',
    governingRules: 'Hazardous Waste Schedule I (Spent Oil)',
    mandatoryAuthorisedDisposal: true,
    permittedInMunicipalTipper: false,
    handlingGuidance: 'Store in sealed drums with secondary containment. Transfer to registered re-refiners.',
    requiredDocumentation: 'CPCB Re-refiner Waste Consignment Form',
  },
  PLASTIC_BULK_PACKAGING: {
    category: 'PLASTIC_BULK_PACKAGING',
    name: 'Commercial Bulk Recyclable Packaging & Film (LDPE/PP)',
    governingRules: 'Solid Waste Management Rules, 2026 & Plastic Waste Management Rules, 2016 (Amended 2024)',
    mandatoryAuthorisedDisposal: false,
    permittedInMunicipalTipper: false,
    handlingGuidance:
      'Clean LDPE stretch wrap, shrink film, and packaging strapping are non-hazardous recyclable dry polymers. Commercial establishments must segregate and bale them on-site, routing them to municipal MRF dry recovery lines or directly to registered plastic recyclers under Extended Producer Responsibility (EPR).',
    requiredDocumentation: 'Registered Recycler Inward Receipt / EPR Credit Certificate / MRF Weighment Slip',
  },
};

// ============================================================================
// 4. WASTE PROFILE & GENERATION STREAMS
// ============================================================================

export type WasteStreamScope = 'MUNICIPAL_STANDARD' | 'SPECIALIZED_REGULATED';

export interface EstablishmentWasteStreamProfile {
  streamId: string;
  scope: WasteStreamScope;
  /** Household stream ('wet' | 'dry' | 'sanitary' | 'special_care') OR specialized category */
  operationalCategory: OperationalWasteCategory | SpecializedWasteStreamCategory;
  streamName: string;
  estimatedQuantityPerDayKg: number;
  frequency: 'DAILY' | 'ALTERNATE_DAY' | 'TWICE_WEEKLY' | 'WEEKLY' | 'ON_DEMAND';
  segregationMethod: string;
  onSiteStorageType: 'PARTITIONED_BINS' | 'DRUM_STORAGE' | 'BALED_CORRAL' | 'CONTAINMENT_ROOM' | 'COMPOST_PIT';
  authorizedDisposalRoute: string;
  notes?: string;
}

// ============================================================================
// 5. BULK WASTE GENERATOR (BWG) ELIGIBILITY & REGISTRATION (SWM 2026)
// ============================================================================

export type BwgEligibilityStatus =
  | 'NOT_ELIGIBLE'
  | 'SELF_REPORTED'
  | 'AWAITING_VERIFICATION'
  | 'VERIFIED'
  | 'APPLICATION_REJECTED';

export const BWG_ELIGIBILITY_STATUS_INFO: Record<
  BwgEligibilityStatus,
  { label: string; badgeColor: string; description: string }
> = {
  NOT_ELIGIBLE: {
    label: 'Standard Establishment (Non-BWG)',
    badgeColor: 'bg-slate-800 text-slate-300 border-slate-700',
    description: 'Generates under 100 kg/day, <20,000 m² floor area, and <40,000 L/day water consumption.',
  },
  SELF_REPORTED: {
    label: 'BWG Self-Reported',
    badgeColor: 'bg-blue-950 text-blue-300 border-blue-700/60',
    description: 'Applicant self-declared qualification under SWM 2026 thresholds. Awaiting ward inspection.',
  },
  AWAITING_VERIFICATION: {
    label: 'BWG Awaiting Field Verification',
    badgeColor: 'bg-amber-950 text-amber-300 border-amber-700/60',
    description: 'Submitted for formal Sanitary Inspector spot audit of on-site segregation and wet-waste processing.',
  },
  VERIFIED: {
    label: 'Certified Bulk Waste Generator',
    badgeColor: 'bg-emerald-950 text-emerald-300 border-emerald-600/70',
    description: 'Formally inspected and certified under SWM Rules 2026 with registered on-site processing.',
  },
  APPLICATION_REJECTED: {
    label: 'BWG Application Rejected',
    badgeColor: 'bg-rose-950 text-rose-300 border-rose-700/60',
    description: 'Application rejected upon field audit (does not meet statutory thresholds or segregation requirements).',
  },
};

export interface BwgCriteriaAssessment {
  floorAreaSqM?: number;                  // SWM 2026 Criterion 1: >= 20,000 m²
  waterConsumptionLitresPerDay?: number;  // SWM 2026 Criterion 2: >= 40,000 L/day
  dailyWasteGenerationKg?: number;        // SWM 2026 Criterion 3: >= 100 kg/day
  meetsFloorAreaCriterion: boolean;
  meetsWaterConsumptionCriterion: boolean;
  meetsWasteGenerationCriterion: boolean;
  qualifiesForBwg: boolean;               // >= 1 criterion met
  qualifyingCriteriaList: string[];
  assessmentSummary: string;
}

export interface BwgRegistrationDetails {
  eligibilityStatus: BwgEligibilityStatus;
  criteriaAssessment: BwgCriteriaAssessment;
  bwgCertificateNumber?: string;          // e.g. "BWG-DMC-2026-W01-001"
  certificateIssuedAt?: string;
  certificateValidUntil?: string;
  verifiedByEmail?: string;
  verifiedByName?: string;
  verifiedByRole?: MunicipalRole;
  verifiedAt?: string;
  verificationRemarks?: string;
  onSiteProcessingDeclared: boolean;
  onSiteProcessingType?: 'COMPOSTING_AEROBIC' | 'BIO_METHANATION_BIOGAS' | 'VERMICOMPOSTING' | 'ORGANIC_WASTE_COMPOSTER' | 'NONE';
  onSiteCapacityKgPerDay?: number;
  extendedResponsibilityPartner?: string;
}

export function evaluateBwgCriteria(input: {
  floorAreaSqM?: number;
  waterConsumptionLitresPerDay?: number;
  dailyWasteGenerationKg?: number;
}): BwgCriteriaAssessment {
  const meetsFloorAreaCriterion = Boolean(input.floorAreaSqM && input.floorAreaSqM >= 20000);
  const meetsWaterConsumptionCriterion = Boolean(input.waterConsumptionLitresPerDay && input.waterConsumptionLitresPerDay >= 40000);
  const meetsWasteGenerationCriterion = Boolean(input.dailyWasteGenerationKg && input.dailyWasteGenerationKg >= 100);
  const qualifiesForBwg = meetsFloorAreaCriterion || meetsWaterConsumptionCriterion || meetsWasteGenerationCriterion;

  const qualifyingCriteriaList: string[] = [];
  if (meetsFloorAreaCriterion) qualifyingCriteriaList.push(`Floor Area (${input.floorAreaSqM?.toLocaleString()} m² ≥ 20,000 m²)`);
  if (meetsWaterConsumptionCriterion) qualifyingCriteriaList.push(`Water Consumption (${input.waterConsumptionLitresPerDay?.toLocaleString()} L/day ≥ 40,000 L/day)`);
  if (meetsWasteGenerationCriterion) qualifyingCriteriaList.push(`Solid Waste Generation (${input.dailyWasteGenerationKg} kg/day ≥ 100 kg/day)`);

  const assessmentSummary = qualifiesForBwg
    ? `Qualifies as Bulk Waste Generator under SWM 2026 via: ${qualifyingCriteriaList.join('; ')}`
    : 'Does not currently meet SWM 2026 Bulk Waste Generator thresholds (<20,000 m² area, <40,000 L/day water, <100 kg/day waste).';

  return {
    floorAreaSqM: input.floorAreaSqM,
    waterConsumptionLitresPerDay: input.waterConsumptionLitresPerDay,
    dailyWasteGenerationKg: input.dailyWasteGenerationKg,
    meetsFloorAreaCriterion,
    meetsWaterConsumptionCriterion,
    meetsWasteGenerationCriterion,
    qualifiesForBwg,
    qualifyingCriteriaList,
    assessmentSummary,
  };
}

// ============================================================================
// 6. ESTABLISHMENT REGISTRATION RECORD
// ============================================================================

export interface EstablishmentAuthorizedContact {
  fullName: string;
  designation: string;
  email: string;
  phoneNumber: string;
  preferredContactMethod: 'EMAIL' | 'PHONE' | 'WHATSAPP';
}

export interface EstablishmentRecord {
  establishmentId: string;
  registrationNumber: string; // e.g. "EST-DEWAS-W1-001"
  name: string;
  mainCategory: EstablishmentMainCategory;
  subcategory: string;
  municipalityId: string;
  municipalityName: string;
  wardNumber: number;
  wardName: string;
  zoneNumber: number;
  address: string;
  locality: string;
  authorizedContact: EstablishmentAuthorizedContact;
  managerUserId?: string; // Firebase Auth UID
  managerEmail: string;
  operatingStatus: EstablishmentOperatingStatus;
  registrationStatus: EstablishmentRegistrationStatus;
  isBulkWasteGenerator: boolean; // Preserved for compatibility (true if qualified or verified)
  bwgDetails?: BwgRegistrationDetails; // SWM 2026 multi-tier eligibility details
  wasteProfiles: EstablishmentWasteStreamProfile[];
  collectionSchedule: {
    frequency: 'DAILY' | 'ALTERNATE_DAY' | 'WEEKLY' | 'SPECIAL_TRIP';
    preferredTimeSlot: 'MORNING_07_10' | 'AFTERNOON_13_16' | 'EVENING_17_20';
    assignedCollectionAreaId?: string;
    assignedVehicleNumber?: string;
    specialHandlingRequired: boolean;
  };
  verificationDetails?: {
    verifiedByEmail: string;
    verifiedByName: string;
    verifiedByRole: MunicipalRole;
    verifiedAt: string; // ISO 8601
    remarks: string;
  };
  rejectionDetails?: {
    rejectedByEmail: string;
    rejectedAt: string;
    reason: string;
  };
  dataClassification: DataClassification;
  isSimulated: boolean;
  createdAt: string; // ISO 8601
  lastUpdatedAt: string;
}

// ============================================================================
// 6. WASTE HANDOVER & COLLECTION LOG
// ============================================================================

export type HandoverConfirmationStatus =
  | 'PENDING_WORKER_CONFIRMATION'
  | 'CONFIRMED_COLLECTED'
  | 'DISPUTED_QUANTITY'
  | 'REJECTED_CONTAMINATED'
  | 'MISSED_COLLECTION_REPORTED';

export interface WasteHandoverRecord {
  handoverId: string;
  establishmentId: string;
  establishmentName: string;
  municipalityId: string;
  wardNumber: number;
  handoverTimestamp: string; // ISO 8601
  date: string; // YYYY-MM-DD
  wasteStreamScope: WasteStreamScope;
  wasteCategory: OperationalWasteCategory | SpecializedWasteStreamCategory;
  streamName: string;
  quantityReportedKg: number;
  quantityUnit: 'KG' | 'LITRES' | 'BAGS' | 'DRUMS' | 'TONNES';
  handoverStatus: HandoverConfirmationStatus;
  reportedByEmail: string;
  reportedByName: string;
  /** Sanitation worker who executed the pickup */
  workerUserId?: string;
  workerName?: string;
  workerEmail?: string;
  collectionVehicleNumber?: string;
  segregationComplianceObserved?: 'FULL_COMPLIANCE' | 'PARTIAL_CONTAMINATION' | 'COMMINGLED_REJECTED';
  collectorRemarks?: string;
  establishmentRemarks?: string;
  linkedCivicIssueId?: string; // If reported as missed collection
  provenanceSource: 'ESTABLISHMENT_SELF_REPORTED' | 'SANITATION_WORKER_OBSERVATION' | 'OFFICIALLY_VERIFIED_FINDING';
  dataClassification: DataClassification;
  isSimulated: boolean;
}

// ============================================================================
// 7. COMPLIANCE & SPOT INSPECTION MANAGEMENT
// ============================================================================

export type InspectionClosureStatus =
  | 'NOT_INSPECTED'
  | 'INSPECTION_SCHEDULED'
  | 'INSPECTION_COMPLETED'
  | 'CORRECTIVE_ACTION_REQUIRED'
  | 'CORRECTIVE_ACTION_SUBMITTED'
  | 'VERIFICATION_PENDING'
  | 'CLOSED';

export interface EstablishmentInspectionRecord {
  inspectionId: string;
  establishmentId: string;
  establishmentName: string;
  municipalityId: string;
  wardNumber: number;
  wardName: string;
  zoneNumber: number;
  inspectionDate: string; // YYYY-MM-DD
  inspectedAt: string; // ISO 8601
  inspectorEmail: string;
  inspectorName: string;
  inspectorRole: MunicipalRole;
  segregationPracticesObserved: 'EXCELLENT_100_SEGREGATION' | 'SATISFACTORY' | 'POOR_MIXED_STREAM' | 'CRITICAL_HAZARD_MIX';
  onSiteCompostingStatus?: 'ACTIVE_OPERATIONAL' | 'ABSENT_REQUIRED' | 'NOT_APPLICABLE';
  sanitaryWasteSeparationObserved: boolean;
  specializedHazardousSeparationObserved: boolean;
  findingsSummary: string;
  correctiveActionsRequired?: string;
  targetClosureDate?: string; // YYYY-MM-DD
  linkedCorrectiveActionId?: string;
  closureStatus: InspectionClosureStatus;
  closedAt?: string;
  closedByEmail?: string;
  closureVerificationRemarks?: string;
  dataClassification: DataClassification;
  isSimulated: boolean;
}

// ============================================================================
// 8. ON-SITE WET-WASTE PROCESSING & COMPOSTING RECORDS (SWM 2026)
// ============================================================================

export type OnSiteProcessingType =
  | 'COMPOSTING_AEROBIC'
  | 'BIO_METHANATION_BIOGAS'
  | 'VERMICOMPOSTING'
  | 'ORGANIC_WASTE_COMPOSTER';

export interface OnSiteProcessingRecord {
  recordId: string;
  establishmentId: string;
  establishmentName: string;
  municipalityId: string;
  wardNumber: number;
  processingDate: string; // YYYY-MM-DD
  processingType: OnSiteProcessingType;
  feedstockWetWasteKg: number;
  outputCompostKg?: number;
  biogasYieldCubicMetres?: number;
  operationalStatus: 'NORMAL_OPTIMAL' | 'UNDER_MAINTENANCE' | 'OFFLINE_INCIDENT';
  operatorName: string;
  operatorNotes?: string;
  verifiedByInspectorEmail?: string;
  verificationStatus: 'SELF_LOGGED' | 'INSPECTION_VERIFIED';
  verifiedAt?: string;
  isSimulated: boolean;
}

// ============================================================================
// 9. EXTENDED BULK WASTE GENERATOR RESPONSIBILITY (EPR / RECYCLER TIE-UPS)
// ============================================================================

export interface ExtendedBwgResponsibilityRecord {
  agreementId: string;
  establishmentId: string;
  authorizedProcessorName: string;
  processorRegistrationNumber: string; // CPCB / SPCB authorization number
  authorizedWasteStream: SpecializedWasteStreamCategory | 'BULK_DRY_RECYCLABLES';
  agreementValidityStart: string; // YYYY-MM-DD
  agreementValidityEnd: string;   // YYYY-MM-DD
  manifestTrackingMechanism: string;
  verificationStatus: 'PENDING_WARD_REVIEW' | 'VERIFIED_ACTIVE' | 'EXPIRED';
  verifiedByEmail?: string;
  verifiedAt?: string;
  notes?: string;
}

export interface PlasticRecyclerTransferRecord {
  transferId: string;
  establishmentId: string;
  establishmentName: string;
  agreementId?: string;
  recyclerName: string;
  recyclerAddress: string;
  recyclerContact: string;
  spcbRegistrationNumber: string; // e.g. MPPCB/PWM/REG-2024-DMC-084
  cpcbEprPortalRegistrationNumber?: string; // Centralized CPCB EPR Portal ID
  materialCategory: 'PWM_CATEGORY_III_FLEXIBLE_LDPE' | 'PWM_CATEGORY_I_RIGID' | 'PWM_CATEGORY_II_FLEXIBLE_SINGLE_LAYER' | 'PWM_CATEGORY_IV_SHEET';
  materialDescription: string; // e.g. "Clean transparent LDPE secondary stretch film and strapping"
  transferDate: string; // YYYY-MM-DD
  quantityTransferredKg: number;
  weighmentReceiptNumber: string; // e.g. "REC-DPRA-2026-11-098"
  consignmentFormNumber?: string; // Form 6 or Form 10
  eprCreditCertificateRef?: string; // If registered on CPCB EPR portal
  verificationStatus: 'PENDING_WARD_REVIEW' | 'VERIFIED_ACTIVE' | 'DISPUTED';
  statutoryEprDisclaimer: string;
  isSimulated: boolean;
}

// ============================================================================
// 10. BULK WASTE GENERATOR & EBWGR CERTIFICATE RECORDS & SAFEGUARDS
// ============================================================================

export type CertificateRecordStatus =
  | 'APPLICATION_SUBMITTED'
  | 'PENDING_VERIFICATION'
  | 'ACTIVE_VALID'
  | 'PROVISIONAL'
  | 'APPLICATION_REJECTED'
  | 'SUSPENDED'
  | 'EXPIRED';

export interface BwgCertificateRecord {
  certificateId: string;
  certificateNumber: string; // e.g. "BWG-DMC-2026-W01-001" or official portal reference
  certificateTitle?: string; // e.g. "SIMULATED – NOT AN OFFICIAL CERTIFICATE" or "Recorded Municipal EBWGR Reference"
  isSimulated: boolean; // Flagged true for demonstration seeds
  officialPortalReferenceNumber?: string; // External EBWGR government portal reference
  documentUploadReference?: string; // URI or reference to official scanned certificate
  establishmentId: string;
  establishmentName: string;
  municipalityId: string;
  municipalityName: string;
  wardNumber: number;
  issuingAuthority: string;
  issuedByEmail: string;
  issuedByName: string;
  issuedByRole: MunicipalRole;
  issuedDate: string; // YYYY-MM-DD
  validUntilDate: string; // YYYY-MM-DD
  criteriaMetDescription: string;
  onSiteProcessingCertified: boolean;
  onSiteProcessingDetails?: string;
  status: CertificateRecordStatus;
  rejectionReason?: string;
  qrVerificationToken: string;
  statutoryDisclaimer: string;
}

// ============================================================================
// 11. STREAM-BY-STREAM WASTE INVENTORY & RECONCILIATION
// ============================================================================

export interface WasteStreamInventoryRecord {
  inventoryId: string;
  establishmentId: string;
  establishmentName: string;
  municipalityId: string;
  wardNumber: number;
  date: string; // YYYY-MM-DD
  streamId: string;
  streamName: string;
  operationalCategory: OperationalWasteCategory | SpecializedWasteStreamCategory;
  openingStockKg: number;
  wasteGeneratedKg: number;
  quantityHandedOverKg: number;
  closingStockKg: number; // openingStockKg + wasteGeneratedKg - quantityHandedOverKg
  destinationType: 'MUNICIPAL_DRY_COMPACTOR' | 'MUNICIPAL_WET_TIPPER' | 'AUTHORIZED_RECYCLER' | 'ON_SITE_PROCESSING' | 'CORRAL_STORAGE';
  destinationEntityName: string;
  measurementMethod: 'PLATFORM_SCALE' | 'TIPPER_WEIGHBRIDGE' | 'ESTIMATED_BIN_COUNT';
  reconciliationNotes: string;
  isSimulated: boolean;
}

export interface WasteQuantityReconciliation {
  reportingPeriod: string; // e.g. "Daily Morning Collection Cycle (2026-11-23)"
  estimatedDailyGenerationKg: number; // Sum across all baseline profiles (e.g. 155 kg/day)
  scheduledMunicipalDailyKg: number;  // Streams scheduled for daily municipal collection (e.g. 140 kg/day)
  periodicRecyclerStreamKg: number;   // Alternate-day / periodic streams (e.g. 15 kg/day LDPE Pallet Wrap)
  actualHandoverReportedKg: number;   // Total actual logged in reporting cycle (e.g. 140 kg)
  workerConfirmedHandoverKg: number;  // Confirmed by safai mitra (e.g. 140 kg)
  wasteProcessedOnSiteKg: number;     // On-site treated wet waste (e.g. 0 kg or 300 kg)
  quantityUnit: 'KG';
  totalOpeningStockKg?: number;
  totalClosingStockKg?: number;
  reconciliationNotes: string;
}

export interface SegregationComplianceAudit {
  totalHandoversLogged: number;
  verifiedCompliantCount: number;
  unverifiedPendingCount: number;
  nonCompliantCount: number;
  insufficientEvidence: boolean;
  complianceRatePct: number | null;
  evidenceSummary: string;
}

// ============================================================================
// 12. ESTABLISHMENT DASHBOARD AGGREGATE PAYLOAD
// ============================================================================

export interface EstablishmentDashboardPayload {
  establishment: EstablishmentRecord;
  metrics: {
    totalHandoversLogged: number;
    totalWasteReportedKg: number;
    segregatedHandoverRatePct: number | null;
    openInspectionsCount: number;
    pendingCorrectiveActionsCount: number;
    missedCollectionsReported: number;
    bwgEligibilityStatus: BwgEligibilityStatus;
    onSiteProcessedDailyKg: number;
    reconciliation: WasteQuantityReconciliation;
    complianceAudit: SegregationComplianceAudit;
  };
  recentHandovers: WasteHandoverRecord[];
  inspections: EstablishmentInspectionRecord[];
  onSiteProcessingRecords: OnSiteProcessingRecord[];
  eprAgreements: ExtendedBwgResponsibilityRecord[];
  recyclerTransfers: PlasticRecyclerTransferRecord[];
  certificates: BwgCertificateRecord[];
  streamInventories: WasteStreamInventoryRecord[];
  upcomingSchedules: {
    stream: string;
    frequency: string;
    nextEstimatedDate: string;
    instructions: string;
  }[];
  regulatoryNotice: string;
}
