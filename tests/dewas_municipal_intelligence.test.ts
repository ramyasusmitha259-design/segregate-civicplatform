/**
 * Stage 3E: Dewas Municipal Waste Intelligence Dashboard — Automated Test Suite (20 Required Tests).
 *
 * Covers Section 17 verification requirements:
 *  1. Municipal dashboard data aggregation
 *  2. Product analytics vs municipal intelligence separation
 *  3. Ward-level jurisdiction restrictions
 *  4. Role-specific dashboard access
 *  5. Data classification separation
 *  6. Historical data labelling
 *  7. Simulated sandbox separation
 *  8. Empty-data handling
 *  9. Minimum aggregation threshold (>= 10 unique consented contributors)
 * 10. Ward comparison calculations
 * 11. Civic issue metrics & evidence-gated hotspots
 * 12. Field inspection metrics (submitted vs verified)
 * 13. Waste category aggregation (7 SWM 2026 streams)
 * 14. Resolution-time calculations with missing/invalid timestamps
 * 15. Prevention of unverified tonnage calculations
 * 16. Data quality indicators & structural gaps
 * 17. Public transparency privacy filtering
 * 18. Recommendation evidence traceability & advisory disclaimer
 * 19. Exclusion of private citizen information from municipal intelligence
 * 20. Preservation of existing analytics & municipal modules (Stages 2B, 3A, 3B, 3C, 3D)
 */

import assert from 'node:assert/strict';
import { municipalIntelligenceService } from '../src/core/services/MunicipalIntelligenceService';
import { municipalDataRegistry } from '../src/core/services/MunicipalDataRegistry';
import {
  municipalAdministration,
  AUTHORIZED_PLATFORM_OWNER_EMAIL,
} from '../src/core/services/MunicipalAdministrationService';
import { wardOperations } from '../src/modules/municipal/operations/WardOperationsService';
import { civicIssuesService } from '../src/modules/municipal/issues/CivicIssuesService';
import { computeAnalyticsReport } from '../src/core/services/AnalyticsAggregator';
import {
  ConsentedHouseholdActivityRecord,
  MINIMUM_HOUSEHOLD_AGGREGATION_THRESHOLD,
} from '../src/core/types/intelligence';

const OWNER_EMAIL = AUTHORIZED_PLATFORM_OWNER_EMAIL;
const MUNICIPAL_ADMIN_EMAIL = 'nodal.swm@dmcdewas.in';
const WARD_OFFICER_Z1_EMAIL = 'officer.zone1@dmcdewas.in'; // Wards 1..6
const SANITARY_INSPECTOR_W1_EMAIL = 'si.alkapuri@dmcdewas.in'; // Ward 1 only
const CITIZEN_EMAIL = 'citizen.dewas.tester@example.com';

let passed = 0;
let failed = 0;

function runTest(name: string, fn: () => void) {
  try {
    fn();
    console.log(`✅ [PASS] ${name}`);
    passed++;
  } catch (err: any) {
    console.error(`❌ [FAIL] ${name}`);
    console.error(`   ↳ ${err?.message || err}`);
    failed++;
  }
}

function resetAllModulesToCleanSeed() {
  municipalDataRegistry.initialize();
  municipalAdministration.initialize();
  municipalAdministration.resetToDefaultPilotState(OWNER_EMAIL);
  wardOperations.initialize();
  wardOperations.resetToBaselineSeed(OWNER_EMAIL);
  civicIssuesService.initialize();
  civicIssuesService.resetToBaselineSeed(OWNER_EMAIL);
}

function makeConsentedActivity(
  count: number,
  wardNumber: number | null,
  prefix = 'anon-key',
  consented = true,
  activityType: 'AI_SCAN' | 'HOUSEHOLD_SORTING_ACTION' = 'HOUSEHOLD_SORTING_ACTION'
): ConsentedHouseholdActivityRecord[] {
  return Array.from({ length: count }, (_, idx) => ({
    recordId: `rec-${prefix}-${idx + 1}`,
    anonymousContributorKey: `hash_${prefix}_user_${idx + 1}`,
    timestamp: new Date(Date.now() - idx * 3600_000).toISOString(),
    voluntaryWardNumber: wardNumber,
    wasteCategory: idx % 2 === 0 ? 'wet' : 'dry',
    sourceClassification: activityType === 'AI_SCAN' ? 'AI_OBSERVED' : 'CITIZEN_REPORTED',
    activityType,
    consentedForMunicipalAggregation: consented,
  }));
}

console.log('\n=======================================================================');
console.log('Stage 3E — Dewas Municipal Waste Intelligence Automated Verification');
console.log('=======================================================================\n');

// ---------------------------------------------------------------------------
// TEST 1: Municipal dashboard data aggregation
// ---------------------------------------------------------------------------
runTest('1. Municipal dashboard data aggregation consolidates Stage 3A/3B/3C/3D distinctly', () => {
  resetAllModulesToCleanSeed();
  const bundle = municipalIntelligenceService.getMunicipalIntelligence(OWNER_EMAIL, {
    mode: 'SIMULATED_SANDBOX',
  });

  assert.equal(bundle.municipalityName, 'Dewas Municipal Corporation');
  assert.equal(bundle.overview.totalRegisteredWards, 45);
  assert.equal(bundle.overview.accessibleWardsCount, 45);
  assert.ok(bundle.overview.totalFieldInspections >= 6, 'Should aggregate seeded Stage 3C inspections');
  assert.ok(bundle.overview.totalCivicIssues >= 6, 'Should aggregate seeded Stage 3D civic issues');
  assert.ok(bundle.overview.datasetsSummary.length >= 3, 'Should aggregate Stage 3A datasets');
  assert.ok(bundle.overview.wardsWithOperationalRecordsCount > 0, 'Should count wards with operational records');
  assert.ok(bundle.demonstrationDisclaimer.toLowerCase().includes('not officially adopted'));
});

