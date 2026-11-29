/**
 * SortWise Civic — Multi-Municipality Administration, Flexible Staffing,
 * Ward Master Management, Designations & Escalation Routing Service.
 *
 * Pilot Default: Dewas Municipal Corporation, Madhya Pradesh, India (45 Wards, 8 Zones).
 * Designed for multi-municipality scale across Indian ULBs without hardcoding a mandatory Ward Officer.
 * Regulatory Baseline: Solid Waste Management Rules, 2026 (SWM 2026).
 */

import {
  MunicipalityProfile,
  MunicipalityProfileAudit,
  MunicipalZone,
  CollectionArea,
  MunicipalDesignation,
  WardEscalationPathway,
  EscalationContact,
  WardMasterRecord,
  MunicipalUserProfile,
  WardAssignmentRecord,
  WorkerAssignmentRecord,
  MunicipalAdminAuditEntry,
  MunicipalRole,
  AssignableStaffRole,
  MunicipalPermissionKey,
  ROLE_PERMISSIONS,
  hasMunicipalPermission,
  canAccessWard,
  isPlatformWideRole,
  isMunicipalityWideRole,
  WardStatus,
  WardVerificationStatus,
} from '../types/municipal';
import { DEWAS_45_WARDS } from '../../modules/municipal/dewasInitialSeed';
import {
  AUTHORIZED_PLATFORM_OWNER_EMAIL,
  isPlatformOwnerEmail,
} from '../config/platformOwner';
import { getMunicipalPersistenceAdapter } from './MunicipalPersistenceAdapter';

export { AUTHORIZED_PLATFORM_OWNER_EMAIL };

export const DEFAULT_PILOT_MUNICIPALITY_ID = 'dewas-dmc-mp';

interface PersistedAdministrationState {
  profile: MunicipalityProfile;
  municipalities?: MunicipalityProfile[];
  zones?: MunicipalZone[];
  collectionAreas?: CollectionArea[];
  designations?: MunicipalDesignation[];
  wards: WardMasterRecord[];
  users: MunicipalUserProfile[];
  assignments: WardAssignmentRecord[];
  workerAssignments?: WorkerAssignmentRecord[];
  auditLogs: MunicipalAdminAuditEntry[];
}

export interface RegisterStaffInput {
  displayName: string;
  email: string;
  phone?: string;
  role: AssignableStaffRole;
  additionalRoles?: MunicipalRole[];
  designationId?: string;
  designationTitle?: string;
  municipalityId?: string;
  assignedWardNumbers?: number[];
  assignedZoneNumbers?: number[];
  assignedCollectionAreaIds?: string[];
  supervisorUserId?: string;
  responsibilities?: string[];
  isSimulated?: boolean;
}

export interface CreateMunicipalityInput {
  municipalityId: string;
  municipalityName: string;
  state: string;
  district: string;
  localBodyType: string;
  headquartersAddress: string;
  registeredWardCount?: number;
  administrativeZonesCount?: number;
  areaSqKm?: number;
  baselinePopulation?: number;
  baselineHouseholds?: number;
}

export class MunicipalAdministrationService {
  private profile!: MunicipalityProfile;
  private municipalities: Map<string, MunicipalityProfile> = new Map();
  private zones: Map<string, MunicipalZone> = new Map();
  private collectionAreas: Map<string, CollectionArea> = new Map();
  private designations: Map<string, MunicipalDesignation> = new Map();
  private wards: Map<number, WardMasterRecord> = new Map();
  private additionalMunicipalityWards: Map<string, WardMasterRecord[]> = new Map();
  private users: Map<string, MunicipalUserProfile> = new Map();
  private assignments: Map<string, WardAssignmentRecord> = new Map();
  private workerAssignments: Map<string, WorkerAssignmentRecord> = new Map();
  private auditLogs: MunicipalAdminAuditEntry[] = [];
  private initialized: boolean = false;

  constructor() {
    this.initialize();
  }

  public initialize(): void {
    if (this.initialized) return;

    const loaded = this.loadFromPersistenceAdapter();
    if (loaded) {
      this.ensureFlexibleStructuresPopulated();
      this.initialized = true;
      return;
    }

    this.resetToBaselineSeed();
    this.initialized = true;
  }

  public reloadFromPersistence(): void {
    this.initialized = false;
    this.initialize();
  }

  private loadFromPersistenceAdapter(): boolean {
    const adapter = getMunicipalPersistenceAdapter();
    if (!adapter) return false;

    try {
      const parsed = adapter.read<PersistedAdministrationState>('administration');
      if (parsed && parsed.profile && Array.isArray(parsed.wards) && parsed.wards.length > 0) {
        this.profile = parsed.profile;
        this.municipalities.clear();
        if (Array.isArray(parsed.municipalities) && parsed.municipalities.length > 0) {
          parsed.municipalities.forEach((m) => this.municipalities.set(m.municipalityId, m));
        } else {
          this.municipalities.set(parsed.profile.municipalityId, parsed.profile);
        }

        this.zones.clear();
        if (Array.isArray(parsed.zones)) {
          parsed.zones.forEach((z) => this.zones.set(z.zoneId, z));
        }

        this.collectionAreas.clear();
        if (Array.isArray(parsed.collectionAreas)) {
          parsed.collectionAreas.forEach((c) => this.collectionAreas.set(c.collectionAreaId, c));
        }

        this.designations.clear();
        if (Array.isArray(parsed.designations)) {
          parsed.designations.forEach((d) => this.designations.set(d.designationId, d));
        }

        this.wards.clear();
        this.additionalMunicipalityWards.clear();
        parsed.wards.forEach((w: WardMasterRecord) => {
          if (!w.municipalityId || w.municipalityId === DEFAULT_PILOT_MUNICIPALITY_ID) {
            this.wards.set(w.wardNumber, w);
          } else {
            const list = this.additionalMunicipalityWards.get(w.municipalityId) || [];
            list.push(w);
            this.additionalMunicipalityWards.set(w.municipalityId, list);
          }
        });

        this.users.clear();
        if (Array.isArray(parsed.users)) {
          parsed.users.forEach((u: MunicipalUserProfile) => this.users.set(u.userId, u));
        }

        this.assignments.clear();
        if (Array.isArray(parsed.assignments)) {
          parsed.assignments.forEach((a: WardAssignmentRecord) => this.assignments.set(a.assignmentId, a));
        }

        this.workerAssignments.clear();
        if (Array.isArray(parsed.workerAssignments)) {
          parsed.workerAssignments.forEach((wa: WorkerAssignmentRecord) =>
            this.workerAssignments.set(wa.workerAssignmentId, wa)
          );
        }

        this.auditLogs = Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [];
        return true;
      }
    } catch (e) {
      console.warn('Failed to load municipal admin state from persistence adapter, falling back to baseline seed:', e);
    }
    return false;
  }

  /**
   * Ensures upgraded stores persisted before SortWise Civic flexible staffing still
   * hydrate default designations, zones, collection areas, and demo workers cleanly.
   */
  private ensureFlexibleStructuresPopulated(): void {
    if (!this.municipalities.has(this.profile.municipalityId)) {
      this.municipalities.set(this.profile.municipalityId, this.profile);
    }
    if (this.designations.size === 0) {
      this.seedDefaultDesignations(this.profile.municipalityId, '2024-10-15T10:00:00.000Z');
    }
    if (this.zones.size === 0) {
      this.seedDewasZones('2024-10-15T10:00:00.000Z');
    }
    if (this.collectionAreas.size === 0) {
      this.seedDewasCollectionAreas('2024-10-15T10:00:00.000Z');
    }
  }

  private seedDefaultDesignations(municipalityId: string, now: string): void {
    const defaults: Omit<MunicipalDesignation, 'municipalityId' | 'createdAt'>[] = [
      {
        designationId: `desig-${municipalityId}-commissioner`,
        title: 'Municipal Commissioner / Authorised Administrator',
        functionalRole: 'MUNICIPAL_ADMIN',
        escalationTier: 4,
        description: 'Municipality-wide administrative head overseeing all wards, zones, and budgets.',
        isDefault: true,
      },
      {
        designationId: `desig-${municipalityId}-health-officer`,
        title: 'Health Officer / Sanitation Officer',
        functionalRole: 'SANITATION_HEAD',
        escalationTier: 3,
        description: 'Head of municipal solid waste management and sanitation compliance.',
        isDefault: true,
      },
      {
        designationId: `desig-${municipalityId}-zonal-officer`,
        title: 'Zonal Officer',
        functionalRole: 'ZONAL_SUPERVISOR',
        escalationTier: 2,
        description: 'Supervises multiple wards within an administrative zone and handles escalated ward reports.',
        isDefault: true,
      },
      {
        designationId: `desig-${municipalityId}-sanitary-inspector`,
        title: 'Sanitary Inspector',
        functionalRole: 'FIELD_INSPECTOR',
        additionalFunctionalRoles: ['SANITARY_INSPECTOR'],
        escalationTier: 1,
        description: 'Conducts field inspections, verifies citizen/worker observations, and enforces segregation.',
        isDefault: true,
      },
      {
        designationId: `desig-${municipalityId}-ward-incharge`,
        title: 'Ward In-charge / Designated Official',
        functionalRole: 'WARD_RESPONSIBLE_OFFICIAL',
        escalationTier: 1,
        description: 'Optional designated ward-level official managing monitoring and corrective actions.',
        isDefault: true,
      },
      {
        designationId: `desig-${municipalityId}-daroga`,
        title: 'Daroga / Sanitary Supervisor',
        functionalRole: 'FIELD_SUPERVISOR',
        escalationTier: 1,
        description: 'Supervises frontline sanitation workers, daily collection beats, and corrective task execution.',
        isDefault: true,
      },
      {
        designationId: `desig-${municipalityId}-worker`,
        title: 'Sanitation Worker (Safai Mitra)',
        functionalRole: 'SANITATION_WORKER',
        escalationTier: 0,
        description: 'Frontline waste collection and segregation field staff assigned to beats and collection areas.',
        isDefault: true,
      },
    ];
    defaults.forEach((d) => {
      this.designations.set(d.designationId, {
        ...d,
        municipalityId,
        createdAt: now,
      });
    });
  }

