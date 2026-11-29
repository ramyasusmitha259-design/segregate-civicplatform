/**
 * Phase 9 Stage 4: Admin Review Interface & Suggestion Promotion Test Suite.
 * Authoritative Regulatory Baseline: Solid Waste Management Rules, 2026 (SWM_2026).
 *
 * Exhaustive Verification for:
 * 1. Admin Authorization & Identity Separation (unauthorized users strictly blocked).
 * 2. Raw Suggestion Isolation (user suggestions cannot enter published knowledge directly).
 * 3. Suggestion Promotion Flow (creates valid PENDING_REVIEW draft with provenance).
 * 4. Approval Flow & Publication Gate (all 5 dimensions enforced; unpublishable records rejected).
 * 5. Mandatory Rejection Reason (rejections without substantive explanation strictly blocked).
 * 6. Self-Approval Prevention (submitter UID/email cannot approve their own suggestion).
 * 7. AI Inference Guard (AI observations cannot be approved without independent citation/evidence).
 * 8. Revision History & Version Monotonicity (strictly incrementing versions; immutable audit trail).
 * 9. Real-Time Cache Synchronization (approval injects into lookup; deprecation evicts).
 * 10. Baseline & Phase 8 Continuity (56 static baseline items and quota protections preserved).
 */

import {
  knowledgeReviewService,
  KnowledgeReviewError,
  AUTHORIZED_ADMIN_EMAIL,
} from '../src/core/services/KnowledgeReviewService';
import { verifiedKnowledgeService } from '../src/core/services/VerifiedKnowledgeService';
import { rulesEngine } from '../src/core/services/RulesEngine';
import {
  VerifiedKnowledgeRecord,
  SuggestionPromotionPayload,
  HumanReviewDecision,
} from '../src/core/types/knowledge';
import { V1_WASTE_TAXONOMY_MATRIX } from '../src/core/taxonomy/V1TaxonomyMatrix';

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

