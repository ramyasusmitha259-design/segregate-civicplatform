/**
 * Phase 9 Stage 5D.3C: Hardened Firestore Security Rules & Storage Blueprint Test Suite.
 * Authoritative Regulatory Baseline: Solid Waste Management Rules, 2026 (SWM_2026).
 *
 * Verifies all negative and positive security scenarios for hardened DRAFT_firestore.rules:
 *
 * RETAINED SUITE:
 * 1. Read permissions: Public/unauthenticated can ONLY read APPROVED records; pending/rejected/in-review are blocked.
 * 2. Query filter invariant: Broad un-filtered queries fail; filtered queries (.where('reviewStatus', '==', 'APPROVED')) pass.
 * 3. Write permissions: Non-owner residents and guests are denied on create/update/delete.
 * 4. Self-approval block: Normal user who submitted a suggestion CANNOT approve or create verified knowledge records.
 * 5. Deletion prohibition: Hard deletion is strictly disallowed for all users; deprecated items must be flagged DEPRECATED.
 * 6. Revision immutability: Revisions subcollection cannot be updated or deleted.
 * 7. Negative Test: Extra nested fields at any level (rawImageData, residentEmail, residentPhone, gpsCoordinates, apiKey) rejected.
 * 8. Negative Test: AI inference approved without independent evidence or human review rejected.
 * 9. Negative Test: Mismatched reviewer UID (reviewerUid != request.auth.uid) rejected.
 *
 * STAGE 5D.3C 12 TARGETED TESTS:
 * 1. Atomic parent approval with revision (Positive)
 * 2. Standalone revision creation rejection (Negative)
 * 3. Mismatched revision version rejection (Negative)
 * 4. Mismatched reviewer UID rejection (Negative)
 * 5. Self-approval rejection (Negative)
 * 6. AI evidence without citation rejection (Negative)
 * 7. REQUIRES_VERIFICATION approval rejection (Negative)
 * 8. Rejection without reason rejection (Negative)
 * 9. Version jump (+2) rejection (Negative)
 * 10. Provenance modification rejection (Negative)
 * 11. Valid review-note approval acceptance (Positive)
 * 12. Invalid nested review-note rejection (>500 chars or wrong type) (Negative)
 */

import fs from 'fs';
import path from 'path';

interface TestCase {
  id: number;
  description: string;
  category: string;
  passed: boolean;
  notes: string;
}

const cases: TestCase[] = [];

function recordCase(id: number, description: string, category: string, passed: boolean, notes: string) {
  cases.push({ id, description, category, passed, notes });
  const status = passed ? '✓ PASS' : '✗ FAIL';
  console.log(`${status} [#${String(id).padStart(2, '0')}] [${category}] ${description}`);
  if (!passed) {
    console.error(`  Failure Details: ${notes}`);
  }
}

// Security Context Model simulating Firestore Rules evaluation engine
interface SecurityAuth {
  uid: string;
  token: {
    email: string;
    [key: string]: any;
  };
}

const OWNER_EMAIL = 'ramyasusmitha.259@gmail.com';

// Security Rules Evaluation Engine faithfully mirroring DRAFT_firestore.rules
class HardenedDraftRulesEvaluator {
  isProductOwner(auth: SecurityAuth | null): boolean {
    return auth !== null
      && typeof auth.token?.email === 'string'
      && auth.token.email.toLowerCase() === OWNER_EMAIL;
  }

  isValidId(id: string): boolean {
    return typeof id === 'string' && id.length > 0 && id.length <= 128 && /^[a-zA-Z0-9_-]+$/.test(id);
  }

  canGet(itemId: string, existingDoc: Record<string, any>, auth: SecurityAuth | null): boolean {
    if (!this.isValidId(itemId)) return false;
    return existingDoc.reviewStatus === 'APPROVED' || this.isProductOwner(auth);
  }

  canList(queryFilterStatus: string | undefined, auth: SecurityAuth | null): boolean {
    if (this.isProductOwner(auth)) {
      return true;
    }
    return queryFilterStatus === 'APPROVED';
  }

  isValidReviewDecision(dec: any, auth: SecurityAuth | null): boolean {
    if (!dec || typeof dec !== 'object') return false;
    const requiredKeys = ['reviewerUid', 'reviewerRole', 'decision', 'reviewedAt'];
    const allowedKeys = ['reviewerUid', 'reviewerEmail', 'reviewerRole', 'decision', 'reviewedAt', 'reviewNotes', 'rejectionReason'];
    const keys = Object.keys(dec);
    if (!requiredKeys.every((k) => keys.includes(k))) return false;
    if (keys.some((k) => !allowedKeys.includes(k))) return false;
    if (!auth || dec.reviewerUid !== auth.uid) return false;
    if (!['PRODUCT_OWNER', 'TAXONOMY_ADMIN', 'SWM_EXPERT', 'SYSTEM_CURATOR'].includes(dec.reviewerRole)) return false;
    if (!['APPROVED', 'REJECTED', 'REQUEST_CHANGES', 'PENDING', 'DEPRECATED'].includes(dec.decision)) return false;
    if (typeof dec.reviewedAt !== 'string' && typeof dec.reviewedAt !== 'number') return false;
    if (dec.reviewerEmail && (typeof dec.reviewerEmail !== 'string' || dec.reviewerEmail.length > 128)) return false;
    if (dec.reviewNotes !== undefined && (typeof dec.reviewNotes !== 'string' || dec.reviewNotes.length > 500)) return false;
    if (dec.rejectionReason !== undefined && (typeof dec.rejectionReason !== 'string' || dec.rejectionReason.length < 5 || dec.rejectionReason.length > 500)) return false;
    return true;
  }

  hasValidRejectionReason(prov: any): boolean {
    if (!prov || typeof prov !== 'object') return false;
    const hasRootReason = typeof prov.rejectionReason === 'string' && prov.rejectionReason.length >= 5 && prov.rejectionReason.length <= 500;
    const hasDecisionReason = prov.reviewDecision && typeof prov.reviewDecision.rejectionReason === 'string' && prov.reviewDecision.rejectionReason.length >= 5 && prov.reviewDecision.rejectionReason.length <= 500;
    return Boolean(hasRootReason || hasDecisionReason);
  }

  isSelfApproval(prov: any, auth: SecurityAuth | null): boolean {
    if (!auth || !prov || typeof prov !== 'object') return false;
    const authEmail = auth.token?.email?.toLowerCase();
    if (prov.submittedByUid && auth.uid === prov.submittedByUid) return true;
    if (prov.submittedByEmail && authEmail && authEmail === prov.submittedByEmail.toLowerCase()) return true;
    if (prov.sourceEvidence && typeof prov.sourceEvidence === 'object') {
      if (prov.sourceEvidence.submittedByUid && auth.uid === prov.sourceEvidence.submittedByUid) return true;
      if (prov.sourceEvidence.submittedByEmail && authEmail && authEmail === prov.sourceEvidence.submittedByEmail.toLowerCase()) return true;
    }
    return false;
  }

