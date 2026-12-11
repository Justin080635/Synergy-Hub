import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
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
import { DEFAULT_SERVICES, formatTime12Hour, slugifyServiceName } from '../domain/schedule';
import {
  findAutoLinkableRosterEntries,
  formatRosterDateFriendly,
  resolveServiceForDate,
} from '../domain/rosterParser';
import { buildPhase2SeedDataset } from '../domain/seedData';
import {
  DEFAULT_SYNC_DAILY_LIMIT,
  clampDailyLimit,
} from '../domain/syncRetrieval';
import {
  buildOfflineSafeSnapshot,
  clearAllOfflineCaches,
  clearWorkspaceCache,
  getCachedWorkspace,
  isWorkspaceCacheStale,
  readOfflineWorkspaceSnapshot,
  saveOfflineWorkspaceSnapshot,
  setCachedWorkspace,
} from '../domain/workspaceCache';
import {
  formatWarmPushPayload,
  isPushEventMuted,
  linkTabToRoutePath,
  mergeFcmDeviceTokens,
  removeFcmDeviceToken,
  SYNERGY_PUSH_ICON_PATH,
  type PushEventKind,
} from '../domain/pwaNotifications';
import {
  OperationType,
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  requestFcmDeviceToken,
  subscribeForegroundFcm,
} from '../lib/firebase';
import {
  clearServiceWorkerSessionCaches,
  registerSynergyServiceWorker,
  showSynergyDeviceNotification,
} from '../lib/pwa';
import {
  setPreviewSyncDailyLimit,
  syncAdminDailyLimitToServer,
} from '../lib/syncApi';
import {
  sanitizeMemberDetailsInput,
  scopeMemberDetailsForViewer,
} from '../domain/memberDetails';
import {
  DEFAULT_DUTY_ROLES,
  canApproveDutySwap,
  canManageDutyRolesForUnit,
  canRespondToRosterEntry,
  resolveDutyRoleForEntry,
  suggestAvailableBackups,
} from '../domain/rosterRoles';
import {
  applyOperationalMetricsToUnitKpis,
  classifyAttendancePunctuality,
  computePostServiceReportReminders,
  expandWeeklyAvailabilityDrafts,
} from '../domain/operationsBatchA';
import {
  DEFAULT_TRAINING_COMPETENCIES,
  applyTrainingReadinessToUnitKpis,
  buildShoutOutSuggestionForMilestone,
  buildTeamTrainingMatrix,
  buildTrainingProgressId,
  canDeleteShoutOut,
  canEditMemberTraining,
  canFeatureShoutOut,
  canReadShoutOut,
  isDesignatedUnitTrainer,
  toggleShoutOutThumbsUp,
} from '../domain/operationsBatchB';
import {
  clearOfflineQueue,
  detectRosterConflict,
  enqueueActionLatestWins,
  parseTimestampMs,
  readOfflineQueue,
  writeOfflineQueue,
} from '../domain/offlineQueue';
import {
  buildActionItemsFromPostServiceReport,
  canManageActionItem,
  canVerifyActionItem,
  canViewActionItem,
  getIsoWeekKey,
  raiseSeverity,
  sanitizeActionItemForViewer,
} from '../domain/actionPoints';
import {
  archiveLibraryItemInList,
  canEditPackingForUnit,
  canTickPackingRunItem,
  canViewPackingForUnit,
  learnItemsIntoLibrary,
  makePackingId,
  mergeLibraryItemsInList,
  PACKING_EVENT_TYPE_LABELS,
  renameLibraryItemInList,
} from '../domain/packingLists';
import {
  DEFAULT_DUTY_TYPES,
  DEFAULT_PIPELINE_DEADLINES,
  DUTY_TYPE_ID_AUDIO_EDITOR,
  DUTY_TYPE_ID_TIMESTAMPS,
  buildPipelineId,
  buildTimestampsExportText,
  canEditorStartEditing,
  canManageDutyTypes,
  canRespondToLiveFeedback,
  canReviewPipeline,
  canViewLiveFeedbackFeed,
  canViewPipeline,
  computeDutyChecklistSummary,
  computeNextDueIsoForStage,
  findAssignedEditorForService,
  getLiveFeedbackLabel,
  isValidExternalLink,
  resolveDutyTypeForRosterEntry,
  slugifyDutyName,
} from '../domain/dutyPipeline';
import {
  buildPreviewDutyPipelineSeeds,
  mergeSystemDutyTypes,
  readDutyPipelineLocalStore,
  writeDutyPipelineLocalStore,
} from '../domain/dutyPipelineStore';
import type {
  ActionItem,
  ActionItemAuthorRecord,
  ActionItemCreateInput,
  ActionItemHistoryEntry,
  ActionItemUpdateInput,
  AnnouncementRecord,
  AnnouncementTargetUnit,
  AppNotification,
  AssignableUnitId,
  AttendanceRecord,
  AvailabilityStatus,
  CheckInMethod,
  CheckInSession,
  DutyActiveMode,
  DutyChecklistRun,
  DutyChecklistStepTemplate,
  DutyConfirmationStatus,
  DutyMode,
  DutyRole,
  DutySwapRequest,
  DutyType,
  KpiOwnerLevel,
  KpiRecord,
  LeaderMemberNote,
  LiveFeedbackChip,
  LiveFeedbackItem,
  LiveFeedbackStatus,
  MeetingNoteExtractedItem,
  MemberAvailabilityRecord,
  MemberDetails,
  MemberInvite,
  MemberTrainingProgress,
  MemberType,
  MinistryContent,
  MinistryUnit,
  NavTabId,
  NotificationAudience,
  NotificationCategory,
  OfflineConflictWarning,
  OfflineQueuedAction,
  PackingEventType,
  PackingItem,
  PackingLibraryItem,
  PackingPackDownStatus,
  PackingPersonalReminder,
  PackingRun,
  PackingTemplate,
  PackingVersionEntry,
  PipelineReviewNote,
  PipelineReviewerRole,
  PipelineStageDeadlines,
  PostServiceIssue,
  PostServiceReport,
  RecordingPipeline,
  RecordingPipelineStage,
  RosterAuditAction,
  RosterAuditLog,
  RosterEntry,
  RosterEventType,
  RuleCategory,
  RuleRecord,
  ServiceSchedule,
  ShoutOutRecord,
  ShoutOutScope,
  ShoutOutTag,
  SopRecord,
  SopUnitScope,
  SyncFeedbackRecord,
  SyncUnansweredRecord,
  TaskItem,
  TimestampMark,
  TimestampSession,
  TrainingCompetency,
  TrainingLevel,
  TrainingShoutOutSuggestion,
  UnitSlug,
  UserPrivateInfo,
  UserProfile,
  UserRole,
} from '../types/synergy';

export interface SaveDutyRoleInput {
  id?: string;
  unitId: UnitSlug;
  name: string;
  description: string;
  linkedSopId: string;
  linkedSopSection: string;
  requiredSkills: string[];
  peopleNeeded: number;
}

