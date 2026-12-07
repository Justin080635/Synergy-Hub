import React, { useEffect } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AlertCircle, CheckCircle2, X } from 'lucide-react';

export interface ToastProps {
  message: string | null;
  type: 'success' | 'error';
  onDismiss: () => void;
  autoDismissMs?: number;
}

/**
 * Frosted glass floating toast banner with warm confirmations and clear actionable error copy.
 */
export function Toast({
  message,
  type,
  onDismiss,
  autoDismissMs = 5500,
}: ToastProps) {
  useEffect(() => {
    if (!message || type === 'error') return;
    const timer = window.setTimeout(onDismiss, autoDismissMs);
    return () => window.clearTimeout(timer);
  }, [autoDismissMs, message, onDismiss, type]);

  return (
    <AnimatePresence>
      {message && (
        <motion.div
          role={type === 'error' ? 'alert' : 'status'}
          initial={{ opacity: 0, y: -14, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -10, scale: 0.97 }}
          transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
          className="fixed top-[62px] lg:top-[76px] left-4 right-4 sm:left-auto sm:right-6 sm:max-w-md z-40 pointer-events-auto"
        >
          <div
            className={`glass-surface rounded-2xl px-4 py-3.5 flex items-center justify-between gap-3 ${
              type === 'success'
                ? 'ring-1 ring-[#16A34A]/30'
                : 'ring-1 ring-[#DC2626]/35'
            }`}
          >
            <div className="flex items-center gap-3 min-w-0">
              <span
                className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${
                  type === 'success'
                    ? 'bg-[#DCFCE7] text-[#16A34A]'
                    : 'bg-[#FEE2E2] text-[#DC2626]'
                }`}
                aria-hidden="true"
              >
                {type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4" />
                ) : (
                  <AlertCircle className="w-4 h-4" />
                )}
              </span>
              <span className="text-sm font-semibold text-[#0A0A0A] leading-snug">
                {message}
              </span>
            </div>

            <button
              type="button"
              onClick={onDismiss}
              aria-label="Dismiss notification"
              className="min-h-[36px] min-w-[36px] rounded-full flex items-center justify-center text-[#5C5C5C] hover:text-[#0A0A0A] hover:bg-[#0A0A0A]/5 transition-colors shrink-0"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