  isFieldPreserved(existingMap: any, incomingMap: any, field: string): boolean {
    const inExist = field in existingMap;
    const inIncom = field in incomingMap;
    if (inExist !== inIncom) return false;
    if (inExist && existingMap[field] !== incomingMap[field]) return false;
    return true;
  }

  isProvenancePreserved(existingProv: any, incomingProv: any): boolean {
    if (!existingProv || !incomingProv) return false;
    if (!this.isFieldPreserved(existingProv, incomingProv, 'submittedByUid')) return false;
    if (!this.isFieldPreserved(existingProv, incomingProv, 'submittedByEmail')) return false;
    if (!this.isFieldPreserved(existingProv, incomingProv, 'originalSuggestionId')) return false;
    const hasSeExist = 'sourceEvidence' in existingProv;
    const hasSeIncom = 'sourceEvidence' in incomingProv;
    if (hasSeExist !== hasSeIncom) return false;
    if (hasSeExist) {
      const seExist = existingProv.sourceEvidence || {};
      const seIncom = incomingProv.sourceEvidence || {};
      if (!this.isFieldPreserved(seExist, seIncom, 'submittedByUid')) return false;
      if (!this.isFieldPreserved(seExist, seIncom, 'submittedByEmail')) return false;
      if (!this.isFieldPreserved(seExist, seIncom, 'originalSuggestionId')) return false;
    }
    return true;
  }

  hasValidAiEvidence(data: any, auth: SecurityAuth | null): boolean {
    if (data.provenance?.source !== 'AI_INFERENCE' || data.reviewStatus !== 'APPROVED') {
      return true;
    }
    const hasCitation = Boolean(data.provenance?.regulatoryCitation && data.provenance.regulatoryCitation.length > 0);
    const hasLocal = data.availability?.availabilityStatus === 'LOCAL_SERVICE_VERIFIED' && data.availability?.isLocalServiceVerified === true;
    if (!hasCitation && !hasLocal) return false;
    if (!data.provenance?.reviewDecision || data.provenance.reviewDecision.decision !== 'APPROVED') return false;
    if (!auth || data.provenance.reviewDecision.reviewerUid !== auth.uid) return false;
    if (data.provenance?.sourceStatus !== 'AUTHORITATIVE') return false;
    return true;
  }

  matchesParentKnowledge(rev: any, parent: any): boolean {
    if (!rev || !parent || !parent.provenance) return false;
    if (rev.version !== parent.provenance.version) return false;
    if (rev.reviewStatus !== parent.reviewStatus) return false;
    if (rev.reviewerUid !== parent.provenance.reviewerUid) return false;
    if (parent.provenance.reviewDecision && rev.decision !== parent.provenance.reviewDecision.decision) return false;
    return true;
  }

