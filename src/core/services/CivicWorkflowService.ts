/**
 * SortWise Civic — Sanitation Worker Operations, Verification Queue,
 * Corrective Action Lifecycle, Ward Monitoring & Municipal Intelligence Reporting Service.
 *
 * Architectural Guarantees:
 * 1. Explicit source provenance on every record (Citizen Report vs Sanitation Worker Observation
 *    vs Field Inspector Observation vs Officially Verified Finding vs Corrective Action).
 * 2. Automatic ward routing & escalation via `municipalAdministration.resolveWardEscalationPath()`
 *    — never assumes every ward has a dedicated Ward Officer.
 * 3. Multi-municipality boundary enforcement (`municipalityId`).
 * 4. Historical records remain readable after staff reassignment.
 * 5. Clear separation between live records and explicitly labeled DEMO DATA.
 */

import {
  CollectionActivityRecord,
  DailyCollectionOutcome,
  WorkerFieldObservation,
  WorkerObservationType,
  ObservationVerificationStatus,
  CorrectiveActionRecord,
  CorrectiveActionStatus,
  WardMonitoringDashboardPayload,
  MunicipalOverviewDashboardPayload,
  PeriodicMunicipalReport,
  MetricDefinitionNote,
  RecurringHotspotEntry,
  WardPerformanceRow,
} from '../types/workspaces';
import { OperationalWasteCategory } from '../types/operations';
import { ALLOWED_EVIDENCE_MIME_TYPES, MAX_EVIDENCE_FILE_BYTES } from '../types/issues';
import {
  isMunicipalityWideRole,
  isPlatformWideRole,
} from '../types/municipal';
import {
  municipalAdministration,
  DEFAULT_PILOT_MUNICIPALITY_ID,
} from './MunicipalAdministrationService';
import { civicIssuesService as civicIssues } from '../../modules/municipal/issues/CivicIssuesService';
import { wardOperations } from '../../modules/municipal/operations/WardOperationsService';
import { getMunicipalPersistenceAdapter } from './MunicipalPersistenceAdapter';

interface PersistedCivicWorkflowState {
  collectionRecords: CollectionActivityRecord[];
  workerObservations: WorkerFieldObservation[];
  correctiveActions: CorrectiveActionRecord[];
}

export interface LogCollectionActivityInput {
  municipalityId?: string;
  wardNumber: number;
  collectionAreaId?: string;
  collectionAreaName?: string;
  outcome: DailyCollectionOutcome;
  wasteCategory: OperationalWasteCategory;
  collectionPointsCovered: number;
  segregatedPointsCount: number;
  nonSegregatedPointsCount: number;
  collectionPointRef?: string;
  remarks: string;
  photoEvidenceDataUrl?: string;
  shiftDate?: string;
  isSimulated?: boolean;
}

export interface SubmitWorkerObservationInput {
  municipalityId?: string;
  wardNumber: number;
  collectionAreaId?: string;
  collectionAreaName?: string;
  locationRef: string;
  observationType: WorkerObservationType;
  wasteCategory: OperationalWasteCategory;
  severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  recurringSpot?: boolean;
  remarks: string;
  photoEvidenceDataUrl?: string;
  photoMimeType?: string;
  isSimulated?: boolean;
}

export interface CreateCorrectiveActionInput {
  municipalityId?: string;
  wardNumber: number;
  collectionAreaName?: string;
  sourceType: CorrectiveActionRecord['sourceType'];
  sourceRecordId: string;
  title: string;
  instructions: string;
  wasteCategory: OperationalWasteCategory;
  priority: 'LOW' | 'MEDIUM' | 'HIGH';
  assignedToUserId: string;
  deadlineDate: string;
  beforeConditionSummary: string;
  isSimulated?: boolean;
}

const STANDARD_METRIC_DEFINITIONS: MetricDefinitionNote[] = [
  {
    metricKey: 'totalCitizenReports',
    label: 'Citizen Reports',
    formula: 'Count of submitted civic waste reports within scoped municipality & wards',
    dataSource: 'Stage 3D Civic Waste Issue Registry (CITIZEN_REPORTED / DEMO)',
    interpretationGuardrail:
      'High reporting volume reflects citizen engagement and reporting access, NOT automatically poor waste segregation performance.',
  },
  {
    metricKey: 'verifiedIssues',
    label: 'Verified Findings',
    formula: 'Count of citizen reports acknowledged/verified + worker observations marked VERIFIED by authorised supervisors',
    dataSource: 'Verification Queue & Field Supervision Decisions',
    interpretationGuardrail:
      'Only supervisor-reviewed records qualify as verified findings. AI classifications and raw citizen reports remain unverified until reviewed.',
  },
  {
    metricKey: 'segregatedCollectionRatePct',
    label: 'Observed Segregated Collection Rate',
    formula: '(Sum of segregated collection points / Sum of total collection points logged) × 100',
    dataSource: 'Sanitation Worker Daily Collection Records (SANITATION_WORKER_OBSERVATION)',
    interpretationGuardrail:
      'Reflects logged sanitation beat observations only; displays N/A when no collection points are recorded for a ward.',
  },
  {
    metricKey: 'correctiveActionCompletionRatePct',
    label: 'Corrective Action Closure Rate',
    formula: '(Completed + Verified Closed corrective actions / Total corrective actions assigned) × 100',
    dataSource: 'Corrective Action Register (CORRECTIVE_ACTION_RECORD)',
    interpretationGuardrail:
      'Measures municipal responsiveness to verified operational gaps independently of raw complaint volume.',
  },
];

function validateOptionalPhoto(dataUrl?: string, mimeType?: string): void {
  if (!dataUrl) return;
  if (!dataUrl.startsWith('data:image/')) {
    throw new Error('Uploaded photo evidence must be a valid image data URL (JPEG, PNG, or WebP).');
  }
  const detectedMime = mimeType || dataUrl.slice(5, dataUrl.indexOf(';'));
  if (!ALLOWED_EVIDENCE_MIME_TYPES.has(detectedMime)) {
    throw new Error(`Unsupported photo format '${detectedMime}'. Allowed: JPEG, PNG, WebP.`);
  }
  const estimatedBytes = Math.ceil((dataUrl.length * 3) / 4);
  if (estimatedBytes > MAX_EVIDENCE_FILE_BYTES) {
    throw new Error('Uploaded photo exceeds the 2 MB safety limit.');
  }
}

export class CivicWorkflowService {
  private collectionRecords: Map<string, CollectionActivityRecord> = new Map();
  private workerObservations: Map<string, WorkerFieldObservation> = new Map();
  private correctiveActions: Map<string, CorrectiveActionRecord> = new Map();
  private initialized = false;

  constructor() {
    this.initialize();
  }

  public initialize(): void {
    if (this.initialized) return;

    const adapter = getMunicipalPersistenceAdapter();
    if (adapter) {
      try {
        const parsed = adapter.read<PersistedCivicWorkflowState>('civicWorkflows');
        if (parsed && typeof parsed === 'object') {
          this.collectionRecords.clear();
          (parsed.collectionRecords || []).forEach((r) => this.collectionRecords.set(r.recordId, r));
          this.workerObservations.clear();
          (parsed.workerObservations || []).forEach((o) => this.workerObservations.set(o.observationId, o));
          this.correctiveActions.clear();
          (parsed.correctiveActions || []).forEach((a) => this.correctiveActions.set(a.actionId, a));
          if (this.collectionRecords.size > 0 || this.workerObservations.size > 0 || this.correctiveActions.size > 0) {
            this.initialized = true;
            return;
          }
        }
      } catch (e) {
        console.warn('Failed to load civic workflows from persistence adapter, seeding demo baseline:', e);
      }
    }

    this.resetToDemoSeed();
    this.initialized = true;
  }

  public reloadFromPersistence(): void {
    this.initialized = false;
    this.initialize();
  }

  private persist(): void {
    const adapter = getMunicipalPersistenceAdapter();
    if (!adapter) return;
    try {
      const payload: PersistedCivicWorkflowState = {
        collectionRecords: Array.from(this.collectionRecords.values()),
        workerObservations: Array.from(this.workerObservations.values()),
        correctiveActions: Array.from(this.correctiveActions.values()),
      };
      adapter.write('civicWorkflows', payload);
    } catch (e) {
      console.error('Failed to persist civic workflows:', e);
    }
  }

