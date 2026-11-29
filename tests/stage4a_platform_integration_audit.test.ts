/**
 * Stage 4A: Complete Platform Cross-Module Integration Audit Test Suite.
 *
 * Verifies end-to-end Workflows A–G, cross-module data consistency across
 * Household / Product Analytics / Stages 3A–3E, all 5 RBAC roles, and
 * privacy/security boundaries without mutating application source code.
 */

import assert from 'node:assert/strict';
import { computeAnalyticsReport } from '../src/core/services/AnalyticsAggregator';
import { StoredTelemetryEvent } from '../src/core/types/telemetry';
import {
  municipalDataRegistry,
  AUTHORIZED_MUNICIPAL_ADMIN_EMAIL,
} from '../src/core/services/MunicipalDataRegistry';
import {
  municipalAdministration,
  AUTHORIZED_PLATFORM_OWNER_EMAIL,
} from '../src/core/services/MunicipalAdministrationService';
import { DEWAS_45_WARDS } from '../src/modules/municipal/dewasInitialSeed';
import { wardOperations } from '../src/modules/municipal/operations/WardOperationsService';
import { civicIssuesService } from '../src/modules/municipal/issues/CivicIssuesService';
import { municipalIntelligenceService } from '../src/modules/municipal/intelligence/MunicipalIntelligenceService';
import { ConsentedHouseholdActivityRecord } from '../src/core/types/intelligence';

const OWNER = AUTHORIZED_PLATFORM_OWNER_EMAIL;
const MUNICIPAL_ADMIN = 'nodal.swm@dmcdewas.in';
const WARD_OFFICER_Z1 = 'officer.zone1@dmcdewas.in'; // Wards 1-6
const WARD_OFFICER_Z2 = 'officer.zone2@dmcdewas.in'; // Wards 7-12
const SANITARY_INSPECTOR_W1 = 'si.alkapuri@dmcdewas.in'; // Ward 1
const CITIZEN = 'citizen.audit@gmail.com';

let passed = 0;
let failed = 0;

function runTest(name: string, fn: () => void) {
  try {
    fn();
    console.log(`✅ PASS: ${name}`);
    passed++;
  } catch (err: any) {
    console.error(`❌ FAIL: ${name}\n   ${err?.message || err}`);
    failed++;
  }
}

function resetAllSeeds() {
  municipalDataRegistry.resetToDewasPilotSeed(OWNER);
  municipalAdministration.resetToDefaultPilotState(OWNER);
  wardOperations.resetToBaselineSeed(OWNER);
  civicIssuesService.resetToBaselineSeed(OWNER);
}

console.log('\n=== STAGE 4A: COMPLETE PLATFORM INTEGRATION AUDIT TESTS ===\n');

resetAllSeeds();

// Track created records across workflows for cross-module verification
let liveIssueWard1Id = '';
let liveIssueWard1Token = '';
let liveIssueUnassignedId = '';
let createdLinkedInspectionId = '';

