/**
 * Phase 9 Stage 5D.3D: Actual Firestore Rules Emulator Integration Test Suite.
 * Authoritative Regulatory Baseline: Solid Waste Management Rules, 2026 (SWM_2026).
 *
 * Genuine integration test suite verifying DRAFT_firestore.rules against the official
 * Firebase Firestore Emulator using @firebase/rules-unit-testing and modular Firestore SDK.
 *
 * Implements 18 actual Firestore SDK scenarios:
 * 1. Public access to approved knowledge.
 * 2. Public denial of pending, rejected and in-review knowledge.
 * 3. Rejection of unfiltered public queries.
 * 4. Acceptance of appropriately filtered approved-knowledge queries.
 * 5. Rejection of resident and guest knowledge writes.
 * 6. Rejection of self-approval.
 * 7. Rejection of AI inference approval without independent evidence.
 * 8. Rejection of REQUIRES_VERIFICATION approval.
 * 9. Rejection of invalid nested reviewNotes.
 * 10. Rejection of rejection without a meaningful reason.
 * 11. Rejection of version jumps.
 * 12. Rejection of submitter provenance modification.
 * 13. Rejection of standalone revision creation.
 * 14. Rejection of mismatched revision versions.
 * 15. Rejection of mismatched reviewer UID.
 * 16. Rejection of revision update and deletion.
 * 17. Acceptance of a valid atomic parent approval and matching revision transaction.
 * 18. Rejection of a transaction with an invalid parent/revision relationship.
 */

import fs from 'fs';
import path from 'path';
import {
  doc,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  collection,
  getDocs,
  query,
  where,
  runTransaction,
  Firestore,
} from 'firebase/firestore';

import type {
  RulesTestEnvironment,
  initializeTestEnvironment as InitTestEnvFn,
  assertSucceeds as AssertSucceedsFn,
  assertFails as AssertFailsFn,
} from '@firebase/rules-unit-testing';

const DEMO_PROJECT_ID = 'demo-segregate-rules-test';
const OWNER_EMAIL = 'ramyasusmitha.259@gmail.com';
const OWNER_UID = 'firebase_owner_uid_123';
const RESIDENT_UID = 'resident_uid_456';
const SUBMITTER_UID = 'community_submitter_789';

interface TestCaseResult {
  id: number;
  description: string;
  category: string;
  passed: boolean;
  notes: string;
  expressionLimitTripped?: boolean;
}

const testResults: TestCaseResult[] = [];

function recordResult(
  id: number,
  description: string,
  category: string,
  passed: boolean,
  notes: string,
  expressionLimitTripped: boolean = false
) {
  // If expression limit was tripped, the test CANNOT be considered passed under any circumstance
  const finalPassed = passed && !expressionLimitTripped;
  testResults.push({ id, description, category, passed: finalPassed, notes, expressionLimitTripped });
  const icon = finalPassed ? '✓ PASS' : '✗ FAIL';
  const exprTag = expressionLimitTripped ? ' [EXPRESSION_LIMIT_ERROR]' : '';
  console.log(`${icon} [#${String(id).padStart(2, '0')}] [${category}] ${description}${exprTag}`);
  if (!finalPassed) {
    console.error(`   Details: ${notes}`);
  }
}

// Canonical document fixture generators conforming strictly to DRAFT_firestore.rules
function createBaseKnowledgeDoc(id: string, overrides: Record<string, any> = {}) {
  const base = {
    id,
    reviewStatus: 'APPROVED',
    identity: {
      id: id.replace('vk_', ''),
      category: 'kitchen_organic',
      canonicalName: { en: 'Organic item', te: 'సేంద్రీయ పదార్థం', hi: 'जैविक अपशिष्ट' },
      aliases: { en: ['food scrap'], te: ['ఆహార వ్యర్థాలు'], hi: ['भोजन अपशिष्ट'] },
    },
    material: {
      primaryMaterial: 'organic_waste',
      secondaryMaterials: ['moisture'],
      isCompositeOrMultiLayer: false,
      possibleConditions: ['clean'],
    },
    classification: {
      assignedStream: 'wet',
      resolutionStatus: 'RESOLVED',
      safetyStatus: 'STANDARD',
      ruleCitation: 'SWM Rules 2026 Schedule I',
    },
    handling: {
      preparationSteps: { en: ['Segregate wet'], te: ['వేరు చేయండి'], hi: ['अलग करें'] },
      disposalGuidance: { en: 'Green bin', te: 'ఆకుపచ్చ డబ్బా', hi: 'हरा डिब्बा' },
    },
    availability: {
      availabilityStatus: 'RULE_SUPPORTED',
      isLocalServiceVerified: false,
    },
    provenance: {
      source: 'NATIONAL_RULE',
      sourceStatus: 'AUTHORITATIVE',
      reviewerUid: OWNER_UID,
      reviewerRole: 'PRODUCT_OWNER',
      version: 1,
      createdAt: '2026-04-01T00:00:00.000Z',
      updatedAt: '2026-04-01T00:00:00.000Z',
      submittedByUid: SUBMITTER_UID,
      submittedByEmail: 'submitter@example.com',
      originalSuggestionId: 'sug_test_001',
      reviewDecision: {
        reviewerUid: OWNER_UID,
        reviewerRole: 'PRODUCT_OWNER',
        decision: 'APPROVED',
        reviewedAt: '2026-04-01T00:00:00.000Z',
        reviewNotes: 'Standard biowaste classification verified against Schedule I.',
      },
    },
  };

  const mergedProvenance: Record<string, any> = {
    ...base.provenance,
    ...(overrides.provenance || {}),
  };

  // If reviewDecision is explicitly undefined in overrides.provenance, or if mergedProvenance.reviewDecision
  // evaluates to undefined, omit it entirely from the provenance map.
  // The Firestore SDK rejects any document containing undefined field values.
  if (
    (overrides.provenance && 'reviewDecision' in overrides.provenance && overrides.provenance.reviewDecision === undefined) ||
    mergedProvenance.reviewDecision === undefined
  ) {
    delete mergedProvenance.reviewDecision;
  } else if (overrides.provenance && overrides.provenance.reviewDecision !== undefined) {
    mergedProvenance.reviewDecision = overrides.provenance.reviewDecision;
  }

  return {
    ...base,
    ...overrides,
    identity: { ...base.identity, ...(overrides.identity || {}) },
    material: { ...base.material, ...(overrides.material || {}) },
    classification: { ...base.classification, ...(overrides.classification || {}) },
    handling: { ...base.handling, ...(overrides.handling || {}) },
    availability: { ...base.availability, ...(overrides.availability || {}) },
    provenance: mergedProvenance,
  };
}