// ---------------------------------------------------------------------------
// TEST 2: Product analytics vs municipal intelligence separation
// ---------------------------------------------------------------------------
runTest('2. Product analytics and municipal intelligence remain strictly separated', () => {
  resetAllModulesToCleanSeed();
  const municipalBundle = municipalIntelligenceService.getMunicipalIntelligence(OWNER_EMAIL, {
    mode: 'SIMULATED_SANDBOX',
  });
  const productReport = computeAnalyticsReport(
    [
      {
        eventId: 'evt-1',
        eventName: 'scan_started',
        clientTimestamp: Date.now(),
        sessionId: 'sess-1',
        language: 'en',
        payload: {},
      } as any,
      {
        eventId: 'evt-2',
        eventName: 'scan_succeeded',
        clientTimestamp: Date.now() + 500,
        sessionId: 'sess-1',
        language: 'en',
        payload: { category: 'wet', confidence: 0.9 },
      } as any,
    ],
    OWNER_EMAIL
  );

  // Municipal bundle must NOT contain product funnel / retention / step duration fields
  assert.equal((municipalBundle as any).funnel, undefined);
  assert.equal((municipalBundle as any).stepDurations, undefined);
  assert.equal((municipalBundle as any).featureUsage, undefined);
  assert.equal((municipalBundle as any).aiQuality, undefined);

  // Product report must NOT contain municipal ward intelligence or hotspot fields
  assert.equal((productReport as any).wardEquity, undefined);
  assert.equal((productReport as any).issuesAndHotspots, undefined);
  assert.equal((productReport as any).fieldOperations, undefined);
  assert.equal((productReport as any).decisionSupport, undefined);
});

// ---------------------------------------------------------------------------
// TEST 3: Ward-level jurisdiction restrictions
// ---------------------------------------------------------------------------
runTest('3. Ward-level jurisdiction restrictions enforce Ward Officer (1-6) and SI (Ward 1) boundaries', () => {
  resetAllModulesToCleanSeed();

  // Zone 1 Ward Officer: Wards 1..6 only
  const z1Bundle = municipalIntelligenceService.getMunicipalIntelligence(WARD_OFFICER_Z1_EMAIL, {
    mode: 'SIMULATED_SANDBOX',
  });
  assert.equal(z1Bundle.overview.accessibleWardsCount, 6);
  assert.equal(z1Bundle.wardEquity.wards.length, 6);
  for (const w of z1Bundle.wardEquity.wards) {
    assert.ok(w.wardNumber >= 1 && w.wardNumber <= 6, `Ward Officer saw out-of-scope ward ${w.wardNumber}`);
  }

  // Attempting to filter out-of-jurisdiction Ward 14 must throw
  assert.throws(
    () =>
      municipalIntelligenceService.getMunicipalIntelligence(WARD_OFFICER_Z1_EMAIL, {
        mode: 'SIMULATED_SANDBOX',
        wardNumber: 14,
      }),
    /Unauthorized/i
  );

  // Attempting to filter UNASSIGNED ward must throw for Ward Officer
  assert.throws(
    () =>
      municipalIntelligenceService.getMunicipalIntelligence(WARD_OFFICER_Z1_EMAIL, {
        mode: 'SIMULATED_SANDBOX',
        wardNumber: 'UNASSIGNED',
      }),
    /Unauthorized/i
  );

  // Ward 1 Sanitary Inspector: Ward 1 only
  const siBundle = municipalIntelligenceService.getMunicipalIntelligence(SANITARY_INSPECTOR_W1_EMAIL, {
    mode: 'SIMULATED_SANDBOX',
  });
  assert.equal(siBundle.overview.accessibleWardsCount, 1);
  assert.equal(siBundle.wardEquity.wards.length, 1);
  assert.equal(siBundle.wardEquity.wards[0].wardNumber, 1);

  assert.throws(
    () =>
      municipalIntelligenceService.getMunicipalIntelligence(SANITARY_INSPECTOR_W1_EMAIL, {
        mode: 'SIMULATED_SANDBOX',
        wardNumber: 2,
      }),
    /Unauthorized/i
  );
});

// ---------------------------------------------------------------------------
// TEST 4: Role-specific dashboard access
// ---------------------------------------------------------------------------
runTest('4. Role-specific dashboard access permits authorized staff and denies CITIZEN', () => {
  resetAllModulesToCleanSeed();

  for (const staffEmail of [
    OWNER_EMAIL,
    MUNICIPAL_ADMIN_EMAIL,
    WARD_OFFICER_Z1_EMAIL,
    SANITARY_INSPECTOR_W1_EMAIL,
  ]) {
    const res = municipalIntelligenceService.getMunicipalIntelligence(staffEmail, {
      mode: 'LIVE_NON_SIMULATED',
    });
    assert.ok(res.overview, `Expected intelligence overview for ${staffEmail}`);
  }

  // Citizen must be strictly denied from internal municipal intelligence
  assert.throws(
    () =>
      municipalIntelligenceService.getMunicipalIntelligence(CITIZEN_EMAIL, {
        mode: 'LIVE_NON_SIMULATED',
      }),
    /Forbidden/i
  );
  assert.throws(
    () =>
      municipalIntelligenceService.getMunicipalIntelligence(CITIZEN_EMAIL, {
        mode: 'SIMULATED_SANDBOX',
      }),
    /Forbidden/i
  );
});

