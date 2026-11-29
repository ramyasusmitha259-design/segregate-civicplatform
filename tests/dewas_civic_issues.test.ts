/**
 * Comprehensive Automated Tests for Stage 3D:
 * Dewas Civic Waste Issue Reporting and Tracking.
 *
 * Scope: Dewas Municipal Corporation, Madhya Pradesh, India (45 Wards).
 * Regulatory Baseline: Solid Waste Management Rules, 2026 (SWM 2026).
 *
 * Covers all 17 required verification suites:
 * 1. Citizen issue submission defaults & establishment separation
 * 2. Anonymous/pseudonymous submission without mandatory PII
 * 3. Required-field & evidence MIME/size/URL validation
 * 4. Voluntary ward selection & Ward Master linkage
 * 5. Unassigned ward reports & access restrictions
 * 6. Issue reference & cryptographically random token security (anti-enumeration)
 * 7. Role-based access restrictions across roles
 * 8. Ward jurisdiction enforcement
 * 9. Valid and invalid lifecycle status transitions
 * 10. Staff assignment & reassignment with jurisdiction check
 * 11. Duplicate issue linking preserving records without deletion
 * 12. Stage 3C field inspection linkage & creation (no auto-verify, no auto-resolve)
 * 13. Resolution and reopening workflow
 * 14. Citizen resolution feedback lifecycle & reassessment
 * 15. Complete audit log generation & jurisdiction scoping
 * 16. Strict separation of CITIZEN_REPORTED vs SIMULATED records
 * 17. Protection of internal remarks, staff PII, raw evidence, and audits from public views
 */

import {
  ALLOWED_ISSUE_TRANSITIONS,
  isValidIssueStatusTransition,
  MAX_EVIDENCE_FILE_BYTES,
} from '../src/core/types/issues';
import { hasMunicipalPermission } from '../src/core/types/municipal';
import { civicIssuesService } from '../src/modules/municipal/issues/CivicIssuesService';
import { wardOperations } from '../src/modules/municipal/operations/WardOperationsService';
import {
  municipalAdministration,
  AUTHORIZED_PLATFORM_OWNER_EMAIL,
} from '../src/core/services/MunicipalAdministrationService';

const OWNER_EMAIL = AUTHORIZED_PLATFORM_OWNER_EMAIL;
const ADMIN_EMAIL = 'nodal.swm@dmcdewas.in';
const ZONE1_OFFICER_EMAIL = 'officer.zone1@dmcdewas.in'; // Wards 1..6
const ZONE2_OFFICER_EMAIL = 'officer.zone2@dmcdewas.in'; // Wards 7..12
const WARD1_SI_EMAIL = 'si.alkapuri@dmcdewas.in'; // Ward 1
const WARD2_SI_EMAIL = 'si.mendki@dmcdewas.in'; // Ward 2
const CITIZEN_EMAIL = 'resident.dewas@example.com';

function assert(condition: boolean, msg: string): void {
  if (!condition) {
    throw new Error(`Assertion failed: ${msg}`);
  }
}

function assertThrows(fn: () => unknown, expectedSubstring: string, contextMsg: string): void {
  let threw = false;
  let actualMsg = '';
  try {
    fn();
  } catch (err: any) {
    threw = true;
    actualMsg = err?.message || String(err);
  }
  if (!threw) {
    throw new Error(`Expected error (${contextMsg}) containing "${expectedSubstring}", but no error was thrown.`);
  }
  if (!actualMsg.toLowerCase().includes(expectedSubstring.toLowerCase())) {
    throw new Error(
      `Expected error (${contextMsg}) to include "${expectedSubstring}", but got: "${actualMsg}"`
    );
  }
}

