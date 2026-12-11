import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeft,
  ArrowRight,
  Briefcase,
  Cake,
  Camera,
  Check,
  ChevronDown,
  Compass,
  GraduationCap,
  HeartHandshake,
  Home,
  Lock,
  ShieldCheck,
  Target,
  Trash2,
} from 'lucide-react';
import { BrandMark } from './BrandMark';
import { MemberIdCard } from './MemberIdCard';
import { MemberTagPicker } from './MemberTagPicker';
import {
  Avatar,
  Button,
  Card,
  ConfettiBurst,
  getUnitIcon,
} from './ui';
import { useAuth } from '../context/AuthContext';
import {
  ACADEMIC_DEPARTMENT_SUGGESTIONS,
  HOBBY_SUGGESTIONS,
  MAX_DAYS_PER_MONTH,
  MEMBER_DETAILS_PRIVACY_NOTE,
  MONTH_NAMES,
  SKILL_SUGGESTIONS,
  STUDENT_LEVEL_OPTIONS,
  getOnboardingScreenSequence,
  validateOnboardingScreen,
  type OnboardingScreenId,
} from '../domain/memberDetails';
import {
  loadOnboardingDraft,
  saveOnboardingDraft,
  type OnboardingMode,
} from '../domain/onboarding';
import { CANONICAL_UNIT_SLUGS, getUnitName } from '../domain/permissions';
import { getUnitTheme } from '../domain/unitThemes';
import type { AssignableUnitId, MemberType, UnitSlug } from '../types/synergy';

const FALLBACK_RULES = [
  {
    id: 'fallback-punctuality',
    title: 'Punctuality & Setup Readiness',
    category: 'department_rule' as const,
    content:
      'Arrive on time for your scheduled packing and setup window so soundcheck and quality checks finish calmly before doors open. If an emergency prevents you from serving, notify your Unit Head at least 48 hours ahead.',
  },
  {
    id: 'fallback-stewardship',
    title: 'Equipment Care & Stewardship',
    category: 'department_rule' as const,
    content:
      'Treat every microphone, cable, console, and power pack as ministry stewardship. Coil cables neatly over-under after service, return every item to its bay, and report any fault immediately so Maintenance can fix it early.',
  },
  {
    id: 'fallback-conduct',
    title: 'Heart of Service & Conduct',
    category: 'code_of_conduct' as const,
    content:
      'Serve with humility, warmth, and unity across all four units. Keep sanctuary communication calm and quiet during worship, support fellow volunteers, and honour church leadership in word and posture.',
  },
];

async function compressAvatarFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read photo file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file.'));
      img.onload = () => {
        const size = 160;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve('');
          return;
        }
        const minSide = Math.min(img.width, img.height);
        const sx = (img.width - minSide) / 2;
        const sy = (img.height - minSide) / 2;
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
        resolve(canvas.toDataURL('image/jpeg', 0.78));
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

interface OnboardingFlowProps {
  mode?: Exclude<OnboardingMode, 'complete'>;
}

