/**
 * Stage 3D: Dewas Civic Waste Issue Reporting and Tracking Data Contracts.
 * Scope: Dewas Municipal Corporation, Madhya Pradesh, India (45 Wards).
 * Regulatory Baseline: Solid Waste Management Rules, 2026 (SWM 2026).
 *
 * Core Principle: Every reported issue has a traceable lifecycle, a clear source,
 * an accountable workflow, and a transparent status without compromising citizen privacy.
 */

import { DataClassification, MunicipalRole } from './municipal';
import { OperationalWasteCategory } from './operations';

// ============================================================================
// REPORTING ENTITY TYPES
// ============================================================================

export type ReportingEntityType =
  | 'CITIZEN_HOUSEHOLD'
  | 'COMMERCIAL_ESTABLISHMENT'
  | 'SHOP_MARKET'
  | 'EDUCATIONAL_INSTITUTION'
  | 'COMMUNITY_ORGANIZATION'
  | 'OTHER_ESTABLISHMENT';

export const REPORTING_ENTITY_INFO: Record<
  ReportingEntityType,
  { label: string; description: string; icon: string }
> = {
  CITIZEN_HOUSEHOLD: {
    label: 'Individual Citizen / Household',
    description: 'Residential citizen, household member, or tenant reporting a domestic waste concern.',
    icon: 'User',
  },
  COMMERCIAL_ESTABLISHMENT: {
    label: 'Commercial Establishment',
    description: 'Business office, hotel, restaurant, or commercial facility reporting waste pickup or storage issues.',
    icon: 'Building2',
  },
  SHOP_MARKET: {
    label: 'Shop / Market Vendor',
    description: 'Retail shopkeeper, vegetable/fruit mandi vendor, or daily market association.',
    icon: 'Store',
  },
  EDUCATIONAL_INSTITUTION: {
    label: 'Educational Institution',
    description: 'School, college, coaching centre, or university campus.',
    icon: 'GraduationCap',
  },
  COMMUNITY_ORGANIZATION: {
    label: 'Community / Resident Welfare (RWA)',
    description: 'Mohalla samiti, Resident Welfare Association, NGO, or self-help group.',
    icon: 'Users',
  },
  OTHER_ESTABLISHMENT: {
    label: 'Other Community Establishment',
    description: 'Healthcare facility, religious institution, transit hub, or unclassified facility.',
    icon: 'Landmark',
  },
};

// ============================================================================
// 10 SOLID WASTE MANAGEMENT ISSUE CATEGORIES
// ============================================================================

export type CivicIssueCategory =
  | 'MISSED_DOOR_TO_DOOR_COLLECTION'
  | 'OVERFLOWING_COMMUNITY_BINS'
  | 'OPEN_WASTE_DUMPING'
  | 'MIXED_WASTE_COLLECTION'
  | 'IMPROPER_WASTE_SEGREGATION'
  | 'UNCOLLECTED_COMMERCIAL_MARKET_WASTE'
  | 'SANITARY_WASTE_DISPOSAL'
  | 'DOMESTIC_HAZARDOUS_DISPOSAL'
  | 'PUBLIC_SPACE_ACCUMULATION'
  | 'OTHER_SWM_ISSUE';

export const CIVIC_ISSUE_CATEGORY_INFO: Record<
  CivicIssueCategory,
  { label: string; badgeColor: string; description: string; swmRuleRef: string }
