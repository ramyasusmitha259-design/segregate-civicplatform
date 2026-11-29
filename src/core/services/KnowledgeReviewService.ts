/**
 * Phase 9 Stage 4: Knowledge Review & Suggestion Promotion Service.
 * Authoritative Regulatory Baseline: Solid Waste Management Rules, 2026 (SWM_2026).
 *
 * Provides a controlled, administrator-only governance process so that user suggestions,
 * crowd feedback, and AI observations cannot directly enter published waste knowledge.
 *
 * Core Security & Architectural Invariants:
 * 1. AUTHORIZED ACCESS ONLY:
 *    - Restricted to the authenticated product owner (ramyasusmitha.259@gmail.com)
 *      or authorized TAXONOMY_ADMIN / PRODUCT_OWNER roles.
 * 2. SELF-APPROVAL PREVENTION:
 *    - A reviewer CANNOT approve their own submitted suggestion or record.
 *      (reviewerUid !== submittedByUid and reviewerEmail !== submittedByEmail).
 * 3. AI INFERENCE GUARD:
 *    - AI-generated observations cannot be promoted to APPROVED status without independent
 *      statutory citations or verified local service evidence.
 * 4. STRICT SCHEMA & PUBLICATION GATING:
 *    - Every approved record MUST pass validateVerifiedKnowledgeRecord() and
 *      isPublishableKnowledgeRecord() across all 5 verification dimensions.
 * 5. MANDATORY REJECTION REASON:
 *    - Any rejected record MUST provide a substantive rejectionReason.
 * 6. IMMUTABLE REVISION HISTORY:
 *    - Every status transition creates an immutable KnowledgeRevision snapshot with
 *      strictly incrementing version (version = previousVersion + 1).
 * 7. REAL-TIME CACHE SYNCHRONIZATION:
 *    - Approving a record immediately injects it into VerifiedKnowledgeService.
 *    - Deprecating or rejecting a record immediately evicts it from memory cache.
 * 8. SAFE STAGING STORAGE:
 *    - Stores staged review data in a safe local store without mutating production Firestore.
 */

import {
  VerifiedKnowledgeRecord,
  KnowledgeReviewStatus,
  HumanReviewDecision,
  KnowledgeRevision,
  SuggestionPromotionPayload,
  ReviewActionPayload,
  KnowledgeReviewErrorCode,
  ReviewerRole,
} from '../types/knowledge';
import {
  validateVerifiedKnowledgeRecord,
  isPublishableKnowledgeRecord,
  fromTaxonomyEntry,
} from '../taxonomy/KnowledgeValidator';
import { V1_WASTE_TAXONOMY_MATRIX } from '../taxonomy/V1TaxonomyMatrix';
import { verifiedKnowledgeService } from './VerifiedKnowledgeService';
import { AUTHORIZED_PLATFORM_OWNER_EMAIL } from '../config/platformOwner';

export const AUTHORIZED_ADMIN_EMAIL = AUTHORIZED_PLATFORM_OWNER_EMAIL;

export class KnowledgeReviewError extends Error {
  public code: KnowledgeReviewErrorCode;
  public details?: any;

  constructor(code: KnowledgeReviewErrorCode, message: string, details?: any) {
    super(`[${code}] ${message}`);
    this.name = 'KnowledgeReviewError';
    this.code = code;
    this.details = details;
  }
}

export interface IKnowledgeReviewService {
  getAllRecords(status?: KnowledgeReviewStatus): Promise<VerifiedKnowledgeRecord[]>;
  getRecordById(recordId: string): Promise<VerifiedKnowledgeRecord | null>;
  getRevisions(recordId: string): Promise<KnowledgeRevision[]>;
  promoteSuggestion(
    payload: SuggestionPromotionPayload,
    curator: { uid: string; email?: string; role: ReviewerRole }
  ): Promise<{ record: VerifiedKnowledgeRecord; revision: KnowledgeRevision }>;
  approveRecord(
    recordId: string,
    decision: HumanReviewDecision,
    modifiedFields?: Partial<VerifiedKnowledgeRecord>
  ): Promise<{ record: VerifiedKnowledgeRecord; revision: KnowledgeRevision }>;
  rejectRecord(
    recordId: string,
    decision: HumanReviewDecision
  ): Promise<{ record: VerifiedKnowledgeRecord; revision: KnowledgeRevision }>;
  deprecateRecord(
    recordId: string,
    decision: HumanReviewDecision
  ): Promise<{ record: VerifiedKnowledgeRecord; revision: KnowledgeRevision }>;
  resetForTesting(): void;
}

