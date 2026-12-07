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
  | 'kpi_updated';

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

export interface RosterEntry {
  id: string;
  date: string; // YYYY-MM-DD in Africa/Lagos
  serviceName: string;
  unitId: UnitSlug;
  dutyRole: string;
  assignedUserId: string;
  assignedUserName: string;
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
  unitId: AssignableUnitId;
  rawUnitLabel: string;
  dutyRole: string;
  rawMemberName: string;
  assignedUserId: string;
  assignedUserName: string;
  matchConfidence: 'exact' | 'partial' | 'unmatched';
  packingItems: string[];
  packingTime: string;
  packingVenue: string;
  setupLocation: string;
  setupTime: string;
  notes: string;
}

export type SyncSourceKind =
  | 'roster'
  | 'sop'
  | 'rule'
  | 'service'
  | 'task'
  | 'unit_kpi'
  | 'hod_kpi'
  | 'unit_coverage';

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
