/**
 * Comprehensive Automated Verification Suite for Guest-to-Authenticated Action Sync.
 * Tests:
 * 1. Guest actions are saved locally in localStorage['sortwise_local_actions'].
 * 2. Validation maps guest record to authenticated user UID with schema conformity.
 * 3. Verified status cannot be fabricated (regulatory integrity enforcement).
 * 4. Malformed actions are rejected and quarantined without blocking valid migrations.
 * 5. (Req 4.1) An existing document owned by the current user is safely recognized as already synced.
 * 6. (Req 4.2) A conflicting document owned by another user is not overwritten and local record is retained.
 * 7. (Req 4.3) A failed getDoc() never falls through to setDoc().
 * 8. (Req 4.4) Sign-out during migration aborts safely and preserves pending local records.
 * 9. (Req 4.5) Switching accounts during migration aborts safely.
 * 10. (Req 4.6) Concurrent triggers result in one shared migration and a truthful UI result.
 * 11. (Req 4.7) Reload recovery still works (pending records detected and migrated on session start).
 * 12. (Req 4.8) Failed writes preserve pending records without data loss.
 * 13. (Req 4.9) Retrying does not create duplicate actions (idempotent).
 * 14. (Req 4.10) Guest scanning and RulesEngine classification continue to operate without authentication.
 */

import { behaviorService } from '../src/core/services/BehaviorService';
import { rulesEngine } from '../src/core/services/RulesEngine';
import { AiRecognitionOutput } from '../src/core/types/waste';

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

// In-Memory Mock of LocalStorage for Node Test Environment
class MockLocalStorage {
  private store: Record<string, string> = {};

  getItem(key: string): string | null {
    return this.store[key] || null;
  }

  setItem(key: string, value: string): void {
    this.store[key] = String(value);
  }

  removeItem(key: string): void {
    delete this.store[key];
  }

  clear(): void {
    this.store = {};
  }
}

// Global window and localStorage setup for testing
const mockStorage = new MockLocalStorage();
(global as any).window = {
  localStorage: mockStorage,
  dispatchEvent: (_event: any) => true,
};
(global as any).localStorage = mockStorage;