// ---------------------------------------------------------------------------
// TEST 5: Data classification separation
// ---------------------------------------------------------------------------
runTest('5. Data classifications (CITIZEN_REPORTED, AI_OBSERVED, VERIFIED_OFFICIAL, HISTORICAL_OFFICIAL, SIMULATED) stay separated', () => {
  resetAllModulesToCleanSeed();

  // Submit 1 live citizen issue in Ward 1
  civicIssuesService.submitIssue({
    wardNumber: 1,
    locality: 'Near Alkapuri Square Bus Stop',
    category: 'MISSED_DOOR_TO_DOOR_COLLECTION',
    wasteCategory: 'wet',
    title: 'Missed morning pickup in Alkapuri lane',
    description: 'Door-to-door wet waste vehicle skipped Lane 3 today morning.',
    reportingEntityType: 'CITIZEN_HOUSEHOLD',
  });

  // Add consented AI_OBSERVED & CITIZEN_REPORTED household activities
  const activity = [
    ...makeConsentedActivity(3, 1, 'ai', true, 'AI_SCAN'),
    ...makeConsentedActivity(2, 1, 'hh', true, 'HOUSEHOLD_SORTING_ACTION'),
  ];

  const liveBundle = municipalIntelligenceService.getMunicipalIntelligence(
    OWNER_EMAIL,
    { mode: 'LIVE_NON_SIMULATED' },
    activity
  );

  assert.equal(liveBundle.overview.classificationBreakdown.SIMULATED, 0, 'Live mode must have 0 SIMULATED');
  assert.equal(liveBundle.overview.citizenReportedIssuesCount, 1);
  assert.equal(liveBundle.overview.simulatedIssuesCount, 0);
  assert.equal(liveBundle.wasteComposition.sourceDistribution.aiObserved, 3);
  assert.equal(liveBundle.wasteComposition.sourceDistribution.citizenReported, 3); // 1 citizen issue + 2 consented citizen actions
  assert.equal(liveBundle.wasteComposition.sourceDistribution.simulated, 0);
});

// ---------------------------------------------------------------------------
// TEST 6: Historical data labelling
// ---------------------------------------------------------------------------
runTest('6. Historical official datasets (DEP 2021) carry explicit HISTORICAL_OFFICIAL labels and disclaimers', () => {
  resetAllModulesToCleanSeed();
  const bundle = municipalIntelligenceService.getMunicipalIntelligence(OWNER_EMAIL, {
    mode: 'LIVE_NON_SIMULATED',
  });

  const histDs = bundle.overview.datasetsSummary.find((d) => d.dataClassification === 'HISTORICAL_OFFICIAL');
  assert.ok(histDs, 'Historical DEP 2021 dataset must be listed');
  assert.equal(histDs.isHistorical, true);
  assert.ok(histDs.warnings.some((w) => w.toLowerCase().includes('historical') || w.includes('2021')));

  const baseline = bundle.wasteComposition.historicalOfficialBaseline;
  assert.equal(baseline.available, true);
  assert.ok(baseline.reportingPeriod.includes('2021'));
  assert.ok(baseline.disclaimer.toLowerCase().includes('historical'));
  assert.ok(baseline.zones.length > 0);
  for (const z of baseline.zones) {
    assert.equal(z.dataClassification, 'HISTORICAL_OFFICIAL');
  }
});

// ---------------------------------------------------------------------------
// TEST 7: Simulated sandbox separation
// ---------------------------------------------------------------------------
runTest('7. Simulated sandbox excludes live citizen records and Live mode excludes simulated records', () => {
  resetAllModulesToCleanSeed();

  // Create a live citizen issue
  civicIssuesService.submitIssue({
    wardNumber: 3,
    locality: 'Station Road Market Gate',
    category: 'OVERFLOWING_COMMUNITY_BINS',
    wasteCategory: 'dry',
    title: 'Live citizen report in Ward 3',
    description: 'Community dry waste bin overflowing near market entrance.',
    reportingEntityType: 'SHOP_MARKET',
  });

  const liveBundle = municipalIntelligenceService.getMunicipalIntelligence(OWNER_EMAIL, {
    mode: 'LIVE_NON_SIMULATED',
  });
  assert.equal(liveBundle.overview.totalCivicIssues, 1);
  assert.equal(liveBundle.overview.citizenReportedIssuesCount, 1);
  assert.equal(liveBundle.overview.simulatedIssuesCount, 0);
  assert.equal(liveBundle.overview.totalFieldInspections, 0);

  const simBundle = municipalIntelligenceService.getMunicipalIntelligence(OWNER_EMAIL, {
    mode: 'SIMULATED_SANDBOX',
  });
  assert.equal(simBundle.overview.citizenReportedIssuesCount, 0, 'Simulated sandbox must not mix live citizen issues');
  assert.ok(simBundle.overview.simulatedIssuesCount >= 6);
  assert.ok(simBundle.overview.totalFieldInspections >= 6);
});

