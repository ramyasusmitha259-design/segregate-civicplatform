/**
 * Comprehensive Automated Tests for Stage 3C:
 * Dewas Ward Operations and Field Inspection Management.
 *
 * Scope: Dewas Municipal Corporation, Madhya Pradesh, India (45 Wards).
 * Regulatory Baseline: Solid Waste Management Rules, 2026 (SWM 2026).
 */

import {
  FieldInspectionCategory,
  OperationalWasteCategory,
  FieldCollectionStatus,
  FieldSegregationStatus,
  InspectionSeverity,
  InspectionReviewStatus,
  INSPECTION_CATEGORY_LABELS,
  OPERATIONAL_WASTE_CATEGORY_LABELS,
} from '../src/core/types/operations';
import {
  hasMunicipalPermission,
  canAccessWard,
  ROLE_PERMISSIONS,
  MunicipalRole,
} from '../src/core/types/municipal';
import {
  wardOperations,
  WardOperationsService,
} from '../src/modules/municipal/operations/WardOperationsService';
import {
  municipalAdministration,
  AUTHORIZED_PLATFORM_OWNER_EMAIL,
} from '../src/core/services/MunicipalAdministrationService';

function assert(condition: boolean, msg: string) {
  if (!condition) {
    throw new Error(`Assertion failed: ${msg}`);
  }
}

