import type {
  AssignableUnitId,
  MemberDetails,
  MemberType,
  MinistryUnit,
  UserProfile,
} from '../types/synergy.ts';
import { getUnitName, ROLE_LABELS } from './permissions.ts';
import type { OnboardingMode } from './onboarding.ts';

export const MEMBER_DETAILS_PRIVACY_NOTE =
  'Your details are only used by your unit leaders to serve you better.';

export const HOBBY_SUGGESTIONS: readonly string[] = [
  'Music',
  'Football',
  'Gaming',
  'Photography',
  'Videography',
  'Reading',
  'Cooking',
  'Travel',
  'Fashion',
  'Movies',
  'Writing',
  'Dancing',
] as const;

export const SKILL_SUGGESTIONS: readonly string[] = [
  'Sound engineering',
  'Video editing',
  'Graphic design',
  'Electrical work',
  'Networking and IT',
  'Photography',
  'Live streaming',
  'Camera operation',
  'Lighting',
  'Music production',
  'Social media',
  'Writing',
  'Event planning',
  'First aid',
  'Driving',
] as const;

export const ACADEMIC_DEPARTMENT_SUGGESTIONS: readonly string[] = [
  'Faculty of Engineering',
  'Faculty of Science',
  'Faculty of Arts',
  'Faculty of Social Sciences',
  'Faculty of Management Sciences',
  'Faculty of Law',
  'College of Medicine',
  'Faculty of Computing & Informatics',
  'Faculty of Environmental Sciences',
  'Faculty of Education',
  'Faculty of Agriculture',
  'Faculty of Pharmacy',
] as const;

export const STUDENT_LEVEL_OPTIONS: readonly string[] = [
  '100 Level',
  '200 Level',
  '300 Level',
  '400 Level',
  '500 Level',
  '600 Level',
  'Postgraduate',
] as const;

export const MONTH_NAMES: readonly string[] = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

export const SHORT_MONTH_NAMES: readonly string[] = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

export const MAX_DAYS_PER_MONTH: Record<number, number> = {
  1: 31,
  2: 29,
  3: 31,
  4: 30,
  5: 31,
  6: 30,
  7: 31,
  8: 31,
  9: 30,
  10: 31,
  11: 30,
  12: 31,
};

export type OnboardingScreenId =
  | 'welcome'
  | 'vision'
  | 'mission'
  | 'departments'
  | 'basics'
  | 'life_stage'
  | 'student_details'
  | 'personal'
  | 'rules'
  | 'done';

/**
 * Computes the ordered sequence of onboarding carousel screens.
 * - Professionals (or unselected yet) skip 'student_details' and go straight from 'life_stage' to 'personal'.
 * - Students see 'student_details' right after 'life_stage'.
 * - 'details_only' mode begins at 'basics'.
 */
export function getOnboardingScreenSequence(
  mode: Exclude<OnboardingMode, 'complete'>,
  memberType: MemberType,
): readonly OnboardingScreenId[] {
  const detailsScreens: OnboardingScreenId[] =
    memberType === 'student'
      ? ['basics', 'life_stage', 'student_details', 'personal', 'rules', 'done']
      : ['basics', 'life_stage', 'personal', 'rules', 'done'];

  if (mode === 'details_only') {
    return detailsScreens;
  }
  return ['welcome', 'vision', 'mission', 'departments', ...detailsScreens];
}

export interface OnboardingScreenValidationInput {
  preferredName: string;
  unitId: AssignableUnitId;
  birthdayDay: number;
  birthdayMonth: number;
  birthdayYear: number;
  memberType: MemberType;
  academicDepartment: string;
  course: string;
  level: string;
  hostel: string;
  rulesAgreed: boolean;
}

export interface OnboardingScreenValidationResult {
  valid: boolean;
  errors: Record<string, string>;
}

export function isValidDayForMonth(day: number, month: number): boolean {
  if (!Number.isInteger(month) || month < 1 || month > 12) return false;
  const maxDay = MAX_DAYS_PER_MONTH[month] ?? 31;
  return Number.isInteger(day) && day >= 1 && day <= maxDay;
}

/**
 * Validates required fields on each onboarding screen and returns clear, friendly inline messages.
 * Optional fields (birthday year, student level, hobbies, skills, phone, photo) never block progress.
 */