> = {
  MISSED_DOOR_TO_DOOR_COLLECTION: {
    label: 'Missed door-to-door garbage collection',
    badgeColor: 'bg-rose-950/80 text-rose-300 border-rose-700/60',
    description: 'Municipal collection vehicle or tipper missed scheduled daily collection on beat.',
    swmRuleRef: 'SWM 2026 Rule 15(a): Mandatory segregated daily door-to-door collection',
  },
  OVERFLOWING_COMMUNITY_BINS: {
    label: 'Overflowing community bins',
    badgeColor: 'bg-amber-950/80 text-amber-300 border-amber-700/60',
    description: 'Secondary collection point or dumper bin overflowing onto public street.',
    swmRuleRef: 'SWM 2026 Rule 15(c): Secondary storage container clearance before overflowing',
  },
  OPEN_WASTE_DUMPING: {
    label: 'Open waste dumping',
    badgeColor: 'bg-red-950/80 text-red-300 border-red-700/60',
    description: 'Unauthorized accumulation of waste on roadside, vacant plot, or drain boundary.',
    swmRuleRef: 'SWM 2026 Rule 15(e): Elimination of black spots and vulnerable open dumps',
  },
  MIXED_WASTE_COLLECTION: {
    label: 'Mixed-waste collection',
    badgeColor: 'bg-purple-950/80 text-purple-300 border-purple-700/60',
    description: 'Collection vehicle staff mixing segregated wet and dry waste into one compartment.',
    swmRuleRef: 'SWM 2026 Rule 15(b): Strict prohibition of commingling segregated streams during transport',
  },
  IMPROPER_WASTE_SEGREGATION: {
    label: 'Improper waste segregation',
    badgeColor: 'bg-orange-950/80 text-orange-300 border-orange-700/60',
    description: 'Recurrent commingled waste handed over by bulk generators or households on street.',
    swmRuleRef: 'SWM 2026 Rule 4(1): Waste generator duty to segregate at source in 3 streams',
  },
  UNCOLLECTED_COMMERCIAL_MARKET_WASTE: {
    label: 'Uncollected market and commercial waste',
    badgeColor: 'bg-indigo-950/80 text-indigo-300 border-indigo-700/60',
    description: 'Vegetable mandi, commercial complex, or eating house waste left uncleared.',
    swmRuleRef: 'SWM 2026 Rule 4(6): Bulk commercial waste generator handling and daily clearance',
  },
  SANITARY_WASTE_DISPOSAL: {
    label: 'Sanitary waste disposal concerns',
    badgeColor: 'bg-pink-950/80 text-pink-300 border-pink-700/60',
    description: 'Unwrapped menstrual diapers/pads commingled or discarded into open drainage.',
    swmRuleRef: 'SWM 2026 Rule 4(2): Sanitary waste wrapped securely in pouches provided by manufacturers',
  },
  DOMESTIC_HAZARDOUS_DISPOSAL: {
    label: 'Domestic hazardous waste disposal concerns',
    badgeColor: 'bg-red-950/80 text-red-300 border-red-600/70',
    description: 'Discarded batteries, tube lights, paint cans, or expired medicines in municipal stream.',
    swmRuleRef: 'SWM 2026 Rule 4(3): Safe channelization of domestic hazardous waste to collection centres',
  },
  PUBLIC_SPACE_ACCUMULATION: {
    label: 'Waste accumulation in public spaces',
    badgeColor: 'bg-blue-950/80 text-blue-300 border-blue-700/60',
    description: 'Waste scattered in parks, public grounds, bus stops, or community event spaces.',
    swmRuleRef: 'SWM 2026 Rule 15(k): Cleaning and maintenance of public gathering areas and recreational parks',
  },
  OTHER_SWM_ISSUE: {
    label: 'Other solid waste management issues',
    badgeColor: 'bg-slate-800 text-slate-300 border-slate-700',
    description: 'Special waste handling concerns, dead animal removal, or unclassified sanitation gaps.',
    swmRuleRef: 'SWM 2026 General Provisions',
  },
};

// ============================================================================
// 9 ISSUE LIFECYCLE STATUSES
// ============================================================================

export type CivicIssueStatus =
  | 'SUBMITTED'
  | 'RECEIVED'
  | 'UNDER_REVIEW'
  | 'ASSIGNED'
  | 'ACTION_INITIATED'
  | 'RESOLVED'
  | 'REOPENED'
  | 'REJECTED'
  | 'DUPLICATE';

export const CIVIC_ISSUE_STATUS_INFO: Record<
  CivicIssueStatus,
  { label: string; badgeColor: string; description: string; publicSummary: string }