  public resetToDemoSeed(): void {
    this.collectionRecords.clear();
    this.workerObservations.clear();
    this.correctiveActions.clear();

    const day1 = '2026-11-24T08:15:00.000Z';
    const day2 = '2026-11-25T08:40:00.000Z';
    const day3 = '2026-11-26T09:05:00.000Z';

    const seedCollections: CollectionActivityRecord[] = [
      {
        recordId: 'col-demo-001',
        municipalityId: DEFAULT_PILOT_MUNICIPALITY_ID,
        wardNumber: 1,
        wardName: 'Alkapuri',
        zoneNumber: 1,
        collectionAreaId: 'ca-dewas-w1-alkapuri-east',
        collectionAreaName: 'Alkapuri East Residential Beat (Demo)',
        workerUserId: 'worker-dewas-w1',
        workerName: 'Dinesh Yadav (Safai Mitra Ward 1 — Demo)',
        workerEmail: 'worker.w1@dmcdewas.in',
        recordedAt: day1,
        shiftDate: '2026-11-24',
        outcome: 'SEGREGATED_COLLECTED',
        wasteCategory: 'wet',
        collectionPointsCovered: 140,
        segregatedPointsCount: 118,
        nonSegregatedPointsCount: 22,
        collectionPointRef: 'Beat-R1 / Lanes 1–6',
        remarks: 'DEMO DATA: Morning segregated wet/dry collection completed; 22 points handed over mixed kitchen/plastic bags.',
        provenanceSource: 'SANITATION_WORKER_OBSERVATION',
        dataClassification: 'SIMULATED',
        isSimulated: true,
      },
      {
        recordId: 'col-demo-002',
        municipalityId: DEFAULT_PILOT_MUNICIPALITY_ID,
        wardNumber: 1,
        wardName: 'Alkapuri',
        zoneNumber: 1,
        collectionAreaId: 'ca-dewas-w1-market-strip',
        collectionAreaName: 'Alkapuri Main Market Lane (Demo)',
        workerUserId: 'worker-dewas-w1',
        workerName: 'Dinesh Yadav (Safai Mitra Ward 1 — Demo)',
        workerEmail: 'worker.w1@dmcdewas.in',
        recordedAt: day2,
        shiftDate: '2026-11-25',
        outcome: 'MIXED_WASTE_COLLECTED',
        wasteCategory: 'mixed',
        collectionPointsCovered: 58,
        segregatedPointsCount: 24,
        nonSegregatedPointsCount: 34,
        collectionPointRef: 'Market Cluster B / Vegetable Stalls',
        remarks: 'DEMO DATA: Repeated commingling of vegetable trimmings with single-use packaging near evening mandi stalls.',
        provenanceSource: 'SANITATION_WORKER_OBSERVATION',
        dataClassification: 'SIMULATED',
        isSimulated: true,
      },
      {
        recordId: 'col-demo-003',
        municipalityId: DEFAULT_PILOT_MUNICIPALITY_ID,
        wardNumber: 2,
        wardName: 'Mendki Road',
        zoneNumber: 1,
        collectionAreaId: 'ca-dewas-w2-mendki-rd',
        collectionAreaName: 'Mendki Road & Crossing Beat (Demo)',
        workerUserId: 'worker-dewas-w2',
        workerName: 'Kavita Bai (Safai Mitra Wards 2 & 7 — Demo)',
        workerEmail: 'worker.w2@dmcdewas.in',
        recordedAt: day3,
        shiftDate: '2026-11-26',
        outcome: 'SEGREGATED_COLLECTED',
        wasteCategory: 'dry',
        collectionPointsCovered: 165,
        segregatedPointsCount: 132,
        nonSegregatedPointsCount: 33,
        collectionPointRef: 'Mendki Sector 2 Residential Loop',
        remarks: 'DEMO DATA: Improved dry-recyclable separation following Daroga awareness round.',
        provenanceSource: 'SANITATION_WORKER_OBSERVATION',
        dataClassification: 'SIMULATED',
        isSimulated: true,
      },
    ];
    seedCollections.forEach((c) => this.collectionRecords.set(c.recordId, c));

    const seedObservations: WorkerFieldObservation[] = [
      {
        observationId: 'obs-demo-001',
        municipalityId: DEFAULT_PILOT_MUNICIPALITY_ID,
        wardNumber: 1,
        wardName: 'Alkapuri',
        zoneNumber: 1,
        collectionAreaId: 'ca-dewas-w1-market-strip',
        collectionAreaName: 'Alkapuri Main Market Lane (Demo)',
        locationRef: 'Market Lane Corner Twin-Bin Point #2 (Non-PII)',
        observationType: 'RECURRING_SEGREGATION_PROBLEM',
        wasteCategory: 'mixed',
        severity: 'HIGH',
        recurringSpot: true,
        remarks: 'DEMO DATA: 3rd consecutive morning with wet produce scraps dumped inside blue dry-waste bin at market corner.',
        submittedByUserId: 'worker-dewas-w1',
        submittedByName: 'Dinesh Yadav (Safai Mitra Ward 1 — Demo)',
        submittedByEmail: 'worker.w1@dmcdewas.in',
        submittedByRole: 'SANITATION_WORKER',
        submittedAt: day2,
        routedToUserId: 'si-dewas-w1',
        routedToName: 'Rajesh Sharma (Sanitary Inspector Ward 1 — Demo)',
        routedToDesignation: 'Sanitary Inspector',
        routingMode: 'WARD_OFFICIAL',
        verificationStatus: 'CORRECTIVE_ACTION_ASSIGNED',
        verification: {
          verifiedAt: '2026-11-25T11:30:00.000Z',
          verifiedByEmail: 'si.alkapuri@dmcdewas.in',
          verifiedByName: 'Rajesh Sharma (Sanitary Inspector Ward 1 — Demo)',
          verifiedByRole: 'SANITARY_INSPECTOR',
          decision: 'VERIFIED',
          reason: 'Confirmed recurring mixed disposal during morning inspection round.',
        },
        linkedCorrectiveActionId: 'act-demo-001',
        provenanceSource: 'SANITATION_WORKER_OBSERVATION',
        dataClassification: 'SIMULATED',
        isSimulated: true,
        lastUpdatedAt: '2026-11-25T11:35:00.000Z',
      },
      {
        observationId: 'obs-demo-002',
        municipalityId: DEFAULT_PILOT_MUNICIPALITY_ID,
        wardNumber: 2,
        wardName: 'Mendki Road',
        zoneNumber: 1,
        collectionAreaId: 'ca-dewas-w2-mendki-rd',
        collectionAreaName: 'Mendki Road & Crossing Beat (Demo)',
        locationRef: 'Mendki Road Bus Stand Community Bin (Non-PII)',
        observationType: 'OVERFLOWING_COMMUNITY_BIN',
        wasteCategory: 'mixed',
        severity: 'MEDIUM',
        recurringSpot: false,
        remarks: 'DEMO DATA: Secondary community container overflowing past 09:00 AM; secondary compactor clearance requested.',
        submittedByUserId: 'worker-dewas-w2',
        submittedByName: 'Kavita Bai (Safai Mitra Wards 2 & 7 — Demo)',
        submittedByEmail: 'worker.w2@dmcdewas.in',
        submittedByRole: 'SANITATION_WORKER',
        submittedAt: day3,
        routedToUserId: 'si-dewas-w2',
        routedToName: 'Sunil Verma (Sanitary Inspector Ward 2 — Demo)',
        routedToDesignation: 'Sanitary Inspector',
        routingMode: 'WARD_OFFICIAL',
        verificationStatus: 'PENDING_VERIFICATION',
        provenanceSource: 'SANITATION_WORKER_OBSERVATION',
        dataClassification: 'SIMULATED',
        isSimulated: true,
        lastUpdatedAt: day3,
      },
      {
        observationId: 'obs-demo-003',
        municipalityId: DEFAULT_PILOT_MUNICIPALITY_ID,
        wardNumber: 15,
        wardName: 'Ward 15',
        zoneNumber: 3,
        collectionAreaId: 'ca-dewas-w15-station-road',
        collectionAreaName: 'Station Road Transit & Mandi Corridor (Demo)',
        locationRef: 'Station Road Loading Bay Dump Spot (Non-PII)',
        observationType: 'ILLEGAL_DUMPING',
        wasteCategory: 'domestic_hazardous',
        severity: 'HIGH',
        recurringSpot: true,
        remarks: 'DEMO DATA: Open dumping observed in Zone 3 ward without dedicated ward official; auto-escalated to Sanitation Head.',
        submittedByUserId: 'supervisor-daroga-z1',
        submittedByName: 'M. Solanki (Daroga / Sanitary Supervisor — Demo)',
        submittedByEmail: 'daroga.zone1@dmcdewas.in',
        submittedByRole: 'FIELD_SUPERVISOR',
        submittedAt: day3,
        routedToUserId: 'sanitation-head-dewas',
        routedToName: 'Dr. S. Joshi (Health & Sanitation Officer — Demo)',
        routedToDesignation: 'Health Officer / Sanitation Officer',
        routingMode: 'MUNICIPAL_ESCALATION',
        verificationStatus: 'PENDING_VERIFICATION',
        provenanceSource: 'SANITATION_WORKER_OBSERVATION',
        dataClassification: 'SIMULATED',
        isSimulated: true,
        lastUpdatedAt: day3,
      },
    ];
    seedObservations.forEach((o) => this.workerObservations.set(o.observationId, o));

    const seedActions: CorrectiveActionRecord[] = [
      {
        actionId: 'act-demo-001',
        municipalityId: DEFAULT_PILOT_MUNICIPALITY_ID,
        wardNumber: 1,
        wardName: 'Alkapuri',
        zoneNumber: 1,
        collectionAreaName: 'Alkapuri Main Market Lane (Demo)',
        sourceType: 'SANITATION_WORKER_OBSERVATION',
        sourceRecordId: 'obs-demo-001',
        title: 'Place separate wet-waste drum & brief Alkapuri Market vendors (Demo)',
        instructions: 'Deploy labelled 120L green biodegradable bin at Market Lane Corner #2 and conduct 10-minute segregation briefing with stall cluster.',
        wasteCategory: 'wet',
        priority: 'HIGH',
        assignedToUserId: 'worker-dewas-w1',
        assignedToName: 'Dinesh Yadav (Safai Mitra Ward 1 — Demo)',
        assignedToEmail: 'worker.w1@dmcdewas.in',
        assignedToRole: 'SANITATION_WORKER',
        assignedByEmail: 'si.alkapuri@dmcdewas.in',
        assignedByRole: 'SANITARY_INSPECTOR',
        assignedAt: '2026-11-25T11:35:00.000Z',
        deadlineDate: '2026-11-29',
        status: 'IN_PROGRESS',
        beforeConditionSummary: 'Blue dry-waste bin contaminated daily with wet produce scraps.',
        provenanceSource: 'CORRECTIVE_ACTION_RECORD',
        dataClassification: 'SIMULATED',
        isSimulated: true,
        history: [
          {
            id: 'act-h-1',
            timestamp: '2026-11-25T11:35:00.000Z',
            actorEmail: 'si.alkapuri@dmcdewas.in',
            actorRole: 'SANITARY_INSPECTOR',
            action: 'CREATED',
            notes: 'Assigned corrective bin placement & vendor segregation briefing.',
            newStatus: 'ASSIGNED',
          },
          {
            id: 'act-h-2',
            timestamp: '2026-11-26T07:45:00.000Z',
            actorEmail: 'worker.w1@dmcdewas.in',
            actorRole: 'SANITATION_WORKER',
            action: 'STATUS_UPDATED',
            notes: 'Green bin transported to Market Lane Corner #2; briefing scheduled for evening stall opening.',
            previousStatus: 'ASSIGNED',
            newStatus: 'IN_PROGRESS',
          },
        ],
        lastUpdatedAt: '2026-11-26T07:45:00.000Z',
      },
      {
        actionId: 'act-demo-002',
        municipalityId: DEFAULT_PILOT_MUNICIPALITY_ID,
        wardNumber: 15,
        wardName: 'Ward 15',
        zoneNumber: 3,
        collectionAreaName: 'Station Road Transit & Mandi Corridor (Demo)',
        sourceType: 'SANITATION_WORKER_OBSERVATION',
        sourceRecordId: 'obs-demo-003',
        title: 'Clear Station Road open dump & deploy evening patrol (Demo)',
        instructions: 'Clear accumulated mixed/hazardous debris at Station Road loading bay and post signage.',
        wasteCategory: 'domestic_hazardous',
        priority: 'HIGH',
        assignedToUserId: 'supervisor-daroga-z1',
        assignedToName: 'M. Solanki (Daroga / Sanitary Supervisor — Demo)',
        assignedToEmail: 'daroga.zone1@dmcdewas.in',
        assignedToRole: 'FIELD_SUPERVISOR',
        assignedByEmail: 'nodal.swm@dmcdewas.in',
        assignedByRole: 'MUNICIPAL_ADMIN',
        assignedAt: '2026-11-26T10:00:00.000Z',
        deadlineDate: '2026-11-28',
        status: 'ESCALATED',
        beforeConditionSummary: 'Recurring open dump spot in ward without dedicated ward official.',
        escalatedToUserId: 'sanitation-head-dewas',
        escalatedToName: 'Dr. S. Joshi (Health & Sanitation Officer — Demo)',
        escalatedToDesignation: 'Health Officer / Sanitation Officer',
        escalationReason: 'Requires hazardous waste handler vehicle & Zone 3 supervisory coverage.',
        escalatedAt: '2026-11-26T12:15:00.000Z',
        provenanceSource: 'CORRECTIVE_ACTION_RECORD',
        dataClassification: 'SIMULATED',
        isSimulated: true,
        history: [
          {
            id: 'act-h-3',
            timestamp: '2026-11-26T10:00:00.000Z',
            actorEmail: 'nodal.swm@dmcdewas.in',
            actorRole: 'MUNICIPAL_ADMIN',
            action: 'CREATED',
            notes: 'Created corrective clearance task for Station Road.',
            newStatus: 'ASSIGNED',
          },
          {
            id: 'act-h-4',
            timestamp: '2026-11-26T12:15:00.000Z',
            actorEmail: 'daroga.zone1@dmcdewas.in',
            actorRole: 'FIELD_SUPERVISOR',
            action: 'ESCALATED',
            notes: 'Escalated to Health Officer for hazardous collection support.',
            previousStatus: 'ASSIGNED',
            newStatus: 'ESCALATED',
          },
        ],
        lastUpdatedAt: '2026-11-26T12:15:00.000Z',
      },
    ];
    seedActions.forEach((a) => this.correctiveActions.set(a.actionId, a));
    this.persist();
  }