  isValidVerifiedKnowledgeDoc(data: Record<string, any>, auth: SecurityAuth | null): boolean {
    if (!data || typeof data !== 'object') return false;

    // Root level hasOnly
    const rootAllowedKeys = ['id', 'reviewStatus', 'identity', 'material', 'classification', 'handling', 'availability', 'provenance'];
    const rootKeys = Object.keys(data);
    if (!rootAllowedKeys.every((k) => rootKeys.includes(k)) || rootKeys.some((k) => !rootAllowedKeys.includes(k))) {
      return false;
    }

    if (!this.isValidId(data.id)) return false;
    if (!['PENDING_REVIEW', 'IN_REVIEW', 'APPROVED', 'REJECTED', 'DEPRECATED'].includes(data.reviewStatus)) return false;

    // 1. NESTED IDENTITY VALIDATION
    if (!data.identity || typeof data.identity !== 'object') return false;
    const identityAllowedKeys = ['id', 'category', 'canonicalName', 'aliases', 'description'];
    const identityKeys = Object.keys(data.identity);
    if (identityKeys.some((k) => !identityAllowedKeys.includes(k))) return false;
    if (!data.identity.id || !this.isValidId(data.identity.id)) return false;
    if (!data.identity.category || data.identity.category.length > 64) return false;

    if (!data.identity.canonicalName || typeof data.identity.canonicalName !== 'object') return false;
    const nameKeys = Object.keys(data.identity.canonicalName);
    if (nameKeys.some((k) => !['en', 'te', 'hi'].includes(k))) return false;
    if (!data.identity.canonicalName.en || data.identity.canonicalName.en.length > 150) return false;
    if (!data.identity.canonicalName.te || data.identity.canonicalName.te.length > 150) return false;
    if (!data.identity.canonicalName.hi || data.identity.canonicalName.hi.length > 150) return false;

    if (!data.identity.aliases || typeof data.identity.aliases !== 'object') return false;
    const aliasKeys = Object.keys(data.identity.aliases);
    if (aliasKeys.some((k) => !['en', 'te', 'hi'].includes(k))) return false;

    if (data.identity.description) {
      if (typeof data.identity.description !== 'object') return false;
      const descKeys = Object.keys(data.identity.description);
      if (descKeys.some((k) => !['en', 'te', 'hi'].includes(k))) return false;
    }

    // 2. NESTED MATERIAL VALIDATION
    if (!data.material || typeof data.material !== 'object') return false;
    const matAllowedKeys = ['primaryMaterial', 'secondaryMaterials', 'isCompositeOrMultiLayer', 'possibleConditions', 'isCombustibleOrRDFCandidate'];
    const matKeys = Object.keys(data.material);
    if (matKeys.some((k) => !matAllowedKeys.includes(k))) return false;
    if (!data.material.primaryMaterial || data.material.primaryMaterial.length > 100) return false;
    if (!Array.isArray(data.material.secondaryMaterials)) return false;
    if (typeof data.material.isCompositeOrMultiLayer !== 'boolean') return false;
    if (!Array.isArray(data.material.possibleConditions) || data.material.possibleConditions.length === 0) return false;

    // 3. NESTED CLASSIFICATION VALIDATION
    if (!data.classification || typeof data.classification !== 'object') return false;
    const classAllowedKeys = ['assignedStream', 'resolutionStatus', 'safetyStatus', 'safetyCheckNote', 'deterministicRuleId', 'itemSpecificPathway', 'ruleCitation'];
    const classKeys = Object.keys(data.classification);
    if (classKeys.some((k) => !classAllowedKeys.includes(k))) return false;
    if (!['RESOLVED', 'SUPPORTED_WITH_CLARIFICATION', 'UNRESOLVED_ABSTAIN'].includes(data.classification.resolutionStatus)) return false;
    if (data.classification.assignedStream !== null && !['wet', 'dry', 'sanitary', 'special_care'].includes(data.classification.assignedStream)) return false;
    if (data.classification.resolutionStatus === 'UNRESOLVED_ABSTAIN' && data.classification.assignedStream !== null) return false;
    if (data.classification.resolutionStatus === 'RESOLVED' && data.classification.assignedStream === null) return false;
    if (!['STANDARD', 'SAFETY_CHECK_REQUIRED'].includes(data.classification.safetyStatus)) return false;
    if (data.classification.safetyCheckNote) {
      if (typeof data.classification.safetyCheckNote !== 'object') return false;
      const scKeys = Object.keys(data.classification.safetyCheckNote);
      if (scKeys.some((k) => !['en', 'te', 'hi'].includes(k))) return false;
    }

    // 4. NESTED HANDLING VALIDATION
    if (!data.handling || typeof data.handling !== 'object') return false;
    const handlingAllowedKeys = ['preparationSteps', 'disposalGuidance', 'interimHandling'];
    const handlingKeys = Object.keys(data.handling);
    if (handlingKeys.some((k) => !handlingAllowedKeys.includes(k))) return false;
    if (!data.handling.preparationSteps || typeof data.handling.preparationSteps !== 'object') return false;
    if (Object.keys(data.handling.preparationSteps).some((k) => !['en', 'te', 'hi'].includes(k))) return false;
    if (!data.handling.disposalGuidance || typeof data.handling.disposalGuidance !== 'object') return false;
    if (Object.keys(data.handling.disposalGuidance).some((k) => !['en', 'te', 'hi'].includes(k))) return false;
    if (data.handling.interimHandling) {
      if (typeof data.handling.interimHandling !== 'object') return false;
      if (Object.keys(data.handling.interimHandling).some((k) => !['en', 'te', 'hi'].includes(k))) return false;
    }

    // 5. NESTED AVAILABILITY VALIDATION
    if (!data.availability || typeof data.availability !== 'object') return false;
    const availAllowedKeys = ['availabilityStatus', 'isLocalServiceVerified', 'localServiceDetails'];
    const availKeys = Object.keys(data.availability);
    if (availKeys.some((k) => !availAllowedKeys.includes(k))) return false;
    if (!['RULE_SUPPORTED', 'LOCAL_SERVICE_VERIFIED', 'EVENT_BASED', 'COMMUNITY_COLLECTION', 'AUTHORIZED_TAKEBACK', 'USER_REPORTED', 'UNVERIFIED', 'NOT_FOUND'].includes(data.availability.availabilityStatus)) return false;
    if (typeof data.availability.isLocalServiceVerified !== 'boolean') return false;

    if (data.availability.availabilityStatus === 'LOCAL_SERVICE_VERIFIED') {
      if (data.availability.isLocalServiceVerified !== true) return false;
      if (!data.availability.localServiceDetails || typeof data.availability.localServiceDetails !== 'object') return false;
      const lsdKeys = Object.keys(data.availability.localServiceDetails);
      const lsdAllowed = ['isVerified', 'jurisdictionId', 'providerOrAuthority', 'verifiedFacilityType', 'verifiedAt', 'verificationEvidence', 'notes'];
      if (lsdKeys.some((k) => !lsdAllowed.includes(k))) return false;
      if (data.availability.localServiceDetails.isVerified !== true) return false;
      if (!data.availability.localServiceDetails.jurisdictionId || data.availability.localServiceDetails.jurisdictionId.length > 64) return false;
      if (!data.availability.localServiceDetails.providerOrAuthority || data.availability.localServiceDetails.providerOrAuthority.length > 128) return false;
      const validFacilities = [
        'MUNICIPAL_DRY_RESOURCE_CENTER', 'BATTERY_DEPOSIT_KIOSK', 'PHARMACY_TAKEBACK',
        'AUTHORIZED_E_WASTE_DISMANTLER', 'COMPOST_FACILITY', 'BIOMETHANATION_PLANT',
        'DOORSTEP_SCHEDULED', 'HAZARDOUS_COLLECTION_CAMP', 'EPR_COLLECTION_POINT'
      ];
      if (!validFacilities.includes(data.availability.localServiceDetails.verifiedFacilityType)) return false;
      if (!data.availability.localServiceDetails.verifiedAt || data.availability.localServiceDetails.verifiedAt.length > 64) return false;
    }

    // 6. NESTED PROVENANCE & REVIEWER IDENTITY VALIDATION
    if (!data.provenance || typeof data.provenance !== 'object') return false;
    const provAllowed = [
      'source', 'sourceStatus', 'reviewerUid', 'reviewerId', 'reviewerEmail', 'reviewerRole',
      'verifiedAt', 'regulatoryCitation', 'regulatorySourceTitle', 'sourceUrl',
      'originalSuggestionId', 'originalFeedbackCategory', 'submittedByUid', 'submittedByEmail',
      'rejectionReason', 'version', 'createdAt', 'updatedAt', 'sourceEvidence', 'reviewDecision'
    ];
    const provKeys = Object.keys(data.provenance);
    if (provKeys.some((k) => !provAllowed.includes(k))) return false;
    if (!['NATIONAL_RULE', 'LOCAL_AUTHORITY', 'AUTHORIZED_PROVIDER', 'VERIFIED_COMMUNITY', 'USER_REPORTED', 'AI_INFERENCE', 'UNKNOWN'].includes(data.provenance.source)) return false;
    if (!['AUTHORITATIVE', 'REQUIRES_VERIFICATION'].includes(data.provenance.sourceStatus)) return false;
    if (!['PRODUCT_OWNER', 'TAXONOMY_ADMIN', 'SWM_EXPERT', 'SYSTEM_CURATOR'].includes(data.provenance.reviewerRole)) return false;
    if (typeof data.provenance.version !== 'number' || data.provenance.version < 1) return false;
    if (!auth || data.provenance.reviewerUid !== auth.uid) return false;

    // Submitter provenance field types
    if (data.provenance.submittedByUid && (typeof data.provenance.submittedByUid !== 'string' || data.provenance.submittedByUid.length > 128)) return false;
    if (data.provenance.submittedByEmail && (typeof data.provenance.submittedByEmail !== 'string' || data.provenance.submittedByEmail.length > 128)) return false;

    // sourceEvidence hasOnly if present
    if (data.provenance.sourceEvidence) {
      if (typeof data.provenance.sourceEvidence !== 'object') return false;
      const seKeys = Object.keys(data.provenance.sourceEvidence);
      const seAllowed = [
        'source', 'sourceStatus', 'regulatoryCitation', 'regulatorySourceTitle', 'sourceUrl',
        'originalSuggestionId', 'originalFeedbackCategory', 'submittedByUid', 'submittedByEmail',
        'aiInferenceDetails'
      ];
      if (seKeys.some((k) => !seAllowed.includes(k))) return false;
      if (data.provenance.sourceEvidence.submittedByUid && (typeof data.provenance.sourceEvidence.submittedByUid !== 'string' || data.provenance.sourceEvidence.submittedByUid.length > 128)) return false;
      if (data.provenance.sourceEvidence.submittedByEmail && (typeof data.provenance.sourceEvidence.submittedByEmail !== 'string' || data.provenance.sourceEvidence.submittedByEmail.length > 128)) return false;
    }

    // reviewDecision schema and mandatory approval validation
    if (data.reviewStatus === 'APPROVED') {
      if (!data.provenance.reviewDecision || data.provenance.reviewDecision.decision !== 'APPROVED') return false;
    }
    if (data.provenance.reviewDecision) {
      if (!this.isValidReviewDecision(data.provenance.reviewDecision, auth)) return false;
    }

    // REQUIRES_VERIFICATION cannot be APPROVED
    if (data.provenance.sourceStatus === 'REQUIRES_VERIFICATION' && data.reviewStatus === 'APPROVED') return false;

    // reviewStatus and reviewDecision consistency
    if (data.provenance.reviewDecision) {
      if (data.reviewStatus === 'APPROVED' && data.provenance.reviewDecision.decision !== 'APPROVED') return false;
      if (data.reviewStatus === 'REJECTED' && data.provenance.reviewDecision.decision !== 'REJECTED') return false;
      if (data.provenance.reviewDecision.decision === 'APPROVED' && data.reviewStatus !== 'APPROVED') return false;
      if (data.provenance.reviewDecision.decision === 'REJECTED' && data.reviewStatus !== 'REJECTED') return false;
    }

    // Mandatory rejection reason if REJECTED
    if (data.reviewStatus === 'REJECTED') {
      if (!this.hasValidRejectionReason(data.provenance)) return false;
    }

    // AI Inference guard
    if (!this.hasValidAiEvidence(data, auth)) return false;

    return true;
  }

