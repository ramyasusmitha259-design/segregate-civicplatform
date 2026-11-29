/**
 * Segregate Platform — Business & Establishment Workspace Automated Integration Test Suite.
 *
 * Verifies:
 * 1. Statutory Alignment with SWM Rules 2026 & Specialized Stream Separation
 * 2. 6 Primary Establishment Categories & Extensible Subcategories
 * 3. Bulk Waste Generator Threshold Determination (>= 100 kg/day)
 * 4. Establishment Registration & Profile Lifecycle (DRAFT -> SUBMITTED -> VERIFIED / REJECTED)
 * 5. Daily Waste Handover Logging, Worker Confirmation, and Contamination Handling
 * 6. Spot Inspections, Corrective Action Flags, and Closure Verification
 * 7. Multi-Municipality Isolation & Ward Jurisdiction Scoping
 * 8. Dashboard Aggregation & Category Distributions
 */

import { strict as assert } from 'assert';
import {
  ESTABLISHMENT_CATEGORIES,
  SPECIALIZED_STREAM_REGISTRY,
  EstablishmentMainCategory,
  SpecializedWasteStreamCategory,
} from '../src/core/types/establishment';
import {
  hasMunicipalPermission,
  getAllowedWorkspacesForRole,
  MunicipalRole,
  ROLE_PERMISSIONS,
} from '../src/core/types/municipal';
import { establishmentService } from '../src/core/services/EstablishmentService';
import {
  municipalAdministration,
  DEFAULT_PILOT_MUNICIPALITY_ID,
  AUTHORIZED_PLATFORM_OWNER_EMAIL,
} from '../src/core/services/MunicipalAdministrationService';

console.log('--- Starting Segregate Business & Establishment Workspace Integration Tests ---');

let passedAssertions = 0;
function testAssert(condition: boolean, message: string) {
  assert(condition, message);
  passedAssertions++;
}

// ============================================================================
// TEST SUITE 1: STATUTORY CATEGORIES & SPECIALIZED STREAMS REGISTRY
// ============================================================================
console.log('\n[1/8] Verifying Establishment Categories & Specialized Streams Registry...');

const expectedCategories: EstablishmentMainCategory[] = [
  'COMMERCIAL',
  'INDUSTRIAL',
  'EDUCATIONAL',
  'HEALTHCARE',
  'RESIDENTIAL_COMMUNITY',
  'PUBLIC_INSTITUTIONAL',
];

testAssert(
  expectedCategories.every((cat) => Boolean(ESTABLISHMENT_CATEGORIES[cat])),
  'All 6 master establishment categories must be defined in ESTABLISHMENT_CATEGORIES'
);

testAssert(
  ESTABLISHMENT_CATEGORIES.INDUSTRIAL.requiresSpecializedHandling === true,
  'Industrial establishments must require specialized handling'
);

testAssert(
  ESTABLISHMENT_CATEGORIES.HEALTHCARE.requiresSpecializedHandling === true,
  'Healthcare establishments must require specialized handling'
);

testAssert(
  ESTABLISHMENT_CATEGORIES.COMMERCIAL.defaultSubcategories.length >= 4,
  'Commercial category must supply default subcategories for common retail and food outlets'
);

// Specialized Streams
const expectedSpecialized: SpecializedWasteStreamCategory[] = [
  'INDUSTRIAL_HAZARDOUS',
  'BIOMEDICAL_INFECTIOUS',
  'ELECTRONIC_EWASTE',
  'LEAD_ACID_BATTERY',
  'CONSTRUCTION_DEMOLITION_CD',
  'USED_OIL_CHEMICAL',
  'PLASTIC_BULK_PACKAGING',
];

testAssert(
  expectedSpecialized.every((stream) => Boolean(SPECIALIZED_STREAM_REGISTRY[stream])),
  'All 7 specialized regulated waste streams must be registered'
);

testAssert(
  Object.values(SPECIALIZED_STREAM_REGISTRY).every((s) => s.permittedInMunicipalTipper === false),
  'Under SWM 2026, specialized streams must NOT be permitted in municipal household tippers'
);

testAssert(
  SPECIALIZED_STREAM_REGISTRY.BIOMEDICAL_INFECTIOUS.mandatoryAuthorisedDisposal === true,
  'Biomedical waste must mandate authorized disposal facility transfer (CBWTF)'
);

testAssert(
  SPECIALIZED_STREAM_REGISTRY.INDUSTRIAL_HAZARDOUS.requiredDocumentation.includes('Manifest Form 10'),
  'Industrial hazardous stream must require Manifest Form 10 documentation'
);

// ============================================================================
// TEST SUITE 2: ROLES, PERMISSIONS & WORKSPACE ACCESSIBILITY
// ============================================================================
console.log('\n[2/8] Verifying Roles, Permissions & Workspace Access...');

const establishmentRoles: MunicipalRole[] = [
  'ESTABLISHMENT_OWNER',
  'ESTABLISHMENT_MANAGER',
  'ESTABLISHMENT_STAFF',
  'ESTABLISHMENT_VIEWER',
];

testAssert(
  establishmentRoles.every((r) => getAllowedWorkspacesForRole(r).includes('ESTABLISHMENT')),
  'All establishment roles must have ESTABLISHMENT in their allowed workspaces'
);

testAssert(
  hasMunicipalPermission('ESTABLISHMENT_OWNER', 'ESTABLISHMENT_PROFILE_MANAGE') === true,
  'ESTABLISHMENT_OWNER must have ESTABLISHMENT_PROFILE_MANAGE permission'
);

testAssert(
  hasMunicipalPermission('ESTABLISHMENT_STAFF', 'ESTABLISHMENT_HANDOVER_RECORD') === true,
  'ESTABLISHMENT_STAFF must have ESTABLISHMENT_HANDOVER_RECORD permission'
);

testAssert(
  hasMunicipalPermission('ESTABLISHMENT_STAFF', 'ESTABLISHMENT_VERIFY') === false,
  'ESTABLISHMENT_STAFF must NOT have ESTABLISHMENT_VERIFY permission'
);

testAssert(
  hasMunicipalPermission('WARD_OFFICER', 'ESTABLISHMENT_VERIFY') === true,
  'WARD_OFFICER must hold ESTABLISHMENT_VERIFY permission'
);

testAssert(
  hasMunicipalPermission('SANITARY_INSPECTOR', 'ESTABLISHMENT_INSPECTION_RECORD') === true,
  'SANITARY_INSPECTOR must hold ESTABLISHMENT_INSPECTION_RECORD permission'
);