> = {
  SUBMITTED: {
    label: 'Submitted',
    badgeColor: 'bg-sky-950/80 text-sky-300 border-sky-700/60',
    description: 'The report has been received by the platform and queued for acknowledgment.',
    publicSummary: 'Your report has been received and logged in the municipal demonstration queue.',
  },
  RECEIVED: {
    label: 'Received & Acknowledged',
    badgeColor: 'bg-cyan-950/80 text-cyan-300 border-cyan-700/60',
    description: 'An authorized municipal demonstration user has acknowledged receipt.',
    publicSummary: 'Municipal personnel have acknowledged your submission and verified preliminary details.',
  },
  UNDER_REVIEW: {
    label: 'Under Review',
    badgeColor: 'bg-amber-950/80 text-amber-300 border-amber-700/60',
    description: 'The report is being assessed for beat assignment or inspection dispatch.',
    publicSummary: 'The issue is being reviewed by the zonal sanitation supervisor.',
  },
  ASSIGNED: {
    label: 'Assigned',
    badgeColor: 'bg-indigo-950/80 text-indigo-300 border-indigo-700/60',
    description: 'The issue has been assigned to an authorized ward officer or sanitary inspector.',
    publicSummary: 'Assigned to the local ward sanitation team for field resolution.',
  },
  ACTION_INITIATED: {
    label: 'Action Initiated',
    badgeColor: 'bg-blue-950/80 text-blue-300 border-blue-700/60',
    description: 'An operational response (e.g. tipper dispatch, spot clearing) has commenced.',
    publicSummary: 'Sanitation beat crew or collection vehicle has been dispatched.',
  },
  RESOLVED: {
    label: 'Resolved',
    badgeColor: 'bg-emerald-950/80 text-emerald-300 border-emerald-700/60',
    description: 'The responsible reviewer has recorded operational completion and remarks.',
    publicSummary: 'The reported waste issue has been cleared and recorded as resolved.',
  },
  REOPENED: {
    label: 'Reopened',
    badgeColor: 'bg-rose-950/80 text-rose-300 border-rose-700/60',
    description: 'The issue has been reopened following administrative reassessment or citizen feedback.',
    publicSummary: 'The report has been reopened for additional remedial action.',
  },
  REJECTED: {
    label: 'Rejected',
    badgeColor: 'bg-slate-900 text-slate-400 border-slate-700',
    description: 'The report has been rejected with a documented administrative justification.',
    publicSummary: 'The report could not be processed due to reasons detailed in the status notes.',
  },
  DUPLICATE: {
    label: 'Duplicate',
    badgeColor: 'bg-purple-950/80 text-purple-300 border-purple-700/60',
    description: 'The report has been linked to an existing primary issue and merged into its workflow.',
    publicSummary: 'This report has been identified as a duplicate and linked to an active primary issue.',
  },
};

/**
 * Valid workflow transitions for Civic Waste Issues.
 * Prevents arbitrary state jumps (e.g. SUBMITTED -> RESOLVED or REOPENED, or mutating terminal REJECTED/DUPLICATE).
 */
export const ALLOWED_ISSUE_TRANSITIONS: Record<CivicIssueStatus, CivicIssueStatus[]> = {
  SUBMITTED: ['RECEIVED', 'UNDER_REVIEW', 'ASSIGNED', 'REJECTED', 'DUPLICATE'],
  RECEIVED: ['UNDER_REVIEW', 'ASSIGNED', 'ACTION_INITIATED', 'REJECTED', 'DUPLICATE'],
  UNDER_REVIEW: ['ASSIGNED', 'ACTION_INITIATED', 'RESOLVED', 'REJECTED', 'DUPLICATE'],
  ASSIGNED: ['UNDER_REVIEW', 'ACTION_INITIATED', 'RESOLVED', 'REJECTED', 'DUPLICATE'],
  ACTION_INITIATED: ['RESOLVED', 'UNDER_REVIEW', 'ASSIGNED'],
  RESOLVED: ['REOPENED'],
  REOPENED: ['UNDER_REVIEW', 'ASSIGNED', 'ACTION_INITIATED', 'RESOLVED', 'REJECTED'],
  REJECTED: [],
  DUPLICATE: [],
};

export function isValidIssueStatusTransition(from: CivicIssueStatus, to: CivicIssueStatus): boolean {
  if (from === to) return false;
  return ALLOWED_ISSUE_TRANSITIONS[from]?.includes(to) ?? false;
}

// ============================================================================
// ISSUE PRIORITY & CITIZEN FEEDBACK
// ============================================================================

export type CivicIssuePriority = 'LOW' | 'MEDIUM' | 'HIGH';

export const CIVIC_ISSUE_PRIORITY_INFO: Record<
  CivicIssuePriority,
  { label: string; badgeColor: string; description: string }
> = {
  LOW: {
    label: 'Low Priority',
    badgeColor: 'bg-slate-800 text-slate-300 border-slate-700',
    description: 'Routine maintenance, minor localized litter, or informational inquiry.',
  },
  MEDIUM: {
    label: 'Medium Priority',
    badgeColor: 'bg-amber-950/80 text-amber-300 border-amber-700/60',
    description: 'Standard collection disruption, single-day missed pickup, or localized bin overflow.',
  },
  HIGH: {
    label: 'High Priority',
    badgeColor: 'bg-rose-950/80 text-rose-300 border-rose-700/60',
    description: 'Acute hazardous contamination, market area dump, drain obstruction, or sanitary hazard.',
  },
};

