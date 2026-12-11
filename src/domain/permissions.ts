import type {
  AdminSubTabId,
  AnnouncementTargetUnit,
  AssignableUnitId,
  KpiOwnerLevel,
  MinistryUnit,
  NavTabId,
  NotificationCategory,
  PermissionMatrixRow,
  SopUnitScope,
  UnitSlug,
  UserRole,
} from '../types/synergy';

export const ALL_NOTIFICATION_CATEGORIES: readonly NotificationCategory[] = [
  'duty_assigned',
  'duty_reminder',
  'announcement',
  'unit_confirmed',
  'kpi_updated',
  'action_verify',
] as const;

export const NOTIFICATION_CATEGORY_META: Record<
  NotificationCategory,
  { label: string; description: string }
> = {
  duty_assigned: {
    label: 'New duty assigned',
    description: 'When you are scheduled or reassigned to a service duty.',
  },
  duty_reminder: {
    label: 'Setup reminders (24h & 2h)',
    description: 'Helpful reminders 24 hours and 2 hours before your setup call time.',
  },
  announcement: {
    label: 'Team announcements',
    description: 'Updates posted by your Unit Head or Head of Department.',
  },
  unit_confirmed: {
    label: 'Unit confirmation',
    description: 'When leadership confirms or updates your unit placement.',
  },
  kpi_updated: {
    label: 'KPI updates',
    description: 'When a unit or department KPI target or progress value is updated.',
  },
  action_verify: {
    label: 'Action point check-ins',
    description: 'When an issue you raised is marked Done and needs your verification.',
  },
};

export const BOOTSTRAPPED_ADMIN_EMAIL = 'uzoobu123@gmail.com';

export const CANONICAL_UNIT_SLUGS: readonly UnitSlug[] = [
  'console',
  'maintenance-electrical',
  'audio-editing',
  'quality-control',
] as const;

export const CANONICAL_ROLES: readonly UserRole[] = [
  'admin',
  'hod',
  'unit_head',
  'member',
] as const;

export const ROLE_LABELS: Record<UserRole, string> = {
  admin: 'Admin',
  hod: 'Head of Department',
  unit_head: 'Unit Head',
  member: 'Member',
};

export const ROLE_DESCRIPTIONS: Record<UserRole, string> = {
  admin: 'Full governance across all roles, units, rosters, SOPs, rules, KPIs, and security settings.',
  hod: 'Manages department rosters, SOPs, rules, unit assignments, and both HOD and unit KPIs.',
  unit_head: 'Leads one technical unit, manages its roster/tasks/SOPs, views HOD KPIs, and edits own unit KPIs.',
  member: 'Belongs to one technical unit, views personal duties, packing lists, tasks, SOPs, and own unit KPIs.',
};

export const DEFAULT_UNITS: readonly MinistryUnit[] = [
  {
    id: 'console',
    slug: 'console',
    name: 'Console',
    description:
      'Front-of-house digital mixing, stage monitor routing, broadcast audio bus mixing, and live gain staging.',
    leadUserId: '',
    leadName: 'Unassigned',
    standardSetupMinutesBefore: 90,
    packingVenueDefault: 'Main Auditorium Tech Store — Rack Bay A',
  },
  {
    id: 'maintenance-electrical',
    slug: 'maintenance-electrical',
    name: 'Maintenance & Electrical',
    description:
      'Power distribution, stage cabling, generator changeover coordination, microphone battery prep, and gear repair.',
    leadUserId: '',
    leadName: 'Unassigned',
    standardSetupMinutesBefore: 120,
    packingVenueDefault: 'Equipment Vault — Electrical & Cabling Cage',
  },
  {
    id: 'audio-editing',
    slug: 'audio-editing',
    name: 'Audio Editing',
    description:
      'Multitrack capture verification, sermon mastering, noise cleanup, archival indexing, and podcast/media exports.',
    leadUserId: '',
    leadName: 'Unassigned',
    standardSetupMinutesBefore: 60,
    packingVenueDefault: 'Media Edit Suite — Desk 2',
  },
  {
    id: 'quality-control',
    slug: 'quality-control',
    name: 'Quality Control',
    description:
      'Pre-service soundcheck sign-off, livestream audio/video loudness audits, setup checklists, and SOP compliance.',
    leadUserId: '',
    leadName: 'Unassigned',
    standardSetupMinutesBefore: 75,
    packingVenueDefault: 'Control Booth — QC Inspection Station',
  },
] as const;

