import React, {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  BarChart3,
  Bell,
  BookOpen,
  CalendarClock,
  CheckCheck,
  ClipboardCheck,
  Clock,
  Home,
  Layers,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Plus,
  Settings,
  ShieldCheck,
  User,
  UserCheck,
  X,
} from 'lucide-react';
import {
  ROLE_LABELS,
  canAccessAdminPanel,
  canAccessNavTab,
  canAccessUnitRostersAndKpis,
  canConfirmNewMember,
  getUnitName,
  isMemberUnitConfirmed,
} from '../domain/permissions';
import { UNCONFIRMED_MEMBER_BANNER_TEXT } from '../domain/onboarding';
import {
  SHORT_DAY_NAMES,
  formatTime12Hour,
  getUpcomingServicesSorted,
} from '../domain/schedule';
import { useAuth } from '../context/AuthContext';
import type { NavTabId, UserRole } from '../types/synergy';
import { BrandMark } from './BrandMark';
import { PwaChrome } from './PwaChrome';
import { QuickSubmitSheet } from './actions/QuickSubmitSheet';
import { SyncDrawer } from './SyncDrawer';
import { SyncIcon } from './SyncIcon';
import { Avatar, Button, Toast, getInitials } from './ui';

export { getInitials };

interface NavItem {
  id: NavTabId;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
  desktopTourId?: string;
  mobileTourId?: string;
}

const DESKTOP_NAV_ITEMS: readonly NavItem[] = [
  { id: 'dashboard', label: 'Home', shortLabel: 'Home', icon: Home },
  { id: 'actions', label: 'Action Points', shortLabel: 'Review', icon: ClipboardCheck },
  { id: 'admin', label: 'Admin Panel', shortLabel: 'Admin', icon: LayoutDashboard },
  {
    id: 'rosters',
    label: 'Roster',
    shortLabel: 'Roster',
    icon: CalendarClock,
    desktopTourId: 'nav-rosters-desktop',
  },
  {
    id: 'library',
    label: 'SOPs & Rules',
    shortLabel: 'SOPs',
    icon: BookOpen,
    desktopTourId: 'nav-library-desktop',
  },
  { id: 'units', label: 'Units', shortLabel: 'Units', icon: Layers },
  { id: 'kpis', label: 'KPIs', shortLabel: 'KPIs', icon: BarChart3 },
  { id: 'settings', label: 'Service Settings', shortLabel: 'Settings', icon: Settings },
  { id: 'team', label: 'Team & Roles', shortLabel: 'Team', icon: ShieldCheck },
];

const MOBILE_LEFT_ITEMS: readonly NavItem[] = [
  { id: 'dashboard', label: 'Home', shortLabel: 'Home', icon: Home },
  {
    id: 'rosters',
    label: 'Roster',
    shortLabel: 'Roster',
    icon: CalendarClock,
    mobileTourId: 'nav-rosters-mobile',
  },
];

const MOBILE_RIGHT_ITEMS: readonly NavItem[] = [
  {
    id: 'library',
    label: 'SOPs',
    shortLabel: 'SOPs',
    icon: BookOpen,
    mobileTourId: 'nav-library-mobile',
  },
  {
    id: 'account',
    label: 'Profile',
    shortLabel: 'Profile',
    icon: User,
    mobileTourId: 'nav-profile-mobile',
  },
];

const VIEW_TITLES: Record<NavTabId, string> = {
  dashboard: 'Home',
  actions: 'Action Points & Weekly Review',
  admin: 'Admin Panel',
  rosters: 'Service Roster',
  library: 'SOPs & Rules',
  units: 'Ministry Units',
  kpis: 'Performance KPIs',
  settings: 'Service Schedule',
  team: 'Team & Roles',
  account: 'Profile',
};

const NAV_SPRING = {
  type: 'spring' as const,
  stiffness: 420,
  damping: 32,
  mass: 0.75,
};

function triggerLightHaptic() {
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate(10);
    } catch {
      // Ignore on unsupported mobile browsers
    }
  }
}

interface DesktopSidebarNavProps {
  items: readonly NavItem[];
  activeTab: NavTabId;
  role: UserRole;
  unitId: string;
  displayName: string;
  photoURL: string;
  roleLabel: string;
  unitLabel: string;
  syncOpen: boolean;
  syncAnswering: boolean;
  pendingNewMembersCount: number;
  onSelectTab: (tab: NavTabId) => void;
  onToggleSync: () => void;
}

