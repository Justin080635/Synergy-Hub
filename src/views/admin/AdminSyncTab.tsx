import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  HelpCircle,
  SlidersHorizontal,
  ThumbsDown,
  ThumbsUp,
} from 'lucide-react';
import { Button, Card, Chip, EmptyState, UnitBadge } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { ROLE_LABELS, getUnitName } from '../../domain/permissions';
import { MAX_SYNC_DAILY_LIMIT, MIN_SYNC_DAILY_LIMIT } from '../../domain/syncRetrieval';
import { AdminSyncDiagnosticsPanel } from './AdminSyncDiagnosticsPanel';

export function AdminSyncTab() {
  const {
    profile,
    units,
    syncDailyLimit,
    syncFeedback,
    syncUnanswered,
    updateSyncDailyLimit,
    resolveSyncUnanswered,
  } = useAuth();

  const [limitInput, setLimitInput] = useState(String(syncDailyLimit));
  const [savingLimit, setSavingLimit] = useState(false);

  useEffect(() => {
    setLimitInput(String(syncDailyLimit));
  }, [syncDailyLimit]);

  if (!profile) return null;

  const isAdmin = profile.role === 'admin';
  const openUnanswered = syncUnanswered.filter((u) => !u.resolved);
  const upCount = syncFeedback.filter((f) => f.rating === 'up').length;
  const downCount = syncFeedback.filter((f) => f.rating === 'down').length;

  const handleSaveLimit = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = Number(limitInput);
    if (!Number.isFinite(parsed)) return;
    setSavingLimit(true);
    try {
      await updateSyncDailyLimit(parsed);
    } finally {
      setSavingLimit(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Temporary Admin-Only Diagnostics Panel (remove later) */}
      {isAdmin && <AdminSyncDiagnosticsPanel />}

      {/* Top Row: Rate Limit Control + Summary Metrics */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <Card className="lg:col-span-2 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#FFF4CC] text-[#0A0A0A] flex items-center justify-center shrink-0">
                <SlidersHorizontal className="w-5 h-5" aria-hidden="true" />
              </div>
              <div>
                <h3 className="font-display text-base font-extrabold text-[#0A0A0A]">
                  Daily message limit per member
                </h3>
                <p className="text-xs text-[#5C5C5C]">
                  Keeps Sync fast and cost-friendly. Resets every midnight (Africa/Lagos).
                </p>
              </div>
            </div>
            <Chip tone="yellow">{syncDailyLimit} / day</Chip>
          </div>

          <form
            onSubmit={handleSaveLimit}
            className="flex flex-col sm:flex-row sm:items-end gap-3 pt-1"
          >
            <div className="flex-1 max-w-[220px]">
              <label
                htmlFor="sync-daily-limit-input"
                className="block text-xs font-bold text-[#0A0A0A] mb-1.5"
              >
                Messages per user ({MIN_SYNC_DAILY_LIMIT}–{MAX_SYNC_DAILY_LIMIT})
              </label>
              <input
                id="sync-daily-limit-input"
                type="number"
                min={MIN_SYNC_DAILY_LIMIT}
                max={MAX_SYNC_DAILY_LIMIT}
                value={limitInput}
                disabled={!isAdmin || savingLimit}
                onChange={(e) => setLimitInput(e.target.value)}
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#FAFAF7] border border-[#0A0A0A]/12 text-sm font-bold text-[#0A0A0A] tabular-nums focus:outline-none focus:border-[#0A0A0A] focus:ring-2 focus:ring-[#FFC20E]/50 disabled:opacity-60"
              />
            </div>

            {isAdmin ? (
              <Button type="submit" variant="primary" size="md" loading={savingLimit}>
                Save limit
              </Button>
            ) : (
              <p className="text-xs text-[#5C5C5C] pb-2.5">
                Only Admins can edit the daily rate limit.
              </p>
            )}
          </form>
        </Card>

        <Card className="flex flex-col justify-between space-y-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-[#5C5C5C]">
              Sync Quality Snapshot
            </p>
            <div className="mt-3 grid grid-cols-2 gap-3">
              <div className="p-3 rounded-xl bg-[#FAFAF7]">
                <p className="text-xs font-medium text-[#5C5C5C]">Helpful</p>
                <p className="font-display text-2xl font-extrabold text-[#16A34A] tabular-nums mt-0.5">
                  {upCount}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-[#FAFAF7]">
                <p className="text-xs font-medium text-[#5C5C5C]">Needs work</p>
                <p className="font-display text-2xl font-extrabold text-[#0A0A0A] tabular-nums mt-0.5">
                  {downCount}
                </p>
              </div>
            </div>
          </div>
          <p className="text-xs text-[#5C5C5C]">
            {openUnanswered.length} unanswered{' '}
            {openUnanswered.length === 1 ? 'question' : 'questions'} waiting for info to be
            added to SOPs or rosters.
          </p>
        </Card>
      </div>

      {/* Unanswered Questions Queue */}
      <Card className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <HelpCircle className="w-5 h-5 text-[#0A0A0A]" aria-hidden="true" />
            <div>
              <h3 className="font-display text-base font-extrabold text-[#0A0A0A]">
                Unanswered questions
              </h3>
              <p className="text-xs text-[#5C5C5C]">
                Questions Sync couldn&apos;t answer from stored data — add the missing details
                to SOPs, rules, or rosters.
              </p>
            </div>
          </div>
          <Chip tone={openUnanswered.length > 0 ? 'yellow' : 'neutral'}>
            {openUnanswered.length} open
          </Chip>
        </div>

        {syncUnanswered.length === 0 ? (
          <EmptyState
            illustration="calm"
            title="No unanswered questions yet"
            description="Whenever a team member asks Sync something missing from your SOPs or rosters, it will appear here."
          />
        ) : (
          <div className="space-y-3">
            {syncUnanswered.map((item) => (
              <div
                key={item.id}
                className={`p-4 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                  item.resolved
                    ? 'bg-[#FAFAF7]/70 border-[#0A0A0A]/6 opacity-75'
                    : 'bg-[#FAFAF7] border-[#0A0A0A]/10'
                }`}
              >
                <div className="space-y-1.5 min-w-0">
                  <p className="text-sm font-bold text-[#0A0A0A] leading-snug">
                    &ldquo;{item.question}&rdquo;
                  </p>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[#5C5C5C]">
                    <span className="font-semibold text-[#0A0A0A]">{item.userName}</span>
                    <span>·</span>
                    <span>{ROLE_LABELS[item.userRole]}</span>
                    {item.unitId && (
                      <UnitBadge
                        unitId={item.unitId}
                        label={getUnitName(item.unitId, units)}
                        size="sm"
                      />
                    )}
                    {item.resolved && (
                      <Chip tone="success" icon={<CheckCircle2 className="w-3 h-3" />}>
                        Addressed
                      </Chip>
                    )}
                  </div>
                </div>

                <Button
                  variant={item.resolved ? 'outlined' : 'secondary'}
                  size="sm"
                  onClick={() => void resolveSyncUnanswered(item.id, !item.resolved)}
                >
                  {item.resolved ? 'Reopen' : 'Mark addressed'}
                </Button>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Thumbs Up / Thumbs Down Feedback Review */}
      <Card className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-base font-extrabold text-[#0A0A0A]">
              Recent answer ratings
            </h3>
            <p className="text-xs text-[#5C5C5C]">
              Thumbs up and thumbs down feedback submitted inside Sync chat.
            </p>
          </div>
          <Chip tone="neutral">{syncFeedback.length} total</Chip>
        </div>

        {syncFeedback.length === 0 ? (
          <EmptyState
            illustration="calm"
            title="No ratings submitted yet"
            description="Ratings from team members tapping thumbs up or thumbs down on Sync answers appear here."
          />
        ) : (
          <div className="space-y-3">
            {syncFeedback.map((fb) => (
              <div
                key={fb.id}
                className="p-4 rounded-2xl bg-[#FAFAF7] border border-[#0A0A0A]/8 space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold ${
                        fb.rating === 'up'
                          ? 'bg-[#DCFCE7] text-[#166534]'
                          : 'bg-[#FEE2E2] text-[#991B1B]'
                      }`}
                    >
                      {fb.rating === 'up' ? (
                        <ThumbsUp className="w-3 h-3" aria-hidden="true" />
                      ) : (
                        <ThumbsDown className="w-3 h-3" aria-hidden="true" />
                      )}
                      {fb.rating === 'up' ? 'Helpful' : 'Not helpful'}
                    </span>
                    <span className="text-xs font-bold text-[#0A0A0A]">{fb.userName}</span>
                    {fb.unitId && (
                      <UnitBadge
                        unitId={fb.unitId}
                        label={getUnitName(fb.unitId, units)}
                        size="sm"
                      />
                    )}
                  </div>
                </div>
                <p className="text-sm font-bold text-[#0A0A0A]">Q: {fb.question}</p>
                <p className="text-xs text-[#5C5C5C] leading-relaxed line-clamp-3">
                  A: {fb.answer}
                </p>
                {fb.sourceLabels.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {fb.sourceLabels.map((lbl, idx) => (
                      <Chip key={idx} tone="yellow">
                        {lbl}
                      </Chip>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