export class KnowledgeReviewService implements IKnowledgeReviewService {
  private static instance: KnowledgeReviewService | null = null;

  // Staged Knowledge Store: recordId -> VerifiedKnowledgeRecord
  private recordsStore: Map<string, VerifiedKnowledgeRecord> = new Map();
  // Immutable Audit Revisions: recordId -> KnowledgeRevision[]
  private revisionsStore: Map<string, KnowledgeRevision[]> = new Map();
  private isInitialized: boolean = false;

  constructor() {
    this.initializeBaselineStaging();
  }

  public static getInstance(): KnowledgeReviewService {
    if (!KnowledgeReviewService.instance) {
      KnowledgeReviewService.instance = new KnowledgeReviewService();
    }
    return KnowledgeReviewService.instance;
  }

  /**
   * Initializes staging store with items requiring verification from the baseline taxonomy
   * so reviewers have meaningful items to inspect immediately.
   */
  private initializeBaselineStaging(): void {
    if (this.isInitialized) return;

    for (const entry of V1_WASTE_TAXONOMY_MATRIX) {
      const record = fromTaxonomyEntry(entry, 'swm2026_staging_curator');
      this.recordsStore.set(record.id, record);

      // Record initial revision v1
      const initialRev: KnowledgeRevision = {
        id: `v1`,
        knowledgeId: record.id,
        version: record.provenance.version || 1,
        decision: record.provenance.reviewDecision.decision,
        reviewStatus: record.reviewStatus,
        reviewerUid: record.provenance.reviewerUid,
        reviewerEmail: record.provenance.reviewerEmail,
        reviewerRole: record.provenance.reviewerRole,
        reviewedAt: record.provenance.createdAt,
        reviewNotes: record.provenance.reviewDecision.reviewNotes,
        rejectionReason: record.provenance.reviewDecision.rejectionReason,
        reviewDecision: record.provenance.reviewDecision,
        changeSummary: 'Initial baseline staging import',
        snapshot: JSON.parse(JSON.stringify(record)),
      };
      this.revisionsStore.set(record.id, [initialRev]);
    }

    this.isInitialized = true;
  }

  /**
   * Validates whether the reviewer identity is authorized.
   */
  public isAuthorizedReviewer(reviewer: {
    uid?: string;
    reviewerUid?: string;
    email?: string;
    reviewerEmail?: string;
    role?: ReviewerRole;
    reviewerRole?: ReviewerRole;
  }): boolean {
    if (!reviewer) return false;
    const email = reviewer.email || reviewer.reviewerEmail;
    const role = reviewer.role || reviewer.reviewerRole;
    const emailMatch = email && email.toLowerCase().trim() === AUTHORIZED_ADMIN_EMAIL;
    const roleMatch = role === 'PRODUCT_OWNER' || role === 'TAXONOMY_ADMIN';
    return Boolean(emailMatch || roleMatch);
  }

  /**
   * Asserts reviewer authorization, throwing UNAUTHORIZED_REVIEWER if failed.
   */
  private assertAuthorized(reviewer: {
    uid?: string;
    reviewerUid?: string;
    email?: string;
    reviewerEmail?: string;
    role?: ReviewerRole;
    reviewerRole?: ReviewerRole;
  }): void {
    if (!this.isAuthorizedReviewer(reviewer)) {
      throw new KnowledgeReviewError(
        'UNAUTHORIZED_REVIEWER',
        `Reviewer identity is not authorized. Access restricted to product owner (${AUTHORIZED_ADMIN_EMAIL}) or authorized taxonomy admins.`
      );
    }
  }

