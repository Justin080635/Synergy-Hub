export type UserRole = 'admin' | 'hod' | 'unit_head' | 'member';

export type UnitSlug =
  | 'console'
  | 'maintenance-electrical'
  | 'audio-editing'
  | 'quality-control';

export type AssignableUnitId = '' | UnitSlug;
export type SopUnitScope = 'all' | UnitSlug;

export type KpiOwnerLevel = 'hod' | 'unit';
export type KpiVisibility = 'leadership' | 'unit';
export type RuleCategory = 'department_rule' | 'code_of_conduct';
export type InviteStatus = 'pending' | 'claimed' | 'revoked';

export type NavTabId =
  | 'dashboard'
  | 'actions'
  | 'admin'
  | 'rosters'
  | 'library'
  | 'units'
  | 'kpis'
  | 'settings'
  | 'team'
  | 'account';

export type AdminSubTabId =
  | 'overview'
  | 'rosters'
  | 'library'
  | 'kpis'
  | 'members'
  | 'content'
  | 'sync';

export type NotificationCategory =
  | 'duty_assigned'
  | 'duty_reminder'
  | 'announcement'
  | 'unit_confirmed'
  | 'kpi_updated'
  | 'action_verify';

export type NotificationAudience = 'user' | 'unit' | 'all' | 'leadership';

export interface UserProfile {
  uid: string;
  displayName: string;
  photoURL: string;
  role: UserRole;
  unitId: AssignableUnitId;
  memberCode: string;
  onboardingComplete: boolean;
  onboardingStep?: number;
  rulesAcknowledged: boolean;
  unitConfirmed?: boolean;
  tourCompleted?: boolean;
  isActive?: boolean;
  mutedNotificationCategories?: NotificationCategory[];
  createdAt: unknown;
  updatedAt: unknown;
}

export interface MinistryUnitCopy {
  summary: string;
  details: string;
}

export interface MinistryContent {
  id: 'default';
  welcomeMessage: string;
  visionTitle: string;
  visionBody: string;
  missionTitle: string;
  missionBody: string;
  unitCopy: Record<UnitSlug, MinistryUnitCopy>;
  updatedBy?: string;
  updatedAt?: unknown;
}

export interface OfflineIdCardSnapshot {
  uid: string;
  displayName: string;
  photoURL: string;
  memberCode: string;
  unitId: AssignableUnitId;
  unitName: string;
  role: UserRole;
  unitConfirmed: boolean;
  qrPayload: string;
  savedAt: string;
}

export interface MemberVerificationRecord {
  memberCode: string;
  uid: string;
  displayName: string;
  unitId: AssignableUnitId;
  unitName: string;
  status: 'active' | 'pending';
  updatedAt?: unknown;
}

export interface AppTourStep {
  id: string;
  targetSelector: string;
  mobileTargetSelector?: string;
  title: string;
  description: string;
  sampleQuestion?: string;
}

export interface UserPrivateInfo {
  uid: string;
  email: string;
  phone: string;
  fcmTokens?: string[];
  updatedAt: unknown;
}

export type MemberType = '' | 'student' | 'professional';

export interface MemberBirthday {
  day: number; // 1..31, or 0 when unset
  month: number; // 1..12, or 0 when unset
  year?: number | null; // optional 1920..2025
}

export interface MemberDetails {
  uid: string;
  unitId: AssignableUnitId;
  preferredName: string;
  birthdayDay: number;
  birthdayMonth: number;
  birthdayYear: number; // 0 when omitted
  memberType: MemberType;
  academicDepartment: string;
  course: string;
  level: string;
  hostel: string;
  hobbies: string[];
  skills: string[];
  updatedAt: unknown;
}

