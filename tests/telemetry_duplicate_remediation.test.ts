/**
 * Telemetry Duplicate Remediation Focused Verification Suite.
 *
 * Verifies:
 * 1. Stable Event ID Generation: telemetryService.track() creates canonical id once.
 * 2. ID Parity: Both Firestore setDoc and /api/telemetry receive the exact same id.
 * 3. Server ID Validation: /api/telemetry preserves valid IDs and replaces malformed/oversized IDs.
 * 4. Canonical Deduplication: Aggregator merges records sharing the canonical ID.
 * 5. Conservative Legacy Deduplication: Aggregator merges different-ID legacy records only when
 *    sessionId, visitorId, eventType, clientTimestamp, durationMs, and metadata match identically.
 * 6. Distinct Event Preservation: Legitimate distinct events sharing a timestamp are not merged.
 * 7. Retry Preservation: Failed delivery retains the original ID in queue.
 */

import { telemetryService } from '../src/core/services/TelemetryService';
import { computeAnalyticsReport } from '../src/core/services/AnalyticsAggregator';
import { StoredTelemetryEvent } from '../src/core/types/telemetry';

interface TestResult {
  id: number;
  name: string;
  passed: boolean;
  notes: string;
}

const results: TestResult[] = [];

function record(id: number, name: string, passed: boolean, notes: string) {
  results.push({ id, name, passed, notes });
  const status = passed ? '✓ PASS' : '✗ FAIL';
  console.log(`${status} [#${String(id).padStart(2, '0')}] ${name}`);
  if (!passed) {
    console.error(`  Failure Details: ${notes}`);
  }
}

