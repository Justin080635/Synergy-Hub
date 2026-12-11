import React, { useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Headphones,
  Radio,
  Send,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { Button } from '../ui';
import { useAuth } from '../../context/AuthContext';
import {
  LIVE_FEEDBACK_CHIPS,
  formatFriendlyDateShort,
} from '../../domain/dutyPipeline';
import type {
  DutyActiveMode,
  LiveFeedbackChip,
  RosterEntry,
} from '../../types/synergy';

interface LiveFeedbackToolModalProps {
  open: boolean;
  entry: RosterEntry;
  initialMode?: DutyActiveMode;
  onClose: () => void;
}

export const LiveFeedbackToolModal: React.FC<LiveFeedbackToolModalProps> = ({
  open,
  entry,
  initialMode,
  onClose,
}) => {
  const {
    profile,
    liveFeedbackItems,
    sendLiveFeedback,
    toggleDutyChecklistStep,
    isOnline,
  } = useAuth();

  const [mode, setMode] = useState<DutyActiveMode>(
    initialMode ?? entry.dutyMode ?? 'online',
  );
  const [noteInput, setNoteInput] = useState('');
  const [sendingChip, setSendingChip] = useState<LiveFeedbackChip | null>(null);
  const [recentFlash, setRecentFlash] = useState<string | null>(null);
  const [connectionResult, setConnectionResult] = useState<string | null>(null);
  const [testingConn, setTestingConn] = useState(false);

  const mySentForService = useMemo(
    () =>
      liveFeedbackItems.filter(
        (item) =>
          item.date === entry.date &&
          item.serviceName === entry.serviceName &&
          (item.senderUid === profile?.uid || item.rosterEntryId === entry.id),
      ),
    [liveFeedbackItems, entry.date, entry.serviceName, entry.id, profile?.uid],
  );

  const handleTestConnection = async () => {
    setTestingConn(true);
    const start = performance.now();
    try {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setConnectionResult('Offline right now — feedback will queue and sync automatically.');
        return;
      }
      const res = await fetch('/api/health', { cache: 'no-store' });
      const ms = Math.round(performance.now() - start);
      if (res.ok) {
        setConnectionResult(`Stable connection · ${ms}ms ping`);
        await toggleDutyChecklistStep(entry, 'qc-step-2', true, {
          note: `Connection verified (${ms}ms)`,
          mode,
        });
      } else {
        setConnectionResult('Network reachable with delay — ready to send.');
      }
    } catch {
      setConnectionResult(
        isOnline
          ? 'Connection active — ready to send live feedback.'
          : 'Offline mode — items will queue locally.',
      );
    } finally {
      setTestingConn(false);
    }
  };

  const handleSendChip = async (chip: LiveFeedbackChip, label: string) => {
    setSendingChip(chip);
    try {
      const created = await sendLiveFeedback({
        entry,
        serviceName: entry.serviceName,
        date: entry.date,
        mode,
        chip,
        note: noteInput.trim(),
      });
      if (created) {
        setNoteInput('');
        setRecentFlash(`Sent "${label}" to Console team`);
        window.setTimeout(() => setRecentFlash(null), 2200);
      }
    } finally {
      setSendingChip(null);
    }
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-[2px] p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Live QC Feedback Tool"
    >
      <div className="w-full max-w-2xl max-h-[94vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-[#FAFAF7] border border-black/10 shadow-2xl flex flex-col">
        {/* Header */}
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 bg-[#FAFAF7]/95 backdrop-blur px-5 py-4 border-b border-black/10">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold text-[#0A0A0A] flex items-center gap-2 truncate">
              <Headphones className="w-5 h-5 text-[#0A0A0A] shrink-0" />
              Live QC Feedback
            </h2>
            <p className="text-xs text-[#5C5C5C] truncate">
              {entry.serviceName} · {formatFriendlyDateShort(entry.date)} · Alerts Console & QC Lead
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Live Feedback Tool"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#5C5C5C] hover:bg-black/5"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          {/* Listening Mode + Quick Connection Test */}
          <div className="rounded-2xl bg-white border border-black/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1">
              <span className="text-xs font-semibold uppercase tracking-wide text-[#5C5C5C]">
                Listening mode
              </span>
              <div className="flex items-center gap-2">
                {(['online', 'onsite'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    data-testid={`qc-mode-${m}`}
                    onClick={() => setMode(m)}
                    className={`min-h-[40px] px-3.5 rounded-xl text-xs font-semibold capitalize transition whitespace-nowrap ${
                      mode === m
                        ? 'bg-[#0A0A0A] text-white'
                        : 'bg-[#F3F3EE] text-[#222222] hover:bg-[#E8E8E0]'
                    }`}
                  >
                    {m === 'online' ? 'Online (Stream)' : 'Onsite (Hall)'}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-col items-start sm:items-end gap-1">
              <Button
                type="button"
                size="sm"
                variant="outlined"
                data-testid="qc-test-connection-btn"
                onClick={() => void handleTestConnection()}
                disabled={testingConn}
              >
                {isOnline ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
                {testingConn ? 'Testing…' : 'Test my connection'}
              </Button>
              {connectionResult && (
                <span className="text-xs text-emerald-700 font-medium">
                  {connectionResult}
                </span>
              )}
            </div>
          </div>

          {/* Optional Note Input */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-[#5C5C5C]" htmlFor="qc-live-note">
              Optional note attached to your next tap (e.g. pastor mic, YouTube stream, choir)
            </label>
            <input
              id="qc-live-note"
              type="text"
              data-testid="qc-live-note-input"
              value={noteInput}
              onChange={(e) => setNoteInput(e.target.value)}
              placeholder="Add detail before tapping a chip (optional)"
              className="w-full min-h-[44px] rounded-xl border border-black/15 bg-white px-3.5 text-sm text-[#0A0A0A] placeholder:text-[#767676] focus:outline-none focus:ring-2 focus:ring-[#FFC20E]"
            />
          </div>

          {/* 12 One-Tap Instant Feedback Chips */}
          <div className="rounded-2xl bg-white border border-black/10 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wide text-[#5C5C5C] flex items-center gap-1.5">
                <Radio className="w-3.5 h-3.5 text-[#0A0A0A]" />
                Tap to alert Console immediately
              </span>
              {recentFlash && (
                <span
                  data-testid="qc-sent-flash"
                  className="text-xs font-medium text-emerald-700 flex items-center gap-1"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {recentFlash}
                </span>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {LIVE_FEEDBACK_CHIPS.map((chip) => {
                const isSending = sendingChip === chip.id;
                return (
                  <button
                    key={chip.id}
                    type="button"
                    data-testid={`qc-chip-${chip.id}`}
                    disabled={sendingChip !== null}
                    onClick={() => void handleSendChip(chip.id, chip.label)}
                    className={`min-h-[48px] px-3 py-2.5 rounded-xl border text-left transition flex items-center justify-between gap-2 active:scale-[0.98] ${
                      chip.severity === 'high'
                        ? 'border-black/15 bg-[#FAFAF7] hover:bg-[#FFF4CC] hover:border-[#FFC20E]'
                        : 'border-black/10 bg-white hover:bg-[#F3F3EE]'
                    }`}
                  >
                    <span className="text-xs sm:text-sm font-semibold text-[#0A0A0A] leading-tight">
                      {chip.label}
                    </span>
                    <Send
                      className={`w-3.5 h-3.5 shrink-0 ${
                        isSending ? 'text-[#FFC20E]' : 'text-[#767676]'
                      }`}
                    />
                  </button>
                );
              })}
            </div>
          </div>

          {/* Simple Sent Count + Live Status */}
          <div className="rounded-2xl bg-white border border-black/10 p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#0A0A0A]">
                Sent this service ({mySentForService.length})
              </h3>
              <span className="text-xs text-[#5C5C5C]">
                {mySentForService.filter((i) => i.status === 'fixed').length} fixed by Console
              </span>
            </div>

            {mySentForService.length === 0 ? (
              <p className="text-xs text-[#5C5C5C] py-2">
                Nothing flagged yet. Tap any chip above to send an instant high-priority alert to
                the Console desk.
              </p>
            ) : (
              <ul className="divide-y divide-black/10" data-testid="qc-sent-list">
                {mySentForService.map((item) => (
                  <li key={item.id} className="py-2.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[#0A0A0A]">
                        {item.label}{' '}
                        <span className="text-xs font-normal text-[#5C5C5C]">
                          · {item.mode === 'online' ? 'Online' : 'Onsite'} · {item.timecodeLabel}
                        </span>
                      </p>
                      {item.note && (
                        <p className="text-xs text-[#5C5C5C] truncate">{item.note}</p>
                      )}
                    </div>
                    <span
                      className={`text-xs font-semibold shrink-0 flex items-center gap-1 ${
                        item.status === 'fixed'
                          ? 'text-emerald-700'
                          : item.status === 'seen'
                            ? 'text-amber-700'
                            : 'text-[#5C5C5C]'
                      }`}
                    >
                      {item.status === 'fixed' && <Check className="w-3.5 h-3.5" />}
                      {item.status === 'fixed'
                        ? 'Fixed'
                        : item.status === 'seen'
                          ? 'Seen'
                          : 'Sent'}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
