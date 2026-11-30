/**
 * Dewas Municipal Data Registry & Municipal Administration Types.
 * Pilot Scope: Dewas Municipal Corporation, Madhya Pradesh, India.
 * Regulatory Baseline: Solid Waste Management Rules, 2026 (SWM 2026).
 */

// ============================================================================
// STAGE 3A DATA REGISTRY CATEGORIES & CLASSIFICATIONS
// ============================================================================

export type MunicipalDataCategory =
  | 'MUNICIPAL_WARD_DIRECTORY'
  | 'WARD_BOUNDARIES_GIS'
  | 'POPULATION_HOUSEHOLD_STATS'
  | 'WASTE_GENERATION'
  | 'DOOR_TO_DOOR_COLLECTION'
  | 'WASTE_TRANSPORTATION'
  | 'PROCESSING_DISPOSAL_FACILITIES'
  | 'SEGREGATION_CONTAMINATION_AUDITS'
  | 'CITIZEN_GRIEVANCES'
  | 'CITIZEN_PARTICIPATION';

export const MUNICIPAL_CATEGORY_LABELS: Record<MunicipalDataCategory, string> = {
  MUNICIPAL_WARD_DIRECTORY: 'Municipal ward directory',
  WARD_BOUNDARIES_GIS: 'Ward boundaries and GIS',
  POPULATION_HOUSEHOLD_STATS: 'Population and household statistics',
  WASTE_GENERATION: 'Waste generation',
  DOOR_TO_DOOR_COLLECTION: 'Door-to-door collection',
  WASTE_TRANSPORTATION: 'Waste transportation',
  PROCESSING_DISPOSAL_FACILITIES: 'Waste processing and disposal facilities',
  SEGREGATION_CONTAMINATION_AUDITS: 'Waste segregation and contamination audits',
  CITIZEN_GRIEVANCES: 'Citizen grievances',
  CITIZEN_PARTICIPATION: 'Citizen participation',
};

export const MUNICIPAL_CATEGORY_DESCRIPTIONS: Record<MunicipalDataCategory, string> = {
  MUNICIPAL_WARD_DIRECTORY: 'Administrative ward roster, sanitary inspector allocations, and local supervisory contacts.',
  WARD_BOUNDARIES_GIS: 'Geographic boundaries, zone polygons, collection beats, and GIS boundary identifiers.',
  POPULATION_HOUSEHOLD_STATS: 'Ward-wise demographic census, estimated households, residential units, and commercial establishments.',
  WASTE_GENERATION: 'Daily and seasonal generation rates for wet biodegradable, dry recyclable, domestic hazardous, and sanitary waste.',
  DOOR_TO_DOOR_COLLECTION: 'Daily collection trips, tipper routes, vehicle GPS adherence, and route coverage percentages.',
  WASTE_TRANSPORTATION: 'Compactor trucks, dumper placers, transfer station schedules, and secondary haulage routes.',
  PROCESSING_DISPOSAL_FACILITIES: 'Material Recovery Facilities (MRFs), centralized/decentralized composting plants, RDF plants, and SLF sites.',
  SEGREGATION_CONTAMINATION_AUDITS: 'Independent physical sampling, weighbridge audit reports, and stream purity/contamination percentages.',
  CITIZEN_GRIEVANCES: 'Complaint logs from Swachhata app, municipal helpline, missed pickups, and commingled dumping reports.',
  CITIZEN_PARTICIPATION: 'Citizen app engagement, voluntary ward opt-ins, home composting adoption, and IEC campaign reach.',
};

export type DataClassification =
  | 'VERIFIED_OFFICIAL'
  | 'HISTORICAL_OFFICIAL'
  | 'CITIZEN_REPORTED'
  | 'AI_OBSERVED'
  | 'ESTIMATED'
  | 'SIMULATED';

export const DATA_CLASSIFICATION_INFO: Record<
  DataClassification,
  { label: string; badgeColor: string; description: string; disclaimer?: string }
> = {
  VERIFIED_OFFICIAL: {
    label: 'Verified Official',
    badgeColor: 'bg-emerald-950/80 text-emerald-300 border-emerald-600/60',
    description: 'Directly sourced from published municipal or district administration portals, signed gazettes, or certified logs.',
  },
  HISTORICAL_OFFICIAL: {
    label: 'Historical Official',
    badgeColor: 'bg-amber-950/80 text-amber-300 border-amber-600/60',
    description: 'Official government document from a prior reporting period (e.g. DEP 2021). Must not be represented as real-time metrics.',
    disclaimer: 'Baseline from prior statutory filings. Does not reflect current live telemetry.',
  },
  CITIZEN_REPORTED: {
    label: 'Citizen Reported',
    badgeColor: 'bg-blue-950/80 text-blue-300 border-blue-600/60',
    description: 'Self-reported actions, grievances, or feedback submitted by residents. Subject to validation.',
  },
  AI_OBSERVED: {
    label: 'AI Observed',
    badgeColor: 'bg-purple-950/80 text-purple-300 border-purple-600/60',
    description: 'Automated machine vision classifications and confidence telemetry. Requires verification for regulatory use.',
  },
  ESTIMATED: {
    label: 'Estimated / Modeled',
    badgeColor: 'bg-orange-950/80 text-orange-300 border-orange-600/60',
    description: 'Derived via statistical extrapolation, per-capita norms (CPHEEO guidelines), or sampling models.',
  },
  SIMULATED: {
    label: 'Simulated (Demo)',
    badgeColor: 'bg-indigo-950/80 text-indigo-300 border-indigo-600/60',
    description: 'Synthetic demonstration sandbox data for system modeling, scenario planning, and capability evaluations.',
    disclaimer: 'Synthetic demonstration data. Not verified ground truth.',
  },
};

export type MunicipalVerificationStatus =
  | 'PENDING_REVIEW'
  | 'VERIFIED'
  | 'REJECTED'
  | 'ARCHIVED';