// ----------------------------------------------------------------------------
// WORKFLOW A & G: Household Scan -> Telemetry -> Product Owner Analytics
// ----------------------------------------------------------------------------
runTest('Workflow A & G: Household scan + manual entry telemetry computes separated funnels with zero PII and zero municipal mixing', () => {
  const baseTs = Date.parse('2026-10-15T10:00:00.000Z');
  const events: StoredTelemetryEvent[] = [
    {
      id: 'evt-a1',
      sessionId: 'sess-a1',
      visitorId: 'vis-a1',
      eventType: 'scan_started',
      clientTimestamp: baseTs,
      serverTimestamp: baseTs,
      isGuest: true,
      metadata: { language: 'en' },
    },
    {
      id: 'evt-a2',
      sessionId: 'sess-a1',
      visitorId: 'vis-a1',
      eventType: 'clarification_opened',
      clientTimestamp: baseTs + 1500,
      serverTimestamp: baseTs + 1500,
      isGuest: true,
      metadata: { language: 'en', detectedItem: 'plastic_bottle', confidenceScore: 0.68, confidenceLevel: 'MEDIUM' },
    },
    {
      id: 'evt-a3',
      sessionId: 'sess-a1',
      visitorId: 'vis-a1',
      eventType: 'clarification_selected',
      clientTimestamp: baseTs + 4000,
      serverTimestamp: baseTs + 4000,
      isGuest: true,
      metadata: { language: 'en', clarificationOptionId: 'opt-dry-pet' },
    },
    {
      id: 'evt-a4',
      sessionId: 'sess-a1',
      visitorId: 'vis-a1',
      eventType: 'scan_succeeded',
      clientTimestamp: baseTs + 4100,
      serverTimestamp: baseTs + 4100,
      durationMs: 4100,
      isGuest: true,
      metadata: { language: 'en', streamId: 'dry', detectedItem: 'PET bottle', confidenceScore: 0.86, confidenceLevel: 'HIGH' },
    },
    {
      id: 'evt-a5',
      sessionId: 'sess-a1',
      visitorId: 'vis-a1',
      eventType: 'action_claim_submitted',
      clientTimestamp: baseTs + 7000,
      serverTimestamp: baseTs + 7000,
      isGuest: true,
      metadata: { language: 'en', streamId: 'dry' },
    },
    {
      id: 'evt-a6',
      sessionId: 'sess-a2',
      visitorId: 'vis-a2',
      eventType: 'scan_started',
      clientTimestamp: baseTs + 10000,
      serverTimestamp: baseTs + 10000,
      isGuest: false,
      userId: 'uid-household-2',
      metadata: { language: 'hi' },
    },
    {
      id: 'evt-a7',
      sessionId: 'sess-a2',
      visitorId: 'vis-a2',
      eventType: 'scan_abstained',
      clientTimestamp: baseTs + 12000,
      serverTimestamp: baseTs + 12000,
      durationMs: 2000,
      isGuest: false,
      userId: 'uid-household-2',
      metadata: { language: 'hi', confidenceScore: 0.25, confidenceLevel: 'UNKNOWN_ABSTAIN' },
    },
    {
      id: 'evt-a8',
      sessionId: 'sess-a3',
      visitorId: 'vis-a3',
      eventType: 'manual_catalog_selected',
      clientTimestamp: baseTs + 15000,
      serverTimestamp: baseTs + 15000,
      isGuest: true,
      metadata: { language: 'te', streamId: 'wet' },
    },
    {
      id: 'evt-a9',
      sessionId: 'sess-a3',
      visitorId: 'vis-a3',
      eventType: 'action_claim_submitted',
      clientTimestamp: baseTs + 17000,
      serverTimestamp: baseTs + 17000,
      isGuest: true,
      metadata: { language: 'te', streamId: 'wet' },
    },
  ];

  // Full-day endDate boundary must include 10:00:00Z on 2026-10-15
  const report = computeAnalyticsReport(events, OWNER, '2026-10-15', '2026-10-15');

  assert.equal(report.funnel.scansStarted, 2, 'Two optical scans started');
  assert.equal(report.funnel.scansSucceeded, 1, 'One optical scan succeeded (manual catalog not counted as optical scan)');
  assert.equal(report.funnel.scansAbstained, 1, 'One optical scan abstained');
  assert.equal(report.funnel.opticalScanConversionPercent, 50, 'Optical conversion = 1/2 = 50%');
  assert.equal(report.funnel.totalWorkflowEntries, 3, '2 optical scans + 1 manual catalog = 3 workflow entries');
  assert.equal(report.funnel.actionsClaimed, 2, 'Two actions claimed');
  assert.equal(report.funnel.workflowActionConversionPercent, 66.7, 'Overall workflow conversion = 2/3 = 66.7%');

  // Abstention confidence (0.25) must be included in average alongside 0.86 => (0.86 + 0.25) / 2 = 0.555 -> 0.55 (IEEE-754 Math.round)
  assert.equal(report.aiQuality.avgConfidenceScore, 0.55, 'Abstention confidence included in AI quality average');
  assert.equal(report.actionsAudit.totalCollectorVerifiedActions, 0, 'Self-claimed actions never counted as collector-verified');

  // Ensure Product Owner Analytics contains zero municipal KPIs or ward metrics
  const serialized = JSON.stringify(report);
  assert.ok(!serialized.includes('wardEquity'), 'Product analytics must not mix municipal ward equity');
  assert.ok(!serialized.includes('dewas-dmc-mp'), 'Product analytics must not mix Dewas municipal IDs');
  assert.ok(!serialized.includes('data:image/'), 'Product analytics must never contain raw images');
});

