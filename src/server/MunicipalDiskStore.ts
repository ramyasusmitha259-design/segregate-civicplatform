/**
 * Server-Side Atomic JSON Disk Persistence Adapter for Dewas Municipal Pilot.
 *
 * Scope & Limitations (Explicit Disclosure):
 * - Suitable ONLY for the single-instance development / competition demonstration environment.
 * - NOT equivalent to production cloud database persistence or multi-instance horizontal scaling.
 * - Uses a single unified store file (`data/municipal_pilot_store.json`, or `MUNICIPAL_STORE_PATH`)
 *   with temp-file + atomic rename writes so Stages 3A–3E share consistent records, IDs,
 *   classifications, and audit histories across server restarts.
 */

import fs from 'node:fs';
import path from 'node:path';
import {
  MunicipalPersistenceAdapter,
  MunicipalStoreDomain,
} from '../core/services/MunicipalPersistenceAdapter';

interface UnifiedMunicipalDiskDocument {
  schemaVersion: 1;
  environmentNotice: string;
  updatedAt: string;
  datasets?: unknown;
  administration?: unknown;
  inspections?: unknown;
  civicIssues?: unknown;
  civicWorkflows?: unknown;
  establishments?: unknown;
}

const DEFAULT_STORE_PATH = path.resolve(process.cwd(), 'data', 'municipal_pilot_store.json');

export class MunicipalDiskStore implements MunicipalPersistenceAdapter {
  public readonly mode = 'server_json_disk' as const;
  private readonly filePath: string;

  constructor(customFilePath?: string) {
    this.filePath = customFilePath || process.env.MUNICIPAL_STORE_PATH || DEFAULT_STORE_PATH;
  }

  public getFilePath(): string {
    return this.filePath;
  }

  public getStorageDescription(): string {
    return `Local server-disk JSON store (${path.basename(this.filePath)}) — demonstration environment only, not multi-instance cloud persistence.`;
  }

  private ensureDirectory(): void {
    const dir = path.dirname(this.filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  private loadDocument(): UnifiedMunicipalDiskDocument | null {
    try {
      if (!fs.existsSync(this.filePath)) {
        return null;
      }
      const raw = fs.readFileSync(this.filePath, 'utf-8');
      if (!raw || !raw.trim()) {
        return null;
      }
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || parsed.schemaVersion !== 1) {
        console.warn('[MunicipalDiskStore] Unexpected store schema version; ignoring corrupted document.');
        return null;
      }
      return parsed as UnifiedMunicipalDiskDocument;
    } catch (err) {
      console.warn('[MunicipalDiskStore] Failed to read disk store:', err);
      return null;
    }
  }

  private saveDocument(doc: UnifiedMunicipalDiskDocument): void {
    this.ensureDirectory();
    const serialized = JSON.stringify(doc, null, 2);
    // Validate JSON round-trip before writing
    JSON.parse(serialized);

    const tmpPath = `${this.filePath}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}.tmp`;
    fs.writeFileSync(tmpPath, serialized, { encoding: 'utf-8', mode: 0o600 });
    fs.renameSync(tmpPath, this.filePath);
  }

  public read<T>(domain: MunicipalStoreDomain): T | null {
    const doc = this.loadDocument();
    if (!doc) return null;
    const value = doc[domain];
    return value !== undefined && value !== null ? (value as T) : null;
  }

  public write<T>(domain: MunicipalStoreDomain, payload: T): void {
    const existing = this.loadDocument();
    const doc: UnifiedMunicipalDiskDocument = {
      schemaVersion: 1,
      environmentNotice:
        'Competition demonstration server-disk persistence for Dewas Municipal Pilot. Not production cloud storage.',
      updatedAt: new Date().toISOString(),
      datasets: existing?.datasets,
      administration: existing?.administration,
      inspections: existing?.inspections,
      civicIssues: existing?.civicIssues,
      civicWorkflows: existing?.civicWorkflows,
      [domain]: payload,
    };
    this.saveDocument(doc);
  }
}
