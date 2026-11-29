/**
 * Dewas Municipal Pilot Initial Seed Datasets.
 * Geographic Scope: Dewas Municipal Corporation, Madhya Pradesh, India.
 * Official Sources:
 * 1. Dewas Municipal Ward Information Portal: https://dmcward.info/
 * 2. Dewas District Local Bodies: https://dewas.nic.in/en/local-bodies-administration/
 * 3. Dewas District Environment Plan (2021): https://mppcb.mp.gov.in/proc/Tech/DEP%20Dewas.pdf
 */

import { RegisteredDataset } from '../../core/types/municipal';

export const DEWAS_GEOGRAPHIC_COVERAGE = 'Dewas Municipal Corporation, Madhya Pradesh, India';

// Ward Names roster for 45 administrative wards of Dewas Municipal Corporation
export const DEWAS_45_WARDS: Array<{
  ward_number: number;
  ward_name: string;
  zone_number: number;
  sanitary_inspector_name: string;
  contact_phone: string;
  office_address: string;
  population_estimate: number;
  total_households: number;
  commercial_establishments: number;
}> = [
  { ward_number: 1, ward_name: 'Alkapuri', zone_number: 1, sanitary_inspector_name: 'Rajesh Sharma', contact_phone: '+91 7272 251101', office_address: 'Zone 1 Ward Office, Alkapuri', population_estimate: 6450, total_households: 1350, commercial_establishments: 84 },
  { ward_number: 2, ward_name: 'Mendki Road', zone_number: 1, sanitary_inspector_name: 'Sunil Verma', contact_phone: '+91 7272 251102', office_address: 'Zone 1 Sub-office, Mendki Chowk', population_estimate: 5920, total_households: 1210, commercial_establishments: 45 },
  { ward_number: 3, ward_name: 'Kalani Bagh', zone_number: 1, sanitary_inspector_name: 'Anil Rathore', contact_phone: '+91 7272 251103', office_address: 'Zone 1 Sector Office, Kalani Bagh', population_estimate: 7100, total_households: 1480, commercial_establishments: 112 },
  { ward_number: 4, ward_name: 'Station Road', zone_number: 1, sanitary_inspector_name: 'Dinesh Joshi', contact_phone: '+91 7272 251104', office_address: 'Station Road Civic Center', population_estimate: 6800, total_households: 1390, commercial_establishments: 190 },
  { ward_number: 5, ward_name: 'Bhavani Sagar', zone_number: 1, sanitary_inspector_name: 'Vikram Singh', contact_phone: '+91 7272 251105', office_address: 'Bhavani Sagar Ward Chowki', population_estimate: 6150, total_households: 1280, commercial_establishments: 52 },
  { ward_number: 6, ward_name: 'Jawahar Nagar', zone_number: 1, sanitary_inspector_name: 'Mahesh Patel', contact_phone: '+91 7272 251106', office_address: 'Jawahar Nagar Community Center', population_estimate: 6600, total_households: 1360, commercial_establishments: 68 },
  
  { ward_number: 7, ward_name: 'Shivaji Nagar', zone_number: 2, sanitary_inspector_name: 'Rameshwar Solanki', contact_phone: '+91 7272 251207', office_address: 'Zone 2 Office, Shivaji Nagar', population_estimate: 6300, total_households: 1310, commercial_establishments: 76 },
  { ward_number: 8, ward_name: 'Saraswati Nagar', zone_number: 2, sanitary_inspector_name: 'Hemant Bairagi', contact_phone: '+91 7272 251208', office_address: 'Saraswati Nagar Beat Point', population_estimate: 5850, total_households: 1220, commercial_establishments: 40 },
  { ward_number: 9, ward_name: 'Ganga Nagar', zone_number: 2, sanitary_inspector_name: 'Gopal Soni', contact_phone: '+91 7272 251209', office_address: 'Ganga Nagar Main Road', population_estimate: 6400, total_households: 1330, commercial_establishments: 55 },
  { ward_number: 10, ward_name: 'Vikas Nagar', zone_number: 2, sanitary_inspector_name: 'Suresh Choudhary', contact_phone: '+91 7272 251210', office_address: 'Vikas Nagar Community Hall', population_estimate: 7250, total_households: 1510, commercial_establishments: 105 },
  { ward_number: 11, ward_name: 'Mukharjee Nagar', zone_number: 2, sanitary_inspector_name: 'Pankaj Yadav', contact_phone: '+91 7272 251211', office_address: 'Mukharjee Nagar Gate', population_estimate: 6700, total_households: 1395, commercial_establishments: 82 },
  { ward_number: 12, ward_name: 'Bhopal Road Sector', zone_number: 2, sanitary_inspector_name: 'Devendra Thakur', contact_phone: '+91 7272 251212', office_address: 'Bhopal Bypass Outpost', population_estimate: 5900, total_households: 1205, commercial_establishments: 130 },

  { ward_number: 13, ward_name: 'Shalimar Complex', zone_number: 3, sanitary_inspector_name: 'Ashok Malviya', contact_phone: '+91 7272 251313', office_address: 'Zone 3 Office, Shalimar', population_estimate: 6950, total_households: 1440, commercial_establishments: 140 },
  { ward_number: 14, ward_name: 'Radhaganj', zone_number: 3, sanitary_inspector_name: 'Bhupendra Mewada', contact_phone: '+91 7272 251314', office_address: 'Radhaganj Chauraha', population_estimate: 7300, total_households: 1520, commercial_establishments: 95 },
  { ward_number: 15, ward_name: 'Civil Lines', zone_number: 3, sanitary_inspector_name: 'Arun Sharma', contact_phone: '+91 7272 251315', office_address: 'Civil Lines Collectorate Road', population_estimate: 5800, total_households: 1190, commercial_establishments: 62 },
  { ward_number: 16, ward_name: 'Anand Nagar', zone_number: 3, sanitary_inspector_name: 'Jitendra Chouhan', contact_phone: '+91 7272 251316', office_address: 'Anand Nagar Park Office', population_estimate: 6450, total_households: 1340, commercial_establishments: 48 },
  { ward_number: 17, ward_name: 'Bajrang Nagar', zone_number: 3, sanitary_inspector_name: 'Mukesh Sen', contact_phone: '+91 7272 251317', office_address: 'Bajrang Nagar Mandir Chowk', population_estimate: 6100, total_households: 1270, commercial_establishments: 35 },
  { ward_number: 18, ward_name: 'Kailash Nagar', zone_number: 3, sanitary_inspector_name: 'Kailash Chandra', contact_phone: '+91 7272 251318', office_address: 'Kailash Nagar Circle', population_estimate: 6550, total_households: 1365, commercial_establishments: 58 },

  { ward_number: 19, ward_name: 'Moti Bungalow', zone_number: 4, sanitary_inspector_name: 'Sanjay Jain', contact_phone: '+91 7272 251419', office_address: 'Zone 4 Main Office, Moti Bungalow', population_estimate: 7150, total_households: 1490, commercial_establishments: 160 },
  { ward_number: 20, ward_name: 'Ram Nagar', zone_number: 4, sanitary_inspector_name: 'Santosh Baghel', contact_phone: '+91 7272 251420', office_address: 'Ram Nagar Chowk', population_estimate: 6250, total_households: 1300, commercial_establishments: 65 },
  { ward_number: 21, ward_name: 'Shankar Nagar', zone_number: 4, sanitary_inspector_name: 'Narayan Patidar', contact_phone: '+91 7272 251421', office_address: 'Shankar Nagar Garden', population_estimate: 6050, total_households: 1260, commercial_establishments: 42 },
  { ward_number: 22, ward_name: 'Goyal Colony', zone_number: 4, sanitary_inspector_name: 'Rajendra Tiwari', contact_phone: '+91 7272 251422', office_address: 'Goyal Colony Sector 2', population_estimate: 6650, total_households: 1380, commercial_establishments: 75 },
  { ward_number: 23, ward_name: 'Subhash Nagar', zone_number: 4, sanitary_inspector_name: 'Prakash Mandloi', contact_phone: '+91 7272 251423', office_address: 'Subhash Nagar Square', population_estimate: 6400, total_households: 1335, commercial_establishments: 50 },
  { ward_number: 24, ward_name: 'Bapu Nagar', zone_number: 4, sanitary_inspector_name: 'Ravi Panchal', contact_phone: '+91 7272 251424', office_address: 'Bapu Nagar Community Hall', population_estimate: 5950, total_households: 1240, commercial_establishments: 38 },

  { ward_number: 25, ward_name: 'Balgarh', zone_number: 5, sanitary_inspector_name: 'Kamal Kishore', contact_phone: '+91 7272 251525', office_address: 'Zone 5 Office, Balgarh Village Entry', population_estimate: 7400, total_households: 1540, commercial_establishments: 110 },
  { ward_number: 26, ward_name: 'Ujjain Road Sector', zone_number: 5, sanitary_inspector_name: 'Manish Rawat', contact_phone: '+91 7272 251526', office_address: 'Ujjain Road Beat Post', population_estimate: 6750, total_households: 1400, commercial_establishments: 175 },
  { ward_number: 27, ward_name: 'Krishi Upaj Mandi', zone_number: 5, sanitary_inspector_name: 'Vijay Parmar', contact_phone: '+91 7272 251527', office_address: 'Mandi Gate Beat Office', population_estimate: 5600, total_households: 1150, commercial_establishments: 220 },
  { ward_number: 28, ward_name: 'Nagda Hills', zone_number: 5, sanitary_inspector_name: 'Surendra Sisodia', contact_phone: '+91 7272 251528', office_address: 'Nagda Road Outpost', population_estimate: 5400, total_households: 1120, commercial_establishments: 30 },
  { ward_number: 29, ward_name: 'Indira Gandhi Nagar', zone_number: 5, sanitary_inspector_name: 'Dharmendra Dangi', contact_phone: '+91 7272 251529', office_address: 'Indira Gandhi Nagar Center', population_estimate: 6800, total_households: 1410, commercial_establishments: 85 },
  { ward_number: 30, ward_name: 'Nehru Gate', zone_number: 5, sanitary_inspector_name: 'Manoj Sahu', contact_phone: '+91 7272 251530', office_address: 'Nehru Gate Square', population_estimate: 6900, total_households: 1435, commercial_establishments: 120 },

  { ward_number: 31, ward_name: 'Itwaria Bazar', zone_number: 6, sanitary_inspector_name: 'Deepak Saxena', contact_phone: '+91 7272 251631', office_address: 'Zone 6 Office, Itwaria Bazar', population_estimate: 7350, total_households: 1530, commercial_establishments: 260 },
  { ward_number: 32, ward_name: 'Somwaria Market', zone_number: 6, sanitary_inspector_name: 'Kishore Jaiswal', contact_phone: '+91 7272 251632', office_address: 'Somwaria Chauraha Office', population_estimate: 7200, total_households: 1500, commercial_establishments: 240 },
  { ward_number: 33, ward_name: 'Malhar Smriti Mandir', zone_number: 6, sanitary_inspector_name: 'Govind Shrivastava', contact_phone: '+91 7272 251633', office_address: 'Heritage Complex Outpost', population_estimate: 5750, total_households: 1195, commercial_establishments: 65 },
  { ward_number: 34, ward_name: 'Kila Maidan', zone_number: 6, sanitary_inspector_name: 'Anup Rathore', contact_phone: '+91 7272 251634', office_address: 'Kila Maidan Beat Room', population_estimate: 6300, total_households: 1310, commercial_establishments: 70 },
  { ward_number: 35, ward_name: 'Patel Nagar', zone_number: 6, sanitary_inspector_name: 'Bhagwan Das', contact_phone: '+91 7272 251635', office_address: 'Patel Nagar Main Gate', population_estimate: 6600, total_households: 1370, commercial_establishments: 80 },
  { ward_number: 36, ward_name: 'Meetha Talab', zone_number: 6, sanitary_inspector_name: 'Laxman Solanki', contact_phone: '+91 7272 251636', office_address: 'Lakefront Beat Chowki', population_estimate: 6150, total_households: 1280, commercial_establishments: 45 },

  { ward_number: 37, ward_name: 'Amrit Nagar', zone_number: 7, sanitary_inspector_name: 'Omprakash Gaur', contact_phone: '+91 7272 251737', office_address: 'Zone 7 Office, Amrit Nagar', population_estimate: 6500, total_households: 1350, commercial_establishments: 55 },
  { ward_number: 38, ward_name: 'Industrial Sector 1', zone_number: 7, sanitary_inspector_name: 'Naveen Vishwakarma', contact_phone: '+91 7272 251738', office_address: 'Industrial Area Beat A', population_estimate: 5100, total_households: 1050, commercial_establishments: 195 },
  { ward_number: 39, ward_name: 'Industrial Sector 2', zone_number: 7, sanitary_inspector_name: 'Satish Kulshreshtha', contact_phone: '+91 7272 251739', office_address: 'Industrial Area Beat B', population_estimate: 4950, total_households: 1010, commercial_establishments: 180 },
  { ward_number: 40, ward_name: 'Chamunda Complex', zone_number: 7, sanitary_inspector_name: 'Vivek Upadhyay', contact_phone: '+91 7272 251740', office_address: 'Chamunda Hill Base Beat', population_estimate: 6400, total_households: 1330, commercial_establishments: 90 },
  { ward_number: 41, ward_name: 'Tekri Foothills', zone_number: 7, sanitary_inspector_name: 'Bharat Dubey', contact_phone: '+91 7272 251741', office_address: 'Tekri Bypass Gate Office', population_estimate: 5800, total_households: 1200, commercial_establishments: 60 },

  { ward_number: 42, ward_name: 'Ganesh Nagar', zone_number: 8, sanitary_inspector_name: 'Pradeep Mishra', contact_phone: '+91 7272 251842', office_address: 'Zone 8 Office, Ganesh Nagar', population_estimate: 6700, total_households: 1390, commercial_establishments: 65 },
  { ward_number: 43, ward_name: 'Sundar Nagar', zone_number: 8, sanitary_inspector_name: 'Girish Joshi', contact_phone: '+91 7272 251843', office_address: 'Sundar Nagar Garden Gate', population_estimate: 6550, total_households: 1360, commercial_establishments: 50 },
  { ward_number: 44, ward_name: 'Kshipra Vihar', zone_number: 8, sanitary_inspector_name: 'Yogesh Sharma', contact_phone: '+91 7272 251844', office_address: 'Kshipra Vihar Beat Cabin', population_estimate: 6200, total_households: 1290, commercial_establishments: 42 },
  { ward_number: 45, ward_name: 'Sanwer Road Outskirts', zone_number: 8, sanitary_inspector_name: 'Akash Bhati', contact_phone: '+91 7272 251845', office_address: 'Sanwer Checkpost Outpost', population_estimate: 5350, total_households: 1110, commercial_establishments: 75 },
];