  private seedDewasZones(now: string): void {
    const zoneNames: Record<number, string> = {
      1: 'Zone 1 — Central & Mendki Sector',
      2: 'Zone 2 — Bhopal Road & Shivaji Nagar',
      3: 'Zone 3 — Industrial & Station Road',
      4: 'Zone 4 — Civil Lines & AB Road North',
      5: 'Zone 5 — Old Town & MG Road',
      6: 'Zone 6 — Mukherjee Nagar & Vikas Nagar',
      7: 'Zone 7 — Ujjain Road & Outer West',
      8: 'Zone 8 — Maxi Road & Outer East',
    };

    for (let z = 1; z <= 8; z++) {
      const wardNumbers = Array.from(this.wards.values())
        .filter((w) => w.zoneNumber === z)
        .map((w) => w.wardNumber)
        .sort((a, b) => a - b);
      const supervisorUserIds: string[] = [];
      if (z === 1) supervisorUserIds.push('officer-zone-1');
      if (z === 2) supervisorUserIds.push('officer-zone-2');
      // Zones 3..8 intentionally left without dedicated zonal officers in baseline seed to demonstrate
      // automatic fallback escalation to Sanitation Head / Municipal Admin when local officials are absent.

      const zoneId = `zone-${DEFAULT_PILOT_MUNICIPALITY_ID}-${z}`;
      this.zones.set(zoneId, {
        zoneId,
        municipalityId: DEFAULT_PILOT_MUNICIPALITY_ID,
        zoneNumber: z,
        zoneName: zoneNames[z] || `Zone ${z}`,
        wardNumbers,
        supervisorUserIds,
        status: 'ACTIVE',
        createdAt: now,
        updatedAt: now,
      });
    }
  }

  private seedDewasCollectionAreas(now: string): void {
    const areas: CollectionArea[] = [
      {
        collectionAreaId: 'ca-dewas-w1-alkapuri-east',
        municipalityId: DEFAULT_PILOT_MUNICIPALITY_ID,
        wardNumber: 1,
        zoneNumber: 1,
        areaName: 'Alkapuri East Residential Beat (Demo)',
        routeCode: 'DMC-Z1-W01-R1',
        areaType: 'RESIDENTIAL',
        estimatedCollectionPoints: 185,
        assignedWorkerIds: ['worker-dewas-w1'],
        supervisorUserId: 'supervisor-daroga-z1',
        status: 'ACTIVE',
        createdAt: now,
      },
      {
        collectionAreaId: 'ca-dewas-w1-market-strip',
        municipalityId: DEFAULT_PILOT_MUNICIPALITY_ID,
        wardNumber: 1,
        zoneNumber: 1,
        areaName: 'Alkapuri Main Market Lane (Demo)',
        routeCode: 'DMC-Z1-W01-R2',
        areaType: 'MARKET_COMMERCIAL',
        estimatedCollectionPoints: 64,
        assignedWorkerIds: ['worker-dewas-w1'],
        supervisorUserId: 'supervisor-daroga-z1',
        status: 'ACTIVE',
        createdAt: now,
      },
      {
        collectionAreaId: 'ca-dewas-w2-mendki-rd',
        municipalityId: DEFAULT_PILOT_MUNICIPALITY_ID,
        wardNumber: 2,
        zoneNumber: 1,
        areaName: 'Mendki Road & Crossing Beat (Demo)',
        routeCode: 'DMC-Z1-W02-R1',
        areaType: 'MIXED',
        estimatedCollectionPoints: 210,
        assignedWorkerIds: ['worker-dewas-w2'],
        supervisorUserId: 'supervisor-daroga-z1',
        status: 'ACTIVE',
        createdAt: now,
      },
      {
        collectionAreaId: 'ca-dewas-w7-shivaji-nagar',
        municipalityId: DEFAULT_PILOT_MUNICIPALITY_ID,
        wardNumber: 7,
        zoneNumber: 2,
        areaName: 'Shivaji Nagar Housing Sector (Demo)',
        routeCode: 'DMC-Z2-W07-R1',
        areaType: 'RESIDENTIAL',
        estimatedCollectionPoints: 240,
        assignedWorkerIds: ['worker-dewas-w2'],
        supervisorUserId: 'officer-zone-2',
        status: 'ACTIVE',
        createdAt: now,
      },
      {
        collectionAreaId: 'ca-dewas-w15-station-road',
        municipalityId: DEFAULT_PILOT_MUNICIPALITY_ID,
        wardNumber: 15,
        zoneNumber: 3,
        areaName: 'Station Road Transit & Mandi Corridor (Demo)',
        routeCode: 'DMC-Z3-W15-R1',
        areaType: 'MARKET_COMMERCIAL',
        estimatedCollectionPoints: 110,
        assignedWorkerIds: [],
        status: 'ACTIVE',
        createdAt: now,
      },
    ];
    areas.forEach((a) => this.collectionAreas.set(a.collectionAreaId, a));
  }

