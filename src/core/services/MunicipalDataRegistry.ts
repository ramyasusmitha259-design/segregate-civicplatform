/**
 * Dewas Municipal Data Registry Service.
 * Manages official and pilot datasets for Dewas Municipal Waste Intelligence.
 * Strictly decoupled from household records and Product Owner telemetry.
 */

import {
  RegisteredDataset,
  MunicipalDataCategory,
  DataClassification,
  MunicipalVerificationStatus,
  DatasetImportAudit,
  hasMunicipalPermission,
} from '../types/municipal';
import {
  INITIAL_REGISTERED_DATASETS,
  DEWAS_GEOGRAPHIC_COVERAGE,
} from '../../modules/municipal/dewasInitialSeed';
import { AUTHORIZED_PLATFORM_OWNER_EMAIL } from '../config/platformOwner';
import { municipalAdministration } from './MunicipalAdministrationService';
import { getMunicipalPersistenceAdapter } from './MunicipalPersistenceAdapter';

export const AUTHORIZED_MUNICIPAL_ADMIN_EMAIL = AUTHORIZED_PLATFORM_OWNER_EMAIL;

export class MunicipalDataRegistryService {
  private datasets: Map<string, RegisteredDataset> = new Map();
  private initialized: boolean = false;

  constructor() {
    this.initialize();
  }

  /**
   * Initializes registry from the server persistence adapter or official Dewas seed datasets.
   */
  public initialize(): void {
    if (this.initialized) return;

    const adapter = getMunicipalPersistenceAdapter();
    if (adapter) {
      try {
        const parsed = adapter.read<RegisteredDataset[]>('datasets');
        if (Array.isArray(parsed) && parsed.length > 0) {
          this.datasets.clear();
          parsed.forEach((d) => this.datasets.set(d.datasetId, d));
          this.initialized = true;
          return;
        }
      } catch (e) {
        console.warn('Failed to load municipal registry from persistence adapter, falling back to seed:', e);
      }
    }

    // Fallback: seed with initial Dewas Pilot datasets
    this.datasets.clear();
    INITIAL_REGISTERED_DATASETS.forEach((d) => {
      this.datasets.set(d.datasetId, { ...d });
    });
    this.persist();
    this.initialized = true;
  }

  /**
   * Reloads state from the active server persistence adapter (or seeds if empty).
   */
  public reloadFromPersistence(): void {
    this.initialized = false;
    this.initialize();
  }

  private persist(): void {
    const adapter = getMunicipalPersistenceAdapter();
    if (!adapter) return;
    try {
      const list = Array.from(this.datasets.values());
      adapter.write('datasets', list);
    } catch (e) {
      console.error('Failed to persist municipal registry to server persistence adapter:', e);
    }
  }

  /**
   * Checks if an email holds MUNICIPAL_DATASETS_MANAGE via the central ROLE_PERMISSIONS matrix
   * (grants PLATFORM_OWNER and MUNICIPAL_ADMIN; blocks WARD_OFFICER, SANITARY_INSPECTOR, CITIZEN).
   */
  public isAuthorized(email?: string | null): boolean {
    if (!email) return false;
    const role = municipalAdministration.getUserRoleByEmail(email);
    return hasMunicipalPermission(role, 'MUNICIPAL_DATASETS_MANAGE');
  }

  /**
   * Get all registered datasets sorted by uploadedAt descending.
   */
  public getAllDatasets(): RegisteredDataset[] {
    this.initialize();
    return Array.from(this.datasets.values()).sort(
      (a, b) => new Date(b.lastUpdated || b.uploadedAt).getTime() - new Date(a.lastUpdated || a.uploadedAt).getTime()
    );
  }

  /**
   * Get datasets by category.
   */
  public getDatasetsByCategory(category: MunicipalDataCategory): RegisteredDataset[] {
    return this.getAllDatasets().filter((d) => d.category === category);
  }

  /**
   * Get dataset by ID.
   */
  public getDatasetById(datasetId: string): RegisteredDataset | null {
    this.initialize();
    const ds = this.datasets.get(datasetId);
    return ds ? { ...ds } : null;
  }

  /**
   * Registers a new dataset.
   */
  public registerDataset(
    input: {
      datasetName: string;
      category: MunicipalDataCategory;
      sourceOrganisation: string;
      sourceDocument: string;
      sourceUrl: string;
      geographicCoverage?: string;
      reportingPeriodStart: string;
      reportingPeriodEnd: string;
      measurementUnit: string;
      dataClassification: DataClassification;
      notes?: string;
      initialRecords?: Record<string, any>[];
    },
    actorEmail: string
  ): RegisteredDataset {
    this.initialize();
    if (!this.isAuthorized(actorEmail)) {
      throw new Error(`Unauthorized: ${actorEmail} is not authorized to register municipal datasets.`);
    }

    const now = new Date().toISOString();
    const slug = input.datasetName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 30);
    const datasetId = `dewas-${slug}-${Date.now().toString(36)}`;

    const initialAudit: DatasetImportAudit = {
      id: `audit-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`,
      timestamp: now,
      actorEmail,
      action: 'REGISTERED',
      details: `Dataset registered under category: ${input.category}.`,
      recordsCount: input.initialRecords ? input.initialRecords.length : 0,
    };

