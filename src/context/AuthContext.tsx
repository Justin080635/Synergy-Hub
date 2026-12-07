import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  ALL_NOTIFICATION_CATEGORIES,
  CANONICAL_ROLES,
  CANONICAL_UNIT_SLUGS,
  DEFAULT_UNITS,
  canAccessLeaderNotesForUnit,
  canAccessUnitRostersAndKpis,
  canAssignRole,
  canAssignUnit,
  canConfirmNewMember,
  canDeactivateMember,
  canEditKpi,
  canManageMinistryContent,
  canManageRosterForUnit,
  canManageRules,
  canManageSopForUnit,
  canReadAnnouncement,
  canWriteAnnouncement,
  generateMemberCode,
  getUnitName,
  isLeadershipRole,
  isValidRole,
  resolveBootstrappedRole,
  sanitizeDisplayName,
  sanitizePhone,
  sanitizePhotoUrl,
} from '../domain/permissions';
import {
  appendKpiHistory,
  computeSetupReminderNotifications,
  filterVisibleAnnouncements,
  filterVisibleNotifications,
} from '../domain/oversight';
import {
  DEFAULT_MINISTRY_CONTENT,
  clampOnboardingStep,
  clearOnboardingDraft,
  loadLocalAvatarPhoto,
  mergeMinistryContent,
  saveLocalAvatarPhoto,
  saveLocalMemberVerification,
} from '../domain/onboarding';
import { DEFAULT_SERVICES, slugifyServiceName } from '../domain/schedule';
import { buildPhase2SeedDataset } from '../domain/seedData';
import {
  DEFAULT_SYNC_DAILY_LIMIT,
  clampDailyLimit,
} from '../domain/syncRetrieval';
import {
  clearWorkspaceCache,
  getCachedWorkspace,
  isWorkspaceCacheStale,
  setCachedWorkspace,
} from '../domain/workspaceCache';
import {
  OperationType,
  auth,
  db,
  googleProvider,
  handleFirestoreError,
} from '../lib/firebase';
import {
  setPreviewSyncDailyLimit,
  syncAdminDailyLimitToServer,
} from '../lib/syncApi';
import {
  sanitizeMemberDetailsInput,
  scopeMemberDetailsForViewer,
} from '../domain/memberDetails';
import type {
  AnnouncementRecord,
  AnnouncementTargetUnit,
  AppNotification,
  AssignableUnitId,
  KpiOwnerLevel,
  KpiRecord,
  LeaderMemberNote,
  MemberDetails,
  MemberInvite,
  MemberType,
  MinistryContent,
  MinistryUnit,
  NavTabId,
  NotificationAudience,
  NotificationCategory,
  RosterEntry,
  RuleCategory,
  RuleRecord,
  ServiceSchedule,
  SopRecord,
  SopUnitScope,
  SyncFeedbackRecord,
  SyncUnansweredRecord,
  TaskItem,
  UnitSlug,
  UserPrivateInfo,
  UserProfile,
  UserRole,
} from '../types/synergy';

export interface SaveRosterInput {
  id?: string;
  date: string;
  serviceName: string;
  unitId: UnitSlug;
  dutyRole: string;
  assignedUserId: string;
  assignedUserName: string;
  packingItems: string[];
  packingTime: string;
  packingVenue: string;
  setupLocation: string;
  setupTime: string;
  notes: string;
}

export interface SaveSopInput {
  id?: string;
  title: string;
  unitId: SopUnitScope;
  version: string;
  summary: string;
  fileUrl: string;
  fileName: string;
  storagePath?: string;
  extractedText: string;
}

export interface SaveRuleInput {
  id?: string;
  title: string;
  category: RuleCategory;
  unitId: SopUnitScope;
  version: string;
  content: string;
  fileUrl?: string;
  fileName?: string;
  storagePath?: string;
  orderIndex: number;
  isActive: boolean;
}

export interface SaveKpiInput {
  id?: string;
  title: string;
  description: string;
  target: string;
  currentValue: string;
  unitOfMeasure: string;
  ownerLevel: KpiOwnerLevel;
  ownerName: string;
  unitId: AssignableUnitId;
  period: string;
  isArchived?: boolean;
}

export interface InviteMemberInput {
  displayName: string;
  email: string;
  role: UserRole;
  unitId: AssignableUnitId;
}

export interface SaveMemberDetailsInput {
  preferredName: string;
  birthdayDay: number;
  birthdayMonth: number;
  birthdayYear: number;
  memberType: MemberType;
  academicDepartment: string;
  course: string;
  level: string;
  hostel: string;
  hobbies: string[];
  skills: string[];
}

interface AuthContextValue {
  authReady: boolean;
  loading: boolean;
  authTransitioning: boolean;
  firebaseUser: User | null;
  profile: UserProfile | null;
  privateInfo: UserPrivateInfo | null;
  myMemberDetails: MemberDetails | null;
  memberDetailsByUid: Record<string, MemberDetails>;
  units: MinistryUnit[];
  unitsInitializedInDb: boolean;
  ministryContent: MinistryContent;
  services: ServiceSchedule[];
  servicesInitializedInDb: boolean;
  directory: UserProfile[];
  invites: MemberInvite[];
  rosterEntries: RosterEntry[];
  sops: SopRecord[];
  rules: RuleRecord[];
  tasks: TaskItem[];
  unitKpis: KpiRecord[];
  hodKpis: KpiRecord[];
  announcements: AnnouncementRecord[];
  leaderNotes: LeaderMemberNote[];
  notifications: AppNotification[];
  readNotificationIds: string[];
  unreadNotificationCount: number;
  mutedNotificationCategories: NotificationCategory[];
  browserPushEnabled: boolean;
  syncDailyLimit: number;
  syncFeedback: SyncFeedbackRecord[];
  syncUnanswered: SyncUnansweredRecord[];
  tourOpen: boolean;
  isPreviewMode: boolean;
  previewNowOverrideMs: number | null;
  authError: string | null;
  actionFeedback: { type: 'success' | 'error'; message: string } | null;
  clearFeedback: () => void;
  notify: (type: 'success' | 'error', message: string) => void;
  signInWithGoogle: () => Promise<void>;
  signOutUser: () => Promise<void>;
  refreshWorkspaceData: () => Promise<void>;
  revalidateWorkspaceQuietly: () => void;
  selectInitialUnit: (unitId: UnitSlug) => Promise<void>;
  updateOwnProfile: (payload: { displayName: string; phone: string }) => Promise<void>;
  saveMemberDetails: (
    payload: SaveMemberDetailsInput,
    phone?: string,
  ) => Promise<boolean>;
  updateOwnPhoto: (photoDataUrl: string) => Promise<void>;
  saveOnboardingProgress: (
    step: number,
    patch?: {
      displayName?: string;
      unitId?: AssignableUnitId;
      photoURL?: string;
      rulesAcknowledged?: boolean;
    },
  ) => Promise<void>;
  completeOnboarding: (payload: {
    displayName: string;
    unitId: UnitSlug;
    birthdayDay: number;
    birthdayMonth: number;
    birthdayYear: number;
    memberType: MemberType;
    academicDepartment: string;
    course: string;
    level: string;
    hostel: string;
    hobbies: string[];
    skills: string[];
    phone: string;
    photoURL: string;
    rulesAcknowledged: boolean;
  }) => Promise<boolean>;
  confirmOrReassignMemberUnit: (
    targetUserId: string,
    unitId: UnitSlug,
  ) => Promise<void>;
  saveMinistryContent: (
    next: Omit<MinistryContent, 'id' | 'updatedBy' | 'updatedAt'>,
  ) => Promise<boolean>;
  openTour: () => void;
  closeTour: () => void;
  completeAppTour: () => Promise<void>;
  initializeUnitsInFirestore: () => Promise<void>;
  updateUnitDetails: (
    unitId: UnitSlug,
    updates: {
      description: string;
      standardSetupMinutesBefore: number;
      packingVenueDefault: string;
      leadUserId?: string;
      leadName?: string;
    },
  ) => Promise<void>;
  updateMemberAccess: (
    targetUserId: string,
    updates: { role: UserRole; unitId: AssignableUnitId },
  ) => Promise<void>;
  inviteOrAddMember: (input: InviteMemberInput) => Promise<boolean>;
  toggleMemberActive: (targetUserId: string, nextActive: boolean) => Promise<void>;
  saveRosterEntry: (input: SaveRosterInput) => Promise<boolean>;
  saveRosterEntriesBatch: (inputs: SaveRosterInput[]) => Promise<boolean>;
  deleteRosterEntry: (entryId: string) => Promise<void>;
  saveSop: (input: SaveSopInput) => Promise<boolean>;
  deleteSop: (sopId: string) => Promise<void>;
  saveRuleDoc: (input: SaveRuleInput) => Promise<boolean>;
  deleteRuleDoc: (ruleId: string) => Promise<void>;
  saveKpi: (input: SaveKpiInput) => Promise<boolean>;
  quickUpdateKpiValue: (kpiId: string, nextValue: string) => Promise<boolean>;
  toggleArchiveKpi: (kpiId: string, archived: boolean) => Promise<void>;
  deleteKpi: (kpiId: string) => Promise<void>;
  createAnnouncement: (input: {
    title: string;
    message: string;
    targetUnits: AnnouncementTargetUnit[];
    eventDate?: string;
  }) => Promise<boolean>;
  deleteAnnouncement: (announcementId: string) => Promise<void>;
  addLeaderMemberNote: (input: {
    memberId: string;
    unitId: UnitSlug;
    content: string;
  }) => Promise<boolean>;
  deleteLeaderMemberNote: (noteId: string) => Promise<void>;
  markNotificationRead: (notificationId: string) => void;
  markAllNotificationsRead: () => void;
  toggleNotificationCategoryMute: (category: NotificationCategory) => Promise<void>;
  requestBrowserPushPermission: () => Promise<boolean>;
  toggleTaskDone: (taskId: string) => Promise<void>;
  saveSyncStepsToChecklist: (input: {
    eventKey: string;
    eventLabel: string;
    steps: Array<{
      id: string;
      text: string;
      time?: string;
      done: boolean;
    }>;
  }) => Promise<void>;
  saveServiceSchedule: (
    service: Omit<ServiceSchedule, 'id' | 'createdAt' | 'updatedAt'> & { id?: string },
  ) => Promise<void>;
  deleteServiceSchedule: (serviceId: string) => Promise<void>;
  seedPhase2SampleData: () => Promise<void>;
  submitSyncFeedback: (input: {
    question: string;
    answer: string;
    rating: 'up' | 'down';
    sourceLabels: string[];
  }) => Promise<void>;
  logSyncUnanswered: (question: string) => Promise<void>;
  resolveSyncUnanswered: (logId: string, resolved: boolean) => Promise<void>;
  updateSyncDailyLimit: (nextLimit: number) => Promise<boolean>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function readReadNotificationIds(uid: string): string[] {
  if (typeof window === 'undefined' || !uid) return [];
  try {
    const raw = window.localStorage.getItem(`synergy_read_notifs_${uid}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function writeReadNotificationIds(uid: string, ids: string[]): void {
  if (typeof window === 'undefined' || !uid) return;
  try {
    window.localStorage.setItem(
      `synergy_read_notifs_${uid}`,
      JSON.stringify(Array.from(new Set(ids)).slice(-120)),
    );
  } catch {
    // Non-fatal
  }
}

function readLocalMutedCategories(uid: string): NotificationCategory[] {
  if (typeof window === 'undefined' || !uid) return [];
  try {
    const raw = window.localStorage.getItem(`synergy_muted_notifs_${uid}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((x): x is NotificationCategory =>
      (ALL_NOTIFICATION_CATEGORIES as readonly string[]).includes(String(x)),
    );
  } catch {
    return [];
  }
}

function writeLocalMutedCategories(uid: string, cats: NotificationCategory[]): void {
  if (typeof window === 'undefined' || !uid) return;
  try {
    window.localStorage.setItem(`synergy_muted_notifs_${uid}`, JSON.stringify(cats));
  } catch {
    // Non-fatal
  }
}

function maybeTriggerBrowserPush(title: string, body: string): void {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  try {
    if (window.Notification.permission === 'granted') {
      new window.Notification(title, { body });
    }
  } catch {
    // Graceful fallback when browser blocks Notification constructor
  }
}

function syncChecklistStorageKey(uid: string): string {
  return `synergy_sync_steps_${uid}`;
}

function readSavedSyncChecklistTasks(uid: string): TaskItem[] {
  if (typeof window === 'undefined' || !uid) return [];
  try {
    const raw = window.localStorage.getItem(syncChecklistStorageKey(uid));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (t): t is TaskItem =>
        Boolean(t) &&
        typeof t === 'object' &&
        typeof (t as TaskItem).id === 'string' &&
        typeof (t as TaskItem).title === 'string',
    );
  } catch {
    return [];
  }
}

function writeSavedSyncChecklistTasks(uid: string, items: TaskItem[]): void {
  if (typeof window === 'undefined' || !uid) return;
  try {
    window.localStorage.setItem(syncChecklistStorageKey(uid), JSON.stringify(items.slice(0, 40)));
  } catch {
    // Non-fatal storage quota error
  }
}

function mergeWithSavedSyncTasks(uid: string, baseTasks: TaskItem[]): TaskItem[] {
  const saved = readSavedSyncChecklistTasks(uid);
  if (saved.length === 0) return baseTasks;
  const byId = new Map<string, TaskItem>();
  for (const t of baseTasks) byId.set(t.id, t);
  for (const s of saved) byId.set(s.id, s);
  return Array.from(byId.values());
}

const PREVIEW_NEW_USER_STORAGE_KEY = 'synergy_preview_new_user_state';
const DEMO_AUTH_SESSION_KEY = 'synergy_demo_auth_signed_in';

interface PersistedPreviewNewUserState {
  displayName: string;
  unitId: AssignableUnitId;
  phone: string;
  photoURL: string;
  onboardingComplete: boolean;
  onboardingStep: number;
  rulesAcknowledged: boolean;
  unitConfirmed: boolean;
  tourCompleted: boolean;
  memberDetails?: MemberDetails | null;
}

function loadPreviewNewUserState(): PersistedPreviewNewUserState | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(PREVIEW_NEW_USER_STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as PersistedPreviewNewUserState;
  } catch {
    return null;
  }
}

function savePreviewNewUserState(state: PersistedPreviewNewUserState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PREVIEW_NEW_USER_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Non-fatal
  }
}

function isDemoAuthSignedIn(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.sessionStorage.getItem(DEMO_AUTH_SESSION_KEY) === '1';
  } catch {
    return false;
  }
}

function setDemoAuthSignedIn(active: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    if (active) {
      window.sessionStorage.setItem(DEMO_AUTH_SESSION_KEY, '1');
    } else {
      window.sessionStorage.removeItem(DEMO_AUTH_SESSION_KEY);
    }
  } catch {
    // Non-fatal
  }
}

function readPreviewParams(): {
  active: boolean;
  demoAuthNew: boolean;
  role: UserRole;
  unitId: AssignableUnitId;
  nowMs: number | null;
  newUser: boolean;
  existingIncomplete: boolean;
  unconfirmed: boolean;
} {
  if (typeof window === 'undefined') {
    return {
      active: false,
      demoAuthNew: false,
      role: 'admin',
      unitId: 'console',
      nowMs: null,
      newUser: false,
      existingIncomplete: false,
      unconfirmed: false,
    };
  }
  const params = new URLSearchParams(window.location.search);
  const demoAuthNewParam = params.get('demoAuth') === 'new';
  if (params.get('resetDemo') === '1') {
    try {
      window.localStorage.removeItem(PREVIEW_NEW_USER_STORAGE_KEY);
      window.localStorage.removeItem('synergy_onboarding_draft_preview-new-member-01');
      window.sessionStorage.removeItem(DEMO_AUTH_SESSION_KEY);
    } catch {
      // Non-fatal
    }
  }
  const demoAuthSessionActive = isDemoAuthSignedIn();
  const autostart = params.get('autostart') === '1';
  const existingIncomplete = autostart && params.get('existingIncomplete') === '1';
  const newUser = autostart
    ? params.get('newUser') === '1'
    : demoAuthNewParam || demoAuthSessionActive;
  const unconfirmed = autostart && params.get('unconfirmed') === '1';
  const requestedRole =
    newUser || existingIncomplete ? 'member' : (params.get('role') ?? 'member');
  const role: UserRole = isValidRole(requestedRole) ? requestedRole : 'member';
  const requestedUnit =
    params.get('unit') ?? (newUser || existingIncomplete ? '' : 'console');
  const unitId: AssignableUnitId = (CANONICAL_UNIT_SLUGS as readonly string[]).includes(
    requestedUnit,
  )
    ? (requestedUnit as UnitSlug)
    : newUser || existingIncomplete
      ? ''
      : 'console';
  const rawNow = params.get('now');
  let nowMs: number | null = null;
  if (autostart && rawNow) {
    const parsed = Date.parse(rawNow);
    if (Number.isFinite(parsed)) {
      nowMs = parsed;
    }
  }
  return {
    active: autostart || demoAuthSessionActive,
    demoAuthNew: demoAuthNewParam,
    role,
    unitId,
    nowMs,
    newUser,
    existingIncomplete,
    unconfirmed,
  };
}

