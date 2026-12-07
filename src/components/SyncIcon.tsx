import React from 'react';
import { resolveSyncThemeKey, type SyncThemeKey } from '../domain/syncExperience';
import type { UserRole } from '../types/synergy';

interface SyncIconProps {
  unitId?: string | null;
  role?: UserRole | null;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  /** Gentle idle breathing pulse for the Sync trigger button */
  idlePulse?: boolean;
  /** Active pulse / motion when Sync is answering */
  answering?: boolean;
  /** When false, renders just the mark without the yellow circle container */
  withCircle?: boolean;
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<SyncIconProps['size']>, string> = {
  xs: 'w-6 h-6',
  sm: 'w-8 h-8',
  md: 'w-10 h-10',
  lg: 'w-[54px] h-[54px]',
};

/**
 * Custom Sync brand icon:
 * Yellow circle (#FFC20E) with a bold black "S" formed from two looping arrows
 * framing a unit-specific center signal glyph (razor-sharp at every size).
 */
export function SyncIcon({
  unitId,
  role,
  size = 'md',
  idlePulse = false,
  answering = false,
  withCircle = true,
  className = '',
}: SyncIconProps) {
  const themeKey: SyncThemeKey = resolveSyncThemeKey(unitId, role);
  const stateClass = answering
    ? 'sync-icon-answering'
    : idlePulse
      ? 'sync-icon-idle'
      : '';

  return (
    <span
      data-sync-icon-theme={themeKey}
      data-sync-answering={answering ? 'true' : 'false'}
      className={`relative inline-flex items-center justify-center shrink-0 rounded-full ${SIZE_CLASSES[size]} ${
        withCircle ? 'bg-[#FFC20E] text-[#0A0A0A]' : 'text-[#0A0A0A]'
      } ${stateClass} ${className}`}
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 40 40"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="w-full h-full"
      >
        {withCircle && <circle cx="20" cy="20" r="19" fill="#FFC20E" />}

        {/* Two bold looping arrows forming an open "S" orbit with clean center room */}
        <g
          className={answering ? 'sync-mark-spin' : ''}
          stroke="#0A0A0A"
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          {/* Top-left to top-right sweeping arrow */}
          <path d="M9.6 19.2C9.9 12.6 14.5 8.2 20.6 8.2C24.4 8.2 27.6 9.8 29.5 12.5" />
          <path d="M25.6 12.6L29.8 12.9L29.7 8.7" strokeWidth="2.4" />

          {/* Bottom-right to bottom-left sweeping arrow */}
          <path d="M30.4 20.8C30.1 27.4 25.5 31.8 19.4 31.8C15.6 31.8 12.4 30.2 10.5 27.5" />
          <path d="M14.4 27.4L10.2 27.1L10.3 31.3" strokeWidth="2.4" />
        </g>

        {/* Center unit-adapted glyph (high contrast black ink on yellow) */}
        {themeKey === 'console' && (
          <g fill="#0A0A0A">
            {/* Level bars + mini fader */}
            <rect x="14.2" y="18.2" width="2.1" height="6.2" rx="1.05" />
            <rect x="17.5" y="15.4" width="2.1" height="9.0" rx="1.05" />
            <rect x="20.8" y="17.2" width="2.1" height="7.2" rx="1.05" />
            <rect x="24.5" y="15.2" width="1.2" height="9.2" rx="0.6" opacity="0.45" />
            <rect x="23.4" y="18.6" width="3.4" height="2.4" rx="1.1" />
          </g>
        )}

        {themeKey === 'maintenance-electrical' && (
          <path
            d="M21.8 13.4L15.6 20.7H19.6L18.2 26.6L24.4 19.3H20.4L21.8 13.4Z"
            fill="#0A0A0A"
          />
        )}

        {themeKey === 'audio-editing' && (
          <path
            d="M13 20H15.4L17 15.5L19.1 24.5L21.2 14.5L23.2 23.6L24.8 20H27"
            stroke="#0A0A0A"
            strokeWidth="2.3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}

        {themeKey === 'quality-control' && (
          <g>
            <circle
              cx="20"
              cy="20"
              r="6.2"
              stroke="#0A0A0A"
              strokeWidth="1.7"
              strokeDasharray="3.2 2.1"
            />
            <path
              d="M17.2 20.2L19.1 22.1L23 18.1"
              stroke="#0A0A0A"
              strokeWidth="2.3"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </g>
        )}

        {themeKey === 'leadership' && (
          /* Bold S-pulse core for Admin, HOD, and unassigned users */
          <path
            d="M13.5 20H16.6L18.5 15.2L20.8 24.8L22.8 17.6L24.2 20H26.5"
            stroke="#0A0A0A"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}
      </svg>
    </span>
  );
}
