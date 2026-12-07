import React from 'react';
import { getUnitTheme } from '../../domain/unitThemes';
import type { AssignableUnitId } from '../../types/synergy';

interface UnitArtProps {
  unitId: AssignableUnitId | string | null | undefined;
  className?: string;
}

/**
 * Lightweight inline-SVG animated hero backdrop motif for dark hero cards & ID cards.
 * Uses GPU-composited transform / opacity / stroke-dashoffset animations only.
 */
export function UnitHeroMotif({
  unitId,
  variant = 'dark',
  className = '',
}: UnitArtProps & { variant?: 'dark' | 'light' }) {
  const theme = getUnitTheme(unitId);
  if (!theme) return null;

  const mutedStroke = variant === 'dark' ? 'rgba(255,255,255,0.22)' : 'rgba(10,10,10,0.14)';
  const softFill = variant === 'dark' ? 'rgba(255,255,255,0.12)' : 'rgba(10,10,10,0.08)';

  if (theme.id === 'console') {
    return (
      <svg
        viewBox="0 0 180 120"
        fill="none"
        aria-hidden="true"
        data-unit-motif="console"
        className={`pointer-events-none select-none ${className}`}
      >
        {/* Mixing-desk fader tracks & gently gliding knobs */}
        <line x1="26" y1="18" x2="26" y2="102" stroke={mutedStroke} strokeWidth="2.5" strokeLinecap="round" />
        <line x1="56" y1="18" x2="56" y2="102" stroke={mutedStroke} strokeWidth="2.5" strokeLinecap="round" />
        <line x1="86" y1="18" x2="86" y2="102" stroke={mutedStroke} strokeWidth="2.5" strokeLinecap="round" />

        <g className="unit-fader-a">
          <rect x="17" y="42" width="18" height="10" rx="3.5" fill="#FFC20E" />
          <line x1="20" y1="47" x2="32" y2="47" stroke="#0A0A0A" strokeWidth="1.6" strokeLinecap="round" />
        </g>
        <g className="unit-fader-b">
          <rect x="47" y="64" width="18" height="10" rx="3.5" fill="#FFC20E" />
          <line x1="50" y1="69" x2="62" y2="69" stroke="#0A0A0A" strokeWidth="1.6" strokeLinecap="round" />
        </g>
        <g className="unit-fader-c">
          <rect x="77" y="34" width="18" height="10" rx="3.5" fill="#FFC20E" />
          <line x1="80" y1="39" x2="92" y2="39" stroke="#0A0A0A" strokeWidth="1.6" strokeLinecap="round" />
        </g>

        {/* Rhythmic EQ / VU meter level bars */}
        <rect x="114" y="34" width="8" height="68" rx="4" fill={softFill} />
        <rect x="128" y="34" width="8" height="68" rx="4" fill={softFill} />
        <rect x="142" y="34" width="8" height="68" rx="4" fill={softFill} />
        <rect x="156" y="34" width="8" height="68" rx="4" fill={softFill} />

        <rect x="114" y="46" width="8" height="56" rx="4" fill="#FFC20E" className="unit-eq-bar unit-eq-1" />
        <rect x="128" y="38" width="8" height="64" rx="4" fill="#FFC20E" className="unit-eq-bar unit-eq-2" />
        <rect x="142" y="54" width="8" height="48" rx="4" fill="#FFC20E" className="unit-eq-bar unit-eq-3" />
        <rect x="156" y="42" width="8" height="60" rx="4" fill="#FFC20E" className="unit-eq-bar unit-eq-4" />
      </svg>
    );
  }

  if (theme.id === 'maintenance-electrical') {
    return (
      <svg
        viewBox="0 0 180 120"
        fill="none"
        aria-hidden="true"
        data-unit-motif="maintenance-electrical"
        className={`pointer-events-none select-none ${className}`}
      >
        {/* Static circuit traces */}
        <path
          d="M10 34H54L68 48H116L132 32H170"
          stroke={mutedStroke}
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M20 84H66L82 68H126L142 84H172"
          stroke={mutedStroke}
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {/* Current pulses travelling along thin yellow circuit lines */}
        <path
          d="M10 34H54L68 48H116L132 32H170"
          stroke="#FFC20E"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="unit-circuit-pulse"
        />
        <path
          d="M20 84H66L82 68H126L142 84H172"
          stroke="#FFC20E"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="unit-circuit-pulse unit-circuit-pulse-delay"
        />
        {/* Circuit nodes */}
        <circle cx="54" cy="34" r="3.5" fill="#FFC20E" />
        <circle cx="116" cy="48" r="3.5" fill="#FFC20E" />
        <circle cx="82" cy="68" r="3.5" fill="#FFC20E" />
        {/* Lightning bolt emblem */}
        <path
          d="M148 44L137 62H146L142 78L157 57H148L153 44H148Z"
          fill="#FFC20E"
          opacity="0.92"
        />
      </svg>
    );
  }

  if (theme.id === 'audio-editing') {
    return (
      <svg
        viewBox="0 0 180 120"
        fill="none"
        aria-hidden="true"
        data-unit-motif="audio-editing"
        className={`pointer-events-none select-none ${className}`}
      >
        {/* Timeline track clips */}
        <rect x="14" y="76" width="54" height="22" rx="6" fill={softFill} stroke={mutedStroke} strokeWidth="1.5" />
        <rect x="74" y="76" width="44" height="22" rx="6" fill="rgba(255,194,14,0.22)" stroke="#FFC20E" strokeWidth="1.5" />
        <rect x="124" y="76" width="42" height="22" rx="6" fill={softFill} stroke={mutedStroke} strokeWidth="1.5" />

        {/* Breathing waveform bars */}
        {[24, 34, 44, 54, 64, 74, 84, 94, 104, 114, 124, 134, 144, 154].map((x, idx) => {
          const heights = [18, 30, 42, 24, 48, 34, 22, 44, 36, 26, 46, 30, 20, 32];
          const h = heights[idx % heights.length];
          const y = 42 - h / 2;
          return (
            <rect
              key={x}
              x={x}
              y={y}
              width="4.5"
              height={h}
              rx="2.25"
              fill={idx % 3 === 0 ? '#FFC20E' : mutedStroke}
              className={`unit-wave-bar ${idx % 2 === 0 ? 'unit-wave-a' : 'unit-wave-b'}`}
            />
          );
        })}

        {/* Moving playhead line */}
        <g className="unit-playhead-group">
          <line x1="20" y1="14" x2="20" y2="104" stroke="#FFC20E" strokeWidth="2" strokeLinecap="round" />
          <polygon points="15,12 25,12 20,20" fill="#FFC20E" />
        </g>
      </svg>
    );
  }

  // Quality Control: radar ring, magnifier reticle, scan line, self-drawing checkmark
  return (
    <svg
      viewBox="0 0 180 120"
      fill="none"
      aria-hidden="true"
      data-unit-motif="quality-control"
      className={`pointer-events-none select-none ${className}`}
    >
      {/* Radar concentric rings */}
      <circle cx="118" cy="58" r="42" stroke={mutedStroke} strokeWidth="1.5" strokeDasharray="4 4" />
      <circle cx="118" cy="58" r="28" stroke={mutedStroke} strokeWidth="1.5" />
      <circle cx="118" cy="58" r="28" stroke="#FFC20E" strokeWidth="2" className="unit-radar-ring" />
      {/* Magnifier handle */}
      <line x1="140" y1="80" x2="158" y2="98" stroke={mutedStroke} strokeWidth="4" strokeLinecap="round" />
      {/* Self-drawing check mark */}
      <path
        d="M107 58.5L114.5 66L130 50"
        stroke="#FFC20E"
        strokeWidth="3.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="unit-qc-check"
      />
      {/* Subtle vertical scan line */}
      <line
        x1="18"
        y1="26"
        x2="162"
        y2="26"
        stroke="#FFC20E"
        strokeOpacity="0.45"
        strokeWidth="1.5"
        className="unit-qc-scanline"
      />
    </svg>
  );
}