testAssert(
  getAllowedWorkspacesForRole('MUNICIPAL_ADMIN').includes('ESTABLISHMENT'),
  'MUNICIPAL_ADMIN must have access to ESTABLISHMENT workspace'
);

testAssert(
  getAllowedWorkspacesForRole('WARD_OFFICER').includes('ESTABLISHMENT'),
  'WARD_OFFICER must have access to ESTABLISHMENT workspace'
);

// ============================================================================
// TEST SUITE 3: INITIAL DEWAS DEMO SEED DATA
// ============================================================================
console.log('\n[3/8] Verifying Initial Dewas Demonstration Seed Data...');

establishmentService.reloadFromPersistence();

const allDewasEsts = establishmentService.getEstablishments(AUTHORIZED_PLATFORM_OWNER_EMAIL, {
  municipalityId: DEFAULT_PILOT_MUNICIPALITY_ID,
});

testAssert(allDewasEsts.length >= 5, 'Initial Dewas demonstration must seed at least 5 establishments');

const alkapuri = allDewasEsts.find((e) => e.name.includes('Alkapuri Supermarket'));
testAssert(Boolean(alkapuri), 'Alkapuri Supermarket must exist in seeded establishments');
testAssert(alkapuri?.mainCategory === 'COMMERCIAL', 'Alkapuri Supermarket must be category COMMERCIAL');
testAssert(alkapuri?.wardNumber === 1, 'Alkapuri Supermarket must be in Ward 1');
testAssert(alkapuri?.isBulkWasteGenerator === true, 'Alkapuri Supermarket (>100kg/day) must be flagged as Bulk Waste Generator');
testAssert(alkapuri?.registrationStatus === 'VERIFIED', 'Alkapuri Supermarket must be verified');

const diagnostic = allDewasEsts.find((e) => e.name.includes('Dewas Healthcare Diagnostic'));
testAssert(Boolean(diagnostic), 'Dewas Healthcare Diagnostic must exist in seed');
testAssert(diagnostic?.mainCategory === 'HEALTHCARE', 'Dewas Healthcare Diagnostics must be HEALTHCARE');
testAssert(
  Boolean(diagnostic?.wasteProfiles.some((p) => p.scope === 'SPECIALIZED_REGULATED')),
  'Dewas Healthcare Diagnostics must have specialized regulated biomedical waste stream'
);

const kshipra = allDewasEsts.find((e) => e.name.includes('Kshipra Agro'));
testAssert(Boolean(kshipra), 'Kshipra Agro Processing must exist in seed');
testAssert(kshipra?.mainCategory === 'INDUSTRIAL', 'Kshipra Agro must be category INDUSTRIAL');

const mendki = allDewasEsts.find((e) => e.name.includes('Mendki Public'));
testAssert(Boolean(mendki), 'Mendki School must exist in seed');
testAssert(mendki?.mainCategory === 'EDUCATIONAL', 'Mendki School must be category EDUCATIONAL');

const kalani = allDewasEsts.find((e) => e.name.includes('Kalani Heights'));
testAssert(Boolean(kalani), 'Kalani Heights Society must exist in seed');
testAssert(kalani?.mainCategory === 'RESIDENTIAL_COMMUNITY', 'Kalani Heights must be category RESIDENTIAL_COMMUNITY');
testAssert(kalani?.isBulkWasteGenerator === true, 'Residential communities must be flagged as bulk generators');

// ============================================================================
// TEST SUITE 4: ESTABLISHMENT REGISTRATION LIFECYCLE
// ============================================================================
console.log('\n[4/8] Testing Establishment Registration & Verification Lifecycle...');

const testManagerEmail = 'test.manager.shop@example.com';
const newEst = establishmentService.registerEstablishment(
  {
    name: 'Chamunda Sweet Mart & Restaurant',
    mainCategory: 'COMMERCIAL',
    subcategory: 'Restaurant & Food Outlet',
    municipalityId: DEFAULT_PILOT_MUNICIPALITY_ID,
    wardNumber: 2,
    address: 'Shop 14, Station Road, Dewas',
    locality: 'Station Road Market',
    authorizedContact: {
      fullName: 'Gopal Sharma',
      designation: 'Proprietor',
      email: testManagerEmail,
      phoneNumber: '+91 98260 11223',
    },
    wasteProfiles: [
      {
        streamId: 'str-food-wet',
        scope: 'MUNICIPAL_STANDARD',
        operationalCategory: 'wet',
        streamName: 'Kitchen Food Scraps & Wet Organic Waste',
        estimatedQuantityPerDayKg: 65,
        frequency: 'DAILY',
        segregationMethod: 'Direct food scrap separation into designated green bins',
        onSiteStorageType: 'PARTITIONED_BINS',
        authorizedDisposalRoute: 'Direct handover to DMC Route Tipper',
      },
      {
        streamId: 'str-packaging-dry',
        scope: 'MUNICIPAL_STANDARD',
        operationalCategory: 'dry',
        streamName: 'Paper & Sweet Box Packaging',
        estimatedQuantityPerDayKg: 15,
        frequency: 'DAILY',
        segregationMethod: 'Dry cardboard flatten & baling',
        onSiteStorageType: 'BALED_CORRAL',
        authorizedDisposalRoute: 'Direct handover to DMC Route Tipper / Recycler',
      },
    ],
    submitForVerification: true,
  },
  testManagerEmail
);

testAssert(Boolean(newEst.establishmentId), 'Newly registered establishment must receive an ID');
testAssert(newEst.registrationNumber.startsWith('EST-DEW-W2-'), 'Registration number must match pattern EST-DEW-W2-XXX');
testAssert(newEst.registrationStatus === 'SUBMITTED', 'Registration submitted with flag must have SUBMITTED status');
testAssert(newEst.wardNumber === 2, 'Ward number must be recorded as 2');
testAssert(newEst.isBulkWasteGenerator === false, 'Total 80 kg/day (<100 kg/day) must NOT be flagged bulk waste generator');

// Verify by Ward Officer
const wardOfficerEmail = 'officer.zone1@dmcdewas.in'; // Zonal Officer covering Ward 1-6
const verifiedEst = establishmentService.verifyEstablishment(
  newEst.establishmentId,
  wardOfficerEmail,
  'Field inspection confirmed source-segregation bins and kitchen composting plan.'
);