// ---------------------------------------------------------------------------
// TEST 8: Empty-data handling
// ---------------------------------------------------------------------------
runTest('8. Live mode handles zero live operational records honestly without inventing metrics', () => {
  resetAllModulesToCleanSeed();

  const liveBundle = municipalIntelligenceService.getMunicipalIntelligence(OWNER_EMAIL, {
    mode: 'LIVE_NON_SIMULATED',
  });

  assert.equal(liveBundle.overview.hasLiveOperationalRecords, false);
  assert.equal(liveBundle.overview.totalFieldInspections, 0);
  assert.equal(liveBundle.overview.totalCivicIssues, 0);
  assert.equal(liveBundle.overview.averageResolutionHours, null);
  assert.equal(liveBundle.overview.consentedHouseholdActionsCount, 0);
  assert.equal(liveBundle.issuesAndHotspots.hotspotSignals.length, 0);
  assert.ok(
    liveBundle.wardEquity.wards.every((w) => w.dataCoverageStatus === 'NO_RECORDS'),
    'All wards should show NO_RECORDS when no live records exist'
  );
});

// ---------------------------------------------------------------------------
// TEST 9: Minimum aggregation threshold (>= 10 unique consented contributors)
// ---------------------------------------------------------------------------
runTest('9. Ward-level household stats are suppressed below 10 contributors and revealed at >= 10', () => {
  resetAllModulesToCleanSeed();
  assert.equal(MINIMUM_HOUSEHOLD_AGGREGATION_THRESHOLD, 10);

  // 9 unique consented contributors + 5 non-consented contributors in Ward 1 -> MUST suppress
  const nineConsentedPlusNonConsented: ConsentedHouseholdActivityRecord[] = [
    ...makeConsentedActivity(9, 1, 'w1-ok', true, 'HOUSEHOLD_SORTING_ACTION'),
    ...makeConsentedActivity(5, 1, 'w1-noconsent', false, 'HOUSEHOLD_SORTING_ACTION'),
  ];

  const suppressedBundle = municipalIntelligenceService.getMunicipalIntelligence(
    OWNER_EMAIL,
    { mode: 'LIVE_NON_SIMULATED' },
    nineConsentedPlusNonConsented
  );
  const ward1Suppressed = suppressedBundle.wardEquity.wards.find((w) => w.wardNumber === 1)!;
  assert.equal(ward1Suppressed.householdParticipationAvailable, false);
  assert.equal(ward1Suppressed.householdSortingActionsCount, null);
  assert.equal(ward1Suppressed.householdContributorsCount, 0, 'Must not leak exact sub-threshold count');
  assert.ok(ward1Suppressed.householdSuppressionNotice?.includes('10'));

  const suppressedPublic = municipalIntelligenceService.getPublicTransparencyDashboard(
    'LIVE_NON_SIMULATED',
    nineConsentedPlusNonConsented
  );
  assert.equal(suppressedPublic.wardProgressEligibleWards.length, 0);
  assert.ok(suppressedPublic.suppressedWardsCount >= 1);

  // Add 10th unique consented contributor in Ward 1 -> MUST reveal
  const tenConsented = makeConsentedActivity(10, 1, 'w1-ten', true, 'HOUSEHOLD_SORTING_ACTION');
  const revealedBundle = municipalIntelligenceService.getMunicipalIntelligence(
    OWNER_EMAIL,
    { mode: 'LIVE_NON_SIMULATED' },
    tenConsented
  );
  const ward1Revealed = revealedBundle.wardEquity.wards.find((w) => w.wardNumber === 1)!;
  assert.equal(ward1Revealed.householdParticipationAvailable, true);
  assert.equal(ward1Revealed.householdSortingActionsCount, 10);
  assert.equal(ward1Revealed.householdContributorsCount, 10);
  assert.equal(ward1Revealed.householdSuppressionNotice, null);

  const revealedPublic = municipalIntelligenceService.getPublicTransparencyDashboard(
    'LIVE_NON_SIMULATED',
    tenConsented
  );
  assert.equal(revealedPublic.wardProgressEligibleWards.length, 1);
  assert.equal(revealedPublic.wardProgressEligibleWards[0].wardNumber, 1);
  assert.equal(revealedPublic.wardProgressEligibleWards[0].consentedHouseholdActionsCount, 10);
});

// ---------------------------------------------------------------------------
// TEST 10: Ward comparison calculations
// ---------------------------------------------------------------------------
runTest('10. Ward comparison table preserves 45 wards, non-ranked order, provisional badges, and GIS notice', () => {
  resetAllModulesToCleanSeed();
  const bundle = municipalIntelligenceService.getMunicipalIntelligence(MUNICIPAL_ADMIN_EMAIL, {
    mode: 'SIMULATED_SANDBOX',
  });

  assert.equal(bundle.wardEquity.wards.length, 45);
  assert.equal(bundle.wardEquity.verifiedGisBoundariesAvailable, false);
  assert.ok(bundle.wardEquity.gisUnavailableNotice.toLowerCase().includes('gis'));
  assert.ok(bundle.wardEquity.equityDisclaimer.toLowerCase().includes('never rank'));

  // Must remain ordered by wardNumber (1..45), never ranked by raw complaint volume
  for (let i = 0; i < 45; i++) {
    assert.equal(bundle.wardEquity.wards[i].wardNumber, i + 1);
  }
  assert.ok(
    bundle.wardEquity.wards.some((w) => w.isProvisionalMapping),
    'Provisional ward identifier status must be surfaced'
  );
});