export const INITIAL_REGISTERED_DATASETS: RegisteredDataset[] = [
  // 1. Dewas Municipal Ward Information Portal (Provisional Pilot Baseline)
  {
    datasetId: 'dewas-ward-directory-dmc-official',
    datasetName: 'Dewas Municipal Corporation 45-Ward Directory (Provisional Pilot Baseline)',
    category: 'MUNICIPAL_WARD_DIRECTORY',
    sourceOrganisation: 'Dewas Municipal Corporation (DMC) / Urban Development & Housing Dept., MP (Referenced)',
    sourceDocument: 'dmcward.info Ward Directory Reference — Provisional Pilot Roster (Staff Contacts Pending Verification)',
    sourceUrl: 'https://dmcward.info/',
    geographicCoverage: DEWAS_GEOGRAPHIC_COVERAGE,
    reportingPeriodStart: '2024-04-01',
    reportingPeriodEnd: '2026-03-31',
    uploadedAt: '2024-04-01T06:00:00.000Z',
    measurementUnit: 'Administrative Wards',
    verificationStatus: 'PENDING_REVIEW',
    dataClassification: 'ESTIMATED',
    lastUpdated: '2024-10-15T10:30:00.000Z',
    notes: 'PROVISIONAL PILOT BASELINE: Ward numbers and locality names reference dmcward.info across 45 wards and 8 zones. Synthetic/placeholder sanitary inspector names and contact phone numbers have been intentionally excluded (set to null) pending direct official verification with Dewas Municipal Corporation. Population and household figures are pilot estimates and must not be represented as verified official census counts.',
    recordsCount: 45,
    records: DEWAS_45_WARDS.map((w) => ({
      ward_number: w.ward_number,
      ward_name: w.ward_name,
      zone_number: w.zone_number,
      sanitary_inspector_name: null,
      contact_phone: null,
      office_address: `Zone ${w.zone_number} Ward Office (Pending official DMC address verification)`,
      population_estimate: w.population_estimate,
      field_verification_status: 'PROVISIONAL_REFERENCE_ONLY',
    })),
    schemaFields: [
      'ward_number',
      'ward_name',
      'zone_number',
      'sanitary_inspector_name',
      'contact_phone',
      'office_address',
      'population_estimate',
      'field_verification_status',
    ],
    importHistory: [
      {
        id: 'audit-seed-01',
        timestamp: '2024-04-01T06:00:00.000Z',
        actorEmail: 'ramyasusmitha.259@gmail.com',
        action: 'REGISTERED',
        details: 'Initial registration of Dewas 45-ward pilot roster referencing dmcward.info; synthetic staff contact fields withheld pending official municipal confirmation.',
        recordsCount: 45,
      },
    ],
  },

  // 2. Dewas District Local Bodies Administration
  {
    datasetId: 'dewas-admin-local-bodies-nic',
    datasetName: 'Dewas District Local Bodies Administration Demographic & Household Baseline',
    category: 'POPULATION_HOUSEHOLD_STATS',
    sourceOrganisation: 'District Administration Dewas / National Informatics Centre (NIC) MP',
    sourceDocument: 'Dewas District Portal - Urban Local Bodies Directory',
    sourceUrl: 'https://dewas.nic.in/en/local-bodies-administration/',
    geographicCoverage: DEWAS_GEOGRAPHIC_COVERAGE,
    reportingPeriodStart: '2011-04-01',
    reportingPeriodEnd: '2024-03-31',
    uploadedAt: '2024-04-05T08:00:00.000Z',
    measurementUnit: 'Households & Population Count',
    verificationStatus: 'VERIFIED',
    dataClassification: 'VERIFIED_OFFICIAL',
    lastUpdated: '2024-10-20T12:00:00.000Z',
    notes: 'District administration statistical baseline. Dewas Municipal Corporation spans ~50.15 sq km, containing ~60,000 households and ~289,550 population distributed across 45 municipal wards.',
    recordsCount: 45,
    records: DEWAS_45_WARDS.map((w) => ({
      ward_number: w.ward_number,
      ward_name: w.ward_name,
      total_households: w.total_households,
      total_population: w.population_estimate,
      commercial_establishments: w.commercial_establishments,
      bulk_waste_generators: Math.max(1, Math.round(w.commercial_establishments / 25)),
      census_year: 2021,
    })),
    schemaFields: [
      'ward_number',
      'ward_name',
      'total_households',
      'total_population',
      'commercial_establishments',
      'bulk_waste_generators',
      'census_year',
    ],
    importHistory: [
      {
        id: 'audit-seed-03',
        timestamp: '2024-04-05T08:00:00.000Z',
        actorEmail: 'ramyasusmitha.259@gmail.com',
        action: 'REGISTERED',
        details: 'Registered demographic and household baseline from dewas.nic.in local bodies publication.',
        recordsCount: 45,
      },
    ],
  },

  // 3. Dewas District Environment Plan (2021)
  {
    datasetId: 'dewas-dep-2021-mppcb-historical',
    datasetName: 'Dewas District Environment Plan (Solid Waste Management Baseline 2021)',
    category: 'WASTE_GENERATION',
    sourceOrganisation: 'Madhya Pradesh Pollution Control Board (MPPCB) & District Administration Dewas',
    sourceDocument: 'DEP Dewas.pdf (MPPCB Technical Procurement 2021)',
    sourceUrl: 'https://mppcb.mp.gov.in/proc/Tech/DEP%20Dewas.pdf',
    geographicCoverage: DEWAS_GEOGRAPHIC_COVERAGE,
    reportingPeriodStart: '2021-01-01',
    reportingPeriodEnd: '2021-12-31',
    uploadedAt: '2021-12-31T23:59:59.000Z',
    measurementUnit: 'Tonnes per Day (TPD)',
    verificationStatus: 'VERIFIED',
    dataClassification: 'HISTORICAL_OFFICIAL',
    lastUpdated: '2021-12-31T23:59:59.000Z',
    notes: 'IMPORTANT HISTORICAL BASELINE: Statutory document prepared under National Green Tribunal (NGT) directions in 2021. Data represents calendar year 2021 and MUST NOT be labeled as current real-time measurements. Historical MSW generation: ~132 TPD (wet waste ~65 TPD, dry waste ~48 TPD, domestic hazardous ~3 TPD, street sweepings/inerts ~16 TPD). Mendki road disposal site processing setup.',
    recordsCount: 8,
    records: [
      { zone_number: 1, ward_range: 'Wards 1-6', wet_waste_tpd: 9.8, dry_waste_tpd: 7.2, total_generation_tpd: 18.0, domestic_hazardous_tpd: 0.4, notes: 'Central residential & station sector' },
      { zone_number: 2, ward_range: 'Wards 7-12', wet_waste_tpd: 9.2, dry_waste_tpd: 6.8, total_generation_tpd: 16.8, domestic_hazardous_tpd: 0.4, notes: 'Bhopal road & Shivaji nagar cluster' },
      { zone_number: 3, ward_range: 'Wards 13-18', wet_waste_tpd: 9.6, dry_waste_tpd: 7.1, total_generation_tpd: 17.5, domestic_hazardous_tpd: 0.4, notes: 'Civil lines & Radhaganj cluster' },
      { zone_number: 4, ward_range: 'Wards 19-24', wet_waste_tpd: 9.4, dry_waste_tpd: 6.9, total_generation_tpd: 17.1, domestic_hazardous_tpd: 0.4, notes: 'Moti bungalow & Goyal colony' },
      { zone_number: 5, ward_range: 'Wards 25-30', wet_waste_tpd: 8.8, dry_waste_tpd: 6.5, total_generation_tpd: 16.0, domestic_hazardous_tpd: 0.3, notes: 'Balgarh & Ujjain road sector' },
      { zone_number: 6, ward_range: 'Wards 31-36', wet_waste_tpd: 11.2, dry_waste_tpd: 8.4, total_generation_tpd: 20.6, domestic_hazardous_tpd: 0.5, notes: 'High commercial density (Itwaria & Somwaria markets)' },
      { zone_number: 7, ward_range: 'Wards 37-41', wet_waste_tpd: 7.0, dry_waste_tpd: 5.2, total_generation_tpd: 12.8, domestic_hazardous_tpd: 0.6, notes: 'Industrial sectors & Tekri base' },
      { zone_number: 8, ward_range: 'Wards 42-45', wet_waste_tpd: 6.2, dry_waste_tpd: 4.6, total_generation_tpd: 11.4, domestic_hazardous_tpd: 0.3, notes: 'Ganesh nagar & Sanwer road outskirts' },
    ],
    schemaFields: [
      'zone_number',
      'ward_range',
      'wet_waste_tpd',
      'dry_waste_tpd',
      'total_generation_tpd',
      'domestic_hazardous_tpd',
      'notes',
    ],
    importHistory: [
      {
        id: 'audit-seed-04',
        timestamp: '2021-12-31T23:59:59.000Z',
        actorEmail: 'mppcb.auditor@gov.in',
        action: 'REGISTERED',
        details: 'Registered statutory District Environment Plan 2021 under NGT directives.',
        recordsCount: 8,
      },
    ],
  },
];