testAssert(verifiedEst.registrationStatus === 'VERIFIED', 'Establishment status must be VERIFIED after ward officer action');
testAssert(Boolean(verifiedEst.verificationDetails), 'Verification details must be attached');
testAssert(verifiedEst.verificationDetails?.verifiedByEmail === wardOfficerEmail, 'Verifier email must be recorded');
testAssert(verifiedEst.dataClassification === 'VERIFIED_OFFICIAL', 'Data classification must become VERIFIED_OFFICIAL');

// Test unauthorized verification attempt by citizen
let unauthorizedFailed = false;
try {
  establishmentService.verifyEstablishment(
    newEst.establishmentId,
    'random.citizen@example.com',
    'Self verification attempt'
  );
} catch (e: any) {
  unauthorizedFailed = true;
}
testAssert(unauthorizedFailed, 'Citizen must NOT be allowed to verify establishments');

// ============================================================================
// TEST SUITE 5: WASTE HANDOVER LOGGING & WORKER CONFIRMATION
// ============================================================================
console.log('\n[5/8] Testing Waste Handover Logging & Worker Confirmation...');

const handover = establishmentService.logHandover(
  newEst.establishmentId,
  {
    wasteStreamScope: 'MUNICIPAL_STANDARD',
    wasteCategory: 'wet',
    streamName: 'Kitchen Food Scraps & Wet Organic Waste',
    quantityReportedKg: 62.5,
    quantityUnit: 'KG',
    establishmentRemarks: '2 green drums handed over at 08:30 AM',
  },
  testManagerEmail
);

testAssert(Boolean(handover.handoverId), 'Handover record must receive an ID');
testAssert(handover.handoverStatus === 'PENDING_WORKER_CONFIRMATION', 'Initial status must be PENDING_WORKER_CONFIRMATION');
testAssert(handover.quantityReportedKg === 62.5, 'Exact weight must be preserved without artificial conversion');
testAssert(handover.provenanceSource === 'ESTABLISHMENT_SELF_REPORTED', 'Provenance must be ESTABLISHMENT_SELF_REPORTED');

// Sanitation Worker Confirmation
const workerEmail = 'worker.w1@dmcdewas.in';
const confirmedHandover = establishmentService.confirmHandoverByWorker(
  handover.handoverId,
  workerEmail,
  {
    compliance: 'FULL_COMPLIANCE',
    remarks: 'Received 2 drums of clean separated wet waste. Loaded into tipper MP-41-DA-1024.',
    vehicleNumber: 'MP-41-DA-1024',
  }
);

testAssert(confirmedHandover.handoverStatus === 'CONFIRMED_COLLECTED', 'Status must transition to CONFIRMED_COLLECTED');
testAssert(confirmedHandover.segregationComplianceObserved === 'FULL_COMPLIANCE', 'Compliance must be FULL_COMPLIANCE');
testAssert(confirmedHandover.provenanceSource === 'SANITATION_WORKER_OBSERVATION', 'Provenance must update to SANITATION_WORKER_OBSERVATION');
testAssert(confirmedHandover.workerEmail === workerEmail, 'Worker email must be recorded');

// Test Contaminated Handover Rejection
const contaminatedHandover = establishmentService.logHandover(
  newEst.establishmentId,
  {
    wasteStreamScope: 'MUNICIPAL_STANDARD',
    wasteCategory: 'wet',
    streamName: 'Kitchen Food Scraps',
    quantityReportedKg: 30,
    quantityUnit: 'KG',
    establishmentRemarks: 'Mixed morning bin',
  },
  testManagerEmail
);

const rejectedHandover = establishmentService.confirmHandoverByWorker(
  contaminatedHandover.handoverId,
  workerEmail,
  {
    compliance: 'COMMINGLED_REJECTED',
    remarks: 'Rejected pickup: Plastic packaging commingled in food waste. Advised re-sorting.',
    vehicleNumber: 'MP-41-DA-1024',
  }
);

testAssert(rejectedHandover.handoverStatus === 'REJECTED_CONTAMINATED', 'Status must be REJECTED_CONTAMINATED');
testAssert(rejectedHandover.segregationComplianceObserved === 'COMMINGLED_REJECTED', 'Observed compliance must be COMMINGLED_REJECTED');

// ============================================================================
// TEST SUITE 6: SPOT INSPECTIONS & COMPLIANCE LIFECYCLE
// ============================================================================
console.log('\n[6/8] Testing Compliance Inspections & Violation Closures...');

const inspectorEmail = AUTHORIZED_PLATFORM_OWNER_EMAIL; // Platform Administrator / Inspector
const inspection = establishmentService.recordInspection(
  newEst.establishmentId,
  {
    segregationPracticesObserved: 'POOR_MIXED_STREAM',
    onSiteCompostingStatus: 'ABSENT_REQUIRED',
    sanitaryWasteSeparationObserved: true,
    specializedHazardousSeparationObserved: true,
    findingsSummary: 'Customer dining area bins were commingled with beverage cups and paper napkins in wet bins.',
    correctiveActionsRequired: 'Install dual partitioned bins in dining area with bilingual pictorial labels within 5 days.',
    targetClosureDate: '2026-12-05',
  },
  inspectorEmail
);

testAssert(Boolean(inspection.inspectionId), 'Inspection record must receive an ID');
testAssert(inspection.closureStatus === 'CORRECTIVE_ACTION_REQUIRED', 'Inspection requiring action must be CORRECTIVE_ACTION_REQUIRED');
testAssert(inspection.inspectorEmail === inspectorEmail, 'Inspector email must be recorded');
testAssert(inspection.dataClassification === 'VERIFIED_OFFICIAL', 'Inspection must be VERIFIED_OFFICIAL');

// Close inspection after resolution
const closedInsp = establishmentService.closeInspection(
  inspection.inspectionId,
  inspectorEmail,
  'Re-inspected dining area. Color-coded dual bins installed and staff briefed on segregation.'
);

testAssert(closedInsp.closureStatus === 'CLOSED', 'Inspection status must be CLOSED');
testAssert(Boolean(closedInsp.closedAt), 'closedAt timestamp must be recorded');
testAssert(closedInsp.closedByEmail === inspectorEmail, 'closedByEmail must be recorded');

// ============================================================================
// TEST SUITE 7: MULTI-MUNICIPALITY & WARD JURISDICTION ISOLATION
// ============================================================================
console.log('\n[7/8] Testing Multi-Municipality Scoping & Ward Access Enforcement...');

// Manager can access their own establishment
const managerEst = establishmentService.getEstablishmentById(newEst.establishmentId, testManagerEmail);
testAssert(managerEst.establishmentId === newEst.establishmentId, 'Manager must be able to view their own establishment');

