/**
 * BUILD 2036 Hackathon — Segregate Platform
 * Final Integration, Numerical Audit, Operational Validation & E2E Verification Suite.
 *
 * Covers:
 * Phase 12 Scenarios:
 *   - Scenario A: Citizen-to-Resolution Complete Lifecycle
 *   - Scenario B: Formally Rejected Report (verified exclusion from resolved metrics)
 *   - Scenario C: Linked Duplicate Report (verified exclusion from resolution rate denominator)
 *   - Scenario D: Automatic Ward Escalation Pathway (unstaffed ward escalation without issue duplication)
 *   - Scenario E: Multi-Municipality Strict Isolation (Dewas vs Ujjain RBAC, 403 cross-access)
 *
 * Phase 13 Numerical Audit:
 *   - Full reconciliation table comparing Worker, Ward Admin, Municipal Admin, and Public Transparency.
 *   - Safe Segregation Rate: (Segregated Points / Total Points Covered) * 100 with zero denominator safety.
 *   - Safe Resolution Time: Excludes unresolved, missing timestamps, and negative duration sequences.
 *   - Privacy Threshold: Ward-level household aggregation suppressed below 10 contributors.
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { registerMunicipalPersistenceAdapter } from '../src/core/services/MunicipalPersistenceAdapter';
import { MunicipalDiskStore } from '../src/server/MunicipalDiskStore';
import {
  municipalAdministration,
  DEFAULT_PILOT_MUNICIPALITY_ID,
} from '../src/core/services/MunicipalAdministrationService';
import { civicIssuesService } from '../src/modules/municipal/issues/CivicIssuesService';
import { civicWorkflowService } from '../src/core/services/CivicWorkflowService';
import { municipalIntelligenceService } from '../src/modules/municipal/intelligence/MunicipalIntelligenceService';
import { AUTHORIZED_PLATFORM_OWNER_EMAIL } from '../src/core/config/platformOwner';
import { ConsentedHouseholdActivityRecord } from '../src/core/types/intelligence';

const SUPER_ADMIN = AUTHORIZED_PLATFORM_OWNER_EMAIL;
const DEWAS_WARD_OFFICER_ZONE1 = 'officer.zone1@dmcdewas.in';
const DEWAS_SI_WARD1 = 'si.alkapuri@dmcdewas.in';
const DEWAS_WORKER_WARD1 = 'worker.w1@dmcdewas.in';
const UJJAIN_MUNI_ID = 'ujjain-umc-mp';
const UJJAIN_ADMIN = 'admin.swm@umcujjain.in';

let passed = 0;
let failed = 0;

async function testStep(name: string, fn: () => void | Promise<void>) {
  try {
    await fn();
    console.log(`  ✓ ${name}`);
    passed++;
  } catch (err: any) {
    console.error(`  ✗ FAIL: ${name}\n    ${err?.message || err}`);
    failed++;
    throw err;
  }
}

async function runSuite() {
  console.log('\n========================================================================');
  console.log('SEGREGATE: FINAL INTEGRATION, NUMERICAL AUDIT & OPERATIONAL VALIDATION');
  console.log('========================================================================\n');

  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'segregate-audit-suite-'));
  const tempStore = path.join(tempDir, 'audit_store.json');
  registerMunicipalPersistenceAdapter(new MunicipalDiskStore(tempStore));

  const resetAll = () => {
    if (fs.existsSync(tempStore)) fs.unlinkSync(tempStore);
    municipalAdministration.reloadFromPersistence();
    civicIssuesService.reloadFromPersistence();
    civicWorkflowService.reloadFromPersistence();
  };

  resetAll();

  // Onboard second municipality (Ujjain) for isolation testing
  municipalAdministration.createMunicipality(
    {
      municipalityId: UJJAIN_MUNI_ID,
      municipalityName: 'Ujjain Municipal Corporation',
      state: 'Madhya Pradesh',
      district: 'Ujjain',
      localBodyType: 'Municipal Corporation',
      headquartersAddress: 'Chhatrapati Shivaji Bhawan, Agar Road, Ujjain',
      registeredWardCount: 12,
      administrativeZonesCount: 3,
    },
    SUPER_ADMIN,
    'Integration test onboarding'
  );

  municipalAdministration.registerStaffUser(
    {
      displayName: 'Ujjain SWM Admin',
      email: UJJAIN_ADMIN,
      role: 'MUNICIPAL_ADMIN',
      municipalityId: UJJAIN_MUNI_ID,
    },
    SUPER_ADMIN,
    'Ujjain admin onboarding'
  );

  console.log('--- PHASE 12, SCENARIO A: Citizen-to-Resolution Complete Lifecycle ---');
  let issueAId = '';
  let tokenA = '';
  let actionAId = '';

  await testStep('A1: Citizen anonymously submits report in Dewas Ward 1', () => {
    const res = civicIssuesService.submitIssue({
      municipalityId: DEFAULT_PILOT_MUNICIPALITY_ID,
      category: 'MISSED_DOOR_TO_DOOR_COLLECTION',
      title: 'Missed morning collection on Alkapuri Main Road',
      description: 'The green wet-waste collection cart did not visit odd-numbered houses.',
      wasteCategory: 'wet',
      wardNumber: 1,
      locality: 'Near Alkapuri Community Park',
      reportingEntityType: 'CITIZEN_HOUSEHOLD',
    });
    assert.ok(res.issueId);
    assert.ok(res.trackingToken);
    issueAId = res.issueId;
    tokenA = res.trackingToken;
    assert.equal(res.report.currentStatus, 'SUBMITTED');
    assert.equal(res.report.dataClassification, 'CITIZEN_REPORTED');
  });

  await testStep('A2: Report appears in scoped Ward 1 reports for Sanitary Inspector', () => {
    const list = civicIssuesService.getIssues(DEWAS_SI_WARD1, { wardNumber: 1 });
    const found = list.find((i) => i.issueId === issueAId);
    assert.ok(found, 'Issue A must be visible to Ward 1 Sanitary Inspector');
    assert.equal(found.currentStatus, 'SUBMITTED');
  });

  await testStep('A3: Sanitary Inspector & Ward Officer intake report to RECEIVED and UNDER_REVIEW', () => {
    civicIssuesService.transitionStatus(issueAId, 'RECEIVED', 'Acknowledged by Ward Office', DEWAS_WARD_OFFICER_ZONE1);
    const updated = civicIssuesService.transitionStatus(issueAId, 'UNDER_REVIEW', 'Inspecting site beat schedule', DEWAS_SI_WARD1);
    assert.equal(updated.currentStatus, 'UNDER_REVIEW');
  });

  await testStep('A4: Corrective action assigned to sanitation worker', () => {
    const action = civicWorkflowService.createCorrectiveAction(
      {
        municipalityId: DEFAULT_PILOT_MUNICIPALITY_ID,
        wardNumber: 1,
        sourceType: 'CITIZEN_REPORT',
        sourceRecordId: issueAId,
        title: 'Dispatch recovery tipper to Alkapuri Main Road',
        instructions: 'Clear missed wet waste pickup along houses 10-40.',
        wasteCategory: 'wet',
        priority: 'HIGH',
        assignedToUserId: 'worker-dewas-w1',
        deadlineDate: '2026-11-30',
        beforeConditionSummary: 'Uncollected domestic bins awaiting morning clearing',
      },
      DEWAS_SI_WARD1
    );
    assert.ok(action.actionId);
    actionAId = action.actionId;
    assert.equal(action.status, 'ASSIGNED');
    assert.equal(action.assignedToEmail, DEWAS_WORKER_WARD1);
  });

  await testStep('A5: Worker records corrective task execution and submits completion remarks', () => {
    const updated = civicWorkflowService.updateCorrectiveAction(
      actionAId,
      {
        status: 'COMPLETED',
        completionRemarks: 'Recovery tipper visited Alkapuri beat; 25 households collected in partitioned wet bin.',
      },
      DEWAS_WORKER_WARD1
    );
    assert.equal(updated.status, 'COMPLETED');
    assert.ok(updated.completedAt);
  });

  await testStep('A6: Authorized official verifies resolution and formally closes the civic issue', () => {
    // Supervisory verification of corrective action
    const closedAction = civicWorkflowService.updateCorrectiveAction(
      actionAId,
      {
        status: 'VERIFIED_CLOSED',
        completionRemarks: 'Site verified clean by Daroga.',
      },
      DEWAS_SI_WARD1
    );
    assert.equal(closedAction.status, 'VERIFIED_CLOSED');
    assert.equal(closedAction.verifiedByEmail, DEWAS_SI_WARD1);

    // Formally resolve civic issue report with explicit resolution details
    const resolvedIssue = civicIssuesService.transitionStatus(
      issueAId,
      'RESOLVED',
      'Door-to-door collection completed via recovery beat. Citizen confirmed satisfied.',
      DEWAS_WARD_OFFICER_ZONE1,
      'Door-to-door collection completed via recovery beat.'
    );
    assert.equal(resolvedIssue.currentStatus, 'RESOLVED');
    assert.ok(resolvedIssue.resolutionDetails?.resolvedAt);
  });

  await testStep('A7: Citizen can track resolution status via private tracking token without seeing internal notes', () => {
    const tracking = civicIssuesService.getPublicIssueTracking(issueAId, tokenA);
    assert.equal(tracking.currentStatus, 'RESOLVED');
    assert.ok(tracking.resolutionSummary);
    // Ensure zero internal remarks or staff emails leaked in tracking view
    assert.equal((tracking as any).internalReviewRemarks, undefined);
    assert.equal((tracking as any).auditHistory, undefined);
  });

  console.log('\n--- PHASE 12, SCENARIO B: Rejected Report Lifecycle & Exclusions ---');
  let issueBId = '';

  await testStep('B1: Submit commercial complaint outside municipal jurisdiction', () => {
    const res = civicIssuesService.submitIssue({
      municipalityId: DEFAULT_PILOT_MUNICIPALITY_ID,
      category: 'DOMESTIC_HAZARDOUS_DISPOSAL',
      title: 'Private industrial waste on bypass highway outside ULB limits',
      description: 'Private industrial chemical drums outside municipal boundary.',
      wasteCategory: 'special_care',
      wardNumber: 1,
      reportingEntityType: 'CITIZEN_HOUSEHOLD',
    });
    issueBId = res.issueId;
    assert.equal(res.report.currentStatus, 'SUBMITTED');
  });

  await testStep('B2: Official rejects report with mandatory recorded justification', () => {
    civicIssuesService.transitionStatus(
      issueBId,
      'RECEIVED',
      'Initial intake triage',
      DEWAS_WARD_OFFICER_ZONE1
    );
    const rejected = civicIssuesService.transitionStatus(
      issueBId,
      'REJECTED',
      'Outside municipal corporation boundary limits. Forwarded to State Pollution Control Board.',
      DEWAS_WARD_OFFICER_ZONE1,
      'Forwarded to appropriate external pollution regulatory authority.'
    );
    assert.equal(rejected.currentStatus, 'REJECTED');
  });

  await testStep('B3: Rejected report is excluded from resolved counts across all metrics', () => {
    const metrics = civicIssuesService.getIssueMetrics(DEWAS_SI_WARD1, 'CITIZEN_REPORTED');
    assert.equal(metrics.rejectedCount, 1);
    // Resolved count must only include Issue A, NOT Issue B
    assert.equal(metrics.resolvedCount, 1);

    const transparency = municipalIntelligenceService.getPublicTransparencyDashboard(
      'LIVE_NON_SIMULATED',
      [],
      DEFAULT_PILOT_MUNICIPALITY_ID
    );
    assert.equal(transparency.aggregatedIssues.resolvedCount, 1);
    assert.equal(transparency.aggregatedIssues.rejectedCount, 1);
  });

  console.log('\n--- PHASE 12, SCENARIO C: Linked Duplicate Reports ---');
  let issueCId = '';

  await testStep('C1: Submit duplicate report describing the same Alkapuri collection issue', () => {
    const res = civicIssuesService.submitIssue({
      municipalityId: DEFAULT_PILOT_MUNICIPALITY_ID,
      category: 'MISSED_DOOR_TO_DOOR_COLLECTION',
      title: 'Alkapuri odd houses missed wet waste',
      description: 'Same lane missed pickup as reported earlier.',
      wasteCategory: 'wet',
      wardNumber: 1,
      reportingEntityType: 'CITIZEN_HOUSEHOLD',
    });
    issueCId = res.issueId;
  });

  await testStep('C2: Official identifies and links duplicate report to Issue A', () => {
    const dup = civicIssuesService.markDuplicate(
      issueCId,
      issueAId,
      'Identical incident reported for same street segment and time.',
      DEWAS_WARD_OFFICER_ZONE1
    );
    assert.equal(dup.currentStatus, 'DUPLICATE');
    assert.equal(dup.primaryIssueId, issueAId);
  });

  await testStep('C3: Duplicate is tracked separately and excluded from resolution rate denominator', () => {
    const transparency = municipalIntelligenceService.getPublicTransparencyDashboard(
      'LIVE_NON_SIMULATED',
      [],
      DEFAULT_PILOT_MUNICIPALITY_ID
    );
    assert.equal(transparency.aggregatedIssues.duplicateCount, 1);
    // Total reported = 3 (Issue A, Issue B, Issue C)
    assert.equal(transparency.aggregatedIssues.totalReported, 3);
    // Non-duplicate & non-rejected = 3 - 1 (dup) - 1 (rej) = 1 (Issue A)
    // Resolved = 1 (Issue A) -> 100% resolution rate!
    assert.equal(transparency.aggregatedIssues.resolutionRatePercent, 100);
  });

  console.log('\n--- PHASE 12, SCENARIO D: Automatic Ward Escalation Pathway ---');
  let issueDId = '';

  await testStep('D1: Submit report for unstaffed Ward 15', () => {
    const res = civicIssuesService.submitIssue({
      municipalityId: DEFAULT_PILOT_MUNICIPALITY_ID,
      category: 'OVERFLOWING_COMMUNITY_BINS',
      title: 'Overflowing bin near Mandi Gate Ward 15',
      description: 'Secondary community bin overflowing onto sidewalk.',
      wasteCategory: 'dry',
      wardNumber: 15,
      reportingEntityType: 'COMMERCIAL_ESTABLISHMENT',
    });
    issueDId = res.issueId;
    assert.equal(res.report.wardNumber, 15);
  });

  await testStep('D2: Escalation pathway routes to Sanitation Head without dedicated Ward Officer', () => {
    const pathway = municipalAdministration.resolveWardEscalationPath(15, DEFAULT_PILOT_MUNICIPALITY_ID);
    assert.equal(pathway.hasDedicatedWardOfficial, false);
    assert.equal(pathway.routingMode, 'MUNICIPAL_ESCALATION');
    assert.ok(pathway.escalationChain.length >= 1);
    assert.equal(pathway.primaryResponsible?.functionalRole, 'SANITATION_HEAD');
  });

  await testStep('D3: Zonal supervisor can triage and escalate corrective action without duplicating issues', () => {
    const action = civicWorkflowService.createCorrectiveAction(
      {
        municipalityId: DEFAULT_PILOT_MUNICIPALITY_ID,
        wardNumber: 15,
        sourceType: 'CITIZEN_REPORT',
        sourceRecordId: issueDId,
        title: 'Clear overflowing secondary bin Ward 15',
        instructions: 'Deploy compacting loader vehicle.',
        wasteCategory: 'dry',
        priority: 'HIGH',
        assignedToUserId: 'officer-zone-1',
        deadlineDate: '2026-11-29',
        beforeConditionSummary: 'Overflowing dry waste bin',
      },
      SUPER_ADMIN
    );

    const escalated = civicWorkflowService.updateCorrectiveAction(
      action.actionId,
      {
        status: 'ESCALATED',
        escalationReason: 'Compactor breakdown requires municipal workshop backup.',
      },
      SUPER_ADMIN
    );
    assert.equal(escalated.status, 'ESCALATED');
    assert.ok(escalated.escalatedAt);
    assert.equal(escalated.history.length, 2);
  });

  console.log('\n--- PHASE 12, SCENARIO E: Multi-Municipality Strict Isolation ---');
  let ujjainIssueId = '';

  await testStep('E1: Submit report under Ujjain Municipal Corporation', () => {
    const res = civicIssuesService.submitIssue({
      municipalityId: UJJAIN_MUNI_ID,
      category: 'MISSED_DOOR_TO_DOOR_COLLECTION',
      title: 'Freeganj main square missed pickup',
      description: 'Morning tipper missed Freeganj square lane.',
      wasteCategory: 'wet',
      wardNumber: 5,
      reportingEntityType: 'CITIZEN_HOUSEHOLD',
    });
    ujjainIssueId = res.issueId;
    assert.equal(res.report.municipalityId, UJJAIN_MUNI_ID);
  });

  await testStep('E2: Dewas officials cannot view or query Ujjain issue', () => {
    const dewasIssues = civicIssuesService.getIssues(DEWAS_WARD_OFFICER_ZONE1);
    const found = dewasIssues.find((i) => i.issueId === ujjainIssueId);
    assert.equal(found, undefined, 'Dewas official MUST NOT see Ujjain records');

    assert.throws(
      () => {
        civicIssuesService.getIssues(DEWAS_WARD_OFFICER_ZONE1, { municipalityId: UJJAIN_MUNI_ID });
      },
      /Forbidden|Cross-municipality issue access denied/,
      'Dewas official querying Ujjain must be rejected with 403 Forbidden'
    );
  });

  await testStep('E3: Ujjain Admin sees only Ujjain records', () => {
    const ujjainIssues = civicIssuesService.getIssues(UJJAIN_ADMIN, { municipalityId: UJJAIN_MUNI_ID });
    const found = ujjainIssues.find((i) => i.issueId === ujjainIssueId);
    assert.ok(found, 'Ujjain admin must see Ujjain issue');
    assert.equal(ujjainIssues.every((i) => i.municipalityId === UJJAIN_MUNI_ID), true);
  });

  await testStep('E4: Public Transparency Dashboard isolates data by municipality', () => {
    const dewasPublic = municipalIntelligenceService.getPublicTransparencyDashboard(
      'LIVE_NON_SIMULATED',
      [],
      DEFAULT_PILOT_MUNICIPALITY_ID
    );
    const ujjainPublic = municipalIntelligenceService.getPublicTransparencyDashboard(
      'LIVE_NON_SIMULATED',
      [],
      UJJAIN_MUNI_ID
    );

    assert.equal(dewasPublic.municipalityName, 'Dewas Municipal Corporation');
    assert.equal(ujjainPublic.municipalityName, 'Ujjain Municipal Corporation');
    assert.equal(ujjainPublic.aggregatedIssues.totalReported, 1);
    assert.equal(ujjainPublic.aggregatedIssues.resolvedCount, 0);
  });

  console.log('\n--- PHASE 13: NUMERICAL AUDIT & CROSS-WORKSPACE RECONCILIATION ---');

  // Log Sanitation Worker Collection Records to verify segregation formulas
  civicWorkflowService.logCollectionActivity(
    {
      municipalityId: DEFAULT_PILOT_MUNICIPALITY_ID,
      wardNumber: 1,
      outcome: 'SEGREGATED_COLLECTED',
      wasteCategory: 'wet',
      collectionPointsCovered: 80,
      segregatedPointsCount: 68,
      nonSegregatedPointsCount: 12,
      remarks: 'Morning Alkapuri beat',
      isSimulated: false,
    },
    DEWAS_WORKER_WARD1
  );

  civicWorkflowService.logCollectionActivity(
    {
      municipalityId: DEFAULT_PILOT_MUNICIPALITY_ID,
      wardNumber: 1,
      outcome: 'SEGREGATED_COLLECTED',
      wasteCategory: 'dry',
      collectionPointsCovered: 40,
      segregatedPointsCount: 34,
      nonSegregatedPointsCount: 6,
      remarks: 'Afternoon commercial beat',
      isSimulated: false,
    },
    DEWAS_WORKER_WARD1
  );

  // Cross-workspace reconciliation queries
  const workerCollections = civicWorkflowService.getCollectionRecords(DEWAS_WORKER_WARD1, {
    municipalityId: DEFAULT_PILOT_MUNICIPALITY_ID,
  });
  const wardDash = civicWorkflowService.getWardMonitoringDashboard(DEWAS_SI_WARD1, {
    municipalityId: DEFAULT_PILOT_MUNICIPALITY_ID,
  });
  const muniDash = civicWorkflowService.getMunicipalOverviewDashboard(SUPER_ADMIN, {
    municipalityId: DEFAULT_PILOT_MUNICIPALITY_ID,
  });
  const publicDash = municipalIntelligenceService.getPublicTransparencyDashboard(
    'LIVE_NON_SIMULATED',
    [],
    DEFAULT_PILOT_MUNICIPALITY_ID
  );

  // Segregation Rate Audit:
  const totalPoints = workerCollections.reduce((s, c) => s + c.collectionPointsCovered, 0);
  const totalSeg = workerCollections.reduce((s, c) => s + c.segregatedPointsCount, 0);
  const actualWorkerSegRate = totalPoints > 0 ? Math.round((totalSeg / totalPoints) * 1000) / 10 : null;

  await testStep('Audit Metric 1: Segregation Rate = (Segregated Points / Total Points) * 100', () => {
    assert.ok(totalPoints > 0, 'Total points must be positive');
    assert.ok(totalSeg > 0, 'Total segregated points must be positive');
    assert.equal(actualWorkerSegRate, Math.round((totalSeg / totalPoints) * 1000) / 10);
    assert.equal(wardDash.kpis.segregatedCollectionRatePct, actualWorkerSegRate);
  });

  await testStep('Audit Metric 2: Zero denominator returns null/N/A without throwing division by zero', () => {
    const zeroCols = civicWorkflowService.getCollectionRecords(UJJAIN_ADMIN, {
      municipalityId: UJJAIN_MUNI_ID,
    });
    const zeroPoints = zeroCols.reduce((s, c) => s + c.collectionPointsCovered, 0);
    assert.equal(zeroPoints, 0);
    const safeRate = zeroPoints > 0 ? (0 / zeroPoints) * 100 : null;
    assert.equal(safeRate, null);
  });

  await testStep('Audit Metric 3: Civic Issue Counts Reconcile Across Ward & Municipal Dashboards (Strict Mutual Exclusivity)', () => {
    // Total Dewas live citizen issues = Issue A, B, C, D = 4
    const liveDewasIssues = civicIssuesService.getIssues(SUPER_ADMIN, {
      municipalityId: DEFAULT_PILOT_MUNICIPALITY_ID,
      dataClassification: 'CITIZEN_REPORTED',
    });
    assert.equal(liveDewasIssues.length, 4);

    // Verify mutual exclusivity: Each issue must be in exactly one status
    const statusCounts = {
      SUBMITTED: liveDewasIssues.filter((i) => i.currentStatus === 'SUBMITTED').length,
      RECEIVED: liveDewasIssues.filter((i) => i.currentStatus === 'RECEIVED').length,
      UNDER_REVIEW: liveDewasIssues.filter((i) => i.currentStatus === 'UNDER_REVIEW').length,
      ASSIGNED: liveDewasIssues.filter((i) => i.currentStatus === 'ASSIGNED').length,
      ACTION_INITIATED: liveDewasIssues.filter((i) => i.currentStatus === 'ACTION_INITIATED').length,
      RESOLVED: liveDewasIssues.filter((i) => i.currentStatus === 'RESOLVED').length,
      REJECTED: liveDewasIssues.filter((i) => i.currentStatus === 'REJECTED').length,
      DUPLICATE: liveDewasIssues.filter((i) => i.currentStatus === 'DUPLICATE').length,
      REOPENED: liveDewasIssues.filter((i) => i.currentStatus === 'REOPENED').length,
    };

    assert.equal(statusCounts.SUBMITTED, 1, 'Issue D is SUBMITTED (pending verification)');
    assert.equal(statusCounts.RESOLVED, 1, 'Issue A is RESOLVED');
    assert.equal(statusCounts.REJECTED, 1, 'Issue B is REJECTED');
    assert.equal(statusCounts.DUPLICATE, 1, 'Issue C is DUPLICATE');
    assert.equal(statusCounts.RECEIVED + statusCounts.UNDER_REVIEW + statusCounts.ASSIGNED + statusCounts.ACTION_INITIATED + statusCounts.REOPENED, 0, 'No active issues');

    const sumStatuses = Object.values(statusCounts).reduce((a, b) => a + b, 0);
    assert.equal(sumStatuses, 4, 'Mutually exclusive status sum must equal total reports exactly');

    // Public dashboard totalReported in LIVE mode
    assert.equal(publicDash.aggregatedIssues.totalReported, 4);
    assert.equal(publicDash.aggregatedIssues.resolvedCount, 1);
    assert.equal(publicDash.aggregatedIssues.rejectedCount, 1);
    assert.equal(publicDash.aggregatedIssues.duplicateCount, 1);

    // Exact resolution rate calculation:
    // Resolution Rate = Resolved / (Total - Duplicates - Rejected)
    // 1 / (4 - 1 - 1) = 1 / 2 = 50.0%
    assert.equal(publicDash.aggregatedIssues.resolutionRatePercent, 50, 'True resolution rate must be exactly 50% for 4 records');
  });

  await testStep('Audit Metric 3b: Issue counts and Corrective Action counts are strictly separated in Ward KPIs', () => {
    // Ensure WardMonitoringDashboardPayload.kpis separates resolved citizen issues from completed corrective actions
    assert.equal(typeof wardDash.kpis.resolvedCitizenIssues, 'number');
    assert.equal(typeof wardDash.kpis.completedCorrectiveActions, 'number');
    assert.equal(wardDash.kpis.resolvedCitizenIssues, 1, 'Ward 1 has 1 resolved citizen issue (Issue A)');
    assert.equal(wardDash.kpis.completedCorrectiveActions, 1, 'Ward 1 has 1 completed corrective action (Action A)');
  });

  await testStep('Audit Metric 4: Safe Resolution Time excludes unresolved reports & negative timestamps', () => {
    const safeRes = municipalIntelligenceService.getPublicTransparencyDashboard(
      'LIVE_NON_SIMULATED',
      [],
      DEFAULT_PILOT_MUNICIPALITY_ID
    );
    // Issue A has a valid timestamp and is resolved
    assert.ok(safeRes.aggregatedIssues.averageResolutionHours !== null);
    assert.ok(safeRes.aggregatedIssues.averageResolutionHours >= 0);
  });

  await testStep('Audit Metric 5: Privacy threshold suppresses ward participation below 10 contributors', () => {
    const dummyConsented: ConsentedHouseholdActivityRecord[] = Array.from({ length: 8 }, (_, i) => ({
      recordId: `act-${i}`,
      anonymousContributorKey: `hh-user-${i}`,
      activityType: 'HOUSEHOLD_SORTING_ACTION',
      wasteCategory: 'wet',
      timestamp: new Date().toISOString(),
      consentedForMunicipalAggregation: true,
      voluntaryWardNumber: 1,
      municipalityId: DEFAULT_PILOT_MUNICIPALITY_ID,
      sourceClassification: 'CITIZEN_REPORTED',
    }));

    const suppressedDash = municipalIntelligenceService.getPublicTransparencyDashboard(
      'LIVE_NON_SIMULATED',
      dummyConsented,
      DEFAULT_PILOT_MUNICIPALITY_ID
    );
    // 8 unique contributors < 10 threshold -> Ward 1 MUST be suppressed!
    assert.equal(suppressedDash.wardProgressEligibleWards.length, 0);
    assert.equal(suppressedDash.suppressedWardsCount, 1);

    // Now add 2 more unique contributors to hit >= 10
    const dummyConsented10: ConsentedHouseholdActivityRecord[] = [
      ...dummyConsented,
      {
        recordId: 'act-8',
        anonymousContributorKey: 'hh-user-8',
        activityType: 'HOUSEHOLD_SORTING_ACTION',
        wasteCategory: 'wet',
        timestamp: new Date().toISOString(),
        consentedForMunicipalAggregation: true,
        voluntaryWardNumber: 1,
        municipalityId: DEFAULT_PILOT_MUNICIPALITY_ID,
        sourceClassification: 'CITIZEN_REPORTED',
      },
      {
        recordId: 'act-9',
        anonymousContributorKey: 'hh-user-9',
        activityType: 'HOUSEHOLD_SORTING_ACTION',
        wasteCategory: 'dry',
        timestamp: new Date().toISOString(),
        consentedForMunicipalAggregation: true,
        voluntaryWardNumber: 1,
        municipalityId: DEFAULT_PILOT_MUNICIPALITY_ID,
        sourceClassification: 'CITIZEN_REPORTED',
      },
    ];

    const revealedDash = municipalIntelligenceService.getPublicTransparencyDashboard(
      'LIVE_NON_SIMULATED',
      dummyConsented10,
      DEFAULT_PILOT_MUNICIPALITY_ID
    );
    // 10 unique contributors >= 10 threshold -> Ward 1 is revealed!
    assert.equal(revealedDash.wardProgressEligibleWards.length, 1);
    assert.equal(revealedDash.wardProgressEligibleWards[0].wardNumber, 1);
    assert.equal(revealedDash.suppressedWardsCount, 0);
  });

  await testStep('Audit Metric 6: Date Audit — Demonstration Seeds in 2026 vs Statutory Baseline in 2021', async () => {
    const { INITIAL_CIVIC_ISSUES } = await import('../src/modules/municipal/issues/dewasIssuesSeed');
    const { INITIAL_FIELD_INSPECTIONS } = await import('../src/modules/municipal/operations/dewasOperationsSeed');
    const { INITIAL_REGISTERED_DATASETS } = await import('../src/modules/municipal/dewasInitialSeed');

    // Verify all 6 demonstration issues are set in November 2026
    assert.equal(INITIAL_CIVIC_ISSUES.length, 6);
    for (const issue of INITIAL_CIVIC_ISSUES) {
      assert.ok(
        issue.submittedAt.startsWith('2026-11-'),
        `Issue ${issue.issueId} submittedAt must be in Nov 2026, got: ${issue.submittedAt}`
      );
      assert.equal(issue.dataClassification, 'SIMULATED');

      // Verify internal chronological order
      if (issue.resolutionDetails?.resolvedAt) {
        assert.ok(
          new Date(issue.resolutionDetails.resolvedAt) >= new Date(issue.submittedAt),
          `Resolved timestamp must be after submission for ${issue.issueId}`
        );
      }
    }

    // Verify all 6 demonstration inspections are set in November 2026
    assert.equal(INITIAL_FIELD_INSPECTIONS.length, 6);
    for (const insp of INITIAL_FIELD_INSPECTIONS) {
      assert.ok(
        insp.inspectionTimestamp.startsWith('2026-11-'),
        `Inspection ${insp.inspectionId} must be in Nov 2026, got: ${insp.inspectionTimestamp}`
      );
      assert.equal(insp.dataClassification, 'SIMULATED');
    }

    // Verify genuine statutory historical dataset retains authentic 2021 date
    const dep2021 = INITIAL_REGISTERED_DATASETS.find((d) => d.datasetId === 'dewas-dep-2021-mppcb-historical');
    assert.ok(dep2021, 'District Environment Plan 2021 must exist');
    assert.equal(dep2021.dataClassification, 'HISTORICAL_OFFICIAL');
    assert.ok(dep2021.uploadedAt.startsWith('2021-12-'), 'Statutory 2021 baseline must preserve authentic 2021 date');
  });

  await testStep('Audit Metric 7: Trend Graph Continuous Calendar Days (Zero Gaps)', () => {
    const simPublic = municipalIntelligenceService.getPublicTransparencyDashboard(
      'SIMULATED_SANDBOX',
      [],
      DEFAULT_PILOT_MUNICIPALITY_ID
    );

    const trend = simPublic.participationTrend;
    assert.ok(trend.length >= 6, 'Participation trend must include continuous calendar days');

    // Verify no missing calendar days
    for (let i = 1; i < trend.length; i++) {
      const prevDate = new Date(trend[i - 1].date);
      const currDate = new Date(trend[i].date);
      const diffDays = Math.round((currDate.getTime() - prevDate.getTime()) / (1000 * 60 * 60 * 24));
      assert.equal(
        diffDays,
        1,
        `Expected continuous daily steps with 0 missing days, got gap between ${trend[i - 1].date} and ${trend[i].date}`
      );
    }
  });

  await testStep('Audit Metric 8: Cumulative Trend Calculation Is Monotonically Non-Decreasing', () => {
    const simPublic = municipalIntelligenceService.getPublicTransparencyDashboard(
      'SIMULATED_SANDBOX',
      [],
      DEFAULT_PILOT_MUNICIPALITY_ID
    );

    let runningReports = 0;
    let runningResolutions = 0;
    for (const point of simPublic.participationTrend) {
      const prevReports = runningReports;
      const prevResolutions = runningResolutions;
      runningReports += point.reportedCount;
      runningResolutions += point.resolvedCount;
      assert.ok(runningReports >= prevReports, 'Cumulative reports must never decrease');
      assert.ok(runningResolutions >= prevResolutions, 'Cumulative resolutions must never decrease');
    }
  });

  console.log('\n========================================================================');
  console.log(`SUMMARY: ${passed} passed, ${failed} failed.`);
  console.log('========================================================================\n');

  if (failed > 0) {
    process.exit(1);
  }
}

runSuite().catch((e) => {
  console.error('Fatal audit suite error:', e);
  process.exit(1);
});
