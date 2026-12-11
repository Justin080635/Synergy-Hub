import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AlertCircle, ArrowLeft, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { BrandMark } from './BrandMark';
import {
  AudioEditingUnitIcon,
  Card,
  ConsoleUnitIcon,
  MaintenanceUnitIcon,
  QualityControlUnitIcon,
} from './ui';

interface SignInScreenProps {
  onBackToLanding?: () => void;
}

/** Official 4-color Google "G" mark */
function OfficialGoogleLogo() {
  return (
    <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.79-.07-1.54-.19-2.27h-11.3v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
      />
      <path
        fill="#34A853"
        d="M12.255 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96h-3.98v3.09C3.515 21.3 7.565 24 12.255 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.525 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62h-3.98a11.86 11.86 0 0 0 0 10.76l3.98-3.09z"
      />
      <path
        fill="#EA4335"
        d="M12.255 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C18.205 1.19 15.495 0 12.255 0c-4.69 0-8.74 2.7-10.71 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
      />
    </svg>
  );
}

/** Slow-moving lightweight SVG unit motifs over the black & yellow brand panel */
function AnimatedBrandMotifs() {
  return (
    <svg
      viewBox="0 0 520 560"
      fill="none"
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 w-full h-full opacity-35"
      preserveAspectRatio="xMidYMid slice"
    >
      {/* Console faders & level bars (top-right) */}
      <g transform="translate(320, 44)">
        <rect x="0" y="10" width="4" height="84" rx="2" fill="rgba(255,255,255,0.22)" />
        <rect
          x="-8"
          y="36"
          width="20"
          height="12"
          rx="4"
          fill="#FFC20E"
          className="unit-fader-a"
        />
        <rect x="34" y="10" width="4" height="84" rx="2" fill="rgba(255,255,255,0.22)" />
        <rect
          x="26"
          y="54"
          width="20"
          height="12"
          rx="4"
          fill="#FFC20E"
          className="unit-fader-b"
        />
        {[72, 90, 108, 126].map((x, idx) => (
          <rect
            key={x}
            x={x}
            y={94 - (38 + idx * 10)}
            width="10"
            height={38 + idx * 10}
            rx="4"
            fill="#FFC20E"
            fillOpacity="0.65"
            className={`unit-eq-bar unit-eq-${idx + 1}`}
          />
        ))}
      </g>

      {/* Maintenance circuit traces (middle) */}
      <g transform="translate(24, 230)">
        <path
          d="M0 32H96L120 56H226L252 32H360"
          stroke="rgba(255,255,255,0.16)"
          strokeWidth="2"
        />
        <path
          d="M0 32H96L120 56H226L252 32H360"
          stroke="#FFC20E"
          strokeWidth="2.4"
          className="unit-circuit-pulse"
        />
        <circle cx="96" cy="32" r="4" fill="#FFC20E" />
        <circle cx="226" cy="56" r="4" fill="#FFC20E" />
      </g>

      {/* Audio Editing waveform (bottom-left) */}
      <g transform="translate(36, 405)">
        {[18, 36, 52, 26, 62, 40, 22, 48, 34, 56, 28].map((h, i) => (
          <rect
            key={i}
            x={i * 15}
            y={42 - h / 2}
            width="6"
            height={h}
            rx="3"
            fill={i % 3 === 0 ? '#FFC20E' : 'rgba(255,255,255,0.28)'}
            className={`unit-wave-bar ${i % 2 === 0 ? 'unit-wave-a' : 'unit-wave-b'}`}
          />
        ))}
      </g>

      {/* Quality Control scan ring (bottom-right) */}
      <g transform="translate(390, 420)">
        <circle cx="48" cy="48" r="42" stroke="rgba(255,255,255,0.18)" strokeWidth="2" />
        <circle
          cx="48"
          cy="48"
          r="28"
          stroke="#FFC20E"
          strokeWidth="2.2"
          strokeDasharray="6 4"
          className="unit-radar-ring"
        />
        <path
          d="M36 48.5L44 56.5L60 40.5"
          stroke="#FFC20E"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="unit-qc-check"
        />
      </g>
    </svg>
  );
}