  /**
   * Retrieves all records, optionally filtered by review status.
   */
  public async getAllRecords(status?: KnowledgeReviewStatus): Promise<VerifiedKnowledgeRecord[]> {
    const list = Array.from(this.recordsStore.values());
    if (!status) return list;
    return list.filter((r) => r.reviewStatus === status);
  }

  /**
   * Retrieves a single record by its ID.
   */
  public async getRecordById(recordId: string): Promise<VerifiedKnowledgeRecord | null> {
    const record = this.recordsStore.get(recordId);
    return record ? JSON.parse(JSON.stringify(record)) : null;
  }

  /**
   * Retrieves full revision history for a record in chronological order.
   */
  public async getRevisions(recordId: string): Promise<KnowledgeRevision[]> {
    const revisions = this.revisionsStore.get(recordId) || [];
    return JSON.parse(JSON.stringify(revisions));
  }

  /**
   * Promotes a raw user improvement suggestion into a PENDING_REVIEW draft knowledge record.
   * Links back to the original suggestion ID and records submitter metadata.
   */
  public async promoteSuggestion(
    payload: SuggestionPromotionPayload,
    curator: { uid: string; email?: string; role: ReviewerRole }
  ): Promise<{ record: VerifiedKnowledgeRecord; revision: KnowledgeRevision }> {
    this.assertAuthorized(curator);

    const recordId = payload.draftRecord.id || `vk_${payload.draftRecord.category}_${Date.now()}`;
    if (this.recordsStore.has(recordId)) {
      throw new KnowledgeReviewError(
        'VERSION_CONFLICT',
        `A knowledge record with ID '${recordId}' already exists.`
      );
    }

    const nowIso = new Date().toISOString();

    const pendingDecision: HumanReviewDecision = {
      reviewerUid: curator.uid,
      reviewerEmail: curator.email || AUTHORIZED_ADMIN_EMAIL,
      reviewerRole: curator.role,
      decision: 'PENDING',
      reviewedAt: nowIso,
      reviewNotes: `Promoted from suggestion '${payload.suggestionId}' for expert verification.`,
    };

    const draftRecord: VerifiedKnowledgeRecord = {
      id: recordId,
      reviewStatus: 'PENDING_REVIEW',
      identity: {
        id: recordId,
        category: payload.draftRecord.category,
        canonicalName: payload.draftRecord.canonicalName,
        aliases: payload.draftRecord.aliases,
        description: payload.draftRecord.description,
      },
      material: {
        primaryMaterial: payload.draftRecord.primaryMaterial,
        secondaryMaterials: payload.draftRecord.secondaryMaterials || [],
        isCompositeOrMultiLayer: Boolean(payload.draftRecord.isCompositeOrMultiLayer),
        possibleConditions: payload.draftRecord.possibleConditions || ['clean', 'dry'],
      },
      classification: {
        assignedStream: payload.draftRecord.assignedStream,
        resolutionStatus: payload.draftRecord.resolutionStatus,
        safetyStatus: payload.draftRecord.safetyStatus,
        safetyCheckNote: payload.draftRecord.safetyCheckNote,
        deterministicRuleId: payload.draftRecord.deterministicRuleId,
        itemSpecificPathway: payload.draftRecord.itemSpecificPathway,
        ruleCitation: payload.draftRecord.regulatoryCitation,
      },
      handling: {
        preparationSteps: payload.draftRecord.preparationSteps,
        disposalGuidance: payload.draftRecord.disposalGuidance,
      },
      availability: {
        availabilityStatus: 'RULE_SUPPORTED',
        isLocalServiceVerified: false,
      },
      provenance: {
        sourceEvidence: {
          source: payload.draftRecord.source || (payload.suggestionId.startsWith('sug_ai') ? 'AI_INFERENCE' : 'USER_REPORTED'),
          sourceStatus: 'REQUIRES_VERIFICATION',
          regulatoryCitation: payload.draftRecord.regulatoryCitation,
          regulatorySourceTitle: payload.draftRecord.regulatorySourceTitle,
          sourceUrl: payload.draftRecord.sourceUrl,
          originalSuggestionId: payload.suggestionId,
          originalFeedbackCategory: payload.category,
          submittedByUid: payload.submittedByUid,
          submittedByEmail: payload.submittedByEmail,
        },
        reviewDecision: pendingDecision,
        source: payload.draftRecord.source || (payload.suggestionId.startsWith('sug_ai') ? 'AI_INFERENCE' : 'USER_REPORTED'),
        sourceStatus: 'REQUIRES_VERIFICATION',
        reviewerUid: curator.uid,
        reviewerId: curator.uid,
        reviewerEmail: curator.email || AUTHORIZED_ADMIN_EMAIL,
        reviewerRole: curator.role,
        verifiedAt: nowIso,
        regulatoryCitation: payload.draftRecord.regulatoryCitation,
        regulatorySourceTitle: payload.draftRecord.regulatorySourceTitle,
        sourceUrl: payload.draftRecord.sourceUrl,
        originalSuggestionId: payload.suggestionId,
        originalFeedbackCategory: payload.category,
        submittedByUid: payload.submittedByUid,
        submittedByEmail: payload.submittedByEmail,
        version: 1,
        createdAt: nowIso,
        updatedAt: nowIso,
      },
    };

    // Store draft record
    this.recordsStore.set(recordId, draftRecord);

    // Create initial revision v1
    const revision: KnowledgeRevision = {
      id: `v1`,
      knowledgeId: recordId,
      version: 1,
      decision: 'PENDING',
      reviewStatus: 'PENDING_REVIEW',
      reviewerUid: curator.uid,
      reviewerEmail: curator.email || AUTHORIZED_ADMIN_EMAIL,
      reviewerRole: curator.role,
      reviewedAt: nowIso,
      reviewNotes: pendingDecision.reviewNotes,
      reviewDecision: pendingDecision,
      changeSummary: `Promoted from suggestion '${payload.suggestionId}' to PENDING_REVIEW draft.`,
      snapshot: JSON.parse(JSON.stringify(draftRecord)),
    };

    this.revisionsStore.set(recordId, [revision]);

    return { record: draftRecord, revision };
  }