export function validateOnboardingScreen(
  screenId: OnboardingScreenId,
  input: OnboardingScreenValidationInput,
): OnboardingScreenValidationResult {
  const errors: Record<string, string> = {};

  if (screenId === 'basics') {
    if (input.preferredName.trim().length < 2) {
      errors.preferredName = 'Please enter the name you would like us to call you (at least 2 letters).';
    }
    if (!input.unitId) {
      errors.unitId = 'Please pick the ministry unit you are joining.';
    }
    if (!input.birthdayMonth || !input.birthdayDay) {
      errors.birthday = 'Please select your birth month and day so we can celebrate you.';
    } else if (!isValidDayForMonth(input.birthdayDay, input.birthdayMonth)) {
      errors.birthday = `That day doesn't exist in ${MONTH_NAMES[input.birthdayMonth - 1] ?? 'that month'}.`;
    }
    if (
      input.birthdayYear !== 0 &&
      (!Number.isInteger(input.birthdayYear) ||
        input.birthdayYear < 1920 ||
        input.birthdayYear > 2025)
    ) {
      errors.birthdayYear = 'Please enter a 4-digit year between 1920 and 2025, or leave it blank.';
    }
  } else if (screenId === 'life_stage') {
    if (input.memberType !== 'student' && input.memberType !== 'professional') {
      errors.memberType = 'Let us know whether you are currently a student or a professional.';
    }
  } else if (screenId === 'student_details' && input.memberType === 'student') {
    if (input.academicDepartment.trim().length < 2) {
      errors.academicDepartment = 'Please enter your academic department or faculty.';
    }
    if (input.course.trim().length < 2) {
      errors.course = 'Please enter your course of study.';
    }
    if (input.hostel.trim().length < 2) {
      errors.hostel = 'Please enter your hostel or tap "Off-campus".';
    }
  } else if (screenId === 'rules') {
    if (!input.rulesAgreed) {
      errors.rulesAgreed = 'Please tick the box to confirm you have read and agree to the team rules.';
    }
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

export function sanitizeTagList(items: readonly string[], maxItems = 20): string[] {
  const seen = new Set<string>();
  const cleaned: string[] = [];
  for (const raw of items) {
    const trimmed = raw.trim().replace(/\s+/g, ' ').slice(0, 60);
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    cleaned.push(trimmed);
    if (cleaned.length >= maxItems) break;
  }
  return cleaned;
}

export interface SanitizeMemberDetailsParams {
  uid: string;
  unitId: AssignableUnitId;
  preferredName: string;
  birthdayDay: number;
  birthdayMonth: number;
  birthdayYear?: number | null;
  memberType: MemberType;
  academicDepartment?: string;
  course?: string;
  level?: string;
  hostel?: string;
  hobbies?: readonly string[];
  skills?: readonly string[];
}

export function sanitizeMemberDetailsInput(
  params: SanitizeMemberDetailsParams,
): Omit<MemberDetails, 'updatedAt'> {
  const month = Number.isInteger(params.birthdayMonth) && params.birthdayMonth >= 1 && params.birthdayMonth <= 12
    ? params.birthdayMonth
    : 0;
  const maxDay = month > 0 ? (MAX_DAYS_PER_MONTH[month] ?? 31) : 0;
  const day =
    month > 0 && Number.isInteger(params.birthdayDay) && params.birthdayDay >= 1 && params.birthdayDay <= maxDay
      ? params.birthdayDay
      : 0;
  const finalMonth = day > 0 ? month : 0;
  const rawYear = typeof params.birthdayYear === 'number' ? Math.round(params.birthdayYear) : 0;
  const finalYear =
    finalMonth > 0 && rawYear >= 1920 && rawYear <= 2025 ? rawYear : 0;

  const memberType: MemberType =
    params.memberType === 'student' || params.memberType === 'professional'
      ? params.memberType
      : '';

  const isStudent = memberType === 'student';

  return {
    uid: params.uid.trim().slice(0, 128),
    unitId: params.unitId,
    preferredName: (params.preferredName.trim() || 'Member').slice(0, 100),
    birthdayDay: day,
    birthdayMonth: finalMonth,
    birthdayYear: finalYear,
    memberType,
    academicDepartment: isStudent ? (params.academicDepartment ?? '').trim().slice(0, 120) : '',
    course: isStudent ? (params.course ?? '').trim().slice(0, 120) : '',
    level: isStudent ? (params.level ?? '').trim().slice(0, 40) : '',
    hostel: isStudent ? (params.hostel ?? '').trim().slice(0, 120) : '',
    hobbies: sanitizeTagList(params.hobbies ?? [], 20),
    skills: sanitizeTagList(params.skills ?? [], 20),
  };
}

export function formatBirthdayLabel(
  details: Pick<MemberDetails, 'birthdayDay' | 'birthdayMonth' | 'birthdayYear'> | null | undefined,
  options: { short?: boolean; includeYear?: boolean } = {},
): string {
  if (!details || details.birthdayMonth < 1 || details.birthdayDay < 1) {
    return 'Not set';
  }
  const monthList = options.short ? SHORT_MONTH_NAMES : MONTH_NAMES;
  const monthLabel = monthList[details.birthdayMonth - 1] ?? '';
  if (!monthLabel) return 'Not set';
  const base = `${monthLabel} ${details.birthdayDay}`;
  if (options.includeYear && details.birthdayYear >= 1920) {
    return `${base}, ${details.birthdayYear}`;
  }
  return base;
}

export function getLagosMonthAndDay(now: Date = new Date()): { month: number; day: number } {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Lagos',
    month: 'numeric',
    day: 'numeric',
  }).formatToParts(now);

  const month = Number(parts.find((p) => p.type === 'month')?.value ?? '1');
  const day = Number(parts.find((p) => p.type === 'day')?.value ?? '1');
  return { month, day };
}

