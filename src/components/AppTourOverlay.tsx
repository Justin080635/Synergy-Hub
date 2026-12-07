import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowLeft, ArrowRight, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { APP_TOUR_STEPS } from '../domain/onboarding';
import { SyncIcon } from './SyncIcon';
import { Button } from './ui';

interface AppTourOverlayProps {
  onEnsureDashboard: () => void;
  onAskSyncSample: (question: string) => void;
}

interface SpotlightRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

const PAD = 8;

export function AppTourOverlay({
  onEnsureDashboard,
  onAskSyncSample,
}: AppTourOverlayProps) {
  const { profile, tourOpen, completeAppTour } = useAuth();
  const [stepIndex, setStepIndex] = useState(0);
  const [rect, setRect] = useState<SpotlightRect | null>(null);
  const [viewport, setViewport] = useState(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 390,
    h: typeof window !== 'undefined' ? window.innerHeight : 844,
  }));

  const step = APP_TOUR_STEPS[stepIndex] ?? APP_TOUR_STEPS[0];
  const isFirst = stepIndex === 0;
  const isLast = stepIndex === APP_TOUR_STEPS.length - 1;

  const prevTourOpenRef = useRef(false);

  // Reset to step 0 and make sure Home dashboard is active only when tour transitions closed -> open
  useEffect(() => {
    const wasOpen = prevTourOpenRef.current;
    prevTourOpenRef.current = tourOpen;
    if (!wasOpen && tourOpen) {
      setStepIndex(0);
      onEnsureDashboard();
    }
  }, [onEnsureDashboard, tourOpen]);

  const measureTarget = useCallback(
    (scrollIfNeeded: boolean) => {
      if (!tourOpen || typeof window === 'undefined') return;
      const w = window.innerWidth;
      const h = window.innerHeight;
      setViewport({ w, h });

      const isMobile = w < 1024;
      const primarySelector =
        isMobile && step.mobileTargetSelector
          ? step.mobileTargetSelector
          : step.targetSelector;

      const findVisible = (selector: string): HTMLElement | null => {
        const matches = Array.from(document.querySelectorAll<HTMLElement>(selector));
        return (
          matches.find((node) => {
            const box = node.getBoundingClientRect();
            return box.width > 0 && box.height > 0;
          }) ?? null
        );
      };

      let el = findVisible(primarySelector);
      if (!el && primarySelector !== step.targetSelector) {
        el = findVisible(step.targetSelector);
      }
      if (!el) {
        setRect(null);
        return;
      }

      const initialBox = el.getBoundingClientRect();

      // Scroll non-fixed dashboard targets cleanly into view so the spotlight is never off-screen
      const isOffscreen =
        initialBox.top < 72 || initialBox.bottom > h - 110;
      if (scrollIfNeeded && isOffscreen && stepIndex <= 1) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        window.setTimeout(() => {
          const settled = el?.getBoundingClientRect();
          if (settled && settled.width > 0 && settled.height > 0) {
            setRect({
              top: Math.max(8, settled.top - PAD),
              left: Math.max(8, settled.left - PAD),
              width: Math.min(window.innerWidth - 16, settled.width + PAD * 2),
              height: Math.min(window.innerHeight - 16, settled.height + PAD * 2),
            });
          }
        }, 280);
        return;
      }

      setRect({
        top: Math.max(8, initialBox.top - PAD),
        left: Math.max(8, initialBox.left - PAD),
        width: Math.min(w - 16, initialBox.width + PAD * 2),
        height: Math.min(h - 16, initialBox.height + PAD * 2),
      });
    },
    [step.mobileTargetSelector, step.targetSelector, stepIndex, tourOpen],
  );

  useLayoutEffect(() => {
    if (!tourOpen) return;
    // Measure immediately and once more after layout transition settles
    measureTarget(true);
    const t1 = window.setTimeout(() => measureTarget(false), 260);
    const onReflow = () => measureTarget(false);
    window.addEventListener('resize', onReflow);
    window.addEventListener('scroll', onReflow, true);
    return () => {
      window.clearTimeout(t1);
      window.removeEventListener('resize', onReflow);
      window.removeEventListener('scroll', onReflow, true);
    };
  }, [measureTarget, tourOpen]);

  useEffect(() => {
    if (!tourOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        void completeAppTour();
      } else if (e.key === 'ArrowRight') {
        if (isLast) {
          void completeAppTour();
        } else {
          setStepIndex((i) => Math.min(APP_TOUR_STEPS.length - 1, i + 1));
        }
      } else if (e.key === 'ArrowLeft' && !isFirst) {
        setStepIndex((i) => Math.max(0, i - 1));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [completeAppTour, isFirst, isLast, tourOpen]);

  if (!tourOpen || !profile) return null;

  const handleSkip = () => {
    void completeAppTour();
  };

  const handleNext = () => {
    if (isLast) {
      void completeAppTour();
    } else {
      setStepIndex((i) => Math.min(APP_TOUR_STEPS.length - 1, i + 1));
    }
  };

  const handleTrySample = (question: string) => {
    void completeAppTour();
    onAskSyncSample(question);
  };

  // Compute safe tooltip coordinates so it never clips off-screen on mobile or desktop
  const tooltipMaxWidth = Math.min(340, viewport.w - 32);
  const estimatedTooltipHeight = step.sampleQuestion ? 268 : 220;
  let tooltipTop = Math.max(24, (viewport.h - estimatedTooltipHeight) / 2);
  let tooltipLeft = Math.max(16, (viewport.w - tooltipMaxWidth) / 2);

  if (rect) {
    const spaceBelow = viewport.h - (rect.top + rect.height);
    const spaceAbove = rect.top;
    if (spaceBelow >= estimatedTooltipHeight + 16) {
      tooltipTop = rect.top + rect.height + 14;
    } else if (spaceAbove >= estimatedTooltipHeight + 16) {
      tooltipTop = Math.max(16, rect.top - estimatedTooltipHeight - 14);
    } else {
      // Fallback: place in whichever vertical half has more breathing room
      tooltipTop =
        spaceAbove > spaceBelow
          ? 20
          : Math.max(20, viewport.h - estimatedTooltipHeight - 20);
    }

    const centeredLeft = rect.left + rect.width / 2 - tooltipMaxWidth / 2;
    tooltipLeft = Math.max(
      16,
      Math.min(viewport.w - tooltipMaxWidth - 16, centeredLeft),
    );
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Synergy Hub quick tour"
      data-testid="app-tour-overlay"
      data-tour-step={step.id}
      className="fixed inset-0 z-[70] pointer-events-auto"
    >
      {/* Click-blocker + Spotlight Dim Layer */}
      {rect ? (
        <>
          <div
            aria-hidden="true"
            className="fixed inset-0"
            onClick={(e) => e.stopPropagation()}
          />
          <motion.div
            aria-hidden="true"
            initial={false}
            animate={{
              top: rect.top,
              left: rect.left,
              width: rect.width,
              height: rect.height,
            }}
            transition={{ type: 'spring', stiffness: 360, damping: 32 }}
            className="fixed rounded-2xl ring-2 ring-[#FFC20E] pointer-events-none"
            style={{
              boxShadow: '0 0 0 9999px rgba(10, 10, 10, 0.58)',
            }}
          />
        </>
      ) : (
        <div
          aria-hidden="true"
          className="fixed inset-0 bg-[#0A0A0A]/58 backdrop-blur-[2px]"
        />
      )}

      {/* Glass Tooltip Card */}
      <AnimatePresence mode="wait">
        <motion.div
          key={step.id}
          initial={{ opacity: 0, y: 10, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -6, scale: 0.98 }}
          transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
          className="fixed z-10 rounded-[18px] p-5 border border-white/70 shadow-[0_20px_54px_rgba(10,10,10,0.28)] text-[#0A0A0A]"
          style={{
            top: tooltipTop,
            left: tooltipLeft,
            width: tooltipMaxWidth,
            backgroundColor: 'rgba(255, 255, 255, 0.88)',
            backdropFilter: 'blur(18px) saturate(150%)',
            WebkitBackdropFilter: 'blur(18px) saturate(150%)',
          }}
        >
          <div className="flex items-center justify-between gap-3">
            <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-[#FFF4CC] text-[#0A0A0A] text-[11px] font-extrabold tabular-nums">
              {stepIndex + 1} of {APP_TOUR_STEPS.length}
            </span>
            <button
              type="button"
              onClick={handleSkip}
              aria-label="Skip tour"
              className="min-h-[32px] px-2.5 rounded-full text-xs font-bold text-[#5C5C5C] hover:text-[#0A0A0A] hover:bg-[#0A0A0A]/6 inline-flex items-center gap-1 transition-colors"
            >
              <span>Skip</span>
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>

          <div className="mt-3 space-y-1.5">
            <h3 className="text-base font-extrabold tracking-tight text-[#0A0A0A] leading-snug">
              {step.title}
            </h3>
            <p className="text-sm text-[#5C5C5C] leading-relaxed">
              {step.description}
            </p>
          </div>

          {step.sampleQuestion && (
            <div className="mt-3.5">
              <button
                type="button"
                data-testid="tour-sync-sample-chip"
                onClick={() => handleTrySample(step.sampleQuestion!)}
                className="w-full min-h-[42px] px-3.5 py-2 rounded-full bg-[#0A0A0A] text-[#FFC20E] text-xs font-bold inline-flex items-center justify-center gap-2 hover:bg-[#1E1E1E] active:scale-[0.98] transition-all shadow-sm"
              >
                <SyncIcon
                  unitId={profile.unitId}
                  role={profile.role}
                  size="xs"
                />
                <span>Try asking: &ldquo;{step.sampleQuestion}&rdquo;</span>
              </button>
            </div>
          )}

          {/* Progress Dots + Controls */}
          <div className="mt-4 pt-3 border-t border-[#0A0A0A]/[0.08] flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5" aria-hidden="true">
              {APP_TOUR_STEPS.map((s, idx) => (
                <span
                  key={s.id}
                  className={`h-1.5 rounded-full transition-all duration-200 ${
                    idx === stepIndex
                      ? 'w-5 bg-[#FFC20E]'
                      : idx < stepIndex
                        ? 'w-1.5 bg-[#0A0A0A]'
                        : 'w-1.5 bg-[#0A0A0A]/20'
                  }`}
                />
              ))}
            </div>

            <div className="flex items-center gap-1.5">
              {!isFirst && (
                <Button
                  variant="tertiary"
                  size="sm"
                  onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
                  leftIcon={<ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />}
                >
                  Back
                </Button>
              )}
              <Button
                variant="primary"
                size="sm"
                data-testid="tour-next-btn"
                onClick={handleNext}
                rightIcon={
                  !isLast ? (
                    <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  ) : undefined
                }
              >
                {isLast ? 'Done' : 'Next'}
              </Button>
            </div>
          </div>
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