  // ==========================================================================
  // SANITATION WORKER DAILY COLLECTION RECORDS
  // ==========================================================================

  public logCollectionActivity(
    input: LogCollectionActivityInput,
    actorEmail: string
  ): CollectionActivityRecord {
    this.initialize();
    if (!municipalAdministration.verifyPermission(actorEmail, 'WORKER_COLLECTION_LOG')) {
      throw new Error(`Unauthorized: ${actorEmail} lacks WORKER_COLLECTION_LOG permission.`);
    }

    const actor = municipalAdministration.getUserByEmail(actorEmail);
    const municipalityId = input.municipalityId || actor?.municipalityId || DEFAULT_PILOT_MUNICIPALITY_ID;
    if (!municipalAdministration.canUserAccessWardNumber(actorEmail, input.wardNumber, municipalityId)) {
      throw new Error(`Forbidden: You are not assigned to Ward ${input.wardNumber} in '${municipalityId}'.`);
    }

    validateOptionalPhoto(input.photoEvidenceDataUrl);
    const ward = municipalAdministration.getWardByNumber(input.wardNumber, municipalityId);
    if (!ward) {
      throw new Error(`Ward ${input.wardNumber} not found in municipality '${municipalityId}'.`);
    }

    const area = input.collectionAreaId
      ? municipalAdministration
          .getCollectionAreas(municipalityId, input.wardNumber)
          .find((a) => a.collectionAreaId === input.collectionAreaId)
      : undefined;

    const covered = Math.max(0, Math.round(Number(input.collectionPointsCovered) || 0));
    const segregated = Math.max(0, Math.min(covered, Math.round(Number(input.segregatedPointsCount) || 0)));
    const nonSegregated = Math.max(0, Math.round(Number(input.nonSegregatedPointsCount) || (covered - segregated)));
    const now = new Date().toISOString();
    const isSimulated = Boolean(input.isSimulated);

    const record: CollectionActivityRecord = {
      recordId: `col-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      municipalityId,
      wardNumber: ward.wardNumber,
      wardName: ward.officialWardName,
      zoneNumber: ward.zoneNumber,
      collectionAreaId: area?.collectionAreaId || input.collectionAreaId || `ward-${ward.wardNumber}-general`,
      collectionAreaName: area?.areaName || input.collectionAreaName?.trim() || `${ward.officialWardName} Beat`,
      workerUserId: actor?.userId || `staff-${actorEmail}`,
      workerName: actor?.displayName || actorEmail,
      workerEmail: actorEmail,
      recordedAt: now,
      shiftDate: input.shiftDate || now.split('T')[0],
      outcome: input.outcome,
      wasteCategory: input.wasteCategory,
      collectionPointsCovered: covered,
      segregatedPointsCount: segregated,
      nonSegregatedPointsCount: nonSegregated,
      collectionPointRef: input.collectionPointRef?.trim().slice(0, 140),
      remarks: (input.remarks || '').trim().slice(0, 1000),
      photoEvidenceDataUrl: input.photoEvidenceDataUrl,
      provenanceSource: 'SANITATION_WORKER_OBSERVATION',
      dataClassification: isSimulated ? 'SIMULATED' : 'CITIZEN_REPORTED',
      isSimulated,
    };

    this.collectionRecords.set(record.recordId, record);
    this.persist();
    return { ...record };
  }

  public getCollectionRecords(
    actorEmail: string,
    filters?: { municipalityId?: string; wardNumber?: number; onlyMine?: boolean }
  ): CollectionActivityRecord[] {
    this.initialize();
    const role = municipalAdministration.getUserRoleByEmail(actorEmail);
    if (role === 'CITIZEN') {
      throw new Error('Forbidden: Citizens cannot access internal sanitation collection logs.');
    }
    const actor = municipalAdministration.getUserByEmail(actorEmail);
    if (
      filters?.municipalityId &&
      !municipalAdministration.canUserAccessMunicipality(actorEmail, filters.municipalityId)
    ) {
      throw new Error(`Forbidden: You do not have permission to access records for another municipality ('${filters.municipalityId}').`);
    }
    const targetMuni =
      isPlatformWideRole(role) && filters?.municipalityId
        ? filters.municipalityId
        : actor?.municipalityId || DEFAULT_PILOT_MUNICIPALITY_ID;

    return Array.from(this.collectionRecords.values())
      .filter((r) => {
        if (r.municipalityId !== targetMuni) return false;
        if (filters?.wardNumber && r.wardNumber !== filters.wardNumber) return false;
        if (filters?.onlyMine) {
          return r.workerEmail.toLowerCase() === actorEmail.toLowerCase();
        }
        // Historical preservation: workers always see records they previously submitted even after reassignment
        if (r.workerEmail.toLowerCase() === actorEmail.toLowerCase()) return true;
        return municipalAdministration.canUserAccessWardNumber(actorEmail, r.wardNumber, r.municipalityId);
      })
      .sort((a, b) => new Date(b.recordedAt).getTime() - new Date(a.recordedAt).getTime());
  }

  // ==========================================================================
  // SANITATION WORKER FIELD OBSERVATIONS & VERIFICATION QUEUE
  // ==========================================================================

  public submitWorkerObservation(
    input: SubmitWorkerObservationInput,
    actorEmail: string
  ): WorkerFieldObservation {
    this.initialize();
    if (!municipalAdministration.verifyPermission(actorEmail, 'WORKER_OBSERVATION_SUBMIT')) {
      throw new Error(`Unauthorized: ${actorEmail} lacks WORKER_OBSERVATION_SUBMIT permission.`);
    }

    const actor = municipalAdministration.getUserByEmail(actorEmail);
    const actorRole = municipalAdministration.getUserRoleByEmail(actorEmail);
    const municipalityId = input.municipalityId || actor?.municipalityId || DEFAULT_PILOT_MUNICIPALITY_ID;

    if (!municipalAdministration.canUserAccessWardNumber(actorEmail, input.wardNumber, municipalityId)) {
      throw new Error(`Forbidden: You cannot submit field observations for unassigned Ward ${input.wardNumber}.`);
    }

    if (!input.locationRef?.trim() || !input.remarks?.trim()) {
      throw new Error('locationRef (privacy-safe area/landmark reference) and remarks are required.');
    }
    validateOptionalPhoto(input.photoEvidenceDataUrl, input.photoMimeType);

    const ward = municipalAdministration.getWardByNumber(input.wardNumber, municipalityId);
    if (!ward) {
      throw new Error(`Ward ${input.wardNumber} not found in municipality '${municipalityId}'.`);
    }

    const area = input.collectionAreaId
      ? municipalAdministration
          .getCollectionAreas(municipalityId, input.wardNumber)
          .find((a) => a.collectionAreaId === input.collectionAreaId)
      : undefined;

    // Resolve automatic reporting & escalation pathway (supports wards without a dedicated Ward Officer)
    const pathway = municipalAdministration.resolveWardEscalationPath(ward.wardNumber, municipalityId);
    const now = new Date().toISOString();
    const isSimulated = Boolean(input.isSimulated);

    const observation: WorkerFieldObservation = {
      observationId: `obs-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      municipalityId,
      wardNumber: ward.wardNumber,
      wardName: ward.officialWardName,
      zoneNumber: ward.zoneNumber,
      collectionAreaId: area?.collectionAreaId || input.collectionAreaId,
      collectionAreaName: area?.areaName || input.collectionAreaName?.trim() || `${ward.officialWardName} Beat`,
      locationRef: input.locationRef.trim().slice(0, 180),
      observationType: input.observationType,
      wasteCategory: input.wasteCategory,
      severity: input.severity,
      recurringSpot: Boolean(input.recurringSpot),
      remarks: input.remarks.trim().slice(0, 1200),
      photoEvidenceDataUrl: input.photoEvidenceDataUrl,
      photoMimeType: input.photoMimeType,
      submittedByUserId: actor?.userId || `staff-${actorEmail}`,
      submittedByName: actor?.displayName || actorEmail,
      submittedByEmail: actorEmail,
      submittedByRole: actorRole,
      submittedAt: now,
      routedToUserId: pathway.primaryResponsible?.userId || null,
      routedToName: pathway.primaryResponsible?.displayName || 'Municipal Administration Queue',
      routedToDesignation: pathway.primaryResponsible?.designationTitle || 'Municipal Administration',
      routingMode: pathway.routingMode,
      verificationStatus: 'PENDING_VERIFICATION',
      provenanceSource: 'SANITATION_WORKER_OBSERVATION',
      dataClassification: isSimulated ? 'SIMULATED' : 'CITIZEN_REPORTED',
      isSimulated,
      lastUpdatedAt: now,
    };

    this.workerObservations.set(observation.observationId, observation);
    this.persist();
    return { ...observation };
  }

