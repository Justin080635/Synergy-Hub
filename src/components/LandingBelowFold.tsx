import React, { useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Clock,
} from 'lucide-react';
import { BrandMark } from './BrandMark';
import { SyncIcon } from './SyncIcon';
import { Button, getUnitIcon } from './ui';
import { DEFAULT_MINISTRY_CONTENT } from '../domain/onboarding';
import { DEFAULT_UNITS } from '../domain/permissions';
import { getUnitTheme } from '../domain/unitThemes';
import type { UnitSlug } from '../types/synergy';

interface LandingBelowFoldProps {
  onGetStarted: () => void;
  onSignIn: () => void;
}

const REVEAL_EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

/** Animated inline SVG showcase for each of the four Technical Team units */
function UnitShowcaseGraphic({
  unitId,
  active,
}: {
  unitId: UnitSlug;
  active: boolean;
}) {
  if (unitId === 'console') {
    return (
      <svg
        viewBox="0 0 220 92"
        fill="none"
        className="w-full h-[84px]"
        aria-hidden="true"
      >
        {/* Mixer Faders */}
        {[28, 62, 96].map((x, idx) => (
          <g key={x}>
            <rect x={x} y="14" width="4" height="64" rx="2" fill="rgba(255,255,255,0.22)" />
            <rect
              x={x - 9}
              y={idx === 1 ? 26 : idx === 2 ? 42 : 34}
              width="22"
              height="12"
              rx="4"
              fill="#FFC20E"
              className={
                active
                  ? idx === 0
                    ? 'unit-fader-a'
                    : idx === 1
                      ? 'unit-fader-b'
                      : 'unit-fader-c'
                  : ''
              }
            />
          </g>
        ))}
        {/* Live Level Bars */}
        {[
          { x: 136, h: 36, cls: 'unit-eq-1' },
          { x: 152, h: 54, cls: 'unit-eq-2' },
          { x: 168, h: 44, cls: 'unit-eq-3' },
          { x: 184, h: 60, cls: 'unit-eq-4' },
        ].map((bar) => (
          <rect
            key={bar.x}
            x={bar.x}
            y={78 - bar.h}
            width="10"
            height={bar.h}
            rx="4"
            fill="#FFC20E"
            fillOpacity="0.88"
            className={active ? `unit-eq-bar ${bar.cls}` : ''}
          />
        ))}
      </svg>
    );
  }

  if (unitId === 'maintenance-electrical') {
    return (
      <svg
        viewBox="0 0 220 92"
        fill="none"
        className="w-full h-[84px]"
        aria-hidden="true"
      >
        <path
          d="M14 28H64L80 44H142L158 28H206"
          stroke="rgba(255,255,255,0.22)"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
        <path
          d="M14 66H76L94 48H154L172 66H206"
          stroke="rgba(255,255,255,0.18)"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
        <path
          d="M14 28H64L80 44H142L158 28H206"
          stroke="#FFC20E"
          strokeWidth="2.8"
          strokeLinecap="round"
          className={active ? 'unit-circuit-pulse' : ''}
        />
        <path
          d="M14 66H76L94 48H154L172 66H206"
          stroke="#FFC20E"
          strokeWidth="2.6"
          strokeLinecap="round"
          className={active ? 'unit-circuit-pulse unit-circuit-pulse-delay' : ''}
        />
        <circle cx="110" cy="46" r="18" fill="#FFC20E" />
        <path
          d="M113 35L103 47.5H109.5L107.5 57L117.5 44.5H111L113 35Z"
          fill="#0A0A0A"
        />
      </svg>
    );
  }

  if (unitId === 'audio-editing') {
    const bars = [18, 34, 52, 28, 60, 46, 22, 54, 38, 62, 32, 48, 26, 40];
    return (
      <svg
        viewBox="0 0 220 92"
        fill="none"
        className="w-full h-[84px]"
        aria-hidden="true"
      >
        <line
          x1="16"
          y1="46"
          x2="204"
          y2="46"
          stroke="rgba(10,10,10,0.12)"
          strokeWidth="1.5"
        />
        {bars.map((h, i) => (
          <rect
            key={i}
            x={22 + i * 13}
            y={46 - h / 2}
            width="6"
            height={h}
            rx="3"
            fill={i % 3 === 0 ? '#FFC20E' : '#0A0A0A'}
            fillOpacity={i % 3 === 0 ? '1' : '0.78'}
            className={
              active ? `unit-wave-bar ${i % 2 === 0 ? 'unit-wave-a' : 'unit-wave-b'}` : ''
            }
          />
        ))}
        <g className={active ? 'unit-playhead-group' : ''}>
          <line x1="36" y1="12" x2="36" y2="80" stroke="#FFC20E" strokeWidth="2.5" />
          <polygon points="30,10 42,10 36,18" fill="#0A0A0A" />
        </g>
      </svg>
    );
  }

  // quality-control
  return (
    <svg
      viewBox="0 0 220 92"
      fill="none"
      className="w-full h-[84px]"
      aria-hidden="true"
    >
      <circle
        cx="110"
        cy="46"
        r="34"
        stroke="rgba(10,10,10,0.14)"
        strokeWidth="2"
      />
      <circle
        cx="110"
        cy="46"
        r="24"
        stroke="#FFC20E"
        strokeWidth="2.4"
        strokeDasharray="6 4"
        className={active ? 'unit-radar-ring' : ''}
      />
      <path
        d="M99 46.5L106.5 54L122 38.5"
        stroke="#0A0A0A"
        strokeWidth="3.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={active ? 'unit-qc-check' : ''}
      />
      <line
        x1="44"
        y1="14"
        x2="176"
        y2="14"
        stroke="#FFC20E"
        strokeWidth="2"
        strokeOpacity="0.85"
        className={active ? 'unit-qc-scanline' : ''}
      />
    </svg>
  );
}