/**
 * Subtle animated overlay / accent bar inside Unit KPI cards.
 * Guaranteed not to interfere with card text readability.
 */
export function UnitKpiAccent({ unitId }: UnitArtProps) {
  const theme = getUnitTheme(unitId);
  if (!theme) return null;

  if (theme.id === 'quality-control') {
    return (
      <div
        aria-hidden="true"
        data-unit-kpi-accent="quality-control"
        className="pointer-events-none absolute inset-0 overflow-hidden rounded-2xl"
      >
        <div className="unit-card-scanline absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-[#FFC20E]/65 to-transparent" />
      </div>
    );
  }

  if (theme.id === 'maintenance-electrical') {
    return (
      <svg
        viewBox="0 0 120 20"
        fill="none"
        aria-hidden="true"
        data-unit-kpi-accent="maintenance-electrical"
        className="pointer-events-none absolute top-0 right-0 w-28 h-5 opacity-75"
      >
        <path
          d="M8 10H46L54 16H94L104 8H116"
          stroke="rgba(10,10,10,0.1)"
          strokeWidth="1.5"
        />
        <path
          d="M8 10H46L54 16H94L104 8H116"
          stroke="#FFC20E"
          strokeWidth="1.8"
          strokeLinecap="round"
          className="unit-circuit-pulse"
        />
      </svg>
    );
  }

  if (theme.id === 'console') {
    return (
      <svg
        viewBox="0 0 40 24"
        fill="none"
        aria-hidden="true"
        data-unit-kpi-accent="console"
        className="pointer-events-none absolute bottom-3 right-3 w-10 h-6 opacity-35"
      >
        <rect x="4" y="6" width="4" height="16" rx="2" fill="#0A0A0A" className="unit-eq-bar unit-eq-1" />
        <rect x="12" y="2" width="4" height="20" rx="2" fill="#FFC20E" className="unit-eq-bar unit-eq-2" />
        <rect x="20" y="9" width="4" height="13" rx="2" fill="#0A0A0A" className="unit-eq-bar unit-eq-3" />
        <rect x="28" y="4" width="4" height="18" rx="2" fill="#FFC20E" className="unit-eq-bar unit-eq-4" />
      </svg>
    );
  }

  // audio-editing subtle waveform corner accent
  return (
    <svg
      viewBox="0 0 56 20"
      fill="none"
      aria-hidden="true"
      data-unit-kpi-accent="audio-editing"
      className="pointer-events-none absolute bottom-3 right-3 w-14 h-5 opacity-40"
    >
      {[4, 11, 18, 25, 32, 39, 46].map((x, idx) => {
        const h = [8, 14, 10, 18, 12, 16, 8][idx];
        return (
          <rect
            key={x}
            x={x}
            y={(20 - h) / 2}
            width="3"
            height={h}
            rx="1.5"
            fill={idx === 3 ? '#FFC20E' : '#0A0A0A'}
            className={`unit-wave-bar ${idx % 2 === 0 ? 'unit-wave-a' : 'unit-wave-b'}`}
          />
        );
      })}
    </svg>
  );
}

