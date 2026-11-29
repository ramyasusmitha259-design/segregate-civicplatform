/**
 * Comprehensive Automated Tests for Stage 3A:
 * Dewas Municipal Data Registry and Data Ingestion Foundation.
 */

import {
  MunicipalDataCategory,
  DataClassification,
  MunicipalVerificationStatus,
} from '../src/core/types/municipal';
import {
  parseAndValidateCsv,
  detectDelimiter,
  parseCsvLine,
  normalizeHeader,
  generateCsvString,
  generateCategoryTemplateCsv,
} from '../src/modules/municipal/CsvDataParser';
import { CATEGORY_SCHEMAS } from '../src/modules/municipal/municipalSchemas';
import {
  municipalDataRegistry,
  AUTHORIZED_MUNICIPAL_ADMIN_EMAIL,
} from '../src/core/services/MunicipalDataRegistry';
import {
  INITIAL_REGISTERED_DATASETS,
  DEWAS_GEOGRAPHIC_COVERAGE,
} from '../src/modules/municipal/dewasInitialSeed';

function assert(condition: boolean, msg: string) {
  if (!condition) {
    throw new Error(`Assertion failed: ${msg}`);
  }
}

async function runTests() {
  console.log('--- Starting Stage 3A Dewas Municipal Data Registry Tests ---');

  // Test 1: Category schemas coverage
  console.log('Test 1: Verifying all 10 Municipal Data Categories have defined schemas');
  const requiredCategories: MunicipalDataCategory[] = [
    'MUNICIPAL_WARD_DIRECTORY',
    'WARD_BOUNDARIES_GIS',
    'POPULATION_HOUSEHOLD_STATS',
    'WASTE_GENERATION',
    'DOOR_TO_DOOR_COLLECTION',
    'WASTE_TRANSPORTATION',
    'PROCESSING_DISPOSAL_FACILITIES',
    'SEGREGATION_CONTAMINATION_AUDITS',
    'CITIZEN_GRIEVANCES',
    'CITIZEN_PARTICIPATION',
  ];

  for (const cat of requiredCategories) {
    const schema = CATEGORY_SCHEMAS[cat];
    assert(schema !== undefined, `Missing schema for category: ${cat}`);
    assert(schema.requiredColumns.length > 0, `Schema for ${cat} must have required columns`);
    assert(schema.sampleTemplateRows.length > 0, `Schema for ${cat} must have sample template rows`);
    const templateCsv = generateCategoryTemplateCsv(cat);
    assert(templateCsv.length > 0, `Category ${cat} should produce non-empty CSV template`);
  }
  console.log('✓ All 10 Municipal Data Category schemas verified.');

  // Test 2: Dewas Pilot Initial Datasets and Baseline Compliance
  console.log('Test 2: Verifying initial official Dewas Pilot datasets');
  assert(INITIAL_REGISTERED_DATASETS.length === 3, 'Must have 3 initial registered datasets');

  const wardPortalDs = INITIAL_REGISTERED_DATASETS.find(
    (d) => d.datasetId === 'dewas-ward-directory-dmc-official'
  );
  assert(wardPortalDs !== undefined, 'Must register dmcward.info dataset');
  assert(wardPortalDs!.sourceUrl === 'https://dmcward.info/', 'Must link to dmcward.info');
  assert(wardPortalDs!.dataClassification === 'ESTIMATED', 'Unverified ward directory baseline must be ESTIMATED');
  assert(wardPortalDs!.verificationStatus === 'PENDING_REVIEW', 'Ward directory must remain PENDING_REVIEW until official CSV verification');
  assert(wardPortalDs!.recordsCount === 45, 'Must contain all 45 Dewas wards');
  assert(
    (wardPortalDs!.records ?? []).length === 45 &&
      (wardPortalDs!.records ?? []).every((r: any) => r.sanitary_inspector_name === null && r.contact_phone === null),
    'Unverified ward records must not contain synthetic inspector names or placeholder contacts'
  );
  assert(wardPortalDs!.geographicCoverage === DEWAS_GEOGRAPHIC_COVERAGE, 'Must cover Dewas Municipal Corporation');

  const localBodiesDs = INITIAL_REGISTERED_DATASETS.find(
    (d) => d.datasetId === 'dewas-admin-local-bodies-nic'
  );
  assert(localBodiesDs !== undefined, 'Must register dewas.nic.in dataset');
  assert(localBodiesDs!.sourceUrl === 'https://dewas.nic.in/en/local-bodies-administration/', 'Must link to dewas.nic.in');
  assert(localBodiesDs!.dataClassification === 'VERIFIED_OFFICIAL', 'Local bodies stats must be VERIFIED_OFFICIAL');

  const depDs = INITIAL_REGISTERED_DATASETS.find(
    (d) => d.datasetId === 'dewas-dep-2021-mppcb-historical'
  );
  assert(depDs !== undefined, 'Must register MPPCB DEP 2021 dataset');
  assert(depDs!.sourceUrl === 'https://mppcb.mp.gov.in/proc/Tech/DEP%20Dewas.pdf', 'Must link to MPPCB DEP URL');
  assert(depDs!.dataClassification === 'HISTORICAL_OFFICIAL', 'DEP 2021 must be HISTORICAL_OFFICIAL');
  assert(depDs!.reportingPeriodStart === '2021-01-01', 'DEP 2021 start must be 2021-01-01');
  assert(depDs!.reportingPeriodEnd === '2021-12-31', 'DEP 2021 end must be 2021-12-31');
  assert(depDs!.notes.includes('MUST NOT be labeled as current'), 'DEP notes must warn about historical nature');
  console.log('✓ Initial official Dewas pilot datasets verified.');

  // Test 3: CSV Delimiter detection and RFC 4180 parsing
  console.log('Test 3: Testing CSV parsing with delimiters, quotes, and whitespace');
  assert(detectDelimiter('a,b,c') === ',', 'Should detect comma');
  assert(detectDelimiter('a;b;c') === ';', 'Should detect semicolon');
  assert(detectDelimiter('a\tb\tc') === '\t', 'Should detect tab');

  const parsedLine1 = parseCsvLine('1,"Alkapuri, Dewas",Zone 1,"Rajesh ""Senior"" Sharma"');
  assert(parsedLine1.length === 4, 'Should parse 4 columns');
  assert(parsedLine1[0] === '1', 'Col 0 should be 1');
  assert(parsedLine1[1] === 'Alkapuri, Dewas', 'Col 1 should preserve comma inside quotes');
  assert(parsedLine1[2] === 'Zone 1', 'Col 2 should be Zone 1');
  assert(parsedLine1[3] === 'Rajesh "Senior" Sharma', 'Col 3 should handle escaped quotes');
  console.log('✓ Delimiter and quoted line parsing verified.');

  // Test 4: CSV Ingestion Validation (Valid CSV)
  console.log('Test 4: Validating conforming CSV data ingestion');
  const validCsv = `ward_number,ward_name,zone_number,sanitary_inspector_name,population_estimate
1,Alkapuri,1,Rajesh Sharma,6450
2,Mendki Road,1,Sunil Verma,5920
3,Kalani Bagh,1,Anil Rathore,7100`;

  const validPreview = parseAndValidateCsv(validCsv, 'MUNICIPAL_WARD_DIRECTORY', 'test_wards.csv');
  assert(validPreview.canImport === true, 'Valid CSV should be marked canImport = true');
  assert(validPreview.fatalErrorsCount === 0, 'Valid CSV should have 0 fatal errors');
  assert(validPreview.validRowsCount === 3, 'Valid CSV should have 3 valid rows');
  assert(validPreview.missingValuesCount === 0, 'Valid CSV should have 0 missing values');
  assert(validPreview.duplicateRecordsCount === 0, 'Valid CSV should have 0 duplicates');
  assert(validPreview.allParsedRows[0].ward_number === 1, 'Type should be converted to number');
  console.log('✓ Conforming CSV ingestion verified.');

  // Test 5: Rejection of malformed datasets (Missing required columns)
  console.log('Test 5: Rejecting malformed CSV with missing required columns');
  const missingColsCsv = `ward_number,random_col
1,Some text
2,More text`;

  const malformedPreview = parseAndValidateCsv(missingColsCsv, 'MUNICIPAL_WARD_DIRECTORY', 'bad_cols.csv');
  assert(malformedPreview.canImport === false, 'Malformed CSV must be rejected (canImport = false)');
  assert(malformedPreview.fatalErrorsCount > 0, 'Must have at least 1 fatal error');
  assert(malformedPreview.issues.some((i) => i.severity === 'fatal' && i.message.includes('Missing required column')), 'Must report missing required columns');
  console.log('✓ Malformed CSV with missing columns rejected.');

  // Test 6: Missing values and duplicate primary keys detection
  console.log('Test 6: Detecting missing values and duplicate primary keys');
  const dupAndMissingCsv = `ward_number,ward_name,zone_number,sanitary_inspector_name
1,Alkapuri,1,Rajesh Sharma
1,Duplicate Alkapuri,1,Sunil Verma
2,,1,Anil Rathore`;

  const dupPreview = parseAndValidateCsv(dupAndMissingCsv, 'MUNICIPAL_WARD_DIRECTORY', 'dup_test.csv');
  assert(dupPreview.duplicateRecordsCount > 0, 'Must detect duplicate ward_number');
  assert(dupPreview.missingValuesCount > 0, 'Must detect empty ward_name at row 4');
  assert(dupPreview.issues.some((i) => i.message.includes('Duplicate primary key value "1"')), 'Must flag duplicate primary key');
  assert(dupPreview.issues.some((i) => i.message.includes('Required field "ward_name" is empty')), 'Must flag missing required field');
  console.log('✓ Missing values and duplicate primary keys detected.');

  // Test 7: MunicipalDataRegistry Authorization and Operations
  console.log('Test 7: Testing MunicipalDataRegistry authorization and CRUD');
  municipalDataRegistry.initialize();

  // Test unauthorized rejection
  let caughtUnauthorized = false;
  try {
    municipalDataRegistry.registerDataset(
      {
        datasetName: 'Unauthorized Dataset',
        category: 'WASTE_GENERATION',
        sourceOrganisation: 'Hacker',
        sourceDocument: 'None',
        sourceUrl: 'https://example.com',
        reportingPeriodStart: '2024-01-01',
        reportingPeriodEnd: '2024-12-31',
        measurementUnit: 'TPD',
        dataClassification: 'ESTIMATED',
      },
      'attacker@example.com'
    );
  } catch (err: any) {
    caughtUnauthorized = true;
  }
  assert(caughtUnauthorized, 'Must reject unauthorized registrant');

  // Test authorized registration
  const newDs = municipalDataRegistry.registerDataset(
    {
      datasetName: 'Dewas Composting Facility Audit Q3',
      category: 'PROCESSING_DISPOSAL_FACILITIES',
      sourceOrganisation: 'Dewas Municipal Corporation (DMC)',
      sourceDocument: 'DMC Health & Sanitation Division Inspection',
      sourceUrl: 'https://dmcward.info/facilities',
      geographicCoverage: 'Dewas Municipal Corporation, Madhya Pradesh, India',
      reportingPeriodStart: '2024-07-01',
      reportingPeriodEnd: '2024-09-30',
      measurementUnit: 'TPD Throughput',
      dataClassification: 'VERIFIED_OFFICIAL',
      notes: 'Quarterly capacity inspection of Mendki composting site.',
    },
    AUTHORIZED_MUNICIPAL_ADMIN_EMAIL
  );

  assert(newDs.datasetId.startsWith('dewas-dewas-composting-facility'), 'Dataset ID generated with slug');
  assert(newDs.verificationStatus === 'PENDING_REVIEW', 'New dataset starts in PENDING_REVIEW');
  assert(Boolean(newDs.importHistory && newDs.importHistory.length === 1), 'Must log initial registration in audit history');

  // Test metadata update
  const updatedDs = municipalDataRegistry.updateMetadata(
    newDs.datasetId,
    { notes: 'Updated inspection notes with weighbridge cross-check.' },
    AUTHORIZED_MUNICIPAL_ADMIN_EMAIL
  );
  assert(updatedDs.notes.includes('weighbridge cross-check'), 'Metadata update should reflect in dataset');
  assert(updatedDs.importHistory!.length === 2, 'Must append audit record on metadata update');

  // Test status change to VERIFIED
  const verifiedDs = municipalDataRegistry.updateVerificationStatus(
    newDs.datasetId,
    'VERIFIED',
    AUTHORIZED_MUNICIPAL_ADMIN_EMAIL,
    'Approved by Municipal Commissioner.'
  );
  assert(verifiedDs.verificationStatus === 'VERIFIED', 'Verification status should update to VERIFIED');
  assert(verifiedDs.importHistory!.length === 3, 'Must log status change in audit history');

  // Test importing validated records
  const sampleRecords = [
    {
      facility_id: 'FAC-DMC-01',
      facility_name: 'Mendki Composting Site',
      facility_type: 'Composting & RDF',
      installed_capacity_tpd: 45.0,
      operational_status: 'OPERATIONAL',
    },
  ];

  const dsWithRecords = municipalDataRegistry.importRecords(
    newDs.datasetId,
    sampleRecords,
    AUTHORIZED_MUNICIPAL_ADMIN_EMAIL,
    'Ingested Q3 plant inspection log.'
  );
  assert(dsWithRecords.recordsCount === 1, 'Records count must be 1');
  assert(dsWithRecords.records![0].facility_id === 'FAC-DMC-01', 'Records data must be persisted');
  assert(dsWithRecords.importHistory!.length === 4, 'Must log record ingestion in audit history');

  // Test JSON export
  const exportedJson = municipalDataRegistry.exportRegistryJson();
  assert(exportedJson.includes('dewas-ward-directory-dmc-official'), 'JSON export should contain baseline datasets');
  assert(exportedJson.includes(newDs.datasetId), 'JSON export should contain newly registered dataset');

  // Test reset to Dewas Pilot Seed
  municipalDataRegistry.resetToDewasPilotSeed(AUTHORIZED_MUNICIPAL_ADMIN_EMAIL);
  const resetList = municipalDataRegistry.getAllDatasets();
  assert(resetList.length === 3, 'Reset must restore exactly the 3 initial Dewas pilot datasets');
  assert(resetList.some((d) => d.datasetId === 'dewas-dep-2021-mppcb-historical'), 'DEP 2021 must be present after reset');
  console.log('✓ MunicipalDataRegistry authorization and CRUD operations verified.');

  console.log('\n========================================');
  console.log('ALL STAGE 3A MUNICIPAL REGISTRY TESTS PASSED (7/7)');
  console.log('========================================');
}

runTests().catch((err) => {
  console.error('Test failed with error:', err);
  process.exit(1);
});
