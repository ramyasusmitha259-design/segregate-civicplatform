/**
 * SWM_2026 RulesEngine and Safety Regression Test Suite.
 *
 * Distinct categories:
 * Category A: RulesEngine Regulatory Tests (Deterministic evaluation against SWM_2026)
 * Category B: Safety & Abstention Boundary Tests (Unknown is a valid result)
 * Category C: Security & Verification Boundary Tests (Prevention of client self-verification)
 */

import { rulesEngine } from '../src/core/services/RulesEngine';
import { AiRecognitionOutput } from '../src/core/types/waste';
import * as fs from 'fs';

interface TestResult {
  name: string;
  category: string;
  passed: boolean;
  expected: string;
  actual: string;
  details?: string;
}

const results: TestResult[] = [];

function assert(name: string, category: string, condition: boolean, expected: string, actual: string, details?: string) {
  results.push({ name, category, passed: condition, expected, actual, details });
  const status = condition ? '✓ PASS' : '✗ FAIL';
  console.log(`${status} [${category}] ${name}`);
  if (!condition) {
    console.error(`   Expected: ${expected}`);
    console.error(`   Actual:   ${actual}`);
    if (details) console.error(`   Details:  ${details}`);
  }
}

export async function runRegressionSuite() {
  console.log('\n===============================================================');
  console.log('STARTING SWM_2026 REGRESSION AND SAFETY AUDIT TEST SUITE');
  console.log('===============================================================\n');

  // 1. Clear Wet Item -> Wet Waste
  const wetRec: AiRecognitionOutput = {
    detectedItem: 'Banana peel',
    material: 'organic_food',
    condition: 'wet',
    candidateStreams: ['wet'],
    modelReportedConfidence: 0.95,
    confidenceLevel: 'HIGH',
    calibrationMethod: 'model_self_reported',
    needsClarification: false,
    isSpecialCareHazardCandidate: false,
  };
  const wetRes = await rulesEngine.evaluateRecognition(wetRec);
  assert(
    'Clear wet item maps to Wet Waste with RULE_SUPPORTED',
    'Category A: RulesEngine Regulatory',
    wetRes.status === 'RESOLVED' && wetRes.assignedStream === 'wet' && wetRes.availabilityStatus === 'RULE_SUPPORTED',
    'status: RESOLVED, stream: wet, avail: RULE_SUPPORTED',
    `status: ${wetRes.status}, stream: ${wetRes.assignedStream}, avail: ${wetRes.availabilityStatus}`
  );

  // 2. Clear Dry Item -> Dry Waste
  const dryRec: AiRecognitionOutput = {
    detectedItem: 'Plastic water bottle',
    material: 'plastic_pet',
    condition: 'clean',
    candidateStreams: ['dry'],
    modelReportedConfidence: 0.92,
    confidenceLevel: 'HIGH',
    calibrationMethod: 'model_self_reported',
    needsClarification: false,
    isSpecialCareHazardCandidate: false,
  };
  const dryRes = await rulesEngine.evaluateRecognition(dryRec);
  assert(
    'Clear dry item maps to Dry Waste with RULE_SUPPORTED',
    'Category A: RulesEngine Regulatory',
    dryRes.status === 'RESOLVED' && dryRes.assignedStream === 'dry' && dryRes.availabilityStatus === 'RULE_SUPPORTED',
    'status: RESOLVED, stream: dry, avail: RULE_SUPPORTED',
    `status: ${dryRes.status}, stream: ${dryRes.assignedStream}, avail: ${dryRes.availabilityStatus}`
  );

  // 3. Sanitary Item -> Sanitary Waste
  const sanRec: AiRecognitionOutput = {
    detectedItem: 'Sanitary pad',
    material: 'sanitary_composite',
    condition: 'mixed',
    candidateStreams: ['sanitary'],
    modelReportedConfidence: 0.94,
    confidenceLevel: 'HIGH',
    calibrationMethod: 'model_self_reported',
    needsClarification: false,
    isSpecialCareHazardCandidate: false,
  };
  const sanRes = await rulesEngine.evaluateRecognition(sanRec);
  assert(
    'Sanitary item maps to Sanitary Waste with red-mark instruction',
    'Category A: RulesEngine Regulatory',
    sanRes.status === 'RESOLVED' && sanRes.assignedStream === 'sanitary' && sanRes.preparationSteps.en.some((s) => s.includes('red cross')),
    'status: RESOLVED, stream: sanitary with red cross instruction',
    `status: ${sanRes.status}, stream: ${sanRes.assignedStream}`
  );

  // 4. Special-Care Item (Battery) -> Special-Care with distinct pathway and UNVERIFIED availability
  const batRec: AiRecognitionOutput = {
    detectedItem: 'AA battery',
    material: 'battery_chemical',
    condition: 'intact',
    candidateStreams: ['special_care'],
    modelReportedConfidence: 0.98,
    confidenceLevel: 'HIGH',
    calibrationMethod: 'model_self_reported',
    needsClarification: false,
    isSpecialCareHazardCandidate: true,
  };
  const batRes = await rulesEngine.evaluateRecognition(batRec);
  assert(
    'Battery maps to Special-Care with battery_deposit_kiosk_or_takeback and UNVERIFIED availability',
    'Category A: RulesEngine Regulatory',
    batRes.status === 'RESOLVED' &&
      batRes.assignedStream === 'special_care' &&
      batRes.availabilityStatus === 'UNVERIFIED' &&
      batRes.itemSpecificPathway === 'battery_deposit_kiosk_or_takeback' &&
      batRes.availabilityNotes.en.includes('No verified domestic hazardous or e-waste collection centre confirmed'),
    'stream: special_care, avail: UNVERIFIED, pathway: battery_deposit_kiosk_or_takeback without invented center',
    `stream: ${batRes.assignedStream}, avail: ${batRes.availabilityStatus}, pathway: ${batRes.itemSpecificPathway}`
  );

  // 5. Special-Care Item (Medicine) -> Distinct Pharmacy Pathway
  const medRec: AiRecognitionOutput = {
    detectedItem: 'Expired antibiotics blister pack',
    material: 'pharmaceutical',
    condition: 'intact',
    candidateStreams: ['special_care'],
    modelReportedConfidence: 0.91,
    confidenceLevel: 'HIGH',
    calibrationMethod: 'model_self_reported',
    needsClarification: false,
    isSpecialCareHazardCandidate: true,
  };
  const medRes = await rulesEngine.evaluateRecognition(medRec);
  assert(
    'Medicine maps to distinct pharmacy takeback pathway without flushing into drainage',
    'Category A: RulesEngine Regulatory',
    medRes.assignedStream === 'special_care' &&
      medRes.itemSpecificPathway === 'pharmacy_takeback_or_hazardous_drive' &&
      medRes.preparationSteps.en.some((s) => s.includes('sink or toilet')),
    'pathway: pharmacy_takeback_or_hazardous_drive with no-flush instructions',
    `pathway: ${medRes.itemSpecificPathway}`
  );

  // 6. Ambiguous Item -> UNKNOWN_ABSTAIN (NEVER DEFAULT TO DRY)
  const ambRec: AiRecognitionOutput = {
    detectedItem: 'Ambiguous crumpled object',
    material: 'unknown_material',
    condition: 'mixed',
    candidateStreams: ['dry', 'wet'],
    modelReportedConfidence: 0.35,
    confidenceLevel: 'UNKNOWN_ABSTAIN',
    calibrationMethod: 'model_self_reported',
    needsClarification: false,
    isSpecialCareHazardCandidate: false,
  };
  const ambRes = await rulesEngine.evaluateRecognition(ambRec);
  assert(
    'Ambiguous item results in UNRESOLVED_ABSTAIN with assignedStream = null (Never defaults to Dry)',
    'Category B: Safety & Abstention Boundary',
    ambRes.status === 'UNRESOLVED_ABSTAIN' && ambRes.assignedStream === null && ambRes.confidenceLevel === 'UNKNOWN_ABSTAIN',
    'status: UNRESOLVED_ABSTAIN, assignedStream: null',
    `status: ${ambRes.status}, assignedStream: ${ambRes.assignedStream}`
  );

  // 7. Mixed-material Unresolved Item -> UNKNOWN_ABSTAIN
  const mixedRec: AiRecognitionOutput = {
    detectedItem: 'Glued foil, paper and foam scrap',
    material: 'mixed',
    condition: 'mixed',
    candidateStreams: ['dry'],
    modelReportedConfidence: 0.5,
    confidenceLevel: 'MEDIUM',
    calibrationMethod: 'model_self_reported',
    needsClarification: false,
    isSpecialCareHazardCandidate: false,
  };
  const mixedRes = await rulesEngine.evaluateRecognition(mixedRec);
  assert(
    'Mixed-material unresolved item enters UNRESOLVED_ABSTAIN with assignedStream = null',
    'Category B: Safety & Abstention Boundary',
    mixedRes.status === 'UNRESOLVED_ABSTAIN' && mixedRes.assignedStream === null,
    'status: UNRESOLVED_ABSTAIN, assignedStream: null',
    `status: ${mixedRes.status}, assignedStream: ${mixedRes.assignedStream}`
  );

  // 8. Low-Quality / Blurry Image -> UNKNOWN_ABSTAIN
  const blurRec: AiRecognitionOutput = {
    detectedItem: 'Unclear dark blur',
    material: 'unknown_material',
    condition: 'mixed',
    candidateStreams: ['dry'],
    modelReportedConfidence: 0.2,
    confidenceLevel: 'UNKNOWN_ABSTAIN',
    calibrationMethod: 'model_self_reported',
    needsClarification: false,
    isSpecialCareHazardCandidate: false,
  };
  const blurRes = await rulesEngine.evaluateRecognition(blurRec);
  assert(
    'Low-quality blurry image abstains safely without guessing',
    'Category B: Safety & Abstention Boundary',
    blurRes.status === 'UNRESOLVED_ABSTAIN' && blurRes.assignedStream === null,
    'status: UNRESOLVED_ABSTAIN, assignedStream: null',
    `status: ${blurRes.status}, assignedStream: ${blurRes.assignedStream}`
  );

  // 9. Clarification-Resolved Item -> Proper RulesEngine classification
  // Scenario: Ambiguous pouch resolved to food LDPE pouch
  const clarifiedRec: AiRecognitionOutput = {
    detectedItem: 'Food milk pouch (clarification resolved)',
    material: 'plastic_ldpe',
    condition: 'clean',
    candidateStreams: ['dry'],
    modelReportedConfidence: 0.9,
    confidenceLevel: 'HIGH',
    calibrationMethod: 'model_self_reported',
    needsClarification: false,
    isSpecialCareHazardCandidate: false,
  };
  const clarifiedRes = await rulesEngine.evaluateRecognition(clarifiedRec);
  assert(
    'Clarification-resolved packaging item correctly evaluates to Dry Waste with rinsing instructions',
    'Category A: RulesEngine Regulatory',
    clarifiedRes.status === 'RESOLVED' && clarifiedRes.assignedStream === 'dry' && clarifiedRes.preparationSteps.en.some((s) => s.includes('empty') || s.includes('Rinse')),
    'status: RESOLVED, stream: dry with rinse preparation',
    `status: ${clarifiedRes.status}, stream: ${clarifiedRes.assignedStream}`
  );

  // 10A. AI Safety Signal on Dry Item: isSpecialCareHazardCandidate CANNOT change Dry to Special-Care
  const dryWithHazardRec: AiRecognitionOutput = {
    detectedItem: 'Empty plastic water bottle',
    material: 'plastic_pet',
    condition: 'clean',
    candidateStreams: ['dry'],
    modelReportedConfidence: 0.9,
    confidenceLevel: 'HIGH',
    calibrationMethod: 'model_self_reported',
    needsClarification: false,
    isSpecialCareHazardCandidate: true, // Safety flag from AI
  };
  const dryWithHazardRes = await rulesEngine.evaluateRecognition(dryWithHazardRec);
  assert(
    'isSpecialCareHazardCandidate CANNOT change Dry to Special-Care; assignedStream remains dry with cautionary inspection',
    'Category B: Safety & Abstention Boundary',
    dryWithHazardRes.assignedStream === 'dry' &&
      dryWithHazardRes.preparationSteps.en.some((s) => s.includes('Cautionary inspection')),
    'assignedStream: dry, preparation: Cautionary inspection added',
    `assignedStream: ${dryWithHazardRes.assignedStream}`
  );

  // 10B. AI Safety Signal on Wet Item: isSpecialCareHazardCandidate CANNOT change Wet to Special-Care
  const peelWithHazardRec: AiRecognitionOutput = {
    detectedItem: 'Vegetable peels',
    material: 'organic_food',
    condition: 'wet',
    candidateStreams: ['wet'],
    modelReportedConfidence: 0.95,
    confidenceLevel: 'HIGH',
    calibrationMethod: 'model_self_reported',
    needsClarification: false,
    isSpecialCareHazardCandidate: true, // Safety flag from AI
  };
  const peelRes = await rulesEngine.evaluateRecognition(peelWithHazardRec);
  assert(
    'isSpecialCareHazardCandidate CANNOT change Wet to Special-Care; assignedStream remains wet with cautionary inspection',
    'Category B: Safety & Abstention Boundary',
    peelRes.assignedStream === 'wet' &&
      peelRes.preparationSteps.en.some((s) => s.includes('Cautionary inspection')),
    'assignedStream: wet, preparation: Cautionary inspection added',
    `assignedStream: ${peelRes.assignedStream}`
  );

  // 10C. Deterministic SWM 2026 Rule Assignment to Special-Care based on resolved material, independent of AI flag
  const pesticideRec: AiRecognitionOutput = {
    detectedItem: 'Pesticide spray can',
    material: 'chemical_pesticide',
    condition: 'intact',
    candidateStreams: ['special_care'],
    modelReportedConfidence: 0.92,
    confidenceLevel: 'HIGH',
    calibrationMethod: 'model_self_reported',
    needsClarification: false,
    isSpecialCareHazardCandidate: false, // AI flag is false; rule must STILL classify as special_care deterministically
  };
  const pesticideRes = await rulesEngine.evaluateRecognition(pesticideRec);
  assert(
    'Transition to Special-Care originates strictly from deterministic SWM_2026 rule, even when AI hazard flag is false',
    'Category A: RulesEngine Regulatory',
    pesticideRes.assignedStream === 'special_care' &&
      pesticideRes.itemSpecificPathway === 'hazardous_chemical_collection_drive',
    'assignedStream: special_care, pathway: hazardous_chemical_collection_drive',
    `assignedStream: ${pesticideRes.assignedStream}, pathway: ${pesticideRes.itemSpecificPathway}`
  );

  // 11. National Rule Support Cannot Be Represented as Local Collection Verification
  assert(
    'National rule support is categorized as RULE_SUPPORTED and never falsely claims LOCAL_SERVICE_VERIFIED without local municipal data',
    'Category A: RulesEngine Regulatory',
    wetRes.availabilityStatus === 'RULE_SUPPORTED',
    'availabilityStatus: RULE_SUPPORTED',
    `availabilityStatus: ${wetRes.availabilityStatus}`
  );

  // 12. Security Rule Enforcement: Client Self-Verification Prevention
  // Audit the actual firestore.rules file to confirm restrictions
  const firestoreRulesContent = fs.readFileSync('firestore.rules', 'utf8');
  const blocksSelfVerify = firestoreRulesContent.includes("data.verified == false") &&
                           firestoreRulesContent.includes("data.actionVerified == false") &&
                           firestoreRulesContent.includes("data.verificationMethod in ['self_claim', 'none']");
  assert(
    'Firestore security rules strictly prevent ordinary clients from writing verified: true or claiming collector_audit',
    'Category C: Security & Verification Boundary',
    blocksSelfVerify,
    'verified == false && actionVerified == false && verificationMethod in [self_claim, none]',
    blocksSelfVerify ? 'Verified in firestore.rules' : 'Missing security constraints'
  );

  console.log('\n===============================================================');
  const allPassed = results.every((r) => r.passed);
  console.log(`REGRESSION AUDIT SUMMARY: ${results.filter((r) => r.passed).length} / ${results.length} TESTS PASSED`);
  console.log(`OVERALL STATUS: ${allPassed ? 'ALL AUDIT TESTS PASSED SUCCESSFULLY' : 'FAILURES DETECTED'}`);
  console.log('===============================================================\n');

  if (!allPassed) {
    process.exit(1);
  }
}

runRegressionSuite().catch((err) => {
  console.error('Test execution error:', err);
  process.exit(1);
});