export interface DatasetImportAudit {
  id: string;
  timestamp: string;
  actorEmail: string;
  action:
    | 'REGISTERED'
    | 'METADATA_UPDATED'
    | 'RECORDS_UPLOADED'
    | 'STATUS_CHANGED'
    | 'ARCHIVED'
    | 'APPROVED'
    | 'REJECTED';
  details: string;
  previousValue?: string;
  newValue?: string;
  recordsCount?: number;
}

export interface RegisteredDataset {
  datasetId: string;
  datasetName: string;
  category: MunicipalDataCategory;
  sourceOrganisation: string;
  sourceDocument: string;
  sourceUrl: string;
  geographicCoverage: string;
  reportingPeriodStart: string; // YYYY-MM-DD
  reportingPeriodEnd: string;   // YYYY-MM-DD
  uploadedAt: string;           // ISO 8601
  measurementUnit: string;
  verificationStatus: MunicipalVerificationStatus;
  dataClassification: DataClassification;
  lastUpdated: string;          // ISO 8601
  notes: string;
  recordsCount: number;
  records?: Record<string, any>[];
  schemaFields?: string[];
  importHistory?: DatasetImportAudit[];
}

export interface ValidationIssue {
  row: number; // 1-indexed (row 1 is header, row 2 is first data line)
  column?: string;
  field?: string;
  value?: any;
  message: string;
  severity: 'fatal' | 'warning';
}

export interface IngestionPreview {
  fileName: string;
  fileSize: number;
  detectedDelimiter: string;
  headers: string[];
  totalRows: number;
  validRowsCount: number;
  previewRows: Record<string, any>[];
  allParsedRows: Record<string, any>[];
  missingValuesCount: number;
  duplicateRecordsCount: number;
  duplicateRowIndexes: number[];
  issues: ValidationIssue[];
  fatalErrorsCount: number;
  warningsCount: number;
  canImport: boolean;
}

export interface CategorySchemaDefinition {
  category: MunicipalDataCategory;
  primaryKeyColumn: string;
  requiredColumns: string[];
  optionalColumns?: string[];
  columnTypes: Record<string, 'string' | 'number' | 'date' | 'percentage'>;
  defaultUnit: string;
  sampleTemplateRows: Record<string, any>[];
}

// ============================================================================
// STAGE 3B MUNICIPAL ADMINISTRATION & WARD MANAGEMENT TYPES
// ============================================================================

export type MunicipalRole =
  | 'PLATFORM_OWNER'
  | 'SUPER_ADMIN'
  | 'MUNICIPAL_ADMIN'
  | 'SANITATION_HEAD'
  | 'ZONAL_SUPERVISOR'
  | 'WARD_RESPONSIBLE_OFFICIAL'
  | 'WARD_OFFICER'
  | 'FIELD_INSPECTOR'
  | 'SANITARY_INSPECTOR'
  | 'FIELD_SUPERVISOR'
  | 'SANITATION_WORKER'
  | 'ESTABLISHMENT_OWNER'
  | 'ESTABLISHMENT_MANAGER'
  | 'ESTABLISHMENT_STAFF'
  | 'ESTABLISHMENT_VIEWER'
  | 'CITIZEN';

export type WorkspaceType =
  | 'CITIZEN'
  | 'SANITATION_WORKER'
  | 'WARD_ADMIN'
  | 'MUNICIPAL_ADMIN'
  | 'ESTABLISHMENT';

export const WORKSPACE_LABELS: Record<WorkspaceType, { label: string; shortLabel: string; description: string }> = {
  CITIZEN: {
    label: 'Citizen Workspace',
    shortLabel: 'Citizen',
    description: 'AI waste segregation, civic issue reporting, tracking, and public transparency.',
  },
  SANITATION_WORKER: {
    label: 'Sanitation Worker Workspace',
    shortLabel: 'Worker',
    description: 'Mobile-first daily collection logs, field observations, and assigned tasks.',
  },
  WARD_ADMIN: {
    label: 'Ward & Field Administration',
    shortLabel: 'Ward Admin',
    description: 'Ward-level monitoring, verification queue, corrective actions, and escalations.',
  },
  MUNICIPAL_ADMIN: {
    label: 'Municipal Administration',
    shortLabel: 'Municipal Admin',
    description: 'Municipality-wide overview, ward comparisons, flexible staffing, and intelligence reports.',
  },
  ESTABLISHMENT: {
    label: 'Business & Establishment Workspace',
    shortLabel: 'Establishment',
    description: 'Commercial, industrial, healthcare, institutional waste profiles, handovers, and compliance.',
  },
};