  private resetToBaselineSeed(): void {
    const now = '2024-10-15T10:00:00.000Z';

    // 1. Initial Municipality Profile for Dewas Municipal Corporation
    this.profile = {
      municipalityId: DEFAULT_PILOT_MUNICIPALITY_ID,
      municipalityName: 'Dewas Municipal Corporation',
      state: 'Madhya Pradesh',
      district: 'Dewas',
      localBodyType: 'Municipal Corporation (Nagar Palika Nigam / ULB)',
      officialWebsites: [
        'https://dmcward.info/',
        'https://dewas.nic.in/en/local-bodies-administration/',
        'https://mppcb.mp.gov.in/proc/Tech/DEP%20Dewas.pdf',
      ],
      administrativeStatus: 'ACTIVE_PILOT',
      registeredWardCount: 45,
      administrativeZonesCount: 8,
      areaSqKm: 50.15,
      baselinePopulation: 289550,
      baselineHouseholds: 60000,
      headquartersAddress: 'Dewas Municipal Corporation Headquarters, Station Road, Dewas, Madhya Pradesh 455001',
      nodalOfficerContact: {
        name: 'Executive Engineer (Health & Sanitation)',
        designation: 'Nodal Officer - Solid Waste Management',
        email: 'nodal.swm@dmcdewas.in',
        phone: '+91 7272 251100',
      },
      profileUpdateHistory: [
        {
          id: 'prof-audit-init',
          timestamp: now,
          actorEmail: AUTHORIZED_PLATFORM_OWNER_EMAIL,
          actorRole: 'PLATFORM_OWNER',
          changeSummary: 'Initialized Dewas Municipal Corporation pilot profile under SWM 2026 guidelines.',
          reason: 'Stage 3B Municipal Administration pilot establishment.',
        },
      ],
    };

    this.municipalities.clear();
    this.municipalities.set(this.profile.municipalityId, this.profile);
    this.additionalMunicipalityWards.clear();

    // 2. Initial Ward Master generated from Stage 3A Dewas 45-ward pilot roster
    this.wards.clear();
    DEWAS_45_WARDS.forEach((w) => {
      const wardRecord: WardMasterRecord = {
        wardNumber: w.ward_number,
        officialWardName: w.ward_name,
        administrativeIdentifier: null,
        municipalityId: DEFAULT_PILOT_MUNICIPALITY_ID,
        zoneNumber: w.zone_number,
        wardStatus: 'ACTIVE',
        sourceDatasetId: 'dewas-ward-directory-dmc-official',
        sourceReference: 'dmcward.info Ward Directory Reference (Provisional Pilot Roster)',
        verificationStatus: 'PROVISIONAL',
        lastUpdatedDate: now,
        assignedOfficerIds: [],
        assignedSanitaryInspectorIds: [],
        assignedOfficialIds: [],
        assignedWorkerIds: [],
        notes: `Provisional ward reference for Zone ${w.zone_number}. Official administrative identifier and field beat contact pending DMC confirmation.`,
        populationEstimate: w.population_estimate,
        totalHouseholds: w.total_households,
        commercialEstablishments: w.commercial_establishments,
      };
      this.wards.set(w.ward_number, wardRecord);
    });

    // 3. Configurable Designations, Zones, and Collection Areas
    this.designations.clear();
    this.seedDefaultDesignations(DEFAULT_PILOT_MUNICIPALITY_ID, now);
    this.zones.clear();
    this.seedDewasZones(now);
    this.collectionAreas.clear();
    this.seedDewasCollectionAreas(now);

    // 4. Initial Staff Users (Existing Stage 3B profiles preserved + flexible SortWise Civic roles)
    this.users.clear();
    const initialUsers: MunicipalUserProfile[] = [
      {
        userId: 'usr-platform-owner',
        email: AUTHORIZED_PLATFORM_OWNER_EMAIL,
        displayName: 'Platform Executive (Product Owner)',
        phone: '+91 98765 43210',
        role: 'PLATFORM_OWNER',
        designationTitle: 'Platform Super Administrator',
        municipalityId: DEFAULT_PILOT_MUNICIPALITY_ID,
        assignedWardNumbers: Array.from({ length: 45 }, (_, i) => i + 1),
        assignedZoneNumbers: [1, 2, 3, 4, 5, 6, 7, 8],
        assignedCollectionAreaIds: Array.from(this.collectionAreas.keys()),
        status: 'ACTIVE',
        isSimulated: false,
        createdAt: now,
      },
      {
        userId: 'usr-admin-dewas',
        email: 'nodal.swm@dmcdewas.in',
        displayName: 'Shri R. K. Sharma (Nodal Officer SWM — Demo)',
        phone: '+91 7272 251100',
        role: 'MUNICIPAL_ADMIN',
        designationId: `desig-${DEFAULT_PILOT_MUNICIPALITY_ID}-commissioner`,
        designationTitle: 'Municipal Commissioner / Nodal Officer SWM',
        municipalityId: DEFAULT_PILOT_MUNICIPALITY_ID,
        assignedWardNumbers: Array.from({ length: 45 }, (_, i) => i + 1),
        assignedZoneNumbers: [1, 2, 3, 4, 5, 6, 7, 8],
        status: 'ACTIVE',
        isSimulated: true,
        createdAt: now,
      },
      {
        userId: 'sanitation-head-dewas',
        email: 'health.officer@dmcdewas.in',
        displayName: 'Dr. S. Joshi (Health & Sanitation Officer — Demo)',
        phone: '+91 7272 251105',
        role: 'SANITATION_HEAD',
        designationId: `desig-${DEFAULT_PILOT_MUNICIPALITY_ID}-health-officer`,
        designationTitle: 'Health Officer / Sanitation Officer',
        municipalityId: DEFAULT_PILOT_MUNICIPALITY_ID,
        assignedWardNumbers: Array.from({ length: 45 }, (_, i) => i + 1),
        assignedZoneNumbers: [1, 2, 3, 4, 5, 6, 7, 8],
        supervisorUserId: 'usr-admin-dewas',
        status: 'ACTIVE',
        isSimulated: true,
        createdAt: now,
      },
      {
        userId: 'officer-zone-1',
        email: 'officer.zone1@dmcdewas.in',
        displayName: 'A. Malviya (Zonal Officer Zone 1 — Demo)',
        phone: '+91 7272 251110',
        role: 'WARD_OFFICER',
        additionalRoles: ['ZONAL_SUPERVISOR'],
        designationId: `desig-${DEFAULT_PILOT_MUNICIPALITY_ID}-zonal-officer`,
        designationTitle: 'Zonal Officer (Zone 1)',
        municipalityId: DEFAULT_PILOT_MUNICIPALITY_ID,
        assignedWardNumbers: [1, 2, 3, 4, 5, 6],
        assignedZoneNumbers: [1],
        supervisorUserId: 'sanitation-head-dewas',
        status: 'ACTIVE',
        isSimulated: true,
        createdAt: now,
      },
      {
        userId: 'officer-zone-2',
        email: 'officer.zone2@dmcdewas.in',
        displayName: 'V. Choudhary (Zonal Officer Zone 2 — Demo)',
        phone: '+91 7272 251120',
        role: 'WARD_OFFICER',
        additionalRoles: ['ZONAL_SUPERVISOR'],
        designationId: `desig-${DEFAULT_PILOT_MUNICIPALITY_ID}-zonal-officer`,
        designationTitle: 'Zonal Officer (Zone 2)',
        municipalityId: DEFAULT_PILOT_MUNICIPALITY_ID,
        assignedWardNumbers: [7, 8, 9, 10, 11, 12],
        assignedZoneNumbers: [2],
        supervisorUserId: 'sanitation-head-dewas',
        status: 'ACTIVE',
        isSimulated: true,
        createdAt: now,
      },
      {
        userId: 'si-dewas-w1',
        email: 'si.alkapuri@dmcdewas.in',
        displayName: 'Rajesh Sharma (Sanitary Inspector Ward 1 — Demo)',
        phone: '+91 7272 251101',
        role: 'SANITARY_INSPECTOR',
        designationId: `desig-${DEFAULT_PILOT_MUNICIPALITY_ID}-sanitary-inspector`,
        designationTitle: 'Sanitary Inspector',
        municipalityId: DEFAULT_PILOT_MUNICIPALITY_ID,
        assignedWardNumbers: [1],
        assignedZoneNumbers: [1],
        supervisorUserId: 'officer-zone-1',
        status: 'ACTIVE',
        isSimulated: true,
        createdAt: now,
      },
      {
        userId: 'si-dewas-w2',
        email: 'si.mendki@dmcdewas.in',
        displayName: 'Sunil Verma (Sanitary Inspector Ward 2 — Demo)',
        phone: '+91 7272 251102',
        role: 'SANITARY_INSPECTOR',
        designationId: `desig-${DEFAULT_PILOT_MUNICIPALITY_ID}-sanitary-inspector`,
        designationTitle: 'Sanitary Inspector',
        municipalityId: DEFAULT_PILOT_MUNICIPALITY_ID,
        assignedWardNumbers: [2],
        assignedZoneNumbers: [1],
        supervisorUserId: 'officer-zone-1',
        status: 'ACTIVE',
        isSimulated: true,
        createdAt: now,
      },
      {
        userId: 'supervisor-daroga-z1',
        email: 'daroga.zone1@dmcdewas.in',
        displayName: 'M. Solanki (Daroga / Sanitary Supervisor — Demo)',
        phone: '+91 7272 251131',
        role: 'FIELD_SUPERVISOR',
        designationId: `desig-${DEFAULT_PILOT_MUNICIPALITY_ID}-daroga`,
        designationTitle: 'Daroga / Sanitary Supervisor',
        municipalityId: DEFAULT_PILOT_MUNICIPALITY_ID,
        assignedWardNumbers: [1, 2],
        assignedZoneNumbers: [1],
        assignedCollectionAreaIds: [
          'ca-dewas-w1-alkapuri-east',
          'ca-dewas-w1-market-strip',
          'ca-dewas-w2-mendki-rd',
        ],
        supervisorUserId: 'officer-zone-1',
        responsibilities: [
          'Morning beat attendance & tipper dispatch',
          'Review sanitation worker field observations',
          'Coordinate spot clearing and bin overflow resolution',
        ],
        status: 'ACTIVE',
        isSimulated: true,
        createdAt: now,
      },
      {
        userId: 'worker-dewas-w1',
        email: 'worker.w1@dmcdewas.in',
        displayName: 'Dinesh Yadav (Safai Mitra Ward 1 — Demo)',
        phone: '+91 7272 251141',
        role: 'SANITATION_WORKER',
        designationId: `desig-${DEFAULT_PILOT_MUNICIPALITY_ID}-worker`,
        designationTitle: 'Sanitation Worker (Safai Mitra)',
        municipalityId: DEFAULT_PILOT_MUNICIPALITY_ID,
        assignedWardNumbers: [1],
        assignedZoneNumbers: [1],
        assignedCollectionAreaIds: ['ca-dewas-w1-alkapuri-east', 'ca-dewas-w1-market-strip'],
        supervisorUserId: 'supervisor-daroga-z1',
        responsibilities: [
          'Door-to-door segregated wet/dry collection',
          'Log mixed-waste handover points (privacy-safe ref)',
          'Flag overflowing community bins & open dumping',
        ],
        status: 'ACTIVE',
        isSimulated: true,
        createdAt: now,
      },
      {
        userId: 'worker-dewas-w2',
        email: 'worker.w2@dmcdewas.in',
        displayName: 'Kavita Bai (Safai Mitra Wards 2 & 7 — Demo)',
        phone: '+91 7272 251142',
        role: 'SANITATION_WORKER',
        designationId: `desig-${DEFAULT_PILOT_MUNICIPALITY_ID}-worker`,
        designationTitle: 'Sanitation Worker (Safai Mitra)',
        municipalityId: DEFAULT_PILOT_MUNICIPALITY_ID,
        assignedWardNumbers: [2, 7],
        assignedZoneNumbers: [1, 2],
        assignedCollectionAreaIds: ['ca-dewas-w2-mendki-rd', 'ca-dewas-w7-shivaji-nagar'],
        supervisorUserId: 'supervisor-daroga-z1',
        responsibilities: [
          'Door-to-door collection verification on Mendki & Shivaji beats',
          'Report missed pickup routes and bin maintenance issues',
        ],
        status: 'ACTIVE',
        isSimulated: true,
        createdAt: now,
      },
    ];

    initialUsers.forEach((u) => this.users.set(u.userId, u));

    // 5. Initial Ward Assignments (Preserving Stage 3B IDs + adding flexible supervisor assignment)
    this.assignments.clear();
    const initialAssignments: WardAssignmentRecord[] = [
      {
        assignmentId: 'asgn-init-01',
        municipalityId: DEFAULT_PILOT_MUNICIPALITY_ID,
        userId: 'officer-zone-1',
        userName: 'A. Malviya (Zonal Officer Zone 1 — Demo)',
        userEmail: 'officer.zone1@dmcdewas.in',
        role: 'WARD_OFFICER',
        designationTitle: 'Zonal Officer (Zone 1)',
        assignedWards: [1, 2, 3, 4, 5, 6],
        assignedZones: [1],
        effectiveFrom: '2024-04-01',
        status: 'ACTIVE',
        assignedBy: AUTHORIZED_PLATFORM_OWNER_EMAIL,
        assignedAt: now,
        reason: 'Zonal supervisory allocation for Central Sector wards 1-6.',
      },
      {
        assignmentId: 'asgn-init-02',
        municipalityId: DEFAULT_PILOT_MUNICIPALITY_ID,
        userId: 'si-dewas-w1',
        userName: 'Rajesh Sharma (Sanitary Inspector Ward 1 — Demo)',
        userEmail: 'si.alkapuri@dmcdewas.in',
        role: 'SANITARY_INSPECTOR',
        designationTitle: 'Sanitary Inspector',
        assignedWards: [1],
        assignedZones: [1],
        effectiveFrom: '2024-04-01',
        status: 'ACTIVE',
        assignedBy: AUTHORIZED_PLATFORM_OWNER_EMAIL,
        assignedAt: now,
        reason: 'Sanitary Inspector beat posting for Ward 1 (Alkapuri).',
      },
      {
        assignmentId: 'asgn-init-03',
        municipalityId: DEFAULT_PILOT_MUNICIPALITY_ID,
        userId: 'si-dewas-w2',
        userName: 'Sunil Verma (Sanitary Inspector Ward 2 — Demo)',
        userEmail: 'si.mendki@dmcdewas.in',
        role: 'SANITARY_INSPECTOR',
        designationTitle: 'Sanitary Inspector',
        assignedWards: [2],
        assignedZones: [1],
        effectiveFrom: '2024-04-01',
        status: 'ACTIVE',
        assignedBy: AUTHORIZED_PLATFORM_OWNER_EMAIL,
        assignedAt: now,
        reason: 'Sanitary Inspector beat posting for Ward 2 (Mendki Road).',
      },
      {
        assignmentId: 'asgn-init-04',
        municipalityId: DEFAULT_PILOT_MUNICIPALITY_ID,
        userId: 'officer-zone-2',
        userName: 'V. Choudhary (Zonal Officer Zone 2 — Demo)',
        userEmail: 'officer.zone2@dmcdewas.in',
        role: 'WARD_OFFICER',
        designationTitle: 'Zonal Officer (Zone 2)',
        assignedWards: [7, 8, 9, 10, 11, 12],
        assignedZones: [2],
        effectiveFrom: '2024-04-01',
        status: 'ACTIVE',
        assignedBy: AUTHORIZED_PLATFORM_OWNER_EMAIL,
        assignedAt: now,
        reason: 'Zonal supervisory allocation for Bhopal Road / Shivaji Nagar wards 7-12.',
      },
      {
        assignmentId: 'asgn-init-05',
        municipalityId: DEFAULT_PILOT_MUNICIPALITY_ID,
        userId: 'supervisor-daroga-z1',
        userName: 'M. Solanki (Daroga / Sanitary Supervisor — Demo)',
        userEmail: 'daroga.zone1@dmcdewas.in',
        role: 'FIELD_SUPERVISOR',
        designationTitle: 'Daroga / Sanitary Supervisor',
        assignedWards: [1, 2],
        assignedZones: [1],
        assignedCollectionAreaIds: [
          'ca-dewas-w1-alkapuri-east',
          'ca-dewas-w1-market-strip',
          'ca-dewas-w2-mendki-rd',
        ],
        effectiveFrom: '2024-04-01',
        status: 'ACTIVE',
        assignedBy: AUTHORIZED_PLATFORM_OWNER_EMAIL,
        assignedAt: now,
        reason: 'Field supervision for Zone 1 Wards 1 & 2 sanitation beats.',
      },
    ];

    initialAssignments.forEach((a) => {
      if (!this.users.has(a.userId)) return;
      this.assignments.set(a.assignmentId, a);
      this.syncAssignmentToWards(a);
    });

    // 6. Initial Worker Assignments
    this.workerAssignments.clear();
    const initialWorkerAssignments: WorkerAssignmentRecord[] = [
      {
        workerAssignmentId: 'wa-init-01',
        municipalityId: DEFAULT_PILOT_MUNICIPALITY_ID,
        workerUserId: 'worker-dewas-w1',
        workerName: 'Dinesh Yadav (Safai Mitra Ward 1 — Demo)',
        workerEmail: 'worker.w1@dmcdewas.in',
        wardNumbers: [1],
        collectionAreaIds: ['ca-dewas-w1-alkapuri-east', 'ca-dewas-w1-market-strip'],
        supervisorUserId: 'supervisor-daroga-z1',
        supervisorName: 'M. Solanki (Daroga / Sanitary Supervisor — Demo)',
        responsibilities: [
          'Morning segregated wet/dry door-to-door collection',
          'Log mixed-waste handover points without personal household PII',
          'Report overflowing community bins & market litter',
        ],
        shiftWindow: '06:30 – 13:30',
        effectiveFrom: '2024-04-01',
        status: 'ACTIVE',
        assignedBy: AUTHORIZED_PLATFORM_OWNER_EMAIL,
        assignedAt: now,
        reason: 'Initial Zone 1 / Ward 1 collection area deployment (Demo).',
      },
      {
        workerAssignmentId: 'wa-init-02',
        municipalityId: DEFAULT_PILOT_MUNICIPALITY_ID,
        workerUserId: 'worker-dewas-w2',
        workerName: 'Kavita Bai (Safai Mitra Wards 2 & 7 — Demo)',
        workerEmail: 'worker.w2@dmcdewas.in',
        wardNumbers: [2, 7],
        collectionAreaIds: ['ca-dewas-w2-mendki-rd', 'ca-dewas-w7-shivaji-nagar'],
        supervisorUserId: 'supervisor-daroga-z1',
        supervisorName: 'M. Solanki (Daroga / Sanitary Supervisor — Demo)',
        responsibilities: [
          'Multi-ward collection beat support across Wards 2 & 7',
          'Document recurring open dumping & segregation gaps',
        ],
        shiftWindow: '07:00 – 14:00',
        effectiveFrom: '2024-04-01',
        status: 'ACTIVE',
        assignedBy: AUTHORIZED_PLATFORM_OWNER_EMAIL,
        assignedAt: now,
        reason: 'Multi-ward sanitation beat allocation (Demo).',
      },
    ];

    initialWorkerAssignments.forEach((wa) => {
      this.workerAssignments.set(wa.workerAssignmentId, wa);
      wa.wardNumbers.forEach((wNum) => {
        const ward = this.wards.get(wNum);
        if (ward) {
          ward.assignedWorkerIds = Array.from(new Set([...(ward.assignedWorkerIds || []), wa.workerUserId]));
        }
      });
    });

    // 7. Initial Audit Log
    this.auditLogs = [
      {
        id: 'audit-log-01',
        municipalityId: DEFAULT_PILOT_MUNICIPALITY_ID,
        timestamp: now,
        actorEmail: AUTHORIZED_PLATFORM_OWNER_EMAIL,
        actorRole: 'PLATFORM_OWNER',
        actionType: 'MUNICIPALITY_PROFILE_UPDATED',
        targetType: 'MUNICIPALITY',
        targetId: DEFAULT_PILOT_MUNICIPALITY_ID,
        reason: 'Pilot establishment and initial ward roster ingestion for Dewas Municipal Corporation.',
        notes: 'Loaded 45 wards across 8 administrative zones with baseline demographics and flexible staffing model.',
      },
    ];

    this.persist();
  }

