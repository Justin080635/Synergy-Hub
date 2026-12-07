import type {
  AppTourStep,
  AssignableUnitId,
  MemberType,
  MinistryContent,
  OfflineIdCardSnapshot,
  UnitSlug,
  UserProfile,
} from '../types/synergy.ts';

export const ONBOARDING_TOTAL_STEPS = 7;

export const UNCONFIRMED_MEMBER_BANNER_TEXT =
  'Your unit head will confirm your spot shortly.';

export const DEFAULT_MINISTRY_CONTENT: MinistryContent = {
  id: 'default',
  welcomeMessage:
    'Every cable coiled, every fader balanced, and every quiet check before doors open prepares room for people to encounter God without distraction.',
  visionTitle: 'Our Vision',
  visionBody:
    'To raise a spirit-led, technically excellent ministry team that creates clear, distraction-free worship experiences across every sanctuary gathering and broadcast at Disciples Christian Network.',
  missionTitle: 'Our Mission',
  missionBody:
    'We serve with humility, preparedness, and craftsmanship — caring for every piece of gear, following clear standards together, and equipping new volunteers to serve with confidence.',
  unitCopy: {
    console: {
      summary:
        'Runs live sound mixing, stage monitors, and clean broadcast audio during services and rehearsals.',
      details:
        'You will operate digital mixing consoles, manage wireless microphone channels, shape worship & spoken-word clarity, and keep broadcast levels steady so everyone in the room and online hears clearly.',
    },
    'maintenance-electrical': {
      summary:
        'Keeps power safe, cables organized, batteries fresh, and every piece of technical gear service-ready.',
      details:
        'You will handle power distribution checks, stage cabling, microphone battery prep, equipment packing, and preventive repairs so every unit starts setup on solid ground.',
    },
    'audio-editing': {
      summary:
        'Captures multitrack recordings, masters sermons, and prepares crisp audio archives for publishing.',
      details:
        'You will verify live recording redundancy, clean and master weekly messages, label archival masters consistently, and deliver broadcast-ready exports within our 24-hour target.',
    },
    'quality-control': {
      summary:
        'Verifies soundcheck sign-off, monitors loudness standards, and guards setup checklists before service.',
      details:
        'You will audit sanctuary SPL and livestream LUFS loudness, walk through pre-service readiness checklists with unit leads, and spot small issues early before doors open.',
    },
  },
};

export const APP_TOUR_STEPS: readonly AppTourStep[] = [
  {
    id: 'home-countdowns',
    targetSelector: '[data-tour="dashboard-countdowns"]',
    title: 'Home & live countdowns',
    description:
      'See the next service and setup deadline at a glance, synced to Africa/Lagos time.',
  },
  {
    id: 'duties-checklist',
    targetSelector: '[data-tour="dashboard-duties"]',
    title: 'My duties & checklist',
    description:
      'Track your upcoming tasks and tick items off as you prepare for service.',
  },
  {
    id: 'roster',
    targetSelector: '[data-tour="nav-rosters-desktop"]',
    mobileTargetSelector: '[data-tour="nav-rosters-mobile"]',
    title: 'Service roster',
    description:
      'Check who is serving, packing lists, pickup venues, and setup times once your unit is confirmed.',
  },
  {
    id: 'library',
    targetSelector: '[data-tour="nav-library-desktop"]',
    mobileTargetSelector: '[data-tour="nav-library-mobile"]',
    title: 'SOPs & team rules',
    description:
      'Read step-by-step unit guides, safety procedures, and department standards anytime.',
  },
  {
    id: 'sync',
    targetSelector: '[data-tour="nav-sync-desktop"]',
    mobileTargetSelector: '[data-tour="nav-sync-mobile"]',
    title: 'Meet Sync, your team helper',
    description:
      'Ask Sync about service schedules, SOP steps, or department rules in plain language.',
    sampleQuestion: 'When is the next service?',
  },
  {
    id: 'notifications',
    targetSelector: '[data-tour="nav-notifications"]',
    title: 'Updates & notifications',
    description:
      'Check here for unit confirmation updates, schedule reminders, and team notices.',
  },
  {
    id: 'profile-id',
    targetSelector: '[data-tour="nav-profile-desktop"]',
    mobileTargetSelector: '[data-tour="nav-profile-mobile"]',
    title: 'Profile & Member ID Card',
    description:
      'Open your profile to view or download your offline Member ID card and replay this tour anytime.',
  },
] as const;