// ----------------------------------------------------------------------------
// WORKFLOW B: Citizen Anonymous Civic Issue Submission & Protected Tracking
// ----------------------------------------------------------------------------
runTest('Workflow B: Citizen anonymous issue submission (voluntary ward + unassigned) & protected tracking', () => {
  const resW1 = civicIssuesService.submitIssue({
    category: 'MISSED_DOOR_TO_DOOR_COLLECTION',
    title: 'Stage 4A Audit: Missed tipper on Alkapuri Lane 4',
    description: 'Door-to-door wet and dry tipper missed morning collection beat.',
    wasteCategory: 'wet',
    wardNumber: 1,
    locality: 'Alkapuri Lane 4',
    reportingEntityType: 'CITIZEN_HOUSEHOLD',
    isSimulatedDemo: false,
  });

  liveIssueWard1Id = resW1.issueId;
  liveIssueWard1Token = resW1.trackingToken;

  assert.ok(liveIssueWard1Id.startsWith('ISSUE-DMC-'), 'Generated issueId has official DMC prefix');
  assert.ok(liveIssueWard1Token.startsWith('trk-') && liveIssueWard1Token.length >= 36, '128-bit tracking token generated');
  assert.equal(resW1.report.dataClassification, 'CITIZEN_REPORTED', 'Live citizen report classified as CITIZEN_REPORTED');
  assert.equal(resW1.report.isSimulated, false, 'Live citizen report is not simulated');
  assert.equal(resW1.report.wardNumber, 1);
  assert.equal(resW1.report.wardName, 'Alkapuri');
  assert.equal(resW1.report.contactInfo, undefined, 'Anonymous report stores zero mandatory PII');

  const resUnassigned = civicIssuesService.submitIssue({
    category: 'OPEN_WASTE_DUMPING',
    title: 'Stage 4A Audit: Open dumping near highway turn',
    description: 'Mixed plastic and domestic waste piled near service lane.',
    wasteCategory: 'mixed',
    wardNumber: null,
    locality: 'Service Road Bypass',
    reportingEntityType: 'CITIZEN_HOUSEHOLD',
    isSimulatedDemo: false,
  });

  liveIssueUnassignedId = resUnassigned.issueId;
  assert.equal(resUnassigned.report.wardNumber, null, 'Voluntary unassigned ward preserved as null');

  // Protected tracking with valid token
  const tracking = civicIssuesService.getPublicIssueTracking(liveIssueWard1Id, liveIssueWard1Token);
  assert.equal(tracking.issueId, liveIssueWard1Id);
  assert.equal(tracking.currentStatus, 'SUBMITTED');
  assert.equal((tracking as any).internalReviewRemarks, undefined, 'Public tracking excludes internal remarks');
  assert.equal((tracking as any).auditHistory, undefined, 'Public tracking excludes internal audit history');
  assert.equal((tracking as any).contactInfo, undefined, 'Public tracking excludes contact info');
  assert.equal((tracking as any).trackingToken, undefined, 'Public tracking does not echo raw tracking token');

  // Protected tracking with invalid token fails with uniform error
  assert.throws(
    () => civicIssuesService.getPublicIssueTracking(liveIssueWard1Id, 'trk-wrong-token'),
    /Unauthorized: Invalid issue reference or tracking access key/
  );
  assert.throws(
    () => civicIssuesService.getPublicIssueTracking('ISSUE-NONEXISTENT', 'trk-wrong-token'),
    /Unauthorized: Invalid issue reference or tracking access key/
  );
});

