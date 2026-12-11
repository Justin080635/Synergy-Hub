import type {
  AnnouncementRecord,
  AppNotification,
  AttendanceRecord,
  KpiRecord,
  LeaderMemberNote,
  MemberAvailabilityRecord,
  MemberDetails,
  MemberInvite,
  MemberTrainingProgress,
  MinistryContent,
  MinistryUnit,
  RosterEntry,
  RuleRecord,
  ServiceSchedule,
  ShoutOutRecord,
  SopRecord,
  SyncFeedbackRecord,
  SyncUnansweredRecord,
  TaskItem,
  TrainingCompetency,
  UserProfile,
} from '../types/synergy';

export interface WorkspaceCacheSnapshot {
  uid: string;
  role: UserProfile['role'];
  unitId: UserProfile['unitId'];
  unitConfirmed?: boolean;
  updatedAtMs: number;
  units: MinistryUnit[];
  unitsInitializedInDb: boolean;
  ministryContent: MinistryContent;
  services: ServiceSchedule[];
  servicesInitializedInDb: boolean;
  directory: UserProfile[];
  myMemberDetails?: MemberDetails | null;
  memberDetailsByUid?: Record<string, MemberDetails>;
  invites: MemberInvite[];
  rosterEntries: RosterEntry[];
  sops: SopRecord[];
  rules: RuleRecord[];
  tasks: TaskItem[];
  unitKpis: KpiRecord[];
  hodKpis: KpiRecord[];
  announcements?: AnnouncementRecord[];
  leaderNotes?: LeaderMemberNote[];
  notifications?: AppNotification[];
  syncDailyLimit: number;
  syncFeedback: SyncFeedbackRecord[];
  syncUnanswered: SyncUnansweredRecord[];
}

/**
 * Strictly sanitized offline snapshot persisted ONLY for the current signed-in session
 * so Dashboard, My Duties, Roster, SOP library, Checklist, ID card, and My Availability
 * remain viewable offline.
 *
 * SECURITY RULE: Sensitive role-based / private data (HOD KPIs, leader notes,
 * other members' personal details, other members' availability reasons, admin invites,
 * Sync audit logs) is NEVER persisted offline.
 */
export interface OfflineSafeWorkspaceSnapshot {
  uid: string;
  profile: Pick<
    UserProfile,
    | 'uid'
    | 'displayName'
    | 'photoURL'
    | 'role'
    | 'unitId'
    | 'memberCode'
    | 'onboardingComplete'
    | 'rulesAcknowledged'
    | 'unitConfirmed'
    | 'tourCompleted'
    | 'isActive'
    | 'mutedNotificationCategories'
  >;
  updatedAtMs: number;
  units: MinistryUnit[];
  ministryContent: MinistryContent;
  services: ServiceSchedule[];
  rosterEntries: RosterEntry[];
  sops: SopRecord[];
  rules: RuleRecord[];
  tasks: TaskItem[];
  unitKpis: KpiRecord[];
  announcements: AnnouncementRecord[];
  notifications: AppNotification[];
  /** Strictly current user's own availability records — never teammates' private reasons */
  myAvailability: MemberAvailabilityRecord[];
  /** Strictly current user's own attendance history */
  myAttendance: AttendanceRecord[];
  /** Non-PII unit competency catalog */
  trainingCompetencies: TrainingCompetency[];
  /** Strictly current user's own training progress */
  myTrainingProgress: MemberTrainingProgress[];
  /** Unit/department shout-outs feed (no private member details) */
  shoutOuts: ShoutOutRecord[];
}

export const DEFAULT_WORKSPACE_CACHE_TTL_MS = 45_000;
export const OFFLINE_WORKSPACE_STORAGE_KEY = 'synergy_offline_workspace_v1';

const USER_LOCAL_STORAGE_PREFIXES = [
  'synergy_offline_workspace_',
  'synergy_offline_queue_',
  'synergy_id_card_',
  'synergy_sync_steps_',
  'synergy_read_notifs_',
  'synergy_muted_notifs_',
  'synergy_onboarding_draft_',
  'synergy_pwa_install_',
  'synergy_pwa_push_',
];

const workspaceMemoryCache = new Map<string, WorkspaceCacheSnapshot>();

export function buildWorkspaceCacheKey(
  uid: string,
  role: UserProfile['role'],
  unitId: UserProfile['unitId'],
  unitConfirmed: boolean = true,
): string {
  return `${uid}::${role}::${unitId || 'none'}::${unitConfirmed ? 'confirmed' : 'pending'}`;
}

export function getCachedWorkspace(
  uid: string,
  role: UserProfile['role'],
  unitId: UserProfile['unitId'],
  unitConfirmed: boolean = true,
): WorkspaceCacheSnapshot | null {
  const key = buildWorkspaceCacheKey(uid, role, unitId, unitConfirmed);
  return workspaceMemoryCache.get(key) ?? null;
}

export function setCachedWorkspace(snapshot: WorkspaceCacheSnapshot): void {
  const key = buildWorkspaceCacheKey(
    snapshot.uid,
    snapshot.role,
    snapshot.unitId,
    snapshot.unitConfirmed !== false,
  );
  workspaceMemoryCache.set(key, snapshot);
}

export function isWorkspaceCacheStale(
  snapshot: WorkspaceCacheSnapshot | null,
  nowMs: number = Date.now(),
  ttlMs: number = DEFAULT_WORKSPACE_CACHE_TTL_MS,
): boolean {
  if (!snapshot) return true;
  return nowMs - snapshot.updatedAtMs >= ttlMs;
}

/**
 * Strips all sensitive role-based and private collections before saving a lightweight
 * offline snapshot of the current signed-in member's Dashboard, My Duties, Roster,
 * SOP library, Checklist, ID card, and My Availability.
 */