const DesktopSidebarNav = memo(function DesktopSidebarNav({
  items,
  activeTab,
  role,
  unitId,
  displayName,
  photoURL,
  roleLabel,
  unitLabel,
  syncOpen,
  syncAnswering,
  pendingNewMembersCount,
  onSelectTab,
  onToggleSync,
}: DesktopSidebarNavProps) {
  return (
    <aside
      aria-label="Primary navigation"
      className="hidden lg:flex lg:flex-col lg:w-[260px] lg:fixed lg:inset-y-0 lg:left-0 bg-[#0A0A0A] text-white z-30"
    >
      <div className="h-16 px-6 border-b border-white/10 flex items-center gap-3 shrink-0">
        <BrandMark size="sm" inverted />
        <span className="font-display text-base font-extrabold tracking-tight text-white whitespace-nowrap">
          Synergy Hub
        </span>
      </div>

      <nav className="flex-1 px-3 py-5 space-y-1.5 overflow-y-auto">
        {items.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <motion.button
              key={item.id}
              type="button"
              whileTap={{ scale: 0.97 }}
              onClick={() => onSelectTab(item.id)}
              aria-current={isActive ? 'page' : undefined}
              data-tour={item.desktopTourId}
              className={`relative w-full min-h-[44px] px-4 py-2.5 rounded-full text-sm flex items-center justify-between gap-2 transition-colors duration-200 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FFC20E] ${
                isActive
                  ? 'text-[#0A0A0A] font-bold'
                  : 'text-white/75 font-medium hover:bg-white/10 hover:text-white hover:shadow-[0_0_20px_rgba(255,194,14,0.16)]'
              }`}
            >
              {isActive && (
                <motion.span
                  layoutId="desktop-nav-active-pill"
                  transition={NAV_SPRING}
                  aria-hidden="true"
                  className="absolute inset-0 rounded-full bg-[#FFC20E] shadow-[0_4px_16px_rgba(255,194,14,0.32)]"
                />
              )}
              <span className="relative z-10 flex items-center gap-3 min-w-0">
                <Icon className="w-[18px] h-[18px] shrink-0" aria-hidden="true" />
                <span className="truncate">
                  {item.id === 'admin' && role === 'unit_head'
                    ? 'Unit Admin'
                    : item.label}
                </span>
              </span>
              {item.id === 'admin' && pendingNewMembersCount > 0 && (
                <span
                  className={`relative z-10 px-2 py-0.5 rounded-full text-[11px] font-extrabold tabular-nums ${
                    isActive
                      ? 'bg-[#0A0A0A] text-[#FFC20E]'
                      : 'bg-[#FFC20E] text-[#0A0A0A]'
                  }`}
                >
                  {pendingNewMembersCount}
                </span>
              )}
            </motion.button>
          );
        })}
      </nav>

      {/* Desktop Sidebar Ask Sync Trigger (Ctrl/Cmd+K) */}
      <div className="px-3 pb-3 shrink-0">
        <motion.button
          type="button"
          whileTap={{ scale: 0.97 }}
          onClick={onToggleSync}
          aria-expanded={syncOpen}
          aria-keyshortcuts="Control+K Meta+K"
          data-tour="nav-sync-desktop"
          className={`w-full min-h-[46px] px-4 py-2.5 rounded-full text-sm font-bold flex items-center justify-between gap-2 transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FFC20E] ${
            syncOpen
              ? 'bg-[#FFC20E] text-[#0A0A0A] shadow-[0_6px_18px_rgba(255,194,14,0.35)]'
              : 'bg-[#FFC20E]/15 text-[#FFC20E] hover:bg-[#FFC20E] hover:text-[#0A0A0A] hover:shadow-[0_0_20px_rgba(255,194,14,0.22)] border border-[#FFC20E]/35'
          }`}
        >
          <span className="inline-flex items-center gap-2.5 min-w-0">
            <SyncIcon
              unitId={unitId}
              role={role}
              size="xs"
              idlePulse={!syncOpen && !syncAnswering}
              answering={syncAnswering}
            />
            <span className="truncate">Ask Sync</span>
          </span>
          <kbd
            className={`px-2 py-0.5 rounded-full text-[11px] font-bold tracking-tight whitespace-nowrap ${
              syncOpen ? 'bg-[#0A0A0A]/12 text-[#0A0A0A]' : 'bg-white/10 text-current'
            }`}
          >
            ⌘K
          </kbd>
        </motion.button>
      </div>

      <div className="p-3 border-t border-white/10 shrink-0">
        <motion.button
          type="button"
          whileTap={{ scale: 0.98 }}
          onClick={() => onSelectTab('account')}
          aria-current={activeTab === 'account' ? 'page' : undefined}
          data-tour="nav-profile-desktop"
          className={`relative w-full min-h-[52px] px-3 py-2 rounded-full flex items-center gap-3 text-left transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FFC20E] ${
            activeTab === 'account'
              ? 'text-[#0A0A0A]'
              : 'hover:bg-white/10 hover:shadow-[0_0_20px_rgba(255,194,14,0.12)] text-white'
          }`}
        >
          {activeTab === 'account' && (
            <motion.span
              layoutId="desktop-nav-active-pill"
              transition={NAV_SPRING}
              aria-hidden="true"
              className="absolute inset-0 rounded-full bg-[#FFC20E] shadow-[0_4px_16px_rgba(255,194,14,0.32)]"
            />
          )}
          <span className="relative z-10 flex items-center gap-3 min-w-0 w-full">
            <Avatar
              name={displayName}
              src={photoURL}
              size="sm"
              inverted={activeTab !== 'account'}
            />
            <span className="min-w-0 flex-1 block">
              <span className="block text-sm font-bold truncate">{displayName}</span>
              <span
                className={`block text-[11px] truncate ${
                  activeTab === 'account' ? 'text-[#0A0A0A]/80' : 'text-white/65'
                }`}
              >
                {role === 'hod' ? 'HOD' : roleLabel} · {unitLabel}
              </span>
            </span>
          </span>
        </motion.button>
      </div>
    </aside>
  );
});

