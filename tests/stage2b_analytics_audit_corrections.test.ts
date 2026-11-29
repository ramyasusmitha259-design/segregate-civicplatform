/**
 * Stage 2B: Product Owner Analytics Audit Corrections Verification Suite.
 * Validates:
 * 1. Optical scan conversion: scans_succeeded / scans_started * 100.
 * 2. Overall workflow conversion: actions_claimed / total_workflow_entries * 100.
 * 3. Manual catalogue and custom description entries in total_workflow_entries.
 * 4. Clarification emits scan_succeeded exactly once without duplicates.
 * 5. Low-confidence optical abstentions included in AI quality distribution & average.
 * 6. Date filtering includes entire day up to 23:59:59.999Z.
 * 7. Event log timestamps handle missing serverTimestamp safely without "Invalid Date".
 */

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

async function runStage2BTestSuite() {
  console.log('===============================================================');
  console.log('STARTING STAGE 2B ANALYTICS AUDIT CORRECTIONS TEST SUITE');
  console.log('===============================================================\n');

  // TEST 1: Optical Scan Conversion vs Overall Workflow Action Conversion separation
  try {
    const events: StoredTelemetryEvent[] = [
      // 3 optical scans started
      {
        id: 'evt_scan_1',
        sessionId: 'sess_1',
        visitorId: 'vis_1',
        eventType: 'scan_started',
        clientTimestamp: 1774800001000,
        serverTimestamp: 1774800001000,
        isGuest: true,
      },
      {
        id: 'evt_scan_2',
        sessionId: 'sess_1',
        visitorId: 'vis_1',
        eventType: 'scan_started',
        clientTimestamp: 1774800002000,
        serverTimestamp: 1774800002000,
        isGuest: true,
      },
      {
        id: 'evt_scan_3',
        sessionId: 'sess_1',
        visitorId: 'vis_1',
        eventType: 'scan_started',
        clientTimestamp: 1774800003000,
        serverTimestamp: 1774800003000,
        isGuest: true,
      },
      // 2 optical scans succeeded
      {
        id: 'evt_succ_1',
        sessionId: 'sess_1',
        visitorId: 'vis_1',
        eventType: 'scan_succeeded',
        clientTimestamp: 1774800001500,
        serverTimestamp: 1774800001500,
        isGuest: true,
        metadata: { confidenceScore: 0.95, confidenceLevel: 'HIGH' },
      },
      {
        id: 'evt_succ_2',
        sessionId: 'sess_1',
        visitorId: 'vis_1',
        eventType: 'scan_succeeded',
        clientTimestamp: 1774800002500,
        serverTimestamp: 1774800002500,
        isGuest: true,
        metadata: { confidenceScore: 0.90, confidenceLevel: 'HIGH' },
      },
      // 1 optical scan failed
      {
        id: 'evt_fail_3',
        sessionId: 'sess_1',
        visitorId: 'vis_1',
        eventType: 'scan_failed',
        clientTimestamp: 1774800003500,
        serverTimestamp: 1774800003500,
        isGuest: true,
      },
      // 2 manual workflow entries
      {
        id: 'evt_man_1',
        sessionId: 'sess_1',
        visitorId: 'vis_1',
        eventType: 'manual_catalog_selected',
        clientTimestamp: 1774800004000,
        serverTimestamp: 1774800004000,
        isGuest: true,
      },
      {
        id: 'evt_man_2',
        sessionId: 'sess_1',
        visitorId: 'vis_1',
        eventType: 'manual_custom_described',
        clientTimestamp: 1774800005000,
        serverTimestamp: 1774800005000,
        isGuest: true,
      },
      // 4 actions claimed (2 from scans, 2 from manual)
      {
        id: 'evt_claim_1',
        sessionId: 'sess_1',
        visitorId: 'vis_1',
        eventType: 'action_claim_submitted',
        clientTimestamp: 1774800006000,
        serverTimestamp: 1774800006000,
        isGuest: true,
      },
      {
        id: 'evt_claim_2',
        sessionId: 'sess_1',
        visitorId: 'vis_1',
        eventType: 'action_claim_submitted',
        clientTimestamp: 1774800007000,
        serverTimestamp: 1774800007000,
        isGuest: true,
      },
      {
        id: 'evt_claim_3',
        sessionId: 'sess_1',
        visitorId: 'vis_1',
        eventType: 'action_claim_submitted',
        clientTimestamp: 1774800008000,
        serverTimestamp: 1774800008000,
        isGuest: true,
      },
      {
        id: 'evt_claim_4',
        sessionId: 'sess_1',
        visitorId: 'vis_1',
        eventType: 'action_claim_submitted',
        clientTimestamp: 1774800009000,
        serverTimestamp: 1774800009000,
        isGuest: true,
      },
    ];

    const report = computeAnalyticsReport(events, 'ramyasusmitha.259@gmail.com');

    // Expected:
    // scansStarted = 3
    // scansSucceeded = 2
    // opticalScanConversionPercent = (2 / 3) * 100 = 66.7%
    // totalWorkflowEntries = 3 (scans) + 1 (catalog) + 1 (custom) = 5
    // actionsClaimed = 4
    // workflowActionConversionPercent = (4 / 5) * 100 = 80.0%
    const pass =
      report.funnel.scansStarted === 3 &&
      report.funnel.scansSucceeded === 2 &&
      report.funnel.opticalScanConversionPercent === 66.7 &&
      report.funnel.totalWorkflowEntries === 5 &&
      report.funnel.actionsClaimed === 4 &&
      report.funnel.workflowActionConversionPercent === 80.0;

    record(
      1,
      'Optical scan conversion is strictly decoupled from manual workflow action conversion',
      pass,
      `Optical: ${report.funnel.opticalScanConversionPercent}% (expected 66.7%), Workflow: ${report.funnel.workflowActionConversionPercent}% (expected 80%), TotalEntries: ${report.funnel.totalWorkflowEntries} (expected 5)`
    );
  } catch (err: any) {
    record(1, 'Decoupled conversion test failed', false, err.message);
  }

  // TEST 2: Clarification emits scan_succeeded and prevents duplicate inflation
  try {
    const clarificationEvents: StoredTelemetryEvent[] = [
      {
        id: 'evt_clar_start',
        sessionId: 'sess_2',
        visitorId: 'vis_2',
        eventType: 'scan_started',
        clientTimestamp: 1774800010000,
        serverTimestamp: 1774800010000,
        isGuest: true,
      },
      {
        id: 'evt_clar_open',
        sessionId: 'sess_2',
        visitorId: 'vis_2',
        eventType: 'clarification_opened',
        clientTimestamp: 1774800011000,
        serverTimestamp: 1774800011000,
        isGuest: true,
      },
      {
        id: 'evt_clar_sel',
        sessionId: 'sess_2',
        visitorId: 'vis_2',
        eventType: 'clarification_selected',
        clientTimestamp: 1774800012000,
        serverTimestamp: 1774800012000,
        isGuest: true,
      },
      // Single scan_succeeded emitted on clarification resolve
      {
        id: 'evt_clar_succ',
        sessionId: 'sess_2',
        visitorId: 'vis_2',
        eventType: 'scan_succeeded',
        clientTimestamp: 1774800013000,
        serverTimestamp: 1774800013000,
        isGuest: true,
        metadata: { confidenceScore: 0.90, confidenceLevel: 'HIGH' },
      },
    ];

    const report = computeAnalyticsReport(clarificationEvents, 'ramyasusmitha.259@gmail.com');
    const pass = report.funnel.scansStarted === 1 && report.funnel.scansSucceeded === 1 && report.funnel.opticalScanConversionPercent === 100;

    record(
      2,
      'Clarification resolution correctly registers exactly one scan_succeeded event',
      pass,
      `scansStarted: ${report.funnel.scansStarted}, scansSucceeded: ${report.funnel.scansSucceeded}, opticalConv: ${report.funnel.opticalScanConversionPercent}%`
    );
  } catch (err: any) {
    record(2, 'Clarification success test failed', false, err.message);
  }

  // TEST 3: AI Quality includes optical abstentions & LOW/UNKNOWN_ABSTAIN distributions
  try {
    const aiQualityEvents: StoredTelemetryEvent[] = [
      {
        id: 'evt_ai_1',
        sessionId: 'sess_3',
        visitorId: 'vis_3',
        eventType: 'scan_succeeded',
        clientTimestamp: 1774800020000,
        serverTimestamp: 1774800020000,
        isGuest: true,
        metadata: { confidenceScore: 0.92, confidenceLevel: 'HIGH' },
      },
      {
        id: 'evt_ai_2',
        sessionId: 'sess_3',
        visitorId: 'vis_3',
        eventType: 'scan_succeeded',
        clientTimestamp: 1774800021000,
        serverTimestamp: 1774800021000,
        isGuest: true,
        metadata: { confidenceScore: 0.70, confidenceLevel: 'MEDIUM' },
      },
      {
        id: 'evt_ai_3',
        sessionId: 'sess_3',
        visitorId: 'vis_3',
        eventType: 'scan_abstained',
        clientTimestamp: 1774800022000,
        serverTimestamp: 1774800022000,
        isGuest: true,
        metadata: { confidenceScore: 0.45, confidenceLevel: 'LOW' },
      },
      {
        id: 'evt_ai_4',
        sessionId: 'sess_3',
        visitorId: 'vis_3',
        eventType: 'scan_abstained',
        clientTimestamp: 1774800023000,
        serverTimestamp: 1774800023000,
        isGuest: true,
        metadata: { confidenceScore: 0.25, confidenceLevel: 'UNKNOWN_ABSTAIN' },
      },
    ];

    const report = computeAnalyticsReport(aiQualityEvents, 'ramyasusmitha.259@gmail.com');

    // Expected:
    // totalConfidence = 0.92 + 0.70 + 0.45 + 0.25 = 2.32
    // count = 4
    // avg = 2.32 / 4 = 0.58
    // high = 1, medium = 1, low = 1, abstain = 1
    const pass =
      report.aiQuality.highConfidenceCount === 1 &&
      report.aiQuality.mediumConfidenceCount === 1 &&
      report.aiQuality.lowConfidenceCount === 1 &&
      report.aiQuality.abstainConfidenceCount === 1 &&
      report.aiQuality.avgConfidenceScore === 0.58;

    record(
      3,
      'AI Quality includes confidence from both successes and abstentions without dropping low confidence',
      pass,
      `Avg: ${report.aiQuality.avgConfidenceScore} (expected 0.58), High: ${report.aiQuality.highConfidenceCount}, Med: ${report.aiQuality.mediumConfidenceCount}, Low: ${report.aiQuality.lowConfidenceCount}, Abstain: ${report.aiQuality.abstainConfidenceCount}`
    );
  } catch (err: any) {
    record(3, 'AI Quality distribution test failed', false, err.message);
  }

  // TEST 4: Date filtering includes entire end date up to 23:59:59.999Z
  try {
    // 2026-03-29T10:00:00Z = 1774778400000
    // 2026-03-29T23:30:00Z = 1774827000000
    // 2026-03-30T00:30:00Z = 1774830600000
    const dateEvents: StoredTelemetryEvent[] = [
      {
        id: 'evt_date_day',
        sessionId: 'sess_4',
        visitorId: 'vis_4',
        eventType: 'scan_started',
        clientTimestamp: new Date('2026-03-29T10:00:00.000Z').getTime(),
        serverTimestamp: new Date('2026-03-29T10:00:00.000Z').getTime(),
        isGuest: true,
      },
      {
        id: 'evt_date_late_night',
        sessionId: 'sess_4',
        visitorId: 'vis_4',
        eventType: 'scan_started',
        clientTimestamp: new Date('2026-03-29T23:30:00.000Z').getTime(),
        serverTimestamp: new Date('2026-03-29T23:30:00.000Z').getTime(),
        isGuest: true,
      },
      {
        id: 'evt_date_next_day',
        sessionId: 'sess_4',
        visitorId: 'vis_4',
        eventType: 'scan_started',
        clientTimestamp: new Date('2026-03-30T00:30:00.000Z').getTime(),
        serverTimestamp: new Date('2026-03-30T00:30:00.000Z').getTime(),
        isGuest: true,
      },
    ];

    // Filter for 2026-03-29 only
    const report = computeAnalyticsReport(
      dateEvents,
      'ramyasusmitha.259@gmail.com',
      '2026-03-29',
      '2026-03-29'
    );

    const pass = report.funnel.scansStarted === 2; // day and late night included, next day excluded

    record(
      4,
      'Date filter includes full 24-hour day across midnight through 23:59:59.999Z',
      pass,
      `Scans started: ${report.funnel.scansStarted} (expected 2: includes 23:30 late night)`
    );
  } catch (err: any) {
    record(4, 'Date filter test failed', false, err.message);
  }

  // TEST 5: Event log fallback for missing serverTimestamp
  try {
    const rawEvtWithoutServerTs: StoredTelemetryEvent = {
      id: 'evt_no_server_ts',
      sessionId: 'sess_5',
      visitorId: 'vis_5',
      eventType: 'scan_started',
      clientTimestamp: 1774800000000,
      serverTimestamp: undefined as any,
      isGuest: true,
    };

    const report = computeAnalyticsReport([rawEvtWithoutServerTs], 'ramyasusmitha.259@gmail.com');
    const sampled = report.recentEventsSample[0];

    const formatEventTime = (evt: any): string => {
      const ts = evt.serverTimestamp || evt.clientTimestamp;
      if (!ts) return '—';
      const d = new Date(ts);
      return isNaN(d.getTime()) ? '—' : d.toLocaleTimeString();
    };

    const formattedTime = formatEventTime(sampled);
    const pass = formattedTime !== 'Invalid Date' && formattedTime.length > 0 && formattedTime !== '—';

    record(
      5,
      'Event log safely falls back to clientTimestamp when serverTimestamp is absent',
      pass,
      `Formatted time: "${formattedTime}" (never "Invalid Date")`
    );
  } catch (err: any) {
    record(5, 'Event log fallback test failed', false, err.message);
  }

  console.log('\n===============================================================');
  const passedCount = results.filter((r) => r.passed).length;
  console.log(`STAGE 2B VERIFICATION SUITE: ${passedCount} / ${results.length} PASSED`);
  if (passedCount === results.length) {
    console.log('STATUS: ALL AUDIT CORRECTIONS SUCCESSFULLY VALIDATED');
  } else {
    console.error('STATUS: FAILURES DETECTED IN AUDIT CORRECTIONS');
  }
  console.log('===============================================================');
}

runStage2BTestSuite().catch((err) => {
  console.error('Fatal test error:', err);
  process.exit(1);
});