export interface MemberInvite {
  id: string;
  displayName: string;
  email: string;
  role: UserRole;
  unitId: AssignableUnitId;
  memberUid: string;
  status: InviteStatus;
  invitedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MinistryUnit {
  id: UnitSlug;
  name: string;
  slug: UnitSlug;
  description: string;
  leadUserId: string;
  leadName: string;
  standardSetupMinutesBefore: number;
  packingVenueDefault: string;
  createdAt?: unknown;
  updatedAt?: unknown;
  isPersisted?: boolean;
}

export interface ServiceSchedule {
  id: string;
  name: string;
  dayOfWeek: number; // 0 = Sunday .. 6 = Saturday
  startTime: string; // "HH:mm" in Africa/Lagos
  setupDayOfWeek: number; // 0 = Sunday .. 6 = Saturday
  setupTime: string; // "HH:mm" in Africa/Lagos
  timezone: 'Africa/Lagos';
  isActive: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type RosterEventType = 'service' | 'rehearsal' | 'setup';

export type DutyConfirmationStatus = 'pending' | 'confirmed' | 'declined';

export type DutySwapStatus = 'pending' | 'approved' | 'rejected' | 'cancelled';

export type RosterAuditAction =
  | 'role_created'
  | 'role_updated'
  | 'role_deleted'
  | 'duty_assigned'
  | 'duty_updated'
  | 'duty_deleted'
  | 'week_copied'
  | 'duty_confirmed'
  | 'duty_declined'
  | 'swap_requested'
  | 'swap_approved'
  | 'swap_rejected';

export interface DutyRole {
  id: string;
  unitId: UnitSlug;
  name: string;
  description: string;
  linkedSopId: string;
  linkedSopSection: string;
  requiredSkills: string[];
  peopleNeeded: number;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface RosterEntry {
  id: string;
  date: string; // YYYY-MM-DD in Africa/Lagos
  serviceName: string;
  eventType?: RosterEventType;
  unitId: UnitSlug;
  dutyRoleId?: string;
  dutyRole: string;
  dutyTypeId?: string;
  dutyMode?: 'onsite' | 'online';
  assignedUserId: string;
  assignedUserName: string;
  backupUserId?: string;
  backupUserName?: string;
  confirmationStatus?: DutyConfirmationStatus;
  declineReason?: string;
  respondedAt?: unknown;
  packingItems: string[];
  packingTime: string; // e.g. "14:00"
  packingVenue: string;
  setupLocation: string;
  setupTime: string; // e.g. "15:00"
  notes: string;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface DutySwapRequest {
  id: string;
  rosterEntryId: string;
  unitId: UnitSlug;
  serviceName: string;
  date: string;
  dutyRole: string;
  requesterUserId: string;
  requesterUserName: string;
  targetUserId: string;
  targetUserName: string;
  reason: string;
  status: DutySwapStatus;
  reviewedBy: string;
  reviewedByName: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface RosterAuditLog {
  id: string;
  unitId: UnitSlug;
  action: RosterAuditAction;
  targetType: 'duty_role' | 'roster_entry' | 'duty_swap';
  targetId: string;
  summary: string;
  actorUid: string;
  actorName: string;
  actorRole: UserRole;
  createdAt?: unknown;
}

export interface SopRecord {
  id: string;
  title: string;
  unitId: SopUnitScope;
  version: string;
  summary: string;
  fileUrl: string;
  fileName: string;
  storagePath?: string;
  extractedText: string;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface RuleRecord {
  id: string;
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
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TaskItem {
  id: string;
  title: string;
  description: string;
  unitId: UnitSlug;
  assignedUserId: string;
  dueTime: string;
  done: boolean;
  rosterEntryId: string;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type KpiPeriodPreset = 'weekly' | 'monthly' | 'quarterly';

export interface KpiHistoryEntry {
  value: string;
  date: string; // YYYY-MM-DD
}

export interface KpiRecord {
  id: string;
  title: string;
  description: string;
  target: string;
  currentValue: string;
  unitOfMeasure: string;
  ownerLevel: KpiOwnerLevel;
  ownerName?: string;
  unitId: AssignableUnitId;
  visibility: KpiVisibility;
  period: string;
  history?: KpiHistoryEntry[];
  isArchived?: boolean;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type AnnouncementTargetUnit = 'all' | UnitSlug;

export interface AnnouncementRecord {
  id: string;
  title: string;
  message: string;
  targetUnits: AnnouncementTargetUnit[];
  eventDate?: string; // optional YYYY-MM-DD
  authorId: string;
  authorName: string;
  authorRole: UserRole;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface LeaderMemberNote {
  id: string;
  memberId: string;
  unitId: UnitSlug;
  content: string;
  authorId: string;
  authorName: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AppNotification {
  id: string;
  category: NotificationCategory;
  title: string;
  body: string;
  audience: NotificationAudience;
  recipientUserId: string;
  targetUnitId: '' | 'all' | UnitSlug;
  linkTab?: NavTabId;
  isComputed?: boolean;
  createdBy: string;
  createdAt?: unknown;
}

export type MemberChecklistStatus = 'done' | 'in_progress' | 'not_started';

export interface MemberReadinessItem {
  member: UserProfile;
  status: MemberChecklistStatus;
  completedTasks: number;
  totalTasks: number;
  assignedDutiesCount: number;
  recentCompletionPercent: number;
}

export interface UnitReadinessSummary {
  unitId: UnitSlug;
  serviceName: string;
  serviceDateIso: string;
  totalDuties: number;
  assignedDuties: number;
  unassignedDuties: number;
  unassignedEntries: RosterEntry[];
  coverageMessage: string;
  completedMembersCount: number;
  inProgressMembersCount: number;
  notStartedMembersCount: number;
  totalMembersCount: number;
  readinessPercent: number;
  members: MemberReadinessItem[];
}

export interface FourUnitOversightCard {
  unit: MinistryUnit;
  confirmedMembersCount: number;
  pendingMembersCount: number;
  readinessPercent: number;
  avgKpiProgressPercent: number;
  activeKpiCount: number;
  assignedDutiesCount: number;
  unassignedDutiesCount: number;
  completedChecklistMembers: number;
  totalChecklistMembers: number;
}

export interface WeeklyUnitKpiMovement {
  id: string;
  title: string;
  currentValue: string;
  target: string;
  percent: number;
  direction: 'up' | 'down' | 'flat';
  deltaLabel: string;
}

export interface WeeklyUnitReport {
  unitId: UnitSlug;
  unitName: string;
  leadName: string;
  readinessPercent: number;
  assignedDuties: number;
  unassignedDuties: number;
  completedChecklistTasks: number;
  totalChecklistTasks: number;
  avgKpiProgressPercent: number;
  kpiMovements: WeeklyUnitKpiMovement[];
}

export interface PermissionMatrixRow {
  capability: string;
  admin: string;
  hod: string;
  unit_head: string;
  member: string;
}

export interface ParsedRosterDraftRow {
  tempId: string;
  date: string;
  serviceName: string;
  serviceTime?: string;
  eventType?: RosterEventType;
  unitId: AssignableUnitId;
  rawUnitLabel: string;
  dutyRole: string;
  dutyTypeId?: string;
  dutyMode?: 'onsite' | 'online';
  personTitle?: string;
  rawMemberName: string;
  assignedUserId: string;
  assignedUserName: string;
  assignedUserPhotoURL?: string;
  matchConfidence: 'exact' | 'partial' | 'unmatched';
  matchScorePercent?: number;
  isOpenSlot?: boolean;
  groupLabel?: string;
  expectedWeekday?: number | null;
  sourceLine?: string;
  packingItems: string[];
  packingTime: string;
  packingVenue: string;
  setupLocation: string;
  setupTime: string;
  setupDayLabel?: string;
  notes: string;
  validationWarnings?: string[];
  crossRosterResolution?: 'pending' | 'keep_both';
}

export interface SavedRosterDraft {
  id: string;
  title: string;
  sourceMode: 'paste' | 'manual' | 'upload';
  rawText: string;
  unitId: AssignableUnitId;
  detectedDutyRoleName: string;
  month: number | null;
  year: number | null;
  rows: ParsedRosterDraftRow[];
  unreadableLines: { lineNumber: number; text: string; reason: string }[];
  savedAtIso: string;
}

export type SyncSourceKind =
  | 'roster'
  | 'sop'
  | 'rule'
  | 'service'
  | 'task'
  | 'unit_kpi'
  | 'hod_kpi'
  | 'unit_coverage'
  | 'action_item'
  | 'packing_template';

export interface SyncSourceRef {
  id: string;
  kind: SyncSourceKind;
  label: string;
  subtitle?: string;
  targetTab: NavTabId;
  targetItemId: string;
  unitId?: AssignableUnitId | 'all';
  detailTitle: string;
  detailMeta: string;
  detailBody: string;
  detailBullets?: string[];
  fileUrl?: string;
}

export interface SyncContextItem {
  id: string;
  kind: SyncSourceKind;
  label: string;
  content: string;
}

export interface SyncHistoryTurn {
  role: 'user' | 'assistant';
  text: string;
}

export type SyncBlockType =
  | 'steps'
  | 'packing'
  | 'schedule'
  | 'person_duty'
  | 'kpi'
  | 'contact'
  | 'warning'
  | 'action_items'
  | 'text';

export interface SyncStepItem {
  id: string;
  number: number;
  text: string;
  time?: string;
  whyItMatters?: string;
  sourceSopTitle?: string;
  sourceSopVersion?: string;
  sourceId?: string;
  safety?: boolean;
}

export interface SyncStepsBlock {
  type: 'steps';
  title: string;
  eventLabel?: string;
  eventKey?: string;
  sourceSopTitle?: string;
  sourceSopVersion?: string;
  sourceId?: string;
  steps: SyncStepItem[];
}

export interface SyncPackingBlock {
  type: 'packing';
  title: string;
  items: string[];
  assignedTo: string;
  packingTime: string;
  packingVenue: string;
  setupLocation?: string;
  sourceId?: string;
  templateId?: string;
  doNotBring?: string[];
  rememberNotes?: string[];
  containers?: string[];
}

export interface SyncScheduleTimelineItem {
  label: string;
  dayLabel: string;
  targetIsoMs?: number;
  fallbackTimeLeft?: string;
  location?: string;
  highlight?: boolean;
}

export interface SyncScheduleBlock {
  type: 'schedule';
  title: string;
  items: SyncScheduleTimelineItem[];
  sourceId?: string;
}

export interface SyncPersonDutyBlock {
  type: 'person_duty';
  name: string;
  unitId?: string;
  unitName: string;
  dutyRole: string;
  serviceName: string;
  dateIso: string;
  setupTime: string;
  targetIsoMs?: number;
  fallbackTimeLeft?: string;
  location: string;
  notes?: string;
  sourceId?: string;
}

export interface SyncKpiBlock {
  type: 'kpi';
  title: string;
  currentValue: string;
  target: string;
  percent: number;
  period?: string;
  unitName?: string;
  ownerLevel?: KpiOwnerLevel;
  description?: string;
  sourceId?: string;
}

export interface SyncContactBlock {
  type: 'contact';
  name: string;
  roleLabel?: string;
  unitId?: string;
  unitName: string;
  note?: string;
  messageText?: string;
  contactEmail?: string;
}

export interface SyncWarningBlock {
  type: 'warning';
  title: string;
  body: string;
  sourceId?: string;
}

export interface SyncActionItemRow {
  id: string;
  text: string;
  unitId: UnitSlug;
  unitName: string;
  status: ActionItemStatus;
  severity: ActionItemSeverity;
  categoryLabel: string;
  equipmentTag?: string;
  ownerName?: string;
  dueDate?: string;
  ageLabel: string;
  repeatSummary?: string;
  sourceId?: string;
}

export interface SyncActionItemsBlock {
  type: 'action_items';
  title: string;
  subtitle?: string;
  items: SyncActionItemRow[];
  sourceId?: string;
}

export interface SyncTextBlock {
  type: 'text';
  body: string;
}

export type SyncReplyBlock =
  | SyncStepsBlock
  | SyncPackingBlock
  | SyncScheduleBlock
  | SyncPersonDutyBlock
  | SyncKpiBlock
  | SyncContactBlock
  | SyncWarningBlock
  | SyncActionItemsBlock
  | SyncTextBlock;

export interface SyncClarification {
  prompt: string;
  options: string[];
}

export interface SyncStructuredReply {
  intro: string;
  blocks: SyncReplyBlock[];
  followUps: string[];
  clarification?: SyncClarification | null;
  citedSourceIds: string[];
  unanswered: boolean;
}

export interface SyncChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  intro?: string;
  blocks?: SyncReplyBlock[];
  followUps?: string[];
  clarification?: SyncClarification | null;
  sources?: SyncSourceRef[];
  unanswered?: boolean;
  rating?: 'up' | 'down' | null;
  cached?: boolean;
  createdAt: string;
}

export interface SyncConfig {
  id: 'default';
  dailyLimitPerUser: number;
  updatedBy: string;
  updatedAt?: unknown;
}

export interface SyncFeedbackRecord {
  id: string;
  userId: string;
  userName: string;
  userRole: UserRole;
  unitId: AssignableUnitId;
  question: string;
  answer: string;
  rating: 'up' | 'down';
  sourceLabels: string[];
  createdAt?: unknown;
}

export interface SyncUnansweredRecord {
  id: string;
  userId: string;
  userName: string;
  userRole: UserRole;
  unitId: AssignableUnitId;
  question: string;
  resolved: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SyncQuotaStatus {
  used: number;
  limit: number;
  remaining: number;
  dateKey: string;
}

// ---------------------------------------------------------------------------
// Feature Batch A: QR Check-In, Availability Calendar, and Post-Service Reports
// ---------------------------------------------------------------------------

export type CheckInMethod = 'leader_scan' | 'event_qr' | 'manual';

export type AttendancePunctuality = 'early' | 'on_time' | 'late';

export interface CheckInSession {
  id: string;
  unitScope: 'all' | UnitSlug;
  serviceName: string;
  eventType: RosterEventType;
  eventDate: string; // YYYY-MM-DD in Africa/Lagos
  setupTime: string; // HH:mm in Africa/Lagos
  secretSalt: string;
  isActive: boolean;
  createdBy: string;
  createdByName: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AttendanceRecord {
  id: string;
  sessionId: string;
  userId: string;
  memberName: string;
  memberPhotoURL: string;
  memberCode: string;
  unitId: UnitSlug;
  serviceName: string;
  eventType: RosterEventType;
  eventDate: string; // YYYY-MM-DD
  setupTime: string; // HH:mm
  checkedInAtIso: string;
  method: CheckInMethod;
  punctuality: AttendancePunctuality;
  recordedBy: string;
  recordedByName: string;
  createdAt?: unknown;
}

export type AvailabilityStatus = 'available' | 'unavailable' | 'tentative';

export interface MemberAvailabilityRecord {
  id: string;
  userId: string;
  memberName: string;
  unitId: UnitSlug;
  date: string; // YYYY-MM-DD
  serviceName: string;
  eventType: RosterEventType;
  status: AvailabilityStatus;
  reason: string; // Visible strictly to leaders (and owner)
  repeatWeekly: boolean;
  dayOfWeek: number; // 0..6
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UpcomingCalendarEvent {
  id: string;
  date: string; // YYYY-MM-DD
  serviceId: string;
  serviceName: string;
  eventType: RosterEventType;
  dayOfWeek: number;
  startTime: string;
  setupTime: string;
  eventStartMs: number;
}

export type ReportIssueType =
  | 'audio'
  | 'power_electrical'
  | 'broadcast_stream'
  | 'equipment_fault'
  | 'stage_cabling'
  | 'staffing_readiness'
  | 'other';

export type ReportIssueSeverity = 'low' | 'medium' | 'high' | 'critical';

export interface PostServiceIssue {
  id: string;
  type: ReportIssueType;
  severity: ReportIssueSeverity;
  resolved: boolean;
  notes: string;
  photoDataUrl?: string;
  carriedOverFromReportId?: string;
  carriedOverFromDate?: string;
}

export interface PostServiceReport {
  id: string;
  unitId: UnitSlug;
  serviceName: string;
  eventType: 'service' | 'rehearsal';
  eventDate: string; // YYYY-MM-DD
  reporterUserId: string;
  reporterName: string;
  assignedReporterUserId?: string;
  assignedReporterName?: string;
  overallRating: number; // 1..5
  whatWentWell: string;
  issues: PostServiceIssue[];
  equipmentFaults: string;
  attendanceCount: number;
  expectedCount: number;
  rosterSummary: string;
  followUpActions: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

// ---------------------------------------------------------------------------
// Feature Batch B: Training Tracker, Shout-Outs, and Offline Sync Queue
// ---------------------------------------------------------------------------

export type TrainingLevel =
  | 'learning'
  | 'can_assist'
  | 'independent'
  | 'can_train';

export interface TrainingCompetency {
  id: string;
  unitId: UnitSlug;
  title: string;
  description: string;
  dutyRoleNames: string[];
  sopId?: string;
  sopSection?: string;
  order: number;
  isActive: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MemberTrainingProgress {
  id: string; // Deterministic `${userId}__${competencyId}`
  userId: string;
  memberName: string;
  unitId: UnitSlug;
  competencyId: string;
  level: TrainingLevel;
  note: string;
  assessedDate: string; // YYYY-MM-DD
  updatedBy: string;
  updatedByName: string;
  signOffRequested: boolean;
  signOffRequestedAt?: string;
  signOffRequestNote?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type ShoutOutTag =
  | 'Went above and beyond'
  | 'Great teamwork'
  | 'Calm under pressure'
  | 'Quick setup'
  | 'Helpful mentor'
  | 'Faithful service'
  | '';

export type ShoutOutScope = 'unit' | 'department';

export interface ShoutOutRecord {
  id: string;
  senderUserId: string;
  senderName: string;
  recipientUserId: string;
  recipientName: string;
  recipientPhotoURL: string;
  recipientUnitId: UnitSlug;
  scope: ShoutOutScope;
  unitId: UnitSlug;
  message: string;
  tag: ShoutOutTag;
  featured: boolean;
  featuredBy?: string;
  likedByUserIds: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TrainingShoutOutSuggestion {
  id: string;
  memberUid: string;
  memberName: string;
  memberPhotoURL: string;
  unitId: UnitSlug;
  competencyTitle: string;
  newLevel: TrainingLevel;
  suggestedMessage: string;
  suggestedTag: ShoutOutTag;
  createdAtIso: string;
}

export type OfflineActionType =
  | 'checklist_toggle'
  | 'attendance_checkin'
  | 'availability_save'
  | 'report_draft_submit'
  | 'roster_update'
  | 'action_point_submit'
  | 'packing_template_save'
  | 'packing_run_update'
  | 'packing_personal_reminder'
  | 'duty_type_save'
  | 'duty_checklist_update'
  | 'timestamp_session_save'
  | 'live_feedback_send'
  | 'live_feedback_status'
  | 'recording_pipeline_update';

export interface OfflineQueuedAction {
  id: string;
  uid: string;
  type: OfflineActionType;
  entityKey: string; // Used for latest-edit-wins deduplication on personal items
  label: string;
  createdAtMs: number;
  baseUpdatedAtMs?: number; // For leader roster conflict detection
  payload: Record<string, unknown>;
}

export interface OfflineConflictWarning {
  id: string;
  actionId: string;
  entityType: 'roster';
  rosterEntryId: string;
  summary: string;
  localSummary: string;
  remoteSummary: string;
  createdAtMs: number;
}

// ---------------------------------------------------------------------------
// Action Points, Weekly Review, Recurring Issues & Meeting Notes Extraction
// ---------------------------------------------------------------------------

export type ActionItemStatus =
  | 'new'
  | 'in_review'
  | 'planned'
  | 'done'
  | 'verified'
  | 'wont_do';

export type ActionItemCategory =
  | 'equipment_fault'
  | 'audio_sound'
  | 'power_electrical'
  | 'setup_cabling'
  | 'broadcast_stream'
  | 'roster_people'
  | 'sop_process'
  | 'safety_other';

export type ActionItemSeverity = 'low' | 'medium' | 'high';

export type ActionItemSourceType =
  | 'quick_submit'
  | 'post_service_report'
  | 'meeting_notes';

export interface ActionItemHistoryEntry {
  id: string;
  atIso: string;
  actorUid: string;
  actorName: string;
  field:
    | 'created'
    | 'status'
    | 'severity'
    | 'owner'
    | 'dueDate'
    | 'resolutionNote'
    | 'linked'
    | 'verified'
    | 'reopened';
  fromValue: string;
  toValue: string;
  note?: string;
}

export interface ActionItem {
  id: string;
  text: string;
  suggestedFix: string;
  category: ActionItemCategory;
  tags: string[];
  equipmentTag: string;
  eventLabel: string;
  eventDate: string; // YYYY-MM-DD
  eventType: 'service' | 'rehearsal' | 'meeting' | 'other';
  unitId: UnitSlug;
  severity: ActionItemSeverity;
  status: ActionItemStatus;
  ownerUid: string;
  ownerName: string;
  dueDate: string; // YYYY-MM-DD or ''
  reviewWeek: string; // e.g. '2026-W50'
  resolutionNote: string;
  wontDoReason: string;
  isAnonymous: boolean;
  isPublicToUnit: boolean;
  reporterUserId: string; // Strictly '' when isAnonymous === true
  reporterDisplayName: string; // Strictly 'Anonymous' when isAnonymous === true
  meTooUserIds: string[];
  linkedThreadId: string; // Shared id when items are linked as the same recurring issue
  linkedItemIds: string[];
  reopenCount: number;
  photoDataUrl: string;
  voiceNoteTranscript: string;
  voiceNoteDurationSec: number;
  sourceType: ActionItemSourceType;
  sourceReportId: string;
  sourceMeetingDate: string; // YYYY-MM-DD or ''
  doneAtIso: string;
  verifiedAtIso: string;
  history: ActionItemHistoryEntry[];
  createdAt: unknown;
  updatedAt: unknown;
}

export interface ActionItemAuthorRecord {
  id: string; // Same as ActionItem.id
  itemId: string;
  reporterUserId: string;
  reporterDisplayName: string;
  unitId: UnitSlug;
  createdAt: unknown;
}

export interface ActionItemCreateInput {
  text: string;
  suggestedFix?: string;
  category: ActionItemCategory;
  tags?: string[];
  equipmentTag?: string;
  eventLabel: string;
  eventDate: string;
  eventType?: 'service' | 'rehearsal' | 'meeting' | 'other';
  unitId: UnitSlug;
  severity?: ActionItemSeverity;
  ownerUid?: string;
  ownerName?: string;
  dueDate?: string;
  isAnonymous?: boolean;
  isPublicToUnit?: boolean;
  linkedTargetItemId?: string;
  photoDataUrl?: string;
  voiceNoteTranscript?: string;
  voiceNoteDurationSec?: number;
  sourceType?: ActionItemSourceType;
  sourceReportId?: string;
  sourceMeetingDate?: string;
}

export interface ActionItemUpdateInput {
  status?: ActionItemStatus;
  severity?: ActionItemSeverity;
  ownerUid?: string;
  ownerName?: string;
  dueDate?: string;
  reviewWeek?: string;
  resolutionNote?: string;
  wontDoReason?: string;
  isPublicToUnit?: boolean;
  equipmentTag?: string;
  note?: string;
}

export interface SimilarActionMatch {
  item: ActionItem;
  score: number; // 0..100
  reasons: string[];
  threadCount: number;
}

export interface RecurringIssueThread {
  threadId: string;
  title: string;
  category: ActionItemCategory;
  equipmentTag: string;
  unitId: UnitSlug;
  unitIds: UnitSlug[];
  items: ActionItem[];
  count: number;
  firstRaisedIso: string;
  lastRaisedIso: string;
  lastFixedIso: string;
  returnedAfterDone: boolean;
  latestStatus: ActionItemStatus;
  highestSeverity: ActionItemSeverity;
  timelineSummary: string;
}

export interface ActionPointsKpiSummary {
  totalItems: number;
  openCount: number;
  waitingVerificationCount: number;
  closedCount: number;
  avgDaysToClose: number;
  repeatRatePercent: number;
  returnedAfterDoneCount: number;
  topRepeatThreads: RecurringIssueThread[];
  returnedAfterDoneItems: ActionItem[];
  trendingCategories: {
    category: ActionItemCategory;
    label: string;
    recentCount: number;
    previousCount: number;
    delta: number;
  }[];
  topFaultyEquipment: {
    equipmentTag: string;
    count: number;
    openCount: number;
    unitIds: UnitSlug[];
  }[];
}

export interface MeetingNoteExtractedItem {
  tempId: string;
  text: string;
  suggestedFix: string;
  category: ActionItemCategory;
  equipmentTag: string;
  unitId: UnitSlug;
  rawOwnerName: string;
  ownerUid: string;
  ownerName: string;
  ownerMatchConfidence: 'exact' | 'partial' | 'unmatched';
  dueDate: string;
  severity: ActionItemSeverity;
  selected: boolean;
}

export interface WeeklyReviewDecision {
  itemId: string;
  text: string;
  unitId: UnitSlug;
  category: ActionItemCategory;
  status: ActionItemStatus;
  ownerName: string;
  dueDate: string;
  note: string;
}

// ---------------------------------------------------------------------------
// Packing Lists: Create & Edit by Pasting, Type-in Mode & Item Memory
// ---------------------------------------------------------------------------

export type PackingEventType =
  | 'sunday'
  | 'tuesday'
  | 'rehearsal'
  | 'external_meeting'
  | 'custom';

export type PackingItemStatus =
  | 'ready'
  | 'under_repair'
  | 'rented'
  | 'missing';

export interface PackingItem {
  id: string;
  name: string;
  quantity: number;
  category: string;
  container: string;
  note: string;
  rememberNote: string;
  optional: boolean;
  status: PackingItemStatus;
  assignedToUid: string;
  assignedToName: string;
}

export interface PackingVersionSnapshot {
  title: string;
  eventType: PackingEventType;
  notes: string;
  items: PackingItem[];
  doNotBring: string[];
}

export interface PackingVersionEntry {
  id: string;
  versionNumber: number;
  atIso: string;
  actorUid: string;
  actorName: string;
  summary: string;
  snapshot: PackingVersionSnapshot;
}

export interface PackingTemplate {
  id: string;
  title: string;
  eventType: PackingEventType;
  unitId: AssignableUnitId;
  notes: string;
  items: PackingItem[];
  doNotBring: string[];
  versionHistory: PackingVersionEntry[];
  createdByUid: string;
  createdByName: string;
  updatedByUid: string;
  updatedByName: string;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface PackingRunItemState {
  itemId: string;
  packed: boolean;
  packedAtIso: string;
  packedByUid: string;
  packedByName: string;
  assignedToUid: string;
  assignedToName: string;
}

export type PackingPackDownStatus = 'pending' | 'returned' | 'missing' | 'damaged';

export interface PackingPackDownItemResult {
  itemId: string;
  status: PackingPackDownStatus;
  note: string;
  actionItemId: string;
  updatedAtIso: string;
  updatedByUid: string;
  updatedByName: string;
}

export interface PackingRunSignOff {
  signedOff: boolean;
  signedOffAtIso: string;
  signedOffByUid: string;
  signedOffByName: string;
  note: string;
}

export interface PackingRun {
  id: string;
  templateId: string;
  templateTitle: string;
  eventType: PackingEventType;
  eventLabel: string;
  eventDate: string; // YYYY-MM-DD
  unitId: AssignableUnitId;
  packingTime: string;
  packingVenue: string;
  itemStates: Record<string, PackingRunItemState>;
  packDownResults: Record<string, PackingPackDownItemResult>;
  signOff: PackingRunSignOff;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface PackingLibraryItem {
  id: string;
  name: string;
  normalizedName: string;
  usualContainer: string;
  usualNote: string;
  usualRememberNote: string;
  usualQuantity: number;
  usualCategory: string;
  useCount: number;
  recentTemplateIds: string[];
  coPackedCounts: Record<string, number>;
  unitId: AssignableUnitId;
  archived: boolean;
  lastUsedAtIso: string;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface PackingPersonalReminder {
  id: string; // `${userId}__${templateId}__${itemId}`
  userId: string;
  templateId: string;
  itemId: string;
  note: string;
  updatedAt: unknown;
}

export interface ParsedPackingLine {
  tempId: string;
  lineNumber: number;
  rawLine: string;
  name: string;
  quantity: number;
  category: string;
  container: string;
  note: string;
  rememberNote: string;
  optional: boolean;
  status: PackingItemStatus;
  assignedToName: string;
  needsReview: boolean;
  parseWarning: string;
}

export interface ParsedPackingListResult {
  detectedTitle: string;
  items: ParsedPackingLine[];
  doNotBring: string[];
  notes: string;
  unreadableLines: { lineNumber: number; rawLine: string; reason: string }[];
  usedAiFallback: boolean;
}

export interface PackingTextDiffChange {
  name: string;
  changes: string[];
}

export interface PackingTextDiffSummary {
  titleChanged: boolean;
  notesChanged: boolean;
  added: PackingItem[];
  removed: PackingItem[];
  changed: PackingTextDiffChange[];
  doNotBringAdded: string[];
  doNotBringRemoved: string[];
  hasChanges: boolean;
}

export interface PackingDuplicateMatch {
  incomingTempId: string;
  incomingItem: PackingItem;
  existingItem: PackingItem;
  resolution: 'merge' | 'keep_both';
}

export interface PackingNewListSuggestion {
  id: string;
  kind: 'recently_used' | 'often_together';
  headline: string;
  detail: string;
  items: PackingLibraryItem[];
}

// ---------------------------------------------------------------------------
// Duty Types, Duty Checklists, Live Tools & Recording Pipeline
// ---------------------------------------------------------------------------

export type DutyMode = 'onsite' | 'online' | 'either';

export type DutyActiveMode = 'onsite' | 'online';

export type DutyStepKind =
  | 'acknowledge'
  | 'confirm'
  | 'connection_test'
  | 'tool_timestamp'
  | 'tool_live_feedback'
  | 'tool_packing'
  | 'link_input'
  | 'send_output'
  | 'review_submit'
  | 'publish_link'
  | 'note_submit';

export type PipelineReviewerRole =
  | 'audio_editing_unit_head'
  | 'quality_control'
  | 'hod'
  | 'admin';

export interface DutyChecklistStepTemplate {
  id: string;
  order: number;
  label: string;
  helperText: string;
  kind: DutyStepKind;
  modeFilter?: 'all' | 'online' | 'onsite';
  required: boolean;
  linkFieldKey?: 'rawRecordingUrl' | 'draftUrl' | 'publishedUrl';
}

export interface DutyType {
  id: string;
  slug: string;
  name: string;
  unitId: UnitSlug | 'all';
  mode: DutyMode;
  description: string;
  timingHint: string; // e.g. 'During service', 'After service', 'Before setup'
  steps: DutyChecklistStepTemplate[];
  outputRecipientRole: string; // e.g. 'Audio Editor', 'Console Team', ''
  reviewerRole?: PipelineReviewerRole;
  reminderMinutesBefore: number[]; // e.g. [1440, 120, 30]
  isSystemSeed?: boolean;
  isPackingType?: boolean;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type DutyChecklistStatus = 'not_acknowledged' | 'in_progress' | 'done';

export interface DutyStepProgress {
  stepId: string;
  done: boolean;
  doneAtIso: string;
  doneByUid: string;
  doneByName: string;
  note?: string;
  linkUrl?: string;
}

export interface DutyChecklistRun {
  id: string; // Typically `dcr_${rosterEntryId}`
  rosterEntryId: string;
  dutyTypeId: string;
  dutyTypeName: string;
  unitId: UnitSlug;
  serviceName: string;
  date: string; // YYYY-MM-DD
  mode: DutyActiveMode;
  assignedUserId: string;
  assignedUserName: string;
  acknowledged: boolean;
  acknowledgedAtIso: string;
  acknowledgedByUid: string;
  acknowledgedByName: string;
  status: DutyChecklistStatus;
  stepStates: Record<string, DutyStepProgress>;
  nudgedAtIso?: string;
  nudgeCount?: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type TimestampMarkCategory =
  | 'mistake'
  | 'wrong_word'
  | 'cough_or_noise'
  | 'mic_issue'
  | 'silence'
  | 'interruption'
  | 'other';

export interface TimestampMark {
  id: string;
  elapsedMs: number;
  timecode: string; // HH:MM:SS
  category: TimestampMarkCategory;
  note: string;
  createdAtIso: string;
}

export interface TimestampSession {
  id: string; // `ts_${rosterEntryId}`
  rosterEntryId: string;
  serviceName: string;
  date: string; // YYYY-MM-DD
  unitId: UnitSlug;
  authorUid: string;
  authorName: string;
  editorUid: string;
  editorName: string;
  timerStartedAtMs: number | null;
  accumulatedMs: number;
  timerRestartedAtIso: string;
  marks: TimestampMark[];
  rawRecordingUrl: string;
  formattedText: string;
  sentAtIso: string;
  receivedAtIso: string;
  receivedByUid: string;
  receivedByName: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type LiveFeedbackChip =
  | 'too_loud'
  | 'too_quiet'
  | 'echo'
  | 'hum_or_buzz'
  | 'distortion'
  | 'feedback'
  | 'mic_dropping'
  | 'bass_heavy'
  | 'voice_unclear'
  | 'stream_out_of_sync'
  | 'stream_dropped'
  | 'other';

export type LiveFeedbackStatus = 'sent' | 'seen' | 'fixed';

export interface LiveFeedbackItem {
  id: string;
  rosterEntryId: string;
  serviceName: string;
  date: string; // YYYY-MM-DD
  unitId: UnitSlug;
  mode: DutyActiveMode;
  chip: LiveFeedbackChip;
  label: string;
  note: string;
  timecodeLabel: string; // e.g. '10:24 AM'
  senderUid: string;
  senderName: string;
  status: LiveFeedbackStatus;
  seenAtIso: string;
  seenByUid: string;
  seenByName: string;
  fixedAtIso: string;
  fixedByUid: string;
  fixedByName: string;
  linkedActionItemId?: string;
  createdAtIso: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type RecordingPipelineStage =
  | 'recorded'
  | 'timestamps_sent'
  | 'received_by_editor'
  | 'editing'
  | 'sent_for_reassessment'
  | 'changes_requested'
  | 'approved'
  | 'final_edit'
  | 'published';

export interface PipelineReviewNote {
  id: string;
  timecode: string; // e.g. '00:14:20'
  note: string;
  authorUid: string;
  authorName: string;
  createdAtIso: string;
}

export interface PipelineReviewRound {
  roundNumber: number;
  draftUrl: string;
  submittedAtIso: string;
  submittedByUid: string;
  submittedByName: string;
  reviewerRole: PipelineReviewerRole;
  reviewerUid: string;
  reviewerName: string;
  decision: 'pending' | 'approved' | 'changes_requested';
  notes: PipelineReviewNote[];
  decidedAtIso: string;
}

export interface PipelineStageDeadlines {
  editorReceiveHours: number; // default 1h
  draftSendHours: number; // default 24h
  reassessmentHours: number; // default 12h
  finalEditHours: number; // default 12h
  publishTargetDayOffset: number; // e.g. 3 days after service
  publishTargetTime: string; // HH:mm e.g. '18:00'
}

export interface PipelineStatusLogEntry {
  id: string;
  fromStage: RecordingPipelineStage | 'created';
  toStage: RecordingPipelineStage;
  actorUid: string;
  actorName: string;
  note: string;
  atIso: string;
}

export interface RecordingPipeline {
  id: string; // e.g. `pipe_${date}_${serviceSlug}`
  serviceName: string;
  date: string; // YYYY-MM-DD
  unitId: UnitSlug; // 'audio-editing'
  stage: RecordingPipelineStage;
  timestampTakerUid: string;
  timestampTakerName: string;
  editorUid: string;
  editorName: string;
  reviewerRole: PipelineReviewerRole;
  reviewerUid: string;
  reviewerName: string;
  rawRecordingUrl: string;
  draftUrl: string;
  publishedUrl: string;
  timestampSessionId: string;
  timestampFormattedText: string;
  reviewRounds: PipelineReviewRound[];
  deadlines: PipelineStageDeadlines;
  stageEnteredAtIso: string;
  dueAtIso: string;
  history: PipelineStatusLogEntry[];
  createdAt?: unknown;
  updatedAt?: unknown;
}