// ---------------------------------------------------------------------------
// TEST 11: Civic issue metrics & evidence-gated hotspot labels
// ---------------------------------------------------------------------------
runTest('11. Civic issue metrics and hotspot labels never promote unverified citizen reports to official hotspots', () => {
  resetAllModulesToCleanSeed();

  // Submit 3 live citizen reports in Ward 4 without any verified municipal inspection
  for (let i = 1; i <= 3; i++) {
    civicIssuesService.submitIssue({
      wardNumber: 4,
      locality: 'Subhash Chowk Lane 2',
      category: 'OPEN_WASTE_DUMPING',
      wasteCategory: 'mixed',
      title: `Repeated citizen dumping report #${i}`,
      description: 'Open mixed waste pile observed near corner transformer.',
      reportingEntityType: 'CITIZEN_HOUSEHOLD',
    });
  }

  const liveBundle = municipalIntelligenceService.getMunicipalIntelligence(OWNER_EMAIL, {
    mode: 'LIVE_NON_SIMULATED',
  });
  assert.equal(liveBundle.issuesAndHotspots.totalIssues, 3);
  assert.equal(liveBundle.issuesAndHotspots.citizenReportedCount, 3);
  assert.equal(liveBundle.issuesAndHotspots.pendingCount, 3);
  assert.ok(liveBundle.issuesAndHotspots.hotspotSignals.length >= 1);

  const signal = liveBundle.issuesAndHotspots.hotspotSignals.find((s) => s.wardNumber === 4)!;
  assert.ok(signal, 'Expected Ward 4 hotspot signal');
  assert.notEqual(
    signal.evidenceLabel,
    'VERIFIED_MUNICIPAL_HOTSPOT',
    'Unverified citizen reports must NEVER be labeled VERIFIED_MUNICIPAL_HOTSPOT'
  );
  assert.equal(signal.evidenceLabel, 'REPEATED_CITIZEN_REPORTS');
  assert.ok(liveBundle.issuesAndHotspots.geolocationNotice.toLowerCase().includes('gps'));
});

// ---------------------------------------------------------------------------
// TEST 12: Field inspection metrics (submitted vs verified)
// ---------------------------------------------------------------------------
runTest('12. Field inspection metrics distinguish inspector-submitted vs independently verified outcomes', () => {
  resetAllModulesToCleanSeed();
  const simBundle = municipalIntelligenceService.getMunicipalIntelligence(OWNER_EMAIL, {
    mode: 'SIMULATED_SANDBOX',
  });

  const ops = simBundle.fieldOperations;
  assert.ok(ops.totalInspections >= 6);
  assert.equal(
    ops.verifiedOfficialCount,
    0,
    'Simulated inspections must NEVER be counted as VERIFIED_OFFICIAL'
  );
  assert.ok(ops.awaitingReviewCount >= 1, 'Seed should contain inspections awaiting review');
  assert.ok(simBundle.overview.inspectionsReviewed >= 1, 'Seed should contain reviewed simulated inspections');
  assert.ok(ops.efficiencyDenominatorNotice.toLowerCase().includes('denominator'));
  assert.ok(ops.byCategory.length > 0);
  assert.ok(ops.byWard.length > 0);

  // Now submit & independently verify a non-simulated field inspection and verify it shows as VERIFIED_OFFICIAL
  const created = wardOperations.submitInspection(
    {
      wardNumber: 1,
      category: 'DOOR_TO_DOOR_COLLECTION',
      observationDetails: 'Morning segregated tipper arrived on time in Alkapuri.',
      wasteCategory: 'wet',
      collectionStatus: 'COLLECTION_COMPLETED',
      segregationStatus: 'FULL_SOURCE_SEGREGATION',
      severity: 'LOW',
      inspectorRemarks: 'Routine check passed.',
    },
    SANITARY_INSPECTOR_W1_EMAIL
  );
  // Mark stored record as non-simulated live observation for verification test
  const storedInsp = wardOperations
    .getInspections(OWNER_EMAIL)
    .find((i) => i.inspectionId === created.inspectionId)!;
  storedInsp.isSimulated = false;
  storedInsp.dataClassification = 'CITIZEN_REPORTED';

  const beforeVerify = municipalIntelligenceService.getMunicipalIntelligence(OWNER_EMAIL, {
    mode: 'LIVE_NON_SIMULATED',
  });
  assert.equal(beforeVerify.fieldOperations.totalInspections, 1);
  assert.equal(beforeVerify.fieldOperations.verifiedOfficialCount, 0);

  wardOperations.reviewInspection(
    created.inspectionId,
    'APPROVE_VERIFY',
    'Verified against supervisor beat sheet.',
    MUNICIPAL_ADMIN_EMAIL
  );
  const afterVerify = municipalIntelligenceService.getMunicipalIntelligence(OWNER_EMAIL, {
    mode: 'LIVE_NON_SIMULATED',
  });
  assert.equal(afterVerify.fieldOperations.verifiedOfficialCount, 1);
  assert.equal(afterVerify.fieldOperations.collectionCompletedVerified, 1);
});