export const MUNICIPAL_ROLE_LABELS: Record<MunicipalRole, { label: string; badgeColor: string; description: string }> = {
  PLATFORM_OWNER: {
    label: 'Platform Owner',
    badgeColor: 'bg-emerald-950 text-emerald-300 border-emerald-600/70',
    description: 'Authorised platform executive. Configures multi-municipality pilots, authorises administrators, and manages registries.',
  },
  SUPER_ADMIN: {
    label: 'Super Administrator',
    badgeColor: 'bg-emerald-950 text-emerald-300 border-emerald-600/70',
    description: 'Multi-municipality platform administrator. Onboards municipalities and oversees platform governance.',
  },
  MUNICIPAL_ADMIN: {
    label: 'Municipal Administrator',
    badgeColor: 'bg-teal-950 text-teal-300 border-teal-600/70',
    description: 'Municipal Commissioner / authorised ULB administrator. Manages all wards, designations, staff, and reports within their municipality.',
  },
  SANITATION_HEAD: {
    label: 'Sanitation Head',
    badgeColor: 'bg-teal-950 text-teal-300 border-teal-600/70',
    description: 'Health Officer / Sanitation Officer overseeing municipal solid waste operations and escalations.',
  },
  ZONAL_SUPERVISOR: {
    label: 'Zonal Supervisor',
    badgeColor: 'bg-cyan-950 text-cyan-300 border-cyan-600/70',
    description: 'Zonal Officer supervising multiple wards within assigned zones and handling ward-level escalations.',
  },
  WARD_RESPONSIBLE_OFFICIAL: {
    label: 'Ward Responsible Official',
    badgeColor: 'bg-cyan-950 text-cyan-300 border-cyan-600/70',
    description: 'Ward In-charge / designated ward official monitoring assigned wards, verifications, and corrective actions.',
  },
  WARD_OFFICER: {
    label: 'Ward Officer',
    badgeColor: 'bg-cyan-950 text-cyan-300 border-cyan-600/70',
    description: 'Zonal / ward supervisory officer restricted strictly to assigned wards for reviewing issues and monitoring performance.',
  },
  FIELD_INSPECTOR: {
    label: 'Field Inspector',
    badgeColor: 'bg-amber-950 text-amber-300 border-amber-600/70',
    description: 'Sanitary Inspector conducting field verifications, contamination checks, and collection audits across assigned wards.',
  },
  SANITARY_INSPECTOR: {
    label: 'Sanitary Inspector',
    badgeColor: 'bg-amber-950 text-amber-300 border-amber-600/70',
    description: 'Field sanitation officer. Records spot inspections, reports stream contamination, and verifies collection audits.',
  },
  FIELD_SUPERVISOR: {
    label: 'Field Supervisor',
    badgeColor: 'bg-sky-950 text-sky-300 border-sky-600/70',
    description: 'Daroga / Sanitary Supervisor coordinating daily sanitation beats, reviewing worker logs, and executing corrective tasks.',
  },
  SANITATION_WORKER: {
    label: 'Sanitation Worker',
    badgeColor: 'bg-lime-950 text-lime-300 border-lime-600/70',
    description: 'Frontline sanitation worker recording daily collection activities, segregation observations, and completing assigned tasks.',
  },
  ESTABLISHMENT_OWNER: {
    label: 'Establishment Owner',
    badgeColor: 'bg-emerald-950 text-emerald-300 border-emerald-600/70',
    description: 'Business, industrial, or institutional owner/authorized representative managing waste registration and compliance.',
  },
  ESTABLISHMENT_MANAGER: {
    label: 'Establishment Manager',
    badgeColor: 'bg-teal-950 text-teal-300 border-teal-600/70',
    description: 'Facility / operations manager overseeing daily waste segregation, collection handovers, and inspection responses.',
  },
  ESTABLISHMENT_STAFF: {
    label: 'Establishment Staff',
    badgeColor: 'bg-sky-950 text-sky-300 border-sky-600/70',
    description: 'Staff member logging daily waste handovers and operational observations.',
  },
  ESTABLISHMENT_VIEWER: {
    label: 'Establishment Viewer',
    badgeColor: 'bg-slate-800 text-slate-300 border-slate-700',
    description: 'Auditor or viewer with read-only access to establishment waste records.',
  },
  CITIZEN: {
    label: 'Citizen Resident',
    badgeColor: 'bg-slate-800 text-slate-300 border-slate-700',
    description: 'Household resident. Accesses sorting guidance, logs civic complaints, and voluntarily participates in waste segregation.',
  },
};

export type MunicipalPermissionKey =
  | 'MUNICIPAL_PILOT_CREATE_CONFIG'
  | 'MULTI_MUNICIPALITY_MANAGE'
  | 'MUNICIPAL_ADMIN_MANAGE'
  | 'MUNICIPAL_DATASETS_MANAGE'
  | 'PLATFORM_METRICS_VIEW'
  | 'MUNICIPALITY_PROFILE_MANAGE'
  | 'WARD_MASTER_MANAGE'
  | 'WARD_OFFICER_ASSIGN'
  | 'DESIGNATION_MANAGE'
  | 'MUNICIPAL_REPORTS_REVIEW'
  | 'WARD_ASSIGNED_ACCESS_ONLY'
  | 'WARD_ISSUES_REVIEW'
  | 'OPERATIONAL_REPORTS_SUBMIT'
  | 'WARD_PERFORMANCE_MONITOR'
  | 'FIELD_INSPECTION_RECORD'
  | 'FIELD_INSPECTION_REVIEW'
  | 'FIELD_INSPECTION_VERIFY'
  | 'WARD_OPERATIONS_VIEW'
  | 'CONTAMINATION_OBSERVE'
  | 'COLLECTION_AUDIT_RECORD'
  | 'MUNICIPAL_EVIDENCE_SUBMIT'
  | 'HOUSEHOLD_SORTING_ACCESS'
  | 'CIVIC_COMPLAINT_SUBMIT'
  | 'CIVIC_ISSUE_ASSIGN'
  | 'CIVIC_ISSUE_RESOLVE'
  | 'CIVIC_ISSUE_INSPECT'
  | 'MUNICIPAL_INTELLIGENCE_VIEW'
  | 'MUNICIPAL_SIMULATED_SANDBOX_VIEW'
  | 'PUBLIC_TRANSPARENCY_VIEW'
  | 'WASTE_SEGREGATION_PARTICIPATE'
  | 'WORKSPACE_WORKER_ACCESS'
  | 'WORKSPACE_WARD_ADMIN_ACCESS'
  | 'WORKSPACE_MUNICIPAL_ADMIN_ACCESS'
  | 'WORKSPACE_ESTABLISHMENT_ACCESS'
  | 'WORKER_COLLECTION_LOG'
  | 'WORKER_OBSERVATION_SUBMIT'
  | 'WORKER_OBSERVATION_REVIEW'
  | 'CORRECTIVE_ACTION_MANAGE'
  | 'CORRECTIVE_ACTION_EXECUTE'
  | 'ESTABLISHMENT_PROFILE_MANAGE'
  | 'ESTABLISHMENT_HANDOVER_RECORD'
  | 'ESTABLISHMENT_INSPECTION_RECORD'
  | 'ESTABLISHMENT_VERIFY';