export function OnboardingFlow({ mode = 'full' }: OnboardingFlowProps) {
  const {
    profile,
    privateInfo,
    myMemberDetails,
    units,
    rules,
    ministryContent,
    saveOnboardingProgress,
    completeOnboarding,
  } = useAuth();

  if (!profile) return null;

  const initialDraft = useMemo(() => loadOnboardingDraft(profile.uid), [profile.uid]);

  const [preferredName, setPreferredName] = useState<string>(
    () => initialDraft?.displayName || myMemberDetails?.preferredName || profile.displayName || '',
  );
  const [selectedUnit, setSelectedUnit] = useState<AssignableUnitId>(
    () => (initialDraft?.unitId || profile.unitId || '') as AssignableUnitId,
  );
  const [birthdayMonth, setBirthdayMonth] = useState<number>(
    () => initialDraft?.birthdayMonth || myMemberDetails?.birthdayMonth || 0,
  );
  const [birthdayDay, setBirthdayDay] = useState<number>(
    () => initialDraft?.birthdayDay || myMemberDetails?.birthdayDay || 0,
  );
  const [birthdayYearInput, setBirthdayYearInput] = useState<string>(() => {
    const yr = initialDraft?.birthdayYear || myMemberDetails?.birthdayYear || 0;
    return yr >= 1920 ? String(yr) : '';
  });
  const [memberType, setMemberType] = useState<MemberType>(
    () => initialDraft?.memberType || myMemberDetails?.memberType || '',
  );
  const [academicDepartment, setAcademicDepartment] = useState<string>(
    () => initialDraft?.academicDepartment || myMemberDetails?.academicDepartment || '',
  );
  const [course, setCourse] = useState<string>(
    () => initialDraft?.course || myMemberDetails?.course || '',
  );
  const [level, setLevel] = useState<string>(
    () => initialDraft?.level || myMemberDetails?.level || '',
  );
  const [hostel, setHostel] = useState<string>(
    () => initialDraft?.hostel || myMemberDetails?.hostel || '',
  );
  const [hobbies, setHobbies] = useState<string[]>(
    () => initialDraft?.hobbies ?? myMemberDetails?.hobbies ?? [],
  );
  const [skills, setSkills] = useState<string[]>(
    () => initialDraft?.skills ?? myMemberDetails?.skills ?? [],
  );
  const [phone, setPhone] = useState<string>(
    () => initialDraft?.phone || privateInfo?.phone || '',
  );
  const [photoPreview, setPhotoPreview] = useState<string>(
    () => initialDraft?.photoDataUrl || profile.photoURL || '',
  );
  const [rulesAgreed, setRulesAgreed] = useState<boolean>(
    () => Boolean(initialDraft?.rulesAgreed || profile.rulesAcknowledged),
  );

  const screenSequence = useMemo(
    () => getOnboardingScreenSequence(mode, memberType),
    [mode, memberType],
  );

  const [screenId, setScreenId] = useState<OnboardingScreenId>(() => {
    const initialSeq = getOnboardingScreenSequence(
      mode,
      initialDraft?.memberType || myMemberDetails?.memberType || '',
    );
    if (
      initialDraft?.screenId &&
      (initialSeq as readonly string[]).includes(initialDraft.screenId)
    ) {
      return initialDraft.screenId as OnboardingScreenId;
    }
    const savedIndex = (initialDraft?.step ?? profile.onboardingStep ?? 1) - 1;
    return initialSeq[Math.max(0, Math.min(initialSeq.length - 1, savedIndex))] ?? initialSeq[0];
  });

  const [direction, setDirection] = useState<1 | -1>(1);
  const [expandedUnit, setExpandedUnit] = useState<UnitSlug | null>(null);
  const [showOptionalContact, setShowOptionalContact] = useState<boolean>(
    () => Boolean(phone || photoPreview),
  );
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [finishing, setFinishing] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const currentIndex = Math.max(0, screenSequence.indexOf(screenId));
  const totalScreens = screenSequence.length;
  const progressPercent = Math.round(((currentIndex + 1) / totalScreens) * 100);
  const isLastScreen = screenId === 'done';

  // Keep screenId valid if memberType or mode changes
  useEffect(() => {
    if (!screenSequence.includes(screenId)) {
      setScreenId(screenSequence[0]);
    }
  }, [screenId, screenSequence]);

  // Clamp birthday day when month changes (e.g., 31 -> 29 for Feb)
  const maxDayForSelectedMonth = birthdayMonth > 0 ? (MAX_DAYS_PER_MONTH[birthdayMonth] ?? 31) : 31;
  useEffect(() => {
    if (birthdayDay > maxDayForSelectedMonth) {
      setBirthdayDay(maxDayForSelectedMonth);
    }
  }, [birthdayDay, maxDayForSelectedMonth]);

  const parsedBirthdayYear = useMemo(() => {
    const trimmed = birthdayYearInput.trim();
    if (!trimmed) return 0;
    const n = Number(trimmed);
    return Number.isInteger(n) ? n : -1;
  }, [birthdayYearInput]);

  const firstName = useMemo(() => {
    const raw = (preferredName || profile.displayName || 'Friend').trim();
    return raw.split(/\s+/)[0] || 'Friend';
  }, [preferredName, profile.displayName]);

  const activeRules = useMemo(() => {
    const live = rules.filter((r) => r.isActive);
    return live.length > 0 ? live : FALLBACK_RULES;
  }, [rules]);

  const chosenTheme = getUnitTheme(selectedUnit);
  const chosenUnitName = getUnitName(selectedUnit, units);

  // Persist draft locally on every field/screen change so refreshing resumes seamlessly
  useEffect(() => {
    saveOnboardingDraft(profile.uid, {
      step: currentIndex + 1,
      screenId,
      displayName: preferredName,
      unitId: selectedUnit,
      birthdayDay,
      birthdayMonth,
      birthdayYear: parsedBirthdayYear > 0 ? parsedBirthdayYear : 0,
      memberType,
      academicDepartment,
      course,
      level,
      hostel,
      hobbies,
      skills,
      phone,
      photoDataUrl: photoPreview,
      rulesAgreed,
      updatedAt: new Date().toISOString(),
    });
  }, [
    academicDepartment,
    birthdayDay,
    birthdayMonth,
    course,
    currentIndex,
    hobbies,
    hostel,
    level,
    memberType,
    parsedBirthdayYear,
    phone,
    photoPreview,
    preferredName,
    profile.uid,
    rulesAgreed,
    screenId,
    selectedUnit,
    skills,
  ]);

  const navigateToScreen = (
    targetId: OnboardingScreenId,
    dir: 1 | -1,
    seqOverride?: readonly OnboardingScreenId[],
  ) => {
    const seq = seqOverride ?? screenSequence;
    const targetIdx = Math.max(0, seq.indexOf(targetId));
    setFieldErrors({});
    setDirection(dir);
    setScreenId(targetId);
    void saveOnboardingProgress(targetIdx + 1, {
      displayName: preferredName.trim() || profile.displayName,
      unitId: selectedUnit,
      photoURL: photoPreview,
      rulesAcknowledged: rulesAgreed,
    });
  };

  const handleBack = () => {
    if (currentIndex > 0) {
      navigateToScreen(screenSequence[currentIndex - 1], -1);
    }
  };

  const handleNext = async (skipOptional = false) => {
    if (!skipOptional) {
      const validation = validateOnboardingScreen(screenId, {
        preferredName,
        unitId: selectedUnit,
        birthdayDay,
        birthdayMonth,
        birthdayYear: parsedBirthdayYear,
        memberType,
        academicDepartment,
        course,
        level,
        hostel,
        rulesAgreed,
      });
      if (!validation.valid) {
        setFieldErrors(validation.errors);
        return;
      }
    }

    if (!isLastScreen) {
      const nextSeq = getOnboardingScreenSequence(mode, memberType);
      const nextIdx = nextSeq.indexOf(screenId) + 1;
      const nextScreen = nextSeq[nextIdx] ?? 'done';
      navigateToScreen(nextScreen, 1, nextSeq);
      return;
    }

    if (!selectedUnit) {
      navigateToScreen('basics', -1);
      return;
    }

    setFinishing(true);
    try {
      await completeOnboarding({
        displayName: preferredName.trim() || profile.displayName,
        unitId: selectedUnit,
        birthdayDay,
        birthdayMonth,
        birthdayYear: parsedBirthdayYear > 0 ? parsedBirthdayYear : 0,
        memberType,
        academicDepartment: memberType === 'student' ? academicDepartment.trim() : '',
        course: memberType === 'student' ? course.trim() : '',
        level: memberType === 'student' ? level.trim() : '',
        hostel: memberType === 'student' ? hostel.trim() : '',
        hobbies,
        skills,
        phone,
        photoURL: photoPreview,
        rulesAcknowledged: true,
      });
    } finally {
      setFinishing(false);
    }
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setPhotoError(null);
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setPhotoError('Please choose a JPG, PNG, or WebP photo.');
      return;
    }
    if (file.size > 6 * 1024 * 1024) {
      setPhotoError('Photo must be smaller than 6 MB.');
      return;
    }
    try {
      const compressed = await compressAvatarFile(file);
      if (compressed) {
        setPhotoPreview(compressed);
      }
    } catch {
      setPhotoError('Could not load that image. Try another photo.');
    }
  };

  const clearError = (key: string) => {
    setFieldErrors((prev) => {
      if (!(key in prev)) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const isOffCampus = hostel.trim().toLowerCase() === 'off-campus';

  return (
    <div
      className="min-h-screen bg-[#FAFAF7] text-[#0A0A0A] flex flex-col justify-between overflow-x-clip"
      data-testid="onboarding-flow"
      data-step={currentIndex + 1}
      data-screen={screenId}
      data-mode={mode}
    >
      {/* Top Progress Header with Back Button & Smooth Animated Progress Bar */}
      <header className="sticky top-0 z-20 px-4 sm:px-6 lg:px-8 pt-4 pb-3 bg-[#FAFAF7]/90 backdrop-blur-md border-b border-[#0A0A0A]/[0.05]">
        <div className="max-w-2xl mx-auto space-y-2.5">
          <div className="flex items-center justify-between gap-3">
            <div className="w-24 flex items-center">
              {currentIndex > 0 ? (
                <button
                  type="button"
                  onClick={handleBack}
                  data-testid="onboarding-back-btn"
                  className="inline-flex items-center gap-1.5 min-h-[40px] px-2.5 -ml-2.5 rounded-full text-sm font-bold text-[#0A0A0A] hover:bg-[#0A0A0A]/[0.06] transition-colors"
                  aria-label="Go back to previous screen"
                >
                  <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                  Back
                </button>
              ) : (
                <BrandMark size="sm" />
              )}
            </div>

            <div className="flex-1 text-center">
              <span className="text-xs font-extrabold text-[#5C5C5C] tracking-tight">
                {screenId === 'basics'
                  ? 'The basics'
                  : screenId === 'life_stage'
                    ? 'About you'
                    : screenId === 'student_details'
                      ? 'Student details'
                      : screenId === 'personal'
                        ? 'Make it personal'
                        : screenId === 'rules'
                          ? 'Team rules'
                          : screenId === 'done'
                            ? 'Member ID'
                            : 'Welcome to Synergy Hub'}
              </span>
            </div>

            <div className="w-24 text-right">
              <span className="text-xs font-bold tabular-nums text-[#5C5C5C]">
                {currentIndex + 1} / {totalScreens}
              </span>
            </div>
          </div>

          {/* Smooth Progress Bar */}
          <div
            className="h-1.5 w-full rounded-full bg-[#0A0A0A]/10 overflow-hidden"
            role="progressbar"
            aria-label={`Onboarding progress: step ${currentIndex + 1} of ${totalScreens}`}
            aria-valuemin={1}
            aria-valuemax={totalScreens}
            aria-valuenow={currentIndex + 1}
          >
            <motion.div
              className="h-full rounded-full bg-[#FFC20E]"
              initial={false}
              animate={{ width: `${progressPercent}%` }}
              transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
            />
          </div>
        </div>
      </header>

      {/* Main Carousel Stage */}
      <main className="flex-1 flex items-center justify-center px-4 sm:px-6 lg:px-8 pt-5 pb-10 sm:py-10 sm:pb-14">
        <div className="w-full max-w-2xl">
          <AnimatePresence mode="wait" initial={false} custom={direction}>
            <motion.div
              key={screenId}
              custom={direction}
              initial={{ opacity: 0, x: direction * 28 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: direction * -28 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              className="w-full"
            >
              {/* SCREEN 1: WELCOME */}
              {screenId === 'welcome' && (
                <div className="text-center space-y-6 py-4">
                  <div className="flex flex-col items-center gap-4">
                    <div className="w-20 h-20 rounded-[24px] bg-[#0A0A0A] flex items-center justify-center shadow-[0_14px_34px_rgba(10,10,10,0.16)] ring-4 ring-[#FFC20E]/25">
                      <BrandMark size="lg" inverted />
                    </div>
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FFF4CC] px-3.5 py-1.5 text-xs font-bold text-[#0A0A0A]">
                      <HeartHandshake className="w-3.5 h-3.5" aria-hidden="true" />
                      Disciples Christian Network · Technical Team
                    </span>
                  </div>

                  <div className="space-y-3">
                    <h1 className="text-[32px] sm:text-[40px] font-extrabold tracking-tight text-[#0A0A0A] leading-[1.1]">
                      Welcome, {firstName}.
                    </h1>
                    <p className="text-lg sm:text-xl font-bold text-[#0A0A0A] leading-snug max-w-md mx-auto">
                      It&apos;s a privilege to have you on the Technical Team.
                    </p>
                    <p className="text-sm sm:text-base text-[#5C5C5C] leading-relaxed max-w-md mx-auto">
                      {ministryContent.welcomeMessage}
                    </p>
                  </div>
                </div>
              )}

              {/* SCREEN 2: OUR VISION */}
              {screenId === 'vision' && (
                <div className="space-y-5">
                  <div className="text-center space-y-1.5">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FFF4CC] px-3 py-1 text-xs font-bold text-[#0A0A0A]">
                      <Compass className="w-3.5 h-3.5" aria-hidden="true" />
                      Why we serve
                    </span>
                    <h1 className="text-[28px] sm:text-[32px] font-extrabold tracking-tight text-[#0A0A0A]">
                      {ministryContent.visionTitle}
                    </h1>
                  </div>

                  <Card padding="lg" className="relative overflow-hidden space-y-4">
                    <div className="w-12 h-1.5 rounded-full bg-[#FFC20E]" aria-hidden="true" />
                    <p className="text-lg sm:text-xl font-bold text-[#0A0A0A] leading-relaxed">
                      {ministryContent.visionBody}
                    </p>
                    <p className="text-xs font-semibold text-[#5C5C5C]">
                      Disciples Christian Network — Technical Team Ministry
                    </p>
                  </Card>
                </div>
              )}

              {/* SCREEN 3: OUR MISSION */}
              {screenId === 'mission' && (
                <div className="space-y-5">
                  <div className="text-center space-y-1.5">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FFF4CC] px-3 py-1 text-xs font-bold text-[#0A0A0A]">
                      <Target className="w-3.5 h-3.5" aria-hidden="true" />
                      How we serve
                    </span>
                    <h1 className="text-[28px] sm:text-[32px] font-extrabold tracking-tight text-[#0A0A0A]">
                      {ministryContent.missionTitle}
                    </h1>
                  </div>

                  <Card padding="lg" className="relative overflow-hidden space-y-4">
                    <div className="w-12 h-1.5 rounded-full bg-[#FFC20E]" aria-hidden="true" />
                    <p className="text-lg sm:text-xl font-bold text-[#0A0A0A] leading-relaxed">
                      {ministryContent.missionBody}
                    </p>
                    <p className="text-xs font-semibold text-[#5C5C5C]">
                      Every unit plays a vital part before, during, and after service.
                    </p>
                  </Card>
                </div>
              )}

              {/* SCREEN 4: MEET THE DEPARTMENTS */}
              {screenId === 'departments' && (
                <div className="space-y-5">
                  <div className="text-center space-y-1.5">
                    <h1 className="text-[26px] sm:text-[30px] font-extrabold tracking-tight text-[#0A0A0A]">
                      Meet the departments
                    </h1>
                    <p className="text-sm text-[#5C5C5C]">
                      Four units working as one team. Tap any card to learn more.
                    </p>
                  </div>

                  <div className="space-y-3">
                    {CANONICAL_UNIT_SLUGS.map((slug) => {
                      const theme = getUnitTheme(slug);
                      const copy = ministryContent.unitCopy[slug];
                      const isExpanded = expandedUnit === slug;
                      const unitName = getUnitName(slug, units);
                      const UnitIcon = getUnitIcon(slug);

                      return (
                        <button
                          key={slug}
                          type="button"
                          aria-expanded={isExpanded}
                          onClick={() =>
                            setExpandedUnit((prev) => (prev === slug ? null : slug))
                          }
                          className={`w-full text-left rounded-[16px] bg-white p-4 transition-all shadow-[0_2px_12px_rgba(10,10,10,0.05)] border ${
                            isExpanded
                              ? 'border-[#FFC20E] ring-2 ring-[#FFC20E]/25'
                              : 'border-[#0A0A0A]/[0.06] hover:border-[#0A0A0A]/15'
                          }`}
                        >
                          <div className="flex items-start gap-3.5">
                            <span
                              className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${
                                theme?.badgeIconBgClass ?? 'bg-[#FFC20E] text-[#0A0A0A]'
                              }`}
                              aria-hidden="true"
                            >
                              <UnitIcon className="w-5 h-5" />
                            </span>

                            <div className="flex-1 min-w-0">
                              <div className="flex items-center justify-between gap-2">
                                <h2 className="text-base font-extrabold text-[#0A0A0A]">
                                  {unitName}
                                </h2>
                                <ChevronDown
                                  className={`w-4 h-4 text-[#5C5C5C] shrink-0 transition-transform duration-200 ${
                                    isExpanded ? 'rotate-180 text-[#0A0A0A]' : ''
                                  }`}
                                  aria-hidden="true"
                                />
                              </div>
                              <p className="text-xs sm:text-sm text-[#5C5C5C] mt-1 leading-relaxed">
                                {copy.summary}
                              </p>

                              <AnimatePresence initial={false}>
                                {isExpanded && (
                                  <motion.div
                                    initial={{ opacity: 0, height: 0 }}
                                    animate={{ opacity: 1, height: 'auto' }}
                                    exit={{ opacity: 0, height: 0 }}
                                    transition={{ duration: 0.2 }}
                                    className="overflow-hidden"
                                  >
                                    <div className="mt-3 pt-3 border-t border-[#0A0A0A]/[0.06] space-y-1.5">
                                      <p className="text-xs sm:text-sm text-[#0A0A0A] leading-relaxed">
                                        {copy.details}
                                      </p>
                                      {theme && (
                                        <p className="text-[11px] font-bold text-[#5C5C5C]">
                                          {theme.heroLine}
                                        </p>
                                      )}
                                    </div>
                                  </motion.div>
                                )}
                              </AnimatePresence>
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* SCREEN A: THE BASICS */}
              {screenId === 'basics' && (
                <div className="space-y-5" data-testid="onboarding-screen-basics">
                  <div className="text-center space-y-1">
                    <h1 className="text-[26px] sm:text-[30px] font-extrabold tracking-tight text-[#0A0A0A]">
                      Let&apos;s start with the basics
                    </h1>
                    <p className="text-sm text-[#5C5C5C]">
                      We&apos;ll set up your workspace, unit placement, and Member ID card.
                    </p>
                  </div>

                  <Card padding="md" className="space-y-5">
                    {/* Preferred Name */}
                    <div>
                      <label
                        htmlFor="onboarding-preferred-name"
                        className="block text-sm font-extrabold text-[#0A0A0A] mb-1.5"
                      >
                        What should we call you?
                      </label>
                      <input
                        id="onboarding-preferred-name"
                        type="text"
                        required
                        minLength={2}
                        maxLength={100}
                        value={preferredName}
                        onChange={(e) => {
                          setPreferredName(e.target.value);
                          clearError('preferredName');
                        }}
                        placeholder="Your preferred name"
                        className={`w-full min-h-[46px] px-4 py-2.5 rounded-[12px] border bg-[#FAFAF7] text-sm font-semibold text-[#0A0A0A] focus:bg-white focus:outline-none ${
                          fieldErrors.preferredName
                            ? 'border-[#DC2626]'
                            : 'border-[#0A0A0A]/15 focus:border-[#0A0A0A]'
                        }`}
                      />
                      {fieldErrors.preferredName && (
                        <p
                          role="alert"
                          data-testid="error-preferred-name"
                          className="text-xs font-semibold text-[#DC2626] mt-1.5"
                        >
                          {fieldErrors.preferredName}
                        </p>
                      )}
                    </div>

                    {/* Which ministry unit are you joining? */}
                    <div>
                      <p className="text-sm font-extrabold text-[#0A0A0A] mb-2">
                        Which ministry unit are you joining?
                      </p>
                      <div
                        className="grid grid-cols-1 sm:grid-cols-2 gap-2.5"
                        role="radiogroup"
                        aria-label="Which ministry unit are you joining?"
                      >
                        {CANONICAL_UNIT_SLUGS.map((slug) => {
                          const isSelected = selectedUnit === slug;
                          const unitName = getUnitName(slug, units);
                          const theme = getUnitTheme(slug);
                          const UnitIcon = getUnitIcon(slug);
                          return (
                            <button
                              key={slug}
                              type="button"
                              role="radio"
                              aria-checked={isSelected}
                              data-testid={`onboarding-unit-${slug}`}
                              onClick={() => {
                                setSelectedUnit(slug);
                                clearError('unitId');
                              }}
                              className={`flex items-center gap-3 p-3.5 rounded-[14px] text-left transition-all border ${
                                isSelected
                                  ? 'bg-[#0A0A0A] text-white border-[#0A0A0A] shadow-[0_6px_18px_rgba(10,10,10,0.16)]'
                                  : 'bg-[#FAFAF7] text-[#0A0A0A] border-[#0A0A0A]/10 hover:bg-white hover:border-[#0A0A0A]/25'
                              }`}
                            >
                              <span
                                className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${
                                  isSelected
                                    ? 'bg-[#FFC20E] text-[#0A0A0A]'
                                    : theme?.badgeIconBgClass ?? 'bg-[#FFF4CC] text-[#0A0A0A]'
                                }`}
                                aria-hidden="true"
                              >
                                <UnitIcon className="w-4 h-4" />
                              </span>
                              <div className="min-w-0 flex-1">
                                <p className="text-sm font-extrabold leading-tight truncate">
                                  {unitName}
                                </p>
                                <p
                                  className={`text-[11px] truncate mt-0.5 ${
                                    isSelected ? 'text-white/75' : 'text-[#5C5C5C]'
                                  }`}
                                >
                                  {theme?.mood}
                                </p>
                              </div>
                              {isSelected && (
                                <span className="w-5 h-5 rounded-full bg-[#FFC20E] text-[#0A0A0A] flex items-center justify-center shrink-0">
                                  <Check className="w-3.5 h-3.5 stroke-[3]" aria-hidden="true" />
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                      {fieldErrors.unitId && (
                        <p
                          role="alert"
                          data-testid="error-unit-id"
                          className="text-xs font-semibold text-[#DC2626] mt-1.5"
                        >
                          {fieldErrors.unitId}
                        </p>
                      )}
                    </div>

                    {/* Birthday (Day & Month required, Year optional) */}
                    <div className="pt-3 border-t border-[#0A0A0A]/[0.06] space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <label
                          htmlFor="onboarding-birthday-month"
                          className="text-sm font-extrabold text-[#0A0A0A] inline-flex items-center gap-1.5"
                        >
                          <Cake className="w-4 h-4 text-[#D9A300]" aria-hidden="true" />
                          When&apos;s your birthday?
                        </label>
                        <span className="text-xs font-semibold text-[#5C5C5C]">
                          So we can celebrate you.
                        </span>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                        <div>
                          <label htmlFor="onboarding-birthday-month" className="sr-only">
                            Birth month
                          </label>
                          <select
                            id="onboarding-birthday-month"
                            data-testid="onboarding-birthday-month"
                            value={birthdayMonth || ''}
                            onChange={(e) => {
                              setBirthdayMonth(Number(e.target.value) || 0);
                              clearError('birthday');
                            }}
                            className={`w-full min-h-[44px] px-3 py-2 rounded-[12px] border bg-[#FAFAF7] text-sm font-semibold text-[#0A0A0A] focus:bg-white focus:outline-none ${
                              fieldErrors.birthday
                                ? 'border-[#DC2626]'
                                : 'border-[#0A0A0A]/15 focus:border-[#0A0A0A]'
                            }`}
                          >
                            <option value="">Month *</option>
                            {MONTH_NAMES.map((m, idx) => (
                              <option key={m} value={idx + 1}>
                                {m}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label htmlFor="onboarding-birthday-day" className="sr-only">
                            Birth day
                          </label>
                          <select
                            id="onboarding-birthday-day"
                            data-testid="onboarding-birthday-day"
                            value={birthdayDay || ''}
                            onChange={(e) => {
                              setBirthdayDay(Number(e.target.value) || 0);
                              clearError('birthday');
                            }}
                            className={`w-full min-h-[44px] px-3 py-2 rounded-[12px] border bg-[#FAFAF7] text-sm font-semibold text-[#0A0A0A] focus:bg-white focus:outline-none ${
                              fieldErrors.birthday
                                ? 'border-[#DC2626]'
                                : 'border-[#0A0A0A]/15 focus:border-[#0A0A0A]'
                            }`}
                          >
                            <option value="">Day *</option>
                            {Array.from({ length: maxDayForSelectedMonth }, (_, i) => i + 1).map(
                              (dayNum) => (
                                <option key={dayNum} value={dayNum}>
                                  {dayNum}
                                </option>
                              ),
                            )}
                          </select>
                        </div>

                        <div className="col-span-2 sm:col-span-1">
                          <label htmlFor="onboarding-birthday-year" className="sr-only">
                            Birth year (optional)
                          </label>
                          <input
                            id="onboarding-birthday-year"
                            data-testid="onboarding-birthday-year"
                            type="text"
                            inputMode="numeric"
                            maxLength={4}
                            value={birthdayYearInput}
                            onChange={(e) => {
                              setBirthdayYearInput(e.target.value.replace(/[^0-9]/g, ''));
                              clearError('birthdayYear');
                            }}
                            placeholder="Year (optional)"
                            className={`w-full min-h-[44px] px-3.5 py-2 rounded-[12px] border bg-[#FAFAF7] text-sm font-semibold text-[#0A0A0A] placeholder:font-normal focus:bg-white focus:outline-none ${
                              fieldErrors.birthdayYear
                                ? 'border-[#DC2626]'
                                : 'border-[#0A0A0A]/15 focus:border-[#0A0A0A]'
                            }`}
                          />
                        </div>
                      </div>

                      {fieldErrors.birthday && (
                        <p
                          role="alert"
                          data-testid="error-birthday"
                          className="text-xs font-semibold text-[#DC2626]"
                        >
                          {fieldErrors.birthday}
                        </p>
                      )}
                      {fieldErrors.birthdayYear && (
                        <p
                          role="alert"
                          data-testid="error-birthday-year"
                          className="text-xs font-semibold text-[#DC2626]"
                        >
                          {fieldErrors.birthdayYear}
                        </p>
                      )}
                    </div>

                    {/* Optional Phone & Profile Photo toggle */}
                    <div className="pt-3 border-t border-[#0A0A0A]/[0.06]">
                      <button
                        type="button"
                        onClick={() => setShowOptionalContact((prev) => !prev)}
                        className="inline-flex items-center gap-1.5 text-xs font-bold text-[#5C5C5C] hover:text-[#0A0A0A] transition-colors"
                      >
                        <ChevronDown
                          className={`w-3.5 h-3.5 transition-transform ${
                            showOptionalContact ? 'rotate-180' : ''
                          }`}
                          aria-hidden="true"
                        />
                        {showOptionalContact
                          ? 'Hide optional phone & profile photo'
                          : 'Add phone number or profile photo (optional)'}
                      </button>

                      {showOptionalContact && (
                        <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-4">
                          <div>
                            <label
                              htmlFor="onboarding-phone"
                              className="block text-xs font-bold text-[#0A0A0A] mb-1.5"
                            >
                              Phone number{' '}
                              <span className="font-medium text-[#5C5C5C]">(optional)</span>
                            </label>
                            <input
                              id="onboarding-phone"
                              type="tel"
                              maxLength={32}
                              value={phone}
                              onChange={(e) => setPhone(e.target.value)}
                              placeholder="+234 800 000 0000"
                              className="w-full min-h-[44px] px-3.5 py-2 rounded-[12px] border border-[#0A0A0A]/15 bg-[#FAFAF7] text-sm text-[#0A0A0A] focus:bg-white focus:outline-none focus:border-[#0A0A0A]"
                            />
                          </div>

                          <div>
                            <p className="text-xs font-bold text-[#0A0A0A] mb-1.5">
                              Profile photo{' '}
                              <span className="font-medium text-[#5C5C5C]">(optional)</span>
                            </p>
                            <div className="flex items-center gap-3">
                              <Avatar
                                name={preferredName || profile.displayName}
                                src={photoPreview}
                                size="sm"
                              />
                              <input
                                ref={fileInputRef}
                                type="file"
                                accept="image/*"
                                onChange={handlePhotoUpload}
                                className="sr-only"
                                aria-label="Upload profile photo"
                              />
                              <button
                                type="button"
                                onClick={() => fileInputRef.current?.click()}
                                className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-full border border-[#0A0A0A]/15 bg-white text-xs font-bold text-[#0A0A0A] hover:bg-[#FAFAF7] transition-colors"
                              >
                                <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                                {photoPreview ? 'Change' : 'Add photo'}
                              </button>
                              {photoPreview && (
                                <button
                                  type="button"
                                  onClick={() => setPhotoPreview('')}
                                  className="p-2 rounded-full text-[#5C5C5C] hover:text-[#DC2626] hover:bg-[#FEE2E2]/50 transition-colors"
                                  aria-label="Remove profile photo"
                                >
                                  <Trash2 className="w-4 h-4" aria-hidden="true" />
                                </button>
                              )}
                            </div>
                            {photoError && (
                              <p className="text-xs text-[#DC2626] font-medium mt-1">
                                {photoError}
                              </p>
                            )}
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Privacy note */}
                    <p className="flex items-start gap-2 rounded-xl bg-[#FAFAF7] px-3.5 py-2.5 text-xs text-[#5C5C5C]">
                      <Lock className="w-3.5 h-3.5 text-[#0A0A0A] shrink-0 mt-0.5" aria-hidden="true" />
                      <span>{MEMBER_DETAILS_PRIVACY_NOTE}</span>
                    </p>
                  </Card>
                </div>
              )}

              {/* SCREEN B: WHERE ARE YOU IN LIFE? */}
              {screenId === 'life_stage' && (
                <div className="space-y-5" data-testid="onboarding-screen-life-stage">
                  <div className="text-center space-y-1.5">
                    <h1 className="text-[26px] sm:text-[30px] font-extrabold tracking-tight text-[#0A0A0A]">
                      Where are you in life?
                    </h1>
                    <p className="text-sm text-[#5C5C5C]">
                      This helps your unit leaders plan around exams, schedules, and campus transport.
                    </p>
                  </div>

                  <div
                    className="grid grid-cols-1 sm:grid-cols-2 gap-3.5"
                    role="radiogroup"
                    aria-label="Where are you in life?"
                  >
                    <motion.button
                      type="button"
                      role="radio"
                      aria-checked={memberType === 'student'}
                      data-testid="life-stage-student-card"
                      whileTap={{ scale: 0.98 }}
                      onClick={() => {
                        setMemberType('student');
                        clearError('memberType');
                      }}
                      className={`text-left rounded-[20px] p-6 border-2 transition-all flex flex-col justify-between gap-5 min-h-[176px] ${
                        memberType === 'student'
                          ? 'bg-[#0A0A0A] text-white border-[#0A0A0A] shadow-[0_14px_32px_rgba(10,10,10,0.18)]'
                          : 'bg-white text-[#0A0A0A] border-[#0A0A0A]/10 hover:border-[#0A0A0A]/30 shadow-[0_2px_12px_rgba(10,10,10,0.04)]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`w-12 h-12 rounded-2xl flex items-center justify-center ${
                            memberType === 'student'
                              ? 'bg-[#FFC20E] text-[#0A0A0A]'
                              : 'bg-[#FFF4CC] text-[#0A0A0A]'
                          }`}
                        >
                          <GraduationCap className="w-6 h-6" aria-hidden="true" />
                        </span>
                        {memberType === 'student' && (
                          <span className="w-6 h-6 rounded-full bg-[#FFC20E] text-[#0A0A0A] flex items-center justify-center">
                            <Check className="w-4 h-4 stroke-[3]" aria-hidden="true" />
                          </span>
                        )}
                      </div>
                      <div>
                        <p className="text-lg font-extrabold leading-tight">
                          I&apos;m a student
                        </p>
                        <p
                          className={`text-xs mt-1.5 leading-relaxed ${
                            memberType === 'student' ? 'text-white/75' : 'text-[#5C5C5C]'
                          }`}
                        >
                          Currently studying at university, polytechnic, or college.
                        </p>
                      </div>
                    </motion.button>

                    <motion.button
                      type="button"
                      role="radio"
                      aria-checked={memberType === 'professional'}
                      data-testid="life-stage-professional-card"
                      whileTap={{ scale: 0.98 }}
                      onClick={() => {
                        setMemberType('professional');
                        clearError('memberType');
                      }}
                      className={`text-left rounded-[20px] p-6 border-2 transition-all flex flex-col justify-between gap-5 min-h-[176px] ${
                        memberType === 'professional'
                          ? 'bg-[#0A0A0A] text-white border-[#0A0A0A] shadow-[0_14px_32px_rgba(10,10,10,0.18)]'
                          : 'bg-white text-[#0A0A0A] border-[#0A0A0A]/10 hover:border-[#0A0A0A]/30 shadow-[0_2px_12px_rgba(10,10,10,0.04)]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`w-12 h-12 rounded-2xl flex items-center justify-center ${
                            memberType === 'professional'
                              ? 'bg-[#FFC20E] text-[#0A0A0A]'
                              : 'bg-[#FFF4CC] text-[#0A0A0A]'
                          }`}
                        >
                          <Briefcase className="w-6 h-6" aria-hidden="true" />
                        </span>
                        {memberType === 'professional' && (
                          <span className="w-6 h-6 rounded-full bg-[#FFC20E] text-[#0A0A0A] flex items-center justify-center">
                            <Check className="w-4 h-4 stroke-[3]" aria-hidden="true" />
                          </span>
                        )}
                      </div>
                      <div>
                        <p className="text-lg font-extrabold leading-tight">
                          I&apos;m a professional
                        </p>
                        <p
                          className={`text-xs mt-1.5 leading-relaxed ${
                            memberType === 'professional' ? 'text-white/75' : 'text-[#5C5C5C]'
                          }`}
                        >
                          Working, running a business, or serving post-graduation.
                        </p>
                      </div>
                    </motion.button>
                  </div>

                  {fieldErrors.memberType && (
                    <p
                      role="alert"
                      data-testid="error-member-type"
                      className="text-xs font-semibold text-[#DC2626] text-center"
                    >
                      {fieldErrors.memberType}
                    </p>
                  )}

                  <p className="flex items-center justify-center gap-2 text-xs text-[#5C5C5C]">
                    <Lock className="w-3.5 h-3.5 text-[#0A0A0A]" aria-hidden="true" />
                    <span>{MEMBER_DETAILS_PRIVACY_NOTE}</span>
                  </p>
                </div>
              )}

              {/* SCREEN B2: STUDENT DETAILS (ONLY SHOWN FOR STUDENTS) */}
              {screenId === 'student_details' && (
                <div className="space-y-5" data-testid="onboarding-screen-student-details">
                  <div className="text-center space-y-1">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FFF4CC] px-3 py-1 text-xs font-bold text-[#0A0A0A]">
                      <GraduationCap className="w-3.5 h-3.5" aria-hidden="true" />
                      Campus life
                    </span>
                    <h1 className="text-[26px] sm:text-[30px] font-extrabold tracking-tight text-[#0A0A0A]">
                      Tell us about your studies
                    </h1>
                    <p className="text-sm text-[#5C5C5C]">
                      Helps your unit connect you with teammates nearby and support you during exams.
                    </p>
                  </div>

                  <Card padding="md" className="space-y-4">
                    {/* Academic department / faculty */}
                    <div>
                      <label
                        htmlFor="onboarding-academic-dept"
                        className="block text-sm font-extrabold text-[#0A0A0A] mb-1.5"
                      >
                        Academic department or faculty
                      </label>
                      <input
                        id="onboarding-academic-dept"
                        data-testid="onboarding-academic-dept"
                        list="academic-dept-suggestions"
                        type="text"
                        maxLength={120}
                        value={academicDepartment}
                        onChange={(e) => {
                          setAcademicDepartment(e.target.value);
                          clearError('academicDepartment');
                        }}
                        placeholder="e.g. Faculty of Engineering"
                        className={`w-full min-h-[44px] px-4 py-2.5 rounded-[12px] border bg-[#FAFAF7] text-sm font-semibold text-[#0A0A0A] focus:bg-white focus:outline-none ${
                          fieldErrors.academicDepartment
                            ? 'border-[#DC2626]'
                            : 'border-[#0A0A0A]/15 focus:border-[#0A0A0A]'
                        }`}
                      />
                      <datalist id="academic-dept-suggestions">
                        {ACADEMIC_DEPARTMENT_SUGGESTIONS.map((item) => (
                          <option key={item} value={item} />
                        ))}
                      </datalist>
                      <div className="flex flex-wrap gap-1.5 mt-2">
                        {ACADEMIC_DEPARTMENT_SUGGESTIONS.slice(0, 4).map((sug) => (
                          <button
                            key={sug}
                            type="button"
                            onClick={() => {
                              setAcademicDepartment(sug);
                              clearError('academicDepartment');
                            }}
                            className={`px-2.5 py-1 rounded-full text-[11px] font-bold border transition-colors ${
                              academicDepartment.toLowerCase() === sug.toLowerCase()
                                ? 'bg-[#FFC20E] text-[#0A0A0A] border-[#FFC20E]'
                                : 'bg-white text-[#5C5C5C] border-[#0A0A0A]/10 hover:border-[#0A0A0A]/30'
                            }`}
                          >
                            {sug.replace(/^Faculty of /, '')}
                          </button>
                        ))}
                      </div>
                      {fieldErrors.academicDepartment && (
                        <p
                          role="alert"
                          data-testid="error-academic-dept"
                          className="text-xs font-semibold text-[#DC2626] mt-1.5"
                        >
                          {fieldErrors.academicDepartment}
                        </p>
                      )}
                    </div>

                    {/* Course of study */}
                    <div>
                      <label
                        htmlFor="onboarding-course"
                        className="block text-sm font-extrabold text-[#0A0A0A] mb-1.5"
                      >
                        Course of study
                      </label>
                      <input
                        id="onboarding-course"
                        data-testid="onboarding-course"
                        type="text"
                        maxLength={120}
                        value={course}
                        onChange={(e) => {
                          setCourse(e.target.value);
                          clearError('course');
                        }}
                        placeholder="e.g. Computer Science"
                        className={`w-full min-h-[44px] px-4 py-2.5 rounded-[12px] border bg-[#FAFAF7] text-sm font-semibold text-[#0A0A0A] focus:bg-white focus:outline-none ${
                          fieldErrors.course
                            ? 'border-[#DC2626]'
                            : 'border-[#0A0A0A]/15 focus:border-[#0A0A0A]'
                        }`}
                      />
                      {fieldErrors.course && (
                        <p
                          role="alert"
                          data-testid="error-course"
                          className="text-xs font-semibold text-[#DC2626] mt-1.5"
                        >
                          {fieldErrors.course}
                        </p>
                      )}
                    </div>

                    {/* Level or year (optional) */}
                    <div>
                      <label
                        htmlFor="onboarding-level"
                        className="block text-sm font-extrabold text-[#0A0A0A] mb-1.5"
                      >
                        Level or year{' '}
                        <span className="text-xs font-medium text-[#5C5C5C]">(optional)</span>
                      </label>
                      <div className="flex flex-wrap gap-1.5 mb-2">
                        {STUDENT_LEVEL_OPTIONS.map((lvl) => {
                          const active = level === lvl;
                          return (
                            <button
                              key={lvl}
                              type="button"
                              onClick={() => setLevel(active ? '' : lvl)}
                              className={`min-h-[34px] px-3 py-1 rounded-full text-xs font-bold border transition-colors ${
                                active
                                  ? 'bg-[#FFC20E] text-[#0A0A0A] border-[#FFC20E]'
                                  : 'bg-white text-[#0A0A0A] border-[#0A0A0A]/12 hover:border-[#0A0A0A]/30'
                              }`}
                            >
                              {lvl}
                            </button>
                          );
                        })}
                      </div>
                      <input
                        id="onboarding-level"
                        data-testid="onboarding-level"
                        type="text"
                        maxLength={40}
                        value={level}
                        onChange={(e) => setLevel(e.target.value)}
                        placeholder="Or type your year (e.g. Year 2, HND 1)"
                        className="w-full min-h-[40px] px-3.5 py-2 rounded-[12px] border border-[#0A0A0A]/12 bg-[#FAFAF7] text-xs font-semibold text-[#0A0A0A] focus:bg-white focus:outline-none focus:border-[#0A0A0A]"
                      />
                    </div>

                    {/* Hostel or residence with Off-campus option */}
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <label
                          htmlFor="onboarding-hostel"
                          className="text-sm font-extrabold text-[#0A0A0A]"
                        >
                          Hostel or residence
                        </label>
                        <button
                          type="button"
                          data-testid="onboarding-off-campus-btn"
                          aria-pressed={isOffCampus}
                          onClick={() => {
                            setHostel(isOffCampus ? '' : 'Off-campus');
                            clearError('hostel');
                          }}
                          className={`inline-flex items-center gap-1.5 min-h-[32px] px-3 rounded-full text-xs font-bold border transition-colors ${
                            isOffCampus
                              ? 'bg-[#FFC20E] text-[#0A0A0A] border-[#FFC20E]'
                              : 'bg-white text-[#0A0A0A] border-[#0A0A0A]/15 hover:border-[#0A0A0A]/40'
                          }`}
                        >
                          <Home className="w-3.5 h-3.5" aria-hidden="true" />
                          Off-campus
                        </button>
                      </div>
                      <input
                        id="onboarding-hostel"
                        data-testid="onboarding-hostel"
                        type="text"
                        maxLength={120}
                        value={hostel}
                        onChange={(e) => {
                          setHostel(e.target.value);
                          clearError('hostel');
                        }}
                        placeholder="e.g. Moremi Hall, Jaja Hall, or tap Off-campus"
                        className={`w-full min-h-[44px] px-4 py-2.5 rounded-[12px] border bg-[#FAFAF7] text-sm font-semibold text-[#0A0A0A] focus:bg-white focus:outline-none ${
                          fieldErrors.hostel
                            ? 'border-[#DC2626]'
                            : 'border-[#0A0A0A]/15 focus:border-[#0A0A0A]'
                        }`}
                      />
                      {fieldErrors.hostel && (
                        <p
                          role="alert"
                          data-testid="error-hostel"
                          className="text-xs font-semibold text-[#DC2626] mt-1.5"
                        >
                          {fieldErrors.hostel}
                        </p>
                      )}
                    </div>
                  </Card>
                </div>
              )}

              {/* SCREEN C: MAKE IT PERSONAL (FUN, LIGHT, SKIPPABLE) */}
              {screenId === 'personal' && (
                <div className="space-y-5" data-testid="onboarding-screen-personal">
                  <div className="text-center space-y-1.5">
                    <h1 className="text-[26px] sm:text-[30px] font-extrabold tracking-tight text-[#0A0A0A]">
                      Make it personal
                    </h1>
                    <p className="text-sm font-semibold text-[#0A0A0A]">
                      Everyone brings something. We&apos;d love to know yours.
                    </p>
                    <p className="text-xs text-[#5C5C5C]">
                      Both sections are optional — you can skip or update them anytime in Profile.
                    </p>
                  </div>

                  <Card padding="md" className="space-y-6">
                    <MemberTagPicker
                      idPrefix="onboarding-hobbies"
                      label="What do you enjoy outside of serving?"
                      helperText="Tap anything you love or add your own."
                      suggestions={HOBBY_SUGGESTIONS}
                      selected={hobbies}
                      onChange={setHobbies}
                      placeholder="Type a hobby..."
                    />

                    <div className="pt-4 border-t border-[#0A0A0A]/[0.06]">
                      <MemberTagPicker
                        idPrefix="onboarding-skills"
                        label="Any skills that could help the team?"
                        helperText="Great for special services, training, and projects."
                        suggestions={SKILL_SUGGESTIONS}
                        selected={skills}
                        onChange={setSkills}
                        placeholder="Type a skill..."
                      />
                    </div>

                    <p className="flex items-start gap-2 rounded-xl bg-[#FAFAF7] px-3.5 py-2.5 text-xs text-[#5C5C5C]">
                      <Lock className="w-3.5 h-3.5 text-[#0A0A0A] shrink-0 mt-0.5" aria-hidden="true" />
                      <span>{MEMBER_DETAILS_PRIVACY_NOTE}</span>
                    </p>
                  </Card>
                </div>
              )}

              {/* TEAM RULES & CODE OF CONDUCT */}
              {screenId === 'rules' && (
                <div className="space-y-5" data-testid="onboarding-screen-rules">
                  <div className="text-center space-y-1.5">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FFF4CC] px-3 py-1 text-xs font-bold text-[#0A0A0A]">
                      <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                      Our shared standard
                    </span>
                    <h1 className="text-[26px] sm:text-[30px] font-extrabold tracking-tight text-[#0A0A0A]">
                      Team rules &amp; code of conduct
                    </h1>
                    <p className="text-sm text-[#5C5C5C]">
                      Take a moment to read how we honour God, our gear, and each other.
                    </p>
                  </div>

                  <Card padding="none" className="overflow-hidden">
                    <div
                      className="max-h-[300px] sm:max-h-[340px] overflow-y-auto p-5 space-y-4 divide-y divide-[#0A0A0A]/[0.06]"
                      tabIndex={0}
                      aria-label="Department rules and code of conduct"
                    >
                      {activeRules.map((rule, idx) => (
                        <div
                          key={rule.id}
                          className={idx > 0 ? 'pt-4 space-y-1.5' : 'space-y-1.5'}
                        >
                          <div className="flex items-center gap-2">
                            <span className="w-5 h-5 rounded-full bg-[#FFF4CC] text-[#0A0A0A] text-[11px] font-extrabold flex items-center justify-center shrink-0">
                              {idx + 1}
                            </span>
                            <h2 className="text-sm font-extrabold text-[#0A0A0A]">
                              {rule.title}
                            </h2>
                          </div>
                          <p className="text-xs sm:text-sm text-[#5C5C5C] leading-relaxed pl-7">
                            {rule.content}
                          </p>
                        </div>
                      ))}
                    </div>

                    <label className="flex items-center gap-3 p-4 bg-[#FAFAF7] border-t border-[#0A0A0A]/[0.08] cursor-pointer select-none">
                      <input
                        type="checkbox"
                        data-testid="onboarding-rules-checkbox"
                        checked={rulesAgreed}
                        onChange={(e) => {
                          setRulesAgreed(e.target.checked);
                          clearError('rulesAgreed');
                        }}
                        className="w-5 h-5 rounded accent-[#0A0A0A] cursor-pointer shrink-0"
                      />
                      <span className="text-sm font-bold text-[#0A0A0A]">
                        I&apos;ve read and agree
                      </span>
                    </label>
                  </Card>

                  {fieldErrors.rulesAgreed && (
                    <p
                      role="alert"
                      data-testid="error-rules-agreed"
                      className="text-xs font-semibold text-[#DC2626] text-center"
                    >
                      {fieldErrors.rulesAgreed}
                    </p>
                  )}
                </div>
              )}

              {/* YOU'RE IN + DOWNLOADABLE PORTRAIT MEMBER ID CARD */}
              {screenId === 'done' && (
                <div className="relative space-y-5" data-testid="onboarding-screen-done">
                  <ConfettiBurst triggerKey={screenId === 'done' ? 1 : 0} />

                  <div className="text-center space-y-2">
                    <motion.div
                      initial={{ scale: 0.72, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      transition={{ type: 'spring', stiffness: 340, damping: 22 }}
                      className="inline-flex items-center justify-center w-14 h-14 rounded-full bg-[#FFC20E] text-[#0A0A0A] shadow-[0_10px_28px_rgba(255,194,14,0.45)] mx-auto"
                    >
                      {selectedUnit ? (
                        (() => {
                          const ChosenIcon = getUnitIcon(selectedUnit);
                          return <ChosenIcon className="w-7 h-7" aria-hidden="true" />;
                        })()
                      ) : (
                        <Check className="w-7 h-7 stroke-[2.5]" aria-hidden="true" />
                      )}
                    </motion.div>
                    <h1 className="text-[28px] sm:text-[32px] font-extrabold tracking-tight text-[#0A0A0A]">
                      You&apos;re in, {firstName}!
                    </h1>
                    <p className="text-sm text-[#5C5C5C] max-w-md mx-auto">
                      Welcome to <strong className="text-[#0A0A0A]">{chosenUnitName}</strong>
                      {chosenTheme ? ` — ${chosenTheme.heroLine}` : '.'} Save your Member ID card below or access it anytime in your Profile.
                    </p>
                  </div>

                  <MemberIdCard
                    uid={profile.uid}
                    displayName={preferredName.trim() || profile.displayName}
                    photoURL={photoPreview}
                    memberCode={profile.memberCode}
                    unitId={selectedUnit}
                    unitName={chosenUnitName}
                    role={profile.role}
                    unitConfirmed={profile.role !== 'member'}
                    onChangePhoto={(nextUrl) => setPhotoPreview(nextUrl)}
                    showDownload
                    compact
                  />

                  <p className="text-center text-xs text-[#5C5C5C]">
                    Your unit head will confirm your spot shortly so your unit rosters and KPIs unlock.
                  </p>
                </div>
              )}
            </motion.div>
          </AnimatePresence>
        </div>
      </main>

      {/* Bottom Primary Yellow CTA + Skip option on Personal screen */}
      <footer className="sticky bottom-0 z-20 px-4 sm:px-6 pt-3.5 pb-6 bg-[#FAFAF7]/95 backdrop-blur-md border-t border-[#0A0A0A]/[0.08]">
        <div className="max-w-2xl mx-auto space-y-2">
          <Button
            variant="primary"
            size="lg"
            fullWidth
            data-testid="onboarding-continue-btn"
            loading={finishing}
            loadingLabel="Setting up your space..."
            onClick={() => void handleNext(false)}
            rightIcon={<ArrowRight className="w-4 h-4" aria-hidden="true" />}
          >
            {isLastScreen ? 'Take the quick tour' : 'Continue'}
          </Button>

          {screenId === 'personal' && (
            <button
              type="button"
              data-testid="onboarding-skip-personal-btn"
              onClick={() => void handleNext(true)}
              className="w-full min-h-[38px] text-xs font-bold text-[#5C5C5C] hover:text-[#0A0A0A] transition-colors"
            >
              Skip for now
            </button>
          )}
        </div>
      </footer>
    </div>
  );
}
