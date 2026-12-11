import React, {
  Suspense,
  lazy,
  startTransition,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { AppShell } from './components/AppShell';
import { AppTourOverlay } from './components/AppTourOverlay';
import { ErrorBoundary } from './components/ErrorBoundary';
import { OnboardingFlow } from './components/OnboardingFlow';
import { SignInScreen } from './components/SignInScreen';
import { BrandedSplashScreen, RouteViewSkeleton } from './components/ui';
import { AuthProvider, useAuth } from './context/AuthContext';
import { resolveGuardedRoute, tabToPath } from './domain/routing';
import { subscribeToSwNavigate } from './lib/pwa';
import type { NavTabId } from './types/synergy';
import { DashboardView } from './views/DashboardView';
import { LandingPageView } from './views/LandingPageView';
import { VerifyMemberView } from './views/VerifyMemberView';

// Lazy-loaded secondary route loaders (enables code-splitting AND idle prefetching)
const loadRosterKpiView = () =>
  import('./views/PhasePlaceholderView').then((m) => ({
    default: m.PhasePlaceholderView,
  }));
const loadLibraryView = () =>
  import('./views/LibraryView').then((m) => ({ default: m.LibraryView }));
const loadAdminPanelView = () =>
  import('./views/AdminPanelView').then((m) => ({ default: m.AdminPanelView }));
const loadUnitsView = () =>
  import('./views/UnitsView').then((m) => ({ default: m.UnitsView }));
const loadServiceSettingsView = () =>
  import('./views/ServiceSettingsView').then((m) => ({
    default: m.ServiceSettingsView,
  }));
const loadTeamRolesView = () =>
  import('./views/TeamRolesView').then((m) => ({ default: m.TeamRolesView }));
const loadAccountView = () =>
  import('./views/AccountView').then((m) => ({ default: m.AccountView }));
const loadActionPointsView = () =>
  import('./views/ActionPointsView').then((m) => ({ default: m.ActionPointsView }));

const PhasePlaceholderView = lazy(loadRosterKpiView);
const LibraryView = lazy(loadLibraryView);
const AdminPanelView = lazy(loadAdminPanelView);
const UnitsView = lazy(loadUnitsView);
const ServiceSettingsView = lazy(loadServiceSettingsView);
const TeamRolesView = lazy(loadTeamRolesView);
const AccountView = lazy(loadAccountView);
const ActionPointsView = lazy(loadActionPointsView);

function SynergyAppContent() {
  const {
    authReady,
    loading,
    authTransitioning,
    profile,
    revalidateWorkspaceQuietly,
  } = useAuth();

  const [pathname, setPathname] = useState<string>(() =>
    typeof window !== 'undefined' ? window.location.pathname : '/',
  );
  const [syncOpen, setSyncOpen] = useState(false);
  const [queuedSyncQuestion, setQueuedSyncQuestion] = useState<string | null>(null);

  // Sync browser Back/Forward navigation
  useEffect(() => {
    const handlePopState = () => {
      setPathname(window.location.pathname);
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const navigateToPath = useCallback((nextPath: string, replace = false) => {
    if (typeof window === 'undefined') return;
    const search = window.location.search;
    const target = `${nextPath}${search}`;
    if (replace) {
      window.history.replaceState({}, '', target);
    } else if (window.location.pathname !== nextPath) {
      window.history.pushState({}, '', target);
    }
    startTransition(() => {
      setPathname(nextPath);
    });
  }, []);

  // Deep-link navigation when tapping a push notification
  useEffect(() => {
    return subscribeToSwNavigate((url) => {
      if (url && url.startsWith('/')) {
        navigateToPath(url);
      }
    });
  }, [navigateToPath]);

  const guardedRoute = useMemo(
    () => resolveGuardedRoute(pathname, profile),
    [pathname, profile],
  );

  // Enforce non-bypassable canonical URL whenever the route guard redirects
  // (e.g., signed-in user with onboardingComplete === false typing /dashboard -> /onboarding)
  useEffect(() => {
    if (!authReady || (loading && !profile) || authTransitioning) return;
    if (typeof window === 'undefined') return;
    if (pathname !== guardedRoute.canonicalPath) {
      const search = window.location.search;
      window.history.replaceState({}, '', `${guardedRoute.canonicalPath}${search}`);
      setPathname(guardedRoute.canonicalPath);
    }
  }, [authReady, authTransitioning, guardedRoute.canonicalPath, loading, pathname, profile]);

  // Prefetch likely next pages (Roster, SOPs, Profile, Units) right after Dashboard loads
  useEffect(() => {
    if (!authReady || guardedRoute.kind !== 'app') return;
    const timer = window.setTimeout(() => {
      void loadRosterKpiView();
      void loadLibraryView();
      void loadAccountView();
      void loadUnitsView();
      void loadActionPointsView();
    }, 120);
    return () => window.clearTimeout(timer);
  }, [authReady, guardedRoute.kind]);

  const handleSelectTab = useCallback(
    (nextTab: NavTabId) => {
      navigateToPath(tabToPath(nextTab));
      revalidateWorkspaceQuietly();
      if (window.scrollY > 40) {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    },
    [navigateToPath, revalidateWorkspaceQuietly],
  );

  const handleEnsureDashboard = useCallback(() => {
    navigateToPath('/dashboard');
  }, [navigateToPath]);

  const handleAskSyncSample = useCallback((question: string) => {
    setQueuedSyncQuestion(question);
    setSyncOpen(true);
  }, []);

  const handleConsumedQueuedSyncQuestion = useCallback(() => {
    setQueuedSyncQuestion(null);
  }, []);

  // Public QR verification route works immediately without waiting for auth
  if (guardedRoute.kind === 'verify') {
    return (
      <VerifyMemberView
        memberCode={guardedRoute.memberCode}
        onGoHome={() => navigateToPath(profile ? '/dashboard' : '/')}
      />
    );
  }

  // Branded splash / post-sign-in transition — zero white flash between screens
  if (!authReady || (loading && !profile) || authTransitioning) {
    return <BrandedSplashScreen unitId={profile?.unitId} />;
  }

  if (guardedRoute.kind === 'landing') {
    return (
      <motion.div
        key="landing-screen"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
      >
        <LandingPageView
          onGetStarted={() => navigateToPath('/signin')}
          onSignIn={() => navigateToPath('/signin')}
        />
      </motion.div>
    );
  }

  if (guardedRoute.kind === 'signin') {
    return (
      <motion.div
        key="signin-screen"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
      >
        <SignInScreen onBackToLanding={() => navigateToPath('/')} />
      </motion.div>
    );
  }

  // Guaranteed onboarding guard (cannot be bypassed from any URL until complete)
  if (guardedRoute.kind === 'onboarding') {
    return (
      <motion.div
        key="onboarding-screen"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
      >
        <OnboardingFlow mode={guardedRoute.mode} />
      </motion.div>
    );
  }

  const activeTab = guardedRoute.tab;

  return (
    <>
      <AppShell
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        onOpenSync={() => setSyncOpen(true)}
        syncOpen={syncOpen}
        onCloseSync={() => setSyncOpen(false)}
        queuedSyncQuestion={queuedSyncQuestion}
        onConsumedQueuedSyncQuestion={handleConsumedQueuedSyncQuestion}
      >
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={activeTab}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.21, ease: [0.22, 1, 0.36, 1] }}
          >
            <Suspense
              fallback={<RouteViewSkeleton tab={activeTab} unitId={profile?.unitId} />}
            >
              {activeTab === 'dashboard' && (
                <DashboardView
                  onNavigate={handleSelectTab}
                  onOpenSync={() => setSyncOpen(true)}
                />
              )}
              {activeTab === 'actions' && <ActionPointsView />}
              {activeTab === 'admin' && <AdminPanelView onNavigate={handleSelectTab} />}
              {activeTab === 'units' && <UnitsView />}
              {activeTab === 'rosters' && (
                <PhasePlaceholderView section="rosters" onNavigate={handleSelectTab} />
              )}
              {activeTab === 'library' && <LibraryView onNavigate={handleSelectTab} />}
              {activeTab === 'kpis' && (
                <PhasePlaceholderView section="kpis" onNavigate={handleSelectTab} />
              )}
              {activeTab === 'settings' && <ServiceSettingsView />}
              {activeTab === 'team' && <TeamRolesView />}
              {activeTab === 'account' && <AccountView onNavigate={handleSelectTab} />}
            </Suspense>
          </motion.div>
        </AnimatePresence>
      </AppShell>

      {/* Guided Spotlight App Tour (first entry after onboarding + replayable from Profile) */}
      <AppTourOverlay
        onEnsureDashboard={handleEnsureDashboard}
        onAskSyncSample={handleAskSyncSample}
      />
    </>
  );
}

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <ErrorBoundary>
        <AuthProvider>
          <SynergyAppContent />
        </AuthProvider>
      </ErrorBoundary>
    </MotionConfig>
  );
}