// ----------------------------------------------------------------------------
// WORKFLOW C: Municipal Issue Review, Assignment & Lifecycle Enforcement
// ----------------------------------------------------------------------------
runTest('Workflow C: Municipal review, jurisdiction enforcement, assignment, and valid/invalid transitions', () => {
  // Ward Officer Zone 1 (Wards 1-6) sees Ward 1 issue, NOT unassigned issue
  const z1Issues = civicIssuesService.getIssues(WARD_OFFICER_Z1);
  assert.ok(z1Issues.some((i) => i.issueId === liveIssueWard1Id), 'Zone 1 officer sees Ward 1 live issue');
  assert.ok(!z1Issues.some((i) => i.issueId === liveIssueUnassignedId), 'Zone 1 officer cannot see unassigned issue');

  // Municipal Admin sees BOTH Ward 1 and unassigned issue
  const adminIssues = civicIssuesService.getIssues(MUNICIPAL_ADMIN);
  assert.ok(adminIssues.some((i) => i.issueId === liveIssueWard1Id), 'Municipal Admin sees Ward 1 live issue');
  assert.ok(adminIssues.some((i) => i.issueId === liveIssueUnassignedId), 'Municipal Admin sees unassigned issue');

  // Direct invalid transition SUBMITTED -> RESOLVED must be blocked
  assert.throws(
    () => civicIssuesService.transitionStatus(liveIssueWard1Id, 'RESOLVED', 'Skip workflow', MUNICIPAL_ADMIN),
    /Invalid status transition/
  );

  // Out-of-jurisdiction assignment (Ward 1 issue -> Zone 2 officer covering Wards 7-12) must be blocked
  assert.throws(
    () => civicIssuesService.assignIssue(liveIssueWard1Id, WARD_OFFICER_Z2, 'Out of zone attempt', MUNICIPAL_ADMIN),
    /does not have jurisdiction over Ward 1/
  );

  // Valid lifecycle progression: SUBMITTED -> UNDER_REVIEW -> ASSIGNED -> ACTION_INITIATED
  const underReview = civicIssuesService.transitionStatus(
    liveIssueWard1Id,
    'UNDER_REVIEW',
    'Verified report scope for Ward 1.',
    WARD_OFFICER_Z1
  );
  assert.equal(underReview.currentStatus, 'UNDER_REVIEW');

  const assigned = civicIssuesService.assignIssue(
    liveIssueWard1Id,
    SANITARY_INSPECTOR_W1,
    'Inspect Alkapuri Lane 4 morning beat.',
    WARD_OFFICER_Z1
  );
  assert.equal(assigned.currentStatus, 'ASSIGNED');
  assert.equal(assigned.currentAssignment?.assignedToStaffEmail, SANITARY_INSPECTOR_W1);

  const actionInit = civicIssuesService.transitionStatus(
    liveIssueWard1Id,
    'ACTION_INITIATED',
    'Backup tipper deployed to Lane 4.',
    SANITARY_INSPECTOR_W1
  );
  assert.equal(actionInit.currentStatus, 'ACTION_INITIATED');

  // Sanitary Inspector must be blocked from resolving directly
  assert.throws(
    () => civicIssuesService.transitionStatus(liveIssueWard1Id, 'RESOLVED', 'Inspector attempting close', SANITARY_INSPECTOR_W1),
    /Forbidden/
  );

  // Add internal remark and confirm public tracking NEVER exposes it
  civicIssuesService.addInternalRemark(liveIssueWard1Id, 'CONFIDENTIAL: Tipper driver warning logged', MUNICIPAL_ADMIN);
  const publicAfter = civicIssuesService.getPublicIssueTracking(liveIssueWard1Id, liveIssueWard1Token);
  const publicJson = JSON.stringify(publicAfter);
  assert.ok(!publicJson.includes('CONFIDENTIAL'), 'Internal remarks never leak to public tracking');
  assert.ok(!publicJson.includes('si.alkapuri@dmcdewas.in'), 'Staff email never leaks to public tracking');
  assert.equal(publicAfter.currentStatus, 'ACTION_INITIATED');

  // Audit entries recorded for lifecycle steps
  const finalCheck = civicIssuesService.getIssueById(liveIssueWard1Id, MUNICIPAL_ADMIN);
  assert.ok(finalCheck.auditHistory.length >= 4, 'Audit trail captures creation, review, assignment, and action');
});

// ----------------------------------------------------------------------------
// WORKFLOW D: Stage 3D Issue Linked to Stage 3C Field Inspection
// ----------------------------------------------------------------------------
runTest('Workflow D: Issue-to-Inspection linking maintains separate records and verification boundaries', () => {
  const { issue, inspection } = civicIssuesService.createAndLinkInspection(
    liveIssueWard1Id,
    {
      category: 'DOOR_TO_DOOR_COLLECTION',
      observationDetails: 'Stage 4A Audit: Field inspection confirmed missed lane 4 morning beat.',
      wasteCategory: 'wet',
      collectionStatus: 'COLLECTION_MISSED',
      segregationStatus: 'PARTIAL_SEGREGATION',
      severity: 'HIGH',
      inspectorRemarks: 'Backup vehicle arrived at 11:15 AM.',
    },
    SANITARY_INSPECTOR_W1
  );

  createdLinkedInspectionId = inspection.inspectionId;

  // Separate record created with unique ID
  assert.ok(createdLinkedInspectionId.startsWith('insp-dewas-'));
  assert.notEqual(createdLinkedInspectionId, liveIssueWard1Id);

  // Linking must NOT auto-verify the inspection
  assert.equal(inspection.reviewStatus, 'PENDING_REVIEW', 'Newly submitted inspection must start PENDING_REVIEW');

  // Linking must NOT auto-resolve the civic issue
  assert.equal(issue.currentStatus, 'ACTION_INITIATED', 'Linking inspection must not auto-resolve civic issue');
  assert.equal(issue.linkedInspection?.inspectionId, createdLinkedInspectionId);

  // Ward Officer & Sanitary Inspector must be blocked from APPROVE_VERIFY
  assert.throws(
    () => wardOperations.reviewInspection(createdLinkedInspectionId, 'APPROVE_VERIFY', 'Officer attempt', WARD_OFFICER_Z1),
    /Forbidden/
  );
  assert.throws(
    () => wardOperations.reviewInspection(createdLinkedInspectionId, 'APPROVE_VERIFY', 'Inspector attempt', SANITARY_INSPECTOR_W1),
    /Forbidden/
  );

  // Municipal Admin CAN verify the inspection
  const verifiedInsp = wardOperations.reviewInspection(
    createdLinkedInspectionId,
    'APPROVE_VERIFY',
    'Verified against GPS tipper log.',
    MUNICIPAL_ADMIN
  );
  assert.equal(verifiedInsp.reviewStatus, 'VERIFIED');
  assert.equal(verifiedInsp.dataClassification, 'VERIFIED_OFFICIAL');

  // Stage 4B Remediation Verification:
  // 1) Live citizen issue -> linked inspection is non-simulated (isSimulated: false) and promotes cleanly to VERIFIED_OFFICIAL.
  assert.equal(
    verifiedInsp.isSimulated,
    false,
    'Stage 4B remediated: inspection created from live citizen issue must have isSimulated=false'
  );
  // 2) Linked inspection status on Stage 3D issue dynamically reflects live Stage 3C reviewStatus without auto-resolving parent issue.
  const issueAfterVerify = civicIssuesService.getIssueById(liveIssueWard1Id, MUNICIPAL_ADMIN);
  assert.equal(
    issueAfterVerify.linkedInspection?.reviewStatus,
    'VERIFIED',
    'Stage 4B remediated: Stage 3D linkedInspection.reviewStatus dynamically reflects Stage 3C VERIFIED status'
  );
  assert.equal(
    issueAfterVerify.currentStatus,
    'ACTION_INITIATED',
    'Verifying linked inspection must never auto-resolve the parent civic issue'
  );
});