export const PERMISSION_MATRIX: readonly PermissionMatrixRow[] = [
  {
    capability: 'Admin Panel Access',
    admin: 'Full panel',
    hod: 'Full panel',
    unit_head: 'Own unit only',
    member: 'Strictly hidden',
  },
  {
    capability: 'Manage Members & Roles',
    admin: 'Invite, roles, deactivate',
    hod: 'Member & Unit Head',
    unit_head: 'Read team directory',
    member: 'Own unit teammates',
  },
  {
    capability: 'Service Rosters & Packing',
    admin: 'All units (Upload & CRUD)',
    hod: 'All units (Upload & CRUD)',
    unit_head: 'Own unit (Upload & CRUD)',
    member: 'Own duties & unit view',
  },
  {
    capability: 'SOPs & Department Rules',
    admin: 'Publish SOPs & Rules',
    hod: 'Publish SOPs & Rules',
    unit_head: 'Own unit SOPs only',
    member: 'Read & search',
  },
  {
    capability: 'HOD-Level KPIs',
    admin: 'View, edit & archive',
    hod: 'View, edit & archive',
    unit_head: 'View only',
    member: 'Strictly hidden',
  },
  {
    capability: 'Unit-Level KPIs',
    admin: 'All units (edit & archive)',
    hod: 'All units (edit & archive)',
    unit_head: 'Own unit (edit & archive)',
    member: 'Own unit (active only)',
  },
];

export function isValidUnitSlug(value: string): value is UnitSlug {
  return (CANONICAL_UNIT_SLUGS as readonly string[]).includes(value);
}

export function isValidRole(value: string): value is UserRole {
  return (CANONICAL_ROLES as readonly string[]).includes(value);
}

export function isLeadershipRole(role: UserRole): boolean {
  return role === 'admin' || role === 'hod' || role === 'unit_head';
}

export function isAdminOrHodRole(role: UserRole): boolean {
  return role === 'admin' || role === 'hod';
}

export function getUnitById(
  unitId: AssignableUnitId,
  units: readonly MinistryUnit[] = DEFAULT_UNITS,
): MinistryUnit | null {
  if (!unitId) return null;
  return units.find((u) => u.id === unitId) ?? null;
}

export function getUnitName(
  unitId: AssignableUnitId | 'all',
  units: readonly MinistryUnit[] = DEFAULT_UNITS,
): string {
  if (unitId === 'all') return 'All units';
  if (!unitId) return 'Unassigned';
  return getUnitById(unitId, units)?.name ?? 'Unassigned';
}

export function isMemberUnitConfirmed(
  role: UserRole,
  unitConfirmed: boolean | undefined,
): boolean {
  if (isLeadershipRole(role)) return true;
  return unitConfirmed !== false;
}

export function canAccessUnitRostersAndKpis(
  role: UserRole,
  unitConfirmed: boolean | undefined,
): boolean {
  if (isLeadershipRole(role)) return true;
  return unitConfirmed !== false;
}

export function canManageMinistryContent(role: UserRole): boolean {
  return role === 'admin' || role === 'hod';
}

export function canConfirmNewMember(
  actorRole: UserRole,
  actorUnitId: AssignableUnitId,
  targetUnitId: AssignableUnitId,
  targetRole: UserRole,
): boolean {
  if (targetRole !== 'member') return false;
  if (actorRole === 'admin' || actorRole === 'hod') return true;
  if (actorRole === 'unit_head') {
    return Boolean(actorUnitId) && actorUnitId === targetUnitId;
  }
  return false;
}

/**
 * Mirrors Firestore rule `canReadKpi`:
 * - HOD KPIs: visible ONLY to admin, hod, unit_head. Never to members.
 * - Unit KPIs: visible to that unit's confirmed members (active only), its unit_head, hod, admin.
 */