    const newDataset: RegisteredDataset = {
      datasetId,
      datasetName: input.datasetName.trim(),
      category: input.category,
      sourceOrganisation: input.sourceOrganisation.trim(),
      sourceDocument: input.sourceDocument.trim(),
      sourceUrl: input.sourceUrl.trim(),
      geographicCoverage: input.geographicCoverage?.trim() || DEWAS_GEOGRAPHIC_COVERAGE,
      reportingPeriodStart: input.reportingPeriodStart,
      reportingPeriodEnd: input.reportingPeriodEnd,
      uploadedAt: now,
      measurementUnit: input.measurementUnit.trim(),
      verificationStatus: 'PENDING_REVIEW',
      dataClassification: input.dataClassification,
      lastUpdated: now,
      notes: input.notes?.trim() || '',
      recordsCount: input.initialRecords ? input.initialRecords.length : 0,
      records: input.initialRecords || [],
      schemaFields: input.initialRecords && input.initialRecords.length > 0 ? Object.keys(input.initialRecords[0]) : [],
      importHistory: [initialAudit],
    };

    this.datasets.set(datasetId, newDataset);
    this.persist();
    return { ...newDataset };
  }

  /**
   * Updates metadata for an existing dataset.
   */
  public updateMetadata(
    datasetId: string,
    updates: Partial<Omit<RegisteredDataset, 'datasetId' | 'uploadedAt' | 'records' | 'recordsCount' | 'importHistory'>>,
    actorEmail: string
  ): RegisteredDataset {
    this.initialize();
    if (!this.isAuthorized(actorEmail)) {
      throw new Error(`Unauthorized: ${actorEmail} is not authorized to update municipal metadata.`);
    }

    const current = this.datasets.get(datasetId);
    if (!current) {
      throw new Error(`Dataset not found: ${datasetId}`);
    }

    const now = new Date().toISOString();
    const audit: DatasetImportAudit = {
      id: `audit-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`,
      timestamp: now,
      actorEmail,
      action: 'METADATA_UPDATED',
      details: `Updated metadata fields: ${Object.keys(updates).join(', ')}`,
    };

    const updated: RegisteredDataset = {
      ...current,
      ...updates,
      lastUpdated: now,
      importHistory: [audit, ...(current.importHistory || [])],
    };

    this.datasets.set(datasetId, updated);
    this.persist();
    return { ...updated };
  }

  /**
   * Imports or replaces records for an existing dataset.
   */
  public importRecords(
    datasetId: string,
    newRecords: Record<string, any>[],
    actorEmail: string,
    notes?: string
  ): RegisteredDataset {
    this.initialize();
    if (!this.isAuthorized(actorEmail)) {
      throw new Error(`Unauthorized: ${actorEmail} is not authorized to import records.`);
    }

    const current = this.datasets.get(datasetId);
    if (!current) {
      throw new Error(`Dataset not found: ${datasetId}`);
    }

    const now = new Date().toISOString();
    const audit: DatasetImportAudit = {
      id: `audit-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`,
      timestamp: now,
      actorEmail,
      action: 'RECORDS_UPLOADED',
      details: notes || `Imported ${newRecords.length} validated records from data ingestion pipeline.`,
      recordsCount: newRecords.length,
      previousValue: `${current.recordsCount} records`,
      newValue: `${newRecords.length} records`,
    };

    const schemaFields = newRecords.length > 0 ? Object.keys(newRecords[0]) : current.schemaFields || [];

    const updated: RegisteredDataset = {
      ...current,
      records: newRecords,
      recordsCount: newRecords.length,
      schemaFields,
      lastUpdated: now,
      importHistory: [audit, ...(current.importHistory || [])],
    };

    this.datasets.set(datasetId, updated);
    this.persist();
    return { ...updated };
  }

  /**
   * Updates verification status (e.g. approve, reject, archive).
   */
  public updateVerificationStatus(
    datasetId: string,
    newStatus: MunicipalVerificationStatus,
    actorEmail: string,
    reviewNote?: string
  ): RegisteredDataset {
    this.initialize();
    if (!this.isAuthorized(actorEmail)) {
      throw new Error(`Unauthorized: ${actorEmail} is not authorized to alter verification status.`);
    }

    const current = this.datasets.get(datasetId);
    if (!current) {
      throw new Error(`Dataset not found: ${datasetId}`);
    }

    const now = new Date().toISOString();
    const action = newStatus === 'VERIFIED' ? 'APPROVED' : newStatus === 'REJECTED' ? 'REJECTED' : 'STATUS_CHANGED';

    const audit: DatasetImportAudit = {
      id: `audit-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`,
      timestamp: now,
      actorEmail,
      action,
      details: reviewNote || `Status updated from ${current.verificationStatus} to ${newStatus}.`,
      previousValue: current.verificationStatus,
      newValue: newStatus,
    };

    const updated: RegisteredDataset = {
      ...current,
      verificationStatus: newStatus,
      lastUpdated: now,
      notes: reviewNote ? `${current.notes ? current.notes + '\n\n' : ''}[Review Note ${now.split('T')[0]}]: ${reviewNote}` : current.notes,
      importHistory: [audit, ...(current.importHistory || [])],
    };

    this.datasets.set(datasetId, updated);
    this.persist();
    return { ...updated };
  }

  /**
   * Resets registry back to initial Dewas pilot seed (Platform Owner only).
   */
  public resetToDewasPilotSeed(actorEmail: string): void {
    const role = municipalAdministration.getUserRoleByEmail(actorEmail);
    if (!hasMunicipalPermission(role, 'MUNICIPAL_PILOT_CREATE_CONFIG')) {
      throw new Error('Unauthorized: Only Platform Owner can reset the municipal data registry baseline.');
    }
    this.datasets.clear();
    INITIAL_REGISTERED_DATASETS.forEach((d) => {
      this.datasets.set(d.datasetId, { ...d });
    });
    this.persist();
  }

  /**
   * Export all datasets as clean JSON.
   */
  public exportRegistryJson(): string {
    return JSON.stringify(this.getAllDatasets(), null, 2);
  }
}

export const municipalDataRegistry = new MunicipalDataRegistryService();