// ---------------------------------------------------------------------------
// TEST 13: Waste category aggregation (7 SWM 2026 streams)
// ---------------------------------------------------------------------------
runTest('13. Waste composition aggregates all 7 SWM 2026 streams separated by source classification', () => {
  resetAllModulesToCleanSeed();
  const simBundle = municipalIntelligenceService.getMunicipalIntelligence(OWNER_EMAIL, {
    mode: 'SIMULATED_SANDBOX',
  });

  assert.equal(simBundle.wasteComposition.categories.length, 7);
  const categoryKeys = simBundle.wasteComposition.categories.map((c) => c.category);
  for (const expected of ['wet', 'dry', 'sanitary', 'domestic_hazardous', 'special_care', 'mixed', 'unclassified']) {
    assert.ok(categoryKeys.includes(expected as any), `Missing SWM stream '${expected}'`);
  }
  const totalObs = simBundle.wasteComposition.categories.reduce((sum, c) => sum + c.totalObservationsCount, 0);
  assert.ok(totalObs > 0, 'Simulated sandbox should have waste category observations');
});

// ---------------------------------------------------------------------------
// TEST 14: Resolution-time calculations with missing/invalid timestamps
// ---------------------------------------------------------------------------
runTest('14. Resolution-time calculation handles valid durations and safely excludes missing/corrupt timestamps', () => {
  resetAllModulesToCleanSeed();

  // Create 2 live issues and resolve both
  const issueA = civicIssuesService.submitIssue({
    wardNumber: 1,
    locality: 'Alkapuri Park Gate',
    category: 'MISSED_DOOR_TO_DOOR_COLLECTION',
    wasteCategory: 'wet',
    title: 'Valid timestamp resolution test',
    description: 'Testing exact 12-hour resolution calculation.',
    reportingEntityType: 'CITIZEN_HOUSEHOLD',
  });
  const issueB = civicIssuesService.submitIssue({
    wardNumber: 1,
    locality: 'Alkapuri Lane 7',
    category: 'OVERFLOWING_COMMUNITY_BINS',
    wasteCategory: 'dry',
    title: 'Corrupt timestamp resolution test',
    description: 'Testing safe exclusion of missing or inverted timestamps.',
    reportingEntityType: 'CITIZEN_HOUSEHOLD',
  });

  // Transition both through valid workflow to RESOLVED
  for (const id of [issueA.issueId, issueB.issueId]) {
    civicIssuesService.transitionStatus(id, 'UNDER_REVIEW', 'Reviewed for test', OWNER_EMAIL);
    civicIssuesService.transitionStatus(id, 'ASSIGNED', 'Assigned for test', OWNER_EMAIL);
    civicIssuesService.transitionStatus(id, 'ACTION_INITIATED', 'Crew dispatched', OWNER_EMAIL);
    civicIssuesService.transitionStatus(id, 'RESOLVED', 'Cleared and closed', OWNER_EMAIL);
  }

  // Manipulate timestamps on the live records in memory to test exact math & exclusion
  const allLive = civicIssuesService.getIssues(OWNER_EMAIL, { dataClassification: 'CITIZEN_REPORTED' });
  const recA = allLive.find((i) => i.issueId === issueA.issueId)!;
  const recB = allLive.find((i) => i.issueId === issueB.issueId)!;

  // Exact 12.0 hours on issueA
  recA.submittedAt = '2026-05-01T06:00:00.000Z';
  recA.resolutionDetails = {
    resolvedAt: '2026-05-01T18:00:00.000Z',
    resolvedByEmail: OWNER_EMAIL,
    resolvedByRole: 'PLATFORM_OWNER',
    resolutionSummary: 'Cleared',
    operationalActionTaken: 'Dispatched morning tipper',
  };

  // Corrupt/missing resolvedAt on issueB
  recB.submittedAt = '2026-05-01T06:00:00.000Z';
  recB.resolutionDetails = {
    resolvedAt: 'INVALID_TIMESTAMP',
    resolvedByEmail: OWNER_EMAIL,
    resolvedByRole: 'PLATFORM_OWNER',
    resolutionSummary: 'Cleared',
    operationalActionTaken: 'Manual clearance',
  };

  const liveBundle = municipalIntelligenceService.getMunicipalIntelligence(OWNER_EMAIL, {
    mode: 'LIVE_NON_SIMULATED',
  });

  assert.equal(liveBundle.issuesAndHotspots.resolvedCount, 2);
  assert.equal(liveBundle.issuesAndHotspots.resolutionTimeSampleSize, 1);
  assert.equal(liveBundle.issuesAndHotspots.resolutionTimeExcludedCount, 1);
  assert.equal(liveBundle.issuesAndHotspots.averageResolutionHours, 12);
  assert.equal(Number.isNaN(liveBundle.issuesAndHotspots.averageResolutionHours), false);
});

// ---------------------------------------------------------------------------
// TEST 15: Prevention of unverified tonnage calculations
// ---------------------------------------------------------------------------
runTest('15. Prevents unverified kg/tonne fabrication from scan, issue, or inspection counts', () => {
  resetAllModulesToCleanSeed();
  const simBundle = municipalIntelligenceService.getMunicipalIntelligence(OWNER_EMAIL, {
    mode: 'SIMULATED_SANDBOX',
  });

  assert.equal(simBundle.wasteComposition.tonnageConversionPrevented, true);
  assert.ok(simBundle.wasteComposition.tonnageIntegrityNotice.toLowerCase().includes('never extrapolated'));
  assert.ok(simBundle.wasteComposition.provenance.unit.toLowerCase().includes('no kg/tonne'));

  // None of the category observation breakdown items may invent weight/kg/tonne fields
  for (const cat of simBundle.wasteComposition.categories) {
    assert.equal((cat as any).estimatedKg, undefined);
    assert.equal((cat as any).estimatedTonnes, undefined);
    assert.equal((cat as any).tpd, undefined);
  }
});