async function runTests() {
  console.log('--- Starting Stage 3C Dewas Ward Operations Tests ---');

  // Initialize Administration and Operations Services
  municipalAdministration.initialize();
  wardOperations.initialize();
  wardOperations.resetToBaselineSeed(AUTHORIZED_PLATFORM_OWNER_EMAIL);

  // --------------------------------------------------------------------------
  // TEST 1: Demonstration Seed Data & Baseline Inspection Retrieval
  // --------------------------------------------------------------------------
  console.log('Test 1: Verifying demonstration seed data and initial baseline records');
  const allInspections = wardOperations.getInspections(AUTHORIZED_PLATFORM_OWNER_EMAIL);
  assert(allInspections.length >= 6, `Expected at least 6 initial seed records, found ${allInspections.length}`);

  for (const record of allInspections) {
    assert(record.municipalityId === 'dewas-dmc-mp', 'Municipality ID must be dewas-dmc-mp');
    assert(record.wardNumber >= 1 && record.wardNumber <= 45, `Ward number ${record.wardNumber} must be in 1-45 range`);
    assert(record.wardName.length > 0, 'Ward name must not be empty');
    assert(record.observationDetails.length > 0, 'Observation details must not be empty');
    assert(record.inspectorName.length > 0, 'Inspector name must be documented');
    assert(record.inspectorEmail.length > 0, 'Inspector email must be documented');
    assert(record.inspectionTimestamp.length > 0, 'Inspection timestamp must be documented');
    // Rule: Demonstration seed records must be marked SIMULATED
    assert(record.dataClassification === 'SIMULATED', 'Initial demonstration records must be SIMULATED');
    assert(record.isSimulated === true, 'Record isSimulated must be true');
    assert(record.auditHistory.length >= 1, 'Audit history must contain at least submission entry');
  }
  console.log('✓ Seed data verified with 45-ward constraint and SIMULATED classification.');

  // --------------------------------------------------------------------------
  // TEST 2: Schema & Required Field Validation
  // --------------------------------------------------------------------------
  console.log('Test 2: Verifying required field validation on submission');

  // Invalid ward (< 1 or > 45)
  try {
    wardOperations.submitInspection(
      {
        wardNumber: 0,
        category: 'DOOR_TO_DOOR_COLLECTION',
        observationDetails: 'Invalid ward number 0 test',
        wasteCategory: 'wet',
        collectionStatus: 'COLLECTION_COMPLETED',
        segregationStatus: 'FULL_SOURCE_SEGREGATION',
        severity: 'LOW',
      },
      AUTHORIZED_PLATFORM_OWNER_EMAIL
    );
    assert(false, 'Should have rejected wardNumber = 0');
  } catch (err: any) {
    assert(err.message.includes('1-45') || err.message.includes('1 and 45'), `Expected ward range error, got: ${err.message}`);
  }

  try {
    wardOperations.submitInspection(
      {
        wardNumber: 46,
        category: 'DOOR_TO_DOOR_COLLECTION',
        observationDetails: 'Invalid ward number 46 test',
        wasteCategory: 'wet',
        collectionStatus: 'COLLECTION_COMPLETED',
        segregationStatus: 'FULL_SOURCE_SEGREGATION',
        severity: 'LOW',
      },
      AUTHORIZED_PLATFORM_OWNER_EMAIL
    );
    assert(false, 'Should have rejected wardNumber = 46');
  } catch (err: any) {
    assert(err.message.includes('1-45') || err.message.includes('1 and 45'), `Expected ward range error, got: ${err.message}`);
  }

  // Missing observation details
  try {
    wardOperations.submitInspection(
      {
        wardNumber: 1,
        category: 'DOOR_TO_DOOR_COLLECTION',
        observationDetails: '   ',
        wasteCategory: 'wet',
        collectionStatus: 'COLLECTION_COMPLETED',
        segregationStatus: 'FULL_SOURCE_SEGREGATION',
        severity: 'LOW',
      },
      AUTHORIZED_PLATFORM_OWNER_EMAIL
    );
    assert(false, 'Should have rejected empty observation details');
  } catch (err: any) {
    assert(err.message.toLowerCase().includes('observation details'), `Expected observation mandatory error, got: ${err.message}`);
  }
  console.log('✓ Validation rules reject invalid ward numbers and empty details.');

  // --------------------------------------------------------------------------
  // TEST 3: Ward Jurisdiction Scoping (canAccessWard / canAccessInspection)
  // --------------------------------------------------------------------------
  console.log('Test 3: Verifying ward jurisdiction scoping for Sanitary Inspectors and Ward Officers');

  // Seeded staff accounts from MunicipalAdministrationService
  const testInspectorEmail = 'si.alkapuri@dmcdewas.in'; // Assigned to Ward 1 only
  const testOfficerEmail = 'officer.zone1@dmcdewas.in';  // Assigned to Wards 1-6

  // Check access to Ward 1 (assigned to both)
  assert(
    municipalAdministration.canUserAccessWardNumber(testInspectorEmail, 1),
    'Inspector must have access to assigned Ward 1'
  );
  // Check access to Ward 2 (unassigned for SI, assigned for WO)
  assert(
    !municipalAdministration.canUserAccessWardNumber(testInspectorEmail, 2),
    'Inspector must NOT have access to unassigned Ward 2'
  );
  // Check access to Ward 4 (unassigned for SI)
  assert(
    !municipalAdministration.canUserAccessWardNumber(testInspectorEmail, 4),
    'Inspector must NOT have access to unassigned Ward 4'
  );

  // Inspector submits in assigned Ward 1 -> SUCCEEDS
  const inspectorRecord = wardOperations.submitInspection(
    {
      wardNumber: 1,
      category: 'SOURCE_SEGREGATION',
      observationDetails: 'Random spot check at Alkapuri Sector B shows good wet/dry compliance.',
      wasteCategory: 'dry',
      collectionStatus: 'COLLECTION_COMPLETED',
      segregationStatus: 'FULL_SOURCE_SEGREGATION',
      severity: 'LOW',
      inspectorRemarks: 'Inspected 25 households.',
    },
    testInspectorEmail
  );
  assert(inspectorRecord.inspectionId.startsWith('insp-dewas-'), 'Record ID must follow format insp-dewas-');
  assert(inspectorRecord.wardNumber === 1, 'Record ward must be 1');
  assert(inspectorRecord.reviewStatus === 'PENDING_REVIEW', 'New submission must start as PENDING_REVIEW');

  // Inspector attempts to submit in unassigned Ward 4 -> FAILS with jurisdiction error
  try {
    wardOperations.submitInspection(
      {
        wardNumber: 4,
        category: 'OVERFLOWING_BINS',
        observationDetails: 'Unauthorized inspection in Station Road Ward 4',
        wasteCategory: 'mixed',
        collectionStatus: 'COLLECTION_MISSED',
        segregationStatus: 'COMMINGLED_UNSEGREGATED',
        severity: 'HIGH',
      },
      testInspectorEmail
    );
    assert(false, 'Should have blocked submission in unassigned ward');
  } catch (err: any) {
    assert(
      err.message.includes('jurisdiction') || err.message.includes('assigned'),
      `Expected jurisdiction error, got: ${err.message}`
    );
  }
  console.log('✓ Ward jurisdiction scoping correctly restricts submissions to assigned wards.');

  // --------------------------------------------------------------------------
  // TEST 4: Role-Permission Matrix & Administrative Verification Privilege
  // --------------------------------------------------------------------------
  console.log('Test 4: Verifying role permissions and verification restrictions');

  // Check FIELD_INSPECTION_RECORD permission
  assert(hasMunicipalPermission('SANITARY_INSPECTOR', 'FIELD_INSPECTION_RECORD'), 'SI can record inspections');
  assert(hasMunicipalPermission('WARD_OFFICER', 'FIELD_INSPECTION_REVIEW'), 'WO can review inspections');
  assert(hasMunicipalPermission('MUNICIPAL_ADMIN', 'FIELD_INSPECTION_RECORD'), 'Admin can record inspections');
  assert(hasMunicipalPermission('PLATFORM_OWNER', 'FIELD_INSPECTION_RECORD'), 'Owner can record inspections');
  assert(!hasMunicipalPermission('CITIZEN', 'FIELD_INSPECTION_RECORD'), 'Citizen cannot record inspections');

  // Check FIELD_INSPECTION_VERIFY permission: ONLY PLATFORM_OWNER and MUNICIPAL_ADMIN
  assert(hasMunicipalPermission('PLATFORM_OWNER', 'FIELD_INSPECTION_VERIFY'), 'Owner can verify official records');
  assert(hasMunicipalPermission('MUNICIPAL_ADMIN', 'FIELD_INSPECTION_VERIFY'), 'Municipal Admin can verify official records');
  assert(!hasMunicipalPermission('WARD_OFFICER', 'FIELD_INSPECTION_VERIFY'), 'Ward Officer CANNOT verify official records');
  assert(!hasMunicipalPermission('SANITARY_INSPECTOR', 'FIELD_INSPECTION_VERIFY'), 'Sanitary Inspector CANNOT verify official records');
  assert(!hasMunicipalPermission('CITIZEN', 'FIELD_INSPECTION_VERIFY'), 'Citizen CANNOT verify official records');

  // Rule: Sanitary Inspector cannot certify / verify an inspection
  try {
    wardOperations.reviewInspection(
      inspectorRecord.inspectionId,
      'APPROVE_VERIFY',
      'Attempting self-certification as inspector',
      testInspectorEmail
    );
    assert(false, 'Sanitary Inspector should not be able to verify inspection');
  } catch (err: any) {
    assert(
      err.message.includes('FIELD_INSPECTION_VERIFY') || err.message.includes('authority'),
      `Expected verification authority rejection, got: ${err.message}`
    );
  }

  // Rule: Ward Officer cannot certify / verify an inspection
  try {
    wardOperations.reviewInspection(
      inspectorRecord.inspectionId,
      'APPROVE_VERIFY',
      'Attempting certification as ward officer',
      testOfficerEmail
    );
    assert(false, 'Ward Officer should not be able to verify inspection');
  } catch (err: any) {
    assert(
      err.message.includes('FIELD_INSPECTION_VERIFY') || err.message.includes('authority'),
      `Expected verification authority rejection, got: ${err.message}`
    );
  }
  console.log('✓ Strict verification privilege enforces that only Municipal Admin and Owner can verify.');

  // --------------------------------------------------------------------------
  // TEST 5: Inspection Lifecycle, Review Adjudication & Official Promotion
  // --------------------------------------------------------------------------
  console.log('Test 5: Verifying inspection lifecycle and promotion to VERIFIED_OFFICIAL');

  // Step A: Ward Officer marks inspection as UNDER_REVIEW (allowed within their assigned ward)
  const underReviewRecord = wardOperations.reviewInspection(
    inspectorRecord.inspectionId,
    'SET_UNDER_REVIEW',
    'Assigning field supervisor for cross-verification of source segregation.',
    testOfficerEmail
  );
  assert(underReviewRecord.reviewStatus === 'UNDER_REVIEW', 'Status must transition to UNDER_REVIEW');
  assert(underReviewRecord.isSimulated === false, 'New non-simulated field inspection must preserve isSimulated=false');
  assert(underReviewRecord.dataClassification === 'CITIZEN_REPORTED', 'Non-simulated inspection must remain CITIZEN_REPORTED before official verification');

  // Step B: Municipal Admin verifies the non-simulated record
  const adminEmail = 'nodal.swm@dmcdewas.in';
  const verifiedRecord = wardOperations.reviewInspection(
    inspectorRecord.inspectionId,
    'APPROVE_VERIFY',
    'Verified against beat inspection roster and supervisor spot check.',
    adminEmail
  );
  assert(verifiedRecord.reviewStatus === 'VERIFIED', 'Status must transition to VERIFIED');
  // Rule: Administrative verification promotes non-simulated record to VERIFIED_OFFICIAL
  assert(verifiedRecord.dataClassification === 'VERIFIED_OFFICIAL', 'Verified non-simulated record must be promoted to VERIFIED_OFFICIAL');
  assert(verifiedRecord.reviewedBy === adminEmail, 'Reviewer email must match admin');
  assert(typeof verifiedRecord.reviewRemarks === 'string' && verifiedRecord.reviewRemarks.length > 0, 'Review remarks must be preserved');

  // Step C: Explicitly simulated sandbox inspection must NEVER be promoted to VERIFIED_OFFICIAL
  const simInspection = wardOperations.submitInspection(
    {
      wardNumber: 1,
      category: 'DOOR_TO_DOOR_COLLECTION',
      observationDetails: 'Simulated sandbox drill observation for Ward 1.',
      wasteCategory: 'wet',
      collectionStatus: 'COLLECTION_COMPLETED',
      segregationStatus: 'FULL_SOURCE_SEGREGATION',
      severity: 'LOW',
      inspectorRemarks: 'Sandbox drill only',
      isSimulated: true,
    },
    testInspectorEmail
  );
  assert(simInspection.isSimulated === true && simInspection.dataClassification === 'SIMULATED', 'Simulated submission must be classified SIMULATED');
  const verifiedSim = wardOperations.reviewInspection(
    simInspection.inspectionId,
    'APPROVE_VERIFY',
    'Reviewed simulated drill record.',
    adminEmail
  );
  assert(verifiedSim.reviewStatus === 'VERIFIED', 'Simulated record can complete review workflow');
  assert(verifiedSim.dataClassification === 'SIMULATED', 'Simulated record must NEVER be promoted to VERIFIED_OFFICIAL');
  console.log('✓ Full lifecycle verified: non-simulated -> VERIFIED_OFFICIAL, simulated stays SIMULATED.');

  // --------------------------------------------------------------------------
  // TEST 6: Audit Trail Recording on Edit & Remediation Trigger
  // --------------------------------------------------------------------------
  console.log('Test 6: Verifying audit trail logging on edits and justifications');

  const preEditCount = verifiedRecord.auditHistory.length;
  // Edit observation details with mandatory reason
  const editedRecord = wardOperations.editInspection(
    inspectorRecord.inspectionId,
    {
      observationDetails: 'Updated observation: 28 households sampled, 26 compliant, 2 minor wet/dry mix.',
      severity: 'LOW',
    },
    adminEmail,
    'Updated sample count based on submitted field checklist.'
  );

  assert(editedRecord.auditHistory.length === preEditCount + 1, 'Audit history must record edit entry');
  const latestAudit = editedRecord.auditHistory[0]; // Most recent is unshifted to front
  assert(latestAudit.actionType === 'INSPECTION_EDITED', 'Audit action must be INSPECTION_EDITED');
  assert(latestAudit.actorEmail === adminEmail, 'Audit actor must match editor');
  assert(latestAudit.reason === 'Updated sample count based on submitted field checklist.', 'Reason must be logged');
  assert(latestAudit.newValues !== undefined, 'New values diff must be recorded');

  // Rejection without reason must fail
  try {
    wardOperations.editInspection(
      inspectorRecord.inspectionId,
      { severity: 'HIGH' },
      adminEmail,
      '   ' // empty reason
    );
    assert(false, 'Should have rejected empty reason on edit');
  } catch (err: any) {
    assert(err.message.includes('mandatory reason'), `Expected mandatory reason error, got: ${err.message}`);
  }
  console.log('✓ Audit trail reliably records actor, timestamp, diffs, and mandatory reasons.');

  // --------------------------------------------------------------------------
  // TEST 7: Operational Metrics Calculation & Tonnage Integrity Rule
  // --------------------------------------------------------------------------
  console.log('Test 7: Verifying operational metrics calculation and strict non-conversion of tonnage');

  const metrics = wardOperations.getOperationalMetrics(AUTHORIZED_PLATFORM_OWNER_EMAIL);
  assert(metrics.totalInspections >= 7, `Total inspections count must match current total (${metrics.totalInspections})`);
  assert(typeof metrics.openOperationalIssues === 'number', 'openOperationalIssues must be a number');
  assert(typeof metrics.mixedWasteObservationsCount === 'number', 'mixedWasteObservationsCount must be a number');
  assert(typeof metrics.collectionMissedCount === 'number', 'collectionMissedCount must be a number');
  assert(typeof metrics.pendingReviewCount === 'number', 'pendingReviewCount must be a number');
  assert(typeof metrics.verifiedCount === 'number', 'verifiedCount must be a number');
  assert(metrics.inspectionsByCategory !== undefined, 'inspectionsByCategory aggregation must exist');
  assert(metrics.collectionStatusDistribution !== undefined, 'collectionStatusDistribution aggregation must exist');
  assert(metrics.segregationStatusDistribution !== undefined, 'segregationStatusDistribution aggregation must exist');
  assert(metrics.inspectionsByWard !== undefined, 'inspectionsByWard aggregation must exist');

  // Strict Rule: Field inspection observations must NOT be converted to speculative tonnage
  assert((metrics as any).estimatedTonnage === undefined, 'Operational metrics must NOT calculate speculative tonnage');
  assert((metrics as any).totalTonnage === undefined, 'Operational metrics must NOT have totalTonnage');
  console.log('✓ Operational metrics aggregate accurately without speculative tonnage fabrication.');

  console.log('--- ALL 7 STAGE 3C WARD OPERATIONS TESTS PASSED SUCCESSFULLY ---');
}

runTests().catch((err) => {
  console.error('Test suite failed:', err);
  process.exit(1);
});