  private syncAssignmentToWards(a: WardAssignmentRecord): void {
    const targetMuniId = a.municipalityId || DEFAULT_PILOT_MUNICIPALITY_ID;
    const isInspector = a.role === 'SANITARY_INSPECTOR' || a.role === 'FIELD_INSPECTOR';
    const isWorker = a.role === 'SANITATION_WORKER';
    const isOfficerLike =
      a.role === 'WARD_OFFICER' ||
      a.role === 'WARD_RESPONSIBLE_OFFICIAL' ||
      a.role === 'ZONAL_SUPERVISOR' ||
      a.role === 'FIELD_SUPERVISOR';

    a.assignedWards.forEach((wNum) => {
      const ward = this.findWardMutable(wNum, targetMuniId);
      if (!ward) return;
      if (isWorker) {
        ward.assignedWorkerIds = Array.from(new Set([...(ward.assignedWorkerIds || []), a.userId]));
      } else {
        ward.assignedOfficialIds = Array.from(new Set([...(ward.assignedOfficialIds || []), a.userId]));
        if (isOfficerLike && !ward.assignedOfficerIds.includes(a.userId)) {
          ward.assignedOfficerIds.push(a.userId);
        } else if (isInspector && !ward.assignedSanitaryInspectorIds.includes(a.userId)) {
          ward.assignedSanitaryInspectorIds.push(a.userId);
        }
      }
    });
  }

  private findWardMutable(wardNumber: number, municipalityId = DEFAULT_PILOT_MUNICIPALITY_ID): WardMasterRecord | undefined {
    if (municipalityId === DEFAULT_PILOT_MUNICIPALITY_ID) {
      return this.wards.get(wardNumber);
    }
    const list = this.additionalMunicipalityWards.get(municipalityId) || [];
    return list.find((w) => w.wardNumber === wardNumber);
  }

  private persist(): void {
    const adapter = getMunicipalPersistenceAdapter();
    if (adapter) {
      try {
        const allWards: WardMasterRecord[] = [
          ...Array.from(this.wards.values()),
          ...Array.from(this.additionalMunicipalityWards.values()).flat(),
        ];
        const payload: PersistedAdministrationState = {
          profile: this.profile,
          municipalities: Array.from(this.municipalities.values()),
          zones: Array.from(this.zones.values()),
          collectionAreas: Array.from(this.collectionAreas.values()),
          designations: Array.from(this.designations.values()),
          wards: allWards,
          users: Array.from(this.users.values()),
          assignments: Array.from(this.assignments.values()),
          workerAssignments: Array.from(this.workerAssignments.values()),
          auditLogs: this.auditLogs,
        };
        adapter.write('administration', payload);
      } catch (e) {
        console.error('Failed to persist municipal administration state:', e);
      }
    }
  }

  // ==========================================================================
  // ROLE, PERMISSION & MULTI-MUNICIPALITY ACCESS ENFORCEMENT
  // ==========================================================================

  public getUserRoleByEmail(email?: string | null): MunicipalRole {
    if (!email) return 'CITIZEN';
    const normalized = email.toLowerCase().trim();
    if (isPlatformOwnerEmail(normalized)) {
      return 'PLATFORM_OWNER';
    }
    const foundUser = Array.from(this.users.values()).find(
      (u) => u.email.toLowerCase().trim() === normalized
    );
    return foundUser ? foundUser.role : 'CITIZEN';
  }

  public getUserByEmail(email?: string | null): MunicipalUserProfile | null {
    if (!email) return null;
    const normalized = email.toLowerCase().trim();
    return (
      Array.from(this.users.values()).find((u) => u.email.toLowerCase().trim() === normalized) ||
      null
    );
  }

  public getUserById(userId: string): MunicipalUserProfile | null {
    this.initialize();
    const found = this.users.get(userId);
    return found ? { ...found } : null;
  }

  public getEffectivePermissionsForUser(email?: string | null): MunicipalPermissionKey[] {
    const user = this.getUserByEmail(email);
    const primaryRole = this.getUserRoleByEmail(email);
    const permSet = new Set<MunicipalPermissionKey>(Array.from(ROLE_PERMISSIONS[primaryRole] || []));
    if (user?.additionalRoles && Array.isArray(user.additionalRoles)) {
      user.additionalRoles.forEach((extraRole) => {
        (ROLE_PERMISSIONS[extraRole] || new Set()).forEach((p) => permSet.add(p));
      });
    }
    return Array.from(permSet);
  }

  public verifyPermission(actorEmail: string, requiredPermission: MunicipalPermissionKey): boolean {
    const perms = this.getEffectivePermissionsForUser(actorEmail);
    return perms.includes(requiredPermission);
  }

  public canUserAccessMunicipality(actorEmail: string, municipalityId: string): boolean {
    const role = this.getUserRoleByEmail(actorEmail);
    if (isPlatformWideRole(role)) return true;
    const user = this.getUserByEmail(actorEmail);
    if (!user || user.role === 'CITIZEN') return false;
    return user.municipalityId === municipalityId;
  }

  public canUserAccessWardNumber(
    actorEmail: string,
    wardNumber: number,
    municipalityId: string = DEFAULT_PILOT_MUNICIPALITY_ID
  ): boolean {
    const user = this.getUserByEmail(actorEmail);
    if (!user) {
      const role = this.getUserRoleByEmail(actorEmail);
      return isPlatformWideRole(role);
    }
    return canAccessWard(user, wardNumber, municipalityId);
  }

  // ==========================================================================
  // MULTI-MUNICIPALITY MANAGEMENT
  // ==========================================================================

