/**
 * Integration Verification Suite:
 * Municipality & Ward Management Integration into Citizen Reporting & Public Transparency Dashboard.
 *
 * Covers all 12 verification items + UI/branding/SWM 2026 4-stream/storage disclosure checks:
 *  1. Citizen reporting loads municipalities and wards dynamically from backend services (no DEWAS_45_WARDS hardcoding).
 *  2. Changing municipality resets ward selection and loads the selected municipality's wards.
 *  3. Submitting a citizen report with a selected ward stores accurate municipality & ward metadata.
 *  4. Submitting a citizen report with "Ward Unknown / Unassigned" succeeds cleanly.
 *  5. Invalid municipality or invalid municipality-ward combination is rejected by server validation.
 *  6. Anonymous reporting and private report tracking continue to work and display municipality name.
 *  7. Public Waste Transparency Dashboard loads Dewas by default and switches dynamically across municipalities (e.g., Ujjain).
 *  8. Ward-level segregation summaries suppress wards below the >= 10 unique contributor threshold and display eligible wards cleanly.
 *  9. Live citizen reports remain strictly separated from simulated demo records.
 * 10. Role-based access and municipality isolation cannot be bypassed by changing municipalityId parameters.
 * 11. Existing municipal administration, ward, zone, and staffing workflows remain intact.
 * 12. Branding ("Segregate"), 4 distinct SWM 2026 streams, public dataset provenance, citizen-safe storage disclosure, and honest empty state verified.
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
import { municipalIntelligenceService } from '../src/modules/municipal/intelligence/MunicipalIntelligenceService';
import { civicWorkflowService } from '../src/core/services/CivicWorkflowService';
import { AUTHORIZED_PLATFORM_OWNER_EMAIL } from '../src/core/config/platformOwner';
import { ConsentedHouseholdActivityRecord } from '../src/core/types/intelligence';

const SUPER_ADMIN = AUTHORIZED_PLATFORM_OWNER_EMAIL;
const DEWAS_ADMIN = 'nodal.swm@dmcdewas.in';
const DEWAS_WARD_OFFICER = 'officer.zone1@dmcdewas.in';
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
  console.log('\n=== MUNICIPALITY, CITIZEN REPORTING & PUBLIC TRANSPARENCY INTEGRATION SUITE ===\n');

  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'segregate-muni-citizen-'));
  const tempStoreFile = path.join(tempDir, 'municipal_pilot_store.json');
  registerMunicipalPersistenceAdapter(new MunicipalDiskStore(tempStoreFile));

  const resetAll = () => {
    if (fs.existsSync(tempStoreFile)) fs.unlinkSync(tempStoreFile);
    municipalAdministration.reloadFromPersistence();
    civicIssuesService.reloadFromPersistence();
    civicWorkflowService.reloadFromPersistence();
  };

  resetAll();

  const UJJAIN_ID = 'ujjain-umc-mp';
  const UJJAIN_ADMIN_EMAIL = 'admin.swm@umcujjain.in';

  await runTest('1. Onboard second municipality (Ujjain) while preserving Dewas (45 wards) default', () => {
    const dewas = municipalAdministration.getMunicipalityById(DEFAULT_PILOT_MUNICIPALITY_ID);
    assert.ok(dewas, 'Dewas Municipal Corporation must exist as default pilot');
    const dewasWards = municipalAdministration.getAllWards(DEFAULT_PILOT_MUNICIPALITY_ID);
    assert.equal(dewasWards.length, 45, 'Dewas must retain all 45 wards');

    const ujjain = municipalAdministration.createMunicipality(
      {
        municipalityId: UJJAIN_ID,
        municipalityName: 'Ujjain Municipal Corporation',
        state: 'Madhya Pradesh',
        district: 'Ujjain',
        localBodyType: 'Municipal Corporation',
        headquartersAddress: 'Chhatrapati Shivaji Bhawan, Agar Road, Ujjain',
        registeredWardCount: 12,
        administrativeZonesCount: 3,
      },
      SUPER_ADMIN,
      'Multi-municipality integration verification'
    );
    assert.equal(ujjain.municipalityId, UJJAIN_ID);

    const ujjainWards = municipalAdministration.getAllWards(UJJAIN_ID);
    assert.equal(ujjainWards.length, 12, 'Ujjain should have 12 dynamically initialized wards');

    // Register a Ujjain Municipal Admin to verify cross-municipality isolation
    municipalAdministration.registerStaffUser(
      {
        displayName: 'Ujjain SWM Nodal Officer',
        email: UJJAIN_ADMIN_EMAIL,
        role: 'MUNICIPAL_ADMIN',
        municipalityId: UJJAIN_ID,
      },
      SUPER_ADMIN,
      'Verify strict municipality isolation'
    );
  });

  await runTest('2. Citizen report with selected ward stores accurate municipality & ward metadata', () => {
    const res = civicIssuesService.submitIssue({
      municipalityId: UJJAIN_ID,
      category: 'MISSED_DOOR_TO_DOOR_COLLECTION',
      title: 'Missed morning wet waste tipper near Freeganj Chowk',
      description: 'Door-to-door segregated collection vehicle did not arrive on the main lane.',
      wasteCategory: 'wet',
      wardNumber: 5,
      locality: 'Freeganj Main Road (public landmark)',
      reportingEntityType: 'CITIZEN_HOUSEHOLD',
    });

    assert.ok(res.issueId.startsWith('ISSUE-'), 'Issue ID generated');
    assert.ok(res.trackingToken.startsWith('trk-'), 'Private tracking token generated');
    assert.equal(res.report.municipalityId, UJJAIN_ID);
    assert.equal(res.report.wardNumber, 5);
    assert.equal(res.report.dataClassification, 'CITIZEN_REPORTED');

    const tracked = civicIssuesService.getPublicIssueTracking(res.issueId, res.trackingToken);
    assert.equal(tracked.municipalityId, UJJAIN_ID);
    assert.equal(tracked.municipalityName, 'Ujjain Municipal Corporation');
    assert.equal(tracked.wardNumber, 5);
  });

  await runTest('3. Citizen report with Ward Unknown / Unassigned succeeds cleanly without PII or GPS', () => {
    const res = civicIssuesService.submitIssue({
      municipalityId: DEFAULT_PILOT_MUNICIPALITY_ID,
      category: 'OPEN_WASTE_DUMPING',
      title: 'Roadside dry waste pile near bus stand',
      description: 'Unsegregated plastic and cardboard dumped along boundary wall.',
      wasteCategory: 'dry',
      wardNumber: null,
      locality: 'Near Bus Stand Outer Gate',
      reportingEntityType: 'CITIZEN_HOUSEHOLD',
    });

    assert.equal(res.report.municipalityId, DEFAULT_PILOT_MUNICIPALITY_ID);
    assert.equal(res.report.wardNumber, null);

    // Verify private tracking token lookup works and wrong token is rejected
    const tracked = civicIssuesService.getPublicIssueTracking(res.issueId, res.trackingToken);
    assert.equal(tracked.issueId, res.issueId);
    assert.equal(tracked.municipalityId, DEFAULT_PILOT_MUNICIPALITY_ID);
    assert.equal(tracked.municipalityName, 'Dewas Municipal Corporation');
    assert.equal(tracked.wardNumber, null);
    assert.ok(!tracked.wardName, 'Unassigned ward has no wardName');

    assert.throws(
      () => civicIssuesService.getPublicIssueTracking(res.issueId, 'trk-invalid-token'),
      /Invalid issue reference or tracking access key/
    );
  });

  await runTest('4. Server validation rejects invalid municipality and invalid municipality-ward combinations', () => {
    assert.throws(
      () =>
        civicIssuesService.submitIssue({
          municipalityId: 'non-existent-city-xyz',
          category: 'OVERFLOWING_COMMUNITY_BINS',
          title: 'Invalid city test',
          description: 'Should be rejected by backend municipality validation.',
          wasteCategory: 'mixed',
          wardNumber: 1,
          reportingEntityType: 'CITIZEN_HOUSEHOLD',
        }),
      /Unknown municipality/
    );

    // Ujjain only has 12 wards — Dewas ward 40 must be rejected for Ujjain!
    assert.throws(
      () =>
        civicIssuesService.submitIssue({
          municipalityId: UJJAIN_ID,
          category: 'OVERFLOWING_COMMUNITY_BINS',
          title: 'Cross-municipality invalid ward test',
          description: 'Ward 40 exists in Dewas but NOT in Ujjain.',
          wasteCategory: 'mixed',
          wardNumber: 40,
          reportingEntityType: 'CITIZEN_HOUSEHOLD',
        }),
      /Ward 40 is not registered under Ujjain Municipal Corporation/
    );
  });

  await runTest('5. Public Transparency Dashboard switches dynamically between Dewas and Ujjain & keeps live/simulated separate', () => {
    const dewasLive = municipalIntelligenceService.getPublicTransparencyDashboard(
      'LIVE_NON_SIMULATED',
      [],
      DEFAULT_PILOT_MUNICIPALITY_ID
    );
    const ujjainLive = municipalIntelligenceService.getPublicTransparencyDashboard(
      'LIVE_NON_SIMULATED',
      [],
      UJJAIN_ID
    );
    const dewasSim = municipalIntelligenceService.getPublicTransparencyDashboard(
      'SIMULATED_SANDBOX',
      [],
      DEFAULT_PILOT_MUNICIPALITY_ID
    );
    const ujjainSim = municipalIntelligenceService.getPublicTransparencyDashboard(
      'SIMULATED_SANDBOX',
      [],
      UJJAIN_ID
    );

    assert.equal(dewasLive.municipalityId, DEFAULT_PILOT_MUNICIPALITY_ID);
    assert.equal(dewasLive.municipalityName, 'Dewas Municipal Corporation');
    assert.equal(dewasLive.aggregatedIssues.totalReported, 1, 'Dewas has 1 live report');
    assert.equal(dewasLive.aggregatedIssues.simulatedCount, 0, 'Live mode must include 0 simulated records');

    assert.equal(ujjainLive.municipalityId, UJJAIN_ID);
    assert.equal(ujjainLive.municipalityName, 'Ujjain Municipal Corporation');
    assert.equal(ujjainLive.aggregatedIssues.totalReported, 1, 'Ujjain has 1 live report');
    assert.equal(ujjainLive.aggregatedIssues.simulatedCount, 0, 'Ujjain live mode must include 0 simulated records');

    assert.ok(dewasSim.aggregatedIssues.simulatedCount > 0, 'Dewas sandbox has simulated seed issues');
    assert.equal(dewasSim.aggregatedIssues.citizenReportedCount, 0, 'Sandbox excludes live citizen reports');
    assert.equal(ujjainSim.aggregatedIssues.totalReported, 0, 'Ujjain sandbox does not inherit Dewas simulated records');

    // Unknown municipality must throw NotFound
    assert.throws(
      () => municipalIntelligenceService.getPublicTransparencyDashboard('LIVE_NON_SIMULATED', [], 'unknown-city'),
      /NotFound:/
    );
  });

  await runTest('6. Privacy threshold (>= 10 unique consented contributors) suppresses small wards per municipality', () => {
    const consentedRecords: ConsentedHouseholdActivityRecord[] = [];
    // Ujjain Ward 3: 11 unique contributors -> ELIGIBLE
    for (let i = 1; i <= 11; i++) {
      consentedRecords.push({
        recordId: `rec-ujj-w3-${i}`,
        anonymousContributorKey: `ujj-w3-user-${i}`,
        timestamp: new Date().toISOString(),
        municipalityId: UJJAIN_ID,
        voluntaryWardNumber: 3,
        wasteCategory: 'wet',
        sourceClassification: 'CITIZEN_REPORTED',
        activityType: 'HOUSEHOLD_SORTING_ACTION',
        consentedForMunicipalAggregation: true,
      });
    }
    // Ujjain Ward 4: 9 unique contributors -> SUPPRESSED (< 10)
    for (let i = 1; i <= 9; i++) {
      consentedRecords.push({
        recordId: `rec-ujj-w4-${i}`,
        anonymousContributorKey: `ujj-w4-user-${i}`,
        timestamp: new Date().toISOString(),
        municipalityId: UJJAIN_ID,
        voluntaryWardNumber: 4,
        wasteCategory: 'dry',
        sourceClassification: 'CITIZEN_REPORTED',
        activityType: 'HOUSEHOLD_SORTING_ACTION',
        consentedForMunicipalAggregation: true,
      });
    }
    // Dewas Ward 1: 5 unique contributors -> SUPPRESSED (< 10)
    for (let i = 1; i <= 5; i++) {
      consentedRecords.push({
        recordId: `rec-dws-w1-${i}`,
        anonymousContributorKey: `dws-w1-user-${i}`,
        timestamp: new Date().toISOString(),
        municipalityId: DEFAULT_PILOT_MUNICIPALITY_ID,
        voluntaryWardNumber: 1,
        wasteCategory: 'wet',
        sourceClassification: 'CITIZEN_REPORTED',
        activityType: 'HOUSEHOLD_SORTING_ACTION',
        consentedForMunicipalAggregation: true,
      });
    }

    const ujjainPublic = municipalIntelligenceService.getPublicTransparencyDashboard(
      'LIVE_NON_SIMULATED',
      consentedRecords,
      UJJAIN_ID
    );
    assert.equal(ujjainPublic.wardProgressPrivacyThreshold, 10);
    assert.equal(ujjainPublic.wardProgressEligibleWards.length, 1, 'Only Ujjain Ward 3 (>= 10) may be displayed');
    assert.equal(ujjainPublic.wardProgressEligibleWards[0].wardNumber, 3);
    assert.equal(ujjainPublic.suppressedWardsCount, 1, 'Ujjain Ward 4 (< 10) must be suppressed');

    const dewasPublic = municipalIntelligenceService.getPublicTransparencyDashboard(
      'LIVE_NON_SIMULATED',
      consentedRecords,
      DEFAULT_PILOT_MUNICIPALITY_ID
    );
    assert.equal(dewasPublic.wardProgressEligibleWards.length, 0, 'Dewas Ward 1 (< 10) must not be displayed');
    assert.equal(dewasPublic.suppressedWardsCount, 1, 'Dewas Ward 1 counted as suppressed');
  });

  await runTest('7. SWM Rules 2026 awareness exposes 4 distinct streams (Sanitary & Special Care separated)', () => {
    const pub = municipalIntelligenceService.getPublicTransparencyDashboard('LIVE_NON_SIMULATED', []);
    assert.equal(pub.swmAwarenessGuidance.length, 4, 'Must display all 4 SWM 2026 waste streams separately');
    const streamTitles = pub.swmAwarenessGuidance.map((s) => s.stream);
    assert.ok(streamTitles.some((t) => /Wet Waste/i.test(t)), 'Includes Wet Waste stream');
    assert.ok(streamTitles.some((t) => /Dry Waste/i.test(t)), 'Includes Dry Waste stream');
    assert.ok(streamTitles.some((t) => /^Sanitary Waste/i.test(t)), 'Includes separate Sanitary Waste stream');
    assert.ok(streamTitles.some((t) => /^Special Care Waste/i.test(t)), 'Includes separate Special Care Waste stream');

    // Public datasets include provenance fields (sourceDocument, sourceUrl, Verified/Historical classification)
    assert.ok(pub.publiclyApprovedDatasets.length > 0, 'Dewas has approved official/historical datasets');
    for (const ds of pub.publiclyApprovedDatasets) {
      assert.ok(ds.datasetName && ds.sourceOrganisation && ds.referencePeriod && ds.measurementUnit);
      assert.ok(
        ds.dataClassification === 'VERIFIED_OFFICIAL' || ds.dataClassification === 'HISTORICAL_OFFICIAL',
        'Public datasets must only be VERIFIED_OFFICIAL or HISTORICAL_OFFICIAL'
      );
      if (ds.sourceUrl) {
        assert.match(ds.sourceUrl, /^https?:\/\//i, 'Public source URLs must be safe http/https URLs');
      }
    }
  });

  await runTest('8. RBAC & cross-municipality isolation cannot be bypassed by changing municipalityId', () => {
    // Dewas admin cannot query Ujjain issues by passing municipalityId: UJJAIN_ID
    assert.throws(
      () => civicIssuesService.getIssues(DEWAS_ADMIN, { municipalityId: UJJAIN_ID }),
      /Forbidden/
    );

    // Ujjain admin cannot query Dewas issues by passing municipalityId: DEFAULT_PILOT_MUNICIPALITY_ID
    assert.throws(
      () => civicIssuesService.getIssues(UJJAIN_ADMIN_EMAIL, { municipalityId: DEFAULT_PILOT_MUNICIPALITY_ID }),
      /Forbidden/
    );

    // Ujjain admin only sees Ujjain issues when no filter is passed
    const ujjainAdminIssues = civicIssuesService.getIssues(UJJAIN_ADMIN_EMAIL);
    assert.ok(ujjainAdminIssues.length >= 1);
    assert.ok(
      ujjainAdminIssues.every((i) => i.municipalityId === UJJAIN_ID),
      'Ujjain admin must strictly see only Ujjain issues'
    );

    // Dewas admin cannot view an individual Ujjain issue by ID
    const ujjainIssueId = ujjainAdminIssues[0].issueId;
    assert.throws(
      () => civicIssuesService.getIssueById(ujjainIssueId, DEWAS_ADMIN),
      /Forbidden|Unauthorized/
    );

    // Dewas ward officer cannot access Ujjain issues
    assert.throws(
      () => civicIssuesService.getIssues(DEWAS_WARD_OFFICER, { municipalityId: UJJAIN_ID }),
      /Forbidden/
    );

    // Platform Super Admin can access both municipalities
    const superAdminUjjain = civicIssuesService.getIssues(SUPER_ADMIN, { municipalityId: UJJAIN_ID });
    assert.ok(superAdminUjjain.some((i) => i.issueId === ujjainIssueId));

    // Ward Monitoring Dashboard works for non-Dewas municipalities (no Dewas-only guard)
    const ujjainDashboard = civicWorkflowService.getWardMonitoringDashboard(UJJAIN_ADMIN_EMAIL, {
      municipalityId: UJJAIN_ID,
    });
    assert.equal(ujjainDashboard.municipalityId, UJJAIN_ID);
    assert.ok(ujjainDashboard.kpis.totalCitizenReports >= 1, 'Ujjain Ward Dashboard includes Ujjain citizen issues');
  });

  await runTest('9. Static UI verification: zero hardcoded DEWAS_45_WARDS in citizen modal, Segregate branding, safe storage disclosure', () => {
    const reportModalSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/modules/municipal/issues/CivicIssueReportModal.tsx'),
      'utf-8'
    );
    assert.ok(!reportModalSrc.includes('DEWAS_45_WARDS'), 'CivicIssueReportModal must not import DEWAS_45_WARDS');
    assert.ok(reportModalSrc.includes('listPublicMunicipalities'), 'CivicIssueReportModal loads municipalities dynamically');
    assert.ok(reportModalSrc.includes('listPublicMunicipalityWards'), 'CivicIssueReportModal loads wards dynamically');
    assert.ok(reportModalSrc.includes('Ward Unknown / Unassigned'), 'Ward Unknown / Unassigned option present');

    const transparencyModalSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/modules/municipal/intelligence/PublicTransparencyDashboardModal.tsx'),
      'utf-8'
    );
    assert.ok(
      transparencyModalSrc.includes(
        'No citizen reports have been submitted yet. Submit a report to help demonstrate how civic waste issues can be tracked and resolved.'
      ),
      'Exact citizen empty-state message present'
    );
    assert.ok(!transparencyModalSrc.includes('municipal_pilot_store.json'), 'No internal store filename in public UI');

    const topBarSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/ui/components/TopBar.tsx'), 'utf-8');
    assert.ok(topBarSrc.includes('Segregate') && !topBarSrc.includes('SortWise'), 'TopBar uses Segregate branding');

    const privacyModalSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/modules/privacy/PrivacyNoticeModal.tsx'),
      'utf-8'
    );
    assert.ok(
      !privacyModalSrc.includes('municipal_pilot_store.json'),
      'PrivacyNoticeModal does not expose internal store filename to citizens'
    );
  });

  // Live HTTP Endpoint Tests (runs against running server on port 3000)
  await runTest('10. Live HTTP: GET /api/public/municipalities and /:municipalityId/wards return sanitized directories', async () => {
    const muniRes = await fetch(`${SERVER_BASE_URL}/api/public/municipalities`);
    assert.equal(muniRes.status, 200);
    const muniJson: any = await muniRes.json();
    assert.ok(Array.isArray(muniJson.municipalities) && muniJson.municipalities.length >= 1);
    assert.equal(muniJson.defaultMunicipalityId, DEFAULT_PILOT_MUNICIPALITY_ID);
    const muniStr = JSON.stringify(muniJson);
    assert.ok(!muniStr.includes('@'), 'Public municipality directory must never leak staff emails');
    assert.ok(!muniStr.includes('updateHistory'), 'Public municipality directory must never leak internal audit history');

    const wardsRes = await fetch(
      `${SERVER_BASE_URL}/api/public/municipalities/${DEFAULT_PILOT_MUNICIPALITY_ID}/wards`
    );
    assert.equal(wardsRes.status, 200);
    const wardsJson: any = await wardsRes.json();
    assert.equal(wardsJson.wards.length, 45, 'Dewas public ward directory returns 45 active wards');
    const wardsStr = JSON.stringify(wardsJson);
    assert.ok(!wardsStr.includes('assignedOfficer'), 'Public ward directory excludes staff assignments');

    const badWardsRes = await fetch(`${SERVER_BASE_URL}/api/public/municipalities/unknown-city-404/wards`);
    assert.equal(badWardsRes.status, 404, 'Unknown municipality returns HTTP 404');
  });

  await runTest('11. Live HTTP: POST /api/municipal/issues validates municipality+ward and returns tracking with municipalityName', async () => {
    // Reject invalid ward for Dewas
    const badRes = await fetch(`${SERVER_BASE_URL}/api/municipal/issues`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        municipalityId: DEFAULT_PILOT_MUNICIPALITY_ID,
        category: 'OPEN_WASTE_DUMPING',
        title: 'Invalid ward 999 test',
        description: 'Should fail backend validation.',
        wasteCategory: 'mixed',
        wardNumber: 999,
        reportingEntityType: 'CITIZEN_HOUSEHOLD',
      }),
    });
    assert.equal(badRes.status, 400, 'Invalid municipality-ward combination rejected with HTTP 400');

    // Submit valid anonymous report with Ward Unknown / Unassigned
    const okRes = await fetch(`${SERVER_BASE_URL}/api/municipal/issues`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        municipalityId: DEFAULT_PILOT_MUNICIPALITY_ID,
        category: 'MISSED_DOOR_TO_DOOR_COLLECTION',
        title: 'Anonymous unassigned ward integration check',
        description: 'Testing live HTTP anonymous reporting with unassigned ward.',
        wasteCategory: 'wet',
        wardNumber: null,
        locality: 'Near Community Park Gate',
        reportingEntityType: 'CITIZEN_HOUSEHOLD',
      }),
    });
    assert.equal(okRes.status, 201, 'Valid citizen report succeeds with HTTP 201');
    const created: any = await okRes.json();
    assert.equal(created.tracking.municipalityId, DEFAULT_PILOT_MUNICIPALITY_ID);
    assert.equal(created.tracking.municipalityName, 'Dewas Municipal Corporation');
    assert.equal(created.tracking.wardNumber, null);

    // Track via private token
    const trackRes = await fetch(`${SERVER_BASE_URL}/api/municipal/issues/track`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ issueId: created.issueId, trackingToken: created.trackingToken }),
    });
    assert.equal(trackRes.status, 200);
    const tracked: any = await trackRes.json();
    assert.equal(tracked.tracking.municipalityName, 'Dewas Municipal Corporation');
  });

  await runTest('12. Live HTTP: GET /api/public/transparency returns citizen-safe storage disclosure, 4 streams, zero PII', async () => {
    const res = await fetch(
      `${SERVER_BASE_URL}/api/public/transparency?mode=LIVE_NON_SIMULATED&municipalityId=${DEFAULT_PILOT_MUNICIPALITY_ID}`
    );
    assert.equal(res.status, 200);
    const body: any = await res.json();
    assert.equal(
      body.persistenceNotice,
      'This demonstration uses local server storage. It is not connected to a production municipal data system.'
    );
    assert.equal(body.transparency.municipalityId, DEFAULT_PILOT_MUNICIPALITY_ID);
    assert.equal(body.transparency.swmAwarenessGuidance.length, 4);

    const serialized = JSON.stringify(body);
    assert.ok(!serialized.includes('municipal_pilot_store.json'), 'No internal filename leaked');
    assert.ok(!serialized.includes('trk-'), 'No tracking tokens leaked');
    assert.ok(!serialized.includes('@dmcdewas.in'), 'No staff emails leaked');

    // Unknown municipality returns 404
    const badMuni = await fetch(`${SERVER_BASE_URL}/api/public/transparency?municipalityId=does-not-exist`);
    assert.equal(badMuni.status, 404);
  });

  // Cleanup temp directory
  fs.rmSync(tempDir, { recursive: true, force: true });

  console.log(`\nSUMMARY: ${passed} passed, ${failed} failed.\n`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