// ---------------------------------------------------------------------------
// TEST 16: Data quality indicators & structural gaps
// ---------------------------------------------------------------------------
runTest('16. Data quality panel reports dataset classifications, missing wards, bad timestamps, and structural gaps', () => {
  resetAllModulesToCleanSeed();

  // Add an unassigned-ward live citizen issue
  civicIssuesService.submitIssue({
    wardNumber: null,
    locality: 'Near Industrial Area Bypass',
    category: 'MIXED_WASTE_COLLECTION',
    wasteCategory: 'mixed',
    title: 'Unassigned ward report',
    description: 'Citizen did not know exact ward number.',
    reportingEntityType: 'CITIZEN_HOUSEHOLD',
  });

  const liveBundle = municipalIntelligenceService.getMunicipalIntelligence(OWNER_EMAIL, {
    mode: 'LIVE_NON_SIMULATED',
  });

  const dq = liveBundle.dataQuality;
  assert.ok(dq.registeredDatasetsCount >= 3);
  assert.ok(dq.verifiedDatasetsCount >= 2);
  assert.ok(dq.historicalDatasetsCount >= 1);
  assert.equal(dq.recordsMissingWardCount, 1);
  assert.ok(dq.absenceOfReportsDisclaimer.toLowerCase().includes('must never be interpreted'));
  assert.ok(dq.dataGaps.some((g) => g.domain.toLowerCase().includes('gis')));
  assert.ok(dq.dataGaps.some((g) => g.domain.toLowerCase().includes('collection') || g.domain.toLowerCase().includes('denominator')));
});

// ---------------------------------------------------------------------------
// TEST 17: Public transparency privacy filtering
// ---------------------------------------------------------------------------
runTest('17. Public Transparency Dashboard strips all PII, remarks, tokens, photos, staff emails, and individual reports', () => {
  resetAllModulesToCleanSeed();

  const SECRET_NAME = 'Ramesh Sharma Secret Citizen';
  const SECRET_PHONE = '9826012345';
  const SECRET_EMAIL = 'ramesh.private.dewas@example.com';
  const SECRET_REMARK = 'CONFIDENTIAL_INTERNAL_SUPERVISOR_NOTE_999';
  const SECRET_TITLE = 'Unique Complaint Title At House 42B';
  const SECRET_PHOTO = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAA==';

  const submitted = civicIssuesService.submitIssue({
    wardNumber: 2,
    locality: 'House 42B Mendki Road',
    category: 'OPEN_WASTE_DUMPING',
    wasteCategory: 'mixed',
    title: SECRET_TITLE,
    description: 'Private description containing identifiable street context.',
    reportingEntityType: 'CITIZEN_HOUSEHOLD',
    contactInfo: {
      name: SECRET_NAME,
      phone: SECRET_PHONE,
      email: SECRET_EMAIL,
      followUpRequested: true,
      preferredMethod: 'PHONE',
    },
    supportingEvidence: {
      evidenceType: 'PHOTOGRAPHIC_EVIDENCE',
      caption: 'Front gate photo',
      fileUrlOrBase64: SECRET_PHOTO,
      mimeType: 'image/jpeg',
    },
  });

  civicIssuesService.addInternalRemark(submitted.issueId, SECRET_REMARK, OWNER_EMAIL);

  const publicLive = municipalIntelligenceService.getPublicTransparencyDashboard('LIVE_NON_SIMULATED');
  const publicSim = municipalIntelligenceService.getPublicTransparencyDashboard('SIMULATED_SANDBOX');

  const combinedJson = JSON.stringify({ publicLive, publicSim });

  assert.equal(combinedJson.includes(SECRET_NAME), false, 'Leaked citizen name');
  assert.equal(combinedJson.includes(SECRET_PHONE), false, 'Leaked citizen phone');
  assert.equal(combinedJson.includes(SECRET_EMAIL), false, 'Leaked citizen email');
  assert.equal(combinedJson.includes(SECRET_REMARK), false, 'Leaked internal review remark');
  assert.equal(combinedJson.includes(SECRET_TITLE), false, 'Leaked individual issue title');
  assert.equal(combinedJson.includes(submitted.issueId), false, 'Leaked individual issue ID');
  assert.equal(combinedJson.includes(submitted.trackingToken), false, 'Leaked tracking token');
  assert.equal(combinedJson.includes('base64'), false, 'Leaked raw photo data');
  assert.equal(combinedJson.includes('nodal.swm@dmcdewas.in'), false, 'Leaked municipal staff email');
  assert.equal(combinedJson.includes(OWNER_EMAIL), false, 'Leaked platform owner email');
  assert.equal(combinedJson.includes('internalReviewRemarks'), false, 'Leaked internal remarks property');
  assert.ok(publicLive.pilotPortalDisclaimer.toLowerCase().includes('not an official'));
  assert.equal(publicLive.aggregatedIssues.totalReported, 1);
  assert.ok(publicLive.swmAwarenessGuidance.length >= 3);
});