// ----------------------------------------------------------------------------
// WORKFLOW E: Stage 3E Municipal Intelligence Aggregation & Reconciliation
// ----------------------------------------------------------------------------
runTest('Workflow E: Stage 3E Intelligence reconciles with Stages 3A-3D and enforces role/mode boundaries', () => {
  // 1. LIVE_NON_SIMULATED mode for Municipal Admin
  const liveBundle = municipalIntelligenceService.getMunicipalIntelligence(
    MUNICIPAL_ADMIN,
    { mode: 'LIVE_NON_SIMULATED' },
    []
  );

  assert.equal(liveBundle.dataMode, 'LIVE_NON_SIMULATED');
  assert.equal(liveBundle.overview.accessibleWardsCount, 45, 'Municipal Admin covers all 45 wards');
  assert.equal(liveBundle.wardEquity.wards.length, 45, 'Ward equity table has all 45 wards');
  assert.equal(liveBundle.issuesAndHotspots.totalIssues, 2, 'Live mode contains exactly the 2 citizen-reported issues created in Workflow B');
  assert.equal(liveBundle.issuesAndHotspots.citizenReportedCount, 2);
  assert.equal(liveBundle.issuesAndHotspots.simulatedCount, 0, 'Zero simulated issues in LIVE_NON_SIMULATED mode');
  assert.equal(liveBundle.wardEquity.unassignedWardIssuesCount, 1, '1 unassigned-ward live issue');

  // Reconcile Stage 3A datasets (3 non-simulated seed datasets)
  const expectedNonSimDatasets = municipalDataRegistry
    .getAllDatasets()
    .filter((d) => d.dataClassification !== 'SIMULATED');
  assert.equal(liveBundle.dataQuality.datasets.length, expectedNonSimDatasets.length, 'Stage 3E reconciles exact dataset count with Stage 3A');

  // 2. SIMULATED_SANDBOX mode for Municipal Admin
  const simBundle = municipalIntelligenceService.getMunicipalIntelligence(
    MUNICIPAL_ADMIN,
    { mode: 'SIMULATED_SANDBOX' },
    []
  );

  const rawSimIssues = civicIssuesService
    .getIssues(MUNICIPAL_ADMIN)
    .filter((i) => i.isSimulated || i.dataClassification === 'SIMULATED');
  const rawSimInspections = wardOperations
    .getInspections(MUNICIPAL_ADMIN)
    .filter((i) => i.isSimulated || i.dataClassification === 'SIMULATED');

  assert.equal(simBundle.issuesAndHotspots.totalIssues, rawSimIssues.length, 'Sandbox issue count reconciles with Stage 3D simulated issues');
  assert.equal(simBundle.issuesAndHotspots.citizenReportedCount, 0, 'Live citizen reports never leak into SIMULATED_SANDBOX');
  assert.equal(simBundle.fieldOperations.totalInspections, rawSimInspections.length, 'Sandbox inspection count reconciles with Stage 3C');

  // Every recommendation must have mandatory advisory notice & real supporting record IDs (Stage 3A/3B/3C/3D)
  const allKnownIds = new Set<string>([
    ...municipalDataRegistry.getAllDatasets().map((d) => d.datasetId),
    ...municipalAdministration.getAllWards().map((w) => `WARD-${w.wardNumber}`),
    ...civicIssuesService.getIssues(MUNICIPAL_ADMIN).map((i) => i.issueId),
    ...wardOperations.getInspections(MUNICIPAL_ADMIN).map((i) => i.inspectionId),
  ]);
  for (const rec of simBundle.decisionSupport.recommendations) {
    assert.equal(rec.advisoryNotice, 'Suggested action for municipal review — not an official instruction.');
    assert.ok(rec.supportingRecordIds.length > 0, `Recommendation ${rec.recommendationId} has supporting record IDs`);
    for (const refId of rec.supportingRecordIds) {
      assert.ok(allKnownIds.has(refId), `Recommendation ref '${refId}' must correspond to a real Stage 3A/3B/3C/3D record`);
    }
  }

  // 3. Ward Officer Zone 1 sees only 6 wards and is blocked from Ward 7 or UNASSIGNED
  const z1Bundle = municipalIntelligenceService.getMunicipalIntelligence(
    WARD_OFFICER_Z1,
    { mode: 'SIMULATED_SANDBOX' },
    []
  );
  assert.equal(z1Bundle.overview.accessibleWardsCount, 6);
  assert.deepEqual(
    z1Bundle.wardEquity.wards.map((w) => w.wardNumber),
    [1, 2, 3, 4, 5, 6]
  );
  assert.throws(
    () => municipalIntelligenceService.getMunicipalIntelligence(WARD_OFFICER_Z1, { wardNumber: 7 }),
    /Unauthorized/
  );
  assert.throws(
    () => municipalIntelligenceService.getMunicipalIntelligence(WARD_OFFICER_Z1, { wardNumber: 'UNASSIGNED' }),
    /Unauthorized/
  );
});