export function isBirthdayTodayInLagos(
  details: Pick<MemberDetails, 'birthdayDay' | 'birthdayMonth'> | null | undefined,
  now: Date = new Date(),
): boolean {
  if (!details || details.birthdayMonth < 1 || details.birthdayDay < 1) {
    return false;
  }
  const today = getLagosMonthAndDay(now);
  return details.birthdayMonth === today.month && details.birthdayDay === today.day;
}

export interface MonthlyBirthdayEntry {
  member: UserProfile;
  details: MemberDetails;
  day: number;
  month: number;
  isToday: boolean;
  label: string;
}

/**
 * Lists members whose birthday falls in the given month (default: current Africa/Lagos month),
 * sorted chronologically by day. Only considers details visible to the caller.
 */
export function getBirthdaysInMonth(
  members: readonly UserProfile[],
  detailsByUid: Record<string, MemberDetails>,
  now: Date = new Date(),
  monthOverride?: number,
): MonthlyBirthdayEntry[] {
  const today = getLagosMonthAndDay(now);
  const targetMonth = monthOverride ?? today.month;
  const entries: MonthlyBirthdayEntry[] = [];

  for (const member of members) {
    if (member.isActive === false) continue;
    const details = detailsByUid[member.uid];
    if (!details || details.birthdayMonth !== targetMonth || details.birthdayDay < 1) {
      continue;
    }
    entries.push({
      member,
      details,
      day: details.birthdayDay,
      month: details.birthdayMonth,
      isToday: details.birthdayMonth === today.month && details.birthdayDay === today.day,
      label: formatBirthdayLabel(details, { short: true }),
    });
  }

  return entries.sort(
    (a, b) => a.day - b.day || a.member.displayName.localeCompare(b.member.displayName),
  );
}

/**
 * Mirrors Firestore /memberDetails/{userId} visibility rules in pure TypeScript.
 * - Members see ONLY their own details.
 * - Unit heads see ONLY members in their own unit (plus themselves).
 * - HOD and Admin see all.
 */
export function canViewMemberDetails(
  viewer: Pick<UserProfile, 'uid' | 'role' | 'unitId'>,
  targetUid: string,
  targetUnitId: AssignableUnitId,
): boolean {
  if (viewer.uid === targetUid) return true;
  if (viewer.role === 'admin' || viewer.role === 'hod') return true;
  if (viewer.role === 'unit_head' && viewer.unitId && viewer.unitId === targetUnitId) {
    return true;
  }
  return false;
}

export function scopeMemberDetailsForViewer(
  viewer: Pick<UserProfile, 'uid' | 'role' | 'unitId'>,
  allDetails: readonly MemberDetails[],
): Record<string, MemberDetails> {
  const scoped: Record<string, MemberDetails> = {};
  for (const item of allDetails) {
    if (canViewMemberDetails(viewer, item.uid, item.unitId)) {
      scoped[item.uid] = item;
    }
  }
  return scoped;
}

export interface MemberDirectoryFilters {
  searchQuery: string;
  unitFilter: string;
  statusFilter: 'all' | 'active' | 'inactive';
  memberTypeFilter: 'all' | 'student' | 'professional';
  hostelFilter: string; // 'all' or specific hostel (case-insensitive)
  skillFilter: string; // 'all' or specific skill (case-insensitive)
  birthdayMonthFilter: number; // 0 = all, 1..12 = month
}