// Stranger citizen CANNOT access establishment
let strangerBlocked = false;
try {
  establishmentService.getEstablishmentById(newEst.establishmentId, 'random.user@external.com');
} catch (e: any) {
  strangerBlocked = true;
}
testAssert(strangerBlocked, 'Unrelated citizen must be blocked from accessing establishment details');

// Ward officer assigned to Ward 2 can access
const wardOfficerEst = establishmentService.getEstablishmentById(newEst.establishmentId, wardOfficerEmail);
testAssert(wardOfficerEst.establishmentId === newEst.establishmentId, 'Ward officer assigned to Ward 2 must have access');

// Cross-municipality isolation:
// Create an establishment in another municipality (e.g. Ujjain)
const ujjainStaffEmail = 'officer.zone1@dmcdewas.in'; // Dewas staff
let crossMuniBlocked = false;
try {
  // Dewas staff querying non-existent or other municipality
  establishmentService.getEstablishments(ujjainStaffEmail, { municipalityId: 'ujjain-umc-mp' });
} catch (e: any) {
  crossMuniBlocked = true;
}
testAssert(crossMuniBlocked, 'Dewas staff must be blocked from querying Ujjain establishments');

// ============================================================================
// TEST SUITE 8: DASHBOARD AGGREGATIONS & OVERVIEW
// ============================================================================
console.log('\n[8/8] Testing Dashboard Aggregations & Municipal Overview...');

const estDashboard = establishmentService.getEstablishmentDashboard(newEst.establishmentId, testManagerEmail);
testAssert(estDashboard.metrics.totalHandoversLogged >= 2, 'Dashboard must count at least 2 handovers');
testAssert(estDashboard.metrics.totalWasteReportedKg > 0, 'Dashboard total waste reported kg must be greater than zero');
testAssert(estDashboard.inspections.length >= 1, 'Dashboard must include recorded inspections');
testAssert(estDashboard.upcomingSchedules.length >= 2, 'Dashboard must compute upcoming collection cycles');
testAssert(estDashboard.regulatoryNotice.includes('SWM 2026'), 'Dashboard must display SWM 2026 statutory notice');

const muniOverview = establishmentService.getMunicipalEstablishmentsOverview(
  DEFAULT_PILOT_MUNICIPALITY_ID,
  AUTHORIZED_PLATFORM_OWNER_EMAIL
);

testAssert(muniOverview.totalRegistered >= 6, 'Municipal overview must reflect all registered establishments');
testAssert(muniOverview.verifiedCount >= 5, 'Verified count must be at least 5');
testAssert(muniOverview.bulkGeneratorsCount >= 3, 'Bulk generators count must be tracked');
testAssert(muniOverview.byCategory.length === 6, 'Category breakdown must include all 6 categories');

// ============================================================================
// TEST SUITE 9: SWM 2026 BULK WASTE GENERATOR (BWG) 3-CRITERIA EVALUATION & STATUSES
// ============================================================================
console.log('\n[9/13] Testing SWM Rules 2026 BWG 3-Criteria Evaluation & Eligibility Lifecycle...');

// Case A: Meets solid waste criterion (>= 100 kg/day) only
const assessmentWasteOnly = establishmentService.assessBwgEligibility({
  dailyWasteGenerationKg: 155,
  floorAreaSqM: 1200,
  waterConsumptionLitresPerDay: 5000,
});
testAssert(assessmentWasteOnly.qualifiesForBwg === true, '>= 100 kg/day waste must satisfy BWG qualification');
testAssert(assessmentWasteOnly.meetsWasteGenerationCriterion === true, 'meetsWasteGenerationCriterion must be true');
testAssert(assessmentWasteOnly.meetsFloorAreaCriterion === false, 'meetsFloorAreaCriterion must be false for 1,200 sqm');
testAssert(assessmentWasteOnly.meetsWaterConsumptionCriterion === false, 'meetsWaterConsumptionCriterion must be false for 5,000 L');

// Case B: Meets floor area criterion (>= 20,000 m²) only
const assessmentAreaOnly = establishmentService.assessBwgEligibility({
  dailyWasteGenerationKg: 40,
  floorAreaSqM: 25000,
  waterConsumptionLitresPerDay: 15000,
});
testAssert(assessmentAreaOnly.qualifiesForBwg === true, '>= 20,000 sqm floor area must satisfy BWG qualification');
testAssert(assessmentAreaOnly.meetsFloorAreaCriterion === true, 'meetsFloorAreaCriterion must be true for 25,000 sqm');
testAssert(assessmentAreaOnly.meetsWasteGenerationCriterion === false, 'meetsWasteGenerationCriterion must be false for 40 kg');

// Case C: Meets water consumption criterion (>= 40,000 L/day) only
const assessmentWaterOnly = establishmentService.assessBwgEligibility({
  dailyWasteGenerationKg: 60,
  floorAreaSqM: 4500,
  waterConsumptionLitresPerDay: 48000,
});
testAssert(assessmentWaterOnly.qualifiesForBwg === true, '>= 40,000 L/day water consumption must satisfy BWG qualification');
testAssert(assessmentWaterOnly.meetsWaterConsumptionCriterion === true, 'meetsWaterConsumptionCriterion must be true for 48,000 L');

// Case D: Small establishment meeting none of the criteria
const assessmentSmall = establishmentService.assessBwgEligibility({
  dailyWasteGenerationKg: 35,
  floorAreaSqM: 300,
  waterConsumptionLitresPerDay: 1200,
});
testAssert(assessmentSmall.qualifiesForBwg === false, 'Establishment meeting none of the 3 criteria is not eligible for BWG');

// Test 4 distinct statuses: NOT_ELIGIBLE, SELF_REPORTED, AWAITING_VERIFICATION, VERIFIED
const smallEst = establishmentService.registerEstablishment(
  {
    name: 'Malwa Stationary & Printing Hub',
    mainCategory: 'COMMERCIAL',
    subcategory: 'Retail Printing & Stationery',
    municipalityId: DEFAULT_PILOT_MUNICIPALITY_ID,
    wardNumber: 3,
    address: 'Shop 8, AB Road, Dewas',
    locality: 'AB Road Commercial Corridor',
    authorizedContact: {
      fullName: 'Ramesh Verma',
      designation: 'Owner',
      email: 'ramesh.verma@dewasstationery.example',
      phoneNumber: '+91 98261 55443',
    },
    wasteProfiles: [
      {
        streamId: 'str-dry-paper',
        scope: 'MUNICIPAL_STANDARD',
        operationalCategory: 'dry',
        streamName: 'Waste Paper Cuttings',
        estimatedQuantityPerDayKg: 20,
        frequency: 'DAILY',
        segregationMethod: 'Dry paper scrap bundling',
        onSiteStorageType: 'BALED_CORRAL',
        authorizedDisposalRoute: 'DMC Tipper / Recycler',
      },
    ],
    floorAreaSqM: 150,
    waterConsumptionLitresPerDay: 400,
  },
  'ramesh.verma@dewasstationery.example'
);
testAssert(smallEst.bwgDetails?.eligibilityStatus === 'NOT_ELIGIBLE', 'Small establishment must have NOT_ELIGIBLE status');
testAssert(smallEst.isBulkWasteGenerator === false, 'Small establishment isBulkWasteGenerator must be false');