export type OnboardingMode = 'complete' | 'full' | 'details_only';

/**
 * Determines whether a signed-in user must complete onboarding:
 * - 'full': Brand-new account or onboardingComplete === false (all 7 steps).
 * - 'details_only': Existing member account with missing profile details (name, unit, or rules)
 *   is routed strictly through "Your details" (5), "Team rules" (6), and ID generation (7).
 * - 'complete': Onboarding complete and profile details present.
 */
export function resolveOnboardingMode(
  profile: Pick<
    UserProfile,
    'role' | 'displayName' | 'unitId' | 'onboardingComplete' | 'rulesAcknowledged'
  >,
): OnboardingMode {
  if (profile.onboardingComplete !== true) {
    return 'full';
  }
  const hasName = typeof profile.displayName === 'string' && profile.displayName.trim().length >= 2;
  const needsUnit = profile.role === 'member' || profile.role === 'unit_head';
  const hasUnit = !needsUnit || Boolean(profile.unitId);
  const hasRules = profile.role === 'admin' || profile.role === 'hod' || profile.rulesAcknowledged === true;

  if (!hasName || !hasUnit || !hasRules) {
    return 'details_only';
  }
  return 'complete';
}

export function getOnboardingStepsForMode(
  mode: Exclude<OnboardingMode, 'complete'>,
): readonly number[] {
  return mode === 'details_only' ? [5, 6, 7] : [1, 2, 3, 4, 5, 6, 7];
}

export function clampOnboardingStep(
  step: unknown,
  mode: Exclude<OnboardingMode, 'complete'> = 'full',
): number {
  const allowed = getOnboardingStepsForMode(mode);
  const num = typeof step === 'number' ? Math.round(step) : Number(step);
  if (!Number.isFinite(num)) return allowed[0];
  const minStep = allowed[0];
  const maxStep = allowed[allowed.length - 1];
  const clamped = Math.max(minStep, Math.min(maxStep, num));
  return allowed.includes(clamped) ? clamped : minStep;
}

export interface OnboardingDraft {
  step: number;
  screenId?: string;
  displayName: string;
  unitId: AssignableUnitId;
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
  photoDataUrl: string;
  rulesAgreed: boolean;
  updatedAt: string;
}

function onboardingDraftKey(uid: string): string {
  return `synergy_onboarding_draft_${uid}`;
}