export const PERMISSION_DESCRIPTIONS: Record<MunicipalPermissionKey, string> = {
  MUNICIPAL_PILOT_CREATE_CONFIG: 'Create and configure municipal pilot records and geographic boundaries',
  MULTI_MUNICIPALITY_MANAGE: 'Register and oversee multiple municipalities across the platform',
  MUNICIPAL_ADMIN_MANAGE: 'Authorise, appoint, or revoke Municipal Administrators',
  MUNICIPAL_DATASETS_MANAGE: 'Register, import, and certify municipal datasets and statutory baselines',
  PLATFORM_METRICS_VIEW: 'View cross-municipal platform telemetry, funnels, and system operations',
  MUNICIPALITY_PROFILE_MANAGE: 'Edit municipal demographic baseline, boundary info, and official contacts',
  WARD_MASTER_MANAGE: 'Update ward roster, verify administrative identifiers, and log delimitation status',
  WARD_OFFICER_ASSIGN: 'Assign or transfer officials, supervisors, and sanitation workers across zones, wards, and routes',
  DESIGNATION_MANAGE: 'Configure municipality-specific administrative designations and escalation hierarchies',
  MUNICIPAL_REPORTS_REVIEW: 'Inspect aggregated compliance dashboards, MRF throughputs, and weighbridge reports',
  WARD_ASSIGNED_ACCESS_ONLY: 'Scope access strictly to wards and zones assigned to the staff profile',
  WARD_ISSUES_REVIEW: 'Review citizen complaints, missed pickups, and sanitation grievances in assigned wards',
  OPERATIONAL_REPORTS_SUBMIT: 'Submit daily zonal operational progress and vehicle tracking reports',
  WARD_PERFORMANCE_MONITOR: 'Monitor segregation adoption and compliance metrics for assigned ward beat',
  FIELD_INSPECTION_RECORD: 'Log field inspections, spot observations, and commercial establishment audits',
  FIELD_INSPECTION_REVIEW: 'Review and adjudicate field inspections and operational gap reports',
  FIELD_INSPECTION_VERIFY: 'Certify and grant official verification status to field inspection evidence',
  WARD_OPERATIONS_VIEW: 'View ward operational telemetry and field inspection dashboards',
  CONTAMINATION_OBSERVE: 'Record stream contamination observations (e.g. hazardous mixed in wet waste)',
  COLLECTION_AUDIT_RECORD: 'Perform door-to-door collection verification and vehicle route audits',
  MUNICIPAL_EVIDENCE_SUBMIT: 'Submit photo evidence and weighbridge chits for municipal review',
  HOUSEHOLD_SORTING_ACCESS: 'Use camera scan, voice assistant, and visual guide for household sorting',
  CIVIC_COMPLAINT_SUBMIT: 'Submit complaints for missed pickups, dumping spots, or overflowing bins',
  CIVIC_ISSUE_ASSIGN: 'Assign or reassign civic waste issues to responsible ward or zonal personnel',
  CIVIC_ISSUE_RESOLVE: 'Record operational action and resolve civic waste issues',
  CIVIC_ISSUE_INSPECT: 'Link or record field inspection for a reported civic waste issue',
  MUNICIPAL_INTELLIGENCE_VIEW: 'View role- and jurisdiction-scoped Municipal Waste Intelligence Dashboard and decision support',
  MUNICIPAL_SIMULATED_SANDBOX_VIEW: 'Inspect explicitly labelled simulated ward sandbox datasets for pilot capability evaluation',
  PUBLIC_TRANSPARENCY_VIEW: 'View privacy-protected aggregated public waste transparency information',
  WASTE_SEGREGATION_PARTICIPATE: 'Pledge and voluntarily participate in 3-way household source segregation',
  WORKSPACE_WORKER_ACCESS: 'Access the mobile-first Sanitation Worker workspace',
  WORKSPACE_WARD_ADMIN_ACCESS: 'Access the Ward and Field Administration workspace',
  WORKSPACE_MUNICIPAL_ADMIN_ACCESS: 'Access the Municipality-Wide Administration workspace',
  WORKER_COLLECTION_LOG: 'Record daily door-to-door waste collection activity and route status',
  WORKER_OBSERVATION_SUBMIT: 'Submit sanitation-worker field observations with timestamps and optional evidence',
  WORKER_OBSERVATION_REVIEW: 'Verify, reject, or act upon sanitation-worker field observations',
  CORRECTIVE_ACTION_MANAGE: 'Assign, monitor, verify, and escalate corrective actions with deadlines',
  CORRECTIVE_ACTION_EXECUTE: 'Update progress and upload completion evidence for assigned corrective actions',
  WORKSPACE_ESTABLISHMENT_ACCESS: 'Access the Business & Commercial Establishment workspace',
  ESTABLISHMENT_PROFILE_MANAGE: 'Create, update, and manage establishment profiles and waste streams',
  ESTABLISHMENT_HANDOVER_RECORD: 'Log daily segregated waste handovers and waste manifests',
  ESTABLISHMENT_INSPECTION_RECORD: 'Perform commercial spot checks and compliance inspections',
  ESTABLISHMENT_VERIFY: 'Review, verify, and approve commercial and institutional establishment registrations',
};