// Apply for BWG verification for Chamunda Sweet Mart
const appliedEst = establishmentService.applyForBwgRegistration(
  newEst.establishmentId,
  {
    floorAreaSqM: 450,
    waterConsumptionLitresPerDay: 8000,
    onSiteProcessingDeclared: true,
    onSiteProcessingType: 'COMPOSTING_AEROBIC',
    onSiteCapacityKgPerDay: 50,
  },
  testManagerEmail
);
testAssert(appliedEst.bwgDetails?.eligibilityStatus === 'AWAITING_VERIFICATION', 'Status must transition to AWAITING_VERIFICATION');

// Verify BWG Registration by Ward Officer / Municipal Admin
const verifyResult = establishmentService.verifyBwgRegistration(
  newEst.establishmentId,
  {
    remarks: 'On-site audit confirmed peak wet waste 85 kg/day + dry packaging 30 kg/day = 115 kg/day (> 100 kg/day threshold).',
    onSiteProcessingCertified: true,
    onSiteProcessingDetails: 'Aerobic composting pit operational behind kitchen.',
  },
  wardOfficerEmail
);
testAssert(verifyResult.establishment.bwgDetails?.eligibilityStatus === 'VERIFIED', 'BWG status must transition to VERIFIED');
testAssert(verifyResult.establishment.isBulkWasteGenerator === true, 'isBulkWasteGenerator flag must become true upon BWG verification');
testAssert(Boolean(verifyResult.establishment.bwgDetails?.bwgCertificateNumber), 'Verified BWG must be issued an official certificate number');
testAssert(Boolean(verifyResult.certificate.certificateNumber), 'Certificate record must be returned');

// ============================================================================
// TEST SUITE 10: WASTE QUANTITY RECONCILIATION & NUMERICAL AUDIT
// ============================================================================
console.log('\n[10/13] Testing Waste Quantity Reconciliation & Investigation of Alkapuri Sample Data...');

// Fetch Alkapuri Supermarket dashboard
const alkapuriDash = establishmentService.getEstablishmentDashboard(alkapuri!.establishmentId, AUTHORIZED_PLATFORM_OWNER_EMAIL);
const recon = alkapuriDash.metrics.reconciliation;

testAssert(Boolean(recon), 'Dashboard metrics must include reconciliation data model');
testAssert(recon.estimatedDailyGenerationKg === 155, 'Alkapuri baseline generation must equal exactly 155 kg/day');
testAssert(recon.scheduledMunicipalDailyKg === 140, 'Municipal scheduled tipper waste must equal 140 kg/day (65 kg dry + 75 kg wet)');
testAssert(recon.periodicRecyclerStreamKg === 15, 'Periodic recycler stream must equal 15 kg/day (LDPE packaging baled on-site)');
testAssert(recon.actualHandoverReportedKg === 140, 'Actual handovers logged for daily cycle must equal 140 kg (62 kg cardboard + 78 kg food scraps)');
testAssert(recon.workerConfirmedHandoverKg === 140, 'Worker-confirmed collection must equal 140 kg (100% of handed-over stream)');
testAssert(
  recon.reconciliationNotes.includes('LDPE') || recon.reconciliationNotes.includes('recycler'),
  'Reconciliation explanation must explicitly document why 15 kg LDPE packaging is routed via recycler corral'
);

// ============================================================================
// TEST SUITE 11: SEGREGATION COMPLIANCE CALCULATION (EXPLICIT NUMERATOR / DENOMINATOR)
// ============================================================================
console.log('\n[11/13] Testing Segregation Compliance Calculation & Insufficient Evidence Safeguard...');

// Alkapuri: 2 handovers, both worker-confirmed FULL_COMPLIANCE
const alkapuriAudit = alkapuriDash.metrics.complianceAudit;
testAssert(alkapuriAudit.totalHandoversLogged === 2, 'Total logged handovers must be 2');
testAssert(alkapuriAudit.verifiedCompliantCount === 2, 'Verified compliant handovers must be 2');
testAssert(alkapuriAudit.complianceRatePct === 100, 'Compliance rate must be 100%');
testAssert(alkapuriAudit.insufficientEvidence === false, 'Sufficient evidence exists for Alkapuri');
testAssert(
  alkapuriAudit.evidenceSummary.includes('2 of 2 worker-audited handovers confirmed compliant (100%)'),
  'Summary string must show exact numerator/denominator and percentage'
);

// Newly registered small establishment with 0 handovers:
const smallDash = establishmentService.getEstablishmentDashboard(smallEst.establishmentId, 'ramesh.verma@dewasstationery.example');
const smallAudit = smallDash.metrics.complianceAudit;
testAssert(smallAudit.totalHandoversLogged === 0, 'Logged handovers for new establishment must be 0');
testAssert(smallAudit.insufficientEvidence === true, 'Must flag insufficientEvidence when 0 handovers evaluated');
testAssert(smallAudit.complianceRatePct === null, 'Compliance rate must be null when evidence is insufficient');
testAssert(
  smallAudit.evidenceSummary.includes('Insufficient evidence'),
  'Must not interpret missing violation records as proof of 100% compliance'
);

// Chamunda Sweet Mart: has 1 FULL_COMPLIANCE and 1 COMMINGLED_REJECTED (from Suite 5)
const chamundaDash = establishmentService.getEstablishmentDashboard(newEst.establishmentId, testManagerEmail);
const chamundaAudit = chamundaDash.metrics.complianceAudit;
testAssert(chamundaAudit.totalHandoversLogged === 2, 'Chamunda total handovers must be 2');
testAssert(chamundaAudit.verifiedCompliantCount === 1, 'Chamunda compliant handovers must be 1');
testAssert(chamundaAudit.nonCompliantCount === 1, 'Chamunda non-compliant handovers must be 1');
testAssert(chamundaAudit.complianceRatePct === 50, 'Compliance rate must be 50%');
testAssert(
  chamundaAudit.evidenceSummary.includes('1 of 2 worker-audited handovers confirmed compliant (50%)'),
  'Summary must reflect 1 of 2 (50%)'
);