  /**
   * Approves a knowledge record and publishes it to active knowledge lookups.
   *
   * Rigorous Enforcements:
   * 1. Reviewer identity check.
   * 2. Self-approval guard (reviewerUid !== submittedByUid).
   * 3. AI inference guard (requires independent regulatory citation/evidence).
   * 4. Strict schema validation via validateVerifiedKnowledgeRecord().
   * 5. Strict publication gating via isPublishableKnowledgeRecord().
   * 6. Strictly incrementing version and immutable revision log.
   * 7. Instant cache injection in VerifiedKnowledgeService.
   */
  public async approveRecord(
    recordId: string,
    decision: HumanReviewDecision,
    modifiedFields?: Partial<VerifiedKnowledgeRecord>
  ): Promise<{ record: VerifiedKnowledgeRecord; revision: KnowledgeRevision }> {
    this.assertAuthorized(decision);

    const existing = this.recordsStore.get(recordId);
    if (!existing) {
      throw new KnowledgeReviewError('RECORD_NOT_FOUND', `Record '${recordId}' was not found.`);
    }

    if (existing.reviewStatus === 'DEPRECATED') {
      throw new KnowledgeReviewError(
        'INVALID_STATUS_TRANSITION',
        `Deprecated record '${recordId}' cannot be directly approved. Create a new revision draft first.`
      );
    }

    // 1. SELF-APPROVAL CHECK
    const submittedByUid = existing.provenance.sourceEvidence.submittedByUid || existing.provenance.submittedByUid;
    const submittedByEmail = existing.provenance.sourceEvidence.submittedByEmail || existing.provenance.submittedByEmail;

    if (submittedByUid && submittedByUid === decision.reviewerUid) {
      throw new KnowledgeReviewError(
        'SELF_APPROVAL_VIOLATION',
        `Self-approval violation: Reviewer UID '${decision.reviewerUid}' matches suggestion submitter UID. Another reviewer must verify this item.`
      );
    }

    if (
      submittedByEmail &&
      decision.reviewerEmail &&
      submittedByEmail.toLowerCase().trim() === decision.reviewerEmail.toLowerCase().trim()
    ) {
      throw new KnowledgeReviewError(
        'SELF_APPROVAL_VIOLATION',
        `Self-approval violation: Reviewer email '${decision.reviewerEmail}' matches suggestion submitter email. Another reviewer must verify this item.`
      );
    }

    // 2. AI INFERENCE GUARD
    const source = existing.provenance.sourceEvidence.source;
    const effectiveCitation =
      modifiedFields?.classification?.ruleCitation ||
      modifiedFields?.provenance?.sourceEvidence?.regulatoryCitation ||
      existing.classification.ruleCitation ||
      existing.provenance.sourceEvidence.regulatoryCitation ||
      existing.provenance.regulatoryCitation;

    const isLocalServiceVerified =
      modifiedFields?.availability?.isLocalServiceVerified ?? existing.availability.isLocalServiceVerified;

    if (source === 'AI_INFERENCE') {
      const hasIndependentStatutoryCitation =
        effectiveCitation &&
        typeof effectiveCitation === 'string' &&
        effectiveCitation.trim().length >= 5 &&
        !effectiveCitation.toLowerCase().includes('ai observation') &&
        !effectiveCitation.toLowerCase().includes('gemini inference');

      if (!hasIndependentStatutoryCitation && !isLocalServiceVerified) {
        throw new KnowledgeReviewError(
          'AI_INFERENCE_WITHOUT_EVIDENCE',
          `AI_INFERENCE record cannot be approved without independent authoritative regulatory citation or verified local service documentation.`
        );
      }
    }

    // 3. COMPOSE CANDIDATE APPROVED RECORD
    const nowIso = decision.reviewedAt || new Date().toISOString();
    const newVersion = (existing.provenance.version || 1) + 1;

    const approvedDecision: HumanReviewDecision = {
      reviewerUid: decision.reviewerUid,
      reviewerEmail: decision.reviewerEmail || AUTHORIZED_ADMIN_EMAIL,
      reviewerRole: decision.reviewerRole,
      decision: 'APPROVED',
      reviewedAt: nowIso,
      reviewNotes: decision.reviewNotes || 'Approved by authorized human reviewer.',
    };

    const candidate: VerifiedKnowledgeRecord = {
      ...existing,
      ...modifiedFields,
      reviewStatus: 'APPROVED',
      identity: {
        ...existing.identity,
        ...(modifiedFields?.identity || {}),
      },
      material: {
        ...existing.material,
        ...(modifiedFields?.material || {}),
      },
      classification: {
        ...existing.classification,
        ...(modifiedFields?.classification || {}),
      },
      handling: {
        ...existing.handling,
        ...(modifiedFields?.handling || {}),
      },
      availability: {
        ...existing.availability,
        ...(modifiedFields?.availability || {}),
      },
      provenance: {
        ...existing.provenance,
        sourceEvidence: {
          ...existing.provenance.sourceEvidence,
          ...(modifiedFields?.provenance?.sourceEvidence || {}),
          regulatoryCitation: effectiveCitation,
        },
        reviewDecision: approvedDecision,
        sourceStatus: 'AUTHORITATIVE',
        reviewerUid: decision.reviewerUid,
        reviewerId: decision.reviewerUid,
        reviewerEmail: decision.reviewerEmail || AUTHORIZED_ADMIN_EMAIL,
        reviewerRole: decision.reviewerRole,
        verifiedAt: nowIso,
        regulatoryCitation: effectiveCitation,
        version: newVersion,
        updatedAt: nowIso,
      },
    };

    // 4. SCHEMA VALIDATION
    const schemaValidation = validateVerifiedKnowledgeRecord(candidate);
    if (!schemaValidation.isValid) {
      throw new KnowledgeReviewError(
        'SCHEMA_VALIDATION_FAILED',
        `Record fails schema validation: ${schemaValidation.errors.map((e) => `${e.field}: ${e.message}`).join(', ')}`,
        schemaValidation.errors
      );
    }

    // 5. PUBLICATION GATE
    if (!isPublishableKnowledgeRecord(candidate)) {
      throw new KnowledgeReviewError(
        'PUBLICATION_GATE_FAILED',
        `Record fails publication gate across 5 dimensions or lacks required national citations.`
      );
    }

    // 6. PERSIST RECORD & IMMUTABLE REVISION
    this.recordsStore.set(recordId, candidate);

    const revision: KnowledgeRevision = {
      id: `v${newVersion}`,
      knowledgeId: recordId,
      version: newVersion,
      decision: 'APPROVED',
      reviewStatus: 'APPROVED',
      reviewerUid: decision.reviewerUid,
      reviewerEmail: decision.reviewerEmail || AUTHORIZED_ADMIN_EMAIL,
      reviewerRole: decision.reviewerRole,
      reviewedAt: nowIso,
      reviewNotes: decision.reviewNotes,
      reviewDecision: decision,
      changeSummary: decision.reviewNotes || `Approved and published by reviewer ${decision.reviewerUid}`,
      previousVersion: existing.provenance.version,
      snapshot: JSON.parse(JSON.stringify(candidate)),
    };

    const existingRevisions = this.revisionsStore.get(recordId) || [];
    existingRevisions.push(revision);
    this.revisionsStore.set(recordId, existingRevisions);

    // 7. REAL-TIME CACHE SYNCHRONIZATION
    verifiedKnowledgeService.addApprovedRecord(candidate);

    return { record: candidate, revision };
  }

