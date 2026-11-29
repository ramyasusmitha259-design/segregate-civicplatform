/**
 * Dewas Ward Operations and Field Inspection Management Types.
 * Scope: Dewas Municipal Corporation, Madhya Pradesh, India (45 Wards).
 * Regulatory Baseline: Solid Waste Management Rules, 2026 (SWM 2026).
 */

import { DataClassification, MunicipalRole } from './municipal';

// ============================================================================
// INSPECTION CATEGORIES (10 SWM 2026 OPERATIONAL DOMAINS)
// ============================================================================

export type FieldInspectionCategory =
  | 'DOOR_TO_DOOR_COLLECTION'
  | 'SOURCE_SEGREGATION'
  | 'MIXED_WASTE_COLLECTION'
  | 'COMMUNITY_BIN_CONDITION'
  | 'OVERFLOWING_BINS'
  | 'OPEN_DUMPING'
  | 'MARKET_COMMERCIAL_WASTE'
  | 'SANITARY_HAZARDOUS_HANDLING'
  | 'TRANSPORTATION_COLLECTION_GAPS'
  | 'OTHER_SWM_OBSERVATIONS';

export const INSPECTION_CATEGORY_LABELS: Record<FieldInspectionCategory, string> = {
  DOOR_TO_DOOR_COLLECTION: 'Door-to-door collection',
  SOURCE_SEGREGATION: 'Waste segregation at source',
  MIXED_WASTE_COLLECTION: 'Mixed-waste collection',
  COMMUNITY_BIN_CONDITION: 'Community bin condition',
  OVERFLOWING_BINS: 'Overflowing bins',
  OPEN_DUMPING: 'Open waste dumping',
  MARKET_COMMERCIAL_WASTE: 'Market and commercial waste management',
  SANITARY_HAZARDOUS_HANDLING: 'Sanitary and domestic hazardous waste handling',
  TRANSPORTATION_COLLECTION_GAPS: 'Waste transportation and collection gaps',
  OTHER_SWM_OBSERVATIONS: 'Other solid waste management observations',
};

export const INSPECTION_CATEGORY_DESCRIPTIONS: Record<FieldInspectionCategory, string> = {
  DOOR_TO_DOOR_COLLECTION: 'Adherence of motorized tippers / sanitation beats to scheduled morning door-to-door collection rounds.',
  SOURCE_SEGREGATION: 'Household compliance with separate green (wet), blue (dry), and domestic hazardous / sanitary wrapping.',
  MIXED_WASTE_COLLECTION: 'Instances where collection vehicle staff or sanitary workers combine segregated fractions into a single chamber.',
  COMMUNITY_BIN_CONDITION: 'Structural integrity, cleanliness, and twin/triple compartmentalization of fixed municipal bins.',
  OVERFLOWING_BINS: 'Vulnerable collection points exceeding holding capacity, causing litter spillover and animal foraging.',
  OPEN_DUMPING: 'Uncontrolled chronic dump spots (GVP - Garbage Vulnerable Points) in vacant plots, road verges, or nullahs.',
  MARKET_COMMERCIAL_WASTE: 'Bulk waste generators, vegetable mandis, restaurants, and commercial markets segregation enforcement.',
  SANITARY_HAZARDOUS_HANDLING: 'Safe separate containment of sanitary napkins, diapers, bio-medical items, paints, and tube lights.',
  TRANSPORTATION_COLLECTION_GAPS: 'Breakdown of compactor trucks, missed secondary transfer schedules, or haulage delay to Mendki MRF.',
  OTHER_SWM_OBSERVATIONS: 'Street sweeping beat adherence, drain silt clearance, or general municipal sanitation observations.',
};

// ============================================================================
// OPERATIONAL WASTE CATEGORIES (ALIGNED WITH SWM 2026 TAXONOMY)
// ============================================================================

export type OperationalWasteCategory =
  | 'wet'
  | 'dry'
  | 'domestic_hazardous'
  | 'sanitary'
  | 'special_care'
  | 'mixed'
  | 'unclassified';

