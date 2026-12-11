import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowRight,
  BarChart3,
  Bell,
  BellOff,
  Briefcase,
  Cake,
  Check,
  Compass,
  Download,
  GraduationCap,
  Home,
  Layers,
  Lock,
  LogOut,
  PlusSquare,
  Send,
  Settings,
  Share,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import { MemberIdCard } from '../components/MemberIdCard';
import { MemberTagPicker } from '../components/MemberTagPicker';
import { AttendanceHistoryCard } from '../components/operations/AttendanceHistoryCard';
import { ShoutOutsCarousel } from '../components/shoutouts/ShoutOutsCarousel';
import { MemberTrainingCard } from '../components/training/MemberTrainingCard';
import { Button, Card, Chip } from '../components/ui';
import { usePWAInstall } from '../hooks/usePWAInstall';
import {
  ACADEMIC_DEPARTMENT_SUGGESTIONS,
  HOBBY_SUGGESTIONS,
  MAX_DAYS_PER_MONTH,
  MEMBER_DETAILS_PRIVACY_NOTE,
  MONTH_NAMES,
  SKILL_SUGGESTIONS,
  STUDENT_LEVEL_OPTIONS,
  isValidDayForMonth,
} from '../domain/memberDetails';
import {
  ALL_NOTIFICATION_CATEGORIES,
  NOTIFICATION_CATEGORY_META,
  ROLE_DESCRIPTIONS,
  canAccessNavTab,
  getUnitName,
  isLeadershipRole,
} from '../domain/permissions';
import { useAuth } from '../context/AuthContext';
import type { MemberType, NavTabId } from '../types/synergy';

interface AccountViewProps {
  onNavigate: (tab: NavTabId) => void;
}

