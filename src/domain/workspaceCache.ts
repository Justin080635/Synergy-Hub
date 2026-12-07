import type {
  AnnouncementRecord,
  AppNotification,
  KpiRecord,
  LeaderMemberNote,
  MemberDetails,
  MemberInvite,
  MinistryContent,
  MinistryUnit,
  RosterEntry,
  RuleRecord,
  ServiceSchedule,
  SopRecord,
  SyncFeedbackRecord,
  SyncUnansweredRecord,
  TaskItem,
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

export const DEFAULT_WORKSPACE_CACHE_TTL_MS = 45_000;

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