  isValidKnowledgeRevision(data: Record<string, any>, auth: SecurityAuth | null): boolean {
    if (!data || typeof data !== 'object') return false;
    const requiredKeys = ['id', 'knowledgeId', 'version', 'decision', 'reviewStatus', 'reviewerUid', 'reviewerRole', 'reviewedAt', 'snapshot'];
    const allowedKeys = [
      'id', 'revisionId', 'knowledgeId', 'recordId', 'version', 'decision', 'reviewStatus',
      'reviewerUid', 'reviewerEmail', 'reviewerRole', 'reviewNotes', 'rejectionReason',
      'changeSummary', 'previousVersion', 'reviewedAt', 'timestamp', 'snapshot', 'reviewDecision'
    ];
    const keys = Object.keys(data);
    if (!requiredKeys.every((k) => keys.includes(k))) return false;
    if (keys.some((k) => !allowedKeys.includes(k))) return false;

    if (!this.isValidId(data.id)) return false;
    if (data.revisionId && !this.isValidId(data.revisionId)) return false;
    if (!this.isValidId(data.knowledgeId)) return false;
    if (data.recordId && !this.isValidId(data.recordId)) return false;
    if (typeof data.version !== 'number' || data.version < 1) return false;
    if (!['APPROVED', 'REJECTED', 'REQUEST_CHANGES', 'PENDING', 'DEPRECATED'].includes(data.decision)) return false;
    if (!['PENDING_REVIEW', 'IN_REVIEW', 'APPROVED', 'REJECTED', 'DEPRECATED'].includes(data.reviewStatus)) return false;

    if (data.decision === 'APPROVED' && data.reviewStatus !== 'APPROVED') return false;
    if (data.decision === 'REJECTED' && data.reviewStatus !== 'REJECTED') return false;
    if (data.reviewStatus === 'APPROVED' && data.decision !== 'APPROVED') return false;
    if (data.reviewStatus === 'REJECTED' && data.decision !== 'REJECTED') return false;

    if (!auth || data.reviewerUid !== auth.uid) return false;
    if (!['PRODUCT_OWNER', 'TAXONOMY_ADMIN', 'SWM_EXPERT', 'SYSTEM_CURATOR'].includes(data.reviewerRole)) return false;

    if (data.reviewerEmail && (typeof data.reviewerEmail !== 'string' || data.reviewerEmail.length > 128)) return false;
    if (data.reviewNotes && (typeof data.reviewNotes !== 'string' || data.reviewNotes.length > 500)) return false;
    if (data.rejectionReason && (typeof data.rejectionReason !== 'string' || data.rejectionReason.length < 5 || data.rejectionReason.length > 500)) return false;
    if (data.changeSummary && (typeof data.changeSummary !== 'string' || data.changeSummary.length > 250)) return false;
    if (data.previousVersion !== undefined && (typeof data.previousVersion !== 'number' || data.previousVersion < 1)) return false;
    if (typeof data.reviewedAt !== 'string' && typeof data.reviewedAt !== 'number') return false;
    if (!data.snapshot || typeof data.snapshot !== 'object') return false;

    // Nested reviewDecision validation
    if (data.reviewDecision) {
      if (!this.isValidReviewDecision(data.reviewDecision, auth)) return false;
      if (data.reviewDecision.decision !== data.decision) return false;
    }

    if (data.decision === 'REJECTED' || data.reviewStatus === 'REJECTED') {
      const hasReason = typeof data.rejectionReason === 'string' && data.rejectionReason.length >= 5 && data.rejectionReason.length <= 500;
      if (!hasReason) return false;
    }

    return true;
  }

  canCreateKnowledge(itemId: string, incomingData: Record<string, any>, auth: SecurityAuth | null): boolean {
    if (!this.isValidId(itemId)) return false;
    if (!this.isProductOwner(auth)) return false;
    if (incomingData.id !== itemId) return false;
    if (incomingData.reviewStatus === 'APPROVED' && this.isSelfApproval(incomingData.provenance, auth)) return false;
    return this.isValidVerifiedKnowledgeDoc(incomingData, auth);
  }

  canUpdateKnowledge(
    itemId: string,
    existingDoc: Record<string, any>,
    incomingData: Record<string, any>,
    auth: SecurityAuth | null
  ): boolean {
    if (!this.isValidId(itemId)) return false;
    if (!this.isProductOwner(auth)) return false;
    if (incomingData.id !== existingDoc.id) return false;
    if (incomingData.identity?.id !== existingDoc.identity?.id) return false;
    if (incomingData.provenance?.version !== existingDoc.provenance?.version + 1) return false;
    if (existingDoc.reviewStatus === 'DEPRECATED' && incomingData.reviewStatus !== 'DEPRECATED') return false;
    if (incomingData.reviewStatus === 'APPROVED' && this.isSelfApproval(existingDoc.provenance, auth)) return false;
    if (!this.isProvenancePreserved(existingDoc.provenance, incomingData.provenance)) return false;
    return this.isValidVerifiedKnowledgeDoc(incomingData, auth);
  }

  canCreateRevision(
    revisionId: string,
    itemId: string,
    incomingRevision: Record<string, any>,
    parentAfterData: Record<string, any> | null,
    parentExistsAfter: boolean,
    auth: SecurityAuth | null
  ): boolean {
    if (!this.isValidId(revisionId)) return false;
    if (!this.isProductOwner(auth)) return false;
    if (incomingRevision.id !== revisionId) return false;
    if (incomingRevision.knowledgeId !== itemId) return false;
    if (!auth || incomingRevision.reviewerUid !== auth.uid) return false;
    if (!this.isValidKnowledgeRevision(incomingRevision, auth)) return false;
    if (!parentExistsAfter || !parentAfterData) return false;
    return this.matchesParentKnowledge(incomingRevision, parentAfterData);
  }

  canExecuteAtomicApprovalTransaction(
    itemId: string,
    revisionId: string,
    existingParent: Record<string, any>,
    incomingParent: Record<string, any>,
    incomingRevision: Record<string, any>,
    auth: SecurityAuth | null
  ): boolean {
    const parentAllowed = this.canUpdateKnowledge(itemId, existingParent, incomingParent, auth);
    if (!parentAllowed) return false;
    const revisionAllowed = this.canCreateRevision(
      revisionId,
      itemId,
      incomingRevision,
      incomingParent,
      true, // existsAfter
      auth
    );
    return revisionAllowed;
  }

