/**
 * SortWise Civic — Master Implementation Verification Suite (All 17 Required Scenarios).
 *
 * Verifies:
 *  1. Existing citizen waste classification & SWM 2026 Rules Engine guidance works.
 *  2. Multilingual segregation guidance works (EN / HI / TE).
 *  3. Citizens can submit anonymously and track civic issues via private tracking key.
 *  4. Sanitation workers can submit daily collection logs & field observations.
 *  5. Observations link to the correct municipality and ward with explicit provenance.
 *  6. One official can manage multiple wards.
 *  7. Multiple officials can be assigned to one ward.
 *  8. Observations route to a designated ward-level official when present.
 *  9. Observations automatically escalate to Zonal Supervisor or Sanitation Head / Municipal Admin when no ward officer exists.
 * 10. Supervisors can verify or reject worker observations with mandatory reasons (and simulated data never promotes to VERIFIED_OFFICIAL).
 * 11. Corrective actions can be assigned with deadlines, updated by workers with evidence, and verified/closed by supervisors.
 * 12. Ward-level dashboard displays accurately scoped metrics with documented metric definitions.
 * 13. Municipal overview dashboard consolidates all authorised wards and generates monthly/quarterly reports.
 * 14. Multi-municipality isolation prevents cross-municipality data leaks.
 * 15. Role-based access restrictions are enforced on backend services AND live HTTP endpoints (401/403).
 * 16. Public transparency dashboard exposes zero personal citizen data, private photos, internal remarks, or staff emails.
 * 17. Historical records remain accessible after staff reassignment (prior assignments preserved as TRANSFERRED).
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { rulesEngine } from '../src/core/services/RulesEngine';
import { INDIA_V1_STREAMS } from '../src/ui/tokens/streams';
import { registerMunicipalPersistenceAdapter } from '../src/core/services/MunicipalPersistenceAdapter';
import { MunicipalDiskStore } from '../src/server/MunicipalDiskStore';
import { municipalAdministration } from '../src/core/services/MunicipalAdministrationService';
import { civicWorkflowService } from '../src/core/services/CivicWorkflowService';
import { civicIssuesService } from '../src/modules/municipal/issues/CivicIssuesService';
import { municipalIntelligenceService } from '../src/modules/municipal/intelligence/MunicipalIntelligenceService';
import { AUTHORIZED_PLATFORM_OWNER_EMAIL } from '../src/core/config/platformOwner';
import { getAllowedWorkspacesForRole } from '../src/core/types/municipal';

const SUPER_ADMIN = AUTHORIZED_PLATFORM_OWNER_EMAIL;
const MUNICIPAL_ADMIN = 'nodal.swm@dmcdewas.in';
const SANITATION_HEAD = 'health.officer@dmcdewas.in';
const WARD_OFFICER_Z1 = 'officer.zone1@dmcdewas.in';
const WORKER_W1 = 'worker.w1@dmcdewas.in';
const CITIZEN_EMAIL = 'citizen.mastertest@example.com';

const SERVER_BASE_URL = process.env.TEST_SERVER_URL || 'http://localhost:3000';

let passed = 0;
let failed = 0;

async function runTest(name: string, fn: () => void | Promise<void>) {
  try {
    await fn();
    console.log(`✅ PASS: ${name}`);
    passed++;
  } catch (err: any) {
    console.error(`❌ FAIL: ${name}\n   ${err?.message || err}`);
    failed++;
  }
}

async function main() {
  console.log('\n=== SORTWISE CIVIC — MASTER IMPLEMENTATION VERIFICATION (17 SCENARIOS) ===\n');

  // Isolate service-level disk persistence inside a temporary directory
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sortwise-civic-master-'));
  const tempStoreFile = path.join(tempDir, 'municipal_pilot_store.json');
  registerMunicipalPersistenceAdapter(new MunicipalDiskStore(tempStoreFile));

  const resetAll = () => {
    if (fs.existsSync(tempStoreFile)) fs.unlinkSync(tempStoreFile);
    municipalAdministration.reloadFromPersistence();
    civicIssuesService.reloadFromPersistence();
    civicWorkflowService.reloadFromPersistence();
  };

  resetAll();

  // --------------------------------------------------------------------------
  // SCENARIO 1: Existing citizen waste classification & SWM 2026 Rules Engine
  // --------------------------------------------------------------------------
  await runTest('1. Citizen AI Waste Classification & SWM 2026 Rules Engine works', async () => {
    const wetResult = await rulesEngine.evaluateRecognition({
      detectedItem: 'Vegetable peels',
      material: 'organic_food',
      condition: 'wet',
      candidateStreams: ['wet'],
      modelReportedConfidence: 0.94,
      confidenceLevel: 'HIGH',
      calibrationMethod: 'model_self_reported',
      needsClarification: false,
      isSpecialCareHazardCandidate: false,
    });
    assert.equal(wetResult.status, 'RESOLVED');
    assert.equal(wetResult.assignedStream, 'wet');
    assert.equal(wetResult.availabilityStatus, 'RULE_SUPPORTED');

    const hazardResult = await rulesEngine.evaluateRecognition({
      detectedItem: 'AA Alkaline Battery',
      material: 'battery',
      condition: 'intact',
      candidateStreams: ['special_care'],
      modelReportedConfidence: 0.91,
      confidenceLevel: 'HIGH',
      calibrationMethod: 'model_self_reported',
      needsClarification: false,
      isSpecialCareHazardCandidate: true,
    });
    assert.equal(hazardResult.status, 'RESOLVED');
    assert.equal(hazardResult.assignedStream, 'special_care');
  });

  // --------------------------------------------------------------------------
  // SCENARIO 2: Multilingual segregation guidance works (EN, HI, TE)
  // --------------------------------------------------------------------------
  await runTest('2. Multilingual segregation guidance supports EN, HI, and TE', () => {
    const streams = Object.values(INDIA_V1_STREAMS);
    assert.equal(streams.length, 4, 'All four SWM 2026 national waste streams must exist');
    for (const s of streams) {
      assert.ok(s.translations.en.title.length > 0, `Missing EN title for ${s.id}`);
      assert.ok(s.translations.hi.title.length > 0, `Missing HI title for ${s.id}`);
      assert.ok(s.translations.te.title.length > 0, `Missing TE title for ${s.id}`);
      assert.ok(
        s.translations.en.instruction && s.translations.hi.instruction && s.translations.te.instruction,
        `Missing multilingual instruction for ${s.id}`
      );
    }
  });

  // --------------------------------------------------------------------------
  // SCENARIO 3: Citizen anonymous issue submission & private token tracking
  // --------------------------------------------------------------------------
  await runTest('3. Citizens can submit anonymously and track issues via private token', () => {
    const created = civicIssuesService.submitIssue({
      category: 'MIXED_WASTE_COLLECTION',
      title: 'Mixed waste accumulation near Alkapuri Park Gate',
      wasteCategory: 'mixed',
      wardNumber: 1,
      locality: 'Near Alkapuri Community Park Gate (public landmark)',
      description: 'Door-to-door tipper missed morning shift and mixed waste accumulated at lane corner.',
      reportingEntityType: 'CITIZEN_HOUSEHOLD',
    });
    assert.ok(created.issueId && created.issueId.length >= 6);
    assert.ok(created.trackingToken && created.trackingToken.length >= 8);
    assert.equal(created.report.contactInfo?.email, undefined);
    assert.equal(created.report.contactInfo?.phone, undefined);

    // Track with valid token succeeds
    const tracked = civicIssuesService.getPublicIssueTracking(created.issueId, created.trackingToken);
    assert.equal(tracked.issueId, created.issueId);
    assert.equal(tracked.wardNumber, 1);
    assert.equal((tracked as any).internalRemarks, undefined, 'Internal remarks must never leak to public tracker');

    // Track with wrong token fails
    assert.throws(
      () => civicIssuesService.getPublicIssueTracking(created.issueId, 'WRONG-TOKEN-999'),
      /tracking access key/i
    );
  });

  // --------------------------------------------------------------------------
  // SCENARIO 4 & 5: Sanitation worker collection logs + observations with provenance
  // --------------------------------------------------------------------------
  let liveWorkerObsId = '';
  await runTest('4 & 5. Sanitation workers submit daily collection logs & observations linked to municipality/ward with provenance', () => {
    const log = civicWorkflowService.logCollectionActivity(
      {
        municipalityId: 'dewas-dmc-mp',
        wardNumber: 1,
        collectionAreaId: 'area-dewas-w1-a',
        outcome: 'SEGREGATED_COLLECTED',
        wasteCategory: 'wet',
        collectionPointsCovered: 62,
        segregatedPointsCount: 54,
        nonSegregatedPointsCount: 8,
        collectionPointRef: 'Alkapuri Sector A Main Road',
        remarks: 'Morning collection completed on schedule; 8 households given segregation reminder.',
      },
      WORKER_W1
    );
    assert.equal(log.municipalityId, 'dewas-dmc-mp');
    assert.equal(log.wardNumber, 1);
    assert.equal(log.provenanceSource, 'SANITATION_WORKER_OBSERVATION');
    assert.equal(log.isSimulated, false);

    const obs = civicWorkflowService.submitWorkerObservation(
      {
        municipalityId: 'dewas-dmc-mp',
        wardNumber: 1,
        collectionAreaId: 'area-dewas-w1-a',
        observationType: 'RECURRING_SEGREGATION_PROBLEM',
        wasteCategory: 'mixed',
        severity: 'HIGH',
        locationRef: 'Alkapuri Sector A Commercial Row',
        remarks: 'Repeated mixing of kitchen wet scraps with dry packaging observed over 3 consecutive shifts.',
      },
      WORKER_W1
    );
    liveWorkerObsId = obs.observationId;
    assert.equal(obs.municipalityId, 'dewas-dmc-mp');
    assert.equal(obs.wardNumber, 1);
    assert.equal(obs.provenanceSource, 'SANITATION_WORKER_OBSERVATION');
    assert.equal(obs.verificationStatus, 'PENDING_VERIFICATION');

    // Worker assigned only to Ward 1 cannot submit observation for unassigned Ward 15
    assert.throws(
      () =>
        civicWorkflowService.submitWorkerObservation(
          {
            municipalityId: 'dewas-dmc-mp',
            wardNumber: 15,
            observationType: 'ILLEGAL_DUMPING',
            wasteCategory: 'mixed',
            severity: 'MEDIUM',
            locationRef: 'Ward 15 Junction',
            remarks: 'Should be blocked due to ward scope.',
          },
          WORKER_W1
        ),
      /Forbidden|unassigned/i
    );
  });

  // --------------------------------------------------------------------------
  // SCENARIO 6 & 7: Flexible staffing (1 official -> multiple wards; multiple officials -> 1 ward)
  // --------------------------------------------------------------------------
  await runTest('6 & 7. One official manages multiple wards AND multiple officials can be assigned to one ward', () => {
    const officerZ1 = municipalAdministration.getUserByEmail(WARD_OFFICER_Z1);
    assert.ok(officerZ1 && officerZ1.assignedWardNumbers.length >= 5, 'Zone 1 official manages multiple wards');
    assert.equal(municipalAdministration.canUserAccessWardNumber(WARD_OFFICER_Z1, 1, 'dewas-dmc-mp'), true);
    assert.equal(municipalAdministration.canUserAccessWardNumber(WARD_OFFICER_Z1, 5, 'dewas-dmc-mp'), true);

    const ward1 = municipalAdministration.getWardByNumber(1, 'dewas-dmc-mp');
    assert.ok(ward1, 'Ward 1 must exist');
    const assignedCount = new Set([
      ...ward1.assignedOfficerIds,
      ...ward1.assignedSanitaryInspectorIds,
      ...(ward1.assignedOfficialIds || []),
    ]).size;
    assert.ok(assignedCount >= 2, `Expected multiple officials on Ward 1, found ${assignedCount}`);
  });

  // --------------------------------------------------------------------------
  // SCENARIO 8 & 9: Automatic ward routing & fallback escalation when no ward officer exists
  // --------------------------------------------------------------------------
  await runTest('8 & 9. Ward 1 routes to ward-level official; unstaffed Ward 15 escalates automatically to Sanitation Head / Zonal Supervisor', () => {
    const ward1Path = municipalAdministration.resolveWardEscalationPath(1, 'dewas-dmc-mp');
    assert.equal(ward1Path.routingMode, 'WARD_OFFICIAL');
    assert.ok(ward1Path.primaryResponsible && ward1Path.escalationChain.length >= 2);

    const ward15Initial = municipalAdministration.resolveWardEscalationPath(15, 'dewas-dmc-mp');
    assert.equal(ward15Initial.routingMode, 'MUNICIPAL_ESCALATION');
    assert.equal(
      ward15Initial.primaryResponsible?.email,
      SANITATION_HEAD,
      'Unassigned ward must automatically escalate to Sanitation Head'
    );

    const zonalSup = municipalAdministration.registerStaffUser(
      {
        municipalityId: 'dewas-dmc-mp',
        displayName: 'Zone 3 Zonal Supervisor (Demo)',
        email: 'zonal.zone3@dmcdewas.in',
        role: 'ZONAL_SUPERVISOR',
        designationTitle: 'Zonal Sanitation Supervisor',
        assignedWardNumbers: [],
        assignedZoneNumbers: [3],
      },
      MUNICIPAL_ADMIN,
      'Assign Zone 3 supervisory coverage'
    );
    assert.ok(zonalSup.userId);

    const ward15WithZonal = municipalAdministration.resolveWardEscalationPath(15, 'dewas-dmc-mp');
    assert.equal(ward15WithZonal.routingMode, 'ZONAL_ESCALATION');
    assert.equal(ward15WithZonal.primaryResponsible?.email, 'zonal.zone3@dmcdewas.in');
  });

  // --------------------------------------------------------------------------
  // SCENARIO 10: Verification workflow with mandatory reasons + simulated data isolation
  // --------------------------------------------------------------------------
  await runTest('10. Supervisors verify/reject observations with recorded reasons; simulated records never promote to VERIFIED_OFFICIAL', () => {
    assert.throws(
      () => civicWorkflowService.verifyWorkerObservation(liveWorkerObsId, 'VERIFIED', '   ', WARD_OFFICER_Z1),
      /reason is mandatory/i
    );

    const verified = civicWorkflowService.verifyWorkerObservation(
      liveWorkerObsId,
      'VERIFIED',
      'Spot-checked Commercial Row with Daroga; repeated mixing confirmed.',
      WARD_OFFICER_Z1
    );
    assert.equal(verified.verificationStatus, 'VERIFIED');
    assert.equal(verified.dataClassification, 'VERIFIED_OFFICIAL');
    assert.equal(verified.provenanceSource, 'OFFICIALLY_VERIFIED_FINDING');
    assert.equal(verified.verification?.verifiedByEmail, WARD_OFFICER_Z1);

    const simObs = civicWorkflowService.submitWorkerObservation(
      {
        municipalityId: 'dewas-dmc-mp',
        wardNumber: 1,
        observationType: 'OVERFLOWING_COMMUNITY_BIN',
        wasteCategory: 'dry',
        severity: 'LOW',
        locationRef: 'Demo Point X',
        remarks: 'Simulated demo test observation.',
        isSimulated: true,
      },
      WORKER_W1
    );
    const verifiedSim = civicWorkflowService.verifyWorkerObservation(
      simObs.observationId,
      'VERIFIED',
      'Verified simulated demo entry.',
      WARD_OFFICER_Z1
    );
    assert.equal(verifiedSim.verificationStatus, 'VERIFIED');
    assert.equal(
      verifiedSim.dataClassification,
      'SIMULATED',
      'Simulated observations must NEVER be promoted to VERIFIED_OFFICIAL'
    );
  });

  // --------------------------------------------------------------------------
  // SCENARIO 11: Corrective action full lifecycle
  // --------------------------------------------------------------------------
  await runTest('11. Corrective action lifecycle: assign -> worker executes with evidence -> supervisor verifies & closes', () => {
    const worker1 = municipalAdministration.getUserByEmail(WORKER_W1)!;
    const action = civicWorkflowService.createCorrectiveAction(
      {
        municipalityId: 'dewas-dmc-mp',
        wardNumber: 1,
        sourceType: 'SANITATION_WORKER_OBSERVATION',
        sourceRecordId: liveWorkerObsId,
        title: 'Conduct door-to-door segregation drive on Alkapuri Commercial Row',
        instructions: 'Clear mixed pile, brief shopkeepers on wet/dry bins, upload post-clearance photo.',
        wasteCategory: 'mixed',
        priority: 'HIGH',
        assignedToUserId: worker1.userId,
        deadlineDate: '2026-12-15',
        beforeConditionSummary: 'Mixed organic and packaging waste dumped outside commercial row.',
      },
      WARD_OFFICER_Z1
    );
    assert.equal(action.status, 'ASSIGNED');
    assert.equal(action.provenanceSource, 'CORRECTIVE_ACTION_RECORD');

    assert.throws(
      () =>
        civicWorkflowService.updateCorrectiveAction(
          action.actionId,
          { status: 'VERIFIED_CLOSED', completionRemarks: 'Self-closing should fail' },
          WORKER_W1
        ),
      /Only supervisory officials can verify and close/i
    );

    const completed = civicWorkflowService.updateCorrectiveAction(
      action.actionId,
      {
        status: 'COMPLETED',
        completionRemarks: 'Mixed pile cleared and 12 shopkeepers briefed.',
        afterConditionSummary: 'Point clean; separate green and blue bins deployed.',
      },
      WORKER_W1
    );
    assert.equal(completed.status, 'COMPLETED');
    assert.ok(completed.completedAt);

    const closed = civicWorkflowService.updateCorrectiveAction(
      action.actionId,
      {
        status: 'VERIFIED_CLOSED',
        completionRemarks: 'Field re-inspection passed.',
      },
      WARD_OFFICER_Z1
    );
    assert.equal(closed.status, 'VERIFIED_CLOSED');
    assert.equal(closed.verifiedByEmail, WARD_OFFICER_Z1);
    assert.ok(closed.history.length >= 3);
  });

  // --------------------------------------------------------------------------
  // SCENARIO 12: Ward-level dashboard scoped aggregation & metric definitions
  // --------------------------------------------------------------------------
  await runTest('12. Ward monitoring dashboard aggregates scoped wards accurately with documented metric definitions', () => {
    const wardDash = civicWorkflowService.getWardMonitoringDashboard(WARD_OFFICER_Z1, {
      wardNumber: 1,
    });
    assert.equal(wardDash.municipalityId, 'dewas-dmc-mp');
    assert.deepEqual(wardDash.scopedWardNumbers, [1]);
    assert.ok(wardDash.kpis.totalWorkerObservations >= 1);
    assert.ok(wardDash.kpis.verifiedWorkerObservations >= 1);
    assert.ok(wardDash.metricDefinitions.length >= 4, 'Documented metric definitions must be included');
    assert.ok(wardDash.demoDataNotice.toLowerCase().includes('demo'));

    // Ward Officer Z1 (Wards 1..5) must NOT be able to query Ward 20
    assert.throws(
      () => civicWorkflowService.getWardMonitoringDashboard(WARD_OFFICER_Z1, { wardNumber: 20 }),
      /Forbidden|jurisdiction/i
    );
  });

  // --------------------------------------------------------------------------
  // SCENARIO 13: Municipal overview dashboard + monthly/quarterly report generation
  // --------------------------------------------------------------------------
  await runTest('13. Municipal overview consolidates authorised wards & generates periodic reports', () => {
    const overview = civicWorkflowService.getMunicipalOverviewDashboard(MUNICIPAL_ADMIN, {
      municipalityId: 'dewas-dmc-mp',
    });
    assert.equal(overview.municipalityId, 'dewas-dmc-mp');
    assert.equal(overview.totalWards, 45);
    assert.equal(overview.wardBreakdown.length, 45);
    assert.ok(overview.metricDefinitions.length >= 4);

    const monthlyReport = civicWorkflowService.generatePeriodicReport(MUNICIPAL_ADMIN, {
      municipalityId: 'dewas-dmc-mp',
      cadence: 'MONTHLY',
      periodStart: '2026-11-01',
      periodEnd: '2026-11-30',
    });
    assert.equal(monthlyReport.cadence, 'MONTHLY');
    assert.equal(monthlyReport.municipalityId, 'dewas-dmc-mp');
    assert.ok(monthlyReport.wardComparison.length >= 1, 'Monthly report must include active ward comparisons');
    assert.ok(monthlyReport.metricDefinitions.length >= 4);
  });

  // --------------------------------------------------------------------------
  // SCENARIO 14: Multi-municipality isolation
  // --------------------------------------------------------------------------
  await runTest('14. Multi-municipality isolation prevents cross-municipality access and leaks', () => {
    assert.throws(
      () =>
        municipalAdministration.createMunicipality(
          {
            municipalityId: 'indore-imc-mp',
            municipalityName: 'Indore Municipal Corporation',
            state: 'Madhya Pradesh',
            district: 'Indore',
            localBodyType: 'Municipal Corporation',
            registeredWardCount: 10,
            administrativeZonesCount: 2,
            headquartersAddress: 'Indore, MP',
          },
          MUNICIPAL_ADMIN,
          'Unauthorized attempt'
        ),
      /Unauthorized/i
    );

    const ujjain = municipalAdministration.createMunicipality(
      {
        municipalityId: 'ujjain-umc-mp',
        municipalityName: 'Ujjain Municipal Corporation',
        state: 'Madhya Pradesh',
        district: 'Ujjain',
        localBodyType: 'Municipal Corporation',
        registeredWardCount: 12,
        administrativeZonesCount: 2,
        headquartersAddress: 'Ujjain, Madhya Pradesh',
      },
      SUPER_ADMIN,
      'Onboard second pilot municipality for multi-municipality scale verification'
    );
    assert.equal(ujjain.municipalityId, 'ujjain-umc-mp');

    const ujjainAdmin = municipalAdministration.registerStaffUser(
      {
        municipalityId: 'ujjain-umc-mp',
        displayName: 'Ujjain Nodal Officer (Demo)',
        email: 'nodal.swm@umcujjain.in',
        role: 'MUNICIPAL_ADMIN',
        designationTitle: 'Municipal SWM Nodal Officer',
      },
      SUPER_ADMIN,
      'Assign Ujjain municipal admin'
    );
    assert.equal(ujjainAdmin.municipalityId, 'ujjain-umc-mp');

    const ujjainOverview = civicWorkflowService.getMunicipalOverviewDashboard('nodal.swm@umcujjain.in', {
      municipalityId: 'ujjain-umc-mp',
    });
    assert.equal(ujjainOverview.municipalityId, 'ujjain-umc-mp');
    assert.equal(ujjainOverview.totalWards, 12);

    // Ujjain Admin MUST BE BLOCKED from Dewas municipal overview, reports, and observations
    assert.throws(
      () =>
        civicWorkflowService.getMunicipalOverviewDashboard('nodal.swm@umcujjain.in', {
          municipalityId: 'dewas-dmc-mp',
        }),
      /Forbidden|another municipality/i
    );
    assert.throws(
      () =>
        civicWorkflowService.generatePeriodicReport('nodal.swm@umcujjain.in', {
          municipalityId: 'dewas-dmc-mp',
          cadence: 'QUARTERLY',
          periodStart: '2026-10-01',
          periodEnd: '2026-12-31',
        }),
      /Forbidden|another municipality/i
    );
    const ujjainVisibleObs = civicWorkflowService.getWorkerObservations('nodal.swm@umcujjain.in');
    assert.equal(
      ujjainVisibleObs.filter((o) => o.municipalityId === 'dewas-dmc-mp').length,
      0,
      'Ujjain admin must see zero Dewas observations'
    );
  });

  // --------------------------------------------------------------------------
  // SCENARIO 15: RBAC restrictions on services + Workspace access + Live HTTP endpoints
  // --------------------------------------------------------------------------
  await runTest('15. RBAC restricts workspaces, services, and live HTTP /api/municipal/civic/* endpoints', async () => {
    assert.deepEqual(getAllowedWorkspacesForRole('CITIZEN'), ['CITIZEN']);
    assert.deepEqual(getAllowedWorkspacesForRole('SANITATION_WORKER'), ['CITIZEN', 'SANITATION_WORKER']);
    assert.deepEqual(getAllowedWorkspacesForRole('WARD_OFFICER'), ['CITIZEN', 'ESTABLISHMENT', 'WARD_ADMIN']);
    assert.deepEqual(getAllowedWorkspacesForRole('MUNICIPAL_ADMIN'), ['CITIZEN', 'ESTABLISHMENT', 'WARD_ADMIN', 'MUNICIPAL_ADMIN']);
    assert.deepEqual(getAllowedWorkspacesForRole('PLATFORM_OWNER'), [
      'CITIZEN',
      'ESTABLISHMENT',
      'SANITATION_WORKER',
      'WARD_ADMIN',
      'MUNICIPAL_ADMIN',
    ]);

    assert.throws(() => civicWorkflowService.getCollectionRecords(CITIZEN_EMAIL), /Forbidden/i);
    assert.throws(() => civicWorkflowService.getWorkerObservations(CITIZEN_EMAIL), /Forbidden/i);
    assert.throws(() => civicWorkflowService.getCorrectiveActions(CITIZEN_EMAIL), /Forbidden/i);
    assert.throws(() => civicWorkflowService.getWardMonitoringDashboard(CITIZEN_EMAIL), /Unauthorized|Forbidden/i);
    assert.throws(() => civicWorkflowService.getMunicipalOverviewDashboard(CITIZEN_EMAIL), /Unauthorized|Forbidden/i);

    assert.throws(() => civicWorkflowService.getMunicipalOverviewDashboard(WORKER_W1), /Unauthorized|Forbidden/i);
    assert.throws(
      () => civicWorkflowService.verifyWorkerObservation(liveWorkerObsId, 'VERIFIED', 'Self verify', WORKER_W1),
      /Unauthorized|Forbidden/i
    );

    const protectedEndpoints = [
      '/api/municipal/civic/municipalities',
      '/api/municipal/civic/collections',
      '/api/municipal/civic/observations',
      '/api/municipal/civic/actions',
      '/api/municipal/civic/ward-dashboard',
      '/api/municipal/civic/municipal-dashboard',
    ];
    for (const ep of protectedEndpoints) {
      const res = await fetch(`${SERVER_BASE_URL}${ep}`);
      assert.equal(res.status, 401, `Expected HTTP 401 for unauthenticated GET ${ep}, got ${res.status}`);
    }
  });

  // --------------------------------------------------------------------------
  // SCENARIO 16: Public transparency dashboard exposes zero PII / internal remarks
  // --------------------------------------------------------------------------
  await runTest('16. Public transparency dashboard exposes zero PII, private photos, internal remarks, or staff emails', () => {
    const summary = municipalIntelligenceService.getPublicTransparencyDashboard();
    const serialized = JSON.stringify(summary);
    assert.equal(serialized.includes('@dmcdewas.in'), false, 'Staff emails must never appear in public summary');
    assert.equal(serialized.includes('citizen.mastertest@example.com'), false, 'Citizen emails must never appear');
    assert.equal(serialized.includes('internalRemarks'), false, 'Internal remarks must never appear');
    assert.equal(serialized.includes('data:image/'), false, 'Private evidence photos must never appear');
    assert.equal(serialized.includes('trackingToken'), false, 'Tracking tokens must never appear');
  });

  // --------------------------------------------------------------------------
  // SCENARIO 17: Historical records remain accessible after staff reassignment
  // --------------------------------------------------------------------------
  await runTest('17. Historical assignments and operational records remain accessible after staff reassignment', () => {
    const worker1 = municipalAdministration.getUserByEmail(WORKER_W1)!;
    const beforeCollections = civicWorkflowService.getCollectionRecords(WORKER_W1, { onlyMine: true });
    assert.ok(beforeCollections.length >= 1);

    const officerZ1 = municipalAdministration.getUserByEmail(WARD_OFFICER_Z1)!;
    const newAssignment = municipalAdministration.assignOfficerToWards(
      officerZ1.userId,
      'WARD_OFFICER',
      [6, 7, 8],
      [2],
      '2026-12-01',
      MUNICIPAL_ADMIN,
      'Annual zonal rotation transfer',
      { replaceExistingActive: true }
    );
    assert.equal(newAssignment.status, 'ACTIVE');

    const allOfficerAssignments = municipalAdministration
      .getAllAssignments('dewas-dmc-mp')
      .filter((a) => a.userId === officerZ1.userId);
    const transferred = allOfficerAssignments.filter((a) => a.status === 'TRANSFERRED');
    assert.ok(transferred.length >= 1, 'Prior assignment must be preserved as TRANSFERRED');
    assert.ok(transferred[0].effectiveTo, 'Transferred assignment must record effectiveTo date');

    const supervisor = municipalAdministration.getUserByEmail(WARD_OFFICER_Z1)!;
    municipalAdministration.assignWorkerToCollectionAreas(
      {
        workerUserId: worker1.userId,
        wardNumbers: [2],
        collectionAreaIds: ['area-dewas-w2-a'],
        supervisorUserId: supervisor.userId,
        responsibilities: ['Door-to-door segregated collection'],
        effectiveFrom: '2026-12-01',
      },
      MUNICIPAL_ADMIN,
      'Shift rotation to Ward 2'
    );
    const afterCollections = civicWorkflowService.getCollectionRecords(WORKER_W1, { onlyMine: true });
    assert.equal(
      afterCollections.length,
      beforeCollections.length,
      'Historical worker collection logs must remain preserved and accessible after reassignment'
    );
    assert.ok(
      afterCollections.some((r) => r.wardNumber === 1),
      'Historical Ward 1 collection log remains intact after transfer to Ward 2'
    );

    const historicalActions = civicWorkflowService.getCorrectiveActions(WARD_OFFICER_Z1);
    assert.ok(
      historicalActions.some((a) => a.wardNumber === 1 && a.assignedByEmail === WARD_OFFICER_Z1),
      'Historical corrective actions assigned by transferred officer remain auditable'
    );
  });

  // Cleanup temp directory
  fs.rmSync(tempDir, { recursive: true, force: true });

  console.log(`\n=== SUMMARY: ${passed} passed, ${failed} failed ===\n`);
  if (failed > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('Fatal test suite error:', err);
  process.exit(1);
});
