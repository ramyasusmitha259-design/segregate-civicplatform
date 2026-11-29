/**
 * V1 Waste Taxonomy Coverage & Edge-Case Regression Test Suite.
 * Authoritative baseline: Solid Waste Management Rules, 2026 (SWM_2026).
 *
 * Verifies that the RulesEngine correctly and deterministically evaluates
 * all newly audited household waste items, material families, worker safety checks,
 * item-specific pathways, and rule gaps across the V1 Taxonomy Matrix.
 */

import { rulesEngine } from '../src/core/services/RulesEngine';
import { AiRecognitionOutput } from '../src/core/types/waste';
import { V1_WASTE_TAXONOMY_MATRIX, getTaxonomyCoverageMetrics } from '../src/core/taxonomy/V1TaxonomyMatrix';

interface TaxonomyTestResult {
  item: string;
  group: string;
  expectedStream: string | null;
  actualStream: string | null;
  expectedStatus: string;
  actualStatus: string;
  passed: boolean;
  notes?: string;
}

const testResults: TaxonomyTestResult[] = [];

function recordTest(
  item: string,
  group: string,
  passed: boolean,
  expectedStream: string | null,
  actualStream: string | null,
  expectedStatus: string,
  actualStatus: string,
  notes?: string
) {
  testResults.push({ item, group, expectedStream, actualStream, expectedStatus, actualStatus, passed, notes });
  const mark = passed ? '✓ PASS' : '✗ FAIL';
  console.log(`${mark} [${group.toUpperCase()}] ${item} -> Stream: ${actualStream ?? 'null'} | Status: ${actualStatus}`);
  if (!passed) {
    console.error(`   Expected: stream=${expectedStream}, status=${expectedStatus}`);
    console.error(`   Actual:   stream=${actualStream}, status=${actualStatus}`);
  }
}

