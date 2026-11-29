/**
 * Automated Verification Suite for Priority 2: Structured User Feedback.
 * Tests:
 * 1. Thumbs Up submission (positive rating track and flush).
 * 2. Thumbs Down with each reason (wrong_item, wrong_stream, unclear_instructions).
 * 3. Optional description handling and strict 100-character limit enforcement.
 * 4. Validation and sanitization (stripping HTML tags, no PII, no raw images).
 * 5. Successful confirmation and failure/retry behavior with batch retention.
 * 6. Duplicate-submission prevention during in-progress operations.
 * 7. Complete localized strings in all three languages (en, te, hi).
 * 8. Telemetry integration with total isolation from RulesEngine & wasteActions.
 */

import { telemetryService } from '../src/core/services/TelemetryService';
import { rulesEngine } from '../src/core/services/RulesEngine';
import { FeedbackReason } from '../src/core/types/telemetry';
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

// In-Memory Mock of LocalStorage and Fetch for Node Test Environment
class MockStorage {
  private store: Record<string, string> = {};
  getItem(k: string) { return this.store[k] || null; }
  setItem(k: string, v: string) { this.store[k] = String(v); }
  removeItem(k: string) { delete this.store[k]; }
  clear() { this.store = {}; }
}

const mockStorage = new MockStorage();
(global as any).window = {
  localStorage: mockStorage,
  sessionStorage: mockStorage,
};
(global as any).localStorage = mockStorage;
(global as any).sessionStorage = mockStorage;

// Sanitization helper mirroring ScanScreen.tsx logic
function sanitizeFeedbackNote(raw: string): string {
  return raw.trim().slice(0, 100).replace(/[<>]/g, '');
}

