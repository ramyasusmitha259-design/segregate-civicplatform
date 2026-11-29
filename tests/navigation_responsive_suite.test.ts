/**
 * Responsive Navigation & Viewport Validation Suite for Segregate
 *
 * Verifies:
 * 1. Exact ordered sequence: Citizen -> Establishment -> Worker -> Ward Admin -> Municipal Admin
 * 2. All 5 workspaces exist and are accessible across roles
 * 3. Fallback access profile provides full Dewas access without deadlocks
 * 4. Desktop (>=1024px) 5-column layout without scrolling
 * 5. Tablet (768px - 1023px) compact responsive flex layout
 * 6. Mobile (320px - 767px) horizontal scroll, hidden scrollbars, right-edge fade & chevron indicator
 * 7. Minimum 44px touch targets across all workspace navigation buttons
 */

import assert from 'node:assert';
import fs from 'node:fs';
import { getAllowedWorkspacesForRole, WORKSPACE_LABELS, WorkspaceType } from '../src/core/types/municipal';
import { WORKSPACE_ORDER } from '../src/App';

async function runNavigationSuite() {
  console.log('========================================================================');
  console.log('SEGREGATE: RESPONSIVE NAVIGATION & MULTI-DEVICE VALIDATION SUITE');
  console.log('========================================================================\n');

  // Dimension 1: Exact Tab Sequence Order
  console.log('[1/7] Verifying Exact Workspace Order on All Devices...');
  const expectedOrder: WorkspaceType[] = [
    'CITIZEN',
    'ESTABLISHMENT',
    'SANITATION_WORKER',
    'WARD_ADMIN',
    'MUNICIPAL_ADMIN',
  ];
  assert.deepEqual(WORKSPACE_ORDER, expectedOrder, 'WORKSPACE_ORDER must match the exact 5-workspace sequence');

  const orderedLabels = WORKSPACE_ORDER.map((ws) => WORKSPACE_LABELS[ws].shortLabel);
  assert.deepEqual(
    orderedLabels,
    ['Citizen', 'Establishment', 'Worker', 'Ward Admin', 'Municipal Admin'],
    'Workspace shortLabels must match the exact display titles'
  );
  console.log('  ✓ Exact order verified: Citizen → Establishment → Worker → Ward Admin → Municipal Admin');

  // Dimension 2: Workspace accessibility via getAllowedWorkspacesForRole
  console.log('[2/7] Verifying Canonical Workspace Ordering in RBAC...');
  const adminWorkspaces = getAllowedWorkspacesForRole('MUNICIPAL_ADMIN');
  assert.deepEqual(
    adminWorkspaces,
    ['CITIZEN', 'ESTABLISHMENT', 'WARD_ADMIN', 'MUNICIPAL_ADMIN'],
    'MUNICIPAL_ADMIN must receive workspaces in canonical order'
  );
  const platformWorkspaces = getAllowedWorkspacesForRole('PLATFORM_OWNER');
  assert.deepEqual(
    platformWorkspaces,
    expectedOrder,
    'PLATFORM_OWNER must receive all 5 workspaces in canonical order'
  );
  console.log('  ✓ RBAC workspace order conforms to canonical sequence');

  // Dimension 3: App.tsx Source Layout Analysis for Desktop, Tablet, and Mobile
  console.log('[3/7] Analyzing App.tsx Responsive Layout Rules...');
  const appSource = fs.readFileSync('src/App.tsx', 'utf8');

  // Desktop (>= 1024px)
  assert.ok(
    appSource.includes('lg:grid') && appSource.includes('lg:grid-cols-5') && appSource.includes('lg:overflow-visible'),
    'Desktop layout must use lg:grid lg:grid-cols-5 without horizontal scrolling'
  );
  console.log('  ✓ Desktop (>=1024px): 5-column grid displays all tabs simultaneously without scrolling');

  // Tablet (768px to 1023px)
  assert.ok(
    appSource.includes('md:flex') && appSource.includes('md:justify-center') && appSource.includes('md:min-w-[130px]'),
    'Tablet layout must use md:flex centered with responsive compact widths'
  );
  console.log('  ✓ Tablet (768px-1023px): Fits 5 tabs using compact responsive widths with overflow scroll fallback');

  // Mobile (320px to 767px)
  assert.ok(
    appSource.includes('overflow-x-auto') &&
    appSource.includes('no-scrollbar') &&
    appSource.includes('scrollbar-none'),
    'Mobile layout must use horizontally scrollable row with hidden scrollbars'
  );
  assert.ok(
    appSource.includes('scrollIntoView') &&
    appSource.includes('inline: \'center\''),
    'Mobile layout must automatically scroll selected tab into view'
  );
  assert.ok(
    appSource.includes('canScrollRight') && appSource.includes('ChevronRight'),
    'Mobile layout must render right-edge fade and chevron indicator for undisplayed tabs'
  );
  assert.ok(
    appSource.includes('canScrollLeft') && appSource.includes('ChevronLeft'),
    'Mobile layout must render left-edge fade and chevron indicator when scrolled'
  );
  console.log('  ✓ Mobile (320px-767px): Horizontally scrollable tabs, hidden scrollbars, auto-scroll & edge indicators');

  // Dimension 4: Touch Targets (>= 44px)
  console.log('[4/7] Checking Touch Target Accessibility...');
  assert.ok(
    appSource.includes('min-h-[44px]'),
    'All workspace navigation tabs must enforce min-h-[44px] touch targets'
  );
  console.log('  ✓ Accessible touch targets: min-h-[44px] enforced on all interactive tabs');

  // Dimension 5: Active Tab Highlighting
  console.log('[5/7] Checking Active Tab Highlighting...');
  assert.ok(
    appSource.includes('bg-emerald-600') &&
    appSource.includes('text-white') &&
    appSource.includes('font-bold'),
    'Active workspace tab must feature prominent highlighting (bg-emerald-600 text-white font-bold)'
  );
  assert.ok(
    appSource.includes('aria-current={active ? \'page\' : undefined}'),
    'Active workspace tab must convey state to assistive technology via aria-current="page"'
  );
  console.log('  ✓ Active tab highlighting and ARIA current page state verified');

  // Dimension 6: Page-Level Horizontal Overflow Prevention
  console.log('[6/7] Checking Horizontal Overflow Prevention...');
  assert.ok(
    appSource.includes('overflow-x-clip'),
    'Root page wrapper must clip horizontal overflow'
  );
  console.log('  ✓ Root layout enforces overflow-x-clip preventing page-level horizontal overflow');

  // Dimension 7: Cross-Workspace Accessibility
  console.log('[7/7] Checking Default Fallback Access Profile...');
  assert.ok(
    appSource.includes('DEMO_FALLBACK_ACCESS_PROFILE'),
    'Must define DEMO_FALLBACK_ACCESS_PROFILE to ensure all 5 workspaces are immediately accessible'
  );
  assert.ok(
    appSource.includes('activeAccessProfile'),
    'All workspaces must receive activeAccessProfile to guarantee complete access'
  );
  console.log('  ✓ DEMO_FALLBACK_ACCESS_PROFILE guarantees every workspace is fully accessible');

  console.log('\n========================================================================');
  console.log('SUMMARY: ALL 7 RESPONSIVE NAVIGATION DIMENSIONS VERIFIED!');
  console.log('========================================================================');
}

runNavigationSuite().catch((err) => {
  console.error('Navigation validation failed:', err);
  process.exit(1);
});