export const OPERATIONAL_WASTE_CATEGORY_LABELS: Record<OperationalWasteCategory, string> = {
  wet: 'Wet waste (Biodegradable)',
  dry: 'Dry recyclable waste',
  domestic_hazardous: 'Domestic hazardous waste',
  sanitary: 'Sanitary waste',
  special_care: 'Special-care waste (E-waste, batteries)',
  mixed: 'Mixed waste (Unsegregated)',
  unclassified: 'Unclassified waste',
};

// ============================================================================
// COLLECTION & SEGREGATION STATUSES
// ============================================================================

export type FieldCollectionStatus =
  | 'COLLECTION_COMPLETED'
  | 'COLLECTION_PARTIALLY_COMPLETED'
  | 'COLLECTION_MISSED'
  | 'SEGREGATED_COLLECTED'
  | 'MIXED_WASTE_COLLECTED'
  | 'AWAITING_COLLECTION'
  | 'UNABLE_TO_VERIFY';

export const FIELD_COLLECTION_STATUS_LABELS: Record<FieldCollectionStatus, { label: string; badgeColor: string }> = {
  COLLECTION_COMPLETED: {
    label: 'Collection completed',
    badgeColor: 'bg-emerald-950 text-emerald-300 border-emerald-700/60',
  },
  COLLECTION_PARTIALLY_COMPLETED: {
    label: 'Collection partially completed',
    badgeColor: 'bg-amber-950 text-amber-300 border-amber-700/60',
  },
  COLLECTION_MISSED: {
    label: 'Collection missed',
    badgeColor: 'bg-rose-950 text-rose-300 border-rose-700/60',
  },
  SEGREGATED_COLLECTED: {
    label: 'Segregated waste collected',
    badgeColor: 'bg-teal-950 text-teal-300 border-teal-700/60',
  },
  MIXED_WASTE_COLLECTED: {
    label: 'Mixed waste collected',
    badgeColor: 'bg-purple-950 text-purple-300 border-purple-700/60',
  },
  AWAITING_COLLECTION: {
    label: 'Waste awaiting collection',
    badgeColor: 'bg-blue-950 text-blue-300 border-blue-700/60',
  },
  UNABLE_TO_VERIFY: {
    label: 'Unable to verify',
    badgeColor: 'bg-slate-800 text-slate-300 border-slate-700',
  },
};

export type FieldSegregationStatus =
  | 'FULL_SOURCE_SEGREGATION'
  | 'PARTIAL_SEGREGATION'
  | 'COMMINGLED_UNSEGREGATED'
  | 'HAZARDOUS_CONTAMINATED'
  | 'NOT_APPLICABLE'
  | 'UNABLE_TO_VERIFY';

export const FIELD_SEGREGATION_STATUS_LABELS: Record<FieldSegregationStatus, { label: string; badgeColor: string }> = {
  FULL_SOURCE_SEGREGATION: {
    label: 'Full source segregation',
    badgeColor: 'bg-emerald-950 text-emerald-300 border-emerald-700/60',
  },
  PARTIAL_SEGREGATION: {
    label: 'Partial segregation',
    badgeColor: 'bg-amber-950 text-amber-300 border-amber-700/60',
  },
  COMMINGLED_UNSEGREGATED: {
    label: 'Commingled / Unsegregated',
    badgeColor: 'bg-purple-950 text-purple-300 border-purple-700/60',
  },
  HAZARDOUS_CONTAMINATED: {
    label: 'Hazardous cross-contamination',
    badgeColor: 'bg-red-950 text-red-300 border-red-700/60',
  },
  NOT_APPLICABLE: {
    label: 'Not applicable',
    badgeColor: 'bg-slate-800 text-slate-300 border-slate-700',
  },
  UNABLE_TO_VERIFY: {
    label: 'Unable to verify',
    badgeColor: 'bg-slate-800 text-slate-400 border-slate-700',
  },
};

// ============================================================================
// SEVERITY & REVIEW LIFECYCLE
// ============================================================================

export type InspectionSeverity = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';

export const INSPECTION_SEVERITY_INFO: Record<InspectionSeverity, { label: string; badgeColor: string }> = {
  LOW: {
    label: 'Low (Routine)',
    badgeColor: 'bg-slate-800 text-slate-300 border-slate-700',
  },
  MEDIUM: {
    label: 'Medium (Needs Attention)',
    badgeColor: 'bg-amber-950 text-amber-300 border-amber-700/60',
  },
  HIGH: {
    label: 'High (Operational Gap)',
    badgeColor: 'bg-orange-950 text-orange-300 border-orange-700/60',
  },
  CRITICAL: {
    label: 'Critical (Severe / Hazard)',
    badgeColor: 'bg-red-950 text-red-300 border-red-700/60',
  },
};