  public getMunicipalities(actorEmail?: string): MunicipalityProfile[] {
    this.initialize();
    const all = Array.from(this.municipalities.values());
    if (!actorEmail) return all.map((m) => ({ ...m }));
    const role = this.getUserRoleByEmail(actorEmail);
    if (isPlatformWideRole(role)) return all.map((m) => ({ ...m }));
    const user = this.getUserByEmail(actorEmail);
    if (!user) return [];
    return all.filter((m) => m.municipalityId === user.municipalityId).map((m) => ({ ...m }));
  }

  public getMunicipalityById(municipalityId: string): MunicipalityProfile | null {
    this.initialize();
    const found = this.municipalities.get(municipalityId);
    return found ? { ...found } : null;
  }

  public createMunicipality(
    input: CreateMunicipalityInput,
    actorEmail: string,
    reason: string
  ): MunicipalityProfile {
    this.initialize();
    if (!this.verifyPermission(actorEmail, 'MULTI_MUNICIPALITY_MANAGE')) {
      throw new Error(`Unauthorized: ${actorEmail} lacks MULTI_MUNICIPALITY_MANAGE permission.`);
    }
    const cleanId = input.municipalityId.trim().toLowerCase().replace(/[^a-z0-9-]/g, '-');
    if (!cleanId || !input.municipalityName?.trim() || !input.state?.trim() || !input.district?.trim()) {
      throw new Error('municipalityId, municipalityName, state, and district are required.');
    }
    if (this.municipalities.has(cleanId)) {
      throw new Error(`Municipality '${cleanId}' already exists.`);
    }
    if (!reason || !reason.trim()) {
      throw new Error('A reason is required when onboarding a new municipality.');
    }

    const now = new Date().toISOString();
    const actorRole = this.getUserRoleByEmail(actorEmail);
    const wardCount = Math.max(1, Math.min(200, input.registeredWardCount || 10));
    const zoneCount = Math.max(1, Math.min(30, input.administrativeZonesCount || 2));

    const created: MunicipalityProfile = {
      municipalityId: cleanId,
      municipalityName: input.municipalityName.trim(),
      state: input.state.trim(),
      district: input.district.trim(),
      localBodyType: input.localBodyType?.trim() || 'Municipal Corporation / ULB',
      officialWebsites: [],
      administrativeStatus: 'PROVISIONAL',
      registeredWardCount: wardCount,
      administrativeZonesCount: zoneCount,
      areaSqKm: input.areaSqKm || 0,
      baselinePopulation: input.baselinePopulation || 0,
      baselineHouseholds: input.baselineHouseholds || 0,
      headquartersAddress: input.headquartersAddress?.trim() || `${input.municipalityName.trim()}, ${input.state.trim()}`,
      profileUpdateHistory: [
        {
          id: `prof-audit-${Date.now()}`,
          timestamp: now,
          actorEmail,
          actorRole,
          changeSummary: `Onboarded municipality '${input.municipalityName.trim()}' (${wardCount} provisional wards, ${zoneCount} zones).`,
          reason: reason.trim(),
        },
      ],
    };

    this.municipalities.set(cleanId, created);
    this.seedDefaultDesignations(cleanId, now);

    // Provision provisional wards and zones cleanly without hardcoding Dewas
    const newWards: WardMasterRecord[] = [];
    const wardsPerZone = Math.ceil(wardCount / zoneCount);
    for (let w = 1; w <= wardCount; w++) {
      const zNum = Math.min(zoneCount, Math.ceil(w / wardsPerZone));
      newWards.push({
        wardNumber: w,
        officialWardName: `Ward ${w} (Provisional)`,
        administrativeIdentifier: null,
        municipalityId: cleanId,
        zoneNumber: zNum,
        wardStatus: 'ACTIVE',
        sourceDatasetId: 'unverified-onboarding-seed',
        sourceReference: 'Initial Municipality Onboarding Roster (Provisional)',
        verificationStatus: 'PROVISIONAL',
        lastUpdatedDate: now,
        assignedOfficerIds: [],
        assignedSanitaryInspectorIds: [],
        assignedOfficialIds: [],
        assignedWorkerIds: [],
        notes: 'Provisional ward created during municipality onboarding.',
      });
    }
    this.additionalMunicipalityWards.set(cleanId, newWards);

    for (let z = 1; z <= zoneCount; z++) {
      const zWards = newWards.filter((w) => w.zoneNumber === z).map((w) => w.wardNumber);
      const zoneId = `zone-${cleanId}-${z}`;
      this.zones.set(zoneId, {
        zoneId,
        municipalityId: cleanId,
        zoneNumber: z,
        zoneName: `Zone ${z}`,
        wardNumbers: zWards,
        supervisorUserIds: [],
        status: 'ACTIVE',
        createdAt: now,
        updatedAt: now,
      });
    }

    this.auditLogs.unshift({
      id: `audit-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      municipalityId: cleanId,
      timestamp: now,
      actorEmail,
      actorRole,
      actionType: 'MUNICIPALITY_CREATED',
      targetType: 'MUNICIPALITY',
      targetId: cleanId,
      newValues: { municipalityName: created.municipalityName, wardCount, zoneCount },
      reason: reason.trim(),
    });

    this.persist();
    return { ...created };
  }

  public getMunicipalityProfile(municipalityId: string = DEFAULT_PILOT_MUNICIPALITY_ID): MunicipalityProfile {
    this.initialize();
    const found = this.municipalities.get(municipalityId) || this.profile;
    return { ...found };
  }

  public updateMunicipalityProfile(
    updates: Partial<Omit<MunicipalityProfile, 'municipalityId' | 'profileUpdateHistory'>>,
    actorEmail: string,
    reason: string,
    municipalityId: string = DEFAULT_PILOT_MUNICIPALITY_ID
  ): MunicipalityProfile {
    this.initialize();
    if (!this.verifyPermission(actorEmail, 'MUNICIPALITY_PROFILE_MANAGE')) {
      throw new Error(`Unauthorized: ${actorEmail} lacks permission to manage municipality profile.`);
    }
    if (!this.canUserAccessMunicipality(actorEmail, municipalityId)) {
      throw new Error(`Forbidden: ${actorEmail} cannot modify municipality '${municipalityId}'.`);
    }
    if (!reason || !reason.trim()) {
      throw new Error('A valid reason is required for updating municipal profile information.');
    }

    const target = this.municipalities.get(municipalityId) || this.profile;
    const now = new Date().toISOString();
    const actorRole = this.getUserRoleByEmail(actorEmail);

    const auditEntry: MunicipalityProfileAudit = {
      id: `prof-audit-${Date.now()}`,
      timestamp: now,
      actorEmail,
      actorRole,
      changeSummary: `Updated fields: ${Object.keys(updates).join(', ')}`,
      reason: reason.trim(),
      previousValues: { ...target },
      newValues: updates,
    };

    const updated: MunicipalityProfile = {
      ...target,
      ...updates,
      profileUpdateHistory: [auditEntry, ...(target.profileUpdateHistory || [])],
    };

    this.municipalities.set(updated.municipalityId, updated);
    if (updated.municipalityId === DEFAULT_PILOT_MUNICIPALITY_ID) {
      this.profile = updated;
    }

    this.auditLogs.unshift({
      id: `audit-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      municipalityId: updated.municipalityId,
      timestamp: now,
      actorEmail,
      actorRole,
      actionType: 'MUNICIPALITY_PROFILE_UPDATED',
      targetType: 'MUNICIPALITY',
      targetId: updated.municipalityId,
      reason: reason.trim(),
      previousValues: { ...target },
      newValues: updates,
    });

    this.persist();
    return { ...updated };
  }

  // ==========================================================================
  // ZONES, COLLECTION AREAS & CONFIGURABLE DESIGNATIONS
  // ==========================================================================

  public getZones(municipalityId: string = DEFAULT_PILOT_MUNICIPALITY_ID): MunicipalZone[] {
    this.initialize();
    return Array.from(this.zones.values())
      .filter((z) => z.municipalityId === municipalityId)
      .sort((a, b) => a.zoneNumber - b.zoneNumber)
      .map((z) => ({ ...z }));
  }

