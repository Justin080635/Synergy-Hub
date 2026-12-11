import React, { useState } from 'react';
import { CheckCircle2, RotateCcw } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { formatShortDate } from '../../domain/actionPoints';

interface PendingVerificationBannerProps {
  compact?: boolean;
}

export function PendingVerificationBanner({ compact = false }: PendingVerificationBannerProps) {
  const { pendingVerificationItems, respondToActionVerification } = useAuth();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [reopeningId, setReopeningId] = useState<string | null>(null);
  const [reopenNote, setReopenNote] = useState('');

  if (pendingVerificationItems.length === 0) return null;

  const visibleItems = compact
    ? pendingVerificationItems.slice(0, 2)
    : pendingVerificationItems;

  return (
    <div
      className="space-y-2.5"
      data-testid="pending-verification-banner"
    >
      {visibleItems.map((item) => {
        const isBusy = busyId === item.id;
        const isReopening = reopeningId === item.id;
        const shortIssue =
          item.equipmentTag
            ? `${item.equipmentTag} issue`
            : item.text.length > 68
              ? `${item.text.slice(0, 65)}...`
              : item.text;

        return (
          <div
            key={item.id}
            data-testid={`verify-prompt-${item.id}`}
            className="rounded-[16px] bg-[#FFF8E1] border border-[#FFC20E] px-4 py-3.5 shadow-[0_2px_10px_rgba(10,10,10,0.04)]"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1 min-w-0">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#7A5900]">
                  Quick check-in · Marked Done {item.doneAtIso ? formatShortDate(item.doneAtIso) : 'recently'}
                </p>
                <p className="text-sm font-extrabold text-[#0A0A0A] leading-snug">
                  Was the {shortIssue} fixed?
                </p>
                {item.resolutionNote && (
                  <p className="text-xs text-[#525252] leading-relaxed">
                    Leader note: {item.resolutionNote}
                  </p>
                )}
              </div>

              {!isReopening && (
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={async () => {
                      setBusyId(item.id);
                      await respondToActionVerification(item.id, true);
                      setBusyId(null);
                    }}
                    data-testid={`verify-yes-${item.id}`}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[11px] bg-[#0A0A0A] text-[#FFC20E] text-xs font-bold hover:bg-[#1F1F1F] transition-colors disabled:opacity-50"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Yes, fixed
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => {
                      setReopeningId(item.id);
                      setReopenNote('');
                    }}
                    data-testid={`verify-still-${item.id}`}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[11px] bg-white border border-[#D8C589] text-[#0A0A0A] text-xs font-bold hover:bg-[#FFFDF5] transition-colors disabled:opacity-50"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Still happening
                  </button>
                </div>
              )}
            </div>

            {isReopening && (
              <div className="mt-3 pt-3 border-t border-[#F0D98E] flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                <input
                  type="text"
                  value={reopenNote}
                  onChange={(e) => setReopenNote(e.target.value)}
                  placeholder="Optional: what happened at the last service?"
                  className="flex-1 rounded-[10px] border border-[#E2CE8A] bg-white px-3 py-1.5 text-xs text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
                />
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setReopeningId(null)}
                    className="px-3 py-1.5 rounded-[10px] text-xs font-semibold text-[#5C5C5C] hover:text-[#0A0A0A]"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={async () => {
                      setBusyId(item.id);
                      await respondToActionVerification(item.id, false, reopenNote);
                      setBusyId(null);
                      setReopeningId(null);
                    }}
                    data-testid={`verify-reopen-confirm-${item.id}`}
                    className="px-3.5 py-1.5 rounded-[10px] bg-[#B91C1C] text-white text-xs font-bold hover:bg-[#991B1B] transition-colors"
                  >
                    Reopen &amp; raise priority
                  </button>
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