// ============================================================================
// TEST SUITE 12: ON-SITE WET WASTE PROCESSING (COMPOSTING, BIO-METHANATION, OWC)
// ============================================================================
console.log('\n[12/13] Testing On-Site Wet Waste Processing Records & Capacity Tracking...');

// Retrieve seeded processing for Kshipra Agro
const kshipraProcessing = establishmentService.getOnSiteProcessingRecords(kshipra!.establishmentId, AUTHORIZED_PLATFORM_OWNER_EMAIL);
testAssert(kshipraProcessing.length >= 1, 'Kshipra Agro must have at least 1 seeded on-site wet waste processing record');
testAssert(kshipraProcessing[0].processingType === 'COMPOSTING_AEROBIC', 'Kshipra technology must be COMPOSTING_AEROBIC');
testAssert(kshipraProcessing[0].feedstockWetWasteKg === 300, 'Kshipra input waste must be 300 kg');
testAssert(kshipraProcessing[0].outputCompostKg === 45, 'Kshipra compost output must be 45 kg');

// Log new batch processing record
const newBatch = establishmentService.logOnSiteProcessing(
  kshipra!.establishmentId,
  {
    processingDate: '2026-11-28',
    processingType: 'BIO_METHANATION_BIOGAS',
    feedstockWetWasteKg: 120,
    outputCompostKg: 15,
    biogasYieldCubicMetres: 8.5,
    operatorName: 'Pradeep Malviya',
    operatorNotes: 'Anaerobic digester batch loaded with food processing organic residues.',
  },
  AUTHORIZED_PLATFORM_OWNER_EMAIL
);
testAssert(Boolean(newBatch.recordId), 'New on-site processing record must receive an ID');
testAssert(newBatch.processingType === 'BIO_METHANATION_BIOGAS', 'Technology must be recorded as BIO_METHANATION_BIOGAS');
testAssert(newBatch.feedstockWetWasteKg === 120, 'Feedstock weight must be 120 kg');

// Verify dashboard metrics reflect on-site processing
const kshipraDash = establishmentService.getEstablishmentDashboard(kshipra!.establishmentId, AUTHORIZED_PLATFORM_OWNER_EMAIL);
testAssert(kshipraDash.metrics.onSiteProcessedDailyKg > 0, 'Dashboard onSiteProcessedDailyKg metric must be populated');

// ============================================================================
// TEST SUITE 13: EXTENDED PRODUCER RESPONSIBILITY (EPR) & BULK CERTIFICATES
// ============================================================================
console.log('\n[13/13] Testing EPR Agreements, Recycler Tie-ups & BWG Certificates...');

// Alkapuri EPR Agreement for LDPE Packaging
const alkapuriAgreements = establishmentService.getBwgResponsibilityAgreements(alkapuri!.establishmentId, AUTHORIZED_PLATFORM_OWNER_EMAIL);
testAssert(alkapuriAgreements.length >= 1, 'Alkapuri must have at least 1 seeded EPR agreement');
testAssert(
  alkapuriAgreements.some((a) => a.authorizedWasteStream === 'PLASTIC_BULK_PACKAGING'),
  'Alkapuri must have authorized plastic recycler tie-up for LDPE packaging'
);

// Dewas Healthcare Diagnostics biomedical authorized disposal agreement
const diagAgreements = establishmentService.getBwgResponsibilityAgreements(diagnostic!.establishmentId, AUTHORIZED_PLATFORM_OWNER_EMAIL);
testAssert(diagAgreements.length >= 1, 'Dewas Diagnostics must have authorized disposal agreement');
testAssert(
  diagAgreements.some((a) => a.authorizedWasteStream === 'BIOMEDICAL_INFECTIOUS'),
  'Dewas Diagnostics must have CBWTF tie-up for biomedical stream'
);

// Register a new EPR tie-up
const newAgreement = establishmentService.registerBwgResponsibilityAgreement(
  alkapuri!.establishmentId,
  {
    establishmentId: alkapuri!.establishmentId,
    authorizedProcessorName: 'Dewas Paper Pulp & Recycling Mills Ltd',
    processorRegistrationNumber: 'MPPCB-EPR-PPR-2025-1104',
    authorizedWasteStream: 'BULK_DRY_RECYCLABLES',
    agreementValidityStart: '2026-01-01',
    agreementValidityEnd: '2027-12-31',
    manifestTrackingMechanism: 'Form 6 Inward Weighment Slips',
    verificationStatus: 'VERIFIED_ACTIVE',
    notes: 'Weekly bulk cardboard pickup from loading bay.',
  },
  AUTHORIZED_PLATFORM_OWNER_EMAIL
);
testAssert(Boolean(newAgreement.agreementId), 'New EPR agreement must receive an ID');
testAssert(newAgreement.processorRegistrationNumber === 'MPPCB-EPR-PPR-2025-1104', 'SPCB registration number must be recorded');

// Certificates
const alkapuriCerts = establishmentService.getBwgCertificates(alkapuri!.establishmentId, AUTHORIZED_PLATFORM_OWNER_EMAIL);
testAssert(alkapuriCerts.length >= 1, 'Alkapuri must have an official BWG certificate');
testAssert(alkapuriCerts[0].certificateNumber.startsWith('BWG-DMC-2026-'), 'Certificate number must follow BWG-DMC-2026- prefix');
testAssert(Boolean(alkapuriCerts[0].qrVerificationToken), 'Certificate must possess QR verification token');
testAssert(alkapuriCerts[0].status === 'ACTIVE_VALID', 'Certificate status must be ACTIVE_VALID');

// ============================================================================
// TEST SUITE 14: OFFICIAL BWG & EBWGR CERTIFICATE SAFEGUARDS & QR RESOLUTION
// ============================================================================
console.log('\n[14/16] Testing SWM 2026 Certificate Safeguards, Portal References & QR Resolution...');

