import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  DEFAULT_UNITS,
  canAccessAdminPanel,
  canAccessNavTab,
  canAssignRole,
  canAssignUnit,
  canDeactivateMember,
  canEditKpi,
  canManageMembers,
  canManageRosterForUnit,
  canManageRules,
  canManageSopForUnit,
  canViewKpi,
  generateMemberCode,
  getAllowedAdminSubTabs,
  resolveBootstrappedRole,
  sanitizeDisplayName,
} from './permissions';

test('canonical ministry units define exactly the four required units', () => {
  assert.equal(DEFAULT_UNITS.length, 4);
  assert.deepEqual(
    DEFAULT_UNITS.map((u) => u.name),
    ['Console', 'Maintenance & Electrical', 'Audio Editing', 'Quality Control'],
  );
});

test('strict HOD KPI visibility: visible to admin, hod, unit_head; never to members', () => {
  assert.equal(canViewKpi('admin', '', 'hod', ''), true);
  assert.equal(canViewKpi('hod', '', 'hod', ''), true);
  assert.equal(canViewKpi('unit_head', 'console', 'hod', ''), true);
  assert.equal(canViewKpi('member', 'console', 'hod', ''), false);
  assert.equal(canViewKpi('member', '', 'hod', ''), false);
});

test('strict unit KPI visibility: archived KPIs hidden from members; active scoped to own unit', () => {
  assert.equal(canViewKpi('member', 'console', 'unit', 'console', false), true);
  assert.equal(canViewKpi('member', 'console', 'unit', 'console', true), false);
  assert.equal(canViewKpi('member', 'console', 'unit', 'quality-control', false), false);
  assert.equal(canViewKpi('unit_head', 'console', 'unit', 'console', true), true);
  assert.equal(canViewKpi('unit_head', 'console', 'unit', 'audio-editing', false), false);
  assert.equal(canViewKpi('hod', '', 'unit', 'audio-editing', true), true);
  assert.equal(canViewKpi('admin', '', 'unit', 'maintenance-electrical', true), true);
});

test('strict KPI edit permissions: unit_head restricted to own unit KPIs; members always denied', () => {
  assert.equal(canEditKpi('admin', '', 'hod', ''), true);
  assert.equal(canEditKpi('hod', '', 'hod', ''), true);
  assert.equal(canEditKpi('unit_head', 'console', 'hod', ''), false);
  assert.equal(canEditKpi('unit_head', 'console', 'unit', 'console'), true);
  assert.equal(canEditKpi('unit_head', 'console', 'unit', 'quality-control'), false);
  assert.equal(canEditKpi('member', 'console', 'unit', 'console'), false);
});

test('Phase 3 Admin Panel access, SOP/Rule management, Roster scoping, and deactivation boundaries', () => {
  assert.equal(canAccessAdminPanel('admin'), true);
  assert.equal(canAccessAdminPanel('hod'), true);
  assert.equal(canAccessAdminPanel('unit_head'), true);
  assert.equal(canAccessAdminPanel('member'), false);

  assert.deepEqual(getAllowedAdminSubTabs('member'), []);
  assert.deepEqual(getAllowedAdminSubTabs('unit_head'), ['overview', 'rosters', 'library', 'kpis', 'members']);
  assert.deepEqual(getAllowedAdminSubTabs('admin'), ['overview', 'rosters', 'library', 'kpis', 'members', 'content', 'sync']);

  assert.equal(canManageRules('admin'), true);
  assert.equal(canManageRules('hod'), true);
  assert.equal(canManageRules('unit_head'), false);
  assert.equal(canManageRules('member'), false);

  assert.equal(canManageSopForUnit('unit_head', 'console', 'console'), true);
  assert.equal(canManageSopForUnit('unit_head', 'console', 'all'), false);
  assert.equal(canManageSopForUnit('unit_head', 'console', 'quality-control'), false);
  assert.equal(canManageSopForUnit('member', 'console', 'console'), false);

  assert.equal(canManageRosterForUnit('unit_head', 'console', 'console'), true);
  assert.equal(canManageRosterForUnit('unit_head', 'console', 'audio-editing'), false);
  assert.equal(canManageRosterForUnit('member', 'console', 'console'), false);

  assert.equal(canManageMembers('admin'), true);
  assert.equal(canManageMembers('hod'), true);
  assert.equal(canManageMembers('unit_head'), false);

  assert.equal(canDeactivateMember('admin', 'uid-admin', 'uid-member'), true);
  assert.equal(canDeactivateMember('admin', 'uid-admin', 'uid-admin'), false);
  assert.equal(canDeactivateMember('hod', 'uid-hod', 'uid-member'), false);
});

test('role assignment boundaries prevent privilege escalation', () => {
  assert.equal(canAssignRole('admin', 'member', 'hod'), true);
  assert.equal(canAssignRole('admin', 'hod', 'admin'), true);
  assert.equal(canAssignRole('hod', 'member', 'unit_head'), true);
  assert.equal(canAssignRole('hod', 'unit_head', 'member'), true);
  assert.equal(canAssignRole('hod', 'member', 'admin'), false);
  assert.equal(canAssignRole('hod', 'admin', 'member'), false);
  assert.equal(canAssignRole('unit_head', 'member', 'unit_head'), false);
  assert.equal(canAssignRole('member', 'member', 'admin'), false);
});

test('unit assignment prevents unit-hopping by members after initial selection', () => {
  assert.equal(canAssignUnit('member', true, ''), true);
  assert.equal(canAssignUnit('member', true, 'console'), false);
  assert.equal(canAssignUnit('member', false, ''), false);
  assert.equal(canAssignUnit('hod', false, 'console'), true);
  assert.equal(canAssignUnit('admin', false, 'console'), true);
});

test('navigation visibility gates Admin Panel and Team & Roles strictly to leadership roles', () => {
  assert.equal(canAccessNavTab('admin', 'admin'), true);
  assert.equal(canAccessNavTab('hod', 'admin'), true);
  assert.equal(canAccessNavTab('unit_head', 'admin'), true);
  assert.equal(canAccessNavTab('member', 'admin'), false);
  assert.equal(canAccessNavTab('member', 'team'), false);
  assert.equal(canAccessNavTab('member', 'dashboard'), true);
});

test('bootstrapped admin resolution requires verified matching email', () => {
  assert.equal(resolveBootstrappedRole(BOOTSTRAPPED_ADMIN_EMAIL, true), 'admin');
  assert.equal(resolveBootstrappedRole(BOOTSTRAPPED_ADMIN_EMAIL, false), 'member');
  assert.equal(resolveBootstrappedRole('someone@example.com', true), 'member');
});

test('payload sanitizers enforce blueprint constraints', () => {
  const code = generateMemberCode('user_abc12345');
  assert.match(code, /^DCN-[A-Z0-9\-]+$/);
  assert.equal(sanitizeDisplayName('   '), 'Team Member');
  assert.equal(sanitizeDisplayName('A'.repeat(140)).length, 100);
});