interface MobileBottomNavProps {
  activeTab: NavTabId;
  unitId: string;
  role: UserRole;
  syncOpen: boolean;
  syncAnswering: boolean;
  hidden: boolean;
  onSelectTab: (tab: NavTabId) => void;
  onToggleSync: () => void;
}

const MobileBottomNav = memo(function MobileBottomNav({
  activeTab,
  unitId,
  role,
  syncOpen,
  syncAnswering,
  hidden,
  onSelectTab,
  onToggleSync,
}: MobileBottomNavProps) {
  const handleTapTab = (id: NavTabId) => {
    triggerLightHaptic();
    onSelectTab(id);
  };

  const handleTapSync = () => {
    triggerLightHaptic();
    onToggleSync();
  };

  const renderTabButton = (item: NavItem) => {
    const Icon = item.icon;
    const isActive = activeTab === item.id;
    return (
      <motion.button
        key={item.id}
        type="button"
        whileTap={{ scale: 0.9 }}
        onClick={() => handleTapTab(item.id)}
        aria-label={item.shortLabel}
        aria-current={isActive ? 'page' : undefined}
        data-tour={item.mobileTourId}
        data-nav-active={isActive ? 'true' : 'false'}
        className={`relative min-h-[48px] px-1.5 py-1.5 rounded-full flex flex-col items-center justify-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FFC20E] ${
          isActive ? 'text-[#0A0A0A] font-bold' : 'text-white/75 font-medium hover:text-white'
        }`}
      >
        {isActive && (
          <motion.span
            layoutId="mobile-nav-active-pill"
            transition={NAV_SPRING}
            aria-hidden="true"
            className="absolute inset-0 rounded-full bg-[#FFC20E] shadow-[0_4px_14px_rgba(255,194,14,0.38)]"
          />
        )}
        <motion.span
          animate={{ scale: isActive ? 1.1 : 1 }}
          transition={NAV_SPRING}
          className="relative z-10 flex items-center justify-center"
        >
          <Icon className="w-[18px] h-[18px]" aria-hidden="true" />
        </motion.span>
        <AnimatePresence initial={false}>
          {isActive && (
            <motion.span
              key={`${item.id}-label`}
              initial={{ opacity: 0, y: 3, scale: 0.92 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 2, scale: 0.92 }}
              transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
              className="relative z-10 mt-0.5 text-[10px] font-extrabold leading-none whitespace-nowrap"
            >
              {item.shortLabel}
            </motion.span>
          )}
        </AnimatePresence>
      </motion.button>
    );
  };

  return (
    <motion.nav
      aria-label="Mobile navigation"
      data-testid="mobile-bottom-nav"
      data-nav-hidden={hidden ? 'true' : 'false'}
      initial={false}
      animate={{
        y: hidden ? 116 : 0,
        opacity: hidden ? 0 : 1,
      }}
      transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
      className={`lg:hidden fixed bottom-3 left-4 right-4 z-40 pb-safe ${
        hidden ? 'pointer-events-none' : 'pointer-events-none'
      }`}
    >
      <div
        className={`max-w-md mx-auto glass-nav-dark rounded-full px-2 py-1.5 grid grid-cols-5 items-center gap-0.5 overflow-visible ${
          hidden ? 'pointer-events-none' : 'pointer-events-auto'
        }`}
      >
        {MOBILE_LEFT_ITEMS.map(renderTabButton)}

        {/* Raised Center Yellow Circle Sync Button */}
        <motion.button
          type="button"
          whileTap={{ scale: 0.92 }}
          onClick={handleTapSync}
          aria-label="Sync"
          aria-expanded={syncOpen}
          data-tour="nav-sync-mobile"
          className="relative -mt-6 flex flex-col items-center justify-end gap-1 pb-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FFC20E] group"
        >
          <SyncIcon
            unitId={unitId}
            role={role}
            size="lg"
            idlePulse={!syncOpen && !syncAnswering}
            answering={syncAnswering}
            className={`ring-4 ring-[#0A0A0A] shadow-[0_8px_22px_rgba(255,194,14,0.45)] transition-transform duration-200 ${
              syncOpen ? 'scale-105' : ''
            }`}
          />
          <span className="text-[11px] font-bold leading-none text-[#FFC20E] whitespace-nowrap">
            Sync
          </span>
        </motion.button>

        {MOBILE_RIGHT_ITEMS.map(renderTabButton)}
      </div>
    </motion.nav>
  );
});

