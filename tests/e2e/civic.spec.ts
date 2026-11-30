import { PERMISSION_DESCRIPTIONS } from '../../src/core/types/municipal';
import expectedPrivileges from './expected-privileges.json' with { type: 'json' };
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

type Account = 'citizen' | 'ward' | 'municipal';
const password = process.env.SEGREGATE_E2E_PASSWORD!;
const portrait = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

async function openLogin(page: Page) {
  // Keep Firebase, Firestore, and all real third-party services outside local fixture runs.
  await page.route('**/*', (route) =>
    new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort()
  );
  await page.addInitScript(() => localStorage.setItem('sortwise_onboarding_completed', 'true'));
  await page.goto('/');
  await page.getByRole('button', { name: 'Go to Profile' }).click();
  await page.getByRole('button', { name: 'Sign In with Google' }).click();
  return page.getByRole('dialog', { name: 'Local test sign-in' });
}

async function enterCredentials(page: Page, account: Account) {
  const dialog = page.getByRole('dialog', { name: 'Local test sign-in' });
  await dialog.getByLabel('Username').fill(account);
  await dialog.getByLabel('Password').fill(password);
  await dialog.getByRole('button', { name: 'Sign in to test account' }).click();
  const name = { citizen: 'Citizen', municipal: 'Municipal Admin', ward: 'Ward Admin' }[account];
  await expect(page.getByRole('navigation', { name: 'Workspace Navigation' }).getByRole('button', { name, exact: true }))
    .toHaveAttribute('aria-current', 'page');
}

async function signIn(page: Page, account: Account) {
  await openLogin(page);
  await enterCredentials(page, account);
}

async function switchAccount(page: Page, account: Account) {
  await page.getByRole('navigation', { name: 'Workspace Navigation' }).getByRole('button', { name: 'Citizen', exact: true }).click();
  await page.getByRole('button', { name: 'Go to Profile' }).click();
  await page.getByRole('button', { name: 'Sign Out', exact: true }).click();
  await page.getByRole('button', { name: 'Sign In with Google' }).click();
  await enterCredentials(page, account);
}

async function headersFor(request: APIRequestContext, username: Account) {
  const result = await request.post('/__test/login', { data: { username, password } });
  expect(result.status()).toBe(200);
  const { token } = await result.json();
  return { Authorization: `Bearer ${token}` };
}

async function submitReport(request: APIRequestContext, wardNumber: number) {
  const result = await request.post('/api/municipal/issues', {
    data: {
      category: 'MISSED_DOOR_TO_DOOR_COLLECTION',
      title: `Browser fixture missed collection in Ward ${wardNumber}`,
      description: 'The scheduled collection did not arrive this morning.',
      wasteCategory: 'dry',
      wardNumber,
      reportingEntityType: 'CITIZEN_HOUSEHOLD',
    },
  });
  expect(result.status()).toBe(201);
  return result.json();
}

test('rejects the wrong fixture password', async ({ page }) => {
  const dialog = await openLogin(page);
  await dialog.getByLabel('Username').fill('ward');
  await dialog.getByLabel('Password').fill('incorrect-test-password');
  await dialog.getByRole('button', { name: 'Sign in to test account' }).click();
  await expect(dialog.getByRole('alert')).toHaveText('Invalid test credentials');
  await dialog.getByRole('button', { name: 'Cancel test sign-in' }).click();
  await expect(dialog).toHaveCount(0);
});

for (const [account, role, total] of [
  ['citizen', 'CITIZEN', 0], ['ward', 'WARD_OFFICER', 1], ['municipal', 'MUNICIPAL_ADMIN', 45],
] as const) {
  test(`${account} signs in and receives the correct role and ward scope`, async ({ page, request }) => {
    await signIn(page, account);
    const headers = await headersFor(request, account);
    const profile = await request.get('/api/municipal/admin/me', { headers });
    expect(profile.status()).toBe(200);
    expect(await profile.json()).toMatchObject({ role });
    const result = await request.get('/api/municipal/admin/wards', { headers });
    if (account === 'citizen') {
      expect(result.status()).toBe(403);
      await expect(page.getByRole('button', { name: 'Ward Admin', exact: true })).toHaveCount(0);
    } else {
      expect(result.status()).toBe(200);
      expect((await result.json()).wards).toHaveLength(total);
    }
    if (account === 'ward') {
      await expect(page.getByRole('button', { name: 'Municipal Admin', exact: true })).toHaveCount(0);
      expect((await result.json()).wards[0].wardNumber).toBe(1);
    }
  });
}