function createBaseRevisionDoc(
  revId: string,
  knowledgeId: string,
  version: number,
  decision: string,
  reviewStatus: string,
  snapshot: any,
  overrides: Record<string, any> = {}
) {
  const rev: Record<string, any> = {
    id: revId,
    knowledgeId,
    version,
    decision,
    reviewStatus,
    reviewerUid: OWNER_UID,
    reviewerRole: 'PRODUCT_OWNER',
    reviewedAt: '2026-04-02T00:00:00.000Z',
    reviewNotes: 'Verified against local municipal guidelines.',
    changeSummary: `Revision to version ${version}`,
    previousVersion: version > 1 ? version - 1 : 1,
    snapshot,
    reviewDecision: {
      reviewerUid: OWNER_UID,
      reviewerRole: 'PRODUCT_OWNER',
      decision,
      reviewedAt: '2026-04-02T00:00:00.000Z',
      reviewNotes: 'Verified against local municipal guidelines.',
    },
    ...overrides,
  };

  if ('reviewDecision' in overrides && overrides.reviewDecision === undefined) {
    delete rev.reviewDecision;
  }

  return rev;
}

async function verifyNegativeOperation(
  assertFailsFn: typeof AssertFailsFn,
  promise: Promise<any>,
  expectedReasonDescription: string
): Promise<{ passed: boolean; expressionLimit: boolean; message: string }> {
  try {
    const error: any = await assertFailsFn(promise);
    const fullErrorStr = [
      error?.message,
      error?.details,
      error?.code,
      error?.stack,
      typeof error === 'object' ? JSON.stringify(error) : '',
      String(error),
    ].filter(Boolean).join(' ').toLowerCase();

    // Specific check for Firestore 1,000-expression evaluation limit error or rules evaluation failure
    // MUST check this BEFORE checking for permission-denied, because the emulator returns PERMISSION_DENIED
    // when the expression limit (1,000) is exceeded.
    const isExpressionLimit = fullErrorStr.includes('maximum of 1000 expressions')
      || fullErrorStr.includes('1000 expressions')
      || fullErrorStr.includes('expression limit')
      || fullErrorStr.includes('evaluation limit')
      || fullErrorStr.includes('evaluation error')
      || fullErrorStr.includes('fractional evaluation error')
      || fullErrorStr.includes('rules evaluation error')
      || fullErrorStr.includes('eval_error');

    if (isExpressionLimit) {
      return {
        passed: false,
        expressionLimit: true,
        message: `Evaluation limit tripped: ${error?.message || error}`,
      };
    }

    // Must be an actual security denial (permission-denied)
    const isPermissionDenied = error?.code === 'permission-denied'
      || fullErrorStr.includes('permission_denied')
      || fullErrorStr.includes('insufficient permissions')
      || fullErrorStr.includes('permission denied')
      || fullErrorStr.includes('permission-denied');

    if (isPermissionDenied) {
      return {
        passed: true,
        expressionLimit: false,
        message: `Denied as expected: ${expectedReasonDescription}`,
      };
    }

    return {
      passed: false,
      expressionLimit: false,
      message: `Failed with unexpected error code: ${error?.code || 'unknown'} - ${error?.message || error}`,
    };
  } catch (unexpectedSuccess: any) {
    return {
      passed: false,
      expressionLimit: false,
      message: `Operation unexpectedly SUCCEEDED when it was expected to be denied (${expectedReasonDescription})`,
    };
  }
}