  /**
   * Rejects a knowledge record with a mandatory explanation.
   * Evicts the record from active knowledge lookup if it was previously cached.
   */
  public async rejectRecord(
    recordId: string,
    decision: HumanReviewDecision
  ): Promise<{ record: VerifiedKnowledgeRecord; revision: KnowledgeRevision }> {
    this.assertAuthorized(decision);

    const existing = this.recordsStore.get(recordId);
    if (!existing) {
      throw new KnowledgeReviewError('RECORD_NOT_FOUND', `Record '${recordId}' was not found.`);
    }

    const rejectionReason = decision.rejectionReason?.trim();
    if (!rejectionReason || rejectionReason.length < 5) {
      throw new KnowledgeReviewError(
        'MISSING_REJECTION_REASON',
        `A substantive rejectionReason (at least 5 characters) is mandatory when rejecting a record.`
      );
    }

    const nowIso = decision.reviewedAt || new Date().toISOString();
    const newVersion = (existing.provenance.version || 1) + 1;

    const rejectedDecision: HumanReviewDecision = {
      reviewerUid: decision.reviewerUid,
      reviewerEmail: decision.reviewerEmail || AUTHORIZED_ADMIN_EMAIL,
      reviewerRole: decision.reviewerRole,
      decision: 'REJECTED',
      reviewedAt: nowIso,
      rejectionReason,
      reviewNotes: decision.reviewNotes,
    };

    const rejectedRecord: VerifiedKnowledgeRecord = {
      ...existing,
      reviewStatus: 'REJECTED',
      provenance: {
        ...existing.provenance,
        reviewDecision: rejectedDecision,
        rejectionReason,
        reviewerUid: decision.reviewerUid,
        reviewerId: decision.reviewerUid,
        reviewerEmail: decision.reviewerEmail || AUTHORIZED_ADMIN_EMAIL,
        reviewerRole: decision.reviewerRole,
        verifiedAt: nowIso,
        version: newVersion,
        updatedAt: nowIso,
      },
    };

    this.recordsStore.set(recordId, rejectedRecord);

    const revision: KnowledgeRevision = {
      id: `v${newVersion}`,
      revisionId: `rev_${recordId}_v${newVersion}`,
      knowledgeId: recordId,
      recordId,
      version: newVersion,
      decision: 'REJECTED',
      reviewStatus: 'REJECTED',
      reviewerUid: decision.reviewerUid,
      reviewerEmail: decision.reviewerEmail || AUTHORIZED_ADMIN_EMAIL,
      reviewerRole: decision.reviewerRole,
      reviewedAt: nowIso,
      timestamp: nowIso,
      reviewNotes: decision.reviewNotes,
      rejectionReason: rejectionReason,
      reviewDecision: rejectedDecision,
      snapshot: JSON.parse(JSON.stringify(rejectedRecord)),
      changeSummary: `Rejected: ${rejectionReason}`,
      previousVersion: existing.provenance.version,
    };

    const existingRevisions = this.revisionsStore.get(recordId) || [];
    existingRevisions.push(revision);
    this.revisionsStore.set(recordId, existingRevisions);

    // Evict from active published knowledge lookup
    verifiedKnowledgeService.evictRecord(recordId);

    return { record: rejectedRecord, revision };
  }

