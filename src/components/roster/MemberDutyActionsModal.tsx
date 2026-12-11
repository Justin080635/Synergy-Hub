import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  ArrowLeftRight,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Shield,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  ROSTER_EVENT_TYPE_LABELS,
  canRespondToRosterEntry,
  extractLinkedSopSteps,
  filterQualifiedSwapPeers,
  resolveDutyRoleForEntry,
} from '../../domain/rosterRoles';
import type { DutyConfirmationStatus, RosterEntry } from '../../types/synergy';
import { Avatar, BottomSheet, Button, Chip } from '../ui';

export function DutyStatusChip({
  status,
  className = '',
}: {
  status?: DutyConfirmationStatus;
  className?: string;
}) {
  if (status === 'confirmed') {
    return (
      <Chip
        tone="success"
        icon={<CheckCircle2 className="w-3 h-3" aria-hidden="true" />}
        className={className}
      >
        Confirmed
      </Chip>
    );
  }
  if (status === 'declined') {
    return (
      <Chip
        tone="danger"
        icon={<XCircle className="w-3 h-3" aria-hidden="true" />}
        className={className}
      >
        Declined
      </Chip>
    );
  }
  return (
    <Chip
      tone="accent"
      icon={<Clock className="w-3 h-3" aria-hidden="true" />}
      className={className}
    >
      Awaiting confirmation
    </Chip>
  );
}

export interface MemberDutyPanelProps {
  entry: RosterEntry;
  /** Compact mode collapses linked SOP steps behind a toggle by default (e.g. inside Roster list). */
  defaultExpandSop?: boolean;
  /** Render slightly tighter chrome when inside a dark hero or card. */
  variant?: 'card' | 'inline';
  /** Hide event-type and backup chips when parent card already displays them. */
  hideDuplicateMeta?: boolean;
}

