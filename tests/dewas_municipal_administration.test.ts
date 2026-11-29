/**
 * Comprehensive Automated Tests for Stage 3B:
 * Dewas Municipal Administration and Ward Management.
 */

import {
  MunicipalRole,
  MunicipalPermissionKey,
  hasMunicipalPermission,
  canAccessWard,
  ROLE_PERMISSIONS,
  PERMISSION_DESCRIPTIONS,
} from '../src/core/types/municipal';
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
  console.log('--- Starting Stage 3B Dewas Municipal Administration Tests ---');

  // Test 1: Municipality Profile Initialization & Baseline
  console.log('Test 1: Verifying Dewas Municipal Corporation profile initialization');
  municipalAdministration.initialize();
  const profile = municipalAdministration.getMunicipalityProfile();

  assert(profile.municipalityId === 'dewas-dmc-mp', 'Municipality ID must be dewas-dmc-mp');
  assert(profile.municipalityName === 'Dewas Municipal Corporation', 'Name must be Dewas Municipal Corporation');
  assert(profile.state === 'Madhya Pradesh', 'State must be Madhya Pradesh');
  assert(profile.district === 'Dewas', 'District must be Dewas');
  assert(profile.registeredWardCount === 45, 'Must register 45 wards');
  assert(profile.administrativeZonesCount === 8, 'Must have 8 administrative zones');
  assert(profile.areaSqKm === 50.15, 'Area must be 50.15 sq km');
  assert(profile.baselinePopulation === 289550, 'Baseline population must match census');
  assert(profile.baselineHouseholds === 60000, 'Baseline households must be 60,000');
  assert(profile.administrativeStatus === 'ACTIVE_PILOT', 'Status must be ACTIVE_PILOT');
  assert(profile.officialWebsites.includes('https://dmcward.info/'), 'Must link to dmcward.info');
  assert(profile.profileUpdateHistory.length > 0, 'Must have profile history initialized');
  console.log('✓ Municipality profile baseline verified.');

  // Test 2: Ward Master Roster (45 Wards) & Provenance
  console.log('Test 2: Verifying Ward Master 45-ward roster and verification statuses');
  const allWards = municipalAdministration.getAllWards();
  assert(allWards.length === 45, `Expected 45 wards in Ward Master, found ${allWards.length}`);

  // Check sequential ward numbers
  for (let i = 1; i <= 45; i++) {
    const ward = municipalAdministration.getWardByNumber(i);
    assert(ward !== null, `Ward ${i} must exist in Ward Master`);
    assert(ward!.wardNumber === i, `Ward number must equal ${i}`);
    assert(ward!.officialWardName.length > 0, `Ward ${i} must have official name`);
    assert(ward!.zoneNumber >= 1 && ward!.zoneNumber <= 8, `Ward ${i} zone must be 1-8`);
    assert(ward!.sourceDatasetId === 'dewas-ward-directory-dmc-official', `Ward ${i} must link to source dataset`);
    // Rule: Must not assume electoral directory is verified administrative ID
    assert(ward!.verificationStatus === 'PROVISIONAL', `Ward ${i} initial verification must be PROVISIONAL`);
  }
  console.log('✓ 45 Wards verified with source provenance.');

  // Test 3: Central Role-Permission Matrix Verification
  console.log('Test 3: Verifying Central Role-Permission Matrix across all 5 roles');
  const allRoles: MunicipalRole[] = [
    'PLATFORM_OWNER',
    'MUNICIPAL_ADMIN',
    'WARD_OFFICER',
    'SANITARY_INSPECTOR',
    'CITIZEN',
  ];

  for (const role of allRoles) {
    assert(ROLE_PERMISSIONS[role] !== undefined, `Role ${role} must exist in ROLE_PERMISSIONS`);
  }

  // PLATFORM_OWNER permissions
  assert(hasMunicipalPermission('PLATFORM_OWNER', 'MUNICIPAL_PILOT_CREATE_CONFIG'), 'Platform Owner can configure pilots');
  assert(hasMunicipalPermission('PLATFORM_OWNER', 'MUNICIPAL_ADMIN_MANAGE'), 'Platform Owner can authorise admins');
  assert(hasMunicipalPermission('PLATFORM_OWNER', 'WARD_OFFICER_ASSIGN'), 'Platform Owner can assign officers');

  // MUNICIPAL_ADMIN permissions
  assert(hasMunicipalPermission('MUNICIPAL_ADMIN', 'WARD_MASTER_MANAGE'), 'Municipal Admin can manage wards');
  assert(hasMunicipalPermission('MUNICIPAL_ADMIN', 'WARD_OFFICER_ASSIGN'), 'Municipal Admin can assign officers');
  assert(!hasMunicipalPermission('MUNICIPAL_ADMIN', 'MUNICIPAL_PILOT_CREATE_CONFIG'), 'Municipal Admin cannot create new pilots');

  // WARD_OFFICER permissions
  assert(hasMunicipalPermission('WARD_OFFICER', 'WARD_ASSIGNED_ACCESS_ONLY'), 'Ward Officer is scoped to assigned wards');
  assert(hasMunicipalPermission('WARD_OFFICER', 'WARD_ISSUES_REVIEW'), 'Ward Officer can review ward issues');
  assert(!hasMunicipalPermission('WARD_OFFICER', 'WARD_MASTER_MANAGE'), 'Ward Officer cannot alter Ward Master records');

  // SANITARY_INSPECTOR permissions
  assert(hasMunicipalPermission('SANITARY_INSPECTOR', 'FIELD_INSPECTION_RECORD'), 'Sanitary Inspector records inspections');
  assert(hasMunicipalPermission('SANITARY_INSPECTOR', 'CONTAMINATION_OBSERVE'), 'Sanitary Inspector observes contamination');
  assert(!hasMunicipalPermission('SANITARY_INSPECTOR', 'WARD_OFFICER_ASSIGN'), 'Sanitary Inspector cannot assign officers');

  // CITIZEN permissions
  assert(hasMunicipalPermission('CITIZEN', 'HOUSEHOLD_SORTING_ACCESS'), 'Citizen accesses sorting guidance');
  assert(hasMunicipalPermission('CITIZEN', 'CIVIC_COMPLAINT_SUBMIT'), 'Citizen submits complaints');
  assert(!hasMunicipalPermission('CITIZEN', 'WARD_ISSUES_REVIEW'), 'Citizen cannot access administrative ward queues');
  console.log('✓ Central Role-Permission matrix successfully verified.');

  // Test 4: Jurisdiction Scoping Access (canAccessWard)
  console.log('Test 4: Testing jurisdiction scoping for zonal officers and inspectors');
  const platformUser = { role: 'PLATFORM_OWNER' as MunicipalRole };
  const adminUser = { role: 'MUNICIPAL_ADMIN' as MunicipalRole };
  const zone1Officer = { role: 'WARD_OFFICER' as MunicipalRole, assignedWardNumbers: [1, 2, 3, 4, 5, 6] };
  const ward1Inspector = { role: 'SANITARY_INSPECTOR' as MunicipalRole, assignedWardNumbers: [1] };

  // Platform Owner and Municipal Admin have municipal-wide jurisdiction
  assert(canAccessWard(platformUser, 1), 'Platform Owner can access Ward 1');
  assert(canAccessWard(platformUser, 45), 'Platform Owner can access Ward 45');
  assert(canAccessWard(adminUser, 1), 'Municipal Admin can access Ward 1');
  assert(canAccessWard(adminUser, 45), 'Municipal Admin can access Ward 45');

  // Ward Officer strictly scoped to Wards 1-6
  assert(canAccessWard(zone1Officer, 1), 'Zone 1 Officer can access Ward 1');
  assert(canAccessWard(zone1Officer, 6), 'Zone 1 Officer can access Ward 6');
  assert(!canAccessWard(zone1Officer, 7), 'Zone 1 Officer CANNOT access Ward 7');
  assert(!canAccessWard(zone1Officer, 45), 'Zone 1 Officer CANNOT access Ward 45');

  // Sanitary Inspector strictly scoped to Ward 1
  assert(canAccessWard(ward1Inspector, 1), 'Ward 1 Inspector can access Ward 1');
  assert(!canAccessWard(ward1Inspector, 2), 'Ward 1 Inspector CANNOT access Ward 2');
  console.log('✓ Jurisdiction scoping access logic verified.');

  // Test 5: Ward Master Update & Gazette Verification Workflow
  console.log('Test 5: Testing Ward Master administrative updates and gazette verification');
  const targetWardNum = 1;
  const originalWard = municipalAdministration.getWardByNumber(targetWardNum)!;

  // Test requirement: Updating without reason must throw
  let caughtNoReason = false;
  try {
    municipalAdministration.updateWard(targetWardNum, { officialWardName: 'New Name' }, AUTHORIZED_PLATFORM_OWNER_EMAIL, '');
  } catch {
    caughtNoReason = true;
  }
  assert(caughtNoReason, 'Ward update without mandatory reason must be rejected');

  // Perform verified administrative identifier update
  const updatedWard = municipalAdministration.updateWardVerification(
    targetWardNum,
    'VERIFIED',
    'DMC-ADM-W01-GAZ2024',
    AUTHORIZED_PLATFORM_OWNER_EMAIL,
    'Official Gazette Notification No. MP-DMC-2024-W01 confirmation.'
  );

  assert(updatedWard.verificationStatus === 'VERIFIED', 'Verification status must be VERIFIED');
  assert(updatedWard.administrativeIdentifier === 'DMC-ADM-W01-GAZ2024', 'Administrative identifier must update');

  // Verify Audit Log entry created
  const latestLog = municipalAdministration.getAllAuditLogs()[0];
  assert(latestLog.actionType === 'WARD_UPDATED', 'Audit entry must record WARD_UPDATED');
  assert(latestLog.targetId === 'ward-1', 'Target ID must be ward-1');
  assert(latestLog.reason.includes('Official Gazette Notification'), 'Audit entry must preserve reason');
  console.log('✓ Ward Master update and audit log verified.');

  // Test 6: Officer Ward Assignment & Revocation Lifecycle
  console.log('Test 6: Testing Officer Ward Assignment and Revocation Lifecycle');
  const testStaffId = 'officer-zone-2';
  const assignedWards = [7, 8, 9];
  const assignedZones = [2];

  const newAssignment = municipalAdministration.assignOfficerToWards(
    testStaffId,
    'WARD_OFFICER',
    assignedWards,
    assignedZones,
    '2024-11-01',
    AUTHORIZED_PLATFORM_OWNER_EMAIL,
    'Zone 2 Cluster Sanitation Re-assignment order.'
  );

  assert(newAssignment.status === 'ACTIVE', 'New assignment must be ACTIVE');
  assert(newAssignment.assignedWards.length === 3, 'Must assign 3 wards');

  // Check that Ward 7 has officer ID in assignedOfficerIds
  const ward7 = municipalAdministration.getWardByNumber(7)!;
  assert(ward7.assignedOfficerIds.includes(testStaffId), 'Ward 7 must record officer ID in assignedOfficerIds');

  // Revoke Assignment
  const revokedAssignment = municipalAdministration.revokeAssignment(
    newAssignment.assignmentId,
    AUTHORIZED_PLATFORM_OWNER_EMAIL,
    'Transferred to central municipal headquarters.'
  );

  assert(revokedAssignment.status === 'REVOKED', 'Assignment status must be REVOKED');
  assert(Boolean(revokedAssignment.revokedAt), 'Revocation timestamp must be set');

  // Check that Ward 7 no longer has officer ID
  const ward7AfterRevoke = municipalAdministration.getWardByNumber(7)!;
  assert(!ward7AfterRevoke.assignedOfficerIds.includes(testStaffId), 'Ward 7 must remove officer ID upon revocation');
  console.log('✓ Ward assignment and revocation lifecycle verified.');

  // Test 7: Reset to Dewas Baseline State
  console.log('Test 7: Testing reset to pristine Dewas baseline');
  municipalAdministration.resetToDefaultPilotState(AUTHORIZED_PLATFORM_OWNER_EMAIL);
  const resetWards = municipalAdministration.getAllWards();
  assert(resetWards.length === 45, 'Must restore all 45 wards');
  assert(resetWards[0].verificationStatus === 'PROVISIONAL', 'Ward 1 must revert to PROVISIONAL');
  console.log('✓ Reset to baseline verified.');

  console.log('\n========================================');
  console.log('ALL STAGE 3B MUNICIPAL ADMIN TESTS PASSED (7/7)');
  console.log('========================================');
}

runTests().catch((err) => {
  console.error('Test failed with error:', err);
  process.exit(1);
});