// ----------------------------------------------------------------------------
// WORKFLOW F: Public Waste Transparency Dashboard Privacy & Thresholds
// ----------------------------------------------------------------------------
runTest('Workflow F: Public Transparency enforces >=10 contributor privacy threshold and excludes all private fields', () => {
  // Under-threshold (5 contributors in Ward 1) must be suppressed
  const underThresholdActivity: ConsentedHouseholdActivityRecord[] = Array.from({ length: 5 }, (_, idx) => ({
    recordId: `hh-under-${idx}`,
    anonymousContributorKey: `hash-under-${idx}`,
    timestamp: '2026-10-15T09:00:00.000Z',
    voluntaryWardNumber: 1,
    wasteCategory: 'wet',
    activityType: 'HOUSEHOLD_SORTING_ACTION',
    consentedForMunicipalAggregation: true,
    sourceClassification: 'CITIZEN_REPORTED',
  }));

  const pubUnder = municipalIntelligenceService.getPublicTransparencyDashboard(
    'LIVE_NON_SIMULATED',
    underThresholdActivity
  );
  assert.equal(pubUnder.aggregatedIssues.totalReported, 2, 'Public live view shows aggregated count of 2 live issues');
  assert.equal(pubUnder.aggregatedIssues.simulatedCount, 0, 'Public live view never mixes simulated records');
  assert.equal(pubUnder.wardProgressPrivacyThreshold, 10);
  assert.equal(pubUnder.wardProgressEligibleWards.length, 0, 'Public transparency suppresses ward below 10 contributors');
  assert.equal(pubUnder.suppressedWardsCount, 1, '1 ward suppressed due to <10 contributors');

  // Also verify internal ward equity suppresses under-threshold household contributors
  const intelUnder = municipalIntelligenceService.getMunicipalIntelligence(
    MUNICIPAL_ADMIN,
    { mode: 'LIVE_NON_SIMULATED' },
    underThresholdActivity
  );
  const ward1Under = intelUnder.wardEquity.wards.find((w) => w.wardNumber === 1)!;
  assert.equal(ward1Under.householdParticipationAvailable, false);
  assert.equal(ward1Under.householdSortingActionsCount, null, 'Ward household actions suppressed below threshold 10');

  // At-threshold (10 unique contributors in Ward 1) is permitted
  const atThresholdActivity: ConsentedHouseholdActivityRecord[] = Array.from({ length: 10 }, (_, idx) => ({
    recordId: `hh-ok-${idx}`,
    anonymousContributorKey: `hash-ok-${idx}`,
    timestamp: '2026-10-15T09:00:00.000Z',
    voluntaryWardNumber: 1,
    wasteCategory: idx % 2 === 0 ? 'wet' : 'dry',
    activityType: 'HOUSEHOLD_SORTING_ACTION',
    consentedForMunicipalAggregation: true,
    sourceClassification: 'CITIZEN_REPORTED',
  }));

  const pubAt = municipalIntelligenceService.getPublicTransparencyDashboard('LIVE_NON_SIMULATED', atThresholdActivity);
  assert.equal(pubAt.wardProgressEligibleWards.length, 1, 'Ward 1 published once >=10 contributors reached');
  assert.equal(pubAt.wardProgressEligibleWards[0].wardNumber, 1);

  const intelAt = municipalIntelligenceService.getMunicipalIntelligence(
    MUNICIPAL_ADMIN,
    { mode: 'LIVE_NON_SIMULATED' },
    atThresholdActivity
  );
  const ward1At = intelAt.wardEquity.wards.find((w) => w.wardNumber === 1)!;
  assert.equal(ward1At.householdParticipationAvailable, true);
  assert.equal(ward1At.householdSortingActionsCount, 10);

  // Public transparency output must never contain private tokens, staff emails, internal remarks, or raw photos
  const pubSim = municipalIntelligenceService.getPublicTransparencyDashboard('SIMULATED_SANDBOX', []);
  const pubAllJson = JSON.stringify({ pubUnder, pubAt, pubSim });
  assert.ok(!pubAllJson.includes(liveIssueWard1Token), 'No tracking tokens in public transparency');
  assert.ok(!pubAllJson.includes('trkW1-789a2b'), 'No seed tracking tokens in public transparency');
  assert.ok(!pubAllJson.includes('CONFIDENTIAL'), 'No internal remarks in public transparency');
  assert.ok(!pubAllJson.includes('@dmcdewas.in'), 'No municipal staff emails in public transparency');
  assert.ok(!pubAllJson.includes('ramyasusmitha.259@gmail.com'), 'No platform owner email in public transparency');
  assert.ok(!pubAllJson.includes('data:image/'), 'No raw evidence photos in public transparency');
});