const FULL_PLATFORM_PERMISSIONS: MunicipalPermissionKey[] = [
  'MUNICIPAL_PILOT_CREATE_CONFIG',
  'MULTI_MUNICIPALITY_MANAGE',
  'MUNICIPAL_ADMIN_MANAGE',
  'MUNICIPAL_DATASETS_MANAGE',
  'PLATFORM_METRICS_VIEW',
  'MUNICIPALITY_PROFILE_MANAGE',
  'WARD_MASTER_MANAGE',
  'WARD_OFFICER_ASSIGN',
  'DESIGNATION_MANAGE',
  'MUNICIPAL_REPORTS_REVIEW',
  'WARD_ISSUES_REVIEW',
  'WARD_PERFORMANCE_MONITOR',
  'WARD_OPERATIONS_VIEW',
  'FIELD_INSPECTION_RECORD',
  'FIELD_INSPECTION_REVIEW',
  'FIELD_INSPECTION_VERIFY',
  'CIVIC_ISSUE_ASSIGN',
  'CIVIC_ISSUE_RESOLVE',
  'CIVIC_ISSUE_INSPECT',
  'MUNICIPAL_INTELLIGENCE_VIEW',
  'MUNICIPAL_SIMULATED_SANDBOX_VIEW',
  'PUBLIC_TRANSPARENCY_VIEW',
  'HOUSEHOLD_SORTING_ACCESS',
  'WORKSPACE_WORKER_ACCESS',
  'WORKSPACE_WARD_ADMIN_ACCESS',
  'WORKSPACE_MUNICIPAL_ADMIN_ACCESS',
  'WORKSPACE_ESTABLISHMENT_ACCESS',
  'WORKER_COLLECTION_LOG',
  'WORKER_OBSERVATION_SUBMIT',
  'WORKER_OBSERVATION_REVIEW',
  'CORRECTIVE_ACTION_MANAGE',
  'CORRECTIVE_ACTION_EXECUTE',
  'ESTABLISHMENT_PROFILE_MANAGE',
  'ESTABLISHMENT_HANDOVER_RECORD',
  'ESTABLISHMENT_INSPECTION_RECORD',
  'ESTABLISHMENT_VERIFY',
];

const MUNICIPAL_ADMIN_PERMISSIONS: MunicipalPermissionKey[] = [
  'MUNICIPALITY_PROFILE_MANAGE',
  'WARD_MASTER_MANAGE',
  'WARD_OFFICER_ASSIGN',
  'DESIGNATION_MANAGE',
  'MUNICIPAL_REPORTS_REVIEW',
  'MUNICIPAL_DATASETS_MANAGE',
  'WARD_ISSUES_REVIEW',
  'WARD_PERFORMANCE_MONITOR',
  'WARD_OPERATIONS_VIEW',
  'FIELD_INSPECTION_RECORD',
  'FIELD_INSPECTION_REVIEW',
  'FIELD_INSPECTION_VERIFY',
  'CIVIC_ISSUE_ASSIGN',
  'CIVIC_ISSUE_RESOLVE',
  'CIVIC_ISSUE_INSPECT',
  'MUNICIPAL_INTELLIGENCE_VIEW',
  'MUNICIPAL_SIMULATED_SANDBOX_VIEW',
  'PUBLIC_TRANSPARENCY_VIEW',
  'HOUSEHOLD_SORTING_ACCESS',
  'WORKSPACE_WARD_ADMIN_ACCESS',
  'WORKSPACE_MUNICIPAL_ADMIN_ACCESS',
  'WORKSPACE_ESTABLISHMENT_ACCESS',
  'WORKER_OBSERVATION_REVIEW',
  'CORRECTIVE_ACTION_MANAGE',
  'CORRECTIVE_ACTION_EXECUTE',
  'ESTABLISHMENT_PROFILE_MANAGE',
  'ESTABLISHMENT_INSPECTION_RECORD',
  'ESTABLISHMENT_VERIFY',
];

const WARD_SUPERVISORY_PERMISSIONS: MunicipalPermissionKey[] = [
  'WARD_ASSIGNED_ACCESS_ONLY',
  'WARD_ISSUES_REVIEW',
  'OPERATIONAL_REPORTS_SUBMIT',
  'WARD_PERFORMANCE_MONITOR',
  'WARD_OPERATIONS_VIEW',
  'FIELD_INSPECTION_RECORD',
  'FIELD_INSPECTION_REVIEW',
  'CIVIC_ISSUE_ASSIGN',
  'CIVIC_ISSUE_RESOLVE',
  'CIVIC_ISSUE_INSPECT',
  'MUNICIPAL_INTELLIGENCE_VIEW',
  'MUNICIPAL_SIMULATED_SANDBOX_VIEW',
  'PUBLIC_TRANSPARENCY_VIEW',
  'HOUSEHOLD_SORTING_ACCESS',
  'WORKSPACE_WARD_ADMIN_ACCESS',
  'WORKSPACE_ESTABLISHMENT_ACCESS',
  'WORKER_OBSERVATION_REVIEW',
  'CORRECTIVE_ACTION_MANAGE',
  'CORRECTIVE_ACTION_EXECUTE',
  'ESTABLISHMENT_INSPECTION_RECORD',
  'ESTABLISHMENT_VERIFY',
];

const FIELD_INSPECTOR_PERMISSIONS: MunicipalPermissionKey[] = [
  'WARD_ASSIGNED_ACCESS_ONLY',
  'WARD_OPERATIONS_VIEW',
  'FIELD_INSPECTION_RECORD',
  'WARD_ISSUES_REVIEW',
  'CIVIC_ISSUE_INSPECT',
  'MUNICIPAL_INTELLIGENCE_VIEW',
  'MUNICIPAL_SIMULATED_SANDBOX_VIEW',
  'PUBLIC_TRANSPARENCY_VIEW',
  'CONTAMINATION_OBSERVE',
  'COLLECTION_AUDIT_RECORD',
  'MUNICIPAL_EVIDENCE_SUBMIT',
  'HOUSEHOLD_SORTING_ACCESS',
  'WORKSPACE_WARD_ADMIN_ACCESS',
  'WORKSPACE_ESTABLISHMENT_ACCESS',
  'WORKER_OBSERVATION_REVIEW',
  'CORRECTIVE_ACTION_MANAGE',
  'CORRECTIVE_ACTION_EXECUTE',
  'ESTABLISHMENT_INSPECTION_RECORD',
];

/**
 * Authoritative Central Role-Permission Matrix.
 * Enforced on both server-side API endpoints and client service layers.
 */