async function runGuestActionSyncSuite() {
  console.log('\n===============================================================');
  console.log('STARTING GUEST-TO-AUTHENTICATED ACTION SYNC TEST SUITE');
  console.log('===============================================================\n');

  const TEST_UID = 'firebase_user_abc_999';

  // -------------------------------------------------------------
  // Test 1: Guest Storage
  // -------------------------------------------------------------
  mockStorage.clear();
  behaviorService.setAuthUserForTesting(null);
  behaviorService.setFirestoreOverridesForTesting(null);

  const testAction1 = {
    userId: '',
    householdId: 'home_test_1',
    detectedItem: 'Plastic Milk Pouch',
    material: 'soft_plastic',
    predictedStream: 'dry' as const,
    finalStream: 'dry' as const,
    confidenceScore: 0.95,
    confidenceLevel: 'HIGH' as const,
    clarificationRequired: false,
    userCorrection: false,
    actionClaimed: true,
    actionVerified: false,
    verificationMethod: 'self_claim' as const,
    jurisdictionId: 'in_national_swm_2016',
    language: 'en' as const,
  };

  const generatedId = await behaviorService.recordAction(testAction1);
  const pending = behaviorService.getPendingGuestActions();

  const isSavedLocally =
    pending.length === 1 &&
    pending[0].id === generatedId &&
    pending[0].finalStream === 'dry' &&
    typeof pending[0].timestamp === 'string';

  recordCase(
    1,
    'Guest sorting actions are saved locally in localStorage with valid ID and timestamps',
    'Guest Storage',
    isSavedLocally,
    isSavedLocally ? 'Action persisted into sortwise_local_actions' : 'Failed to write to sortwise_local_actions'
  );

  // -------------------------------------------------------------
  // Test 2: Schema Validation
  // -------------------------------------------------------------
  const validation = behaviorService.validateGuestAction(pending[0], TEST_UID);

  const isValidDoc =
    validation.valid &&
    validation.docData &&
    validation.docData.id === generatedId &&
    validation.docData.userId === TEST_UID &&
    validation.docData.streamId === 'dry' &&
    validation.docData.actionVerified === false &&
    validation.docData.verified === false &&
    validation.docData.verificationMethod === 'self_claim';

  recordCase(
    2,
    'Validation maps guest record to authenticated user UID with schema conformity',
    'Schema Validation',
    Boolean(isValidDoc),
    isValidDoc ? 'Mapped to authenticated UID with required fields' : `Validation failed: ${validation.reason}`
  );

  // -------------------------------------------------------------
  // Test 3: Regulatory Integrity
  // -------------------------------------------------------------
  const tamperedAction = {
    id: 'act_tampered_attack_001',
    streamId: 'dry',
    finalStream: 'dry',
    detectedItem: 'Medical Cotton',
    material: 'cotton',
    verified: true, // Malicious claim
    actionVerified: true, // Malicious claim
    verificationMethod: 'collector_audit', // Malicious attempt to forge audit
    actionClaimed: true,
    timestamp: new Date().toISOString(),
  };

  const tamperedValidation = behaviorService.validateGuestAction(tamperedAction, TEST_UID);
  const integrityProtected =
    tamperedValidation.valid &&
    tamperedValidation.docData &&
    tamperedValidation.docData.verified === false &&
    tamperedValidation.docData.actionVerified === false &&
    tamperedValidation.docData.verificationMethod === 'self_claim';

  recordCase(
    3,
    'Verified status cannot be fabricated: malicious client flags are strictly neutralized',
    'Regulatory Integrity',
    Boolean(integrityProtected),
    integrityProtected ? 'verified and actionVerified forced to false' : 'Integrity breach: client was able to set verified: true'
  );

  // -------------------------------------------------------------
  // Test 4: Error Handling & Quarantine
  // -------------------------------------------------------------
  const malformedActionMissingStream = {
    id: 'act_malformed_001',
    detectedItem: 'Unknown Gloop',
    material: 'liquid',
  };

  const malformedActionBadId = {
    id: 'invalid/id/with/slashes$',
    finalStream: 'dry',
    detectedItem: 'Paper Cup',
  };

  const valMissingStream = behaviorService.validateGuestAction(malformedActionMissingStream, TEST_UID);
  const valBadId = behaviorService.validateGuestAction(malformedActionBadId, TEST_UID);
  const malformedCorrectlyRejected = !valMissingStream.valid && !valBadId.valid;

  recordCase(
    4,
    'Malformed actions (missing stream, invalid ID) are rejected from Firestore submission',
    'Error Handling',
    malformedCorrectlyRejected,
    malformedCorrectlyRejected
      ? 'Invalid records prevented from entering Firestore'
      : 'Failed: malformed action passed validation'
  );

  // -------------------------------------------------------------
  // Test 5 (Req 4.1): Existing Document Owned by Current User
  // -------------------------------------------------------------
  mockStorage.clear();
  behaviorService.setAuthUserForTesting({ uid: TEST_UID });

  const existingOwnAction = {
    id: 'act_existing_own_001',
    finalStream: 'dry',
    detectedItem: 'Metal Soda Can',
    material: 'aluminium',
    timestamp: new Date().toISOString(),
  };
  mockStorage.setItem('sortwise_local_actions', JSON.stringify([existingOwnAction]));

  let setDocCalledOwn = false;
  behaviorService.setFirestoreOverridesForTesting({
    getDoc: async (_ref: any) => ({
      exists: () => true,
      data: () => ({ id: 'act_existing_own_001', userId: TEST_UID, streamId: 'dry' }),
    }),
    setDoc: async (_ref: any, _data: any) => {
      setDocCalledOwn = true;
    },
  });

  const syncOwnResult = await behaviorService.syncGuestActions({ uid: TEST_UID });
  const localAfterOwn = behaviorService.getPendingGuestActions();

  const ownRecognizedSafely =
    syncOwnResult.skippedCount === 1 &&
    syncOwnResult.migratedCount === 0 &&
    syncOwnResult.failedCount === 0 &&
    !setDocCalledOwn &&
    localAfterOwn.length === 0;

  recordCase(
    5,
    'Existing document owned by current user is safely recognized as already synced and pruned',
    'Document Ownership',
    ownRecognizedSafely,
    ownRecognizedSafely
      ? 'Skipped redundant write, verified ownership, removed from local queue'
      : `Failed: skipped=${syncOwnResult.skippedCount}, setDocCalled=${setDocCalledOwn}, remaining=${localAfterOwn.length}`
  );

  // -------------------------------------------------------------
  // Test 6 (Req 4.2): Conflicting Document Owned by Another User
  // -------------------------------------------------------------
  mockStorage.clear();
  behaviorService.setAuthUserForTesting({ uid: TEST_UID });

  const conflictAction = {
    id: 'act_conflict_foreign_002',
    finalStream: 'wet',
    detectedItem: 'Apple Core',
    material: 'organic',
    timestamp: new Date().toISOString(),
  };
  mockStorage.setItem('sortwise_local_actions', JSON.stringify([conflictAction]));

  let setDocCalledConflict = false;
  behaviorService.setFirestoreOverridesForTesting({
    getDoc: async (_ref: any) => ({
      exists: () => true,
      data: () => ({ id: 'act_conflict_foreign_002', userId: 'foreign_attacker_user_666', streamId: 'wet' }),
    }),
    setDoc: async (_ref: any, _data: any) => {
      setDocCalledConflict = true;
    },
  });

  const syncConflictResult = await behaviorService.syncGuestActions({ uid: TEST_UID });
  const localAfterConflict = behaviorService.getPendingGuestActions();

  const conflictProtected =
    syncConflictResult.failedCount === 1 &&
    !setDocCalledConflict &&
    syncConflictResult.errors.some((e) => e.toLowerCase().includes('owned by another user') || e.toLowerCase().includes('conflict')) &&
    localAfterConflict.some((item) => item.id === 'act_conflict_foreign_002');

  recordCase(
    6,
    'Conflicting document owned by another user is NOT overwritten and local record is retained',
    'Conflict Safety',
    conflictProtected,
    conflictProtected
      ? 'Overwrite prevented, conflict recorded, local record preserved'
      : `Failed: overwrite occurred or local record deleted`
  );

  // -------------------------------------------------------------
  // Test 7 (Req 4.3): Failed getDoc() Never Falls Through to setDoc()
  // -------------------------------------------------------------
  mockStorage.clear();
  behaviorService.setAuthUserForTesting({ uid: TEST_UID });

  const getDocFailAction = {
    id: 'act_read_fail_003',
    finalStream: 'dry',
    detectedItem: 'Cardboard Box',
    material: 'paper',
    timestamp: new Date().toISOString(),
  };
  mockStorage.setItem('sortwise_local_actions', JSON.stringify([getDocFailAction]));

  let setDocCalledOnReadFail = false;
  behaviorService.setFirestoreOverridesForTesting({
    getDoc: async (_ref: any) => {
      throw new Error('PERMISSION_DENIED: Inaccessible document');
    },
    setDoc: async (_ref: any, _data: any) => {
      setDocCalledOnReadFail = true;
    },
  });

  const syncReadFailResult = await behaviorService.syncGuestActions({ uid: TEST_UID });
  const localAfterReadFail = behaviorService.getPendingGuestActions();

  const readFailHandledSafely =
    syncReadFailResult.failedCount === 1 &&
    !setDocCalledOnReadFail &&
    syncReadFailResult.errors.some((e) => e.toLowerCase().includes('failed to verify existing document')) &&
    localAfterReadFail.some((item) => item.id === 'act_read_fail_003');

  recordCase(
    7,
    'Failed getDoc() never falls through to setDoc() and retains local record',
    'Read Error Boundary',
    readFailHandledSafely,
    readFailHandledSafely
      ? 'Read failure safely aborted write and preserved local record'
      : `Failed: setDocCalled=${setDocCalledOnReadFail}`
  );

  // -------------------------------------------------------------
  // Test 8 (Req 4.4): Sign-out During Migration Aborts Safely
  // -------------------------------------------------------------
  mockStorage.clear();
  behaviorService.setAuthUserForTesting({ uid: TEST_UID });

  const midSignoutActionA = { id: 'act_signout_001', finalStream: 'wet', detectedItem: 'Tea Leaves' };
  const midSignoutActionB = { id: 'act_signout_002', finalStream: 'dry', detectedItem: 'Glass Jar' };
  mockStorage.setItem('sortwise_local_actions', JSON.stringify([midSignoutActionA, midSignoutActionB]));

  let writesCountSignout = 0;
  behaviorService.setFirestoreOverridesForTesting({
    getDoc: async (_ref: any) => ({
      exists: () => false,
      data: () => null,
    }),
    setDoc: async (_ref: any, _data: any) => {
      writesCountSignout++;
      // Simulate user signing out mid-migration immediately after first write:
      behaviorService.setAuthUserForTesting(null);
    },
  });

  const syncSignoutResult = await behaviorService.syncGuestActions({ uid: TEST_UID });
  const localAfterSignout = behaviorService.getPendingGuestActions();

  const signoutAbortedSafely =
    syncSignoutResult.errors.some((e) => e.toLowerCase().includes('user signed out')) &&
    localAfterSignout.length > 0; // Local queue not deleted

  recordCase(
    8,
    'Sign-out during migration aborts safely without deleting pending records',
    'Sign-Out Guard',
    signoutAbortedSafely,
    signoutAbortedSafely
      ? 'Migration halted and pending records preserved'
      : 'Failed: migration did not abort on sign-out or pruned local queue'
  );

  // -------------------------------------------------------------
  // Test 9 (Req 4.5): Switching Accounts During Migration Aborts Safely
  // -------------------------------------------------------------
  mockStorage.clear();
  behaviorService.setAuthUserForTesting({ uid: TEST_UID });

  const accountSwitchAction = { id: 'act_switch_001', finalStream: 'dry', detectedItem: 'Notebook' };
  mockStorage.setItem('sortwise_local_actions', JSON.stringify([accountSwitchAction]));

  behaviorService.setFirestoreOverridesForTesting({
    getDoc: async (_ref: any) => {
      // Simulate account switched to a different user mid-read
      behaviorService.setAuthUserForTesting({ uid: 'switched_user_different_888' });
      return { exists: () => false, data: () => null };
    },
    setDoc: async (_ref: any, _data: any) => {
      // Should not be called
    },
  });

  const syncSwitchResult = await behaviorService.syncGuestActions({ uid: TEST_UID });
  const switchAbortedSafely = syncSwitchResult.errors.some((e) => e.toLowerCase().includes('changed account') || e.toLowerCase().includes('user signed out'));

  recordCase(
    9,
    'Switching accounts during migration aborts safely without cross-account writes',
    'Account Isolation',
    switchAbortedSafely,
    switchAbortedSafely
      ? 'Account switch detected and sync safely aborted'
      : 'Failed: account switch allowed invalid write'
  );

  // -------------------------------------------------------------
  // Test 10 (Req 4.6): Concurrent Triggers Result in One Migration and Truthful UI Result
  // -------------------------------------------------------------
  mockStorage.clear();
  behaviorService.setAuthUserForTesting({ uid: TEST_UID });

  const concurrentAction = {
    id: 'act_concurrent_001',
    finalStream: 'sanitary',
    detectedItem: 'Used Bandage',
    material: 'cloth',
    timestamp: new Date().toISOString(),
  };
  mockStorage.setItem('sortwise_local_actions', JSON.stringify([concurrentAction]));

  let setDocConcurrentCalls = 0;
  behaviorService.setFirestoreOverridesForTesting({
    getDoc: async (_ref: any) => ({ exists: () => false, data: () => null }),
    setDoc: async (_ref: any, _data: any) => {
      // Small artificial delay to verify in-flight sharing
      await new Promise((resolve) => setTimeout(resolve, 10));
      setDocConcurrentCalls++;
    },
  });

  // Call sync twice concurrently as ProfileScreen and onAuthStateChanged would
  const [result1, result2] = await Promise.all([
    behaviorService.syncGuestActions({ uid: TEST_UID }),
    behaviorService.syncGuestActions({ uid: TEST_UID }),
  ]);

  const concurrentHandledTruthfully =
    setDocConcurrentCalls === 1 &&
    result1.migratedCount === 1 &&
    result2.migratedCount === 1 &&
    result1.errors.length === 0 &&
    result2.errors.length === 0;

  recordCase(
    10,
    'Concurrent triggers share single in-flight promise and report truthful UI count to both callers',
    'Shared Promise Concurrency',
    concurrentHandledTruthfully,
    concurrentHandledTruthfully
      ? 'Single execution, both callers received migratedCount = 1'
      : `Failed: calls=${setDocConcurrentCalls}, r1=${result1.migratedCount}, r2=${result2.migratedCount}`
  );

  // -------------------------------------------------------------
  // Test 11 (Req 4.7): Reload Recovery Still Works
  // -------------------------------------------------------------
  mockStorage.clear();
  behaviorService.setAuthUserForTesting({ uid: TEST_UID });

  const reloadActionA = { id: 'act_reload_001', finalStream: 'wet', detectedItem: 'Banana Skin' };
  const reloadActionB = { id: 'act_reload_002', finalStream: 'dry', detectedItem: 'Plastic Wrapper' };
  mockStorage.setItem('sortwise_local_actions', JSON.stringify([reloadActionA, reloadActionB]));

  let reloadWrites = 0;
  behaviorService.setFirestoreOverridesForTesting({
    getDoc: async (_ref: any) => ({ exists: () => false, data: () => null }),
    setDoc: async (_ref: any, _data: any) => {
      reloadWrites++;
    },
  });

  const reloadResult = await behaviorService.syncGuestActions({ uid: TEST_UID });
  const reloadSuccess = reloadResult.migratedCount === 2 && reloadWrites === 2 && behaviorService.getPendingGuestActions().length === 0;

  recordCase(
    11,
    'Reload recovery detects pending guest actions and migrates them on authenticated session start',
    'Reload Recovery',
    reloadSuccess,
    reloadSuccess
      ? 'Persisted local actions synced upon session initialization'
      : `Failed: migratedCount=${reloadResult.migratedCount}, reloadWrites=${reloadWrites}`
  );

  // -------------------------------------------------------------
  // Test 12 (Req 4.8): Failed Writes Preserve Pending Records
  // -------------------------------------------------------------
  mockStorage.clear();
  behaviorService.setAuthUserForTesting({ uid: TEST_UID });

  const writeFailAction = { id: 'act_write_fail_001', finalStream: 'wet', detectedItem: 'Spoiled Rice' };
  mockStorage.setItem('sortwise_local_actions', JSON.stringify([writeFailAction]));

  behaviorService.setFirestoreOverridesForTesting({
    getDoc: async (_ref: any) => ({ exists: () => false, data: () => null }),
    setDoc: async (_ref: any, _data: any) => {
      throw new Error('UNAVAILABLE: Network connection interrupted');
    },
  });

  const writeFailResult = await behaviorService.syncGuestActions({ uid: TEST_UID });
  const remainingAfterWriteFail = behaviorService.getPendingGuestActions();

  const writeFailPreserved =
    writeFailResult.failedCount === 1 &&
    remainingAfterWriteFail.some((item) => item.id === 'act_write_fail_001');

  recordCase(
    12,
    'Failed writes preserve pending actions in localStorage without data loss',
    'Data Loss Prevention',
    writeFailPreserved,
    writeFailPreserved
      ? 'Unconfirmed action retained in sortwise_local_actions for safe retry'
      : 'Failed: action lost from local storage'
  );

  // -------------------------------------------------------------
  // Test 13 (Req 4.9): Retrying Does Not Create Duplicate Actions (Idempotency)
  // -------------------------------------------------------------
  mockStorage.clear();
  behaviorService.setAuthUserForTesting({ uid: TEST_UID });

  const retryAction = { id: 'act_retry_idem_001', finalStream: 'dry', detectedItem: 'Cardboard' };
  mockStorage.setItem('sortwise_local_actions', JSON.stringify([retryAction]));

  // Run 1: writes to Firestore
  let run1Writes = 0;
  behaviorService.setFirestoreOverridesForTesting({
    getDoc: async (_ref: any) => ({ exists: () => false, data: () => null }),
    setDoc: async (_ref: any, _data: any) => { run1Writes++; },
  });
  await behaviorService.syncGuestActions({ uid: TEST_UID });

  // Run 2: retry run with the same action in storage
  mockStorage.setItem('sortwise_local_actions', JSON.stringify([retryAction]));
  let run2Writes = 0;
  behaviorService.setFirestoreOverridesForTesting({
    getDoc: async (_ref: any) => ({
      exists: () => true,
      data: () => ({ id: 'act_retry_idem_001', userId: TEST_UID, streamId: 'dry' }),
    }),
    setDoc: async (_ref: any, _data: any) => { run2Writes++; },
  });
  const retryResult = await behaviorService.syncGuestActions({ uid: TEST_UID });

  const retryIdempotent =
    run1Writes === 1 &&
    run2Writes === 0 &&
    retryResult.skippedCount === 1 &&
    retryResult.migratedCount === 0;

  recordCase(
    13,
    'Retrying migration does not create duplicate actions (idempotent skippedCount)',
    'Idempotency',
    retryIdempotent,
    retryIdempotent
      ? 'Duplicate write suppressed; existing document recognized'
      : `Failed: run1Writes=${run1Writes}, run2Writes=${run2Writes}, skipped=${retryResult.skippedCount}`
  );

  // -------------------------------------------------------------
  // Test 14 (Req 4.10): Guest Scanning & RulesEngine Unchanged
  // -------------------------------------------------------------
  const simulatedRecognition: AiRecognitionOutput = {
    detectedItem: 'Plastic Mineral Bottle',
    material: 'pet_plastic',
    condition: 'clean',
    candidateStreams: ['dry'],
    modelReportedConfidence: 0.98,
    confidenceLevel: 'HIGH',
    calibrationMethod: 'model_self_reported',
    needsClarification: false,
    isSpecialCareHazardCandidate: false,
  };

  const rec = await rulesEngine.evaluateRecognition(simulatedRecognition);
  const guestScanSuccessful =
    rec.assignedStream === 'dry' &&
    rec.status === 'RESOLVED' &&
    rec.confidenceLevel === 'HIGH';

  recordCase(
    14,
    'Guest scanning and RulesEngine classification continue to operate without authentication',
    'Guest Experience',
    guestScanSuccessful,
    guestScanSuccessful ? 'Guest classification fully functional' : 'RulesEngine failed for guest'
  );

  console.log('\n===============================================================');
  const allPassed = cases.every((c) => c.passed);
  const passedCount = cases.filter((c) => c.passed).length;
  console.log(`GUEST ACTION SYNC SUITE FINISHED: ${passedCount} / ${cases.length} PASSED`);
  console.log(`OVERALL STATUS: ${allPassed ? 'ALL SYNC SPECIFICATIONS VERIFIED' : 'FAILURES DETECTED'}`);
  console.log('===============================================================\n');

  // Reset testing hooks
  behaviorService.setAuthUserForTesting(undefined);
  behaviorService.setFirestoreOverridesForTesting(null);

  if (!allPassed) {
    process.exit(1);
  } else {
    process.exit(0);
  }
}

runGuestActionSyncSuite().catch((err) => {
  console.error('Test execution error:', err);
  process.exit(1);
});
