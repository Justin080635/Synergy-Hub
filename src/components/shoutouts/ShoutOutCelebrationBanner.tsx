import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Award, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { getUnitTheme } from '../../domain/unitThemes';
import { Avatar } from '../ui';

/**
 * Small, unit-themed celebration banner triggered when a shout-out is sent or received.
 * Uses strictly compositor-only transform/opacity animations and Synergy Hub black/yellow/white geometry.
 */
export function ShoutOutCelebrationBanner() {
  const { celebratingShoutOut, dismissCelebratingShoutOut } = useAuth();
  const unitTheme = celebratingShoutOut
    ? getUnitTheme(celebratingShoutOut.recipientUnitId)
    : null;

  return (
    <AnimatePresence>
      {celebratingShoutOut && (
        <motion.div
          key={celebratingShoutOut.id}
          initial={{ opacity: 0, y: 20, scale: 0.94 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 14, scale: 0.96 }}
          transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
          role="status"
          aria-live="polite"
          data-testid="shoutout-celebration-banner"
          className={`fixed bottom-24 lg:bottom-6 right-4 sm:right-6 z-50 w-[min(380px,calc(100vw-32px))] rounded-2xl ${
            unitTheme?.heroSurfaceClass ?? 'bg-[#0A0A0A]'
          } text-white border border-[#FFC20E]/65 p-4 shadow-[0_20px_48px_rgba(10,10,10,0.38)] overflow-hidden`}
        >
          {/* Compositor-only geometric pulse rings in Synergy Yellow (no generic AI icons) */}
          <motion.span
            aria-hidden="true"
            initial={{ scale: 0.7, opacity: 0.55 }}
            animate={{ scale: 1.5, opacity: 0 }}
            transition={{ duration: 1.2, repeat: 2, ease: 'easeOut' }}
            className="pointer-events-none absolute -top-6 -left-6 w-24 h-24 rounded-full border-2 border-[#FFC20E]"
          />
          <motion.span
            aria-hidden="true"
            initial={{ scale: 0.85, opacity: 0.35 }}
            animate={{ scale: 1.4, opacity: 0 }}
            transition={{ duration: 1.1, delay: 0.18, repeat: 2, ease: 'easeOut' }}
            className="pointer-events-none absolute -bottom-8 -right-8 w-28 h-28 rounded-full border border-[#FFC20E]/60"
          />

          <div className="relative z-10 flex items-start gap-3">
            <div className="relative shrink-0">
              <Avatar
                name={celebratingShoutOut.recipientName}
                src={celebratingShoutOut.recipientPhotoURL}
                size="md"
              />
              <span className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full bg-[#FFC20E] text-[#0A0A0A] flex items-center justify-center ring-2 ring-[#0A0A0A]">
                <Award className="w-3 h-3" aria-hidden="true" />
              </span>
            </div>

            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#FFC20E]">
                  Shout-out celebrated
                </span>
                {celebratingShoutOut.tag && (
                  <span className="px-2 py-0.5 rounded-full bg-white/12 text-white text-[10px] font-bold">
                    {celebratingShoutOut.tag}
                  </span>
                )}
              </div>
              <p className="text-sm font-extrabold text-white leading-snug">
                Big thanks to {celebratingShoutOut.recipientName}!
              </p>
              <p className="text-xs text-white/80 line-clamp-2 leading-relaxed">
                &ldquo;{celebratingShoutOut.message}&rdquo;
              </p>
            </div>

            <button
              type="button"
              onClick={dismissCelebratingShoutOut}
              aria-label="Dismiss shout-out celebration"
              className="w-7 h-7 rounded-full flex items-center justify-center text-white/65 hover:text-white hover:bg-white/10 shrink-0"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
