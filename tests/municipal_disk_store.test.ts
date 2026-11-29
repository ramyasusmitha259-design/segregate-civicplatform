import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { EstablishmentService } from '../src/core/services/EstablishmentService';
import { AUTHORIZED_PLATFORM_OWNER_EMAIL } from '../src/core/services/MunicipalAdministrationService';
import { registerMunicipalPersistenceAdapter } from '../src/core/services/MunicipalPersistenceAdapter';
import { MunicipalDiskStore } from '../src/server/MunicipalDiskStore';

const domains = [
  'datasets',
  'administration',
  'inspections',
  'civicIssues',
  'civicWorkflows',
  'establishments',
] as const;

test('municipal updates preserve all domains across store instances', () => {
  const directory = mkdtempSync(join(tmpdir(), 'municipal-store-'));
  try {
    const file = join(directory, 'store.json');
    const store = new MunicipalDiskStore(file);
    for (const domain of domains) store.write(domain, { domain, version: 1 });

    for (const domain of domains) {
      new MunicipalDiskStore(file).write(domain, { domain, version: 2 });
    }

    const reopened = new MunicipalDiskStore(file);
    for (const domain of domains) {
      assert.deepEqual(reopened.read(domain), { domain, version: 2 });
    }
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('a damaged store is kept intact and cannot be overwritten by a seed write', () => {
  const directory = mkdtempSync(join(tmpdir(), 'municipal-store-'));
  try {
    const file = join(directory, 'store.json');
    const store = new MunicipalDiskStore(file);
    assert.equal(store.read('datasets'), null);

    writeFileSync(file, '{"schemaVersion":');
    assert.throws(() => store.read('datasets'), SyntaxError);
    assert.throws(() => store.write('datasets', []), SyntaxError);
    assert.equal(readFileSync(file, 'utf8'), '{"schemaVersion":');
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});


test('a failed establishment save restores the last committed record', () => {
  const directory = mkdtempSync(join(tmpdir(), 'municipal-establishment-'));
  try {
    const file = join(directory, 'store.json');
    const store = new MunicipalDiskStore(file);
    let rejectWrite = false;
    registerMunicipalPersistenceAdapter({
      mode: store.mode,
      read: (domain) => store.read(domain),
      getStorageDescription: () => store.getStorageDescription(),
      write: (domain, payload) => {
        if (rejectWrite) throw new Error('Simulated disk write failure');
        store.write(domain, payload);
      },
    });

    const service = new EstablishmentService();
    const actor = AUTHORIZED_PLATFORM_OWNER_EMAIL;
    const { establishmentId, name } = service.getEstablishments(actor, {})[0];
    rejectWrite = true;
    assert.throws(
      () => service.updateEstablishment(establishmentId, { name: 'Unsaved edit' }, actor),
      /Simulated disk write failure/,
    );
    assert.equal(service.getEstablishmentById(establishmentId, actor).name, name);
    assert.equal(new EstablishmentService().getEstablishmentById(establishmentId, actor).name, name);
  } finally {
    registerMunicipalPersistenceAdapter(null);
    rmSync(directory, { recursive: true, force: true });
  }
});