export const ROLE_PERMISSIONS: Record<MunicipalRole, Set<MunicipalPermissionKey>> = {
  PLATFORM_OWNER: new Set<MunicipalPermissionKey>(FULL_PLATFORM_PERMISSIONS),
  SUPER_ADMIN: new Set<MunicipalPermissionKey>(FULL_PLATFORM_PERMISSIONS),
  MUNICIPAL_ADMIN: new Set<MunicipalPermissionKey>(MUNICIPAL_ADMIN_PERMISSIONS),
  SANITATION_HEAD: new Set<MunicipalPermissionKey>([
    ...MUNICIPAL_ADMIN_PERMISSIONS.filter((p) => p !== 'MUNICIPALITY_PROFILE_MANAGE'),
  ]),
  ZONAL_SUPERVISOR: new Set<MunicipalPermissionKey>([
    ...WARD_SUPERVISORY_PERMISSIONS,
    'FIELD_INSPECTION_VERIFY',
  ]),
  WARD_RESPONSIBLE_OFFICIAL: new Set<MunicipalPermissionKey>(WARD_SUPERVISORY_PERMISSIONS),
  WARD_OFFICER: new Set<MunicipalPermissionKey>([
    'WARD_ASSIGNED_ACCESS_ONLY',
    'WARD_ISSUES_REVIEW',
    'OPERATIONAL_REPORTS_SUBMIT',
    'WARD_PERFORMANCE_MONITOR',
    'WARD_OPERATIONS_VIEW',
    'FIELD_INSPECTION_REVIEW',
    'CIVIC_ISSUE_RESOLVE',
    'CIVIC_ISSUE_INSPECT',
    'MUNICIPAL_INTELLIGENCE_VIEW',
    'MUNICIPAL_SIMULATED_SANDBOX_VIEW',
    'PUBLIC_TRANSPARENCY_VIEW',
    'HOUSEHOLD_SORTING_ACCESS',
    'WORKSPACE_WARD_ADMIN_ACCESS',
    'WORKSPACE_ESTABLISHMENT_ACCESS',
    'WORKER_OBSERVATION_REVIEW',
    'CORRECTIVE_ACTION_MANAGE',
    'CORRECTIVE_ACTION_EXECUTE',
    'ESTABLISHMENT_INSPECTION_RECORD',
    'ESTABLISHMENT_VERIFY',
  ]),
  FIELD_INSPECTOR: new Set<MunicipalPermissionKey>(FIELD_INSPECTOR_PERMISSIONS),
  SANITARY_INSPECTOR: new Set<MunicipalPermissionKey>(FIELD_INSPECTOR_PERMISSIONS),
  FIELD_SUPERVISOR: new Set<MunicipalPermissionKey>([
    'WARD_ASSIGNED_ACCESS_ONLY',
    'WARD_OPERATIONS_VIEW',
    'FIELD_INSPECTION_RECORD',
    'WARD_ISSUES_REVIEW',
    'CIVIC_ISSUE_INSPECT',
    'PUBLIC_TRANSPARENCY_VIEW',
    'HOUSEHOLD_SORTING_ACCESS',
    'WORKSPACE_WORKER_ACCESS',
    'WORKSPACE_WARD_ADMIN_ACCESS',
    'WORKER_COLLECTION_LOG',
    'WORKER_OBSERVATION_SUBMIT',
    'WORKER_OBSERVATION_REVIEW',
    'CORRECTIVE_ACTION_MANAGE',
    'CORRECTIVE_ACTION_EXECUTE',
    'ESTABLISHMENT_INSPECTION_RECORD',
  ]),
  SANITATION_WORKER: new Set<MunicipalPermissionKey>([
    'WARD_ASSIGNED_ACCESS_ONLY',
    'PUBLIC_TRANSPARENCY_VIEW',
    'HOUSEHOLD_SORTING_ACCESS',
    'CIVIC_COMPLAINT_SUBMIT',
    'WORKSPACE_WORKER_ACCESS',
    'WORKER_COLLECTION_LOG',
    'WORKER_OBSERVATION_SUBMIT',
    'CORRECTIVE_ACTION_EXECUTE',
  ]),
  ESTABLISHMENT_OWNER: new Set<MunicipalPermissionKey>([
    'HOUSEHOLD_SORTING_ACCESS',
    'CIVIC_COMPLAINT_SUBMIT',
    'PUBLIC_TRANSPARENCY_VIEW',
    'WORKSPACE_ESTABLISHMENT_ACCESS',
    'ESTABLISHMENT_PROFILE_MANAGE',
    'ESTABLISHMENT_HANDOVER_RECORD',
  ]),
  ESTABLISHMENT_MANAGER: new Set<MunicipalPermissionKey>([
    'HOUSEHOLD_SORTING_ACCESS',
    'CIVIC_COMPLAINT_SUBMIT',
    'PUBLIC_TRANSPARENCY_VIEW',
    'WORKSPACE_ESTABLISHMENT_ACCESS',
    'ESTABLISHMENT_PROFILE_MANAGE',
    'ESTABLISHMENT_HANDOVER_RECORD',
  ]),
  ESTABLISHMENT_STAFF: new Set<MunicipalPermissionKey>([
    'HOUSEHOLD_SORTING_ACCESS',
    'CIVIC_COMPLAINT_SUBMIT',
    'PUBLIC_TRANSPARENCY_VIEW',
    'WORKSPACE_ESTABLISHMENT_ACCESS',
    'ESTABLISHMENT_HANDOVER_RECORD',
  ]),
  ESTABLISHMENT_VIEWER: new Set<MunicipalPermissionKey>([
    'PUBLIC_TRANSPARENCY_VIEW',
    'WORKSPACE_ESTABLISHMENT_ACCESS',
  ]),
  CITIZEN: new Set<MunicipalPermissionKey>([
    'HOUSEHOLD_SORTING_ACCESS',
    'CIVIC_COMPLAINT_SUBMIT',
    'PUBLIC_TRANSPARENCY_VIEW',
    'WASTE_SEGREGATION_PARTICIPATE',
  ]),
};