export function canViewKpi(
  actorRole: UserRole,
  actorUnitId: AssignableUnitId,
  kpiOwnerLevel: KpiOwnerLevel,
  kpiUnitId: AssignableUnitId,
  isArchived: boolean = false,
  actorUnitConfirmed: boolean = true,
): boolean {
  if (kpiOwnerLevel === 'hod') {
    return isLeadershipRole(actorRole);
  }
  if (!kpiUnitId || !isValidUnitSlug(kpiUnitId)) {
    return false;
  }
  if (actorRole === 'admin' || actorRole === 'hod') {
    return true;
  }
  if (actorRole === 'unit_head') {
    return actorUnitId === kpiUnitId;
  }
  return actorUnitConfirmed && actorUnitId === kpiUnitId && !isArchived;
}

/**
 * Mirrors Firestore KPI write & archive permissions:
 * - Admin & HOD: can input/archive both HOD and unit KPIs.
 * - Unit Head: can input/archive ONLY unit-level KPIs for their own assigned unit.
 * - Member: never allowed.
 */
export function canEditKpi(
  actorRole: UserRole,
  actorUnitId: AssignableUnitId,
  kpiOwnerLevel: KpiOwnerLevel,
  kpiUnitId: AssignableUnitId,
): boolean {
  if (actorRole === 'admin' || actorRole === 'hod') {
    return true;
  }
  if (actorRole === 'unit_head') {
    return (
      kpiOwnerLevel === 'unit' &&
      Boolean(kpiUnitId) &&
      isValidUnitSlug(kpiUnitId) &&
      actorUnitId === kpiUnitId
    );
  }
  return false;
}

export function canManageRosterForUnit(
  actorRole: UserRole,
  actorUnitId: AssignableUnitId,
  targetUnitId: UnitSlug,
): boolean {
  if (actorRole === 'admin' || actorRole === 'hod') return true;
  if (actorRole === 'unit_head') return actorUnitId === targetUnitId;
  return false;
}

export function canManageSopForUnit(
  actorRole: UserRole,
  actorUnitId: AssignableUnitId,
  targetScope: SopUnitScope,
): boolean {
  if (actorRole === 'admin' || actorRole === 'hod') return true;
  if (actorRole === 'unit_head') {
    return targetScope !== 'all' && actorUnitId === targetScope;
  }
  return false;
}

export function canManageRules(actorRole: UserRole): boolean {
  return actorRole === 'admin' || actorRole === 'hod';
}

export function canManageMembers(actorRole: UserRole): boolean {
  return actorRole === 'admin' || actorRole === 'hod';
}

export function canDeactivateMember(
  actorRole: UserRole,
  actorUid: string,
  targetUid: string,
): boolean {
  return actorRole === 'admin' && actorUid !== targetUid;
}

export function canAccessAdminPanel(role: UserRole): boolean {
  return isLeadershipRole(role);
}

export function getAllowedAdminSubTabs(role: UserRole): AdminSubTabId[] {
  if (role === 'admin' || role === 'hod') {
    return ['overview', 'rosters', 'library', 'kpis', 'members', 'content', 'sync'];
  }
  if (role === 'unit_head') {
    return ['overview', 'rosters', 'library', 'kpis', 'members'];
  }
  return [];
}

/**
 * Mirrors Firestore `users/{userId}` update role boundaries.
 */
export function canAssignRole(
  actorRole: UserRole,
  targetCurrentRole: UserRole,
  nextRole: UserRole,
): boolean {
  if (actorRole === 'admin') {
    return isValidRole(nextRole);
  }
  if (actorRole === 'hod') {
    const manageable: readonly UserRole[] = ['member', 'unit_head'];
    return manageable.includes(targetCurrentRole) && manageable.includes(nextRole);
  }
  return false;
}

/**
 * Mirrors Firestore `users/{userId}` unit assignment guard:
 * Prevents members from hopping units after assignment to snoop other units' KPIs.
 */
export function canAssignUnit(
  actorRole: UserRole,
  isSelf: boolean,
  targetCurrentUnitId: AssignableUnitId,
): boolean {
  if (actorRole === 'admin' || actorRole === 'hod') {
    return true;
  }
  if (isSelf && targetCurrentUnitId === '') {
    return true;
  }
  return false;
}