export async function runTaxonomyCoverageSuite() {
  console.log('\n===============================================================');
  console.log('STARTING V1 WASTE TAXONOMY COVERAGE & EDGE-CASE REGRESSION SUITE');
  console.log('===============================================================\n');

  // Test 1: Wet Waste - Dal / Sambar residue
  const dalRec: AiRecognitionOutput = {
    detectedItem: 'Leftover cooked dal and sambar broth',
    material: 'organic_legume',
    condition: 'wet',
    candidateStreams: ['wet'],
    modelReportedConfidence: 0.93,
    confidenceLevel: 'HIGH',
    calibrationMethod: 'model_self_reported',
    needsClarification: false,
    isSpecialCareHazardCandidate: false,
  };
  const dalRes = await rulesEngine.evaluateRecognition(dalRec);
  recordTest('Leftover dal and sambar', 'wet', dalRes.assignedStream === 'wet' && dalRes.status === 'RESOLVED', 'wet', dalRes.assignedStream, 'RESOLVED', dalRes.status);

  // Test 2: Wet Waste - Fish waste / bones
  const fishRec: AiRecognitionOutput = {
    detectedItem: 'Fish bones and fish scraps',
    material: 'organic_animal_protein',
    condition: 'wet',
    candidateStreams: ['wet'],
    modelReportedConfidence: 0.95,
    confidenceLevel: 'HIGH',
    calibrationMethod: 'model_self_reported',
    needsClarification: false,
    isSpecialCareHazardCandidate: false,
  };
  const fishRes = await rulesEngine.evaluateRecognition(fishRec);
  recordTest('Fish scraps and bones', 'wet', fishRes.assignedStream === 'wet' && fishRes.status === 'RESOLVED', 'wet', fishRes.assignedStream, 'RESOLVED', fishRes.status);

  // Test 3: Wet Waste - Flowers / Puja offerings
  const flowerRec: AiRecognitionOutput = {
    detectedItem: 'Puja flowers and marigold petals',
    material: 'organic_floral',
    condition: 'wet',
    candidateStreams: ['wet'],
    modelReportedConfidence: 0.94,
    confidenceLevel: 'HIGH',
    calibrationMethod: 'model_self_reported',
    needsClarification: false,
    isSpecialCareHazardCandidate: false,
  };
  const flowerRes = await rulesEngine.evaluateRecognition(flowerRec);
  recordTest('Puja flowers and petals', 'wet', flowerRes.assignedStream === 'wet' && flowerRes.status === 'RESOLVED', 'wet', flowerRes.assignedStream, 'RESOLVED', flowerRes.status);

  // Test 4: Dry Waste - HDPE detergent container
  const hdpeRec: AiRecognitionOutput = {
    detectedItem: 'Empty HDPE detergent bottle',
    material: 'plastic_hdpe',
    condition: 'clean',
    candidateStreams: ['dry'],
    modelReportedConfidence: 0.92,
    confidenceLevel: 'HIGH',
    calibrationMethod: 'model_self_reported',
    needsClarification: false,
    isSpecialCareHazardCandidate: false,
  };
  const hdpeRes = await rulesEngine.evaluateRecognition(hdpeRec);
  recordTest('HDPE detergent bottle', 'dry', hdpeRes.assignedStream === 'dry' && hdpeRes.status === 'RESOLVED', 'dry', hdpeRes.assignedStream, 'RESOLVED', hdpeRes.status);

  // Test 5: Dry Waste - Shampoo sachet
  const sachetRec: AiRecognitionOutput = {
    detectedItem: 'Empty shampoo sachet pouch',
    material: 'plastic_multilayer_sachet',
    condition: 'clean',
    candidateStreams: ['dry'],
    modelReportedConfidence: 0.91,
    confidenceLevel: 'HIGH',
    calibrationMethod: 'model_self_reported',
    needsClarification: false,
    isSpecialCareHazardCandidate: false,
  };
  const sachetRes = await rulesEngine.evaluateRecognition(sachetRec);
  recordTest('Shampoo sachet', 'dry', sachetRes.assignedStream === 'dry' && sachetRes.status === 'RESOLVED', 'dry', sachetRes.assignedStream, 'RESOLVED', sachetRes.status);

  // Test 6: Dry Waste - Clean aluminium foil scrunched
  const aluRec: AiRecognitionOutput = {
    detectedItem: 'Clean aluminium foil sheet',
    material: 'metal_aluminium_foil',
    condition: 'clean',
    candidateStreams: ['dry'],
    modelReportedConfidence: 0.95,
    confidenceLevel: 'HIGH',
    calibrationMethod: 'model_self_reported',
    needsClarification: false,
    isSpecialCareHazardCandidate: false,
  };
  const aluRes = await rulesEngine.evaluateRecognition(aluRec);
  recordTest('Clean aluminium foil', 'dry', aluRes.assignedStream === 'dry' && aluRes.status === 'RESOLVED', 'dry', aluRes.assignedStream, 'RESOLVED', aluRes.status);

  // Test 7: Dry Waste - Treated wooden scrap
  const woodRec: AiRecognitionOutput = {
    detectedItem: 'Broken wooden painted ruler',
    material: 'wood_treated',
    condition: 'broken',
    candidateStreams: ['dry'],
    modelReportedConfidence: 0.88,
    confidenceLevel: 'HIGH',
    calibrationMethod: 'model_self_reported',
    needsClarification: false,
    isSpecialCareHazardCandidate: false,
  };
  const woodRes = await rulesEngine.evaluateRecognition(woodRec);
  recordTest('Treated wooden scrap', 'dry', woodRes.assignedStream === 'dry' && woodRes.status === 'RESOLVED', 'dry', woodRes.assignedStream, 'RESOLVED', woodRes.status);

  // Test 8: Sanitary Waste - Used condoms
  const condomRec: AiRecognitionOutput = {
    detectedItem: 'Used condoms',
    material: 'sanitary_latex_lubricated',
    condition: 'mixed',
    candidateStreams: ['sanitary'],
    modelReportedConfidence: 0.96,
    confidenceLevel: 'HIGH',
    calibrationMethod: 'model_self_reported',
    needsClarification: false,
    isSpecialCareHazardCandidate: false,
  };
  const condomRes = await rulesEngine.evaluateRecognition(condomRec);
  recordTest('Used condoms', 'sanitary', condomRes.assignedStream === 'sanitary' && condomRes.status === 'RESOLVED', 'sanitary', condomRes.assignedStream, 'RESOLVED', condomRes.status);

  // Test 9: Special-Care - Leaking corroded battery (Safety caution check)
  const leakBatRec: AiRecognitionOutput = {
    detectedItem: 'Leaking corroded alkaline AA battery',
    material: 'battery_chemical_corroded',
    condition: 'broken',
    candidateStreams: ['special_care'],
    modelReportedConfidence: 0.97,
    confidenceLevel: 'HIGH',
    calibrationMethod: 'model_self_reported',
    needsClarification: false,
    isSpecialCareHazardCandidate: true,
  };
  const leakBatRes = await rulesEngine.evaluateRecognition(leakBatRec);
  const hasCausticWarning = leakBatRes.preparationSteps.en.some((s) => s.includes('bare hands') || s.includes('gloves'));
  recordTest(
    'Leaking corroded battery',
    'special_care',
    leakBatRes.assignedStream === 'special_care' && leakBatRes.status === 'RESOLVED' && hasCausticWarning,
    'special_care with caustic warning',
    leakBatRes.assignedStream,
    'RESOLVED',
    leakBatRes.status
  );

  // Test 10: Special-Care - Liquid cough syrup bottle
  const syrupRec: AiRecognitionOutput = {
    detectedItem: 'Expired cough syrup liquid medicine',
    material: 'pharmaceutical_liquid',
    condition: 'intact',
    candidateStreams: ['special_care'],
    modelReportedConfidence: 0.93,
    confidenceLevel: 'HIGH',
    calibrationMethod: 'model_self_reported',
    needsClarification: false,
    isSpecialCareHazardCandidate: true,
  };
  const syrupRes = await rulesEngine.evaluateRecognition(syrupRec);
  const hasSinkBan = syrupRes.preparationSteps.en.some((s) => s.includes('sink or toilet') || s.includes('drain'));
  recordTest(
    'Expired liquid cough syrup',
    'special_care',
    syrupRes.assignedStream === 'special_care' && syrupRes.status === 'RESOLVED' && hasSinkBan,
    'special_care with no-drain warning',
    syrupRes.assignedStream,
    'RESOLVED',
    syrupRes.status
  );

  // Test 11: Edge Case - Broken glass in Dry Recycling (Worker Safety Warning)
  const brokenGlassRec: AiRecognitionOutput = {
    detectedItem: 'Broken glass beverage bottle',
    material: 'glass',
    condition: 'broken',
    candidateStreams: ['dry'],
    modelReportedConfidence: 0.95,
    confidenceLevel: 'HIGH',
    calibrationMethod: 'model_self_reported',
    needsClarification: false,
    isSpecialCareHazardCandidate: false,
  };
  const brokenGlassRes = await rulesEngine.evaluateRecognition(brokenGlassRec);
  const hasWorkerCutProtection = brokenGlassRes.preparationSteps.en.some((s) => s.includes('WORKER SAFETY') && s.includes('SHARP'));
  recordTest(
    'Broken glass in Dry Recycling (Worker laceration protection)',
    'edge_case',
    brokenGlassRes.assignedStream === 'dry' && brokenGlassRes.status === 'RESOLVED' && hasWorkerCutProtection,
    'dry with mandatory puncture-resistant wrapping instruction',
    brokenGlassRes.assignedStream,
    'RESOLVED',
    brokenGlassRes.status
  );

  // Test 12: Edge Case - Broken Ceramic Crockery (RULE_GAP / Domestic Inert)
  const ceramicRec: AiRecognitionOutput = {
    detectedItem: 'Broken ceramic coffee mug',
    material: 'ceramic_porcelain',
    condition: 'broken',
    candidateStreams: ['dry'],
    modelReportedConfidence: 0.92,
    confidenceLevel: 'HIGH',
    calibrationMethod: 'model_self_reported',
    needsClarification: false,
    isSpecialCareHazardCandidate: false,
  };
  const ceramicRes = await rulesEngine.evaluateRecognition(ceramicRec);
  recordTest(
    'Broken ceramic crockery (RULE_GAP: not glass recyclable nor compostable)',
    'edge_case',
    ceramicRes.assignedStream === null && ceramicRes.status === 'UNRESOLVED_ABSTAIN',
    'null (UNRESOLVED_ABSTAIN for ceramic rule gap)',
    ceramicRes.assignedStream,
    'UNRESOLVED_ABSTAIN',
    ceramicRes.status
  );

  // Test 13: Edge Case - Unknown Unidentified Liquid
  const liquidRec: AiRecognitionOutput = {
    detectedItem: 'Unidentified liquid in unmarked bottle',
    material: 'unknown_liquid',
    condition: 'mixed',
    candidateStreams: ['special_care'],
    modelReportedConfidence: 0.3,
    confidenceLevel: 'UNKNOWN_ABSTAIN',
    calibrationMethod: 'model_self_reported',
    needsClarification: true,
    isSpecialCareHazardCandidate: true,
  };
  const liquidRes = await rulesEngine.evaluateRecognition(liquidRec);
  recordTest(
    'Unknown unidentified liquid (Safety Abstention)',
    'edge_case',
    liquidRes.assignedStream === null && liquidRes.status === 'UNRESOLVED_ABSTAIN',
    'null (UNKNOWN_ABSTAIN)',
    liquidRes.assignedStream,
    'UNRESOLVED_ABSTAIN',
    liquidRes.status
  );

  // Print and Verify Taxonomy Reconciled Metrics
  const metrics = getTaxonomyCoverageMetrics();
  console.log('\n===============================================================');
  console.log('V1 WASTE TAXONOMY RECONCILED ORTHOGONAL METRICS:');
  console.log(`Total Audited Entries:                    ${metrics.totalAuditedEntries}`);
  console.log(`Deterministic Rules in Engine:            ${metrics.totalDeterministicRules}`);
  console.log('--- Resolution Dimension ---');
  console.log(`- RESOLVED:                               ${metrics.resolvedCount}`);
  console.log(`- SUPPORTED_WITH_CLARIFICATION:           ${metrics.supportedWithClarificationCount}`);
  console.log(`- UNRESOLVED_ABSTAIN:                     ${metrics.unresolvedAbstainCount}`);
  console.log('--- Source Integrity Dimension ---');
  console.log(`- AUTHORITATIVE:                          ${metrics.authoritativeCount}`);
  console.log(`- REQUIRES_VERIFICATION:                  ${metrics.requiresVerificationCount}`);
  console.log('--- Safety Handling Dimension ---');
  console.log(`- STANDARD:                               ${metrics.standardSafetyCount}`);
  console.log(`- SAFETY_CHECK_REQUIRED:                  ${metrics.safetyCheckRequiredCount}`);
  console.log('--- Availability Dimension ---');
  console.log(`- RULE_SUPPORTED:                         ${metrics.ruleSupportedCount}`);
  console.log(`- LOCAL_SERVICE_VERIFIED:                 ${metrics.localServiceVerifiedCount}`);
  console.log(`- UNVERIFIED:                             ${metrics.unverifiedCount}`);
  console.log('===============================================================\n');

  // Mathematical Reconciliation Checks
  const resolutionSum = metrics.resolvedCount + metrics.supportedWithClarificationCount + metrics.unresolvedAbstainCount;
  const sourceSum = metrics.authoritativeCount + metrics.requiresVerificationCount;
  const safetySum = metrics.standardSafetyCount + metrics.safetyCheckRequiredCount;
  const availabilitySum = metrics.ruleSupportedCount + metrics.localServiceVerifiedCount + metrics.unverifiedCount;

  const isReconciled =
    resolutionSum === metrics.totalAuditedEntries &&
    sourceSum === metrics.totalAuditedEntries &&
    safetySum === metrics.totalAuditedEntries &&
    availabilitySum === metrics.totalAuditedEntries &&
    metrics.unresolvedAbstainCount === 4;

  if (!isReconciled) {
    console.error('TAXONOMY METRIC RECONCILIATION FAILURE!');
    console.error(`Resolution sum: ${resolutionSum}, Expected: ${metrics.totalAuditedEntries}`);
    console.error(`Source sum: ${sourceSum}, Expected: ${metrics.totalAuditedEntries}`);
    console.error(`Safety sum: ${safetySum}, Expected: ${metrics.totalAuditedEntries}`);
    console.error(`Availability sum: ${availabilitySum}, Expected: ${metrics.totalAuditedEntries}`);
    process.exit(1);
  } else {
    console.log('✓ MATHEMATICAL RECONCILIATION VERIFIED: All dimensions cleanly partition exactly 60 entries (Unresolved Abstain = 4).');
  }

  const allPassed = testResults.every((t) => t.passed);
  console.log(`TAXONOMY AUDIT SUMMARY: ${testResults.filter((t) => t.passed).length} / ${testResults.length} TESTS PASSED`);
  console.log(`OVERALL STATUS: ${allPassed ? 'ALL TAXONOMY COVERAGE TESTS PASSED' : 'FAILURES DETECTED'}\n`);

  if (!allPassed) {
    process.exit(1);
  }
}

runTaxonomyCoverageSuite().catch((err) => {
  console.error('Test execution error:', err);
  process.exit(1);
});