export function hasMunicipalPermission(role: MunicipalRole, permission: MunicipalPermissionKey): boolean {
  const permSet = ROLE_PERMISSIONS[role];
  return permSet ? permSet.has(permission) : false;
}

export function getAllowedWorkspacesForRole(role: MunicipalRole): WorkspaceType[] {
  const orderedWorkspaces: WorkspaceType[] = [
    'CITIZEN',
    'ESTABLISHMENT',
    'SANITATION_WORKER',
    'WARD_ADMIN',
    'MUNICIPAL_ADMIN',
  ];
  return orderedWorkspaces.filter((ws) => {
    if (ws === 'CITIZEN') return true;
    if (ws === 'ESTABLISHMENT') return hasMunicipalPermission(role, 'WORKSPACE_ESTABLISHMENT_ACCESS');
    if (ws === 'SANITATION_WORKER') return hasMunicipalPermission(role, 'WORKSPACE_WORKER_ACCESS');
    if (ws === 'WARD_ADMIN') return hasMunicipalPermission(role, 'WORKSPACE_WARD_ADMIN_ACCESS');
    if (ws === 'MUNICIPAL_ADMIN') return hasMunicipalPermission(role, 'WORKSPACE_MUNICIPAL_ADMIN_ACCESS');
    return false;
  });
}

export function getDefaultWorkspace(allowedWorkspaces: readonly WorkspaceType[]): WorkspaceType {
  const priority: WorkspaceType[] = [
    'MUNICIPAL_ADMIN',
    'WARD_ADMIN',
    'SANITATION_WORKER',
    'ESTABLISHMENT',
  ];
  return priority.find((workspace) => allowedWorkspaces.includes(workspace)) ?? 'CITIZEN';
}

export function isMunicipalityWideRole(role: MunicipalRole): boolean {
  return (
    role === 'PLATFORM_OWNER' ||
    role === 'SUPER_ADMIN' ||
    role === 'MUNICIPAL_ADMIN' ||
    role === 'SANITATION_HEAD'
  );
}

export function isPlatformWideRole(role: MunicipalRole): boolean {
  return role === 'PLATFORM_OWNER' || role === 'SUPER_ADMIN';
}

export function canAccessWard(
  user: { role: MunicipalRole; assignedWardNumbers?: number[]; municipalityId?: string },
  wardNumber: number,
  targetMunicipalityId?: string
): boolean {
  if (isPlatformWideRole(user.role)) {
    return true;
  }
  if (targetMunicipalityId && user.municipalityId && user.municipalityId !== targetMunicipalityId) {
    return false;
  }
  if (user.role === 'MUNICIPAL_ADMIN' || user.role === 'SANITATION_HEAD') {
    return true; // Full authorised municipality jurisdiction
  }
  if (user.role !== 'CITIZEN') {
    return Array.isArray(user.assignedWardNumbers) && user.assignedWardNumbers.includes(wardNumber);
  }
  return false;
}

// ============================================================================
// MUNICIPALITY PROFILE, ZONES, COLLECTION AREAS & FLEXIBLE DESIGNATIONS
// ============================================================================

export interface MunicipalityProfileAudit {
  id: string;
  timestamp: string;
  actorEmail: string;
  actorRole: MunicipalRole;
  changeSummary: string;
  reason: string;
  previousValues?: Record<string, any>;
  newValues?: Record<string, any>;
}

export interface MunicipalityProfile {
  municipalityId: string;
  municipalityName: string;
  state: string;
  district: string;
  localBodyType: string;
  officialWebsites: string[];
  administrativeStatus: 'ACTIVE_PILOT' | 'PROVISIONAL' | 'INACTIVE';
  registeredWardCount: number;
  administrativeZonesCount: number;
  areaSqKm: number;
  baselinePopulation: number;
  baselineHouseholds: number;
  headquartersAddress: string;
  nodalOfficerContact?: {
    name: string;
    designation: string;
    email: string;
    phone: string;
  };
  profileUpdateHistory: MunicipalityProfileAudit[];
}

export interface MunicipalZone {
  zoneId: string;
  municipalityId: string;
  zoneNumber: number;
  zoneName: string;
  wardNumbers: number[];
  supervisorUserIds: string[];
  status: 'ACTIVE' | 'INACTIVE';
  createdAt: string;
  updatedAt: string;
}

export interface CollectionArea {
  collectionAreaId: string;
  municipalityId: string;
  wardNumber: number;
  zoneNumber: number;
  areaName: string;
  routeCode: string;
  areaType: 'RESIDENTIAL' | 'MARKET_COMMERCIAL' | 'MIXED' | 'INSTITUTIONAL';
  estimatedCollectionPoints?: number;
  assignedWorkerIds: string[];
  supervisorUserId?: string;
  status: 'ACTIVE' | 'INACTIVE';
  createdAt: string;
}

export interface MunicipalDesignation {
  designationId: string;
  municipalityId: string;
  title: string; // e.g., "Daroga / Sanitary Supervisor", "Zonal Officer", "Ward In-charge"
  functionalRole: MunicipalRole;
  additionalFunctionalRoles?: MunicipalRole[];
  escalationTier: number; // 1 = Ward/Field, 2 = Zonal, 3 = Sanitation Head, 4 = Municipal Admin
  description: string;
  isDefault: boolean;
  createdAt: string;
}

export interface EscalationContact {
  userId: string;
  displayName: string;
  email: string;
  designationTitle: string;
  functionalRole: MunicipalRole;
  escalationTier: number;
}

export interface WardEscalationPathway {
  municipalityId: string;
  wardNumber: number;
  wardName: string;
  zoneNumber: number;
  hasDedicatedWardOfficial: boolean;
  primaryResponsible: EscalationContact | null;
  routingMode: 'WARD_OFFICIAL' | 'ZONAL_ESCALATION' | 'MUNICIPAL_ESCALATION';
  routingExplanation: string;
  escalationChain: EscalationContact[];
}

