import React, { type ReactNode, type SVGProps } from 'react';
import { Layers } from 'lucide-react';
import type { AssignableUnitId } from '../../types/synergy';
import { getUnitTheme } from '../../domain/unitThemes';

export type ChipTone =
  | 'accent'
  | 'yellow'
  | 'neutral'
  | 'dark'
  | 'success'
  | 'warning'
  | 'danger'
  | 'urgent';

const TONE_CLASSES: Record<ChipTone, string> = {
  accent: 'bg-[#FFF4CC] text-[#0A0A0A]',
  yellow: 'bg-[#FFC20E] text-[#0A0A0A]',
  neutral: 'bg-[#F2F2EC] text-[#0A0A0A]',
  dark: 'bg-[#0A0A0A] text-[#FFC20E]',
  success: 'bg-[#DCFCE7] text-[#14532D]',
  warning: 'bg-[#FEF3C7] text-[#78350F]',
  danger: 'bg-[#FEE2E2] text-[#991B1B]',
  urgent: 'bg-[#FFC20E] text-[#0A0A0A] ring-2 ring-[#0A0A0A]',
};

export interface ChipProps {
  tone?: ChipTone;
  icon?: ReactNode;
  className?: string;
  children: ReactNode;
}

export function Chip({
  tone = 'accent',
  icon,
  className = '',
  children,
}: ChipProps) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold whitespace-nowrap ${TONE_CLASSES[tone]} ${className}`}
    >
      {icon && <span className="shrink-0 inline-flex">{icon}</span>}
      <span>{children}</span>
    </span>
  );
}

/** Custom Unit Icon 1: Console — Faders & Level Bars */
export function ConsoleUnitIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <path d="M5 19V5" />
      <rect x="3.2" y="11" width="3.6" height="3.2" rx="1" fill="currentColor" stroke="none" />
      <path d="M10.5 19V5" />
      <rect x="8.7" y="7" width="3.6" height="3.2" rx="1" fill="currentColor" stroke="none" />
      <path d="M16 19v-7" />
      <path d="M19.5 19v-11" />
    </svg>
  );
}

/** Custom Unit Icon 2: Maintenance & Electrical — Lightning & Circuit */
export function MaintenanceUnitIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <path d="M13 3L6.5 12.2h4.7L10 21l7.5-9.8h-4.7L13 3z" fill="currentColor" stroke="none" />
      <path d="M3 7h2.5M18.5 17H21" />
      <circle cx="3" cy="7" r="1.2" fill="currentColor" stroke="none" />
      <circle cx="21" cy="17" r="1.2" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** Custom Unit Icon 3: Audio Editing — Waveform & Playhead */
export function AudioEditingUnitIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.1"
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <path d="M3 12v0M6.5 9v6M10 6.5v11M17 8.5v7M20.5 10.5v3" />
      <path d="M13.5 4v16" strokeWidth="2.4" />
      <circle cx="13.5" cy="4.2" r="1.4" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** Custom Unit Icon 4: Quality Control — Scan Ring & Check */
export function QualityControlUnitIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <circle cx="12" cy="12" r="8.5" strokeDasharray="5 3" />
      <path d="M8.5 12.2l2.3 2.3 4.8-5" strokeWidth="2.3" />
    </svg>
  );
}

export function getUnitIcon(unitId: AssignableUnitId | string) {
  switch (unitId) {
    case 'console':
      return ConsoleUnitIcon;
    case 'maintenance-electrical':
      return MaintenanceUnitIcon;
    case 'audio-editing':
      return AudioEditingUnitIcon;
    case 'quality-control':
      return QualityControlUnitIcon;
    default:
      return Layers;
  }
}

export interface UnitBadgeProps {
  unitId: AssignableUnitId | string;
  label: string;
  size?: 'sm' | 'md';
  onDark?: boolean;
  className?: string;
}

/**
 * Unit badge styled with each unit's distinct Synergy Hub accent mood and custom unit icon.
 */
export function UnitBadge({
  unitId,
  label,
  size = 'md',
  onDark = false,
  className = '',
}: UnitBadgeProps) {
  const Icon = getUnitIcon(unitId);
  const theme = getUnitTheme(unitId);

  const containerTone = theme
    ? onDark
      ? theme.badgeContainerOnDarkClass
      : theme.badgeContainerClass
    : onDark
      ? 'bg-white/10 text-white'
      : 'bg-[#FFF4CC] text-[#0A0A0A]';

  const iconTone = theme ? theme.badgeIconBgClass : 'bg-[#FFC20E] text-[#0A0A0A]';

  return (
    <span
      data-unit-theme={theme?.id ?? 'default'}
      className={`inline-flex items-center gap-2 rounded-full whitespace-nowrap ${containerTone} ${
        size === 'sm'
          ? 'pr-3 pl-1 py-1 text-xs font-semibold'
          : 'pr-3.5 pl-1 py-1 text-xs font-bold'
      } ${className}`}
    >
      <span
        aria-hidden="true"
        className={`rounded-full ${iconTone} inline-flex items-center justify-center shrink-0 ${
          size === 'sm' ? 'w-5 h-5' : 'w-6 h-6'
        }`}
      >
        <Icon className={size === 'sm' ? 'w-3 h-3' : 'w-3.5 h-3.5'} />
      </span>
      <span>{label}</span>
    </span>
  );
}