export function canAccessNavTab(role: UserRole, tab: NavTabId): boolean {
  if (tab === 'admin' || tab === 'team') {
    return isLeadershipRole(role);
  }
  if (tab === 'settings') {
    return role === 'admin' || role === 'hod';
  }
  return true;
}

export function generateMemberCode(uid: string): string {
  const cleaned = uid.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  const suffix = (cleaned.slice(0, 6) || 'MEMBER').padEnd(6, '0');
  return `DCN-${suffix}`;
}

export function sanitizeDisplayName(raw: string): string {
  const trimmed = raw.trim().replace(/\s+/g, ' ');
  if (!trimmed) return 'Team Member';
  return trimmed.slice(0, 100);
}

export function sanitizePhone(raw: string): string {
  return raw.trim().slice(0, 32);
}

export function sanitizePhotoUrl(raw: string | null | undefined): string {
  if (!raw) return '';
  return raw.trim().slice(0, 500);
}

export function resolveBootstrappedRole(
  email: string | null | undefined,
  emailVerified: boolean,
): UserRole {
  if (
    emailVerified &&
    typeof email === 'string' &&
    email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL
  ) {
    return 'admin';
  }
  return 'member';
}

export function canViewUnitHeadDashboard(role: UserRole): boolean {
  return role === 'unit_head';
}

export function canViewHodDashboard(role: UserRole): boolean {
  return role === 'hod' || role === 'admin';
}

/**
 * Mirrors Firestore `announcements` read rule:
 * - Admin & HOD: all announcements.
 * - Unit Head: announcements targeting 'all' or their own unit.
 * - Member: announcements targeting 'all' or their own unit (confirmed unit or 'all').
 */
export function canReadAnnouncement(
  actorRole: UserRole,
  actorUnitId: AssignableUnitId,
  targetUnits: readonly AnnouncementTargetUnit[],
  actorUnitConfirmed: boolean = true,
): boolean {
  if (actorRole === 'admin' || actorRole === 'hod') return true;
  if (targetUnits.includes('all')) return true;
  if (!actorUnitId || !isValidUnitSlug(actorUnitId)) return false;
  if (actorRole === 'unit_head') return targetUnits.includes(actorUnitId);
  return actorUnitConfirmed && targetUnits.includes(actorUnitId);
}

/**
 * Mirrors Firestore `announcements` write rule:
 * - Admin & HOD: can target ['all'] or any non-empty subset of valid unit slugs.
 * - Unit Head: can ONLY target their own assigned unit ([actorUnitId]).
 * - Member: never allowed.
 */
export function canWriteAnnouncement(
  actorRole: UserRole,
  actorUnitId: AssignableUnitId,
  targetUnits: readonly AnnouncementTargetUnit[],
): boolean {
  if (targetUnits.length === 0) return false;
  if (actorRole === 'admin' || actorRole === 'hod') {
    return targetUnits.every((t) => t === 'all' || isValidUnitSlug(t));
  }
  if (actorRole === 'unit_head') {
    return (
      Boolean(actorUnitId) &&
      isValidUnitSlug(actorUnitId) &&
      targetUnits.length === 1 &&
      targetUnits[0] === actorUnitId
    );
  }
  return false;
}

/**
 * Mirrors Firestore `leaderMemberNotes` read/write rule:
 * - Admin & HOD: all units.
 * - Unit Head: strictly their own unit only.
 * - Member: NEVER allowed.
 */
export function canAccessLeaderNotesForUnit(
  actorRole: UserRole,
  actorUnitId: AssignableUnitId,
  targetUnitId: UnitSlug,
): boolean {
  if (actorRole === 'admin' || actorRole === 'hod') return true;
  if (actorRole === 'unit_head') {
    return Boolean(actorUnitId) && actorUnitId === targetUnitId;
  }
  return false;
}

export function canReadMemberChecklistOversight(
  actorRole: UserRole,
  actorUnitId: AssignableUnitId,
  targetUnitId: UnitSlug,
): boolean {
  return canAccessLeaderNotesForUnit(actorRole, actorUnitId, targetUnitId);
}