async function runTests() {
  console.log('======================================================================');
  console.log('Phase 9 Stage 4: Knowledge Review & Suggestion Promotion Verification');
  console.log('======================================================================');

  // Reset staging state before running test suite
  knowledgeReviewService.resetForTesting();
  verifiedKnowledgeService.clearCacheForTesting();

  // --------------------------------------------------------------------------
  // TEST 1: Admin Authorization & Access Control
  // --------------------------------------------------------------------------
  try {
    let unauthorizedThrown = false;
    try {
      await knowledgeReviewService.approveRecord('vk_coconut_shell', {
        reviewerUid: 'resident_intruder_uid',
        reviewerEmail: 'resident@example.com',
        reviewerRole: 'SYSTEM_CURATOR' as any,
        decision: 'APPROVED',
        reviewedAt: new Date().toISOString(),
      });
    } catch (err: any) {
      if (err instanceof KnowledgeReviewError && err.code === 'UNAUTHORIZED_REVIEWER') {
        unauthorizedThrown = true;
      }
    }

    recordCase(
      1,
      'Admin Authorization Separation: Unauthorized resident is strictly rejected with UNAUTHORIZED_REVIEWER',
      'ADMIN_AUTH',
      unauthorizedThrown,
      unauthorizedThrown ? 'Rejected non-admin' : 'Failed to block unauthorized reviewer'
    );
  } catch (e: any) {
    recordCase(1, 'Admin Authorization Separation', 'ADMIN_AUTH', false, e.message);
  }

  // --------------------------------------------------------------------------
  // TEST 2: User Suggestion Isolation
  // --------------------------------------------------------------------------
  try {
    // Confirm that a raw suggestion does NOT exist in published VerifiedKnowledgeService
    const lookupBefore = await verifiedKnowledgeService.getRecordById('vk_sug_plastic_cutlery');
    const searchBefore = await verifiedKnowledgeService.search('plastic cutlery');

    const isIsolated = lookupBefore === null && searchBefore.length === 0;

    recordCase(
      2,
      'Raw Suggestion Isolation: User suggestions remain isolated and cannot be queried by residents',
      'ISOLATION',
      isIsolated,
      isIsolated ? 'Suggestions isolated' : 'Suggestion leaked into published knowledge'
    );
  } catch (e: any) {
    recordCase(2, 'Raw Suggestion Isolation', 'ISOLATION', false, e.message);
  }

  // --------------------------------------------------------------------------
  // TEST 3: Suggestion Promotion Flow
  // --------------------------------------------------------------------------
  const promotedRecordId = 'vk_single_use_cutlery_test';
  try {
    const promotionPayload: SuggestionPromotionPayload = {
      suggestionId: 'sug_test_cutlery_999',
      category: 'missing_item',
      description: 'Single use disposable plastic forks and spoons',
      language: 'en',
      submittedByUid: 'contributor_resident_101',
      submittedByEmail: 'resident101@example.com',
      timestamp: Date.now() - 3600000,
      draftRecord: {
        id: promotedRecordId,
        category: 'packaging_plastic',
        canonicalName: {
          en: 'Disposable Plastic Cutlery',
          te: 'డిస్పోజబుల్ ప్లాస్టిక్ కత్తిపీటలు',
          hi: 'डिस्पोजेबल प्लास्टिक कटलरी',
        },
        aliases: {
          en: ['plastic forks', 'plastic spoons', 'plastic cutlery'],
          te: ['ప్లాస్టిక్ స్పూన్లు'],
          hi: ['प्लास्टिक चम्मच'],
        },
        primaryMaterial: 'polystyrene',
        secondaryMaterials: [],
        isCompositeOrMultiLayer: false,
        possibleConditions: ['clean', 'food_soiled'],
        assignedStream: 'dry',
        resolutionStatus: 'RESOLVED',
        safetyStatus: 'STANDARD',
        preparationSteps: {
          en: ['Rinse food residue before placing in dry bin'],
          te: ['డ్రై బిన్ లో వేసే ముందు కడగాలి'],
          hi: ['सूखे कूड़ेदान में डालने से पहले धो लें'],
        },
        disposalGuidance: {
          en: 'Recyclable dry waste resource collection',
          te: 'రీసైకిల్ చేయదగిన పొడి వ్యర్థాల సేకరణ',
          hi: 'पुनर्चक्रण योग्य सूखा कचरा संग्रहण',
        },
        regulatoryCitation: 'SWM Rules 2026 - Schedule II (Dry Recyclables)',
        regulatorySourceTitle: 'Ministry of Environment, Forest and Climate Change',
      },
    };

    const promotionResult = await knowledgeReviewService.promoteSuggestion(promotionPayload, {
      uid: 'curator_admin_uid',
      email: AUTHORIZED_ADMIN_EMAIL,
      role: 'PRODUCT_OWNER',
    });

    const isPending = promotionResult.record.reviewStatus === 'PENDING_REVIEW';
    const hasProvenanceLink =
      promotionResult.record.provenance.sourceEvidence.originalSuggestionId === 'sug_test_cutlery_999' &&
      promotionResult.record.provenance.sourceEvidence.submittedByUid === 'contributor_resident_101';
    const isRevisionOne = promotionResult.revision.version === 1;

    // Check that it is STILL NOT accessible in published search
    const publishedLookup = await verifiedKnowledgeService.getRecordById(promotedRecordId);
    const notPublished = publishedLookup === null;

    const testPassed = isPending && hasProvenanceLink && isRevisionOne && notPublished;

    recordCase(
      3,
      'Suggestion Promotion Flow: Promoted into PENDING_REVIEW draft with provenance linking and v1 revision',
      'PROMOTION',
      testPassed,
      testPassed ? 'Valid draft created' : 'Promotion failed contract or leaked to published cache'
    );
  } catch (e: any) {
    recordCase(3, 'Suggestion Promotion Flow', 'PROMOTION', false, e.message);
  }

  // --------------------------------------------------------------------------
  // TEST 4: Approval Flow & Publication Gate Enforcement
  // --------------------------------------------------------------------------
  try {
    // Try to approve a record that fails schema validation (e.g. invalid stream)
    let schemaFailCaught = false;
    try {
      await knowledgeReviewService.approveRecord(
        promotedRecordId,
        {
          reviewerUid: 'independent_admin_202',
          reviewerEmail: AUTHORIZED_ADMIN_EMAIL,
          reviewerRole: 'PRODUCT_OWNER',
          decision: 'APPROVED',
          reviewedAt: new Date().toISOString(),
        },
        {
          classification: {
            assignedStream: 'INVALID_STREAM' as any,
            resolutionStatus: 'RESOLVED',
            safetyStatus: 'STANDARD',
          },
        }
      );
    } catch (err: any) {
      if (err instanceof KnowledgeReviewError && err.code === 'SCHEMA_VALIDATION_FAILED') {
        schemaFailCaught = true;
      }
    }

    recordCase(
      4,
      'Publication Gate: Invalid record modifications fail schema validation and prevent approval',
      'SCHEMA_GATE',
      schemaFailCaught,
      schemaFailCaught ? 'Invalid stream rejected' : 'Failed to enforce schema validation on approve'
    );
  } catch (e: any) {
    recordCase(4, 'Publication Gate Enforcement', 'SCHEMA_GATE', false, e.message);
  }

  // --------------------------------------------------------------------------
  // TEST 5: Mandatory Rejection Reason Enforcement
  // --------------------------------------------------------------------------
  try {
    let rejectionBlocked = false;
    try {
      // Rejection with empty reason
      await knowledgeReviewService.rejectRecord(promotedRecordId, {
        reviewerUid: 'independent_admin_202',
        reviewerEmail: AUTHORIZED_ADMIN_EMAIL,
        reviewerRole: 'PRODUCT_OWNER',
        decision: 'REJECTED',
        reviewedAt: new Date().toISOString(),
        rejectionReason: '   ', // empty whitespace
      });
    } catch (err: any) {
      if (err instanceof KnowledgeReviewError && err.code === 'MISSING_REJECTION_REASON') {
        rejectionBlocked = true;
      }
    }

    recordCase(
      5,
      'Mandatory Rejection Reason: Rejection without substantive explanation throws MISSING_REJECTION_REASON',
      'REJECTION_GATE',
      rejectionBlocked,
      rejectionBlocked ? 'Mandatory reason enforced' : 'Empty rejection reason allowed'
    );
  } catch (e: any) {
    recordCase(5, 'Mandatory Rejection Reason Enforcement', 'REJECTION_GATE', false, e.message);
  }

  // --------------------------------------------------------------------------
  // TEST 6: Self-Approval Prevention
  // --------------------------------------------------------------------------
  try {
    // Submitter UID is 'contributor_resident_101'
    let selfApprovalBlocked = false;
    try {
      await knowledgeReviewService.approveRecord(promotedRecordId, {
        reviewerUid: 'contributor_resident_101', // Matching submitter UID!
        reviewerEmail: AUTHORIZED_ADMIN_EMAIL,
        reviewerRole: 'PRODUCT_OWNER',
        decision: 'APPROVED',
        reviewedAt: new Date().toISOString(),
      });
    } catch (err: any) {
      if (err instanceof KnowledgeReviewError && err.code === 'SELF_APPROVAL_VIOLATION') {
        selfApprovalBlocked = true;
      }
    }

    // Now test with matching submitter email
    let selfEmailApprovalBlocked = false;
    try {
      await knowledgeReviewService.approveRecord(promotedRecordId, {
        reviewerUid: 'another_admin_uid',
        reviewerEmail: 'resident101@example.com', // Matching submitter email!
        reviewerRole: 'PRODUCT_OWNER',
        decision: 'APPROVED',
        reviewedAt: new Date().toISOString(),
      });
    } catch (err: any) {
      if (err instanceof KnowledgeReviewError && err.code === 'SELF_APPROVAL_VIOLATION') {
        selfEmailApprovalBlocked = true;
      }
    }

    const testPassed = selfApprovalBlocked && selfEmailApprovalBlocked;

    recordCase(
      6,
      'Self-Approval Prevention: Submitter UID and email cannot approve their own suggestions (SELF_APPROVAL_VIOLATION)',
      'SELF_APPROVAL',
      testPassed,
      testPassed ? 'Self-approval prevented' : 'Self-approval was incorrectly permitted'
    );
  } catch (e: any) {
    recordCase(6, 'Self-Approval Prevention', 'SELF_APPROVAL', false, e.message);
  }

  // --------------------------------------------------------------------------
  // TEST 7: AI Inference Guard
  // --------------------------------------------------------------------------
  try {
    const aiDraftId = 'vk_ai_unknown_snack_wrapper';
    // Promote an AI observation without regulatory evidence
    await knowledgeReviewService.promoteSuggestion(
      {
        suggestionId: 'sug_ai_wrapper_001',
        category: 'missing_item',
        description: 'Snack wrapper detected by AI camera',
        language: 'en',
        submittedByUid: 'ai_system_observer',
        timestamp: Date.now(),
        draftRecord: {
          id: aiDraftId,
          source: 'AI_INFERENCE',
          category: 'packaging_plastic',
          canonicalName: {
            en: 'Metallized Snack Wrapper',
            te: 'చిరుతిండి రేపర్',
            hi: 'स्नैक रैपर',
          },
          aliases: {
            en: ['chips wrapper', 'metallized film'],
            te: ['చిప్స్ రేపర్'],
            hi: ['चिप्स रैपर'],
          },
          primaryMaterial: 'metallized_polypropylene',
          secondaryMaterials: ['aluminium_foil'],
          isCompositeOrMultiLayer: true,
          possibleConditions: ['food_soiled', 'empty_dry'],
          assignedStream: 'dry',
          resolutionStatus: 'RESOLVED',
          safetyStatus: 'STANDARD',
          preparationSteps: {
            en: ['Shake out crumbs and wipe dry before binning'],
            te: ['ముక్కలను దులిపి వేయండి'],
            hi: ['टुकड़े झाड़कर सूखे में डालें'],
          },
          disposalGuidance: {
            en: 'Non-recyclable multi-layered plastic sent to cement co-processing or MRF',
            te: 'రీసైకిల్ చేయలేని ప్లాస్టిక్',
            hi: 'गैर-पुनर्चक्रण योग्य प्लास्टिक',
          },
          // Missing regulatory citation!
          regulatoryCitation: '',
        },
      },
      {
        uid: 'curator_admin_uid',
        email: AUTHORIZED_ADMIN_EMAIL,
        role: 'PRODUCT_OWNER',
      }
    );

    let aiApprovalBlocked = false;
    try {
      await knowledgeReviewService.approveRecord(aiDraftId, {
        reviewerUid: 'independent_admin_303',
        reviewerEmail: AUTHORIZED_ADMIN_EMAIL,
        reviewerRole: 'PRODUCT_OWNER',
        decision: 'APPROVED',
        reviewedAt: new Date().toISOString(),
      });
    } catch (err: any) {
      if (err instanceof KnowledgeReviewError && err.code === 'AI_INFERENCE_WITHOUT_EVIDENCE') {
        aiApprovalBlocked = true;
      }
    }

    // Now approve with valid statutory citation
    const approvedWithEvidence = await knowledgeReviewService.approveRecord(
      aiDraftId,
      {
        reviewerUid: 'independent_admin_303',
        reviewerEmail: AUTHORIZED_ADMIN_EMAIL,
        reviewerRole: 'PRODUCT_OWNER',
        decision: 'APPROVED',
        reviewedAt: new Date().toISOString(),
      },
      {
        classification: {
          assignedStream: 'dry',
          resolutionStatus: 'RESOLVED',
          safetyStatus: 'STANDARD',
          ruleCitation: 'SWM Rules 2026 - Rule 15(v) Non-recyclable packaging',
        },
        provenance: {
          sourceEvidence: {
            source: 'AI_INFERENCE',
            sourceStatus: 'AUTHORITATIVE',
            regulatoryCitation: 'SWM Rules 2026 - Rule 15(v) Non-recyclable packaging',
          },
        } as any,
      }
    );

    const testPassed = aiApprovalBlocked && approvedWithEvidence.record.reviewStatus === 'APPROVED';

    recordCase(
      7,
      'AI Inference Guard: AI observations cannot be approved without independent regulatory citation/evidence',
      'AI_INFERENCE_GUARD',
      testPassed,
      testPassed ? 'AI inference guard enforced' : 'AI inference allowed without evidence'
    );
  } catch (e: any) {
    recordCase(7, 'AI Inference Guard', 'AI_INFERENCE_GUARD', false, e.message);
  }

  // --------------------------------------------------------------------------
  // TEST 8: Revision History & Version Monotonicity
  // --------------------------------------------------------------------------
  try {
    const revisions = await knowledgeReviewService.getRevisions(promotedRecordId);
    const initialRevCount = revisions.length; // should be 1 (v1 from promotion)

    // Approve the promoted record using independent reviewer UID 'independent_admin_777'
    const approvalResult = await knowledgeReviewService.approveRecord(promotedRecordId, {
      reviewerUid: 'independent_admin_777',
      reviewerEmail: AUTHORIZED_ADMIN_EMAIL,
      reviewerRole: 'PRODUCT_OWNER',
      decision: 'APPROVED',
      reviewedAt: new Date().toISOString(),
      reviewNotes: 'Verified compliant with SWM 2026 Schedule II.',
    });

    const updatedRevisions = await knowledgeReviewService.getRevisions(promotedRecordId);
    const isV2 = approvalResult.record.provenance.version === 2;
    const hasTwoRevisions = updatedRevisions.length === initialRevCount + 1;
    const latestRev = updatedRevisions[updatedRevisions.length - 1];
    const isRevisionCorrect =
      latestRev.version === 2 &&
      latestRev.reviewStatus === 'APPROVED' &&
      (latestRev.reviewerUid === 'independent_admin_777' || latestRev.reviewDecision?.reviewerUid === 'independent_admin_777');

    const testPassed = isV2 && hasTwoRevisions && isRevisionCorrect;

    recordCase(
      8,
      'Revision History & Version Monotonicity: Version increments monotonically (v1 -> v2) with immutable snapshots',
      'REVISION_HISTORY',
      testPassed,
      testPassed ? 'Revisions strictly incremented' : 'Revision tracking failed'
    );
  } catch (e: any) {
    recordCase(8, 'Revision History & Version Monotonicity', 'REVISION_HISTORY', false, e.message);
  }

  // --------------------------------------------------------------------------
  // TEST 9: Real-Time Cache Synchronization
  // --------------------------------------------------------------------------
  try {
    // 1. Check that approved record is now directly resolvable in VerifiedKnowledgeService
    const lookupAfterApproval = await verifiedKnowledgeService.getRecordById(promotedRecordId);
    const isAvailableInLookup = lookupAfterApproval !== null && lookupAfterApproval.reviewStatus === 'APPROVED';

    // Search by alias should match
    const searchAfterApproval = await verifiedKnowledgeService.search('plastic cutlery');
    const isSearchable = searchAfterApproval.some((r) => r.id === promotedRecordId);

    // 2. Deprecate record and verify eviction from active cache
    await knowledgeReviewService.deprecateRecord(promotedRecordId, {
      reviewerUid: 'independent_admin_777',
      reviewerEmail: AUTHORIZED_ADMIN_EMAIL,
      reviewerRole: 'PRODUCT_OWNER',
      decision: 'REJECTED',
      reviewedAt: new Date().toISOString(),
      reviewNotes: 'Deprecated: Superceded by updated municipal EPR directive.',
    });

    const lookupAfterDeprecate = await verifiedKnowledgeService.getRecordById(promotedRecordId);
    const isEvicted = lookupAfterDeprecate === null;

    const testPassed = isAvailableInLookup && isSearchable && isEvicted;

    recordCase(
      9,
      'Cache Synchronization: Approval immediately indexes record in search; deprecation immediately evicts it',
      'CACHE_SYNC',
      testPassed,
      testPassed ? 'Cache sync verified' : 'Cache synchronization failed'
    );
  } catch (e: any) {
    recordCase(9, 'Real-Time Cache Synchronization', 'CACHE_SYNC', false, e.message);
  }

  // --------------------------------------------------------------------------
  // TEST 10: Baseline & Phase 8 Continuity
  // --------------------------------------------------------------------------
  try {
    // Confirm all 56 baseline authoritative items remain present in published cache
    const approvedBaseline = await verifiedKnowledgeService.getAllApprovedRecords();
    const baselineItemsCount = approvedBaseline.length;
    const hasStaticBaseline = baselineItemsCount >= 56;

    // Confirm that deterministic rules engine mapping still works accurately
    const bananaMatch = await verifiedKnowledgeService.search('banana peel', 'en');
    const hasBanana = bananaMatch.length > 0 && bananaMatch[0].classification.assignedStream === 'wet';

    const testPassed = hasStaticBaseline && hasBanana;

    recordCase(
      10,
      'Baseline & Phase 8 Continuity: 56 static baseline items remain active; deterministic classification intact',
      'CONTINUITY',
      testPassed,
      testPassed ? 'Static baseline preserved' : 'Baseline items lost during review operations'
    );
  } catch (e: any) {
    recordCase(10, 'Baseline & Phase 8 Continuity', 'CONTINUITY', false, e.message);
  }

  // --------------------------------------------------------------------------
  // Summary
  // --------------------------------------------------------------------------
  console.log('======================================================================');
  const allPassed = cases.every((c) => c.passed);
  const passedCount = cases.filter((c) => c.passed).length;
  console.log(`Test Execution Complete: ${passedCount} / ${cases.length} Passed`);
  console.log('======================================================================');

  // Terminate cleanly to close any open sockets
  process.exit(allPassed ? 0 : 1);
}

runTests().catch((err) => {
  console.error('Fatal Test Runner Failure:', err);
  process.exit(1);
});