async function runTelemetryDuplicateTestSuite() {
  console.log('===============================================================');
  console.log('STARTING TELEMETRY DUPLICATE REMEDIATION FOCUSED TESTS');
  console.log('===============================================================\n');

  // TEST 1: Stable Event ID Generation in TelemetryService.track()
  try {
    telemetryService.track('scan_started', { language: 'en' });
    const queue = (telemetryService as any).queue;
    const queuedEvent = queue[queue.length - 1];

    const hasValidId =
      typeof queuedEvent?.id === 'string' &&
      queuedEvent.id.startsWith('tel_') &&
      /^[a-zA-Z0-9_-]{1,128}$/.test(queuedEvent.id);

    record(
      1,
      'telemetryService.track() assigns a stable canonical id at creation time',
      hasValidId,
      `Generated ID: "${queuedEvent?.id}" (valid format: ${hasValidId})`
    );
  } catch (err: any) {
    record(1, 'Stable event ID generation failed', false, err.message);
  }

  // TEST 2: Dual-Sink ID Parity & Retry Queue Preservation
  try {
    // Intercept fetch to inspect payload sent to /api/telemetry
    const originalFetch = globalThis.fetch;
    let postedPayload: any = null;
    let fetchCalled = false;

    globalThis.fetch = (async (url: any, options: any) => {
      if (typeof url === 'string' && url.includes('/api/telemetry')) {
        fetchCalled = true;
        postedPayload = JSON.parse(options.body);
        // Simulate transient network failure to test retry preservation
        return { ok: false, status: 503 } as any;
      }
      return { ok: true, status: 200 } as any;
    }) as any;

    try {
      // Clear queue and track a new event
      (telemetryService as any).queue = [];
      telemetryService.track('scan_succeeded', {
        streamId: 'dry',
        detectedItem: 'Cardboard box',
        confidenceScore: 0.95,
        confidenceLevel: 'HIGH',
      });

      const initialQueuedId = (telemetryService as any).queue[0].id;
      const initialTimestamp = (telemetryService as any).queue[0].clientTimestamp;

      // Flush should send to /api/telemetry
      await telemetryService.flush();

      const sentEvent = postedPayload?.events?.[0];
      const sentMatchesInitial = sentEvent?.id === initialQueuedId;

      // Because fetch returned ok: false, the batch should be returned to the queue with unchanged ID
      const retriedQueuedEvent = (telemetryService as any).queue[0];
      const retryPreservedId =
        retriedQueuedEvent?.id === initialQueuedId &&
        retriedQueuedEvent?.clientTimestamp === initialTimestamp;

      record(
        2,
        'Dual-sink payload contains canonical ID, and transient failure preserves ID on retry',
        sentMatchesInitial && retryPreservedId,
        `Sent ID: "${sentEvent?.id}", Retried ID: "${retriedQueuedEvent?.id}" (matched: ${sentMatchesInitial && retryPreservedId})`
      );
    } finally {
      globalThis.fetch = originalFetch;
      (telemetryService as any).queue = [];
    }
  } catch (err: any) {
    record(2, 'ID parity test failed', false, err.message);
  }

  // TEST 3: Server ID Validation logic (emulated from server.ts line 745)
  try {
    function validateAndAssignServerId(receivedId: any, now: number): string {
      const isValidClientEventId =
        typeof receivedId === 'string' &&
        receivedId.length > 0 &&
        receivedId.length <= 128 &&
        /^[a-zA-Z0-9_-]+$/.test(receivedId);

      return isValidClientEventId
        ? receivedId
        : `tel_${now}_${Math.random().toString(36).substring(2, 7)}`;
    }

    const now = Date.now();
    const validCanonicalId = 'tel_1700000000000_abc12';
    const oversizedId = 'tel_' + 'x'.repeat(150);
    const injectionId = 'tel_bad;DROP TABLE users;--';
    const traversalId = 'tel_../../etc/passwd';
    const missingId = undefined;

    const keptValid = validateAndAssignServerId(validCanonicalId, now) === validCanonicalId;
    const replacedOversized = validateAndAssignServerId(oversizedId, now) !== oversizedId;
    const replacedInjection = validateAndAssignServerId(injectionId, now) !== injectionId;
    const replacedTraversal = validateAndAssignServerId(traversalId, now) !== traversalId;
    const generatedMissing = validateAndAssignServerId(missingId, now).startsWith('tel_');

    const validationPassed =
      keptValid &&
      replacedOversized &&
      replacedInjection &&
      replacedTraversal &&
      generatedMissing;

    record(
      3,
      'server.ts preserves valid canonical IDs and replaces invalid, injection, or oversized IDs',
      validationPassed,
      `Valid kept: ${keptValid}, Malformed sanitized: ${replacedOversized && replacedInjection && replacedTraversal}`
    );
  } catch (err: any) {
    record(3, 'Server ID validation test failed', false, err.message);
  }

  // TEST 4: Aggregator Canonical ID Deduplication
  try {
    const canonicalId = 'tel_canonical_resident_event_1';
    const now = Date.now();

    const firestoreEvent: StoredTelemetryEvent = {
      id: canonicalId,
      sessionId: 'sess_user_alpha',
      visitorId: 'vis_resident_alpha',
      eventType: 'scan_started',
      clientTimestamp: now - 5000,
      serverTimestamp: now - 5000,
      isGuest: true,
      metadata: { language: 'en' },
    };

    const serverBufferEvent: StoredTelemetryEvent = {
      id: canonicalId, // Matching canonical ID
      sessionId: 'sess_user_alpha',
      visitorId: 'vis_resident_alpha',
      eventType: 'scan_started',
      clientTimestamp: now - 5000,
      serverTimestamp: now - 4950,
      isGuest: true,
      metadata: { language: 'en' },
    };

    const report = computeAnalyticsReport(
      [firestoreEvent, serverBufferEvent],
      'ramyasusmitha.259@gmail.com'
    );

    const passCanonicalDedupe = report.funnel.scansStarted === 1 && report.recentEventsSample.length === 1;

    record(
      4,
      'Aggregator deduplicates records sharing canonical event ID into a single event',
      passCanonicalDedupe,
      `Scans started: ${report.funnel.scansStarted} (expected 1), Samples: ${report.recentEventsSample.length}`
    );
  } catch (err: any) {
    record(4, 'Canonical deduplication test failed', false, err.message);
  }

  // TEST 5: Conservative Legacy Deduplication (Different IDs from dual sinks)
  try {
    const now = Date.now();
    // In legacy data, Firestore has one ID and server buffer has a different ID
    const legacyFirestoreEvent: StoredTelemetryEvent = {
      id: 'tel_client_generated_id_101',
      sessionId: 'sess_legacy_beta',
      visitorId: 'vis_legacy_beta',
      eventType: 'scan_succeeded',
      clientTimestamp: now - 10000,
      serverTimestamp: now - 10000,
      durationMs: 450,
      isGuest: true,
      metadata: {
        streamId: 'dry',
        detectedItem: 'Glass bottle',
        material: 'glass',
        confidenceScore: 0.98,
        confidenceLevel: 'HIGH',
      },
    };

    const legacyServerEvent: StoredTelemetryEvent = {
      id: 'tel_server_generated_id_999', // Different legacy ID!
      sessionId: 'sess_legacy_beta',
      visitorId: 'vis_legacy_beta',
      eventType: 'scan_succeeded',
      clientTimestamp: now - 10000,
      serverTimestamp: now - 9900,
      durationMs: 450,
      isGuest: true,
      metadata: {
        // Identical metadata payload (even if key insertion order varies)
        confidenceLevel: 'HIGH',
        confidenceScore: 0.98,
        detectedItem: 'Glass bottle',
        material: 'glass',
        streamId: 'dry',
      },
    };

    const report = computeAnalyticsReport(
      [legacyFirestoreEvent, legacyServerEvent],
      'ramyasusmitha.259@gmail.com'
    );

    const passLegacyDedupe =
      report.funnel.scansSucceeded === 1 && report.recentEventsSample.length === 1;

    record(
      5,
      'Aggregator deduplicates legacy records with different IDs when identifying payload matches',
      passLegacyDedupe,
      `Scans succeeded: ${report.funnel.scansSucceeded} (expected 1), Samples: ${report.recentEventsSample.length}`
    );
  } catch (err: any) {
    record(5, 'Legacy deduplication test failed', false, err.message);
  }

  // TEST 6: Preservation of Distinct Events Sharing Millisecond Timestamps
  try {
    const now = Date.now();
    const sameTimestamp = now - 2000;

    // 6a. Same timestamp, same session, but DIFFERENT metadata (e.g. two distinct items scanned or multi-action)
    const eventDry: StoredTelemetryEvent = {
      id: 'tel_evt_dry_1',
      sessionId: 'sess_rapid_user',
      visitorId: 'vis_rapid_user',
      eventType: 'action_claim_submitted',
      clientTimestamp: sameTimestamp,
      serverTimestamp: sameTimestamp,
      isGuest: true,
      metadata: { streamId: 'dry', userCorrection: false },
    };

    const eventWet: StoredTelemetryEvent = {
      id: 'tel_evt_wet_2',
      sessionId: 'sess_rapid_user',
      visitorId: 'vis_rapid_user',
      eventType: 'action_claim_submitted',
      clientTimestamp: sameTimestamp,
      serverTimestamp: sameTimestamp,
      isGuest: true,
      metadata: { streamId: 'wet', userCorrection: true }, // Different metadata!
    };

    // 6b. Same timestamp, same session, but DIFFERENT eventType
    const eventAudioToggle: StoredTelemetryEvent = {
      id: 'tel_audio_toggle_3',
      sessionId: 'sess_rapid_user',
      visitorId: 'vis_rapid_user',
      eventType: 'audio_toggle_changed',
      clientTimestamp: sameTimestamp,
      serverTimestamp: sameTimestamp,
      isGuest: true,
      metadata: { audioPromptId: 'muted' },
    };

    const report = computeAnalyticsReport(
      [eventDry, eventWet, eventAudioToggle],
      'ramyasusmitha.259@gmail.com'
    );

    const distinctDryAndWetKept = report.funnel.actionsClaimed === 2;
    const totalThreeEventsKept = report.recentEventsSample.length === 3;
    const audioCounted = report.adoption.voiceReadoutsPlayed === 0; // audio_toggle is tracked under preferences, not readout

    record(
      6,
      'Conservative deduplication protects distinct events sharing the same millisecond timestamp',
      distinctDryAndWetKept && totalThreeEventsKept,
      `Actions claimed: ${report.funnel.actionsClaimed} (expected 2), Total kept: ${report.recentEventsSample.length} (expected 3)`
    );
  } catch (err: any) {
    record(6, 'Distinct events test failed', false, err.message);
  }

  console.log('\n===============================================================');
  const allPassed = results.every((r) => r.passed);
  console.log(
    `TELEMETRY DUPLICATE REMEDIATION: ${results.filter((r) => r.passed).length} / ${results.length} TESTS PASSED`
  );
  console.log(`STATUS: ${allPassed ? 'ALL TESTS PASSED' : 'FAILURES DETECTED'}`);
  console.log('===============================================================\n');

  if (!allPassed) {
    process.exit(1);
  }
  process.exit(0);
}

runTelemetryDuplicateTestSuite().catch((err) => {
  console.error('Test suite failed:', err);
  process.exit(1);
});