/**
 * Fixed-aspect 80x80 inline-SVG illustration for unit-themed empty states & onboarding cards.
 */
export function UnitEmptyIllustration({ unitId, className = 'w-20 h-20 mx-auto' }: UnitArtProps) {
  const theme = getUnitTheme(unitId);
  if (!theme) return null;

  if (theme.id === 'console') {
    return (
      <svg viewBox="0 0 88 88" className={`aspect-square ${className}`} aria-hidden="true">
        <circle cx="44" cy="44" r="38" fill="#181816" />
        <line x1="30" y1="24" x2="30" y2="64" stroke="rgba(255,255,255,0.28)" strokeWidth="2.5" strokeLinecap="round" />
        <line x1="44" y1="24" x2="44" y2="64" stroke="rgba(255,255,255,0.28)" strokeWidth="2.5" strokeLinecap="round" />
        <line x1="58" y1="24" x2="58" y2="64" stroke="rgba(255,255,255,0.28)" strokeWidth="2.5" strokeLinecap="round" />
        <g className="unit-fader-a">
          <rect x="23" y="34" width="14" height="8" rx="3" fill="#FFC20E" />
        </g>
        <g className="unit-fader-b">
          <rect x="37" y="48" width="14" height="8" rx="3" fill="#FFFFFF" />
        </g>
        <g className="unit-fader-c">
          <rect x="51" y="30" width="14" height="8" rx="3" fill="#FFC20E" />
        </g>
      </svg>
    );
  }

  if (theme.id === 'maintenance-electrical') {
    return (
      <svg viewBox="0 0 88 88" className={`aspect-square ${className}`} aria-hidden="true">
        <circle cx="44" cy="44" r="38" fill="#0A0A0A" />
        <path
          d="M16 44H30L35 34"
          stroke="rgba(255,194,14,0.35)"
          strokeWidth="2"
          strokeLinecap="round"
        />
        <path
          d="M53 54L58 44H72"
          stroke="#FFC20E"
          strokeWidth="2.2"
          strokeLinecap="round"
          className="unit-circuit-pulse"
        />
        <path
          d="M47 22L32 47H43L40 66L57 40H46L47 22Z"
          fill="#FFC20E"
        />
      </svg>
    );
  }

  if (theme.id === 'audio-editing') {
    return (
      <svg viewBox="0 0 88 88" className={`aspect-square ${className}`} aria-hidden="true">
        <circle cx="44" cy="44" r="38" fill="#ECEBE4" />
        {[24, 32, 40, 48, 56, 64].map((x, idx) => {
          const heights = [16, 28, 38, 22, 34, 18];
          const h = heights[idx];
          return (
            <rect
              key={x}
              x={x - 2}
              y={44 - h / 2}
              width="4.5"
              height={h}
              rx="2.25"
              fill={idx === 2 || idx === 4 ? '#FFC20E' : '#0A0A0A'}
              className={`unit-wave-bar ${idx % 2 === 0 ? 'unit-wave-a' : 'unit-wave-b'}`}
            />
          );
        })}
        <rect x="20" y="62" width="48" height="4" rx="2" fill="#0A0A0A" opacity="0.14" />
      </svg>
    );
  }

  // quality-control
  return (
    <svg viewBox="0 0 88 88" className={`aspect-square ${className}`} aria-hidden="true">
      <circle cx="44" cy="44" r="38" fill="#FFFFFF" stroke="#0A0A0A" strokeOpacity="0.1" strokeWidth="2" />
      <circle cx="44" cy="44" r="24" fill="#FFF4CC" stroke="#FFC20E" strokeWidth="2" className="unit-radar-ring" />
      <path
        d="M34 44.5L41 51.5L55 37.5"
        fill="none"
        stroke="#0A0A0A"
        strokeWidth="3.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="unit-qc-check"
      />
    </svg>
  );
}