  public createZone(
    input: { municipalityId?: string; zoneNumber: number; zoneName: string; wardNumbers: number[]; supervisorUserIds?: string[] },
    actorEmail: string,
    reason: string
  ): MunicipalZone {
    this.initialize();
    const municipalityId = input.municipalityId || DEFAULT_PILOT_MUNICIPALITY_ID;
    if (!this.verifyPermission(actorEmail, 'WARD_MASTER_MANAGE')) {
      throw new Error(`Unauthorized: ${actorEmail} lacks WARD_MASTER_MANAGE permission.`);
    }
    if (!this.canUserAccessMunicipality(actorEmail, municipalityId)) {
      throw new Error(`Forbidden: Cross-municipality zone creation denied.`);
    }
    if (!input.zoneName?.trim() || !Number.isFinite(input.zoneNumber) || input.zoneNumber < 1) {
      throw new Error('Valid zoneNumber and zoneName are required.');
    }

    const now = new Date().toISOString();
    const zoneId = `zone-${municipalityId}-${input.zoneNumber}`;
    const zone: MunicipalZone = {
      zoneId,
      municipalityId,
      zoneNumber: input.zoneNumber,
      zoneName: input.zoneName.trim(),
      wardNumbers: Array.from(new Set(input.wardNumbers || [])).sort((a, b) => a - b),
      supervisorUserIds: Array.from(new Set(input.supervisorUserIds || [])),
      status: 'ACTIVE',
      createdAt: now,
      updatedAt: now,
    };

    this.zones.set(zoneId, zone);
    this.auditLogs.unshift({
      id: `audit-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      municipalityId,
      timestamp: now,
      actorEmail,
      actorRole: this.getUserRoleByEmail(actorEmail),
      actionType: 'ZONE_CREATED',
      targetType: 'ZONE',
      targetId: zoneId,
      newValues: { ...zone },
      reason: reason?.trim() || 'Zone configured.',
    });

    this.persist();
    return { ...zone };
  }

  public getCollectionAreas(
    municipalityId: string = DEFAULT_PILOT_MUNICIPALITY_ID,
    wardNumber?: number
  ): CollectionArea[] {
    this.initialize();
    return Array.from(this.collectionAreas.values())
      .filter(
        (c) =>
          c.municipalityId === municipalityId &&
          (wardNumber === undefined || c.wardNumber === wardNumber)
      )
      .sort((a, b) => a.wardNumber - b.wardNumber || a.areaName.localeCompare(b.areaName))
      .map((c) => ({ ...c }));
  }

  public createCollectionArea(
    input: {
      municipalityId?: string;
      wardNumber: number;
      areaName: string;
      routeCode: string;
      areaType: CollectionArea['areaType'];
      estimatedCollectionPoints?: number;
      supervisorUserId?: string;
    },
    actorEmail: string,
    reason: string
  ): CollectionArea {
    this.initialize();
    const municipalityId = input.municipalityId || DEFAULT_PILOT_MUNICIPALITY_ID;
    if (!this.verifyPermission(actorEmail, 'WARD_OFFICER_ASSIGN') && !this.verifyPermission(actorEmail, 'WARD_MASTER_MANAGE')) {
      throw new Error(`Unauthorized: ${actorEmail} lacks permission to configure collection areas.`);
    }
    if (!this.canUserAccessMunicipality(actorEmail, municipalityId)) {
      throw new Error(`Forbidden: Cross-municipality access denied.`);
    }
    const ward = this.findWardMutable(input.wardNumber, municipalityId);
    if (!ward) {
      throw new Error(`Ward ${input.wardNumber} not found in municipality '${municipalityId}'.`);
    }

    const now = new Date().toISOString();
    const collectionAreaId = `ca-${municipalityId}-w${input.wardNumber}-${Date.now().toString(36)}`;
    const area: CollectionArea = {
      collectionAreaId,
      municipalityId,
      wardNumber: input.wardNumber,
      zoneNumber: ward.zoneNumber,
      areaName: input.areaName.trim(),
      routeCode: input.routeCode.trim(),
      areaType: input.areaType || 'RESIDENTIAL',
      estimatedCollectionPoints: input.estimatedCollectionPoints,
      assignedWorkerIds: [],
      supervisorUserId: input.supervisorUserId,
      status: 'ACTIVE',
      createdAt: now,
    };

    this.collectionAreas.set(collectionAreaId, area);
    this.auditLogs.unshift({
      id: `audit-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      municipalityId,
      timestamp: now,
      actorEmail,
      actorRole: this.getUserRoleByEmail(actorEmail),
      actionType: 'COLLECTION_AREA_CREATED',
      targetType: 'COLLECTION_AREA',
      targetId: collectionAreaId,
      newValues: { ...area },
      reason: reason?.trim() || 'Collection area added.',
    });

    this.persist();
    return { ...area };
  }

  public getDesignations(municipalityId: string = DEFAULT_PILOT_MUNICIPALITY_ID): MunicipalDesignation[] {
    this.initialize();
    return Array.from(this.designations.values())
      .filter((d) => d.municipalityId === municipalityId)
      .sort((a, b) => b.escalationTier - a.escalationTier || a.title.localeCompare(b.title))
      .map((d) => ({ ...d }));
  }

  public createDesignation(
    input: {
      municipalityId?: string;
      title: string;
      functionalRole: MunicipalRole;
      additionalFunctionalRoles?: MunicipalRole[];
      escalationTier: number;
      description: string;
    },
    actorEmail: string,
    reason: string
  ): MunicipalDesignation {
    this.initialize();
    const municipalityId = input.municipalityId || DEFAULT_PILOT_MUNICIPALITY_ID;
    if (!this.verifyPermission(actorEmail, 'DESIGNATION_MANAGE')) {
      throw new Error(`Unauthorized: ${actorEmail} lacks DESIGNATION_MANAGE permission.`);
    }
    if (!this.canUserAccessMunicipality(actorEmail, municipalityId)) {
      throw new Error(`Forbidden: Cross-municipality designation creation denied.`);
    }
    if (!input.title?.trim()) {
      throw new Error('Designation title is required.');
    }

    const now = new Date().toISOString();
    const designationId = `desig-${municipalityId}-${Date.now().toString(36)}`;
    const created: MunicipalDesignation = {
      designationId,
      municipalityId,
      title: input.title.trim(),
      functionalRole: input.functionalRole,
      additionalFunctionalRoles: input.additionalFunctionalRoles,
      escalationTier: Math.max(0, Math.min(4, input.escalationTier)),
      description: input.description?.trim() || `Custom municipal designation mapped to ${input.functionalRole}.`,
      isDefault: false,
      createdAt: now,
    };

    this.designations.set(designationId, created);
    this.auditLogs.unshift({
      id: `audit-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      municipalityId,
      timestamp: now,
      actorEmail,
      actorRole: this.getUserRoleByEmail(actorEmail),
      actionType: 'DESIGNATION_CREATED',
      targetType: 'DESIGNATION',
      targetId: designationId,
      newValues: { ...created },
      reason: reason?.trim() || 'Custom municipal designation created.',
    });

    this.persist();
    return { ...created };
  }

  // ==========================================================================
  // AUTOMATIC WARD REPORTING & ESCALATION PATHWAY RESOLUTION
  // (Never assumes every ward has a dedicated Ward Officer)
  // ==========================================================================

  public resolveWardEscalationPath(
    wardNumber: number,
    municipalityId: string = DEFAULT_PILOT_MUNICIPALITY_ID
  ): WardEscalationPathway {
    this.initialize();
    const ward = this.findWardMutable(wardNumber, municipalityId);
    const wardName = ward?.officialWardName || `Ward ${wardNumber}`;
    const zoneNumber = ward?.zoneNumber || 1;

    const muniStaff = Array.from(this.users.values()).filter(
      (u) => u.municipalityId === municipalityId && u.status === 'ACTIVE' && u.role !== 'CITIZEN'
    );

    const toContact = (u: MunicipalUserProfile, tier: number): EscalationContact => ({
      userId: u.userId,
      displayName: u.displayName,
      email: u.email,
      designationTitle: u.designationTitle || u.role,
      functionalRole: u.role,
      escalationTier: tier,
    });

    // Tier 1: Dedicated ward-level responsible officials (Ward In-charge, Sanitary/Field Inspector, Field Supervisor)
    // Note: Zonal Officers covering a full zone (with additionalRoles including ZONAL_SUPERVISOR or role === ZONAL_SUPERVISOR)
    // are placed in Tier 2 so we accurately distinguish ward-level officials from zonal fallback supervisors!
    const isZonalRole = (u: MunicipalUserProfile) =>
      u.role === 'ZONAL_SUPERVISOR' || Boolean(u.additionalRoles?.includes('ZONAL_SUPERVISOR'));

    const dedicatedWardOfficials = muniStaff.filter(
      (u) =>
        !isZonalRole(u) &&
        !isMunicipalityWideRole(u.role) &&
        u.role !== 'SANITATION_WORKER' &&
        u.assignedWardNumbers.includes(wardNumber)
    );

    // Tier 2: Zonal Supervisor covering this ward's zone or wardNumber
    const zonalSupervisors = muniStaff.filter(
      (u) =>
        isZonalRole(u) &&
        (u.assignedZoneNumbers.includes(zoneNumber) || u.assignedWardNumbers.includes(wardNumber))
    );

    // Tier 3: Sanitation Head (Health / Sanitation Officer)
    const sanitationHeads = muniStaff.filter((u) => u.role === 'SANITATION_HEAD');

    // Tier 4: Municipal Administrator
    const municipalAdmins = muniStaff.filter((u) => u.role === 'MUNICIPAL_ADMIN');

    const chain: EscalationContact[] = [];
    const seen = new Set<string>();
    const pushUnique = (list: MunicipalUserProfile[], tier: number) => {
      list.forEach((u) => {
        if (!seen.has(u.userId)) {
          seen.add(u.userId);
          chain.push(toContact(u, tier));
        }
      });
    };

    pushUnique(dedicatedWardOfficials, 1);
    pushUnique(zonalSupervisors, 2);
    pushUnique(sanitationHeads, 3);
    pushUnique(municipalAdmins, 4);

    if (dedicatedWardOfficials.length > 0) {
      const primary = toContact(dedicatedWardOfficials[0], 1);
      return {
        municipalityId,
        wardNumber,
        wardName,
        zoneNumber,
        hasDedicatedWardOfficial: true,
        primaryResponsible: primary,
        routingMode: 'WARD_OFFICIAL',
        routingExplanation: `Routed directly to ward-level designated official: ${primary.displayName} (${primary.designationTitle}).`,
        escalationChain: chain,
      };
    }

    if (zonalSupervisors.length > 0) {
      const primary = toContact(zonalSupervisors[0], 2);
      return {
        municipalityId,
        wardNumber,
        wardName,
        zoneNumber,
        hasDedicatedWardOfficial: false,
        primaryResponsible: primary,
        routingMode: 'ZONAL_ESCALATION',
        routingExplanation: `No dedicated ward-level official assigned to Ward ${wardNumber}; automatically routed to Zone ${zoneNumber} supervisor: ${primary.displayName} (${primary.designationTitle}).`,
        escalationChain: chain,
      };
    }

    const fallback = sanitationHeads[0]
      ? toContact(sanitationHeads[0], 3)
      : municipalAdmins[0]
      ? toContact(municipalAdmins[0], 4)
      : null;

    return {
      municipalityId,
      wardNumber,
      wardName,
      zoneNumber,
      hasDedicatedWardOfficial: false,
      primaryResponsible: fallback,
      routingMode: 'MUNICIPAL_ESCALATION',
      routingExplanation: fallback
        ? `No ward-level or Zone ${zoneNumber} supervisor assigned; automatically escalated to municipal authority: ${fallback.displayName} (${fallback.designationTitle}).`
        : `No active supervisor configured for Ward ${wardNumber}; queued for Municipal Administration review.`,
      escalationChain: chain,
    };
  }

  // ==========================================================================
  // WARD MASTER MANAGEMENT
  // ==========================================================================

  public getAllWards(municipalityId: string = DEFAULT_PILOT_MUNICIPALITY_ID): WardMasterRecord[] {
    this.initialize();
    if (municipalityId === DEFAULT_PILOT_MUNICIPALITY_ID) {
      return Array.from(this.wards.values()).sort((a, b) => a.wardNumber - b.wardNumber);
    }
    return [...(this.additionalMunicipalityWards.get(municipalityId) || [])].sort(
      (a, b) => a.wardNumber - b.wardNumber
    );
  }

  public getWardByNumber(
    wardNumber: number,
    municipalityId: string = DEFAULT_PILOT_MUNICIPALITY_ID
  ): WardMasterRecord | null {
    this.initialize();
    const found = this.findWardMutable(wardNumber, municipalityId);
    return found ? { ...found } : null;
  }

  public updateWard(
    wardNumber: number,
    updates: Partial<Omit<WardMasterRecord, 'wardNumber' | 'municipalityId'>>,
    actorEmail: string,
    reason: string,
    municipalityId: string = DEFAULT_PILOT_MUNICIPALITY_ID
  ): WardMasterRecord {
    this.initialize();
    if (!this.verifyPermission(actorEmail, 'WARD_MASTER_MANAGE')) {
      throw new Error(`Unauthorized: ${actorEmail} lacks permission to manage ward records.`);
    }
    if (!this.canUserAccessMunicipality(actorEmail, municipalityId)) {
      throw new Error(`Forbidden: Cross-municipality ward modification denied.`);
    }
    if (!reason || !reason.trim()) {
      throw new Error('A reason is mandatory for any administrative ward modification.');
    }

    const existing = this.findWardMutable(wardNumber, municipalityId);
    if (!existing) {
      throw new Error(`Ward ${wardNumber} does not exist in Ward Master.`);
    }

    const now = new Date().toISOString();
    const actorRole = this.getUserRoleByEmail(actorEmail);

    const updated: WardMasterRecord = {
      ...existing,
      ...updates,
      lastUpdatedDate: now,
    };

    if (municipalityId === DEFAULT_PILOT_MUNICIPALITY_ID) {
      this.wards.set(wardNumber, updated);
    } else {
      const list = this.additionalMunicipalityWards.get(municipalityId) || [];
      const idx = list.findIndex((w) => w.wardNumber === wardNumber);
      if (idx >= 0) list[idx] = updated;
      this.additionalMunicipalityWards.set(municipalityId, list);
    }

    this.auditLogs.unshift({
      id: `audit-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      municipalityId,
      timestamp: now,
      actorEmail,
      actorRole,
      actionType: 'WARD_UPDATED',
      targetType: 'WARD',
      targetId: `ward-${wardNumber}`,
      previousValues: { ...existing },
      newValues: { ...updated },
      reason: reason.trim(),
    });

    this.persist();
    return { ...updated };
  }