export async function runFirestoreEmulatorTestSuite() {
  console.log('\n======================================================================');
  console.log('Phase 9 Stage 5D.3D: Actual Firestore Rules Emulator Integration Test Suite');
  console.log('======================================================================\n');

  // Attempt dynamic load of @firebase/rules-unit-testing to enable zero-dependency local runs
  let initTestEnv: typeof InitTestEnvFn;
  let assertSucceeds: typeof AssertSucceedsFn;
  let assertFails: typeof AssertFailsFn;

  try {
    // @ts-ignore
    const rulesPkg = await import('@firebase/rules-unit-testing');
    initTestEnv = rulesPkg.initializeTestEnvironment;
    assertSucceeds = rulesPkg.assertSucceeds;
    assertFails = rulesPkg.assertFails;
  } catch (err: any) {
    console.warn('\n[ENVIRONMENT NOTICE] @firebase/rules-unit-testing is not installed in the current environment.');
    console.warn('To run this genuine integration test suite against the official Firebase Firestore Emulator:');
    console.warn('  1. Ensure Java 11+ is installed on your host machine (Windows/local).');
    console.warn('  2. Install test runner dependency: npm install --save-dev @firebase/rules-unit-testing');
    console.warn('  3. Start the Firestore emulator:');
    console.warn('     firebase emulators:exec --only firestore "npx tsx tests/phase9_firestore_rules.emulator.test.ts"');
    console.warn('----------------------------------------------------------------------\n');
    return;
  }

  // Read DRAFT_firestore.rules explicitly (never active production rules)
  const draftRulesPath = path.resolve(process.cwd(), 'DRAFT_firestore.rules');
  if (!fs.existsSync(draftRulesPath)) {
    throw new Error(`DRAFT_firestore.rules not found at ${draftRulesPath}`);
  }
  const draftRules = fs.readFileSync(draftRulesPath, 'utf8');

  console.log(`Loaded draft rules from: ${draftRulesPath} (${draftRules.length} bytes)`);
  console.log(`Initializing test environment with demo project ID: ${DEMO_PROJECT_ID}...`);

  let testEnv: RulesTestEnvironment;
  try {
    testEnv = await initTestEnv({
      projectId: DEMO_PROJECT_ID,
      firestore: {
        rules: draftRules,
      },
    });
  } catch (envInitErr: any) {
    console.error('Failed to connect to Firestore Emulator daemon:', envInitErr.message);
    console.error('Ensure the Firestore Emulator is running (e.g. via `firebase emulators:start --only firestore`).');
    return;
  }

  try {
    // Contexts
    const unauthDb = testEnv.unauthenticatedContext().firestore();
    const residentDb = testEnv.authenticatedContext(RESIDENT_UID, { email: 'resident@example.com' }).firestore();
    const ownerDb = testEnv.authenticatedContext(OWNER_UID, { email: OWNER_EMAIL }).firestore();

    // Setup initial fixtures using withSecurityRulesDisabled (never used for test assertions)
    await testEnv.withSecurityRulesDisabled(async (adminContext) => {
      const adminDb = adminContext.firestore();

      // 1. Approved item for public read & queries
      await setDoc(
        doc(adminDb, 'verifiedKnowledge', 'vk_public_approved'),
        createBaseKnowledgeDoc('vk_public_approved', { reviewStatus: 'APPROVED' })
      );

      // 2. Pending item
      await setDoc(
        doc(adminDb, 'verifiedKnowledge', 'vk_public_pending'),
        createBaseKnowledgeDoc('vk_public_pending', {
          reviewStatus: 'PENDING_REVIEW',
          provenance: { reviewDecision: undefined },
        })
      );

      // 3. In-review item
      await setDoc(
        doc(adminDb, 'verifiedKnowledge', 'vk_public_in_review'),
        createBaseKnowledgeDoc('vk_public_in_review', {
          reviewStatus: 'IN_REVIEW',
          provenance: { reviewDecision: undefined },
        })
      );

      // 4. Rejected item
      await setDoc(
        doc(adminDb, 'verifiedKnowledge', 'vk_public_rejected'),
        createBaseKnowledgeDoc('vk_public_rejected', {
          reviewStatus: 'REJECTED',
          provenance: {
            rejectionReason: 'Contaminated beyond acceptable municipal limit.',
            reviewDecision: {
              reviewerUid: OWNER_UID,
              reviewerRole: 'PRODUCT_OWNER',
              decision: 'REJECTED',
              reviewedAt: '2026-04-01T00:00:00.000Z',
              rejectionReason: 'Contaminated beyond acceptable municipal limit.',
            },
          },
        })
      );

      // 5. Self-submitted item by owner for self-approval test
      await setDoc(
        doc(adminDb, 'verifiedKnowledge', 'vk_self_submitted'),
        createBaseKnowledgeDoc('vk_self_submitted', {
          reviewStatus: 'PENDING_REVIEW',
          provenance: {
            submittedByUid: OWNER_UID,
            submittedByEmail: OWNER_EMAIL,
            reviewDecision: undefined,
          },
        })
      );

      // 6. Item to reject
      await setDoc(
        doc(adminDb, 'verifiedKnowledge', 'vk_to_reject'),
        createBaseKnowledgeDoc('vk_to_reject', {
          reviewStatus: 'PENDING_REVIEW',
          provenance: { reviewDecision: undefined },
        })
      );

      // 7. Item for version jump test
      await setDoc(
        doc(adminDb, 'verifiedKnowledge', 'vk_version_jump'),
        createBaseKnowledgeDoc('vk_version_jump', {
          reviewStatus: 'PENDING_REVIEW',
          provenance: { version: 1, reviewDecision: undefined },
        })
      );

      // 8. Item for provenance tamper test
      await setDoc(
        doc(adminDb, 'verifiedKnowledge', 'vk_provenance_tamper'),
        createBaseKnowledgeDoc('vk_provenance_tamper', {
          reviewStatus: 'PENDING_REVIEW',
          provenance: {
            submittedByUid: SUBMITTER_UID,
            submittedByEmail: 'submitter@example.com',
            originalSuggestionId: 'sug_orig_123',
            reviewDecision: undefined,
          },
        })
      );

      // 9. Existing historical revision for immutability test
      await setDoc(
        doc(adminDb, 'verifiedKnowledge', 'vk_public_approved', 'revisions', 'rev_immutable_001'),
        createBaseRevisionDoc(
          'rev_immutable_001',
          'vk_public_approved',
          1,
          'APPROVED',
          'APPROVED',
          createBaseKnowledgeDoc('vk_public_approved')
        )
      );

      // 10. Atomic approval target
      await setDoc(
        doc(adminDb, 'verifiedKnowledge', 'vk_atomic_target'),
        createBaseKnowledgeDoc('vk_atomic_target', {
          reviewStatus: 'PENDING_REVIEW',
          provenance: { version: 1, reviewDecision: undefined },
        })
      );

      // 11. Transaction relationship mismatch target
      await setDoc(
        doc(adminDb, 'verifiedKnowledge', 'vk_mismatch_target'),
        createBaseKnowledgeDoc('vk_mismatch_target', {
          reviewStatus: 'PENDING_REVIEW',
          provenance: { version: 1, reviewDecision: undefined },
        })
      );
    });

    // -------------------------------------------------------------------------
    // SCENARIO 1: Public access to approved knowledge (Positive)
    // -------------------------------------------------------------------------
    try {
      const snap = await assertSucceeds(getDoc(doc(unauthDb, 'verifiedKnowledge', 'vk_public_approved')));
      const passed = snap.exists() && snap.data()?.reviewStatus === 'APPROVED';
      recordResult(
        1,
        'Public access to approved knowledge (Positive)',
        'READ_PERMISSIONS',
        passed,
        passed ? 'Unauthenticated read of APPROVED document succeeded' : 'Document not found or status not approved'
      );
    } catch (err: any) {
      const errStr = (err?.message || err?.toString() || '').toLowerCase();
      const isExp = errStr.includes('1000 expressions') || errStr.includes('expression limit') || errStr.includes('evaluation error');
      recordResult(1, 'Public access to approved knowledge', 'READ_PERMISSIONS', false, err.message, isExp);
    }

    // -------------------------------------------------------------------------
    // SCENARIO 2: Public denial of pending, rejected and in-review knowledge (Negative)
    // -------------------------------------------------------------------------
    try {
      const p1 = await verifyNegativeOperation(assertFails, getDoc(doc(unauthDb, 'verifiedKnowledge', 'vk_public_pending')), 'pending knowledge read');
      const p2 = await verifyNegativeOperation(assertFails, getDoc(doc(unauthDb, 'verifiedKnowledge', 'vk_public_in_review')), 'in-review knowledge read');
      const p3 = await verifyNegativeOperation(assertFails, getDoc(doc(unauthDb, 'verifiedKnowledge', 'vk_public_rejected')), 'rejected knowledge read');

      const passed = p1.passed && p2.passed && p3.passed;
      const expressionLimit = p1.expressionLimit || p2.expressionLimit || p3.expressionLimit;
      recordResult(
        2,
        'Public denial of pending, rejected and in-review knowledge (Negative)',
        'READ_PERMISSIONS',
        passed,
        passed ? 'All non-approved reads strictly denied' : `${p1.message}; ${p2.message}; ${p3.message}`,
        expressionLimit
      );
    } catch (err: any) {
      const errStr = (err?.message || err?.toString() || '').toLowerCase();
      const isExp = errStr.includes('1000 expressions') || errStr.includes('expression limit') || errStr.includes('evaluation error');
      recordResult(2, 'Public denial of non-approved knowledge', 'READ_PERMISSIONS', false, err.message, isExp);
    }

    // -------------------------------------------------------------------------
    // SCENARIO 3: Rejection of unfiltered public queries (Negative)
    // -------------------------------------------------------------------------
    try {
      const res = await verifyNegativeOperation(
        assertFails,
        getDocs(collection(unauthDb, 'verifiedKnowledge')),
        'unfiltered broad collection query by unauthenticated client'
      );
      recordResult(
        3,
        'Rejection of unfiltered public queries (Negative)',
        'QUERY_FILTER_GUARD',
        res.passed,
        res.message,
        res.expressionLimit
      );
    } catch (err: any) {
      const errStr = (err?.message || err?.toString() || '').toLowerCase();
      const isExp = errStr.includes('1000 expressions') || errStr.includes('expression limit') || errStr.includes('evaluation error');
      recordResult(3, 'Rejection of unfiltered public queries', 'QUERY_FILTER_GUARD', false, err.message, isExp);
    }

    // -------------------------------------------------------------------------
    // SCENARIO 4: Acceptance of appropriately filtered approved-knowledge queries (Positive)
    // -------------------------------------------------------------------------
    try {
      const approvedQuery = query(collection(unauthDb, 'verifiedKnowledge'), where('reviewStatus', '==', 'APPROVED'));
      const snap = await assertSucceeds(getDocs(approvedQuery));
      const passed = snap.docs.length > 0 && snap.docs.every((d) => d.data().reviewStatus === 'APPROVED');
      recordResult(
        4,
        'Acceptance of appropriately filtered approved-knowledge queries (Positive)',
        'QUERY_FILTER_GUARD',
        passed,
        passed ? `Filtered query succeeded with ${snap.docs.length} approved items` : 'No documents returned or unapproved items returned'
      );
    } catch (err: any) {
      const errStr = (err?.message || err?.toString() || '').toLowerCase();
      const isExp = errStr.includes('1000 expressions') || errStr.includes('expression limit') || errStr.includes('evaluation error');
      recordResult(4, 'Acceptance of filtered approved queries', 'QUERY_FILTER_GUARD', false, err.message, isExp);
    }

    // -------------------------------------------------------------------------
    // SCENARIO 5: Rejection of resident and guest knowledge writes (Negative)
    // -------------------------------------------------------------------------
    try {
      const sample = createBaseKnowledgeDoc('vk_hack_sample');
      const r1 = await verifyNegativeOperation(assertFails, setDoc(doc(residentDb, 'verifiedKnowledge', 'vk_hack_resident'), sample), 'resident create');
      const r2 = await verifyNegativeOperation(assertFails, setDoc(doc(unauthDb, 'verifiedKnowledge', 'vk_hack_guest'), sample), 'guest create');
      const r3 = await verifyNegativeOperation(assertFails, deleteDoc(doc(residentDb, 'verifiedKnowledge', 'vk_public_approved')), 'resident delete');

      const passed = r1.passed && r2.passed && r3.passed;
      recordResult(
        5,
        'Rejection of resident and guest knowledge writes (Negative)',
        'WRITE_ROLE_GUARD',
        passed,
        passed ? 'Resident and unauthenticated write operations strictly blocked' : `${r1.message}; ${r2.message}; ${r3.message}`,
        r1.expressionLimit || r2.expressionLimit || r3.expressionLimit
      );
    } catch (err: any) {
      const errStr = (err?.message || err?.toString() || '').toLowerCase();
      const isExp = errStr.includes('1000 expressions') || errStr.includes('expression limit') || errStr.includes('evaluation error');
      recordResult(5, 'Rejection of resident and guest writes', 'WRITE_ROLE_GUARD', false, err.message, isExp);
    }

    // -------------------------------------------------------------------------
    // SCENARIO 6: Rejection of self-approval (Negative)
    // -------------------------------------------------------------------------
    try {
      // Owner submitted suggestion; owner attempts to approve it
      const selfApprovalPayload = {
        reviewStatus: 'APPROVED',
        'provenance.version': 2,
        'provenance.reviewerUid': OWNER_UID,
        'provenance.reviewDecision': {
          reviewerUid: OWNER_UID,
          reviewerRole: 'PRODUCT_OWNER',
          decision: 'APPROVED',
          reviewedAt: '2026-04-02T00:00:00.000Z',
          reviewNotes: 'Self-approval attempt.',
        },
      };
      const res = await verifyNegativeOperation(
        assertFails,
        updateDoc(doc(ownerDb, 'verifiedKnowledge', 'vk_self_submitted'), selfApprovalPayload),
        'submitter attempting to approve their own submitted suggestion'
      );
      recordResult(
        6,
        'Rejection of self-approval (Negative)',
        'SELF_APPROVAL_PREVENTION',
        res.passed,
        res.message,
        res.expressionLimit
      );
    } catch (err: any) {
      const errStr = (err?.message || err?.toString() || '').toLowerCase();
      const isExp = errStr.includes('1000 expressions') || errStr.includes('expression limit') || errStr.includes('evaluation error');
      recordResult(6, 'Rejection of self-approval', 'SELF_APPROVAL_PREVENTION', false, err.message, isExp);
    }

    // -------------------------------------------------------------------------
    // SCENARIO 7: Rejection of AI inference approval without independent evidence (Negative)
    // -------------------------------------------------------------------------
    try {
      const uncorroboratedAi = createBaseKnowledgeDoc('vk_ai_uncorroborated', {
        reviewStatus: 'APPROVED',
        provenance: {
          source: 'AI_INFERENCE',
          sourceStatus: 'AUTHORITATIVE',
          regulatoryCitation: '', // Missing regulatory citation!
          reviewDecision: {
            reviewerUid: OWNER_UID,
            reviewerRole: 'PRODUCT_OWNER',
            decision: 'APPROVED',
            reviewedAt: '2026-04-01T00:00:00.000Z',
          },
        },
        availability: {
          availabilityStatus: 'RULE_SUPPORTED',
          isLocalServiceVerified: false, // No verified local service!
        },
      });

      const res = await verifyNegativeOperation(
        assertFails,
        setDoc(doc(ownerDb, 'verifiedKnowledge', 'vk_ai_uncorroborated'), uncorroboratedAi),
        'AI inference approved without independent regulatory citation or verified local service'
      );
      recordResult(
        7,
        'Rejection of AI inference approval without independent evidence (Negative)',
        'AI_EVIDENCE_GUARD',
        res.passed,
        res.message,
        res.expressionLimit
      );
    } catch (err: any) {
      const errStr = (err?.message || err?.toString() || '').toLowerCase();
      const isExp = errStr.includes('1000 expressions') || errStr.includes('expression limit') || errStr.includes('evaluation error');
      recordResult(7, 'Rejection of AI inference without evidence', 'AI_EVIDENCE_GUARD', false, err.message, isExp);
    }

    // -------------------------------------------------------------------------
    // SCENARIO 8: Rejection of REQUIRES_VERIFICATION approval (Negative)
    // -------------------------------------------------------------------------
    try {
      const requiresVerifDoc = createBaseKnowledgeDoc('vk_req_verif_approved', {
        reviewStatus: 'APPROVED',
        provenance: {
          sourceStatus: 'REQUIRES_VERIFICATION', // Inconsistent: cannot be APPROVED!
          reviewDecision: {
            reviewerUid: OWNER_UID,
            reviewerRole: 'PRODUCT_OWNER',
            decision: 'APPROVED',
            reviewedAt: '2026-04-01T00:00:00.000Z',
          },
        },
      });

      const res = await verifyNegativeOperation(
        assertFails,
        setDoc(doc(ownerDb, 'verifiedKnowledge', 'vk_req_verif_approved'), requiresVerifDoc),
        'record with sourceStatus == REQUIRES_VERIFICATION attempting to be APPROVED'
      );
      recordResult(
        8,
        'Rejection of REQUIRES_VERIFICATION approval (Negative)',
        'SOURCE_STATUS_INVARIANT',
        res.passed,
        res.message,
        res.expressionLimit
      );
    } catch (err: any) {
      const errStr = (err?.message || err?.toString() || '').toLowerCase();
      const isExp = errStr.includes('1000 expressions') || errStr.includes('expression limit') || errStr.includes('evaluation error');
      recordResult(8, 'Rejection of REQUIRES_VERIFICATION approval', 'SOURCE_STATUS_INVARIANT', false, err.message, isExp);
    }

    // -------------------------------------------------------------------------
    // SCENARIO 9: Rejection of invalid nested reviewNotes (Negative)
    // -------------------------------------------------------------------------
    try {
      // reviewDecision.reviewNotes > 500 characters
      const oversizedNotes = 'N'.repeat(501);
      const badNotesRevision = createBaseRevisionDoc(
        'rev_bad_notes_001',
        'vk_public_approved',
        2,
        'APPROVED',
        'APPROVED',
        createBaseKnowledgeDoc('vk_public_approved'),
        {
          reviewDecision: {
            reviewerUid: OWNER_UID,
            reviewerRole: 'PRODUCT_OWNER',
            decision: 'APPROVED',
            reviewedAt: '2026-04-02T00:00:00.000Z',
            reviewNotes: oversizedNotes,
          },
        }
      );

      const res = await verifyNegativeOperation(
        assertFails,
        setDoc(doc(ownerDb, 'verifiedKnowledge', 'vk_public_approved', 'revisions', 'rev_bad_notes_001'), badNotesRevision),
        'nested reviewDecision.reviewNotes exceeding 500 characters'
      );
      recordResult(
        9,
        'Rejection of invalid nested reviewNotes (Negative)',
        'SCHEMA_CONSTRAINT',
        res.passed,
        res.message,
        res.expressionLimit
      );
    } catch (err: any) {
      const errStr = (err?.message || err?.toString() || '').toLowerCase();
      const isExp = errStr.includes('1000 expressions') || errStr.includes('expression limit') || errStr.includes('evaluation error');
      recordResult(9, 'Rejection of invalid nested reviewNotes', 'SCHEMA_CONSTRAINT', false, err.message, isExp);
    }

    // -------------------------------------------------------------------------
    // SCENARIO 10: Rejection of rejection without a meaningful reason (Negative)
    // -------------------------------------------------------------------------
    try {
      // Rejecting without rejectionReason
      const rejectionWithoutReasonPayload = {
        reviewStatus: 'REJECTED',
        'provenance.version': 2,
        'provenance.rejectionReason': '', // Missing substantive reason!
        'provenance.reviewDecision': {
          reviewerUid: OWNER_UID,
          reviewerRole: 'PRODUCT_OWNER',
          decision: 'REJECTED',
          reviewedAt: '2026-04-02T00:00:00.000Z',
        },
      };

      const res = await verifyNegativeOperation(
        assertFails,
        updateDoc(doc(ownerDb, 'verifiedKnowledge', 'vk_to_reject'), rejectionWithoutReasonPayload),
        'transitioning to REJECTED without a substantive rejection reason (>= 5 chars)'
      );
      recordResult(
        10,
        'Rejection of rejection without a meaningful reason (Negative)',
        'MANDATORY_REJECTION_REASON',
        res.passed,
        res.message,
        res.expressionLimit
      );
    } catch (err: any) {
      const errStr = (err?.message || err?.toString() || '').toLowerCase();
      const isExp = errStr.includes('1000 expressions') || errStr.includes('expression limit') || errStr.includes('evaluation error');
      recordResult(10, 'Rejection of rejection without reason', 'MANDATORY_REJECTION_REASON', false, err.message, isExp);
    }

    // -------------------------------------------------------------------------
    // SCENARIO 11: Rejection of version jumps (Negative)
    // -------------------------------------------------------------------------
    try {
      // Existing is version 1; jumping directly to version 3
      const jumpPayload = {
        'provenance.version': 3,
      };

      const res = await verifyNegativeOperation(
        assertFails,
        updateDoc(doc(ownerDb, 'verifiedKnowledge', 'vk_version_jump'), jumpPayload),
        'updating knowledge record with version jump (+2 instead of +1)'
      );
      recordResult(
        11,
        'Rejection of version jumps (Negative)',
        'VERSION_MONOTONICITY',
        res.passed,
        res.message,
        res.expressionLimit
      );
    } catch (err: any) {
      const errStr = (err?.message || err?.toString() || '').toLowerCase();
      const isExp = errStr.includes('1000 expressions') || errStr.includes('expression limit') || errStr.includes('evaluation error');
      recordResult(11, 'Rejection of version jumps', 'VERSION_MONOTONICITY', false, err.message, isExp);
    }

    // -------------------------------------------------------------------------
    // SCENARIO 12: Rejection of submitter provenance modification (Negative)
    // -------------------------------------------------------------------------
    try {
      // Attempting to modify submittedByUid
      const tamperPayload = {
        'provenance.version': 2,
        'provenance.submittedByUid': 'attacker_injected_uid',
      };

      const res = await verifyNegativeOperation(
        assertFails,
        updateDoc(doc(ownerDb, 'verifiedKnowledge', 'vk_provenance_tamper'), tamperPayload),
        'altering original submittedByUid in provenance during update'
      );
      recordResult(
        12,
        'Rejection of submitter provenance modification (Negative)',
        'PROVENANCE_IMMUTABILITY',
        res.passed,
        res.message,
        res.expressionLimit
      );
    } catch (err: any) {
      const errStr = (err?.message || err?.toString() || '').toLowerCase();
      const isExp = errStr.includes('1000 expressions') || errStr.includes('expression limit') || errStr.includes('evaluation error');
      recordResult(12, 'Rejection of submitter provenance modification', 'PROVENANCE_IMMUTABILITY', false, err.message, isExp);
    }

    // -------------------------------------------------------------------------
    // SCENARIO 13: Rejection of standalone revision creation (Negative)
    // -------------------------------------------------------------------------
    try {
      // Creating revision document directly without parent document write in transaction
      const standaloneRevision = createBaseRevisionDoc(
        'rev_standalone_hack',
        'vk_public_approved',
        2,
        'APPROVED',
        'APPROVED',
        createBaseKnowledgeDoc('vk_public_approved')
      );

      const res = await verifyNegativeOperation(
        assertFails,
        setDoc(doc(ownerDb, 'verifiedKnowledge', 'vk_public_approved', 'revisions', 'rev_standalone_hack'), standaloneRevision),
        'creating revision document standalone without parent write in transaction'
      );
      recordResult(
        13,
        'Rejection of standalone revision creation (Negative)',
        'ATOMIC_TRANSACTION_GATE',
        res.passed,
        res.message,
        res.expressionLimit
      );
    } catch (err: any) {
      const errStr = (err?.message || err?.toString() || '').toLowerCase();
      const isExp = errStr.includes('1000 expressions') || errStr.includes('expression limit') || errStr.includes('evaluation error');
      recordResult(13, 'Rejection of standalone revision creation', 'ATOMIC_TRANSACTION_GATE', false, err.message, isExp);
    }

    // -------------------------------------------------------------------------
    // SCENARIO 14: Rejection of mismatched revision versions (Negative)
    // -------------------------------------------------------------------------
    try {
      // In transaction: parent updated to version 2, but revision has version 1
      const res = await verifyNegativeOperation(
        assertFails,
        runTransaction(ownerDb, async (tx) => {
          const pRef = doc(ownerDb, 'verifiedKnowledge', 'vk_atomic_target');
          const rRef = doc(ownerDb, 'verifiedKnowledge', 'vk_atomic_target', 'revisions', 'rev_mismatched_v1');

          const incomingParent = createBaseKnowledgeDoc('vk_atomic_target', {
            reviewStatus: 'APPROVED',
            provenance: {
              version: 2,
              reviewDecision: {
                reviewerUid: OWNER_UID,
                reviewerRole: 'PRODUCT_OWNER',
                decision: 'APPROVED',
                reviewedAt: '2026-04-02T00:00:00.000Z',
              },
            },
          });

          const mismatchedRev = createBaseRevisionDoc(
            'rev_mismatched_v1',
            'vk_atomic_target',
            1, // MISMATCHED VERSION (1 vs 2)!
            'APPROVED',
            'APPROVED',
            incomingParent
          );

          tx.set(pRef, incomingParent);
          tx.set(rRef, mismatchedRev);
        }),
        'transaction with revision version not matching parent provenance.version'
      );
      recordResult(
        14,
        'Rejection of mismatched revision versions (Negative)',
        'ATOMIC_TRANSACTION_GATE',
        res.passed,
        res.message,
        res.expressionLimit
      );
    } catch (err: any) {
      const errStr = (err?.message || err?.toString() || '').toLowerCase();
      const isExp = errStr.includes('1000 expressions') || errStr.includes('expression limit') || errStr.includes('evaluation error');
      recordResult(14, 'Rejection of mismatched revision versions', 'ATOMIC_TRANSACTION_GATE', false, err.message, isExp);
    }

    // -------------------------------------------------------------------------
    // SCENARIO 15: Rejection of mismatched reviewer UID (Negative)
    // -------------------------------------------------------------------------
    try {
      // In transaction: revision reviewerUid does not match auth.uid
      const res = await verifyNegativeOperation(
        assertFails,
        runTransaction(ownerDb, async (tx) => {
          const pRef = doc(ownerDb, 'verifiedKnowledge', 'vk_atomic_target');
          const rRef = doc(ownerDb, 'verifiedKnowledge', 'vk_atomic_target', 'revisions', 'rev_spoofed_reviewer');

          const incomingParent = createBaseKnowledgeDoc('vk_atomic_target', {
            reviewStatus: 'APPROVED',
            provenance: {
              version: 2,
              reviewDecision: {
                reviewerUid: OWNER_UID,
                reviewerRole: 'PRODUCT_OWNER',
                decision: 'APPROVED',
                reviewedAt: '2026-04-02T00:00:00.000Z',
              },
            },
          });

          const spoofedRev = createBaseRevisionDoc(
            'rev_spoofed_reviewer',
            'vk_atomic_target',
            2,
            'APPROVED',
            'APPROVED',
            incomingParent,
            { reviewerUid: 'another_user_uid_spoofed' } // MISMATCHED REVIEWER UID!
          );

          tx.set(pRef, incomingParent);
          tx.set(rRef, spoofedRev);
        }),
        'transaction with revision reviewerUid not matching authenticated reviewer'
      );
      recordResult(
        15,
        'Rejection of mismatched reviewer UID (Negative)',
        'ATOMIC_TRANSACTION_GATE',
        res.passed,
        res.message,
        res.expressionLimit
      );
    } catch (err: any) {
      const errStr = (err?.message || err?.toString() || '').toLowerCase();
      const isExp = errStr.includes('1000 expressions') || errStr.includes('expression limit') || errStr.includes('evaluation error');
      recordResult(15, 'Rejection of mismatched reviewer UID', 'ATOMIC_TRANSACTION_GATE', false, err.message, isExp);
    }

    // -------------------------------------------------------------------------
    // SCENARIO 16: Rejection of revision update and deletion (Negative)
    // -------------------------------------------------------------------------
    try {
      const uRes = await verifyNegativeOperation(
        assertFails,
        updateDoc(doc(ownerDb, 'verifiedKnowledge', 'vk_public_approved', 'revisions', 'rev_immutable_001'), {
          reviewNotes: 'Malicious modification of immutable audit record.',
        }),
        'modifying historical revision record'
      );

      const dRes = await verifyNegativeOperation(
        assertFails,
        deleteDoc(doc(ownerDb, 'verifiedKnowledge', 'vk_public_approved', 'revisions', 'rev_immutable_001')),
        'deleting historical revision record'
      );

      const passed = uRes.passed && dRes.passed;
      recordResult(
        16,
        'Rejection of revision update and deletion (Negative)',
        'REVISION_IMMUTABILITY',
        passed,
        passed ? 'Revision update and deletion both strictly forbidden' : `${uRes.message}; ${dRes.message}`,
        uRes.expressionLimit || dRes.expressionLimit
      );
    } catch (err: any) {
      const errStr = (err?.message || err?.toString() || '').toLowerCase();
      const isExp = errStr.includes('1000 expressions') || errStr.includes('expression limit') || errStr.includes('evaluation error');
      recordResult(16, 'Rejection of revision update and deletion', 'REVISION_IMMUTABILITY', false, err.message, isExp);
    }

    // -------------------------------------------------------------------------
    // SCENARIO 17: Acceptance of a valid atomic parent approval and matching revision transaction (Positive)
    // -------------------------------------------------------------------------
    try {
      const targetId = 'vk_atomic_target';
      const revId = 'rev_atomic_valid_002';

      const incomingParent = createBaseKnowledgeDoc(targetId, {
        reviewStatus: 'APPROVED',
        provenance: {
          version: 2,
          submittedByUid: SUBMITTER_UID,
          submittedByEmail: 'submitter@example.com',
          originalSuggestionId: 'sug_test_001',
          reviewDecision: {
            reviewerUid: OWNER_UID,
            reviewerRole: 'PRODUCT_OWNER',
            decision: 'APPROVED',
            reviewedAt: '2026-04-02T00:00:00.000Z',
            reviewNotes: 'Atomic approval transaction with matching revision record.',
          },
        },
      });

      const matchingRevision = createBaseRevisionDoc(
        revId,
        targetId,
        2,
        'APPROVED',
        'APPROVED',
        incomingParent,
        {
          reviewerUid: OWNER_UID,
          reviewNotes: 'Atomic approval transaction with matching revision record.',
          reviewDecision: {
            reviewerUid: OWNER_UID,
            reviewerRole: 'PRODUCT_OWNER',
            decision: 'APPROVED',
            reviewedAt: '2026-04-02T00:00:00.000Z',
            reviewNotes: 'Atomic approval transaction with matching revision record.',
          },
        }
      );

      await assertSucceeds(
        runTransaction(ownerDb, async (tx) => {
          const pRef = doc(ownerDb, 'verifiedKnowledge', targetId);
          const rRef = doc(ownerDb, 'verifiedKnowledge', targetId, 'revisions', revId);

          tx.set(pRef, incomingParent);
          tx.set(rRef, matchingRevision);
        })
      );

      recordResult(
        17,
        'Acceptance of a valid atomic parent approval and matching revision transaction (Positive)',
        'ATOMIC_TRANSACTION_GATE',
        true,
        'Real Firestore transaction atomically updated parent to APPROVED v2 and created matching revision'
      );
    } catch (err: any) {
      const errStr = (err?.message || err?.toString() || '').toLowerCase();
      const isExp = errStr.includes('1000 expressions') || errStr.includes('expression limit') || errStr.includes('evaluation error');
      recordResult(17, 'Valid atomic parent approval and revision transaction', 'ATOMIC_TRANSACTION_GATE', false, err.message, isExp);
    }

    // -------------------------------------------------------------------------
    // SCENARIO 18: Rejection of a transaction with an invalid parent/revision relationship (Negative)
    // -------------------------------------------------------------------------
    try {
      const targetId = 'vk_mismatch_target';
      const revId = 'rev_contradictory_002';

      const incomingParent = createBaseKnowledgeDoc(targetId, {
        reviewStatus: 'APPROVED',
        provenance: {
          version: 2,
          reviewDecision: {
            reviewerUid: OWNER_UID,
            reviewerRole: 'PRODUCT_OWNER',
            decision: 'APPROVED',
            reviewedAt: '2026-04-02T00:00:00.000Z',
          },
        },
      });

      // Contradictory revision: decision is REJECTED while parent is APPROVED
      const contradictoryRevision = createBaseRevisionDoc(
        revId,
        targetId,
        2,
        'REJECTED', // CONTRADICTORY!
        'REJECTED', // CONTRADICTORY!
        incomingParent,
        {
          rejectionReason: 'Contradictory state simulation.',
          reviewDecision: {
            reviewerUid: OWNER_UID,
            reviewerRole: 'PRODUCT_OWNER',
            decision: 'REJECTED',
            reviewedAt: '2026-04-02T00:00:00.000Z',
            rejectionReason: 'Contradictory state simulation.',
          },
        }
      );

      const res = await verifyNegativeOperation(
        assertFails,
        runTransaction(ownerDb, async (tx) => {
          const pRef = doc(ownerDb, 'verifiedKnowledge', targetId);
          const rRef = doc(ownerDb, 'verifiedKnowledge', targetId, 'revisions', revId);

          tx.set(pRef, incomingParent);
          tx.set(rRef, contradictoryRevision);
        }),
        'transaction with contradictory parent decision (APPROVED) and revision decision (REJECTED)'
      );
      recordResult(
        18,
        'Rejection of a transaction with an invalid parent/revision relationship (Negative)',
        'ATOMIC_TRANSACTION_GATE',
        res.passed,
        res.message,
        res.expressionLimit
      );
    } catch (err: any) {
      const errStr = (err?.message || err?.toString() || '').toLowerCase();
      const isExp = errStr.includes('1000 expressions') || errStr.includes('expression limit') || errStr.includes('evaluation error');
      recordResult(18, 'Rejection of invalid parent/revision relationship', 'ATOMIC_TRANSACTION_GATE', false, err.message, isExp);
    }

    console.log('\n======================================================================');
    const passedCount = testResults.filter((r) => r.passed).length;
    const failedCount = testResults.length - passedCount;
    const expressionLimitCount = testResults.filter((r) => r.expressionLimitTripped).length;
    console.log(`Emulator Test Suite Completed: ${passedCount} / ${testResults.length} Passed (${failedCount} Failed)`);
    if (expressionLimitCount > 0) {
      console.error(`[CRITICAL] ${expressionLimitCount} test(s) encountered Firestore expression-limit evaluation errors!`);
    } else {
      console.log('Zero expression-limit evaluation errors detected.');
    }
    console.log('======================================================================\n');

    if (failedCount > 0) {
      process.exitCode = 1;
    }
  } finally {
    // Guaranteed cleanup of test environment
    console.log('Cleaning up Firestore test environment...');
    await testEnv.cleanup();
    console.log('Test environment cleanup complete.');
  }
}

// Auto-run when executed directly via tsx, node, or test runners
runFirestoreEmulatorTestSuite()
  .then(() => {
    if (process.exitCode && process.exitCode !== 0) {
      process.exit(process.exitCode);
    }
  })
  .catch((fatalErr) => {
    console.error('Fatal unhandled error during emulator test suite execution:', fatalErr);
    process.exit(1);
  });
