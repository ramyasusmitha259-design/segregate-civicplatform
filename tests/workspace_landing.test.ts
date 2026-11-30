import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getAllowedWorkspacesForRole, getDefaultWorkspace } from '../src/core/types/municipal';

test('verified account roles select the corresponding workspace on sign-in', () => {
  assert.equal(getDefaultWorkspace(getAllowedWorkspacesForRole('CITIZEN')), 'CITIZEN');
  assert.equal(getDefaultWorkspace(getAllowedWorkspacesForRole('WARD_OFFICER')), 'WARD_ADMIN');
  assert.equal(getDefaultWorkspace(getAllowedWorkspacesForRole('MUNICIPAL_ADMIN')), 'MUNICIPAL_ADMIN');
  assert.equal(getDefaultWorkspace(getAllowedWorkspacesForRole('SANITATION_WORKER')), 'SANITATION_WORKER');
  assert.equal(getDefaultWorkspace(getAllowedWorkspacesForRole('ESTABLISHMENT_MANAGER')), 'ESTABLISHMENT');
  assert.equal(getDefaultWorkspace([]), 'CITIZEN');
});

test('ward officers cannot open the municipal administration workspace', () => {
  const workspaces = getAllowedWorkspacesForRole('WARD_OFFICER');
  assert.ok(workspaces.includes('WARD_ADMIN'));
  assert.ok(!workspaces.includes('MUNICIPAL_ADMIN'));
});