// 14.1 Demonstration certificates must be clearly labeled as SIMULATED
testAssert(alkapuriCerts[0].isSimulated === true, 'Seeded demo certificate must be flagged as isSimulated: true');
testAssert(
  Boolean(alkapuriCerts[0].certificateTitle?.includes('SIMULATED') || alkapuriCerts[0].certificateTitle?.includes('NOT AN OFFICIAL CERTIFICATE')),
  'Demo certificate must bear SIMULATED – NOT AN OFFICIAL CERTIFICATE title'
);
testAssert(
  alkapuriCerts[0].statutoryDisclaimer.includes('SWM Rules 2026') && (alkapuriCerts[0].statutoryDisclaimer.includes('centralized') && alkapuriCerts[0].statutoryDisclaimer.includes('portal')),
  'Demo certificate must contain statutory disclaimer on authorized local body portal issuance'
);

// 14.2 Authorised municipal users recording genuine certificate references
const { certificate: officialCert } = establishmentService.recordOfficialCertificate(
  alkapuri!.establishmentId,
  {
    certificateNumber: 'BWG-DEWAS-W1-OFFICIAL-01',
    officialPortalReferenceNumber: 'MP-EBWGR-2026-99014',
    documentUploadReference: 'DOC-MUNICIPAL-DMC-ALKAPURI-2026.pdf',
    validUntilDate: '2027-11-28',
    remarks: 'Full on-site segregation and secondary transfer audited by Sanitary Inspector Sharma.',
    onSiteProcessingCertified: true,
    onSiteProcessingDetails: '150 kg/day OWC unit operational',
  },
  AUTHORIZED_PLATFORM_OWNER_EMAIL
);
testAssert(officialCert.isSimulated === false, 'Official recorded certificate must have isSimulated: false');
testAssert(officialCert.officialPortalReferenceNumber === 'MP-EBWGR-2026-99014', 'Official portal reference number must match');
testAssert(officialCert.documentUploadReference === 'DOC-MUNICIPAL-DMC-ALKAPURI-2026.pdf', 'Document upload reference must be recorded');
testAssert(officialCert.status === 'ACTIVE_VALID', 'Recorded certificate status must be ACTIVE_VALID');

// 14.3 Rejecting BWG Application workflow with mandatory recorded justification
const rejEst = establishmentService.rejectBwgApplication(
  diagnostic!.establishmentId,
  'Site audit revealed inadequate on-site storage and lack of separate sanitary/hazardous bins.',
  AUTHORIZED_PLATFORM_OWNER_EMAIL
);
testAssert(rejEst.bwgDetails?.eligibilityStatus === 'APPLICATION_REJECTED', 'Establishment status must become APPLICATION_REJECTED');
testAssert(
  Boolean(rejEst.bwgDetails?.verificationRemarks?.includes('inadequate on-site storage')),
  'Rejection remarks must record mandatory inspector reason'
);

// 14.4 Decentralized QR Verification Token Resolution
const qrResolved = establishmentService.verifyQrToken(officialCert.qrVerificationToken);
testAssert(qrResolved.isValid === true, 'QR token must resolve to valid certificate');
testAssert(qrResolved.isSimulated === false, 'Real recorded certificate QR must indicate isSimulated: false');
testAssert(qrResolved.certificateNumber === 'BWG-DEWAS-W1-OFFICIAL-01', 'QR token resolution must return correct certificateNumber');
testAssert(qrResolved.establishmentName === alkapuri!.name, 'QR token resolution must return correct establishmentName');
testAssert(
  Boolean(qrResolved.statutoryDisclaimer) && qrResolved.statutoryDisclaimer.includes('SWM Rules 2026'),
  'QR token resolution must include statutory disclaimer'
);

// 14.5 Unknown QR token handling
const invalidQr = establishmentService.verifyQrToken('invalid-non-existent-token-abc');
testAssert(invalidQr.isValid === false, 'Non-existent QR token must resolve to isValid: false');
testAssert(Boolean(invalidQr.statutoryDisclaimer), 'Invalid QR resolution must still provide statutory guidance');

// ============================================================================
// TEST SUITE 15: STREAM-BY-STREAM DAILY INVENTORY RECONCILIATION & ALKAPURI AUDIT
// ============================================================================
console.log('\n[15/16] Testing Stream-by-Stream Daily Inventory Reconciliation & Alkapuri Balance...');

// 15.1 Alkapuri Seeded Stream Inventories
const alkapuriInventories = establishmentService.getStreamInventories(alkapuri!.establishmentId, AUTHORIZED_PLATFORM_OWNER_EMAIL);
testAssert(alkapuriInventories.length === 3, 'Alkapuri must have 3 stream-by-stream inventory records');

// Cardboard stream check: Opening 5 + Gen 65 - Handover 62 = Closing 8
const cardboardInv = alkapuriInventories.find((i) => i.streamId === 'ws-est1-01');
testAssert(Boolean(cardboardInv), 'Cardboard inventory record must exist');
testAssert(cardboardInv!.openingStockKg === 5, 'Cardboard opening stock must be 5 kg');
testAssert(cardboardInv!.wasteGeneratedKg === 65, 'Cardboard generated mass must be 65 kg');
testAssert(cardboardInv!.quantityHandedOverKg === 62, 'Cardboard handed over must be 62 kg');
testAssert(cardboardInv!.closingStockKg === 8, 'Cardboard closing stock must be 8 kg (5 + 65 - 62)');
testAssert(cardboardInv!.destinationEntityName.includes('Compactor'), 'Cardboard destination must be Municipal Dry Waste Compactor');

// Food scraps stream check: Opening 0 + Gen 78 - Handover 78 = Closing 0 (+3 kg Monday delivery variation)
const foodInv = alkapuriInventories.find((i) => i.streamId === 'ws-est1-02');
testAssert(Boolean(foodInv), 'Food scraps inventory record must exist');
testAssert(foodInv!.openingStockKg === 0, 'Food scraps opening stock must be 0 kg');
testAssert(foodInv!.wasteGeneratedKg === 78, 'Food scraps generated mass must be 78 kg');
testAssert(foodInv!.quantityHandedOverKg === 78, 'Food scraps handed over must be 78 kg');
testAssert(foodInv!.closingStockKg === 0, 'Food scraps closing stock must be 0 kg');

// LDPE stretch wrap check: Opening 15 + Gen 15 - Handover 0 = Closing 30 (Alternate-day recycler buyback)
const ldpeInv = alkapuriInventories.find((i) => i.streamId === 'ws-est1-03');
testAssert(Boolean(ldpeInv), 'LDPE packaging inventory record must exist');
testAssert(ldpeInv!.openingStockKg === 15, 'LDPE opening stock must be 15 kg');
testAssert(ldpeInv!.wasteGeneratedKg === 15, 'LDPE generated mass must be 15 kg');
testAssert(ldpeInv!.quantityHandedOverKg === 0, 'LDPE daily tipper handover must be 0 kg (alternate-day collection)');
testAssert(ldpeInv!.closingStockKg === 30, 'LDPE closing stock must be 30 kg (15 + 15 - 0)');