export function SignInScreen({ onBackToLanding }: SignInScreenProps) {
  const { signInWithGoogle, authError } = useAuth();
  const [signingIn, setSigningIn] = useState(false);

  const handleGoogleSignIn = async () => {
    if (signingIn) return;
    setSigningIn(true);
    try {
      await signInWithGoogle();
    } finally {
      setSigningIn(false);
    }
  };

  return (
    <div
      className="min-h-screen bg-[#0A0A0A] lg:bg-[#FAFAF7] text-[#0A0A0A] flex flex-col lg:grid lg:grid-cols-12 overflow-x-clip"
      data-testid="signin-screen"
    >
      {/* LEFT ANIMATED BRAND PANEL (Full panel on desktop, compact hero header on mobile) */}
      <section className="relative lg:col-span-6 bg-[#0A0A0A] text-white px-6 py-8 sm:px-10 lg:px-16 xl:px-20 lg:py-16 flex flex-col justify-between overflow-hidden">
        {/* Black & Yellow Ambient Gradient */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -left-16 w-[420px] h-[420px] rounded-full bg-[#FFC20E]/20 blur-[120px]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 right-0 w-[380px] h-[380px] rounded-full bg-[#FFC20E]/14 blur-[120px]"
        />

        <AnimatedBrandMotifs />

        {/* Top Bar */}
        <div className="relative z-10 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <BrandMark size="md" inverted />
            <div>
              <p className="text-base font-extrabold tracking-tight text-white leading-tight">
                Synergy Hub
              </p>
              <p className="text-xs font-medium text-white/60">
                Disciples Christian Network
              </p>
            </div>
          </div>

          {onBackToLanding && (
            <button
              type="button"
              onClick={onBackToLanding}
              className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 rounded-full bg-white/[0.07] hover:bg-white/14 border border-white/10 text-xs font-bold text-white/85 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              Home
            </button>
          )}
        </div>

        {/* Center Brand Message */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.36, ease: [0.22, 1, 0.36, 1] }}
          className="relative z-10 my-8 lg:my-0 max-w-lg space-y-5"
        >
          <p className="text-xs font-extrabold uppercase tracking-[0.16em] text-[#FFC20E]">
            Technical Team Ministry
          </p>
          <h1 className="text-[28px] sm:text-[38px] lg:text-[42px] font-extrabold tracking-tight text-white leading-[1.08]">
            Serve with clarity. Every service, every role.
          </h1>
          <p className="text-sm sm:text-base text-white/75 leading-relaxed">
            Your service countdowns, packing lists, SOP guides, Sync helper, and offline
            Member ID card — all waiting inside.
          </p>

          {/* Four Unit Custom Marks */}
          <div className="hidden sm:grid grid-cols-2 gap-2.5 pt-2">
            {[
              { name: 'Console', Icon: ConsoleUnitIcon },
              { name: 'Maintenance & Electrical', Icon: MaintenanceUnitIcon },
              { name: 'Audio Editing', Icon: AudioEditingUnitIcon },
              { name: 'Quality Control', Icon: QualityControlUnitIcon },
            ].map(({ name, Icon }) => (
              <div
                key={name}
                className="flex items-center gap-2.5 rounded-xl bg-white/[0.06] border border-white/10 px-3 py-2.5 backdrop-blur-sm"
              >
                <span className="w-7 h-7 rounded-full bg-[#FFC20E] text-[#0A0A0A] flex items-center justify-center shrink-0">
                  <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                </span>
                <span className="text-xs font-bold text-white/90 truncate">{name}</span>
              </div>
            ))}
          </div>
        </motion.div>

        {/* Bottom Quiet Footer */}
        <p className="relative z-10 hidden lg:block text-xs text-white/50">
          Disciples Christian Network · Technical Team · Africa/Lagos (WAT)
        </p>
      </section>

      {/* RIGHT SIGN-IN FORM PANEL (Warm Off-White Canvas) */}
      <main className="relative z-10 flex-1 lg:col-span-6 bg-[#FAFAF7] rounded-t-[28px] lg:rounded-none px-5 py-8 sm:px-10 lg:px-16 xl:px-20 flex items-center justify-center">
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.34, delay: 0.06, ease: [0.22, 1, 0.36, 1] }}
          className="w-full max-w-md"
        >
          <Card padding="lg" className="space-y-6">
            <div className="space-y-2">
              <p className="text-xs font-extrabold uppercase tracking-[0.14em] text-[#5C5C5C]">
                Member &amp; Leadership Sign In
              </p>
              <h2 className="text-[28px] font-extrabold tracking-tight text-[#0A0A0A] leading-tight">
                Welcome to Synergy Hub
              </h2>
              <p className="text-sm text-[#5C5C5C] leading-relaxed">
                Continue with your Google account to open your Technical Team workspace.
              </p>
            </div>

            <AnimatePresence initial={false}>
              {authError && (
                <motion.div
                  initial={{ opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  role="alert"
                  data-testid="signin-error"
                  className="p-4 rounded-2xl bg-[#FEE2E2] flex items-start gap-3 text-sm text-[#991B1B]"
                >
                  <AlertCircle
                    className="w-4 h-4 shrink-0 mt-0.5 text-[#DC2626]"
                    aria-hidden="true"
                  />
                  <span className="font-semibold leading-snug">{authError}</span>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Large Continue with Google Button — Morphs smoothly into Circular Progress Ring */}
            <div className="flex flex-col items-center space-y-3.5">
              <motion.button
                type="button"
                layout
                data-testid="google-signin-btn"
                data-loading={signingIn ? 'true' : 'false'}
                disabled={signingIn}
                onClick={handleGoogleSignIn}
                whileHover={signingIn ? undefined : { y: -1 }}
                whileTap={signingIn ? undefined : { scale: 0.975 }}
                transition={{
                  layout: { duration: 0.28, ease: [0.22, 1, 0.36, 1] },
                }}
                aria-label={signingIn ? 'Signing you in with Google' : 'Continue with Google'}
                className={`relative flex items-center justify-center font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0A0A0A] focus-visible:ring-offset-2 transition-colors ${
                  signingIn
                    ? 'w-14 h-14 rounded-full bg-[#0A0A0A] text-[#FFC20E] shadow-[0_10px_28px_rgba(10,10,10,0.22)]'
                    : 'w-full min-h-[56px] px-6 rounded-full bg-white text-[#0A0A0A] border-2 border-[#0A0A0A]/12 hover:border-[#0A0A0A]/30 hover:bg-[#FAFAF7] shadow-[0_4px_16px_rgba(10,10,10,0.06)]'
                }`}
              >
                <AnimatePresence mode="wait" initial={false}>
                  {signingIn ? (
                    <motion.span
                      key="ring"
                      initial={{ opacity: 0, scale: 0.7 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.7 }}
                      transition={{ duration: 0.18 }}
                      className="inline-flex items-center justify-center"
                    >
                      <svg
                        className="w-7 h-7 animate-spin"
                        viewBox="0 0 32 32"
                        fill="none"
                        aria-hidden="true"
                      >
                        <circle
                          cx="16"
                          cy="16"
                          r="12"
                          stroke="rgba(255,194,14,0.24)"
                          strokeWidth="3.2"
                        />
                        <path
                          d="M16 4A12 12 0 0 1 28 16"
                          stroke="#FFC20E"
                          strokeWidth="3.2"
                          strokeLinecap="round"
                        />
                      </svg>
                    </motion.span>
                  ) : (
                    <motion.span
                      key="label"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.15 }}
                      className="inline-flex items-center justify-center gap-3 text-base font-extrabold"
                    >
                      <OfficialGoogleLogo />
                      <span>Continue with Google</span>
                    </motion.span>
                  )}
                </AnimatePresence>
              </motion.button>

              <p className="text-xs font-medium text-[#5C5C5C] text-center">
                New here? Signing in creates your account automatically.
              </p>
            </div>

            <div className="pt-5 border-t border-[#0A0A0A]/[0.07] flex items-start gap-3">
              <span className="w-8 h-8 rounded-full bg-[#FFF4CC] text-[#0A0A0A] flex items-center justify-center shrink-0">
                <ShieldCheck className="w-4 h-4" aria-hidden="true" />
              </span>
              <div className="text-xs text-[#5C5C5C] leading-relaxed">
                <p className="font-bold text-[#0A0A0A] mb-0.5">
                  Guided welcome for every member
                </p>
                <p>
                  First-time members walk through our vision, four units, and team standards
                  before receiving their downloadable Member ID card.
                </p>
              </div>
            </div>
          </Card>
        </motion.div>
      </main>
    </div>
  );
}
