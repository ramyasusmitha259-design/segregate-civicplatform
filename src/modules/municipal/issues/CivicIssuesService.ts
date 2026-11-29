/**
 * Stage 3D: Dewas Civic Waste Issue Service.
 * Implements civic waste issue reporting, lifecycle workflows, ward scoping,
 * Stage 3C field inspection integration, and citizen transparent tracking.
 *
 * Scope: Dewas Municipal Corporation, Madhya Pradesh, India (45 Wards).
 * Regulatory Baseline: Solid Waste Management Rules, 2026 (SWM 2026).
 */

import {
  MunicipalIssueReport,
  CivicIssueCategory,
  CivicIssueStatus,
  CivicIssuePriority,
  ReportingEntityType,
  CitizenFeedbackStatus,
  PublicIssueTrackingView,
  MunicipalIssueAssignment,
  MunicipalIssuePublicUpdate,
  MunicipalIssueStatusHistory,
  MunicipalIssueAuditEntry,
  MunicipalIssueInspectionLink,
  CIVIC_ISSUE_CATEGORY_INFO,
  CIVIC_ISSUE_STATUS_INFO,
  ALLOWED_EVIDENCE_MIME_TYPES,
  MAX_EVIDENCE_FILE_BYTES,
  isValidIssueStatusTransition,
} from '../../../core/types/issues';
import {
  DataClassification,
  hasMunicipalPermission,
  isMunicipalityWideRole,
  isPlatformWideRole,
} from '../../../core/types/municipal';
import {
  OperationalWasteCategory,
  FieldInspectionRecord,
  FieldInspectionCategory,
  FieldCollectionStatus,
  FieldSegregationStatus,
  InspectionSeverity,
} from '../../../core/types/operations';
import {
  municipalAdministration,
  DEFAULT_PILOT_MUNICIPALITY_ID,
} from '../../../core/services/MunicipalAdministrationService';
import { wardOperations } from '../operations/WardOperationsService';
import { INITIAL_CIVIC_ISSUES } from './dewasIssuesSeed';
import { getMunicipalPersistenceAdapter } from '../../../core/services/MunicipalPersistenceAdapter';

/**
 * Generates cryptographically strong random hex bytes using Web Crypto API
 * (supported uniformly in modern browsers and Node.js without Node-only imports).
 */