  public updateWardVerification(
    wardNumber: number,
    verificationStatus: WardVerificationStatus,
    administrativeIdentifier: string | null,
    actorEmail: string,
    reason: string
  ): WardMasterRecord {
    return this.updateWard(
      wardNumber,
      {
        verificationStatus,
        administrativeIdentifier: administrativeIdentifier?.trim() || null,
      },
      actorEmail,
      reason
    );
  }

  public updateWardStatus(
    wardNumber: number,
    wardStatus: WardStatus,
    actorEmail: string,
    reason: string
  ): WardMasterRecord {
    return this.updateWard(wardNumber, { wardStatus }, actorEmail, reason);
  }

  // ==========================================================================
  // FLEXIBLE PERSONNEL REGISTRATION, WARD & WORKER ASSIGNMENTS
  // ==========================================================================

  public getAllStaffUsers(municipalityId?: string): MunicipalUserProfile[] {
    this.initialize();
    const all = Array.from(this.users.values());
    if (!municipalityId) return all.map((u) => ({ ...u }));
    return all
      .filter((u) => u.municipalityId === municipalityId || isPlatformWideRole(u.role))
      .map((u) => ({ ...u }));
  }

  public registerStaffUser(
    input: RegisterStaffInput,
    actorEmail: string,
    reason: string
  ): MunicipalUserProfile {
    this.initialize();
    if (!this.verifyPermission(actorEmail, 'WARD_OFFICER_ASSIGN')) {
      throw new Error(`Unauthorized: ${actorEmail} lacks permission to register municipal personnel.`);
    }
    const municipalityId = input.municipalityId || DEFAULT_PILOT_MUNICIPALITY_ID;
    if (!this.canUserAccessMunicipality(actorEmail, municipalityId)) {
      throw new Error(`Forbidden: Cannot register staff for another municipality.`);
    }
    if (!input.displayName?.trim() || !input.email?.trim()) {
      throw new Error('Staff displayName and email are required.');
    }
    const normalizedEmail = input.email.trim().toLowerCase();
    const duplicate = Array.from(this.users.values()).find(
      (u) => u.email.toLowerCase().trim() === normalizedEmail
    );
    if (duplicate) {
      throw new Error(`A staff profile with email '${normalizedEmail}' already exists.`);
    }

    const now = new Date().toISOString();
    const actorRole = this.getUserRoleByEmail(actorEmail);
    const desig = input.designationId ? this.designations.get(input.designationId) : undefined;
    const userId = `staff-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

    const assignedWards = Array.from(new Set(input.assignedWardNumbers || [])).sort((a, b) => a - b);
    const assignedZones = Array.from(new Set(input.assignedZoneNumbers || [])).sort((a, b) => a - b);

    const newUser: MunicipalUserProfile = {
      userId,
      email: normalizedEmail,
      displayName: input.displayName.trim(),
      phone: input.phone?.trim(),
      role: input.role,
      additionalRoles: input.additionalRoles,
      designationId: desig?.designationId || input.designationId,
      designationTitle: input.designationTitle?.trim() || desig?.title || input.role,
      municipalityId,
      assignedWardNumbers: assignedWards,
      assignedZoneNumbers: assignedZones,
      assignedCollectionAreaIds: input.assignedCollectionAreaIds || [],
      supervisorUserId: input.supervisorUserId,
      responsibilities: input.responsibilities || [],
      status: 'ACTIVE',
      isSimulated: input.isSimulated !== undefined ? input.isSimulated : true,
      createdAt: now,
    };

    this.users.set(userId, newUser);

    if (assignedWards.length > 0 || assignedZones.length > 0) {
      const assignment: WardAssignmentRecord = {
        assignmentId: `asgn-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        municipalityId,
        userId,
        userName: newUser.displayName,
        userEmail: newUser.email,
        role: input.role,
        designationTitle: newUser.designationTitle,
        assignedWards,
        assignedZones,
        assignedCollectionAreaIds: newUser.assignedCollectionAreaIds,
        effectiveFrom: now.split('T')[0],
        status: 'ACTIVE',
        assignedBy: actorEmail,
        assignedAt: now,
        reason: reason?.trim() || 'Initial staff registration and ward allocation.',
      };
      this.assignments.set(assignment.assignmentId, assignment);
      this.syncAssignmentToWards(assignment);
    }

    this.auditLogs.unshift({
      id: `audit-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      municipalityId,
      timestamp: now,
      actorEmail,
      actorRole,
      actionType: 'STAFF_REGISTERED',
      targetType: 'USER_ROLE',
      targetId: userId,
      newValues: {
        email: newUser.email,
        role: newUser.role,
        designationTitle: newUser.designationTitle,
        assignedWards,
      },
      reason: reason?.trim() || 'Registered new municipal personnel.',
    });

    this.persist();
    return { ...newUser };
  }

  public getAllAssignments(municipalityId?: string): WardAssignmentRecord[] {
    this.initialize();
    const list = Array.from(this.assignments.values());
    const filtered = municipalityId
      ? list.filter((a) => (a.municipalityId || DEFAULT_PILOT_MUNICIPALITY_ID) === municipalityId)
      : list;
    return filtered.sort((a, b) => new Date(b.assignedAt).getTime() - new Date(a.assignedAt).getTime());
  }

  public assignOfficerToWards(
    userId: string,
    role: AssignableStaffRole,
    assignedWards: number[],
    assignedZones: number[],
    effectiveFrom: string,
    actorEmail: string,
    reason: string,
    options?: {
      designationTitle?: string;
      assignedCollectionAreaIds?: string[];
      replaceExistingActive?: boolean;
    }
  ): WardAssignmentRecord {
    this.initialize();
    if (!this.verifyPermission(actorEmail, 'WARD_OFFICER_ASSIGN')) {
      throw new Error(`Unauthorized: ${actorEmail} lacks permission to assign officers to wards.`);
    }
    if (!reason || !reason.trim()) {
      throw new Error('A reason is mandatory for officer ward assignment.');
    }

    const user = this.users.get(userId);
    if (!user) {
      throw new Error(`Staff user ${userId} not found.`);
    }
    if (!this.canUserAccessMunicipality(actorEmail, user.municipalityId)) {
      throw new Error(`Forbidden: Cross-municipality staff assignment denied.`);
    }

    const now = new Date().toISOString();
    const effectiveDate = effectiveFrom || now.split('T')[0];
    const actorRole = this.getUserRoleByEmail(actorEmail);

    // If reassigning/transferring, preserve prior assignments in history as TRANSFERRED with effectiveTo
    if (options?.replaceExistingActive) {
      Array.from(this.assignments.values())
        .filter((a) => a.userId === userId && a.status === 'ACTIVE')
        .forEach((prev) => {
          const transferred: WardAssignmentRecord = {
            ...prev,
            status: 'TRANSFERRED',
            effectiveTo: effectiveDate,
          };
          this.assignments.set(prev.assignmentId, transferred);
          prev.assignedWards.forEach((wNum) => {
            const ward = this.findWardMutable(wNum, user.municipalityId);
            if (ward) {
              ward.assignedOfficerIds = ward.assignedOfficerIds.filter((id) => id !== userId);
              ward.assignedSanitaryInspectorIds = ward.assignedSanitaryInspectorIds.filter((id) => id !== userId);
              ward.assignedOfficialIds = (ward.assignedOfficialIds || []).filter((id) => id !== userId);
            }
          });
        });
    }

    const assignmentId = `asgn-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

    const assignment: WardAssignmentRecord = {
      assignmentId,
      municipalityId: user.municipalityId,
      userId,
      userName: user.displayName,
      userEmail: user.email,
      role,
      designationTitle: options?.designationTitle || user.designationTitle || role,
      assignedWards: [...assignedWards].sort((a, b) => a - b),
      assignedZones: [...assignedZones].sort((a, b) => a - b),
      assignedCollectionAreaIds: options?.assignedCollectionAreaIds,
      effectiveFrom: effectiveDate,
      status: 'ACTIVE',
      assignedBy: actorEmail,
      assignedAt: now,
      reason: reason.trim(),
    };

    this.assignments.set(assignmentId, assignment);

    const nextWards = options?.replaceExistingActive
      ? [...assignedWards]
      : Array.from(new Set([...user.assignedWardNumbers, ...assignedWards]));
    const nextZones = options?.replaceExistingActive
      ? [...assignedZones]
      : Array.from(new Set([...user.assignedZoneNumbers, ...assignedZones]));

    const updatedUser: MunicipalUserProfile = {
      ...user,
      role,
      designationTitle: options?.designationTitle || user.designationTitle,
      assignedWardNumbers: nextWards.sort((a, b) => a - b),
      assignedZoneNumbers: nextZones.sort((a, b) => a - b),
      assignedCollectionAreaIds: options?.assignedCollectionAreaIds
        ? Array.from(new Set([...(user.assignedCollectionAreaIds || []), ...options.assignedCollectionAreaIds]))
        : user.assignedCollectionAreaIds,
    };
    this.users.set(userId, updatedUser);

    this.syncAssignmentToWards(assignment);

    // If ZONAL_SUPERVISOR, also bind to zone supervisorUserIds
    if (role === 'ZONAL_SUPERVISOR' || updatedUser.additionalRoles?.includes('ZONAL_SUPERVISOR')) {
      assignedZones.forEach((zNum) => {
        const zone = Array.from(this.zones.values()).find(
          (z) => z.municipalityId === user.municipalityId && z.zoneNumber === zNum
        );
        if (zone && !zone.supervisorUserIds.includes(userId)) {
          zone.supervisorUserIds.push(userId);
          zone.updatedAt = now;
        }
      });
    }

    this.auditLogs.unshift({
      id: `audit-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      municipalityId: user.municipalityId,
      timestamp: now,
      actorEmail,
      actorRole,
      actionType: options?.replaceExistingActive ? 'ASSIGNMENT_UPDATED' : 'OFFICER_ASSIGNED',
      targetType: 'ASSIGNMENT',
      targetId: assignmentId,
      newValues: { ...assignment },
      reason: reason.trim(),
      notes: `${options?.replaceExistingActive ? 'Reassigned' : 'Assigned'} ${user.displayName} (${role}) to wards [${assignedWards.join(', ')}].`,
    });

    this.persist();
    return { ...assignment };
  }

  public revokeAssignment(assignmentId: string, actorEmail: string, reason: string): WardAssignmentRecord {
    this.initialize();
    if (!this.verifyPermission(actorEmail, 'WARD_OFFICER_ASSIGN')) {
      throw new Error(`Unauthorized: ${actorEmail} lacks permission to revoke ward assignments.`);
    }
    if (!reason || !reason.trim()) {
      throw new Error('A reason is mandatory for revoking ward assignment.');
    }

    const current = this.assignments.get(assignmentId);
    if (!current) {
      throw new Error(`Assignment ${assignmentId} not found.`);
    }
    const targetMuni = current.municipalityId || DEFAULT_PILOT_MUNICIPALITY_ID;
    if (!this.canUserAccessMunicipality(actorEmail, targetMuni)) {
      throw new Error(`Forbidden: Cross-municipality revocation denied.`);
    }

    const now = new Date().toISOString();
    const actorRole = this.getUserRoleByEmail(actorEmail);

    const revoked: WardAssignmentRecord = {
      ...current,
      status: 'REVOKED',
      effectiveTo: now.split('T')[0],
      revokedAt: now,
      revokedBy: actorEmail,
      reason: `${current.reason} [Revocation Reason: ${reason.trim()}]`,
    };

    this.assignments.set(assignmentId, revoked);

    const user = this.users.get(current.userId);
    if (user) {
      const remainingWards = user.assignedWardNumbers.filter((w) => !current.assignedWards.includes(w));
      const remainingZones = user.assignedZoneNumbers.filter((z) => !current.assignedZones.includes(z));
      this.users.set(user.userId, {
        ...user,
        assignedWardNumbers: remainingWards,
        assignedZoneNumbers: remainingZones,
      });
    }

    current.assignedWards.forEach((wNum) => {
      const ward = this.findWardMutable(wNum, targetMuni);
      if (ward) {
        ward.assignedOfficerIds = ward.assignedOfficerIds.filter((id) => id !== current.userId);
        ward.assignedSanitaryInspectorIds = ward.assignedSanitaryInspectorIds.filter((id) => id !== current.userId);
        ward.assignedOfficialIds = (ward.assignedOfficialIds || []).filter((id) => id !== current.userId);
        ward.assignedWorkerIds = (ward.assignedWorkerIds || []).filter((id) => id !== current.userId);
        ward.lastUpdatedDate = now;
      }
    });

    this.auditLogs.unshift({
      id: `audit-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      municipalityId: targetMuni,
      timestamp: now,
      actorEmail,
      actorRole,
      actionType: 'ASSIGNMENT_REVOKED',
      targetType: 'ASSIGNMENT',
      targetId: assignmentId,
      previousValues: { ...current },
      newValues: { ...revoked },
      reason: reason.trim(),
    });

    this.persist();
    return { ...revoked };
  }

  // ==========================================================================
  // SANITATION WORKER ASSIGNMENTS & CONFIGURABLE RESPONSIBILITIES
  // ==========================================================================

  public getWorkerAssignments(municipalityId?: string, workerUserId?: string): WorkerAssignmentRecord[] {
    this.initialize();
    return Array.from(this.workerAssignments.values())
      .filter((wa) => {
        if (municipalityId && wa.municipalityId !== municipalityId) return false;
        if (workerUserId && wa.workerUserId !== workerUserId) return false;
        return true;
      })
      .sort((a, b) => new Date(b.assignedAt).getTime() - new Date(a.assignedAt).getTime())
      .map((wa) => ({ ...wa }));
  }

  public assignWorkerToCollectionAreas(
    input: {
      workerUserId: string;
      wardNumbers: number[];
      collectionAreaIds: string[];
      supervisorUserId: string;
      responsibilities: string[];
      shiftWindow?: string;
      effectiveFrom?: string;
    },
    actorEmail: string,
    reason: string
  ): WorkerAssignmentRecord {
    this.initialize();
    if (
      !this.verifyPermission(actorEmail, 'WARD_OFFICER_ASSIGN') &&
      !this.verifyPermission(actorEmail, 'CORRECTIVE_ACTION_MANAGE')
    ) {
      throw new Error(`Unauthorized: ${actorEmail} lacks permission to configure sanitation worker assignments.`);
    }

    const worker = this.users.get(input.workerUserId);
    if (!worker) {
      throw new Error(`Sanitation worker '${input.workerUserId}' not found.`);
    }
    if (!this.canUserAccessMunicipality(actorEmail, worker.municipalityId)) {
      throw new Error(`Forbidden: Cross-municipality worker assignment denied.`);
    }

    const supervisor = this.users.get(input.supervisorUserId);
    const now = new Date().toISOString();
    const effectiveFrom = input.effectiveFrom || now.split('T')[0];

    // Preserve prior active worker assignments as TRANSFERRED (never delete history)
    Array.from(this.workerAssignments.values())
      .filter((wa) => wa.workerUserId === worker.userId && wa.status === 'ACTIVE')
      .forEach((prev) => {
        this.workerAssignments.set(prev.workerAssignmentId, {
          ...prev,
          status: 'TRANSFERRED',
          effectiveTo: effectiveFrom,
        });
      });

    const workerAssignmentId = `wa-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const record: WorkerAssignmentRecord = {
      workerAssignmentId,
      municipalityId: worker.municipalityId,
      workerUserId: worker.userId,
      workerName: worker.displayName,
      workerEmail: worker.email,
      wardNumbers: Array.from(new Set(input.wardNumbers)).sort((a, b) => a - b),
      collectionAreaIds: Array.from(new Set(input.collectionAreaIds)),
      supervisorUserId: supervisor?.userId || input.supervisorUserId,
      supervisorName: supervisor?.displayName || 'Assigned Supervisor',
      responsibilities: input.responsibilities.filter((r) => r.trim().length > 0),
      shiftWindow: input.shiftWindow || '06:30 – 13:30',
      effectiveFrom,
      status: 'ACTIVE',
      assignedBy: actorEmail,
      assignedAt: now,
      reason: reason?.trim() || 'Sanitation worker collection beat & responsibility assignment.',
    };

    this.workerAssignments.set(workerAssignmentId, record);

    // Sync worker profile & collection areas
    const updatedWorker: MunicipalUserProfile = {
      ...worker,
      assignedWardNumbers: record.wardNumbers,
      assignedCollectionAreaIds: record.collectionAreaIds,
      supervisorUserId: record.supervisorUserId,
      responsibilities: record.responsibilities,
    };
    this.users.set(worker.userId, updatedWorker);

    record.collectionAreaIds.forEach((caId) => {
      const area = this.collectionAreas.get(caId);
      if (area && !area.assignedWorkerIds.includes(worker.userId)) {
        area.assignedWorkerIds.push(worker.userId);
      }
    });

    record.wardNumbers.forEach((wNum) => {
      const ward = this.findWardMutable(wNum, worker.municipalityId);
      if (ward) {
        ward.assignedWorkerIds = Array.from(new Set([...(ward.assignedWorkerIds || []), worker.userId]));
      }
    });

    this.auditLogs.unshift({
      id: `audit-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      municipalityId: worker.municipalityId,
      timestamp: now,
      actorEmail,
      actorRole: this.getUserRoleByEmail(actorEmail),
      actionType: 'WORKER_ASSIGNED',
      targetType: 'ASSIGNMENT',
      targetId: workerAssignmentId,
      newValues: { ...record },
      reason: record.reason,
    });

    this.persist();
    return { ...record };
  }

  // ==========================================================================
  // ADMINISTRATIVE AUDIT LOG
  // ==========================================================================

  public getAllAuditLogs(municipalityId?: string): MunicipalAdminAuditEntry[] {
    this.initialize();
    const list = municipalityId
      ? this.auditLogs.filter((l) => (l.municipalityId || DEFAULT_PILOT_MUNICIPALITY_ID) === municipalityId)
      : this.auditLogs;
    return [...list].sort(
      (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    );
  }

  public resetToDefaultPilotState(actorEmail: string): void {
    if (!this.verifyPermission(actorEmail, 'MUNICIPAL_PILOT_CREATE_CONFIG')) {
      throw new Error('Unauthorized');
    }
    this.resetToBaselineSeed();
  }
}

export const municipalAdministration = new MunicipalAdministrationService();