// ----------------------------------------------------------------------------
// CROSS-MODULE DATA CONSISTENCY CHECKS
// ----------------------------------------------------------------------------
runTest('Cross-Module Data Consistency: 45 wards, provisional flags, historical dates, and ID linkages', () => {
  const stage3BWards = municipalAdministration.getAllWards();
  const stage3EBundle = municipalIntelligenceService.getMunicipalIntelligence(OWNER, { mode: 'SIMULATED_SANDBOX' }, []);

  assert.equal(DEWAS_45_WARDS.length, 45);
  assert.equal(stage3BWards.length, 45);
  assert.equal(stage3EBundle.wardEquity.wards.length, 45);

  for (let i = 0; i < 45; i++) {
    const num = i + 1;
    const s3a = DEWAS_45_WARDS[i];
    const s3b = stage3BWards.find((w) => w.wardNumber === num)!;
    const s3e = stage3EBundle.wardEquity.wards.find((w) => w.wardNumber === num)!;

    assert.equal(s3a.ward_number, num);
    assert.equal(s3b.officialWardName, s3a.ward_name, `Ward ${num} name matches Stage 3A -> Stage 3B`);
    assert.equal(s3e.officialWardName, s3b.officialWardName, `Ward ${num} name matches Stage 3B -> Stage 3E`);
    assert.equal(s3b.zoneNumber, s3a.zone_number, `Ward ${num} zone matches Stage 3A -> Stage 3B`);
    assert.equal(s3e.zoneNumber, s3b.zoneNumber, `Ward ${num} zone matches Stage 3B -> Stage 3E`);
    assert.equal(s3b.verificationStatus, 'PROVISIONAL', `Ward ${num} remains PROVISIONAL in Stage 3B`);
    assert.equal(s3e.isProvisionalMapping, true, `Ward ${num} provisional flag preserved in Stage 3E`);
  }

  // Stage 4B Remediation Verification: Provisional wards carry administrativeIdentifier = null
  // and reference ONLY registered staff user IDs (zero dangling officer/inspector IDs).
  const ward1 = stage3BWards.find((w) => w.wardNumber === 1)!;
  assert.equal(ward1.administrativeIdentifier, null, 'Provisional ward must keep administrativeIdentifier null until verified');
  const existingUserIds = new Set(municipalAdministration.getAllStaffUsers().map((u) => u.userId));
  for (const w of stage3BWards) {
    assert.equal(
      w.assignedOfficerIds.every((id) => existingUserIds.has(id)),
      true,
      `Ward ${w.wardNumber} assignedOfficerIds must only contain registered staff IDs`
    );
    assert.equal(
      w.assignedSanitaryInspectorIds.every((id) => existingUserIds.has(id)),
      true,
      `Ward ${w.wardNumber} assignedSanitaryInspectorIds must only contain registered staff IDs`
    );
  }

  // Historical DEP 2021 dataset integrity
  const dep = municipalDataRegistry.getDatasetById('dewas-dep-2021-mppcb-historical')!;
  assert.equal(dep.dataClassification, 'HISTORICAL_OFFICIAL');
  assert.equal(dep.reportingPeriodStart, '2021-01-01');
  assert.equal(dep.reportingPeriodEnd, '2021-12-31');
  const depSummary = stage3EBundle.dataQuality.datasets.find((d) => d.datasetId === 'dewas-dep-2021-mppcb-historical')!;
  assert.equal(depSummary.dataClassification, 'HISTORICAL_OFFICIAL');
  assert.equal(depSummary.isHistorical, true);
  assert.ok(depSummary.referencePeriod.includes('2021-01-01') && depSummary.referencePeriod.includes('2021-12-31'));
});