export type CitizenFeedbackStatus =
  | 'SATISFACTORILY_RESOLVED'
  | 'PARTIALLY_RESOLVED'
  | 'NOT_RESOLVED';

export const CITIZEN_FEEDBACK_INFO: Record<
  CitizenFeedbackStatus,
  { label: string; badgeColor: string; description: string }
> = {
  SATISFACTORILY_RESOLVED: {
    label: 'Resolved Satisfactorily',
    badgeColor: 'bg-emerald-950 text-emerald-300 border-emerald-700/60',
    description: 'The waste issue has been completely cleared and collection is back to normal.',
  },
  PARTIALLY_RESOLVED: {
    label: 'Partially Resolved',
    badgeColor: 'bg-amber-950 text-amber-300 border-amber-700/60',
    description: 'Some waste was removed, but residual accumulation or collection gaps remain.',
  },
  NOT_RESOLVED: {
    label: 'Not Resolved',
    badgeColor: 'bg-rose-950 text-rose-300 border-rose-700/60',
    description: 'No action observed; the problem persists or has escalated.',
  },
};

// ============================================================================
// SUPPORTING EVIDENCE & CONTACTS
// ============================================================================

export const ALLOWED_EVIDENCE_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
export const MAX_EVIDENCE_FILE_BYTES = 2 * 1024 * 1024; // 2 MB limit

export interface CivicIssueEvidence {
  evidenceType: 'PHOTOGRAPHIC_EVIDENCE' | 'DOCUMENTED_OBSERVATION' | 'COMMUNITY_REPORT';
  fileUrlOrBase64?: string;
  mimeType?: string;
  fileSizeBytes?: number;
  caption?: string;
  timestamp?: string;
}

export interface CivicIssueContactInfo {
  name?: string;
  phone?: string;
  email?: string;
  followUpRequested: boolean;
  preferredMethod?: 'EMAIL' | 'PHONE' | 'NONE';
}

// ============================================================================
// WORKFLOW SUB-CONTRACTS
// ============================================================================

export interface MunicipalIssuePublicUpdate {
  id: string;
  timestamp: string; // ISO 8601
  status: CivicIssueStatus;
  message: string;
  updatedByRole: MunicipalRole; // Rendered as "Municipal Authority", "Ward Officer", etc. (NO personal staff names/emails)
}

export interface MunicipalIssueAssignment {
  assignmentId: string;
  assignedAt: string; // ISO 8601
  assignedByEmail: string;
  assignedByRole: MunicipalRole;
  assignedToStaffId: string;
  assignedToStaffName: string;
  assignedToStaffEmail: string;
  assignedToRole: 'WARD_OFFICER' | 'SANITARY_INSPECTOR';
  instructions?: string;
  status: 'ACTIVE' | 'SUPERSEDED' | 'COMPLETED';
}

export interface MunicipalIssueStatusHistory {
  id: string;
  timestamp: string; // ISO 8601
  previousStatus: CivicIssueStatus;
  newStatus: CivicIssueStatus;
  actorEmail: string;
  actorRole: MunicipalRole;
  justification: string;
  relatedAssignmentId?: string;
}

export interface MunicipalIssueFeedback {
  submittedAt: string; // ISO 8601
  feedbackStatus: CitizenFeedbackStatus;
  comments?: string;
}

export interface MunicipalIssueInspectionLink {
  inspectionId: string; // ID from Stage 3C FieldInspectionRecord
  linkedAt: string; // ISO 8601
  linkedByEmail: string;
  inspectionCategory: string;
  reviewStatus: string;
  severity: string;
  dataClassification?: DataClassification;
  isSimulated?: boolean;
  summary?: string;
}

export type IssueAuditAction =
  | 'ISSUE_CREATED'
  | 'ISSUE_ACKNOWLEDGED'
  | 'ISSUE_REVIEWED'
  | 'ISSUE_ASSIGNED'
  | 'ISSUE_REASSIGNED'
  | 'PRIORITY_CHANGED'
  | 'STATUS_CHANGED'
  | 'ACTION_RECORDED'
  | 'INSPECTION_LINKED'
  | 'ISSUE_RESOLVED'
  | 'ISSUE_REOPENED'
  | 'ISSUE_REJECTED'
  | 'DUPLICATE_LINKED'
  | 'INTERNAL_REMARK_ADDED'
  | 'CITIZEN_FEEDBACK_RECEIVED';