/** Lightweight black/yellow/white inline SVG visuals for "What you get" cards */
function FeatureVisual({
  kind,
}: {
  kind: 'duties' | 'setup' | 'sops' | 'sync' | 'idcard';
}) {
  if (kind === 'duties') {
    return (
      <svg viewBox="0 0 260 112" fill="none" className="w-full h-24" aria-hidden="true">
        <rect x="8" y="10" width="244" height="92" rx="14" fill="#0A0A0A" />
        <rect x="24" y="26" width="84" height="10" rx="5" fill="#FFC20E" />
        <rect x="24" y="46" width="150" height="8" rx="4" fill="rgba(255,255,255,0.75)" />
        <rect x="24" y="64" width="108" height="8" rx="4" fill="rgba(255,255,255,0.35)" />
        <rect x="184" y="24" width="52" height="22" rx="11" fill="rgba(255,194,14,0.2)" />
        <text
          x="210"
          y="39"
          textAnchor="middle"
          fill="#FFC20E"
          fontSize="10"
          fontWeight="700"
          fontFamily="Plus Jakarta Sans, sans-serif"
        >
          SUN
        </text>
        <circle cx="222" cy="74" r="12" fill="#FFC20E" />
        <path
          d="M217.5 74.2L220.6 77.3L226.8 71.1"
          stroke="#0A0A0A"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  if (kind === 'setup') {
    return (
      <svg viewBox="0 0 260 112" fill="none" className="w-full h-24" aria-hidden="true">
        <rect x="8" y="10" width="244" height="92" rx="14" fill="#FAFAF7" stroke="rgba(10,10,10,0.08)" />
        <line x1="36" y1="58" x2="224" y2="58" stroke="rgba(10,10,10,0.14)" strokeWidth="3" strokeLinecap="round" />
        <line x1="36" y1="58" x2="148" y2="58" stroke="#FFC20E" strokeWidth="3.5" strokeLinecap="round" />
        {[
          { x: 42, label: 'Pack', time: '6:30', active: true },
          { x: 130, label: 'Setup', time: '7:00', active: true },
          { x: 218, label: 'Live', time: '8:30', active: false },
        ].map((pt) => (
          <g key={pt.label}>
            <circle
              cx={pt.x}
              cy="58"
              r="9"
              fill={pt.active ? '#0A0A0A' : '#FFFFFF'}
              stroke={pt.active ? '#FFC20E' : 'rgba(10,10,10,0.25)'}
              strokeWidth="3"
            />
            <text
              x={pt.x}
              y="38"
              textAnchor="middle"
              fill="#0A0A0A"
              fontSize="10"
              fontWeight="800"
              fontFamily="Plus Jakarta Sans, sans-serif"
            >
              {pt.label}
            </text>
            <text
              x={pt.x}
              y="84"
              textAnchor="middle"
              fill="#5C5C5C"
              fontSize="10"
              fontWeight="700"
              fontFamily="JetBrains Mono, monospace"
            >
              {pt.time}
            </text>
          </g>
        ))}
      </svg>
    );
  }

  if (kind === 'sops') {
    return (
      <svg viewBox="0 0 220 96" fill="none" className="w-full h-20" aria-hidden="true">
        {[14, 42, 70].map((y, idx) => (
          <g key={y}>
            <rect
              x="8"
              y={y}
              width="204"
              height="20"
              rx="8"
              fill={idx < 2 ? '#FFF4CC' : '#F2F2EC'}
            />
            <circle cx="22" cy={y + 10} r="5.5" fill={idx < 2 ? '#0A0A0A' : 'rgba(10,10,10,0.18)'} />
            {idx < 2 && (
              <path
                d={`M19.8 ${y + 10.2}L21.4 ${y + 11.8}L24.5 ${y + 8.6}`}
                stroke="#FFC20E"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}
            <rect
              x="36"
              y={y + 7}
              width={idx === 0 ? 118 : idx === 1 ? 142 : 96}
              height="6"
              rx="3"
              fill={idx < 2 ? '#0A0A0A' : 'rgba(10,10,10,0.35)'}
            />
          </g>
        ))}
      </svg>
    );
  }

  if (kind === 'sync') {
    return (
      <div className="flex items-center gap-3.5 rounded-2xl bg-[#0A0A0A] px-4 py-3.5 text-white">
        <SyncIcon unitId="console" size="md" idlePulse />
        <div className="min-w-0 flex-1 space-y-1.5">
          <p className="text-[11px] font-bold text-[#FFC20E]">Sync · SOP-guided reply</p>
          <div className="space-y-1">
            <div className="h-2 w-4/5 rounded-full bg-white/80" />
            <div className="h-2 w-3/5 rounded-full bg-white/35" />
          </div>
        </div>
      </div>
    );
  }

  // idcard
  return (
    <svg viewBox="0 0 220 96" fill="none" className="w-full h-20" aria-hidden="true">
      <rect x="26" y="6" width="168" height="84" rx="14" fill="#0A0A0A" />
      <circle cx="58" cy="40" r="14" fill="#FFC20E" />
      <rect x="82" y="28" width="66" height="8" rx="4" fill="#FFFFFF" />
      <rect x="82" y="42" width="48" height="6" rx="3" fill="#FFC20E" />
      <rect x="44" y="66" width="62" height="7" rx="3.5" fill="rgba(255,255,255,0.45)" />
      <rect x="150" y="44" width="32" height="32" rx="6" fill="#FFFFFF" />
      <rect x="155" y="49" width="8" height="8" rx="1.5" fill="#0A0A0A" />
      <rect x="169" y="49" width="8" height="8" rx="1.5" fill="#0A0A0A" />
      <rect x="155" y="63" width="8" height="8" rx="1.5" fill="#0A0A0A" />
      <rect x="168" y="63" width="9" height="4" rx="1" fill="#0A0A0A" />
    </svg>
  );
}

export function LandingBelowFold({ onGetStarted, onSignIn }: LandingBelowFoldProps) {
  const carouselRef = useRef<HTMLDivElement>(null);
  const [hoveredUnit, setHoveredUnit] = useState<UnitSlug | null>(null);
  const [inViewUnits, setInViewUnits] = useState<Record<string, boolean>>({});

  const scrollUnits = (direction: -1 | 1) => {
    const el = carouselRef.current;
    if (!el) return;
    el.scrollBy({ left: direction * 310, behavior: 'smooth' });
  };

  return (
    <div className="bg-[#FAFAF7] text-[#0A0A0A]">
      {/* SECTION 1: FOUR UNIT CARDS CAROUSEL */}
      <section id="units" className="py-16 sm:py-24 lg:py-28 px-4 sm:px-6 lg:px-10 xl:px-12">
        <div className="max-w-[1280px] mx-auto space-y-10">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <motion.div
              initial={{ opacity: 0, y: 14 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.35 }}
              transition={{ duration: 0.45, ease: REVEAL_EASE }}
              className="space-y-2 max-w-xl"
            >
              <p className="text-xs font-extrabold uppercase tracking-[0.14em] text-[#5C5C5C]">
                Four ministry units
              </p>
              <h2 className="text-[28px] sm:text-[36px] lg:text-[40px] font-extrabold tracking-tight text-[#0A0A0A] leading-[1.12]">
                Every unit, tailored to how you serve.
              </h2>
            </motion.div>

            <div className="flex lg:hidden items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => scrollUnits(-1)}
                aria-label="Scroll units left"
                className="w-10 h-10 rounded-full border border-[#0A0A0A]/15 bg-white text-[#0A0A0A] flex items-center justify-center hover:bg-[#0A0A0A] hover:text-white transition-colors"
              >
                <ChevronLeft className="w-4 h-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => scrollUnits(1)}
                aria-label="Scroll units right"
                className="w-10 h-10 rounded-full border border-[#0A0A0A]/15 bg-white text-[#0A0A0A] flex items-center justify-center hover:bg-[#0A0A0A] hover:text-white transition-colors"
              >
                <ChevronRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Responsive snap carousel on mobile, 2x2 grid on laptop, balanced 4-column grid on desktop */}
          <div
            ref={carouselRef}
            className="carousel-track flex lg:grid lg:grid-cols-2 xl:grid-cols-4 gap-5 overflow-x-auto lg:overflow-visible pb-2 -mx-4 px-4 sm:mx-0 sm:px-0"
            data-testid="landing-units-carousel"
          >
            {DEFAULT_UNITS.map((unit, idx) => {
              const theme = getUnitTheme(unit.id);
              const UnitIcon = getUnitIcon(unit.id);
              const isDark =
                unit.id === 'console' || unit.id === 'maintenance-electrical';
              const isActive =
                hoveredUnit === unit.id || Boolean(inViewUnits[unit.id]);

              return (
                <motion.article
                  key={unit.id}
                  initial={{ opacity: 0, y: 18 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  onViewportEnter={() =>
                    setInViewUnits((prev) => ({ ...prev, [unit.id]: true }))
                  }
                  viewport={{ once: true, amount: 0.35 }}
                  transition={{ duration: 0.42, delay: idx * 0.06, ease: REVEAL_EASE }}
                  onMouseEnter={() => setHoveredUnit(unit.id)}
                  onMouseLeave={() => setHoveredUnit(null)}
                  className={`snap-start shrink-0 w-[285px] sm:w-[300px] lg:w-auto rounded-[20px] p-5 lg:p-6 flex flex-col justify-between gap-5 transition-transform duration-300 hover:-translate-y-1 ${
                    isDark
                      ? 'bg-[#0A0A0A] text-white border border-white/10 shadow-[0_14px_34px_rgba(10,10,10,0.18)]'
                      : 'bg-white text-[#0A0A0A] border border-[#0A0A0A]/[0.08] shadow-[0_10px_28px_rgba(10,10,10,0.06)]'
                  }`}
                >
                  <div className="space-y-4">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${
                          isDark
                            ? 'bg-[#FFC20E] text-[#0A0A0A]'
                            : 'bg-[#0A0A0A] text-[#FFC20E]'
                        }`}
                        aria-hidden="true"
                      >
                        <UnitIcon className="w-5 h-5" />
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 text-xs font-mono font-bold tabular-nums ${
                          isDark ? 'text-[#FFC20E]' : 'text-[#5C5C5C]'
                        }`}
                      >
                        <Clock className="w-3.5 h-3.5" aria-hidden="true" />-
                        {unit.standardSetupMinutesBefore} min
                      </span>
                    </div>

                    <div
                      className={`rounded-2xl p-3 ${
                        isDark ? 'bg-white/[0.04]' : 'bg-[#FAFAF7]'
                      }`}
                    >
                      <UnitShowcaseGraphic unitId={unit.id} active={isActive} />
                    </div>

                    <div className="space-y-1.5">
                      <h3 className="text-lg font-extrabold tracking-tight leading-snug">
                        {unit.name}
                      </h3>
                      <p
                        className={`text-sm leading-relaxed ${
                          isDark ? 'text-white/75' : 'text-[#5C5C5C]'
                        }`}
                      >
                        {DEFAULT_MINISTRY_CONTENT.unitCopy[unit.id].summary}
                      </p>
                    </div>
                  </div>

                  {theme && (
                    <p
                      className={`text-xs font-bold pt-3 border-t ${
                        isDark
                          ? 'border-white/10 text-[#FFC20E]'
                          : 'border-[#0A0A0A]/[0.06] text-[#0A0A0A]'
                      }`}
                    >
                      {theme.heroLine}
                    </p>
                  )}
                </motion.article>
              );
            })}
          </div>
        </div>
      </section>

      {/* SECTION 2: WHAT YOU GET (5 CARDS BENTO) */}
      <section id="features" className="py-16 sm:py-24 lg:py-28 px-4 sm:px-6 lg:px-10 xl:px-12 bg-white">
        <div className="max-w-[1280px] mx-auto space-y-10 lg:space-y-12">
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.35 }}
            transition={{ duration: 0.45, ease: REVEAL_EASE }}
            className="space-y-2 max-w-2xl"
          >
            <p className="text-xs font-extrabold uppercase tracking-[0.14em] text-[#5C5C5C]">
              What you get
            </p>
            <h2 className="text-[28px] sm:text-[36px] lg:text-[40px] font-extrabold tracking-tight text-[#0A0A0A] leading-[1.12]">
              Everything a technical volunteer needs before doors open.
            </h2>
          </motion.div>

          <div className="grid grid-cols-1 md:grid-cols-6 gap-5 lg:gap-6">
            {/* Card 1: Know your duties (span 3) */}
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.25 }}
              transition={{ duration: 0.42, ease: REVEAL_EASE }}
              className="md:col-span-3 rounded-[20px] bg-[#FAFAF7] border border-[#0A0A0A]/[0.07] p-6 flex flex-col justify-between gap-5"
            >
              <FeatureVisual kind="duties" />
              <div className="space-y-1.5">
                <h3 className="text-xl font-extrabold tracking-tight text-[#0A0A0A]">
                  Know your duties
                </h3>
                <p className="text-sm text-[#5C5C5C] leading-relaxed">
                  See your assigned role, packing list, pickup venue, and teammates for every upcoming service in seconds.
                </p>
              </div>
            </motion.div>

            {/* Card 2: Never miss setup (span 3) */}
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.25 }}
              transition={{ duration: 0.42, delay: 0.06, ease: REVEAL_EASE }}
              className="md:col-span-3 rounded-[20px] bg-[#FAFAF7] border border-[#0A0A0A]/[0.07] p-6 flex flex-col justify-between gap-5"
            >
              <FeatureVisual kind="setup" />
              <div className="space-y-1.5">
                <h3 className="text-xl font-extrabold tracking-tight text-[#0A0A0A]">
                  Never miss setup
                </h3>
                <p className="text-sm text-[#5C5C5C] leading-relaxed">
                  Live Africa/Lagos countdowns and setup reminders keep packing, soundcheck, and quality sign-off calm and on time.
                </p>
              </div>
            </motion.div>

            {/* Card 3: SOPs at your fingertips (span 2) */}
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.25 }}
              transition={{ duration: 0.42, delay: 0.1, ease: REVEAL_EASE }}
              className="md:col-span-2 rounded-[20px] bg-[#FAFAF7] border border-[#0A0A0A]/[0.07] p-6 flex flex-col justify-between gap-5"
            >
              <FeatureVisual kind="sops" />
              <div className="space-y-1.5">
                <h3 className="text-lg font-extrabold tracking-tight text-[#0A0A0A]">
                  SOPs at your fingertips
                </h3>
                <p className="text-sm text-[#5C5C5C] leading-relaxed">
                  Follow clear unit checklists and safety standards from your phone, even during rehearsal.
                </p>
              </div>
            </motion.div>

            {/* Card 4: Ask Sync (span 2) */}
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.25 }}
              transition={{ duration: 0.42, delay: 0.14, ease: REVEAL_EASE }}
              className="md:col-span-2 rounded-[20px] bg-[#FAFAF7] border border-[#0A0A0A]/[0.07] p-6 flex flex-col justify-between gap-5"
            >
              <FeatureVisual kind="sync" />
              <div className="space-y-1.5">
                <h3 className="text-lg font-extrabold tracking-tight text-[#0A0A0A]">
                  Ask Sync
                </h3>
                <p className="text-sm text-[#5C5C5C] leading-relaxed">
                  Get instant, step-by-step answers grounded in your unit&apos;s real rosters, schedules, and SOPs.
                </p>
              </div>
            </motion.div>

            {/* Card 5: Your member ID (span 2) */}
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.25 }}
              transition={{ duration: 0.42, delay: 0.18, ease: REVEAL_EASE }}
              className="md:col-span-2 rounded-[20px] bg-[#FAFAF7] border border-[#0A0A0A]/[0.07] p-6 flex flex-col justify-between gap-5"
            >
              <FeatureVisual kind="idcard" />
              <div className="space-y-1.5">
                <h3 className="text-lg font-extrabold tracking-tight text-[#0A0A0A]">
                  Your member ID
                </h3>
                <p className="text-sm text-[#5C5C5C] leading-relaxed">
                  Download your scannable portrait Technical Team ID card as a PNG or PDF for offline check-in.
                </p>
              </div>
            </motion.div>
          </div>
        </div>
      </section>

      {/* SECTION 3: HOW IT WORKS (3 STEPS) */}
      <section id="how-it-works" className="py-16 sm:py-24 lg:py-28 px-4 sm:px-6 lg:px-10 xl:px-12 bg-[#FAFAF7]">
        <div className="max-w-[1280px] mx-auto space-y-10 lg:space-y-12">
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.35 }}
            transition={{ duration: 0.45, ease: REVEAL_EASE }}
            className="space-y-2 max-w-xl"
          >
            <p className="text-xs font-extrabold uppercase tracking-[0.14em] text-[#5C5C5C]">
              How it works
            </p>
            <h2 className="text-[28px] sm:text-[36px] lg:text-[40px] font-extrabold tracking-tight text-[#0A0A0A] leading-[1.12]">
              From sign-in to service ready in minutes.
            </h2>
          </motion.div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5 lg:gap-6">
            {[
              {
                num: '01',
                title: 'Sign in',
                body: 'Continue with your Google account. New members are welcomed and set up automatically — no extra forms or passwords.',
              },
              {
                num: '02',
                title: 'Meet the team',
                body: 'Read our ministry vision, explore all four technical units, pick where you are serving, and agree to our team standards.',
              },
              {
                num: '03',
                title: 'Start serving',
                body: 'Save your Member ID card, follow live setup countdowns, and lean on Sync and your unit lead every week.',
              },
            ].map((item, idx) => (
              <motion.div
                key={item.num}
                initial={{ opacity: 0, y: 16 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.3 }}
                transition={{ duration: 0.42, delay: idx * 0.08, ease: REVEAL_EASE }}
                className="rounded-[20px] bg-white border border-[#0A0A0A]/[0.07] p-6 space-y-4 shadow-[0_6px_20px_rgba(10,10,10,0.04)]"
              >
                <span className="inline-flex items-center justify-center w-11 h-11 rounded-2xl bg-[#0A0A0A] text-[#FFC20E] font-mono text-sm font-extrabold">
                  {item.num}
                </span>
                <div className="space-y-1.5">
                  <h3 className="text-xl font-extrabold tracking-tight text-[#0A0A0A]">
                    {item.title}
                  </h3>
                  <p className="text-sm text-[#5C5C5C] leading-relaxed">{item.body}</p>
                </div>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* SECTION 4: VISION & MISSION BAND + FINAL CTA */}
      <section className="py-16 sm:py-24 lg:py-28 px-4 sm:px-6 lg:px-10 xl:px-12 bg-[#0A0A0A] text-white relative overflow-hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 right-[10%] w-[420px] h-[420px] rounded-full bg-[#FFC20E]/12 blur-[120px]"
        />
        <div className="relative z-10 max-w-[1280px] mx-auto space-y-14 lg:space-y-16">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 lg:gap-8">
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.3 }}
              transition={{ duration: 0.42, ease: REVEAL_EASE }}
              className="rounded-[22px] bg-white/[0.04] border border-white/10 p-7 space-y-3"
            >
              <div className="w-10 h-1 rounded-full bg-[#FFC20E]" aria-hidden="true" />
              <p className="text-xs font-extrabold uppercase tracking-[0.14em] text-[#FFC20E]">
                {DEFAULT_MINISTRY_CONTENT.visionTitle}
              </p>
              <p className="text-lg font-bold text-white leading-relaxed">
                {DEFAULT_MINISTRY_CONTENT.visionBody}
              </p>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 16 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.3 }}
              transition={{ duration: 0.42, delay: 0.08, ease: REVEAL_EASE }}
              className="rounded-[22px] bg-white/[0.04] border border-white/10 p-7 space-y-3"
            >
              <div className="w-10 h-1 rounded-full bg-[#FFC20E]" aria-hidden="true" />
              <p className="text-xs font-extrabold uppercase tracking-[0.14em] text-[#FFC20E]">
                {DEFAULT_MINISTRY_CONTENT.missionTitle}
              </p>
              <p className="text-lg font-bold text-white leading-relaxed">
                {DEFAULT_MINISTRY_CONTENT.missionBody}
              </p>
            </motion.div>
          </div>

          {/* Final CTA Band */}
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.35 }}
            transition={{ duration: 0.45, ease: REVEAL_EASE }}
            className="rounded-[24px] bg-[#FFC20E] text-[#0A0A0A] px-6 py-10 sm:px-12 sm:py-12 flex flex-col lg:flex-row lg:items-center justify-between gap-6"
          >
            <div className="space-y-2 max-w-xl">
              <h2 className="text-[28px] sm:text-[34px] font-extrabold tracking-tight leading-[1.1]">
                Ready to serve with clarity?
              </h2>
              <p className="text-sm sm:text-base font-semibold text-[#0A0A0A]/80 leading-relaxed">
                Join the Disciples Christian Network Technical Team workspace and get your duties, countdowns, and Member ID card in one place.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <Button
                type="button"
                variant="secondary"
                size="lg"
                onClick={onGetStarted}
                rightIcon={<ArrowRight className="w-4 h-4" aria-hidden="true" />}
              >
                Get started
              </Button>
              <Button
                type="button"
                variant="tertiary"
                size="lg"
                onClick={onSignIn}
                className="!text-[#0A0A0A] hover:!bg-[#0A0A0A]/10"
              >
                Sign in
              </Button>
            </div>
          </motion.div>

          {/* Quiet Footer */}
          <footer className="pt-8 border-t border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs text-white/55">
            <div className="flex items-center gap-2.5">
              <BrandMark size="sm" inverted />
              <div>
                <p className="text-sm font-extrabold text-white leading-tight">
                  Synergy Hub
                </p>
                <p className="text-xs text-white/55">
                  Disciples Christian Network · Technical Team Ministry · Africa/Lagos (WAT)
                </p>
              </div>
            </div>

            <div className="flex items-center gap-5">
              <button
                type="button"
                onClick={onSignIn}
                className="font-semibold text-white/75 hover:text-[#FFC20E] transition-colors"
              >
                Sign in
              </button>
              <button
                type="button"
                onClick={onGetStarted}
                className="font-semibold text-white/75 hover:text-[#FFC20E] transition-colors"
              >
                Get started
              </button>
            </div>
          </footer>
        </div>
      </section>
    </div>
  );
}