interface AppShellProps {
  activeTab: NavTabId;
  onSelectTab: (tab: NavTabId) => void;
  onOpenSync: () => void;
  syncOpen: boolean;
  onCloseSync: () => void;
  queuedSyncQuestion?: string | null;
  onConsumedQueuedSyncQuestion?: () => void;
  children: ReactNode;
}

export function AppShell({
  activeTab,
  onSelectTab,
  onOpenSync,
  syncOpen,
  onCloseSync,
  queuedSyncQuestion,
  onConsumedQueuedSyncQuestion,
  children,
}: AppShellProps) {
  const {
    profile,
    units,
    services,
    directory,
    notifications,
    readNotificationIds,
    unreadNotificationCount,
    markNotificationRead,
    markAllNotificationsRead,
    tourOpen,
    signOutUser,
    actionFeedback,
    clearFeedback,
    quickSubmitOpen,
    setQuickSubmitOpen,
    pendingVerificationItems,
  } = useAuth();
  const [syncAnswering, setSyncAnswering] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [mobileNavHidden, setMobileNavHidden] = useState(false);

  const lastScrollYRef = useRef(0);
  const scrollRafRef = useRef<number | null>(null);

  // Keyboard shortcut Ctrl/Cmd + K for Sync
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (syncOpen) {
          onCloseSync();
        } else {
          onOpenSync();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onCloseSync, onOpenSync, syncOpen]);

  // Mobile nav hides smoothly on scroll down and reveals on scroll up (transform-only, zero CLS)
  useEffect(() => {
    if (tourOpen || syncOpen) {
      setMobileNavHidden(false);
      return;
    }

    const onScroll = () => {
      if (scrollRafRef.current !== null) return;
      scrollRafRef.current = window.requestAnimationFrame(() => {
        scrollRafRef.current = null;
        const y = window.scrollY;
        const delta = y - lastScrollYRef.current;
        if (y <= 48) {
          setMobileNavHidden(false);
        } else if (delta > 8) {
          setMobileNavHidden(true);
        } else if (delta < -6) {
          setMobileNavHidden(false);
        }
        lastScrollYRef.current = y;
      });
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (scrollRafRef.current !== null) {
        window.cancelAnimationFrame(scrollRafRef.current);
      }
    };
  }, [syncOpen, tourOpen]);

  // Reveal mobile nav cleanly whenever route changes
  useEffect(() => {
    setMobileNavHidden(false);
    setNotifOpen(false);
  }, [activeTab]);

  const handleToggleSync = useCallback(() => {
    if (syncOpen) {
      onCloseSync();
    } else {
      onOpenSync();
    }
  }, [onCloseSync, onOpenSync, syncOpen]);

  const visibleDesktopItems = useMemo(
    () =>
      profile
        ? DESKTOP_NAV_ITEMS.filter((item) => canAccessNavTab(profile.role, item.id))
        : [],
    [profile],
  );

  const pendingNewMembersCount = useMemo(() => {
    if (!profile) return 0;
    return directory.filter(
      (u) =>
        u.role === 'member' &&
        !isMemberUnitConfirmed(u.role, u.unitConfirmed) &&
        canConfirmNewMember(profile.role, profile.unitId, u.unitId, u.role),
    ).length;
  }, [directory, profile]);

  const nextUpcomingService = useMemo(() => {
    const sorted = getUpcomingServicesSorted(services, new Date());
    return sorted[0] ?? null;
  }, [services]);

  if (!profile) return null;

  const unitLabel = getUnitName(profile.unitId, units);
  const roleLabel = ROLE_LABELS[profile.role];
  const currentTitle =
    activeTab === 'admin' && profile.role === 'unit_head'
      ? 'Unit Admin'
      : VIEW_TITLES[activeTab];
  const canOpenAdmin = canAccessAdminPanel(profile.role);
  const canOpenSettings = canAccessNavTab(profile.role, 'settings');
  const isConfirmed = canAccessUnitRostersAndKpis(profile.role, profile.unitConfirmed);
  const totalBadgeCount =
    unreadNotificationCount + (!isConfirmed ? 1 : 0);
  const readSet = useMemo(() => new Set(readNotificationIds), [readNotificationIds]);

  return (
    <div className="min-h-screen bg-[#FAFAF7] text-[#0A0A0A] flex relative overflow-x-clip">
      {/* Ambient Soft Blurred Yellow & Ink Orbs (makes frosted glass layers visible) */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
      >
        <div className="absolute -top-28 right-[-8%] w-[360px] h-[360px] sm:w-[460px] sm:h-[460px] rounded-full bg-[#FFC20E]/16 blur-[90px]" />
        <div className="absolute top-[38%] left-[12%] w-[260px] h-[260px] sm:w-[340px] sm:h-[340px] rounded-full bg-[#0A0A0A]/[0.045] blur-[95px]" />
        <div className="absolute -bottom-24 right-[14%] w-[300px] h-[300px] sm:w-[400px] sm:h-[400px] rounded-full bg-[#FFC20E]/14 blur-[100px]" />
      </div>

      {/* Desktop Slim Black Sidebar (lg and up) */}
      <DesktopSidebarNav
        items={visibleDesktopItems}
        activeTab={activeTab}
        role={profile.role}
        unitId={profile.unitId}
        displayName={profile.displayName}
        photoURL={profile.photoURL}
        roleLabel={roleLabel}
        unitLabel={unitLabel}
        syncOpen={syncOpen}
        syncAnswering={syncAnswering}
        pendingNewMembersCount={pendingNewMembersCount}
        onSelectTab={onSelectTab}
        onToggleSync={handleToggleSync}
      />

      {/* Main Column */}
      <div className="relative z-10 flex-1 flex flex-col min-w-0 lg:pl-[260px]">
        {/* Desktop Frosted Glass Sticky Header */}
        <header className="hidden lg:flex h-16 glass-surface border-t-0 border-x-0 items-center sticky top-0 z-20">
          <div className="w-full max-w-[1280px] mx-auto px-6 lg:px-10 flex items-center justify-between gap-8">
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-[#5C5C5C] whitespace-nowrap">Synergy Hub</span>
              <span className="text-[#0A0A0A]/25" aria-hidden="true">
                /
              </span>
              <h1 className="font-display font-bold text-[#0A0A0A] truncate">
                {currentTitle}
              </h1>
            </div>

            <div className="flex items-center gap-4 shrink-0">
              <div className="text-xs text-[#5C5C5C] flex items-center gap-2 whitespace-nowrap">
                <span className="font-bold text-[#0A0A0A]">{roleLabel}</span>
                <span aria-hidden="true" className="text-[#0A0A0A]/25">
                  ·
                </span>
                <span>{unitLabel}</span>
                <span aria-hidden="true" className="text-[#0A0A0A]/25">
                  ·
                </span>
                <span className="font-mono tabular-nums">{profile.memberCode}</span>
              </div>

              <button
                type="button"
                onClick={() => setQuickSubmitOpen(true)}
                aria-label="Submit an action point"
                data-testid="quick-submit-trigger-desktop"
                className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-full bg-[#0A0A0A] text-[#FFC20E] text-xs font-extrabold hover:bg-[#1E1E1E] transition-colors active:scale-95 shadow-sm"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
                <span>Action point</span>
              </button>

              <button
                type="button"
                onClick={() => setNotifOpen((prev) => !prev)}
                aria-label="Open notifications"
                aria-expanded={notifOpen}
                data-tour="nav-notifications"
                data-testid="notif-bell-desktop"
                className="relative min-h-[40px] min-w-[40px] rounded-full flex items-center justify-center text-[#0A0A0A] hover:bg-[#0A0A0A]/6 transition-colors active:scale-95"
              >
                <Bell className="w-[18px] h-[18px]" aria-hidden="true" />
                {totalBadgeCount > 0 && (
                  <span
                    data-testid="notif-badge-desktop"
                    className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#FFC20E] text-[#0A0A0A] text-[10px] font-extrabold tabular-nums flex items-center justify-center ring-2 ring-white"
                  >
                    {totalBadgeCount > 9 ? '9+' : totalBadgeCount}
                  </span>
                )}
              </button>

              <Button
                variant="outlined"
                size="sm"
                onClick={signOutUser}
                leftIcon={<LogOut className="w-3.5 h-3.5" aria-hidden="true" />}
              >
                Sign out
              </Button>
            </div>
          </div>
        </header>

        {/* Mobile Frosted Glass Sticky Top Bar (52px) */}
        <header className="lg:hidden sticky top-0 z-30 h-[52px] glass-surface border-t-0 border-x-0 px-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <BrandMark size="sm" />
            <h1 className="font-display text-base font-extrabold text-[#0A0A0A] truncate">
              {currentTitle}
            </h1>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setNotifOpen((prev) => !prev)}
              aria-label="Open notifications"
              aria-expanded={notifOpen}
              data-tour="nav-notifications"
              data-testid="notif-bell-mobile"
              className={`relative min-h-[44px] min-w-[44px] rounded-full flex items-center justify-center transition-colors active:scale-95 ${
                notifOpen ? 'bg-[#FFC20E] text-[#0A0A0A]' : 'text-[#0A0A0A] hover:bg-[#0A0A0A]/5'
              }`}
            >
              <Bell className="w-5 h-5" aria-hidden="true" />
              {totalBadgeCount > 0 && !notifOpen && (
                <span
                  data-testid="notif-badge-mobile"
                  className="absolute top-1 right-1 min-w-[17px] h-[17px] px-1 rounded-full bg-[#FFC20E] text-[#0A0A0A] text-[10px] font-extrabold tabular-nums flex items-center justify-center ring-2 ring-white"
                >
                  {totalBadgeCount > 9 ? '9+' : totalBadgeCount}
                </span>
              )}
            </button>

            {canOpenAdmin && (
              <button
                type="button"
                onClick={() => onSelectTab('admin')}
                aria-label={
                  profile.role === 'unit_head' ? 'Open Unit Admin' : 'Open Admin Panel'
                }
                className={`relative min-h-[44px] min-w-[44px] rounded-full flex items-center justify-center transition-colors active:scale-95 ${
                  activeTab === 'admin'
                    ? 'bg-[#FFC20E] text-[#0A0A0A]'
                    : 'text-[#0A0A0A] hover:bg-[#0A0A0A]/5'
                }`}
              >
                <LayoutDashboard className="w-5 h-5" aria-hidden="true" />
                {pendingNewMembersCount > 0 && activeTab !== 'admin' && (
                  <span className="absolute top-1.5 right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-[#FFC20E] text-[#0A0A0A] text-[10px] font-extrabold flex items-center justify-center">
                    {pendingNewMembersCount}
                  </span>
                )}
              </button>
            )}
            {canOpenSettings && (
              <button
                type="button"
                onClick={() => onSelectTab('settings')}
                aria-label="Open Service Schedule"
                className={`min-h-[44px] min-w-[44px] rounded-full flex items-center justify-center transition-colors active:scale-95 ${
                  activeTab === 'settings'
                    ? 'bg-[#FFC20E] text-[#0A0A0A]'
                    : 'text-[#0A0A0A] hover:bg-[#0A0A0A]/5'
                }`}
              >
                <Settings className="w-5 h-5" aria-hidden="true" />
              </button>
            )}
            <button
              type="button"
              onClick={() => onSelectTab('actions')}
              aria-label="Open Action Points & Weekly Review"
              data-testid="nav-actions-mobile"
              className={`relative min-h-[44px] min-w-[44px] rounded-full flex items-center justify-center transition-colors active:scale-95 ${
                activeTab === 'actions'
                  ? 'bg-[#FFC20E] text-[#0A0A0A]'
                  : 'text-[#0A0A0A] hover:bg-[#0A0A0A]/5'
              }`}
            >
              <ClipboardCheck className="w-5 h-5" aria-hidden="true" />
              {pendingVerificationItems.length > 0 && activeTab !== 'actions' && (
                <span className="absolute top-1.5 right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-[#FFC20E] text-[#0A0A0A] text-[10px] font-extrabold flex items-center justify-center">
                  {pendingVerificationItems.length}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => onSelectTab('units')}
              aria-label="Open Ministry Units"
              className={`min-h-[44px] min-w-[44px] rounded-full flex items-center justify-center transition-colors active:scale-95 ${
                activeTab === 'units'
                  ? 'bg-[#FFC20E] text-[#0A0A0A]'
                  : 'text-[#0A0A0A] hover:bg-[#0A0A0A]/5'
              }`}
            >
              <Layers className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>
        </header>

        {/* Notifications Frosted Glass Popover */}
        <AnimatePresence>
          {notifOpen && (
            <>
              <div
                aria-hidden="true"
                onClick={() => setNotifOpen(false)}
                className="fixed inset-0 z-30"
              />
              <motion.div
                initial={{ opacity: 0, y: -8, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -6, scale: 0.97 }}
                transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                role="dialog"
                aria-label="Notifications"
                data-testid="notifications-popover"
                className="fixed top-[60px] lg:top-[72px] right-4 lg:right-8 z-40 w-[min(368px,calc(100vw-32px))] max-h-[75vh] flex flex-col rounded-[18px] glass-surface border border-white/75 shadow-[0_18px_48px_rgba(10,10,10,0.18)] p-4 gap-3"
              >
                <div className="flex items-center justify-between gap-2 shrink-0">
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-extrabold text-[#0A0A0A]">Notifications</p>
                    {unreadNotificationCount > 0 && (
                      <span className="px-2 py-0.5 rounded-full bg-[#FFC20E] text-[#0A0A0A] text-[10px] font-extrabold tabular-nums">
                        {unreadNotificationCount} new
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1">
                    {unreadNotificationCount > 0 && (
                      <button
                        type="button"
                        data-testid="mark-all-read-btn"
                        onClick={markAllNotificationsRead}
                        className="px-2.5 py-1 rounded-full text-[11px] font-bold text-[#0A0A0A] hover:bg-[#0A0A0A]/6 inline-flex items-center gap-1"
                      >
                        <CheckCheck className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Mark all read</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setNotifOpen(false)}
                      aria-label="Close notifications"
                      className="w-7 h-7 rounded-full flex items-center justify-center text-[#5C5C5C] hover:bg-[#0A0A0A]/6"
                    >
                      <X className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                <div className="space-y-2 overflow-y-auto pr-0.5 flex-1">
                  {!isConfirmed && (
                    <div className="rounded-xl bg-[#FFF4CC] border border-[#FFC20E] p-3 flex items-start gap-2.5">
                      <Clock className="w-4 h-4 text-[#0A0A0A] shrink-0 mt-0.5" aria-hidden="true" />
                      <div>
                        <p className="text-xs font-extrabold text-[#0A0A0A]">
                          {UNCONFIRMED_MEMBER_BANNER_TEXT}
                        </p>
                        <p className="text-[11px] text-[#5C5C5C] mt-0.5">
                          Requested department: {unitLabel}
                        </p>
                      </div>
                    </div>
                  )}

                  {pendingNewMembersCount > 0 && canOpenAdmin && (
                    <button
                      type="button"
                      onClick={() => {
                        setNotifOpen(false);
                        onSelectTab('admin');
                      }}
                      className="w-full text-left rounded-xl bg-[#FFF4CC] border border-[#FFC20E] p-3 flex items-start gap-2.5 hover:bg-[#FFC20E]/30 transition-colors"
                    >
                      <UserCheck className="w-4 h-4 text-[#0A0A0A] shrink-0 mt-0.5" aria-hidden="true" />
                      <div>
                        <p className="text-xs font-extrabold text-[#0A0A0A]">
                          {pendingNewMembersCount} new{' '}
                          {pendingNewMembersCount === 1 ? 'member' : 'members'} awaiting
                          confirmation
                        </p>
                        <p className="text-[11px] text-[#5C5C5C] mt-0.5">
                          Tap to confirm or reassign in Admin Panel
                        </p>
                      </div>
                    </button>
                  )}

                  {notifications.length > 0 ? (
                    notifications.slice(0, 20).map((item) => {
                      const isRead = readSet.has(item.id);
                      const CategoryIcon =
                        item.category === 'announcement'
                          ? Megaphone
                          : item.category === 'duty_reminder'
                            ? Clock
                            : item.category === 'kpi_updated'
                              ? BarChart3
                              : item.category === 'unit_confirmed'
                                ? UserCheck
                                : CalendarClock;

                      return (
                        <button
                          key={item.id}
                          type="button"
                          data-testid={`notif-item-${item.id}`}
                          onClick={() => {
                            markNotificationRead(item.id);
                            setNotifOpen(false);
                            if (item.linkTab && canAccessNavTab(profile.role, item.linkTab)) {
                              onSelectTab(item.linkTab);
                            }
                          }}
                          className={`w-full text-left rounded-xl p-3 border transition-colors flex items-start gap-2.5 ${
                            isRead
                              ? 'bg-white/75 border-[#0A0A0A]/[0.06] hover:bg-white'
                              : 'bg-[#FFF4CC]/55 border-[#FFC20E]/60 hover:bg-[#FFF4CC]/80'
                          }`}
                        >
                          <span className="w-7 h-7 rounded-full bg-[#0A0A0A] text-[#FFC20E] flex items-center justify-center shrink-0 mt-0.5">
                            <CategoryIcon className="w-3.5 h-3.5" aria-hidden="true" />
                          </span>
                          <span className="min-w-0 flex-1 block">
                            <span className="flex items-center justify-between gap-2">
                              <span className="text-xs font-extrabold text-[#0A0A0A] leading-snug">
                                {item.title}
                              </span>
                              {!isRead && (
                                <span
                                  aria-label="Unread"
                                  className="w-2 h-2 rounded-full bg-[#FFC20E] ring-2 ring-[#0A0A0A]/15 shrink-0"
                                />
                              )}
                            </span>
                            <span className="block text-[11px] text-[#5C5C5C] mt-0.5 leading-relaxed">
                              {item.body}
                            </span>
                          </span>
                        </button>
                      );
                    })
                  ) : nextUpcomingService ? (
                    <div className="rounded-xl bg-white/90 border border-[#0A0A0A]/[0.06] p-3 flex items-start gap-2.5">
                      <CalendarClock
                        className="w-4 h-4 text-[#0A0A0A] shrink-0 mt-0.5"
                        aria-hidden="true"
                      />
                      <div>
                        <p className="text-xs font-bold text-[#0A0A0A]">
                          Next: {nextUpcomingService.service.name}
                        </p>
                        <p className="text-[11px] text-[#5C5C5C] mt-0.5">
                          Setup {SHORT_DAY_NAMES[nextUpcomingService.service.setupDayOfWeek]}{' '}
                          {formatTime12Hour(nextUpcomingService.service.setupTime)} · Starts{' '}
                          {formatTime12Hour(nextUpcomingService.service.startTime)}
                        </p>
                      </div>
                    </div>
                  ) : (
                    <p className="text-xs text-[#5C5C5C] py-4 text-center">
                      All caught up. No new notifications right now.
                    </p>
                  )}
                </div>

                <div className="pt-2 border-t border-[#0A0A0A]/[0.08] flex items-center justify-between shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setNotifOpen(false);
                      onSelectTab('account');
                    }}
                    className="text-xs font-bold text-[#0A0A0A] hover:underline inline-flex items-center gap-1.5"
                  >
                    <Settings className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Notification settings</span>
                  </button>
                </div>
              </motion.div>
            </>
          )}
        </AnimatePresence>

        {/* Floating Frosted Glass Toast */}
        <Toast
          message={actionFeedback?.message ?? null}
          type={actionFeedback?.type ?? 'success'}
          onDismiss={clearFeedback}
        />

        {/* Main Scrollable Content */}
        <main className="flex-1 w-full max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-10 pt-6 pb-32 lg:pt-9 lg:pb-16">
          <PwaChrome />
          {children}
        </main>
      </div>

      {/* Sync AI Assistant Drawer (Glass bottom sheet on mobile, right-hand side panel on desktop) */}
      <SyncDrawer
        open={syncOpen}
        onClose={onCloseSync}
        onNavigate={onSelectTab}
        onAnsweringChange={setSyncAnswering}
        queuedQuestion={queuedSyncQuestion}
        onConsumedQueuedQuestion={onConsumedQueuedSyncQuestion}
      />

      {/* Mobile Floating "+" Quick Submit Button positioned cleanly above bottom nav */}
      {!syncOpen && (
        <button
          type="button"
          onClick={() => {
            triggerLightHaptic();
            setQuickSubmitOpen(true);
          }}
          aria-label="Quick submit an action point"
          data-testid="quick-submit-trigger-mobile"
          className="lg:hidden fixed right-4 bottom-[92px] z-30 w-13 h-13 rounded-full bg-[#0A0A0A] text-[#FFC20E] border-2 border-[#FFC20E]/70 shadow-[0_10px_28px_rgba(10,10,10,0.3)] flex items-center justify-center active:scale-95 transition-transform"
        >
          <Plus className="w-6 h-6" aria-hidden="true" />
        </button>
      )}

      {/* Quick Submit Action Point Sheet */}
      <QuickSubmitSheet
        open={quickSubmitOpen}
        onClose={() => setQuickSubmitOpen(false)}
        onOpenActionItem={() => onSelectTab('actions')}
      />

      {/* Mobile Floating Pill-Shaped Black Glass Bottom Navigation (Home, Roster, Sync, SOPs, Profile) */}
      <MobileBottomNav
        activeTab={activeTab}
        unitId={profile.unitId}
        role={profile.role}
        syncOpen={syncOpen}
        syncAnswering={syncAnswering}
        hidden={mobileNavHidden}
        onSelectTab={onSelectTab}
        onToggleSync={handleToggleSync}
      />
    </div>
  );
}