  public getWorkerObservations(
    actorEmail: string,
    filters?: {
      municipalityId?: string;
      wardNumber?: number;
      zoneNumber?: number;
      verificationStatus?: ObservationVerificationStatus | 'ALL';
      wasteCategory?: OperationalWasteCategory | 'ALL';
      onlyMine?: boolean;
    }
  ): WorkerFieldObservation[] {
    this.initialize();
    const role = municipalAdministration.getUserRoleByEmail(actorEmail);
    if (role === 'CITIZEN') {
      throw new Error('Forbidden: Citizens cannot access internal sanitation-worker observations.');
    }
    const actor = municipalAdministration.getUserByEmail(actorEmail);
    if (
      filters?.municipalityId &&
      !municipalAdministration.canUserAccessMunicipality(actorEmail, filters.municipalityId)
    ) {
      throw new Error(`Forbidden: You do not have permission to access observations for another municipality ('${filters.municipalityId}').`);
    }
    const targetMuni =
      isPlatformWideRole(role) && filters?.municipalityId
        ? filters.municipalityId
        : actor?.municipalityId || DEFAULT_PILOT_MUNICIPALITY_ID;

    return Array.from(this.workerObservations.values())
      .filter((o) => {
        if (o.municipalityId !== targetMuni) return false;
        if (filters?.wardNumber && o.wardNumber !== filters.wardNumber) return false;
        if (filters?.zoneNumber && o.zoneNumber !== filters.zoneNumber) return false;
        if (filters?.verificationStatus && filters.verificationStatus !== 'ALL' && o.verificationStatus !== filters.verificationStatus) {
          return false;
        }
        if (filters?.wasteCategory && filters.wasteCategory !== 'ALL' && o.wasteCategory !== filters.wasteCategory) {
          return false;
        }
        if (filters?.onlyMine) {
          return o.submittedByEmail.toLowerCase() === actorEmail.toLowerCase();
        }
        // Historical preservation: worker/official always sees observations they submitted or were routed to
        if (
          o.submittedByEmail.toLowerCase() === actorEmail.toLowerCase() ||
          (actor && o.routedToUserId === actor.userId)
        ) {
          return true;
        }
        if (role === 'SANITATION_WORKER') {
          return false; // Workers only see their own submitted observations
        }
        return municipalAdministration.canUserAccessWardNumber(actorEmail, o.wardNumber, o.municipalityId);
      })
      .sort((a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime());
  }

  public verifyWorkerObservation(
    observationId: string,
    decision: 'VERIFIED' | 'REJECTED' | 'DUPLICATE',
    reason: string,
    actorEmail: string,
    duplicateOfObservationId?: string
  ): WorkerFieldObservation {
    this.initialize();
    if (!municipalAdministration.verifyPermission(actorEmail, 'WORKER_OBSERVATION_REVIEW')) {
      throw new Error(`Unauthorized: ${actorEmail} lacks WORKER_OBSERVATION_REVIEW permission.`);
    }
    if (!reason || !reason.trim()) {
      throw new Error('A recorded verification or rejection reason is mandatory.');
    }

    const obs = this.workerObservations.get(observationId);
    if (!obs) {
      throw new Error(`Worker observation '${observationId}' not found.`);
    }
    if (!municipalAdministration.canUserAccessWardNumber(actorEmail, obs.wardNumber, obs.municipalityId)) {
      throw new Error(`Forbidden: You do not have supervisory jurisdiction over Ward ${obs.wardNumber}.`);
    }

    const actor = municipalAdministration.getUserByEmail(actorEmail);
    const actorRole = municipalAdministration.getUserRoleByEmail(actorEmail);
    const now = new Date().toISOString();

    const updated: WorkerFieldObservation = {
      ...obs,
      verificationStatus: decision,
      verification: {
        verifiedAt: now,
        verifiedByEmail: actorEmail,
        verifiedByName: actor?.displayName || actorEmail,
        verifiedByRole: actorRole,
        decision,
        reason: reason.trim(),
        duplicateOfObservationId: decision === 'DUPLICATE' ? duplicateOfObservationId : undefined,
      },
      // Promote live verified observation to VERIFIED_OFFICIAL; NEVER promote simulated demo records!
      dataClassification:
        decision === 'VERIFIED' && !obs.isSimulated ? 'VERIFIED_OFFICIAL' : obs.dataClassification,
      provenanceSource:
        decision === 'VERIFIED' && !obs.isSimulated
          ? 'OFFICIALLY_VERIFIED_FINDING'
          : obs.provenanceSource,
      lastUpdatedAt: now,
    };

    this.workerObservations.set(observationId, updated);
    this.persist();
    return { ...updated };
  }

  // ==========================================================================
  // CORRECTIVE ACTION MANAGEMENT & ESCALATIONS
  // ==========================================================================

  public createCorrectiveAction(
    input: CreateCorrectiveActionInput,
    actorEmail: string
  ): CorrectiveActionRecord {
    this.initialize();
    if (!municipalAdministration.verifyPermission(actorEmail, 'CORRECTIVE_ACTION_MANAGE')) {
      throw new Error(`Unauthorized: ${actorEmail} lacks CORRECTIVE_ACTION_MANAGE permission.`);
    }

    const actor = municipalAdministration.getUserByEmail(actorEmail);
    const actorRole = municipalAdministration.getUserRoleByEmail(actorEmail);
    const municipalityId = input.municipalityId || actor?.municipalityId || DEFAULT_PILOT_MUNICIPALITY_ID;

    if (!municipalAdministration.canUserAccessWardNumber(actorEmail, input.wardNumber, municipalityId)) {
      throw new Error(`Forbidden: You cannot assign corrective actions for unassigned Ward ${input.wardNumber}.`);
    }

    const assignee = municipalAdministration.getUserById(input.assignedToUserId);
    if (!assignee) {
      throw new Error(`Assigned personnel '${input.assignedToUserId}' not found.`);
    }
    if (assignee.municipalityId !== municipalityId && !isPlatformWideRole(assignee.role)) {
      throw new Error('Cannot assign corrective action to staff in another municipality.');
    }

    const ward = municipalAdministration.getWardByNumber(input.wardNumber, municipalityId);
    if (!ward) {
      throw new Error(`Ward ${input.wardNumber} not found in municipality '${municipalityId}'.`);
    }
    if (!input.title?.trim() || !input.instructions?.trim() || !input.deadlineDate?.trim()) {
      throw new Error('title, instructions, and deadlineDate are required for corrective actions.');
    }

    const now = new Date().toISOString();
    const isSimulated = Boolean(input.isSimulated);
    const actionId = `act-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

    const action: CorrectiveActionRecord = {
      actionId,
      municipalityId,
      wardNumber: ward.wardNumber,
      wardName: ward.officialWardName,
      zoneNumber: ward.zoneNumber,
      collectionAreaName: input.collectionAreaName?.trim(),
      sourceType: input.sourceType,
      sourceRecordId: input.sourceRecordId,
      title: input.title.trim().slice(0, 180),
      instructions: input.instructions.trim().slice(0, 1200),
      wasteCategory: input.wasteCategory,
      priority: input.priority || 'MEDIUM',
      assignedToUserId: assignee.userId,
      assignedToName: assignee.displayName,
      assignedToEmail: assignee.email,
      assignedToRole: assignee.role,
      assignedByEmail: actorEmail,
      assignedByRole: actorRole,
      assignedAt: now,
      deadlineDate: input.deadlineDate,
      status: 'ASSIGNED',
      beforeConditionSummary: (input.beforeConditionSummary || input.instructions).trim().slice(0, 500),
      provenanceSource: 'CORRECTIVE_ACTION_RECORD',
      dataClassification: isSimulated ? 'SIMULATED' : 'VERIFIED_OFFICIAL',
      isSimulated,
      history: [
        {
          id: `act-h-${Date.now()}`,
          timestamp: now,
          actorEmail,
          actorRole,
          action: 'CREATED',
          notes: `Assigned to ${assignee.displayName} (deadline ${input.deadlineDate}).`,
          newStatus: 'ASSIGNED',
        },
      ],
      lastUpdatedAt: now,
    };

    this.correctiveActions.set(actionId, action);

    // Link back to worker observation if sourced from one
    if (input.sourceType === 'SANITATION_WORKER_OBSERVATION') {
      const obs = this.workerObservations.get(input.sourceRecordId);
      if (obs) {
        this.workerObservations.set(obs.observationId, {
          ...obs,
          linkedCorrectiveActionId: actionId,
          verificationStatus: 'CORRECTIVE_ACTION_ASSIGNED',
          lastUpdatedAt: now,
        });
      }
    }

    this.persist();
    return { ...action };
  }

  public getCorrectiveActions(
    actorEmail: string,
    filters?: {
      municipalityId?: string;
      wardNumber?: number;
      status?: CorrectiveActionStatus | 'ALL';
      onlyAssignedToMe?: boolean;
    }
  ): CorrectiveActionRecord[] {
    this.initialize();
    const role = municipalAdministration.getUserRoleByEmail(actorEmail);
    if (role === 'CITIZEN') {
      throw new Error('Forbidden: Citizens cannot access internal municipal corrective actions.');
    }
    const actor = municipalAdministration.getUserByEmail(actorEmail);
    if (
      filters?.municipalityId &&
      !municipalAdministration.canUserAccessMunicipality(actorEmail, filters.municipalityId)
    ) {
      throw new Error(`Forbidden: You do not have permission to access corrective actions for another municipality ('${filters.municipalityId}').`);
    }
    const targetMuni =
      isPlatformWideRole(role) && filters?.municipalityId
        ? filters.municipalityId
        : actor?.municipalityId || DEFAULT_PILOT_MUNICIPALITY_ID;

    return Array.from(this.correctiveActions.values())
      .filter((a) => {
        if (a.municipalityId !== targetMuni) return false;
        if (filters?.wardNumber && a.wardNumber !== filters.wardNumber) return false;
        if (filters?.status && filters.status !== 'ALL' && a.status !== filters.status) return false;
        if (filters?.onlyAssignedToMe) {
          return a.assignedToEmail.toLowerCase() === actorEmail.toLowerCase();
        }
        // Historical preservation: always visible to assignee or assigner even after reassignment
        if (
          a.assignedToEmail.toLowerCase() === actorEmail.toLowerCase() ||
          a.assignedByEmail.toLowerCase() === actorEmail.toLowerCase()
        ) {
          return true;
        }
        if (role === 'SANITATION_WORKER') {
          return false;
        }
        return municipalAdministration.canUserAccessWardNumber(actorEmail, a.wardNumber, a.municipalityId);
      })
      .sort((a, b) => new Date(b.lastUpdatedAt).getTime() - new Date(a.lastUpdatedAt).getTime());
  }

  public updateCorrectiveAction(
    actionId: string,
    updates: {
      status: CorrectiveActionStatus;
      completionRemarks?: string;
      afterConditionSummary?: string;
      completionEvidenceDataUrl?: string;
      escalationReason?: string;
    },
    actorEmail: string
  ): CorrectiveActionRecord {
    this.initialize();
    const action = this.correctiveActions.get(actionId);
    if (!action) {
      throw new Error(`Corrective action '${actionId}' not found.`);
    }

    const actorRole = municipalAdministration.getUserRoleByEmail(actorEmail);
    const isAssignee = action.assignedToEmail.toLowerCase() === actorEmail.toLowerCase();
    const canManage = municipalAdministration.verifyPermission(actorEmail, 'CORRECTIVE_ACTION_MANAGE');
    const canExecute = municipalAdministration.verifyPermission(actorEmail, 'CORRECTIVE_ACTION_EXECUTE');

    if (!canManage && !(canExecute && isAssignee)) {
      throw new Error('Forbidden: You do not have permission to update this corrective action.');
    }
    if (updates.status === 'VERIFIED_CLOSED' && !canManage) {
      throw new Error('Forbidden: Only supervisory officials can verify and close corrective actions.');
    }

    validateOptionalPhoto(updates.completionEvidenceDataUrl);

    const now = new Date().toISOString();
    const updated: CorrectiveActionRecord = {
      ...action,
      status: updates.status,
      completionRemarks: updates.completionRemarks?.trim() || action.completionRemarks,
      afterConditionSummary: updates.afterConditionSummary?.trim() || action.afterConditionSummary,
      completionEvidenceDataUrl: updates.completionEvidenceDataUrl || action.completionEvidenceDataUrl,
      completedAt:
        updates.status === 'COMPLETED' || updates.status === 'VERIFIED_CLOSED'
          ? action.completedAt || now
          : action.completedAt,
      verifiedByEmail: updates.status === 'VERIFIED_CLOSED' ? actorEmail : action.verifiedByEmail,
      verifiedAt: updates.status === 'VERIFIED_CLOSED' ? now : action.verifiedAt,
      lastUpdatedAt: now,
    };

    if (updates.status === 'ESCALATED') {
      const pathway = municipalAdministration.resolveWardEscalationPath(action.wardNumber, action.municipalityId);
      const nextSupervisor =
        pathway.escalationChain.find((c) => c.email.toLowerCase() !== actorEmail.toLowerCase() && c.escalationTier >= 2) ||
        pathway.escalationChain[pathway.escalationChain.length - 1] ||
        null;
      updated.escalatedToUserId = nextSupervisor?.userId;
      updated.escalatedToName = nextSupervisor?.displayName || 'Municipal Administration';
      updated.escalatedToDesignation = nextSupervisor?.designationTitle || 'Supervisory Authority';
      updated.escalationReason = updates.escalationReason?.trim() || 'Unresolved operational issue escalated to supervisor.';
      updated.escalatedAt = now;
    }

    updated.history = [
      ...action.history,
      {
        id: `act-h-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        timestamp: now,
        actorEmail,
        actorRole,
        action:
          updates.status === 'ESCALATED'
            ? 'ESCALATED'
            : updates.status === 'VERIFIED_CLOSED'
            ? 'VERIFIED_CLOSED'
            : updates.completionEvidenceDataUrl
            ? 'EVIDENCE_UPLOADED'
            : 'STATUS_UPDATED',
        notes:
          updates.escalationReason?.trim() ||
          updates.completionRemarks?.trim() ||
          `Status changed to ${updates.status}.`,
        previousStatus: action.status,
        newStatus: updates.status,
      },
    ];