// ============================================================================
// WARD MASTER MANAGEMENT TYPES
// ============================================================================

export type WardStatus = 'ACTIVE' | 'DELIMITATION_PENDING' | 'MERGED' | 'INACTIVE';
export type WardVerificationStatus = 'VERIFIED' | 'PROVISIONAL' | 'CORRECTION_REQUIRED';

export interface WardMasterRecord {
  wardNumber: number;
  officialWardName: string;
  administrativeIdentifier: string | null; // e.g. "DMC-ADM-W01" (set upon official verification)
  municipalityId: string;
  zoneNumber: number;
  wardStatus: WardStatus;
  sourceDatasetId: string;
  sourceReference: string;
  verificationStatus: WardVerificationStatus;
  lastUpdatedDate: string; // ISO timestamp
  assignedOfficerIds: string[];
  assignedSanitaryInspectorIds: string[];
  assignedOfficialIds?: string[]; // Flexible officials across any designation/role
  assignedWorkerIds?: string[]; // Assigned sanitation workers
  notes: string;
  populationEstimate?: number;
  totalHouseholds?: number;
  commercialEstablishments?: number;
}

// ============================================================================
// USER PROFILE & FLEXIBLE WARD / WORKER ASSIGNMENT TYPES
// ============================================================================

export interface MunicipalUserProfile {
  userId: string;
  email: string;
  displayName: string;
  phone?: string;
  role: MunicipalRole;
  additionalRoles?: MunicipalRole[]; // Supports officials holding >1 functional responsibility
  designationId?: string;
  designationTitle?: string; // Municipality-configured title (e.g. "Daroga", "Health Officer", "Zonal Officer")
  municipalityId: string;
  assignedWardNumbers: number[];
  assignedZoneNumbers: number[];
  assignedCollectionAreaIds?: string[];
  supervisorUserId?: string;
  responsibilities?: string[]; // Configurable worker / staff duties
  status: 'ACTIVE' | 'SUSPENDED' | 'PROVISIONAL';
  isSimulated: boolean; // Flag marking simulated/demo accounts pending gov SSO integration
  createdAt: string;
  lastActive?: string;
}

export type AssignableStaffRole =
  | 'MUNICIPAL_ADMIN'
  | 'SANITATION_HEAD'
  | 'ZONAL_SUPERVISOR'
  | 'WARD_RESPONSIBLE_OFFICIAL'
  | 'WARD_OFFICER'
  | 'FIELD_INSPECTOR'
  | 'SANITARY_INSPECTOR'
  | 'FIELD_SUPERVISOR'
  | 'SANITATION_WORKER';

export interface WardAssignmentRecord {
  assignmentId: string;
  municipalityId?: string;
  userId: string;
  userName: string;
  userEmail: string;
  role: AssignableStaffRole;
  designationTitle?: string;
  assignedWards: number[];
  assignedZones: number[];
  assignedCollectionAreaIds?: string[];
  effectiveFrom: string; // YYYY-MM-DD
  effectiveTo?: string;   // YYYY-MM-DD
  status: 'ACTIVE' | 'TRANSFERRED' | 'REVOKED';
  assignedBy: string;     // Actor email
  assignedAt: string;     // ISO timestamp
  reason: string;
  revokedAt?: string;
  revokedBy?: string;
}

export interface WorkerAssignmentRecord {
  workerAssignmentId: string;
  municipalityId: string;
  workerUserId: string;
  workerName: string;
  workerEmail: string;
  wardNumbers: number[];
  collectionAreaIds: string[];
  supervisorUserId: string;
  supervisorName: string;
  responsibilities: string[]; // e.g., ["Door-to-door segregated collection", "Community bin monitoring"]
  shiftWindow?: string; // e.g., "06:30 - 13:30"
  effectiveFrom: string;
  effectiveTo?: string;
  status: 'ACTIVE' | 'TRANSFERRED' | 'REVOKED';
  assignedBy: string;
  assignedAt: string;
  reason: string;
}

// ============================================================================
// ADMINISTRATIVE AUDIT LOG TYPES
// ============================================================================

export type MunicipalAuditAction =
  | 'MUNICIPALITY_CREATED'
  | 'MUNICIPALITY_PROFILE_UPDATED'
  | 'ZONE_CREATED'
  | 'COLLECTION_AREA_CREATED'
  | 'DESIGNATION_CREATED'
  | 'WARD_CREATED'
  | 'WARD_UPDATED'
  | 'WARD_STATUS_CHANGED'
  | 'STAFF_REGISTERED'
  | 'OFFICER_ASSIGNED'
  | 'WORKER_ASSIGNED'
  | 'ASSIGNMENT_UPDATED'
  | 'ASSIGNMENT_REVOKED'
  | 'STAFF_ROLE_MODIFIED';

export interface MunicipalAdminAuditEntry {
  id: string;
  municipalityId?: string;
  timestamp: string; // ISO 8601
  actorEmail: string;
  actorRole: MunicipalRole;
  actionType: MunicipalAuditAction;
  targetType: 'MUNICIPALITY' | 'ZONE' | 'COLLECTION_AREA' | 'DESIGNATION' | 'WARD' | 'ASSIGNMENT' | 'USER_ROLE';
  targetId: string;
  previousValues?: Record<string, any>;
  newValues?: Record<string, any>;
  reason: string;
  notes?: string;
}

// Re-export Ward Operations & Field Inspection types
export * from './operations';

// Re-export Civic Waste Issues & Grievance types
export * from './issues';

// Re-export Stage 3E Municipal Intelligence & Public Transparency types
export * from './intelligence';

// Note: Workspace & Corrective Action types are imported directly from './workspaces'
// to avoid colliding with Stage 3E's WardPerformanceRow.