// ----------------------------------------------------------------------------
// ALL 5 ROLES SECURITY & PERMISSION MATRIX VALIDATION
// ----------------------------------------------------------------------------
runTest('All 5 Roles Validation: PLATFORM_OWNER, MUNICIPAL_ADMIN, WARD_OFFICER, SANITARY_INSPECTOR, CITIZEN', () => {
  assert.equal(municipalAdministration.getUserRoleByEmail(OWNER), 'PLATFORM_OWNER');
  assert.equal(municipalAdministration.getUserRoleByEmail(MUNICIPAL_ADMIN), 'MUNICIPAL_ADMIN');
  assert.equal(municipalAdministration.getUserRoleByEmail(WARD_OFFICER_Z1), 'WARD_OFFICER');
  assert.equal(municipalAdministration.getUserRoleByEmail(SANITARY_INSPECTOR_W1), 'SANITARY_INSPECTOR');
  assert.equal(municipalAdministration.getUserRoleByEmail(CITIZEN), 'CITIZEN');

  // CITIZEN blocked across all internal municipal modules
  assert.throws(() => wardOperations.getInspections(CITIZEN), /Unauthorized/);
  assert.throws(() => civicIssuesService.getIssues(CITIZEN), /Unauthorized/);
  assert.throws(() => municipalIntelligenceService.getMunicipalIntelligence(CITIZEN), /Forbidden/);
  assert.equal(municipalDataRegistry.isAuthorized(CITIZEN), false);

  // SANITARY_INSPECTOR scoped to Ward 1 only
  const siInspections = wardOperations.getInspections(SANITARY_INSPECTOR_W1);
  assert.ok(siInspections.every((i) => i.wardNumber === 1), 'Sanitary Inspector sees only Ward 1 inspections');
  const siIssues = civicIssuesService.getIssues(SANITARY_INSPECTOR_W1);
  assert.ok(siIssues.every((i) => i.wardNumber === 1), 'Sanitary Inspector sees only Ward 1 issues');
  const siIntel = municipalIntelligenceService.getMunicipalIntelligence(SANITARY_INSPECTOR_W1, { mode: 'SIMULATED_SANDBOX' });
  assert.equal(siIntel.overview.accessibleWardsCount, 1);

  // Stage 4B Remediation Verification: MunicipalDataRegistry.isAuthorized uses ROLE_PERMISSIONS (MUNICIPAL_DATASETS_MANAGE)
  assert.equal(
    municipalDataRegistry.isAuthorized(MUNICIPAL_ADMIN),
    true,
    'Stage 4B remediated: MUNICIPAL_ADMIN is authorized via MUNICIPAL_DATASETS_MANAGE permission'
  );
  assert.equal(municipalDataRegistry.isAuthorized(WARD_OFFICER_Z1), false, 'WARD_OFFICER cannot manage datasets');
  assert.equal(municipalDataRegistry.isAuthorized(AUTHORIZED_MUNICIPAL_ADMIN_EMAIL), true);
});

// Clean up after audit tests so baseline demonstration data is untouched
resetAllSeeds();

console.log(`\n=== STAGE 4A AUDIT SUITE SUMMARY: ${passed} Passed, ${failed} Failed ===\n`);
if (failed > 0) {
  process.exit(1);
}
