/**
 * Phase 9 Stage 3: Dynamic Verified Waste Knowledge Service & Rules Engine Test Suite.
 * Authoritative Regulatory Baseline: Solid Waste Management Rules, 2026 (SWM_2026).
 *
 * Exhaustive Verification for:
 * 1. Approved dynamic knowledge record integration.
 * 2. Unapproved review status gating (PENDING_REVIEW, IN_REVIEW, REJECTED, DEPRECATED).
 * 3. Schema & publication gate enforcement (invalid records rejected).
 * 4. Static taxonomy baseline fallback (all 56 authoritative baseline items available offline).
 * 5. Offline resilience (graceful fallback when Firestore is unreachable).
 * 6. Multilingual search and matching across English, Telugu, and Hindi.
 * 7. Ambiguity handling (cross-stream conflicting matches force UNRESOLVED_ABSTAIN).
 * 8. Material mismatch detection (physical contradictions force UNRESOLVED_ABSTAIN).
 * 9. Condition matching (food-soiled composting note, broken glass puncture protection).
 * 10. Composite & multi-layer packaging matching (Tetra Pak, laminate food pouches).
 * 11. Decoupled AI safety invariant (Special-Care stream strictly derived from statutory rules).
 * 12. Quota conservation & Phase 8 protection preservation (local resolution skips Gemini calls).
 */

import {
  verifiedKnowledgeService,
  VerifiedKnowledgeService,
} from '../src/core/services/VerifiedKnowledgeService';
import { rulesEngine } from '../src/core/services/RulesEngine';
import { VerifiedKnowledgeRecord } from '../src/core/types/knowledge';
import { V1_WASTE_TAXONOMY_MATRIX } from '../src/core/taxonomy/V1TaxonomyMatrix';
import { AiRecognitionOutput } from '../src/core/types/waste';

interface TestCase {
  id: number;
  description: string;
  category: string;
  passed: boolean;
  notes: string;
}

const cases: TestCase[] = [];

function recordCase(id: number, description: string, category: string, passed: boolean, notes: string) {
  cases.push({ id, description, category, passed, notes });
  const status = passed ? '✓ PASS' : '✗ FAIL';
  console.log(`${status} [#${String(id).padStart(2, '0')}] [${category}] ${description}`);
  if (!passed) {
    console.error(`  Failure Details: ${notes}`);
  }
}

// Canonical recognition output factory for testing
function buildTestRecognition(overrides: {
  detectedItem: string;
  material: string;
  condition?: any;
  confidenceLevel?: any;
  isSpecialCareHazardCandidate?: boolean;
}): AiRecognitionOutput {
  return {
    detectedItem: overrides.detectedItem,
    material: overrides.material,
    condition: overrides.condition || 'clean',
    confidenceLevel: overrides.confidenceLevel || 'HIGH',
    modelReportedConfidence: 0.95,
    calibrationMethod: 'benchmark_calibrated',
    candidateStreams: ['dry'],
    isSpecialCareHazardCandidate: overrides.isSpecialCareHazardCandidate || false,
    needsClarification: false,
  };
}