export interface MunicipalIssueAuditEntry {
  id: string;
  timestamp: string; // ISO 8601
  actorEmail: string;
  actorRole: MunicipalRole;
  actionType: IssueAuditAction;
  targetIssueId: string;
  previousValues?: Record<string, any>;
  newValues?: Record<string, any>;
  reason: string;
  notes?: string;
}

// ============================================================================
// COMPLETE MUNICIPAL ISSUE REPORT RECORD
// ============================================================================

export interface MunicipalIssueReport {
  issueId: string; // e.g. "ISSUE-DMC-202410-001" or "iss-dewas-..."
  trackingToken: string; // Cryptographically random token for secure citizen tracker access
  municipalityId: string; // 'dewas-dmc-mp'
  municipalityName: string; // 'Dewas Municipal Corporation'
  category: CivicIssueCategory;
  title: string;
  description: string;
  wasteCategory: OperationalWasteCategory;

  // Voluntary Location Information
  wardNumber: number | null; // null if unassigned / unknown
  wardName: string | null;
  zoneNumber: number | null;
  locality: string | null; // Self-reported text
  isLocationSelfReported: boolean; // Always true

  // Reporting Entity & Observation Timing
  reportingEntityType: ReportingEntityType;
  affectedEstablishmentName?: string; // Distinct from individual reporter identity (e.g. market, school, complex)
  observedAt: string; // Approximate date/time observed
  submittedAt: string; // ISO 8601

  // Optional Contact Information (Zero mandatory PII)
  contactInfo?: CivicIssueContactInfo;

  // Evidence & Remarks
  supportingEvidence?: CivicIssueEvidence;
  citizenRemarks?: string;

  // Operational Workflow & Priority
  priority: CivicIssuePriority;
  priorityJustification?: string;
  currentStatus: CivicIssueStatus;

  // Assignments
  currentAssignment?: MunicipalIssueAssignment;
  assignmentHistory: MunicipalIssueAssignment[];

  // Stage 3C Inspection Links
  linkedInspection?: MunicipalIssueInspectionLink;

  // Duplicate Linking
  isDuplicate: boolean;
  primaryIssueId?: string; // If duplicate, links to primary issue ID
  linkedDuplicateIssueIds?: string[]; // If primary, stores IDs of duplicates
  duplicateReason?: string;

  // Internal vs Public updates
  internalReviewRemarks: string[];
  publicUpdates: MunicipalIssuePublicUpdate[];

  // Resolution Details
  resolutionDetails?: {
    resolvedAt: string;
    resolvedByEmail: string;
    resolvedByRole: MunicipalRole;
    resolutionSummary: string;
    operationalActionTaken: string;
  };

  // Citizen Feedback
  citizenFeedback?: MunicipalIssueFeedback;

  // Provenance & Data Classification
  dataClassification: DataClassification; // CITIZEN_REPORTED | SIMULATED
  isSimulated: boolean;

  // Audit & History
  lastUpdatedAt: string;
  statusHistory: MunicipalIssueStatusHistory[];
  auditHistory: MunicipalIssueAuditEntry[];
}

// ============================================================================
// SANITIZED PUBLIC TRACKING VIEW FOR CITIZENS
// ============================================================================

export interface PublicIssueTrackingView {
  issueId: string;
  municipalityId?: string;
  municipalityName?: string;
  category: CivicIssueCategory;
  categoryLabel: string;
  title: string;
  description: string;
  wasteCategory: OperationalWasteCategory;
  wardNumber: number | null;
  wardName: string | null;
  locality: string | null;
  isLocationSelfReported: boolean;
  reportingEntityType: ReportingEntityType;
  affectedEstablishmentName?: string;
  observedAt: string;
  submittedAt: string;
  currentStatus: CivicIssueStatus;
  statusLabel: string;
  statusDescription: string;
  priority: CivicIssuePriority;
  hasSupportingEvidence: boolean;
  publicUpdates: MunicipalIssuePublicUpdate[];
  resolutionSummary?: string;
  resolvedAt?: string;
  citizenFeedback?: MunicipalIssueFeedback;
  canSubmitFeedback: boolean;
  isDuplicate: boolean;
  primaryIssueId?: string;
  dataClassification: DataClassification;
  // CRITICAL PRIVACY: NO internal notes, staff direct contacts, raw evidence files, or private audit history
}
