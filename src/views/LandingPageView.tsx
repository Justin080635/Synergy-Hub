import React, { Suspense, lazy, useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { ArrowRight, Calendar, Check, Clock, List } from 'lucide-react';
import { BrandMark } from '../components/BrandMark';
import { SyncIcon } from '../components/SyncIcon';
import { Button, ConsoleUnitIcon } from '../components/ui';
import {
  DAY_NAMES,
  DEFAULT_SERVICES,
  formatTime12Hour,
  getNextUpcomingService,
} from '../domain/schedule';

const LandingBelowFold = lazy(() =>
  import('../components/LandingBelowFold').then((m) => ({
    default: m.LandingBelowFold,
  })),
);

interface LandingPageViewProps {
  onGetStarted: () => void;
  onSignIn: () => void;
}

const PREVIEW_CHECKLIST = [
  { id: 'c1', label: 'Pack Wing console & S32 stage box', done: true },
  { id: 'c2', label: 'Test 4 wireless microphones & batteries', done: true },
  { id: 'c3', label: 'Check sanctuary & broadcast LUFS', done: false },
];

function splitCountdownMs(ms: number) {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  return {
    days: Math.floor(totalSeconds / 86400),
    hours: Math.floor((totalSeconds % 86400) / 3600),
    minutes: Math.floor((totalSeconds % 3600) / 60),
    seconds: totalSeconds % 60,
  };
}

export function LandingPageView({ onGetStarted, onSignIn }: LandingPageViewProps) {
  const [scrolled, setScrolled] = useState(false);
  const [now, setNow] = useState<Date>(() => new Date());
  const [checkedIds, setCheckedIds] = useState<string[]>(['c1', 'c2']);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // Live-ticking Africa/Lagos countdown in the floating member dashboard preview
  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(new Date());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const upcoming = getNextUpcomingService(DEFAULT_SERVICES, now);
  const parts = splitCountdownMs(upcoming?.msUntilService ?? 0);
  const pad2 = (n: number) => String(Math.max(0, n)).padStart(2, '0');

  const togglePreviewCheck = (id: string) => {
    setCheckedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  return (
    <div
      className="min-h-screen bg-[#0A0A0A] text-white overflow-x-clip"
      data-testid="landing-page"
    >
      {/* Sticky Glass Header -> Solid on Scroll (3-Zone Top Bar Contract) */}
      <header
        data-scrolled={scrolled ? 'true' : 'false'}
        className={`fixed top-0 inset-x-0 z-40 transition-all duration-300 ${
          scrolled
            ? 'bg-[#0A0A0A]/96 backdrop-blur-md border-b border-white/10 shadow-[0_8px_28px_rgba(0,0,0,0.45)]'
            : 'bg-[#0A0A0A]/45 backdrop-blur-md border-b border-white/[0.06]'
        }`}
      >
        <div className="max-w-[1280px] mx-auto h-16 lg:h-[72px] px-4 sm:px-6 lg:px-10 xl:px-12 flex items-center justify-between gap-4">
          {/* Left: Brand */}
          <a
            href="#top"
            className="flex items-center gap-2.5 min-w-0 focus:outline-none"
          >
            <BrandMark size="sm" inverted />
            <div className="min-w-0">
              <p className="text-sm sm:text-base font-extrabold tracking-tight text-white leading-tight truncate">
                Synergy Hub
              </p>
              <p className="hidden sm:block text-[11px] font-medium text-white/55 leading-tight truncate">
                Disciples Christian Network
              </p>
            </div>
          </a>

          {/* Center: Minimal Navigation Links (Desktop) */}
          <nav
            aria-label="Landing sections"
            className="hidden md:flex items-center gap-7 text-xs font-semibold text-white/75"
          >
            <a href="#units" className="hover:text-[#FFC20E] transition-colors">
              Units
            </a>
            <a href="#features" className="hover:text-[#FFC20E] transition-colors">
              What you get
            </a>
            <a href="#how-it-works" className="hover:text-[#FFC20E] transition-colors">
              How it works
            </a>
          </nav>

          {/* Right: Sign in + Get started */}
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <button
              type="button"
              onClick={onSignIn}
              data-testid="landing-nav-signin"
              className="min-h-[40px] px-3 sm:px-4 rounded-full text-xs sm:text-sm font-bold text-white/85 hover:text-white hover:bg-white/10 transition-colors"
            >
              Sign in
            </button>
            <Button
              type="button"
              variant="primary"
              size="sm"
              data-testid="landing-nav-get-started"
              onClick={onGetStarted}
            >
              Get started
            </Button>
          </div>
        </div>
      </header>

      {/* HERO SECTION */}
      <section
        id="top"
        className="relative pt-28 pb-16 sm:pt-32 sm:pb-24 lg:pt-32 lg:pb-28 lg:min-h-[calc(100vh-1rem)] lg:flex lg:items-center px-4 sm:px-6 lg:px-10 xl:px-12 overflow-hidden"
      >
        {/* Soft Yellow Ambient Glows */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-28 left-1/2 -translate-x-1/2 lg:left-[28%] w-[520px] h-[520px] rounded-full bg-[#FFC20E]/18 blur-[130px]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute bottom-[-120px] right-[-80px] w-[420px] h-[420px] rounded-full bg-[#FFC20E]/10 blur-[120px]"
        />

        <div className="relative z-10 w-full max-w-[1280px] mx-auto grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 xl:gap-16 items-center">
          {/* Left Hero Copy */}
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
            className="lg:col-span-6 space-y-6"
          >
            <p className="text-xs font-extrabold uppercase tracking-[0.16em] text-[#FFC20E]">
              Disciples Christian Network · Technical Team
            </p>

            <h1 className="text-[36px] sm:text-[48px] lg:text-[56px] font-extrabold tracking-tight text-white leading-[1.06]">
              Serve with clarity. Every service, every role.
            </h1>

            <p className="text-base sm:text-lg text-white/75 leading-relaxed max-w-xl">
              Synergy Hub keeps the Technical Team of Disciples Christian Network organised,
              prepared and connected.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Button
                type="button"
                variant="primary"
                size="lg"
                data-testid="landing-hero-get-started"
                onClick={onGetStarted}
                rightIcon={<ArrowRight className="w-4 h-4" aria-hidden="true" />}
              >
                Get started
              </Button>

              <button
                type="button"
                data-testid="landing-hero-signin"
                onClick={onSignIn}
                className="inline-flex items-center justify-center min-h-[52px] px-7 rounded-full border border-white/20 bg-white/[0.05] text-base font-bold text-white hover:bg-white/12 transition-colors active:scale-[0.98]"
              >
                Sign in
              </button>
            </div>

            <div className="pt-4 border-t border-white/10 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs font-semibold text-white/60">
              <span>4 technical units</span>
              <span>Live WAT service countdowns</span>
              <span>Offline QR Member ID</span>
            </div>
          </motion.div>

          {/* Right Floating Glass Member Dashboard Mock with Live Countdown */}
          <motion.div
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, delay: 0.1, ease: [0.22, 1, 0.36, 1] }}
            className="lg:col-span-6 flex justify-center lg:justify-end"
          >
            <div
              data-testid="landing-dashboard-mock"
              className="w-full max-w-[520px] rounded-[24px] bg-white/[0.06] backdrop-blur-xl border border-white/15 p-5 sm:p-6 lg:p-7 shadow-[0_28px_72px_rgba(0,0,0,0.62)] space-y-4"
            >
              {/* Mock Top Bar */}
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <span className="w-8 h-8 rounded-full bg-[#FFC20E] text-[#0A0A0A] flex items-center justify-center shrink-0">
                    <ConsoleUnitIcon className="w-4 h-4" aria-hidden="true" />
                  </span>
                  <div>
                    <p className="text-xs font-extrabold text-white leading-tight">
                      Console Unit · Member Home
                    </p>
                    <p className="text-[11px] text-white/60">
                      Africa/Lagos live sync
                    </p>
                  </div>
                </div>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FFC20E]/15 border border-[#FFC20E]/35 px-2.5 py-1 text-[10px] font-extrabold text-[#FFC20E]">
                  <Clock className="w-3 h-3" aria-hidden="true" />
                  Live
                </span>
              </div>

              {/* Live Ticking Service Countdown Plate */}
              <div className="rounded-[18px] bg-[#0A0A0A]/85 border border-[#FFC20E]/25 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-white/55">
                      Next Service
                    </p>
                    <p className="text-base font-extrabold text-white truncate">
                      {upcoming?.service.name ?? 'The Experience'}
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#FFC20E] shrink-0">
                    <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
                    {upcoming
                      ? formatTime12Hour(upcoming.service.startTime)
                      : '9:00 AM'}
                  </span>
                </div>

                <div
                  className="grid grid-cols-4 gap-2"
                  data-testid="landing-live-countdown"
                >
                  {[
                    { val: pad2(parts.days), label: 'Days' },
                    { val: pad2(parts.hours), label: 'Hrs' },
                    { val: pad2(parts.minutes), label: 'Min' },
                    { val: pad2(parts.seconds), label: 'Sec' },
                  ].map((unit) => (
                    <div
                      key={unit.label}
                      className="rounded-xl bg-white/[0.06] border border-white/10 py-2.5 text-center"
                    >
                      <p className="text-xl sm:text-2xl font-extrabold font-mono tabular-nums text-[#FFC20E] leading-none">
                        {unit.val}
                      </p>
                      <p className="text-[10px] font-semibold text-white/55 mt-1">
                        {unit.label}
                      </p>
                    </div>
                  ))}
                </div>

                {upcoming && (
                  <p className="text-[11px] font-medium text-white/65">
                    Setup deadline:{' '}
                    <span className="text-white font-bold">
                      {DAY_NAMES[upcoming.service.setupDayOfWeek]} ·{' '}
                      {formatTime12Hour(upcoming.service.setupTime)}
                    </span>
                  </p>
                )}
              </div>

              {/* Interactive Checklist Preview */}
              <div className="rounded-[18px] bg-white/[0.05] border border-white/10 p-4 space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-extrabold text-white inline-flex items-center gap-1.5">
                    <List className="w-3.5 h-3.5 text-[#FFC20E]" aria-hidden="true" />
                    Pre-service checklist
                  </span>
                  <span className="font-mono text-[11px] font-bold text-[#FFC20E] tabular-nums">
                    {checkedIds.length}/{PREVIEW_CHECKLIST.length} done
                  </span>
                </div>

                <div className="space-y-1.5">
                  {PREVIEW_CHECKLIST.map((item) => {
                    const isDone = checkedIds.includes(item.id);
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => togglePreviewCheck(item.id)}
                        className="w-full flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-left bg-white/[0.03] hover:bg-white/[0.07] transition-colors"
                      >
                        <span
                          className={`w-4 h-4 rounded-full flex items-center justify-center shrink-0 border transition-colors ${
                            isDone
                              ? 'bg-[#FFC20E] border-[#FFC20E] text-[#0A0A0A]'
                              : 'border-white/35 text-transparent'
                          }`}
                        >
                          <Check className="w-3 h-3 stroke-[3]" aria-hidden="true" />
                        </span>
                        <span
                          className={`text-xs font-medium truncate ${
                            isDone ? 'line-through text-white/45' : 'text-white/90'
                          }`}
                        >
                          {item.label}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Sync Preview Bar */}
              <div className="flex items-center justify-between gap-3 rounded-full bg-white/[0.07] border border-white/12 pl-2.5 pr-4 py-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <SyncIcon unitId="console" size="xs" />
                  <p className="text-xs font-medium text-white/80 truncate">
                    Ask Sync: &ldquo;What do I pack for Sunday?&rdquo;
                  </p>
                </div>
                <span className="text-[11px] font-extrabold text-[#FFC20E] shrink-0">
                  Ready
                </span>
              </div>
            </div>
          </motion.div>
        </div>
      </section>

      {/* LAZY-LOADED BELOW-THE-FOLD SECTIONS */}
      <Suspense
        fallback={
          <div className="bg-[#FAFAF7] py-20 px-4 sm:px-6 lg:px-10 xl:px-12">
            <div className="max-w-[1280px] mx-auto grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-5">
              {[1, 2, 3, 4].map((n) => (
                <div key={n} className="h-56 rounded-[20px] skeleton-shimmer" />
              ))}
            </div>
          </div>
        }
      >
        <LandingBelowFold onGetStarted={onGetStarted} onSignIn={onSignIn} />
      </Suspense>
    </div>
  );
}
