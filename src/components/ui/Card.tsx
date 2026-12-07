import React, { type HTMLAttributes, type ReactNode } from 'react';
import { getUnitTheme } from '../../domain/unitThemes';
import type { AssignableUnitId } from '../../types/synergy';
import { UnitHeroMotif } from './UnitThemeArt';

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  interactive?: boolean;
  padding?: 'none' | 'sm' | 'md' | 'lg';
  children: ReactNode;
}

const PADDING_CLASSES: Record<NonNullable<CardProps['padding']>, string> = {
  none: '',
  sm: 'p-4',
  md: 'p-5 sm:p-6',
  lg: 'p-6 sm:p-8',
};

export function Card({
  interactive = false,
  padding = 'md',
  className = '',
  children,
  ...props
}: CardProps) {
  return (
    <div
      className={`card-surface ${interactive ? 'card-interactive' : ''} ${PADDING_CLASSES[padding]} ${className}`}
      {...props}
    >
      {children}
    </div>
  );
}

export interface HeroDarkCardProps extends HTMLAttributes<HTMLDivElement> {
  urgent?: boolean;
  unitId?: AssignableUnitId | string | null;
  showUnitTagline?: boolean;
  children: ReactNode;
}

/**
 * High-contrast dark glass hero card with a subtle ambient yellow glow and optional
 * inline-SVG unit theme motif behind it. Reserves stable height to avoid layout shift.
 */
export function HeroDarkCard({
  urgent = false,
  unitId,
  showUnitTagline = false,
  className = '',
  children,
  ...props
}: HeroDarkCardProps) {
  const unitTheme = getUnitTheme(unitId);

  return (
    <div className="relative group h-full" data-unit-hero={unitTheme?.id ?? undefined}>
      {/* Subtle yellow ambient gradient glow behind hero card */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute -inset-1 rounded-[20px] blur-xl transition-opacity duration-300 ${
          urgent
            ? 'bg-gradient-to-br from-[#FFC20E]/40 via-[#FFC20E]/18 to-transparent opacity-90'
            : 'bg-gradient-to-br from-[#FFC20E]/22 via-transparent to-[#0A0A0A]/15 opacity-75'
        }`}
      />
      <div
        className={`relative glass-hero-dark rounded-2xl p-6 min-h-[196px] text-white overflow-hidden transition-transform duration-200 md:hover:-translate-y-0.5 flex flex-col justify-between ${
          urgent ? 'ring-1 ring-[#FFC20E]/55' : ''
        } ${unitTheme ? unitTheme.heroBorderClass : ''} ${className}`}
        {...props}
      >
        {/* Subtle internal corner glow */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-16 -right-16 w-44 h-44 rounded-full bg-[#FFC20E]/14 blur-2xl"
        />
        {/* Subtle animated unit theme motif (positioned out of text reading zone) */}
        {unitTheme && (
          <UnitHeroMotif
            unitId={unitTheme.id}
            variant="dark"
            className="absolute right-2 bottom-1 w-36 sm:w-44 h-24 sm:h-28 opacity-35"
          />
        )}
        <div className="relative z-10 flex-1 flex flex-col justify-between">
          <div>{children}</div>
          {showUnitTagline && unitTheme && (
            <p className="mt-3 pt-2.5 border-t border-white/10 text-[11px] font-bold tracking-wide text-[#FFC20E]/95">
              {unitTheme.heroLine}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