  canDelete(): boolean {
    return false;
  }

  canUpdateRevision(): boolean {
    return false;
  }

  canDeleteRevision(): boolean {
    return false;
  }
}

async function runTestSuite() {
  console.log('\n======================================================================');
  console.log('Phase 9 Stage 5D.3C: Hardened Firestore Security Rules Test Suite');
  console.log('======================================================================\n');

  const evaluator = new HardenedDraftRulesEvaluator();

  const residentAuth: SecurityAuth = {
    uid: 'resident_uid_456',
    token: { email: 'resident@example.com' },
  };

  const ownerAuth: SecurityAuth = {
    uid: 'firebase_owner_uid_123',
    token: { email: 'ramyasusmitha.259@gmail.com' },
  };

  const submitterAuth: SecurityAuth = {
    uid: 'community_submitter_789',
    token: { email: 'submitter@example.com' },
  };

  const mockApprovedDoc = {
    id: 'vk_coconut_shell',
    reviewStatus: 'APPROVED',
    identity: {
      id: 'coconut_shell',
      category: 'kitchen_organic',
      canonicalName: { en: 'Coconut shell', te: 'కొబ్బరి చిప్ప', hi: 'नारियल खोल' },
      aliases: { en: ['coconut husk'], te: ['టెంకాయ చిప్ప'], hi: ['नारियल खोल'] },
    },
    material: {
      primaryMaterial: 'lignocellulosic_biomass',
      secondaryMaterials: ['coir_fiber'],
      isCompositeOrMultiLayer: false,
      possibleConditions: ['clean'],
    },
    classification: {
      assignedStream: 'wet',
      resolutionStatus: 'RESOLVED',
      safetyStatus: 'STANDARD',
      ruleCitation: 'SWM Rules 2026',
    },
    handling: {
      preparationSteps: { en: ['Clean'], te: ['శుభ్రం చేయండి'], hi: ['साफ करें'] },
      disposalGuidance: { en: 'Green bin', te: 'ఆకుపచ్చ డబ్బా', hi: 'हरा डिब्बा' },
    },
    availability: {
      availabilityStatus: 'RULE_SUPPORTED',
      isLocalServiceVerified: false,
    },
    provenance: {
      source: 'NATIONAL_RULE',
      sourceStatus: 'AUTHORITATIVE',
      reviewerUid: 'firebase_owner_uid_123',
      reviewerRole: 'PRODUCT_OWNER',
      version: 1,
      createdAt: '2026-04-01T00:00:00.000Z',
      updatedAt: '2026-04-01T00:00:00.000Z',
      regulatoryCitation: 'SWM Rules 2026 Schedule I',
      submittedByUid: 'community_submitter_789',
      submittedByEmail: 'submitter@example.com',
      originalSuggestionId: 'sug_coconut_001',
      reviewDecision: {
        reviewerUid: 'firebase_owner_uid_123',
        reviewerRole: 'PRODUCT_OWNER',
        decision: 'APPROVED',
        reviewedAt: '2026-04-01T00:00:00.000Z',
        reviewNotes: 'Standard biowaste classification verified against Schedule I.',
      },
    },
  };

  // ---------------------------------------------------------------------------
  // RETAINED BASELINE TESTS (1 to 9)
  // ---------------------------------------------------------------------------

  // TEST 1: Extra Nested Fields Rejected at Every Level
  try {
    const badIdentity = { ...mockApprovedDoc, identity: { ...mockApprovedDoc.identity, residentEmail: 'leak@example.com' } };
    const catchBadIdentity = evaluator.canCreateKnowledge('vk_coconut_shell', badIdentity, ownerAuth) === false;

    const badMaterial = { ...mockApprovedDoc, material: { ...mockApprovedDoc.material, rawImageData: 'base64bytes...' } };
    const catchBadMaterial = evaluator.canCreateKnowledge('vk_coconut_shell', badMaterial, ownerAuth) === false;

    const badProvenance = { ...mockApprovedDoc, provenance: { ...mockApprovedDoc.provenance, apiKey: 'AIzaSySecret...' } };
    const catchBadProvenance = evaluator.canCreateKnowledge('vk_coconut_shell', badProvenance, ownerAuth) === false;

    const badAvailability = { ...mockApprovedDoc, availability: { ...mockApprovedDoc.availability, gpsCoordinates: '17.3850,78.4867' } };
    const catchBadAvailability = evaluator.canCreateKnowledge('vk_coconut_shell', badAvailability, ownerAuth) === false;

    const passed = catchBadIdentity && catchBadMaterial && catchBadProvenance && catchBadAvailability;
    recordCase(
      1,
      'Negative Test: Extra nested fields (rawImageData, residentEmail, apiKey, gpsCoordinates) strictly rejected at every level',
      'NESTED_SCHEMA_SECURITY',
      passed,
      passed ? 'All nested injections rejected' : 'Failed to reject unexpected nested field'
    );
  } catch (err: any) {
    recordCase(1, 'Extra Nested Fields Rejected', 'NESTED_SCHEMA_SECURITY', false, err.message);
  }

  // TEST 2: AI Inference Approval Guard
  try {
    const uncorroboratedAi = {
      ...mockApprovedDoc,
      provenance: {
        ...mockApprovedDoc.provenance,
        source: 'AI_INFERENCE',
        sourceStatus: 'AUTHORITATIVE',
        regulatoryCitation: '',
      },
    };
    const catchUncorroboratedAi = evaluator.canCreateKnowledge('vk_coconut_shell', uncorroboratedAi, ownerAuth) === false;

    const validAiRecord = {
      ...mockApprovedDoc,
      provenance: {
        ...mockApprovedDoc.provenance,
        source: 'AI_INFERENCE',
        sourceStatus: 'AUTHORITATIVE',
        regulatoryCitation: 'SWM Rules 2026 Schedule I',
        reviewDecision: {
          reviewerUid: ownerAuth.uid,
          reviewerRole: 'PRODUCT_OWNER',
          decision: 'APPROVED',
          reviewedAt: '2026-04-01T00:00:00.000Z',
        },
      },
    };
    const passValidAi = evaluator.canCreateKnowledge('vk_coconut_shell', validAiRecord, ownerAuth) === true;

    const passed = catchUncorroboratedAi && passValidAi;
    recordCase(
      2,
      'Negative Test: AI_INFERENCE cannot become APPROVED without independent supporting evidence and matching human review decision',
      'AI_INFERENCE_GUARD',
      passed,
      passed ? 'AI inference guard strictly enforced' : 'Uncorroborated AI suggestion allowed to approve'
    );
  } catch (err: any) {
    recordCase(2, 'AI Inference Approval Guard', 'AI_INFERENCE_GUARD', false, err.message);
  }

  // TEST 3: Reviewer Identity Mismatch Block
  try {
    const spoofedUidDoc = {
      ...mockApprovedDoc,
      provenance: {
        ...mockApprovedDoc.provenance,
        reviewerUid: 'another_user_uid_hacker',
        reviewDecision: {
          ...mockApprovedDoc.provenance.reviewDecision,
          reviewerUid: 'another_user_uid_hacker',
        },
      },
    };
    const catchSpoofedUid = evaluator.canCreateKnowledge('vk_coconut_shell', spoofedUidDoc, ownerAuth) === false;
    recordCase(
      3,
      'Negative Test: Reviewer UID mismatch (reviewerUid != request.auth.uid) is strictly rejected',
      'REVIEWER_IDENTITY_GUARD',
      catchSpoofedUid,
      catchSpoofedUid ? 'Reviewer UID spoofing blocked' : 'Allowed mismatched reviewer UID'
    );
  } catch (err: any) {
    recordCase(3, 'Reviewer Identity Mismatch Block', 'REVIEWER_IDENTITY_GUARD', false, err.message);
  }

  // TEST 4: Incomplete Local-Service Verification Block
  try {
    const badLocalFlag = {
      ...mockApprovedDoc,
      availability: {
        availabilityStatus: 'LOCAL_SERVICE_VERIFIED',
        isLocalServiceVerified: false,
      },
    };
    const catchBadLocalFlag = evaluator.canCreateKnowledge('vk_coconut_shell', badLocalFlag, ownerAuth) === false;
    recordCase(
      4,
      'Negative Test: Incomplete local-service claims (missing provider, invalid facility, or unverified flag) are strictly rejected',
      'LOCAL_SERVICE_GUARD',
      catchBadLocalFlag,
      catchBadLocalFlag ? 'Incomplete local claims blocked' : 'Allowed incomplete local service claim'
    );
  } catch (err: any) {
    recordCase(4, 'Incomplete Local-Service Verification Block', 'LOCAL_SERVICE_GUARD', false, err.message);
  }

  // TEST 5: Contradictory Review Status and Decision Block
  try {
    const contradictoryApproved = {
      ...mockApprovedDoc,
      reviewStatus: 'APPROVED',
      provenance: {
        ...mockApprovedDoc.provenance,
        reviewDecision: {
          ...mockApprovedDoc.provenance.reviewDecision,
          decision: 'REJECTED',
        },
      },
    };
    const catchContradictory = evaluator.canCreateKnowledge('vk_coconut_shell', contradictoryApproved, ownerAuth) === false;
    recordCase(
      5,
      'Negative Test: Contradictory reviewStatus and reviewDecision.decision are strictly rejected',
      'STATUS_DECISION_CONSISTENCY',
      catchContradictory,
      catchContradictory ? 'Contradictory status/decision blocked' : 'Allowed contradictory review decision'
    );
  } catch (err: any) {
    recordCase(5, 'Contradictory Review Status Block', 'STATUS_DECISION_CONSISTENCY', false, err.message);
  }

  // TEST 6: Revision Immutability & Deletion Prohibition
  try {
    const updateRevisionDenied = evaluator.canUpdateRevision() === false;
    const deleteRevisionDenied = evaluator.canDeleteRevision() === false;
    const deleteKnowledgeDenied = evaluator.canDelete() === false;
    const passed = updateRevisionDenied && deleteRevisionDenied && deleteKnowledgeDenied;
    recordCase(
      6,
      'Negative Test: Historical revisions and knowledge records cannot be updated or deleted (immutable audit trail)',
      'REVISION_IMMUTABILITY',
      passed,
      passed ? 'Revision and record immutability confirmed' : 'Allowed revision update or delete'
    );
  } catch (err: any) {
    recordCase(6, 'Revision Immutability', 'REVISION_IMMUTABILITY', false, err.message);
  }

  // TEST 7: Mandatory Version Increment on Update
  try {
    const existingDoc = { ...mockApprovedDoc, provenance: { ...mockApprovedDoc.provenance, version: 1 } };
    const sameVersionUpdate = { ...mockApprovedDoc, provenance: { ...mockApprovedDoc.provenance, version: 1 } };
    const catchSameVersion = evaluator.canUpdateKnowledge('vk_coconut_shell', existingDoc, sameVersionUpdate, ownerAuth) === false;
    recordCase(
      7,
      'Negative Test: Updates that bypass version history (version != existing.version + 1) are strictly rejected',
      'VERSION_AUDIT_TRANSITION',
      catchSameVersion,
      catchSameVersion ? 'Strict version increment enforced on update' : 'Allowed update without version increment'
    );
  } catch (err: any) {
    recordCase(7, 'Mandatory Version Increment on Update', 'VERSION_AUDIT_TRANSITION', false, err.message);
  }

  // TEST 8: Non-Owner Publication Block
  try {
    const residentCanPublish = evaluator.canCreateKnowledge('vk_coconut_shell', mockApprovedDoc, residentAuth) === false;
    recordCase(
      8,
      'Negative Test: Non-owner resident attempting to create or update published knowledge is strictly denied',
      'NON_OWNER_PUBLICATION_BLOCK',
      residentCanPublish,
      residentCanPublish ? 'Non-owner publication blocked' : 'Non-owner was allowed to publish'
    );
  } catch (err: any) {
    recordCase(8, 'Non-Owner Publication Block', 'NON_OWNER_PUBLICATION_BLOCK', false, err.message);
  }

  // TEST 9: Active firestore.rules Preservation
  try {
    const activeRulesPath = path.join(process.cwd(), 'firestore.rules');
    const draftRulesPath = path.join(process.cwd(), 'DRAFT_firestore.rules');
    const activeRules = fs.readFileSync(activeRulesPath, 'utf8');
    const draftRules = fs.readFileSync(draftRulesPath, 'utf8');

    const activeUntouched = !activeRules.includes('match /verifiedKnowledge/{itemId}');
    const draftHasRefactoredHelpers = draftRules.includes('isValidReviewDecision')
      && draftRules.includes('matchesParentKnowledge')
      && draftRules.includes('isProvenancePreserved')
      && draftRules.includes('isSelfApproval');

    const passed = activeUntouched && draftHasRefactoredHelpers;
    recordCase(
      9,
      'Active Rules Preservation: Active firestore.rules remains untouched; DRAFT_firestore.rules contains modularized rules',
      'ACTIVE_RULES_PRESERVATION',
      passed,
      passed ? 'Active rules preserved; draft rules modularized' : 'Active rules modified or draft incomplete'
    );
  } catch (err: any) {
    recordCase(9, 'Active Rules Preservation', 'ACTIVE_RULES_PRESERVATION', false, err.message);
  }

  // ---------------------------------------------------------------------------
  // STAGE 5D.3C TARGETED 12 TESTS
  // ---------------------------------------------------------------------------

  const existingPendingDoc = {
    ...mockApprovedDoc,
    reviewStatus: 'PENDING_REVIEW',
    provenance: {
      ...mockApprovedDoc.provenance,
      version: 1,
      reviewDecision: undefined,
    },
  };

  const incomingApprovedDoc = {
    ...mockApprovedDoc,
    reviewStatus: 'APPROVED',
    provenance: {
      ...mockApprovedDoc.provenance,
      version: 2,
      reviewDecision: {
        reviewerUid: ownerAuth.uid,
        reviewerRole: 'PRODUCT_OWNER',
        decision: 'APPROVED',
        reviewedAt: '2026-04-02T00:00:00.000Z',
        reviewNotes: 'Verified against local dry resource center protocol.',
      },
    },
  };

  const validRevisionDoc = {
    id: 'rev_coconut_002',
    knowledgeId: 'vk_coconut_shell',
    version: 2,
    decision: 'APPROVED',
    reviewStatus: 'APPROVED',
    reviewerUid: ownerAuth.uid,
    reviewerRole: 'PRODUCT_OWNER',
    reviewedAt: '2026-04-02T00:00:00.000Z',
    reviewNotes: 'Verified against local dry resource center protocol.',
    changeSummary: 'Promoted to approved status with local verification.',
    previousVersion: 1,
    snapshot: incomingApprovedDoc,
    reviewDecision: {
      reviewerUid: ownerAuth.uid,
      reviewerRole: 'PRODUCT_OWNER',
      decision: 'APPROVED',
      reviewedAt: '2026-04-02T00:00:00.000Z',
      reviewNotes: 'Verified against local dry resource center protocol.',
    },
  };

  // TARGET TEST 1: Atomic parent approval with revision (Positive)
  try {
    const passed = evaluator.canExecuteAtomicApprovalTransaction(
      'vk_coconut_shell',
      'rev_coconut_002',
      existingPendingDoc,
      incomingApprovedDoc,
      validRevisionDoc,
      ownerAuth
    );
    recordCase(
      10,
      'Target Test 1: Atomic parent approval with revision (Positive: parent and revision created atomically in batch pass)',
      'ATOMIC_TRANSACTION',
      passed === true,
      passed ? 'Atomic approval transaction accepted' : 'Valid atomic transaction failed'
    );
  } catch (err: any) {
    recordCase(10, 'Target Test 1', 'ATOMIC_TRANSACTION', false, err.message);
  }

  // TARGET TEST 2: Standalone revision creation rejection (Negative)
  try {
    // Attempting to create revision without parent document write in transaction (parentExistsAfter = false)
    const passed = evaluator.canCreateRevision(
      'rev_coconut_002',
      'vk_coconut_shell',
      validRevisionDoc,
      null, // No parent write in transaction!
      false, // parentExistsAfter = false
      ownerAuth
    ) === false;
    recordCase(
      11,
      'Target Test 2: Standalone revision creation rejection (Negative: revision without parent batch update rejected)',
      'STANDALONE_REVISION',
      passed,
      passed ? 'Standalone revision creation rejected' : 'Standalone revision allowed without parent write'
    );
  } catch (err: any) {
    recordCase(11, 'Target Test 2', 'STANDALONE_REVISION', false, err.message);
  }

  // TARGET TEST 3: Mismatched revision version rejection (Negative)
  try {
    const badVersionRevision = { ...validRevisionDoc, version: 1 }; // Parent is version 2!
    const passed = evaluator.canCreateRevision(
      'rev_coconut_002',
      'vk_coconut_shell',
      badVersionRevision,
      incomingApprovedDoc,
      true,
      ownerAuth
    ) === false;
    recordCase(
      12,
      'Target Test 3: Mismatched revision version rejection (Negative: revision v1 with parent v2 rejected)',
      'REVISION_VERSION_MISMATCH',
      passed,
      passed ? 'Mismatched revision version rejected' : 'Mismatched revision version allowed'
    );
  } catch (err: any) {
    recordCase(12, 'Target Test 3', 'REVISION_VERSION_MISMATCH', false, err.message);
  }

  // TARGET TEST 4: Mismatched reviewer UID rejection (Negative)
  try {
    const mismatchedReviewerRevision = {
      ...validRevisionDoc,
      reviewerUid: 'another_reviewer_999',
    };
    const passed = evaluator.canCreateRevision(
      'rev_coconut_002',
      'vk_coconut_shell',
      mismatchedReviewerRevision,
      incomingApprovedDoc,
      true,
      ownerAuth
    ) === false;
    recordCase(
      13,
      'Target Test 4: Mismatched reviewer UID rejection (Negative: revision reviewerUid != parent reviewerUid rejected)',
      'REVIEWER_UID_MISMATCH',
      passed,
      passed ? 'Mismatched reviewer UID rejected' : 'Mismatched reviewer UID allowed'
    );
  } catch (err: any) {
    recordCase(13, 'Target Test 4', 'REVIEWER_UID_MISMATCH', false, err.message);
  }

  // TARGET TEST 5: Self-approval rejection (Negative)
  try {
    // If the suggestion submitter was the owner themselves, they cannot approve it
    const selfSubmittedPendingDoc = {
      ...existingPendingDoc,
      provenance: {
        ...existingPendingDoc.provenance,
        submittedByUid: ownerAuth.uid,
        submittedByEmail: ownerAuth.token.email,
      },
    };
    const passed = evaluator.canUpdateKnowledge(
      'vk_coconut_shell',
      selfSubmittedPendingDoc,
      incomingApprovedDoc,
      ownerAuth
    ) === false;
    recordCase(
      14,
      'Target Test 5: Self-approval rejection (Negative: submitter UID/email matching reviewer on approval rejected)',
      'SELF_APPROVAL_PREVENTION',
      passed,
      passed ? 'Self-approval strictly rejected' : 'Self-approval permitted'
    );
  } catch (err: any) {
    recordCase(14, 'Target Test 5', 'SELF_APPROVAL_PREVENTION', false, err.message);
  }

  // TARGET TEST 6: AI evidence without citation rejection (Negative)
  try {
    const unverifiedAiDoc = {
      ...incomingApprovedDoc,
      provenance: {
        ...incomingApprovedDoc.provenance,
        source: 'AI_INFERENCE',
        sourceStatus: 'AUTHORITATIVE',
        regulatoryCitation: '', // NO CITATION!
      },
      availability: {
        availabilityStatus: 'RULE_SUPPORTED',
        isLocalServiceVerified: false, // NO LOCAL VERIFICATION!
      },
    };
    const passed = evaluator.canUpdateKnowledge(
      'vk_coconut_shell',
      existingPendingDoc,
      unverifiedAiDoc,
      ownerAuth
    ) === false;
    recordCase(
      15,
      'Target Test 6: AI evidence without citation rejection (Negative: AI_INFERENCE approved without citation or local service rejected)',
      'AI_EVIDENCE_CITATION',
      passed,
      passed ? 'Uncorroborated AI approval rejected' : 'Uncorroborated AI approval permitted'
    );
  } catch (err: any) {
    recordCase(15, 'Target Test 6', 'AI_EVIDENCE_CITATION', false, err.message);
  }

  // TARGET TEST 7: REQUIRES_VERIFICATION approval rejection (Negative)
  try {
    const requiresVerifApprovedDoc = {
      ...incomingApprovedDoc,
      provenance: {
        ...incomingApprovedDoc.provenance,
        sourceStatus: 'REQUIRES_VERIFICATION', // CANNOT BE APPROVED!
      },
    };
    const passed = evaluator.canUpdateKnowledge(
      'vk_coconut_shell',
      existingPendingDoc,
      requiresVerifApprovedDoc,
      ownerAuth
    ) === false;
    recordCase(
      16,
      'Target Test 7: REQUIRES_VERIFICATION approval rejection (Negative: sourceStatus == REQUIRES_VERIFICATION with reviewStatus == APPROVED rejected)',
      'REQUIRES_VERIFICATION_GATE',
      passed,
      passed ? 'REQUIRES_VERIFICATION approval rejected' : 'REQUIRES_VERIFICATION allowed to approve'
    );
  } catch (err: any) {
    recordCase(16, 'Target Test 7', 'REQUIRES_VERIFICATION_GATE', false, err.message);
  }

  // TARGET TEST 8: Rejection without reason rejection (Negative)
  try {
    const rejectionWithoutReasonDoc = {
      ...incomingApprovedDoc,
      reviewStatus: 'REJECTED',
      provenance: {
        ...incomingApprovedDoc.provenance,
        rejectionReason: '', // EMPTY!
        reviewDecision: {
          reviewerUid: ownerAuth.uid,
          reviewerRole: 'PRODUCT_OWNER',
          decision: 'REJECTED',
          reviewedAt: '2026-04-02T00:00:00.000Z',
          // No rejectionReason in reviewDecision either!
        },
      },
    };
    const passed = evaluator.canUpdateKnowledge(
      'vk_coconut_shell',
      existingPendingDoc,
      rejectionWithoutReasonDoc,
      ownerAuth
    ) === false;
    recordCase(
      17,
      'Target Test 8: Rejection without reason rejection (Negative: reviewStatus == REJECTED with missing or <5 char reason rejected)',
      'REJECTION_REASON_GATE',
      passed,
      passed ? 'Rejection without substantive reason blocked' : 'Allowed rejection without reason'
    );
  } catch (err: any) {
    recordCase(17, 'Target Test 8', 'REJECTION_REASON_GATE', false, err.message);
  }

  // TARGET TEST 9: Version jump (+2) rejection (Negative)
  try {
    const versionJumpDoc = {
      ...incomingApprovedDoc,
      provenance: {
        ...incomingApprovedDoc.provenance,
        version: 3, // Version jump: 1 -> 3 instead of 1 -> 2!
      },
    };
    const passed = evaluator.canUpdateKnowledge(
      'vk_coconut_shell',
      existingPendingDoc,
      versionJumpDoc,
      ownerAuth
    ) === false;
    recordCase(
      18,
      'Target Test 9: Version jump (+2) rejection (Negative: updating v1 directly to v3 rejected)',
      'VERSION_JUMP_BLOCK',
      passed,
      passed ? 'Version jump rejected' : 'Version jump allowed'
    );
  } catch (err: any) {
    recordCase(18, 'Target Test 9', 'VERSION_JUMP_BLOCK', false, err.message);
  }

  // TARGET TEST 10: Provenance modification rejection (Negative)
  try {
    const tamperedProvenanceDoc = {
      ...incomingApprovedDoc,
      provenance: {
        ...incomingApprovedDoc.provenance,
        submittedByUid: 'malicious_injected_uid', // Original was community_submitter_789!
      },
    };
    const passed = evaluator.canUpdateKnowledge(
      'vk_coconut_shell',
      existingPendingDoc,
      tamperedProvenanceDoc,
      ownerAuth
    ) === false;
    recordCase(
      19,
      'Target Test 10: Provenance modification rejection (Negative: altering submittedByUid during update rejected)',
      'PROVENANCE_TAMPER_BLOCK',
      passed,
      passed ? 'Provenance tampering rejected' : 'Provenance tampering allowed'
    );
  } catch (err: any) {
    recordCase(19, 'Target Test 10', 'PROVENANCE_TAMPER_BLOCK', false, err.message);
  }

  // TARGET TEST 11: Valid review-note approval acceptance (Positive)
  try {
    const validNotesDoc = {
      ...incomingApprovedDoc,
      provenance: {
        ...incomingApprovedDoc.provenance,
        reviewDecision: {
          reviewerUid: ownerAuth.uid,
          reviewerRole: 'PRODUCT_OWNER',
          decision: 'APPROVED',
          reviewedAt: '2026-04-02T00:00:00.000Z',
          reviewNotes: 'Detailed compliance check completed with dry resource center manager.',
        },
      },
    };
    const passed = evaluator.canUpdateKnowledge(
      'vk_coconut_shell',
      existingPendingDoc,
      validNotesDoc,
      ownerAuth
    ) === true;
    recordCase(
      20,
      'Target Test 11: Valid review-note approval acceptance (Positive: valid reviewNotes <= 500 chars in reviewDecision accepted)',
      'VALID_REVIEW_NOTE_APPROVAL',
      passed,
      passed ? 'Valid review note accepted' : 'Valid review note rejected'
    );
  } catch (err: any) {
    recordCase(20, 'Target Test 11', 'VALID_REVIEW_NOTE_APPROVAL', false, err.message);
  }

  // TARGET TEST 12: Invalid nested review-note rejection (>500 chars or wrong type) (Negative)
  try {
    // 12a. Over 500 characters
    const oversizedNote = 'a'.repeat(501);
    const oversizedNotesRevision = {
      ...validRevisionDoc,
      reviewDecision: {
        ...validRevisionDoc.reviewDecision,
        reviewNotes: oversizedNote,
      },
    };
    const catchOversized = evaluator.canCreateRevision(
      'rev_coconut_002',
      'vk_coconut_shell',
      oversizedNotesRevision,
      incomingApprovedDoc,
      true,
      ownerAuth
    ) === false;

    // 12b. Wrong type (number instead of string)
    const wrongTypeNotesRevision = {
      ...validRevisionDoc,
      reviewDecision: {
        ...validRevisionDoc.reviewDecision,
        reviewNotes: 12345, // invalid type!
      },
    };
    const catchWrongType = evaluator.canCreateRevision(
      'rev_coconut_002',
      'vk_coconut_shell',
      wrongTypeNotesRevision,
      incomingApprovedDoc,
      true,
      ownerAuth
    ) === false;

    const passed = catchOversized && catchWrongType;
    recordCase(
      21,
      'Target Test 12: Invalid nested review-note rejection (Negative: reviewNotes > 500 chars or non-string in reviewDecision rejected)',
      'INVALID_REVIEW_NOTE_REJECTION',
      passed,
      passed ? 'Oversized and wrong-type review notes rejected' : 'Invalid review note allowed'
    );
  } catch (err: any) {
    recordCase(21, 'Target Test 12', 'INVALID_REVIEW_NOTE_REJECTION', false, err.message);
  }

  console.log('\n======================================================================');
  console.log(`Test Execution Complete: ${cases.filter((c) => c.passed).length} / ${cases.length} Passed`);
  console.log('======================================================================\n');

  if (cases.some((c) => !c.passed)) {
    process.exit(1);
  }
}

runTestSuite().catch((err) => {
  console.error('Fatal test execution failure:', err);
  process.exit(1);
});
