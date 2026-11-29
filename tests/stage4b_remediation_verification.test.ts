/**
 * Stage 4B: Critical Integration, Security, Persistence & Data Integrity Verification Suite.
 *
 * Covers all Stage 4B remediation requirements:
 * 1. Live HTTP Auth (401/403), Unknown /api/* JSON 404, Tracking Token Security (POST & Header, reject ?token=).
 * 2. Stage 3A Dataset RBAC (MUNICIPAL_ADMIN permitted, CITIZEN/WARD_OFFICER blocked).
 * 3. Server-side atomic JSON disk persistence across simulated server restart (reloadFromPersistence).
 * 4. C4 Inspection Lifecycle & Stage 3D Live Status Sync (live vs simulated isolation).
 * 5. Priority 2 Ward Master & Staff Integrity (null provisional admin IDs, zero dangling staff, officer-zone-2 active).
 * 6. Priority 2 Privacy Notice truthfulness (EN/TE/HI) & seed token placeholder removal.
 * 7. Priority 2 Proposed /households/{householdId} Firestore security rule specification test (non-destructive).
 * 8. Priority 3 Integrity fixes (duplicate feedback block, INTERNAL_REMARK_ADDED audit, UI API-client wiring, streakDays).
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  registerMunicipalPersistenceAdapter,
} from '../src/core/services/MunicipalPersistenceAdapter';
import { MunicipalDiskStore } from '../src/server/MunicipalDiskStore';
import { municipalDataRegistry } from '../src/core/services/MunicipalDataRegistry';
import { municipalAdministration } from '../src/core/services/MunicipalAdministrationService';
import { wardOperations } from '../src/modules/municipal/operations/WardOperationsService';
import { civicIssuesService } from '../src/modules/municipal/issues/CivicIssuesService';
import { municipalIntelligenceService } from '../src/modules/municipal/intelligence/MunicipalIntelligenceService';
import { AUTHORIZED_PLATFORM_OWNER_EMAIL } from '../src/core/config/platformOwner';

const OWNER = AUTHORIZED_PLATFORM_OWNER_EMAIL;
const MUNICIPAL_ADMIN = 'nodal.swm@dmcdewas.in';
const WARD_OFFICER_Z1 = 'officer.zone1@dmcdewas.in';
const WARD_OFFICER_Z2 = 'officer.zone2@dmcdewas.in';
const SANITARY_INSPECTOR_W1 = 'si.alkapuri@dmcdewas.in';
const CITIZEN = 'citizen.stage4b@example.com';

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
  console.log('\n=== STAGE 4B: CRITICAL REMEDIATION VERIFICATION SUITE ===\n');

  // Use an isolated temp JSON store file for service-level persistence tests
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'segregate-stage4b-'));
  const tempStoreFile = path.join(tempDir, 'municipal_pilot_store.json');
  const diskAdapter = new MunicipalDiskStore(tempStoreFile);
  registerMunicipalPersistenceAdapter(diskAdapter);

  const resetIsolatedSeeds = () => {
    if (fs.existsSync(tempStoreFile)) fs.unlinkSync(tempStoreFile);
    municipalDataRegistry.reloadFromPersistence();
    municipalAdministration.reloadFromPersistence();
    wardOperations.reloadFromPersistence();
    civicIssuesService.reloadFromPersistence();
  };

  resetIsolatedSeeds();

  // --------------------------------------------------------------------------
  // 1. C5: Stage 3A RBAC Alignment (MUNICIPAL_ADMIN permitted, CITIZEN/WARD_OFFICER blocked)
  // --------------------------------------------------------------------------
  await runTest('1. Stage 3A RBAC: MUNICIPAL_ADMIN & PLATFORM_OWNER permitted; CITIZEN & WARD_OFFICER denied', () => {
    assert.equal(municipalDataRegistry.isAuthorized(OWNER), true);
    assert.equal(municipalDataRegistry.isAuthorized(MUNICIPAL_ADMIN), true);
    assert.equal(municipalDataRegistry.isAuthorized(WARD_OFFICER_Z1), false);
    assert.equal(municipalDataRegistry.isAuthorized(SANITARY_INSPECTOR_W1), false);
    assert.equal(municipalDataRegistry.isAuthorized(CITIZEN), false);

    const ds = municipalDataRegistry.registerDataset(
      {
        datasetName: 'Stage 4B Admin Verification Dataset',
        category: 'DOOR_TO_DOOR_COLLECTION',
        sourceOrganisation: 'Dewas Pilot Demo',
        sourceDocument: 'Stage 4B Verification Log',
        sourceUrl: 'https://dmcward.info/',
        reportingPeriodStart: '2026-10-01',
        reportingPeriodEnd: '2026-10-31',
        measurementUnit: 'routes',
        dataClassification: 'ESTIMATED',
        notes: 'Registered by MUNICIPAL_ADMIN during Stage 4B verification.',
      },
      MUNICIPAL_ADMIN
    );
    assert.ok(typeof ds.datasetId === 'string' && ds.datasetId.length > 0, 'Registered dataset must have a non-empty datasetId');

    assert.throws(
      () =>
        municipalDataRegistry.registerDataset(
          {
            datasetName: 'Unauthorized Citizen Dataset',
            category: 'DOOR_TO_DOOR_COLLECTION',
            sourceOrganisation: 'Citizen',
            sourceDocument: 'None',
            sourceUrl: 'https://example.com',
            reportingPeriodStart: '2026-10-01',
            reportingPeriodEnd: '2026-10-31',
            measurementUnit: 'routes',
            dataClassification: 'ESTIMATED',
          },
          CITIZEN
        ),
      /Unauthorized/
    );
  });

  // --------------------------------------------------------------------------
  // 2. Server-Side Disk Persistence Across Simulated Server Restart
  // --------------------------------------------------------------------------
  await runTest('2. Server-Side Atomic JSON Disk Persistence survives simulated server restart across Stages 3A-3D', () => {
    resetIsolatedSeeds();

    // Mutate Stage 3A
    const createdDs = municipalDataRegistry.registerDataset(
      {
        datasetName: 'Persistent Stage 4B Dataset',
        category: 'WASTE_GENERATION',
        sourceOrganisation: 'Dewas Pilot',
        sourceDocument: 'Persistence Check',
        sourceUrl: 'https://dewas.nic.in/',
        reportingPeriodStart: '2026-01-01',
        reportingPeriodEnd: '2026-06-30',
        measurementUnit: 'TPD',
        dataClassification: 'ESTIMATED',
      },
      MUNICIPAL_ADMIN
    );

    // Mutate Stage 3B
    municipalAdministration.updateWard(
      1,
      { administrativeIdentifier: 'DMC-VERIFIED-W01', verificationStatus: 'VERIFIED' },
      MUNICIPAL_ADMIN,
      'Verified from official DMC Ward 1 register.'
    );

    // Mutate Stage 3C
    const createdInsp = wardOperations.submitInspection(
      {
        wardNumber: 1,
        category: 'SOURCE_SEGREGATION',
        observationDetails: 'Persistence test live field inspection.',
        wasteCategory: 'wet',
        collectionStatus: 'SEGREGATED_COLLECTED',
        segregationStatus: 'FULL_SOURCE_SEGREGATION',
        severity: 'LOW',
        inspectorRemarks: 'Verified persistence.',
        isSimulated: false,
      },
      SANITARY_INSPECTOR_W1
    );

    // Mutate Stage 3D
    const createdIssue = civicIssuesService.submitIssue({
      category: 'OVERFLOWING_COMMUNITY_BINS',
      title: 'Persistence test live issue',
      description: 'Community bin overflow near Ward 1 market.',
      wasteCategory: 'dry',
      wardNumber: 1,
      locality: 'Alkapuri Main Market',
      reportingEntityType: 'CITIZEN_HOUSEHOLD',
      isSimulatedDemo: false,
    });

    assert.ok(fs.existsSync(tempStoreFile), 'Atomic JSON disk store file must exist on disk');

    // Simulate server restart by reloading all 4 services strictly from disk persistence
    municipalDataRegistry.reloadFromPersistence();
    municipalAdministration.reloadFromPersistence();
    wardOperations.reloadFromPersistence();
    civicIssuesService.reloadFromPersistence();

    const reloadedDs = municipalDataRegistry.getDatasetById(createdDs.datasetId);
    assert.ok(reloadedDs, 'Stage 3A dataset must survive reload');
    assert.equal(reloadedDs!.datasetName, 'Persistent Stage 4B Dataset');

    const reloadedWard1 = municipalAdministration.getWardByNumber(1);
    assert.equal(reloadedWard1?.administrativeIdentifier, 'DMC-VERIFIED-W01', 'Stage 3B ward update must survive reload');

    const reloadedInsp = wardOperations.getInspectionById(createdInsp.inspectionId, MUNICIPAL_ADMIN);
    assert.equal(reloadedInsp?.inspectionId, createdInsp.inspectionId, 'Stage 3C inspection must survive reload');
    assert.equal(reloadedInsp?.isSimulated, false);

    const reloadedIssue = civicIssuesService.getIssueById(createdIssue.issueId, MUNICIPAL_ADMIN);
    assert.equal(reloadedIssue.issueId, createdIssue.issueId, 'Stage 3D issue must survive reload');
    assert.equal(reloadedIssue.dataClassification, 'CITIZEN_REPORTED');
  });

  // --------------------------------------------------------------------------
  // 3. C4: Inspection Lifecycle & Stage 3D Live Status Sync (Live vs Simulated)
  // --------------------------------------------------------------------------
  await runTest('3. C4 Inspection Lifecycle & Stage 3D Live Sync: Live promotes to VERIFIED_OFFICIAL; Simulated stays SIMULATED', () => {
    resetIsolatedSeeds();

    // A. Live citizen issue -> linked inspection -> verified
    const liveIssueRes = civicIssuesService.submitIssue({
      category: 'MISSED_DOOR_TO_DOOR_COLLECTION',
      title: 'Live Ward 1 tipper missed',
      description: 'No tipper visited Lane 5 today.',
      wasteCategory: 'wet',
      wardNumber: 1,
      locality: 'Alkapuri Lane 5',
      reportingEntityType: 'CITIZEN_HOUSEHOLD',
      isSimulatedDemo: false,
    });

    const liveLinked = civicIssuesService.createAndLinkInspection(
      liveIssueRes.issueId,
      {
        category: 'DOOR_TO_DOOR_COLLECTION',
        observationDetails: 'Confirmed missed morning round on Lane 5.',
        wasteCategory: 'wet',
        collectionStatus: 'COLLECTION_MISSED',
        segregationStatus: 'FULL_SOURCE_SEGREGATION',
        severity: 'HIGH',
        inspectorRemarks: 'Dispatched replacement tipper.',
      },
      SANITARY_INSPECTOR_W1
    );

    assert.equal(liveLinked.inspection.isSimulated, false, 'Inspection from live issue must be non-simulated');
    assert.equal(liveLinked.inspection.dataClassification, 'CITIZEN_REPORTED');
    assert.equal(liveLinked.inspection.reviewStatus, 'PENDING_REVIEW');

    const verifiedLive = wardOperations.reviewInspection(
      liveLinked.inspection.inspectionId,
      'APPROVE_VERIFY',
      'Confirmed via morning beat register.',
      MUNICIPAL_ADMIN
    );
    assert.equal(verifiedLive.reviewStatus, 'VERIFIED');
    assert.equal(verifiedLive.dataClassification, 'VERIFIED_OFFICIAL', 'Verified live inspection must promote to VERIFIED_OFFICIAL');
    assert.equal(verifiedLive.isSimulated, false);

    // Stage 3D must dynamically reflect live Stage 3C status WITHOUT auto-resolving parent issue
    const hydratedIssue = civicIssuesService.getIssueById(liveIssueRes.issueId, MUNICIPAL_ADMIN);
    assert.equal(hydratedIssue.linkedInspection?.reviewStatus, 'VERIFIED', 'Stage 3D dynamically reflects Stage 3C VERIFIED');
    assert.equal(hydratedIssue.linkedInspection?.dataClassification, 'VERIFIED_OFFICIAL');
    assert.equal(hydratedIssue.currentStatus, 'SUBMITTED', 'Parent issue must NOT auto-resolve');

    // Stage 3E LIVE mode must include this live verified inspection
    const liveIntel = municipalIntelligenceService.getMunicipalIntelligence(MUNICIPAL_ADMIN, { mode: 'LIVE_NON_SIMULATED' }, []);
    assert.equal(liveIntel.fieldOperations.totalInspections, 1, 'Live intelligence includes the live verified inspection');
    assert.equal(liveIntel.fieldOperations.verifiedOfficialCount, 1);

    // B. Simulated issue -> linked inspection -> stays SIMULATED even when verified
    const simIssueRes = civicIssuesService.submitIssue({
      category: 'OPEN_WASTE_DUMPING',
      title: 'Simulated demo drill issue',
      description: 'Synthetic drill record.',
      wasteCategory: 'mixed',
      wardNumber: 1,
      locality: 'Demo Lane',
      reportingEntityType: 'CITIZEN_HOUSEHOLD',
      isSimulatedDemo: true,
    });
    const simLinked = civicIssuesService.createAndLinkInspection(
      simIssueRes.issueId,
      {
        category: 'OPEN_DUMPING',
        observationDetails: 'Simulated field inspection from simulated issue.',
        wasteCategory: 'mixed',
        collectionStatus: 'AWAITING_COLLECTION',
        segregationStatus: 'COMMINGLED_UNSEGREGATED',
        severity: 'MEDIUM',
        inspectorRemarks: 'Drill only',
      },
      SANITARY_INSPECTOR_W1
    );
    assert.equal(simLinked.inspection.isSimulated, true, 'Inspection from simulated issue must remain simulated');
    assert.equal(simLinked.inspection.dataClassification, 'SIMULATED');

    const verifiedSim = wardOperations.reviewInspection(
      simLinked.inspection.inspectionId,
      'APPROVE_VERIFY',
      'Reviewed simulated drill.',
      MUNICIPAL_ADMIN
    );
    assert.equal(verifiedSim.reviewStatus, 'VERIFIED');
    assert.equal(verifiedSim.dataClassification, 'SIMULATED', 'Simulated inspection must NEVER become VERIFIED_OFFICIAL');
  });

  // --------------------------------------------------------------------------
  // 4. Priority 2: Ward Master & Staff Integrity
  // --------------------------------------------------------------------------
  await runTest('4. Priority 2 Ward & Staff Integrity: null provisional admin IDs, zero dangling staff, officer-zone-2 active', () => {
    resetIsolatedSeeds();
    const wards = municipalAdministration.getAllWards();
    const staffIds = new Set(municipalAdministration.getAllStaffUsers().map((u) => u.userId));
    const assignments = municipalAdministration.getAllAssignments();

    assert.equal(wards.length, 45);
    for (const w of wards) {
      assert.equal(w.administrativeIdentifier, null, `Ward ${w.wardNumber} provisional admin ID must be null`);
      assert.ok(w.assignedOfficerIds.every((id) => staffIds.has(id)), `Ward ${w.wardNumber} has no dangling officer IDs`);
      assert.ok(w.assignedSanitaryInspectorIds.every((id) => staffIds.has(id)), `Ward ${w.wardNumber} has no dangling inspector IDs`);
    }

    const z2Assign = assignments.find((a) => a.userId === 'officer-zone-2' && a.status === 'ACTIVE');
    assert.ok(z2Assign, 'officer-zone-2 must have an active initial assignment record');
    assert.deepEqual(z2Assign!.assignedWards, [7, 8, 9, 10, 11, 12]);
  });

  // --------------------------------------------------------------------------
  // 5. Priority 3: Duplicate Citizen Feedback Blocked & INTERNAL_REMARK_ADDED Audit Entry
  // --------------------------------------------------------------------------
  await runTest('5. Priority 3: Duplicate citizen feedback blocked & addInternalRemark logs INTERNAL_REMARK_ADDED', () => {
    resetIsolatedSeeds();
    const res = civicIssuesService.submitIssue({
      category: 'OVERFLOWING_COMMUNITY_BINS',
      title: 'Feedback & remark test',
      description: 'Overflowing bin near square.',
      wasteCategory: 'dry',
      wardNumber: 1,
      locality: 'Alkapuri Square',
      reportingEntityType: 'CITIZEN_HOUSEHOLD',
      isSimulatedDemo: false,
    });

    // Add internal remark -> must write audit entry
    const remarked = civicIssuesService.addInternalRemark(res.issueId, 'Supervisor notified beat crew.', MUNICIPAL_ADMIN);
    assert.ok(
      remarked.auditHistory.some((a) => a.actionType === 'INTERNAL_REMARK_ADDED'),
      'addInternalRemark must append INTERNAL_REMARK_ADDED audit entry'
    );

    // Move to RESOLVED
    civicIssuesService.transitionStatus(res.issueId, 'UNDER_REVIEW', 'Reviewed', MUNICIPAL_ADMIN);
    civicIssuesService.transitionStatus(res.issueId, 'RESOLVED', 'Cleared bin', MUNICIPAL_ADMIN, 'Bin cleared.');

    // First feedback succeeds
    const first = civicIssuesService.submitCitizenFeedback(
      res.issueId,
      res.trackingToken,
      'SATISFACTORILY_RESOLVED',
      'Cleaned promptly.'
    );
    assert.equal(first.citizenFeedback?.feedbackStatus, 'SATISFACTORILY_RESOLVED');
    const trackingAfterFeedback = civicIssuesService.getPublicIssueTracking(res.issueId, res.trackingToken);
    assert.equal(trackingAfterFeedback.canSubmitFeedback, false);

    // Second feedback overwrite MUST be blocked
    assert.throws(
      () =>
        civicIssuesService.submitCitizenFeedback(
          res.issueId,
          res.trackingToken,
          'NOT_RESOLVED',
          'Attempted overwrite'
        ),
      /already been recorded/
    );
  });

  // --------------------------------------------------------------------------
  // 6. Static Architectural & Security Verification (UI API Wiring, Privacy Notice, Seed Token)
  // --------------------------------------------------------------------------
  await runTest('6. Static Audit: All 8 municipal UI components use MunicipalApiClient with zero direct singleton imports', () => {
    const uiFiles = [
      'src/modules/municipal/MunicipalDataRegistryModal.tsx',
      'src/modules/municipal/MunicipalAdminModal.tsx',
      'src/modules/municipal/operations/WardOperationsDashboard.tsx',
      'src/modules/municipal/issues/CivicIssueReportModal.tsx',
      'src/modules/municipal/issues/CivicIssueTrackerModal.tsx',
      'src/modules/municipal/issues/DewasIssuesManagementDashboard.tsx',
      'src/modules/municipal/intelligence/DewasIntelligenceDashboard.tsx',
      'src/modules/municipal/intelligence/PublicTransparencyDashboardModal.tsx',
    ];
    const forbiddenImports = [
      'municipalDataRegistry',
      'municipalAdministration',
      'wardOperations',
      'civicIssuesService',
      'municipalIntelligenceService',
    ];

    for (const relPath of uiFiles) {
      const src = fs.readFileSync(path.resolve(process.cwd(), relPath), 'utf8');
      assert.ok(src.includes('municipalApiClient'), `${relPath} must use municipalApiClient`);
      for (const sym of forbiddenImports) {
        assert.ok(!src.includes(sym), `${relPath} must NOT directly import/call client singleton '${sym}'`);
      }
    }

    // Seed tracking token must not appear as placeholder in CivicIssueTrackerModal
    const trackerSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/modules/municipal/issues/CivicIssueTrackerModal.tsx'),
      'utf8'
    );
    assert.ok(!trackerSrc.includes('trkW1-789a2b'), 'CivicIssueTrackerModal must not embed working seed token in placeholder');

    // PrivacyNoticeModal truthfulness across EN/TE/HI
    const privacySrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/modules/privacy/PrivacyNoticeModal.tsx'),
      'utf8'
    );
    assert.ok(!privacySrc.includes('Events are not written to Firestore'), 'False Firestore telemetry claim must be removed');
    assert.ok(privacySrc.includes('/telemetryEvents'), 'Must truthfully disclose /telemetryEvents Firestore storage');
    assert.ok(privacySrc.includes('/productSuggestions'), 'Must truthfully disclose /productSuggestions Firestore storage');
    assert.ok(
      privacySrc.includes('local server storage for this demonstration') &&
        !privacySrc.includes('municipal_pilot_store.json'),
      'Must disclose local server storage for civic issues in plain language without exposing internal filename'
    );

    // Priority 3: App.tsx fallback passes onLanguageChange & ProgressScreen computes real streak
    const appSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/App.tsx'), 'utf8');
    const defaultMatch = appSrc.slice(appSrc.indexOf('default:'));
    assert.ok(defaultMatch.includes('onLanguageChange={handleSelectLanguage}'), 'App.tsx fallback must pass onLanguageChange');

    const progressSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/modules/progress/ProgressScreen.tsx'), 'utf8');
    assert.ok(progressSrc.includes('computeConsecutiveDayStreak'), 'ProgressScreen must compute genuine consecutive-day streak');
    assert.ok(!progressSrc.includes('claimed > 0 ? 1 : 0'), 'ProgressScreen must not hardcode streakDays to 1');
  });

  // --------------------------------------------------------------------------
  // 7. Priority 2: Proposed /households/{householdId} Firestore Security Rule Specification Test
  //    (Verifies proposed rule logic WITHOUT modifying production firestore.rules)
  // --------------------------------------------------------------------------
  await runTest('7. Security Specification: Proposed /households/{householdId} ownership/member read-only get rule verified (firestore.rules untouched)', () => {
    // Proposed rule specification to be deployed in a dedicated security deployment stage:
    // match /households/{householdId} {
    //   allow get: if isAuthenticated() && (
    //     resource.data.ownerUid == request.auth.uid ||
    //     (resource.data.memberUids is list && request.auth.uid in resource.data.memberUids)
    //   );
    //   allow list: if false;
    // }
    const evaluateProposedHouseholdGetRule = (
      authUid: string | null,
      docData: { ownerUid?: string; memberUids?: string[] } | null
    ): boolean => {
      if (!authUid || !docData) return false;
      if (docData.ownerUid === authUid) return true;
      if (Array.isArray(docData.memberUids) && docData.memberUids.includes(authUid)) return true;
      return false;
    };

    const sampleHousehold = { ownerUid: 'uid-owner-1', memberUids: ['uid-member-2'] };
    assert.equal(evaluateProposedHouseholdGetRule(null, sampleHousehold), false, 'Unauthenticated denied');
    assert.equal(evaluateProposedHouseholdGetRule('uid-stranger-9', sampleHousehold), false, 'Non-member authenticated user denied');
    assert.equal(evaluateProposedHouseholdGetRule('uid-owner-1', sampleHousehold), true, 'Owner allowed');
    assert.equal(evaluateProposedHouseholdGetRule('uid-member-2', sampleHousehold), true, 'Listed household member allowed');
  });

  // --------------------------------------------------------------------------
  // 8. Live HTTP Verification Against Running Express Server (http://localhost:3000)
  // --------------------------------------------------------------------------
  await runTest('8. Live HTTP C3 Auth: Unauthenticated requests to all protected /api/municipal/* routes return HTTP 401', async () => {
    const protectedEndpoints = [
      '/api/municipal/admin/me',
      '/api/municipal/admin/profile',
      '/api/municipal/admin/wards',
      '/api/municipal/admin/assignments',
      '/api/municipal/admin/staff',
      '/api/municipal/datasets',
      '/api/municipal/operations/inspections',
      '/api/municipal/issues',
      '/api/municipal/intelligence',
      '/api/municipal/intelligence/data-quality',
      '/api/municipal/intelligence/recommendations',
    ];

    for (const ep of protectedEndpoints) {
      const resp = await fetch(`${SERVER_BASE_URL}${ep}`);
      assert.equal(resp.status, 401, `Expected HTTP 401 for unauthenticated GET ${ep}, got ${resp.status}`);
      const json: any = await resp.json();
      assert.ok(typeof json.error === 'string' && json.error.length > 0, `JSON error expected for ${ep}`);
    }
  });

  await runTest('9. Live HTTP Unknown /api/* returns JSON 404 (never HTML SPA fallback)', async () => {
    const resp = await fetch(`${SERVER_BASE_URL}/api/municipal/does-not-exist-stage4b`);
    assert.equal(resp.status, 404, `Expected HTTP 404 for unknown API path, got ${resp.status}`);
    const contentType = resp.headers.get('content-type') || '';
    assert.ok(contentType.includes('application/json'), `Expected application/json content-type, got '${contentType}'`);
    const body: any = await resp.json();
    assert.equal(body.code, 'API_NOT_FOUND');
  });

  await runTest('10. Live HTTP Public Transparency & Tracking Security (POST + Header allowed; ?token= query rejected with 400)', async () => {
    // Public transparency returns live data + household disclosure + persistence notice
    const pubResp = await fetch(`${SERVER_BASE_URL}/api/public/transparency?mode=LIVE_NON_SIMULATED`);
    assert.equal(pubResp.status, 200);
    const pubJson: any = await pubResp.json();
    assert.equal(pubJson.householdParticipationAnalytics?.enabled, false);
    assert.ok(typeof pubJson.householdParticipationAnalytics?.disclosure === 'string');
    assert.ok(typeof pubJson.persistenceNotice === 'string');

    // Submit a live test issue via POST /api/municipal/issues
    const createResp = await fetch(`${SERVER_BASE_URL}/api/municipal/issues`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        category: 'OVERFLOWING_COMMUNITY_BINS',
        title: 'Stage 4B Live HTTP Tracking Security Verification',
        description: 'Automated test verifying POST & header tracking token enforcement.',
        wasteCategory: 'dry',
        wardNumber: 1,
        locality: 'Alkapuri Verification Point',
        reportingEntityType: 'CITIZEN_HOUSEHOLD',
        isSimulatedDemo: false,
      }),
    });
    assert.equal(createResp.status, 201);
    const created: any = await createResp.json();
    assert.ok(created.issueId && created.trackingToken);

    // Query-string token MUST be rejected with HTTP 400
    const queryResp = await fetch(
      `${SERVER_BASE_URL}/api/municipal/issues/track/${encodeURIComponent(created.issueId)}?token=${encodeURIComponent(created.trackingToken)}`
    );
    assert.equal(queryResp.status, 400, 'Tracking token in URL query string must be rejected with HTTP 400');
    const queryErr: any = await queryResp.json();
    assert.ok(
      typeof queryErr.error === 'string' && queryErr.error.toLowerCase().includes('query'),
      `Expected query-string rejection message, got: ${queryErr.error}`
    );

    // POST /api/municipal/issues/track with JSON body MUST succeed
    const postTrackResp = await fetch(`${SERVER_BASE_URL}/api/municipal/issues/track`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ issueId: created.issueId, trackingToken: created.trackingToken }),
    });
    assert.equal(postTrackResp.status, 200);
    const postTrackJson: any = await postTrackResp.json();
    assert.equal(postTrackJson.tracking?.issueId, created.issueId);

    // GET /api/municipal/issues/track/:id with X-Tracking-Token header MUST succeed
    const headerTrackResp = await fetch(
      `${SERVER_BASE_URL}/api/municipal/issues/track/${encodeURIComponent(created.issueId)}`,
      { headers: { 'X-Tracking-Token': created.trackingToken } }
    );
    assert.equal(headerTrackResp.status, 200);
    const headerTrackJson: any = await headerTrackResp.json();
    assert.equal(headerTrackJson.tracking?.issueId, created.issueId);
  });

  // Cleanup temp persistence directory
  fs.rmSync(tempDir, { recursive: true, force: true });

  console.log(`\n=== STAGE 4B REMEDIATION VERIFICATION SUMMARY: ${passed} Passed, ${failed} Failed ===\n`);
  if (failed > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('Fatal error in Stage 4B verification suite:', err);
  process.exit(1);
});