// ---------------------------------------------------------------------------
// TEST 18: Recommendation evidence traceability & mandatory advisory label
// ---------------------------------------------------------------------------
runTest('18. Decision support recommendations are rule-based, evidence-traceable, and carry mandatory advisory disclaimer', () => {
  resetAllModulesToCleanSeed();

  const simBundle = municipalIntelligenceService.getMunicipalIntelligence(OWNER_EMAIL, {
    mode: 'SIMULATED_SANDBOX',
  });

  const recs = simBundle.decisionSupport.recommendations;
  assert.ok(recs.length >= 1, 'Simulated sandbox should trigger traceable decision-support recommendations');

  for (const rec of recs) {
    assert.ok(rec.recommendationId.length > 0);
    assert.ok(rec.supportingRecordIds.length > 0, `Recommendation ${rec.recommendationId} lacks supportingRecordIds`);
    assert.ok(rec.sourceClassifications.length > 0, `Recommendation ${rec.recommendationId} lacks sourceClassifications`);
    assert.ok(rec.reportingPeriod.length > 0);
    assert.ok(rec.confidenceOrLimitations.length > 0);
    assert.equal(
      rec.advisoryNotice,
      'Suggested action for municipal review — not an official instruction.'
    );
  }
});

// ---------------------------------------------------------------------------
// TEST 19: Exclusion of private citizen information from municipal intelligence bundle
// ---------------------------------------------------------------------------
runTest('19. Municipal intelligence bundle excludes private citizen contact info and contributor hash keys', () => {
  resetAllModulesToCleanSeed();

  const PRIVATE_PHONE = '9893099988';
  const PRIVATE_EMAIL = 'private.household.owner@example.com';
  const PRIVATE_NAME = 'Sunita Verma Private';

  civicIssuesService.submitIssue({
    wardNumber: 5,
    locality: 'Civil Lines Road',
    category: 'MISSED_DOOR_TO_DOOR_COLLECTION',
    wasteCategory: 'wet',
    title: 'Missed pickup report',
    description: 'Vehicle skipped lane.',
    reportingEntityType: 'CITIZEN_HOUSEHOLD',
    contactInfo: {
      name: PRIVATE_NAME,
      phone: PRIVATE_PHONE,
      email: PRIVATE_EMAIL,
      followUpRequested: true,
      preferredMethod: 'EMAIL',
    },
  });

  const consented = makeConsentedActivity(12, 5, 'secret_contrib_key', true, 'HOUSEHOLD_SORTING_ACTION');

  const liveBundle = municipalIntelligenceService.getMunicipalIntelligence(
    OWNER_EMAIL,
    { mode: 'LIVE_NON_SIMULATED' },
    consented
  );

  const json = JSON.stringify(liveBundle);
  assert.equal(json.includes(PRIVATE_PHONE), false, 'Municipal intelligence leaked citizen phone');
  assert.equal(json.includes(PRIVATE_EMAIL), false, 'Municipal intelligence leaked citizen email');
  assert.equal(json.includes(PRIVATE_NAME), false, 'Municipal intelligence leaked citizen name');
  assert.equal(json.includes('secret_contrib_key'), false, 'Municipal intelligence leaked contributor key hash');
});

// ---------------------------------------------------------------------------
// TEST 20: Preservation of existing analytics and municipal modules
// ---------------------------------------------------------------------------
runTest('20. Existing Stage 2B analytics and Stage 3A/3B/3C/3D municipal modules remain intact after intelligence queries', () => {
  resetAllModulesToCleanSeed();

  const dsBefore = municipalDataRegistry.getAllDatasets().length;
  const wardsBefore = municipalAdministration.getAllWards().length;
  const inspBefore = wardOperations.getInspections(OWNER_EMAIL).length;
  const issuesBefore = civicIssuesService.getIssues(OWNER_EMAIL).length;

  // Run both modes + public transparency
  municipalIntelligenceService.getMunicipalIntelligence(OWNER_EMAIL, { mode: 'LIVE_NON_SIMULATED' });
  municipalIntelligenceService.getMunicipalIntelligence(OWNER_EMAIL, { mode: 'SIMULATED_SANDBOX' });
  municipalIntelligenceService.getPublicTransparencyDashboard('SIMULATED_SANDBOX');

  assert.equal(municipalDataRegistry.getAllDatasets().length, dsBefore);
  assert.equal(municipalAdministration.getAllWards().length, wardsBefore);
  assert.equal(wardsBefore, 45);
  assert.equal(wardOperations.getInspections(OWNER_EMAIL).length, inspBefore);
  assert.equal(civicIssuesService.getIssues(OWNER_EMAIL).length, issuesBefore);

  // Stage 2B analytics still computes cleanly
  const analytics = computeAnalyticsReport([], OWNER_EMAIL);
  assert.equal(analytics.funnel.scansStarted, 0);
  assert.equal(analytics.funnel.opticalScanConversionPercent, 0);
});

// Restore clean baseline after test run
resetAllModulesToCleanSeed();

console.log('\n=======================================================================');
console.log(`Stage 3E Test Summary: ${passed} passed, ${failed} failed (Total: ${passed + failed})`);
console.log('=======================================================================\n');

if (failed > 0) {
  process.exit(1);
}