async function runTests() {
  console.log('--- Starting Stage 3D Dewas Civic Waste Issue Reporting & Tracking Tests ---');

  municipalAdministration.initialize();
  wardOperations.initialize();
  civicIssuesService.resetToBaselineSeed(OWNER_EMAIL);
  wardOperations.resetToBaselineSeed(OWNER_EMAIL);

  let passed = 0;

  // =========================================================================
  // TEST 1: Citizen issue submission defaults & establishment separation
  // =========================================================================
  {
    const res = civicIssuesService.submitIssue({
      category: 'MISSED_DOOR_TO_DOOR_COLLECTION',
      title: 'Morning tipper skipped Lane 4',
      description: 'Door-to-door segregated collection vehicle has not entered Lane 4 for two days.',
      wasteCategory: 'wet',
      wardNumber: 1,
      locality: 'Near Alkapuri Temple Gate',
      reportingEntityType: 'COMMUNITY_ORGANIZATION',
      affectedEstablishmentName: 'Shanti Enclave RWA Block B',
      citizenRemarks: 'Residents have kept wet and dry bins separate outside gate.',
    });

    assert(res.issueId.startsWith('ISSUE-DMC-'), 'Issue ID should use ISSUE-DMC prefix');
    assert(res.trackingToken.startsWith('trk-') && res.trackingToken.length >= 24, 'Tracking token should be strong random hex');
    assert(res.report.currentStatus === 'SUBMITTED', 'Initial status must default to SUBMITTED');
    assert(res.report.priority === 'MEDIUM', 'Initial priority must default to MEDIUM');
    assert(res.report.dataClassification === 'CITIZEN_REPORTED', 'Citizen report must be classified CITIZEN_REPORTED');
    assert(res.report.isLocationSelfReported === true, 'Location must be flagged isLocationSelfReported=true');
    assert(
      res.report.affectedEstablishmentName === 'Shanti Enclave RWA Block B',
      'Establishment name must be stored distinctly from reporter identity'
    );
    assert(res.report.publicUpdates.length === 1, 'Initial public confirmation update must be recorded');
    assert(
      res.report.auditHistory.length === 1 && res.report.auditHistory[0].actionType === 'ISSUE_CREATED',
      'Initial ISSUE_CREATED audit must be recorded'
    );
    passed++;
    console.log('✓ Test 1 passed: Citizen issue submission defaults & establishment separation');
  }

  // =========================================================================
  // TEST 2: Anonymous / pseudonymous submission without mandatory PII
  // =========================================================================
  {
    const anon = civicIssuesService.submitIssue({
      category: 'OPEN_WASTE_DUMPING',
      title: 'Dumping near open plot',
      description: 'Mixed plastic and garden waste dumped overnight near boundary wall.',
      wasteCategory: 'mixed',
      wardNumber: 2,
      reportingEntityType: 'CITIZEN_HOUSEHOLD',
      // No contactInfo, no name, no phone, no email, no ID document
    });

    assert(anon.report.contactInfo === undefined, 'Anonymous report should have no contactInfo stored');
    assert(anon.report.auditHistory[0].actorEmail === 'CITIZEN_ANONYMOUS', 'Anonymous submitter recorded as CITIZEN_ANONYMOUS');

    // Optional contact provided voluntarily
    const pseudo = civicIssuesService.submitIssue({
      category: 'OTHER_SWM_ISSUE',
      title: 'Dry leaf burning behind shop row',
      description: 'Smoke observed in evening from burnt packaging waste.',
      wasteCategory: 'dry',
      wardNumber: 3,
      reportingEntityType: 'SHOP_MARKET',
      contactInfo: {
        name: 'Local Shopkeeper',
        phone: '9826000001',
        followUpRequested: true,
        preferredMethod: 'PHONE',
      },
    });
    assert(pseudo.report.contactInfo?.name === 'Local Shopkeeper', 'Optional contact info saved when voluntarily provided');
    passed++;
    console.log('✓ Test 2 passed: Anonymous & pseudonymous submission without mandatory PII');
  }

  // =========================================================================
  // TEST 3: Required-field & evidence MIME/size/URL validation
  // =========================================================================
  {
    assertThrows(
      () =>
        civicIssuesService.submitIssue({
          category: 'MISSED_DOOR_TO_DOOR_COLLECTION',
          title: '   ',
          description: 'Valid description text.',
          wasteCategory: 'wet',
          wardNumber: 1,
          reportingEntityType: 'CITIZEN_HOUSEHOLD',
        }),
      'title is mandatory',
      'empty title'
    );

    assertThrows(
      () =>
        civicIssuesService.submitIssue({
          category: 'MISSED_DOOR_TO_DOOR_COLLECTION',
          title: 'Valid title',
          description: '   ',
          wasteCategory: 'wet',
          wardNumber: 1,
          reportingEntityType: 'CITIZEN_HOUSEHOLD',
        }),
      'description of the waste issue is mandatory',
      'empty description'
    );

    assertThrows(
      () =>
        civicIssuesService.submitIssue({
          category: 'NOT_A_REAL_CATEGORY' as any,
          title: 'Invalid category test',
          description: 'Valid description.',
          wasteCategory: 'wet',
          wardNumber: 1,
          reportingEntityType: 'CITIZEN_HOUSEHOLD',
        }),
      'valid solid waste management issue category is required',
      'invalid category'
    );

    assertThrows(
      () =>
        civicIssuesService.submitIssue({
          category: 'OPEN_WASTE_DUMPING',
          title: 'Out of range ward',
          description: 'Ward 46 does not exist in Dewas 45-ward master.',
          wasteCategory: 'dry',
          wardNumber: 46,
          reportingEntityType: 'CITIZEN_HOUSEHOLD',
        }),
      'not registered under Dewas Municipal Corporation',
      'invalid ward 46'
    );

    assertThrows(
      () =>
        civicIssuesService.submitIssue({
          category: 'OPEN_WASTE_DUMPING',
          title: 'Invalid MIME type evidence',
          description: 'Reject SVG script payloads.',
          wasteCategory: 'dry',
          wardNumber: 1,
          reportingEntityType: 'CITIZEN_HOUSEHOLD',
          supportingEvidence: {
            evidenceType: 'PHOTOGRAPHIC_EVIDENCE',
            mimeType: 'image/svg+xml',
            fileSizeBytes: 500,
            fileUrlOrBase64: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=',
            caption: 'exploit.svg',
          },
        }),
      'invalid evidence file format',
      'invalid MIME type'
    );

    assertThrows(
      () =>
        civicIssuesService.submitIssue({
          category: 'OPEN_WASTE_DUMPING',
          title: 'Oversized evidence',
          description: 'Reject >2MB files.',
          wasteCategory: 'dry',
          wardNumber: 1,
          reportingEntityType: 'CITIZEN_HOUSEHOLD',
          supportingEvidence: {
            evidenceType: 'PHOTOGRAPHIC_EVIDENCE',
            mimeType: 'image/jpeg',
            fileSizeBytes: MAX_EVIDENCE_FILE_BYTES + 1024,
            fileUrlOrBase64: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
            caption: 'huge.jpg',
          },
        }),
      'exceeds the 2 mb maximum limit',
      'oversized evidence'
    );

    assertThrows(
      () =>
        civicIssuesService.submitIssue({
          category: 'OPEN_WASTE_DUMPING',
          title: 'External URL evidence rejected',
          description: 'Evidence must be validated data URI, not arbitrary external URL.',
          wasteCategory: 'dry',
          wardNumber: 1,
          reportingEntityType: 'CITIZEN_HOUSEHOLD',
          supportingEvidence: {
            evidenceType: 'PHOTOGRAPHIC_EVIDENCE',
            mimeType: 'image/png',
            fileSizeBytes: 1024,
            fileUrlOrBase64: 'https://evil.example/tracker.png',
            caption: 'remote.png',
          },
        }),
      'invalid evidence file format',
      'external URL evidence'
    );

    // Valid PNG evidence passes
    const validEvidence = civicIssuesService.submitIssue({
      category: 'OVERFLOWING_COMMUNITY_BINS',
      title: 'Overflowing bin near bus stop',
      description: 'Public dry waste bin full since morning.',
      wasteCategory: 'dry',
      wardNumber: 1,
      reportingEntityType: 'CITIZEN_HOUSEHOLD',
      supportingEvidence: {
        evidenceType: 'PHOTOGRAPHIC_EVIDENCE',
        mimeType: 'image/png',
        fileSizeBytes: 2048,
        fileUrlOrBase64: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
        caption: 'bin_photo.png',
      },
    });
    assert(validEvidence.report.supportingEvidence?.mimeType === 'image/png', 'Valid PNG evidence accepted');
    passed++;
    console.log('✓ Test 3 passed: Required-field & evidence MIME/size/URL validation');
  }

  // =========================================================================
  // TEST 4: Voluntary ward selection populates Ward Master metadata
  // =========================================================================
  {
    const wardMaster5 = municipalAdministration.getWardByNumber(5);
    assert(Boolean(wardMaster5), 'Ward 5 must exist in Dewas Ward Master');
    const submitted = civicIssuesService.submitIssue({
      category: 'MIXED_WASTE_COLLECTION',
      title: 'Collector mixed wet and dry compartments',
      description: 'Both bins emptied into single chamber on vehicle.',
      wasteCategory: 'mixed',
      wardNumber: 5,
      reportingEntityType: 'CITIZEN_HOUSEHOLD',
    });

    assert(submitted.report.wardNumber === 5, 'Ward number must be 5');
    assert(submitted.report.wardName === wardMaster5?.officialWardName, 'Ward name must link from Dewas Ward Master');
    assert(submitted.report.zoneNumber === wardMaster5?.zoneNumber, 'Zone number must link from Dewas Ward Master');
    passed++;
    console.log('✓ Test 4 passed: Voluntary ward selection populates Ward Master metadata');
  }

  // =========================================================================
  // TEST 5: Unassigned ward reports & access restrictions
  // =========================================================================
  {
    const unassigned = civicIssuesService.submitIssue({
      category: 'UNCOLLECTED_COMMERCIAL_MARKET_WASTE',
      title: 'Banquet hall dumping food waste outside boundary',
      description: 'Reporter unsure of exact municipal ward boundary along bypass road.',
      wasteCategory: 'wet',
      wardNumber: null,
      locality: 'Bypass Road near petrol pump',
      reportingEntityType: 'COMMERCIAL_ESTABLISHMENT',
      affectedEstablishmentName: 'Shree Palace Banquet',
    });

    assert(unassigned.report.wardNumber === null, 'Unassigned issue must preserve wardNumber=null');
    assert(unassigned.report.wardName === null, 'Unassigned issue must not invent wardName');

    // Municipal Admin & Platform Owner CAN access unassigned ward issue
    const adminView = civicIssuesService.getIssueById(unassigned.issueId, ADMIN_EMAIL);
    assert(adminView.issueId === unassigned.issueId, 'Municipal Admin must access unassigned ward reports');
    const ownerView = civicIssuesService.getIssueById(unassigned.issueId, OWNER_EMAIL);
    assert(ownerView.issueId === unassigned.issueId, 'Platform Owner must access unassigned ward reports');

    // Ward Officer & Sanitary Inspector MUST NOT access unassigned ward reports
    assertThrows(
      () => civicIssuesService.getIssueById(unassigned.issueId, ZONE1_OFFICER_EMAIL),
      'Unauthorized',
      'Ward Officer blocked from unassigned ward report'
    );
    assertThrows(
      () => civicIssuesService.getIssueById(unassigned.issueId, WARD1_SI_EMAIL),
      'Unauthorized',
      'Sanitary Inspector blocked from unassigned ward report'
    );
    passed++;
    console.log('✓ Test 5 passed: Unassigned ward reports & admin-only visibility');
  }

  // =========================================================================
  // TEST 6: Issue reference & tracking token security (anti-enumeration)
  // =========================================================================
  {
    const submitted = civicIssuesService.submitIssue({
      category: 'SANITARY_WASTE_DISPOSAL',
      title: 'Uncovered sanitary waste left by bin',
      description: 'Sanitary waste bags torn open near lane corner.',
      wasteCategory: 'sanitary',
      wardNumber: 1,
      reportingEntityType: 'CITIZEN_HOUSEHOLD',
    });

    // Valid token succeeds
    const validView = civicIssuesService.getPublicIssueTracking(submitted.issueId, submitted.trackingToken);
    assert(validView.issueId === submitted.issueId, 'Valid issueId + trackingToken returns tracking view');

    // Wrong token vs nonexistent ID must return identical uniform error message (prevent enumeration)
    let errWrongToken = '';
    let errNonexistent = '';
    try {
      civicIssuesService.getPublicIssueTracking(submitted.issueId, 'trk-wrong-token-123456');
    } catch (e: any) {
      errWrongToken = e.message;
    }
    try {
      civicIssuesService.getPublicIssueTracking('ISSUE-DMC-NONEXISTENT-999', 'trk-wrong-token-123456');
    } catch (e: any) {
      errNonexistent = e.message;
    }
    assert(errWrongToken.startsWith('Unauthorized:'), 'Wrong token must throw Unauthorized');
    assert(
      errWrongToken === errNonexistent,
      `Error messages must be identical to prevent enumeration ("${errWrongToken}" vs "${errNonexistent}")`
    );
    passed++;
    console.log('✓ Test 6 passed: Issue reference & tracking token anti-enumeration security');
  }

  // =========================================================================
  // TEST 7: Role-based access restrictions across roles
  // =========================================================================
  {
    assert(hasMunicipalPermission('PLATFORM_OWNER', 'CIVIC_ISSUE_ASSIGN'), 'PLATFORM_OWNER has CIVIC_ISSUE_ASSIGN');
    assert(hasMunicipalPermission('MUNICIPAL_ADMIN', 'CIVIC_ISSUE_RESOLVE'), 'MUNICIPAL_ADMIN has CIVIC_ISSUE_RESOLVE');
    assert(hasMunicipalPermission('WARD_OFFICER', 'CIVIC_ISSUE_RESOLVE'), 'WARD_OFFICER has CIVIC_ISSUE_RESOLVE');
    assert(hasMunicipalPermission('SANITARY_INSPECTOR', 'CIVIC_ISSUE_INSPECT'), 'SANITARY_INSPECTOR has CIVIC_ISSUE_INSPECT');
    assert(!hasMunicipalPermission('SANITARY_INSPECTOR', 'CIVIC_ISSUE_ASSIGN'), 'SANITARY_INSPECTOR lacks CIVIC_ISSUE_ASSIGN');
    assert(!hasMunicipalPermission('SANITARY_INSPECTOR', 'CIVIC_ISSUE_RESOLVE'), 'SANITARY_INSPECTOR lacks CIVIC_ISSUE_RESOLVE');
    assert(!hasMunicipalPermission('CITIZEN', 'WARD_ISSUES_REVIEW'), 'CITIZEN lacks WARD_ISSUES_REVIEW');

    // Citizen blocked from internal municipal issue listing
    assertThrows(
      () => civicIssuesService.getIssues(CITIZEN_EMAIL),
      'lacks permission',
      'Citizen blocked from getIssues'
    );

    const w1Issue = civicIssuesService.submitIssue({
      category: 'PUBLIC_SPACE_ACCUMULATION',
      title: 'Drain choked with plastic wrappers',
      description: 'Storm drain clogged near Ward 1 park.',
      wasteCategory: 'dry',
      wardNumber: 1,
      reportingEntityType: 'CITIZEN_HOUSEHOLD',
    });

    // Sanitary Inspector cannot assign or change priority or directly resolve
    assertThrows(
      () => civicIssuesService.assignIssue(w1Issue.issueId, WARD1_SI_EMAIL, 'Self assign', WARD1_SI_EMAIL),
      'Forbidden',
      'SI blocked from assigning'
    );
    assertThrows(
      () => civicIssuesService.updatePriority(w1Issue.issueId, 'HIGH', 'Escalate', WARD1_SI_EMAIL),
      'Forbidden',
      'SI blocked from priority update'
    );

    // Move to ACTION_INITIATED via Ward Officer, then verify SI still cannot mark RESOLVED
    civicIssuesService.transitionStatus(w1Issue.issueId, 'RECEIVED', 'Received by Zone 1 office.', ZONE1_OFFICER_EMAIL);
    civicIssuesService.transitionStatus(w1Issue.issueId, 'ACTION_INITIATED', 'Crew deployed to Ward 1 park.', WARD1_SI_EMAIL);
    assertThrows(
      () => civicIssuesService.transitionStatus(w1Issue.issueId, 'RESOLVED', 'SI trying to resolve.', WARD1_SI_EMAIL),
      'Forbidden',
      'SI blocked from marking RESOLVED'
    );

    // Ward Officer CAN resolve in Ward 1
    const resolved = civicIssuesService.transitionStatus(
      w1Issue.issueId,
      'RESOLVED',
      'Verified drain cleared and silt removed by Zone 1 crew.',
      ZONE1_OFFICER_EMAIL
    );
    assert(resolved.currentStatus === 'RESOLVED', 'Ward Officer can resolve issue in assigned ward');
    passed++;
    console.log('✓ Test 7 passed: Role-based access restrictions across roles');
  }

  // =========================================================================
  // TEST 8: Ward jurisdiction enforcement
  // =========================================================================
  {
    const ward14Issue = civicIssuesService.submitIssue({
      category: 'OVERFLOWING_COMMUNITY_BINS',
      title: 'Ward 14 secondary point overflowing',
      description: 'Secondary point unlifted since morning.',
      wasteCategory: 'mixed',
      wardNumber: 14,
      reportingEntityType: 'SHOP_MARKET',
    });

    // Zone 1 Officer (Wards 1-6) cannot view or modify Ward 14
    const z1List = civicIssuesService.getIssues(ZONE1_OFFICER_EMAIL);
    assert(
      z1List.every((i) => i.wardNumber !== null && i.wardNumber >= 1 && i.wardNumber <= 6),
      'Zone 1 Officer list must strictly contain Wards 1-6'
    );
    assertThrows(
      () => civicIssuesService.getIssueById(ward14Issue.issueId, ZONE1_OFFICER_EMAIL),
      'Unauthorized',
      'Zone 1 Officer blocked from Ward 14'
    );

    // Ward 1 SI cannot access Ward 2 issue
    const w2List = civicIssuesService.getIssues(WARD2_SI_EMAIL);
    assert(w2List.every((i) => i.wardNumber === 2), 'Ward 2 SI list must strictly contain Ward 2');
    const w2Sample = w2List[0];
    assert(Boolean(w2Sample), 'Ward 2 should have at least one accessible issue');
    assertThrows(
      () => civicIssuesService.getIssueById(w2Sample.issueId, WARD1_SI_EMAIL),
      'Unauthorized',
      'Ward 1 SI blocked from Ward 2 issue'
    );
    passed++;
    console.log('✓ Test 8 passed: Ward jurisdiction enforcement');
  }

  // =========================================================================
  // TEST 9: Valid and invalid lifecycle status transitions
  // =========================================================================
  {
    assert(isValidIssueStatusTransition('SUBMITTED', 'RECEIVED'), 'SUBMITTED -> RECEIVED valid');
    assert(!isValidIssueStatusTransition('SUBMITTED', 'RESOLVED'), 'SUBMITTED -> RESOLVED invalid');
    assert(!isValidIssueStatusTransition('SUBMITTED', 'REOPENED'), 'SUBMITTED -> REOPENED invalid');
    assert(!isValidIssueStatusTransition('REJECTED', 'RESOLVED'), 'REJECTED -> RESOLVED invalid');
    assert(!isValidIssueStatusTransition('DUPLICATE', 'ASSIGNED'), 'DUPLICATE -> ASSIGNED invalid');
    assert(ALLOWED_ISSUE_TRANSITIONS.RESOLVED.includes('REOPENED'), 'RESOLVED -> REOPENED valid');

    const lifecycle = civicIssuesService.submitIssue({
      category: 'MISSED_DOOR_TO_DOOR_COLLECTION',
      title: 'Lifecycle transition test issue',
      description: 'Testing strict state machine transitions.',
      wasteCategory: 'wet',
      wardNumber: 1,
      reportingEntityType: 'CITIZEN_HOUSEHOLD',
    });

    // Invalid jump: SUBMITTED -> RESOLVED must fail
    assertThrows(
      () => civicIssuesService.transitionStatus(lifecycle.issueId, 'RESOLVED', 'Premature close.', ADMIN_EMAIL),
      'Invalid status transition',
      'SUBMITTED -> RESOLVED rejected'
    );
    // Invalid jump: SUBMITTED -> REOPENED must fail
    assertThrows(
      () => civicIssuesService.transitionStatus(lifecycle.issueId, 'REOPENED', 'Cannot reopen unclosed.', ADMIN_EMAIL),
      'Invalid status transition',
      'SUBMITTED -> REOPENED rejected'
    );

    // Valid full sequence
    civicIssuesService.transitionStatus(lifecycle.issueId, 'RECEIVED', 'Acknowledged receipt.', ADMIN_EMAIL);
    civicIssuesService.transitionStatus(lifecycle.issueId, 'UNDER_REVIEW', 'Evaluating route logs.', ADMIN_EMAIL);
    civicIssuesService.assignIssue(lifecycle.issueId, WARD1_SI_EMAIL, 'Inspect Lane 2 route.', ADMIN_EMAIL);
    civicIssuesService.transitionStatus(lifecycle.issueId, 'ACTION_INITIATED', 'Dispatched backup tipper.', WARD1_SI_EMAIL);
    civicIssuesService.transitionStatus(lifecycle.issueId, 'RESOLVED', 'Collection completed.', ZONE1_OFFICER_EMAIL);
    const reopened = civicIssuesService.transitionStatus(
      lifecycle.issueId,
      'REOPENED',
      'Follow-up check requested after resident report.',
      ZONE1_OFFICER_EMAIL
    );
    assert(reopened.currentStatus === 'REOPENED', 'Full valid transition sequence succeeded');
    passed++;
    console.log('✓ Test 9 passed: Valid and invalid lifecycle status transitions');
  }

  // =========================================================================
  // TEST 10: Assignment & reassignment with jurisdiction check
  // =========================================================================
  {
    const issue = civicIssuesService.submitIssue({
      category: 'OPEN_WASTE_DUMPING',
      title: 'Assignment and reassignment check',
      description: 'Dumping reported in Ward 1.',
      wasteCategory: 'dry',
      wardNumber: 1,
      reportingEntityType: 'CITIZEN_HOUSEHOLD',
    });

    // Out-of-jurisdiction assignment (Zone 2 officer for Ward 1) must fail
    assertThrows(
      () => civicIssuesService.assignIssue(issue.issueId, ZONE2_OFFICER_EMAIL, 'Out of zone assign.', ADMIN_EMAIL),
      'does not have jurisdiction',
      'Assigning out-of-jurisdiction staff rejected'
    );

    // First assignment -> ISSUE_ASSIGNED
    const assigned1 = civicIssuesService.assignIssue(issue.issueId, ZONE1_OFFICER_EMAIL, 'Initial review by WO.', ADMIN_EMAIL);
    assert(assigned1.currentStatus === 'ASSIGNED', 'Status transitions to ASSIGNED');
    assert(assigned1.currentAssignment?.assignedToStaffEmail === ZONE1_OFFICER_EMAIL, 'Assigned to Zone 1 WO');
    assert(assigned1.auditHistory[0].actionType === 'ISSUE_ASSIGNED', 'First assignment logs ISSUE_ASSIGNED');

    // Reassignment -> supersedes previous & logs ISSUE_REASSIGNED
    const assigned2 = civicIssuesService.assignIssue(issue.issueId, WARD1_SI_EMAIL, 'Delegate site clearance to Ward 1 SI.', ZONE1_OFFICER_EMAIL);
    assert(assigned2.currentAssignment?.assignedToStaffEmail === WARD1_SI_EMAIL, 'Reassigned to Ward 1 SI');
    assert(assigned2.assignmentHistory.length === 2, 'Assignment history retains both entries');
    assert(assigned2.assignmentHistory[0].status === 'ACTIVE', 'Latest assignment is ACTIVE');
    assert(assigned2.assignmentHistory[1].status === 'SUPERSEDED', 'Previous assignment is SUPERSEDED');
    assert(assigned2.auditHistory[0].actionType === 'ISSUE_REASSIGNED', 'Reassignment logs ISSUE_REASSIGNED');
    passed++;
    console.log('✓ Test 10 passed: Assignment & reassignment with jurisdiction enforcement');
  }

  // =========================================================================
  // TEST 11: Duplicate issue linking preserving records without deletion
  // =========================================================================
  {
    const primary = civicIssuesService.submitIssue({
      category: 'OVERFLOWING_COMMUNITY_BINS',
      title: 'Primary report: Alkapuri Chowk bin full',
      description: 'First citizen report of full dry waste bin.',
      wasteCategory: 'dry',
      wardNumber: 1,
      reportingEntityType: 'CITIZEN_HOUSEHOLD',
    });
    const dup = civicIssuesService.submitIssue({
      category: 'OVERFLOWING_COMMUNITY_BINS',
      title: 'Second report: Same Alkapuri Chowk bin full',
      description: 'Duplicate citizen report from neighbor.',
      wasteCategory: 'dry',
      wardNumber: 1,
      reportingEntityType: 'CITIZEN_HOUSEHOLD',
    });

    // Self-duplicate prevented
    assertThrows(
      () => civicIssuesService.markDuplicate(primary.issueId, primary.issueId, 'Self link', ADMIN_EMAIL),
      'duplicate of itself',
      'Self duplicate rejected'
    );

    const markedDup = civicIssuesService.markDuplicate(
      dup.issueId,
      primary.issueId,
      'Same bin location and observation time as primary report.',
      ZONE1_OFFICER_EMAIL
    );
    const updatedPrimary = civicIssuesService.getIssueById(primary.issueId, ZONE1_OFFICER_EMAIL);

    assert(markedDup.currentStatus === 'DUPLICATE', 'Duplicate issue status set to DUPLICATE');
    assert(markedDup.isDuplicate === true && markedDup.primaryIssueId === primary.issueId, 'Duplicate links to primaryIssueId');
    assert(Boolean(updatedPrimary.linkedDuplicateIssueIds?.includes(dup.issueId)), 'Primary issue lists linked duplicate ID');
    // Both records preserved intact
    assert(Boolean(civicIssuesService.getIssueById(dup.issueId, ADMIN_EMAIL)), 'Duplicate record preserved (not deleted)');
    assert(Boolean(civicIssuesService.getIssueById(primary.issueId, ADMIN_EMAIL)), 'Primary record preserved');
    passed++;
    console.log('✓ Test 11 passed: Duplicate issue linking preserves records without deletion');
  }

  // =========================================================================
  // TEST 12: Stage 3C field inspection association & creation
  // =========================================================================
  {
    const issueA = civicIssuesService.submitIssue({
      category: 'OPEN_WASTE_DUMPING',
      title: 'Link existing Stage 3C inspection test',
      description: 'Dumping along Ward 2 Mendki road.',
      wasteCategory: 'mixed',
      wardNumber: 2,
      reportingEntityType: 'CITIZEN_HOUSEHOLD',
    });

    // Link seeded Stage 3C inspection insp-dewas-2024-002 (Ward 2)
    const linked = civicIssuesService.linkStage3CInspection(
      issueA.issueId,
      'insp-dewas-2024-002',
      ZONE1_OFFICER_EMAIL,
      'Corresponds to Mendki roadside inspection.'
    );
    assert(linked.linkedInspection?.inspectionId === 'insp-dewas-2024-002', 'Existing Stage 3C inspection linked');
    assert(linked.currentStatus === 'SUBMITTED', 'Linking inspection MUST NOT auto-resolve issue');

    // Create & link new Stage 3C inspection from issue
    const issueB = civicIssuesService.submitIssue({
      category: 'IMPROPER_WASTE_SEGREGATION',
      title: 'Create Stage 3C inspection from issue test',
      description: 'Mixed waste accumulation in Ward 1 lane.',
      wasteCategory: 'mixed',
      wardNumber: 1,
      reportingEntityType: 'CITIZEN_HOUSEHOLD',
    });
    const createdResult = civicIssuesService.createAndLinkInspection(
      issueB.issueId,
      {
        category: 'OPEN_DUMPING',
        observationDetails: 'Field inspection verified wet and dry waste mixed at lane corner.',
        wasteCategory: 'mixed',
        collectionStatus: 'COLLECTION_PARTIALLY_COMPLETED',
        segregationStatus: 'COMMINGLED_UNSEGREGATED',
        severity: 'HIGH',
        inspectorRemarks: 'Triggered from citizen report for verification.',
      },
      WARD1_SI_EMAIL
    );

    assert(createdResult.inspection.inspectionId.startsWith('insp-dewas-'), 'Separate Stage 3C inspection record created');
    assert(
      createdResult.inspection.reviewStatus === 'PENDING_REVIEW',
      'Created Stage 3C inspection must start PENDING_REVIEW (never auto-VERIFIED_OFFICIAL)'
    );
    assert(
      createdResult.inspection.dataClassification !== 'VERIFIED_OFFICIAL',
      'Created inspection must not auto-classify as VERIFIED_OFFICIAL'
    );
    assert(
      createdResult.issue.linkedInspection?.inspectionId === createdResult.inspection.inspectionId,
      'Issue linked to newly created Stage 3C inspection'
    );
    assert(
      createdResult.issue.currentStatus === 'SUBMITTED',
      'Creating inspection MUST NOT auto-resolve citizen issue'
    );
    // Verify Stage 3C service holds the separate record
    const fetchedInsp = wardOperations.getInspectionById(createdResult.inspection.inspectionId, ADMIN_EMAIL);
    assert(fetchedInsp?.inspectionId === createdResult.inspection.inspectionId, 'Stage 3C record stored separately');
    passed++;
    console.log('✓ Test 12 passed: Stage 3C inspection linkage & creation (no auto-verify, no auto-resolve)');
  }

  // =========================================================================
  // TEST 13: Resolution and reopening workflow
  // =========================================================================
  {
    const issue = civicIssuesService.submitIssue({
      category: 'MISSED_DOOR_TO_DOOR_COLLECTION',
      title: 'Resolution and reopen test',
      description: 'Collection skipped on Tuesday.',
      wasteCategory: 'wet',
      wardNumber: 1,
      reportingEntityType: 'CITIZEN_HOUSEHOLD',
    });

    civicIssuesService.transitionStatus(issue.issueId, 'RECEIVED', 'Logged in zone register.', ZONE1_OFFICER_EMAIL);
    civicIssuesService.transitionStatus(issue.issueId, 'ACTION_INITIATED', 'Tipper rerouted.', ZONE1_OFFICER_EMAIL);
    const resolved = civicIssuesService.transitionStatus(
      issue.issueId,
      'RESOLVED',
      'Waste collected and verified by supervisor.',
      ZONE1_OFFICER_EMAIL
    );
    assert(resolved.currentStatus === 'RESOLVED', 'Status should be RESOLVED');
    assert(
      Boolean(resolved.resolutionDetails?.resolvedAt) &&
        resolved.resolutionDetails?.resolvedByEmail === ZONE1_OFFICER_EMAIL,
      'Resolution metadata populated'
    );

    const reopened = civicIssuesService.transitionStatus(
      issue.issueId,
      'REOPENED',
      'Resident reported recurring skip next morning.',
      ADMIN_EMAIL
    );
    assert(reopened.currentStatus === 'REOPENED', 'Status should be REOPENED');
    assert(reopened.resolutionDetails === undefined, 'Active resolutionDetails cleared upon reopening');
    assert(reopened.auditHistory[0].actionType === 'ISSUE_REOPENED', 'Audit records ISSUE_REOPENED');
    passed++;
    console.log('✓ Test 13 passed: Resolution and reopening workflow');
  }

  // =========================================================================
  // TEST 14: Citizen feedback lifecycle & reassessment
  // =========================================================================
  {
    const issue = civicIssuesService.submitIssue({
      category: 'PUBLIC_SPACE_ACCUMULATION',
      title: 'Feedback gating and reassessment test',
      description: 'Litter around Ward 1 community tap.',
      wasteCategory: 'dry',
      wardNumber: 1,
      reportingEntityType: 'CITIZEN_HOUSEHOLD',
    });

    // Feedback blocked before RESOLVED
    assertThrows(
      () => civicIssuesService.submitCitizenFeedback(issue.issueId, issue.trackingToken, 'NOT_RESOLVED', 'Still dirty'),
      'only be recorded after an issue has been marked resolved',
      'Feedback blocked before RESOLVED'
    );

    // Move to RESOLVED
    civicIssuesService.transitionStatus(issue.issueId, 'RECEIVED', 'Acknowledged.', ZONE1_OFFICER_EMAIL);
    civicIssuesService.transitionStatus(issue.issueId, 'ACTION_INITIATED', 'Sweeper assigned.', ZONE1_OFFICER_EMAIL);
    civicIssuesService.transitionStatus(issue.issueId, 'RESOLVED', 'Swept and cleaned.', ZONE1_OFFICER_EMAIL);

    // Citizen view now permits feedback
    const trackBefore = civicIssuesService.getPublicIssueTracking(issue.issueId, issue.trackingToken);
    assert(trackBefore.canSubmitFeedback === true, 'canSubmitFeedback must be true when RESOLVED without feedback');

    // Submit NOT_RESOLVED feedback
    civicIssuesService.submitCitizenFeedback(
      issue.issueId,
      issue.trackingToken,
      'NOT_RESOLVED',
      'Plastic debris is still piled behind the tap wall.'
    );
    const trackAfter = civicIssuesService.getPublicIssueTracking(issue.issueId, issue.trackingToken);
    assert(trackAfter.citizenFeedback?.feedbackStatus === 'NOT_RESOLVED', 'Citizen NOT_RESOLVED feedback recorded');
    assert(trackAfter.canSubmitFeedback === false, 'Duplicate citizen feedback disallowed once recorded');

    // Municipal reviewer can reassess and reopen based on NOT_RESOLVED feedback
    const reopened = civicIssuesService.transitionStatus(
      issue.issueId,
      'REOPENED',
      'Reopened after citizen NOT_RESOLVED feedback for re-verification.',
      ZONE1_OFFICER_EMAIL
    );
    assert(reopened.currentStatus === 'REOPENED', 'Issue reopened following NOT_RESOLVED citizen feedback');
    passed++;
    console.log('✓ Test 14 passed: Citizen resolution feedback lifecycle & reassessment');
  }

  // =========================================================================
  // TEST 15: Complete audit log generation & jurisdiction scoping
  // =========================================================================
  {
    const ownerAuditLogs = civicIssuesService.getAuditLogs(OWNER_EMAIL);
    assert(ownerAuditLogs.length >= 10, 'Comprehensive audit logs should be recorded across actions');
    assert(
      ownerAuditLogs.every((e) => Boolean(e.id && e.timestamp && e.actorEmail && e.actorRole && e.actionType && e.targetIssueId)),
      'Every audit log entry must contain id, timestamp, actorEmail, actorRole, actionType, and targetIssueId'
    );

    const ward1SiLogs = civicIssuesService.getAuditLogs(WARD1_SI_EMAIL);
    const ward1IssueIds = new Set(civicIssuesService.getIssues(WARD1_SI_EMAIL).map((i) => i.issueId));
    assert(
      ward1SiLogs.every((e) => ward1IssueIds.has(e.targetIssueId)),
      'Ward 1 SI audit logs must be strictly scoped to Ward 1 issues'
    );

    assertThrows(
      () => civicIssuesService.getAuditLogs(CITIZEN_EMAIL),
      'lacks permission',
      'Citizen blocked from viewing municipal audit logs'
    );
    passed++;
    console.log('✓ Test 15 passed: Complete audit log generation & jurisdiction scoping');
  }

  // =========================================================================
  // TEST 16: Strict separation of CITIZEN_REPORTED vs SIMULATED records
  // =========================================================================
  {
    const allIssues = civicIssuesService.getIssues(OWNER_EMAIL);
    const citizenOnly = civicIssuesService.getIssues(OWNER_EMAIL, { dataClassification: 'CITIZEN_REPORTED' });
    const simulatedOnly = civicIssuesService.getIssues(OWNER_EMAIL, { dataClassification: 'SIMULATED' });

    assert(simulatedOnly.length === 6, `Expected 6 baseline SIMULATED demo records, got ${simulatedOnly.length}`);
    assert(citizenOnly.length >= 10, 'Citizen-submitted test reports must be classified CITIZEN_REPORTED');
    assert(
      citizenOnly.every((i) => i.dataClassification === 'CITIZEN_REPORTED'),
      'CITIZEN_REPORTED filter must exclude SIMULATED records'
    );
    assert(
      simulatedOnly.every((i) => i.dataClassification === 'SIMULATED'),
      'SIMULATED filter must exclude CITIZEN_REPORTED records'
    );
    assert(
      citizenOnly.length + simulatedOnly.length === allIssues.length,
      'CITIZEN_REPORTED + SIMULATED counts must sum cleanly to total issues'
    );

    const metrics = civicIssuesService.getIssueMetrics(OWNER_EMAIL);
    assert(metrics.citizenReportedCount === citizenOnly.length, 'Metrics citizenReportedCount matches');
    assert(metrics.simulatedCount === simulatedOnly.length, 'Metrics simulatedCount matches');
    passed++;
    console.log('✓ Test 16 passed: Strict separation of CITIZEN_REPORTED vs SIMULATED records');
  }

  // =========================================================================
  // TEST 17: Protection of internal remarks, staff PII, raw evidence & audits
  // =========================================================================
  {
    const sensitive = civicIssuesService.submitIssue({
      category: 'UNCOLLECTED_COMMERCIAL_MARKET_WASTE',
      title: 'Hotel dumping unsegregated kitchen waste',
      description: 'Unsegregated waste left on footpath at night.',
      wasteCategory: 'wet',
      wardNumber: 1,
      reportingEntityType: 'COMMERCIAL_ESTABLISHMENT',
      affectedEstablishmentName: 'Sample Courtyard Diner',
      contactInfo: {
        name: 'Confidential Resident',
        phone: '9826099999',
        email: 'private.citizen@example.com',
        followUpRequested: true,
        preferredMethod: 'EMAIL',
      },
      supportingEvidence: {
        evidenceType: 'PHOTOGRAPHIC_EVIDENCE',
        mimeType: 'image/png',
        fileSizeBytes: 1500,
        fileUrlOrBase64: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
        caption: 'private_evidence.png',
      },
    });

    civicIssuesService.addInternalRemark(
      sensitive.issueId,
      'PRIVATE STAFF NOTE: Coordinate surprise check with Ward 1 SI; do not disclose to establishment.',
      ZONE1_OFFICER_EMAIL
    );
    civicIssuesService.assignIssue(sensitive.issueId, WARD1_SI_EMAIL, 'Conduct discreet inspection.', ZONE1_OFFICER_EMAIL);

    const publicView = civicIssuesService.getPublicIssueTracking(sensitive.issueId, sensitive.trackingToken) as any;
    const serialized = JSON.stringify(publicView);

    assert(publicView.internalReviewRemarks === undefined, 'Public view must NOT include internalReviewRemarks');
    assert(publicView.auditHistory === undefined, 'Public view must NOT include auditHistory');
    assert(publicView.contactInfo === undefined, 'Public view must NOT echo private contactInfo');
    assert(publicView.supportingEvidence === undefined, 'Public view must NOT expose raw supportingEvidence payload');
    assert(publicView.currentAssignment === undefined, 'Public view must NOT expose internal assignment object');
    assert(!serialized.includes('PRIVATE STAFF NOTE'), 'Internal remarks text must never appear in public view');
    assert(!serialized.includes(WARD1_SI_EMAIL), 'Staff email must never appear in public view');
    assert(!serialized.includes(ZONE1_OFFICER_EMAIL), 'Officer email must never appear in public view');
    assert(!serialized.includes('9826099999'), 'Optional citizen phone must never leak in public view');
    assert(!serialized.includes('private.citizen@example.com'), 'Optional citizen email must never leak in public view');
    assert(!serialized.includes('data:image/png;base64'), 'Raw base64 photo evidence must never appear in public view');
    assert(publicView.affectedEstablishmentName === 'Sample Courtyard Diner', 'Safe establishment label preserved');
    assert(publicView.isLocationSelfReported === true, 'Self-reported flag preserved');
    passed++;
    console.log('✓ Test 17 passed: Protection of internal remarks, staff PII, raw evidence & audits');
  }

  // Restore clean baseline after tests
  civicIssuesService.resetToBaselineSeed(OWNER_EMAIL);
  wardOperations.resetToBaselineSeed(OWNER_EMAIL);

  console.log(`\n🎉 ALL ${passed}/17 STAGE 3D CIVIC ISSUES TESTS PASSED SUCCESSFULLY!`);
}

runTests().catch((err) => {
  console.error('\n❌ Stage 3D Test Suite Failed:', err);
  process.exit(1);
});