export function MemberDutyPanel({
  entry,
  defaultExpandSop = true,
  variant = 'card',
  hideDuplicateMeta = false,
}: MemberDutyPanelProps) {
  const {
    profile,
    dutyRoles,
    sops,
    directory,
    memberDetailsByUid,
    rosterEntries,
    dutySwaps,
    respondToDutyAssignment,
    requestDutySwap,
  } = useAuth();

  const [sopExpanded, setSopExpanded] = useState(defaultExpandSop);
  const [submittingConfirm, setSubmittingConfirm] = useState(false);

  // Decline modal state
  const [declineOpen, setDeclineOpen] = useState(false);
  const [declineReason, setDeclineReason] = useState('');
  const [submittingDecline, setSubmittingDecline] = useState(false);

  // Swap modal state
  const [swapOpen, setSwapOpen] = useState(false);
  const [swapTargetUid, setSwapTargetUid] = useState('');
  const [swapReason, setSwapReason] = useState('');
  const [submittingSwap, setSubmittingSwap] = useState(false);

  const matchedRole = useMemo(
    () => resolveDutyRoleForEntry(entry, dutyRoles),
    [entry, dutyRoles],
  );

  const linkedSop = useMemo(() => {
    if (matchedRole?.linkedSopId) {
      const exact = sops.find((s) => s.id === matchedRole.linkedSopId);
      if (exact) return exact;
    }
    return (
      sops.find((s) => s.unitId === entry.unitId) ??
      sops.find((s) => s.unitId === 'all') ??
      null
    );
  }, [matchedRole, sops, entry.unitId]);

  const sopSteps = useMemo(
    () => extractLinkedSopSteps(linkedSop, matchedRole?.linkedSopSection),
    [linkedSop, matchedRole],
  );

  const pendingSwap = useMemo(
    () =>
      dutySwaps.find(
        (s) => s.rosterEntryId === entry.id && s.status === 'pending',
      ) ?? null,
    [dutySwaps, entry.id],
  );

  const qualifiedPeers = useMemo(() => {
    if (!profile) return [];
    return filterQualifiedSwapPeers({
      entry,
      dutyRole: matchedRole,
      currentUid: profile.uid,
      members: directory,
      memberDetailsByUid,
      rosterEntries,
    });
  }, [
    profile,
    entry,
    matchedRole,
    directory,
    memberDetailsByUid,
    rosterEntries,
  ]);

  const canRespond = profile
    ? canRespondToRosterEntry(
        entry,
        profile.uid,
        profile.role,
        profile.unitConfirmed,
      )
    : false;

  const eventLabel = ROSTER_EVENT_TYPE_LABELS[entry.eventType ?? 'service'];
  const status: DutyConfirmationStatus = entry.confirmationStatus ?? 'pending';

  const handleConfirm = async () => {
    setSubmittingConfirm(true);
    try {
      await respondToDutyAssignment(entry.id, 'confirmed');
    } finally {
      setSubmittingConfirm(false);
    }
  };

  const handleDeclineSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!declineReason.trim()) return;
    setSubmittingDecline(true);
    try {
      const ok = await respondToDutyAssignment(
        entry.id,
        'declined',
        declineReason.trim(),
      );
      if (ok) {
        setDeclineOpen(false);
        setDeclineReason('');
      }
    } finally {
      setSubmittingDecline(false);
    }
  };

  const handleSwapSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const target = qualifiedPeers.find((p) => p.member.uid === swapTargetUid);
    if (!target) return;
    setSubmittingSwap(true);
    try {
      const ok = await requestDutySwap({
        rosterEntryId: entry.id,
        targetUserId: target.member.uid,
        targetUserName: target.member.displayName,
        reason: swapReason.trim() || 'Schedule conflict',
      });
      if (ok) {
        setSwapOpen(false);
        setSwapTargetUid('');
        setSwapReason('');
      }
    } finally {
      setSubmittingSwap(false);
    }
  };

  return (
    <div
      className={
        variant === 'card'
          ? 'space-y-3 pt-3 border-t border-black/8'
          : 'space-y-2.5 pt-2.5 border-t border-black/8'
      }
    >
      {/* Metadata row: Event Type, Confirmation Status, Backup */}
      <div className="flex flex-wrap items-center gap-1.5">
        {!hideDuplicateMeta && <Chip tone="neutral">{eventLabel}</Chip>}
        <DutyStatusChip status={status} />
        {!hideDuplicateMeta && entry.backupUserName && (
          <Chip
            tone="neutral"
            icon={<Shield className="w-3 h-3" aria-hidden="true" />}
          >
            Backup: {entry.backupUserName}
          </Chip>
        )}
      </div>

      {/* Decline reason note */}
      {status === 'declined' && entry.declineReason && (
        <div className="rounded-xl bg-[#FEF2F2] border border-[#DC2626]/20 px-3 py-2 flex items-start gap-2 text-xs text-[#991B1B]">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <span className="font-bold">Declined:</span>{' '}
            <span>{entry.declineReason}</span>
            <p className="text-[11px] text-[#991B1B]/80 mt-0.5">
              Your unit head was notified with available backup options.
            </p>
          </div>
        </div>
      )}

      {/* Pending swap notice */}
      {pendingSwap && (
        <div className="rounded-xl bg-[#FFF4CC] border border-[#FFC20E] px-3 py-2 flex items-center gap-2 text-xs text-[#0A0A0A]">
          <ArrowLeftRight className="w-4 h-4 shrink-0" aria-hidden="true" />
          <div className="min-w-0">
            <span className="font-bold">Swap requested</span> with{' '}
            <span className="font-bold">{pendingSwap.targetUserName}</span> — waiting for Unit Head approval.
          </div>
        </div>
      )}

      {/* Linked SOP Steps */}
      {linkedSop && sopSteps.length > 0 && (
        <div className="rounded-2xl bg-[#FAFAF7] border border-black/8 overflow-hidden">
          <button
            type="button"
            onClick={() => setSopExpanded((v) => !v)}
            className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-black/3 transition-colors"
          >
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-6 h-6 rounded-full bg-[#FFC20E] text-[#0A0A0A] inline-flex items-center justify-center shrink-0">
                <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="text-xs font-extrabold text-[#0A0A0A] truncate">
                  {matchedRole?.linkedSopSection
                    ? `SOP Steps · ${matchedRole.linkedSopSection}`
                    : `SOP Steps · ${linkedSop.title}`}
                </p>
                <p className="text-[11px] font-medium text-[#5C5C5C] truncate">
                  {linkedSop.title} ({linkedSop.version}) · {sopSteps.length} steps
                </p>
              </div>
            </div>
            {sopExpanded ? (
              <ChevronUp className="w-4 h-4 text-[#5C5C5C] shrink-0" aria-hidden="true" />
            ) : (
              <ChevronDown className="w-4 h-4 text-[#5C5C5C] shrink-0" aria-hidden="true" />
            )}
          </button>

          {sopExpanded && (
            <ol className="px-3.5 pb-3 pt-1 space-y-1.5 border-t border-black/6">
              {sopSteps.slice(0, 6).map((step, idx) => (
                <li
                  key={`${entry.id}-sop-${idx}`}
                  className="flex items-start gap-2 text-xs text-[#0A0A0A]"
                >
                  <span className="w-5 h-5 rounded-full bg-[#0A0A0A] text-[#FFC20E] text-[10px] font-extrabold inline-flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
                    {idx + 1}
                  </span>
                  <span className="font-medium leading-relaxed">{step}</span>
                </li>
              ))}
            </ol>
          )}
        </div>
      )}

      {/* Member Actions: Confirm / Decline / Request Swap */}
      {canRespond && (
        <div className="flex flex-wrap items-center gap-2 pt-0.5">
          {status !== 'confirmed' && (
            <Button
              type="button"
              variant="primary"
              size="sm"
              loading={submittingConfirm}
              loadingLabel="Confirming..."
              onClick={handleConfirm}
              leftIcon={<Check className="w-3.5 h-3.5" aria-hidden="true" />}
              data-testid={`confirm-duty-btn-${entry.id}`}
            >
              Confirm duty
            </Button>
          )}

          {status !== 'declined' && (
            <Button
              type="button"
              variant="outlined"
              size="sm"
              onClick={() => setDeclineOpen(true)}
              leftIcon={<XCircle className="w-3.5 h-3.5" aria-hidden="true" />}
              data-testid={`decline-duty-btn-${entry.id}`}
            >
              Decline
            </Button>
          )}

          {!pendingSwap && (
            <Button
              type="button"
              variant="tertiary"
              size="sm"
              onClick={() => {
                setSwapTargetUid(qualifiedPeers[0]?.member.uid ?? '');
                setSwapOpen(true);
              }}
              leftIcon={<ArrowLeftRight className="w-3.5 h-3.5" aria-hidden="true" />}
              data-testid={`request-swap-btn-${entry.id}`}
            >
              Request swap
            </Button>
          )}
        </div>
      )}

      {/* Decline & Swap BottomSheets portaled to document.body so Carousel/Card transforms never clip them */}
      {typeof document !== 'undefined' &&
        createPortal(
          <>
            <BottomSheet
              open={declineOpen}
              onClose={() => setDeclineOpen(false)}
              title="Decline duty"
              subtitle={`${entry.dutyRole} · ${entry.serviceName} (${entry.date})`}
              icon={<XCircle className="w-5 h-5" aria-hidden="true" />}
              footer={
                <>
                  <Button
                    type="button"
                    variant="outlined"
                    size="sm"
                    onClick={() => setDeclineOpen(false)}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    form={`decline-form-${entry.id}`}
                    variant="danger"
                    size="sm"
                    loading={submittingDecline}
                    loadingLabel="Sending..."
                    disabled={!declineReason.trim()}
                  >
                    Confirm decline
                  </Button>
                </>
              }
            >
              <form
                id={`decline-form-${entry.id}`}
                onSubmit={handleDeclineSubmit}
                className="space-y-3"
              >
                <p className="text-xs font-medium text-[#5C5C5C] leading-relaxed">
                  Let your unit head know why you cannot serve this role. They will be notified immediately along with suggested available backups.
                </p>
                <label className="block space-y-1">
                  <span className="text-xs font-bold text-[#0A0A0A]">Reason</span>
                  <textarea
                    rows={3}
                    required
                    value={declineReason}
                    onChange={(e) => setDeclineReason(e.target.value)}
                    placeholder="e.g. Travelling out of town, exam clash, or feeling unwell"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-black/15 text-sm font-medium text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
                  />
                </label>
              </form>
            </BottomSheet>

            <BottomSheet
              open={swapOpen}
              onClose={() => setSwapOpen(false)}
              title="Request duty swap"
              subtitle={`${entry.dutyRole} · ${entry.serviceName} (${entry.date})`}
              icon={<ArrowLeftRight className="w-5 h-5" aria-hidden="true" />}
              footer={
                <>
                  <Button
                    type="button"
                    variant="outlined"
                    size="sm"
                    onClick={() => setSwapOpen(false)}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    form={`swap-form-${entry.id}`}
                    variant="primary"
                    size="sm"
                    loading={submittingSwap}
                    loadingLabel="Sending..."
                    disabled={!swapTargetUid}
                  >
                    Send swap request
                  </Button>
                </>
              }
            >
              <form
                id={`swap-form-${entry.id}`}
                onSubmit={handleSwapSubmit}
                className="space-y-4"
              >
                <p className="text-xs font-medium text-[#5C5C5C] leading-relaxed">
                  Pick a teammate in your unit to take over this role. Your unit head can approve the swap with one tap.
                </p>

                <div className="space-y-1.5">
                  <span className="text-xs font-bold text-[#0A0A0A] block">
                    Qualified unit teammates
                  </span>
                  {qualifiedPeers.length === 0 ? (
                    <div className="rounded-xl bg-[#FAFAF7] border border-black/10 p-3 text-xs font-medium text-[#5C5C5C]">
                      No other confirmed teammates are available in your unit right now.
                    </div>
                  ) : (
                    <div className="space-y-1.5 max-h-52 overflow-y-auto pr-0.5">
                      {qualifiedPeers.map((peer) => {
                        const selected = swapTargetUid === peer.member.uid;
                        const isBackup = entry.backupUserId === peer.member.uid;
                        return (
                          <button
                            key={peer.member.uid}
                            type="button"
                            onClick={() => setSwapTargetUid(peer.member.uid)}
                            className={`w-full p-2.5 rounded-xl border text-left flex items-center justify-between gap-2 transition-colors ${
                              selected
                                ? 'bg-[#FFF4CC] border-[#0A0A0A]'
                                : 'bg-white border-black/10 hover:border-black/25'
                            }`}
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <Avatar
                                name={peer.member.displayName}
                                src={peer.member.photoURL}
                                size="sm"
                              />
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="text-xs font-extrabold text-[#0A0A0A] truncate">
                                    {peer.member.displayName}
                                  </span>
                                  {isBackup && (
                                    <span className="px-2 py-0.5 rounded-full bg-[#FFC20E] text-[#0A0A0A] text-[10px] font-bold">
                                      Designated backup
                                    </span>
                                  )}
                                  {peer.hasSkillMatch && (
                                    <span className="px-2 py-0.5 rounded-full bg-[#DCFCE7] text-[#14532D] text-[10px] font-bold">
                                      Skill match
                                    </span>
                                  )}
                                </div>
                                <p className="text-[11px] font-medium text-[#5C5C5C] tabular-nums">
                                  {peer.isDoubleBooked
                                    ? `Busy (${peer.doubleBookedRoles.join(', ')})`
                                    : 'Available'}{' '}
                                  · {peer.recentDutyCount}{' '}
                                  {peer.recentDutyCount === 1 ? 'duty' : 'duties'} / 30d
                                </p>
                              </div>
                            </div>
                            {selected && (
                              <span className="w-5 h-5 rounded-full bg-[#0A0A0A] text-[#FFC20E] inline-flex items-center justify-center shrink-0">
                                <Check className="w-3 h-3" aria-hidden="true" />
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                <label className="block space-y-1">
                  <span className="text-xs font-bold text-[#0A0A0A]">
                    Note for your teammate &amp; unit head
                  </span>
                  <textarea
                    rows={2}
                    value={swapReason}
                    onChange={(e) => setSwapReason(e.target.value)}
                    placeholder="e.g. Swapping shifts due to afternoon lecture"
                    className="w-full px-3.5 py-2 rounded-xl bg-white border border-black/15 text-sm font-medium text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
                  />
                </label>
              </form>
            </BottomSheet>
          </>,
          document.body,
        )}
    </div>
  );
}
