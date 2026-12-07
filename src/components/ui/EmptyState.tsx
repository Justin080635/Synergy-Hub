import React, { type ReactNode } from 'react';
import { getUnitTheme } from '../../domain/unitThemes';
import type { AssignableUnitId } from '../../types/synergy';
import { UnitEmptyIllustration } from './UnitThemeArt';

export type EmptyIllustrationType = 'calm' | 'packing' | 'checklist' | 'library' | 'team' | 'lock';

function EmptyIllustration({ type }: { type: EmptyIllustrationType }) {
  switch (type) {
    case 'packing':
      return (
        <svg viewBox="0 0 88 88" className="w-20 h-20 mx-auto" aria-hidden="true">
          <circle cx="44" cy="44" r="38" fill="#FFF4CC" />
          <rect x="24" y="34" width="40" height="30" rx="8" fill="#FFFFFF" stroke="#0A0A0A" strokeWidth="2.5" />
          <path d="M24 44h40" stroke="#0A0A0A" strokeWidth="2.5" />
          <rect x="37" y="40" width="14" height="8" rx="4" fill="#FFC20E" stroke="#0A0A0A" strokeWidth="2" />
          <path d="M35 34v-4a9 9 0 0 1 18 0v4" fill="none" stroke="#0A0A0A" strokeWidth="2.5" strokeLinecap="round" />
        </svg>
      );
    case 'checklist':
      return (
        <svg viewBox="0 0 88 88" className="w-20 h-20 mx-auto" aria-hidden="true">
          <circle cx="44" cy="44" r="38" fill="#FFF4CC" />
          <rect x="26" y="22" width="36" height="46" rx="10" fill="#FFFFFF" stroke="#0A0A0A" strokeWidth="2.5" />
          <circle cx="44" cy="46" r="11" fill="#FFC20E" stroke="#0A0A0A" strokeWidth="2.2" />
          <path d="M39 46.5l3.2 3.2L49 43" fill="none" stroke="#0A0A0A" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'library':
      return (
        <svg viewBox="0 0 88 88" className="w-20 h-20 mx-auto" aria-hidden="true">
          <circle cx="44" cy="44" r="38" fill="#FFF4CC" />
          <rect x="23" y="26" width="20" height="36" rx="5" fill="#FFFFFF" stroke="#0A0A0A" strokeWidth="2.5" />
          <rect x="45" y="26" width="20" height="36" rx="5" fill="#FFC20E" stroke="#0A0A0A" strokeWidth="2.5" />
          <path d="M29 36h8M29 44h8M51 36h8M51 44h6" stroke="#0A0A0A" strokeWidth="2.2" strokeLinecap="round" />
        </svg>
      );
    case 'team':
      return (
        <svg viewBox="0 0 88 88" className="w-20 h-20 mx-auto" aria-hidden="true">
          <circle cx="44" cy="44" r="38" fill="#FFF4CC" />
          <circle cx="36" cy="37" r="9" fill="#FFFFFF" stroke="#0A0A0A" strokeWidth="2.5" />
          <circle cx="54" cy="39" r="7.5" fill="#FFC20E" stroke="#0A0A0A" strokeWidth="2.5" />
          <path d="M22 61c2.5-8 8.5-12 15-12s12.5 4 15 12" fill="#FFFFFF" stroke="#0A0A0A" strokeWidth="2.5" strokeLinecap="round" />
          <path d="M51 50c6 0 11 3.5 13 10" fill="none" stroke="#0A0A0A" strokeWidth="2.5" strokeLinecap="round" />
        </svg>
      );
    case 'lock':
      return (
        <svg viewBox="0 0 88 88" className="w-20 h-20 mx-auto" aria-hidden="true">
          <circle cx="44" cy="44" r="38" fill="#FFF4CC" />
          <path d="M33 41v-7a11 11 0 0 1 22 0v7" fill="none" stroke="#0A0A0A" strokeWidth="2.5" strokeLinecap="round" />
          <rect x="27" y="40" width="34" height="25" rx="8" fill="#FFFFFF" stroke="#0A0A0A" strokeWidth="2.5" />
          <circle cx="44" cy="52" r="4" fill="#FFC20E" stroke="#0A0A0A" strokeWidth="2" />
        </svg>
      );
    default:
      // calm sun / rest illustration
      return (
        <svg viewBox="0 0 88 88" className="w-20 h-20 mx-auto" aria-hidden="true">
          <circle cx="44" cy="44" r="38" fill="#FFF4CC" />
          <circle cx="44" cy="44" r="14" fill="#FFC20E" stroke="#0A0A0A" strokeWidth="2.5" />
          <path d="M44 20v5M44 63v5M20 44h5M63 44h5M27 27l3.5 3.5M57.5 57.5L61 61M61 27l-3.5 3.5M30.5 57.5L27 61" stroke="#0A0A0A" strokeWidth="2.5" strokeLinecap="round" />
        </svg>
      );
  }
}

export interface EmptyStateProps {
  illustration?: EmptyIllustrationType;
  unitId?: AssignableUnitId | string | null;
  title: string;
  description: string;
  action?: ReactNode;
  className?: string;
}

export function EmptyState({
  illustration = 'calm',
  unitId,
  title,
  description,
  action,
  className = '',
}: EmptyStateProps) {
  const unitTheme = getUnitTheme(unitId);

  return (
    <div
      className={`rounded-2xl bg-[#FAFAF7] p-7 sm:p-8 min-h-[220px] text-center flex flex-col items-center justify-center ${className}`}
    >
      {unitTheme ? (
        <UnitEmptyIllustration unitId={unitTheme.id} className="w-20 h-20 mx-auto" />
      ) : (
        <EmptyIllustration type={illustration} />
      )}
      <h4 className="text-base font-bold text-[#0A0A0A] mt-4">{title}</h4>
      <p className="text-sm text-[#5C5C5C] mt-1.5 max-w-sm leading-relaxed">
        {description}
      </p>
      {unitTheme && (
        <p className="text-[11px] font-bold text-[#0A0A0A]/70 mt-2">
          {unitTheme.heroLine}
        </p>
      )}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