export function filterMembersWithDetails(
  members: readonly UserProfile[],
  detailsByUid: Record<string, MemberDetails>,
  filters: MemberDirectoryFilters,
  viewer?: Pick<UserProfile, 'role' | 'unitId'>,
): UserProfile[] {
  const q = filters.searchQuery.trim().toLowerCase();
  const targetHostel = filters.hostelFilter === 'all' ? '' : filters.hostelFilter.trim().toLowerCase();
  const targetSkill = filters.skillFilter === 'all' ? '' : filters.skillFilter.trim().toLowerCase();

  return members.filter((m) => {
    if (viewer?.role === 'unit_head' && viewer.unitId && m.unitId !== viewer.unitId) {
      return false;
    }
    const active = m.isActive !== false;
    if (filters.statusFilter === 'active' && !active) return false;
    if (filters.statusFilter === 'inactive' && active) return false;
    if (filters.unitFilter !== 'all' && m.unitId !== filters.unitFilter) return false;

    const details = detailsByUid[m.uid];

    if (filters.memberTypeFilter !== 'all') {
      if (!details || details.memberType !== filters.memberTypeFilter) return false;
    }

    if (targetHostel) {
      if (!details || details.hostel.trim().toLowerCase() !== targetHostel) return false;
    }

    if (targetSkill) {
      if (
        !details ||
        !details.skills.some((s) => s.trim().toLowerCase() === targetSkill)
      ) {
        return false;
      }
    }

    if (filters.birthdayMonthFilter >= 1 && filters.birthdayMonthFilter <= 12) {
      if (!details || details.birthdayMonth !== filters.birthdayMonthFilter) return false;
    }

    if (!q) return true;

    const haystacks = [
      m.displayName,
      m.memberCode,
      ROLE_LABELS[m.role],
      details?.preferredName ?? '',
      details?.academicDepartment ?? '',
      details?.course ?? '',
      details?.hostel ?? '',
      ...(details?.skills ?? []),
      ...(details?.hobbies ?? []),
    ];

    return haystacks.some((val) => val.toLowerCase().includes(q));
  });
}

export function collectDistinctHostels(
  members: readonly UserProfile[],
  detailsByUid: Record<string, MemberDetails>,
): string[] {
  const map = new Map<string, string>();
  for (const m of members) {
    const hostel = detailsByUid[m.uid]?.hostel?.trim();
    if (!hostel) continue;
    const key = hostel.toLowerCase();
    if (!map.has(key)) {
      map.set(key, hostel);
    }
  }
  return Array.from(map.values()).sort((a, b) => a.localeCompare(b));
}

export function collectDistinctSkills(
  members: readonly UserProfile[],
  detailsByUid: Record<string, MemberDetails>,
): string[] {
  const map = new Map<string, string>();
  for (const s of SKILL_SUGGESTIONS) {
    map.set(s.toLowerCase(), s);
  }
  for (const m of members) {
    const skills = detailsByUid[m.uid]?.skills ?? [];
    for (const s of skills) {
      const trimmed = s.trim();
      if (!trimmed) continue;
      const key = trimmed.toLowerCase();
      if (!map.has(key)) {
        map.set(key, trimmed);
      }
    }
  }
  return Array.from(map.values()).sort((a, b) => a.localeCompare(b));
}

function escapeCsvCell(value: string): string {
  const safe = value.replace(/\r?\n/g, ' ');
  if (/[",]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function buildMembersCsv(
  members: readonly UserProfile[],
  detailsByUid: Record<string, MemberDetails>,
  units: readonly MinistryUnit[],
): string {
  const headers = [
    'Name',
    'Member Code',
    'Role',
    'Unit',
    'Status',
    'Type',
    'Birthday',
    'Academic Department',
    'Course',
    'Level',
    'Hostel',
    'Skills',
    'Hobbies',
  ];

  const rows = members.map((m) => {
    const d = detailsByUid[m.uid];
    const unitName = getUnitName(m.unitId, [...units]);
    const status = m.isActive === false ? 'Deactivated' : m.unitConfirmed === false ? 'Pending' : 'Active';
    const typeLabel =
      d?.memberType === 'student'
        ? 'Student'
        : d?.memberType === 'professional'
          ? 'Professional'
          : '';
    return [
      d?.preferredName || m.displayName,
      m.memberCode,
      ROLE_LABELS[m.role],
      unitName,
      status,
      typeLabel,
      d ? formatBirthdayLabel(d, { includeYear: true }) : '',
      d?.academicDepartment ?? '',
      d?.course ?? '',
      d?.level ?? '',
      d?.hostel ?? '',
      (d?.skills ?? []).join('; '),
      (d?.hobbies ?? []).join('; '),
    ].map(escapeCsvCell);
  });

  return [headers.map(escapeCsvCell).join(','), ...rows.map((r) => r.join(','))].join('\n');
}