export type InspectionReviewStatus =
  | 'PENDING_REVIEW'
  | 'UNDER_REVIEW'
  | 'VERIFIED'
  | 'REJECTED'
  | 'ACTION_REQUIRED';

export const INSPECTION_REVIEW_STATUS_INFO: Record<InspectionReviewStatus, { label: string; badgeColor: string; description: string }> = {
  PENDING_REVIEW: {
    label: 'Pending Review',
    badgeColor: 'bg-amber-950/80 text-amber-300 border-amber-700/60',
    description: 'Submitted from field; awaiting administrative assessment.',
  },
  UNDER_REVIEW: {
    label: 'Under Review',
    badgeColor: 'bg-blue-950/80 text-blue-300 border-blue-700/60',
    description: 'Assigned to municipal health officer or ward officer for assessment.',
  },
  VERIFIED: {
    label: 'Verified Official',
    badgeColor: 'bg-emerald-950/80 text-emerald-300 border-emerald-700/60',
    description: 'Certified by authorized municipal administrator with evidence validation.',
  },
  REJECTED: {
    label: 'Rejected / Invalid',
    badgeColor: 'bg-rose-950/80 text-rose-300 border-rose-700/60',
    description: 'Observation rejected due to duplicate, inaccurate, or unverified claims.',
  },
  ACTION_REQUIRED: {
    label: 'Remediation Required',
    badgeColor: 'bg-purple-950/80 text-purple-300 border-purple-700/60',
    description: 'Operational gap confirmed; sanitation beat or contractor remediation dispatched.',
  },
};

// ============================================================================
// SUPPORTING EVIDENCE & AUDIT ENTRIES
// ============================================================================

export interface SupportingEvidence {
  evidenceType:
    | 'DOCUMENTED_OBSERVATION'
    | 'PHOTOGRAPHIC_REFERENCE'
    | 'WEIGHBRIDGE_SLIP'
    | 'COMMUNITY_REPORT';
  referenceUrlOrId?: string;
  description: string;
  timestamp?: string;
}

export type FieldInspectionAuditAction =
  | 'INSPECTION_SUBMITTED'
  | 'INSPECTION_EDITED'
  | 'INSPECTION_REVIEWED'
  | 'INSPECTION_VERIFIED'
  | 'INSPECTION_REJECTED'
  | 'REMEDIATION_TRIGGERED';

export interface FieldInspectionAuditEntry {
  id: string;
  timestamp: string; // ISO 8601
  actorEmail: string;
  actorRole: MunicipalRole;
  actionType: FieldInspectionAuditAction;
  targetInspectionId: string;
  previousValues?: Record<string, any>;
  newValues?: Record<string, any>;
  reason: string;
  notes?: string;
}

// ============================================================================
// COMPLETE FIELD INSPECTION RECORD
// ============================================================================

export interface FieldInspectionRecord {
  inspectionId: string;
  municipalityId: string; // 'dewas-dmc-mp'
  municipalityName: string; // 'Dewas Municipal Corporation'
  wardNumber: number;
  wardName: string;
  zoneNumber: number;
  inspectorId: string;
  inspectorName: string;
  inspectorEmail: string;
  inspectorRole: MunicipalRole;
  inspectionTimestamp: string; // ISO 8601
  category: FieldInspectionCategory;
  observationDetails: string;
  wasteCategory: OperationalWasteCategory;
  collectionStatus: FieldCollectionStatus;
  segregationStatus: FieldSegregationStatus;
  severity: InspectionSeverity;
  supportingEvidence?: SupportingEvidence;
  inspectorRemarks: string;
  dataClassification: DataClassification;
  reviewStatus: InspectionReviewStatus;
  reviewedBy?: string;
  reviewedAt?: string;
  reviewRemarks?: string;
  isSimulated: boolean;
  auditHistory: FieldInspectionAuditEntry[];
  lastUpdated: string;
}