// 15.2 Material Balance Formula Validation: Opening + Generated - HandedOver = Closing
for (const inv of alkapuriInventories) {
  testAssert(
    inv.openingStockKg + inv.wasteGeneratedKg - inv.quantityHandedOverKg === inv.closingStockKg,
    `Inventory balance must hold for ${inv.streamName}: ${inv.openingStockKg} + ${inv.wasteGeneratedKg} - ${inv.quantityHandedOverKg} = ${inv.closingStockKg}`
  );
}

// 15.3 Alkapuri Overall Reconciliation Proof (155 kg baseline vs 140 kg daily municipal handover)
const totalDailyMunicipalHandover = alkapuriInventories.reduce((sum, i) => sum + i.quantityHandedOverKg, 0);
testAssert(totalDailyMunicipalHandover === 140, 'Total daily municipal handover must reconcile to 140 kg (62 cardboard + 78 food)');
testAssert(ldpeInv!.closingStockKg === 30, 'LDPE closing stock must be 30 kg stored in baling corral');

// 15.4 Log new stream inventory balance
const newInvRecord = establishmentService.recordStreamInventory(
  alkapuri!.establishmentId,
  {
    date: '2026-11-28',
    streamId: 'ws-est1-01',
    openingStockKg: 8,
    wasteGeneratedKg: 64,
    quantityHandedOverKg: 65,
    destinationType: 'MUNICIPAL_DRY_COMPACTOR',
    destinationEntityName: 'Ward 1 Dry Waste Compactor',
    measurementMethod: 'PLATFORM_SCALE',
    reconciliationNotes: 'Daily evening baling weighment',
  },
  AUTHORIZED_PLATFORM_OWNER_EMAIL
);
testAssert(newInvRecord.closingStockKg === 7, 'New inventory closing stock must be 8 + 64 - 65 = 7 kg');
testAssert(newInvRecord.measurementMethod === 'PLATFORM_SCALE', 'Measurement method must be PLATFORM_SCALE');

// ============================================================================
// TEST SUITE 16: PLASTIC RECYCLER CONSIGNMENT TRANSFERS & STATUTORY EPR
// ============================================================================
console.log('\n[16/16] Testing Plastic Recycler Transfers & Statutory EPR Safeguards...');

// 16.1 Seeded plastic recycler transfers for Alkapuri
const alkapuriTransfers = establishmentService.getPlasticRecyclerTransfers(alkapuri!.establishmentId, AUTHORIZED_PLATFORM_OWNER_EMAIL);
testAssert(alkapuriTransfers.length >= 1, 'Alkapuri must have at least 1 plastic recycler transfer record');

const transfer1 = alkapuriTransfers[0];
testAssert(transfer1.materialCategory === 'PWM_CATEGORY_III_FLEXIBLE_LDPE', 'Material category must be PWM Category III (Flexible LDPE)');
testAssert(transfer1.quantityTransferredKg === 60, 'Quantity transferred must be 60 kg');
testAssert(Boolean(transfer1.weighmentReceiptNumber), 'Weighment receipt number must be recorded');
testAssert(Boolean(transfer1.consignmentFormNumber), 'Form 6 consignment chit must be recorded');
testAssert(Boolean(transfer1.spcbRegistrationNumber), 'SPCB registration number must be recorded');
testAssert(Boolean(transfer1.cpcbEprPortalRegistrationNumber), 'CPCB centralized portal registration must be recorded');
testAssert(transfer1.verificationStatus === 'VERIFIED_ACTIVE', 'Transfer status must be VERIFIED_ACTIVE');

// 16.2 Statutory EPR Disclaimer Verification
testAssert(
  Boolean(transfer1.statutoryEprDisclaimer) && transfer1.statutoryEprDisclaimer.includes('CPCB') && transfer1.statutoryEprDisclaimer.includes('portal'),
  'Plastic recycler transfer must include statutory notice that buybacks do not equal automatic EPR fulfillment'
);

// 16.3 Record new plastic recycler consignment transfer
const newTransfer = establishmentService.recordPlasticRecyclerTransfer(
  alkapuri!.establishmentId,
  {
    recyclerName: 'Dewas EcoPlast Synthetics Pvt Ltd',
    recyclerAddress: 'Plot 88, Sector 3, Industrial Area Dewas, MP 455001',
    recyclerContact: '+91 7272 254100',
    spcbRegistrationNumber: 'MPPCB-PWM-2025-081',
    cpcbEprPortalRegistrationNumber: 'CPCB-EPR-2026-MP-1002',
    materialCategory: 'PWM_CATEGORY_III_FLEXIBLE_LDPE',
    materialDescription: 'Clean secondary LDPE pallet stretch film and strapping',
    transferDate: '2026-11-28',
    quantityTransferredKg: 30,
    weighmentReceiptNumber: 'REC-ECO-2026-11-301',
    consignmentFormNumber: 'Form 6 Chit #8890',
    eprCreditCertificateRef: 'EPR-CR-2026-Q4-0512',
  },
  AUTHORIZED_PLATFORM_OWNER_EMAIL
);
testAssert(newTransfer.quantityTransferredKg === 30, 'New transfer quantity must be 30 kg');
testAssert(newTransfer.eprCreditCertificateRef === 'EPR-CR-2026-Q4-0512', 'EPR credit certificate reference must match');
testAssert(newTransfer.verificationStatus === 'PENDING_WARD_REVIEW', 'New transfer status must be PENDING_WARD_REVIEW');

// Verify dashboard payload contains stream inventories and recycler transfers
const alkapuriUpdatedDash = establishmentService.getEstablishmentDashboard(alkapuri!.establishmentId, AUTHORIZED_PLATFORM_OWNER_EMAIL);
testAssert(alkapuriUpdatedDash.streamInventories.length >= 3, 'Dashboard payload must contain stream inventories');
testAssert(alkapuriUpdatedDash.recyclerTransfers.length >= 2, 'Dashboard payload must contain plastic recycler transfers');
testAssert(alkapuriUpdatedDash.certificates.length >= 2, 'Dashboard payload must contain both simulated and official certificates');

console.log(`\n================================================================`);
console.log(` ALL ${passedAssertions} BUSINESS & ESTABLISHMENT ASSERTIONS PASSED PERFECTLY!`);
console.log(`================================================================\n`);