/**
 * Compact lightweight loading animation themed per unit (used in splash & route skeletons).
 */
export function UnitLoadingMotif({ unitId, className = 'w-12 h-7' }: UnitArtProps) {
  const theme = getUnitTheme(unitId);

  if (theme?.id === 'maintenance-electrical') {
    return (
      <svg viewBox="0 0 56 28" fill="none" className={className} aria-hidden="true">
        <path d="M4 14H20L25 7L31 21L36 14H52" stroke="rgba(10,10,10,0.14)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M4 14H20L25 7L31 21L36 14H52" stroke="#FFC20E" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="unit-circuit-pulse" />
      </svg>
    );
  }

  if (theme?.id === 'audio-editing') {
    return (
      <svg viewBox="0 0 56 28" fill="none" className={className} aria-hidden="true">
        {[10, 18, 26, 34, 42].map((x, idx) => (
          <rect
            key={x}
            x={x}
            y={idx % 2 === 0 ? 7 : 4}
            width="4"
            height={idx % 2 === 0 ? 14 : 20}
            rx="2"
            fill={idx === 2 ? '#FFC20E' : '#0A0A0A'}
            className={`unit-wave-bar ${idx % 2 === 0 ? 'unit-wave-a' : 'unit-wave-b'}`}
          />
        ))}
      </svg>
    );
  }

  if (theme?.id === 'quality-control') {
    return (
      <svg viewBox="0 0 40 28" fill="none" className={className} aria-hidden="true">
        <circle cx="20" cy="14" r="10" stroke="#0A0A0A" strokeOpacity="0.16" strokeWidth="2" />
        <circle cx="20" cy="14" r="10" stroke="#FFC20E" strokeWidth="2" className="unit-radar-ring" />
        <path d="M15.5 14.5L18.5 17.5L25 11" stroke="#0A0A0A" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="unit-qc-check" />
      </svg>
    );
  }

  // Console (and default neutral Synergy Hub pulse)
  return (
    <svg viewBox="0 0 48 28" fill="none" className={className} aria-hidden="true">
      <rect x="6" y="8" width="5" height="16" rx="2.5" fill="#0A0A0A" className="unit-eq-bar unit-eq-1" />
      <rect x="16" y="4" width="5" height="20" rx="2.5" fill="#FFC20E" className="unit-eq-bar unit-eq-2" />
      <rect x="26" y="10" width="5" height="14" rx="2.5" fill="#0A0A0A" className="unit-eq-bar unit-eq-3" />
      <rect x="36" y="6" width="5" height="18" rx="2.5" fill="#FFC20E" className="unit-eq-bar unit-eq-4" />
    </svg>
  );
}

/**
 * Subtle electric spark pop rendered briefly when a Maintenance & Electrical member checks off a task.
 */
export function UnitTaskSpark({ active }: { active: boolean }) {
  if (!active) return null;
  return (
    <span
      aria-hidden="true"
      className="pointer-events-none absolute -inset-2 flex items-center justify-center"
    >
      <svg viewBox="0 0 40 40" className="w-10 h-10 unit-spark-burst" fill="none">
        <path d="M20 3V9M20 31V37M3 20H9M31 20H37M8 8L12 12M28 28L32 32M32 8L28 12M12 28L8 32" stroke="#FFC20E" strokeWidth="2.6" strokeLinecap="round" />
      </svg>
    </span>
  );
}