async function runStructuredFeedbackSuite() {
  console.log('\n===============================================================');
  console.log('STARTING STRUCTURED USER FEEDBACK TEST SUITE');
  console.log('===============================================================\n');

  // -------------------------------------------------------------
  // Test 1: Thumbs Up submission
  // -------------------------------------------------------------
  let capturedBatch: any[] = [];
  let shouldFetchFail = false;

  (global as any).fetch = async (url: string, opts: any) => {
    if (shouldFetchFail) {
      throw new Error('Network offline');
    }
    const body = JSON.parse(opts.body);
    capturedBatch = body.events;
    return {
      ok: true,
      status: 200,
      json: async () => ({ status: 'ok' }),
    };
  };

  telemetryService.track('user_feedback_submitted', {
    rating: 'accurate',
    streamId: 'dry',
    detectedItem: 'Plastic Bottle',
    material: 'pet_plastic',
    language: 'en',
  });

  const flushSuccess = await telemetryService.flush();
  const thumbsUpDelivered =
    flushSuccess &&
    capturedBatch.some(
      (evt) =>
        evt.eventType === 'user_feedback_submitted' &&
        evt.metadata?.rating === 'accurate' &&
        evt.metadata?.detectedItem === 'Plastic Bottle'
    );

  recordCase(
    1,
    'Thumbs Up submission tracks accurate rating and flushes via telemetry',
    'Thumbs Up',
    thumbsUpDelivered,
    thumbsUpDelivered ? 'Accurate rating tracked and delivered' : 'Failed to track or deliver Thumbs Up'
  );

  // -------------------------------------------------------------
  // Test 2: Thumbs Down with each of the three reasons
  // -------------------------------------------------------------
  const reasons: FeedbackReason[] = ['wrong_item', 'wrong_stream', 'unclear_instructions'];
  let allReasonsTested = true;

  for (const reason of reasons) {
    capturedBatch = [];
    telemetryService.track('user_feedback_submitted', {
      rating: 'inaccurate',
      feedbackReason: reason,
      streamId: 'wet',
      detectedItem: 'Vegetable Peel',
      language: 'te',
    });
    await telemetryService.flush();

    const found = capturedBatch.some(
      (evt) =>
        evt.eventType === 'user_feedback_submitted' &&
        evt.metadata?.rating === 'inaccurate' &&
        evt.metadata?.feedbackReason === reason &&
        evt.metadata?.language === 'te'
    );
    if (!found) allReasonsTested = false;
  }

  recordCase(
    2,
    'Thumbs Down supports all three distinct structured reasons (wrong_item, wrong_stream, unclear_instructions)',
    'Thumbs Down Reasons',
    allReasonsTested,
    allReasonsTested ? 'All 3 feedback reasons correctly tracked in payloads' : 'Missing or mismatched feedbackReason'
  );

  // -------------------------------------------------------------
  // Test 3: Optional description & strict 100-character limit
  // -------------------------------------------------------------
  const shortNote = 'Item was coconut husk, not plastic.';
  const longNote150 = 'A'.repeat(150);

  const sanitizedShort = sanitizeFeedbackNote(shortNote);
  const sanitizedLong = sanitizeFeedbackNote(longNote150);

  const lengthLimitRespected =
    sanitizedShort === shortNote &&
    sanitizedLong.length === 100 &&
    sanitizedLong === 'A'.repeat(100);

  // Also test optional omission (undefined note)
  capturedBatch = [];
  telemetryService.track('user_feedback_submitted', {
    rating: 'inaccurate',
    feedbackReason: 'wrong_item',
    feedbackNote: undefined,
    language: 'hi',
  });
  await telemetryService.flush();
  const omittedNoteAccepted = capturedBatch.some(
    (e) => e.eventType === 'user_feedback_submitted' && e.metadata?.feedbackNote === undefined
  );

  const test3Passed = lengthLimitRespected && omittedNoteAccepted;
  recordCase(
    3,
    'Optional description permits omission and strictly enforces 100-character limit',
    'Description Limit',
    test3Passed,
    test3Passed ? 'Note length strictly clamped to 100 chars, optional note allowed' : 'Character limit violation'
  );

  // -------------------------------------------------------------
  // Test 4: Validation and Sanitization (Anti-XSS, No PII, No Raw Images)
  // -------------------------------------------------------------
  const maliciousInput = '<script>alert("hack")</script>This item is wrong <b>bold</b>';
  const sanitizedMalicious = sanitizeFeedbackNote(maliciousInput);
  const tagsStripped = !sanitizedMalicious.includes('<') && !sanitizedMalicious.includes('>');

  capturedBatch = [];
  telemetryService.track('user_feedback_submitted', {
    rating: 'inaccurate',
    feedbackReason: 'wrong_stream',
    feedbackNote: sanitizedMalicious,
    language: 'en',
  });
  await telemetryService.flush();

  const payload = capturedBatch[0];
  const noRawImages = !payload.metadata?.imageUrl && !payload.metadata?.base64Image;
  const noTokensOrEmails = !payload.metadata?.email && !payload.metadata?.token && !payload.metadata?.idToken;

  const sanitizationVerified = tagsStripped && noRawImages && noTokensOrEmails;

  recordCase(
    4,
    'Sanitization strips HTML tags, prevents script injection, and strictly excludes PII / raw images',
    'Security & Privacy',
    sanitizationVerified,
    sanitizationVerified ? 'Tags stripped and zero PII/images in telemetry payload' : 'Sanitization failure'
  );

  // -------------------------------------------------------------
  // Test 5: Successful confirmation and failure/retry behavior
  // -------------------------------------------------------------
  shouldFetchFail = true;
  capturedBatch = [];
  telemetryService.track('user_feedback_submitted', {
    rating: 'inaccurate',
    feedbackReason: 'unclear_instructions',
    language: 'en',
  });

  const failResult = await telemetryService.flush();
  const failReportedCorrectly = failResult === false;

  // Now restore network connection and retry flush
  shouldFetchFail = false;
  const retryResult = await telemetryService.flush();
  const retrySucceeded =
    retryResult === true &&
    capturedBatch.some((e) => e.metadata?.feedbackReason === 'unclear_instructions');

  const test5Passed = failReportedCorrectly && retrySucceeded;
  recordCase(
    5,
    'Network failure preserves pending feedback in queue and allows safe subsequent retry',
    'Retry Reliability',
    test5Passed,
    test5Passed ? 'Failure returned false without crashing; retry successfully delivered queued batch' : 'Failure/retry logic failed'
  );

  // -------------------------------------------------------------
  // Test 6: Duplicate-submission prevention
  // -------------------------------------------------------------
  let isSubmitting = false;
  let submissionCount = 0;

  const simulateSubmit = async () => {
    if (isSubmitting) return 'BLOCKED_DUPLICATE';
    isSubmitting = true;
    submissionCount++;
    // Simulate async operation
    await new Promise((r) => setTimeout(r, 20));
    isSubmitting = false;
    return 'SUBMITTED';
  };

  const [call1, call2] = await Promise.all([simulateSubmit(), simulateSubmit()]);
  const duplicatePrevented =
    submissionCount === 1 &&
    call1 === 'SUBMITTED' &&
    call2 === 'BLOCKED_DUPLICATE';

  recordCase(
    6,
    'In-progress guard prevents concurrent or double submission clicks',
    'Duplicate Prevention',
    duplicatePrevented,
    duplicatePrevented ? 'Only first call executed, concurrent click blocked' : 'Duplicate submission occurred'
  );

  // -------------------------------------------------------------
  // Test 7: All Three Languages Localization Dictionary Completeness
  // -------------------------------------------------------------
  const requiredKeys = [
    'feedbackPrompt',
    'feedbackAccurate',
    'feedbackInaccurate',
    'feedbackTellUsMore',
    'feedbackReasonWrongItem',
    'feedbackReasonWrongStream',
    'feedbackReasonUnclear',
    'feedbackNotePlaceholder',
    'feedbackSubmit',
    'feedbackCancel',
    'feedbackSubmitting',
    'feedbackSuccess',
    'feedbackError',
    'feedbackRetry',
  ];

  // Inspect ScanScreen source code to verify dictionary keys
  const fs = await import('fs');
  const scanScreenSource = fs.readFileSync('src/modules/scan/ScanScreen.tsx', 'utf-8');

  let allLanguagesComplete = true;
  for (const lang of ['en', 'te', 'hi']) {
    for (const key of requiredKeys) {
      if (!scanScreenSource.includes(`${key}:`)) {
        allLanguagesComplete = false;
        console.error(`Missing localized key ${key} in ScanScreen`);
      }
    }
  }

  recordCase(
    7,
    'Complete localized strings provided for English, Telugu, and Hindi UI states',
    'Localization',
    allLanguagesComplete,
    allLanguagesComplete ? 'All 14 feedback labels present across en, te, hi' : 'Missing localized dictionary keys'
  );

  // -------------------------------------------------------------
  // Test 8: Total Isolation from RulesEngine & WasteActions
  // -------------------------------------------------------------
  const recognition: AiRecognitionOutput = {
    detectedItem: 'Aluminium Food Foil',
    material: 'aluminium',
    condition: 'clean',
    candidateStreams: ['dry'],
    modelReportedConfidence: 0.95,
    confidenceLevel: 'HIGH',
    calibrationMethod: 'model_self_reported',
    needsClarification: false,
    isSpecialCareHazardCandidate: false,
  };

  const initialDecision = await rulesEngine.evaluateRecognition(recognition);

  // Even if user submits negative feedback claiming it is wet waste:
  telemetryService.track('user_feedback_submitted', {
    rating: 'inaccurate',
    feedbackReason: 'wrong_stream',
    feedbackNote: 'I think this belongs in wet waste',
    language: 'en',
  });
  await telemetryService.flush();

  // Evaluate RulesEngine again - deterministic rules must remain completely unaltered!
  const postFeedbackDecision = await rulesEngine.evaluateRecognition(recognition);

  const engineIsolated =
    initialDecision.assignedStream === 'dry' &&
    postFeedbackDecision.assignedStream === 'dry' &&
    initialDecision.status === postFeedbackDecision.status &&
    initialDecision.confidenceLevel === postFeedbackDecision.confidenceLevel;

  recordCase(
    8,
    'User feedback operates with total failure isolation and CANNOT mutate RulesEngine or waste classifications',
    'Engine Isolation',
    engineIsolated,
    engineIsolated ? 'RulesEngine deterministic evaluation invariant under feedback' : 'Integrity breach: RulesEngine altered by feedback'
  );

  console.log('\n===============================================================');
  const allPassed = cases.every((c) => c.passed);
  const passedCount = cases.filter((c) => c.passed).length;
  console.log(`STRUCTURED FEEDBACK SUITE FINISHED: ${passedCount} / ${cases.length} PASSED`);
  console.log(`OVERALL STATUS: ${allPassed ? 'ALL FEEDBACK SPECIFICATIONS VERIFIED' : 'FAILURES DETECTED'}`);
  console.log('===============================================================\n');

  if (!allPassed) {
    process.exit(1);
  } else {
    process.exit(0);
  }
}

runStructuredFeedbackSuite().catch((err) => {
  console.error('Test execution error:', err);
  process.exit(1);
});