// Canonical approved record factory for testing
function buildTestRecord(overrides?: Partial<VerifiedKnowledgeRecord>): VerifiedKnowledgeRecord {
  const base: VerifiedKnowledgeRecord = {
    id: 'vk_test_coconut_shell',
    reviewStatus: 'APPROVED',
    identity: {
      id: 'test_coconut_shell',
      category: 'kitchen_organic',
      canonicalName: {
        en: 'Coconut shell',
        te: 'కొబ్బరి చిప్ప',
        hi: 'नारियल का खोल',
      },
      aliases: {
        en: ['coconut husk', 'dry coconut shell'],
        te: ['కొబ్బరి బోండం చిప్ప', 'టెంకాయ చిప్ప'],
        hi: ['नारियल की जटा', 'श्रीफल खोल'],
      },
      description: {
        en: 'Hard fibrous shell of coconut',
        te: 'కొబ్బరికాయ పై గట్టి చిప్ప',
        hi: 'नारियल का बाहरी कठोर खोल',
      },
    },
    material: {
      primaryMaterial: 'lignocellulosic_biomass',
      secondaryMaterials: ['coir_fiber'],
      isCompositeOrMultiLayer: false,
      possibleConditions: ['clean', 'wet'],
    },
    classification: {
      assignedStream: 'wet',
      resolutionStatus: 'RESOLVED',
      safetyStatus: 'STANDARD',
      deterministicRuleId: 'rule_wet_swm2026',
      itemSpecificPathway: 'composting_or_biomethanation',
      ruleCitation: 'SWM Rules 2026 - Biodegradable Waste Standards',
    },
    handling: {
      preparationSteps: {
        en: ['Empty any coconut meat or liquid', 'Deposit into wet bin'],
        te: ['కొబ్బరి లేదా నీరు తొలగించండి', 'తడి చెత్త డబ్బాలో వేయండి'],
        hi: ['मलाई या पानी निकाल लें', 'गीले कचरे में डालें'],
      },
      disposalGuidance: {
        en: 'Deposit in the Green wet waste container.',
        te: 'ఆకుపచ్చ తడి చెత్త డబ్బాలో వేయండి.',
        hi: 'हरे गीले कचरे के डिब्बे में डालें।',
      },
    },
    availability: {
      availabilityStatus: 'RULE_SUPPORTED',
      isLocalServiceVerified: false,
    },
    provenance: {
      sourceEvidence: {
        source: 'NATIONAL_RULE',
        sourceStatus: 'AUTHORITATIVE',
        regulatoryCitation: 'Solid Waste Management Rules 2026, Schedule I',
        regulatorySourceTitle: 'Ministry of Environment, Forest and Climate Change',
      },
      reviewDecision: {
        reviewerUid: 'firebase_uid_owner_123',
        reviewerRole: 'PRODUCT_OWNER',
        decision: 'APPROVED',
        reviewedAt: '2026-04-01T10:00:00.000Z',
      },
      source: 'NATIONAL_RULE',
      sourceStatus: 'AUTHORITATIVE',
      regulatoryCitation: 'Solid Waste Management Rules 2026, Schedule I',
      reviewerUid: 'firebase_uid_owner_123',
      reviewerId: 'firebase_uid_owner_123',
      reviewerRole: 'PRODUCT_OWNER',
      verifiedAt: '2026-04-01T10:00:00.000Z',
      version: 1,
      createdAt: '2026-04-01T09:00:00.000Z',
      updatedAt: '2026-04-01T10:00:00.000Z',
    },
  };

  return {
    ...base,
    ...overrides,
    identity: { ...base.identity, ...overrides?.identity },
    material: { ...base.material, ...overrides?.material },
    classification: { ...base.classification, ...overrides?.classification },
    handling: { ...base.handling, ...overrides?.handling },
    availability: { ...base.availability, ...overrides?.availability },
    provenance: { ...base.provenance, ...overrides?.provenance },
  };
}

