import React, { useState } from 'react';
import { History, RotateCcw, X } from 'lucide-react';
import type { PackingTemplate } from '../../types/synergy';

interface PackingVersionHistoryModalProps {
  open: boolean;
  template: PackingTemplate;
  canEdit: boolean;
  onClose: () => void;
  onRestore: (versionId: string) => Promise<void>;
}

export function PackingVersionHistoryModal({
  open,
  template,
  canEdit,
  onClose,
  onRestore,
}: PackingVersionHistoryModalProps) {
  const [restoringId, setRestoringId] = useState<string | null>(null);

  if (!open) return null;

  const formatDate = (iso: string) => {
    try {
      return new Intl.DateTimeFormat('en-NG', {
        dateStyle: 'medium',
        timeStyle: 'short',
      }).format(new Date(iso));
    } catch {
      return iso;
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-[#0A0A0A]/60 p-0 md:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Packing list version history"
    >
      <div className="w-full max-w-xl max-h-[88vh] flex flex-col rounded-t-3xl md:rounded-3xl bg-[#FAFAF7] border border-[#0A0A0A]/12 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between gap-3 px-5 py-4 bg-[#0A0A0A] text-white shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <History className="w-5 h-5 text-[#FFC20E] shrink-0" />
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#FFC20E]">
                Version history
              </p>
              <h2 className="font-display text-base font-extrabold truncate">{template.title}</h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close version history"
            className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-3">
          {template.versionHistory.length === 0 ? (
            <p className="text-sm text-[#5C5C5C] text-center py-6">No version history yet.</p>
          ) : (
            template.versionHistory.map((ver, idx) => (
              <div
                key={ver.id}
                className="rounded-2xl bg-white border border-[#0A0A0A]/12 p-4 flex items-start justify-between gap-3"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="px-2 py-0.5 rounded-md bg-[#0A0A0A] text-[#FFC20E] text-[11px] font-extrabold tabular-nums">
                      v{ver.versionNumber}
                    </span>
                    {idx === 0 && (
                      <span className="text-[11px] font-extrabold text-emerald-700 uppercase tracking-wide">
                        Current
                      </span>
                    )}
                    <span className="text-xs font-bold text-[#0A0A0A]">{ver.actorName}</span>
                  </div>
                  <p className="text-xs font-semibold text-[#262626]">{ver.summary}</p>
                  <p className="text-[11px] text-[#737373] tabular-nums">
                    {formatDate(ver.atIso)} · {ver.snapshot.items.length} item
                    {ver.snapshot.items.length === 1 ? '' : 's'}
                    {ver.snapshot.doNotBring.length > 0
                      ? ` · ${ver.snapshot.doNotBring.length} do-not-bring`
                      : ''}
                  </p>
                </div>

                {canEdit && idx > 0 && (
                  <button
                    type="button"
                    disabled={restoringId !== null}
                    onClick={async () => {
                      setRestoringId(ver.id);
                      try {
                        await onRestore(ver.id);
                        onClose();
                      } finally {
                        setRestoringId(null);
                      }
                    }}
                    className="shrink-0 inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-xl bg-[#FAFAF7] border border-[#0A0A0A]/15 text-xs font-extrabold text-[#0A0A0A] hover:bg-[#FFC20E] hover:border-[#0A0A0A] transition-colors disabled:opacity-50"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>{restoringId === ver.id ? 'Restoring...' : 'Restore'}</span>
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
