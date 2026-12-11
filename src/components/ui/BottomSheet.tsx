import React, { useEffect, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { X } from 'lucide-react';

export interface BottomSheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  icon?: ReactNode;
  size?: 'md' | 'lg';
  children: ReactNode;
  footer?: ReactNode;
}

/**
 * Glassmorphic Bottom Sheet on mobile + Glassmorphic centered Modal on desktop.
 * Rendered in a document.body portal so parent stacking contexts never let mobile nav overlap it.
 */
export function BottomSheet({
  open,
  onClose,
  title,
  subtitle,
  icon,
  size = 'md',
  children,
  footer,
}: BottomSheetProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const content = (
    <AnimatePresence>
      {open && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-labelledby="synergy-sheet-title"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
          className="fixed inset-0 z-[70] bg-[#0A0A0A]/45 backdrop-blur-[3px] flex items-end sm:items-center justify-center sm:p-4"
        >
          <motion.div
            initial={{ y: 36, opacity: 0.9, scale: 0.98 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: 36, opacity: 0, scale: 0.98 }}
            transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
            className={`w-full ${
              size === 'lg' ? 'sm:max-w-xl' : 'sm:max-w-md'
            } max-h-[90vh] flex flex-col glass-surface rounded-t-[24px] sm:rounded-2xl p-5 sm:p-6 pb-8 sm:pb-6 gap-4 sm:gap-5 relative overflow-hidden`}
          >
            {/* Subtle yellow orb inside frosted sheet so glass stays vibrant */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-16 -right-16 w-40 h-40 rounded-full bg-[#FFC20E]/20 blur-2xl"
            />

            {/* Mobile sheet handle */}
            <div className="sm:hidden flex justify-center -mt-1 -mb-1 shrink-0" aria-hidden="true">
              <span className="w-10 h-1 rounded-full bg-[#0A0A0A]/20" />
            </div>

            <div className="relative z-10 flex items-start justify-between gap-4 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                {icon && (
                  <span className="w-11 h-11 rounded-full bg-[#FFC20E] text-[#0A0A0A] flex items-center justify-center shrink-0 shadow-xs">
                    {icon}
                  </span>
                )}
                <div className="min-w-0">
                  <h2
                    id="synergy-sheet-title"
                    className="text-lg font-extrabold text-[#0A0A0A] leading-tight"
                  >
                    {title}
                  </h2>
                  {subtitle && (
                    <p className="text-xs font-medium text-[#5C5C5C] mt-0.5">{subtitle}</p>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label={`Close ${title}`}
                className="min-h-[44px] min-w-[44px] -mr-2 -mt-1 rounded-full flex items-center justify-center text-[#0A0A0A] hover:bg-[#0A0A0A]/10 transition-colors shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0A0A0A]"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <div className="relative z-10 flex-1 min-h-0 overflow-y-auto overflow-x-hidden pr-0.5">
              {children}
            </div>

            {footer && (
              <div className="relative z-10 flex items-center justify-end gap-2.5 pt-1 shrink-0">
                {footer}
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );

  if (typeof document === 'undefined') return content;
  return createPortal(content, document.body);
}