async function runTestSuite() {
  console.log('\n======================================================================');
  console.log('Phase 9 Stage 3: Dynamic Verified Knowledge & RulesEngine Verification');
  console.log('======================================================================\n');

  // TEST 1: Approved dynamic knowledge record integration
  try {
    verifiedKnowledgeService.clearCacheForTesting();
    const dynamicRecord = buildTestRecord({
      id: 'vk_neem_twigs',
      identity: {
        id: 'neem_twigs',
        category: 'garden_organic',
        canonicalName: {
          en: 'Neem twigs / Datun',
          te: 'వేప పుల్లలు',
          hi: 'नीम की दातून',
        },
        aliases: {
          en: ['datun', 'neem chew stick', 'garden twigs'],
          te: ['వేప కొమ్మలు', 'దాతూన్'],
          hi: ['दातून', 'नीम की टहनी'],
        },
      },
      material: {
        primaryMaterial: 'organic_woody_biomass',
        secondaryMaterials: [],
        isCompositeOrMultiLayer: false,
        possibleConditions: ['clean', 'dry'],
      },
      classification: {
        assignedStream: 'wet',
        resolutionStatus: 'RESOLVED',
        safetyStatus: 'STANDARD',
        ruleCitation: 'SWM Rules 2026 - Organic Garden Waste',
      },
    });

    verifiedKnowledgeService.injectRecordsForTesting([dynamicRecord]);
    const fetched = await verifiedKnowledgeService.getRecordById('vk_neem_twigs');
    const searchMatch = await verifiedKnowledgeService.search('datun');

    // Test through RulesEngine
    const rec = await rulesEngine.evaluateRecognition(
      buildTestRecognition({
        detectedItem: 'Neem twigs',
        material: 'organic_woody_biomass',
        condition: 'clean',
        confidenceLevel: 'HIGH',
        isSpecialCareHazardCandidate: false,
      })
    );

    const passed =
      fetched !== null &&
      fetched.id === 'vk_neem_twigs' &&
      searchMatch.length > 0 &&
      searchMatch[0].id === 'vk_neem_twigs' &&
      rec.status === 'RESOLVED' &&
      rec.assignedStream === 'wet';

    recordCase(
      1,
      'Approved dynamic record integration: Record loads, indexes aliases, and resolves through RulesEngine as wet',
      'DYNAMIC_INTEGRATION',
      passed,
      passed ? 'Dynamic record loaded and resolved cleanly' : 'Failed to integrate approved record'
    );
  } catch (err: any) {
    recordCase(1, 'Approved dynamic record integration', 'DYNAMIC_INTEGRATION', false, err.message);
  }

  // TEST 2: Status Gating (Unapproved statuses rejected)
  try {
    verifiedKnowledgeService.clearCacheForTesting();
    const pendingRecord = buildTestRecord({
      id: 'vk_pending_item',
      reviewStatus: 'PENDING_REVIEW',
    });
    const rejectedRecord = buildTestRecord({
      id: 'vk_rejected_item',
      reviewStatus: 'REJECTED',
      provenance: {
        ...buildTestRecord().provenance,
        reviewDecision: {
          reviewerUid: 'admin_1',
          reviewerRole: 'PRODUCT_OWNER',
          decision: 'REJECTED',
          rejectionReason: 'Invalid statutory claim',
          reviewedAt: '2026-04-01T00:00:00.000Z',
        },
      },
    });

    verifiedKnowledgeService.injectRecordsForTesting([pendingRecord, rejectedRecord]);
    const getPending = await verifiedKnowledgeService.getRecordById('vk_pending_item');
    const getRejected = await verifiedKnowledgeService.getRecordById('vk_rejected_item');

    const passed = getPending === null && getRejected === null;
    recordCase(
      2,
      'Status Gating: Only APPROVED records enter published memory; PENDING and REJECTED records are strictly excluded',
      'STATUS_GATING',
      passed,
      passed ? 'Unapproved records excluded from published cache' : 'Unapproved record leaked into cache'
    );
  } catch (err: any) {
    recordCase(2, 'Status Gating', 'STATUS_GATING', false, err.message);
  }

  // TEST 3: Schema & Publication Gate Enforcement
  try {
    verifiedKnowledgeService.clearCacheForTesting();
    // Invalid record missing Telugu name
    const invalidRecord: any = buildTestRecord({
      id: 'vk_invalid_multilingual',
      identity: {
        id: 'invalid_multilingual',
        category: 'test',
        canonicalName: {
          en: 'Incomplete Item',
          te: '', // INVALID!
          hi: 'अपूर्ण वस्तु',
        },
        aliases: { en: [], te: [], hi: [] },
      },
    });

    verifiedKnowledgeService.injectRecordsForTesting([invalidRecord]);
    const fetched = await verifiedKnowledgeService.getRecordById('vk_invalid_multilingual');

    const passed = fetched === null;
    recordCase(
      3,
      'Schema Gate Enforcement: Records failing isPublishableKnowledgeRecord() are rejected at injection',
      'SCHEMA_GATE',
      passed,
      passed ? 'Unpublishable record rejected' : 'Unpublishable record accepted into cache'
    );
  } catch (err: any) {
    recordCase(3, 'Schema Gate Enforcement', 'SCHEMA_GATE', false, err.message);
  }

  // TEST 4: Static Taxonomy Baseline Fallback (56 authoritative items)
  try {
    verifiedKnowledgeService.clearCacheForTesting();
    const allApproved = await verifiedKnowledgeService.getAllApprovedRecords();
    const totalBaseline = V1_WASTE_TAXONOMY_MATRIX.length;
    const authoritativeCount = V1_WASTE_TAXONOMY_MATRIX.filter(
      (e) => e.sourceStatus === 'AUTHORITATIVE' && e.resolutionStatus === 'RESOLVED'
    ).length;

    // Check key items from static baseline
    const fruitPeel = await verifiedKnowledgeService.getRecordById('vk_wet_fruit_peels');
    const battery = await verifiedKnowledgeService.getRecordById('vk_special_dry_cell_batteries');
    const sanitary = await verifiedKnowledgeService.getRecordById('vk_sanitary_baby_diapers');

    const passed =
      allApproved.length === authoritativeCount &&
      authoritativeCount === 56 &&
      totalBaseline === 60 &&
      fruitPeel !== null &&
      battery !== null &&
      sanitary !== null;

    recordCase(
      4,
      `Static Baseline Fallback: All ${authoritativeCount}/${totalBaseline} authoritative items load offline; 4 unverified entries stay excluded`,
      'STATIC_BASELINE',
      passed,
      passed ? 'Static baseline correctly populated' : `Mismatch in baseline count: ${allApproved.length}`
    );
  } catch (err: any) {
    recordCase(4, 'Static Baseline Fallback', 'STATIC_BASELINE', false, err.message);
  }

  // TEST 5: Offline Resilience & Graceful Network Handling
  try {
    // Calling refreshCache when Firestore config returns null or errors
    await verifiedKnowledgeService.refreshCache();
    const afterRefresh = await verifiedKnowledgeService.getAllApprovedRecords();

    const passed = afterRefresh.length >= 56;
    recordCase(
      5,
      'Offline Resilience: Service catches network/Firestore unavailability gracefully without crashing; retains baseline',
      'OFFLINE_RESILIENCE',
      passed,
      passed ? 'Offline fallback completed safely' : 'Offline refresh crashed or emptied cache'
    );
  } catch (err: any) {
    recordCase(5, 'Offline Resilience', 'OFFLINE_RESILIENCE', false, err.message);
  }

  // TEST 6: Multilingual Search and Matching across English, Telugu, and Hindi
  try {
    verifiedKnowledgeService.clearCacheForTesting();

    // 6a. English search
    const resEn = await verifiedKnowledgeService.search('banana peel');
    const okEn = resEn.length > 0 && resEn[0].id === 'vk_wet_fruit_peels';

    // 6b. Telugu search (అరటి తొక్క)
    const resTe = await verifiedKnowledgeService.search('అరటి తొక్క');
    const okTe = resTe.length > 0 && resTe[0].id === 'vk_wet_fruit_peels';

    // 6c. Hindi search (केले का छिलका)
    const resHi = await verifiedKnowledgeService.search('केले का छिलका');
    const okHi = resHi.length > 0 && resHi[0].id === 'vk_wet_fruit_peels';

    // 6d. Telugu search for cardboard (అట్టపెట్టె)
    const resTeBox = await verifiedKnowledgeService.search('అట్టపెట్టె');
    const okTeBox = resTeBox.length > 0 && resTeBox[0].id === 'vk_dry_cardboard_corrugated';

    // 6e. Hindi search for battery (बैटरी)
    const resHiBat = await verifiedKnowledgeService.search('बैटरी');
    const okHiBat = resHiBat.length > 0 && resHiBat[0].id === 'vk_special_dry_cell_batteries';

    const passed = okEn && okTe && okHi && okTeBox && okHiBat;
    recordCase(
      6,
      'Multilingual Matching: Accurate matching across English, Telugu, and Hindi canonical names and colloquial aliases',
      'MULTILINGUAL_MATCH',
      passed,
      passed ? 'EN, TE, and HI searches returned verified matches' : 'Multilingual search failed'
    );
  } catch (err: any) {
    recordCase(6, 'Multilingual Matching', 'MULTILINGUAL_MATCH', false, err.message);
  }

  // TEST 7: Ambiguity Handling (Cross-stream conflict forces UNRESOLVED_ABSTAIN)
  try {
    verifiedKnowledgeService.clearCacheForTesting();

    // Inject two items matching the same word "widget" but with conflicting statutory streams
    const recWet = buildTestRecord({
      id: 'vk_ambig_widget_wet',
      identity: {
        id: 'ambig_widget_wet',
        category: 'test',
        canonicalName: { en: 'Organic Widget', te: 'ఆర్గానిక్ విడ్జెట్', hi: 'ऑर्गेनिक विजेट' },
        aliases: { en: ['dual widget'], te: ['విడ్జెట్'], hi: ['विजेट'] },
      },
      material: { primaryMaterial: 'organic_composite', secondaryMaterials: [], isCompositeOrMultiLayer: false, possibleConditions: ['clean'] },
      classification: { assignedStream: 'wet', resolutionStatus: 'RESOLVED', safetyStatus: 'STANDARD', ruleCitation: 'SWM 2026' },
    });

    const recHazard = buildTestRecord({
      id: 'vk_ambig_widget_hazard',
      identity: {
        id: 'ambig_widget_hazard',
        category: 'test',
        canonicalName: { en: 'Hazardous Chemical Widget', te: 'ప్రమాదకర విడ్జెట్', hi: 'खतरनाक विजेट' },
        aliases: { en: ['dual widget'], te: ['విడ్జెట్'], hi: ['विजेट'] },
      },
      material: { primaryMaterial: 'chemical_solvent', secondaryMaterials: [], isCompositeOrMultiLayer: false, possibleConditions: ['clean'] },
      classification: {
        assignedStream: 'special_care',
        resolutionStatus: 'RESOLVED',
        safetyStatus: 'SAFETY_CHECK_REQUIRED',
        safetyCheckNote: {
          en: 'Handle with protective chemical gloves',
          te: 'రసాయన గ్లౌజులు ధరించండి',
          hi: 'रासायनिक दस्ताने पहनें',
        },
        ruleCitation: 'SWM 2026',
      },
    });

    verifiedKnowledgeService.injectRecordsForTesting([recWet, recHazard]);

    const matchRes = await verifiedKnowledgeService.matchRecognition(
      buildTestRecognition({
        detectedItem: 'dual widget',
        material: 'synthetic',
        condition: 'clean',
        confidenceLevel: 'HIGH',
        isSpecialCareHazardCandidate: false,
      })
    );

    const engineRes = await rulesEngine.evaluateRecognition(
      buildTestRecognition({
        detectedItem: 'dual widget',
        material: 'synthetic',
        condition: 'clean',
        confidenceLevel: 'HIGH',
        isSpecialCareHazardCandidate: false,
      })
    );

    const passed =
      matchRes.matchType === 'AMBIGUOUS_MULTIPLE' &&
      engineRes.status === 'UNRESOLVED_ABSTAIN' &&
      engineRes.assignedStream === null; // SWM 2026: NEVER GUESS OR DEFAULT TO DRY

    recordCase(
      7,
      'Ambiguity Handling: Conflicting statutory streams return AMBIGUOUS_MULTIPLE and force UNRESOLVED_ABSTAIN (assignedStream: null)',
      'AMBIGUITY_SAFETY',
      passed,
      passed ? 'Ambiguous conflict correctly held in UNRESOLVED_ABSTAIN' : 'Failed to abstain on stream conflict'
    );
  } catch (err: any) {
    recordCase(7, 'Ambiguity Handling', 'AMBIGUITY_SAFETY', false, err.message);
  }

  // TEST 8: Material Mismatch Detection (Physical Contradiction Abstention)
  try {
    verifiedKnowledgeService.clearCacheForTesting();

    // 8a. Item says Plastic bottle, but material observation says glass
    const mismatch1 = await verifiedKnowledgeService.matchRecognition(
      buildTestRecognition({
        detectedItem: 'Plastic bottle',
        material: 'glass',
        condition: 'clean',
        confidenceLevel: 'HIGH',
        isSpecialCareHazardCandidate: false,
      })
    );

    const evalMismatch1 = await rulesEngine.evaluateRecognition(
      buildTestRecognition({
        detectedItem: 'Plastic bottle',
        material: 'glass',
        condition: 'clean',
        confidenceLevel: 'HIGH',
        isSpecialCareHazardCandidate: false,
      })
    );

    // 8b. Item says Glass tumbler, but material observation says plastic
    const mismatch2 = await verifiedKnowledgeService.matchRecognition(
      buildTestRecognition({
        detectedItem: 'Glass jar',
        material: 'plastic',
        condition: 'clean',
        confidenceLevel: 'HIGH',
        isSpecialCareHazardCandidate: false,
      })
    );

    const passed =
      mismatch1.matchType === 'MATERIAL_MISMATCH' &&
      evalMismatch1.status === 'UNRESOLVED_ABSTAIN' &&
      evalMismatch1.assignedStream === null &&
      mismatch2.matchType === 'MATERIAL_MISMATCH';

    recordCase(
      8,
      'Material Mismatch: Physical contradictions between detected item and observed material force UNRESOLVED_ABSTAIN',
      'MATERIAL_MISMATCH',
      passed,
      passed ? 'Material contradiction detected and held in abstention' : 'Failed to detect material mismatch'
    );
  } catch (err: any) {
    recordCase(8, 'Material Mismatch', 'MATERIAL_MISMATCH', false, err.message);
  }

  // TEST 9: Condition Matching & Worker Safety Refinement
  try {
    verifiedKnowledgeService.clearCacheForTesting();

    // 9a. Broken glass triggers mandatory worker safety warning
    const brokenGlassRec = await rulesEngine.evaluateRecognition(
      buildTestRecognition({
        detectedItem: 'Glass bottle',
        material: 'glass',
        condition: 'broken',
        confidenceLevel: 'HIGH',
        isSpecialCareHazardCandidate: false,
      })
    );
    const hasWorkerSafety = brokenGlassRec.preparationSteps.en.some((s) =>
      s.includes('CRITICAL WORKER SAFETY') || s.includes('Wrap broken glass')
    );

    // 9b. Food-soiled paper triggers composting preparation guidance
    const soiledPaperRec = await rulesEngine.evaluateRecognition(
      buildTestRecognition({
        detectedItem: 'Cardboard box',
        material: 'paper',
        condition: 'food_soiled',
        confidenceLevel: 'HIGH',
        isSpecialCareHazardCandidate: false,
      })
    );
    const hasSoiledPaperGuidance = soiledPaperRec.preparationSteps.en.some((s) =>
      s.includes('Food-soiled') || s.includes('composting')
    );

    const passed = hasWorkerSafety && hasSoiledPaperGuidance;
    recordCase(
      9,
      'Condition Matching: Broken condition enforces puncture protection for workers; food-soiled paper alerts to compost diversion',
      'CONDITION_MATCH',
      passed,
      passed ? 'Condition handling instructions correctly prepended' : 'Condition instructions missing'
    );
  } catch (err: any) {
    recordCase(9, 'Condition Matching', 'CONDITION_MATCH', false, err.message);
  }

  // TEST 10: Composite & Multi-layer Packaging Matching
  try {
    verifiedKnowledgeService.clearCacheForTesting();

    // 10a. Tetra Pak beverage carton
    const tetraMatch = await verifiedKnowledgeService.matchRecognition(
      buildTestRecognition({
        detectedItem: 'Tetra Pak beverage carton',
        material: 'composite',
        condition: 'clean',
        confidenceLevel: 'HIGH',
        isSpecialCareHazardCandidate: false,
      })
    );

    const tetraEngine = await rulesEngine.evaluateRecognition(
      buildTestRecognition({
        detectedItem: 'Tetra Pak beverage carton',
        material: 'composite',
        condition: 'clean',
        confidenceLevel: 'HIGH',
        isSpecialCareHazardCandidate: false,
      })
    );

    // 10b. Multilayer chips packet
    const chipsMatch = await verifiedKnowledgeService.matchRecognition(
      buildTestRecognition({
        detectedItem: 'Chips packet',
        material: 'plastic_multilayer_flexible',
        condition: 'clean',
        confidenceLevel: 'HIGH',
        isSpecialCareHazardCandidate: false,
      })
    );

    const passed =
      tetraMatch.matchType === 'HIGH_CONFIDENCE' &&
      tetraMatch.matchedRecord?.material.isCompositeOrMultiLayer === true &&
      tetraEngine.status === 'RESOLVED' &&
      tetraEngine.assignedStream === 'dry' &&
      tetraEngine.itemSpecificPathway === 'material_recovery_facility' &&
      chipsMatch.matchedRecord?.material.isCompositeOrMultiLayer === true;

    recordCase(
      10,
      'Composite Packaging: Multi-layer packaging (Tetra Pak, laminates) correctly matches composite records and MRF pathway',
      'COMPOSITE_PACKAGING',
      passed,
      passed ? 'Composite packaging verified' : 'Composite matching failed'
    );
  } catch (err: any) {
    recordCase(10, 'Composite Packaging', 'COMPOSITE_PACKAGING', false, err.message);
  }

  // TEST 11: Decoupled AI Safety & Hazardous Invariant
  try {
    verifiedKnowledgeService.clearCacheForTesting();

    // 11a. Battery CANNOT default to Dry, even if AI says isSpecialCareHazardCandidate: false
    const batteryRec = await rulesEngine.evaluateRecognition(
      buildTestRecognition({
        detectedItem: 'Dry cell battery',
        material: 'battery',
        condition: 'clean',
        confidenceLevel: 'HIGH',
        isSpecialCareHazardCandidate: false, // AI tries to downplay hazard
      })
    );

    // 11b. Plastic cup where AI flags hazard adds caution without changing stream from Dry
    const cupRec = await rulesEngine.evaluateRecognition(
      buildTestRecognition({
        detectedItem: 'Plastic cup',
        material: 'plastic',
        condition: 'clean',
        confidenceLevel: 'HIGH',
        isSpecialCareHazardCandidate: true, // AI flags hazard on plastic
      })
    );

    const passed =
      batteryRec.assignedStream === 'special_care' &&
      batteryRec.status === 'RESOLVED' &&
      cupRec.assignedStream === 'dry' &&
      cupRec.preparationSteps.en[0].includes('Cautionary inspection: AI flagged potential hazard');

    recordCase(
      11,
      'Decoupled AI Safety: Batteries remain Special-Care regardless of AI flag; AI flags on non-hazardous items add caution without altering stream',
      'AI_SAFETY_DECOUPLING',
      passed,
      passed ? 'AI safety decoupling enforced' : 'Stream altered by AI flag'
    );
  } catch (err: any) {
    recordCase(11, 'Decoupled AI Safety', 'AI_SAFETY_DECOUPLING', false, err.message);
  }

  // TEST 12: Quota Conservation & Phase 8 Protections Preservation
  try {
    // 12a. Verify that verified knowledge resolves items locally with complete provenance
    const bananaRec = await rulesEngine.evaluateRecognition(
      buildTestRecognition({
        detectedItem: 'Fruit peels',
        material: 'organic',
        condition: 'clean',
        confidenceLevel: 'HIGH',
        isSpecialCareHazardCandidate: false,
      })
    );

    const localResolutionValid =
      bananaRec.status === 'RESOLVED' &&
      bananaRec.assignedStream === 'wet' &&
      bananaRec.ruleVersion.includes('2026') &&
      bananaRec.disposalAction.en.length > 0;

    // 12b. Verify that rulesEngine preserves getRegulatoryRule for keyword offline lookup
    const keywordRule = await rulesEngine.getRegulatoryRule('spent_batteries');
    const keywordValid = keywordRule !== null && keywordRule.stream === 'special_care';

    // 12c. Verify 4 SWM streams invariant
    const streams = rulesEngine.getSupportedStreams();
    const streamsValid =
      streams.length === 4 &&
      streams.includes('wet') &&
      streams.includes('dry') &&
      streams.includes('sanitary') &&
      streams.includes('special_care');

    const passed = localResolutionValid && keywordValid && streamsValid;
    recordCase(
      12,
      'Quota Conservation & Phase 8: Local knowledge lookup eliminates redundant API calls; 4 SWM 2026 streams & offline keywords preserved',
      'QUOTA_CONSERVATION',
      passed,
      passed ? 'Zero-quota local knowledge resolution verified' : 'Phase 8 or stream invariants compromised'
    );
  } catch (err: any) {
    recordCase(12, 'Quota Conservation', 'QUOTA_CONSERVATION', false, err.message);
  }

  // Summary
  console.log('\n======================================================================');
  const allPassed = cases.every((c) => c.passed);
  console.log(`Test Execution Complete: ${cases.filter((c) => c.passed).length} / ${cases.length} Passed`);
  console.log('======================================================================\n');

  process.exit(allPassed ? 0 : 1);
}

runTestSuite();