    this.correctiveActions.set(actionId, updated);

    // If verified closed, also mark linked worker observation resolved
    if (updates.status === 'VERIFIED_CLOSED' && action.sourceType === 'SANITATION_WORKER_OBSERVATION') {
      const obs = this.workerObservations.get(action.sourceRecordId);
      if (obs) {
        this.workerObservations.set(obs.observationId, {
          ...obs,
          verificationStatus: 'RESOLVED',
          lastUpdatedAt: now,
        });
      }
    }

    this.persist();
    return { ...updated };
  }

  // ==========================================================================
  // WARD-LEVEL & MUNICIPALITY-WIDE MONITORING AGGREGATIONS
  // ==========================================================================

  public getWardMonitoringDashboard(
    actorEmail: string,
    filters?: {
      municipalityId?: string;
      wardNumber?: number;
      zoneNumber?: number;
      wasteCategory?: OperationalWasteCategory | 'ALL';
      startDate?: string;
      endDate?: string;
    }
  ): WardMonitoringDashboardPayload {
    this.initialize();
    const role = municipalAdministration.getUserRoleByEmail(actorEmail);
    if (!municipalAdministration.verifyPermission(actorEmail, 'WORKSPACE_WARD_ADMIN_ACCESS') && !isMunicipalityWideRole(role)) {
      throw new Error('Forbidden: Ward monitoring dashboard is restricted to authorised supervisory & administrative roles.');
    }

    const actor = municipalAdministration.getUserByEmail(actorEmail);
    if (
      filters?.municipalityId &&
      !municipalAdministration.canUserAccessMunicipality(actorEmail, filters.municipalityId)
    ) {
      throw new Error(`Forbidden: Cross-municipality dashboard access denied for '${filters.municipalityId}'.`);
    }
    const municipalityId =
      isPlatformWideRole(role) && filters?.municipalityId
        ? filters.municipalityId
        : actor?.municipalityId || DEFAULT_PILOT_MUNICIPALITY_ID;

    if (
      filters?.wardNumber &&
      !municipalAdministration.canUserAccessWardNumber(actorEmail, filters.wardNumber, municipalityId)
    ) {
      throw new Error(`Forbidden: You do not have ward jurisdiction over Ward ${filters.wardNumber} in '${municipalityId}'.`);
    }
    const municipality = municipalAdministration.getMunicipalityProfile(municipalityId);

    const allMuniWards = municipalAdministration.getAllWards(municipalityId);
    const scopedWards = allMuniWards.filter((w) => {
      if (!municipalAdministration.canUserAccessWardNumber(actorEmail, w.wardNumber, municipalityId)) return false;
      if (filters?.wardNumber && w.wardNumber !== filters.wardNumber) return false;
      if (filters?.zoneNumber && w.zoneNumber !== filters.zoneNumber) return false;
      return true;
    });
    const scopedWardSet = new Set(scopedWards.map((w) => w.wardNumber));

    const inDateRange = (iso: string): boolean => {
      const d = iso.slice(0, 10);
      if (filters?.startDate && d < filters.startDate) return false;
      if (filters?.endDate && d > filters.endDate) return false;
      return true;
    };

    const issues = civicIssues.getIssues(actorEmail, { municipalityId }).filter((i) => {
      if (i.wardNumber !== null && !scopedWardSet.has(i.wardNumber)) return false;
      if (i.wardNumber === null && filters?.wardNumber) return false;
      if (filters?.wasteCategory && filters.wasteCategory !== 'ALL' && i.wasteCategory !== filters.wasteCategory) return false;
      return inDateRange(i.submittedAt);
    });

    const observations = this.getWorkerObservations(actorEmail, {
      municipalityId,
      wardNumber: filters?.wardNumber,
      zoneNumber: filters?.zoneNumber,
      wasteCategory: filters?.wasteCategory,
    }).filter((o) => scopedWardSet.has(o.wardNumber) && inDateRange(o.submittedAt));

    const collections = this.getCollectionRecords(actorEmail, {
      municipalityId,
      wardNumber: filters?.wardNumber,
    }).filter((c) => {
      if (!scopedWardSet.has(c.wardNumber)) return false;
      if (filters?.wasteCategory && filters.wasteCategory !== 'ALL' && c.wasteCategory !== filters.wasteCategory) return false;
      return inDateRange(c.recordedAt);
    });

    const actions = this.getCorrectiveActions(actorEmail, {
      municipalityId,
      wardNumber: filters?.wardNumber,
    }).filter((a) => {
      if (!scopedWardSet.has(a.wardNumber)) return false;
      if (filters?.wasteCategory && filters.wasteCategory !== 'ALL' && a.wasteCategory !== filters.wasteCategory) return false;
      return inDateRange(a.assignedAt);
    });

    const totalPoints = collections.reduce((acc, c) => acc + c.collectionPointsCovered, 0);
    const totalSegregatedPoints = collections.reduce((acc, c) => acc + c.segregatedPointsCount, 0);
    const segregatedCollectionRatePct =
      totalPoints > 0 ? Math.round((totalSegregatedPoints / totalPoints) * 1000) / 10 : null;

    const wardBreakdown: WardPerformanceRow[] = scopedWards.map((w) => {
      const wIssues = issues.filter((i) => i.wardNumber === w.wardNumber);
      const wObs = observations.filter((o) => o.wardNumber === w.wardNumber);
      const wCols = collections.filter((c) => c.wardNumber === w.wardNumber);
      const wActs = actions.filter((a) => a.wardNumber === w.wardNumber);

      const wPoints = wCols.reduce((s, c) => s + c.collectionPointsCovered, 0);
      const wSegPoints = wCols.reduce((s, c) => s + c.segregatedPointsCount, 0);

      return {
        wardNumber: w.wardNumber,
        wardName: w.officialWardName,
        zoneNumber: w.zoneNumber,
        citizenReportsCount: wIssues.length,
        verifiedCitizenIssuesCount: wIssues.filter((i) => !['SUBMITTED', 'REJECTED', 'DUPLICATE'].includes(i.currentStatus)).length,
        workerObservationsCount: wObs.length,
        verifiedWorkerObservationsCount: wObs.filter((o) => ['VERIFIED', 'CORRECTIVE_ACTION_ASSIGNED', 'RESOLVED'].includes(o.verificationStatus)).length,
        mixedWasteObservationsCount:
          wObs.filter((o) => o.observationType === 'MIXED_WASTE_COLLECTION' || o.wasteCategory === 'mixed').length +
          wIssues.filter((i) => i.category === 'MIXED_WASTE_COLLECTION').length,
        segregationIssuesCount:
          wObs.filter((o) => o.observationType === 'NON_SEGREGATION_COLLECTION_POINT' || o.observationType === 'RECURRING_SEGREGATION_PROBLEM').length +
          wIssues.filter((i) => i.category === 'IMPROPER_WASTE_SEGREGATION').length,
        pendingVerificationCount:
          wObs.filter((o) => o.verificationStatus === 'PENDING_VERIFICATION').length +
          wIssues.filter((i) => i.currentStatus === 'SUBMITTED').length,
        pendingCorrectiveActionsCount: wActs.filter((a) => ['ASSIGNED', 'IN_PROGRESS', 'ESCALATED'].includes(a.status)).length,
        completedCorrectiveActionsCount: wActs.filter((a) => ['COMPLETED', 'VERIFIED_CLOSED'].includes(a.status)).length,
        resolvedCitizenIssuesCount: wIssues.filter((i) => i.currentStatus === 'RESOLVED').length,
        segregatedCollectionRatePct: wPoints > 0 ? Math.round((wSegPoints / wPoints) * 1000) / 10 : null,
        escalationPathway: municipalAdministration.resolveWardEscalationPath(w.wardNumber, municipalityId),
      };
    });

    // Recurring contamination hotspots (aggregated from recurring worker observations + repeated open issues)
    const hotspotMap = new Map<string, RecurringHotspotEntry>();
    observations.forEach((o) => {
      if (!o.recurringSpot && o.severity !== 'HIGH' && o.severity !== 'CRITICAL') return;
      const key = `${o.wardNumber}::${o.collectionAreaName}`;
      const existing = hotspotMap.get(key);
      const openActionsCount = actions.filter(
        (a) =>
          a.wardNumber === o.wardNumber &&
          ['ASSIGNED', 'IN_PROGRESS', 'ESCALATED'].includes(a.status)
      ).length;
      if (existing) {
        existing.observationCount += 1;
      } else {
        hotspotMap.set(key, {
          locationKey: o.locationRef,
          wardNumber: o.wardNumber,
          wardName: o.wardName,
          collectionAreaName: o.collectionAreaName,
          observationCount: 1,
          dominantCategory: o.observationType,
          openActionsCount,
          dataClassification: o.dataClassification,
        });
      }
    });

    // Build honest date-bucketed historical trends (zero fabricated numbers)
    const trendMap = new Map<
      string,
      { citizenReports: number; workerObservations: number; verifiedFindings: number; resolvedCount: number }
    >();
    const bumpTrend = (iso: string, field: keyof { citizenReports: number; workerObservations: number; verifiedFindings: number; resolvedCount: number }) => {
      const period = iso.slice(0, 10);
      const entry = trendMap.get(period) || {
        citizenReports: 0,
        workerObservations: 0,
        verifiedFindings: 0,
        resolvedCount: 0,
      };
      entry[field] += 1;
      trendMap.set(period, entry);
    };

    issues.forEach((i) => {
      bumpTrend(i.submittedAt, 'citizenReports');
      if (!['SUBMITTED', 'REJECTED', 'DUPLICATE'].includes(i.currentStatus)) {
        bumpTrend(i.submittedAt, 'verifiedFindings');
      }
      if (i.currentStatus === 'RESOLVED') {
        bumpTrend(i.resolutionDetails?.resolvedAt || i.lastUpdatedAt, 'resolvedCount');
      }
    });
    observations.forEach((o) => {
      bumpTrend(o.submittedAt, 'workerObservations');
      if (['VERIFIED', 'CORRECTIVE_ACTION_ASSIGNED', 'RESOLVED'].includes(o.verificationStatus)) {
        bumpTrend(o.submittedAt, 'verifiedFindings');
      }
    });
    actions.forEach((a) => {
      if (a.status === 'VERIFIED_CLOSED' || a.status === 'COMPLETED') {
        bumpTrend(a.completedAt || a.lastUpdatedAt, 'resolvedCount');
      }
    });

    const historicalTrends = Array.from(trendMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-14)
      .map(([periodLabel, stats]) => ({ periodLabel, ...stats }));

    const includesDemoData =
      issues.some((i) => i.isSimulated) ||
      observations.some((o) => o.isSimulated) ||
      collections.some((c) => c.isSimulated) ||
      actions.some((a) => a.isSimulated);

    return {
      municipalityId,
      municipalityName: municipality.municipalityName,
      scopedWardNumbers: scopedWards.map((w) => w.wardNumber),
      includesDemoData,
      demoDataNotice: includesDemoData
        ? 'Contains explicitly labelled DEMO DATA records alongside any live submissions. Do not present simulated metrics as official government performance.'
        : 'Displaying live operational records only.',
      kpis: {
        totalCitizenReports: issues.length,
        verifiedCitizenIssues: issues.filter((i) => !['SUBMITTED', 'REJECTED', 'DUPLICATE'].includes(i.currentStatus)).length,
        totalWorkerObservations: observations.length,
        verifiedWorkerObservations: observations.filter((o) => ['VERIFIED', 'CORRECTIVE_ACTION_ASSIGNED', 'RESOLVED'].includes(o.verificationStatus)).length,
        wasteSegregationIssues:
          issues.filter((i) => i.category === 'IMPROPER_WASTE_SEGREGATION').length +
          observations.filter((o) => o.observationType === 'NON_SEGREGATION_COLLECTION_POINT' || o.observationType === 'RECURRING_SEGREGATION_PROBLEM').length,
        mixedWasteObservations:
          issues.filter((i) => i.category === 'MIXED_WASTE_COLLECTION').length +
          observations.filter((o) => o.observationType === 'MIXED_WASTE_COLLECTION' || o.wasteCategory === 'mixed').length,
        pendingVerification:
          issues.filter((i) => i.currentStatus === 'SUBMITTED').length +
          observations.filter((o) => o.verificationStatus === 'PENDING_VERIFICATION').length,
        pendingCorrectiveActions: actions.filter((a) => ['ASSIGNED', 'IN_PROGRESS', 'ESCALATED'].includes(a.status)).length,
        resolvedCitizenIssues: issues.filter((i) => i.currentStatus === 'RESOLVED').length,
        completedCorrectiveActions: actions.filter((a) => ['COMPLETED', 'VERIFIED_CLOSED'].includes(a.status)).length,
        resolvedIssuesAndActions:
          issues.filter((i) => i.currentStatus === 'RESOLVED').length +
          actions.filter((a) => ['COMPLETED', 'VERIFIED_CLOSED'].includes(a.status)).length,
        escalatedActions: actions.filter((a) => a.status === 'ESCALATED').length,
        segregatedCollectionRatePct,
      },
      hotspots: Array.from(hotspotMap.values()).sort((a, b) => b.observationCount - a.observationCount),
      wardBreakdown,
      historicalTrends,
      metricDefinitions: STANDARD_METRIC_DEFINITIONS,
    };
  }

  public getMunicipalOverviewDashboard(
    actorEmail: string,
    filters?: {
      municipalityId?: string;
      zoneNumber?: number;
      wardNumber?: number;
      wasteCategory?: OperationalWasteCategory | 'ALL';
      startDate?: string;
      endDate?: string;
    }
  ): MunicipalOverviewDashboardPayload {
    this.initialize();
    if (!municipalAdministration.verifyPermission(actorEmail, 'WORKSPACE_MUNICIPAL_ADMIN_ACCESS')) {
      throw new Error('Forbidden: Municipal Administration dashboard requires municipality-wide administrative access.');
    }

    const base = this.getWardMonitoringDashboard(actorEmail, filters);
    const staff = municipalAdministration.getAllStaffUsers(base.municipalityId);
    const activeSanitationWorkers = staff.filter(
      (u) => u.role === 'SANITATION_WORKER' && u.status === 'ACTIVE'
    ).length;
    const registeredOfficials = staff.filter(
      (u) =>
        u.role !== 'CITIZEN' &&
        u.role !== 'SANITATION_WORKER' &&
        !isPlatformWideRole(u.role) &&
        u.status === 'ACTIVE'
    ).length;

    const allWards = municipalAdministration.getAllWards(base.municipalityId);
    const zones = municipalAdministration.getZones(base.municipalityId);

    const wardsWithoutDedicatedOfficial = base.wardBreakdown.filter(
      (row) => !row.escalationPathway.hasDedicatedWardOfficial
    ).length;

    const totalActions = base.kpis.pendingCorrectiveActions +
      base.wardBreakdown.reduce((s, r) => s + r.completedCorrectiveActionsCount, 0);
    const completedActions = base.wardBreakdown.reduce((s, r) => s + r.completedCorrectiveActionsCount, 0);
    const correctiveActionCompletionRatePct =
      totalActions > 0 ? Math.round((completedActions / totalActions) * 1000) / 10 : null;

    const zonesSummary = zones.map((z) => {
      const rows = base.wardBreakdown.filter((r) => r.zoneNumber === z.zoneNumber);
      return {
        zoneNumber: z.zoneNumber,
        zoneName: z.zoneName,
        wardCount: z.wardNumbers.length,
        citizenReports: rows.reduce((s, r) => s + r.citizenReportsCount, 0),
        workerObservations: rows.reduce((s, r) => s + r.workerObservationsCount, 0),
        pendingCorrectiveActions: rows.reduce((s, r) => s + r.pendingCorrectiveActionsCount, 0),
        escalatedCount: rows.filter((r) => r.escalationPathway.routingMode === 'MUNICIPAL_ESCALATION').length,
      };
    });

    return {
      ...base,
      totalWards: allWards.length,
      totalZones: zones.length,
      activeSanitationWorkers,
      registeredOfficials,
      wardsWithoutDedicatedOfficial,
      correctiveActionCompletionRatePct,
      zonesSummary,
    };
  }

  public generatePeriodicReport(
    actorEmail: string,
    options: {
      municipalityId?: string;
      cadence: 'MONTHLY' | 'QUARTERLY';
      periodStart?: string;
      periodEnd?: string;
    }
  ): PeriodicMunicipalReport {
    this.initialize();
    if (!municipalAdministration.verifyPermission(actorEmail, 'WORKSPACE_MUNICIPAL_ADMIN_ACCESS')) {
      throw new Error('Forbidden: Only authorised municipal administrators can generate municipal intelligence reports.');
    }

    const now = new Date();
    const end = options.periodEnd || now.toISOString().split('T')[0];
    const startDateObj = new Date(end);
    startDateObj.setDate(startDateObj.getDate() - (options.cadence === 'QUARTERLY' ? 90 : 30));
    const start = options.periodStart || startDateObj.toISOString().split('T')[0];

    const overview = this.getMunicipalOverviewDashboard(actorEmail, {
      municipalityId: options.municipalityId,
      startDate: start,
      endDate: end,
    });

    const fieldInspectionsCount =
      overview.municipalityId === DEFAULT_PILOT_MUNICIPALITY_ID
        ? wardOperations.getInspections(actorEmail, { startDate: start, endDate: end }).length
        : 0;

    const recommendations: string[] = [];
    if (overview.wardsWithoutDedicatedOfficial > 0) {
      recommendations.push(
        `${overview.wardsWithoutDedicatedOfficial} ward(s) currently operate under zonal or municipal fallback escalation without a dedicated ward-level official; review supervisory load balancing.`
      );
    }
    if (overview.hotspots.length > 0) {
      const top = overview.hotspots[0];
      recommendations.push(
        `Prioritize targeted segregation IEC & bin placement at ${top.collectionAreaName} (Ward ${top.wardNumber} — ${top.wardName}), which logged ${top.observationCount} hotspot observation(s).`
      );
    }
    if (overview.kpis.escalatedActions > 0) {
      recommendations.push(
        `${overview.kpis.escalatedActions} escalated corrective action(s) await supervisory resource allocation.`
      );
    }
    if (recommendations.length === 0) {
      recommendations.push('Continue routine segregated door-to-door monitoring and periodic field verification rounds.');
    }

    const completedActions = overview.wardBreakdown.reduce((s, r) => s + r.completedCorrectiveActionsCount, 0);

    return {
      reportId: `rep-${overview.municipalityId}-${options.cadence.toLowerCase()}-${Date.now().toString(36)}`,
      municipalityId: overview.municipalityId,
      municipalityName: overview.municipalityName,
      cadence: options.cadence,
      periodStart: start,
      periodEnd: end,
      generatedAt: now.toISOString(),
      generatedByEmail: actorEmail,
      generatedByRole: municipalAdministration.getUserRoleByEmail(actorEmail),
      includesDemoData: overview.includesDemoData,
      demoDataDisclosure: overview.demoDataNotice,
      summary: {
        totalCitizenReports: overview.kpis.totalCitizenReports,
        verifiedIssuesCount: overview.kpis.verifiedCitizenIssues + overview.kpis.verifiedWorkerObservations,
        workerObservationsCount: overview.kpis.totalWorkerObservations,
        fieldInspectionsCount,
        correctiveActionsCreated: overview.kpis.pendingCorrectiveActions + completedActions,
        correctiveActionsCompleted: completedActions,
        resolvedCitizenIssues: overview.wardBreakdown.reduce((s, r) => s + r.resolvedCitizenIssuesCount, 0),
        segregatedCollectionRatePct: overview.kpis.segregatedCollectionRatePct,
      },
      wardComparison: overview.wardBreakdown.filter(
        (w) =>
          w.citizenReportsCount > 0 ||
          w.workerObservationsCount > 0 ||
          w.pendingCorrectiveActionsCount > 0 ||
          w.completedCorrectiveActionsCount > 0
      ),
      recurringHotspots: overview.hotspots,
      resourceRecommendations: recommendations,
      metricDefinitions: overview.metricDefinitions,
    };
  }
}

export const civicWorkflowService = new CivicWorkflowService();