  /**
   * Deprecates an approved knowledge record (e.g. replaced by newer municipal guideline).
   * Immediately evicts the record from published knowledge lookups.
   */
  public async deprecateRecord(
    recordId: string,
    decision: HumanReviewDecision
  ): Promise<{ record: VerifiedKnowledgeRecord; revision: KnowledgeRevision }> {
    this.assertAuthorized(decision);

    const existing = this.recordsStore.get(recordId);
    if (!existing) {
      throw new KnowledgeReviewError('RECORD_NOT_FOUND', `Record '${recordId}' was not found.`);
    }

    const nowIso = decision.reviewedAt || new Date().toISOString();
    const newVersion = (existing.provenance.version || 1) + 1;

    const deprecateDecision: HumanReviewDecision = {
      reviewerUid: decision.reviewerUid,
      reviewerEmail: decision.reviewerEmail || AUTHORIZED_ADMIN_EMAIL,
      reviewerRole: decision.reviewerRole,
      decision: 'REJECTED',
      reviewedAt: nowIso,
      reviewNotes: decision.reviewNotes || 'Deprecated from active published knowledge.',
      rejectionReason: decision.reviewNotes || 'Deprecated record',
    };

    const deprecatedRecord: VerifiedKnowledgeRecord = {
      ...existing,
      reviewStatus: 'DEPRECATED',
      provenance: {
        ...existing.provenance,
        reviewDecision: deprecateDecision,
        reviewerUid: decision.reviewerUid,
        reviewerId: decision.reviewerUid,
        reviewerEmail: decision.reviewerEmail || AUTHORIZED_ADMIN_EMAIL,
        reviewerRole: decision.reviewerRole,
        verifiedAt: nowIso,
        version: newVersion,
        updatedAt: nowIso,
      },
    };

    this.recordsStore.set(recordId, deprecatedRecord);

    const revision: KnowledgeRevision = {
      id: `v${newVersion}`,
      revisionId: `rev_${recordId}_v${newVersion}`,
      knowledgeId: recordId,
      recordId,
      version: newVersion,
      decision: 'DEPRECATED',
      reviewStatus: 'DEPRECATED',
      reviewerUid: decision.reviewerUid,
      reviewerEmail: decision.reviewerEmail || AUTHORIZED_ADMIN_EMAIL,
      reviewerRole: decision.reviewerRole,
      reviewedAt: nowIso,
      timestamp: nowIso,
      reviewNotes: decision.reviewNotes,
      reviewDecision: deprecateDecision,
      snapshot: JSON.parse(JSON.stringify(deprecatedRecord)),
      changeSummary: decision.reviewNotes || 'Deprecated from active knowledge',
      previousVersion: existing.provenance.version,
    };

    const existingRevisions = this.revisionsStore.get(recordId) || [];
    existingRevisions.push(revision);
    this.revisionsStore.set(recordId, existingRevisions);

    // Evict from active published cache
    verifiedKnowledgeService.evictRecord(recordId);

    return { record: deprecatedRecord, revision };
  }

  /**
   * Resets staging store to clean initial state for test suites.
   */
  public resetForTesting(): void {
    this.recordsStore.clear();
    this.revisionsStore.clear();
    this.isInitialized = false;
    this.initializeBaselineStaging();
  }
}

export const knowledgeReviewService = KnowledgeReviewService.getInstance();