test('citizen submits photo evidence, ward resolves the report, and citizen tracks it', async ({ page, request }) => {
  await signIn(page, 'citizen');
  await page.getByRole('button', { name: /Report Issue/ }).click();
  await page.getByRole('combobox', { name: 'Ward Selection' }).selectOption('1');
  await page.getByPlaceholder(/Missed door-to-door pickup/).fill('Fixture missed collection with photo');
  await page.getByPlaceholder(/Describe the waste issue/).fill('The scheduled collection did not arrive on the test road.');
  await page.locator('input[type=file]').setInputFiles({
    name: 'fixture.png',
    mimeType: 'image/png',
    buffer: Buffer.from(portrait, 'base64'),
  });
  await expect(page.getByRole('button', { name: 'Remove photograph' })).toBeVisible();
  const response = page.waitForResponse((result) =>
    new URL(result.url()).pathname === '/api/municipal/issues' && result.request().method() === 'POST'
  );
  await page.getByRole('button', { name: 'Submit Civic Waste Report' }).click();
  const saved = await response;
  expect(saved.status()).toBe(201);
  expect(saved.request().postDataJSON().supportingEvidence.mimeType).toBe('image/png');
  await expect(page.getByRole('heading', { name: 'Report Successfully Submitted' })).toBeVisible();
  const receipt = await saved.json();
  expect(receipt).toHaveProperty('trackingToken');
  await page.getByRole('button', { name: 'Done', exact: true }).click();

  const admin = await headersFor(request, 'municipal');
  const assignment = await request.post(`/api/municipal/issues/${receipt.issueId}/assign`, {
    headers: admin,
    data: { targetStaffEmail: 'ward@example.test', instructions: 'Verify and resolve the missed pickup.' },
  });
  expect(assignment.status()).toBe(200);
  await switchAccount(page, 'ward');
  await page.getByRole('button', { name: 'Stage 3D Full Issue Manager' }).click();
  await page.getByRole('button', { name: /Issue Register/ }).click();
  await page.getByRole('row', { name: /Fixture missed collection with photo/ }).getByRole('button', { name: 'Manage' }).click();
  await expect(page.getByRole('img', { name: 'Submitted waste issue evidence' })).toBeVisible();
  for (const status of ['ACTION_INITIATED', 'RESOLVED']) {
    await page.getByRole('button', { name: 'Update Status', exact: true }).click();
    await page.getByRole('combobox', { name: 'Allowed next status' }).selectOption(status);
    await page.getByPlaceholder(/Operational justification for changing status/).fill('Verified during isolated testing.');
    await page.getByRole('button', { name: 'Confirm Transition' }).click();
    await expect(page.getByRole('heading', { name: 'Transition Issue Status' })).toBeHidden();
  }
  await page.getByRole('button', { name: 'Close issue details' }).click();
  await page.getByRole('button', { name: 'Close modal', exact: true }).click();
  await switchAccount(page, 'citizen');
  await page.getByRole('button', { name: /Track Report ID/ }).click();
  await page.getByRole('button', { name: receipt.issueId, exact: true }).click();
  await page.getByRole('button', { name: 'Track Issue', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Fixture missed collection with photo' })).toBeVisible();
  await expect(page.getByText('Resolved', { exact: true }).first()).toBeVisible();
  await expect(page.getByRole('img', { name: 'Submitted waste issue evidence' })).toHaveCount(0);
});

test('ward calendar opens, selects dates, applies filters and supports Telugu', async ({ page }) => {
  await signIn(page, 'ward');
  await page.getByRole('button', { name: 'Start date' }).click();
  const calendar = page.getByRole('dialog', { name: 'Start date' });
  await expect(calendar).toBeVisible();
  await calendar.getByRole('button', { name: 'Previous month' }).click();
  const filtered = page.waitForRequest((request) => {
    const url = new URL(request.url());
    return url.pathname === '/api/municipal/issues' && url.searchParams.has('startDate');
  });
  await calendar.locator('td[data-day] button').first().click();
  await filtered;
  await expect(calendar).toBeHidden();
  await page.getByRole('button', { name: 'End date' }).click();
  await expect(page.getByRole('dialog', { name: 'End date' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'End date' })).toBeHidden();
  await page.getByRole('combobox', { name: 'Language', exact: true }).selectOption('te');
  await page.getByRole('button', { name: 'ప్రారంభ తేదీ' }).click();
  await expect(page.getByRole('button', { name: 'తదుపరి నెల' })).toBeVisible();
  await page.getByRole('button', { name: 'తేదీ తొలగించండి' }).click();
  await page.reload();
  await expect(page.getByRole('combobox', { name: 'Language', exact: true })).toHaveValue('te');
  await page.getByRole('navigation', { name: 'Workspace Navigation' }).getByRole('button', { name: 'Citizen' }).click();
  await expect(page.getByRole('button', { name: /సమస్య నివేదించండి/ })).toBeVisible();
});

test('admin can assign across wards, ward can resolve only within scope, citizen can track', async ({ request }) => {
  const ward1 = await submitReport(request, 1);
  const ward7 = await submitReport(request, 7);
  const citizen = await headersFor(request, 'citizen');
  const ward = await headersFor(request, 'ward');
  const municipal = await headersFor(request, 'municipal');
  const issueURL = (id: string) => `/api/municipal/issues/${id}`;
  expect((await request.get('/api/municipal/issues', { headers: citizen })).status()).toBe(403);
  const all = await request.get('/api/municipal/issues?municipalityId=dewas-dmc-mp', { headers: municipal });
  expect(all.status()).toBe(200);
  expect((await all.json()).issues.map((issue: { issueId: string }) => issue.issueId))
    .toEqual(expect.arrayContaining([ward1.issueId, ward7.issueId]));
  const scoped = await request.get('/api/municipal/issues', { headers: ward });
  expect(scoped.status()).toBe(200);
  expect((await scoped.json()).issues.every((issue: { wardNumber: number }) => issue.wardNumber === 1)).toBe(true);
  expect((await request.get(issueURL(ward7.issueId), { headers: ward })).status()).toBe(403);

  const assignment = { targetStaffEmail: 'ward@example.test', instructions: 'Verify the missed collection.' };
  expect((await request.post(`${issueURL(ward7.issueId)}/assign`, { headers: ward, data: assignment })).status()).toBe(403);
  expect((await request.post(`${issueURL(ward1.issueId)}/assign`, { headers: municipal, data: assignment })).status()).toBe(200);
  for (const newStatus of ['ACTION_INITIATED', 'RESOLVED']) {
    expect((await request.post(`${issueURL(ward1.issueId)}/transition`, {
      headers: ward, data: { newStatus, justification: 'Test collection completed and verified.' },
    })).status()).toBe(200);
  }
  const tracking = await request.post('/api/municipal/issues/track', {
    data: { issueId: ward1.issueId, trackingToken: ward1.trackingToken },
  });
  expect(tracking.status()).toBe(200);
  expect(await tracking.json()).toMatchObject({ tracking: { currentStatus: 'RESOLVED' } });
});

const sections = {
  ward: ['Dashboard', 'Citizen Reports', 'Worker Observations', 'Verification Queue', 'Corrective Actions', 'Ward Analytics', 'Escalations', 'Establishments'],
  municipal: ['Municipal Dashboard', 'Ward Overview', 'Zone Management', 'Personnel Management', 'Worker Assignments', 'Issue Monitoring', 'Corrective Actions', 'Performance Analytics', 'Reports', 'Administration', 'Establishment Oversight'],
};

for (const account of ['ward', 'municipal'] as const) {
  test(`${account} opens every workspace section`, async ({ page }) => {
    await signIn(page, account);
    const nav = page.getByRole('navigation', { name: account === 'ward' ? 'Ward Administration Navigation' : 'Municipal Administration Navigation' });
    for (const name of sections[account]) {
      await test.step(name, async () => {
        const button = nav.getByRole('button', { name, exact: true });
        await button.click();
        await expect(button).toHaveAttribute('aria-current', 'page');
      });
    }
  });
}

test('citizen can navigate scan, learning, progress and profile screens', async ({ page }) => {
  await signIn(page, 'citizen');
  const nav = page.getByRole('navigation', { name: 'Bottom Navigation' });
  for (const name of ['Open Camera Scan', 'Go to Learn', 'Go to Progress', 'Go to Profile', 'Go to Home']) {
    const button = nav.getByRole('button', { name, exact: true });
    await button.click();
    await expect(button).toHaveAttribute('aria-current', 'page');
  }
});

test('ward corrective-action deadline has a usable calendar', async ({ page }) => {
  await signIn(page, 'ward');
  await page.getByRole('navigation', { name: 'Ward Administration Navigation' })
    .getByRole('button', { name: 'Corrective Actions', exact: true }).click();
  await page.getByRole('button', { name: 'Deadline date' }).click();
  const dialog = page.getByRole('dialog', { name: 'Deadline date' });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Next month' }).click();
  await dialog.locator('td[data-day] button').first().click();
  await expect(dialog).toBeHidden();
});


for (const account of ['citizen', 'ward', 'municipal'] as const) {
  test(`${account} receives exactly the documented privileges`, async ({ request }) => {
    const response = await request.get('/api/municipal/admin/me', { headers: await headersFor(request, account) });
    expect(response.status()).toBe(200);
    const { permissions }: { permissions: string[] } = await response.json();
    expect([...permissions].sort()).toEqual([...expectedPrivileges[account]].sort());
    for (const permission of Object.keys(PERMISSION_DESCRIPTIONS)) {
      await test.step(permission, () => {
        expect(permissions.includes(permission)).toBe(expectedPrivileges[account].includes(permission));
      });
    }
  });
}

test('ward officer can open the issue register date filters', async ({ page }) => {
  await signIn(page, 'ward');
  await page.getByRole('button', { name: 'Stage 3D Full Issue Manager' }).click();
  await page.getByRole('button', { name: /Issue Register/ }).click();
  await page.getByRole('button', { name: 'From date' }).click();
  await expect(page.getByRole('dialog', { name: 'From date' })).toBeVisible();
  await page.getByRole('button', { name: 'Close calendar' }).click();
  await page.getByRole('button', { name: 'To date' }).click();
  await expect(page.getByRole('dialog', { name: 'To date' })).toBeVisible();
});

test('signing out of a staff account removes workspace access before the next sign-in', async ({ page }) => {
  await signIn(page, 'ward');
  const nav = page.getByRole('navigation', { name: 'Workspace Navigation' });
  await nav.getByRole('button', { name: 'Citizen', exact: true }).click();
  await page.getByRole('button', { name: 'Go to Profile' }).click();
  await page.getByRole('button', { name: 'Sign Out', exact: true }).click();
  await expect(nav.getByRole('button', { name: 'Ward Admin', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Sign In with Google' }).click();
  const dialog = page.getByRole('dialog', { name: 'Local test sign-in' });
  await dialog.getByLabel('Username').fill('citizen');
  await dialog.getByLabel('Password').fill(password);
  await dialog.getByRole('button', { name: 'Sign in to test account' }).click();
  await expect(nav.getByRole('button', { name: 'Citizen', exact: true })).toHaveAttribute('aria-current', 'page');
  await expect(nav.getByRole('button', { name: 'Ward Admin', exact: true })).toHaveCount(0);
});


test('the local login endpoint rejects missing or invalid credentials', async ({ request }) => {
  for (const data of [{}, { username: 'ward', password: 'incorrect' }, { username: 'unknown', password }]) {
    expect((await request.post('/__test/login', { data })).status()).toBe(401);
  }
});