export interface SaveRosterInput {
  id?: string;
  date: string;
  serviceName: string;
  eventType?: RosterEventType;
  unitId: UnitSlug;
  dutyRoleId?: string;
  dutyRole: string;
  dutyTypeId?: string;
  dutyMode?: DutyActiveMode;
  assignedUserId: string;
  assignedUserName: string;
  backupUserId?: string;
  backupUserName?: string;
  confirmationStatus?: DutyConfirmationStatus;
  declineReason?: string;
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
  dutyRoles: DutyRole[];
  rosterEntries: RosterEntry[];
  dutySwaps: DutySwapRequest[];
  rosterAuditLogs: RosterAuditLog[];
  sops: SopRecord[];
  rules: RuleRecord[];
  tasks: TaskItem[];
  unitKpis: KpiRecord[];
  hodKpis: KpiRecord[];
  announcements: AnnouncementRecord[];
  leaderNotes: LeaderMemberNote[];
  checkInSessions: CheckInSession[];
  attendanceRecords: AttendanceRecord[];
  memberAvailability: MemberAvailabilityRecord[];
  postServiceReports: PostServiceReport[];
  trainingCompetencies: TrainingCompetency[];
  memberTrainingProgress: MemberTrainingProgress[];
  shoutOuts: ShoutOutRecord[];
  shoutOutSuggestions: TrainingShoutOutSuggestion[];
  celebratingShoutOut: ShoutOutRecord | null;
  actionItems: ActionItem[];
  myAuthoredActionItemIds: string[];
  pendingVerificationItems: ActionItem[];
  quickSubmitOpen: boolean;
  setQuickSubmitOpen: (open: boolean) => void;
  isOnline: boolean;
  offlineQueue: OfflineQueuedAction[];
  isSyncingOfflineQueue: boolean;
  lastSyncedOfflineCount: number;
  offlineConflicts: OfflineConflictWarning[];
  notifications: AppNotification[];
  readNotificationIds: string[];
  unreadNotificationCount: number;
  mutedNotificationCategories: NotificationCategory[];
  browserPushEnabled: boolean;
  fcmDeviceTokenCount: number;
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
  saveDutyRole: (input: SaveDutyRoleInput) => Promise<boolean>;
  deleteDutyRole: (roleId: string) => Promise<void>;
  saveRosterEntry: (input: SaveRosterInput) => Promise<boolean>;
  saveRosterEntriesBatch: (inputs: SaveRosterInput[], auditLabel?: string) => Promise<boolean>;
  deleteRosterEntry: (entryId: string) => Promise<void>;
  respondToDutyAssignment: (
    entryId: string,
    status: 'confirmed' | 'declined',
    declineReason?: string,
  ) => Promise<boolean>;
  requestDutySwap: (input: {
    rosterEntryId: string;
    targetUserId: string;
    targetUserName: string;
    reason: string;
  }) => Promise<boolean>;
  reviewDutySwap: (swapId: string, decision: 'approved' | 'rejected') => Promise<boolean>;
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
  sendTestPushNotification: () => Promise<boolean>;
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
  startOrGetCheckInSession: (input: {
    unitScope: 'all' | UnitSlug;
    serviceName: string;
    eventType: RosterEventType;
    eventDate: string;
    setupTime: string;
  }) => Promise<CheckInSession | null>;
  closeCheckInSession: (sessionId: string) => Promise<void>;
  recordAttendanceCheckIn: (input: {
    member: Pick<UserProfile, 'uid' | 'displayName' | 'photoURL' | 'memberCode' | 'unitId'>;
    sessionId: string;
    serviceName: string;
    eventType: RosterEventType;
    eventDate: string;
    setupTime: string;
    method: CheckInMethod;
  }) => Promise<{ ok: boolean; record?: AttendanceRecord; alreadyCheckedIn?: boolean; error?: string }>;
  nudgeMissingMember: (input: {
    member: Pick<UserProfile, 'uid' | 'displayName' | 'unitId'>;
    serviceName: string;
    setupTime: string;
  }) => Promise<boolean>;
  saveMemberAvailability: (input: {
    date: string;
    serviceName: string;
    eventType: RosterEventType;
    dayOfWeek: number;
    status: AvailabilityStatus;
    reason: string;
    repeatWeekly: boolean;
  }) => Promise<boolean>;
  submitPostServiceReport: (input: {
    id?: string;
    unitId: UnitSlug;
    serviceName: string;
    eventType: 'service' | 'rehearsal';
    eventDate: string;
    assignedReporterUserId?: string;
    assignedReporterName?: string;
    overallRating: number;
    whatWentWell: string;
    issues: PostServiceIssue[];
    equipmentFaults: string;
    attendanceCount: number;
    expectedCount: number;
    rosterSummary: string;
    followUpActions: string;
  }) => Promise<PostServiceReport | null>;
  updateMemberCompetencyLevel: (input: {
    member: Pick<UserProfile, 'uid' | 'displayName' | 'photoURL' | 'unitId'>;
    competencyId: string;
    level: TrainingLevel;
    note: string;
    assessedDate: string;
  }) => Promise<boolean>;
  requestCompetencySignOff: (input: {
    competencyId: string;
    note?: string;
  }) => Promise<boolean>;
  dismissShoutOutSuggestion: (suggestionId: string) => void;
  sendShoutOut: (input: {
    recipient: Pick<UserProfile, 'uid' | 'displayName' | 'photoURL' | 'unitId'>;
    scope: ShoutOutScope;
    message: string;
    tag: ShoutOutTag;
    featured?: boolean;
    fromSuggestionId?: string;
  }) => Promise<ShoutOutRecord | null>;
  toggleShoutOutLike: (shoutOutId: string) => Promise<void>;
  toggleShoutOutFeatured: (shoutOutId: string) => Promise<void>;
  deleteShoutOut: (shoutOutId: string) => Promise<void>;
  dismissCelebratingShoutOut: () => void;
  dismissOfflineConflict: (conflictId: string) => void;
  syncOfflineQueueNow: () => Promise<void>;
  submitActionItem: (
    input: ActionItemCreateInput,
  ) => Promise<{ ok: boolean; item?: ActionItem; queuedOffline?: boolean; error?: string }>;
  updateActionItem: (
    itemId: string,
    patch: ActionItemUpdateInput,
  ) => Promise<{ ok: boolean; item?: ActionItem; error?: string }>;
  respondToActionVerification: (
    itemId: string,
    fixed: boolean,
    note?: string,
  ) => Promise<{ ok: boolean; item?: ActionItem; error?: string }>;
  toggleActionItemMeToo: (itemId: string) => Promise<void>;
  linkActionItemsAsSameIssue: (itemId: string, targetItemId: string) => Promise<boolean>;
  submitMeetingActionItemsBatch: (
    items: readonly MeetingNoteExtractedItem[],
    sourceMeetingDate: string,
  ) => Promise<number>;
  packingTemplates: PackingTemplate[];
  packingRuns: PackingRun[];
  packingItemLibrary: PackingLibraryItem[];
  packingPersonalReminders: PackingPersonalReminder[];
  rosterSection: 'schedule' | 'pack' | 'pipeline' | 'live_feed';
  setRosterSection: (section: 'schedule' | 'pack' | 'pipeline' | 'live_feed') => void;
  selectedPackingTemplateId: string | null;
  setSelectedPackingTemplateId: (id: string | null) => void;
  packingUnitFilter: AssignableUnitId | 'all';
  setPackingUnitFilter: (unit: AssignableUnitId | 'all') => void;
  openPackingSection: (opts?: {
    templateId?: string | null;
    unitId?: AssignableUnitId | 'all';
  }) => void;
  createPackingTemplate: (input: {
    title: string;
    eventType: PackingEventType;
    unitId: AssignableUnitId;
    items: PackingItem[];
    doNotBring: string[];
    notes: string;
  }) => Promise<PackingTemplate | null>;
  updatePackingTemplate: (
    templateId: string,
    patch: {
      title?: string;
      eventType?: PackingEventType;
      items?: PackingItem[];
      doNotBring?: string[];
      notes?: string;
    },
    changeSummary?: string,
  ) => Promise<PackingTemplate | null>;
  restorePackingTemplateVersion: (
    templateId: string,
    versionId: string,
  ) => Promise<PackingTemplate | null>;
  duplicatePackingTemplate: (templateId: string) => Promise<PackingTemplate | null>;
  deletePackingTemplate: (templateId: string) => Promise<boolean>;
  startOrGetPackingRun: (
    templateId: string,
    options?: { eventDate?: string; eventLabel?: string },
  ) => Promise<PackingRun | null>;
  togglePackingRunItemTick: (runId: string, itemId: string) => Promise<void>;
  assignPackingRunItems: (
    runId: string,
    itemIds: string[],
    assigneeUid: string,
    assigneeName: string,
  ) => Promise<void>;
  completePackingRunSignOff: (runId: string, note?: string) => Promise<void>;
  recordPackDownOutcome: (
    runId: string,
    itemId: string,
    status: PackingPackDownStatus,
    note?: string,
  ) => Promise<{ ok: boolean; actionItemId?: string }>;
  upsertPersonalPackingReminder: (
    templateId: string,
    itemId: string,
    note: string,
  ) => Promise<void>;
  renamePackingLibraryItem: (libItemId: string, newName: string) => Promise<void>;
  mergePackingLibraryItems: (sourceId: string, targetId: string) => Promise<void>;
  archivePackingLibraryItem: (libItemId: string, archived: boolean) => Promise<void>;
  // Duty Types, Checklists, Live Tools & Recording Pipeline
  dutyTypes: DutyType[];
  dutyChecklistRuns: DutyChecklistRun[];
  timestampSessions: TimestampSession[];
  liveFeedbackItems: LiveFeedbackItem[];
  recordingPipelines: RecordingPipeline[];
  pipelineDeadlineDefaults: PipelineStageDeadlines;
  saveDutyType: (input: {
    id?: string;
    name: string;
    unitId: UnitSlug | 'all';
    mode: DutyMode;
    description: string;
    timingHint: string;
    steps: DutyChecklistStepTemplate[];
    outputRecipientRole: string;
    reviewerRole?: PipelineReviewerRole;
    reminderMinutesBefore: number[];
    isPackingType?: boolean;
  }) => Promise<DutyType | null>;
  deleteDutyType: (dutyTypeId: string) => Promise<boolean>;
  acknowledgeDutyChecklist: (entry: RosterEntry, mode?: DutyActiveMode) => Promise<DutyChecklistRun | null>;
  toggleDutyChecklistStep: (
    entry: RosterEntry,
    stepId: string,
    done: boolean,
    extras?: { note?: string; linkUrl?: string; mode?: DutyActiveMode },
  ) => Promise<DutyChecklistRun | null>;
  nudgeUnacknowledgedDuty: (entry: RosterEntry) => Promise<void>;
  saveTimestampSession: (session: TimestampSession) => Promise<TimestampSession>;
  sendTimestampsToEditor: (params: {
    entry: RosterEntry;
    marks: TimestampMark[];
    rawRecordingUrl: string;
    accumulatedMs: number;
    timerRestartedAtIso: string;
  }) => Promise<{ ok: boolean; formattedText: string; missingEditorWarning: string | null; pipeline?: RecordingPipeline }>;
  markTimestampsReceivedByEditor: (pipelineId: string, sessionId?: string) => Promise<RecordingPipeline | null>;
  sendLiveFeedback: (params: {
    entry?: RosterEntry | null;
    serviceName: string;
    date: string;
    mode: DutyActiveMode;
    chip: LiveFeedbackChip;
    note?: string;
  }) => Promise<LiveFeedbackItem | null>;
  updateLiveFeedbackStatus: (
    feedbackId: string,
    status: LiveFeedbackStatus,
  ) => Promise<LiveFeedbackItem | null>;
  updatePipelineRecordingLink: (
    pipelineId: string,
    field: 'rawRecordingUrl' | 'draftUrl' | 'publishedUrl',
    url: string,
  ) => Promise<RecordingPipeline | null>;
  startPipelineEditing: (pipelineId: string) => Promise<{ ok: boolean; error?: string; pipeline?: RecordingPipeline }>;
  submitPipelineDraftForReview: (
    pipelineId: string,
    draftUrl: string,
  ) => Promise<{ ok: boolean; error?: string; pipeline?: RecordingPipeline }>;
  submitPipelineReviewDecision: (params: {
    pipelineId: string;
    decision: 'approved' | 'changes_requested';
    notes: PipelineReviewNote[];
  }) => Promise<{ ok: boolean; error?: string; pipeline?: RecordingPipeline }>;
  startPipelineFinalEdit: (pipelineId: string) => Promise<RecordingPipeline | null>;
  publishPipelineMessage: (
    pipelineId: string,
    publishedUrl: string,
  ) => Promise<{ ok: boolean; error?: string; pipeline?: RecordingPipeline }>;
  updatePipelineDeadlines: (
    pipelineId: string,
    deadlines: PipelineStageDeadlines,
    reviewerRole?: PipelineReviewerRole,
  ) => Promise<RecordingPipeline | null>;
  updateGlobalPipelineDeadlines: (deadlines: PipelineStageDeadlines) => Promise<void>;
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

function maybeTriggerBrowserPush(
  title: string,
  body: string,
  opts?: { url?: string; category?: NotificationCategory; tag?: string },
): void {
  void showSynergyDeviceNotification({
    title,
    body,
    icon: SYNERGY_PUSH_ICON_PATH,
    badge: SYNERGY_PUSH_ICON_PATH,
    url: opts?.url || '/dashboard',
    category: opts?.category || 'announcement',
    tag: opts?.tag || `synergy-${Date.now()}`,
  });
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
const PREVIEW_BATCH_A_STORAGE_KEY = 'synergy_preview_batch_a_v1';
const PREVIEW_BATCH_B_STORAGE_KEY = 'synergy_preview_batch_b_v1';

interface PreviewBatchAStore {
  checkInSessions?: CheckInSession[];
  attendanceRecords?: AttendanceRecord[];
  memberAvailability?: MemberAvailabilityRecord[];
  postServiceReports?: PostServiceReport[];
}

interface PreviewBatchBStore {
  memberTrainingProgress?: MemberTrainingProgress[];
  shoutOuts?: ShoutOutRecord[];
  deletedShoutOutIds?: string[];
  shoutOutSuggestions?: TrainingShoutOutSuggestion[];
  tasks?: TaskItem[];
  rosterEntries?: RosterEntry[];
  actionItems?: ActionItem[];
  actionItemAuthors?: ActionItemAuthorRecord[];
}

function readPreviewBatchAStore(): PreviewBatchAStore {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(PREVIEW_BATCH_A_STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as PreviewBatchAStore;
  } catch {
    return {};
  }
}

function writePreviewBatchAStore(patch: Partial<PreviewBatchAStore>): void {
  if (typeof window === 'undefined') return;
  try {
    const current = readPreviewBatchAStore();
    window.localStorage.setItem(
      PREVIEW_BATCH_A_STORAGE_KEY,
      JSON.stringify({ ...current, ...patch }),
    );
  } catch {
    // Non-fatal
  }
}

function readPreviewBatchBStore(): PreviewBatchBStore {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(PREVIEW_BATCH_B_STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as PreviewBatchBStore;
  } catch {
    return {};
  }
}

function writePreviewBatchBStore(patch: Partial<PreviewBatchBStore>): void {
  if (typeof window === 'undefined') return;
  try {
    const current = readPreviewBatchBStore();
    window.localStorage.setItem(
      PREVIEW_BATCH_B_STORAGE_KEY,
      JSON.stringify({ ...current, ...patch }),
    );
  } catch {
    // Non-fatal
  }
}

function mergeById<T extends { id: string }>(base: readonly T[], overrides?: readonly T[]): T[] {
  const map = new Map<string, T>();
  for (const item of base) map.set(item.id, item);
  if (overrides) {
    for (const item of overrides) map.set(item.id, item);
  }
  return Array.from(map.values());
}

const PACKING_LOCAL_STORAGE_KEY = 'synergy_packing_store_v1';

interface PackingLocalStore {
  templates: PackingTemplate[];
  runs: PackingRun[];
  library: PackingLibraryItem[];
  personalReminders: PackingPersonalReminder[];
}

function readPackingLocalStore(): PackingLocalStore {
  const empty: PackingLocalStore = {
    templates: [],
    runs: [],
    library: [],
    personalReminders: [],
  };
  if (typeof window === 'undefined') return empty;
  try {
    const raw = window.localStorage.getItem(PACKING_LOCAL_STORAGE_KEY);
    if (!raw) return empty;
    const parsed = JSON.parse(raw) as Partial<PackingLocalStore>;
    return {
      templates: Array.isArray(parsed.templates) ? parsed.templates : [],
      runs: Array.isArray(parsed.runs) ? parsed.runs : [],
      library: Array.isArray(parsed.library) ? parsed.library : [],
      personalReminders: Array.isArray(parsed.personalReminders) ? parsed.personalReminders : [],
    };
  } catch {
    return empty;
  }
}

function writePackingLocalStore(patch: Partial<PackingLocalStore>): void {
  if (typeof window === 'undefined') return;
  try {
    const current = readPackingLocalStore();
    window.localStorage.setItem(
      PACKING_LOCAL_STORAGE_KEY,
      JSON.stringify({ ...current, ...patch }),
    );
  } catch {
    // Non-fatal
  }
}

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
      window.localStorage.removeItem(PREVIEW_BATCH_A_STORAGE_KEY);
      window.localStorage.removeItem(PREVIEW_BATCH_B_STORAGE_KEY);
      clearAllOfflineCaches();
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

  const visibleDutyRoles = !canReadUnitData
    ? []
    : role === 'admin' || role === 'hod'
      ? seed.dutyRoles
      : seed.dutyRoles.filter((r) => r.unitId === profile.unitId);

  const visibleDutySwaps = !canReadUnitData
    ? []
    : role === 'admin' || role === 'hod'
      ? seed.dutySwaps
      : seed.dutySwaps.filter((s) => s.unitId === profile.unitId);

  const visibleRosterAuditLogs =
    role === 'admin' || role === 'hod'
      ? seed.rosterAuditLogs
      : role === 'unit_head' && profile.unitId
        ? seed.rosterAuditLogs.filter((l) => l.unitId === profile.unitId)
        : [];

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

  // Merge any persisted preview Batch A records and apply strict RBAC privacy scoping
  const batchAOverrides = readPreviewBatchAStore();
  const allSessions = mergeById(seed.checkInSessions, batchAOverrides.checkInSessions);
  const allAttendance = mergeById(seed.attendanceRecords, batchAOverrides.attendanceRecords);
  const allAvailability = mergeById(seed.memberAvailability, batchAOverrides.memberAvailability);
  const allReports = mergeById(seed.postServiceReports, batchAOverrides.postServiceReports);

  const visibleCheckInSessions =
    role === 'admin' || role === 'hod'
      ? allSessions
      : role === 'unit_head' && profile.unitId
        ? allSessions.filter((s) => s.unitScope === 'all' || s.unitScope === profile.unitId)
        : canReadUnitData && profile.unitId
          ? allSessions.filter((s) => s.isActive && (s.unitScope === 'all' || s.unitScope === profile.unitId))
          : [];

  // STRICT PRIVACY: members ONLY see their own attendance; unit heads own unit; HOD/Admin all
  const visibleAttendanceRecords =
    role === 'admin' || role === 'hod'
      ? allAttendance
      : role === 'unit_head' && profile.unitId
        ? allAttendance.filter((a) => a.unitId === profile.unitId)
        : canReadUnitData
          ? allAttendance.filter((a) => a.userId === profile.uid)
          : [];

  // STRICT PRIVACY: members ONLY see their own availability (reasons hidden from peers); unit heads own unit; HOD/Admin all
  const visibleMemberAvailability =
    role === 'admin' || role === 'hod'
      ? allAvailability
      : role === 'unit_head' && profile.unitId
        ? allAvailability.filter((a) => a.unitId === profile.unitId)
        : allAvailability.filter((a) => a.userId === profile.uid);

  // STRICT ISOLATION: Admin/HOD all reports; Unit Head own unit; Member ONLY if assigned reporter or author
  const visiblePostServiceReports =
    role === 'admin' || role === 'hod'
      ? allReports
      : role === 'unit_head' && profile.unitId
        ? allReports.filter((r) => r.unitId === profile.unitId)
        : allReports.filter(
            (r) =>
              r.reporterUserId === profile.uid ||
              r.assignedReporterUserId === profile.uid,
          );

  // Merge any persisted preview Batch B records and apply strict RBAC privacy scoping
  const batchBOverrides = readPreviewBatchBStore();
  const allTrainingProgress = mergeById(
    seed.memberTrainingProgress,
    batchBOverrides.memberTrainingProgress,
  );
  const deletedShoutIds = new Set(batchBOverrides.deletedShoutOutIds ?? []);
  const allShoutOuts = mergeById(seed.shoutOuts, batchBOverrides.shoutOuts).filter(
    (s) => !deletedShoutIds.has(s.id),
  );
  const mergedTasks = batchBOverrides.tasks
    ? mergeById(visibleTasks, batchBOverrides.tasks)
    : visibleTasks;
  const mergedRoster = batchBOverrides.rosterEntries
    ? mergeById(visibleRoster, batchBOverrides.rosterEntries)
    : visibleRoster;

  const visibleTrainingCompetencies =
    role === 'admin' || role === 'hod'
      ? seed.trainingCompetencies
      : profile.unitId
        ? seed.trainingCompetencies.filter((c) => c.unitId === profile.unitId)
        : [];

  const isTrainerInOwnUnit =
    Boolean(profile.unitId) &&
    isDesignatedUnitTrainer(profile, profile.unitId as UnitSlug, allTrainingProgress);

  const visibleTrainingProgress =
    role === 'admin' || role === 'hod'
      ? allTrainingProgress
      : (role === 'unit_head' || isTrainerInOwnUnit) && profile.unitId
        ? allTrainingProgress.filter((p) => p.unitId === profile.unitId)
        : allTrainingProgress.filter((p) => p.userId === profile.uid);

  const visibleShoutOuts = allShoutOuts.filter((s) => canReadShoutOut(profile, s));

  const visibleShoutOutSuggestions = (batchBOverrides.shoutOutSuggestions ?? []).filter((s) =>
    role === 'admin' || role === 'hod'
      ? true
      : role === 'unit_head' && profile.unitId === s.unitId,
  );

  // Action Points & Weekly Review: strict RBAC + anonymous author redaction
  const allActionItems = mergeById(seed.actionItems, batchBOverrides.actionItems);
  const allActionAuthors = mergeById(seed.actionItemAuthors, batchBOverrides.actionItemAuthors);
  const myAuthoredActionIds = allActionAuthors
    .filter((a) => a.reporterUserId === profile.uid)
    .map((a) => a.itemId);
  const adminAuthorMap: Record<string, ActionItemAuthorRecord> =
    role === 'admin'
      ? Object.fromEntries(allActionAuthors.map((a) => [a.itemId, a]))
      : {};
  const visibleActionItems = allActionItems
    .filter((item) =>
      canViewActionItem(
        { role, uid: profile.uid, unitId: profile.unitId },
        item,
        myAuthoredActionIds,
      ),
    )
    .map((item) => sanitizeActionItemForViewer(item, role, adminAuthorMap));

  // Apply live operational metrics (attendance + post-service ratings + training readiness) onto unit KPIs
  let syncedUnitKpis = visibleUnitKpis;
  const todayIso = nowDate.toISOString().slice(0, 10);
  for (const slug of CANONICAL_UNIT_SLUGS) {
    const unitMemberCount = fullDirectory.filter(
      (m) => m.unitId === slug && m.isActive !== false && (m.role !== 'member' || m.unitConfirmed !== false),
    ).length;
    syncedUnitKpis = applyOperationalMetricsToUnitKpis({
      unitId: slug,
      unitKpis: syncedUnitKpis,
      attendanceRecords: allAttendance,
      reports: allReports,
      confirmedMemberCount: Math.max(1, unitMemberCount),
      dateIso: todayIso,
    });
    const matrix = buildTeamTrainingMatrix(
      slug,
      fullDirectory,
      seed.trainingCompetencies,
      allTrainingProgress,
    );
    syncedUnitKpis = applyTrainingReadinessToUnitKpis(
      syncedUnitKpis,
      slug,
      matrix.unitReadinessPercent,
      nowDate.toISOString(),
    ).updatedKpis;
  }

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
    dutyRoles: visibleDutyRoles,
    rosterEntries: mergedRoster,
    dutySwaps: visibleDutySwaps,
    rosterAuditLogs: visibleRosterAuditLogs,
    sops: visibleSops,
    rules: visibleRules,
    tasks: mergedTasks,
    unitKpis: syncedUnitKpis,
    hodKpis: visibleHodKpis,
    announcements: visibleAnnouncements,
    leaderNotes: visibleLeaderNotes,
    checkInSessions: visibleCheckInSessions,
    attendanceRecords: visibleAttendanceRecords,
    memberAvailability: visibleMemberAvailability,
    postServiceReports: visiblePostServiceReports,
    trainingCompetencies: visibleTrainingCompetencies,
    memberTrainingProgress: visibleTrainingProgress,
    shoutOuts: visibleShoutOuts,
    shoutOutSuggestions: visibleShoutOutSuggestions,
    actionItems: visibleActionItems,
    myAuthoredActionItemIds: myAuthoredActionIds,
    adminActionItemAuthors: adminAuthorMap,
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
  const [dutyRoles, setDutyRoles] = useState<DutyRole[]>([]);
  const [rosterEntries, setRosterEntries] = useState<RosterEntry[]>([]);
  const [dutySwaps, setDutySwaps] = useState<DutySwapRequest[]>([]);
  const [rosterAuditLogs, setRosterAuditLogs] = useState<RosterAuditLog[]>([]);
  const [sops, setSops] = useState<SopRecord[]>([]);
  const [rules, setRules] = useState<RuleRecord[]>([]);
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [unitKpis, setUnitKpis] = useState<KpiRecord[]>([]);
  const [hodKpis, setHodKpis] = useState<KpiRecord[]>([]);
  const [announcements, setAnnouncements] = useState<AnnouncementRecord[]>([]);
  const [leaderNotes, setLeaderNotes] = useState<LeaderMemberNote[]>([]);
  const [checkInSessions, setCheckInSessions] = useState<CheckInSession[]>([]);
  const [attendanceRecords, setAttendanceRecords] = useState<AttendanceRecord[]>([]);
  const [memberAvailability, setMemberAvailability] = useState<MemberAvailabilityRecord[]>([]);
  const [postServiceReports, setPostServiceReports] = useState<PostServiceReport[]>([]);
  const [trainingCompetencies, setTrainingCompetencies] = useState<TrainingCompetency[]>([
    ...DEFAULT_TRAINING_COMPETENCIES,
  ]);
  const [memberTrainingProgress, setMemberTrainingProgress] = useState<MemberTrainingProgress[]>([]);
  const [shoutOuts, setShoutOuts] = useState<ShoutOutRecord[]>([]);
  const [shoutOutSuggestions, setShoutOutSuggestions] = useState<TrainingShoutOutSuggestion[]>([]);
  const [celebratingShoutOut, setCelebratingShoutOut] = useState<ShoutOutRecord | null>(null);
  const [actionItems, setActionItems] = useState<ActionItem[]>([]);
  const [packingTemplates, setPackingTemplates] = useState<PackingTemplate[]>([]);
  const [packingRuns, setPackingRuns] = useState<PackingRun[]>([]);
  const [packingItemLibrary, setPackingItemLibrary] = useState<PackingLibraryItem[]>([]);
  const [packingPersonalReminders, setPackingPersonalReminders] = useState<
    PackingPersonalReminder[]
  >([]);
  const [rosterSection, setRosterSection] = useState<'schedule' | 'pack' | 'pipeline' | 'live_feed'>('schedule');
  const [selectedPackingTemplateId, setSelectedPackingTemplateId] = useState<string | null>(null);
  const [packingUnitFilter, setPackingUnitFilter] = useState<AssignableUnitId | 'all'>('all');
  const [dutyTypes, setDutyTypes] = useState<DutyType[]>(() => readDutyPipelineLocalStore().dutyTypes);
  const [dutyChecklistRuns, setDutyChecklistRuns] = useState<DutyChecklistRun[]>(
    () => readDutyPipelineLocalStore().checklistRuns,
  );
  const [timestampSessions, setTimestampSessions] = useState<TimestampSession[]>(
    () => readDutyPipelineLocalStore().timestampSessions,
  );
  const [liveFeedbackItems, setLiveFeedbackItems] = useState<LiveFeedbackItem[]>(
    () => readDutyPipelineLocalStore().liveFeedback,
  );
  const [recordingPipelines, setRecordingPipelines] = useState<RecordingPipeline[]>(
    () => readDutyPipelineLocalStore().pipelines,
  );
  const [pipelineDeadlineDefaults, setPipelineDeadlineDefaults] = useState<PipelineStageDeadlines>(
    () => readDutyPipelineLocalStore().deadlines,
  );
  const [myAuthoredActionItemIds, setMyAuthoredActionItemIds] = useState<string[]>([]);
  const [adminActionItemAuthors, setAdminActionItemAuthors] = useState<
    Record<string, ActionItemAuthorRecord>
  >({});
  const [quickSubmitOpen, setQuickSubmitOpen] = useState<boolean>(false);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [offlineQueue, setOfflineQueue] = useState<OfflineQueuedAction[]>([]);
  const [isSyncingOfflineQueue, setIsSyncingOfflineQueue] = useState<boolean>(false);
  const [lastSyncedOfflineCount, setLastSyncedOfflineCount] = useState<number>(0);
  const [offlineConflicts, setOfflineConflicts] = useState<OfflineConflictWarning[]>([]);
  const [rawNotifications, setRawNotifications] = useState<AppNotification[]>([]);
  const [readNotificationIds, setReadNotificationIds] = useState<string[]>([]);
  const [mutedNotificationCategories, setMutedNotificationCategories] = useState<
    NotificationCategory[]
  >([]);
  const [browserPushEnabled, setBrowserPushEnabled] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) return false;
    return window.Notification.permission === 'granted';
  });
  const currentDeviceFcmTokenRef = useRef<string | null>(null);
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
        maybeTriggerBrowserPush(record.title, record.body, {
          url: linkTabToRoutePath(record.linkTab),
          category: record.category,
          tag: record.id,
        });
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

      // Non-blocking server-side FCM push dispatch for leadership-triggered events
      const pushKindMap: Partial<Record<NotificationCategory, PushEventKind>> = {
        duty_assigned: 'duty_assigned',
        announcement: 'announcement',
        unit_confirmed: 'unit_confirmed',
      };
      const pushKind = pushKindMap[record.category];
      if (pushKind && firebaseUser && isLeadershipRole(profile.role)) {
        void (async () => {
          try {
            const idToken = await firebaseUser.getIdToken();
            await fetch('/api/notifications/dispatch', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${idToken}`,
              },
              body: JSON.stringify({
                kind: pushKind,
                audience: record.audience,
                recipientUserIds: record.recipientUserId ? [record.recipientUserId] : [],
                targetUnitId: record.targetUnitId || profile.unitId || '',
                title: record.title,
                body: record.body,
                linkTab: record.linkTab,
              }),
            });
          } catch {
            // Non-fatal when offline or server push is unconfigured
          }
        })();
      }
    },
    [
      browserPushEnabled,
      firebaseUser,
      mutedNotificationCategories,
      previewConfig.active,
      profile,
    ],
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

    // 17. Duty Role Catalog (Admin/HOD all units; Unit Head & confirmed members own unit)
    if (!canReadUnitData) {
      setDutyRoles([]);
    } else {
      try {
        const rolesQuery = isAdminOrHod
          ? query(
              collection(db, 'dutyRoles'),
              where('unitId', 'in', [...CANONICAL_UNIT_SLUGS]),
              limit(80),
            )
          : activeProfile.unitId
            ? query(
                collection(db, 'dutyRoles'),
                where('unitId', '==', activeProfile.unitId),
                limit(40),
              )
            : null;
        if (rolesQuery) {
          const snap = await getDocs(rolesQuery);
          const loadedRoles: DutyRole[] = [];
          snap.forEach((docSnap) => {
            loadedRoles.push({ ...(docSnap.data() as DutyRole), id: docSnap.id });
          });
          if (loadedRoles.length > 0) {
            setDutyRoles(loadedRoles);
          } else {
            // Fall back to default unit catalog until leadership creates custom roles
            const defaults = isAdminOrHod
              ? [...DEFAULT_DUTY_ROLES]
              : DEFAULT_DUTY_ROLES.filter((r) => r.unitId === activeProfile.unitId);
            setDutyRoles(defaults);
          }
        } else {
          setDutyRoles([]);
        }
      } catch {
        const defaults = isAdminOrHod
          ? [...DEFAULT_DUTY_ROLES]
          : DEFAULT_DUTY_ROLES.filter((r) => r.unitId === activeProfile.unitId);
        setDutyRoles(defaults);
      }
    }

    // 18. Duty Swap Requests
    if (!canReadUnitData) {
      setDutySwaps([]);
    } else {
      try {
        const swapsQuery = isAdminOrHod
          ? query(
              collection(db, 'dutySwaps'),
              where('unitId', 'in', [...CANONICAL_UNIT_SLUGS]),
              limit(60),
            )
          : activeProfile.unitId
            ? query(
                collection(db, 'dutySwaps'),
                where('unitId', '==', activeProfile.unitId),
                limit(40),
              )
            : null;
        if (swapsQuery) {
          const snap = await getDocs(swapsQuery);
          const loadedSwaps: DutySwapRequest[] = [];
          snap.forEach((docSnap) => {
            loadedSwaps.push({ ...(docSnap.data() as DutySwapRequest), id: docSnap.id });
          });
          setDutySwaps(loadedSwaps);
        } else {
          setDutySwaps([]);
        }
      } catch {
        setDutySwaps([]);
      }
    }

    // 19. Immutable Roster Audit Logs (Leadership only: Admin/HOD all units; Unit Head own unit)
    if (isAdminOrHod || (activeProfile.role === 'unit_head' && activeProfile.unitId)) {
      try {
        const logsQuery = isAdminOrHod
          ? query(
              collection(db, 'rosterAuditLogs'),
              where('unitId', 'in', [...CANONICAL_UNIT_SLUGS]),
              limit(80),
            )
          : query(
              collection(db, 'rosterAuditLogs'),
              where('unitId', '==', activeProfile.unitId),
              limit(50),
            );
        const snap = await getDocs(logsQuery);
        const loadedLogs: RosterAuditLog[] = [];
        snap.forEach((docSnap) => {
          const data = docSnap.data() as RosterAuditLog;
          const createdIso =
            typeof data.createdAt === 'string'
              ? data.createdAt
              : data.createdAt &&
                  typeof data.createdAt === 'object' &&
                  'toDate' in data.createdAt &&
                  typeof (data.createdAt as { toDate: () => Date }).toDate === 'function'
                ? (data.createdAt as { toDate: () => Date }).toDate().toISOString()
                : new Date().toISOString();
          loadedLogs.push({ ...data, id: docSnap.id, createdAt: createdIso });
        });
        loadedLogs.sort((a, b) => String(b.createdAt ?? '').localeCompare(String(a.createdAt ?? '')));
        setRosterAuditLogs(loadedLogs);
      } catch {
        setRosterAuditLogs([]);
      }
    } else {
      setRosterAuditLogs([]);
    }

    // 20. Check-In Sessions (Admin/HOD all; Unit Head own unit + all; confirmed members active own unit + all)
    if (!canReadUnitData) {
      setCheckInSessions([]);
    } else {
      try {
        const sessionScopes = isAdminOrHod
          ? ['all', ...CANONICAL_UNIT_SLUGS]
          : activeProfile.unitId
            ? ['all', activeProfile.unitId]
            : ['all'];
        const sessionsSnap = await getDocs(
          query(
            collection(db, 'checkInSessions'),
            where('unitScope', 'in', sessionScopes),
            limit(30),
          ),
        );
        const loadedSessions: CheckInSession[] = [];
        sessionsSnap.forEach((docSnap) => {
          loadedSessions.push({ ...(docSnap.data() as CheckInSession), id: docSnap.id });
        });
        setCheckInSessions(loadedSessions);
      } catch {
        setCheckInSessions([]);
      }
    }

    // 21. Attendance Records (STRICT PRIVACY: members own userId ONLY; unit_head own unit ONLY; Admin/HOD all)
    if (!canReadUnitData) {
      setAttendanceRecords([]);
    } else {
      try {
        const attQuery = isAdminOrHod
          ? query(
              collection(db, 'attendanceRecords'),
              where('unitId', 'in', [...CANONICAL_UNIT_SLUGS]),
              limit(200),
            )
          : activeProfile.role === 'unit_head' && activeProfile.unitId
            ? query(
                collection(db, 'attendanceRecords'),
                where('unitId', '==', activeProfile.unitId),
                limit(120),
              )
            : query(
                collection(db, 'attendanceRecords'),
                where('userId', '==', activeProfile.uid),
                limit(60),
              );
        const attSnap = await getDocs(attQuery);
        const loadedAtt: AttendanceRecord[] = [];
        attSnap.forEach((docSnap) => {
          loadedAtt.push({ ...(docSnap.data() as AttendanceRecord), id: docSnap.id });
        });
        loadedAtt.sort((a, b) => b.checkedInAtIso.localeCompare(a.checkedInAtIso));
        setAttendanceRecords(loadedAtt);
      } catch {
        setAttendanceRecords([]);
      }
    }

    // 22. Member Availability Calendar (STRICT PRIVACY: members own userId ONLY; unit_head own unit ONLY; Admin/HOD all)
    try {
      const availQuery = isAdminOrHod
        ? query(
            collection(db, 'memberAvailability'),
            where('unitId', 'in', [...CANONICAL_UNIT_SLUGS]),
            limit(200),
          )
        : activeProfile.role === 'unit_head' && activeProfile.unitId
          ? query(
              collection(db, 'memberAvailability'),
              where('unitId', '==', activeProfile.unitId),
              limit(120),
            )
          : query(
              collection(db, 'memberAvailability'),
              where('userId', '==', activeProfile.uid),
              limit(60),
            );
      const availSnap = await getDocs(availQuery);
      const loadedAvail: MemberAvailabilityRecord[] = [];
      availSnap.forEach((docSnap) => {
        loadedAvail.push({ ...(docSnap.data() as MemberAvailabilityRecord), id: docSnap.id });
      });
      setMemberAvailability(loadedAvail);
    } catch {
      setMemberAvailability([]);
    }

    // 23. Post-Service Reports (Admin/HOD all; Unit Head own unit; confirmed member only if assigned reporter)
    if (!canReadUnitData) {
      setPostServiceReports([]);
    } else {
      try {
        const repQuery = isAdminOrHod
          ? query(
              collection(db, 'postServiceReports'),
              where('unitId', 'in', [...CANONICAL_UNIT_SLUGS]),
              limit(80),
            )
          : activeProfile.role === 'unit_head' && activeProfile.unitId
            ? query(
                collection(db, 'postServiceReports'),
                where('unitId', '==', activeProfile.unitId),
                limit(40),
              )
            : query(
                collection(db, 'postServiceReports'),
                where('assignedReporterUserId', '==', activeProfile.uid),
                limit(20),
              );
        const repSnap = await getDocs(repQuery);
        const loadedReports: PostServiceReport[] = [];
        repSnap.forEach((docSnap) => {
          loadedReports.push({ ...(docSnap.data() as PostServiceReport), id: docSnap.id });
        });
        loadedReports.sort((a, b) => b.eventDate.localeCompare(a.eventDate));
        setPostServiceReports(loadedReports);
      } catch {
        setPostServiceReports([]);
      }
    }

    // 24. Training Competencies (default catalog + unit overrides from Firestore)
    try {
      const compQuery = isAdminOrHod
        ? query(
            collection(db, 'trainingCompetencies'),
            where('unitId', 'in', [...CANONICAL_UNIT_SLUGS]),
            limit(80),
          )
        : activeProfile.unitId
          ? query(
              collection(db, 'trainingCompetencies'),
              where('unitId', '==', activeProfile.unitId),
              limit(40),
            )
          : null;
      if (compQuery) {
        const compSnap = await getDocs(compQuery);
        const loadedComps: TrainingCompetency[] = [];
        compSnap.forEach((docSnap) => {
          loadedComps.push({ ...(docSnap.data() as TrainingCompetency), id: docSnap.id });
        });
        const scopedDefaults = isAdminOrHod
          ? [...DEFAULT_TRAINING_COMPETENCIES]
          : DEFAULT_TRAINING_COMPETENCIES.filter((c) => c.unitId === activeProfile.unitId);
        setTrainingCompetencies(
          loadedComps.length > 0 ? mergeById(scopedDefaults, loadedComps) : scopedDefaults,
        );
      } else {
        setTrainingCompetencies([]);
      }
    } catch {
      const scopedDefaults = isAdminOrHod
        ? [...DEFAULT_TRAINING_COMPETENCIES]
        : activeProfile.unitId
          ? DEFAULT_TRAINING_COMPETENCIES.filter((c) => c.unitId === activeProfile.unitId)
          : [];
      setTrainingCompetencies(scopedDefaults);
    }

    // 25. Member Training Progress (Admin/HOD all; Unit Head / designated trainer own unit; Member own only)
    if (!canReadUnitData) {
      setMemberTrainingProgress([]);
    } else {
      try {
        let isDesignatedTrainer = false;
        if (activeProfile.role === 'member' && activeProfile.unitId) {
          try {
            const trainerDoc = await getDoc(
              doc(db, 'unitTrainers', `${activeProfile.unitId}_${activeProfile.uid}`),
            );
            isDesignatedTrainer = trainerDoc.exists();
          } catch {
            isDesignatedTrainer = false;
          }
        }
        const progQuery = isAdminOrHod
          ? query(
              collection(db, 'memberTrainingProgress'),
              where('unitId', 'in', [...CANONICAL_UNIT_SLUGS]),
              limit(200),
            )
          : (activeProfile.role === 'unit_head' || isDesignatedTrainer) && activeProfile.unitId
            ? query(
                collection(db, 'memberTrainingProgress'),
                where('unitId', '==', activeProfile.unitId),
                limit(120),
              )
            : query(
                collection(db, 'memberTrainingProgress'),
                where('userId', '==', activeProfile.uid),
                limit(40),
              );
        const progSnap = await getDocs(progQuery);
        const loadedProg: MemberTrainingProgress[] = [];
        progSnap.forEach((docSnap) => {
          loadedProg.push({ ...(docSnap.data() as MemberTrainingProgress), id: docSnap.id });
        });
        setMemberTrainingProgress(loadedProg);
      } catch {
        setMemberTrainingProgress([]);
      }
    }

    // 26. Shout-Outs (department-wide + own unit feed)
    if (!canReadUnitData) {
      setShoutOuts([]);
    } else {
      try {
        const deptQuery = query(
          collection(db, 'shoutOuts'),
          where('scope', '==', 'department'),
          limit(40),
        );
        const unitQuery = isAdminOrHod
          ? query(
              collection(db, 'shoutOuts'),
              where('scope', '==', 'unit'),
              limit(60),
            )
          : activeProfile.unitId
            ? query(
                collection(db, 'shoutOuts'),
                where('scope', '==', 'unit'),
                where('unitId', '==', activeProfile.unitId),
                limit(40),
              )
            : null;
        const [deptSnap, unitSnap] = await Promise.all([
          getDocs(deptQuery),
          unitQuery ? getDocs(unitQuery) : Promise.resolve(null),
        ]);
        const loadedShoutOuts: ShoutOutRecord[] = [];
        deptSnap.forEach((docSnap) => {
          loadedShoutOuts.push({ ...(docSnap.data() as ShoutOutRecord), id: docSnap.id });
        });
        unitSnap?.forEach((docSnap) => {
          loadedShoutOuts.push({ ...(docSnap.data() as ShoutOutRecord), id: docSnap.id });
        });
        setShoutOuts(mergeById([], loadedShoutOuts));
      } catch {
        setShoutOuts([]);
      }
    }

    // 27. Action Points & Weekly Review (strict role/unit scoping + private anonymous author lookup)
    if (!canReadUnitData) {
      setActionItems([]);
      setMyAuthoredActionItemIds([]);
      setAdminActionItemAuthors({});
    } else {
      try {
        const isAdminUser = activeProfile.role === 'admin';
        const myAuthorsSnap = await getDocs(
          isAdminUser
            ? query(collection(db, 'actionItemAuthors'), limit(200))
            : query(
                collection(db, 'actionItemAuthors'),
                where('reporterUserId', '==', activeProfile.uid),
                limit(80),
              ),
        );
        const ownAuthoredIds: string[] = [];
        const loadedAdminAuthors: Record<string, ActionItemAuthorRecord> = {};
        myAuthorsSnap.forEach((docSnap) => {
          const rec = { ...(docSnap.data() as ActionItemAuthorRecord), id: docSnap.id };
          if (rec.reporterUserId === activeProfile.uid) {
            ownAuthoredIds.push(rec.itemId || docSnap.id);
          }
          if (isAdminUser) {
            loadedAdminAuthors[rec.itemId || docSnap.id] = rec;
          }
        });
        setMyAuthoredActionItemIds(ownAuthoredIds);
        setAdminActionItemAuthors(loadedAdminAuthors);

        const actionQueries = isAdminOrHod
          ? [query(collection(db, 'actionItems'), limit(200))]
          : activeProfile.role === 'unit_head' && activeProfile.unitId
            ? [
                query(
                  collection(db, 'actionItems'),
                  where('unitId', '==', activeProfile.unitId),
                  limit(150),
                ),
              ]
            : activeProfile.unitId
              ? [
                  query(
                    collection(db, 'actionItems'),
                    where('unitId', '==', activeProfile.unitId),
                    where('isPublicToUnit', '==', true),
                    limit(120),
                  ),
                  query(
                    collection(db, 'actionItems'),
                    where('reporterUserId', '==', activeProfile.uid),
                    limit(60),
                  ),
                  query(
                    collection(db, 'actionItems'),
                    where('ownerUid', '==', activeProfile.uid),
                    limit(60),
                  ),
                ]
              : [];

        const snaps = await Promise.all(actionQueries.map((q) => getDocs(q)));
        const loadedMap = new Map<string, ActionItem>();
        for (const s of snaps) {
          s.forEach((docSnap) => {
            const rawItem = { ...(docSnap.data() as ActionItem), id: docSnap.id };
            loadedMap.set(
              docSnap.id,
              sanitizeActionItemForViewer(rawItem, activeProfile.role, loadedAdminAuthors),
            );
          });
        }
        // Fetch any private anonymous items authored by current user that weren't in public unit query
        for (const authoredId of ownAuthoredIds) {
          if (!loadedMap.has(authoredId)) {
            try {
              const docSnap = await getDoc(doc(db, 'actionItems', authoredId));
              if (docSnap.exists()) {
                const rawItem = { ...(docSnap.data() as ActionItem), id: docSnap.id };
                loadedMap.set(
                  docSnap.id,
                  sanitizeActionItemForViewer(rawItem, activeProfile.role, loadedAdminAuthors),
                );
              }
            } catch {
              // Ignore deleted or unavailable item
            }
          }
        }
        setActionItems(Array.from(loadedMap.values()));
      } catch {
        setActionItems([]);
      }

      // Load Packing Lists, Runs, Team Item Library & Private Personal Reminders (zero hardcoded defaults)
      try {
        const localPack = readPackingLocalStore();
        const isAllUnits = activeProfile.role === 'admin' || activeProfile.role === 'hod';
        const tplQuery = isAllUnits
          ? query(collection(db, 'packingTemplates'), limit(150))
          : activeProfile.unitId
            ? query(
                collection(db, 'packingTemplates'),
                where('unitId', '==', activeProfile.unitId),
                limit(120),
              )
            : null;
        const runQuery = isAllUnits
          ? query(collection(db, 'packingRuns'), limit(150))
          : activeProfile.unitId
            ? query(
                collection(db, 'packingRuns'),
                where('unitId', '==', activeProfile.unitId),
                limit(120),
              )
            : null;
        const libQuery = isAllUnits
          ? query(collection(db, 'packingItemLibrary'), limit(300))
          : activeProfile.unitId
            ? query(
                collection(db, 'packingItemLibrary'),
                where('unitId', '==', activeProfile.unitId),
                limit(250),
              )
            : null;
        const remQuery = query(
          collection(db, 'packingPersonalReminders'),
          where('userId', '==', activeProfile.uid),
          limit(250),
        );

        const [tplSnap, runSnap, libSnap, remSnap] = await Promise.all([
          tplQuery ? getDocs(tplQuery).catch(() => null) : Promise.resolve(null),
          runQuery ? getDocs(runQuery).catch(() => null) : Promise.resolve(null),
          libQuery ? getDocs(libQuery).catch(() => null) : Promise.resolve(null),
          getDocs(remQuery).catch(() => null),
        ]);

        const loadedTpls = tplSnap
          ? tplSnap.docs.map((d) => ({ ...(d.data() as PackingTemplate), id: d.id }))
          : localPack.templates.filter((t) => canViewPackingForUnit(activeProfile, t.unitId));
        const loadedRuns = runSnap
          ? runSnap.docs.map((d) => ({ ...(d.data() as PackingRun), id: d.id }))
          : localPack.runs.filter((r) => canViewPackingForUnit(activeProfile, r.unitId));
        const loadedLib = libSnap
          ? libSnap.docs.map((d) => ({ ...(d.data() as PackingLibraryItem), id: d.id }))
          : localPack.library.filter((l) => canViewPackingForUnit(activeProfile, l.unitId));
        const loadedRem = remSnap
          ? remSnap.docs.map((d) => ({ ...(d.data() as PackingPersonalReminder), id: d.id }))
          : localPack.personalReminders.filter((r) => r.userId === activeProfile.uid);

        setPackingTemplates(loadedTpls);
        setPackingRuns(loadedRuns);
        setPackingItemLibrary(loadedLib);
        setPackingPersonalReminders(loadedRem);
        writePackingLocalStore({
          templates: loadedTpls,
          runs: loadedRuns,
          library: loadedLib,
          personalReminders: mergeById(
            localPack.personalReminders.filter((r) => r.userId !== activeProfile.uid),
            loadedRem,
          ),
        });
      } catch {
        const localPack = readPackingLocalStore();
        setPackingTemplates(
          localPack.templates.filter((t) => canViewPackingForUnit(activeProfile, t.unitId)),
        );
        setPackingRuns(
          localPack.runs.filter((r) => canViewPackingForUnit(activeProfile, r.unitId)),
        );
        setPackingItemLibrary(
          localPack.library.filter((l) => canViewPackingForUnit(activeProfile, l.unitId)),
        );
        setPackingPersonalReminders(
          localPack.personalReminders.filter((r) => r.userId === activeProfile.uid),
        );
      }

      // Load Duty Types, Checklists, Timestamp Sessions, Live Feedback & Recording Pipelines
      try {
        const localDp = readDutyPipelineLocalStore();
        const isAllLeadership = activeProfile.role === 'admin' || activeProfile.role === 'hod';
        const isUnitHead = activeProfile.role === 'unit_head';

        const dtQuery = query(collection(db, 'dutyTypes'), limit(120));
        const dcrQuery = isAllLeadership
          ? query(collection(db, 'dutyChecklistRuns'), limit(200))
          : isUnitHead && activeProfile.unitId
            ? query(collection(db, 'dutyChecklistRuns'), where('unitId', '==', activeProfile.unitId), limit(150))
            : query(collection(db, 'dutyChecklistRuns'), where('assignedUserId', '==', activeProfile.uid), limit(100));

        const tsQuery = isAllLeadership
          ? query(collection(db, 'timestampSessions'), limit(120))
          : isUnitHead && activeProfile.unitId === 'audio-editing'
            ? query(collection(db, 'timestampSessions'), where('unitId', '==', 'audio-editing'), limit(120))
            : query(collection(db, 'timestampSessions'), where('authorUid', '==', activeProfile.uid), limit(80));
        const tsEditorQuery =
          !isAllLeadership && !(isUnitHead && activeProfile.unitId === 'audio-editing')
            ? query(collection(db, 'timestampSessions'), where('editorUid', '==', activeProfile.uid), limit(80))
            : null;

        const fbQuery = canViewLiveFeedbackFeed(activeProfile)
          ? query(collection(db, 'liveFeedbackItems'), limit(200))
          : null;

        const pipeQuery =
          isAllLeadership || (isUnitHead && activeProfile.unitId === 'audio-editing') || activeProfile.unitId === 'quality-control'
            ? query(collection(db, 'recordingPipelines'), limit(120))
            : query(collection(db, 'recordingPipelines'), where('editorUid', '==', activeProfile.uid), limit(80));
        const pipeTsQuery =
          !isAllLeadership && !(isUnitHead && activeProfile.unitId === 'audio-editing') && activeProfile.unitId !== 'quality-control'
            ? query(collection(db, 'recordingPipelines'), where('timestampTakerUid', '==', activeProfile.uid), limit(80))
            : null;

        const [dtSnap, dcrSnap, tsSnap, tsEdSnap, fbSnap, pipeSnap, pipeTsSnap, settingsSnap] = await Promise.all([
          getDocs(dtQuery).catch(() => null),
          getDocs(dcrQuery).catch(() => null),
          getDocs(tsQuery).catch(() => null),
          tsEditorQuery ? getDocs(tsEditorQuery).catch(() => null) : Promise.resolve(null),
          fbQuery ? getDocs(fbQuery).catch(() => null) : Promise.resolve(null),
          getDocs(pipeQuery).catch(() => null),
          pipeTsQuery ? getDocs(pipeTsQuery).catch(() => null) : Promise.resolve(null),
          getDoc(doc(db, 'pipelineSettings', 'default')).catch(() => null),
        ]);

        const loadedDutyTypes = mergeSystemDutyTypes(
          dtSnap ? dtSnap.docs.map((d) => ({ ...(d.data() as DutyType), id: d.id })) : localDp.dutyTypes,
        );
        const loadedRuns = dcrSnap
          ? dcrSnap.docs.map((d) => ({ ...(d.data() as DutyChecklistRun), id: d.id }))
          : localDp.checklistRuns;
        const tsMap = new Map<string, TimestampSession>();
        if (tsSnap) tsSnap.docs.forEach((d) => tsMap.set(d.id, { ...(d.data() as TimestampSession), id: d.id }));
        if (tsEdSnap) tsEdSnap.docs.forEach((d) => tsMap.set(d.id, { ...(d.data() as TimestampSession), id: d.id }));
        const loadedSessions = tsSnap || tsEdSnap ? Array.from(tsMap.values()) : localDp.timestampSessions;

        const loadedFeedback = fbSnap
          ? fbSnap.docs.map((d) => ({ ...(d.data() as LiveFeedbackItem), id: d.id }))
          : localDp.liveFeedback;

        const pipeMap = new Map<string, RecordingPipeline>();
        if (pipeSnap) pipeSnap.docs.forEach((d) => pipeMap.set(d.id, { ...(d.data() as RecordingPipeline), id: d.id }));
        if (pipeTsSnap) pipeTsSnap.docs.forEach((d) => pipeMap.set(d.id, { ...(d.data() as RecordingPipeline), id: d.id }));
        const loadedPipelines = (pipeSnap || pipeTsSnap ? Array.from(pipeMap.values()) : localDp.pipelines).filter(
          (p) => canViewPipeline(activeProfile, p),
        );

        const loadedDeadlines: PipelineStageDeadlines =
          settingsSnap && settingsSnap.exists()
            ? { ...DEFAULT_PIPELINE_DEADLINES, ...(settingsSnap.data() as Partial<PipelineStageDeadlines>) }
            : localDp.deadlines;

        setDutyTypes(loadedDutyTypes);
        setDutyChecklistRuns(loadedRuns);
        setTimestampSessions(loadedSessions);
        setLiveFeedbackItems(loadedFeedback);
        setRecordingPipelines(loadedPipelines);
        setPipelineDeadlineDefaults(loadedDeadlines);
        writeDutyPipelineLocalStore({
          dutyTypes: loadedDutyTypes,
          checklistRuns: loadedRuns,
          timestampSessions: loadedSessions,
          liveFeedback: loadedFeedback,
          pipelines: loadedPipelines,
          deadlines: loadedDeadlines,
        });
      } catch {
        const localDp = readDutyPipelineLocalStore();
        setDutyTypes(localDp.dutyTypes);
        setDutyChecklistRuns(localDp.checklistRuns);
        setTimestampSessions(localDp.timestampSessions);
        setLiveFeedbackItems(localDp.liveFeedback);
        setRecordingPipelines(localDp.pipelines.filter((p) => canViewPipeline(activeProfile, p)));
        setPipelineDeadlineDefaults(localDp.deadlines);
      }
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
      setDutyRoles(seeded.dutyRoles);
      setRosterEntries(seeded.rosterEntries);
      setDutySwaps(seeded.dutySwaps);
      setRosterAuditLogs(seeded.rosterAuditLogs);
      setSops(seeded.sops);
      setRules(seeded.rules);
      setTasks(mergeWithSavedSyncTasks(seeded.profile.uid, seeded.tasks));
      setUnitKpis(seeded.unitKpis);
      setHodKpis(seeded.hodKpis);
      setAnnouncements(seeded.announcements);
      setLeaderNotes(seeded.leaderNotes);
      setCheckInSessions(seeded.checkInSessions);
      setAttendanceRecords(seeded.attendanceRecords);
      setMemberAvailability(seeded.memberAvailability);
      setPostServiceReports(seeded.postServiceReports);
      setTrainingCompetencies(seeded.trainingCompetencies);
      setMemberTrainingProgress(seeded.memberTrainingProgress);
      setShoutOuts(seeded.shoutOuts);
      setShoutOutSuggestions(seeded.shoutOutSuggestions);
      setActionItems(seeded.actionItems);
      setMyAuthoredActionItemIds(seeded.myAuthoredActionItemIds);
      setAdminActionItemAuthors(seeded.adminActionItemAuthors);
      const localPack = readPackingLocalStore();
      setPackingTemplates(
        localPack.templates.filter((t) => canViewPackingForUnit(seeded.profile, t.unitId)),
      );
      setPackingRuns(
        localPack.runs.filter((r) => canViewPackingForUnit(seeded.profile, r.unitId)),
      );
      setPackingItemLibrary(
        localPack.library.filter((l) => canViewPackingForUnit(seeded.profile, l.unitId)),
      );
      setPackingPersonalReminders(
        localPack.personalReminders.filter((r) => r.userId === seeded.profile.uid),
      );
      const localDp = readDutyPipelineLocalStore();
      const previewSeeds = buildPreviewDutyPipelineSeeds({
        rosterEntries: seeded.rosterEntries,
        nowIso: new Date(opts.nowMs ?? Date.now()).toISOString(),
      });
      const mergedPipelines = mergeById(previewSeeds.pipelines, localDp.pipelines);
      setDutyTypes(localDp.dutyTypes);
      setDutyChecklistRuns(localDp.checklistRuns);
      setTimestampSessions(localDp.timestampSessions);
      setLiveFeedbackItems(localDp.liveFeedback);
      setRecordingPipelines(mergedPipelines);
      setPipelineDeadlineDefaults(localDp.deadlines);
      writeDutyPipelineLocalStore({ pipelines: mergedPipelines });
      setOfflineQueue(readOfflineQueue(seeded.profile.uid));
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
        clearAllOfflineCaches();
        void clearServiceWorkerSessionCaches();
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
        // If the device is offline, gracefully serve the last saved session-safe
        // Dashboard, Roster, and SOP snapshot without exposing sensitive role data.
        const isOffline =
          typeof navigator !== 'undefined' && navigator.onLine === false;
        const offlineSnap = readOfflineWorkspaceSnapshot(user.uid);
        if (isOffline && offlineSnap) {
          setProfile({
            ...offlineSnap.profile,
            onboardingStep: 7,
            createdAt: null,
            updatedAt: null,
          });
          setUnits(offlineSnap.units.length > 0 ? offlineSnap.units : [...DEFAULT_UNITS]);
          setMinistryContent(offlineSnap.ministryContent ?? DEFAULT_MINISTRY_CONTENT);
          setServices(
            offlineSnap.services.length > 0 ? offlineSnap.services : [...DEFAULT_SERVICES],
          );
          setRosterEntries(offlineSnap.rosterEntries);
          setSops(offlineSnap.sops);
          setRules(offlineSnap.rules);
          setTasks(offlineSnap.tasks);
          setUnitKpis(offlineSnap.unitKpis);
          setHodKpis([]);
          setLeaderNotes([]);
          setMemberDetailsByUid({});
          setInvites([]);
          setAnnouncements(offlineSnap.announcements);
          setRawNotifications(offlineSnap.notifications);
          setMemberAvailability(offlineSnap.myAvailability ?? []);
          setAttendanceRecords(offlineSnap.myAttendance ?? []);
          setTrainingCompetencies(
            offlineSnap.trainingCompetencies && offlineSnap.trainingCompetencies.length > 0
              ? offlineSnap.trainingCompetencies
              : DEFAULT_TRAINING_COMPETENCIES.filter(
                  (c) =>
                    offlineSnap.profile.role === 'admin' ||
                    offlineSnap.profile.role === 'hod' ||
                    c.unitId === offlineSnap.profile.unitId,
                ),
          );
          setMemberTrainingProgress(offlineSnap.myTrainingProgress ?? []);
          setShoutOuts(offlineSnap.shoutOuts ?? []);
          setOfflineQueue(readOfflineQueue(user.uid));
          setReadNotificationIds(readReadNotificationIds(user.uid));
          setMutedNotificationCategories(
            offlineSnap.profile.mutedNotificationCategories ??
              readLocalMutedCategories(user.uid),
          );
          setAuthError(null);
        } else {
          const message =
            error instanceof Error ? error.message : 'Unable to load your Synergy Hub profile.';
          setAuthError(message);
        }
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
    const activeToken = currentDeviceFcmTokenRef.current;
    const activeUid = profile?.uid;

    // Remove this device's FCM token from private profile before clearing session
    if (activeToken && activeUid && !isLocalPreview && privateInfo) {
      const remaining = removeFcmDeviceToken(privateInfo.fcmTokens, activeToken);
      try {
        await setDoc(
          doc(db, 'users', activeUid, 'private', 'info'),
          {
            uid: activeUid,
            email: privateInfo.email ?? '',
            phone: privateInfo.phone ?? '',
            fcmTokens: remaining,
            updatedAt: serverTimestamp(),
          },
          { merge: true },
        );
      } catch {
        // Non-fatal during sign-out
      }
    }
    currentDeviceFcmTokenRef.current = null;

    clearAllOfflineCaches();
    await clearServiceWorkerSessionCaches();
    setDemoAuthSignedIn(false);
    setDemoSessionActive(false);
    if (isLocalPreview) {
      setProfile(null);
      setPrivateInfo(null);
      setMyMemberDetails(null);
      setMemberDetailsByUid({});
      setDutyRoles([]);
      setRosterEntries([]);
      setDutySwaps([]);
      setRosterAuditLogs([]);
      setSops([]);
      setRules([]);
      setTasks([]);
      setUnitKpis([]);
      setHodKpis([]);
      setAnnouncements([]);
      setLeaderNotes([]);
      setCheckInSessions([]);
      setAttendanceRecords([]);
      setMemberAvailability([]);
      setPostServiceReports([]);
      setTrainingCompetencies([]);
      setMemberTrainingProgress([]);
      setShoutOuts([]);
      setShoutOutSuggestions([]);
      setCelebratingShoutOut(null);
      setActionItems([]);
      setPackingTemplates([]);
      setPackingRuns([]);
      setPackingItemLibrary([]);
      setPackingPersonalReminders([]);
      setSelectedPackingTemplateId(null);
      setRosterSection('schedule');
      setMyAuthoredActionItemIds([]);
      setAdminActionItemAuthors({});
      setQuickSubmitOpen(false);
      setOfflineQueue([]);
      setOfflineConflicts([]);
      setRawNotifications([]);
      if (profile?.uid) {
        clearOfflineQueue(profile.uid);
      }
      try {
        window.localStorage.removeItem(PREVIEW_BATCH_A_STORAGE_KEY);
        window.localStorage.removeItem(PREVIEW_BATCH_B_STORAGE_KEY);
      } catch {
        // Non-fatal
      }
      window.history.replaceState({}, '', '/');
      return;
    }
    await signOut(auth);
  }, [isLocalPreview, privateInfo, profile?.uid]);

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

  const isDeviceOffline = useCallback((): boolean => {
    if (typeof navigator === 'undefined') return false;
    return navigator.onLine === false;
  }, []);

  const enqueueOfflineAction = useCallback(
    (action: Omit<OfflineQueuedAction, 'id' | 'uid' | 'createdAtMs'>) => {
      if (!profile) return;
      const queued: OfflineQueuedAction = {
        ...action,
        id: `off_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        uid: profile.uid,
        createdAtMs: Date.now(),
      };
      setOfflineQueue((prev) => {
        const next = enqueueActionLatestWins(prev, queued);
        writeOfflineQueue(profile.uid, next);
        return next;
      });
    },
    [profile],
  );

  const toggleTaskDone = useCallback(
    async (taskId: string) => {
      const target = tasks.find((t) => t.id === taskId);
      if (!target) return;
      const nextDone = !target.done;
      const nowIso = new Date().toISOString();

      setTasks((prev) => {
        const next = prev.map((t) =>
          t.id === taskId ? { ...t, done: nextDone, updatedAt: nowIso } : t,
        );
        if (profile && taskId.startsWith('sync-step-')) {
          const syncOnly = next.filter((t) => t.id.startsWith('sync-step-'));
          writeSavedSyncChecklistTasks(profile.uid, syncOnly);
        }
        return next;
      });

      if (isDeviceOffline()) {
        enqueueOfflineAction({
          type: 'checklist_toggle',
          entityKey: taskId,
          label: `${nextDone ? 'Completed' : 'Reopened'} checklist: ${target.title.slice(0, 48)}`,
          payload: { taskId, done: nextDone, updatedAt: nowIso },
        });
        return;
      }

      if (previewConfig.active) {
        if (!taskId.startsWith('sync-step-')) {
          const stored = readPreviewBatchBStore();
          writePreviewBatchBStore({
            tasks: mergeById(stored.tasks ?? [], [
              { ...target, done: nextDone, updatedAt: nowIso },
            ]),
          });
        }
        return;
      }

      if (taskId.startsWith('sync-step-')) return;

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
    [enqueueOfflineAction, isDeviceOffline, previewConfig.active, profile, tasks],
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

  const recordRosterAuditLog = useCallback(
    async (input: {
      unitId: UnitSlug;
      action: RosterAuditAction;
      targetType: 'duty_role' | 'roster_entry' | 'duty_swap';
      targetId: string;
      summary: string;
    }) => {
      if (!profile) return;
      const logId = `audit-${input.action}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      const nowIso = new Date().toISOString();
      const record: RosterAuditLog = {
        id: logId,
        unitId: input.unitId,
        action: input.action,
        targetType: input.targetType,
        targetId: input.targetId.slice(0, 128),
        summary: input.summary.trim().slice(0, 400),
        actorUid: profile.uid,
        actorName: profile.displayName.slice(0, 100),
        actorRole: profile.role,
        createdAt: nowIso,
      };
      setRosterAuditLogs((prev) => [record, ...prev].slice(0, 100));
      if (previewConfig.active) return;
      try {
        await setDoc(doc(db, 'rosterAuditLogs', logId), {
          id: record.id,
          unitId: record.unitId,
          action: record.action,
          targetType: record.targetType,
          targetId: record.targetId,
          summary: record.summary,
          actorUid: record.actorUid,
          actorName: record.actorName,
          actorRole: record.actorRole,
          createdAt: serverTimestamp(),
        });
      } catch {
        // Non-fatal audit write failure
      }
    },
    [previewConfig.active, profile],
  );

  const saveDutyRole = useCallback(
    async (input: SaveDutyRoleInput): Promise<boolean> => {
      if (!profile || !canManageDutyRolesForUnit(profile.role, profile.unitId, input.unitId)) {
        setActionFeedback({
          type: 'error',
          message: 'Your role cannot manage duty roles for that unit.',
        });
        return false;
      }

      const cleanName = input.name.trim().slice(0, 100);
      const cleanDesc = input.description.trim().slice(0, 400);
      if (cleanName.length < 2 || cleanDesc.length < 2) {
        setActionFeedback({
          type: 'error',
          message: 'Enter a role name and short description (at least 2 characters each).',
        });
        return false;
      }

      const cleanSkills = Array.from(
        new Set(input.requiredSkills.map((s) => s.trim().slice(0, 80)).filter(Boolean)),
      ).slice(0, 10);
      const peopleNeeded = Math.max(1, Math.min(20, Math.round(Number(input.peopleNeeded) || 1)));
      const roleId =
        input.id ||
        `role-${input.unitId}-${cleanName.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 32)}-${Date.now().toString(36).slice(-4)}`;
      const nowIso = new Date().toISOString();

      const existingRole = dutyRoles.find((r) => r.id === roleId);
      const normalized: DutyRole = {
        id: roleId,
        unitId: input.unitId,
        name: cleanName,
        description: cleanDesc,
        linkedSopId: input.linkedSopId.trim().slice(0, 128),
        linkedSopSection: input.linkedSopSection.trim().slice(0, 200),
        requiredSkills: cleanSkills,
        peopleNeeded,
        createdBy: existingRole?.createdBy || profile.uid,
        createdAt: existingRole?.createdAt || nowIso,
        updatedAt: nowIso,
      };

      if (previewConfig.active) {
        setDutyRoles((prev) => {
          const exists = prev.some((r) => r.id === roleId);
          return exists ? prev.map((r) => (r.id === roleId ? normalized : r)) : [...prev, normalized];
        });
        void recordRosterAuditLog({
          unitId: normalized.unitId,
          action: existingRole ? 'role_updated' : 'role_created',
          targetType: 'duty_role',
          targetId: roleId,
          summary: `${existingRole ? 'Updated' : 'Created'} duty role ${normalized.name} (${normalized.peopleNeeded} needed).`,
        });
        setActionFeedback({
          type: 'success',
          message: existingRole ? `Updated role "${normalized.name}".` : `Created role "${normalized.name}".`,
        });
        return true;
      }

      try {
        const ref = doc(db, 'dutyRoles', roleId);
        const existingSnap = existingRole ? await getDoc(ref) : null;
        if (existingSnap?.exists()) {
          await updateDoc(ref, {
            unitId: normalized.unitId,
            name: normalized.name,
            description: normalized.description,
            linkedSopId: normalized.linkedSopId,
            linkedSopSection: normalized.linkedSopSection,
            requiredSkills: normalized.requiredSkills,
            peopleNeeded: normalized.peopleNeeded,
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(ref, {
            id: roleId,
            unitId: normalized.unitId,
            name: normalized.name,
            description: normalized.description,
            linkedSopId: normalized.linkedSopId,
            linkedSopSection: normalized.linkedSopSection,
            requiredSkills: normalized.requiredSkills,
            peopleNeeded: normalized.peopleNeeded,
            createdBy: profile.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        await recordRosterAuditLog({
          unitId: normalized.unitId,
          action: existingSnap?.exists() ? 'role_updated' : 'role_created',
          targetType: 'duty_role',
          targetId: roleId,
          summary: `${existingSnap?.exists() ? 'Updated' : 'Created'} duty role ${normalized.name} (${normalized.peopleNeeded} needed).`,
        });
        await loadWorkspaceCollections(profile);
        setActionFeedback({
          type: 'success',
          message: existingRole ? `Updated role "${normalized.name}".` : `Created role "${normalized.name}".`,
        });
        return true;
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `dutyRoles/${roleId}`);
      }
    },
    [dutyRoles, loadWorkspaceCollections, previewConfig.active, profile, recordRosterAuditLog],
  );

  const deleteDutyRole = useCallback(
    async (roleId: string) => {
      if (!profile) return;
      const target = dutyRoles.find((r) => r.id === roleId);
      if (!target || !canManageDutyRolesForUnit(profile.role, profile.unitId, target.unitId)) {
        setActionFeedback({
          type: 'error',
          message: 'You do not have permission to delete this duty role.',
        });
        return;
      }

      if (previewConfig.active) {
        setDutyRoles((prev) => prev.filter((r) => r.id !== roleId));
        void recordRosterAuditLog({
          unitId: target.unitId,
          action: 'role_deleted',
          targetType: 'duty_role',
          targetId: roleId,
          summary: `Removed duty role ${target.name} from catalog.`,
        });
        setActionFeedback({ type: 'success', message: `Removed role "${target.name}".` });
        return;
      }

      try {
        await deleteDoc(doc(db, 'dutyRoles', roleId));
        await recordRosterAuditLog({
          unitId: target.unitId,
          action: 'role_deleted',
          targetType: 'duty_role',
          targetId: roleId,
          summary: `Removed duty role ${target.name} from catalog.`,
        });
        await loadWorkspaceCollections(profile);
        setActionFeedback({ type: 'success', message: `Removed role "${target.name}".` });
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `dutyRoles/${roleId}`);
      }
    },
    [dutyRoles, loadWorkspaceCollections, previewConfig.active, profile, recordRosterAuditLog],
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
      const existing = rosterEntries.find((r) => r.id === entryId);
      const assigneeChanged =
        Boolean(existing) && existing?.assignedUserId !== input.assignedUserId.trim();
      const confirmationStatus: DutyConfirmationStatus =
        input.confirmationStatus ??
        (assigneeChanged ? 'pending' : existing?.confirmationStatus ?? 'pending');
      const declineReason =
        confirmationStatus === 'declined'
          ? (input.declineReason ?? existing?.declineReason ?? '').trim().slice(0, 300)
          : '';

      const normalized: RosterEntry = {
        id: entryId,
        date: input.date.trim().slice(0, 10),
        serviceName: input.serviceName.trim().slice(0, 120),
        eventType: input.eventType ?? existing?.eventType ?? 'service',
        unitId: input.unitId,
        dutyRoleId: (input.dutyRoleId ?? existing?.dutyRoleId ?? '').trim().slice(0, 128),
        dutyRole: input.dutyRole.trim().slice(0, 120),
        dutyTypeId: (input.dutyTypeId ?? existing?.dutyTypeId ?? '').trim().slice(0, 128) || undefined,
        dutyMode: input.dutyMode ?? existing?.dutyMode,
        assignedUserId: input.assignedUserId.trim().slice(0, 128),
        assignedUserName: (input.assignedUserName.trim() || 'Unassigned').slice(0, 100),
        backupUserId: (input.backupUserId ?? '').trim().slice(0, 128),
        backupUserName: (input.backupUserName ?? '').trim().slice(0, 100),
        confirmationStatus,
        declineReason,
        packingItems: cleanPackingItems,
        packingTime: input.packingTime.trim().slice(0, 40),
        packingVenue: input.packingVenue.trim().slice(0, 140),
        setupLocation: input.setupLocation.trim().slice(0, 140),
        setupTime: input.setupTime.trim().slice(0, 40),
        notes: input.notes.trim().slice(0, 500),
        createdBy: existing?.createdBy || profile.uid,
        createdAt: existing?.createdAt || nowIso,
        updatedAt: nowIso,
      };

      const backupSummary = normalized.backupUserName
        ? ` (backup: ${normalized.backupUserName})`
        : '';

      if (isDeviceOffline()) {
        setRosterEntries((prev) => {
          const exists = prev.some((r) => r.id === entryId);
          const next = exists
            ? prev.map((r) => (r.id === entryId ? normalized : r))
            : [...prev, normalized];
          return next.sort((a, b) => a.date.localeCompare(b.date));
        });
        enqueueOfflineAction({
          type: 'roster_update',
          entityKey: entryId,
          label: `Roster edit: ${normalized.dutyRole} -> ${normalized.assignedUserName}`,
          baseUpdatedAtMs: parseTimestampMs(existing?.updatedAt) || Date.now(),
          payload: normalized as unknown as Record<string, unknown>,
        });
        return true;
      }

      if (previewConfig.active) {
        setRosterEntries((prev) => {
          const exists = prev.some((r) => r.id === entryId);
          const next = exists
            ? prev.map((r) => (r.id === entryId ? normalized : r))
            : [...prev, normalized];
          return next.sort((a, b) => a.date.localeCompare(b.date));
        });
        const storedB = readPreviewBatchBStore();
        writePreviewBatchBStore({
          rosterEntries: mergeById(storedB.rosterEntries ?? [], [normalized]),
        });
        void recordRosterAuditLog({
          unitId: normalized.unitId,
          action: input.id ? 'duty_updated' : 'duty_assigned',
          targetType: 'roster_entry',
          targetId: entryId,
          summary: `${input.id ? 'Updated' : 'Assigned'} ${normalized.dutyRole} -> ${normalized.assignedUserName}${backupSummary} for ${normalized.serviceName} (${normalized.date}).`,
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
        const firestorePayload = {
          date: normalized.date,
          serviceName: normalized.serviceName,
          eventType: normalized.eventType,
          unitId: normalized.unitId,
          dutyRoleId: normalized.dutyRoleId || '',
          dutyRole: normalized.dutyRole,
          assignedUserId: normalized.assignedUserId,
          assignedUserName: normalized.assignedUserName,
          backupUserId: normalized.backupUserId || '',
          backupUserName: normalized.backupUserName || '',
          confirmationStatus: normalized.confirmationStatus,
          declineReason: normalized.declineReason || '',
          packingItems: normalized.packingItems,
          packingTime: normalized.packingTime,
          packingVenue: normalized.packingVenue,
          setupLocation: normalized.setupLocation,
          setupTime: normalized.setupTime,
          notes: normalized.notes,
        };
        if (input.id) {
          await updateDoc(ref, {
            ...firestorePayload,
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(ref, {
            ...firestorePayload,
            createdBy: profile.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        await recordRosterAuditLog({
          unitId: normalized.unitId,
          action: input.id ? 'duty_updated' : 'duty_assigned',
          targetType: 'roster_entry',
          targetId: entryId,
          summary: `${input.id ? 'Updated' : 'Assigned'} ${normalized.dutyRole} -> ${normalized.assignedUserName}${backupSummary} for ${normalized.serviceName} (${normalized.date}).`,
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
      enqueueOfflineAction,
      ensureUnitsExistForRosterWrite,
      isDeviceOffline,
      loadWorkspaceCollections,
      previewConfig.active,
      profile,
      recordRosterAuditLog,
      rosterEntries,
    ],
  );

  const saveRosterEntriesBatch = useCallback(
    async (inputs: SaveRosterInput[], auditLabel?: string): Promise<boolean> => {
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
        eventType: item.eventType ?? 'service',
        unitId: item.unitId,
        dutyRoleId: (item.dutyRoleId ?? '').trim().slice(0, 128),
        dutyRole: item.dutyRole.trim().slice(0, 120),
        dutyTypeId: (item.dutyTypeId ?? '').trim().slice(0, 128) || undefined,
        dutyMode: item.dutyMode,
        assignedUserId: item.assignedUserId.trim().slice(0, 128),
        assignedUserName: (item.assignedUserName.trim() || 'Unassigned').slice(0, 100),
        backupUserId: (item.backupUserId ?? '').trim().slice(0, 128),
        backupUserName: (item.backupUserName ?? '').trim().slice(0, 100),
        confirmationStatus: item.confirmationStatus ?? 'pending',
        declineReason: '',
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

      const logSummary =
        auditLabel ||
        `Added ${built.length} roster ${built.length === 1 ? 'duty' : 'duties'} for ${built[0].date}.`;

      const sendBatchNotifications = (savedEntries: RosterEntry[]) => {
        for (const entry of savedEntries) {
          if (!entry.assignedUserId) continue;
          const svc = resolveServiceForDate(entry.date, services);
          const timeLabel = formatTime12Hour(svc.serviceTime || entry.setupTime || '09:00');
          const friendlyDate = formatRosterDateFriendly(entry.date);
          void emitNotification({
            category: 'duty_assigned',
            title: `You're on ${entry.dutyRole}`,
            body: `You're on ${entry.dutyRole} for ${friendlyDate}, ${timeLabel} (${entry.serviceName}).`,
            audience: 'user',
            targetUserId: entry.assignedUserId,
            targetUnitId: entry.unitId,
            linkTab: 'rosters',
            relatedId: entry.id,
          });
        }
      };

      if (previewConfig.active) {
        setRosterEntries((prev) =>
          [...prev, ...built].sort((a, b) => a.date.localeCompare(b.date)),
        );
        void recordRosterAuditLog({
          unitId: built[0].unitId,
          action: auditLabel ? 'week_copied' : 'duty_assigned',
          targetType: 'roster_entry',
          targetId: built[0].id,
          summary: logSummary,
        });
        sendBatchNotifications(built);
        setActionFeedback({
          type: 'success',
          message: `Roster published (${built.length} ${built.length === 1 ? 'duty' : 'duties'}). Your team has been notified.`,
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
            eventType: entry.eventType,
            unitId: entry.unitId,
            dutyRoleId: entry.dutyRoleId || '',
            dutyRole: entry.dutyRole,
            assignedUserId: entry.assignedUserId,
            assignedUserName: entry.assignedUserName,
            backupUserId: entry.backupUserId || '',
            backupUserName: entry.backupUserName || '',
            confirmationStatus: entry.confirmationStatus,
            declineReason: '',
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
        await recordRosterAuditLog({
          unitId: built[0].unitId,
          action: auditLabel ? 'week_copied' : 'duty_assigned',
          targetType: 'roster_entry',
          targetId: built[0].id,
          summary: logSummary,
        });
        sendBatchNotifications(built);
        await loadWorkspaceCollections(profile);
        setActionFeedback({
          type: 'success',
          message: `Roster published (${built.length} ${built.length === 1 ? 'duty' : 'duties'}). Your team has been notified.`,
        });
        return true;
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, 'rosterEntries');
      }
    },
    [
      emitNotification,
      ensureUnitsExistForRosterWrite,
      loadWorkspaceCollections,
      previewConfig.active,
      profile,
      recordRosterAuditLog,
      services,
    ],
  );

  // Auto-link placeholder roster entries (assignedUserId === '') when a matching member signs in
  const autoLinkedRef = useRef<string>('');
  useEffect(() => {
    if (!profile || rosterEntries.length === 0) return;
    const key = `${profile.uid}:${rosterEntries.length}`;
    if (autoLinkedRef.current === key) return;
    const linkable = findAutoLinkableRosterEntries(
      profile,
      firebaseUser?.email ?? undefined,
      rosterEntries,
    );
    if (linkable.length === 0) return;
    autoLinkedRef.current = key;

    if (previewConfig.active) {
      const linkIds = new Set(linkable.map((l) => l.id));
      setRosterEntries((prev) =>
        prev.map((e) =>
          linkIds.has(e.id)
            ? { ...e, assignedUserId: profile.uid, assignedUserName: profile.displayName }
            : e,
        ),
      );
      return;
    }

    // Only leaders can update rosterEntries directly; in Firestore this safely links when allowed
    if (canManageRosterForUnit(profile.role, profile.unitId, linkable[0].unitId)) {
      const batch = writeBatch(db);
      for (const entry of linkable) {
        batch.update(doc(db, 'rosterEntries', entry.id), {
          assignedUserId: profile.uid,
          assignedUserName: profile.displayName,
          updatedAt: serverTimestamp(),
        });
      }
      void batch.commit().then(() => loadWorkspaceCollections(profile)).catch(() => {
        // Ignore if member lacks write permission; leader review still matches them
      });
    }
  }, [firebaseUser?.email, loadWorkspaceCollections, previewConfig.active, profile, rosterEntries]);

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
        void recordRosterAuditLog({
          unitId: target.unitId,
          action: 'duty_deleted',
          targetType: 'roster_entry',
          targetId: entryId,
          summary: `Removed ${target.dutyRole} (${target.assignedUserName}) on ${target.date}.`,
        });
        setActionFeedback({ type: 'success', message: 'Roster duty removed.' });
        return;
      }

      try {
        await deleteDoc(doc(db, 'rosterEntries', entryId));
        await recordRosterAuditLog({
          unitId: target.unitId,
          action: 'duty_deleted',
          targetType: 'roster_entry',
          targetId: entryId,
          summary: `Removed ${target.dutyRole} (${target.assignedUserName}) on ${target.date}.`,
        });
        await loadWorkspaceCollections(profile);
        setActionFeedback({ type: 'success', message: 'Roster duty removed.' });
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `rosterEntries/${entryId}`);
      }
    },
    [loadWorkspaceCollections, previewConfig.active, profile, recordRosterAuditLog, rosterEntries],
  );

  const respondToDutyAssignment = useCallback(
    async (
      entryId: string,
      status: 'confirmed' | 'declined',
      declineReason = '',
    ): Promise<boolean> => {
      if (!profile) return false;
      const entry = rosterEntries.find((r) => r.id === entryId);
      if (
        !entry ||
        !canRespondToRosterEntry(entry, profile.uid, profile.role, profile.unitConfirmed)
      ) {
        setActionFeedback({
          type: 'error',
          message: 'You can only respond to duties assigned to you.',
        });
        return false;
      }

      const cleanReason = declineReason.trim().slice(0, 300);
      if (status === 'declined' && cleanReason.length < 2) {
        setActionFeedback({
          type: 'error',
          message: 'Please share a short reason so your Unit Head can arrange cover.',
        });
        return false;
      }

      const nowIso = new Date().toISOString();
      const matchedRole = resolveDutyRoleForEntry(entry, dutyRoles);
      const backupSuggestions =
        status === 'declined'
          ? suggestAvailableBackups({
              entry,
              dutyRole: matchedRole,
              members: directory,
              memberDetailsByUid,
              rosterEntries,
              maxResults: 3,
            })
          : [];
      const backupNames = backupSuggestions.map((b) => b.member.displayName);
      const unitObj = units.find((u) => u.id === entry.unitId);
      const leadUid = unitObj?.leadUserId || '';

      const notifyOnDecline = () => {
        if (status !== 'declined') return;
        const backupText =
          backupNames.length > 0
            ? ` Suggested backups: ${backupNames.join(', ')}.`
            : entry.backupUserName
              ? ` Designated backup: ${entry.backupUserName}.`
              : '';
        void emitNotification({
          category: 'duty_assigned',
          title: `Duty declined: ${entry.dutyRole} (${entry.date})`,
          body: `${profile.displayName} declined: "${cleanReason}".${backupText}`,
          audience: leadUid ? 'user' : 'leadership',
          targetUserId: leadUid || undefined,
          targetUnitId: entry.unitId,
          linkTab: 'admin',
          relatedId: entry.id,
        });
      };

      if (previewConfig.active) {
        setRosterEntries((prev) =>
          prev.map((r) =>
            r.id === entryId
              ? {
                  ...r,
                  confirmationStatus: status,
                  declineReason: status === 'declined' ? cleanReason : '',
                  respondedAt: nowIso,
                  updatedAt: nowIso,
                }
              : r,
          ),
        );
        void recordRosterAuditLog({
          unitId: entry.unitId,
          action: status === 'confirmed' ? 'duty_confirmed' : 'duty_declined',
          targetType: 'roster_entry',
          targetId: entry.id,
          summary:
            status === 'confirmed'
              ? `${profile.displayName} confirmed ${entry.dutyRole} for ${entry.serviceName} (${entry.date}).`
              : `${profile.displayName} declined ${entry.dutyRole} (${entry.date}): "${cleanReason}".`,
        });
        notifyOnDecline();
        setActionFeedback({
          type: 'success',
          message:
            status === 'confirmed'
              ? 'Duty confirmed. Thank you for serving!'
              : `Decline sent to your Unit Head${backupNames.length > 0 ? ` with suggested backups (${backupNames.slice(0, 2).join(', ')})` : ''}.`,
        });
        return true;
      }

      try {
        await updateDoc(doc(db, 'rosterEntries', entryId), {
          confirmationStatus: status,
          declineReason: status === 'declined' ? cleanReason : '',
          respondedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await recordRosterAuditLog({
          unitId: entry.unitId,
          action: status === 'confirmed' ? 'duty_confirmed' : 'duty_declined',
          targetType: 'roster_entry',
          targetId: entry.id,
          summary:
            status === 'confirmed'
              ? `${profile.displayName} confirmed ${entry.dutyRole} for ${entry.serviceName} (${entry.date}).`
              : `${profile.displayName} declined ${entry.dutyRole} (${entry.date}): "${cleanReason}".`,
        });
        notifyOnDecline();
        await loadWorkspaceCollections(profile);
        setActionFeedback({
          type: 'success',
          message:
            status === 'confirmed'
              ? 'Duty confirmed. Thank you for serving!'
              : 'Decline sent to your Unit Head with available backup suggestions.',
        });
        return true;
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `rosterEntries/${entryId}`);
      }
    },
    [
      directory,
      dutyRoles,
      emitNotification,
      loadWorkspaceCollections,
      memberDetailsByUid,
      previewConfig.active,
      profile,
      recordRosterAuditLog,
      rosterEntries,
      units,
    ],
  );

  const requestDutySwap = useCallback(
    async (input: {
      rosterEntryId: string;
      targetUserId: string;
      targetUserName: string;
      reason: string;
    }): Promise<boolean> => {
      if (!profile) return false;
      const entry = rosterEntries.find((r) => r.id === input.rosterEntryId);
      if (
        !entry ||
        !canRespondToRosterEntry(entry, profile.uid, profile.role, profile.unitConfirmed)
      ) {
        setActionFeedback({
          type: 'error',
          message: 'You can only request a swap for your own confirmed duty.',
        });
        return false;
      }

      const cleanTargetId = input.targetUserId.trim().slice(0, 128);
      const cleanTargetName = input.targetUserName.trim().slice(0, 100);
      const cleanReason = input.reason.trim().slice(0, 300);
      if (!cleanTargetId || cleanTargetId === profile.uid || cleanReason.length < 2) {
        setActionFeedback({
          type: 'error',
          message: 'Select a teammate and include a brief reason for the swap.',
        });
        return false;
      }

      const swapId = `swap-${entry.unitId}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      const nowIso = new Date().toISOString();
      const record: DutySwapRequest = {
        id: swapId,
        rosterEntryId: entry.id,
        unitId: entry.unitId,
        serviceName: entry.serviceName,
        date: entry.date,
        dutyRole: entry.dutyRole,
        requesterUserId: profile.uid,
        requesterUserName: profile.displayName.slice(0, 100),
        targetUserId: cleanTargetId,
        targetUserName: cleanTargetName,
        reason: cleanReason,
        status: 'pending',
        reviewedBy: '',
        reviewedByName: '',
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      const unitObj = units.find((u) => u.id === entry.unitId);
      const leadUid = unitObj?.leadUserId || '';
      const notifyLeader = () => {
        void emitNotification({
          category: 'duty_assigned',
          title: `Swap request: ${entry.dutyRole}`,
          body: `${profile.displayName} requested to swap ${entry.dutyRole} (${entry.date}) with ${cleanTargetName}.`,
          audience: leadUid ? 'user' : 'leadership',
          targetUserId: leadUid || undefined,
          targetUnitId: entry.unitId,
          linkTab: 'dashboard',
          relatedId: swapId,
        });
      };

      if (previewConfig.active) {
        setDutySwaps((prev) => [record, ...prev]);
        void recordRosterAuditLog({
          unitId: entry.unitId,
          action: 'swap_requested',
          targetType: 'duty_swap',
          targetId: swapId,
          summary: `${profile.displayName} requested to swap ${entry.dutyRole} (${entry.date}) with ${cleanTargetName}.`,
        });
        notifyLeader();
        setActionFeedback({
          type: 'success',
          message: `Swap request sent to your Unit Head (${cleanTargetName}).`,
        });
        return true;
      }

      try {
        await setDoc(doc(db, 'dutySwaps', swapId), {
          id: record.id,
          rosterEntryId: record.rosterEntryId,
          unitId: record.unitId,
          serviceName: record.serviceName,
          date: record.date,
          dutyRole: record.dutyRole,
          requesterUserId: record.requesterUserId,
          requesterUserName: record.requesterUserName,
          targetUserId: record.targetUserId,
          targetUserName: record.targetUserName,
          reason: record.reason,
          status: 'pending',
          reviewedBy: '',
          reviewedByName: '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await recordRosterAuditLog({
          unitId: entry.unitId,
          action: 'swap_requested',
          targetType: 'duty_swap',
          targetId: swapId,
          summary: `${profile.displayName} requested to swap ${entry.dutyRole} (${entry.date}) with ${cleanTargetName}.`,
        });
        notifyLeader();
        await loadWorkspaceCollections(profile);
        setActionFeedback({
          type: 'success',
          message: `Swap request sent to your Unit Head (${cleanTargetName}).`,
        });
        return true;
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `dutySwaps/${swapId}`);
      }
    },
    [
      emitNotification,
      loadWorkspaceCollections,
      previewConfig.active,
      profile,
      recordRosterAuditLog,
      rosterEntries,
      units,
    ],
  );

  const reviewDutySwap = useCallback(
    async (swapId: string, decision: 'approved' | 'rejected'): Promise<boolean> => {
      if (!profile) return false;
      const swap = dutySwaps.find((s) => s.id === swapId);
      if (!swap || !canApproveDutySwap(profile.role, profile.unitId, swap.unitId)) {
        setActionFeedback({
          type: 'error',
          message: 'Your role cannot review swap requests for that unit.',
        });
        return false;
      }
      if (swap.status !== 'pending') {
        return false;
      }

      const nowIso = new Date().toISOString();
      const notifyParticipants = () => {
        void emitNotification({
          category: 'duty_assigned',
          title:
            decision === 'approved'
              ? `Swap approved: ${swap.dutyRole}`
              : `Swap declined: ${swap.dutyRole}`,
          body:
            decision === 'approved'
              ? `${profile.displayName} approved the swap — ${swap.targetUserName} is now assigned for ${swap.serviceName} (${swap.date}).`
              : `${profile.displayName} kept the original assignment for ${swap.dutyRole} (${swap.date}).`,
          audience: 'user',
          targetUserId: swap.requesterUserId,
          targetUnitId: swap.unitId,
          linkTab: 'rosters',
          relatedId: swap.id,
        });
        if (decision === 'approved') {
          void emitNotification({
            category: 'duty_assigned',
            title: `Swap approved: You are now ${swap.dutyRole}`,
            body: `You took over ${swap.dutyRole} from ${swap.requesterUserName} for ${swap.serviceName} (${swap.date}).`,
            audience: 'user',
            targetUserId: swap.targetUserId,
            targetUnitId: swap.unitId,
            linkTab: 'rosters',
            relatedId: swap.rosterEntryId,
          });
        }
      };

      if (previewConfig.active) {
        setDutySwaps((prev) =>
          prev.map((s) =>
            s.id === swapId
              ? {
                  ...s,
                  status: decision,
                  reviewedBy: profile.uid,
                  reviewedByName: profile.displayName,
                  updatedAt: nowIso,
                }
              : s,
          ),
        );
        if (decision === 'approved') {
          setRosterEntries((prev) =>
            prev.map((r) =>
              r.id === swap.rosterEntryId
                ? {
                    ...r,
                    assignedUserId: swap.targetUserId,
                    assignedUserName: swap.targetUserName,
                    confirmationStatus: 'confirmed',
                    declineReason: '',
                    updatedAt: nowIso,
                  }
                : r,
            ),
          );
        }
        void recordRosterAuditLog({
          unitId: swap.unitId,
          action: decision === 'approved' ? 'swap_approved' : 'swap_rejected',
          targetType: 'duty_swap',
          targetId: swap.id,
          summary:
            decision === 'approved'
              ? `Approved swap for ${swap.dutyRole} (${swap.date}): ${swap.requesterUserName} -> ${swap.targetUserName}.`
              : `Rejected swap request from ${swap.requesterUserName} for ${swap.dutyRole} (${swap.date}).`,
        });
        notifyParticipants();
        setActionFeedback({
          type: 'success',
          message:
            decision === 'approved'
              ? `Swap approved — ${swap.targetUserName} is now assigned to ${swap.dutyRole}.`
              : 'Swap request rejected.',
        });
        return true;
      }

      try {
        const batch = writeBatch(db);
        batch.update(doc(db, 'dutySwaps', swapId), {
          status: decision,
          reviewedBy: profile.uid,
          reviewedByName: profile.displayName.slice(0, 100),
          updatedAt: serverTimestamp(),
        });
        if (decision === 'approved') {
          batch.update(doc(db, 'rosterEntries', swap.rosterEntryId), {
            assignedUserId: swap.targetUserId,
            assignedUserName: swap.targetUserName,
            confirmationStatus: 'confirmed',
            declineReason: '',
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
        await recordRosterAuditLog({
          unitId: swap.unitId,
          action: decision === 'approved' ? 'swap_approved' : 'swap_rejected',
          targetType: 'duty_swap',
          targetId: swap.id,
          summary:
            decision === 'approved'
              ? `Approved swap for ${swap.dutyRole} (${swap.date}): ${swap.requesterUserName} -> ${swap.targetUserName}.`
              : `Rejected swap request from ${swap.requesterUserName} for ${swap.dutyRole} (${swap.date}).`,
        });
        notifyParticipants();
        await loadWorkspaceCollections(profile);
        setActionFeedback({
          type: 'success',
          message:
            decision === 'approved'
              ? `Swap approved — ${swap.targetUserName} is now assigned to ${swap.dutyRole}.`
              : 'Swap request rejected.',
        });
        return true;
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `dutySwaps/${swapId}`);
      }
    },
    [
      dutySwaps,
      emitNotification,
      loadWorkspaceCollections,
      previewConfig.active,
      profile,
      recordRosterAuditLog,
    ],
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
    const setupReminders = computeSetupReminderNotifications({
      profile,
      rosterEntries,
      now,
    });
    const reportReminders = computePostServiceReportReminders({
      profile,
      services,
      reports: postServiceReports,
      now,
    });
    return filterVisibleNotifications({
      notifications: rawNotifications,
      computedReminders: [...reportReminders, ...setupReminders],
      profile,
      mutedCategories: mutedNotificationCategories,
    });
  }, [
    mutedNotificationCategories,
    postServiceReports,
    previewConfig.nowMs,
    profile,
    rawNotifications,
    rosterEntries,
    services,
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

  // Persist strictly sanitized offline-safe snapshot (Dashboard, My Duties, Roster,
  // SOP library, Checklist, ID card, and My Availability — never HOD KPIs, leader notes,
  // other members' personal details, teammates' availability reasons, invites, or Sync logs).
  useEffect(() => {
    if (!authReady || !profile || !profile.onboardingComplete) return;
    const safeSnapshot = buildOfflineSafeSnapshot(profile, {
      units,
      ministryContent,
      services,
      rosterEntries,
      sops,
      rules,
      tasks,
      unitKpis,
      announcements: visibleAnnouncements,
      notifications: rawNotifications,
      memberAvailability,
      attendanceRecords,
      trainingCompetencies,
      memberTrainingProgress,
      shoutOuts,
    });
    saveOfflineWorkspaceSnapshot(safeSnapshot);
  }, [
    attendanceRecords,
    authReady,
    memberAvailability,
    memberTrainingProgress,
    ministryContent,
    profile,
    rawNotifications,
    rosterEntries,
    rules,
    services,
    shoutOuts,
    sops,
    tasks,
    trainingCompetencies,
    unitKpis,
    units,
    visibleAnnouncements,
  ]);

  const registerFcmTokenForCurrentUser = useCallback(async (): Promise<string | null> => {
    if (!profile) return null;
    try {
      const swReg = await registerSynergyServiceWorker();
      const token = await requestFcmDeviceToken(swReg);
      if (!token) return null;

      currentDeviceFcmTokenRef.current = token;
      const mergedTokens = mergeFcmDeviceTokens(privateInfo?.fcmTokens, token);
      setPrivateInfo((prev) =>
        prev
          ? { ...prev, fcmTokens: mergedTokens }
          : {
              uid: profile.uid,
              email: firebaseUser?.email ?? '',
              phone: '',
              fcmTokens: mergedTokens,
              updatedAt: null,
            },
      );

      if (!isLocalPreview && firebaseUser) {
        await setDoc(
          doc(db, 'users', profile.uid, 'private', 'info'),
          {
            uid: profile.uid,
            email: privateInfo?.email ?? firebaseUser.email ?? '',
            phone: privateInfo?.phone ?? '',
            fcmTokens: mergedTokens,
            updatedAt: serverTimestamp(),
          },
          { merge: true },
        );
      }
      return token;
    } catch {
      return null;
    }
  }, [firebaseUser, isLocalPreview, privateInfo, profile]);

  // Keep FCM device token synced and listen for foreground FCM messages when granted
  useEffect(() => {
    if (!authReady || !profile || !profile.onboardingComplete || !browserPushEnabled) {
      return;
    }

    if (!isLocalPreview && firebaseUser && !currentDeviceFcmTokenRef.current) {
      void registerFcmTokenForCurrentUser();
    }

    let unsubscribeFcm: (() => void) | null = null;
    let cancelled = false;
    void subscribeForegroundFcm((msg) => {
      if (cancelled) return;
      const category = (
        ALL_NOTIFICATION_CATEGORIES as readonly string[]
      ).includes(String(msg.category))
        ? (msg.category as NotificationCategory)
        : 'announcement';
      if (mutedNotificationCategories.includes(category)) return;
      maybeTriggerBrowserPush(msg.title, msg.body, {
        url: msg.url || '/dashboard',
        category,
        tag: `fcm-${Date.now()}`,
      });
    }).then((unsub) => {
      if (cancelled) {
        unsub();
      } else {
        unsubscribeFcm = unsub;
      }
    });

    return () => {
      cancelled = true;
      if (unsubscribeFcm) unsubscribeFcm();
    };
  }, [
    authReady,
    browserPushEnabled,
    firebaseUser,
    isLocalPreview,
    mutedNotificationCategories,
    profile,
    registerFcmTokenForCurrentUser,
  ]);

  const requestBrowserPushPermission = useCallback(async (): Promise<boolean> => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setActionFeedback({
        type: 'error',
        message: 'Push notifications are not supported on this device.',
      });
      return false;
    }
    try {
      const permission = await window.Notification.requestPermission();
      const granted = permission === 'granted';
      setBrowserPushEnabled(granted);
      if (granted) {
        await registerFcmTokenForCurrentUser();
      }
      setActionFeedback({
        type: granted ? 'success' : 'error',
        message: granted
          ? 'Push notifications enabled for your unmuted categories.'
          : 'Push alerts remain off. You can still see all updates in your bell icon.',
      });
      return granted;
    } catch {
      setBrowserPushEnabled(false);
      return false;
    }
  }, [registerFcmTokenForCurrentUser]);

  const sendTestPushNotification = useCallback(async (): Promise<boolean> => {
    if (!profile) return false;
    if (isPushEventMuted('test', mutedNotificationCategories)) {
      setActionFeedback({
        type: 'error',
        message:
          'Setup reminders are currently muted below — unmute them to receive a test alert.',
      });
      return false;
    }

    let granted = browserPushEnabled;
    if (!granted) {
      granted = await requestBrowserPushPermission();
    }
    if (!granted) return false;

    const payload = formatWarmPushPayload({
      kind: 'test',
      unitId: profile.unitId || 'console',
      linkTab: 'dashboard',
    });

    const displayed = await showSynergyDeviceNotification(payload);

    if (firebaseUser && !isLocalPreview) {
      void (async () => {
        try {
          const idToken = await firebaseUser.getIdToken();
          await fetch('/api/notifications/test', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${idToken}`,
            },
            body: JSON.stringify({ unitId: profile.unitId || 'console' }),
          });
        } catch {
          // Local SW notification already displayed above
        }
      })();
    }

    setActionFeedback({
      type: displayed ? 'success' : 'error',
      message: displayed
        ? `Test alert sent: "${payload.body}"`
        : 'Your browser blocked displaying the test notification.',
    });
    return displayed;
  }, [
    browserPushEnabled,
    firebaseUser,
    isLocalPreview,
    mutedNotificationCategories,
    profile,
    requestBrowserPushPermission,
  ]);

  // ---------------------------------------------------------------------------
  // Feature Batch A Actions: QR Check-In, Availability Calendar, Post-Service Reports
  // ---------------------------------------------------------------------------

  const syncOperationalKpisForUnit = useCallback(
    async (
      targetUnitId: UnitSlug,
      nextAttendance: readonly AttendanceRecord[],
      nextReports: readonly PostServiceReport[],
    ) => {
      const confirmedCount = Math.max(
        1,
        directory.filter(
          (m) =>
            m.unitId === targetUnitId &&
            m.isActive !== false &&
            (m.role !== 'member' || m.unitConfirmed !== false),
        ).length,
      );
      const dateIso = new Date().toISOString().slice(0, 10);
      const updatedList = applyOperationalMetricsToUnitKpis({
        unitId: targetUnitId,
        unitKpis,
        attendanceRecords: nextAttendance,
        reports: nextReports,
        confirmedMemberCount: confirmedCount,
        dateIso,
      });

      const changedKpis = updatedList.filter((nextKpi) => {
        const prevKpi = unitKpis.find((k) => k.id === nextKpi.id);
        return prevKpi && prevKpi.currentValue !== nextKpi.currentValue;
      });

      if (changedKpis.length === 0) return;
      setUnitKpis(updatedList);

      if (isLocalPreview || !profile || !isLeadershipRole(profile.role)) return;
      for (const kpi of changedKpis) {
        try {
          await updateDoc(doc(db, 'kpis', kpi.id), {
            currentValue: kpi.currentValue,
            history: (kpi.history ?? []).slice(-24),
            updatedAt: serverTimestamp(),
          });
        } catch {
          // Non-fatal if KPI doc is preview-only or restricted
        }
      }
    },
    [directory, isLocalPreview, profile, unitKpis],
  );

  const startOrGetCheckInSession = useCallback(
    async (input: {
      unitScope: 'all' | UnitSlug;
      serviceName: string;
      eventType: RosterEventType;
      eventDate: string;
      setupTime: string;
    }): Promise<CheckInSession | null> => {
      if (!profile || !isLeadershipRole(profile.role)) {
        setActionFeedback({
          type: 'error',
          message: 'Only Unit Heads, HODs, or Admins can open a check-in session.',
        });
        return null;
      }

      const effectiveScope: 'all' | UnitSlug =
        profile.role === 'unit_head' && profile.unitId
          ? profile.unitId
          : input.unitScope;

      const existing = checkInSessions.find(
        (s) =>
          s.isActive &&
          s.unitScope === effectiveScope &&
          s.eventDate === input.eventDate &&
          s.eventType === input.eventType &&
          s.serviceName.trim().toLowerCase() === input.serviceName.trim().toLowerCase(),
      );
      if (existing) return existing;

      const sessionId = `sess-${effectiveScope}-${input.eventDate}-${input.eventType}-${Date.now().toString(36)}`.slice(
        0,
        120,
      );
      const nowIso = new Date().toISOString();
      const created: CheckInSession = {
        id: sessionId,
        unitScope: effectiveScope,
        serviceName: input.serviceName.trim().slice(0, 120),
        eventType: input.eventType,
        eventDate: input.eventDate,
        setupTime: input.setupTime.trim().slice(0, 40) || '15:00',
        secretSalt: `${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`.slice(0, 24),
        isActive: true,
        createdBy: profile.uid,
        createdByName: profile.displayName.slice(0, 100),
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      const nextSessions = [created, ...checkInSessions];
      setCheckInSessions(nextSessions);

      if (isLocalPreview) {
        const stored = readPreviewBatchAStore();
        writePreviewBatchAStore({
          checkInSessions: mergeById(stored.checkInSessions ?? [], [created]),
        });
        return created;
      }

      try {
        await setDoc(doc(db, 'checkInSessions', sessionId), {
          id: created.id,
          unitScope: created.unitScope,
          serviceName: created.serviceName,
          eventType: created.eventType,
          eventDate: created.eventDate,
          setupTime: created.setupTime,
          secretSalt: created.secretSalt,
          isActive: created.isActive,
          createdBy: created.createdBy,
          createdByName: created.createdByName,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        return created;
      } catch (error) {
        setActionFeedback({
          type: 'error',
          message:
            error instanceof Error
              ? error.message
              : 'Could not start check-in session.',
        });
        return null;
      }
    },
    [checkInSessions, isLocalPreview, profile],
  );

  const closeCheckInSession = useCallback(
    async (sessionId: string) => {
      if (!profile || !isLeadershipRole(profile.role)) return;
      const nowIso = new Date().toISOString();
      setCheckInSessions((prev) =>
        prev.map((s) => (s.id === sessionId ? { ...s, isActive: false, updatedAt: nowIso } : s)),
      );
      if (isLocalPreview) {
        const target = checkInSessions.find((s) => s.id === sessionId);
        if (target) {
          const stored = readPreviewBatchAStore();
          writePreviewBatchAStore({
            checkInSessions: mergeById(stored.checkInSessions ?? [], [
              { ...target, isActive: false, updatedAt: nowIso },
            ]),
          });
        }
        return;
      }
      try {
        await updateDoc(doc(db, 'checkInSessions', sessionId), {
          isActive: false,
          updatedAt: serverTimestamp(),
        });
      } catch {
        // Non-fatal
      }
    },
    [checkInSessions, isLocalPreview, profile],
  );

  const recordAttendanceCheckIn = useCallback(
    async (input: {
      member: Pick<UserProfile, 'uid' | 'displayName' | 'photoURL' | 'memberCode' | 'unitId'>;
      sessionId: string;
      serviceName: string;
      eventType: RosterEventType;
      eventDate: string;
      setupTime: string;
      method: CheckInMethod;
    }): Promise<{
      ok: boolean;
      record?: AttendanceRecord;
      alreadyCheckedIn?: boolean;
      error?: string;
    }> => {
      if (!profile) return { ok: false, error: 'Sign in first to check in.' };
      if (!input.member.unitId) {
        return { ok: false, error: 'This member does not have an assigned unit yet.' };
      }

      const unitId = input.member.unitId as UnitSlug;
      const isLeader = isLeadershipRole(profile.role);

      if (!isLeader) {
        if (input.member.uid !== profile.uid || input.method !== 'event_qr') {
          return {
            ok: false,
            error: 'Members can only check themselves in by scanning an active event QR.',
          };
        }
      } else if (profile.role === 'unit_head' && profile.unitId !== unitId) {
        return {
          ok: false,
          error: 'Unit Heads can only check in members of their own unit.',
        };
      }

      const existingRecord = attendanceRecords.find(
        (r) =>
          r.userId === input.member.uid &&
          r.eventDate === input.eventDate &&
          r.eventType === input.eventType &&
          r.serviceName.trim().toLowerCase() === input.serviceName.trim().toLowerCase(),
      );
      if (existingRecord) {
        return { ok: true, record: existingRecord, alreadyCheckedIn: true };
      }

      const nowMs = previewConfig.nowMs ?? Date.now();
      const checkedInAtIso = new Date(nowMs).toISOString();
      const punctuality = classifyAttendancePunctuality(
        nowMs,
        input.eventDate,
        input.setupTime,
      );

      const safeUid = input.member.uid.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32);
      const recordId = `att_${safeUid}_${input.eventDate}_${input.eventType}_${Date.now().toString(36)}`.slice(
        0,
        120,
      );

      const record: AttendanceRecord = {
        id: recordId,
        sessionId: input.sessionId || '',
        userId: input.member.uid,
        memberName: input.member.displayName.slice(0, 100),
        memberPhotoURL: (input.member.photoURL || '').slice(0, 500),
        memberCode: input.member.memberCode || 'DCN-TEAM000',
        unitId,
        serviceName: input.serviceName.trim().slice(0, 120),
        eventType: input.eventType,
        eventDate: input.eventDate,
        setupTime: input.setupTime.trim().slice(0, 40) || '15:00',
        checkedInAtIso,
        method: input.method,
        punctuality,
        recordedBy: profile.uid,
        recordedByName: profile.displayName.slice(0, 100),
        createdAt: checkedInAtIso,
      };

      const nextAttendance = [record, ...attendanceRecords];
      setAttendanceRecords(nextAttendance);

      if (isDeviceOffline()) {
        enqueueOfflineAction({
          type: 'attendance_checkin',
          entityKey: `${record.userId}_${record.eventDate}_${record.eventType}`,
          label: `Check-in: ${record.memberName} (${record.serviceName})`,
          payload: record as unknown as Record<string, unknown>,
        });
        return { ok: true, record };
      }

      if (isLocalPreview) {
        const stored = readPreviewBatchAStore();
        writePreviewBatchAStore({
          attendanceRecords: mergeById(stored.attendanceRecords ?? [], [record]),
        });
        await syncOperationalKpisForUnit(unitId, nextAttendance, postServiceReports);
        return { ok: true, record };
      }

      try {
        await setDoc(doc(db, 'attendanceRecords', recordId), {
          id: record.id,
          sessionId: record.sessionId,
          userId: record.userId,
          memberName: record.memberName,
          memberPhotoURL: record.memberPhotoURL,
          memberCode: record.memberCode,
          unitId: record.unitId,
          serviceName: record.serviceName,
          eventType: record.eventType,
          eventDate: record.eventDate,
          setupTime: record.setupTime,
          checkedInAtIso: record.checkedInAtIso,
          method: record.method,
          punctuality: record.punctuality,
          recordedBy: record.recordedBy,
          recordedByName: record.recordedByName,
          createdAt: serverTimestamp(),
        });
        await syncOperationalKpisForUnit(unitId, nextAttendance, postServiceReports);
        return { ok: true, record };
      } catch (error) {
        setAttendanceRecords(attendanceRecords);
        return {
          ok: false,
          error:
            error instanceof Error
              ? error.message
              : 'Could not record attendance check-in.',
        };
      }
    },
    [
      attendanceRecords,
      enqueueOfflineAction,
      isDeviceOffline,
      isLocalPreview,
      postServiceReports,
      previewConfig.nowMs,
      profile,
      syncOperationalKpisForUnit,
    ],
  );

  const nudgeMissingMember = useCallback(
    async (input: {
      member: Pick<UserProfile, 'uid' | 'displayName' | 'unitId'>;
      serviceName: string;
      setupTime: string;
    }): Promise<boolean> => {
      if (!profile || !isLeadershipRole(profile.role)) return false;
      const targetUnit = (input.member.unitId || profile.unitId || 'console') as UnitSlug;
      await emitNotification({
        category: 'duty_reminder',
        title: `Check-in nudge · ${input.serviceName}`,
        body: `${profile.displayName} is checking arrivals for ${input.serviceName} (setup ${input.setupTime}). Please check in when you arrive.`,
        audience: 'user',
        targetUserId: input.member.uid,
        targetUnitId: targetUnit,
        linkTab: 'dashboard',
      });
      setActionFeedback({
        type: 'success',
        message: `Nudge sent to ${input.member.displayName}.`,
      });
      return true;
    },
    [emitNotification, profile],
  );

  const saveMemberAvailability = useCallback(
    async (input: {
      date: string;
      serviceName: string;
      eventType: RosterEventType;
      dayOfWeek: number;
      status: AvailabilityStatus;
      reason: string;
      repeatWeekly: boolean;
    }): Promise<boolean> => {
      if (!profile || !profile.unitId) {
        setActionFeedback({
          type: 'error',
          message: 'Complete unit selection before marking availability.',
        });
        return false;
      }

      const nowIso = new Date().toISOString();
      const drafts = expandWeeklyAvailabilityDrafts({
        userId: profile.uid,
        memberName: profile.displayName,
        unitId: profile.unitId as UnitSlug,
        date: input.date,
        serviceName: input.serviceName,
        eventType: input.eventType,
        status: input.status,
        reason: input.reason,
        repeatWeekly: input.repeatWeekly,
        dayOfWeek: input.dayOfWeek,
        weeksCount: 4,
      });

      const stamped: MemberAvailabilityRecord[] = drafts.map((d) => ({
        ...d,
        createdAt: nowIso,
        updatedAt: nowIso,
      }));

      setMemberAvailability((prev) => mergeById(prev, stamped));

      if (isDeviceOffline()) {
        enqueueOfflineAction({
          type: 'availability_save',
          entityKey: `${profile.uid}_${input.date}_${input.eventType}`,
          label: `Availability: ${input.status} (${input.serviceName})`,
          payload: { drafts: stamped },
        });
        return true;
      }

      if (isLocalPreview) {
        const stored = readPreviewBatchAStore();
        writePreviewBatchAStore({
          memberAvailability: mergeById(stored.memberAvailability ?? [], stamped),
        });
        setActionFeedback({
          type: 'success',
          message: input.repeatWeekly
            ? `Saved as ${input.status} for the next 4 weeks.`
            : `Availability saved for ${input.serviceName} (${input.date}).`,
        });
        return true;
      }

      try {
        const batch = writeBatch(db);
        for (const item of drafts) {
          const ref = doc(db, 'memberAvailability', item.id);
          const existing = memberAvailability.find((m) => m.id === item.id);
          if (existing) {
            batch.update(ref, {
              status: item.status,
              reason: item.reason,
              repeatWeekly: item.repeatWeekly,
              serviceName: item.serviceName,
              memberName: item.memberName,
              dayOfWeek: item.dayOfWeek,
              updatedAt: serverTimestamp(),
            });
          } else {
            batch.set(ref, {
              id: item.id,
              userId: item.userId,
              memberName: item.memberName,
              unitId: item.unitId,
              date: item.date,
              serviceName: item.serviceName,
              eventType: item.eventType,
              status: item.status,
              reason: item.reason,
              repeatWeekly: item.repeatWeekly,
              dayOfWeek: item.dayOfWeek,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        }
        await batch.commit();
        setActionFeedback({
          type: 'success',
          message: input.repeatWeekly
            ? `Saved as ${input.status} for the next 4 weeks.`
            : `Availability saved for ${input.serviceName} (${input.date}).`,
        });
        return true;
      } catch (error) {
        setActionFeedback({
          type: 'error',
          message:
            error instanceof Error
              ? error.message
              : 'Could not save your availability.',
        });
        return false;
      }
    },
    [enqueueOfflineAction, isDeviceOffline, isLocalPreview, memberAvailability, profile],
  );

  const submitPostServiceReport = useCallback(
    async (input: {
      id?: string;
      unitId: UnitSlug;
      serviceName: string;
      eventType: 'service' | 'rehearsal';
      eventDate: string;
      assignedReporterUserId?: string;
      assignedReporterName?: string;
      overallRating: number;
      whatWentWell: string;
      issues: PostServiceIssue[];
      equipmentFaults: string;
      attendanceCount: number;
      expectedCount: number;
      rosterSummary: string;
      followUpActions: string;
    }): Promise<PostServiceReport | null> => {
      if (!profile) return null;
      const isLeader = isLeadershipRole(profile.role);
      const isAssignedReporter =
        profile.role === 'member' &&
        profile.unitId === input.unitId &&
        (input.assignedReporterUserId === profile.uid ||
          postServiceReports.some(
            (r) => r.unitId === input.unitId && r.assignedReporterUserId === profile.uid,
          ));

      if (!isLeader && !isAssignedReporter) {
        setActionFeedback({
          type: 'error',
          message: 'Only Unit Heads, HODs, Admins, or an assigned reporter can submit reports.',
        });
        return null;
      }
      if (profile.role === 'unit_head' && profile.unitId !== input.unitId) {
        setActionFeedback({
          type: 'error',
          message: 'Unit Heads can only submit reports for their own unit.',
        });
        return null;
      }

      const nowIso = new Date().toISOString();
      const reportId =
        input.id ||
        `report-${input.unitId}-${input.eventDate}-${Date.now().toString(36)}`.slice(0, 120);

      const sanitizedIssues: PostServiceIssue[] = input.issues.slice(0, 20).map((iss, idx) => ({
        id: iss.id && /^[a-zA-Z0-9_-]+$/.test(iss.id) ? iss.id : `iss-${Date.now().toString(36)}-${idx}`,
        type: iss.type,
        severity: iss.severity,
        resolved: Boolean(iss.resolved),
        notes: iss.notes.trim().slice(0, 500),
        ...(iss.photoDataUrl ? { photoDataUrl: iss.photoDataUrl } : {}),
        ...(iss.carriedOverFromReportId
          ? { carriedOverFromReportId: iss.carriedOverFromReportId }
          : {}),
        ...(iss.carriedOverFromDate ? { carriedOverFromDate: iss.carriedOverFromDate } : {}),
      }));

      const report: PostServiceReport = {
        id: reportId,
        unitId: input.unitId,
        serviceName: input.serviceName.trim().slice(0, 120),
        eventType: input.eventType,
        eventDate: input.eventDate,
        reporterUserId: profile.uid,
        reporterName: profile.displayName.slice(0, 100),
        assignedReporterUserId: (input.assignedReporterUserId ?? '').slice(0, 128),
        assignedReporterName: (input.assignedReporterName ?? '').slice(0, 100),
        overallRating: Math.max(1, Math.min(5, Math.round(input.overallRating))),
        whatWentWell: input.whatWentWell.trim().slice(0, 1500),
        issues: sanitizedIssues,
        equipmentFaults: input.equipmentFaults.trim().slice(0, 1000),
        attendanceCount: Math.max(0, Math.min(500, Math.round(input.attendanceCount))),
        expectedCount: Math.max(0, Math.min(500, Math.round(input.expectedCount))),
        rosterSummary: input.rosterSummary.trim().slice(0, 600),
        followUpActions: input.followUpActions.trim().slice(0, 1200),
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      // Mark any carried-over issues that were resolved in this report as resolved on prior reports too
      const resolvedCarryKeys = new Set(
        sanitizedIssues
          .filter((i) => i.resolved && i.carriedOverFromReportId)
          .map((i) => `${i.type}::${i.notes.trim().toLowerCase()}`),
      );

      const updatedExisting = postServiceReports.map((existing) => {
        if (existing.unitId !== input.unitId || resolvedCarryKeys.size === 0) return existing;
        let touched = false;
        const nextIssues = existing.issues.map((iss) => {
          const key = `${iss.type}::${iss.notes.trim().toLowerCase()}`;
          if (!iss.resolved && resolvedCarryKeys.has(key)) {
            touched = true;
            return { ...iss, resolved: true };
          }
          return iss;
        });
        return touched ? { ...existing, issues: nextIssues, updatedAt: nowIso } : existing;
      });

      const nextReports = [report, ...updatedExisting.filter((r) => r.id !== report.id)].sort((a, b) =>
        b.eventDate.localeCompare(a.eventDate),
      );
      setPostServiceReports(nextReports);

      if (isDeviceOffline()) {
        enqueueOfflineAction({
          type: 'report_draft_submit',
          entityKey: report.id,
          label: `Report draft: ${report.serviceName} (${report.eventDate})`,
          payload: report as unknown as Record<string, unknown>,
        });
        return report;
      }

      if (isLocalPreview) {
        const stored = readPreviewBatchAStore();
        writePreviewBatchAStore({
          postServiceReports: mergeById(stored.postServiceReports ?? [], nextReports),
        });
        // Auto-convert unresolved post-service report issues into Action Items
        const autoItems = buildActionItemsFromPostServiceReport(report, actionItems, new Date());
        if (autoItems.length > 0) {
          setActionItems((prev) => mergeById(prev, autoItems));
          const storedB = readPreviewBatchBStore();
          writePreviewBatchBStore({
            actionItems: mergeById(storedB.actionItems ?? [], autoItems),
          });
        }
        await syncOperationalKpisForUnit(input.unitId, attendanceRecords, nextReports);
        setActionFeedback({
          type: 'success',
          message:
            autoItems.length > 0
              ? `Post-service report submitted. ${autoItems.length} unresolved issue${autoItems.length === 1 ? '' : 's'} added to Weekly Review.`
              : `Post-service report submitted for ${report.serviceName}. Unit KPIs updated.`,
        });
        return report;
      }

      try {
        const payload = {
          id: report.id,
          unitId: report.unitId,
          serviceName: report.serviceName,
          eventType: report.eventType,
          eventDate: report.eventDate,
          reporterUserId: report.reporterUserId,
          reporterName: report.reporterName,
          assignedReporterUserId: report.assignedReporterUserId ?? '',
          assignedReporterName: report.assignedReporterName ?? '',
          overallRating: report.overallRating,
          whatWentWell: report.whatWentWell,
          issues: report.issues,
          equipmentFaults: report.equipmentFaults,
          attendanceCount: report.attendanceCount,
          expectedCount: report.expectedCount,
          rosterSummary: report.rosterSummary,
          followUpActions: report.followUpActions,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        await setDoc(doc(db, 'postServiceReports', report.id), payload);
        // Auto-convert unresolved report issues into Action Items in Firestore
        const autoItems = buildActionItemsFromPostServiceReport(report, actionItems, new Date());
        if (autoItems.length > 0) {
          const batch = writeBatch(db);
          for (const item of autoItems) {
            batch.set(doc(db, 'actionItems', item.id), {
              ...item,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
          await batch.commit();
          setActionItems((prev) => mergeById(prev, autoItems));
        }
        await syncOperationalKpisForUnit(input.unitId, attendanceRecords, nextReports);
        setActionFeedback({
          type: 'success',
          message:
            autoItems.length > 0
              ? `Post-service report submitted. ${autoItems.length} unresolved issue${autoItems.length === 1 ? '' : 's'} added to Weekly Review.`
              : `Post-service report submitted for ${report.serviceName}. Unit KPIs updated.`,
        });
        return report;
      } catch (error) {
        setPostServiceReports(postServiceReports);
        setActionFeedback({
          type: 'error',
          message:
            error instanceof Error
              ? error.message
              : 'Could not submit post-service report.',
        });
        return null;
      }
    },
    [
      attendanceRecords,
      enqueueOfflineAction,
      isDeviceOffline,
      isLocalPreview,
      postServiceReports,
      profile,
      syncOperationalKpisForUnit,
    ],
  );

  // -------------------------------------------------------------------------
  // Feature Batch B: Training Tracker, Shout-Outs & Automatic Offline Sync
  // -------------------------------------------------------------------------

  const updateMemberCompetencyLevel = useCallback(
    async (input: {
      member: Pick<UserProfile, 'uid' | 'displayName' | 'photoURL' | 'unitId'>;
      competencyId: string;
      level: TrainingLevel;
      note: string;
      assessedDate: string;
    }): Promise<boolean> => {
      if (!profile) return false;
      const competency = trainingCompetencies.find((c) => c.id === input.competencyId);
      const unitId = (competency?.unitId || input.member.unitId) as UnitSlug;
      if (!unitId) return false;

      if (!canEditMemberTraining(profile, unitId, input.member.uid, memberTrainingProgress)) {
        setActionFeedback({
          type: 'error',
          message: 'Only Unit Heads, designated unit trainers, HOD, or Admins can update training levels.',
        });
        return false;
      }

      const progressId = buildTrainingProgressId(input.member.uid, input.competencyId);
      const existing = memberTrainingProgress.find((p) => p.id === progressId);
      const previousLevel: TrainingLevel = existing?.level ?? 'learning';
      const nowIso = new Date().toISOString();
      const safeDate =
        /^\d{4}-\d{2}-\d{2}$/.test(input.assessedDate)
          ? input.assessedDate
          : nowIso.slice(0, 10);

      const updatedRecord: MemberTrainingProgress = {
        id: progressId,
        userId: input.member.uid,
        memberName: input.member.displayName.slice(0, 100),
        unitId,
        competencyId: input.competencyId,
        level: input.level,
        note: input.note.trim().slice(0, 400),
        assessedDate: safeDate,
        updatedBy: profile.uid,
        updatedByName: profile.displayName.slice(0, 100),
        signOffRequested: false,
        signOffRequestedAt: '',
        signOffRequestNote: '',
        createdAt: existing?.createdAt ?? nowIso,
        updatedAt: nowIso,
      };

      const nextProgress = mergeById(memberTrainingProgress, [updatedRecord]);
      setMemberTrainingProgress(nextProgress);

      // Feed milestone directly into unit Training Readiness KPI
      const matrix = buildTeamTrainingMatrix(
        unitId,
        directory,
        trainingCompetencies,
        nextProgress,
      );
      const { updatedKpis, changedKpiId } = applyTrainingReadinessToUnitKpis(
        unitKpis,
        unitId,
        matrix.unitReadinessPercent,
        nowIso,
      );
      if (changedKpiId) {
        setUnitKpis(updatedKpis);
      }

      // Trigger leader shout-out suggestion on promotion to Independent or Can Train
      const suggestion = competency
        ? buildShoutOutSuggestionForMilestone({
            member: input.member,
            unitId,
            competency,
            previousLevel,
            nextLevel: input.level,
            nowIso,
          })
        : null;
      if (suggestion) {
        setShoutOutSuggestions((prev) => {
          const next = [suggestion, ...prev.filter((s) => s.id !== suggestion.id)].slice(0, 8);
          if (isLocalPreview) {
            writePreviewBatchBStore({ shoutOutSuggestions: next });
          }
          return next;
        });
      }

      if (isLocalPreview) {
        const stored = readPreviewBatchBStore();
        writePreviewBatchBStore({
          memberTrainingProgress: mergeById(stored.memberTrainingProgress ?? [], [updatedRecord]),
        });
        void emitNotification({
          category: 'kpi_updated',
          title: `Training milestone: ${competency?.title ?? 'Competency'}`,
          body: `${profile.displayName} updated your level to ${input.level.replace('_', ' ')}${input.note.trim() ? ` — "${input.note.trim()}"` : ''}.`,
          audience: 'user',
          targetUserId: input.member.uid,
          targetUnitId: unitId,
          linkTab: 'account',
          relatedId: progressId,
        });
        setActionFeedback({
          type: 'success',
          message: `Updated ${input.member.displayName}'s training level.${changedKpiId ? ' Unit training KPI updated.' : ''}`,
        });
        return true;
      }

      try {
        const ref = doc(db, 'memberTrainingProgress', progressId);
        if (existing) {
          await updateDoc(ref, {
            level: updatedRecord.level,
            note: updatedRecord.note,
            assessedDate: updatedRecord.assessedDate,
            updatedBy: updatedRecord.updatedBy,
            updatedByName: updatedRecord.updatedByName,
            memberName: updatedRecord.memberName,
            signOffRequested: false,
            signOffRequestedAt: '',
            signOffRequestNote: '',
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(ref, {
            id: updatedRecord.id,
            userId: updatedRecord.userId,
            memberName: updatedRecord.memberName,
            unitId: updatedRecord.unitId,
            competencyId: updatedRecord.competencyId,
            level: updatedRecord.level,
            note: updatedRecord.note,
            assessedDate: updatedRecord.assessedDate,
            updatedBy: updatedRecord.updatedBy,
            updatedByName: updatedRecord.updatedByName,
            signOffRequested: false,
            signOffRequestedAt: '',
            signOffRequestNote: '',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }

        // Sync designated trainer authorization doc when leaders grant/revoke can_train
        if (isLeadershipRole(profile.role)) {
          const trainerId = `${unitId}_${input.member.uid}`;
          const stillHasCanTrain = nextProgress.some(
            (p) =>
              p.userId === input.member.uid &&
              p.unitId === unitId &&
              p.level === 'can_train',
          );
          try {
            if (stillHasCanTrain) {
              await setDoc(doc(db, 'unitTrainers', trainerId), {
                id: trainerId,
                unitId,
                userId: input.member.uid,
                grantedBy: profile.uid,
                updatedAt: serverTimestamp(),
              });
            } else if (previousLevel === 'can_train') {
              await deleteDoc(doc(db, 'unitTrainers', trainerId));
            }
          } catch {
            // Non-fatal trainer lookup sync
          }
        }

        if (changedKpiId) {
          const changed = updatedKpis.find((k) => k.id === changedKpiId);
          if (changed) {
            try {
              await updateDoc(doc(db, 'kpis', changed.id), {
                currentValue: changed.currentValue,
                updatedAt: serverTimestamp(),
              });
            } catch {
              // Non-fatal KPI update
            }
          }
        }

        setActionFeedback({
          type: 'success',
          message: `Updated ${input.member.displayName}'s training level.${changedKpiId ? ' Unit training KPI updated.' : ''}`,
        });
        return true;
      } catch (error) {
        setMemberTrainingProgress(memberTrainingProgress);
        setActionFeedback({
          type: 'error',
          message:
            error instanceof Error
              ? error.message
              : 'Could not update training level.',
        });
        return false;
      }
    },
    [
      directory,
      emitNotification,
      isLocalPreview,
      memberTrainingProgress,
      profile,
      trainingCompetencies,
      unitKpis,
    ],
  );

  const requestCompetencySignOff = useCallback(
    async (input: { competencyId: string; note?: string }): Promise<boolean> => {
      if (!profile || !profile.unitId) return false;
      const competency = trainingCompetencies.find((c) => c.id === input.competencyId);
      const unitId = (competency?.unitId || profile.unitId) as UnitSlug;
      if (profile.unitId !== unitId && !isLeadershipRole(profile.role)) return false;

      const progressId = buildTrainingProgressId(profile.uid, input.competencyId);
      const existing = memberTrainingProgress.find((p) => p.id === progressId);
      const nowIso = new Date().toISOString();
      const requestNote = (input.note ?? '').trim().slice(0, 240);

      const nextRecord: MemberTrainingProgress = existing
        ? {
            ...existing,
            signOffRequested: true,
            signOffRequestedAt: nowIso,
            signOffRequestNote: requestNote,
            updatedAt: nowIso,
          }
        : {
            id: progressId,
            userId: profile.uid,
            memberName: profile.displayName.slice(0, 100),
            unitId,
            competencyId: input.competencyId,
            level: 'learning',
            note: '',
            assessedDate: nowIso.slice(0, 10),
            updatedBy: profile.uid,
            updatedByName: profile.displayName.slice(0, 100),
            signOffRequested: true,
            signOffRequestedAt: nowIso,
            signOffRequestNote: requestNote,
            createdAt: nowIso,
            updatedAt: nowIso,
          };

      setMemberTrainingProgress((prev) => mergeById(prev, [nextRecord]));

      if (isLocalPreview) {
        const stored = readPreviewBatchBStore();
        writePreviewBatchBStore({
          memberTrainingProgress: mergeById(stored.memberTrainingProgress ?? [], [nextRecord]),
        });
        setActionFeedback({
          type: 'success',
          message: `Sign-off requested for "${competency?.title ?? 'competency'}". Your Unit Head has been notified.`,
        });
        return true;
      }

      try {
        const ref = doc(db, 'memberTrainingProgress', progressId);
        if (existing) {
          await updateDoc(ref, {
            signOffRequested: true,
            signOffRequestedAt: nowIso,
            signOffRequestNote: requestNote,
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(ref, {
            id: nextRecord.id,
            userId: nextRecord.userId,
            memberName: nextRecord.memberName,
            unitId: nextRecord.unitId,
            competencyId: nextRecord.competencyId,
            level: 'learning',
            note: '',
            assessedDate: nextRecord.assessedDate,
            updatedBy: profile.uid,
            updatedByName: profile.displayName.slice(0, 100),
            signOffRequested: true,
            signOffRequestedAt: nowIso,
            signOffRequestNote: requestNote,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        void emitNotification({
          category: 'duty_assigned',
          title: `Sign-off requested · ${competency?.title ?? 'Training skill'}`,
          body: `${profile.displayName} requested a competency sign-off${requestNote ? `: "${requestNote}"` : '.'}`,
          audience: 'leadership',
          targetUnitId: unitId,
          linkTab: 'dashboard',
          relatedId: progressId,
        });
        setActionFeedback({
          type: 'success',
          message: `Sign-off requested for "${competency?.title ?? 'competency'}". Your Unit Head has been notified.`,
        });
        return true;
      } catch (error) {
        setMemberTrainingProgress(memberTrainingProgress);
        setActionFeedback({
          type: 'error',
          message:
            error instanceof Error
              ? error.message
              : 'Could not request competency sign-off.',
        });
        return false;
      }
    },
    [emitNotification, isLocalPreview, memberTrainingProgress, profile, trainingCompetencies],
  );

  const dismissShoutOutSuggestion = useCallback(
    (suggestionId: string) => {
      setShoutOutSuggestions((prev) => {
        const next = prev.filter((s) => s.id !== suggestionId);
        if (isLocalPreview) {
          writePreviewBatchBStore({ shoutOutSuggestions: next });
        }
        return next;
      });
    },
    [isLocalPreview],
  );

  const dismissCelebratingShoutOut = useCallback(() => {
    setCelebratingShoutOut(null);
  }, []);

  const sendShoutOut = useCallback(
    async (input: {
      recipient: Pick<UserProfile, 'uid' | 'displayName' | 'photoURL' | 'unitId'>;
      scope: ShoutOutScope;
      message: string;
      tag: ShoutOutTag;
      featured?: boolean;
      fromSuggestionId?: string;
    }): Promise<ShoutOutRecord | null> => {
      if (!profile) return null;
      const trimmedMessage = input.message.trim().slice(0, 400);
      if (trimmedMessage.length < 2) {
        setActionFeedback({
          type: 'error',
          message: 'Write a short shout-out message first.',
        });
        return null;
      }
      const recipientUnit = (input.recipient.unitId || profile.unitId || 'console') as UnitSlug;
      const effectiveScope: ShoutOutScope =
        profile.role !== 'admin' &&
        profile.role !== 'hod' &&
        profile.unitId &&
        recipientUnit !== profile.unitId
          ? 'department'
          : input.scope;
      const canSetFeatured =
        Boolean(input.featured) &&
        canFeatureShoutOut(profile, { unitId: recipientUnit, scope: effectiveScope });
      const nowIso = new Date().toISOString();
      const shoutId = `shout_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;

      const created: ShoutOutRecord = {
        id: shoutId,
        senderUserId: profile.uid,
        senderName: profile.displayName.slice(0, 100),
        recipientUserId: input.recipient.uid,
        recipientName: input.recipient.displayName.slice(0, 100),
        recipientPhotoURL: (input.recipient.photoURL || '').slice(0, 500),
        recipientUnitId: recipientUnit,
        scope: effectiveScope,
        unitId: recipientUnit,
        message: trimmedMessage,
        tag: input.tag,
        featured: canSetFeatured,
        featuredBy: canSetFeatured ? profile.uid : '',
        likedByUserIds: [],
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      setShoutOuts((prev) => [created, ...prev]);
      setCelebratingShoutOut(created);
      window.setTimeout(() => {
        setCelebratingShoutOut((curr) => (curr?.id === created.id ? null : curr));
      }, 4200);

      if (input.fromSuggestionId) {
        dismissShoutOutSuggestion(input.fromSuggestionId);
      }

      if (isLocalPreview) {
        const stored = readPreviewBatchBStore();
        writePreviewBatchBStore({
          shoutOuts: mergeById(stored.shoutOuts ?? [], [created]),
        });
        void emitNotification({
          category: 'announcement',
          title: `Shout-out from ${profile.displayName}!`,
          body: `${created.tag ? `${created.tag} · ` : ''}${created.message}`,
          audience: 'user',
          targetUserId: created.recipientUserId,
          targetUnitId: created.unitId,
          linkTab: 'account',
          relatedId: created.id,
        });
        setActionFeedback({
          type: 'success',
          message: `Shout-out sent to ${created.recipientName}!`,
        });
        return created;
      }

      try {
        await setDoc(doc(db, 'shoutOuts', created.id), {
          id: created.id,
          senderUserId: created.senderUserId,
          senderName: created.senderName,
          recipientUserId: created.recipientUserId,
          recipientName: created.recipientName,
          recipientPhotoURL: created.recipientPhotoURL,
          recipientUnitId: created.recipientUnitId,
          scope: created.scope,
          unitId: created.unitId,
          message: created.message,
          tag: created.tag,
          featured: created.featured,
          featuredBy: created.featuredBy ?? '',
          likedByUserIds: [],
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        void emitNotification({
          category: 'announcement',
          title: `Shout-out from ${profile.displayName}!`,
          body: `${created.tag ? `${created.tag} · ` : ''}${created.message}`,
          audience: 'user',
          targetUserId: created.recipientUserId,
          targetUnitId: created.unitId,
          linkTab: 'account',
          relatedId: created.id,
        });
        setActionFeedback({
          type: 'success',
          message: `Shout-out sent to ${created.recipientName}!`,
        });
        return created;
      } catch (error) {
        setShoutOuts((prev) => prev.filter((s) => s.id !== created.id));
        setActionFeedback({
          type: 'error',
          message:
            error instanceof Error ? error.message : 'Could not send shout-out.',
        });
        return null;
      }
    },
    [dismissShoutOutSuggestion, emitNotification, isLocalPreview, profile],
  );

  const toggleShoutOutLike = useCallback(
    async (shoutOutId: string): Promise<void> => {
      if (!profile) return;
      const target = shoutOuts.find((s) => s.id === shoutOutId);
      if (!target) return;
      const updated = toggleShoutOutThumbsUp(target, profile.uid);
      setShoutOuts((prev) => prev.map((s) => (s.id === shoutOutId ? updated : s)));

      if (isLocalPreview) {
        const stored = readPreviewBatchBStore();
        writePreviewBatchBStore({
          shoutOuts: mergeById(stored.shoutOuts ?? [], [updated]),
        });
        return;
      }

      try {
        await updateDoc(doc(db, 'shoutOuts', shoutOutId), {
          likedByUserIds: updated.likedByUserIds,
          updatedAt: serverTimestamp(),
        });
      } catch {
        setShoutOuts((prev) => prev.map((s) => (s.id === shoutOutId ? target : s)));
      }
    },
    [isLocalPreview, profile, shoutOuts],
  );

  const toggleShoutOutFeatured = useCallback(
    async (shoutOutId: string): Promise<void> => {
      if (!profile) return;
      const target = shoutOuts.find((s) => s.id === shoutOutId);
      if (!target || !canFeatureShoutOut(profile, target)) {
        setActionFeedback({
          type: 'error',
          message: 'Only Unit Heads (own unit), HOD, or Admins can feature shout-outs.',
        });
        return;
      }
      const nextFeatured = !target.featured;
      const updated: ShoutOutRecord = {
        ...target,
        featured: nextFeatured,
        featuredBy: nextFeatured ? profile.uid : '',
        updatedAt: new Date().toISOString(),
      };
      setShoutOuts((prev) => prev.map((s) => (s.id === shoutOutId ? updated : s)));

      if (isLocalPreview) {
        const stored = readPreviewBatchBStore();
        writePreviewBatchBStore({
          shoutOuts: mergeById(stored.shoutOuts ?? [], [updated]),
        });
        setActionFeedback({
          type: 'success',
          message: nextFeatured
            ? `Featured ${target.recipientName}'s shout-out.`
            : 'Removed shout-out from featured.',
        });
        return;
      }

      try {
        await updateDoc(doc(db, 'shoutOuts', shoutOutId), {
          featured: nextFeatured,
          featuredBy: nextFeatured ? profile.uid : '',
          updatedAt: serverTimestamp(),
        });
      } catch {
        setShoutOuts((prev) => prev.map((s) => (s.id === shoutOutId ? target : s)));
      }
    },
    [isLocalPreview, profile, shoutOuts],
  );

  const deleteShoutOut = useCallback(
    async (shoutOutId: string): Promise<void> => {
      if (!profile) return;
      const target = shoutOuts.find((s) => s.id === shoutOutId);
      if (!target || !canDeleteShoutOut(profile, target)) {
        setActionFeedback({
          type: 'error',
          message: 'Only Admin, HOD, or the unit head can remove this shout-out.',
        });
        return;
      }
      setShoutOuts((prev) => prev.filter((s) => s.id !== shoutOutId));

      if (isLocalPreview) {
        const stored = readPreviewBatchBStore();
        writePreviewBatchBStore({
          shoutOuts: (stored.shoutOuts ?? []).filter((s) => s.id !== shoutOutId),
          deletedShoutOutIds: Array.from(
            new Set([...(stored.deletedShoutOutIds ?? []), shoutOutId]),
          ),
        });
        setActionFeedback({
          type: 'success',
          message: 'Shout-out removed.',
        });
        return;
      }

      try {
        await deleteDoc(doc(db, 'shoutOuts', shoutOutId));
        setActionFeedback({
          type: 'success',
          message: 'Shout-out removed.',
        });
      } catch {
        setShoutOuts((prev) => [target, ...prev]);
      }
    },
    [isLocalPreview, profile, shoutOuts],
  );

  const dismissOfflineConflict = useCallback((conflictId: string) => {
    setOfflineConflicts((prev) => prev.filter((c) => c.id !== conflictId));
  }, []);

  const syncOfflineQueueNow = useCallback(async () => {
    if (!profile || isDeviceOffline()) return;
    const queued = readOfflineQueue(profile.uid);
    if (queued.length === 0) {
      setOfflineQueue([]);
      return;
    }

    setIsSyncingOfflineQueue(true);
    let syncedCount = 0;
    const remaining: OfflineQueuedAction[] = [];
    const discoveredConflicts: OfflineConflictWarning[] = [];

    try {
      for (const action of queued) {
        try {
          if (action.type === 'checklist_toggle') {
            const taskId = String(action.payload.taskId ?? '');
            const done = Boolean(action.payload.done);
            if (isLocalPreview) {
              const target = tasks.find((t) => t.id === taskId);
              if (target) {
                const stored = readPreviewBatchBStore();
                writePreviewBatchBStore({
                  tasks: mergeById(stored.tasks ?? [], [{ ...target, done }]),
                });
              }
            } else if (taskId && !taskId.startsWith('sync-step-')) {
              await updateDoc(doc(db, 'tasks', taskId), {
                done,
                updatedAt: serverTimestamp(),
              });
            }
            syncedCount += 1;
          } else if (action.type === 'attendance_checkin') {
            const record = action.payload as unknown as AttendanceRecord;
            if (isLocalPreview) {
              const stored = readPreviewBatchAStore();
              writePreviewBatchAStore({
                attendanceRecords: mergeById(stored.attendanceRecords ?? [], [record]),
              });
            } else {
              await setDoc(doc(db, 'attendanceRecords', record.id), {
                ...record,
                createdAt: serverTimestamp(),
              });
            }
            syncedCount += 1;
          } else if (action.type === 'availability_save') {
            const drafts = (action.payload.drafts ?? []) as MemberAvailabilityRecord[];
            if (isLocalPreview) {
              const stored = readPreviewBatchAStore();
              writePreviewBatchAStore({
                memberAvailability: mergeById(stored.memberAvailability ?? [], drafts),
              });
            } else if (drafts.length > 0) {
              const batch = writeBatch(db);
              for (const item of drafts) {
                batch.set(
                  doc(db, 'memberAvailability', item.id),
                  {
                    ...item,
                    createdAt: serverTimestamp(),
                    updatedAt: serverTimestamp(),
                  },
                  { merge: true },
                );
              }
              await batch.commit();
            }
            syncedCount += 1;
          } else if (action.type === 'report_draft_submit') {
            const report = action.payload as unknown as PostServiceReport;
            if (isLocalPreview) {
              const stored = readPreviewBatchAStore();
              writePreviewBatchAStore({
                postServiceReports: mergeById(stored.postServiceReports ?? [], [report]),
              });
            } else {
              await setDoc(doc(db, 'postServiceReports', report.id), {
                ...report,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
            }
            syncedCount += 1;
          } else if (action.type === 'roster_update') {
            const entry = action.payload as unknown as RosterEntry;
            let remoteEntry: RosterEntry | null = null;
            if (isLocalPreview) {
              const storedB = readPreviewBatchBStore();
              remoteEntry =
                (storedB.rosterEntries ?? []).find((r) => r.id === entry.id) ?? null;
            } else {
              const snap = await getDoc(doc(db, 'rosterEntries', entry.id));
              if (snap.exists()) {
                remoteEntry = { ...(snap.data() as RosterEntry), id: snap.id };
              }
            }
            const conflict = detectRosterConflict(action, remoteEntry);
            if (conflict) {
              discoveredConflicts.push(conflict);
              continue;
            }
            if (isLocalPreview) {
              const storedB = readPreviewBatchBStore();
              writePreviewBatchBStore({
                rosterEntries: mergeById(storedB.rosterEntries ?? [], [entry]),
              });
            } else {
              await setDoc(
                doc(db, 'rosterEntries', entry.id),
                {
                  ...entry,
                  updatedAt: serverTimestamp(),
                },
                { merge: true },
              );
            }
            syncedCount += 1;
          } else if (action.type === 'action_point_submit') {
            const payload = action.payload as {
              item: ActionItem;
              authorRecord?: ActionItemAuthorRecord;
            };
            if (payload?.item) {
              if (isLocalPreview) {
                const storedB = readPreviewBatchBStore();
                writePreviewBatchBStore({
                  actionItems: mergeById(storedB.actionItems ?? [], [payload.item]),
                  actionItemAuthors: payload.authorRecord
                    ? mergeById(storedB.actionItemAuthors ?? [], [payload.authorRecord])
                    : storedB.actionItemAuthors,
                });
              } else {
                await setDoc(doc(db, 'actionItems', payload.item.id), {
                  ...payload.item,
                  createdAt: serverTimestamp(),
                  updatedAt: serverTimestamp(),
                });
                if (payload.authorRecord) {
                  await setDoc(doc(db, 'actionItemAuthors', payload.authorRecord.id), {
                    ...payload.authorRecord,
                    createdAt: serverTimestamp(),
                  });
                }
              }
              syncedCount += 1;
            }
          } else if (action.type === 'packing_template_save') {
            const payload = action.payload as {
              template: PackingTemplate;
              libraryItems?: PackingLibraryItem[];
            };
            if (payload?.template) {
              if (!isLocalPreview) {
                await setDoc(doc(db, 'packingTemplates', payload.template.id), {
                  ...payload.template,
                  createdAt: serverTimestamp(),
                  updatedAt: serverTimestamp(),
                });
                if (Array.isArray(payload.libraryItems)) {
                  for (const lib of payload.libraryItems) {
                    await setDoc(doc(db, 'packingItemLibrary', lib.id), {
                      ...lib,
                      createdAt: serverTimestamp(),
                      updatedAt: serverTimestamp(),
                    });
                  }
                }
              }
              syncedCount += 1;
            }
          } else if (action.type === 'packing_run_update') {
            const payload = action.payload as { run: PackingRun };
            if (payload?.run) {
              if (!isLocalPreview) {
                await setDoc(
                  doc(db, 'packingRuns', payload.run.id),
                  {
                    ...payload.run,
                    createdAt: serverTimestamp(),
                    updatedAt: serverTimestamp(),
                  },
                  { merge: true },
                );
              }
              syncedCount += 1;
            }
          } else if (action.type === 'packing_personal_reminder') {
            const payload = action.payload as { reminder: PackingPersonalReminder };
            if (payload?.reminder) {
              if (!isLocalPreview) {
                await setDoc(doc(db, 'packingPersonalReminders', payload.reminder.id), {
                  ...payload.reminder,
                  updatedAt: serverTimestamp(),
                });
              }
              syncedCount += 1;
            }
          } else if (action.type === 'duty_type_save') {
            const payload = action.payload as { dutyType: DutyType };
            if (payload?.dutyType) {
              if (!isLocalPreview) {
                await setDoc(doc(db, 'dutyTypes', payload.dutyType.id), {
                  ...payload.dutyType,
                  createdAt: serverTimestamp(),
                  updatedAt: serverTimestamp(),
                });
              }
              syncedCount += 1;
            }
          } else if (action.type === 'duty_checklist_update') {
            const payload = action.payload as { run: DutyChecklistRun };
            if (payload?.run) {
              if (!isLocalPreview) {
                await setDoc(
                  doc(db, 'dutyChecklistRuns', payload.run.id),
                  { ...payload.run, createdAt: serverTimestamp(), updatedAt: serverTimestamp() },
                  { merge: true },
                );
              }
              syncedCount += 1;
            }
          } else if (action.type === 'timestamp_session_save') {
            const payload = action.payload as { session: TimestampSession };
            if (payload?.session) {
              if (!isLocalPreview) {
                await setDoc(
                  doc(db, 'timestampSessions', payload.session.id),
                  { ...payload.session, createdAt: serverTimestamp(), updatedAt: serverTimestamp() },
                  { merge: true },
                );
              }
              syncedCount += 1;
            }
          } else if (action.type === 'live_feedback_send' || action.type === 'live_feedback_status') {
            const payload = action.payload as { item: LiveFeedbackItem };
            if (payload?.item) {
              if (!isLocalPreview) {
                await setDoc(
                  doc(db, 'liveFeedbackItems', payload.item.id),
                  { ...payload.item, createdAt: serverTimestamp(), updatedAt: serverTimestamp() },
                  { merge: true },
                );
              }
              syncedCount += 1;
            }
          } else if (action.type === 'recording_pipeline_update') {
            const payload = action.payload as { pipeline: RecordingPipeline };
            if (payload?.pipeline) {
              if (!isLocalPreview) {
                await setDoc(
                  doc(db, 'recordingPipelines', payload.pipeline.id),
                  { ...payload.pipeline, createdAt: serverTimestamp(), updatedAt: serverTimestamp() },
                  { merge: true },
                );
              }
              syncedCount += 1;
            }
          }
        } catch {
          remaining.push(action);
        }
      }
    } finally {
      writeOfflineQueue(profile.uid, remaining);
      setOfflineQueue(remaining);
      if (discoveredConflicts.length > 0) {
        setOfflineConflicts((prev) => [...discoveredConflicts, ...prev]);
      }
      if (syncedCount > 0) {
        setLastSyncedOfflineCount(syncedCount);
        setActionFeedback({
          type: 'success',
          message: `Back online — synced ${syncedCount} saved ${syncedCount === 1 ? 'change' : 'changes'}.`,
        });
        window.setTimeout(() => {
          setLastSyncedOfflineCount(0);
        }, 4500);
      }
      setIsSyncingOfflineQueue(false);
    }
  }, [isDeviceOffline, isLocalPreview, profile, tasks]);

  // Listen to browser online/offline transitions and auto-sync queued offline actions
  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      void syncOfflineQueueNow();
    };
    const handleOffline = () => {
      setIsOnline(false);
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [syncOfflineQueueNow]);

  const pendingVerificationItems = useMemo(() => {
    if (!profile) return [];
    return actionItems.filter((item) =>
      canVerifyActionItem(profile.uid, item, myAuthoredActionItemIds),
    );
  }, [actionItems, myAuthoredActionItemIds, profile]);

  const submitActionItem = useCallback(
    async (
      input: ActionItemCreateInput,
    ): Promise<{ ok: boolean; item?: ActionItem; queuedOffline?: boolean; error?: string }> => {
      if (!profile) return { ok: false, error: 'Please sign in first.' };
      const cleanedText = input.text.trim().slice(0, 600);
      if (cleanedText.length < 3) {
        return { ok: false, error: 'Please describe what we should look at.' };
      }
      const targetUnit: UnitSlug =
        input.unitId || (profile.unitId as UnitSlug) || 'console';
      const now = new Date();
      const nowIso = now.toISOString();
      const itemId = `act-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      const isAnon = Boolean(input.isAnonymous);

      const linkedTarget = input.linkedTargetItemId
        ? actionItems.find((a) => a.id === input.linkedTargetItemId)
        : undefined;
      const linkedThreadId = linkedTarget
        ? linkedTarget.linkedThreadId || linkedTarget.id
        : itemId;
      const linkedItemIds = linkedTarget ? [linkedTarget.id] : [];

      const historyEntry: ActionItemHistoryEntry = {
        id: `hist-${itemId}-0`,
        atIso: nowIso,
        actorUid: isAnon ? '' : profile.uid,
        actorName: isAnon ? 'Anonymous' : profile.displayName,
        field: 'created',
        fromValue: '',
        toValue: 'new',
        note: linkedTarget ? `Linked to earlier issue "${linkedTarget.text.slice(0, 60)}"` : undefined,
      };

      const rawItem: ActionItem = {
        id: itemId,
        text: cleanedText,
        suggestedFix: (input.suggestedFix ?? '').trim().slice(0, 400),
        category: input.category,
        tags: (input.tags ?? []).map((t) => t.trim().slice(0, 36)).filter(Boolean).slice(0, 12),
        equipmentTag: (input.equipmentTag ?? '').trim().slice(0, 100),
        eventLabel: (input.eventLabel || 'Recent Service').trim().slice(0, 140),
        eventDate:
          /^\d{4}-\d{2}-\d{2}$/.test(input.eventDate)
            ? input.eventDate
            : nowIso.slice(0, 10),
        eventType: input.eventType ?? 'service',
        unitId: targetUnit,
        severity: input.severity ?? 'medium',
        status: 'new',
        ownerUid: (input.ownerUid ?? '').trim(),
        ownerName: (input.ownerName ?? '').trim().slice(0, 100),
        dueDate:
          input.dueDate && /^\d{4}-\d{2}-\d{2}$/.test(input.dueDate)
            ? input.dueDate
            : '',
        reviewWeek: getIsoWeekKey(now),
        resolutionNote: '',
        wontDoReason: '',
        isAnonymous: isAnon,
        isPublicToUnit: input.isPublicToUnit !== false,
        reporterUserId: isAnon ? '' : profile.uid,
        reporterDisplayName: isAnon ? 'Anonymous' : profile.displayName,
        meTooUserIds: [],
        linkedThreadId,
        linkedItemIds,
        reopenCount: 0,
        photoDataUrl: (input.photoDataUrl ?? '').slice(0, 118000),
        voiceNoteTranscript: (input.voiceNoteTranscript ?? '').trim().slice(0, 500),
        voiceNoteDurationSec: Math.max(0, Math.min(600, Math.round(input.voiceNoteDurationSec ?? 0))),
        sourceType: input.sourceType ?? 'quick_submit',
        sourceReportId: (input.sourceReportId ?? '').trim().slice(0, 128),
        sourceMeetingDate: (input.sourceMeetingDate ?? '').trim().slice(0, 10),
        doneAtIso: '',
        verifiedAtIso: '',
        history: [historyEntry],
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      const authorRecord: ActionItemAuthorRecord | undefined = isAnon
        ? {
            id: itemId,
            itemId,
            reporterUserId: profile.uid,
            reporterDisplayName: profile.displayName,
            unitId: targetUnit,
            createdAt: nowIso,
          }
        : undefined;

      const nextAdminAuthors =
        authorRecord && profile.role === 'admin'
          ? { ...adminActionItemAuthors, [itemId]: authorRecord }
          : adminActionItemAuthors;
      const viewItem = sanitizeActionItemForViewer(rawItem, profile.role, nextAdminAuthors);

      // Update local state immediately so submission feels instant (<20s flow)
      setActionItems((prev) => {
        const updated = prev.map((existing) => {
          if (linkedTarget && existing.id === linkedTarget.id) {
            return {
              ...existing,
              linkedThreadId,
              linkedItemIds: Array.from(new Set([...(existing.linkedItemIds ?? []), itemId])).slice(0, 50),
            };
          }
          return existing;
        });
        return [viewItem, ...updated];
      });
      if (isAnon) {
        setMyAuthoredActionItemIds((prev) => Array.from(new Set([...prev, itemId])));
        if (profile.role === 'admin' && authorRecord) {
          setAdminActionItemAuthors(nextAdminAuthors);
        }
      }

      if (isDeviceOffline()) {
        enqueueOfflineAction({
          type: 'action_point_submit',
          entityKey: itemId,
          label: `Action point: ${cleanedText.slice(0, 48)}`,
          payload: {
            item: rawItem,
            authorRecord,
          },
        });
        setActionFeedback({
          type: 'success',
          message: "Saved offline. We'll add this to this week's review as soon as you're back online.",
        });
        return { ok: true, item: viewItem, queuedOffline: true };
      }

      if (isLocalPreview) {
        const storedB = readPreviewBatchBStore();
        const storedItems = mergeById(storedB.actionItems ?? [], [rawItem]).map((it) => {
          if (linkedTarget && it.id === linkedTarget.id) {
            return {
              ...it,
              linkedThreadId,
              linkedItemIds: Array.from(new Set([...(it.linkedItemIds ?? []), itemId])).slice(0, 50),
            };
          }
          return it;
        });
        writePreviewBatchBStore({
          actionItems: storedItems,
          actionItemAuthors: authorRecord
            ? mergeById(storedB.actionItemAuthors ?? [], [authorRecord])
            : storedB.actionItemAuthors,
        });
        setActionFeedback({
          type: 'success',
          message: "Thanks, this goes to this week's review.",
        });
        return { ok: true, item: viewItem };
      }

      try {
        await setDoc(doc(db, 'actionItems', itemId), {
          ...rawItem,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        if (authorRecord) {
          await setDoc(doc(db, 'actionItemAuthors', itemId), {
            ...authorRecord,
            createdAt: serverTimestamp(),
          });
        }
        setActionFeedback({
          type: 'success',
          message: "Thanks, this goes to this week's review.",
        });
        return { ok: true, item: viewItem };
      } catch (err) {
        setActionItems((prev) => prev.filter((i) => i.id !== itemId));
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Could not save action point.',
        };
      }
    },
    [actionItems, adminActionItemAuthors, enqueueOfflineAction, isDeviceOffline, isLocalPreview, profile],
  );

  const updateActionItem = useCallback(
    async (
      itemId: string,
      patch: ActionItemUpdateInput,
    ): Promise<{ ok: boolean; item?: ActionItem; error?: string }> => {
      if (!profile) return { ok: false, error: 'Please sign in first.' };
      const existing = actionItems.find((i) => i.id === itemId);
      if (!existing) return { ok: false, error: 'Action item not found.' };
      if (!canManageActionItem({ role: profile.role, unitId: profile.unitId }, existing)) {
        return { ok: false, error: 'Only unit leaders or HOD can update this item.' };
      }

      const nextStatus = patch.status ?? existing.status;
      const nextWontDoReason =
        patch.wontDoReason !== undefined
          ? patch.wontDoReason.trim().slice(0, 400)
          : existing.wontDoReason;
      if (nextStatus === 'wont_do' && nextWontDoReason.length < 3) {
        return { ok: false, error: "Please share a short reason for marking Won't do." };
      }

      const nowIso = new Date().toISOString();
      const newHistory: ActionItemHistoryEntry[] = [...(existing.history ?? [])];
      const pushHist = (
        field: ActionItemHistoryEntry['field'],
        fromValue: string,
        toValue: string,
        note?: string,
      ) => {
        if (fromValue === toValue && !note) return;
        newHistory.push({
          id: `hist-${itemId}-${Date.now().toString(36)}-${newHistory.length}`,
          atIso: nowIso,
          actorUid: profile.uid,
          actorName: profile.displayName,
          field,
          fromValue,
          toValue,
          note: note?.trim().slice(0, 240) || undefined,
        });
      };

      if (patch.status && patch.status !== existing.status) {
        pushHist('status', existing.status, patch.status, patch.note || patch.wontDoReason || patch.resolutionNote);
      }
      if (patch.severity && patch.severity !== existing.severity) {
        pushHist('severity', existing.severity, patch.severity);
      }
      if (patch.ownerUid !== undefined && patch.ownerUid !== existing.ownerUid) {
        pushHist('owner', existing.ownerName || 'Unassigned', patch.ownerName || 'Unassigned');
      }
      if (patch.dueDate !== undefined && patch.dueDate !== existing.dueDate) {
        pushHist('dueDate', existing.dueDate || 'None', patch.dueDate || 'None');
      }
      if (
        patch.resolutionNote !== undefined &&
        patch.resolutionNote.trim() !== existing.resolutionNote.trim() &&
        (!patch.status || patch.status === existing.status)
      ) {
        pushHist('resolutionNote', existing.resolutionNote, patch.resolutionNote.trim());
      }

      const boundedHistory = newHistory.slice(-60);
      const transitionedToDone = nextStatus === 'done' && existing.status !== 'done';
      const nextItem: ActionItem = {
        ...existing,
        status: nextStatus,
        severity: patch.severity ?? existing.severity,
        ownerUid: patch.ownerUid !== undefined ? patch.ownerUid : existing.ownerUid,
        ownerName:
          patch.ownerName !== undefined
            ? patch.ownerName.trim().slice(0, 100)
            : existing.ownerName,
        dueDate:
          patch.dueDate !== undefined
            ? /^\d{4}-\d{2}-\d{2}$/.test(patch.dueDate)
              ? patch.dueDate
              : ''
            : existing.dueDate,
        reviewWeek: patch.reviewWeek ?? existing.reviewWeek,
        resolutionNote:
          patch.resolutionNote !== undefined
            ? patch.resolutionNote.trim().slice(0, 500)
            : existing.resolutionNote,
        wontDoReason: nextStatus === 'wont_do' ? nextWontDoReason : existing.wontDoReason,
        isPublicToUnit:
          patch.isPublicToUnit !== undefined ? patch.isPublicToUnit : existing.isPublicToUnit,
        equipmentTag:
          patch.equipmentTag !== undefined
            ? patch.equipmentTag.trim().slice(0, 100)
            : existing.equipmentTag,
        doneAtIso: transitionedToDone
          ? nowIso
          : nextStatus === 'new' || nextStatus === 'in_review' || nextStatus === 'planned'
            ? ''
            : existing.doneAtIso,
        verifiedAtIso:
          nextStatus === 'verified' ? existing.verifiedAtIso || nowIso : existing.verifiedAtIso,
        history: boundedHistory,
        updatedAt: nowIso,
      };

      const sanitizedForStorage: ActionItem = nextItem.isAnonymous
        ? {
            ...nextItem,
            reporterUserId: '',
            reporterDisplayName: 'Anonymous',
          }
        : nextItem;

      const viewItem = sanitizeActionItemForViewer(
        sanitizedForStorage,
        profile.role,
        adminActionItemAuthors,
      );

      setActionItems((prev) => prev.map((i) => (i.id === itemId ? viewItem : i)));

      if (isLocalPreview) {
        const storedB = readPreviewBatchBStore();
        writePreviewBatchBStore({
          actionItems: mergeById(storedB.actionItems ?? [], [sanitizedForStorage]),
        });
      } else {
        try {
          await setDoc(
            doc(db, 'actionItems', itemId),
            {
              status: sanitizedForStorage.status,
              severity: sanitizedForStorage.severity,
              ownerUid: sanitizedForStorage.ownerUid,
              ownerName: sanitizedForStorage.ownerName,
              dueDate: sanitizedForStorage.dueDate,
              reviewWeek: sanitizedForStorage.reviewWeek,
              resolutionNote: sanitizedForStorage.resolutionNote,
              wontDoReason: sanitizedForStorage.wontDoReason,
              isPublicToUnit: sanitizedForStorage.isPublicToUnit,
              equipmentTag: sanitizedForStorage.equipmentTag,
              doneAtIso: sanitizedForStorage.doneAtIso,
              verifiedAtIso: sanitizedForStorage.verifiedAtIso,
              history: sanitizedForStorage.history,
              updatedAt: serverTimestamp(),
            },
            { merge: true },
          );
        } catch (err) {
          setActionItems((prev) => prev.map((i) => (i.id === itemId ? existing : i)));
          return {
            ok: false,
            error: err instanceof Error ? err.message : 'Could not update action point.',
          };
        }
      }

      // Notify the original reporter when marked Done so they verify at next service
      if (transitionedToDone) {
        const recipientUid = !existing.isAnonymous ? existing.reporterUserId : '';
        if (recipientUid) {
          void emitNotification({
            category: 'action_verify',
            title: 'Was this issue fixed?',
            body: `"${existing.text.slice(0, 90)}" was marked Done. Please confirm at your next service.`,
            audience: 'user',
            targetUserId: recipientUid,
            targetUnitId: existing.unitId,
            linkTab: 'actions',
            relatedId: itemId,
          });
        } else {
          // Anonymous item: emit unit-level notice without revealing any author identity
          void emitNotification({
            category: 'action_verify',
            title: 'Issue marked Done — verify if you raised it',
            body: `"${existing.text.slice(0, 90)}" was marked Done. Open Action Points to verify.`,
            audience: 'unit',
            targetUnitId: existing.unitId,
            linkTab: 'actions',
            relatedId: itemId,
          });
        }
      }

      return { ok: true, item: viewItem };
    },
    [actionItems, adminActionItemAuthors, emitNotification, isLocalPreview, profile],
  );

  const respondToActionVerification = useCallback(
    async (
      itemId: string,
      fixed: boolean,
      note?: string,
    ): Promise<{ ok: boolean; item?: ActionItem; error?: string }> => {
      if (!profile) return { ok: false, error: 'Please sign in first.' };
      const existing = actionItems.find((i) => i.id === itemId);
      if (!existing) return { ok: false, error: 'Action item not found.' };
      if (!canVerifyActionItem(profile.uid, existing, myAuthoredActionItemIds)) {
        return { ok: false, error: 'Only the original reporter can verify this Done item.' };
      }

      const nowIso = new Date().toISOString();
      const actorName = existing.isAnonymous ? 'Anonymous' : profile.displayName;
      const actorUid = existing.isAnonymous ? '' : profile.uid;

      const entry: ActionItemHistoryEntry = fixed
        ? {
            id: `hist-${itemId}-ver-${Date.now().toString(36)}`,
            atIso: nowIso,
            actorUid,
            actorName,
            field: 'verified',
            fromValue: 'done',
            toValue: 'verified',
            note: note?.trim().slice(0, 200) || 'Confirmed fixed by reporter',
          }
        : {
            id: `hist-${itemId}-reop-${Date.now().toString(36)}`,
            atIso: nowIso,
            actorUid,
            actorName,
            field: 'reopened',
            fromValue: 'done',
            toValue: 'new',
            note: note?.trim().slice(0, 200) || 'Still happening — reopened with higher severity',
          };

      const nextSeverity = fixed ? existing.severity : raiseSeverity(existing.severity);
      const updatedItem: ActionItem = {
        ...existing,
        status: fixed ? 'verified' : 'new',
        severity: nextSeverity,
        reopenCount: fixed ? existing.reopenCount : (existing.reopenCount || 0) + 1,
        doneAtIso: fixed ? existing.doneAtIso : '',
        verifiedAtIso: fixed ? nowIso : '',
        history: [...(existing.history ?? []), entry].slice(-60),
        updatedAt: nowIso,
      };

      const sanitizedStorage: ActionItem = updatedItem.isAnonymous
        ? { ...updatedItem, reporterUserId: '', reporterDisplayName: 'Anonymous' }
        : updatedItem;
      const viewItem = sanitizeActionItemForViewer(
        sanitizedStorage,
        profile.role,
        adminActionItemAuthors,
      );

      setActionItems((prev) => prev.map((i) => (i.id === itemId ? viewItem : i)));

      if (isLocalPreview) {
        const storedB = readPreviewBatchBStore();
        writePreviewBatchBStore({
          actionItems: mergeById(storedB.actionItems ?? [], [sanitizedStorage]),
        });
      } else {
        try {
          await setDoc(
            doc(db, 'actionItems', itemId),
            fixed
              ? {
                  status: 'verified',
                  verifiedAtIso: nowIso,
                  history: sanitizedStorage.history,
                  updatedAt: serverTimestamp(),
                }
              : {
                  status: 'new',
                  severity: nextSeverity,
                  reopenCount: sanitizedStorage.reopenCount,
                  doneAtIso: '',
                  history: sanitizedStorage.history,
                  updatedAt: serverTimestamp(),
                },
            { merge: true },
          );
        } catch (err) {
          setActionItems((prev) => prev.map((i) => (i.id === itemId ? existing : i)));
          return {
            ok: false,
            error: err instanceof Error ? err.message : 'Could not save verification.',
          };
        }
      }

      setActionFeedback({
        type: 'success',
        message: fixed
          ? 'Marked as Verified. Thanks for confirming!'
          : `Reopened for this week's review and raised severity to ${nextSeverity.toUpperCase()}.`,
      });
      return { ok: true, item: viewItem };
    },
    [actionItems, adminActionItemAuthors, isLocalPreview, myAuthoredActionItemIds, profile],
  );

  const toggleActionItemMeToo = useCallback(
    async (itemId: string): Promise<void> => {
      if (!profile) return;
      const existing = actionItems.find((i) => i.id === itemId);
      if (!existing) return;
      const hasMine = (existing.meTooUserIds ?? []).includes(profile.uid);
      const nextMeToo = hasMine
        ? existing.meTooUserIds.filter((uid) => uid !== profile.uid)
        : [...(existing.meTooUserIds ?? []), profile.uid].slice(0, 200);
      const nowIso = new Date().toISOString();
      const updated: ActionItem = { ...existing, meTooUserIds: nextMeToo, updatedAt: nowIso };
      setActionItems((prev) => prev.map((i) => (i.id === itemId ? updated : i)));

      if (isLocalPreview) {
        const storedB = readPreviewBatchBStore();
        const storedVersion = updated.isAnonymous
          ? { ...updated, reporterUserId: '', reporterDisplayName: 'Anonymous' }
          : updated;
        writePreviewBatchBStore({
          actionItems: mergeById(storedB.actionItems ?? [], [storedVersion]),
        });
        return;
      }

      try {
        await setDoc(
          doc(db, 'actionItems', itemId),
          { meTooUserIds: nextMeToo, updatedAt: serverTimestamp() },
          { merge: true },
        );
      } catch {
        setActionItems((prev) => prev.map((i) => (i.id === itemId ? existing : i)));
      }
    },
    [actionItems, isLocalPreview, profile],
  );

  const linkActionItemsAsSameIssue = useCallback(
    async (itemId: string, targetItemId: string): Promise<boolean> => {
      if (!profile || itemId === targetItemId) return false;
      const source = actionItems.find((i) => i.id === itemId);
      const target = actionItems.find((i) => i.id === targetItemId);
      if (!source || !target) return false;
      if (!canManageActionItem({ role: profile.role, unitId: profile.unitId }, source)) {
        return false;
      }

      const threadId = target.linkedThreadId || target.id;
      const nowIso = new Date().toISOString();
      const histEntry: ActionItemHistoryEntry = {
        id: `hist-${itemId}-link-${Date.now().toString(36)}`,
        atIso: nowIso,
        actorUid: profile.uid,
        actorName: profile.displayName,
        field: 'linked',
        fromValue: source.linkedThreadId,
        toValue: threadId,
        note: `Linked as the same recurring issue as "${target.text.slice(0, 60)}"`,
      };

      const nextSource: ActionItem = {
        ...source,
        linkedThreadId: threadId,
        linkedItemIds: Array.from(new Set([...(source.linkedItemIds ?? []), target.id])).slice(0, 50),
        history: [...(source.history ?? []), histEntry].slice(-60),
        updatedAt: nowIso,
      };
      const nextTarget: ActionItem = {
        ...target,
        linkedThreadId: threadId,
        linkedItemIds: Array.from(new Set([...(target.linkedItemIds ?? []), source.id])).slice(0, 50),
        updatedAt: nowIso,
      };

      setActionItems((prev) =>
        prev.map((i) => (i.id === itemId ? nextSource : i.id === targetItemId ? nextTarget : i)),
      );

      const clean = (it: ActionItem) =>
        it.isAnonymous ? { ...it, reporterUserId: '', reporterDisplayName: 'Anonymous' } : it;

      if (isLocalPreview) {
        const storedB = readPreviewBatchBStore();
        writePreviewBatchBStore({
          actionItems: mergeById(storedB.actionItems ?? [], [clean(nextSource), clean(nextTarget)]),
        });
        setActionFeedback({ type: 'success', message: 'Linked as the same recurring issue.' });
        return true;
      }

      try {
        const batch = writeBatch(db);
        batch.set(
          doc(db, 'actionItems', itemId),
          {
            linkedThreadId: threadId,
            linkedItemIds: nextSource.linkedItemIds,
            history: nextSource.history,
            updatedAt: serverTimestamp(),
          },
          { merge: true },
        );
        batch.set(
          doc(db, 'actionItems', targetItemId),
          {
            linkedThreadId: threadId,
            linkedItemIds: nextTarget.linkedItemIds,
            updatedAt: serverTimestamp(),
          },
          { merge: true },
        );
        await batch.commit();
        setActionFeedback({ type: 'success', message: 'Linked as the same recurring issue.' });
        return true;
      } catch {
        setActionItems((prev) =>
          prev.map((i) => (i.id === itemId ? source : i.id === targetItemId ? target : i)),
        );
        return false;
      }
    },
    [actionItems, isLocalPreview, profile],
  );

  const submitMeetingActionItemsBatch = useCallback(
    async (
      items: readonly MeetingNoteExtractedItem[],
      sourceMeetingDate: string,
    ): Promise<number> => {
      if (!profile) return 0;
      const selected = items.filter((i) => i.selected && i.text.trim().length >= 3);
      if (selected.length === 0) return 0;
      let createdCount = 0;
      const safeMeetingDate = /^\d{4}-\d{2}-\d{2}$/.test(sourceMeetingDate)
        ? sourceMeetingDate
        : new Date().toISOString().slice(0, 10);

      for (const draft of selected) {
        const res = await submitActionItem({
          text: draft.text,
          suggestedFix: draft.suggestedFix,
          category: draft.category,
          tags: ['meeting-notes'],
          equipmentTag: draft.equipmentTag,
          eventLabel: `Team Meeting (${safeMeetingDate})`,
          eventDate: safeMeetingDate,
          eventType: 'meeting',
          unitId: draft.unitId,
          severity: draft.severity,
          ownerUid: draft.ownerUid,
          ownerName: draft.ownerName,
          dueDate: draft.dueDate,
          isAnonymous: false,
          isPublicToUnit: true,
          sourceType: 'meeting_notes',
          sourceMeetingDate: safeMeetingDate,
        });
        if (res.ok) createdCount += 1;
      }

      if (createdCount > 0) {
        setActionFeedback({
          type: 'success',
          message: `Added ${createdCount} action ${createdCount === 1 ? 'point' : 'points'} from meeting notes (${safeMeetingDate}).`,
        });
      }
      return createdCount;
    },
    [profile, submitActionItem],
  );

  // -------------------------------------------------------------------------
  // Packing Lists: Templates, Runs, Pack-Down, Item Memory & Private Reminders
  // -------------------------------------------------------------------------

  const openPackingSection = useCallback(
    (opts?: { templateId?: string | null; unitId?: AssignableUnitId | 'all' }) => {
      setRosterSection('pack');
      if (opts && 'templateId' in opts) {
        setSelectedPackingTemplateId(opts.templateId ?? null);
      }
      if (opts?.unitId) {
        setPackingUnitFilter(opts.unitId);
      }
    },
    [],
  );

  const persistLibraryUpdates = useCallback(
    async (nextLib: PackingLibraryItem[], touchedIds: Set<string>) => {
      const store = readPackingLocalStore();
      const merged = mergeById(store.library, nextLib);
      writePackingLocalStore({ library: merged });
      if (!isLocalPreview && !isDeviceOffline()) {
        const toWrite = nextLib.filter((item) => touchedIds.has(item.id));
        await Promise.all(
          toWrite.map((lib) =>
            setDoc(doc(db, 'packingItemLibrary', lib.id), {
              ...lib,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            }).catch(() => undefined),
          ),
        );
      }
    },
    [isDeviceOffline, isLocalPreview],
  );

  const createPackingTemplate = useCallback(
    async (input: {
      title: string;
      eventType: PackingEventType;
      unitId: AssignableUnitId;
      items: PackingItem[];
      doNotBring: string[];
      notes: string;
    }): Promise<PackingTemplate | null> => {
      if (!profile || !canEditPackingForUnit(profile, input.unitId)) {
        notify('error', 'Only unit heads, HOD, or admins can create packing lists.');
        return null;
      }
      const cleanTitle = input.title.trim().slice(0, 140);
      if (!cleanTitle) {
        notify('error', 'Give this packing list a title.');
        return null;
      }

      const nowIso = new Date().toISOString();
      const id = makePackingId('pack');
      const initialVersion: PackingVersionEntry = {
        id: makePackingId('ver'),
        versionNumber: 1,
        atIso: nowIso,
        actorUid: profile.uid,
        actorName: profile.displayName,
        summary: `Created list with ${input.items.length} item${input.items.length === 1 ? '' : 's'}`,
        snapshot: {
          title: cleanTitle,
          eventType: input.eventType,
          notes: input.notes.trim(),
          items: input.items,
          doNotBring: input.doNotBring,
        },
      };

      const created: PackingTemplate = {
        id,
        title: cleanTitle,
        eventType: input.eventType,
        unitId: input.unitId,
        notes: input.notes.trim(),
        items: input.items,
        doNotBring: input.doNotBring,
        versionHistory: [initialVersion],
        createdByUid: profile.uid,
        createdByName: profile.displayName,
        updatedByUid: profile.uid,
        updatedByName: profile.displayName,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      // Update state & local cache immediately
      setPackingTemplates((prev) => [created, ...prev]);
      const localStore = readPackingLocalStore();
      writePackingLocalStore({ templates: mergeById(localStore.templates, [created]) });

      // Learn items into team-wide library automatically
      const nextLib = learnItemsIntoLibrary(
        packingItemLibrary,
        created.items,
        created.id,
        created.unitId,
        nowIso,
      );
      setPackingItemLibrary(nextLib);
      const touchedIds = new Set(nextLib.map((l) => l.id));

      if (isDeviceOffline()) {
        writePackingLocalStore({ library: mergeById(localStore.library, nextLib) });
        enqueueOfflineAction({
          type: 'packing_template_save',
          entityKey: `packing_tpl_${created.id}`,
          label: `Save packing list: ${created.title}`,
          payload: { template: created, libraryItems: nextLib },
        });
        notify('success', 'Saved offline — will sync when back online.');
      } else {
        if (!isLocalPreview) {
          try {
            await setDoc(doc(db, 'packingTemplates', created.id), {
              ...created,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          } catch {
            // Keep local copy cached
          }
        }
        await persistLibraryUpdates(nextLib, touchedIds);
        notify('success', `Packing list "${created.title}" saved.`);
      }

      return created;
    },
    [
      enqueueOfflineAction,
      isDeviceOffline,
      isLocalPreview,
      notify,
      packingItemLibrary,
      persistLibraryUpdates,
      profile,
    ],
  );

  const updatePackingTemplate = useCallback(
    async (
      templateId: string,
      patch: {
        title?: string;
        eventType?: PackingEventType;
        items?: PackingItem[];
        doNotBring?: string[];
        notes?: string;
      },
      changeSummary?: string,
    ): Promise<PackingTemplate | null> => {
      if (!profile) return null;
      const existing = packingTemplates.find((t) => t.id === templateId);
      if (!existing || !canEditPackingForUnit(profile, existing.unitId)) {
        notify('error', 'You do not have permission to edit this packing list.');
        return null;
      }

      const nowIso = new Date().toISOString();
      const nextTitle = (patch.title ?? existing.title).trim().slice(0, 140) || existing.title;
      const nextEventType = patch.eventType ?? existing.eventType;
      const nextItems = patch.items ?? existing.items;
      const nextDoNotBring = patch.doNotBring ?? existing.doNotBring;
      const nextNotes = (patch.notes ?? existing.notes).trim();

      const nextVersionNum =
        (existing.versionHistory[0]?.versionNumber ?? existing.versionHistory.length) + 1;

      const versionEntry: PackingVersionEntry = {
        id: makePackingId('ver'),
        versionNumber: nextVersionNum,
        atIso: nowIso,
        actorUid: profile.uid,
        actorName: profile.displayName,
        summary: changeSummary || 'Updated packing list',
        snapshot: {
          title: nextTitle,
          eventType: nextEventType,
          notes: nextNotes,
          items: nextItems,
          doNotBring: nextDoNotBring,
        },
      };

      const updated: PackingTemplate = {
        ...existing,
        title: nextTitle,
        eventType: nextEventType,
        items: nextItems,
        doNotBring: nextDoNotBring,
        notes: nextNotes,
        versionHistory: [versionEntry, ...existing.versionHistory].slice(0, 35),
        updatedByUid: profile.uid,
        updatedByName: profile.displayName,
        updatedAt: nowIso,
      };

      setPackingTemplates((prev) => prev.map((t) => (t.id === templateId ? updated : t)));
      const localStore = readPackingLocalStore();
      writePackingLocalStore({ templates: mergeById(localStore.templates, [updated]) });

      const nextLib = learnItemsIntoLibrary(
        packingItemLibrary,
        updated.items,
        updated.id,
        updated.unitId,
        nowIso,
      );
      setPackingItemLibrary(nextLib);
      const touchedIds = new Set(nextLib.map((l) => l.id));

      if (isDeviceOffline()) {
        writePackingLocalStore({ library: mergeById(localStore.library, nextLib) });
        enqueueOfflineAction({
          type: 'packing_template_save',
          entityKey: `packing_tpl_${updated.id}`,
          label: `Update packing list: ${updated.title}`,
          payload: { template: updated, libraryItems: nextLib },
        });
      } else {
        if (!isLocalPreview) {
          try {
            await setDoc(
              doc(db, 'packingTemplates', updated.id),
              {
                ...updated,
                createdAt: existing.createdAt || serverTimestamp(),
                updatedAt: serverTimestamp(),
              },
              { merge: true },
            );
          } catch {
            // Keep cached locally
          }
        }
        await persistLibraryUpdates(nextLib, touchedIds);
      }

      return updated;
    },
    [
      enqueueOfflineAction,
      isDeviceOffline,
      isLocalPreview,
      notify,
      packingItemLibrary,
      packingTemplates,
      persistLibraryUpdates,
      profile,
    ],
  );

  const restorePackingTemplateVersion = useCallback(
    async (templateId: string, versionId: string): Promise<PackingTemplate | null> => {
      const existing = packingTemplates.find((t) => t.id === templateId);
      if (!existing) return null;
      const targetVersion = existing.versionHistory.find((v) => v.id === versionId);
      if (!targetVersion) return null;

      const restored = await updatePackingTemplate(
        templateId,
        {
          title: targetVersion.snapshot.title,
          eventType: targetVersion.snapshot.eventType,
          items: targetVersion.snapshot.items,
          doNotBring: targetVersion.snapshot.doNotBring,
          notes: targetVersion.snapshot.notes,
        },
        `Restored version v${targetVersion.versionNumber}`,
      );
      if (restored) {
        notify('success', `Restored version v${targetVersion.versionNumber}.`);
      }
      return restored;
    },
    [notify, packingTemplates, updatePackingTemplate],
  );

  const duplicatePackingTemplate = useCallback(
    async (templateId: string): Promise<PackingTemplate | null> => {
      const existing = packingTemplates.find((t) => t.id === templateId);
      if (!existing) return null;
      const clonedItems = existing.items.map((it) => ({
        ...it,
        id: makePackingId('item'),
      }));
      return createPackingTemplate({
        title: `Copy of ${existing.title}`.slice(0, 140),
        eventType: existing.eventType,
        unitId: existing.unitId,
        items: clonedItems,
        doNotBring: [...existing.doNotBring],
        notes: existing.notes,
      });
    },
    [createPackingTemplate, packingTemplates],
  );

  const deletePackingTemplate = useCallback(
    async (templateId: string): Promise<boolean> => {
      if (!profile) return false;
      const existing = packingTemplates.find((t) => t.id === templateId);
      if (!existing || !canEditPackingForUnit(profile, existing.unitId)) return false;

      setPackingTemplates((prev) => prev.filter((t) => t.id !== templateId));
      setPackingRuns((prev) => prev.filter((r) => r.templateId !== templateId));
      if (selectedPackingTemplateId === templateId) {
        setSelectedPackingTemplateId(null);
      }

      const localStore = readPackingLocalStore();
      writePackingLocalStore({
        templates: localStore.templates.filter((t) => t.id !== templateId),
        runs: localStore.runs.filter((r) => r.templateId !== templateId),
      });

      if (!isLocalPreview && !isDeviceOffline()) {
        try {
          await deleteDoc(doc(db, 'packingTemplates', templateId));
        } catch {
          // Non-fatal
        }
      }
      notify('success', `Deleted "${existing.title}".`);
      return true;
    },
    [isDeviceOffline, isLocalPreview, notify, packingTemplates, profile, selectedPackingTemplateId],
  );

  const startOrGetPackingRun = useCallback(
    async (
      templateId: string,
      options?: { eventDate?: string; eventLabel?: string },
    ): Promise<PackingRun | null> => {
      if (!profile) return null;
      const template = packingTemplates.find((t) => t.id === templateId);
      if (!template) return null;

      const todayIso = new Date().toISOString().slice(0, 10);
      const targetDate = options?.eventDate || todayIso;

      const existingRun = packingRuns.find(
        (r) => r.templateId === templateId && r.eventDate === targetDate,
      );
      if (existingRun) return existingRun;

      // Auto-pull packing time & venue from matching unit roster entry
      const matchingRoster = rosterEntries
        .filter((r) => r.unitId === template.unitId && (r.packingTime || r.packingVenue))
        .sort((a, b) => a.date.localeCompare(b.date));
      const bestRoster =
        matchingRoster.find((r) => r.date >= targetDate) || matchingRoster[0] || null;

      const nowIso = new Date().toISOString();
      const itemStates: PackingRun['itemStates'] = {};
      template.items.forEach((item) => {
        itemStates[item.id] = {
          itemId: item.id,
          packed: false,
          packedAtIso: '',
          packedByUid: '',
          packedByName: '',
          assignedToUid: item.assignedToUid,
          assignedToName: item.assignedToName,
        };
      });

      const run: PackingRun = {
        id: makePackingId('prun'),
        templateId: template.id,
        templateTitle: template.title,
        eventType: template.eventType,
        eventLabel:
          options?.eventLabel ||
          bestRoster?.serviceName ||
          PACKING_EVENT_TYPE_LABELS[template.eventType],
        eventDate: bestRoster?.date || targetDate,
        unitId: template.unitId,
        packingTime: bestRoster?.packingTime || '',
        packingVenue: bestRoster?.packingVenue || '',
        itemStates,
        packDownResults: {},
        signOff: {
          signedOff: false,
          signedOffAtIso: '',
          signedOffByUid: '',
          signedOffByName: '',
          note: '',
        },
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      setPackingRuns((prev) => [run, ...prev]);
      const localStore = readPackingLocalStore();
      writePackingLocalStore({ runs: mergeById(localStore.runs, [run]) });

      if (isDeviceOffline()) {
        enqueueOfflineAction({
          type: 'packing_run_update',
          entityKey: `packing_run_${run.id}`,
          label: `Start packing run: ${template.title}`,
          payload: { run },
        });
      } else if (!isLocalPreview) {
        try {
          await setDoc(doc(db, 'packingRuns', run.id), {
            ...run,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } catch {
          // Cached locally
        }
      }

      return run;
    },
    [
      enqueueOfflineAction,
      isDeviceOffline,
      isLocalPreview,
      packingRuns,
      packingTemplates,
      profile,
      rosterEntries,
    ],
  );

  const saveRunState = useCallback(
    async (updatedRun: PackingRun, label: string) => {
      setPackingRuns((prev) => {
        const exists = prev.some((r) => r.id === updatedRun.id);
        return exists
          ? prev.map((r) => (r.id === updatedRun.id ? updatedRun : r))
          : [updatedRun, ...prev];
      });
      const localStore = readPackingLocalStore();
      writePackingLocalStore({ runs: mergeById(localStore.runs, [updatedRun]) });

      if (isDeviceOffline()) {
        enqueueOfflineAction({
          type: 'packing_run_update',
          entityKey: `packing_run_${updatedRun.id}`,
          label,
          payload: { run: updatedRun },
        });
      } else if (!isLocalPreview) {
        try {
          await setDoc(
            doc(db, 'packingRuns', updatedRun.id),
            {
              ...updatedRun,
              createdAt: updatedRun.createdAt || serverTimestamp(),
              updatedAt: serverTimestamp(),
            },
            { merge: true },
          );
        } catch {
          // Cached locally
        }
      }
    },
    [enqueueOfflineAction, isDeviceOffline, isLocalPreview],
  );

  const togglePackingRunItemTick = useCallback(
    async (runId: string, itemId: string) => {
      if (!profile) return;
      const run = packingRuns.find((r) => r.id === runId);
      if (!run) return;
      const template = packingTemplates.find((t) => t.id === run.templateId);
      const item = template?.items.find((i) => i.id === itemId);
      if (!template || !item) return;

      if (!canTickPackingRunItem(profile, template.unitId, item, run)) {
        notify('error', 'You can only tick items assigned to you.');
        return;
      }

      const nowIso = new Date().toISOString();
      const prevState = run.itemStates[itemId];
      const nextPacked = !prevState?.packed;

      const updatedRun: PackingRun = {
        ...run,
        itemStates: {
          ...run.itemStates,
          [itemId]: {
            itemId,
            packed: nextPacked,
            packedAtIso: nextPacked ? nowIso : '',
            packedByUid: nextPacked ? profile.uid : '',
            packedByName: nextPacked ? profile.displayName : '',
            assignedToUid: prevState?.assignedToUid || item.assignedToUid,
            assignedToName: prevState?.assignedToName || item.assignedToName,
          },
        },
        updatedAt: nowIso,
      };

      await saveRunState(updatedRun, `${nextPacked ? 'Packed' : 'Unpacked'} ${item.name}`);
    },
    [notify, packingRuns, packingTemplates, profile, saveRunState],
  );

  const assignPackingRunItems = useCallback(
    async (
      runId: string,
      itemIds: string[],
      assigneeUid: string,
      assigneeName: string,
    ) => {
      if (!profile) return;
      const run = packingRuns.find((r) => r.id === runId);
      if (!run) return;
      const template = packingTemplates.find((t) => t.id === run.templateId);
      if (!template || !canEditPackingForUnit(profile, template.unitId)) return;

      const nowIso = new Date().toISOString();
      const idSet = new Set(itemIds);
      const nextStates: PackingRun['itemStates'] = { ...run.itemStates };

      itemIds.forEach((itemId) => {
        const prev = nextStates[itemId];
        nextStates[itemId] = {
          itemId,
          packed: prev?.packed ?? false,
          packedAtIso: prev?.packedAtIso ?? '',
          packedByUid: prev?.packedByUid ?? '',
          packedByName: prev?.packedByName ?? '',
          assignedToUid: assigneeUid,
          assignedToName: assigneeName,
        };
      });

      const updatedRun: PackingRun = {
        ...run,
        itemStates: nextStates,
        updatedAt: nowIso,
      };
      await saveRunState(updatedRun, `Assigned ${itemIds.length} item(s) to ${assigneeName || 'unassigned'}`);

      // Also persist default assignee on template items so future runs inherit it
      const nextTemplateItems = template.items.map((item) =>
        idSet.has(item.id)
          ? { ...item, assignedToUid: assigneeUid, assignedToName: assigneeName }
          : item,
      );
      await updatePackingTemplate(
        template.id,
        { items: nextTemplateItems },
        assigneeName
          ? `Assigned ${itemIds.length} item${itemIds.length === 1 ? '' : 's'} to ${assigneeName}`
          : `Cleared assignment on ${itemIds.length} item${itemIds.length === 1 ? '' : 's'}`,
      );
    },
    [packingRuns, packingTemplates, profile, saveRunState, updatePackingTemplate],
  );

  const completePackingRunSignOff = useCallback(
    async (runId: string, note = '') => {
      if (!profile) return;
      const run = packingRuns.find((r) => r.id === runId);
      if (!run || !canEditPackingForUnit(profile, run.unitId)) return;

      const nowIso = new Date().toISOString();
      const updatedRun: PackingRun = {
        ...run,
        signOff: {
          signedOff: true,
          signedOffAtIso: nowIso,
          signedOffByUid: profile.uid,
          signedOffByName: profile.displayName,
          note: note.trim(),
        },
        updatedAt: nowIso,
      };
      await saveRunState(updatedRun, `Signed off ${run.templateTitle}`);
      notify('success', `Packing signed off for ${run.templateTitle}.`);
    },
    [notify, packingRuns, profile, saveRunState],
  );

  const recordPackDownOutcome = useCallback(
    async (
      runId: string,
      itemId: string,
      status: PackingPackDownStatus,
      note = '',
    ): Promise<{ ok: boolean; actionItemId?: string }> => {
      if (!profile) return { ok: false };
      const run = packingRuns.find((r) => r.id === runId);
      if (!run) return { ok: false };
      const template = packingTemplates.find((t) => t.id === run.templateId);
      const item = template?.items.find((i) => i.id === itemId);
      if (!template || !item) return { ok: false };

      if (!canTickPackingRunItem(profile, template.unitId, item, run)) {
        notify('error', 'Only leaders or the assigned member can update pack-down status.');
        return { ok: false };
      }

      const existingPd = run.packDownResults[itemId];
      let actionItemId = existingPd?.actionItemId || '';

      // Auto-create an Action Point when marked Missing or Damaged
      if ((status === 'missing' || status === 'damaged') && !actionItemId) {
        const res = await submitActionItem({
          text:
            status === 'damaged'
              ? `Pack-down: ${item.quantity > 1 ? `${item.quantity}x ` : ''}${item.name} returned damaged${note.trim() ? ` — ${note.trim()}` : ''}`
              : `Pack-down: ${item.quantity > 1 ? `${item.quantity}x ` : ''}${item.name} missing after ${run.eventLabel}${note.trim() ? ` — ${note.trim()}` : ''}`,
          suggestedFix:
            status === 'damaged'
              ? 'Inspect fault and schedule repair before next service.'
              : `Check ${item.container || 'venue and bags'} immediately and trace last assigned handler.`,
          category: 'equipment_fault',
          equipmentTag: item.name,
          eventLabel: run.eventLabel || template.title,
          eventDate: run.eventDate || new Date().toISOString().slice(0, 10),
          eventType:
            template.eventType === 'rehearsal'
              ? 'rehearsal'
              : template.eventType === 'external_meeting'
                ? 'meeting'
                : 'service',
          unitId: (template.unitId || 'console') as UnitSlug,
          severity: status === 'damaged' ? 'high' : 'medium',
          sourceType: 'quick_submit',
          isPublicToUnit: true,
        });
        if (res.ok && res.item) {
          actionItemId = res.item.id;
        }
      }

      const nowIso = new Date().toISOString();
      const updatedRun: PackingRun = {
        ...run,
        packDownResults: {
          ...run.packDownResults,
          [itemId]: {
            itemId,
            status,
            note: note.trim(),
            actionItemId,
            updatedAtIso: nowIso,
            updatedByUid: profile.uid,
            updatedByName: profile.displayName,
          },
        },
        updatedAt: nowIso,
      };
      await saveRunState(updatedRun, `Pack-down: ${item.name} marked ${status}`);

      if (status === 'missing' || status === 'damaged') {
        notify(
          'success',
          `${item.name} marked ${status} — Action Point logged for this week's review.`,
        );
      }

      return { ok: true, actionItemId: actionItemId || undefined };
    },
    [notify, packingRuns, packingTemplates, profile, saveRunState, submitActionItem],
  );

  const upsertPersonalPackingReminder = useCallback(
    async (templateId: string, itemId: string, note: string) => {
      if (!profile) return;
      const cleanNote = note.trim().slice(0, 300);
      const id = `${profile.uid}__${templateId}__${itemId}`;
      const nowIso = new Date().toISOString();

      const localStore = readPackingLocalStore();

      if (!cleanNote) {
        setPackingPersonalReminders((prev) => prev.filter((r) => r.id !== id));
        writePackingLocalStore({
          personalReminders: localStore.personalReminders.filter((r) => r.id !== id),
        });
        if (!isLocalPreview && !isDeviceOffline()) {
          try {
            await deleteDoc(doc(db, 'packingPersonalReminders', id));
          } catch {
            // Non-fatal
          }
        }
        return;
      }

      const record: PackingPersonalReminder = {
        id,
        userId: profile.uid,
        templateId,
        itemId,
        note: cleanNote,
        updatedAt: nowIso,
      };

      setPackingPersonalReminders((prev) => mergeById(prev, [record]));
      writePackingLocalStore({
        personalReminders: mergeById(localStore.personalReminders, [record]),
      });

      if (isDeviceOffline()) {
        enqueueOfflineAction({
          type: 'packing_personal_reminder',
          entityKey: `packing_rem_${id}`,
          label: 'Save personal packing reminder',
          payload: { reminder: record },
        });
      } else if (!isLocalPreview) {
        try {
          await setDoc(doc(db, 'packingPersonalReminders', id), {
            ...record,
            updatedAt: serverTimestamp(),
          });
        } catch {
          // Cached locally
        }
      }
    },
    [enqueueOfflineAction, isDeviceOffline, isLocalPreview, profile],
  );

  const renamePackingLibraryItem = useCallback(
    async (libItemId: string, newName: string) => {
      if (!profile) return;
      const target = packingItemLibrary.find((l) => l.id === libItemId);
      if (!target || !canEditPackingForUnit(profile, target.unitId)) return;
      const nowIso = new Date().toISOString();
      const nextLib = renameLibraryItemInList(packingItemLibrary, libItemId, newName, nowIso);
      setPackingItemLibrary(nextLib);
      await persistLibraryUpdates(nextLib, new Set([libItemId]));
      notify('success', `Renamed item to "${newName.trim()}".`);
    },
    [notify, packingItemLibrary, persistLibraryUpdates, profile],
  );

  const mergePackingLibraryItems = useCallback(
    async (sourceId: string, targetId: string) => {
      if (!profile) return;
      const source = packingItemLibrary.find((l) => l.id === sourceId);
      const target = packingItemLibrary.find((l) => l.id === targetId);
      if (!source || !target || !canEditPackingForUnit(profile, target.unitId)) return;
      const nowIso = new Date().toISOString();
      const nextLib = mergeLibraryItemsInList(packingItemLibrary, sourceId, targetId, nowIso);
      setPackingItemLibrary(nextLib);
      const localStore = readPackingLocalStore();
      writePackingLocalStore({
        library: mergeById(
          localStore.library.filter((l) => l.id !== sourceId),
          nextLib,
        ),
      });
      if (!isLocalPreview && !isDeviceOffline()) {
        await deleteDoc(doc(db, 'packingItemLibrary', sourceId)).catch(() => undefined);
      }
      await persistLibraryUpdates(nextLib, new Set([targetId]));
      notify('success', `Merged "${source.name}" into "${target.name}".`);
    },
    [isDeviceOffline, isLocalPreview, notify, packingItemLibrary, persistLibraryUpdates, profile],
  );

  const archivePackingLibraryItem = useCallback(
    async (libItemId: string, archived: boolean) => {
      if (!profile) return;
      const target = packingItemLibrary.find((l) => l.id === libItemId);
      if (!target || !canEditPackingForUnit(profile, target.unitId)) return;
      const nowIso = new Date().toISOString();
      const nextLib = archiveLibraryItemInList(packingItemLibrary, libItemId, archived, nowIso);
      setPackingItemLibrary(nextLib);
      await persistLibraryUpdates(nextLib, new Set([libItemId]));
      notify('success', archived ? `Archived "${target.name}".` : `Restored "${target.name}".`);
    },
    [notify, packingItemLibrary, persistLibraryUpdates, profile],
  );

  // -------------------------------------------------------------------------
  // Duty Types, Duty Checklists, Timestamp Tool, Live Feedback & Recording Pipeline
  // -------------------------------------------------------------------------

  const persistDutyChecklistRun = useCallback(
    async (run: DutyChecklistRun, label: string) => {
      setDutyChecklistRuns((prev) => mergeById(prev, [run]));
      const store = readDutyPipelineLocalStore();
      writeDutyPipelineLocalStore({ checklistRuns: mergeById(store.checklistRuns, [run]) });

      if (isDeviceOffline()) {
        enqueueOfflineAction({
          type: 'duty_checklist_update',
          entityKey: `dcr_${run.id}`,
          label,
          payload: { run },
        });
      } else if (!isLocalPreview) {
        try {
          await setDoc(
            doc(db, 'dutyChecklistRuns', run.id),
            { ...run, createdAt: run.createdAt || serverTimestamp(), updatedAt: serverTimestamp() },
            { merge: true },
          );
        } catch {
          // Local copy preserved
        }
      }
    },
    [enqueueOfflineAction, isDeviceOffline, isLocalPreview],
  );

  const persistRecordingPipeline = useCallback(
    async (pipeline: RecordingPipeline, label: string) => {
      setRecordingPipelines((prev) => mergeById(prev, [pipeline]));
      const store = readDutyPipelineLocalStore();
      writeDutyPipelineLocalStore({ pipelines: mergeById(store.pipelines, [pipeline]) });

      if (isDeviceOffline()) {
        enqueueOfflineAction({
          type: 'recording_pipeline_update',
          entityKey: `pipe_${pipeline.id}`,
          label,
          payload: { pipeline },
        });
      } else if (!isLocalPreview) {
        try {
          await setDoc(
            doc(db, 'recordingPipelines', pipeline.id),
            { ...pipeline, createdAt: pipeline.createdAt || serverTimestamp(), updatedAt: serverTimestamp() },
            { merge: true },
          );
        } catch {
          // Local copy preserved
        }
      }
    },
    [enqueueOfflineAction, isDeviceOffline, isLocalPreview],
  );

  const saveDutyType = useCallback(
    async (input: {
      id?: string;
      name: string;
      unitId: UnitSlug | 'all';
      mode: DutyMode;
      description: string;
      timingHint: string;
      steps: DutyChecklistStepTemplate[];
      outputRecipientRole: string;
      reviewerRole?: PipelineReviewerRole;
      reminderMinutesBefore: number[];
      isPackingType?: boolean;
    }): Promise<DutyType | null> => {
      if (!profile || !canManageDutyTypes(profile, input.unitId)) {
        notify('error', 'You do not have permission to edit duty types for this unit.');
        return null;
      }
      const cleanName = input.name.trim().slice(0, 90);
      if (!cleanName) {
        notify('error', 'Enter a name for this duty type.');
        return null;
      }
      const nowIso = new Date().toISOString();
      const existing = input.id ? dutyTypes.find((d) => d.id === input.id) : undefined;
      const id = existing?.id || `duty-${slugifyDutyName(cleanName)}-${Date.now().toString(36).slice(-4)}`;
      const normalized: DutyType = {
        id,
        slug: existing?.slug || slugifyDutyName(cleanName),
        name: cleanName,
        unitId: input.unitId,
        mode: input.mode,
        description: input.description.trim().slice(0, 320),
        timingHint: input.timingHint.trim().slice(0, 80) || 'During service',
        steps: input.steps.slice(0, 25).map((s, idx) => ({
          ...s,
          id: s.id || `step-${idx + 1}`,
          order: idx + 1,
          label: s.label.trim().slice(0, 180),
          helperText: (s.helperText || '').trim().slice(0, 240),
        })),
        outputRecipientRole: input.outputRecipientRole.trim().slice(0, 80),
        reviewerRole: input.reviewerRole ?? existing?.reviewerRole ?? 'audio_editing_unit_head',
        reminderMinutesBefore: input.reminderMinutesBefore.slice(0, 6),
        isSystemSeed: existing?.isSystemSeed ?? false,
        isPackingType: input.isPackingType ?? existing?.isPackingType ?? false,
        createdBy: existing?.createdBy || profile.uid,
        createdAt: existing?.createdAt || nowIso,
        updatedAt: nowIso,
      };

      const nextList = mergeSystemDutyTypes(mergeById(dutyTypes, [normalized]));
      setDutyTypes(nextList);
      writeDutyPipelineLocalStore({ dutyTypes: nextList });

      if (isDeviceOffline()) {
        enqueueOfflineAction({
          type: 'duty_type_save',
          entityKey: `dt_${normalized.id}`,
          label: `Save duty type: ${normalized.name}`,
          payload: { dutyType: normalized },
        });
      } else if (!isLocalPreview) {
        try {
          await setDoc(doc(db, 'dutyTypes', normalized.id), {
            ...normalized,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } catch {
          // Local copy kept
        }
      }

      // If Audio Editor reviewerRole changed, propagate to open pipelines
      if (normalized.id === DUTY_TYPE_ID_AUDIO_EDITOR && normalized.reviewerRole) {
        const updatedPipes = recordingPipelines.map((p) =>
          p.stage === 'published' ? p : { ...p, reviewerRole: normalized.reviewerRole! },
        );
        setRecordingPipelines(updatedPipes);
        writeDutyPipelineLocalStore({ pipelines: updatedPipes });
      }

      notify('success', `Saved duty type "${normalized.name}".`);
      return normalized;
    },
    [dutyTypes, enqueueOfflineAction, isDeviceOffline, isLocalPreview, notify, profile, recordingPipelines],
  );

  const deleteDutyType = useCallback(
    async (dutyTypeId: string): Promise<boolean> => {
      if (!profile) return false;
      const target = dutyTypes.find((d) => d.id === dutyTypeId);
      if (!target || target.isSystemSeed || !canManageDutyTypes(profile, target.unitId)) {
        notify('error', 'Built-in duty types cannot be deleted, or you lack permission.');
        return false;
      }
      const nextList = dutyTypes.filter((d) => d.id !== dutyTypeId);
      setDutyTypes(nextList);
      writeDutyPipelineLocalStore({ dutyTypes: nextList });
      if (!isLocalPreview && !isDeviceOffline()) {
        await deleteDoc(doc(db, 'dutyTypes', dutyTypeId)).catch(() => undefined);
      }
      notify('success', `Deleted duty type "${target.name}".`);
      return true;
    },
    [dutyTypes, isDeviceOffline, isLocalPreview, notify, profile],
  );

  const acknowledgeDutyChecklist = useCallback(
    async (entry: RosterEntry, mode?: DutyActiveMode): Promise<DutyChecklistRun | null> => {
      if (!profile) return null;
      const dutyType = resolveDutyTypeForRosterEntry(entry, dutyTypes);
      const runId = `dcr_${entry.id}`;
      const existing = dutyChecklistRuns.find((r) => r.id === runId || r.rosterEntryId === entry.id);
      const nowIso = new Date().toISOString();
      const ackStep = dutyType?.steps.find((s) => s.kind === 'acknowledge') ?? dutyType?.steps[0];
      const nextStepStates = { ...(existing?.stepStates ?? {}) };
      if (ackStep) {
        nextStepStates[ackStep.id] = {
          stepId: ackStep.id,
          done: true,
          doneAtIso: nowIso,
          doneByUid: profile.uid,
          doneByName: profile.displayName,
        };
      }
      const resolvedMode: DutyActiveMode =
        mode ?? existing?.mode ?? entry.dutyMode ?? (dutyType?.mode === 'online' ? 'online' : 'onsite');
      const draftRun: DutyChecklistRun = {
        id: runId,
        rosterEntryId: entry.id,
        dutyTypeId: dutyType?.id || entry.dutyTypeId || '',
        dutyTypeName: dutyType?.name || entry.dutyRole,
        unitId: entry.unitId,
        serviceName: entry.serviceName,
        date: entry.date,
        mode: resolvedMode,
        assignedUserId: entry.assignedUserId || profile.uid,
        assignedUserName: entry.assignedUserName || profile.displayName,
        acknowledged: true,
        acknowledgedAtIso: existing?.acknowledgedAtIso || nowIso,
        acknowledgedByUid: profile.uid,
        acknowledgedByName: profile.displayName,
        status: 'in_progress',
        stepStates: nextStepStates,
        nudgedAtIso: existing?.nudgedAtIso,
        nudgeCount: existing?.nudgeCount ?? 0,
        createdAt: existing?.createdAt || nowIso,
        updatedAt: nowIso,
      };
      const summary = computeDutyChecklistSummary(draftRun, dutyType);
      const finalRun: DutyChecklistRun = { ...draftRun, status: summary.status };

      await persistDutyChecklistRun(finalRun, `Acknowledged ${finalRun.dutyTypeName}`);
      // Also confirm the linked roster entry if still pending
      if (entry.confirmationStatus !== 'confirmed' && entry.assignedUserId === profile.uid) {
        setRosterEntries((prev) =>
          prev.map((r) => (r.id === entry.id ? { ...r, confirmationStatus: 'confirmed' } : r)),
        );
      }
      void emitNotification({
        category: 'duty_assigned',
        title: `${profile.displayName} acknowledged ${finalRun.dutyTypeName}`,
        body: `Confirmed for ${entry.serviceName} (${entry.date}) · ${resolvedMode === 'online' ? 'Online' : 'Onsite'}.`,
        audience: 'unit',
        targetUnitId: entry.unitId,
        linkTab: 'rosters',
        relatedId: entry.id,
      });
      notify('success', `Acknowledged ${finalRun.dutyTypeName} for ${entry.serviceName}.`);
      return finalRun;
    },
    [dutyChecklistRuns, dutyTypes, emitNotification, notify, persistDutyChecklistRun, profile],
  );

  const toggleDutyChecklistStep = useCallback(
    async (
      entry: RosterEntry,
      stepId: string,
      done: boolean,
      extras?: { note?: string; linkUrl?: string; mode?: DutyActiveMode },
    ): Promise<DutyChecklistRun | null> => {
      if (!profile) return null;
      const dutyType = resolveDutyTypeForRosterEntry(entry, dutyTypes);
      const runId = `dcr_${entry.id}`;
      const existing = dutyChecklistRuns.find((r) => r.id === runId || r.rosterEntryId === entry.id);
      const nowIso = new Date().toISOString();
      const isAckStep = dutyType?.steps.find((s) => s.id === stepId)?.kind === 'acknowledge';
      const nextStepStates = {
        ...(existing?.stepStates ?? {}),
        [stepId]: {
          stepId,
          done,
          doneAtIso: done ? nowIso : '',
          doneByUid: profile.uid,
          doneByName: profile.displayName,
          note: extras?.note ?? existing?.stepStates[stepId]?.note,
          linkUrl: extras?.linkUrl ?? existing?.stepStates[stepId]?.linkUrl,
        },
      };
      const acknowledged = Boolean(existing?.acknowledged || (isAckStep && done));
      const draftRun: DutyChecklistRun = {
        id: runId,
        rosterEntryId: entry.id,
        dutyTypeId: dutyType?.id || entry.dutyTypeId || '',
        dutyTypeName: dutyType?.name || entry.dutyRole,
        unitId: entry.unitId,
        serviceName: entry.serviceName,
        date: entry.date,
        mode: extras?.mode ?? existing?.mode ?? entry.dutyMode ?? (dutyType?.mode === 'online' ? 'online' : 'onsite'),
        assignedUserId: entry.assignedUserId || profile.uid,
        assignedUserName: entry.assignedUserName || profile.displayName,
        acknowledged,
        acknowledgedAtIso: existing?.acknowledgedAtIso || (acknowledged ? nowIso : ''),
        acknowledgedByUid: existing?.acknowledgedByUid || (acknowledged ? profile.uid : ''),
        acknowledgedByName: existing?.acknowledgedByName || (acknowledged ? profile.displayName : ''),
        status: 'in_progress',
        stepStates: nextStepStates,
        nudgedAtIso: existing?.nudgedAtIso,
        nudgeCount: existing?.nudgeCount ?? 0,
        createdAt: existing?.createdAt || nowIso,
        updatedAt: nowIso,
      };
      const summary = computeDutyChecklistSummary(draftRun, dutyType);
      const finalRun: DutyChecklistRun = { ...draftRun, status: summary.status };
      await persistDutyChecklistRun(finalRun, `Updated ${finalRun.dutyTypeName} checklist`);
      return finalRun;
    },
    [dutyChecklistRuns, dutyTypes, persistDutyChecklistRun, profile],
  );

  const nudgeUnacknowledgedDuty = useCallback(
    async (entry: RosterEntry) => {
      if (!profile) return;
      const nowIso = new Date().toISOString();
      const dutyType = resolveDutyTypeForRosterEntry(entry, dutyTypes);
      const runId = `dcr_${entry.id}`;
      const existing = dutyChecklistRuns.find((r) => r.id === runId || r.rosterEntryId === entry.id);
      const updatedRun: DutyChecklistRun = {
        id: runId,
        rosterEntryId: entry.id,
        dutyTypeId: dutyType?.id || entry.dutyTypeId || '',
        dutyTypeName: dutyType?.name || entry.dutyRole,
        unitId: entry.unitId,
        serviceName: entry.serviceName,
        date: entry.date,
        mode: existing?.mode ?? entry.dutyMode ?? 'onsite',
        assignedUserId: entry.assignedUserId,
        assignedUserName: entry.assignedUserName,
        acknowledged: existing?.acknowledged ?? false,
        acknowledgedAtIso: existing?.acknowledgedAtIso ?? '',
        acknowledgedByUid: existing?.acknowledgedByUid ?? '',
        acknowledgedByName: existing?.acknowledgedByName ?? '',
        status: existing?.status ?? 'not_acknowledged',
        stepStates: existing?.stepStates ?? {},
        nudgedAtIso: nowIso,
        nudgeCount: (existing?.nudgeCount ?? 0) + 1,
        createdAt: existing?.createdAt || nowIso,
        updatedAt: nowIso,
      };
      await persistDutyChecklistRun(updatedRun, `Nudged ${entry.assignedUserName}`);
      if (entry.assignedUserId) {
        void emitNotification({
          category: 'duty_reminder',
          title: `Please acknowledge ${updatedRun.dutyTypeName}`,
          body: `Tap "I acknowledge" for ${entry.serviceName} (${entry.date}) so your unit head knows you're ready.`,
          audience: 'user',
          targetUserId: entry.assignedUserId,
          targetUnitId: entry.unitId,
          linkTab: 'dashboard',
          relatedId: entry.id,
        });
      }
      void emitNotification({
        category: 'duty_reminder',
        title: `Missed acknowledgement: ${entry.assignedUserName}`,
        body: `${entry.assignedUserName} has not acknowledged ${updatedRun.dutyTypeName} for ${entry.serviceName} (${entry.date}).`,
        audience: 'leadership',
        targetUnitId: entry.unitId,
        linkTab: 'rosters',
        relatedId: entry.id,
      });
      notify('success', `Nudge sent to ${entry.assignedUserName} and logged for unit leadership.`);
    },
    [dutyChecklistRuns, dutyTypes, emitNotification, notify, persistDutyChecklistRun, profile],
  );

  const saveTimestampSession = useCallback(
    async (session: TimestampSession): Promise<TimestampSession> => {
      const nowIso = new Date().toISOString();
      const updated: TimestampSession = { ...session, updatedAt: nowIso };
      setTimestampSessions((prev) => mergeById(prev, [updated]));
      const store = readDutyPipelineLocalStore();
      writeDutyPipelineLocalStore({
        timestampSessions: mergeById(store.timestampSessions, [updated]),
      });

      if (isDeviceOffline()) {
        enqueueOfflineAction({
          type: 'timestamp_session_save',
          entityKey: `ts_${updated.id}`,
          label: `Save timestamps (${updated.marks.length} marks)`,
          payload: { session: updated },
        });
      } else if (!isLocalPreview) {
        try {
          await setDoc(
            doc(db, 'timestampSessions', updated.id),
            { ...updated, createdAt: updated.createdAt || serverTimestamp(), updatedAt: serverTimestamp() },
            { merge: true },
          );
        } catch {
          // Offline local persistence kept
        }
      }
      return updated;
    },
    [enqueueOfflineAction, isDeviceOffline, isLocalPreview],
  );

  const sendTimestampsToEditor = useCallback(
    async (params: {
      entry: RosterEntry;
      marks: TimestampMark[];
      rawRecordingUrl: string;
      accumulatedMs: number;
      timerRestartedAtIso: string;
    }) => {
      const nowIso = new Date().toISOString();
      const { editorEntry, missingWarning } = findAssignedEditorForService({
        date: params.entry.date,
        serviceName: params.entry.serviceName,
        rosterEntries,
        dutyTypes,
      });

      const formattedText = buildTimestampsExportText({
        serviceName: params.entry.serviceName,
        date: params.entry.date,
        marks: params.marks,
        rawRecordingUrl: params.rawRecordingUrl,
        authorName: profile?.displayName || params.entry.assignedUserName,
      });

      const sessionId = `ts_${params.entry.id}`;
      const existingSession = timestampSessions.find((s) => s.id === sessionId);
      const session: TimestampSession = {
        id: sessionId,
        rosterEntryId: params.entry.id,
        serviceName: params.entry.serviceName,
        date: params.entry.date,
        unitId: params.entry.unitId,
        authorUid: profile?.uid || params.entry.assignedUserId,
        authorName: profile?.displayName || params.entry.assignedUserName,
        editorUid: editorEntry?.assignedUserId || existingSession?.editorUid || '',
        editorName: editorEntry?.assignedUserName || existingSession?.editorName || 'Unassigned Editor',
        timerStartedAtMs: null,
        accumulatedMs: params.accumulatedMs,
        timerRestartedAtIso: params.timerRestartedAtIso || existingSession?.timerRestartedAtIso || nowIso,
        marks: params.marks,
        rawRecordingUrl: params.rawRecordingUrl.trim(),
        formattedText,
        sentAtIso: nowIso,
        receivedAtIso: existingSession?.receivedAtIso || '',
        receivedByUid: existingSession?.receivedByUid || '',
        receivedByName: existingSession?.receivedByName || '',
        createdAt: existingSession?.createdAt || nowIso,
        updatedAt: nowIso,
      };
      await saveTimestampSession(session);

      // Update checklist steps 5, 6, 7 automatically
      await toggleDutyChecklistStep(params.entry, 'ts-step-6', true);
      await toggleDutyChecklistStep(params.entry, 'ts-step-7', true, {
        note: `Sent ${params.marks.length} marks`,
        linkUrl: params.rawRecordingUrl.trim(),
      });

      // Advance / create Recording Pipeline -> 'timestamps_sent'
      const pipeId = buildPipelineId(params.entry.date, params.entry.serviceName);
      const existingPipe = recordingPipelines.find((p) => p.id === pipeId);
      const editorDutyType = dutyTypes.find((d) => d.id === DUTY_TYPE_ID_AUDIO_EDITOR);
      const deadlines = existingPipe?.deadlines ?? pipelineDeadlineDefaults;
      const nextPipe: RecordingPipeline = {
        id: pipeId,
        serviceName: params.entry.serviceName,
        date: params.entry.date,
        unitId: 'audio-editing',
        stage: 'timestamps_sent',
        timestampTakerUid: profile?.uid || params.entry.assignedUserId,
        timestampTakerName: profile?.displayName || params.entry.assignedUserName,
        editorUid: editorEntry?.assignedUserId || existingPipe?.editorUid || '',
        editorName: editorEntry?.assignedUserName || existingPipe?.editorName || '',
        reviewerRole: existingPipe?.reviewerRole ?? editorDutyType?.reviewerRole ?? 'audio_editing_unit_head',
        reviewerUid: existingPipe?.reviewerUid ?? '',
        reviewerName: existingPipe?.reviewerName ?? 'Audio Editing Unit Head',
        rawRecordingUrl: params.rawRecordingUrl.trim() || existingPipe?.rawRecordingUrl || '',
        draftUrl: existingPipe?.draftUrl ?? '',
        publishedUrl: existingPipe?.publishedUrl ?? '',
        timestampSessionId: session.id,
        timestampFormattedText: formattedText,
        reviewRounds: existingPipe?.reviewRounds ?? [],
        deadlines,
        stageEnteredAtIso: nowIso,
        dueAtIso: computeNextDueIsoForStage('timestamps_sent', nowIso, params.entry.date, deadlines),
        history: [
          ...(existingPipe?.history ?? []),
          {
            id: `log-${Date.now().toString(36)}`,
            fromStage: existingPipe?.stage ?? 'recorded',
            toStage: 'timestamps_sent',
            actorUid: profile?.uid || 'member',
            actorName: profile?.displayName || params.entry.assignedUserName,
            note: `Sent ${params.marks.length} timestamps${params.rawRecordingUrl.trim() ? ' with raw recording link' : ''}.`,
            atIso: nowIso,
          },
        ],
        createdAt: existingPipe?.createdAt || nowIso,
        updatedAt: nowIso,
      };
      await persistRecordingPipeline(nextPipe, `Timestamps sent for ${params.entry.serviceName}`);

      // Notifications
      if (editorEntry?.assignedUserId) {
        void emitNotification({
          category: 'duty_assigned',
          title: `Timestamps ready for ${params.entry.serviceName}`,
          body: `${profile?.displayName || 'Timestamp taker'} sent ${params.marks.length} marks. Open your edit card to confirm receipt.`,
          audience: 'user',
          targetUserId: editorEntry.assignedUserId,
          targetUnitId: 'audio-editing',
          linkTab: 'rosters',
          relatedId: nextPipe.id,
        });
      } else if (missingWarning) {
        void emitNotification({
          category: 'duty_reminder',
          title: `Missing Audio Editor for ${params.entry.serviceName}`,
          body: missingWarning,
          audience: 'leadership',
          targetUnitId: 'audio-editing',
          linkTab: 'rosters',
          relatedId: nextPipe.id,
        });
      }

      notify(
        'success',
        editorEntry
          ? `Timestamps sent to ${editorEntry.assignedUserName} — pipeline moved to Timestamps sent.`
          : 'Timestamps saved — warning sent to Audio Editing Unit Head because no editor is assigned yet.',
      );

      return { ok: true, formattedText, missingEditorWarning: missingWarning, pipeline: nextPipe };
    },
    [
      dutyTypes,
      emitNotification,
      notify,
      persistRecordingPipeline,
      pipelineDeadlineDefaults,
      profile,
      recordingPipelines,
      rosterEntries,
      saveTimestampSession,
      timestampSessions,
      toggleDutyChecklistStep,
    ],
  );

  const markTimestampsReceivedByEditor = useCallback(
    async (pipelineId: string, sessionId?: string): Promise<RecordingPipeline | null> => {
      if (!profile) return null;
      const existing = recordingPipelines.find((p) => p.id === pipelineId);
      if (!existing) return null;
      const nowIso = new Date().toISOString();

      // Mark linked timestamp session received
      const targetSid = sessionId || existing.timestampSessionId;
      const sess = timestampSessions.find((s) => s.id === targetSid);
      if (sess) {
        await saveTimestampSession({
          ...sess,
          receivedAtIso: nowIso,
          receivedByUid: profile.uid,
          receivedByName: profile.displayName,
        });
      }

      const next: RecordingPipeline = {
        ...existing,
        editorUid: existing.editorUid || profile.uid,
        editorName: existing.editorName || profile.displayName,
        stage: 'received_by_editor',
        stageEnteredAtIso: nowIso,
        dueAtIso: computeNextDueIsoForStage('received_by_editor', nowIso, existing.date, existing.deadlines),
        history: [
          ...existing.history,
          {
            id: `log-${Date.now().toString(36)}`,
            fromStage: existing.stage,
            toStage: 'received_by_editor',
            actorUid: profile.uid,
            actorName: profile.displayName,
            note: 'Editor confirmed receipt of timestamps.',
            atIso: nowIso,
          },
        ],
        updatedAt: nowIso,
      };
      await persistRecordingPipeline(next, `Editor received ${existing.serviceName}`);

      // Auto-tick editor checklist step 2 if recording link is also present
      const editorRoster = rosterEntries.find(
        (r) =>
          r.date === existing.date &&
          (r.dutyTypeId === DUTY_TYPE_ID_AUDIO_EDITOR || /audio\s*edit|editor/i.test(r.dutyRole)) &&
          (r.assignedUserId === profile.uid || r.assignedUserId === existing.editorUid),
      );
      if (editorRoster && isValidExternalLink(next.rawRecordingUrl)) {
        await toggleDutyChecklistStep(editorRoster, 'ed-step-2', true, {
          linkUrl: next.rawRecordingUrl,
        });
      }

      void emitNotification({
        category: 'duty_assigned',
        title: `Editor received ${existing.serviceName}`,
        body: `${profile.displayName} confirmed receipt of the timestamps.`,
        audience: 'unit',
        targetUnitId: 'audio-editing',
        linkTab: 'rosters',
        relatedId: next.id,
      });
      notify('success', 'Confirmed receipt of timestamps.');
      return next;
    },
    [
      emitNotification,
      notify,
      persistRecordingPipeline,
      profile,
      recordingPipelines,
      rosterEntries,
      saveTimestampSession,
      timestampSessions,
      toggleDutyChecklistStep,
    ],
  );

  const sendLiveFeedback = useCallback(
    async (params: {
      entry?: RosterEntry | null;
      serviceName: string;
      date: string;
      mode: DutyActiveMode;
      chip: LiveFeedbackChip;
      note?: string;
    }): Promise<LiveFeedbackItem | null> => {
      if (!profile) return null;
      const now = new Date();
      const nowIso = now.toISOString();
      const label = getLiveFeedbackLabel(params.chip);
      const timecodeLabel = now.toLocaleTimeString('en-GB', {
        hour: '2-digit',
        minute: '2-digit',
      });
      const item: LiveFeedbackItem = {
        id: `lfb_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        rosterEntryId: params.entry?.id || '',
        serviceName: params.serviceName.trim().slice(0, 120) || 'Live Service',
        date: params.date || nowIso.slice(0, 10),
        unitId: 'quality-control',
        mode: params.mode,
        chip: params.chip,
        label,
        note: (params.note || '').trim().slice(0, 240),
        timecodeLabel,
        senderUid: profile.uid,
        senderName: profile.displayName,
        status: 'sent',
        seenAtIso: '',
        seenByUid: '',
        seenByName: '',
        fixedAtIso: '',
        fixedByUid: '',
        fixedByName: '',
        createdAtIso: nowIso,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      setLiveFeedbackItems((prev) => [item, ...prev]);
      const store = readDutyPipelineLocalStore();
      writeDutyPipelineLocalStore({ liveFeedback: [item, ...store.liveFeedback] });

      if (isDeviceOffline()) {
        enqueueOfflineAction({
          type: 'live_feedback_send',
          entityKey: item.id,
          label: `Live feedback: ${label}`,
          payload: { item },
        });
      } else if (!isLocalPreview) {
        try {
          await setDoc(doc(db, 'liveFeedbackItems', item.id), {
            ...item,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } catch {
          // Local copy preserved
        }
      }

      // Tick QC checklist step 4 automatically
      if (params.entry) {
        await toggleDutyChecklistStep(params.entry, 'qc-step-4', true, { mode: params.mode });
      }

      // High-priority live notifications to Console team and QC lead
      void emitNotification({
        category: 'duty_reminder',
        title: `Live QC Alert (${params.mode === 'online' ? 'Online' : 'Onsite'}): ${label}`,
        body: `${profile.displayName} at ${timecodeLabel}${item.note ? ` — ${item.note}` : ''}`,
        audience: 'unit',
        targetUnitId: 'console',
        linkTab: 'rosters',
        relatedId: item.id,
      });
      void emitNotification({
        category: 'duty_reminder',
        title: `QC Live Feedback: ${label}`,
        body: `${profile.displayName} (${params.mode}) flagged ${label} during ${item.serviceName}.`,
        audience: 'leadership',
        targetUnitId: 'quality-control',
        linkTab: 'rosters',
        relatedId: item.id,
      });

      // Also feed into Recurring Issues Tracker (Action Points) so post-service reports & trends stay synced
      void submitActionItem({
        text: `[Live QC · ${params.mode === 'online' ? 'Online' : 'Onsite'}] ${label}${item.note ? `: ${item.note}` : ''}`,
        category: params.chip === 'stream_out_of_sync' || params.chip === 'stream_dropped' ? 'broadcast_stream' : 'audio_sound',
        equipmentTag: params.chip.includes('mic') ? 'Microphones' : params.chip.includes('stream') ? 'Livestream Feed' : 'FOH Console',
        eventLabel: item.serviceName,
        eventDate: item.date,
        eventType: 'service',
        unitId: 'console',
        severity: 'high',
        sourceType: 'quick_submit',
        isPublicToUnit: true,
      }).catch(() => undefined);

      return item;
    },
    [
      emitNotification,
      enqueueOfflineAction,
      isDeviceOffline,
      isLocalPreview,
      profile,
      submitActionItem,
      toggleDutyChecklistStep,
    ],
  );

  const updateLiveFeedbackStatus = useCallback(
    async (feedbackId: string, status: LiveFeedbackStatus): Promise<LiveFeedbackItem | null> => {
      if (!profile || !canRespondToLiveFeedback(profile)) {
        notify('error', 'Only Console team members or department leaders can mark live feedback Seen or Fixed.');
        return null;
      }
      const existing = liveFeedbackItems.find((f) => f.id === feedbackId);
      if (!existing) return null;
      const nowIso = new Date().toISOString();
      const updated: LiveFeedbackItem = {
        ...existing,
        status,
        seenAtIso: existing.seenAtIso || nowIso,
        seenByUid: existing.seenByUid || profile.uid,
        seenByName: existing.seenByName || profile.displayName,
        fixedAtIso: status === 'fixed' ? nowIso : existing.fixedAtIso,
        fixedByUid: status === 'fixed' ? profile.uid : existing.fixedByUid,
        fixedByName: status === 'fixed' ? profile.displayName : existing.fixedByName,
        updatedAt: nowIso,
      };
      setLiveFeedbackItems((prev) => prev.map((f) => (f.id === feedbackId ? updated : f)));
      const store = readDutyPipelineLocalStore();
      writeDutyPipelineLocalStore({
        liveFeedback: store.liveFeedback.map((f) => (f.id === feedbackId ? updated : f)),
      });

      if (isDeviceOffline()) {
        enqueueOfflineAction({
          type: 'live_feedback_status',
          entityKey: updated.id,
          label: `Live feedback ${status}: ${updated.label}`,
          payload: { item: updated },
        });
      } else if (!isLocalPreview) {
        try {
          await setDoc(
            doc(db, 'liveFeedbackItems', updated.id),
            { ...updated, updatedAt: serverTimestamp() },
            { merge: true },
          );
        } catch {
          // Local copy preserved
        }
      }

      if (existing.senderUid && existing.senderUid !== profile.uid) {
        void emitNotification({
          category: 'duty_reminder',
          title: `Console marked "${existing.label}" ${status === 'fixed' ? 'Fixed' : 'Seen'}`,
          body: `${profile.displayName} responded to your ${existing.timecodeLabel} live feedback.`,
          audience: 'user',
          targetUserId: existing.senderUid,
          targetUnitId: 'quality-control',
          linkTab: 'rosters',
          relatedId: updated.id,
        });
      }
      notify('success', `Marked "${existing.label}" as ${status === 'fixed' ? 'Fixed' : 'Seen'}.`);
      return updated;
    },
    [
      emitNotification,
      enqueueOfflineAction,
      isDeviceOffline,
      isLocalPreview,
      liveFeedbackItems,
      notify,
      profile,
    ],
  );

  const updatePipelineRecordingLink = useCallback(
    async (
      pipelineId: string,
      field: 'rawRecordingUrl' | 'draftUrl' | 'publishedUrl',
      url: string,
    ): Promise<RecordingPipeline | null> => {
      if (!profile) return null;
      const existing = recordingPipelines.find((p) => p.id === pipelineId);
      if (!existing) return null;
      const clean = url.trim().slice(0, 500);
      if (clean && !isValidExternalLink(clean)) {
        notify('error', 'Paste a valid link starting with https:// or http://.');
        return null;
      }
      const nowIso = new Date().toISOString();
      const labelMap = {
        rawRecordingUrl: 'Raw recording link',
        draftUrl: 'Edited draft link',
        publishedUrl: 'Published link',
      };
      const updated: RecordingPipeline = {
        ...existing,
        [field]: clean,
        history: [
          ...existing.history,
          {
            id: `log-${Date.now().toString(36)}`,
            fromStage: existing.stage,
            toStage: existing.stage,
            actorUid: profile.uid,
            actorName: profile.displayName,
            note: `Updated ${labelMap[field]}.`,
            atIso: nowIso,
          },
        ],
        updatedAt: nowIso,
      };
      await persistRecordingPipeline(updated, `Updated ${labelMap[field]}`);
      notify('success', `${labelMap[field]} saved.`);
      return updated;
    },
    [notify, persistRecordingPipeline, profile, recordingPipelines],
  );

  const startPipelineEditing = useCallback(
    async (pipelineId: string) => {
      if (!profile) return { ok: false, error: 'Sign in first.' };
      const existing = recordingPipelines.find((p) => p.id === pipelineId);
      if (!existing) return { ok: false, error: 'Pipeline not found.' };

      const gate = canEditorStartEditing(existing);
      if (!gate.allowed) {
        notify('error', gate.reason);
        return { ok: false, error: gate.reason };
      }

      const nowIso = new Date().toISOString();
      const updated: RecordingPipeline = {
        ...existing,
        editorUid: existing.editorUid || profile.uid,
        editorName: existing.editorName || profile.displayName,
        stage: 'editing',
        stageEnteredAtIso: nowIso,
        dueAtIso: computeNextDueIsoForStage('editing', nowIso, existing.date, existing.deadlines),
        history: [
          ...existing.history,
          {
            id: `log-${Date.now().toString(36)}`,
            fromStage: existing.stage,
            toStage: 'editing',
            actorUid: profile.uid,
            actorName: profile.displayName,
            note: 'Started editing (timestamps + raw recording link confirmed).',
            atIso: nowIso,
          },
        ],
        updatedAt: nowIso,
      };
      await persistRecordingPipeline(updated, `Editing started: ${existing.serviceName}`);
      notify('success', 'Editing started — checklist and pipeline updated.');
      return { ok: true, pipeline: updated };
    },
    [notify, persistRecordingPipeline, profile, recordingPipelines],
  );

  const submitPipelineDraftForReview = useCallback(
    async (pipelineId: string, draftUrl: string) => {
      if (!profile) return { ok: false, error: 'Sign in first.' };
      const existing = recordingPipelines.find((p) => p.id === pipelineId);
      if (!existing) return { ok: false, error: 'Pipeline not found.' };
      const cleanUrl = draftUrl.trim();
      if (!isValidExternalLink(cleanUrl)) {
        const msg = 'Paste a valid draft link (https://...) before submitting for reassessment.';
        notify('error', msg);
        return { ok: false, error: msg };
      }

      const nowIso = new Date().toISOString();
      const roundNumber = existing.reviewRounds.length + 1;
      const newRound = {
        roundNumber,
        draftUrl: cleanUrl,
        submittedAtIso: nowIso,
        submittedByUid: profile.uid,
        submittedByName: profile.displayName,
        reviewerRole: existing.reviewerRole,
        reviewerUid: existing.reviewerUid,
        reviewerName: existing.reviewerName,
        decision: 'pending' as const,
        notes: [],
        decidedAtIso: '',
      };

      const updated: RecordingPipeline = {
        ...existing,
        draftUrl: cleanUrl,
        stage: 'sent_for_reassessment',
        reviewRounds: [...existing.reviewRounds, newRound],
        stageEnteredAtIso: nowIso,
        dueAtIso: computeNextDueIsoForStage('sent_for_reassessment', nowIso, existing.date, existing.deadlines),
        history: [
          ...existing.history,
          {
            id: `log-${Date.now().toString(36)}`,
            fromStage: existing.stage,
            toStage: 'sent_for_reassessment',
            actorUid: profile.uid,
            actorName: profile.displayName,
            note: `Submitted draft round ${roundNumber} for reassessment.`,
            atIso: nowIso,
          },
        ],
        updatedAt: nowIso,
      };
      await persistRecordingPipeline(updated, `Draft round ${roundNumber} sent for review`);

      // Tick editor step 3 & 4
      const editorRoster = rosterEntries.find(
        (r) =>
          r.date === existing.date &&
          (r.dutyTypeId === DUTY_TYPE_ID_AUDIO_EDITOR || /audio\s*edit|editor/i.test(r.dutyRole)),
      );
      if (editorRoster) {
        await toggleDutyChecklistStep(editorRoster, 'ed-step-3', true);
        await toggleDutyChecklistStep(editorRoster, 'ed-step-4', true, { linkUrl: cleanUrl });
      }

      const targetUnit: UnitSlug =
        existing.reviewerRole === 'quality_control' ? 'quality-control' : 'audio-editing';
      void emitNotification({
        category: 'duty_assigned',
        title: `Draft ready for review (Round ${roundNumber})`,
        body: `${profile.displayName} sent the edited draft for ${existing.serviceName} (${existing.date}).`,
        audience: existing.reviewerRole === 'quality_control' ? 'unit' : 'leadership',
        targetUnitId: targetUnit,
        linkTab: 'rosters',
        relatedId: updated.id,
      });

      notify('success', `Draft (Round ${roundNumber}) sent for reassessment.`);
      return { ok: true, pipeline: updated };
    },
    [
      emitNotification,
      notify,
      persistRecordingPipeline,
      profile,
      recordingPipelines,
      rosterEntries,
      toggleDutyChecklistStep,
    ],
  );

  const submitPipelineReviewDecision = useCallback(
    async (params: {
      pipelineId: string;
      decision: 'approved' | 'changes_requested';
      notes: PipelineReviewNote[];
    }) => {
      if (!profile) return { ok: false, error: 'Sign in first.' };
      const existing = recordingPipelines.find((p) => p.id === params.pipelineId);
      if (!existing) return { ok: false, error: 'Pipeline not found.' };
      if (!canReviewPipeline(profile, existing)) {
        const msg = 'Your role is not assigned as reviewer for this pipeline.';
        notify('error', msg);
        return { ok: false, error: msg };
      }

      const nowIso = new Date().toISOString();
      const nextRounds =
        existing.reviewRounds.length > 0
          ? existing.reviewRounds.map((round, idx) =>
              idx === existing.reviewRounds.length - 1
                ? {
                    ...round,
                    reviewerUid: profile.uid,
                    reviewerName: profile.displayName,
                    decision: params.decision,
                    notes: params.notes,
                    decidedAtIso: nowIso,
                  }
                : round,
            )
          : [
              {
                roundNumber: 1,
                draftUrl: existing.draftUrl,
                submittedAtIso: existing.stageEnteredAtIso,
                submittedByUid: existing.editorUid,
                submittedByName: existing.editorName,
                reviewerRole: existing.reviewerRole,
                reviewerUid: profile.uid,
                reviewerName: profile.displayName,
                decision: params.decision,
                notes: params.notes,
                decidedAtIso: nowIso,
              },
            ];

      const nextStage: RecordingPipelineStage =
        params.decision === 'approved' ? 'approved' : 'changes_requested';

      const updated: RecordingPipeline = {
        ...existing,
        reviewerUid: profile.uid,
        reviewerName: profile.displayName,
        stage: nextStage,
        reviewRounds: nextRounds,
        stageEnteredAtIso: nowIso,
        dueAtIso: computeNextDueIsoForStage(nextStage, nowIso, existing.date, existing.deadlines),
        history: [
          ...existing.history,
          {
            id: `log-${Date.now().toString(36)}`,
            fromStage: existing.stage,
            toStage: nextStage,
            actorUid: profile.uid,
            actorName: profile.displayName,
            note:
              params.decision === 'approved'
                ? `Approved round ${nextRounds.length}.`
                : `Requested changes (${params.notes.length} note${params.notes.length === 1 ? '' : 's'}).`,
            atIso: nowIso,
          },
        ],
        updatedAt: nowIso,
      };
      await persistRecordingPipeline(
        updated,
        params.decision === 'approved' ? 'Draft approved' : 'Changes requested',
      );

      if (existing.editorUid) {
        void emitNotification({
          category: 'duty_assigned',
          title:
            params.decision === 'approved'
              ? `Edit approved: ${existing.serviceName}`
              : `Changes requested: ${existing.serviceName}`,
          body:
            params.decision === 'approved'
              ? `${profile.displayName} approved your draft. Ready for final publish.`
              : `${profile.displayName} added ${params.notes.length} review note${params.notes.length === 1 ? '' : 's'} for your final edit.`,
          audience: 'user',
          targetUserId: existing.editorUid,
          targetUnitId: 'audio-editing',
          linkTab: 'rosters',
          relatedId: updated.id,
        });
      }

      notify(
        'success',
        params.decision === 'approved'
          ? 'Draft approved — editor notified to publish.'
          : 'Changes requested — review notes sent back to the editor.',
      );
      return { ok: true, pipeline: updated };
    },
    [emitNotification, notify, persistRecordingPipeline, profile, recordingPipelines],
  );

  const startPipelineFinalEdit = useCallback(
    async (pipelineId: string): Promise<RecordingPipeline | null> => {
      if (!profile) return null;
      const existing = recordingPipelines.find((p) => p.id === pipelineId);
      if (!existing) return null;
      const nowIso = new Date().toISOString();
      const updated: RecordingPipeline = {
        ...existing,
        stage: 'final_edit',
        stageEnteredAtIso: nowIso,
        dueAtIso: computeNextDueIsoForStage('final_edit', nowIso, existing.date, existing.deadlines),
        history: [
          ...existing.history,
          {
            id: `log-${Date.now().toString(36)}`,
            fromStage: existing.stage,
            toStage: 'final_edit',
            actorUid: profile.uid,
            actorName: profile.displayName,
            note: 'Working on final edit.',
            atIso: nowIso,
          },
        ],
        updatedAt: nowIso,
      };
      await persistRecordingPipeline(updated, `Final edit: ${existing.serviceName}`);
      return updated;
    },
    [persistRecordingPipeline, profile, recordingPipelines],
  );

  const publishPipelineMessage = useCallback(
    async (pipelineId: string, publishedUrl: string) => {
      if (!profile) return { ok: false, error: 'Sign in first.' };
      const existing = recordingPipelines.find((p) => p.id === pipelineId);
      if (!existing) return { ok: false, error: 'Pipeline not found.' };
      const cleanUrl = publishedUrl.trim();
      if (!isValidExternalLink(cleanUrl)) {
        const msg = 'Paste the published message link (https://...) before confirming publish.';
        notify('error', msg);
        return { ok: false, error: msg };
      }

      const nowIso = new Date().toISOString();
      const updated: RecordingPipeline = {
        ...existing,
        publishedUrl: cleanUrl,
        stage: 'published',
        stageEnteredAtIso: nowIso,
        dueAtIso: nowIso,
        history: [
          ...existing.history,
          {
            id: `log-${Date.now().toString(36)}`,
            fromStage: existing.stage,
            toStage: 'published',
            actorUid: profile.uid,
            actorName: profile.displayName,
            note: `Published message: ${cleanUrl}`,
            atIso: nowIso,
          },
        ],
        updatedAt: nowIso,
      };
      await persistRecordingPipeline(updated, `Published ${existing.serviceName}`);

      // Complete editor checklist steps 5 & 6
      const editorRoster = rosterEntries.find(
        (r) =>
          r.date === existing.date &&
          (r.dutyTypeId === DUTY_TYPE_ID_AUDIO_EDITOR || /audio\s*edit|editor/i.test(r.dutyRole)),
      );
      if (editorRoster) {
        await toggleDutyChecklistStep(editorRoster, 'ed-step-5', true);
        await toggleDutyChecklistStep(editorRoster, 'ed-step-6', true, { linkUrl: cleanUrl });
      }

      void emitNotification({
        category: 'announcement',
        title: `Message published: ${existing.serviceName}`,
        body: `${profile.displayName} published the final message for ${existing.date}.`,
        audience: 'unit',
        targetUnitId: 'audio-editing',
        linkTab: 'rosters',
        relatedId: updated.id,
      });
      notify('success', `Published "${existing.serviceName}" — pipeline complete!`);
      return { ok: true, pipeline: updated };
    },
    [
      emitNotification,
      notify,
      persistRecordingPipeline,
      profile,
      recordingPipelines,
      rosterEntries,
      toggleDutyChecklistStep,
    ],
  );

  const updatePipelineDeadlines = useCallback(
    async (
      pipelineId: string,
      deadlines: PipelineStageDeadlines,
      reviewerRole?: PipelineReviewerRole,
    ): Promise<RecordingPipeline | null> => {
      if (!profile) return null;
      const existing = recordingPipelines.find((p) => p.id === pipelineId);
      if (!existing) return null;
      const nowIso = new Date().toISOString();
      const updated: RecordingPipeline = {
        ...existing,
        deadlines,
        reviewerRole: reviewerRole ?? existing.reviewerRole,
        dueAtIso: computeNextDueIsoForStage(existing.stage, existing.stageEnteredAtIso, existing.date, deadlines),
        history: [
          ...existing.history,
          {
            id: `log-${Date.now().toString(36)}`,
            fromStage: existing.stage,
            toStage: existing.stage,
            actorUid: profile.uid,
            actorName: profile.displayName,
            note: 'Adjusted stage deadlines / reviewer settings.',
            atIso: nowIso,
          },
        ],
        updatedAt: nowIso,
      };
      await persistRecordingPipeline(updated, 'Updated pipeline deadlines');
      notify('success', 'Service pipeline deadlines updated.');
      return updated;
    },
    [notify, persistRecordingPipeline, profile, recordingPipelines],
  );

  const updateGlobalPipelineDeadlines = useCallback(
    async (deadlines: PipelineStageDeadlines) => {
      if (!profile || (profile.role !== 'admin' && profile.role !== 'hod')) {
        notify('error', 'Only Admin or HOD can edit global stage target times.');
        return;
      }
      setPipelineDeadlineDefaults(deadlines);
      writeDutyPipelineLocalStore({ deadlines });
      if (!isLocalPreview && !isDeviceOffline()) {
        try {
          await setDoc(doc(db, 'pipelineSettings', 'default'), {
            ...deadlines,
            updatedBy: profile.uid,
            updatedAt: serverTimestamp(),
          });
        } catch {
          // Local copy kept
        }
      }
      notify('success', 'Saved default pipeline stage target times.');
    },
    [isDeviceOffline, isLocalPreview, notify, profile],
  );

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
      dutyRoles,
      rosterEntries,
      dutySwaps,
      rosterAuditLogs,
      sops,
      rules,
      tasks,
      unitKpis,
      hodKpis,
      announcements: visibleAnnouncements,
      leaderNotes,
      checkInSessions,
      attendanceRecords,
      memberAvailability,
      postServiceReports,
      trainingCompetencies,
      memberTrainingProgress,
      shoutOuts,
      shoutOutSuggestions,
      celebratingShoutOut,
      actionItems,
      myAuthoredActionItemIds,
      pendingVerificationItems,
      quickSubmitOpen,
      setQuickSubmitOpen,
      isOnline,
      offlineQueue,
      isSyncingOfflineQueue,
      lastSyncedOfflineCount,
      offlineConflicts,
      notifications,
      readNotificationIds,
      unreadNotificationCount,
      mutedNotificationCategories,
      browserPushEnabled,
      fcmDeviceTokenCount: privateInfo?.fcmTokens?.length ?? 0,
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
      saveDutyRole,
      deleteDutyRole,
      saveRosterEntry,
      saveRosterEntriesBatch,
      deleteRosterEntry,
      respondToDutyAssignment,
      requestDutySwap,
      reviewDutySwap,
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
      sendTestPushNotification,
      toggleTaskDone,
      saveSyncStepsToChecklist,
      saveServiceSchedule,
      deleteServiceSchedule,
      seedPhase2SampleData,
      submitSyncFeedback,
      logSyncUnanswered,
      resolveSyncUnanswered,
      updateSyncDailyLimit,
      startOrGetCheckInSession,
      closeCheckInSession,
      recordAttendanceCheckIn,
      nudgeMissingMember,
      saveMemberAvailability,
      submitPostServiceReport,
      updateMemberCompetencyLevel,
      requestCompetencySignOff,
      dismissShoutOutSuggestion,
      sendShoutOut,
      toggleShoutOutLike,
      toggleShoutOutFeatured,
      deleteShoutOut,
      dismissCelebratingShoutOut,
      dismissOfflineConflict,
      syncOfflineQueueNow,
      submitActionItem,
      updateActionItem,
      respondToActionVerification,
      toggleActionItemMeToo,
      linkActionItemsAsSameIssue,
      submitMeetingActionItemsBatch,
      packingTemplates,
      packingRuns,
      packingItemLibrary,
      packingPersonalReminders,
      rosterSection,
      setRosterSection,
      selectedPackingTemplateId,
      setSelectedPackingTemplateId,
      packingUnitFilter,
      setPackingUnitFilter,
      openPackingSection,
      createPackingTemplate,
      updatePackingTemplate,
      restorePackingTemplateVersion,
      duplicatePackingTemplate,
      deletePackingTemplate,
      startOrGetPackingRun,
      togglePackingRunItemTick,
      assignPackingRunItems,
      completePackingRunSignOff,
      recordPackDownOutcome,
      upsertPersonalPackingReminder,
      renamePackingLibraryItem,
      mergePackingLibraryItems,
      archivePackingLibraryItem,
      dutyTypes,
      dutyChecklistRuns,
      timestampSessions,
      liveFeedbackItems,
      recordingPipelines,
      pipelineDeadlineDefaults,
      saveDutyType,
      deleteDutyType,
      acknowledgeDutyChecklist,
      toggleDutyChecklistStep,
      nudgeUnacknowledgedDuty,
      saveTimestampSession,
      sendTimestampsToEditor,
      markTimestampsReceivedByEditor,
      sendLiveFeedback,
      updateLiveFeedbackStatus,
      updatePipelineRecordingLink,
      startPipelineEditing,
      submitPipelineDraftForReview,
      submitPipelineReviewDecision,
      startPipelineFinalEdit,
      publishPipelineMessage,
      updatePipelineDeadlines,
      updateGlobalPipelineDeadlines,
    }),
    [
      acknowledgeDutyChecklist,
      actionFeedback,
      actionItems,
      addLeaderMemberNote,
      archivePackingLibraryItem,
      assignPackingRunItems,
      attendanceRecords,
      authError,
      authReady,
      authTransitioning,
      browserPushEnabled,
      celebratingShoutOut,
      checkInSessions,
      clearFeedback,
      closeCheckInSession,
      closeTour,
      completeAppTour,
      completeOnboarding,
      completePackingRunSignOff,
      confirmOrReassignMemberUnit,
      createAnnouncement,
      createPackingTemplate,
      deleteAnnouncement,
      deleteDutyRole,
      deleteDutyType,
      deleteKpi,
      deleteLeaderMemberNote,
      deletePackingTemplate,
      deleteRosterEntry,
      deleteRuleDoc,
      deleteServiceSchedule,
      deleteShoutOut,
      deleteSop,
      directory,
      dismissCelebratingShoutOut,
      dismissOfflineConflict,
      dismissShoutOutSuggestion,
      duplicatePackingTemplate,
      dutyChecklistRuns,
      dutyRoles,
      dutySwaps,
      dutyTypes,
      firebaseUser,
      hodKpis,
      initializeUnitsInFirestore,
      inviteOrAddMember,
      invites,
      isLocalPreview,
      isOnline,
      isSyncingOfflineQueue,
      lastSyncedOfflineCount,
      leaderNotes,
      linkActionItemsAsSameIssue,
      liveFeedbackItems,
      loading,
      logSyncUnanswered,
      markAllNotificationsRead,
      markNotificationRead,
      markTimestampsReceivedByEditor,
      memberAvailability,
      memberDetailsByUid,
      memberTrainingProgress,
      mergePackingLibraryItems,
      ministryContent,
      mutedNotificationCategories,
      myAuthoredActionItemIds,
      myMemberDetails,
      notifications,
      notify,
      nudgeMissingMember,
      nudgeUnacknowledgedDuty,
      offlineConflicts,
      offlineQueue,
      openPackingSection,
      openTour,
      packingItemLibrary,
      packingPersonalReminders,
      packingRuns,
      packingTemplates,
      packingUnitFilter,
      pendingVerificationItems,
      pipelineDeadlineDefaults,
      postServiceReports,
      previewConfig.nowMs,
      privateInfo,
      profile,
      publishPipelineMessage,
      quickSubmitOpen,
      quickUpdateKpiValue,
      readNotificationIds,
      recordAttendanceCheckIn,
      recordPackDownOutcome,
      recordingPipelines,
      refreshWorkspaceData,
      renamePackingLibraryItem,
      requestBrowserPushPermission,
      requestCompetencySignOff,
      requestDutySwap,
      resolveSyncUnanswered,
      respondToActionVerification,
      respondToDutyAssignment,
      restorePackingTemplateVersion,
      revalidateWorkspaceQuietly,
      reviewDutySwap,
      rosterAuditLogs,
      rosterEntries,
      rosterSection,
      rules,
      saveDutyRole,
      saveDutyType,
      saveKpi,
      saveMemberAvailability,
      saveMemberDetails,
      saveMinistryContent,
      saveOnboardingProgress,
      saveRosterEntriesBatch,
      saveRosterEntry,
      saveRuleDoc,
      saveServiceSchedule,
      saveSop,
      saveSyncStepsToChecklist,
      saveTimestampSession,
      seedPhase2SampleData,
      selectInitialUnit,
      selectedPackingTemplateId,
      sendLiveFeedback,
      sendShoutOut,
      sendTestPushNotification,
      sendTimestampsToEditor,
      services,
      servicesInitializedInDb,
      shoutOutSuggestions,
      shoutOuts,
      signInWithGoogle,
      signOutUser,
      sops,
      startOrGetCheckInSession,
      startOrGetPackingRun,
      startPipelineEditing,
      startPipelineFinalEdit,
      submitActionItem,
      submitMeetingActionItemsBatch,
      submitPipelineDraftForReview,
      submitPipelineReviewDecision,
      submitPostServiceReport,
      submitSyncFeedback,
      syncDailyLimit,
      syncFeedback,
      syncOfflineQueueNow,
      syncUnanswered,
      tasks,
      timestampSessions,
      toggleActionItemMeToo,
      toggleArchiveKpi,
      toggleDutyChecklistStep,
      toggleMemberActive,
      toggleNotificationCategoryMute,
      togglePackingRunItemTick,
      toggleShoutOutFeatured,
      toggleShoutOutLike,
      toggleTaskDone,
      tourOpen,
      trainingCompetencies,
      unitKpis,
      units,
      unitsInitializedInDb,
      unreadNotificationCount,
      updateActionItem,
      updateGlobalPipelineDeadlines,
      updateLiveFeedbackStatus,
      updateMemberAccess,
      updateMemberCompetencyLevel,
      updateOwnPhoto,
      updateOwnProfile,
      updatePackingTemplate,
      updatePipelineDeadlines,
      updatePipelineRecordingLink,
      updateSyncDailyLimit,
      updateUnitDetails,
      upsertPersonalPackingReminder,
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
