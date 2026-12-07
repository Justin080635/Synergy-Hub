import React from 'react';
import type { AssignableUnitId, NavTabId } from '../../types/synergy';
import { BrandMark } from '../BrandMark';
import { UnitLoadingMotif } from './UnitThemeArt';

export function SkeletonBlock({ className = '' }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`skeleton-shimmer rounded-2xl ${className}`}
    />
  );
}

/**
 * Branded splash screen shown while Firebase Auth and user role resolve.
 * Prevents any flash of the login page or wrong role dashboard.
 */
export function BrandedSplashScreen({
  unitId,
  message = 'Disciples Christian Network · Technical Team',
}: {
  unitId?: AssignableUnitId | string | null;
  message?: string;
}) {
  return (
    <div
      data-testid="branded-splash"
      className="min-h-screen bg-[#0A0A0A] text-white flex flex-col items-center justify-center px-6 relative overflow-hidden"
      aria-busy="true"
      aria-label="Preparing Synergy Hub"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 overflow-hidden"
      >
        <div className="absolute -top-24 left-1/2 -translate-x-1/2 w-[380px] h-[380px] rounded-full bg-[#FFC20E]/18 blur-[110px]" />
        <div className="absolute -bottom-24 right-[-6%] w-[320px] h-[320px] rounded-full bg-[#FFC20E]/10 blur-[100px]" />
      </div>

      <div className="relative z-10 flex flex-col items-center text-center gap-4">
        <div className="w-16 h-16 rounded-2xl bg-[#FFC20E] text-[#0A0A0A] flex items-center justify-center shadow-[0_14px_36px_rgba(255,194,14,0.28)]">
          <BrandMark size="md" inverted />
        </div>
        <div className="space-y-1">
          <p className="font-display text-xl font-extrabold tracking-tight text-white">
            Synergy Hub
          </p>
          <p className="text-xs font-medium text-white/65">{message}</p>
        </div>
        <div className="mt-1">
          <UnitLoadingMotif unitId={unitId} className="w-14 h-7 mx-auto" />
        </div>
      </div>
    </div>
  );
}

/**
 * Layout-matched route skeleton shown inside persistent AppShell while a lazy route
 * chunk finishes loading. Matches real card heights to eliminate layout shift.
 */
export function RouteViewSkeleton({
  tab,
  unitId,
}: {
  tab: NavTabId;
  unitId?: AssignableUnitId | string | null;
}) {
  if (tab === 'dashboard') {
    return (
      <div className="space-y-7" aria-busy="true" aria-label="Loading Home">
        <div className="flex items-center justify-between gap-4 min-h-[68px]">
          <div className="flex items-center gap-4 flex-1">
            <SkeletonBlock className="w-14 h-14 !rounded-full shrink-0" />
            <div className="space-y-2.5 flex-1 max-w-sm">
              <SkeletonBlock className="h-7 w-3/4 !rounded-lg" />
              <SkeletonBlock className="h-5 w-44 !rounded-full" />
            </div>
          </div>
          <UnitLoadingMotif unitId={unitId} className="w-12 h-7 shrink-0 hidden sm:block" />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-2xl bg-[#0A0A0A] p-6 min-h-[196px] space-y-4">
            <div className="h-5 w-28 rounded-full bg-white/15 animate-pulse" />
            <div className="h-10 w-52 rounded-xl bg-[#FFC20E]/25 animate-pulse" />
            <div className="h-3.5 w-44 rounded-full bg-white/10 animate-pulse" />
          </div>
          <div className="rounded-2xl bg-[#0A0A0A] p-6 min-h-[196px] space-y-4">
            <div className="h-5 w-28 rounded-full bg-white/15 animate-pulse" />
            <div className="h-10 w-48 rounded-xl bg-[#FFC20E]/25 animate-pulse" />
            <div className="h-3.5 w-40 rounded-full bg-white/10 animate-pulse" />
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 space-y-6">
            <SkeletonBlock className="h-64 w-full" />
            <SkeletonBlock className="h-60 w-full" />
          </div>
          <div className="lg:col-span-5 space-y-6">
            <SkeletonBlock className="h-56 w-full" />
            <SkeletonBlock className="h-52 w-full" />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading view">
      <div className="flex items-end justify-between gap-4 min-h-[60px]">
        <div className="space-y-2 flex-1 max-w-md">
          <SkeletonBlock className="h-8 w-52 !rounded-lg" />
          <SkeletonBlock className="h-4 w-72 !rounded-full" />
        </div>
        <UnitLoadingMotif unitId={unitId} className="w-12 h-7 shrink-0" />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <SkeletonBlock className="h-52 w-full" />
        <SkeletonBlock className="h-52 w-full" />
        <SkeletonBlock className="h-48 w-full" />
        <SkeletonBlock className="h-48 w-full" />
      </div>
    </div>
  );
}

/**
 * Full workspace skeleton loader (replaces spinners across Synergy Hub).
 */
export function WorkspaceSkeleton() {
  return (
    <div
      className="min-h-screen bg-[#FAFAF7] flex"
      aria-busy="true"
      aria-label="Loading Synergy Hub"
    >
      <div className="hidden lg:flex lg:flex-col w-[244px] bg-[#0A0A0A] p-5 space-y-6 shrink-0">
        <div className="h-9 w-36 rounded-full bg-white/10 animate-pulse" />
        <div className="space-y-2.5">
          {[1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="h-11 rounded-full bg-white/10 animate-pulse" />
          ))}
        </div>
      </div>

      <div className="flex-1 p-5 sm:p-8 max-w-6xl mx-auto space-y-6">
        <div className="card-surface p-6 flex items-center gap-4">
          <SkeletonBlock className="w-14 h-14 !rounded-full shrink-0" />
          <div className="space-y-2.5 flex-1 max-w-sm">
            <SkeletonBlock className="h-6 w-3/4 !rounded-lg" />
            <SkeletonBlock className="h-4 w-1/2 !rounded-full" />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-2xl bg-[#0A0A0A] p-6 min-h-[196px] space-y-4">
            <div className="h-4 w-28 rounded-full bg-white/15 animate-pulse" />
            <div className="h-10 w-56 rounded-xl bg-[#FFC20E]/25 animate-pulse" />
            <div className="h-3.5 w-44 rounded-full bg-white/10 animate-pulse" />
          </div>
          <div className="rounded-2xl bg-[#0A0A0A] p-6 min-h-[196px] space-y-4">
            <div className="h-4 w-28 rounded-full bg-white/15 animate-pulse" />
            <div className="h-10 w-48 rounded-xl bg-[#FFC20E]/25 animate-pulse" />
            <div className="h-3.5 w-40 rounded-full bg-white/10 animate-pulse" />
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 space-y-4">
            <SkeletonBlock className="h-56 w-full" />
            <SkeletonBlock className="h-48 w-full" />
          </div>
          <div className="lg:col-span-5 space-y-4">
            <SkeletonBlock className="h-52 w-full" />
            <SkeletonBlock className="h-44 w-full" />
          </div>
        </div>
      </div>
    </div>
  );
}