function generateSecureRandomHex(byteLength: number): string {
  const bytes = new Uint8Array(byteLength);
  if (typeof globalThis !== 'undefined' && globalThis.crypto && typeof globalThis.crypto.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < byteLength; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Constant-time string equality check to prevent timing-based token enumeration.
 */
function constantTimeEqual(a: string, b: string): boolean {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const maxLen = Math.max(a.length, b.length);
  let mismatch = a.length ^ b.length;
  for (let i = 0; i < maxLen; i++) {
    const codeA = i < a.length ? a.charCodeAt(i) : 0;
    const codeB = i < b.length ? b.charCodeAt(i) : 0;
    mismatch |= codeA ^ codeB;
  }
  return mismatch === 0;
}

export interface SubmitIssueInput {
  municipalityId?: string;
  category: CivicIssueCategory;
  title: string;
  description: string;
  wasteCategory: OperationalWasteCategory;
  wardNumber: number | null; // null if unassigned / unknown
  locality?: string;
  reportingEntityType: ReportingEntityType;
  affectedEstablishmentName?: string;
  observedAt?: string;
  contactInfo?: {
    name?: string;
    phone?: string;
    email?: string;
    followUpRequested: boolean;
    preferredMethod?: 'EMAIL' | 'PHONE' | 'NONE';
  };
  supportingEvidence?: {
    evidenceType: 'PHOTOGRAPHIC_EVIDENCE' | 'DOCUMENTED_OBSERVATION' | 'COMMUNITY_REPORT';
    fileUrlOrBase64?: string;
    mimeType?: string;
    fileSizeBytes?: number;
    caption?: string;
  };
  citizenRemarks?: string;
  isSimulatedDemo?: boolean;
}

export interface CivicIssueFilters {
  municipalityId?: string;
  wardNumber?: number | 'ALL' | 'UNASSIGNED';
  category?: CivicIssueCategory | 'ALL';
  status?: CivicIssueStatus | 'ALL';
  priority?: CivicIssuePriority | 'ALL';
  reportingEntityType?: ReportingEntityType | 'ALL';
  dataClassification?: DataClassification | 'ALL';
  searchQuery?: string;
  startDate?: string;
  endDate?: string;
}

export interface CivicIssueMetrics {
  totalIssues: number;
  citizenReportedCount: number;
  simulatedCount: number;
  submittedCount: number;
  receivedCount: number;
  underReviewCount: number;
  assignedCount: number;
  actionInitiatedCount: number;
  resolvedCount: number;
  reopenedCount: number;
  rejectedCount: number;
  duplicateCount: number;
  highPriorityCount: number;
  unassignedWardCount: number;
  averageResolutionHours: number | null;
  resolutionSampleSize: number;
  byCategory: Record<string, number>;
  byWard: Record<string, number>;
  byReportingEntity: Record<string, number>;
}

export class CivicIssuesService {
  private issues: Map<string, MunicipalIssueReport> = new Map();
  private initialized: boolean = false;

  constructor() {
    this.initialize();
  }

  public initialize(): void {
    if (this.initialized) return;

    const adapter = getMunicipalPersistenceAdapter();
    if (adapter) {
      try {
        const parsed = adapter.read<MunicipalIssueReport[]>('civicIssues');
        if (Array.isArray(parsed) && parsed.length > 0) {
          this.issues.clear();
          parsed.forEach((iss: MunicipalIssueReport) => this.issues.set(iss.issueId, iss));
          this.initialized = true;
          return;
        }
      } catch (e) {
        console.warn('Failed to load civic issues from persistence adapter, initializing seed:', e);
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
    this.issues.clear();
    INITIAL_CIVIC_ISSUES.forEach((iss) => {
      this.issues.set(iss.issueId, {
        ...iss,
        assignmentHistory: [...iss.assignmentHistory],
        internalReviewRemarks: [...iss.internalReviewRemarks],
        publicUpdates: [...iss.publicUpdates],
        statusHistory: [...iss.statusHistory],
        auditHistory: [...iss.auditHistory],
      });
    });
    this.persist();
  }

  private persist(): void {
    const adapter = getMunicipalPersistenceAdapter();
    if (!adapter) return;
    try {
      const list = Array.from(this.issues.values());
      adapter.write('civicIssues', list);
    } catch (e) {
      console.error('Failed to persist civic issues to server persistence adapter:', e);
    }
  }

  /**
   * Synchronizes linked Stage 3C inspection metadata with the live WardOperationsService state
   * so subsequent review/verification updates are reflected immediately without stale snapshots.
   */
  private hydrateLinkedInspection(issue: MunicipalIssueReport): MunicipalIssueReport {
    if (!issue.linkedInspection) {
      return issue;
    }
    const liveSnap = wardOperations.getLinkedInspectionLiveStatus(issue.linkedInspection.inspectionId);
    if (!liveSnap) {
      return issue;
    }
    issue.linkedInspection = {
      ...issue.linkedInspection,
      inspectionCategory: liveSnap.category,
      reviewStatus: liveSnap.reviewStatus,
      severity: liveSnap.severity,
      dataClassification: liveSnap.dataClassification,
      isSimulated: liveSnap.isSimulated,
    };
    return issue;
  }

  private generateIssueId(municipalityId: string = DEFAULT_PILOT_MUNICIPALITY_ID): string {
    const d = new Date();
    const ymd = `${d.getFullYear()}${(d.getMonth() + 1).toString().padStart(2, '0')}${d.getDate().toString().padStart(2, '0')}`;
    const rand = generateSecureRandomHex(3).toUpperCase();
    const code =
      municipalityId === DEFAULT_PILOT_MUNICIPALITY_ID
        ? 'DMC'
        : municipalityId
            .replace(/[^a-zA-Z0-9]/g, '')
            .slice(0, 4)
            .toUpperCase() || 'ULB';
    return `ISSUE-${code}-${ymd}-${rand}`;
  }

  private generateTrackingToken(): string {
    // 128-bit cryptographically random token to protect issue-reference access against enumeration
    return `trk-${generateSecureRandomHex(16)}`;
  }

  /**
   * Validates uploaded supporting evidence against permitted MIME types,
   * safe data URI prefixes, and maximum file size ceilings (2 MB).
   */
  private validateSupportingEvidence(evidence: SubmitIssueInput['supportingEvidence']): void {
    if (!evidence) return;

    if (evidence.fileUrlOrBase64) {
      const payload = evidence.fileUrlOrBase64.trim();

      // Strictly forbid executable/script/external schemes in evidence payloads
      const dataUriMatch = payload.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/);
      if (!dataUriMatch) {
        throw new Error(
          'Invalid evidence file format. Only JPEG, PNG, or WEBP image uploads (data URI) are permitted.'
        );
      }

      const detectedMime = dataUriMatch[1];
      if (!ALLOWED_EVIDENCE_MIME_TYPES.has(detectedMime)) {
        throw new Error(`Unsupported evidence MIME type '${detectedMime}'. Allowed: image/jpeg, image/png, image/webp.`);
      }

      if (evidence.mimeType && evidence.mimeType !== detectedMime) {
        throw new Error('Evidence MIME type declaration does not match uploaded file header.');
      }

      const rawBase64 = dataUriMatch[2].replace(/\s/g, '');
      const estimatedBytes = Math.floor((rawBase64.length * 3) / 4);
      if (estimatedBytes > MAX_EVIDENCE_FILE_BYTES) {
        throw new Error(
          `Evidence file size exceeds the ${Math.round(MAX_EVIDENCE_FILE_BYTES / (1024 * 1024))} MB maximum limit.`
        );
      }
    }

    if (evidence.fileSizeBytes !== undefined && evidence.fileSizeBytes > MAX_EVIDENCE_FILE_BYTES) {
      throw new Error(
        `Evidence file size exceeds the ${Math.round(MAX_EVIDENCE_FILE_BYTES / (1024 * 1024))} MB maximum limit.`
      );
    }

    if (evidence.mimeType && !ALLOWED_EVIDENCE_MIME_TYPES.has(evidence.mimeType)) {
      throw new Error(`Unsupported evidence MIME type '${evidence.mimeType}'. Allowed: image/jpeg, image/png, image/webp.`);
    }
  }

  // ==========================================================================
  // ACCESS CONTROL & WARD SCOPING
  // ==========================================================================

  public canAccessIssue(actorEmail: string, issue: MunicipalIssueReport): boolean {
    const role = municipalAdministration.getUserRoleByEmail(actorEmail);
    const issueMunicipalityId = issue.municipalityId || DEFAULT_PILOT_MUNICIPALITY_ID;

    // 1. Strict multi-municipality isolation
    if (!municipalAdministration.canUserAccessMunicipality(actorEmail, issueMunicipalityId)) {
      return false;
    }

    if (isPlatformWideRole(role) || isMunicipalityWideRole(role)) {
      return true; // Authorised across entire municipality (including unassigned ward issues)
    }

    if (hasMunicipalPermission(role, 'WARD_ISSUES_REVIEW')) {
      if (issue.wardNumber === null) {
        return false; // Unassigned ward issues reserved for municipality-wide administrators
      }
      return municipalAdministration.canUserAccessWardNumber(
        actorEmail,
        issue.wardNumber,
        issueMunicipalityId
      );
    }

    return false;
  }

  // ==========================================================================
  // CITIZEN ACTIONS: SUBMISSION & TRACKING
  // ==========================================================================

  public submitIssue(
    input: SubmitIssueInput,
    actorEmailOrAnonymous: string = 'CITIZEN_ANONYMOUS'
  ): { issueId: string; trackingToken: string; report: MunicipalIssueReport } {
    this.initialize();

    // 1. Validation: Mandatory Fields
    if (!input.title || !input.title.trim()) {
      throw new Error('A short, descriptive issue title is mandatory.');
    }
    if (!input.description || !input.description.trim()) {
      throw new Error('Detailed description of the waste issue is mandatory.');
    }
    if (!input.category || !CIVIC_ISSUE_CATEGORY_INFO[input.category]) {
      throw new Error('A valid solid waste management issue category is required.');
    }
    if (!input.wasteCategory) {
      throw new Error('Waste category classification is required.');
    }
    if (!input.reportingEntityType) {
      throw new Error('Reporting entity type is required.');
    }

    // 2. Validate Supporting Evidence (MIME type, safe data URI, size limit)
    this.validateSupportingEvidence(input.supportingEvidence);

    // 3. Dynamic Municipality & Ward Validation (No hardcoded Dewas-only ward count)
    const requestedMunicipalityId =
      typeof input.municipalityId === 'string' && input.municipalityId.trim()
        ? input.municipalityId.trim().toLowerCase()
        : DEFAULT_PILOT_MUNICIPALITY_ID;
    const municipality = municipalAdministration.getMunicipalityById(requestedMunicipalityId);
    if (!municipality) {
      throw new Error(`Unknown municipality '${requestedMunicipalityId}'. Please select a valid registered municipality.`);
    }

    let wardName: string | null = null;
    let zoneNumber: number | null = null;

    if (input.wardNumber !== null && input.wardNumber !== undefined) {
      if (!Number.isInteger(input.wardNumber) || input.wardNumber < 1) {
        throw new Error('Ward number must be a valid registered ward (or selected as Ward Unknown / Unassigned).');
      }
      const wardRecord = municipalAdministration.getWardByNumber(input.wardNumber, municipality.municipalityId);
      if (!wardRecord) {
        throw new Error(
          `Ward ${input.wardNumber} is not registered under ${municipality.municipalityName}. Please select a valid ward or choose Ward Unknown / Unassigned.`
        );
      }
      wardName = wardRecord.officialWardName;
      zoneNumber = wardRecord.zoneNumber;
    }

    const issueId = this.generateIssueId(municipality.municipalityId);
    const trackingToken = this.generateTrackingToken();
    const now = new Date().toISOString();

    const isSimulated = Boolean(input.isSimulatedDemo);
    const dataClassification: DataClassification = isSimulated ? 'SIMULATED' : 'CITIZEN_REPORTED';

    const initialUpdate: MunicipalIssuePublicUpdate = {
      id: `upd-${Date.now()}-${generateSecureRandomHex(3)}`,
      timestamp: now,
      status: 'SUBMITTED',
      message: `Your report has been received and logged in the ${municipality.municipalityName} demonstration queue.`,
      updatedByRole: 'CITIZEN',
    };

    const initialStatusHistory: MunicipalIssueStatusHistory = {
      id: `sh-${Date.now()}-${generateSecureRandomHex(3)}`,
      timestamp: now,
      previousStatus: 'SUBMITTED',
      newStatus: 'SUBMITTED',
      actorEmail: actorEmailOrAnonymous,
      actorRole: 'CITIZEN',
      justification: 'Report submitted by citizen/establishment through civic portal.',
    };

    const initialAudit: MunicipalIssueAuditEntry = {
      id: `aud-${Date.now()}-${generateSecureRandomHex(3)}`,
      timestamp: now,
      actorEmail: actorEmailOrAnonymous,
      actorRole: 'CITIZEN',
      actionType: 'ISSUE_CREATED',
      targetIssueId: issueId,
      reason: `Civic issue reported under category '${CIVIC_ISSUE_CATEGORY_INFO[input.category].label}'.`,
      newValues: {
        municipalityId: municipality.municipalityId,
        category: input.category,
        wardNumber: input.wardNumber,
        locality: input.locality || null,
        affectedEstablishmentName: input.affectedEstablishmentName?.trim() || null,
        priority: 'MEDIUM',
        dataClassification,
      },
    };

    const newReport: MunicipalIssueReport = {
      issueId,
      trackingToken,
      municipalityId: municipality.municipalityId,
      municipalityName: municipality.municipalityName,
      category: input.category,
      title: input.title.trim(),
      description: input.description.trim(),
      wasteCategory: input.wasteCategory,
      wardNumber: input.wardNumber ?? null,
      wardName,
      zoneNumber,
      locality: input.locality?.trim() || null,
      isLocationSelfReported: true,
      reportingEntityType: input.reportingEntityType,
      affectedEstablishmentName: input.affectedEstablishmentName?.trim() || undefined,
      observedAt: input.observedAt || now,
      submittedAt: now,
      contactInfo: input.contactInfo,
      supportingEvidence: input.supportingEvidence
        ? {
            ...input.supportingEvidence,
            timestamp: now,
          }
        : undefined,
      citizenRemarks: input.citizenRemarks?.trim() || undefined,
      priority: 'MEDIUM', // Default priority is MEDIUM (never artificially all HIGH)
      currentStatus: 'SUBMITTED',
      assignmentHistory: [],
      isDuplicate: false,
      internalReviewRemarks: [],
      publicUpdates: [initialUpdate],
      dataClassification,
      isSimulated,
      lastUpdatedAt: now,
      statusHistory: [initialStatusHistory],
      auditHistory: [initialAudit],
    };

    this.issues.set(issueId, newReport);
    this.persist();

    return { issueId, trackingToken, report: { ...newReport } };
  }

  public getPublicIssueTracking(issueId: string, trackingToken: string): PublicIssueTrackingView {
    this.initialize();
    const current = this.issues.get(issueId);

    // Uniform error message + constant-time token comparison prevents issue-ID enumeration
    if (!current || !trackingToken || !current.trackingToken || !constantTimeEqual(current.trackingToken, trackingToken)) {
      throw new Error('Unauthorized: Invalid issue reference or tracking access key.');
    }

    const catInfo = CIVIC_ISSUE_CATEGORY_INFO[current.category];
    const statusInfo = CIVIC_ISSUE_STATUS_INFO[current.currentStatus];

    // Return strictly sanitized public view:
    // NO internalReviewRemarks, NO staff emails/names, NO raw evidence file payloads, NO private audit history, NO contactInfo PII
    return {
      issueId: current.issueId,
      municipalityId: current.municipalityId || DEFAULT_PILOT_MUNICIPALITY_ID,
      municipalityName: current.municipalityName,
      category: current.category,
      categoryLabel: catInfo ? catInfo.label : current.category,
      title: current.title,
      description: current.description,
      wasteCategory: current.wasteCategory,
      wardNumber: current.wardNumber,
      wardName: current.wardName,
      locality: current.locality,
      isLocationSelfReported: current.isLocationSelfReported,
      reportingEntityType: current.reportingEntityType,
      affectedEstablishmentName: current.affectedEstablishmentName,
      observedAt: current.observedAt,
      submittedAt: current.submittedAt,
      currentStatus: current.currentStatus,
      statusLabel: statusInfo ? statusInfo.label : current.currentStatus,
      statusDescription: statusInfo ? statusInfo.publicSummary : '',
      priority: current.priority,
      hasSupportingEvidence: Boolean(current.supportingEvidence),
      publicUpdates: current.publicUpdates.map((u) => ({ ...u })),
      resolutionSummary: current.resolutionDetails?.resolutionSummary,
      resolvedAt: current.resolutionDetails?.resolvedAt,
      citizenFeedback: current.citizenFeedback ? { ...current.citizenFeedback } : undefined,
      canSubmitFeedback: current.currentStatus === 'RESOLVED' && !current.citizenFeedback,
      isDuplicate: current.isDuplicate,
      primaryIssueId: current.primaryIssueId,
      dataClassification: current.dataClassification,
    };
  }

  public submitCitizenFeedback(
    issueId: string,
    trackingToken: string,
    feedbackStatus: CitizenFeedbackStatus,
    comments?: string
  ): MunicipalIssueReport {
    this.initialize();
    const current = this.issues.get(issueId);

    if (!current || !trackingToken || !current.trackingToken || !constantTimeEqual(current.trackingToken, trackingToken)) {
      throw new Error('Unauthorized: Invalid issue reference or tracking access key.');
    }

    if (current.currentStatus !== 'RESOLVED') {
      throw new Error('Citizen feedback can only be recorded after an issue has been marked RESOLVED.');
    }

    if (current.citizenFeedback) {
      throw new Error('Citizen feedback has already been recorded for this issue and cannot be overwritten.');
    }

    const validFeedbackStatuses: CitizenFeedbackStatus[] = [
      'SATISFACTORILY_RESOLVED',
      'PARTIALLY_RESOLVED',
      'NOT_RESOLVED',
    ];
    if (!validFeedbackStatuses.includes(feedbackStatus)) {
      throw new Error(`Invalid feedback status '${feedbackStatus}'.`);
    }

    const now = new Date().toISOString();

    const auditEntry: MunicipalIssueAuditEntry = {
      id: `aud-${Date.now()}-${generateSecureRandomHex(3)}`,
      timestamp: now,
      actorEmail: current.contactInfo?.email || 'CITIZEN_REPORTER',
      actorRole: 'CITIZEN',
      actionType: 'CITIZEN_FEEDBACK_RECEIVED',
      targetIssueId: issueId,
      reason: `Citizen rated resolution: ${feedbackStatus}.`,
      newValues: {
        feedbackStatus,
        comments: comments?.trim() || null,
      },
    };

    const publicUpdate: MunicipalIssuePublicUpdate = {
      id: `upd-${Date.now()}-${generateSecureRandomHex(3)}`,
      timestamp: now,
      status: current.currentStatus,
      message: `Citizen feedback recorded (${
        feedbackStatus === 'SATISFACTORILY_RESOLVED'
          ? 'Satisfactorily Resolved'
          : feedbackStatus === 'PARTIALLY_RESOLVED'
          ? 'Partially Resolved'
          : 'Reported Unresolved — queued for administrative assessment'
      }).`,
      updatedByRole: 'CITIZEN',
    };

    const updated: MunicipalIssueReport = {
      ...current,
      citizenFeedback: {
        submittedAt: now,
        feedbackStatus,
        comments: comments?.trim() || undefined,
      },
      publicUpdates: [...current.publicUpdates, publicUpdate],
      auditHistory: [auditEntry, ...current.auditHistory],
      lastUpdatedAt: now,
    };

    this.issues.set(issueId, updated);
    this.persist();
    return { ...updated };
  }

  // ==========================================================================
  // MUNICIPAL MANAGEMENT: RETRIEVAL & QUERIES
  // ==========================================================================

  public getIssues(actorEmail: string, filters?: CivicIssueFilters): MunicipalIssueReport[] {
    this.initialize();
    const role = municipalAdministration.getUserRoleByEmail(actorEmail);

    if (!hasMunicipalPermission(role, 'WARD_ISSUES_REVIEW')) {
      throw new Error(`Unauthorized: Role '${role}' lacks permission to view municipal issues.`);
    }

    if (
      filters?.municipalityId &&
      !municipalAdministration.canUserAccessMunicipality(actorEmail, filters.municipalityId)
    ) {
      throw new Error(`Forbidden: Cross-municipality issue access denied for '${filters.municipalityId}'.`);
    }

    const all = Array.from(this.issues.values()).sort(
      (a, b) => new Date(b.lastUpdatedAt).getTime() - new Date(a.lastUpdatedAt).getTime()
    );

    return all.filter((iss) => {
      // 1. Strict municipality & ward jurisdiction check
      if (!this.canAccessIssue(actorEmail, iss)) {
        return false;
      }

      if (!filters) return true;

      // 2. Filters
      if (filters.municipalityId && (iss.municipalityId || DEFAULT_PILOT_MUNICIPALITY_ID) !== filters.municipalityId) {
        return false;
      }

      if (filters.wardNumber && filters.wardNumber !== 'ALL') {
        if (filters.wardNumber === 'UNASSIGNED') {
          if (iss.wardNumber !== null) return false;
        } else if (iss.wardNumber !== filters.wardNumber) {
          return false;
        }
      }

      if (filters.category && filters.category !== 'ALL' && iss.category !== filters.category) {
        return false;
      }

      if (filters.status && filters.status !== 'ALL' && iss.currentStatus !== filters.status) {
        return false;
      }

      if (filters.priority && filters.priority !== 'ALL' && iss.priority !== filters.priority) {
        return false;
      }

      if (filters.reportingEntityType && filters.reportingEntityType !== 'ALL' && iss.reportingEntityType !== filters.reportingEntityType) {
        return false;
      }

      if (filters.dataClassification && filters.dataClassification !== 'ALL' && iss.dataClassification !== filters.dataClassification) {
        return false;
      }

      if (filters.startDate) {
        const startMs = new Date(filters.startDate).getTime();
        const issMs = new Date(iss.submittedAt).getTime();
        if (issMs < startMs) return false;
      }

      if (filters.endDate) {
        const endMs = filters.endDate.includes('T')
          ? new Date(filters.endDate).getTime()
          : new Date(`${filters.endDate}T23:59:59.999Z`).getTime();
        const issMs = new Date(iss.submittedAt).getTime();
        if (issMs > endMs) return false;
      }

      if (filters.searchQuery && filters.searchQuery.trim()) {
        const q = filters.searchQuery.toLowerCase().trim();
        const match =
          iss.issueId.toLowerCase().includes(q) ||
          iss.title.toLowerCase().includes(q) ||
          iss.description.toLowerCase().includes(q) ||
          (iss.locality && iss.locality.toLowerCase().includes(q)) ||
          (iss.wardName && iss.wardName.toLowerCase().includes(q)) ||
          (iss.affectedEstablishmentName && iss.affectedEstablishmentName.toLowerCase().includes(q));
        if (!match) return false;
      }

      return true;
    }).map((iss) => this.hydrateLinkedInspection(iss));
  }

  public getIssueById(issueId: string, actorEmail: string): MunicipalIssueReport {
    this.initialize();
    const role = municipalAdministration.getUserRoleByEmail(actorEmail);
    if (!hasMunicipalPermission(role, 'WARD_ISSUES_REVIEW')) {
      throw new Error(`Unauthorized: Role '${role}' lacks permission to view municipal issues.`);
    }

    const current = this.issues.get(issueId);

    if (!current) {
      throw new Error(`Issue record '${issueId}' not found.`);
    }

    if (!this.canAccessIssue(actorEmail, current)) {
      throw new Error(`Unauthorized: Insufficient ward jurisdiction for issue '${issueId}'.`);
    }

    return this.hydrateLinkedInspection(current);
  }

  public getAuditLogs(actorEmail: string): MunicipalIssueAuditEntry[] {
    const accessible = this.getIssues(actorEmail);
    const logs: MunicipalIssueAuditEntry[] = [];
    accessible.forEach((iss) => {
      logs.push(...iss.auditHistory);
    });
    return logs.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  }

  // ==========================================================================
  // STATUS TRANSITIONS & WORKFLOW
  // ==========================================================================

  public transitionStatus(
    issueId: string,
    newStatus: CivicIssueStatus,
    justification: string,
    actorEmail: string,
    publicMessage?: string
  ): MunicipalIssueReport {
    this.initialize();
    const current = this.issues.get(issueId);

    if (!current) {
      throw new Error(`Issue record '${issueId}' not found.`);
    }

    const role = municipalAdministration.getUserRoleByEmail(actorEmail);
    if (!hasMunicipalPermission(role, 'WARD_ISSUES_REVIEW')) {
      throw new Error(`Forbidden: Role '${role}' lacks permission to update municipal issue statuses.`);
    }

    if (!this.canAccessIssue(actorEmail, current)) {
      throw new Error(`Unauthorized: Insufficient ward jurisdiction for issue '${issueId}'.`);
    }

    if (!justification || !justification.trim()) {
      throw new Error('Mandatory justification remarks are required for any status transition.');
    }

    if (!CIVIC_ISSUE_STATUS_INFO[newStatus]) {
      throw new Error(`Invalid target issue status '${newStatus}'.`);
    }

    // Strict workflow transition graph enforcement
    if (!isValidIssueStatusTransition(current.currentStatus, newStatus)) {
      throw new Error(
        `Invalid status transition: Cannot transition issue from '${current.currentStatus}' to '${newStatus}'.`
      );
    }

    // Role-based transition guards
    if (newStatus === 'RESOLVED') {
      if (!hasMunicipalPermission(role, 'CIVIC_ISSUE_RESOLVE')) {
        throw new Error(`Forbidden: Role '${role}' lacks authority to record resolution.`);
      }
    } else if (newStatus === 'REJECTED' || newStatus === 'DUPLICATE' || newStatus === 'REOPENED') {
      if (role !== 'PLATFORM_OWNER' && role !== 'MUNICIPAL_ADMIN' && role !== 'WARD_OFFICER') {
        throw new Error(`Forbidden: Role '${role}' lacks authority to transition issue to '${newStatus}'.`);
      }
    } else if (role === 'SANITARY_INSPECTOR') {
      // Sanitary Inspector can only initiate operational progress or place under review
      if (newStatus !== 'ACTION_INITIATED' && newStatus !== 'UNDER_REVIEW') {
        throw new Error(`Forbidden: Sanitary Inspector can only initiate operational actions or mark under review.`);
      }
    }

    const now = new Date().toISOString();
    const statusInfo = CIVIC_ISSUE_STATUS_INFO[newStatus];

    const defaultMsg = publicMessage && publicMessage.trim()
      ? publicMessage.trim()
      : statusInfo.publicSummary;

    const publicUpdate: MunicipalIssuePublicUpdate = {
      id: `upd-${Date.now()}-${generateSecureRandomHex(3)}`,
      timestamp: now,
      status: newStatus,
      message: defaultMsg,
      updatedByRole: role,
    };

    const statusHistoryEntry: MunicipalIssueStatusHistory = {
      id: `sh-${Date.now()}-${generateSecureRandomHex(3)}`,
      timestamp: now,
      previousStatus: current.currentStatus,
      newStatus,
      actorEmail,
      actorRole: role,
      justification: justification.trim(),
    };

    let auditActionType: MunicipalIssueAuditEntry['actionType'] = 'STATUS_CHANGED';
    if (newStatus === 'RECEIVED') auditActionType = 'ISSUE_ACKNOWLEDGED';
    if (newStatus === 'UNDER_REVIEW') auditActionType = 'ISSUE_REVIEWED';
    if (newStatus === 'ACTION_INITIATED') auditActionType = 'ACTION_RECORDED';
    if (newStatus === 'RESOLVED') auditActionType = 'ISSUE_RESOLVED';
    if (newStatus === 'REOPENED') auditActionType = 'ISSUE_REOPENED';
    if (newStatus === 'REJECTED') auditActionType = 'ISSUE_REJECTED';
    if (newStatus === 'DUPLICATE') auditActionType = 'DUPLICATE_LINKED';

    const auditEntry: MunicipalIssueAuditEntry = {
      id: `aud-${Date.now()}-${generateSecureRandomHex(3)}`,
      timestamp: now,
      actorEmail,
      actorRole: role,
      actionType: auditActionType,
      targetIssueId: issueId,
      previousValues: { currentStatus: current.currentStatus },
      newValues: { currentStatus: newStatus },
      reason: justification.trim(),
    };

    let resolutionDetails = current.resolutionDetails;
    if (newStatus === 'RESOLVED') {
      resolutionDetails = {
        resolvedAt: now,
        resolvedByEmail: actorEmail,
        resolvedByRole: role,
        resolutionSummary: justification.trim(),
        operationalActionTaken: publicMessage?.trim() || 'Remedial clearing completed.',
      };
    } else if (newStatus === 'REOPENED') {
      resolutionDetails = undefined; // Clear active resolution upon reopening
    }

    const updated: MunicipalIssueReport = {
      ...current,
      currentStatus: newStatus,
      resolutionDetails,
      publicUpdates: [...current.publicUpdates, publicUpdate],
      statusHistory: [statusHistoryEntry, ...current.statusHistory],
      auditHistory: [auditEntry, ...current.auditHistory],
      lastUpdatedAt: now,
    };

    this.issues.set(issueId, updated);
    this.persist();
    return { ...updated };
  }

  // ==========================================================================
  // ASSIGNMENT & REASSIGNMENT
  // ==========================================================================

  public assignIssue(
    issueId: string,
    targetStaffEmail: string,
    instructions: string,
    actorEmail: string
  ): MunicipalIssueReport {
    this.initialize();
    const current = this.issues.get(issueId);

    if (!current) {
      throw new Error(`Issue record '${issueId}' not found.`);
    }

    if (!this.canAccessIssue(actorEmail, current)) {
      throw new Error(`Unauthorized: Insufficient ward jurisdiction for issue '${issueId}'.`);
    }

    const actorRole = municipalAdministration.getUserRoleByEmail(actorEmail);
    if (!hasMunicipalPermission(actorRole, 'CIVIC_ISSUE_ASSIGN') && actorRole !== 'WARD_OFFICER') {
      throw new Error(`Forbidden: Role '${actorRole}' lacks assignment privileges.`);
    }

    if (current.currentStatus === 'REJECTED' || current.currentStatus === 'DUPLICATE' || current.currentStatus === 'RESOLVED') {
      throw new Error(`Invalid workflow action: Cannot assign an issue in '${current.currentStatus}' status.`);
    }

    const targetUser = municipalAdministration.getUserByEmail(targetStaffEmail);
    if (!targetUser) {
      throw new Error(`Staff user with email '${targetStaffEmail}' does not exist.`);
    }

    if (targetUser.role !== 'WARD_OFFICER' && targetUser.role !== 'SANITARY_INSPECTOR') {
      throw new Error(`Issues can only be assigned to Ward Officers or Sanitary Inspectors.`);
    }

    // Verify target staff has jurisdiction over this ward (if ward is assigned)
    if (current.wardNumber !== null) {
      if (!municipalAdministration.canUserAccessWardNumber(targetStaffEmail, current.wardNumber)) {
        throw new Error(`Assigned staff member '${targetStaffEmail}' does not have jurisdiction over Ward ${current.wardNumber}.`);
      }
    }

    if (!instructions || !instructions.trim()) {
      throw new Error('Mandatory assignment instructions are required.');
    }

    const now = new Date().toISOString();
    const assignmentId = `asg-${Date.now()}-${generateSecureRandomHex(3)}`;

    const newAssignment: MunicipalIssueAssignment = {
      assignmentId,
      assignedAt: now,
      assignedByEmail: actorEmail,
      assignedByRole: actorRole,
      assignedToStaffId: targetUser.userId,
      assignedToStaffName: targetUser.displayName,
      assignedToStaffEmail: targetUser.email,
      assignedToRole: targetUser.role as 'WARD_OFFICER' | 'SANITARY_INSPECTOR',
      instructions: instructions.trim(),
      status: 'ACTIVE',
    };

    // Mark previous assignment superseded
    const updatedHistory = current.assignmentHistory.map((a) =>
      a.status === 'ACTIVE' ? { ...a, status: 'SUPERSEDED' as const } : a
    );
    updatedHistory.unshift(newAssignment);

    const publicUpdate: MunicipalIssuePublicUpdate = {
      id: `upd-${Date.now()}-${generateSecureRandomHex(3)}`,
      timestamp: now,
      status: 'ASSIGNED',
      message: `Assigned to local ${targetUser.role === 'SANITARY_INSPECTOR' ? 'Sanitary Inspector' : 'Ward Officer'} for field resolution.`,
      updatedByRole: actorRole,
    };

    const statusHistoryEntry: MunicipalIssueStatusHistory = {
      id: `sh-${Date.now()}-${generateSecureRandomHex(3)}`,
      timestamp: now,
      previousStatus: current.currentStatus,
      newStatus: 'ASSIGNED',
      actorEmail,
      actorRole,
      justification: `Assigned to ${targetUser.displayName} (${targetUser.role}). Instructions: ${instructions.trim()}`,
      relatedAssignmentId: assignmentId,
    };

    const auditEntry: MunicipalIssueAuditEntry = {
      id: `aud-${Date.now()}-${generateSecureRandomHex(3)}`,
      timestamp: now,
      actorEmail,
      actorRole,
      actionType: current.currentAssignment ? 'ISSUE_REASSIGNED' : 'ISSUE_ASSIGNED',
      targetIssueId: issueId,
      previousValues: { currentAssignment: current.currentAssignment },
      newValues: { currentAssignment: newAssignment, currentStatus: 'ASSIGNED' },
      reason: `Assigned to ${targetUser.displayName}. ${instructions.trim()}`,
    };

    const updated: MunicipalIssueReport = {
      ...current,
      currentStatus: 'ASSIGNED',
      currentAssignment: newAssignment,
      assignmentHistory: updatedHistory,
      publicUpdates: [...current.publicUpdates, publicUpdate],
      statusHistory: [statusHistoryEntry, ...current.statusHistory],
      auditHistory: [auditEntry, ...current.auditHistory],
      lastUpdatedAt: now,
    };

    this.issues.set(issueId, updated);
    this.persist();
    return { ...updated };
  }

  // ==========================================================================
  // PRIORITY MODIFICATION
  // ==========================================================================

  public updatePriority(
    issueId: string,
    newPriority: CivicIssuePriority,
    justification: string,
    actorEmail: string
  ): MunicipalIssueReport {
    this.initialize();
    const current = this.issues.get(issueId);

    if (!current) {
      throw new Error(`Issue record '${issueId}' not found.`);
    }

    const actorRole = municipalAdministration.getUserRoleByEmail(actorEmail);
    if (actorRole !== 'PLATFORM_OWNER' && actorRole !== 'MUNICIPAL_ADMIN' && actorRole !== 'WARD_OFFICER') {
      throw new Error(`Forbidden: Role '${actorRole}' lacks permission to modify issue priority.`);
    }

    if (!this.canAccessIssue(actorEmail, current)) {
      throw new Error(`Unauthorized: Insufficient ward jurisdiction for issue '${issueId}'.`);
    }

    if (!justification || !justification.trim()) {
      throw new Error('Mandatory justification is required for changing issue priority.');
    }

    if (newPriority !== 'LOW' && newPriority !== 'MEDIUM' && newPriority !== 'HIGH') {
      throw new Error(`Invalid priority level '${newPriority}'. Allowed: LOW, MEDIUM, HIGH.`);
    }

    const now = new Date().toISOString();

    const auditEntry: MunicipalIssueAuditEntry = {
      id: `aud-${Date.now()}-${generateSecureRandomHex(3)}`,
      timestamp: now,
      actorEmail,
      actorRole,
      actionType: 'PRIORITY_CHANGED',
      targetIssueId: issueId,
      previousValues: { priority: current.priority },
      newValues: { priority: newPriority },
      reason: justification.trim(),
    };

    const updated: MunicipalIssueReport = {
      ...current,
      priority: newPriority,
      priorityJustification: justification.trim(),
      auditHistory: [auditEntry, ...current.auditHistory],
      lastUpdatedAt: now,
    };

    this.issues.set(issueId, updated);
    this.persist();
    return { ...updated };
  }

  // ==========================================================================
  // STAGE 3C FIELD INSPECTION INTEGRATION
  // ==========================================================================

  public linkStage3CInspection(
    issueId: string,
    inspectionId: string,
    actorEmail: string,
    summary?: string
  ): MunicipalIssueReport {
    this.initialize();
    const current = this.issues.get(issueId);

    if (!current) {
      throw new Error(`Issue record '${issueId}' not found.`);
    }

    if (!this.canAccessIssue(actorEmail, current)) {
      throw new Error(`Unauthorized: Insufficient ward jurisdiction for issue '${issueId}'.`);
    }

    const actorRole = municipalAdministration.getUserRoleByEmail(actorEmail);
    if (!hasMunicipalPermission(actorRole, 'CIVIC_ISSUE_INSPECT')) {
      throw new Error(`Forbidden: Role '${actorRole}' lacks permission to link field inspections.`);
    }

    // Verify that inspection exists in WardOperationsService
    const inspection = wardOperations.getInspectionById(inspectionId, actorEmail);
    if (!inspection) {
      throw new Error(`Stage 3C inspection '${inspectionId}' not found or not accessible.`);
    }

    const now = new Date().toISOString();
    const link: MunicipalIssueInspectionLink = {
      inspectionId: inspection.inspectionId,
      linkedAt: now,
      linkedByEmail: actorEmail,
      inspectionCategory: inspection.category,
      reviewStatus: inspection.reviewStatus,
      severity: inspection.severity,
      dataClassification: inspection.dataClassification,
      isSimulated: inspection.isSimulated,
      summary: summary?.trim() || inspection.observationDetails,
    };

    const auditEntry: MunicipalIssueAuditEntry = {
      id: `aud-${Date.now()}-${generateSecureRandomHex(3)}`,
      timestamp: now,
      actorEmail,
      actorRole,
      actionType: 'INSPECTION_LINKED',
      targetIssueId: issueId,
      newValues: { linkedInspection: link },
      reason: `Linked Stage 3C inspection '${inspection.inspectionId}'.`,
    };

    // IMPORTANT RULE: Linking an inspection NEVER automatically marks the issue as RESOLVED
    const updated: MunicipalIssueReport = {
      ...current,
      linkedInspection: link,
      auditHistory: [auditEntry, ...current.auditHistory],
      lastUpdatedAt: now,
    };

    this.issues.set(issueId, updated);
    this.persist();
    return { ...updated };
  }

  public createAndLinkInspection(
    issueId: string,
    input: {
      category: FieldInspectionCategory;
      observationDetails: string;
      wasteCategory: OperationalWasteCategory;
      collectionStatus: FieldCollectionStatus;
      segregationStatus: FieldSegregationStatus;
      severity: InspectionSeverity;
      inspectorRemarks?: string;
    },
    actorEmail: string
  ): { issue: MunicipalIssueReport; inspection: FieldInspectionRecord } {
    this.initialize();
    const current = this.issues.get(issueId);

    if (!current) {
      throw new Error(`Issue record '${issueId}' not found.`);
    }

    if (!this.canAccessIssue(actorEmail, current)) {
      throw new Error(`Unauthorized: Insufficient ward jurisdiction for issue '${issueId}'.`);
    }

    const actorRole = municipalAdministration.getUserRoleByEmail(actorEmail);
    if (!hasMunicipalPermission(actorRole, 'CIVIC_ISSUE_INSPECT') || !hasMunicipalPermission(actorRole, 'FIELD_INSPECTION_RECORD')) {
      throw new Error(`Forbidden: Role '${actorRole}' lacks permission to create field inspections from issues.`);
    }

    if (current.wardNumber === null) {
      throw new Error('Cannot create a ward field inspection for an issue without an assigned ward.');
    }

    // Submit new separate inspection record via Stage 3C WardOperationsService.
    // Rule: Inherit parent issue simulation origin (live citizen issue -> isSimulated: false; simulated issue -> isSimulated: true)
    // and ALWAYS start PENDING_REVIEW (never automatically VERIFIED_OFFICIAL).
    const createdInspection = wardOperations.submitInspection(
      {
        wardNumber: current.wardNumber,
        category: input.category,
        observationDetails: input.observationDetails,
        wasteCategory: input.wasteCategory,
        collectionStatus: input.collectionStatus,
        segregationStatus: input.segregationStatus,
        severity: input.severity,
        inspectorRemarks: input.inspectorRemarks,
        isSimulated: Boolean(current.isSimulated),
      },
      actorEmail
    );

    // Link newly created inspection to issue without changing issue status to RESOLVED
    const updatedIssue = this.linkStage3CInspection(
      issueId,
      createdInspection.inspectionId,
      actorEmail,
      `Created from civic issue: ${input.observationDetails}`
    );

    return { issue: updatedIssue, inspection: createdInspection };
  }

  // ==========================================================================
  // DUPLICATE ISSUE HANDLING
  // ==========================================================================

  public markDuplicate(
    duplicateIssueId: string,
    primaryIssueId: string,
    reason: string,
    actorEmail: string
  ): MunicipalIssueReport {
    this.initialize();

    if (duplicateIssueId === primaryIssueId) {
      throw new Error('An issue cannot be marked as a duplicate of itself.');
    }

    const actorRole = municipalAdministration.getUserRoleByEmail(actorEmail);
    if (actorRole !== 'PLATFORM_OWNER' && actorRole !== 'MUNICIPAL_ADMIN' && actorRole !== 'WARD_OFFICER') {
      throw new Error(`Forbidden: Role '${actorRole}' lacks authority to link duplicate issues.`);
    }

    const dupIssue = this.issues.get(duplicateIssueId);
    if (!dupIssue) {
      throw new Error(`Issue record '${duplicateIssueId}' not found.`);
    }

    const primIssue = this.issues.get(primaryIssueId);
    if (!primIssue) {
      throw new Error(`Primary issue record '${primaryIssueId}' not found.`);
    }

    if (!this.canAccessIssue(actorEmail, dupIssue) || !this.canAccessIssue(actorEmail, primIssue)) {
      throw new Error('Unauthorized: Insufficient ward jurisdiction over one or both issues.');
    }

    if (!isValidIssueStatusTransition(dupIssue.currentStatus, 'DUPLICATE')) {
      throw new Error(
        `Invalid status transition: Issue '${duplicateIssueId}' in status '${dupIssue.currentStatus}' cannot be marked as DUPLICATE.`
      );
    }

    if (!reason || !reason.trim()) {
      throw new Error('A mandatory reason is required for marking an issue as duplicate.');
    }

    const now = new Date().toISOString();

    // 1. Update duplicate issue record (Preserve original record & submission history without deleting)
    const publicUpdate: MunicipalIssuePublicUpdate = {
      id: `upd-${Date.now()}-${generateSecureRandomHex(3)}`,
      timestamp: now,
      status: 'DUPLICATE',
      message: `This report has been identified as a duplicate and linked to active primary issue ${primaryIssueId}.`,
      updatedByRole: actorRole,
    };

    const statusHistoryEntry: MunicipalIssueStatusHistory = {
      id: `sh-${Date.now()}-${generateSecureRandomHex(3)}`,
      timestamp: now,
      previousStatus: dupIssue.currentStatus,
      newStatus: 'DUPLICATE',
      actorEmail,
      actorRole,
      justification: `Linked as duplicate to ${primaryIssueId}. Reason: ${reason.trim()}`,
    };

    const dupAuditEntry: MunicipalIssueAuditEntry = {
      id: `aud-${Date.now()}-${generateSecureRandomHex(3)}`,
      timestamp: now,
      actorEmail,
      actorRole,
      actionType: 'DUPLICATE_LINKED',
      targetIssueId: duplicateIssueId,
      previousValues: { currentStatus: dupIssue.currentStatus, isDuplicate: false },
      newValues: { currentStatus: 'DUPLICATE', isDuplicate: true, primaryIssueId },
      reason: reason.trim(),
    };

    const updatedDup: MunicipalIssueReport = {
      ...dupIssue,
      currentStatus: 'DUPLICATE',
      isDuplicate: true,
      primaryIssueId,
      duplicateReason: reason.trim(),
      publicUpdates: [...dupIssue.publicUpdates, publicUpdate],
      statusHistory: [statusHistoryEntry, ...dupIssue.statusHistory],
      auditHistory: [dupAuditEntry, ...dupIssue.auditHistory],
      lastUpdatedAt: now,
    };
    this.issues.set(duplicateIssueId, updatedDup);

    // 2. Update primary issue record (Link duplicate ID)
    const existingDuplicates = primIssue.linkedDuplicateIssueIds || [];
    if (!existingDuplicates.includes(duplicateIssueId)) {
      const primAuditEntry: MunicipalIssueAuditEntry = {
        id: `aud-${Date.now()}-${generateSecureRandomHex(3)}`,
        timestamp: now,
        actorEmail,
        actorRole,
        actionType: 'DUPLICATE_LINKED',
        targetIssueId: primaryIssueId,
        newValues: { linkedDuplicateIssueId: duplicateIssueId },
        reason: `Linked incoming duplicate issue ${duplicateIssueId}.`,
      };

      const updatedPrim: MunicipalIssueReport = {
        ...primIssue,
        linkedDuplicateIssueIds: [duplicateIssueId, ...existingDuplicates],
        auditHistory: [primAuditEntry, ...primIssue.auditHistory],
        lastUpdatedAt: now,
      };
      this.issues.set(primaryIssueId, updatedPrim);
    }

    this.persist();
    return { ...updatedDup };
  }

  // ==========================================================================
  // INTERNAL REMARKS & METRICS
  // ==========================================================================

  public addInternalRemark(issueId: string, remark: string, actorEmail: string): MunicipalIssueReport {
    this.initialize();
    const role = municipalAdministration.getUserRoleByEmail(actorEmail);
    if (!hasMunicipalPermission(role, 'WARD_ISSUES_REVIEW')) {
      throw new Error(`Forbidden: Role '${role}' lacks permission to add internal administrative remarks.`);
    }

    const current = this.issues.get(issueId);

    if (!current) {
      throw new Error(`Issue record '${issueId}' not found.`);
    }

    if (!this.canAccessIssue(actorEmail, current)) {
      throw new Error(`Unauthorized: Insufficient ward jurisdiction for issue '${issueId}'.`);
    }

    if (!remark || !remark.trim()) {
      throw new Error('Remark text cannot be empty.');
    }

    const now = new Date().toISOString();
    const formattedRemark = `[${now}] (${role}) ${actorEmail}: ${remark.trim()}`;

    const auditEntry: MunicipalIssueAuditEntry = {
      id: `aud-${Date.now()}-${generateSecureRandomHex(3)}`,
      timestamp: now,
      actorEmail,
      actorRole: role,
      actionType: 'INTERNAL_REMARK_ADDED',
      targetIssueId: issueId,
      reason: 'Internal administrative remark logged by authorized municipal staff.',
      newValues: { remarkLength: remark.trim().length },
    };

    const updated: MunicipalIssueReport = {
      ...current,
      internalReviewRemarks: [formattedRemark, ...current.internalReviewRemarks],
      auditHistory: [auditEntry, ...current.auditHistory],
      lastUpdatedAt: now,
    };

    this.issues.set(issueId, updated);
    this.persist();
    return this.hydrateLinkedInspection(updated);
  }

  public getIssueMetrics(actorEmail: string, dataClassificationFilter: DataClassification | 'ALL' = 'ALL'): CivicIssueMetrics {
    this.initialize();
    const accessible = this.getIssues(actorEmail, { dataClassification: dataClassificationFilter });

    let citizenReportedCount = 0;
    let simulatedCount = 0;
    let submittedCount = 0;
    let receivedCount = 0;
    let underReviewCount = 0;
    let assignedCount = 0;
    let actionInitiatedCount = 0;
    let resolvedCount = 0;
    let reopenedCount = 0;
    let rejectedCount = 0;
    let duplicateCount = 0;
    let highPriorityCount = 0;
    let unassignedWardCount = 0;

    const byCategory: Record<string, number> = {};
    const byWard: Record<string, number> = {};
    const byReportingEntity: Record<string, number> = {};

    let totalResolvedDurationHours = 0;
    let resolutionSampleSize = 0;

    accessible.forEach((iss) => {
      if (iss.dataClassification === 'CITIZEN_REPORTED') citizenReportedCount++;
      if (iss.dataClassification === 'SIMULATED') simulatedCount++;

      // Status counts
      if (iss.currentStatus === 'SUBMITTED') submittedCount++;
      if (iss.currentStatus === 'RECEIVED') receivedCount++;
      if (iss.currentStatus === 'UNDER_REVIEW') underReviewCount++;
      if (iss.currentStatus === 'ASSIGNED') assignedCount++;
      if (iss.currentStatus === 'ACTION_INITIATED') actionInitiatedCount++;
      if (iss.currentStatus === 'RESOLVED') {
        resolvedCount++;
        const subTs = iss.submittedAt;
        const resTs = iss.resolutionDetails?.resolvedAt;
        if (subTs && resTs) {
          const subMs = Date.parse(subTs);
          const resMs = Date.parse(resTs);
          if (!isNaN(subMs) && !isNaN(resMs) && resMs >= subMs) {
            totalResolvedDurationHours += (resMs - subMs) / (1000 * 60 * 60);
            resolutionSampleSize++;
          }
        }
      }
      if (iss.currentStatus === 'REOPENED') reopenedCount++;
      if (iss.currentStatus === 'REJECTED') rejectedCount++;
      if (iss.currentStatus === 'DUPLICATE') duplicateCount++;

      // Priority & Ward
      if (iss.priority === 'HIGH') highPriorityCount++;
      if (iss.wardNumber === null) {
        unassignedWardCount++;
        byWard['unassigned'] = (byWard['unassigned'] || 0) + 1;
      } else {
        byWard[iss.wardNumber.toString()] = (byWard[iss.wardNumber.toString()] || 0) + 1;
      }

      // Distributions
      byCategory[iss.category] = (byCategory[iss.category] || 0) + 1;
      byReportingEntity[iss.reportingEntityType] = (byReportingEntity[iss.reportingEntityType] || 0) + 1;
    });

    const averageResolutionHours =
      resolutionSampleSize > 0
        ? Math.round((totalResolvedDurationHours / resolutionSampleSize) * 10) / 10
        : null;

    return {
      totalIssues: accessible.length,
      citizenReportedCount,
      simulatedCount,
      submittedCount,
      receivedCount,
      underReviewCount,
      assignedCount,
      actionInitiatedCount,
      resolvedCount,
      reopenedCount,
      rejectedCount,
      duplicateCount,
      highPriorityCount,
      unassignedWardCount,
      averageResolutionHours,
      resolutionSampleSize,
      byCategory,
      byWard,
      byReportingEntity,
    };
  }

  public resetToBaselineSeed(actorEmail: string): void {
    const role = municipalAdministration.getUserRoleByEmail(actorEmail);
    if (!hasMunicipalPermission(role, 'MUNICIPAL_PILOT_CREATE_CONFIG')) {
      throw new Error(`Unauthorized: Only Platform Owner can reset civic issues baseline.`);
    }
    this.resetToSeed();
  }
}

export const civicIssuesService = new CivicIssuesService();
