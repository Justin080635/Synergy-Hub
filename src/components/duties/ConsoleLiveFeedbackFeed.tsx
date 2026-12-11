import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Eye,
  Radio,
} from 'lucide-react';
import { Card, EmptyState } from '../ui';
import { useAuth } from '../../context/AuthContext';
import {
  canRespondToLiveFeedback,
  canViewLiveFeedbackFeed,
  formatFriendlyDateShort,
} from '../../domain/dutyPipeline';
import type { LiveFeedbackStatus } from '../../types/synergy';

interface ConsoleLiveFeedbackFeedProps {
  compact?: boolean;
  onOpenFullFeed?: () => void;
}

export const ConsoleLiveFeedbackFeed: React.FC<ConsoleLiveFeedbackFeedProps> = ({
  compact = false,
  onOpenFullFeed,
}) => {
  const { profile, liveFeedbackItems, updateLiveFeedbackStatus } = useAuth();
  const [statusFilter, setStatusFilter] = useState<'all' | 'open' | 'fixed'>('all');
  const [busyId, setBusyId] = useState<string | null>(null);

  const canView = canViewLiveFeedbackFeed(profile);
  const canRespond = canRespondToLiveFeedback(profile);

  const filtered = useMemo(() => {
    const base = [...liveFeedbackItems].sort((a, b) =>
      b.createdAtIso.localeCompare(a.createdAtIso),
    );
    if (statusFilter === 'open') return base.filter((i) => i.status !== 'fixed');
    if (statusFilter === 'fixed') return base.filter((i) => i.status === 'fixed');
    return base;
  }, [liveFeedbackItems, statusFilter]);

  const displayed = compact ? filtered.slice(0, 4) : filtered;

  const summary = useMemo(() => {
    const open = liveFeedbackItems.filter((i) => i.status !== 'fixed').length;
    const fixed = liveFeedbackItems.filter((i) => i.status === 'fixed').length;
    const counts = new Map<string, number>();
    for (const item of liveFeedbackItems) {
      counts.set(item.label, (counts.get(item.label) ?? 0) + 1);
    }
    const topRecurring = Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3);
    return { open, fixed, total: liveFeedbackItems.length, topRecurring };
  }, [liveFeedbackItems]);

  if (!canView) return null;

  const handleStatusChange = async (id: string, status: LiveFeedbackStatus) => {
    setBusyId(id);
    try {
      await updateLiveFeedbackStatus(id, status);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <Card className="p-5 space-y-4" data-testid="console-live-feedback-feed">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-[#0A0A0A] flex items-center gap-2">
            <Radio className="w-4 h-4 text-[#0A0A0A]" />
            Live QC Feedback Feed
          </h3>
          <p className="text-xs text-[#5C5C5C] mt-0.5">
            {summary.open} open · {summary.fixed} fixed · {summary.total} logged for post-service
            report
          </p>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          {!compact &&
            (['all', 'open', 'fixed'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setStatusFilter(tab)}
                className={`min-h-[36px] px-3 rounded-xl text-xs font-semibold capitalize whitespace-nowrap ${
                  statusFilter === tab
                    ? 'bg-[#0A0A0A] text-white'
                    : 'bg-[#F3F3EE] text-[#5C5C5C] hover:text-[#0A0A0A]'
                }`}
              >
                {tab}
              </button>
            ))}
          {compact && onOpenFullFeed && (
            <button
              type="button"
              onClick={onOpenFullFeed}
              className="text-xs font-semibold text-[#0A0A0A] hover:underline whitespace-nowrap"
            >
              Open full feed
            </button>
          )}
        </div>
      </div>

      {/* Recurring issues summary for post-service report */}
      {!compact && summary.topRecurring.length > 0 && (
        <div className="rounded-xl bg-[#FAFAF7] border border-black/10 px-3.5 py-2.5 text-xs text-[#5C5C5C] flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="font-semibold text-[#0A0A0A]">Recurring this cycle:</span>
          {summary.topRecurring.map(([label, count]) => (
            <span key={label}>
              {label} ({count})
            </span>
          ))}
        </div>
      )}

      {displayed.length === 0 ? (
        <EmptyState
          illustration="checklist"
          title="No live QC alerts right now"
          description="When Online or Onsite QC listeners flag audio or stream issues during service, they appear here in real time."
        />
      ) : (
        <div className="divide-y divide-black/10">
          {displayed.map((item) => {
            const isBusy = busyId === item.id;
            return (
              <div
                key={item.id}
                data-testid={`live-feedback-row-${item.id}`}
                className="py-3.5 first:pt-1 last:pb-1 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    {item.status === 'fixed' ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    ) : (
                      <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                    )}
                    <span className="text-sm font-semibold text-[#0A0A0A]">{item.label}</span>
                    <span className="text-xs text-[#5C5C5C]">
                      {item.mode === 'online' ? 'Online QC' : 'Onsite QC'} · {item.timecodeLabel}
                    </span>
                  </div>
                  <p className="text-xs text-[#5C5C5C]">
                    {item.senderName} · {item.serviceName} ({formatFriendlyDateShort(item.date)})
                    {item.note ? ` — "${item.note}"` : ''}
                  </p>
                  {item.status === 'fixed' && item.fixedByName && (
                    <p className="text-xs text-emerald-700 font-medium">
                      Fixed by {item.fixedByName}
                    </p>
                  )}
                  {item.status === 'seen' && item.seenByName && (
                    <p className="text-xs text-amber-700 font-medium">
                      Seen by {item.seenByName}
                    </p>
                  )}
                </div>

                {canRespond ? (
                  <div className="flex items-center gap-2 shrink-0">
                    {item.status === 'sent' && (
                      <button
                        type="button"
                        data-testid={`feedback-seen-${item.id}`}
                        disabled={isBusy}
                        onClick={() => void handleStatusChange(item.id, 'seen')}
                        className="min-h-[40px] px-3.5 rounded-xl border border-black/15 bg-white text-xs font-semibold text-[#0A0A0A] hover:bg-black/5 flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        Seen
                      </button>
                    )}
                    {item.status !== 'fixed' ? (
                      <button
                        type="button"
                        data-testid={`feedback-fixed-${item.id}`}
                        disabled={isBusy}
                        onClick={() => void handleStatusChange(item.id, 'fixed')}
                        className="min-h-[40px] px-3.5 rounded-xl bg-[#0A0A0A] text-white text-xs font-semibold hover:bg-black/85 flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <Check className="w-3.5 h-3.5" />
                        Fixed
                      </button>
                    ) : (
                      <span className="text-xs font-semibold text-emerald-700 px-2">
                        Resolved
                      </span>
                    )}
                  </div>
                ) : (
                  <span
                    className={`text-xs font-semibold shrink-0 ${
                      item.status === 'fixed'
                        ? 'text-emerald-700'
                        : item.status === 'seen'
                          ? 'text-amber-700'
                          : 'text-[#5C5C5C]'
                    }`}
                  >
                    {item.status === 'fixed'
                      ? 'Fixed'
                      : item.status === 'seen'
                        ? 'Seen'
                        : 'Pending'}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
};