export function loadOnboardingDraft(uid: string): OnboardingDraft | null {
  if (typeof window === 'undefined' || !uid) return null;
  try {
    const raw = window.localStorage.getItem(onboardingDraftKey(uid));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<OnboardingDraft>;
    if (!parsed || typeof parsed !== 'object') return null;
    const rawType = parsed.memberType;
    const memberType: MemberType =
      rawType === 'student' || rawType === 'professional' ? rawType : '';
    return {
      step: typeof parsed.step === 'number' && Number.isFinite(parsed.step)
        ? Math.max(1, Math.min(12, Math.round(parsed.step)))
        : 1,
      screenId: typeof parsed.screenId === 'string' ? parsed.screenId : undefined,
      displayName: typeof parsed.displayName === 'string' ? parsed.displayName : '',
      unitId: (typeof parsed.unitId === 'string' ? parsed.unitId : '') as AssignableUnitId,
      birthdayDay:
        typeof parsed.birthdayDay === 'number' && Number.isFinite(parsed.birthdayDay)
          ? Math.max(0, Math.min(31, Math.round(parsed.birthdayDay)))
          : 0,
      birthdayMonth:
        typeof parsed.birthdayMonth === 'number' && Number.isFinite(parsed.birthdayMonth)
          ? Math.max(0, Math.min(12, Math.round(parsed.birthdayMonth)))
          : 0,
      birthdayYear:
        typeof parsed.birthdayYear === 'number' && Number.isFinite(parsed.birthdayYear)
          ? Math.max(0, Math.min(2025, Math.round(parsed.birthdayYear)))
          : 0,
      memberType,
      academicDepartment:
        typeof parsed.academicDepartment === 'string' ? parsed.academicDepartment : '',
      course: typeof parsed.course === 'string' ? parsed.course : '',
      level: typeof parsed.level === 'string' ? parsed.level : '',
      hostel: typeof parsed.hostel === 'string' ? parsed.hostel : '',
      hobbies: Array.isArray(parsed.hobbies)
        ? parsed.hobbies.filter((x): x is string => typeof x === 'string').slice(0, 20)
        : [],
      skills: Array.isArray(parsed.skills)
        ? parsed.skills.filter((x): x is string => typeof x === 'string').slice(0, 20)
        : [],
      phone: typeof parsed.phone === 'string' ? parsed.phone : '',
      photoDataUrl: typeof parsed.photoDataUrl === 'string' ? parsed.photoDataUrl : '',
      rulesAgreed: Boolean(parsed.rulesAgreed),
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export function saveOnboardingDraft(uid: string, draft: OnboardingDraft): void {
  if (typeof window === 'undefined' || !uid) return;
  try {
    const safeStep = Number.isFinite(draft.step)
      ? Math.max(1, Math.min(12, Math.round(draft.step)))
      : 1;
    window.localStorage.setItem(
      onboardingDraftKey(uid),
      JSON.stringify({
        ...draft,
        step: safeStep,
        updatedAt: new Date().toISOString(),
      }),
    );
  } catch {
    // Non-fatal storage quota error
  }
}

export function clearOnboardingDraft(uid: string): void {
  if (typeof window === 'undefined' || !uid) return;
  try {
    window.localStorage.removeItem(onboardingDraftKey(uid));
  } catch {
    // Non-fatal
  }
}

/**
 * Public QR verification link pointing to the member's zero-PII verification page.
 */
export function buildMemberVerificationUrl(
  memberCode: string,
  origin?: string,
): string {
  const safeCode = encodeURIComponent(memberCode.trim().toUpperCase());
  const baseOrigin =
    origin ??
    (typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://synergy-hub.app');
  return `${baseOrigin.replace(/\/+$/, '')}/verify/${safeCode}`;
}

/**
 * Deterministic QR payload for a member's Technical Team ID card (legacy offline string helper).
 */
export function buildIdCardQrPayload(
  profile: Pick<UserProfile, 'memberCode' | 'displayName' | 'unitId' | 'role' | 'unitConfirmed'>,
  unitName: string,
): string {
  const status =
    profile.role === 'member' && profile.unitConfirmed === false
      ? 'pending-confirmation'
      : 'verified';
  return [
    'DCN-TECH-ID',
    `CODE:${profile.memberCode}`,
    `NAME:${profile.displayName.slice(0, 60)}`,
    `UNIT:${unitName.slice(0, 40)}`,
    `STATUS:${status}`,
  ].join('|');
}

function offlineIdCardKey(uid: string): string {
  return `synergy_id_card_offline_${uid}`;
}

export function saveIdCardOfflineSnapshot(snapshot: OfflineIdCardSnapshot): void {
  if (typeof window === 'undefined' || !snapshot.uid) return;
  try {
    window.localStorage.setItem(offlineIdCardKey(snapshot.uid), JSON.stringify(snapshot));
  } catch {
    // Non-fatal storage quota error
  }
}

export function loadIdCardOfflineSnapshot(uid: string): OfflineIdCardSnapshot | null {
  if (typeof window === 'undefined' || !uid) return null;
  try {
    const raw = window.localStorage.getItem(offlineIdCardKey(uid));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<OfflineIdCardSnapshot>;
    if (!parsed || typeof parsed.memberCode !== 'string' || typeof parsed.displayName !== 'string') {
      return null;
    }
    return parsed as OfflineIdCardSnapshot;
  } catch {
    return null;
  }
}

function localAvatarKey(uid: string): string {
  return `synergy_avatar_photo_${uid}`;
}

export function saveLocalAvatarPhoto(uid: string, dataUrl: string): void {
  if (typeof window === 'undefined' || !uid) return;
  try {
    if (!dataUrl) {
      window.localStorage.removeItem(localAvatarKey(uid));
    } else {
      window.localStorage.setItem(localAvatarKey(uid), dataUrl);
    }
  } catch {
    // Non-fatal storage quota error
  }
}

export function loadLocalAvatarPhoto(uid: string): string {
  if (typeof window === 'undefined' || !uid) return '';
  try {
    return window.localStorage.getItem(localAvatarKey(uid)) ?? '';
  } catch {
    return '';
  }
}

export interface LocalMemberVerificationEntry {
  memberCode: string;
  displayName: string;
  unitId: AssignableUnitId;
  unitName: string;
  status: 'active' | 'pending';
  updatedAt: string;
}

function localVerificationKey(memberCode: string): string {
  return `synergy_verify_card_${memberCode.trim().toUpperCase()}`;
}

export function saveLocalMemberVerification(entry: LocalMemberVerificationEntry): void {
  if (typeof window === 'undefined' || !entry.memberCode) return;
  try {
    window.localStorage.setItem(
      localVerificationKey(entry.memberCode),
      JSON.stringify({
        ...entry,
        memberCode: entry.memberCode.trim().toUpperCase(),
      }),
    );
  } catch {
    // Non-fatal
  }
}

export function loadLocalMemberVerification(
  memberCode: string,
): LocalMemberVerificationEntry | null {
  if (typeof window === 'undefined' || !memberCode) return null;
  try {
    const raw = window.localStorage.getItem(localVerificationKey(memberCode));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LocalMemberVerificationEntry>;
    if (!parsed || typeof parsed.displayName !== 'string' || typeof parsed.memberCode !== 'string') {
      return null;
    }
    return parsed as LocalMemberVerificationEntry;
  } catch {
    return null;
  }
}

export function mergeMinistryContent(
  stored: Partial<MinistryContent> | null | undefined,
): MinistryContent {
  if (!stored) return DEFAULT_MINISTRY_CONTENT;
  const units: UnitSlug[] = [
    'console',
    'maintenance-electrical',
    'audio-editing',
    'quality-control',
  ];
  const mergedUnitCopy = { ...DEFAULT_MINISTRY_CONTENT.unitCopy };
  for (const slug of units) {
    const incoming = stored.unitCopy?.[slug];
    if (incoming && typeof incoming === 'object') {
      mergedUnitCopy[slug] = {
        summary:
          typeof incoming.summary === 'string' && incoming.summary.trim()
            ? incoming.summary.trim()
            : DEFAULT_MINISTRY_CONTENT.unitCopy[slug].summary,
        details:
          typeof incoming.details === 'string' && incoming.details.trim()
            ? incoming.details.trim()
            : DEFAULT_MINISTRY_CONTENT.unitCopy[slug].details,
      };
    }
  }
  return {
    id: 'default',
    welcomeMessage:
      typeof stored.welcomeMessage === 'string' && stored.welcomeMessage.trim()
        ? stored.welcomeMessage.trim()
        : DEFAULT_MINISTRY_CONTENT.welcomeMessage,
    visionTitle:
      typeof stored.visionTitle === 'string' && stored.visionTitle.trim()
        ? stored.visionTitle.trim()
        : DEFAULT_MINISTRY_CONTENT.visionTitle,
    visionBody:
      typeof stored.visionBody === 'string' && stored.visionBody.trim()
        ? stored.visionBody.trim()
        : DEFAULT_MINISTRY_CONTENT.visionBody,
    missionTitle:
      typeof stored.missionTitle === 'string' && stored.missionTitle.trim()
        ? stored.missionTitle.trim()
        : DEFAULT_MINISTRY_CONTENT.missionTitle,
    missionBody:
      typeof stored.missionBody === 'string' && stored.missionBody.trim()
        ? stored.missionBody.trim()
        : DEFAULT_MINISTRY_CONTENT.missionBody,
    unitCopy: mergedUnitCopy,
    updatedBy: stored.updatedBy,
    updatedAt: stored.updatedAt,
  };
}