export function AccountView({ onNavigate }: AccountViewProps) {
  const {
    profile,
    privateInfo,
    myMemberDetails,
    units,
    mutedNotificationCategories,
    browserPushEnabled,
    fcmDeviceTokenCount,
    toggleNotificationCategoryMute,
    requestBrowserPushPermission,
    sendTestPushNotification,
    saveMemberDetails,
    updateOwnPhoto,
    signOutUser,
    openTour,
  } = useAuth();

  const {
    isIos,
    isStandalone,
    installing,
    iosModalOpen,
    closeInstallInstructions,
    triggerInstall,
  } = usePWAInstall({
    uid: profile?.uid,
    isAuthenticated: Boolean(profile),
    onboardingComplete: Boolean(profile?.onboardingComplete),
  });
  const [sendingTestPush, setSendingTestPush] = useState(false);

  const [displayName, setDisplayName] = useState('');
  const [phone, setPhone] = useState('');
  const [birthdayMonth, setBirthdayMonth] = useState<number>(0);
  const [birthdayDay, setBirthdayDay] = useState<number>(0);
  const [birthdayYearInput, setBirthdayYearInput] = useState<string>('');
  const [memberType, setMemberType] = useState<MemberType>('');
  const [academicDepartment, setAcademicDepartment] = useState('');
  const [course, setCourse] = useState('');
  const [level, setLevel] = useState('');
  const [hostel, setHostel] = useState('');
  const [hobbies, setHobbies] = useState<string[]>([]);
  const [skills, setSkills] = useState<string[]>([]);
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (profile) {
      setDisplayName(myMemberDetails?.preferredName || profile.displayName);
    }
    if (privateInfo) setPhone(privateInfo.phone);
    if (myMemberDetails) {
      setBirthdayMonth(myMemberDetails.birthdayMonth || 0);
      setBirthdayDay(myMemberDetails.birthdayDay || 0);
      setBirthdayYearInput(
        myMemberDetails.birthdayYear >= 1920 ? String(myMemberDetails.birthdayYear) : '',
      );
      setMemberType(myMemberDetails.memberType || '');
      setAcademicDepartment(myMemberDetails.academicDepartment || '');
      setCourse(myMemberDetails.course || '');
      setLevel(myMemberDetails.level || '');
      setHostel(myMemberDetails.hostel || '');
      setHobbies(myMemberDetails.hobbies || []);
      setSkills(myMemberDetails.skills || []);
    }
  }, [myMemberDetails, privateInfo, profile]);

  if (!profile) return null;

  const maxDayForMonth = birthdayMonth > 0 ? (MAX_DAYS_PER_MONTH[birthdayMonth] ?? 31) : 31;

  const handleMonthChange = (nextMonth: number) => {
    setBirthdayMonth(nextMonth);
    const maxD = nextMonth > 0 ? (MAX_DAYS_PER_MONTH[nextMonth] ?? 31) : 31;
    if (birthdayDay > maxD) {
      setBirthdayDay(maxD);
    }
    setFormErrors((prev) => {
      const next = { ...prev };
      delete next.birthday;
      return next;
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (displayName.trim().length < 2) {
      errs.displayName = 'Please enter your preferred name (at least 2 letters).';
    }
    if ((birthdayMonth > 0 || birthdayDay > 0) && !isValidDayForMonth(birthdayDay, birthdayMonth)) {
      errs.birthday = 'Please select both a valid birth month and day.';
    }
    const parsedYear = birthdayYearInput.trim()
      ? Number.parseInt(birthdayYearInput.trim(), 10)
      : 0;
    if (
      birthdayYearInput.trim() &&
      (!Number.isInteger(parsedYear) || parsedYear < 1920 || parsedYear > 2025)
    ) {
      errs.birthdayYear = 'Please enter a 4-digit year between 1920 and 2025, or leave it blank.';
    }
    if (memberType === 'student') {
      if (academicDepartment.trim().length < 2) {
        errs.academicDepartment = 'Please enter your academic department or faculty.';
      }
      if (course.trim().length < 2) {
        errs.course = 'Please enter your course of study.';
      }
      if (hostel.trim().length < 2) {
        errs.hostel = 'Please enter your hostel or tap "Off-campus".';
      }
    }

    if (Object.keys(errs).length > 0) {
      setFormErrors(errs);
      return;
    }

    setFormErrors({});
    setSaving(true);
    try {
      await saveMemberDetails(
        {
          preferredName: displayName.trim(),
          birthdayDay,
          birthdayMonth,
          birthdayYear: Number.isInteger(parsedYear) ? parsedYear : 0,
          memberType,
          academicDepartment: memberType === 'student' ? academicDepartment.trim() : '',
          course: memberType === 'student' ? course.trim() : '',
          level: memberType === 'student' ? level.trim() : '',
          hostel: memberType === 'student' ? hostel.trim() : '',
          hobbies,
          skills,
        },
        phone,
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
      className="space-y-7 w-full"
    >
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h2 className="text-[28px] font-extrabold tracking-tight text-[#0A0A0A] leading-tight">
            Profile &amp; access
          </h2>
          <p className="text-sm text-[#5C5C5C] mt-1">
            Your Member ID card, contact details, and workspace quick links.
          </p>
        </div>

        <Button
          variant="outlined"
          size="sm"
          data-testid="replay-tour-btn"
          onClick={() => {
            onNavigate('dashboard');
            openTour();
          }}
          leftIcon={<Compass className="w-4 h-4" aria-hidden="true" />}
        >
          Replay tour
        </Button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 xl:gap-8 items-start">
        {/* LEFT COLUMN: Member Credential, Attendance, Privacy, Quick Navigation & Install */}
        <div className="lg:col-span-5 xl:col-span-4 space-y-6">
          {/* My ID Card — Portrait Member Credential with QR verification & PNG/PDF/Gallery export */}
          <Card padding="md" className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-extrabold text-[#0A0A0A]">My ID card</h3>
                <p className="text-xs text-[#5C5C5C] mt-0.5">
                  Tap the camera icon on your portrait to update your photo, or download for check-in.
                </p>
              </div>
            </div>

            <MemberIdCard
              uid={profile.uid}
              displayName={profile.displayName}
              photoURL={profile.photoURL}
              memberCode={profile.memberCode}
              unitId={profile.unitId}
              unitName={getUnitName(profile.unitId, units)}
              role={profile.role}
              unitConfirmed={profile.unitConfirmed}
              onChangePhoto={updateOwnPhoto}
              showDownload
            />
          </Card>

          {/* Personal Attendance History (Own records only) */}
          <AttendanceHistoryCard scope="self" compact />

          {/* Role & Privacy Note */}
          <Card padding="md" className="space-y-3">
        <div className="flex items-start gap-3">
          <span className="w-8 h-8 rounded-full bg-[#FFC20E] text-[#0A0A0A] flex items-center justify-center shrink-0">
            <ShieldCheck className="w-4 h-4" aria-hidden="true" />
          </span>
          <div className="space-y-1 min-w-0">
            <p className="text-xs font-extrabold text-[#0A0A0A]">
              Privacy &amp; access · {privateInfo?.email || 'Private email'}
            </p>
            <p className="text-xs text-[#5C5C5C] leading-relaxed">
              {ROLE_DESCRIPTIONS[profile.role]}{' '}
              {isLeadershipRole(profile.role)
                ? 'Your email and phone stay private — readable only by you and Admins.'
                : 'Your email and phone stay private and are never shown in the general directory.'}
            </p>
          </div>
        </div>
      </Card>

      {/* Workspace Shortcuts (Great for Mobile Profile tab) */}
      <Card padding="none" className="overflow-hidden">
        <div className="px-6 py-4 border-b border-[#0A0A0A]/[0.06]">
          <h3 className="text-sm font-extrabold text-[#0A0A0A]">Ministry sections</h3>
        </div>
        <div className="divide-y divide-[#0A0A0A]/[0.06]">
          <button
            type="button"
            onClick={() => onNavigate('units')}
            className="w-full min-h-[58px] px-6 py-3.5 text-left hover:bg-[#FAFAF7] transition-colors flex items-center justify-between gap-4 active:scale-[0.99]"
          >
            <span className="flex items-center gap-3">
              <span className="w-9 h-9 rounded-full bg-[#FFF4CC] text-[#0A0A0A] flex items-center justify-center shrink-0">
                <Layers className="w-4 h-4" aria-hidden="true" />
              </span>
              <span className="text-sm font-bold text-[#0A0A0A]">Ministry units</span>
            </span>
            <ArrowRight className="w-4 h-4 text-[#5C5C5C]" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => onNavigate('kpis')}
            className="w-full min-h-[58px] px-6 py-3.5 text-left hover:bg-[#FAFAF7] transition-colors flex items-center justify-between gap-4 active:scale-[0.99]"
          >
            <span className="flex items-center gap-3">
              <span className="w-9 h-9 rounded-full bg-[#FFF4CC] text-[#0A0A0A] flex items-center justify-center shrink-0">
                <BarChart3 className="w-4 h-4" aria-hidden="true" />
              </span>
              <span className="text-sm font-bold text-[#0A0A0A]">Performance KPIs</span>
            </span>
            <ArrowRight className="w-4 h-4 text-[#5C5C5C]" aria-hidden="true" />
          </button>

          {canAccessNavTab(profile.role, 'settings') && (
            <button
              type="button"
              onClick={() => onNavigate('settings')}
              className="w-full min-h-[58px] px-6 py-3.5 text-left hover:bg-[#FAFAF7] transition-colors flex items-center justify-between gap-4 active:scale-[0.99]"
            >
              <span className="flex items-center gap-3">
                <span className="w-9 h-9 rounded-full bg-[#FFF4CC] text-[#0A0A0A] flex items-center justify-center shrink-0">
                  <Settings className="w-4 h-4" aria-hidden="true" />
                </span>
                <span className="text-sm font-bold text-[#0A0A0A]">Service schedule</span>
              </span>
              <ArrowRight className="w-4 h-4 text-[#5C5C5C]" aria-hidden="true" />
            </button>
          )}

          {canAccessNavTab(profile.role, 'team') && (
            <button
              type="button"
              onClick={() => onNavigate('team')}
              className="w-full min-h-[58px] px-6 py-3.5 text-left hover:bg-[#FAFAF7] transition-colors flex items-center justify-between gap-4 active:scale-[0.99]"
            >
              <span className="flex items-center gap-3">
                <span className="w-9 h-9 rounded-full bg-[#FFF4CC] text-[#0A0A0A] flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                </span>
                <span className="text-sm font-bold text-[#0A0A0A]">Team &amp; roles</span>
              </span>
              <ArrowRight className="w-4 h-4 text-[#5C5C5C]" aria-hidden="true" />
            </button>
          )}
        </div>
      </Card>

      {/* Install Synergy Hub App Card (Always Re-Accessible from Profile) */}
      <Card padding="md" className="space-y-3" data-testid="profile-install-app-card">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <span className="w-10 h-10 rounded-full bg-[#0A0A0A] text-[#FFC20E] flex items-center justify-center shrink-0">
              <Smartphone className="w-4 h-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h3 className="text-base font-extrabold text-[#0A0A0A]">Install app</h3>
              <p className="text-xs text-[#5C5C5C] mt-0.5">
                {isStandalone
                  ? 'Synergy Hub is installed on your home screen.'
                  : isIos
                    ? 'On iPhone, tap Share, then Add to Home Screen for instant access.'
                    : 'Install Synergy Hub on your phone for instant launch, offline SOPs, and service reminders.'}
              </p>
            </div>
          </div>

          {isStandalone ? (
            <Chip
              tone="success"
              icon={<Check className="w-3.5 h-3.5" aria-hidden="true" />}
            >
              Installed
            </Chip>
          ) : (
            <Button
              type="button"
              variant="primary"
              size="sm"
              data-testid="profile-install-app-btn"
              loading={installing}
              loadingLabel="Installing..."
              onClick={() => void triggerInstall()}
              leftIcon={<Download className="w-4 h-4" aria-hidden="true" />}
            >
              Install app
            </Button>
          )}
        </div>

        {iosModalOpen && !isStandalone && (
          <div
            data-testid="profile-install-instructions"
            className="rounded-xl bg-[#FAFAF7] border border-[#0A0A0A]/10 p-3.5 text-xs text-[#0A0A0A] space-y-2"
          >
            <div className="flex items-center justify-between gap-2">
              <p className="font-extrabold">
                {isIos ? 'Install on iPhone or iPad' : 'Add Synergy Hub to your Home Screen'}
              </p>
              <button
                type="button"
                onClick={closeInstallInstructions}
                className="text-[11px] font-bold text-[#5C5C5C] hover:text-[#0A0A0A]"
              >
                Close
              </button>
            </div>
            {isIos ? (
              <p className="text-[#5C5C5C] leading-relaxed flex flex-wrap items-center gap-1.5">
                <span>1. Tap</span>
                <span className="inline-flex items-center gap-1 font-bold text-[#0A0A0A]">
                  <Share className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Share</span>
                </span>
                <span>in Safari, then tap</span>
                <span className="inline-flex items-center gap-1 font-bold text-[#0A0A0A]">
                  <PlusSquare className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Add to Home Screen</span>
                </span>
                <span>.</span>
              </p>
            ) : (
              <p className="text-[#5C5C5C] leading-relaxed">
                Open your browser menu (three dots) and choose{' '}
                <strong className="text-[#0A0A0A]">Install app</strong> or{' '}
                <strong className="text-[#0A0A0A]">Add to Home screen</strong>.
              </p>
            )}
          </div>
        )}
      </Card>
        </div>

        {/* RIGHT COLUMN: Training, Shout-Outs, Notification Preferences & Personal Details */}
        <div className="lg:col-span-7 xl:col-span-8 space-y-6">
          {/* Skills & Training Tracker (Unit-themed progress bars + Sign-off request) */}
          <MemberTrainingCard />

          {/* Shout-Outs Received */}
          <ShoutOutsCarousel mode="profile" recipientUserId={profile.uid} />

          {/* Notification Preferences (Mute toggles per category + Push Alerts + Test Push) */}
          <Card padding="md" className="space-y-4" data-testid="notification-preferences-card">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-extrabold text-[#0A0A0A]">
              Notification preferences
            </h3>
            <p className="text-xs text-[#5C5C5C] mt-0.5">
              Mute any alert type at any time. Muted categories stay quiet on both your device and bell icon.
              {fcmDeviceTokenCount > 0 && (
                <span className="ml-1 font-semibold text-[#0A0A0A]">
                  ({fcmDeviceTokenCount} {fcmDeviceTokenCount === 1 ? 'device' : 'devices'} connected)
                </span>
              )}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {browserPushEnabled ? (
              <>
                <Chip
                  tone="success"
                  icon={<Bell className="w-3.5 h-3.5" aria-hidden="true" />}
                >
                  Push alerts on
                </Chip>
                <Button
                  type="button"
                  variant="outlined"
                  size="sm"
                  data-testid="send-test-push-btn"
                  loading={sendingTestPush}
                  loadingLabel="Sending..."
                  onClick={async () => {
                    setSendingTestPush(true);
                    try {
                      await sendTestPushNotification();
                    } finally {
                      setSendingTestPush(false);
                    }
                  }}
                  leftIcon={<Send className="w-3.5 h-3.5" aria-hidden="true" />}
                >
                  Test alert
                </Button>
              </>
            ) : (
              <Button
                type="button"
                variant="outlined"
                size="sm"
                data-testid="enable-browser-push-btn"
                onClick={() => void requestBrowserPushPermission()}
                leftIcon={<Bell className="w-3.5 h-3.5" aria-hidden="true" />}
              >
                Enable push alerts
              </Button>
            )}
          </div>
        </div>

        <div className="divide-y divide-[#0A0A0A]/[0.06] rounded-2xl border border-[#0A0A0A]/[0.06] overflow-hidden">
          {ALL_NOTIFICATION_CATEGORIES.map((category) => {
            const meta = NOTIFICATION_CATEGORY_META[category];
            const isMuted = mutedNotificationCategories.includes(category);
            return (
              <div
                key={category}
                className="px-4 py-3.5 bg-white flex items-center justify-between gap-4"
              >
                <div className="min-w-0">
                  <p className="text-sm font-bold text-[#0A0A0A]">{meta.label}</p>
                  <p className="text-xs text-[#5C5C5C] mt-0.5">{meta.description}</p>
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-checked={!isMuted}
                  aria-label={`${isMuted ? 'Unmute' : 'Mute'} ${meta.label}`}
                  data-testid={`notif-mute-toggle-${category}`}
                  onClick={() => void toggleNotificationCategoryMute(category)}
                  className={`min-h-[36px] px-3.5 py-1.5 rounded-full text-xs font-bold inline-flex items-center gap-1.5 transition-colors shrink-0 ${
                    isMuted
                      ? 'bg-[#F2F2EC] text-[#5C5C5C]'
                      : 'bg-[#FFC20E] text-[#0A0A0A]'
                  }`}
                >
                  {isMuted ? (
                    <>
                      <BellOff className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Muted</span>
                    </>
                  ) : (
                    <>
                      <Bell className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Active</span>
                    </>
                  )}
                </button>
              </div>
            );
          })}
        </div>
      </Card>

      {/* Profile Update Form (All Onboarding Personal Details Editable Anytime) */}
      <Card padding="md" className="space-y-5" data-testid="account-personal-details-card">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 className="text-base font-extrabold text-[#0A0A0A]">Personal details</h3>
            <p className="text-xs text-[#5C5C5C] mt-0.5">
              Update your name, birthday, student or work details, hobbies, and skills anytime.
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} noValidate className="space-y-6">
          {/* Preferred Name & Private Phone */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="account-display-name"
                className="block text-xs font-bold text-[#0A0A0A] mb-1.5"
              >
                Preferred name
              </label>
              <input
                id="account-display-name"
                type="text"
                required
                maxLength={100}
                value={displayName}
                onChange={(e) => {
                  setDisplayName(e.target.value);
                  setFormErrors((prev) => {
                    const next = { ...prev };
                    delete next.displayName;
                    return next;
                  });
                }}
                className="w-full min-h-[44px] px-4 py-2.5 rounded-xl border border-[#0A0A0A]/15 text-sm text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
              />
              {formErrors.displayName && (
                <p role="alert" className="text-xs font-semibold text-[#B91C1C] mt-1">
                  {formErrors.displayName}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="account-phone"
                className="block text-xs font-bold text-[#0A0A0A] mb-1.5"
              >
                Phone number (Private)
              </label>
              <input
                id="account-phone"
                type="tel"
                maxLength={32}
                placeholder="+234 800 000 0000"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full min-h-[44px] px-4 py-2.5 rounded-xl border border-[#0A0A0A]/15 text-sm text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
              />
            </div>
          </div>

          {/* Birthday */}
          <div className="rounded-2xl bg-[#FAFAF7] border border-[#0A0A0A]/[0.06] p-4 space-y-3">
            <div className="flex items-center gap-2">
              <Cake className="w-4 h-4 text-[#0A0A0A]" aria-hidden="true" />
              <div>
                <p className="text-xs font-extrabold text-[#0A0A0A]">Birthday</p>
                <p className="text-[11px] text-[#5C5C5C]">So we can celebrate you.</p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label
                  htmlFor="account-bday-month"
                  className="block text-[11px] font-bold text-[#5C5C5C] mb-1"
                >
                  Month
                </label>
                <select
                  id="account-bday-month"
                  value={birthdayMonth}
                  onChange={(e) => handleMonthChange(Number(e.target.value))}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[#0A0A0A]/15 bg-white text-sm text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
                >
                  <option value={0}>Select month</option>
                  {MONTH_NAMES.map((mName, idx) => (
                    <option key={mName} value={idx + 1}>
                      {mName}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="account-bday-day"
                  className="block text-[11px] font-bold text-[#5C5C5C] mb-1"
                >
                  Day
                </label>
                <select
                  id="account-bday-day"
                  value={birthdayDay}
                  onChange={(e) => {
                    setBirthdayDay(Number(e.target.value));
                    setFormErrors((prev) => {
                      const next = { ...prev };
                      delete next.birthday;
                      return next;
                    });
                  }}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[#0A0A0A]/15 bg-white text-sm text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
                >
                  <option value={0}>Select day</option>
                  {Array.from({ length: maxDayForMonth }, (_, idx) => idx + 1).map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="account-bday-year"
                  className="block text-[11px] font-bold text-[#5C5C5C] mb-1"
                >
                  Year (optional)
                </label>
                <input
                  id="account-bday-year"
                  type="text"
                  inputMode="numeric"
                  maxLength={4}
                  placeholder="e.g. 2001"
                  value={birthdayYearInput}
                  onChange={(e) => {
                    setBirthdayYearInput(e.target.value.replace(/[^0-9]/g, '').slice(0, 4));
                    setFormErrors((prev) => {
                      const next = { ...prev };
                      delete next.birthdayYear;
                      return next;
                    });
                  }}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[#0A0A0A]/15 bg-white text-sm text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
                />
              </div>
            </div>

            {formErrors.birthday && (
              <p role="alert" className="text-xs font-semibold text-[#B91C1C]">
                {formErrors.birthday}
              </p>
            )}
            {formErrors.birthdayYear && (
              <p role="alert" className="text-xs font-semibold text-[#B91C1C]">
                {formErrors.birthdayYear}
              </p>
            )}
          </div>

          {/* Life Stage: Student vs Professional */}
          <div className="space-y-3">
            <p className="text-xs font-extrabold text-[#0A0A0A]">Where are you in life?</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                data-testid="account-type-student"
                aria-pressed={memberType === 'student'}
                onClick={() => setMemberType('student')}
                className={`p-3.5 rounded-2xl border text-left transition-all flex items-center gap-3 ${
                  memberType === 'student'
                    ? 'bg-[#FFFDF2] border-[#0A0A0A] ring-2 ring-[#FFC20E]'
                    : 'bg-white border-[#0A0A0A]/12 hover:border-[#0A0A0A]/30'
                }`}
              >
                <span
                  className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                    memberType === 'student'
                      ? 'bg-[#FFC20E] text-[#0A0A0A]'
                      : 'bg-[#FAFAF7] text-[#0A0A0A]'
                  }`}
                >
                  <GraduationCap className="w-5 h-5" aria-hidden="true" />
                </span>
                <div>
                  <p className="text-sm font-extrabold text-[#0A0A0A]">I&apos;m a student</p>
                  <p className="text-[11px] text-[#5C5C5C]">University, polytechnic, or college</p>
                </div>
              </button>

              <button
                type="button"
                data-testid="account-type-professional"
                aria-pressed={memberType === 'professional'}
                onClick={() => setMemberType('professional')}
                className={`p-3.5 rounded-2xl border text-left transition-all flex items-center gap-3 ${
                  memberType === 'professional'
                    ? 'bg-[#FFFDF2] border-[#0A0A0A] ring-2 ring-[#FFC20E]'
                    : 'bg-white border-[#0A0A0A]/12 hover:border-[#0A0A0A]/30'
                }`}
              >
                <span
                  className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                    memberType === 'professional'
                      ? 'bg-[#FFC20E] text-[#0A0A0A]'
                      : 'bg-[#FAFAF7] text-[#0A0A0A]'
                  }`}
                >
                  <Briefcase className="w-5 h-5" aria-hidden="true" />
                </span>
                <div>
                  <p className="text-sm font-extrabold text-[#0A0A0A]">I&apos;m a professional</p>
                  <p className="text-[11px] text-[#5C5C5C]">Working, business, or post-study</p>
                </div>
              </button>
            </div>

            {/* Conditional Student Fields */}
            {memberType === 'student' && (
              <div
                className="rounded-2xl bg-[#FAFAF7] border border-[#0A0A0A]/[0.06] p-4 space-y-3.5"
                data-testid="account-student-fields"
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label
                      htmlFor="account-academic-dept"
                      className="block text-xs font-bold text-[#0A0A0A] mb-1"
                    >
                      Academic department / faculty
                    </label>
                    <input
                      id="account-academic-dept"
                      type="text"
                      list="account-dept-suggestions"
                      maxLength={120}
                      placeholder="e.g. Faculty of Engineering"
                      value={academicDepartment}
                      onChange={(e) => {
                        setAcademicDepartment(e.target.value);
                        setFormErrors((prev) => {
                          const next = { ...prev };
                          delete next.academicDepartment;
                          return next;
                        });
                      }}
                      className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#0A0A0A]/15 bg-white text-sm text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
                    />
                    <datalist id="account-dept-suggestions">
                      {ACADEMIC_DEPARTMENT_SUGGESTIONS.map((item) => (
                        <option key={item} value={item} />
                      ))}
                    </datalist>
                    {formErrors.academicDepartment && (
                      <p role="alert" className="text-xs font-semibold text-[#B91C1C] mt-1">
                        {formErrors.academicDepartment}
                      </p>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="account-course"
                      className="block text-xs font-bold text-[#0A0A0A] mb-1"
                    >
                      Course of study
                    </label>
                    <input
                      id="account-course"
                      type="text"
                      maxLength={120}
                      placeholder="e.g. Computer Science"
                      value={course}
                      onChange={(e) => {
                        setCourse(e.target.value);
                        setFormErrors((prev) => {
                          const next = { ...prev };
                          delete next.course;
                          return next;
                        });
                      }}
                      className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#0A0A0A]/15 bg-white text-sm text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
                    />
                    {formErrors.course && (
                      <p role="alert" className="text-xs font-semibold text-[#B91C1C] mt-1">
                        {formErrors.course}
                      </p>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label
                      htmlFor="account-level"
                      className="block text-xs font-bold text-[#0A0A0A] mb-1"
                    >
                      Level or year (optional)
                    </label>
                    <select
                      id="account-level"
                      value={level}
                      onChange={(e) => setLevel(e.target.value)}
                      className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#0A0A0A]/15 bg-white text-sm text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
                    >
                      <option value="">Select level (optional)</option>
                      {STUDENT_LEVEL_OPTIONS.map((lvl) => (
                        <option key={lvl} value={lvl}>
                          {lvl}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <label
                        htmlFor="account-hostel"
                        className="block text-xs font-bold text-[#0A0A0A]"
                      >
                        Hostel or residence
                      </label>
                      <button
                        type="button"
                        data-testid="account-offcampus-btn"
                        onClick={() => {
                          setHostel(hostel === 'Off-campus' ? '' : 'Off-campus');
                          setFormErrors((prev) => {
                            const next = { ...prev };
                            delete next.hostel;
                            return next;
                          });
                        }}
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold border transition-colors ${
                          hostel === 'Off-campus'
                            ? 'bg-[#FFC20E] text-[#0A0A0A] border-[#FFC20E]'
                            : 'bg-white text-[#5C5C5C] border-[#0A0A0A]/15 hover:border-[#0A0A0A]/40'
                        }`}
                      >
                        <Home className="w-3 h-3" aria-hidden="true" />
                        Off-campus
                      </button>
                    </div>
                    <input
                      id="account-hostel"
                      type="text"
                      maxLength={120}
                      placeholder="e.g. Moremi Hall or Off-campus"
                      value={hostel}
                      onChange={(e) => {
                        setHostel(e.target.value);
                        setFormErrors((prev) => {
                          const next = { ...prev };
                          delete next.hostel;
                          return next;
                        });
                      }}
                      className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#0A0A0A]/15 bg-white text-sm text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
                    />
                    {formErrors.hostel && (
                      <p role="alert" className="text-xs font-semibold text-[#B91C1C] mt-1">
                        {formErrors.hostel}
                      </p>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Hobbies & Skills */}
          <div className="space-y-5 pt-2 border-t border-[#0A0A0A]/[0.06]">
            <MemberTagPicker
              idPrefix="account-hobbies"
              label="What do you enjoy outside of serving?"
              helperText="Hobbies and interests"
              suggestions={HOBBY_SUGGESTIONS}
              selected={hobbies}
              onChange={setHobbies}
              placeholder="e.g. Cycling"
            />

            <MemberTagPicker
              idPrefix="account-skills"
              label="Any skills that could help the team?"
              helperText="Everyone brings something. We'd love to know yours."
              suggestions={SKILL_SUGGESTIONS}
              selected={skills}
              onChange={setSkills}
              placeholder="e.g. Motion graphics"
            />
          </div>

          {/* Privacy Note */}
          <div className="rounded-xl bg-[#FAFAF7] border border-[#0A0A0A]/[0.06] px-3.5 py-2.5 flex items-center gap-2.5 text-xs text-[#5C5C5C]">
            <Lock className="w-3.5 h-3.5 text-[#0A0A0A] shrink-0" aria-hidden="true" />
            <span>{MEMBER_DETAILS_PRIVACY_NOTE}</span>
          </div>

          <div className="sticky bottom-[84px] sm:static glass-surface sm:bg-transparent sm:backdrop-blur-none sm:border-0 sm:shadow-none -mx-2 px-3 py-3 sm:mx-0 sm:p-0 sm:pt-3 sm:border-t sm:border-[#0A0A0A]/[0.06] rounded-full sm:rounded-none flex flex-wrap items-center justify-between gap-3">
            <Button
              type="submit"
              variant="primary"
              data-testid="save-profile-btn"
              loading={saving}
              loadingLabel="Saving..."
            >
              Save profile
            </Button>

            <Button
              type="button"
              variant="outlined"
              onClick={signOutUser}
              leftIcon={<LogOut className="w-4 h-4" aria-hidden="true" />}
            >
              Sign out
            </Button>
          </div>
        </form>
      </Card>
        </div>
      </div>
    </motion.div>
  );
}