function createPreviewState(
  role: UserRole,
  unitId: AssignableUnitId,
  nowMs: number | null,
  options: {
    newUser?: boolean;
    existingIncomplete?: boolean;
    unconfirmed?: boolean;
  } = {},
) {
  const nowDate = nowMs ? new Date(nowMs) : new Date();
  const nowIso = nowDate.toISOString();
  const savedNewUser = options.newUser ? loadPreviewNewUserState() : null;

  const effectiveUnitId: AssignableUnitId = options.newUser
    ? (savedNewUser?.unitId ?? '')
    : options.existingIncomplete
      ? ''
      : unitId;
  const effectiveUnitConfirmed =
    role !== 'member'
      ? true
      : options.newUser
        ? Boolean(savedNewUser?.unitConfirmed)
        : options.unconfirmed
          ? false
          : true;
  const effectiveOnboardingComplete = options.newUser
    ? Boolean(savedNewUser?.onboardingComplete)
    : true;
  const effectiveTourCompleted = options.newUser
    ? Boolean(savedNewUser?.tourCompleted)
    : true;

  const previewUid = options.newUser
    ? 'preview-new-member-01'
    : options.existingIncomplete
      ? 'preview-existing-incomplete-01'
      : role === 'admin'
        ? 'preview-admin-01'
        : role === 'hod'
          ? 'preview-hod-01'
          : role === 'unit_head'
            ? effectiveUnitId === 'console'
              ? 'preview-uh-console'
              : effectiveUnitId === 'maintenance-electrical'
                ? 'sample-member-electrical'
                : `preview-uh-${effectiveUnitId || 'unit'}`
            : 'sample-member-console';

  const localPhoto = loadLocalAvatarPhoto(previewUid);

  const profile: UserProfile = {
    uid: previewUid,
    displayName: options.newUser
      ? (savedNewUser?.displayName || 'Adaeze Nwankwo')
      : options.existingIncomplete
        ? 'Femi Ogunleye'
        : role === 'admin'
          ? 'Samuel Adeyemi'
          : role === 'hod'
            ? 'Grace Okafor'
            : role === 'unit_head'
              ? effectiveUnitId === 'console'
                ? 'Seun Babalola'
                : 'Chidi Nwosu'
              : 'Tobi Adebayo',
    photoURL: localPhoto || (options.newUser ? (savedNewUser?.photoURL || '') : ''),
    role,
    unitId: effectiveUnitId,
    memberCode: options.newUser
      ? 'DCN-NEW408'
      : options.existingIncomplete
        ? 'DCN-EXT219'
        : role === 'admin'
          ? 'DCN-ADM001'
          : role === 'hod'
            ? 'DCN-HOD002'
            : role === 'unit_head'
              ? effectiveUnitId === 'console'
                ? 'DCN-CON201'
                : 'DCN-MNT204'
              : 'DCN-CON101',
    onboardingComplete: effectiveOnboardingComplete,
    onboardingStep: options.newUser
      ? (savedNewUser?.onboardingStep ?? 1)
      : options.existingIncomplete
        ? 5
        : 7,
    rulesAcknowledged: options.newUser
      ? Boolean(savedNewUser?.rulesAcknowledged)
      : options.existingIncomplete
        ? false
        : true,
    unitConfirmed: effectiveUnitConfirmed,
    tourCompleted: effectiveTourCompleted,
    mutedNotificationCategories: [],
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const privateInfo: UserPrivateInfo = {
    uid: profile.uid,
    email: options.newUser
      ? 'adaeze.nwankwo@gmail.com'
      : options.existingIncomplete
        ? 'femi.ogunleye@gmail.com'
        : 'tech.ministry@dcn.org',
    phone: options.newUser ? (savedNewUser?.phone || '') : '+234 803 450 2219',
    updatedAt: nowIso,
  };

  const seed = buildPhase2SeedDataset(
    { uid: profile.uid, displayName: profile.displayName, unitId: profile.unitId },
    nowDate,
    DEFAULT_SERVICES,
  );

  // Sample newly onboarded members waiting for confirmation (visible to Admin, HOD, and matching Unit Head ONLY)
  const pendingSampleMembers: UserProfile[] = [
    {
      uid: 'sample-pending-new-1',
      displayName: 'Kemi Balogun',
      photoURL: '',
      role: 'member',
      unitId: 'maintenance-electrical',
      memberCode: 'DCN-NEW311',
      onboardingComplete: true,
      onboardingStep: 7,
      rulesAcknowledged: true,
      unitConfirmed: false,
      tourCompleted: true,
      isActive: true,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      uid: 'sample-pending-new-2',
      displayName: 'David Ojo',
      photoURL: '',
      role: 'member',
      unitId: 'console',
      memberCode: 'DCN-NEW312',
      onboardingComplete: true,
      onboardingStep: 7,
      rulesAcknowledged: true,
      unitConfirmed: false,
      tourCompleted: true,
      isActive: true,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  ];

  const directoryMap = new Map<string, UserProfile>();
  directoryMap.set(profile.uid, profile);
  for (const m of [...seed.sampleMembers, ...pendingSampleMembers]) {
    if (!directoryMap.has(m.uid)) {
      directoryMap.set(m.uid, m);
    }
  }
  const fullDirectory = Array.from(directoryMap.values()).sort((a, b) =>
    a.displayName.localeCompare(b.displayName),
  );

  const canReadUnitData = canAccessUnitRostersAndKpis(
    profile.role,
    profile.unitConfirmed,
  );

  // Strict Phase 6 isolation: unit_head ONLY sees their own unit's members
  const visibleDirectory =
    role === 'admin' || role === 'hod'
      ? fullDirectory
      : role === 'unit_head' && profile.unitId
        ? fullDirectory.filter((m) => m.unitId === profile.unitId)
        : canReadUnitData && profile.unitId
          ? fullDirectory.filter((m) => m.unitId === profile.unitId)
          : [profile];

  const visibleRoster = !canReadUnitData
    ? []
    : role === 'admin' || role === 'hod'
      ? seed.rosterEntries
      : role === 'unit_head'
        ? seed.rosterEntries.filter((r) => r.unitId === profile.unitId)
        : seed.rosterEntries.filter(
            (r) => r.assignedUserId === profile.uid || r.unitId === profile.unitId,
          );

  const visibleUnitKpis = !canReadUnitData
    ? []
    : role === 'admin' || role === 'hod'
      ? seed.unitKpis
      : role === 'unit_head'
        ? seed.unitKpis.filter((k) => k.unitId === profile.unitId)
        : seed.unitKpis.filter((k) => k.unitId === profile.unitId && !k.isArchived);

  const visibleHodKpis = isLeadershipRole(role) ? seed.hodKpis : [];

  const visibleSops =
    role === 'admin' || role === 'hod'
      ? seed.sops
      : seed.sops.filter(
          (s) => s.unitId === 'all' || (profile.unitId && s.unitId === profile.unitId),
        );

  const visibleRules =
    role === 'admin' || role === 'hod'
      ? seed.rules
      : seed.rules.filter((r) => r.isActive);

  // Strict Phase 6 isolation: members ONLY see their own tasks; unit_head sees own unit tasks; admin/hod see all tasks
  const visibleTasks = !canReadUnitData
    ? []
    : role === 'admin' || role === 'hod'
      ? seed.tasks
      : role === 'unit_head'
        ? seed.tasks.filter((t) => t.unitId === profile.unitId)
        : seed.tasks.filter((t) => t.assignedUserId === profile.uid);

  const visibleAnnouncements = filterVisibleAnnouncements(seed.announcements, profile);

  // Strict Phase 6 isolation: members NEVER receive leader notes; unit_head ONLY receives own unit notes
  const visibleLeaderNotes =
    role === 'admin' || role === 'hod'
      ? seed.leaderNotes
      : role === 'unit_head' && profile.unitId
        ? seed.leaderNotes.filter((n) => n.unitId === profile.unitId)
        : [];

  const visibleNotifications = seed.notifications;

  const visibleInvites = role === 'admin' ? seed.invites : [];

  const visibleSyncFeedback: SyncFeedbackRecord[] =
    role === 'admin' || role === 'hod'
      ? [
          {
            id: 'fb-preview-1',
            userId: 'sample-member-console',
            userName: 'Tobi Adebayo',
            userRole: 'member',
            unitId: 'console',
            question: 'What should I pack?',
            answer: 'Pack the Behringer Wing console, S32 stage box, 4x wireless mics, ATH-M50x headphones, and talkback mic.',
            rating: 'up',
            sourceLabels: ['The Experience Roster'],
            createdAt: nowIso,
          },
        ]
      : [];

  const visibleSyncUnanswered: SyncUnansweredRecord[] =
    role === 'admin' || role === 'hod'
      ? [
          {
            id: 'unanswered-preview-1',
            userId: 'sample-member-editing',
            userName: 'Damilola Eze',
            userRole: 'member',
            unitId: 'audio-editing',
            question: 'Where are the spare USB-C adapters stored when Desk 2 is locked?',
            resolved: false,
            createdAt: nowIso,
            updatedAt: nowIso,
          },
        ]
      : [];

  const allSeedDetails: MemberDetails[] = [...seed.memberDetails];
  if (savedNewUser?.memberDetails) {
    allSeedDetails.push(savedNewUser.memberDetails);
  }
  if (!allSeedDetails.some((d) => d.uid === profile.uid) && !options.newUser && !options.existingIncomplete) {
    allSeedDetails.push({
      uid: profile.uid,
      unitId: profile.unitId,
      preferredName: profile.displayName,
      birthdayDay: 12,
      birthdayMonth: 5,
      birthdayYear: 1994,
      memberType: 'professional',
      academicDepartment: '',
      course: '',
      level: '',
      hostel: '',
      hobbies: ['Music', 'Reading'],
      skills: ['Event planning', 'Sound engineering'],
      updatedAt: nowIso,
    });
  }

  // STRICT PRIVACY SCOPING:
  // - Regular member receives ONLY their own details (never teammates').
  // - Unit head receives ONLY members in their own unit.
  // - HOD and Admin receive all.
  const visibleMemberDetailsByUid = scopeMemberDetailsForViewer(profile, allSeedDetails);
  const myMemberDetails = visibleMemberDetailsByUid[profile.uid] ?? null;

  return {
    profile,
    privateInfo,
    myMemberDetails,
    memberDetailsByUid: visibleMemberDetailsByUid,
    units: seed.units,
    ministryContent: DEFAULT_MINISTRY_CONTENT,
    services: seed.services,
    directory: visibleDirectory,
    invites: visibleInvites,
    rosterEntries: visibleRoster,
    sops: visibleSops,
    rules: visibleRules,
    tasks: visibleTasks,
    unitKpis: visibleUnitKpis,
    hodKpis: visibleHodKpis,
    announcements: visibleAnnouncements,
    leaderNotes: visibleLeaderNotes,
    notifications: visibleNotifications,
    syncDailyLimit: DEFAULT_SYNC_DAILY_LIMIT,
    syncFeedback: visibleSyncFeedback,
    syncUnanswered: visibleSyncUnanswered,
  };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const previewConfig = useMemo(() => readPreviewParams(), []);
  const [demoSessionActive, setDemoSessionActive] = useState<boolean>(
    previewConfig.active,
  );
  const isLocalPreview = previewConfig.active || demoSessionActive;
  const [authReady, setAuthReady] = useState(
    !previewConfig.active && previewConfig.demoAuthNew,
  );
  const [loading, setLoading] = useState(
    previewConfig.active || !previewConfig.demoAuthNew,
  );
  const [authTransitioning, setAuthTransitioning] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [privateInfo, setPrivateInfo] = useState<UserPrivateInfo | null>(null);
  const [myMemberDetails, setMyMemberDetails] = useState<MemberDetails | null>(null);
  const [memberDetailsByUid, setMemberDetailsByUid] = useState<Record<string, MemberDetails>>({});
  const [units, setUnits] = useState<MinistryUnit[]>([...DEFAULT_UNITS]);
  const [unitsInitializedInDb, setUnitsInitializedInDb] = useState(false);
  const [ministryContent, setMinistryContent] = useState<MinistryContent>(
    DEFAULT_MINISTRY_CONTENT,
  );
  const [services, setServices] = useState<ServiceSchedule[]>([...DEFAULT_SERVICES]);
  const [servicesInitializedInDb, setServicesInitializedInDb] = useState(false);
  const [directory, setDirectory] = useState<UserProfile[]>([]);
  const [invites, setInvites] = useState<MemberInvite[]>([]);
  const [rosterEntries, setRosterEntries] = useState<RosterEntry[]>([]);
  const [sops, setSops] = useState<SopRecord[]>([]);
  const [rules, setRules] = useState<RuleRecord[]>([]);
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [unitKpis, setUnitKpis] = useState<KpiRecord[]>([]);
  const [hodKpis, setHodKpis] = useState<KpiRecord[]>([]);
  const [announcements, setAnnouncements] = useState<AnnouncementRecord[]>([]);
  const [leaderNotes, setLeaderNotes] = useState<LeaderMemberNote[]>([]);
  const [rawNotifications, setRawNotifications] = useState<AppNotification[]>([]);
  const [readNotificationIds, setReadNotificationIds] = useState<string[]>([]);
  const [mutedNotificationCategories, setMutedNotificationCategories] = useState<
    NotificationCategory[]
  >([]);
  const [browserPushEnabled, setBrowserPushEnabled] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) return false;
    return window.Notification.permission === 'granted';
  });
  const [syncDailyLimit, setSyncDailyLimit] = useState<number>(DEFAULT_SYNC_DAILY_LIMIT);
  const [syncFeedback, setSyncFeedback] = useState<SyncFeedbackRecord[]>([]);
  const [syncUnanswered, setSyncUnanswered] = useState<SyncUnansweredRecord[]>([]);
  const [tourOpen, setTourOpen] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [actionFeedback, setActionFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const clearFeedback = useCallback(() => setActionFeedback(null), []);
  const notify = useCallback((type: 'success' | 'error', message: string) => {
    setActionFeedback({ type, message });
  }, []);

  const syncMemberVerificationDoc = useCallback(
    async (
      targetProfile: Pick<
        UserProfile,
        'uid' | 'memberCode' | 'displayName' | 'unitId' | 'role' | 'unitConfirmed'
      >,
      unitList: readonly MinistryUnit[] = DEFAULT_UNITS,
      writeFirestore = false,
    ) => {
      if (!targetProfile.memberCode) return;
      const code = targetProfile.memberCode.trim().toUpperCase();
      const unitName = getUnitName(targetProfile.unitId, [...unitList]);
      const isConfirmed =
        targetProfile.role !== 'member' || targetProfile.unitConfirmed !== false;
      const status: 'active' | 'pending' = isConfirmed ? 'active' : 'pending';
      const nowIso = new Date().toISOString();

      saveLocalMemberVerification({
        memberCode: code,
        displayName: targetProfile.displayName,
        unitId: targetProfile.unitId,
        unitName,
        status,
        updatedAt: nowIso,
      });

      if (!writeFirestore) return;
      try {
        await setDoc(
          doc(db, 'memberVerifications', code),
          {
            memberCode: code,
            uid: targetProfile.uid,
            displayName: targetProfile.displayName.slice(0, 100),
            unitId: targetProfile.unitId,
            unitName: unitName.slice(0, 80),
            status,
            updatedAt: serverTimestamp(),
          },
          { merge: true },
        );
      } catch {
        // Non-fatal: local cache keeps card QR functional offline
      }
    },
    [],
  );

  const emitNotification = useCallback(
    async (input: {
      category: NotificationCategory;
      title: string;
      body: string;
      audience: NotificationAudience;
      targetUserId?: string;
      targetUnitId?: '' | 'all' | UnitSlug;
      linkTab?: NavTabId;
      relatedId?: string;
    }) => {
      if (!profile) return;
      const notifId = `notif-${input.category}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      const nowIso = new Date().toISOString();
      const record: AppNotification = {
        id: notifId,
        category: input.category,
        title: input.title.trim().slice(0, 140),
        body: input.body.trim().slice(0, 400),
        audience: input.audience,
        recipientUserId: (input.targetUserId ?? '').slice(0, 128),
        targetUnitId: input.targetUnitId ?? '',
        linkTab: input.linkTab ?? 'dashboard',
        createdBy: profile.uid,
        createdAt: nowIso,
      };

      setRawNotifications((prev) => [record, ...prev]);

      if (
        browserPushEnabled &&
        !mutedNotificationCategories.includes(record.category)
      ) {
        maybeTriggerBrowserPush(record.title, record.body);
      }

      if (previewConfig.active) return;

      try {
        await setDoc(doc(db, 'notifications', notifId), {
          category: record.category,
          title: record.title,
          body: record.body,
          audience: record.audience,
          recipientUserId: record.recipientUserId,
          targetUnitId: record.targetUnitId,
          linkTab: record.linkTab,
          createdBy: record.createdBy,
          createdAt: serverTimestamp(),
        });
      } catch {
        // Non-fatal notification delivery
      }
    },
    [browserPushEnabled, mutedNotificationCategories, previewConfig.active, profile],
  );

  const loadWorkspaceCollections = useCallback(async (activeProfile: UserProfile) => {
    const isAdminOrHod = activeProfile.role === 'admin' || activeProfile.role === 'hod';
    const canReadUnitData = canAccessUnitRostersAndKpis(
      activeProfile.role,
      activeProfile.unitConfirmed,
    );

    // 0. Ministry Content (Onboarding Vision, Mission & Unit Introductions)
    try {
      const contentSnap = await getDoc(doc(db, 'ministryContent', 'default'));
      if (contentSnap.exists()) {
        setMinistryContent(
          mergeMinistryContent(contentSnap.data() as Partial<MinistryContent>),
        );
      } else {
        setMinistryContent(DEFAULT_MINISTRY_CONTENT);
      }
    } catch {
      setMinistryContent(DEFAULT_MINISTRY_CONTENT);
    }

    // 1. Units
    try {
      const unitsQuery = query(
        collection(db, 'units'),
        where('slug', 'in', [...CANONICAL_UNIT_SLUGS]),
        limit(10),
      );
      const unitsSnap = await getDocs(unitsQuery);
      const persistedMap = new Map<string, MinistryUnit>();
      unitsSnap.forEach((docSnap) => {
        const data = docSnap.data() as MinistryUnit;
        persistedMap.set(docSnap.id, { ...data, isPersisted: true });
      });

      const mergedUnits: MinistryUnit[] = DEFAULT_UNITS.map((baseUnit) => {
        const stored = persistedMap.get(baseUnit.id);
        return stored ? stored : { ...baseUnit, isPersisted: false };
      });
      setUnits(mergedUnits);
      setUnitsInitializedInDb(persistedMap.size === DEFAULT_UNITS.length);
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'units');
    }

    // 2. Services (admin-editable schedules)
    try {
      const servicesQuery = isAdminOrHod
        ? query(collection(db, 'services'), where('isActive', 'in', [true, false]), limit(20))
        : query(collection(db, 'services'), where('isActive', '==', true), limit(20));
      const servicesSnap = await getDocs(servicesQuery);
      const loadedServices: ServiceSchedule[] = [];
      servicesSnap.forEach((docSnap) => {
        loadedServices.push({ ...(docSnap.data() as ServiceSchedule), id: docSnap.id });
      });
      if (loadedServices.length > 0) {
        loadedServices.sort((a, b) => a.dayOfWeek - b.dayOfWeek || a.startTime.localeCompare(b.startTime));
        setServices(loadedServices);
        setServicesInitializedInDb(true);
      } else {
        setServices([...DEFAULT_SERVICES]);
        setServicesInitializedInDb(false);
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'services');
    }

    // 3. Non-PII Directory (Phase 6: unit_head strictly scoped to own unit; unconfirmed members see only themselves)
    try {
      if (isAdminOrHod) {
        const dirQuery = query(
          collection(db, 'users'),
          where('role', 'in', [...CANONICAL_ROLES]),
          limit(100),
        );
        const dirSnap = await getDocs(dirQuery);
        const members: UserProfile[] = [];
        dirSnap.forEach((docSnap) => {
          members.push(docSnap.data() as UserProfile);
        });
        members.sort((a, b) => a.displayName.localeCompare(b.displayName));
        setDirectory(members);
      } else if (
        (activeProfile.role === 'unit_head' || canReadUnitData) &&
        activeProfile.unitId
      ) {
        const unitDirQuery = query(
          collection(db, 'users'),
          where('unitId', '==', activeProfile.unitId),
          limit(60),
        );
        const dirSnap = await getDocs(unitDirQuery);
        const teammates: UserProfile[] = [];
        dirSnap.forEach((docSnap) => {
          teammates.push(docSnap.data() as UserProfile);
        });
        teammates.sort((a, b) => a.displayName.localeCompare(b.displayName));
        setDirectory(teammates);
      } else {
        setDirectory([activeProfile]);
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'users');
    }

    // 4. Roster Entries (STRICT: unconfirmed members are locked out; unit_head strictly own unit)
    if (!canReadUnitData) {
      setRosterEntries([]);
    } else {
      try {
        const rosterQuery = isAdminOrHod
          ? query(
              collection(db, 'rosterEntries'),
              where('unitId', 'in', [...CANONICAL_UNIT_SLUGS]),
              limit(80),
            )
          : activeProfile.unitId
            ? query(
                collection(db, 'rosterEntries'),
                where('unitId', '==', activeProfile.unitId),
                limit(50),
              )
            : query(
                collection(db, 'rosterEntries'),
                where('assignedUserId', '==', activeProfile.uid),
                limit(30),
              );
        const rosterSnap = await getDocs(rosterQuery);
        const entries: RosterEntry[] = [];
        rosterSnap.forEach((docSnap) => {
          entries.push({ ...(docSnap.data() as RosterEntry), id: docSnap.id });
        });
        entries.sort((a, b) => a.date.localeCompare(b.date));
        setRosterEntries(entries);
      } catch (error) {
        handleFirestoreError(error, OperationType.LIST, 'rosterEntries');
      }
    }

    // 5. Tasks (Admin/HOD: all units; Unit Head: own unit ONLY; Member: own assigned tasks ONLY)
    if (!canReadUnitData) {
      setTasks(mergeWithSavedSyncTasks(activeProfile.uid, []));
    } else {
      try {
        const tasksQuery = isAdminOrHod
          ? query(
              collection(db, 'tasks'),
              where('unitId', 'in', [...CANONICAL_UNIT_SLUGS]),
              limit(120),
            )
          : activeProfile.role === 'unit_head' && activeProfile.unitId
            ? query(
                collection(db, 'tasks'),
                where('unitId', '==', activeProfile.unitId),
                limit(80),
              )
            : query(
                collection(db, 'tasks'),
                where('assignedUserId', '==', activeProfile.uid),
                limit(50),
              );
        const tasksSnap = await getDocs(tasksQuery);
        const loadedTasks: TaskItem[] = [];
        tasksSnap.forEach((docSnap) => {
          loadedTasks.push({ ...(docSnap.data() as TaskItem), id: docSnap.id });
        });
        setTasks(mergeWithSavedSyncTasks(activeProfile.uid, loadedTasks));
      } catch (error) {
        handleFirestoreError(error, OperationType.LIST, 'tasks');
      }
    }

    // 6. Unit-level KPIs (STRICT: blocked for unconfirmed members; members never receive archived KPIs)
    if (!canReadUnitData) {
      setUnitKpis([]);
    } else {
      try {
        if (isAdminOrHod) {
          const allUnitKpiQuery = query(
            collection(db, 'kpis'),
            where('ownerLevel', '==', 'unit'),
            where('visibility', '==', 'unit'),
            where('unitId', 'in', [...CANONICAL_UNIT_SLUGS]),
            limit(60),
          );
          const snap = await getDocs(allUnitKpiQuery);
          const loaded: KpiRecord[] = [];
          snap.forEach((docSnap) => {
            loaded.push({ ...(docSnap.data() as KpiRecord), id: docSnap.id });
          });
          setUnitKpis(loaded);
        } else if (activeProfile.role === 'unit_head' && activeProfile.unitId) {
          const uhUnitKpiQuery = query(
            collection(db, 'kpis'),
            where('ownerLevel', '==', 'unit'),
            where('visibility', '==', 'unit'),
            where('unitId', '==', activeProfile.unitId),
            limit(40),
          );
          const snap = await getDocs(uhUnitKpiQuery);
          const loaded: KpiRecord[] = [];
          snap.forEach((docSnap) => {
            loaded.push({ ...(docSnap.data() as KpiRecord), id: docSnap.id });
          });
          setUnitKpis(loaded);
        } else if (activeProfile.unitId) {
          const myUnitKpiQuery = query(
            collection(db, 'kpis'),
            where('ownerLevel', '==', 'unit'),
            where('visibility', '==', 'unit'),
            where('unitId', '==', activeProfile.unitId),
            where('isArchived', '==', false),
            limit(30),
          );
          const snap = await getDocs(myUnitKpiQuery);
          const loaded: KpiRecord[] = [];
          snap.forEach((docSnap) => {
            loaded.push({ ...(docSnap.data() as KpiRecord), id: docSnap.id });
          });
          setUnitKpis(loaded);
        } else {
          setUnitKpis([]);
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.LIST, 'kpis');
      }
    }

    // 7. HOD-level KPIs (STRICT: NEVER query or populate for members)
    if (isLeadershipRole(activeProfile.role)) {
      try {
        const hodQuery = query(
          collection(db, 'kpis'),
          where('ownerLevel', '==', 'hod'),
          where('visibility', '==', 'leadership'),
          limit(40),
        );
        const snap = await getDocs(hodQuery);
        const loaded: KpiRecord[] = [];
        snap.forEach((docSnap) => {
          loaded.push({ ...(docSnap.data() as KpiRecord), id: docSnap.id });
        });
        setHodKpis(loaded);
      } catch (error) {
        handleFirestoreError(error, OperationType.LIST, 'kpis');
      }
    } else {
      setHodKpis([]);
    }

    // 8. SOPs (unit-scoped or department-wide)
    try {
      const sopsQuery = isAdminOrHod
        ? query(
            collection(db, 'sops'),
            where('unitId', 'in', ['all', ...CANONICAL_UNIT_SLUGS]),
            limit(60),
          )
        : activeProfile.unitId
          ? query(
              collection(db, 'sops'),
              where('unitId', 'in', ['all', activeProfile.unitId]),
              limit(50),
            )
          : query(collection(db, 'sops'), where('unitId', '==', 'all'), limit(30));
      const sopsSnap = await getDocs(sopsQuery);
      const loadedSops: SopRecord[] = [];
      sopsSnap.forEach((docSnap) => {
        const d = docSnap.data() as SopRecord;
        loadedSops.push({ ...d, id: docSnap.id, version: d.version || 'v1.0' });
      });
      setSops(loadedSops);
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'sops');
    }

    // 9. Department Rules & Code of Conduct
    try {
      const rulesQuery = isAdminOrHod
        ? query(collection(db, 'rules'), where('isActive', 'in', [true, false]), limit(40))
        : query(collection(db, 'rules'), where('isActive', '==', true), limit(40));
      const rulesSnap = await getDocs(rulesQuery);
      const loadedRules: RuleRecord[] = [];
      rulesSnap.forEach((docSnap) => {
        const d = docSnap.data() as RuleRecord;
        loadedRules.push({
          ...d,
          id: docSnap.id,
          version: d.version || 'v1.0',
          unitId: d.unitId || 'all',
        });
      });
      loadedRules.sort((a, b) => a.orderIndex - b.orderIndex);
      setRules(loadedRules);
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'rules');
    }

    // 10. Admin-only Member Invites (strictly Admin only)
    if (activeProfile.role === 'admin') {
      try {
        const invQuery = query(
          collection(db, 'invites'),
          where('status', 'in', ['pending', 'claimed', 'revoked']),
          limit(50),
        );
        const invSnap = await getDocs(invQuery);
        const loadedInvites: MemberInvite[] = [];
        invSnap.forEach((docSnap) => {
          loadedInvites.push({ ...(docSnap.data() as MemberInvite), id: docSnap.id });
        });
        setInvites(loadedInvites);
      } catch (error) {
        handleFirestoreError(error, OperationType.LIST, 'invites');
      }
    } else {
      setInvites([]);
    }

    // 11. Sync Daily Limit Config
    try {
      const cfgSnap = await getDoc(doc(db, 'syncConfig', 'default'));
      if (cfgSnap.exists()) {
        const rawLimit = Number((cfgSnap.data() as { dailyLimitPerUser?: number }).dailyLimitPerUser);
        setSyncDailyLimit(clampDailyLimit(rawLimit));
      } else {
        setSyncDailyLimit(DEFAULT_SYNC_DAILY_LIMIT);
      }
    } catch {
      setSyncDailyLimit(DEFAULT_SYNC_DAILY_LIMIT);
    }

    // 12. Sync Feedback & Unanswered Logs (Admin & HOD review only)
    if (isAdminOrHod) {
      try {
        const fbQuery = query(
          collection(db, 'syncFeedback'),
          where('rating', 'in', ['up', 'down']),
          limit(50),
        );
        const fbSnap = await getDocs(fbQuery);
        const loadedFb: SyncFeedbackRecord[] = [];
        fbSnap.forEach((docSnap) => {
          loadedFb.push({ ...(docSnap.data() as SyncFeedbackRecord), id: docSnap.id });
        });
        setSyncFeedback(loadedFb);
      } catch {
        setSyncFeedback([]);
      }

      try {
        const unQuery = query(
          collection(db, 'syncUnanswered'),
          where('resolved', 'in', [true, false]),
          limit(50),
        );
        const unSnap = await getDocs(unQuery);
        const loadedUn: SyncUnansweredRecord[] = [];
        unSnap.forEach((docSnap) => {
          loadedUn.push({ ...(docSnap.data() as SyncUnansweredRecord), id: docSnap.id });
        });
        setSyncUnanswered(loadedUn);
      } catch {
        setSyncUnanswered([]);
      }
    } else {
      setSyncFeedback([]);
      setSyncUnanswered([]);
    }

    // 13. Announcements (Phase 6: scoped to all or user's unit)
    try {
      const annQuery = isAdminOrHod
        ? query(
            collection(db, 'announcements'),
            where('targetUnits', 'array-contains-any', ['all', ...CANONICAL_UNIT_SLUGS]),
            limit(40),
          )
        : activeProfile.unitId && canReadUnitData
          ? query(
              collection(db, 'announcements'),
              where('targetUnits', 'array-contains-any', ['all', activeProfile.unitId]),
              limit(30),
            )
          : query(
              collection(db, 'announcements'),
              where('targetUnits', 'array-contains', 'all'),
              limit(20),
            );
      const annSnap = await getDocs(annQuery);
      const loadedAnnouncements: AnnouncementRecord[] = [];
      annSnap.forEach((docSnap) => {
        loadedAnnouncements.push({ ...(docSnap.data() as AnnouncementRecord), id: docSnap.id });
      });
      setAnnouncements(filterVisibleAnnouncements(loadedAnnouncements, activeProfile));
    } catch {
      setAnnouncements([]);
    }

    // 14. Private Leader Member Notes (STRICT: NEVER queried for members; Unit Head own unit only)
    if (isAdminOrHod) {
      try {
        const notesQuery = query(
          collection(db, 'leaderMemberNotes'),
          where('unitId', 'in', [...CANONICAL_UNIT_SLUGS]),
          limit(100),
        );
        const notesSnap = await getDocs(notesQuery);
        const loadedNotes: LeaderMemberNote[] = [];
        notesSnap.forEach((docSnap) => {
          loadedNotes.push({ ...(docSnap.data() as LeaderMemberNote), id: docSnap.id });
        });
        setLeaderNotes(loadedNotes);
      } catch {
        setLeaderNotes([]);
      }
    } else if (activeProfile.role === 'unit_head' && activeProfile.unitId) {
      try {
        const notesQuery = query(
          collection(db, 'leaderMemberNotes'),
          where('unitId', '==', activeProfile.unitId),
          limit(80),
        );
        const notesSnap = await getDocs(notesQuery);
        const loadedNotes: LeaderMemberNote[] = [];
        notesSnap.forEach((docSnap) => {
          loadedNotes.push({ ...(docSnap.data() as LeaderMemberNote), id: docSnap.id });
        });
        setLeaderNotes(loadedNotes);
      } catch {
        setLeaderNotes([]);
      }
    } else {
      setLeaderNotes([]);
    }

    // 15. Scoped Notifications
    try {
      const notifPromises = [
        getDocs(
          query(
            collection(db, 'notifications'),
            where('audience', '==', 'user'),
            where('recipientUserId', '==', activeProfile.uid),
            limit(30),
          ),
        ),
        getDocs(
          query(
            collection(db, 'notifications'),
            where('audience', '==', 'all'),
            limit(20),
          ),
        ),
      ];
      if (activeProfile.unitId) {
        notifPromises.push(
          getDocs(
            query(
              collection(db, 'notifications'),
              where('audience', '==', 'unit'),
              where('targetUnitId', '==', activeProfile.unitId),
              limit(25),
            ),
          ),
        );
      }
      if (isLeadershipRole(activeProfile.role)) {
        notifPromises.push(
          getDocs(
            query(
              collection(db, 'notifications'),
              where('audience', '==', 'leadership'),
              limit(20),
            ),
          ),
        );
      }
      const snaps = await Promise.allSettled(notifPromises);
      const merged: AppNotification[] = [];
      for (const res of snaps) {
        if (res.status === 'fulfilled') {
          res.value.forEach((docSnap) => {
            const data = docSnap.data() as AppNotification;
            const createdIso =
              typeof data.createdAt === 'string'
                ? data.createdAt
                : data.createdAt &&
                    typeof data.createdAt === 'object' &&
                    'toDate' in data.createdAt &&
                    typeof (data.createdAt as { toDate: () => Date }).toDate === 'function'
                  ? (data.createdAt as { toDate: () => Date }).toDate().toISOString()
                  : new Date().toISOString();
            merged.push({ ...data, id: docSnap.id, createdAt: createdIso });
          });
        }
      }
      setRawNotifications(merged);
    } catch {
      setRawNotifications([]);
    }

    // 16. Personal Member Details (STRICT PRIVACY: owner only for members; own unit for unit_head; all for HOD/Admin)
    try {
      const nextMap: Record<string, MemberDetails> = {};
      try {
        const ownSnap = await getDoc(doc(db, 'memberDetails', activeProfile.uid));
        if (ownSnap.exists()) {
          const ownData = ownSnap.data() as MemberDetails;
          nextMap[activeProfile.uid] = ownData;
          setMyMemberDetails(ownData);
        } else {
          setMyMemberDetails(null);
        }
      } catch {
        setMyMemberDetails(null);
      }

      if (isAdminOrHod) {
        const detailsSnap = await getDocs(
          query(
            collection(db, 'memberDetails'),
            where('memberType', 'in', ['', 'student', 'professional']),
            limit(150),
          ),
        );
        detailsSnap.forEach((docSnap) => {
          const data = docSnap.data() as MemberDetails;
          nextMap[docSnap.id] = data;
        });
      } else if (activeProfile.role === 'unit_head' && activeProfile.unitId) {
        const unitDetailsSnap = await getDocs(
          query(
            collection(db, 'memberDetails'),
            where('unitId', '==', activeProfile.unitId),
            limit(80),
          ),
        );
        unitDetailsSnap.forEach((docSnap) => {
          const data = docSnap.data() as MemberDetails;
          nextMap[docSnap.id] = data;
        });
      }
      setMemberDetailsByUid(nextMap);
    } catch {
      // Keep own details if already loaded
    }
  }, []);

  const ensureUserRecords = useCallback(async (user: User) => {
    const userRef = doc(db, 'users', user.uid);
    const privateRef = doc(db, 'users', user.uid, 'private', 'info');

    let userSnap;
    try {
      userSnap = await getDoc(userRef);
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, `users/${user.uid}`);
    }

    let resolvedProfile: UserProfile;
    if (!userSnap.exists()) {
      const initialRole = resolveBootstrappedRole(user.email, user.emailVerified);
      const isBootstrappedAdminUser = initialRole === 'admin';
      const newProfilePayload = {
        uid: user.uid,
        displayName: sanitizeDisplayName(
          user.displayName ?? user.email?.split('@')[0] ?? 'Member',
        ),
        photoURL: sanitizePhotoUrl(user.photoURL),
        role: initialRole,
        unitId: '' as AssignableUnitId,
        memberCode: generateMemberCode(user.uid),
        onboardingComplete: isBootstrappedAdminUser,
        onboardingStep: isBootstrappedAdminUser ? 7 : 1,
        rulesAcknowledged: isBootstrappedAdminUser,
        unitConfirmed: isBootstrappedAdminUser,
        tourCompleted: isBootstrappedAdminUser,
        isActive: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      try {
        await setDoc(userRef, newProfilePayload);
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `users/${user.uid}`);
      }
      const freshSnap = await getDoc(userRef);
      resolvedProfile = (freshSnap.data() as UserProfile) ?? newProfilePayload;
    } else {
      resolvedProfile = userSnap.data() as UserProfile;
    }

    let privateSnap;
    try {
      privateSnap = await getDoc(privateRef);
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, `users/${user.uid}/private/info`);
    }

    let resolvedPrivate: UserPrivateInfo;
    if (!privateSnap.exists()) {
      const privatePayload = {
        uid: user.uid,
        email: (user.email ?? '').slice(0, 254),
        phone: '',
        updatedAt: serverTimestamp(),
      };
      try {
        await setDoc(privateRef, privatePayload);
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `users/${user.uid}/private/info`);
      }
      resolvedPrivate = {
        uid: user.uid,
        email: privatePayload.email,
        phone: '',
        updatedAt: new Date().toISOString(),
      };
    } else {
      resolvedPrivate = privateSnap.data() as UserPrivateInfo;
    }

    const localSavedPhoto = loadLocalAvatarPhoto(user.uid);
    const mergedProfile: UserProfile = {
      ...resolvedProfile,
      photoURL: localSavedPhoto || resolvedProfile.photoURL || '',
    };

    void syncMemberVerificationDoc(mergedProfile, [...DEFAULT_UNITS], true);

    return { profile: mergedProfile, privateInfo: resolvedPrivate };
  }, [syncMemberVerificationDoc]);

  const hydratePreviewWorkspace = useCallback(
    (opts: {
      role: UserRole;
      unitId: AssignableUnitId;
      nowMs: number | null;
      newUser?: boolean;
      existingIncomplete?: boolean;
      unconfirmed?: boolean;
    }) => {
      const seeded = createPreviewState(opts.role, opts.unitId, opts.nowMs, {
        newUser: opts.newUser,
        existingIncomplete: opts.existingIncomplete,
        unconfirmed: opts.unconfirmed,
      });
      setProfile(seeded.profile);
      setPrivateInfo(seeded.privateInfo);
      setMyMemberDetails(seeded.myMemberDetails);
      setMemberDetailsByUid(seeded.memberDetailsByUid);
      setUnits(seeded.units);
      setUnitsInitializedInDb(true);
      setMinistryContent(seeded.ministryContent);
      setServices(seeded.services);
      setServicesInitializedInDb(true);
      setDirectory(seeded.directory);
      setInvites(seeded.invites);
      setRosterEntries(seeded.rosterEntries);
      setSops(seeded.sops);
      setRules(seeded.rules);
      setTasks(mergeWithSavedSyncTasks(seeded.profile.uid, seeded.tasks));
      setUnitKpis(seeded.unitKpis);
      setHodKpis(seeded.hodKpis);
      setAnnouncements(seeded.announcements);
      setLeaderNotes(seeded.leaderNotes);
      setRawNotifications(seeded.notifications);
      setReadNotificationIds(readReadNotificationIds(seeded.profile.uid));
      setMutedNotificationCategories(readLocalMutedCategories(seeded.profile.uid));
      setSyncDailyLimit(seeded.syncDailyLimit);
      setSyncFeedback(seeded.syncFeedback);
      setSyncUnanswered(seeded.syncUnanswered);
      void syncMemberVerificationDoc(seeded.profile, seeded.units, false);
      const currentPath =
        typeof window !== 'undefined' ? window.location.pathname : '/';
      const isDashboardLandingPath =
        currentPath === '/' ||
        currentPath === '/dashboard' ||
        currentPath === '/onboarding';
      if (
        seeded.profile.onboardingComplete &&
        seeded.profile.tourCompleted === false &&
        isDashboardLandingPath
      ) {
        setTourOpen(true);
      }
      setAuthReady(true);
      setLoading(false);
    },
    [syncMemberVerificationDoc],
  );

  useEffect(() => {
    if (previewConfig.active) {
      hydratePreviewWorkspace({
        role: previewConfig.role,
        unitId: previewConfig.unitId,
        nowMs: previewConfig.nowMs,
        newUser: previewConfig.newUser,
        existingIncomplete: previewConfig.existingIncomplete,
        unconfirmed: previewConfig.unconfirmed,
      });
      return;
    }

    if (previewConfig.demoAuthNew) {
      setAuthReady(true);
      setLoading(false);
      return;
    }

    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      setAuthError(null);

      if (!user) {
        clearWorkspaceCache();
        setProfile(null);
        setPrivateInfo(null);
        setMyMemberDetails(null);
        setMemberDetailsByUid({});
        setDirectory([]);
        setInvites([]);
        setUnits([...DEFAULT_UNITS]);
        setUnitsInitializedInDb(false);
        setMinistryContent(DEFAULT_MINISTRY_CONTENT);
        setServices([...DEFAULT_SERVICES]);
        setServicesInitializedInDb(false);
        setRosterEntries([]);
        setSops([]);
        setRules([]);
        setTasks([]);
        setUnitKpis([]);
        setHodKpis([]);
        setAnnouncements([]);
        setLeaderNotes([]);
        setRawNotifications([]);
        setReadNotificationIds([]);
        setMutedNotificationCategories([]);
        setSyncDailyLimit(DEFAULT_SYNC_DAILY_LIMIT);
        setSyncFeedback([]);
        setSyncUnanswered([]);
        setTourOpen(false);
        setAuthReady(true);
        setLoading(false);
        return;
      }

      if (!user.emailVerified) {
        setAuthError(
          'Your Google account email must be verified before accessing Synergy Hub.',
        );
        setAuthReady(true);
        setLoading(false);
        return;
      }

      setLoading(true);
      try {
        const { profile: userProfile, privateInfo: userPrivate } =
          await ensureUserRecords(user);
        if (userProfile.isActive === false) {
          setProfile(null);
          setPrivateInfo(null);
          setAuthError(
            'Your Synergy Hub account has been deactivated by an Admin. Contact leadership if you need access restored.',
          );
          setAuthReady(true);
          setLoading(false);
          return;
        }
        setProfile(userProfile);
        setPrivateInfo(userPrivate);
        setReadNotificationIds(readReadNotificationIds(userProfile.uid));
        const profileMuted = Array.isArray(userProfile.mutedNotificationCategories)
          ? userProfile.mutedNotificationCategories
          : readLocalMutedCategories(userProfile.uid);
        setMutedNotificationCategories(profileMuted);
        if (userProfile.onboardingComplete && userProfile.tourCompleted === false) {
          setTourOpen(true);
        }

        // Stale-while-revalidate: serve in-memory cached workspace immediately if present,
        // then refresh quietly in the background without blocking or flashing.
        const cached = getCachedWorkspace(
          userProfile.uid,
          userProfile.role,
          userProfile.unitId,
          userProfile.unitConfirmed !== false,
        );
        if (cached) {
          setUnits(cached.units);
          setUnitsInitializedInDb(cached.unitsInitializedInDb);
          setMinistryContent(cached.ministryContent ?? DEFAULT_MINISTRY_CONTENT);
          setServices(cached.services);
          setServicesInitializedInDb(cached.servicesInitializedInDb);
          setDirectory(cached.directory);
          setMyMemberDetails(cached.myMemberDetails ?? null);
          setMemberDetailsByUid(cached.memberDetailsByUid ?? {});
          setInvites(cached.invites);
          setRosterEntries(cached.rosterEntries);
          setSops(cached.sops);
          setRules(cached.rules);
          setTasks(cached.tasks);
          setUnitKpis(cached.unitKpis);
          setHodKpis(cached.hodKpis);
          setAnnouncements(cached.announcements ?? []);
          setLeaderNotes(cached.leaderNotes ?? []);
          setRawNotifications(cached.notifications ?? []);
          setSyncDailyLimit(cached.syncDailyLimit);
          setSyncFeedback(cached.syncFeedback);
          setSyncUnanswered(cached.syncUnanswered);
          setAuthReady(true);
          setLoading(false);
          void loadWorkspaceCollections(userProfile);
          return;
        }

        await loadWorkspaceCollections(userProfile);
      } catch (error) {
        const message =
          error instanceof Error ? error.message : 'Unable to load your Synergy Hub profile.';
        setAuthError(message);
      } finally {
        setAuthReady(true);
        setLoading(false);
      }
    });

    return unsubscribe;
  }, [ensureUserRecords, hydratePreviewWorkspace, loadWorkspaceCollections, previewConfig]);

  // Keep in-memory SWR cache fresh whenever live workspace state updates
  useEffect(() => {
    if (!authReady || !profile || isLocalPreview) return;
    setCachedWorkspace({
      uid: profile.uid,
      role: profile.role,
      unitId: profile.unitId,
      unitConfirmed: profile.unitConfirmed !== false,
      updatedAtMs: Date.now(),
      units,
      unitsInitializedInDb,
      ministryContent,
      services,
      servicesInitializedInDb,
      directory,
      myMemberDetails,
      memberDetailsByUid,
      invites,
      rosterEntries,
      sops,
      rules,
      tasks,
      unitKpis,
      hodKpis,
      announcements,
      leaderNotes,
      notifications: rawNotifications,
      syncDailyLimit,
      syncFeedback,
      syncUnanswered,
    });
  }, [
    announcements,
    authReady,
    directory,
    hodKpis,
    invites,
    isLocalPreview,
    leaderNotes,
    memberDetailsByUid,
    ministryContent,
    myMemberDetails,
    profile,
    rawNotifications,
    rosterEntries,
    rules,
    services,
    servicesInitializedInDb,
    sops,
    syncDailyLimit,
    syncFeedback,
    syncUnanswered,
    tasks,
    unitKpis,
    units,
    unitsInitializedInDb,
  ]);

  const signInWithGoogle = useCallback(async () => {
    setAuthError(null);
    setActionFeedback(null);

    // End-to-end unauthenticated-to-new-member flow when invoked via ?demoAuth=new
    if (previewConfig.demoAuthNew) {
      await new Promise((resolve) => window.setTimeout(resolve, 460));
      setAuthTransitioning(true);
      setDemoAuthSignedIn(true);
      setDemoSessionActive(true);
      hydratePreviewWorkspace({
        role: 'member',
        unitId: '',
        nowMs: null,
        newUser: true,
      });
      await new Promise((resolve) => window.setTimeout(resolve, 380));
      setAuthTransitioning(false);
      return;
    }

    try {
      await signInWithPopup(auth, googleProvider);
      setAuthTransitioning(true);
      window.setTimeout(() => {
        setAuthTransitioning(false);
      }, 420);
    } catch (error) {
      setAuthTransitioning(false);
      const code =
        typeof error === 'object' && error !== null && 'code' in error
          ? String((error as { code: string }).code)
          : '';
      if (code === 'auth/popup-closed-by-user') {
        setAuthError(
          "Sign-in window closed before finishing. Tap Continue with Google to try again.",
        );
      } else if (code === 'auth/popup-blocked') {
        setAuthError(
          'Your browser blocked the sign-in window. Allow pop-ups for this site and try again.',
        );
      } else {
        setAuthError("Couldn't sign you in. Check your connection and try again.");
      }
    }
  }, [hydratePreviewWorkspace, previewConfig.demoAuthNew]);

  const signOutUser = useCallback(async () => {
    setActionFeedback(null);
    clearWorkspaceCache();
    setDemoAuthSignedIn(false);
    setDemoSessionActive(false);
    if (isLocalPreview) {
      setProfile(null);
      setPrivateInfo(null);
      window.history.replaceState({}, '', '/');
      return;
    }
    await signOut(auth);
  }, [isLocalPreview]);

  const refreshWorkspaceData = useCallback(async () => {
    if (!profile || previewConfig.active) return;
    // Keep existing data visible while refreshing quietly in the background
    await loadWorkspaceCollections(profile);
  }, [loadWorkspaceCollections, previewConfig.active, profile]);

  const revalidateWorkspaceQuietly = useCallback(() => {
    if (!profile || previewConfig.active) return;
    const cached = getCachedWorkspace(profile.uid, profile.role, profile.unitId);
    if (!isWorkspaceCacheStale(cached)) return;
    void loadWorkspaceCollections(profile);
  }, [loadWorkspaceCollections, previewConfig.active, profile]);

  const selectInitialUnit = useCallback(
    async (unitId: UnitSlug) => {
      if (!profile) return;
      if (!canAssignUnit(profile.role, true, profile.unitId)) {
        setActionFeedback({
          type: 'error',
          message: 'Your unit is already assigned. Contact an Admin or HOD to request a transfer.',
        });
        return;
      }

      if (previewConfig.active) {
        setProfile((prev) => (prev ? { ...prev, unitId } : prev));
        setActionFeedback({ type: 'success', message: 'Unit assignment updated.' });
        return;
      }

      try {
        await updateDoc(doc(db, 'users', profile.uid), {
          unitId,
          updatedAt: serverTimestamp(),
        });
        const updatedProfile: UserProfile = { ...profile, unitId };
        setProfile(updatedProfile);
        await loadWorkspaceCollections(updatedProfile);
        setActionFeedback({
          type: 'success',
          message: 'Your unit has been saved to your ministry profile.',
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `users/${profile.uid}`);
      }
    },
    [loadWorkspaceCollections, previewConfig.active, profile],
  );

  const updateOwnProfile = useCallback(
    async (payload: { displayName: string; phone: string }) => {
      if (!profile) return;
      const cleanName = sanitizeDisplayName(payload.displayName);
      const cleanPhone = sanitizePhone(payload.phone);
      const nextProfile: UserProfile = { ...profile, displayName: cleanName };

      if (isLocalPreview) {
        setProfile(nextProfile);
        setPrivateInfo((prev) => (prev ? { ...prev, phone: cleanPhone } : prev));
        void syncMemberVerificationDoc(nextProfile, units, false);
        setActionFeedback({ type: 'success', message: 'Profile saved.' });
        return;
      }

      try {
        await updateDoc(doc(db, 'users', profile.uid), {
          displayName: cleanName,
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `users/${profile.uid}`);
      }

      try {
        await updateDoc(doc(db, 'users', profile.uid, 'private', 'info'), {
          email: privateInfo?.email ?? firebaseUser?.email ?? '',
          phone: cleanPhone,
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(
          error,
          OperationType.UPDATE,
          `users/${profile.uid}/private/info`,
        );
      }

      setProfile(nextProfile);
      setPrivateInfo((prev) => (prev ? { ...prev, phone: cleanPhone } : prev));
      void syncMemberVerificationDoc(nextProfile, units, true);
      setActionFeedback({ type: 'success', message: 'Your profile details were updated.' });
    },
    [
      firebaseUser?.email,
      isLocalPreview,
      privateInfo?.email,
      profile,
      syncMemberVerificationDoc,
      units,
    ],
  );

  const saveMemberDetails = useCallback(
    async (
      payload: SaveMemberDetailsInput,
      phone?: string,
    ): Promise<boolean> => {
      if (!profile) return false;
      const cleanName = sanitizeDisplayName(payload.preferredName);
      const sanitized = sanitizeMemberDetailsInput({
        uid: profile.uid,
        unitId: profile.unitId,
        preferredName: cleanName,
        birthdayDay: payload.birthdayDay,
        birthdayMonth: payload.birthdayMonth,
        birthdayYear: payload.birthdayYear,
        memberType: payload.memberType,
        academicDepartment: payload.academicDepartment,
        course: payload.course,
        level: payload.level,
        hostel: payload.hostel,
        hobbies: payload.hobbies,
        skills: payload.skills,
      });

      const nowIso = new Date().toISOString();
      const nextDetails: MemberDetails = {
        ...sanitized,
        updatedAt: nowIso,
      };
      const nextProfile: UserProfile = {
        ...profile,
        displayName: cleanName,
        updatedAt: nowIso,
      };
      const cleanPhone =
        phone !== undefined ? sanitizePhone(phone) : (privateInfo?.phone ?? '');

      setProfile(nextProfile);
      setMyMemberDetails(nextDetails);
      setMemberDetailsByUid((prev) => ({
        ...prev,
        [profile.uid]: nextDetails,
      }));
      setDirectory((prev) =>
        prev.map((m) => (m.uid === profile.uid ? { ...m, displayName: cleanName } : m)),
      );
      if (phone !== undefined) {
        setPrivateInfo((prev) => (prev ? { ...prev, phone: cleanPhone } : prev));
      }

      if (isLocalPreview) {
        void syncMemberVerificationDoc(nextProfile, units, false);
        if (previewConfig.newUser || demoSessionActive) {
          savePreviewNewUserState({
            displayName: cleanName,
            unitId: nextProfile.unitId,
            phone: cleanPhone,
            photoURL: nextProfile.photoURL,
            onboardingComplete: nextProfile.onboardingComplete,
            onboardingStep: nextProfile.onboardingStep ?? 10,
            rulesAcknowledged: nextProfile.rulesAcknowledged,
            unitConfirmed: nextProfile.unitConfirmed !== false,
            tourCompleted: nextProfile.tourCompleted !== false,
            memberDetails: nextDetails,
          });
        }
        setActionFeedback({ type: 'success', message: 'Your details were saved.' });
        return true;
      }

      try {
        await updateDoc(doc(db, 'users', profile.uid), {
          displayName: cleanName,
          updatedAt: serverTimestamp(),
        });
        if (phone !== undefined) {
          await setDoc(
            doc(db, 'users', profile.uid, 'private', 'info'),
            {
              uid: profile.uid,
              email: (privateInfo?.email ?? firebaseUser?.email ?? '').slice(0, 254),
              phone: cleanPhone,
              updatedAt: serverTimestamp(),
            },
            { merge: true },
          );
        }
        await setDoc(doc(db, 'memberDetails', profile.uid), {
          ...sanitized,
          updatedAt: serverTimestamp(),
        });
        void syncMemberVerificationDoc(nextProfile, units, true);
        setActionFeedback({ type: 'success', message: 'Your details were saved.' });
        return true;
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `memberDetails/${profile.uid}`);
        return false;
      }
    },
    [
      demoSessionActive,
      firebaseUser?.email,
      isLocalPreview,
      previewConfig.newUser,
      privateInfo?.email,
      privateInfo?.phone,
      profile,
      syncMemberVerificationDoc,
      units,
    ],
  );

  const updateOwnPhoto = useCallback(
    async (photoDataUrl: string) => {
      if (!profile) return;
      saveLocalAvatarPhoto(profile.uid, photoDataUrl);
      const nextProfile: UserProfile = { ...profile, photoURL: photoDataUrl };
      setProfile(nextProfile);
      setDirectory((prev) =>
        prev.map((m) => (m.uid === profile.uid ? { ...m, photoURL: photoDataUrl } : m)),
      );
      if (isLocalPreview && previewConfig.newUser) {
        savePreviewNewUserState({
          displayName: nextProfile.displayName,
          unitId: nextProfile.unitId,
          phone: privateInfo?.phone ?? '',
          photoURL: photoDataUrl,
          onboardingComplete: nextProfile.onboardingComplete,
          onboardingStep: nextProfile.onboardingStep ?? 7,
          rulesAcknowledged: nextProfile.rulesAcknowledged,
          unitConfirmed: nextProfile.unitConfirmed !== false,
          tourCompleted: nextProfile.tourCompleted !== false,
        });
      }
      setActionFeedback({
        type: 'success',
        message: photoDataUrl ? 'Member ID photo updated.' : 'Member ID photo removed.',
      });
    },
    [isLocalPreview, previewConfig.newUser, privateInfo?.phone, profile],
  );

  const initializeUnitsInFirestore = useCallback(async () => {
    if (!profile || (profile.role !== 'admin' && profile.role !== 'hod')) {
      setActionFeedback({
        type: 'error',
        message: 'Only Admins and HODs can initialize ministry units.',
      });
      return;
    }

    if (previewConfig.active) {
      setUnitsInitializedInDb(true);
      setActionFeedback({ type: 'success', message: 'All 4 ministry units are active.' });
      return;
    }

    const batch = writeBatch(db);
    let pendingCount = 0;
    for (const unit of units) {
      if (!unit.isPersisted) {
        pendingCount += 1;
        batch.set(doc(db, 'units', unit.id), {
          id: unit.id,
          slug: unit.slug,
          name: unit.name,
          description: unit.description,
          leadUserId: unit.leadUserId,
          leadName: unit.leadName,
          standardSetupMinutesBefore: unit.standardSetupMinutesBefore,
          packingVenueDefault: unit.packingVenueDefault,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }

    if (pendingCount === 0) {
      setUnitsInitializedInDb(true);
      return;
    }

    try {
      await batch.commit();
      await loadWorkspaceCollections(profile);
      setActionFeedback({
        type: 'success',
        message: 'All four ministry units are now stored in Firestore.',
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'units');
    }
  }, [loadWorkspaceCollections, previewConfig.active, profile, units]);

  const updateUnitDetails = useCallback(
    async (
      unitId: UnitSlug,
      updates: {
        description: string;
        standardSetupMinutesBefore: number;
        packingVenueDefault: string;
        leadUserId?: string;
        leadName?: string;
      },
    ) => {
      if (!profile) return;
      const isAdminOrHod = profile.role === 'admin' || profile.role === 'hod';
      const isOwnUnitHead = profile.role === 'unit_head' && profile.unitId === unitId;
      if (!isAdminOrHod && !isOwnUnitHead) {
        setActionFeedback({
          type: 'error',
          message: 'You do not have permission to edit this unit.',
        });
        return;
      }

      const cleanDesc = updates.description.trim().slice(0, 400);
      const cleanVenue = updates.packingVenueDefault.trim().slice(0, 140);
      const cleanSetupMins = Math.max(
        0,
        Math.min(480, Math.round(updates.standardSetupMinutesBefore)),
      );

      if (cleanDesc.length < 4) {
        setActionFeedback({
          type: 'error',
          message: 'Unit description must be at least 4 characters.',
        });
        return;
      }

      if (previewConfig.active) {
        setUnits((prev) =>
          prev.map((u) =>
            u.id === unitId
              ? {
                  ...u,
                  description: cleanDesc,
                  standardSetupMinutesBefore: cleanSetupMins,
                  packingVenueDefault: cleanVenue,
                  ...(isAdminOrHod && updates.leadUserId !== undefined
                    ? {
                        leadUserId: updates.leadUserId,
                        leadName: updates.leadName || 'Unassigned',
                      }
                    : {}),
                }
              : u,
          ),
        );
        setActionFeedback({ type: 'success', message: 'Unit details saved.' });
        return;
      }

      const targetUnit = units.find((u) => u.id === unitId);
      try {
        if (!targetUnit?.isPersisted) {
          if (!isAdminOrHod) {
            setActionFeedback({
              type: 'error',
              message: 'Ask an Admin or HOD to initialize units in Firestore first.',
            });
            return;
          }
          await setDoc(doc(db, 'units', unitId), {
            id: unitId,
            slug: unitId,
            name: targetUnit?.name ?? unitId,
            description: cleanDesc,
            leadUserId: updates.leadUserId ?? '',
            leadName: updates.leadName || 'Unassigned',
            standardSetupMinutesBefore: cleanSetupMins,
            packingVenueDefault: cleanVenue,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else {
          const payload: Record<string, unknown> = {
            description: cleanDesc,
            standardSetupMinutesBefore: cleanSetupMins,
            packingVenueDefault: cleanVenue,
            updatedAt: serverTimestamp(),
          };
          if (isAdminOrHod && updates.leadUserId !== undefined) {
            payload.leadUserId = updates.leadUserId;
            payload.leadName = (updates.leadName || 'Unassigned').slice(0, 100);
          }
          await updateDoc(doc(db, 'units', unitId), payload);
        }
        await loadWorkspaceCollections(profile);
        setActionFeedback({ type: 'success', message: 'Unit details updated.' });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `units/${unitId}`);
      }
    },
    [loadWorkspaceCollections, previewConfig.active, profile, units],
  );

  const updateMemberAccess = useCallback(
    async (
      targetUserId: string,
      updates: { role: UserRole; unitId: AssignableUnitId },
    ) => {
      if (!profile) return;
      const target = directory.find((m) => m.uid === targetUserId);
      if (!target) return;

      if (!canAssignRole(profile.role, target.role, updates.role)) {
        setActionFeedback({
          type: 'error',
          message: 'Your role cannot assign this access level.',
        });
        return;
      }

      if (previewConfig.active) {
        setDirectory((prev) =>
          prev.map((m) =>
            m.uid === targetUserId
              ? { ...m, role: updates.role, unitId: updates.unitId }
              : m,
          ),
        );
        setMemberDetailsByUid((prev) =>
          prev[targetUserId]
            ? { ...prev, [targetUserId]: { ...prev[targetUserId], unitId: updates.unitId } }
            : prev,
        );
        setActionFeedback({
          type: 'success',
          message: `Updated ${target.displayName}'s role and unit.`,
        });
        return;
      }

      try {
        await updateDoc(doc(db, 'users', targetUserId), {
          role: updates.role,
          unitId: updates.unitId,
          updatedAt: serverTimestamp(),
        });
        try {
          await updateDoc(doc(db, 'memberDetails', targetUserId), {
            unitId: updates.unitId,
            updatedAt: serverTimestamp(),
          });
        } catch {
          // Member may not have created a memberDetails doc yet
        }
        if (profile.role === 'admin' && updates.role === 'admin') {
          await setDoc(doc(db, 'admins', targetUserId), {
            uid: targetUserId,
            grantedBy: profile.uid,
            createdAt: serverTimestamp(),
          });
        }
        await loadWorkspaceCollections(profile);
        setActionFeedback({
          type: 'success',
          message: `Updated ${target.displayName}'s role and unit.`,
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `users/${targetUserId}`);
      }
    },
    [directory, loadWorkspaceCollections, previewConfig.active, profile],
  );

  const toggleTaskDone = useCallback(
    async (taskId: string) => {
      const target = tasks.find((t) => t.id === taskId);
      if (!target) return;
      const nextDone = !target.done;

      setTasks((prev) => {
        const next = prev.map((t) => (t.id === taskId ? { ...t, done: nextDone } : t));
        if (profile && taskId.startsWith('sync-step-')) {
          const syncOnly = next.filter((t) => t.id.startsWith('sync-step-'));
          writeSavedSyncChecklistTasks(profile.uid, syncOnly);
        }
        return next;
      });

      if (previewConfig.active || taskId.startsWith('sync-step-')) return;

      try {
        await updateDoc(doc(db, 'tasks', taskId), {
          done: nextDone,
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        setTasks((prev) =>
          prev.map((t) => (t.id === taskId ? { ...t, done: target.done } : t)),
        );
        handleFirestoreError(error, OperationType.UPDATE, `tasks/${taskId}`);
      }
    },
    [previewConfig.active, profile, tasks],
  );

  const saveSyncStepsToChecklist = useCallback(
    async (input: {
      eventKey: string;
      eventLabel: string;
      steps: Array<{
        id: string;
        text: string;
        time?: string;
        done: boolean;
      }>;
    }) => {
      if (!profile || input.steps.length === 0) return;
      const nowIso = new Date().toISOString();
      const unitId: UnitSlug =
        profile.unitId && (CANONICAL_UNIT_SLUGS as readonly string[]).includes(profile.unitId)
          ? (profile.unitId as UnitSlug)
          : 'console';

      const newItems: TaskItem[] = input.steps.map((step) => ({
        id: `sync-step-${input.eventKey}-${step.id}`.slice(0, 100),
        title: `${step.text} (${input.eventLabel})`.slice(0, 140),
        description: `Saved from Sync SOP steps for ${input.eventLabel}.`,
        unitId,
        assignedUserId: profile.uid,
        rosterEntryId: '',
        dueTime: step.time || 'Setup',
        done: step.done,
        createdBy: profile.uid,
        updatedAt: nowIso,
      }));

      setTasks((prev) => {
        const map = new Map<string, TaskItem>();
        for (const item of prev) map.set(item.id, item);
        for (const item of newItems) map.set(item.id, item);
        const merged = Array.from(map.values());
        writeSavedSyncChecklistTasks(
          profile.uid,
          merged.filter((t) => t.id.startsWith('sync-step-')),
        );
        return merged;
      });

      setActionFeedback({
        type: 'success',
        message: `Saved ${newItems.length} setup steps to your checklist on Home.`,
      });
    },
    [profile],
  );

  const saveServiceSchedule = useCallback(
    async (
      input: Omit<ServiceSchedule, 'id' | 'createdAt' | 'updatedAt'> & { id?: string },
    ) => {
      if (!profile || (profile.role !== 'admin' && profile.role !== 'hod')) {
        setActionFeedback({
          type: 'error',
          message: 'Only Admins and HODs can edit service schedules.',
        });
        return;
      }

      const cleanName = input.name.trim().slice(0, 100);
      if (cleanName.length < 2) {
        setActionFeedback({
          type: 'error',
          message: 'Service name must be at least 2 characters.',
        });
        return;
      }

      const serviceId = input.id ? input.id : slugifyServiceName(cleanName);
      const normalized: ServiceSchedule = {
        id: serviceId,
        name: cleanName,
        dayOfWeek: Math.max(0, Math.min(6, Math.round(input.dayOfWeek))),
        startTime: input.startTime,
        setupDayOfWeek: Math.max(0, Math.min(6, Math.round(input.setupDayOfWeek))),
        setupTime: input.setupTime,
        timezone: 'Africa/Lagos',
        isActive: input.isActive,
      };

      if (previewConfig.active) {
        setServices((prev) => {
          const exists = prev.some((s) => s.id === serviceId);
          const next = exists
            ? prev.map((s) => (s.id === serviceId ? normalized : s))
            : [...prev, normalized];
          return next.sort(
            (a, b) => a.dayOfWeek - b.dayOfWeek || a.startTime.localeCompare(b.startTime),
          );
        });
        setServicesInitializedInDb(true);
        setActionFeedback({
          type: 'success',
          message: `Schedule saved for "${cleanName}". Your team can see it now.`,
        });
        return;
      }

      const ref = doc(db, 'services', serviceId);
      try {
        const existingSnap = await getDoc(ref);
        if (existingSnap.exists()) {
          await updateDoc(ref, {
            name: normalized.name,
            dayOfWeek: normalized.dayOfWeek,
            startTime: normalized.startTime,
            setupDayOfWeek: normalized.setupDayOfWeek,
            setupTime: normalized.setupTime,
            timezone: 'Africa/Lagos',
            isActive: normalized.isActive,
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(ref, {
            id: normalized.id,
            name: normalized.name,
            dayOfWeek: normalized.dayOfWeek,
            startTime: normalized.startTime,
            setupDayOfWeek: normalized.setupDayOfWeek,
            setupTime: normalized.setupTime,
            timezone: 'Africa/Lagos',
            isActive: normalized.isActive,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        await loadWorkspaceCollections(profile);
        setActionFeedback({
          type: 'success',
          message: `Schedule saved for "${cleanName}". Your team can see it now.`,
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `services/${serviceId}`);
      }
    },
    [loadWorkspaceCollections, previewConfig.active, profile],
  );

  const deleteServiceSchedule = useCallback(
    async (serviceId: string) => {
      if (!profile || profile.role !== 'admin') {
        setActionFeedback({
          type: 'error',
          message: 'Only Admins can delete service schedules.',
        });
        return;
      }

      if (previewConfig.active) {
        setServices((prev) => prev.filter((s) => s.id !== serviceId));
        setActionFeedback({ type: 'success', message: 'Service schedule removed.' });
        return;
      }

      try {
        await deleteDoc(doc(db, 'services', serviceId));
        await loadWorkspaceCollections(profile);
        setActionFeedback({ type: 'success', message: 'Service schedule deleted.' });
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `services/${serviceId}`);
      }
    },
    [loadWorkspaceCollections, previewConfig.active, profile],
  );

  const seedPhase2SampleData = useCallback(async () => {
    if (!profile || (profile.role !== 'admin' && profile.role !== 'hod')) {
      setActionFeedback({
        type: 'error',
        message: 'Only Admins and HODs can seed sample preview data.',
      });
      return;
    }

    const effectiveUnit: UnitSlug = profile.unitId || 'console';
    const seed = buildPhase2SeedDataset(
      { uid: profile.uid, displayName: profile.displayName, unitId: effectiveUnit },
      new Date(),
      services.length > 0 ? services : DEFAULT_SERVICES,
    );

    if (previewConfig.active) {
      setUnits(seed.units);
      setServices(seed.services);
      setRosterEntries(seed.rosterEntries);
      setTasks(seed.tasks);
      setUnitKpis(seed.unitKpis);
      setHodKpis(seed.hodKpis);
      setActionFeedback({
        type: 'success',
        message: 'Sample Phase 2 data loaded for preview.',
      });
      return;
    }

    try {
      // Step 1: Commit units, services, and current user unit assignment first so exists(/units/...) passes
      const setupBatch = writeBatch(db);
      for (const unit of seed.units) {
        setupBatch.set(doc(db, 'units', unit.id), {
          id: unit.id,
          slug: unit.slug,
          name: unit.name,
          description: unit.description,
          leadUserId: unit.leadUserId,
          leadName: unit.leadName,
          standardSetupMinutesBefore: unit.standardSetupMinutesBefore,
          packingVenueDefault: unit.packingVenueDefault,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      for (const svc of seed.services) {
        setupBatch.set(doc(db, 'services', svc.id), {
          id: svc.id,
          name: svc.name,
          dayOfWeek: svc.dayOfWeek,
          startTime: svc.startTime,
          setupDayOfWeek: svc.setupDayOfWeek,
          setupTime: svc.setupTime,
          timezone: 'Africa/Lagos',
          isActive: svc.isActive,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      if (profile.role === 'admin') {
        for (const member of seed.sampleMembers) {
          setupBatch.set(doc(db, 'users', member.uid), {
            uid: member.uid,
            displayName: member.displayName,
            photoURL: member.photoURL,
            role: member.role,
            unitId: member.unitId,
            memberCode: member.memberCode,
            onboardingComplete: member.onboardingComplete,
            rulesAcknowledged: member.rulesAcknowledged,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      }
      if (!profile.unitId) {
        setupBatch.update(doc(db, 'users', profile.uid), {
          unitId: effectiveUnit,
          updatedAt: serverTimestamp(),
        });
      }
      await setupBatch.commit();

      // Step 2: Commit roster entries, tasks, and KPIs
      const dataBatch = writeBatch(db);
      for (const entry of seed.rosterEntries) {
        dataBatch.set(doc(db, 'rosterEntries', entry.id), {
          date: entry.date,
          serviceName: entry.serviceName,
          unitId: entry.unitId,
          dutyRole: entry.dutyRole,
          assignedUserId: entry.assignedUserId,
          assignedUserName: entry.assignedUserName,
          packingItems: entry.packingItems,
          packingTime: entry.packingTime,
          packingVenue: entry.packingVenue,
          setupLocation: entry.setupLocation,
          setupTime: entry.setupTime,
          notes: entry.notes,
          createdBy: profile.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      for (const task of seed.tasks) {
        dataBatch.set(doc(db, 'tasks', task.id), {
          title: task.title,
          description: task.description,
          unitId: task.unitId,
          assignedUserId: task.assignedUserId,
          dueTime: task.dueTime,
          done: task.done,
          rosterEntryId: task.rosterEntryId,
          createdBy: profile.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      for (const kpi of [...seed.unitKpis, ...seed.hodKpis]) {
        dataBatch.set(doc(db, 'kpis', kpi.id), {
          title: kpi.title,
          description: kpi.description,
          target: kpi.target,
          currentValue: kpi.currentValue,
          unitOfMeasure: kpi.unitOfMeasure,
          ownerLevel: kpi.ownerLevel,
          ownerName: kpi.ownerName ?? '',
          unitId: kpi.unitId,
          visibility: kpi.visibility,
          period: kpi.period,
          isArchived: false,
          createdBy: profile.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      for (const sop of seed.sops) {
        dataBatch.set(doc(db, 'sops', sop.id), {
          title: sop.title,
          unitId: sop.unitId,
          version: sop.version,
          summary: sop.summary,
          fileUrl: sop.fileUrl,
          fileName: sop.fileName,
          extractedText: sop.extractedText,
          createdBy: profile.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      for (const rule of seed.rules) {
        dataBatch.set(doc(db, 'rules', rule.id), {
          title: rule.title,
          category: rule.category,
          unitId: rule.unitId,
          version: rule.version,
          content: rule.content,
          orderIndex: rule.orderIndex,
          isActive: rule.isActive,
          createdBy: profile.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await dataBatch.commit();

      const updatedProfile: UserProfile = profile.unitId
        ? profile
        : { ...profile, unitId: effectiveUnit };
      setProfile(updatedProfile);
      await loadWorkspaceCollections(updatedProfile);
      setActionFeedback({
        type: 'success',
        message: 'Sample data loaded. Your team can preview the dashboard now.',
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'seedPhase2SampleData');
    }
  }, [loadWorkspaceCollections, previewConfig.active, profile, services]);

  // -------------------------------------------------------------------------
  // Phase 3 Admin Panel CRUD Mutations
  // -------------------------------------------------------------------------

  const inviteOrAddMember = useCallback(
    async (input: InviteMemberInput): Promise<boolean> => {
      if (!profile || profile.role !== 'admin') {
        setActionFeedback({
          type: 'error',
          message: 'Only Admins can add or invite new members.',
        });
        return false;
      }

      const cleanName = sanitizeDisplayName(input.displayName);
      const cleanEmail = input.email.trim().toLowerCase().slice(0, 254);
      if (cleanName.length < 2 || !cleanEmail.includes('@') || cleanEmail.length < 5) {
        setActionFeedback({
          type: 'error',
          message: 'Enter a valid full name and email address.',
        });
        return false;
      }

      const slug = cleanName.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 24) || 'member';
      const suffix = Math.random().toString(36).slice(2, 7);
      const memberUid = `invited-${slug}-${suffix}`;
      const inviteId = `inv-${slug}-${suffix}`;
      const memberCode = generateMemberCode(memberUid);
      const nowIso = new Date().toISOString();

      const newProfile: UserProfile = {
        uid: memberUid,
        displayName: cleanName,
        photoURL: '',
        role: input.role,
        unitId: input.unitId,
        memberCode,
        onboardingComplete: false,
        rulesAcknowledged: false,
        isActive: true,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      const newInvite: MemberInvite = {
        id: inviteId,
        displayName: cleanName,
        email: cleanEmail,
        role: input.role,
        unitId: input.unitId,
        memberUid,
        status: 'pending',
        invitedBy: profile.uid,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      if (previewConfig.active) {
        setDirectory((prev) =>
          [...prev, newProfile].sort((a, b) => a.displayName.localeCompare(b.displayName)),
        );
        setInvites((prev) => [newInvite, ...prev]);
        setActionFeedback({
          type: 'success',
          message: `${cleanName} added and invited. Their unit and role are ready.`,
        });
        return true;
      }

      try {
        const batch = writeBatch(db);
        batch.set(doc(db, 'users', memberUid), {
          uid: memberUid,
          displayName: cleanName,
          photoURL: '',
          role: input.role,
          unitId: input.unitId,
          memberCode,
          onboardingComplete: false,
          rulesAcknowledged: false,
          isActive: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        batch.set(doc(db, 'users', memberUid, 'private', 'info'), {
          uid: memberUid,
          email: cleanEmail,
          phone: '',
          updatedAt: serverTimestamp(),
        });
        batch.set(doc(db, 'invites', inviteId), {
          id: inviteId,
          displayName: cleanName,
          email: cleanEmail,
          role: input.role,
          unitId: input.unitId,
          memberUid,
          status: 'pending',
          invitedBy: profile.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        if (input.role === 'admin') {
          batch.set(doc(db, 'admins', memberUid), {
            uid: memberUid,
            grantedBy: profile.uid,
            createdAt: serverTimestamp(),
          });
        }
        await batch.commit();
        await loadWorkspaceCollections(profile);
        setActionFeedback({
          type: 'success',
          message: `${cleanName} added and invited. Their unit and role are ready.`,
        });
        return true;
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `invites/${inviteId}`);
      }
    },
    [loadWorkspaceCollections, previewConfig.active, profile],
  );

  const toggleMemberActive = useCallback(
    async (targetUserId: string, nextActive: boolean) => {
      if (!profile || !canDeactivateMember(profile.role, profile.uid, targetUserId)) {
        setActionFeedback({
          type: 'error',
          message: 'Only Admins can deactivate or restore other member accounts.',
        });
        return;
      }
      const target = directory.find((m) => m.uid === targetUserId);
      if (!target) return;

      if (previewConfig.active) {
        setDirectory((prev) =>
          prev.map((m) => (m.uid === targetUserId ? { ...m, isActive: nextActive } : m)),
        );
        setActionFeedback({
          type: 'success',
          message: nextActive
            ? `${target.displayName}'s account is active again.`
            : `${target.displayName}'s account has been deactivated.`,
        });
        return;
      }

      try {
        await updateDoc(doc(db, 'users', targetUserId), {
          isActive: nextActive,
          updatedAt: serverTimestamp(),
        });
        await loadWorkspaceCollections(profile);
        setActionFeedback({
          type: 'success',
          message: nextActive
            ? `${target.displayName}'s account is active again.`
            : `${target.displayName}'s account has been deactivated.`,
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `users/${targetUserId}`);
      }
    },
    [directory, loadWorkspaceCollections, previewConfig.active, profile],
  );

  const ensureUnitsExistForRosterWrite = useCallback(
    async (unitSlugs: UnitSlug[]) => {
      if (previewConfig.active || !profile) return;
      if (profile.role !== 'admin' && profile.role !== 'hod') return;
      const missing = unitSlugs.filter(
        (slug) => !units.find((u) => u.id === slug && u.isPersisted),
      );
      if (missing.length === 0) return;

      const batch = writeBatch(db);
      for (const slug of new Set(missing)) {
        const meta = DEFAULT_UNITS.find((u) => u.id === slug);
        if (!meta) continue;
        batch.set(doc(db, 'units', slug), {
          id: meta.id,
          slug: meta.slug,
          name: meta.name,
          description: meta.description,
          leadUserId: meta.leadUserId,
          leadName: meta.leadName,
          standardSetupMinutesBefore: meta.standardSetupMinutesBefore,
          packingVenueDefault: meta.packingVenueDefault,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    },
    [previewConfig.active, profile, units],
  );

  const saveRosterEntry = useCallback(
    async (input: SaveRosterInput): Promise<boolean> => {
      if (!profile || !canManageRosterForUnit(profile.role, profile.unitId, input.unitId)) {
        setActionFeedback({
          type: 'error',
          message: 'Your role cannot save roster duties for that unit.',
        });
        return false;
      }

      const cleanPackingItems = input.packingItems
        .map((i) => i.trim().slice(0, 120))
        .filter(Boolean)
        .slice(0, 30);

      const entryId =
        input.id || `roster-${input.date}-${input.unitId}-${Math.random().toString(36).slice(2, 7)}`;
      const nowIso = new Date().toISOString();

      const normalized: RosterEntry = {
        id: entryId,
        date: input.date.trim().slice(0, 10),
        serviceName: input.serviceName.trim().slice(0, 120),
        unitId: input.unitId,
        dutyRole: input.dutyRole.trim().slice(0, 120),
        assignedUserId: input.assignedUserId.trim().slice(0, 128),
        assignedUserName: input.assignedUserName.trim().slice(0, 100),
        packingItems: cleanPackingItems,
        packingTime: input.packingTime.trim().slice(0, 40),
        packingVenue: input.packingVenue.trim().slice(0, 140),
        setupLocation: input.setupLocation.trim().slice(0, 140),
        setupTime: input.setupTime.trim().slice(0, 40),
        notes: input.notes.trim().slice(0, 500),
        createdBy: profile.uid,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      if (previewConfig.active) {
        setRosterEntries((prev) => {
          const exists = prev.some((r) => r.id === entryId);
          const next = exists
            ? prev.map((r) => (r.id === entryId ? normalized : r))
            : [...prev, normalized];
          return next.sort((a, b) => a.date.localeCompare(b.date));
        });
        setActionFeedback({
          type: 'success',
          message: input.id
            ? 'Duty updated. Your team can see it now.'
            : 'Roster duty saved. Your team can see it now.',
        });
        if (normalized.assignedUserId) {
          void emitNotification({
            category: 'duty_assigned',
            title: `Duty assigned: ${normalized.dutyRole}`,
            body: `${normalized.assignedUserName || 'Team member'} is scheduled for ${normalized.serviceName} (${normalized.setupTime || 'check roster'}).`,
            audience: 'user',
            targetUserId: normalized.assignedUserId,
            targetUnitId: normalized.unitId,
            linkTab: 'rosters',
            relatedId: entryId,
          });
        }
        return true;
      }

      try {
        await ensureUnitsExistForRosterWrite([input.unitId]);
        const ref = doc(db, 'rosterEntries', entryId);
        if (input.id) {
          await updateDoc(ref, {
            date: normalized.date,
            serviceName: normalized.serviceName,
            unitId: normalized.unitId,
            dutyRole: normalized.dutyRole,
            assignedUserId: normalized.assignedUserId,
            assignedUserName: normalized.assignedUserName,
            packingItems: normalized.packingItems,
            packingTime: normalized.packingTime,
            packingVenue: normalized.packingVenue,
            setupLocation: normalized.setupLocation,
            setupTime: normalized.setupTime,
            notes: normalized.notes,
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(ref, {
            date: normalized.date,
            serviceName: normalized.serviceName,
            unitId: normalized.unitId,
            dutyRole: normalized.dutyRole,
            assignedUserId: normalized.assignedUserId,
            assignedUserName: normalized.assignedUserName,
            packingItems: normalized.packingItems,
            packingTime: normalized.packingTime,
            packingVenue: normalized.packingVenue,
            setupLocation: normalized.setupLocation,
            setupTime: normalized.setupTime,
            notes: normalized.notes,
            createdBy: profile.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        if (normalized.assignedUserId) {
          void emitNotification({
            category: 'duty_assigned',
            title: `Duty assigned: ${normalized.dutyRole}`,
            body: `${normalized.assignedUserName || 'Team member'} is scheduled for ${normalized.serviceName} (${normalized.setupTime || 'check roster'}).`,
            audience: 'user',
            targetUserId: normalized.assignedUserId,
            targetUnitId: normalized.unitId,
            linkTab: 'rosters',
            relatedId: entryId,
          });
        }
        await loadWorkspaceCollections(profile);
        setActionFeedback({
          type: 'success',
          message: input.id
            ? 'Duty updated. Your team can see it now.'
            : 'Roster duty saved. Your team can see it now.',
        });
        return true;
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `rosterEntries/${entryId}`);
      }
    },
    [
      emitNotification,
      ensureUnitsExistForRosterWrite,
      loadWorkspaceCollections,
      previewConfig.active,
      profile,
    ],
  );

  const saveRosterEntriesBatch = useCallback(
    async (inputs: SaveRosterInput[]): Promise<boolean> => {
      if (!profile || inputs.length === 0) return false;
      for (const item of inputs) {
        if (!canManageRosterForUnit(profile.role, profile.unitId, item.unitId)) {
          setActionFeedback({
            type: 'error',
            message: 'One or more rows belong to a unit outside your permission scope.',
          });
          return false;
        }
      }

      const nowIso = new Date().toISOString();
      const built: RosterEntry[] = inputs.map((item, idx) => ({
        id:
          item.id ||
          `roster-${item.date}-${item.unitId}-${Date.now().toString(36)}-${idx}`,
        date: item.date.trim().slice(0, 10),
        serviceName: item.serviceName.trim().slice(0, 120),
        unitId: item.unitId,
        dutyRole: item.dutyRole.trim().slice(0, 120),
        assignedUserId: item.assignedUserId.trim().slice(0, 128),
        assignedUserName: item.assignedUserName.trim().slice(0, 100),
        packingItems: item.packingItems
          .map((p) => p.trim().slice(0, 120))
          .filter(Boolean)
          .slice(0, 30),
        packingTime: item.packingTime.trim().slice(0, 40),
        packingVenue: item.packingVenue.trim().slice(0, 140),
        setupLocation: item.setupLocation.trim().slice(0, 140),
        setupTime: item.setupTime.trim().slice(0, 40),
        notes: item.notes.trim().slice(0, 500),
        createdBy: profile.uid,
        createdAt: nowIso,
        updatedAt: nowIso,
      }));

      if (previewConfig.active) {
        setRosterEntries((prev) =>
          [...prev, ...built].sort((a, b) => a.date.localeCompare(b.date)),
        );
        setActionFeedback({
          type: 'success',
          message: `Roster saved (${built.length} ${built.length === 1 ? 'duty' : 'duties'}). Your team can see it now.`,
        });
        return true;
      }

      try {
        await ensureUnitsExistForRosterWrite(built.map((b) => b.unitId));
        const batch = writeBatch(db);
        for (const entry of built) {
          batch.set(doc(db, 'rosterEntries', entry.id), {
            date: entry.date,
            serviceName: entry.serviceName,
            unitId: entry.unitId,
            dutyRole: entry.dutyRole,
            assignedUserId: entry.assignedUserId,
            assignedUserName: entry.assignedUserName,
            packingItems: entry.packingItems,
            packingTime: entry.packingTime,
            packingVenue: entry.packingVenue,
            setupLocation: entry.setupLocation,
            setupTime: entry.setupTime,
            notes: entry.notes,
            createdBy: profile.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
        await loadWorkspaceCollections(profile);
        setActionFeedback({
          type: 'success',
          message: `Roster saved (${built.length} ${built.length === 1 ? 'duty' : 'duties'}). Your team can see it now.`,
        });
        return true;
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, 'rosterEntries');
      }
    },
    [
      ensureUnitsExistForRosterWrite,
      loadWorkspaceCollections,
      previewConfig.active,
      profile,
    ],
  );

  const deleteRosterEntry = useCallback(
    async (entryId: string) => {
      if (!profile) return;
      const target = rosterEntries.find((r) => r.id === entryId);
      if (!target || !canManageRosterForUnit(profile.role, profile.unitId, target.unitId)) {
        setActionFeedback({
          type: 'error',
          message: 'You do not have permission to delete this duty.',
        });
        return;
      }

      if (previewConfig.active) {
        setRosterEntries((prev) => prev.filter((r) => r.id !== entryId));
        setActionFeedback({ type: 'success', message: 'Roster duty removed.' });
        return;
      }

      try {
        await deleteDoc(doc(db, 'rosterEntries', entryId));
        await loadWorkspaceCollections(profile);
        setActionFeedback({ type: 'success', message: 'Roster duty removed.' });
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `rosterEntries/${entryId}`);
      }
    },
    [loadWorkspaceCollections, previewConfig.active, profile, rosterEntries],
  );

  const saveSop = useCallback(
    async (input: SaveSopInput): Promise<boolean> => {
      if (!profile || !canManageSopForUnit(profile.role, profile.unitId, input.unitId)) {
        setActionFeedback({
          type: 'error',
          message: 'Your role cannot publish SOPs for that unit.',
        });
        return false;
      }

      const cleanTitle = input.title.trim().slice(0, 160);
      if (cleanTitle.length < 2) {
        setActionFeedback({ type: 'error', message: 'SOP title must be at least 2 characters.' });
        return false;
      }

      const sopId =
        input.id || `sop-${input.unitId}-${Date.now().toString(36)}`;
      const nowIso = new Date().toISOString();
      const record: SopRecord = {
        id: sopId,
        title: cleanTitle,
        unitId: input.unitId,
        version: (input.version.trim() || 'v1.0').slice(0, 24),
        summary: input.summary.trim().slice(0, 400),
        fileUrl: input.fileUrl.trim().slice(0, 1000),
        fileName: input.fileName.trim().slice(0, 200),
        ...(input.storagePath ? { storagePath: input.storagePath.slice(0, 300) } : {}),
        extractedText: input.extractedText.trim().slice(0, 40000),
        createdBy: profile.uid,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      if (previewConfig.active) {
        setSops((prev) => {
          const exists = prev.some((s) => s.id === sopId);
          return exists ? prev.map((s) => (s.id === sopId ? record : s)) : [record, ...prev];
        });
        setActionFeedback({
          type: 'success',
          message: `"${cleanTitle}" is live in the SOP library.`,
        });
        return true;
      }

      try {
        const ref = doc(db, 'sops', sopId);
        const payload: Record<string, unknown> = {
          title: record.title,
          unitId: record.unitId,
          version: record.version,
          summary: record.summary,
          fileUrl: record.fileUrl,
          fileName: record.fileName,
          extractedText: record.extractedText,
          updatedAt: serverTimestamp(),
        };
        if (record.storagePath) payload.storagePath = record.storagePath;

        if (input.id) {
          await updateDoc(ref, payload);
        } else {
          await setDoc(ref, {
            ...payload,
            createdBy: profile.uid,
            createdAt: serverTimestamp(),
          });
        }
        await loadWorkspaceCollections(profile);
        setActionFeedback({
          type: 'success',
          message: `"${cleanTitle}" is live in the SOP library.`,
        });
        return true;
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `sops/${sopId}`);
      }
    },
    [loadWorkspaceCollections, previewConfig.active, profile],
  );

  const deleteSop = useCallback(
    async (sopId: string) => {
      if (!profile) return;
      const target = sops.find((s) => s.id === sopId);
      if (!target || !canManageSopForUnit(profile.role, profile.unitId, target.unitId)) {
        setActionFeedback({ type: 'error', message: 'You cannot delete this SOP.' });
        return;
      }

      if (previewConfig.active) {
        setSops((prev) => prev.filter((s) => s.id !== sopId));
        setActionFeedback({ type: 'success', message: 'SOP removed from library.' });
        return;
      }

      try {
        await deleteDoc(doc(db, 'sops', sopId));
        await loadWorkspaceCollections(profile);
        setActionFeedback({ type: 'success', message: 'SOP removed from library.' });
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `sops/${sopId}`);
      }
    },
    [loadWorkspaceCollections, previewConfig.active, profile, sops],
  );

  const saveRuleDoc = useCallback(
    async (input: SaveRuleInput): Promise<boolean> => {
      if (!profile || !canManageRules(profile.role)) {
        setActionFeedback({
          type: 'error',
          message: 'Only Admins and the Head of Department can publish rules or code of conduct.',
        });
        return false;
      }

      const cleanTitle = input.title.trim().slice(0, 160);
      const cleanContent = input.content.trim().slice(0, 20000);
      if (cleanTitle.length < 2 || cleanContent.length < 4) {
        setActionFeedback({
          type: 'error',
          message: 'Provide both a title and rule content (at least 4 characters).',
        });
        return false;
      }

      const ruleId = input.id || `rule-${Date.now().toString(36)}`;
      const nowIso = new Date().toISOString();
      const record: RuleRecord = {
        id: ruleId,
        title: cleanTitle,
        category: input.category,
        unitId: input.unitId || 'all',
        version: (input.version.trim() || 'v1.0').slice(0, 24),
        content: cleanContent,
        ...(input.fileUrl ? { fileUrl: input.fileUrl.slice(0, 1000) } : {}),
        ...(input.fileName ? { fileName: input.fileName.slice(0, 200) } : {}),
        ...(input.storagePath ? { storagePath: input.storagePath.slice(0, 300) } : {}),
        orderIndex: Math.max(0, Math.min(10000, Math.round(input.orderIndex))),
        isActive: input.isActive,
        createdBy: profile.uid,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      if (previewConfig.active) {
        setRules((prev) => {
          const exists = prev.some((r) => r.id === ruleId);
          const next = exists
            ? prev.map((r) => (r.id === ruleId ? record : r))
            : [...prev, record];
          return next.sort((a, b) => a.orderIndex - b.orderIndex);
        });
        setActionFeedback({
          type: 'success',
          message: `"${cleanTitle}" saved for the department.`,
        });
        return true;
      }

      try {
        const ref = doc(db, 'rules', ruleId);
        const payload: Record<string, unknown> = {
          title: record.title,
          category: record.category,
          unitId: record.unitId,
          version: record.version,
          content: record.content,
          orderIndex: record.orderIndex,
          isActive: record.isActive,
          updatedAt: serverTimestamp(),
        };
        if (record.fileUrl !== undefined) payload.fileUrl = record.fileUrl;
        if (record.fileName !== undefined) payload.fileName = record.fileName;
        if (record.storagePath !== undefined) payload.storagePath = record.storagePath;

        if (input.id) {
          await updateDoc(ref, payload);
        } else {
          await setDoc(ref, {
            ...payload,
            createdBy: profile.uid,
            createdAt: serverTimestamp(),
          });
        }
        await loadWorkspaceCollections(profile);
        setActionFeedback({
          type: 'success',
          message: `"${cleanTitle}" saved for the department.`,
        });
        return true;
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `rules/${ruleId}`);
      }
    },
    [loadWorkspaceCollections, previewConfig.active, profile],
  );

  const deleteRuleDoc = useCallback(
    async (ruleId: string) => {
      if (!profile || !canManageRules(profile.role)) {
        setActionFeedback({
          type: 'error',
          message: 'Only Admins and HODs can delete department rules.',
        });
        return;
      }

      if (previewConfig.active) {
        setRules((prev) => prev.filter((r) => r.id !== ruleId));
        setActionFeedback({ type: 'success', message: 'Rule removed.' });
        return;
      }

      try {
        await deleteDoc(doc(db, 'rules', ruleId));
        await loadWorkspaceCollections(profile);
        setActionFeedback({ type: 'success', message: 'Rule removed.' });
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `rules/${ruleId}`);
      }
    },
    [loadWorkspaceCollections, previewConfig.active, profile],
  );

  const saveKpi = useCallback(
    async (input: SaveKpiInput): Promise<boolean> => {
      if (!profile) return false;
      const effectiveLevel: KpiOwnerLevel =
        profile.role === 'unit_head' ? 'unit' : input.ownerLevel;
      const effectiveUnitId: AssignableUnitId =
        effectiveLevel === 'hod'
          ? ''
          : profile.role === 'unit_head'
            ? profile.unitId
            : input.unitId;

      if (!canEditKpi(profile.role, profile.unitId, effectiveLevel, effectiveUnitId)) {
        setActionFeedback({
          type: 'error',
          message: 'Your role cannot create or update KPIs at that level or unit.',
        });
        return false;
      }

      const cleanTitle = input.title.trim().slice(0, 160);
      const cleanTarget = input.target.trim().slice(0, 80);
      const cleanPeriod = input.period.trim().slice(0, 40);
      if (cleanTitle.length < 2 || cleanTarget.length < 1 || cleanPeriod.length < 2) {
        setActionFeedback({
          type: 'error',
          message: 'Fill in title, target, and period before saving.',
        });
        return false;
      }

      const kpiId =
        input.id ||
        `kpi-${effectiveLevel}-${effectiveUnitId || 'dept'}-${Date.now().toString(36)}`;
      const visibility = effectiveLevel === 'hod' ? 'leadership' : 'unit';
      const nowIso = new Date().toISOString();

      const existingKpi = input.id
        ? [...unitKpis, ...hodKpis].find((k) => k.id === input.id)
        : undefined;
      const cleanCurrentValue = (input.currentValue.trim() || '0').slice(0, 80);
      const nextHistory = appendKpiHistory(
        existingKpi?.history,
        cleanCurrentValue,
        nowIso,
      );

      const record: KpiRecord = {
        id: kpiId,
        title: cleanTitle,
        description: input.description.trim().slice(0, 500),
        target: cleanTarget,
        currentValue: cleanCurrentValue,
        unitOfMeasure: input.unitOfMeasure.trim().slice(0, 40),
        ownerLevel: effectiveLevel,
        ownerName: input.ownerName.trim().slice(0, 100),
        unitId: effectiveUnitId,
        visibility,
        period: cleanPeriod,
        history: nextHistory,
        isArchived: Boolean(input.isArchived),
        createdBy: existingKpi?.createdBy ?? profile.uid,
        createdAt: existingKpi?.createdAt ?? nowIso,
        updatedAt: nowIso,
      };

      if (previewConfig.active) {
        if (effectiveLevel === 'hod') {
          setHodKpis((prev) => {
            const exists = prev.some((k) => k.id === kpiId);
            return exists ? prev.map((k) => (k.id === kpiId ? record : k)) : [record, ...prev];
          });
        } else {
          setUnitKpis((prev) => {
            const exists = prev.some((k) => k.id === kpiId);
            return exists ? prev.map((k) => (k.id === kpiId ? record : k)) : [record, ...prev];
          });
        }
        void emitNotification({
          category: 'kpi_updated',
          title: `KPI updated: ${record.title}`,
          body: `Now at ${record.currentValue} (target ${record.target}).`,
          audience: effectiveLevel === 'hod' ? 'leadership' : 'unit',
          targetUnitId: effectiveLevel === 'hod' ? '' : effectiveUnitId,
          linkTab: 'dashboard',
          relatedId: kpiId,
        });
        setActionFeedback({
          type: 'success',
          message: input.id ? 'KPI updated.' : 'KPI added and live.',
        });
        return true;
      }

      try {
        const ref = doc(db, 'kpis', kpiId);
        if (input.id) {
          const updatePayload: Record<string, unknown> = {
            title: record.title,
            description: record.description,
            target: record.target,
            currentValue: record.currentValue,
            unitOfMeasure: record.unitOfMeasure,
            ownerName: record.ownerName,
            period: record.period,
            history: record.history,
            isArchived: record.isArchived,
            updatedAt: serverTimestamp(),
          };
          if (profile.role === 'admin' || profile.role === 'hod') {
            updatePayload.ownerLevel = record.ownerLevel;
            updatePayload.unitId = record.unitId;
            updatePayload.visibility = record.visibility;
          }
          await updateDoc(ref, updatePayload);
        } else {
          await setDoc(ref, {
            title: record.title,
            description: record.description,
            target: record.target,
            currentValue: record.currentValue,
            unitOfMeasure: record.unitOfMeasure,
            ownerLevel: record.ownerLevel,
            ownerName: record.ownerName,
            unitId: record.unitId,
            visibility: record.visibility,
            period: record.period,
            history: record.history,
            isArchived: false,
            createdBy: profile.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        void emitNotification({
          category: 'kpi_updated',
          title: `KPI updated: ${record.title}`,
          body: `Now at ${record.currentValue} (target ${record.target}).`,
          audience: effectiveLevel === 'hod' ? 'leadership' : 'unit',
          targetUnitId: effectiveLevel === 'hod' ? '' : effectiveUnitId,
          linkTab: 'dashboard',
          relatedId: kpiId,
        });
        await loadWorkspaceCollections(profile);
        setActionFeedback({
          type: 'success',
          message: input.id ? 'KPI updated.' : 'KPI added and live.',
        });
        return true;
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `kpis/${kpiId}`);
      }
    },
    [
      emitNotification,
      hodKpis,
      loadWorkspaceCollections,
      previewConfig.active,
      profile,
      unitKpis,
    ],
  );

  const quickUpdateKpiValue = useCallback(
    async (kpiId: string, nextValue: string): Promise<boolean> => {
      if (!profile) return false;
      const target = [...unitKpis, ...hodKpis].find((k) => k.id === kpiId);
      if (
        !target ||
        !canEditKpi(profile.role, profile.unitId, target.ownerLevel, target.unitId)
      ) {
        setActionFeedback({
          type: 'error',
          message: 'You do not have permission to update this KPI.',
        });
        return false;
      }
      const cleanValue = nextValue.trim().slice(0, 80);
      if (!cleanValue) {
        setActionFeedback({
          type: 'error',
          message: 'Enter a value before saving.',
        });
        return false;
      }
      const nowIso = new Date().toISOString();
      const nextHistory = appendKpiHistory(target.history, cleanValue, nowIso);
      const updated: KpiRecord = {
        ...target,
        currentValue: cleanValue,
        history: nextHistory,
        updatedAt: nowIso,
      };

      if (target.ownerLevel === 'hod') {
        setHodKpis((prev) => prev.map((k) => (k.id === kpiId ? updated : k)));
      } else {
        setUnitKpis((prev) => prev.map((k) => (k.id === kpiId ? updated : k)));
      }

      if (previewConfig.active) {
        void emitNotification({
          category: 'kpi_updated',
          title: `KPI updated: ${target.title}`,
          body: `Updated to ${cleanValue} (target ${target.target}).`,
          audience: target.ownerLevel === 'hod' ? 'leadership' : 'unit',
          targetUnitId: target.ownerLevel === 'hod' ? '' : target.unitId,
          linkTab: 'dashboard',
          relatedId: kpiId,
        });
        setActionFeedback({
          type: 'success',
          message: `${target.title} updated to ${cleanValue}.`,
        });
        return true;
      }

      try {
        await updateDoc(doc(db, 'kpis', kpiId), {
          currentValue: cleanValue,
          history: nextHistory,
          updatedAt: serverTimestamp(),
        });
        void emitNotification({
          category: 'kpi_updated',
          title: `KPI updated: ${target.title}`,
          body: `Updated to ${cleanValue} (target ${target.target}).`,
          audience: target.ownerLevel === 'hod' ? 'leadership' : 'unit',
          targetUnitId: target.ownerLevel === 'hod' ? '' : target.unitId,
          linkTab: 'dashboard',
          relatedId: kpiId,
        });
        setActionFeedback({
          type: 'success',
          message: `${target.title} updated to ${cleanValue}.`,
        });
        return true;
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `kpis/${kpiId}`);
      }
    },
    [emitNotification, hodKpis, previewConfig.active, profile, unitKpis],
  );

  const toggleArchiveKpi = useCallback(
    async (kpiId: string, archived: boolean) => {
      if (!profile) return;
      const target = [...unitKpis, ...hodKpis].find((k) => k.id === kpiId);
      if (
        !target ||
        !canEditKpi(profile.role, profile.unitId, target.ownerLevel, target.unitId)
      ) {
        setActionFeedback({
          type: 'error',
          message: 'You do not have permission to archive this KPI.',
        });
        return;
      }

      if (previewConfig.active) {
        if (target.ownerLevel === 'hod') {
          setHodKpis((prev) =>
            prev.map((k) => (k.id === kpiId ? { ...k, isArchived: archived } : k)),
          );
        } else {
          setUnitKpis((prev) =>
            prev.map((k) => (k.id === kpiId ? { ...k, isArchived: archived } : k)),
          );
        }
        setActionFeedback({
          type: 'success',
          message: archived ? 'KPI archived.' : 'KPI restored to active view.',
        });
        return;
      }

      try {
        await updateDoc(doc(db, 'kpis', kpiId), {
          isArchived: archived,
          updatedAt: serverTimestamp(),
        });
        await loadWorkspaceCollections(profile);
        setActionFeedback({
          type: 'success',
          message: archived ? 'KPI archived.' : 'KPI restored to active view.',
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `kpis/${kpiId}`);
      }
    },
    [hodKpis, loadWorkspaceCollections, previewConfig.active, profile, unitKpis],
  );

  const deleteKpi = useCallback(
    async (kpiId: string) => {
      if (!profile) return;
      const target = [...unitKpis, ...hodKpis].find((k) => k.id === kpiId);
      if (
        !target ||
        !canEditKpi(profile.role, profile.unitId, target.ownerLevel, target.unitId)
      ) {
        setActionFeedback({
          type: 'error',
          message: 'You do not have permission to delete this KPI.',
        });
        return;
      }

      if (previewConfig.active) {
        setUnitKpis((prev) => prev.filter((k) => k.id !== kpiId));
        setHodKpis((prev) => prev.filter((k) => k.id !== kpiId));
        setActionFeedback({ type: 'success', message: 'KPI deleted.' });
        return;
      }

      try {
        await deleteDoc(doc(db, 'kpis', kpiId));
        await loadWorkspaceCollections(profile);
        setActionFeedback({ type: 'success', message: 'KPI deleted.' });
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `kpis/${kpiId}`);
      }
    },
    [hodKpis, loadWorkspaceCollections, previewConfig.active, profile, unitKpis],
  );

  const submitSyncFeedback = useCallback(
    async (input: {
      question: string;
      answer: string;
      rating: 'up' | 'down';
      sourceLabels: string[];
    }) => {
      if (!profile) return;
      const cleanQuestion = input.question.trim().slice(0, 500) || 'Question';
      const cleanAnswer = input.answer.trim().slice(0, 2000) || 'Answer';
      const cleanSources = input.sourceLabels
        .map((s) => s.trim().slice(0, 120))
        .filter(Boolean)
        .slice(0, 8);
      const feedbackId = `fb-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

      const record: SyncFeedbackRecord = {
        id: feedbackId,
        userId: profile.uid,
        userName: profile.displayName.slice(0, 100),
        userRole: profile.role,
        unitId: profile.unitId,
        question: cleanQuestion,
        answer: cleanAnswer,
        rating: input.rating,
        sourceLabels: cleanSources,
        createdAt: new Date().toISOString(),
      };

      if (previewConfig.active) {
        setSyncFeedback((prev) => [record, ...prev]);
        return;
      }

      try {
        await setDoc(doc(db, 'syncFeedback', feedbackId), {
          userId: record.userId,
          userName: record.userName,
          userRole: record.userRole,
          unitId: record.unitId,
          question: record.question,
          answer: record.answer,
          rating: record.rating,
          sourceLabels: record.sourceLabels,
          createdAt: serverTimestamp(),
        });
        if (profile.role === 'admin' || profile.role === 'hod') {
          setSyncFeedback((prev) => [record, ...prev]);
        }
      } catch {
        // Non-blocking feedback write
      }
    },
    [previewConfig.active, profile],
  );

  const logSyncUnanswered = useCallback(
    async (question: string) => {
      if (!profile) return;
      const cleanQuestion = question.trim().slice(0, 500);
      if (!cleanQuestion) return;
      const logId = `unans-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const nowIso = new Date().toISOString();

      const record: SyncUnansweredRecord = {
        id: logId,
        userId: profile.uid,
        userName: profile.displayName.slice(0, 100),
        userRole: profile.role,
        unitId: profile.unitId,
        question: cleanQuestion,
        resolved: false,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      if (previewConfig.active) {
        setSyncUnanswered((prev) => [record, ...prev]);
        return;
      }

      try {
        await setDoc(doc(db, 'syncUnanswered', logId), {
          userId: record.userId,
          userName: record.userName,
          userRole: record.userRole,
          unitId: record.unitId,
          question: record.question,
          resolved: false,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        if (profile.role === 'admin' || profile.role === 'hod') {
          setSyncUnanswered((prev) => [record, ...prev]);
        }
      } catch {
        // Non-blocking unanswered log
      }
    },
    [previewConfig.active, profile],
  );

  const resolveSyncUnanswered = useCallback(
    async (logId: string, resolved: boolean) => {
      if (!profile || (profile.role !== 'admin' && profile.role !== 'hod')) {
        setActionFeedback({
          type: 'error',
          message: 'Only Admins and HODs can update unanswered Sync logs.',
        });
        return;
      }

      setSyncUnanswered((prev) =>
        prev.map((item) => (item.id === logId ? { ...item, resolved } : item)),
      );

      if (previewConfig.active) {
        setActionFeedback({
          type: 'success',
          message: resolved ? 'Marked as addressed.' : 'Reopened for follow-up.',
        });
        return;
      }

      try {
        await updateDoc(doc(db, 'syncUnanswered', logId), {
          resolved,
          updatedAt: serverTimestamp(),
        });
        setActionFeedback({
          type: 'success',
          message: resolved ? 'Marked as addressed.' : 'Reopened for follow-up.',
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `syncUnanswered/${logId}`);
      }
    },
    [previewConfig.active, profile],
  );

  const updateSyncDailyLimit = useCallback(
    async (nextLimit: number): Promise<boolean> => {
      if (!profile || profile.role !== 'admin') {
        setActionFeedback({
          type: 'error',
          message: 'Only Admins can change the daily Sync message limit.',
        });
        return false;
      }

      const clamped = clampDailyLimit(nextLimit);
      setSyncDailyLimit(clamped);
      setPreviewSyncDailyLimit(clamped);

      if (previewConfig.active) {
        setActionFeedback({
          type: 'success',
          message: `Sync daily limit updated to ${clamped} messages per person.`,
        });
        return true;
      }

      try {
        const ref = doc(db, 'syncConfig', 'default');
        const existingSnap = await getDoc(ref);
        if (existingSnap.exists()) {
          await updateDoc(ref, {
            dailyLimitPerUser: clamped,
            updatedBy: profile.uid,
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(ref, {
            id: 'default',
            dailyLimitPerUser: clamped,
            updatedBy: profile.uid,
            updatedAt: serverTimestamp(),
          });
        }
        await syncAdminDailyLimitToServer({
          firebaseUser,
          dailyLimitPerUser: clamped,
          isPreviewMode: false,
        });
        setActionFeedback({
          type: 'success',
          message: `Sync daily limit updated to ${clamped} messages per person.`,
        });
        return true;
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, 'syncConfig/default');
      }
    },
    [firebaseUser, previewConfig.active, profile],
  );

  const openTour = useCallback(() => {
    setTourOpen(true);
  }, []);

  const closeTour = useCallback(() => {
    setTourOpen(false);
  }, []);

  const completeAppTour = useCallback(async () => {
    setTourOpen(false);
    if (!profile) return;
    const updated: UserProfile = {
      ...profile,
      tourCompleted: true,
      updatedAt: new Date().toISOString(),
    };
    setProfile(updated);

    if (isLocalPreview) {
      if (previewConfig.newUser || demoSessionActive) {
        savePreviewNewUserState({
          displayName: updated.displayName,
          unitId: updated.unitId,
          phone: privateInfo?.phone ?? '',
          photoURL: updated.photoURL,
          onboardingComplete: updated.onboardingComplete,
          onboardingStep: updated.onboardingStep ?? 7,
          rulesAcknowledged: updated.rulesAcknowledged,
          unitConfirmed: updated.unitConfirmed !== false,
          tourCompleted: true,
        });
      }
      return;
    }

    try {
      await updateDoc(doc(db, 'users', profile.uid), {
        tourCompleted: true,
        updatedAt: serverTimestamp(),
      });
    } catch {
      // Non-fatal
    }
  }, [demoSessionActive, isLocalPreview, previewConfig.newUser, privateInfo?.phone, profile]);

  const saveOnboardingProgress = useCallback(
    async (
      step: number,
      patch?: {
        displayName?: string;
        unitId?: AssignableUnitId;
        photoURL?: string;
        rulesAcknowledged?: boolean;
      },
    ) => {
      if (!profile) return;
      const clampedStep = Number.isFinite(step)
        ? Math.max(1, Math.min(12, Math.round(step)))
        : clampOnboardingStep(step);
      const nextName = patch?.displayName
        ? sanitizeDisplayName(patch.displayName)
        : profile.displayName;
      const nextUnit =
        patch?.unitId !== undefined ? patch.unitId : profile.unitId;
      const nextRules =
        patch?.rulesAcknowledged !== undefined
          ? patch.rulesAcknowledged
          : profile.rulesAcknowledged;
      const nextPhoto =
        patch?.photoURL !== undefined ? patch.photoURL : profile.photoURL;

      if (patch?.photoURL !== undefined) {
        saveLocalAvatarPhoto(profile.uid, patch.photoURL);
      }

      const updated: UserProfile = {
        ...profile,
        displayName: nextName,
        unitId: nextUnit,
        photoURL: nextPhoto,
        onboardingStep: clampedStep,
        rulesAcknowledged: nextRules,
        updatedAt: new Date().toISOString(),
      };
      setProfile(updated);

      if (isLocalPreview) {
        if (previewConfig.newUser || demoSessionActive) {
          savePreviewNewUserState({
            displayName: nextName,
            unitId: nextUnit,
            phone: privateInfo?.phone ?? '',
            photoURL: nextPhoto,
            onboardingComplete: false,
            onboardingStep: clampedStep,
            rulesAcknowledged: nextRules,
            unitConfirmed: false,
            tourCompleted: false,
            memberDetails: myMemberDetails,
          });
        }
        return;
      }

      try {
        await updateDoc(doc(db, 'users', profile.uid), {
          displayName: nextName,
          unitId: nextUnit,
          onboardingStep: clampedStep,
          rulesAcknowledged: nextRules,
          updatedAt: serverTimestamp(),
        });
      } catch {
        // Local draft keeps step resumable even if offline
      }
    },
    [
      demoSessionActive,
      isLocalPreview,
      myMemberDetails,
      previewConfig.newUser,
      privateInfo?.phone,
      profile,
    ],
  );

  const completeOnboarding = useCallback(
    async (payload: {
      displayName: string;
      unitId: UnitSlug;
      birthdayDay: number;
      birthdayMonth: number;
      birthdayYear: number;
      memberType: MemberType;
      academicDepartment: string;
      course: string;
      level: string;
      hostel: string;
      hobbies: string[];
      skills: string[];
      phone: string;
      photoURL: string;
      rulesAcknowledged: boolean;
    }): Promise<boolean> => {
      if (!profile) return false;
      const cleanName = sanitizeDisplayName(payload.displayName);
      const cleanPhone = sanitizePhone(payload.phone);
      const safePhotoForFirestore =
        payload.photoURL && !payload.photoURL.startsWith('data:')
          ? sanitizePhotoUrl(payload.photoURL)
          : profile.photoURL && !profile.photoURL.startsWith('data:')
            ? sanitizePhotoUrl(profile.photoURL)
            : '';

      if (payload.photoURL) {
        saveLocalAvatarPhoto(profile.uid, payload.photoURL);
      }

      const nowIso = new Date().toISOString();
      const sanitizedDetails = sanitizeMemberDetailsInput({
        uid: profile.uid,
        unitId: payload.unitId,
        preferredName: cleanName,
        birthdayDay: payload.birthdayDay,
        birthdayMonth: payload.birthdayMonth,
        birthdayYear: payload.birthdayYear,
        memberType: payload.memberType,
        academicDepartment: payload.academicDepartment,
        course: payload.course,
        level: payload.level,
        hostel: payload.hostel,
        hobbies: payload.hobbies,
        skills: payload.skills,
      });

      const savedDetails: MemberDetails = {
        ...sanitizedDetails,
        updatedAt: nowIso,
      };

      const updatedProfile: UserProfile = {
        ...profile,
        displayName: cleanName,
        unitId: payload.unitId,
        photoURL: payload.photoURL || safePhotoForFirestore,
        onboardingComplete: true,
        onboardingStep: 10,
        rulesAcknowledged: true,
        unitConfirmed:
          profile.role !== 'member'
            ? true
            : profile.unitConfirmed === true && profile.unitId === payload.unitId
              ? true
              : false,
        tourCompleted: false,
        updatedAt: nowIso,
      };

      const updatedPrivate: UserPrivateInfo = {
        uid: profile.uid,
        email: privateInfo?.email || firebaseUser?.email || '',
        phone: cleanPhone,
        updatedAt: nowIso,
      };

      clearOnboardingDraft(profile.uid);
      setProfile(updatedProfile);
      setPrivateInfo(updatedPrivate);
      setMyMemberDetails(savedDetails);
      setMemberDetailsByUid({ [profile.uid]: savedDetails });
      setDirectory([updatedProfile]);
      setRosterEntries([]);
      setUnitKpis([]);
      setTasks([]);
      setTourOpen(true);

      void syncMemberVerificationDoc(updatedProfile, units, !isLocalPreview);

      if (isLocalPreview) {
        if (previewConfig.newUser || demoSessionActive) {
          savePreviewNewUserState({
            displayName: cleanName,
            unitId: payload.unitId,
            phone: cleanPhone,
            photoURL: payload.photoURL || '',
            onboardingComplete: true,
            onboardingStep: 10,
            rulesAcknowledged: true,
            unitConfirmed: updatedProfile.unitConfirmed !== false,
            tourCompleted: false,
            memberDetails: savedDetails,
          });
        }
        setActionFeedback({
          type: 'success',
          message: 'Welcome to Synergy Hub! Let us take a quick look around.',
        });
        return true;
      }

      try {
        await updateDoc(doc(db, 'users', profile.uid), {
          displayName: cleanName,
          unitId: payload.unitId,
          photoURL: safePhotoForFirestore,
          onboardingComplete: true,
          onboardingStep: 10,
          rulesAcknowledged: true,
          tourCompleted: false,
          updatedAt: serverTimestamp(),
        });
        await setDoc(
          doc(db, 'users', profile.uid, 'private', 'info'),
          {
            uid: profile.uid,
            email: updatedPrivate.email.slice(0, 254),
            phone: cleanPhone,
            updatedAt: serverTimestamp(),
          },
          { merge: true },
        );
        await setDoc(doc(db, 'memberDetails', profile.uid), {
          ...sanitizedDetails,
          updatedAt: serverTimestamp(),
        });
        await loadWorkspaceCollections(updatedProfile);
        setActionFeedback({
          type: 'success',
          message: 'Welcome to Synergy Hub! Let us take a quick look around.',
        });
        return true;
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `users/${profile.uid}`);
        return false;
      }
    },
    [
      demoSessionActive,
      firebaseUser?.email,
      isLocalPreview,
      loadWorkspaceCollections,
      previewConfig.newUser,
      privateInfo?.email,
      profile,
      syncMemberVerificationDoc,
      units,
    ],
  );

  const confirmOrReassignMemberUnit = useCallback(
    async (targetUserId: string, unitId: UnitSlug) => {
      if (!profile) return;
      const target = directory.find((m) => m.uid === targetUserId);
      if (
        !target ||
        !canConfirmNewMember(profile.role, profile.unitId, target.unitId, target.role)
      ) {
        setActionFeedback({
          type: 'error',
          message: 'You do not have permission to confirm this member.',
        });
        return;
      }

      const unitName = units.find((u) => u.id === unitId)?.name ?? unitId;
      const confirmedTarget: UserProfile = {
        ...target,
        unitId,
        unitConfirmed: true,
        updatedAt: new Date().toISOString(),
      };

      if (isLocalPreview) {
        setDirectory((prev) =>
          prev.map((m) => (m.uid === targetUserId ? confirmedTarget : m)),
        );
        setMemberDetailsByUid((prev) =>
          prev[targetUserId]
            ? { ...prev, [targetUserId]: { ...prev[targetUserId], unitId } }
            : prev,
        );
        void syncMemberVerificationDoc(confirmedTarget, units, false);
        setActionFeedback({
          type: 'success',
          message: `${target.displayName} confirmed in ${unitName}.`,
        });
        void emitNotification({
          category: 'unit_confirmed',
          title: `Welcome to ${unitName}`,
          body: `${profile.displayName} confirmed your unit placement in ${unitName}.`,
          audience: 'user',
          targetUserId: targetUserId,
          targetUnitId: unitId,
          linkTab: 'dashboard',
          relatedId: targetUserId,
        });
        return;
      }

      try {
        await updateDoc(doc(db, 'users', targetUserId), {
          unitId,
          unitConfirmed: true,
          updatedAt: serverTimestamp(),
        });
        try {
          await updateDoc(doc(db, 'memberDetails', targetUserId), {
            unitId,
            updatedAt: serverTimestamp(),
          });
        } catch {
          // Member may not have created a memberDetails doc yet
        }
        setDirectory((prev) =>
          prev.map((m) => (m.uid === targetUserId ? confirmedTarget : m)),
        );
        setMemberDetailsByUid((prev) =>
          prev[targetUserId]
            ? { ...prev, [targetUserId]: { ...prev[targetUserId], unitId } }
            : prev,
        );
        void syncMemberVerificationDoc(confirmedTarget, units, true);
        void emitNotification({
          category: 'unit_confirmed',
          title: `Welcome to ${unitName}`,
          body: `${profile.displayName} confirmed your unit placement in ${unitName}.`,
          audience: 'user',
          targetUserId: targetUserId,
          targetUnitId: unitId,
          linkTab: 'dashboard',
          relatedId: targetUserId,
        });
        setActionFeedback({
          type: 'success',
          message: `${target.displayName} confirmed in ${unitName}.`,
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `users/${targetUserId}`);
      }
    },
    [
      directory,
      emitNotification,
      isLocalPreview,
      profile,
      syncMemberVerificationDoc,
      units,
    ],
  );

  const saveMinistryContent = useCallback(
    async (
      next: Omit<MinistryContent, 'id' | 'updatedBy' | 'updatedAt'>,
    ): Promise<boolean> => {
      if (!profile || !canManageMinistryContent(profile.role)) {
        setActionFeedback({
          type: 'error',
          message: 'Only Admins and the HOD can edit ministry onboarding info.',
        });
        return false;
      }

      const merged = mergeMinistryContent({
        ...next,
        id: 'default',
        updatedBy: profile.uid,
        updatedAt: new Date().toISOString(),
      });

      if (previewConfig.active) {
        setMinistryContent(merged);
        setActionFeedback({
          type: 'success',
          message: 'Ministry onboarding info saved.',
        });
        return true;
      }

      try {
        await setDoc(doc(db, 'ministryContent', 'default'), {
          id: 'default',
          welcomeMessage: merged.welcomeMessage.slice(0, 600),
          visionTitle: merged.visionTitle.slice(0, 80),
          visionBody: merged.visionBody.slice(0, 1500),
          missionTitle: merged.missionTitle.slice(0, 80),
          missionBody: merged.missionBody.slice(0, 1500),
          unitCopy: {
            console: {
              summary: merged.unitCopy.console.summary.slice(0, 300),
              details: merged.unitCopy.console.details.slice(0, 800),
            },
            'maintenance-electrical': {
              summary: merged.unitCopy['maintenance-electrical'].summary.slice(0, 300),
              details: merged.unitCopy['maintenance-electrical'].details.slice(0, 800),
            },
            'audio-editing': {
              summary: merged.unitCopy['audio-editing'].summary.slice(0, 300),
              details: merged.unitCopy['audio-editing'].details.slice(0, 800),
            },
            'quality-control': {
              summary: merged.unitCopy['quality-control'].summary.slice(0, 300),
              details: merged.unitCopy['quality-control'].details.slice(0, 800),
            },
          },
          updatedBy: profile.uid,
          updatedAt: serverTimestamp(),
        });
        setMinistryContent(merged);
        setActionFeedback({
          type: 'success',
          message: 'Ministry onboarding info updated for new members.',
        });
        return true;
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, 'ministryContent/default');
        return false;
      }
    },
    [previewConfig.active, profile],
  );

  const createAnnouncement = useCallback(
    async (input: {
      title: string;
      message: string;
      targetUnits: AnnouncementTargetUnit[];
      eventDate?: string;
    }): Promise<boolean> => {
      if (!profile) return false;
      const requestedTargets: AnnouncementTargetUnit[] =
        profile.role === 'unit_head' && profile.unitId
          ? [profile.unitId]
          : input.targetUnits.length > 0
            ? input.targetUnits
            : ['all'];

      if (!canWriteAnnouncement(profile.role, profile.unitId, requestedTargets)) {
        setActionFeedback({
          type: 'error',
          message: 'Your role cannot post announcements to that audience.',
        });
        return false;
      }

      const cleanTitle = input.title.trim().slice(0, 140);
      const cleanMessage = input.message.trim().slice(0, 1200);
      const cleanEventDate = (input.eventDate ?? '').trim().slice(0, 20);
      if (cleanTitle.length < 2 || cleanMessage.length < 2) {
        setActionFeedback({
          type: 'error',
          message: 'Enter both a title and a short announcement message.',
        });
        return false;
      }

      const announcementId = `ann-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      const nowIso = new Date().toISOString();
      const record: AnnouncementRecord = {
        id: announcementId,
        title: cleanTitle,
        message: cleanMessage,
        targetUnits: requestedTargets,
        ...(cleanEventDate ? { eventDate: cleanEventDate } : {}),
        authorId: profile.uid,
        authorName: profile.displayName.slice(0, 100),
        authorRole: profile.role,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      setAnnouncements((prev) => [record, ...prev]);

      const notifyAudience = async () => {
        if (requestedTargets.includes('all')) {
          await emitNotification({
            category: 'announcement',
            title: cleanTitle,
            body: cleanMessage.slice(0, 180),
            audience: 'all',
            targetUnitId: '',
            linkTab: 'dashboard',
            relatedId: announcementId,
          });
        } else {
          for (const unitSlug of requestedTargets) {
            if (unitSlug === 'all') continue;
            await emitNotification({
              category: 'announcement',
              title: cleanTitle,
              body: cleanMessage.slice(0, 180),
              audience: 'unit',
              targetUnitId: unitSlug,
              linkTab: 'dashboard',
              relatedId: announcementId,
            });
          }
        }
      };

      if (previewConfig.active) {
        await notifyAudience();
        setActionFeedback({
          type: 'success',
          message: 'Announcement posted to your team.',
        });
        return true;
      }

      try {
        const payload: Record<string, unknown> = {
          title: record.title,
          message: record.message,
          targetUnits: record.targetUnits,
          authorId: record.authorId,
          authorName: record.authorName,
          authorRole: record.authorRole,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (cleanEventDate) payload.eventDate = cleanEventDate;
        await setDoc(doc(db, 'announcements', announcementId), payload);
        await notifyAudience();
        setActionFeedback({
          type: 'success',
          message: 'Announcement posted to your team.',
        });
        return true;
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `announcements/${announcementId}`);
      }
    },
    [emitNotification, previewConfig.active, profile],
  );

  const deleteAnnouncement = useCallback(
    async (announcementId: string) => {
      if (!profile) return;
      const target = announcements.find((a) => a.id === announcementId);
      if (
        !target ||
        !canWriteAnnouncement(profile.role, profile.unitId, target.targetUnits)
      ) {
        setActionFeedback({
          type: 'error',
          message: 'You do not have permission to remove this announcement.',
        });
        return;
      }

      setAnnouncements((prev) => prev.filter((a) => a.id !== announcementId));

      if (previewConfig.active) {
        setActionFeedback({ type: 'success', message: 'Announcement removed.' });
        return;
      }

      try {
        await deleteDoc(doc(db, 'announcements', announcementId));
        setActionFeedback({ type: 'success', message: 'Announcement removed.' });
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `announcements/${announcementId}`);
      }
    },
    [announcements, previewConfig.active, profile],
  );

  const addLeaderMemberNote = useCallback(
    async (input: {
      memberId: string;
      unitId: UnitSlug;
      content: string;
    }): Promise<boolean> => {
      if (!profile || !canAccessLeaderNotesForUnit(profile.role, profile.unitId, input.unitId)) {
        setActionFeedback({
          type: 'error',
          message: 'You can only add leader notes for members in your leadership scope.',
        });
        return false;
      }
      const cleanContent = input.content.trim().slice(0, 1000);
      if (cleanContent.length < 2) {
        setActionFeedback({
          type: 'error',
          message: 'Write a short factual note before saving.',
        });
        return false;
      }

      const noteId = `note-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      const nowIso = new Date().toISOString();
      const record: LeaderMemberNote = {
        id: noteId,
        memberId: input.memberId,
        unitId: input.unitId,
        content: cleanContent,
        authorId: profile.uid,
        authorName: profile.displayName.slice(0, 100),
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      setLeaderNotes((prev) => [record, ...prev]);

      if (previewConfig.active) {
        setActionFeedback({ type: 'success', message: 'Leader note saved.' });
        return true;
      }

      try {
        await setDoc(doc(db, 'leaderMemberNotes', noteId), {
          memberId: record.memberId,
          unitId: record.unitId,
          content: record.content,
          authorId: record.authorId,
          authorName: record.authorName,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        setActionFeedback({ type: 'success', message: 'Leader note saved.' });
        return true;
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `leaderMemberNotes/${noteId}`);
      }
    },
    [previewConfig.active, profile],
  );

  const deleteLeaderMemberNote = useCallback(
    async (noteId: string) => {
      if (!profile) return;
      const target = leaderNotes.find((n) => n.id === noteId);
      if (
        !target ||
        !canAccessLeaderNotesForUnit(profile.role, profile.unitId, target.unitId)
      ) {
        setActionFeedback({
          type: 'error',
          message: 'You do not have permission to remove this note.',
        });
        return;
      }

      setLeaderNotes((prev) => prev.filter((n) => n.id !== noteId));

      if (previewConfig.active) {
        setActionFeedback({ type: 'success', message: 'Leader note removed.' });
        return;
      }

      try {
        await deleteDoc(doc(db, 'leaderMemberNotes', noteId));
        setActionFeedback({ type: 'success', message: 'Leader note removed.' });
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `leaderMemberNotes/${noteId}`);
      }
    },
    [leaderNotes, previewConfig.active, profile],
  );

  const visibleAnnouncements = useMemo(() => {
    if (!profile) return [];
    return filterVisibleAnnouncements(announcements, profile).filter((a) =>
      canReadAnnouncement(
        profile.role,
        profile.unitId,
        a.targetUnits,
        profile.unitConfirmed !== false,
      ),
    );
  }, [announcements, profile]);

  const notifications = useMemo(() => {
    if (!profile) return [];
    const now = previewConfig.nowMs ? new Date(previewConfig.nowMs) : new Date();
    const reminders = computeSetupReminderNotifications({
      profile,
      rosterEntries,
      now,
    });
    return filterVisibleNotifications({
      notifications: rawNotifications,
      computedReminders: reminders,
      profile,
      mutedCategories: mutedNotificationCategories,
    });
  }, [
    mutedNotificationCategories,
    previewConfig.nowMs,
    profile,
    rawNotifications,
    rosterEntries,
  ]);

  const unreadNotificationCount = useMemo(() => {
    if (notifications.length === 0) return 0;
    const readSet = new Set(readNotificationIds);
    return notifications.filter((n) => !readSet.has(n.id)).length;
  }, [notifications, readNotificationIds]);

  const markNotificationRead = useCallback(
    (notificationId: string) => {
      if (!profile) return;
      setReadNotificationIds((prev) => {
        if (prev.includes(notificationId)) return prev;
        const next = [...prev, notificationId];
        writeReadNotificationIds(profile.uid, next);
        return next;
      });
    },
    [profile],
  );

  const markAllNotificationsRead = useCallback(() => {
    if (!profile) return;
    setReadNotificationIds((prev) => {
      const merged = Array.from(new Set([...prev, ...notifications.map((n) => n.id)]));
      writeReadNotificationIds(profile.uid, merged);
      return merged;
    });
  }, [notifications, profile]);

  const toggleNotificationCategoryMute = useCallback(
    async (category: NotificationCategory) => {
      if (!profile) return;
      const isCurrentlyMuted = mutedNotificationCategories.includes(category);
      const nextMuted = isCurrentlyMuted
        ? mutedNotificationCategories.filter((c) => c !== category)
        : [...mutedNotificationCategories, category];

      setMutedNotificationCategories(nextMuted);
      writeLocalMutedCategories(profile.uid, nextMuted);
      setProfile((prev) =>
        prev ? { ...prev, mutedNotificationCategories: nextMuted } : prev,
      );

      if (previewConfig.active) return;

      try {
        await updateDoc(doc(db, 'users', profile.uid), {
          mutedNotificationCategories: nextMuted,
          updatedAt: serverTimestamp(),
        });
      } catch {
        // Local storage preserves preference if offline
      }
    },
    [mutedNotificationCategories, previewConfig.active, profile],
  );

  const requestBrowserPushPermission = useCallback(async (): Promise<boolean> => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setActionFeedback({
        type: 'error',
        message: 'Browser notifications are not supported on this device.',
      });
      return false;
    }
    try {
      const permission = await window.Notification.requestPermission();
      const granted = permission === 'granted';
      setBrowserPushEnabled(granted);
      setActionFeedback({
        type: granted ? 'success' : 'error',
        message: granted
          ? 'Browser alerts enabled for your unmuted categories.'
          : 'Browser alerts remain off. You can still see all updates in your bell icon.',
      });
      return granted;
    } catch {
      setBrowserPushEnabled(false);
      return false;
    }
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      authReady,
      loading,
      authTransitioning,
      firebaseUser,
      profile,
      privateInfo,
      myMemberDetails,
      memberDetailsByUid,
      units,
      unitsInitializedInDb,
      ministryContent,
      services,
      servicesInitializedInDb,
      directory,
      invites,
      rosterEntries,
      sops,
      rules,
      tasks,
      unitKpis,
      hodKpis,
      announcements: visibleAnnouncements,
      leaderNotes,
      notifications,
      readNotificationIds,
      unreadNotificationCount,
      mutedNotificationCategories,
      browserPushEnabled,
      syncDailyLimit,
      syncFeedback,
      syncUnanswered,
      tourOpen,
      isPreviewMode: isLocalPreview,
      previewNowOverrideMs: previewConfig.nowMs,
      authError,
      actionFeedback,
      clearFeedback,
      notify,
      signInWithGoogle,
      signOutUser,
      refreshWorkspaceData,
      revalidateWorkspaceQuietly,
      selectInitialUnit,
      updateOwnProfile,
      saveMemberDetails,
      updateOwnPhoto,
      saveOnboardingProgress,
      completeOnboarding,
      confirmOrReassignMemberUnit,
      saveMinistryContent,
      openTour,
      closeTour,
      completeAppTour,
      initializeUnitsInFirestore,
      updateUnitDetails,
      updateMemberAccess,
      inviteOrAddMember,
      toggleMemberActive,
      saveRosterEntry,
      saveRosterEntriesBatch,
      deleteRosterEntry,
      saveSop,
      deleteSop,
      saveRuleDoc,
      deleteRuleDoc,
      saveKpi,
      quickUpdateKpiValue,
      toggleArchiveKpi,
      deleteKpi,
      createAnnouncement,
      deleteAnnouncement,
      addLeaderMemberNote,
      deleteLeaderMemberNote,
      markNotificationRead,
      markAllNotificationsRead,
      toggleNotificationCategoryMute,
      requestBrowserPushPermission,
      toggleTaskDone,
      saveSyncStepsToChecklist,
      saveServiceSchedule,
      deleteServiceSchedule,
      seedPhase2SampleData,
      submitSyncFeedback,
      logSyncUnanswered,
      resolveSyncUnanswered,
      updateSyncDailyLimit,
    }),
    [
      actionFeedback,
      addLeaderMemberNote,
      authError,
      authReady,
      authTransitioning,
      browserPushEnabled,
      clearFeedback,
      closeTour,
      completeAppTour,
      completeOnboarding,
      confirmOrReassignMemberUnit,
      createAnnouncement,
      deleteAnnouncement,
      deleteKpi,
      deleteLeaderMemberNote,
      deleteRosterEntry,
      deleteRuleDoc,
      deleteServiceSchedule,
      deleteSop,
      directory,
      firebaseUser,
      hodKpis,
      initializeUnitsInFirestore,
      inviteOrAddMember,
      invites,
      isLocalPreview,
      leaderNotes,
      loading,
      logSyncUnanswered,
      markAllNotificationsRead,
      markNotificationRead,
      memberDetailsByUid,
      ministryContent,
      mutedNotificationCategories,
      myMemberDetails,
      notifications,
      notify,
      openTour,
      previewConfig.nowMs,
      privateInfo,
      profile,
      quickUpdateKpiValue,
      readNotificationIds,
      refreshWorkspaceData,
      requestBrowserPushPermission,
      resolveSyncUnanswered,
      revalidateWorkspaceQuietly,
      rosterEntries,
      rules,
      saveKpi,
      saveMemberDetails,
      saveMinistryContent,
      saveOnboardingProgress,
      saveRosterEntriesBatch,
      saveRosterEntry,
      saveRuleDoc,
      saveServiceSchedule,
      saveSop,
      saveSyncStepsToChecklist,
      seedPhase2SampleData,
      selectInitialUnit,
      services,
      servicesInitializedInDb,
      signInWithGoogle,
      signOutUser,
      sops,
      submitSyncFeedback,
      syncDailyLimit,
      syncFeedback,
      syncUnanswered,
      tasks,
      toggleArchiveKpi,
      toggleMemberActive,
      toggleNotificationCategoryMute,
      toggleTaskDone,
      tourOpen,
      unitKpis,
      units,
      unitsInitializedInDb,
      unreadNotificationCount,
      updateMemberAccess,
      updateOwnPhoto,
      updateOwnProfile,
      updateSyncDailyLimit,
      updateUnitDetails,
      visibleAnnouncements,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside an AuthProvider');
  }
  return ctx;
}