export function buildOfflineSafeSnapshot(
  profile: UserProfile,
  data: {
    units: MinistryUnit[];
    ministryContent: MinistryContent;
    services: ServiceSchedule[];
    rosterEntries: RosterEntry[];
    sops: SopRecord[];
    rules: RuleRecord[];
    tasks: TaskItem[];
    unitKpis: KpiRecord[];
    announcements: AnnouncementRecord[];
    notifications: AppNotification[];
    memberAvailability?: MemberAvailabilityRecord[];
    attendanceRecords?: AttendanceRecord[];
    trainingCompetencies?: TrainingCompetency[];
    memberTrainingProgress?: MemberTrainingProgress[];
    shoutOuts?: ShoutOutRecord[];
  },
  updatedAtMs: number = Date.now(),
): OfflineSafeWorkspaceSnapshot {
  return {
    uid: profile.uid,
    profile: {
      uid: profile.uid,
      displayName: profile.displayName,
      photoURL: profile.photoURL,
      role: profile.role,
      unitId: profile.unitId,
      memberCode: profile.memberCode,
      onboardingComplete: profile.onboardingComplete,
      rulesAcknowledged: profile.rulesAcknowledged,
      unitConfirmed: profile.unitConfirmed,
      tourCompleted: profile.tourCompleted,
      isActive: profile.isActive,
      mutedNotificationCategories: profile.mutedNotificationCategories ?? [],
    },
    updatedAtMs,
    units: data.units.slice(0, 8),
    ministryContent: data.ministryContent,
    services: data.services.slice(0, 12),
    rosterEntries: data.rosterEntries.slice(0, 120),
    sops: data.sops.slice(0, 80),
    rules: data.rules.slice(0, 40),
    tasks: data.tasks.slice(0, 120),
    // Strictly unit-level KPIs only (never HOD / leadership KPIs)
    unitKpis: data.unitKpis
      .filter((k) => k.ownerLevel === 'unit' && k.visibility === 'unit')
      .slice(0, 40),
    announcements: data.announcements.slice(0, 30),
    notifications: data.notifications.slice(0, 40),
    // Strictly own availability only — never teammates' private reasons
    myAvailability: (data.memberAvailability ?? [])
      .filter((a) => a.userId === profile.uid)
      .slice(0, 40),
    // Strictly own attendance history
    myAttendance: (data.attendanceRecords ?? [])
      .filter((a) => a.userId === profile.uid)
      .slice(0, 40),
    // Public competency catalog scoped to member's unit (or all units for leaders)
    trainingCompetencies: (data.trainingCompetencies ?? [])
      .filter((c) =>
        profile.role === 'admin' || profile.role === 'hod'
          ? true
          : c.unitId === profile.unitId,
      )
      .slice(0, 40),
    // Strictly own training progress
    myTrainingProgress: (data.memberTrainingProgress ?? [])
      .filter((p) => p.userId === profile.uid)
      .slice(0, 40),
    shoutOuts: (data.shoutOuts ?? []).slice(0, 30),
  };
}

export function saveOfflineWorkspaceSnapshot(snapshot: OfflineSafeWorkspaceSnapshot): void {
  if (typeof window === 'undefined') return;
  try {
    const serialized = JSON.stringify(snapshot);
    window.sessionStorage.setItem(OFFLINE_WORKSPACE_STORAGE_KEY, serialized);
    window.localStorage.setItem(OFFLINE_WORKSPACE_STORAGE_KEY, serialized);
  } catch {
    // Storage quota exceeded or blocked — keep in-memory cache intact
  }
}

export function readOfflineWorkspaceSnapshot(
  expectedUid?: string,
): OfflineSafeWorkspaceSnapshot | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw =
      window.sessionStorage.getItem(OFFLINE_WORKSPACE_STORAGE_KEY) ||
      window.localStorage.getItem(OFFLINE_WORKSPACE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<OfflineSafeWorkspaceSnapshot> | null;
    if (!parsed || typeof parsed !== 'object' || !parsed.uid || !parsed.profile) {
      return null;
    }
    if (expectedUid && parsed.uid !== expectedUid) {
      return null;
    }
    return parsed as OfflineSafeWorkspaceSnapshot;
  } catch {
    return null;
  }
}

export function clearWorkspaceCache(uid?: string): void {
  if (!uid) {
    workspaceMemoryCache.clear();
    return;
  }
  for (const key of workspaceMemoryCache.keys()) {
    if (key.startsWith(`${uid}::`)) {
      workspaceMemoryCache.delete(key);
    }
  }
}

/**
 * Clears ALL cached session & offline workspace data (in-memory, sessionStorage,
 * localStorage user keys) on sign-out so zero role-based or member data survives logout.
 */
export function clearAllOfflineCaches(): void {
  workspaceMemoryCache.clear();
  if (typeof window === 'undefined') return;

  try {
    window.sessionStorage.removeItem(OFFLINE_WORKSPACE_STORAGE_KEY);
    for (let i = window.sessionStorage.length - 1; i >= 0; i -= 1) {
      const key = window.sessionStorage.key(i);
      if (key && USER_LOCAL_STORAGE_PREFIXES.some((prefix) => key.startsWith(prefix))) {
        window.sessionStorage.removeItem(key);
      }
    }
  } catch {
    // Non-fatal
  }

  try {
    window.localStorage.removeItem(OFFLINE_WORKSPACE_STORAGE_KEY);
    for (let i = window.localStorage.length - 1; i >= 0; i -= 1) {
      const key = window.localStorage.key(i);
      if (key && USER_LOCAL_STORAGE_PREFIXES.some((prefix) => key.startsWith(prefix))) {
        window.localStorage.removeItem(key);
      }
    }
  } catch {
    // Non-fatal
  }
}
