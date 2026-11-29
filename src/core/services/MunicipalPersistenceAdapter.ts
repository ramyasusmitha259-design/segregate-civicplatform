/**
 * Browser-safe persistence adapter interface for Dewas Municipal Pilot services.
 *
 * Architecture Note (Stage 4B):
 * - Municipal React components communicate with authenticated Express `/api/municipal/*`
 *   endpoints rather than storing municipal authority state in browser localStorage.
 * - On the server, `server.ts` registers the atomic JSON disk store (`MunicipalDiskStore`)
 *   so Stages 3A–3E share one consistent server-side persistence layer across restarts
 *   within the competition demonstration environment.
 * - In isolated unit tests (no adapter registered), services operate safely in-memory.
 */

export type MunicipalStoreDomain =
  | 'datasets'
  | 'administration'
  | 'inspections'
  | 'civicIssues'
  | 'civicWorkflows'
  | 'establishments';

export interface MunicipalPersistenceAdapter {
  readonly mode: 'memory' | 'server_json_disk';
  read<T>(domain: MunicipalStoreDomain): T | null;
  write<T>(domain: MunicipalStoreDomain, payload: T): void;
  getStorageDescription(): string;
}

let activeAdapter: MunicipalPersistenceAdapter | null = null;

export function registerMunicipalPersistenceAdapter(adapter: MunicipalPersistenceAdapter | null): void {
  activeAdapter = adapter;
}

export function getMunicipalPersistenceAdapter(): MunicipalPersistenceAdapter | null {
  return activeAdapter;
}
