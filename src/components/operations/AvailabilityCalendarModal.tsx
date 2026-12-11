import React, { useMemo, useState } from 'react';
import {
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  HelpCircle,
  Lock,
  Repeat,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  buildUpcomingCalendarEvents,
  resolveMemberAvailabilityForEvent,
} from '../../domain/operationsBatchA';
import type {
  AvailabilityStatus,
  RosterEventType,
  UpcomingCalendarEvent,
} from '../../types/synergy';
import { BottomSheet, Button } from '../ui';

export interface AvailabilityCalendarModalProps {
  open: boolean;
  onClose: () => void;
}

const STATUS_META: Record<
  AvailabilityStatus,
  {
    label: string;
    chipClass: string;
    activeBtnClass: string;
  }
> = {
  available: {
    label: 'Available',
    chipClass: 'bg-[#DCFCE7] text-[#14532D] border border-[#86EFAC]',
    activeBtnClass: 'bg-[#16A34A] text-white border-[#16A34A]',
  },
  tentative: {
    label: 'Tentative',
    chipClass: 'bg-[#FEF3C7] text-[#78350F] border border-[#FCD34D]',
    activeBtnClass: 'bg-[#D97706] text-white border-[#D97706]',
  },
  unavailable: {
    label: 'Unavailable',
    chipClass: 'bg-[#FEE2E2] text-[#991B1B] border border-[#FCA5A5]',
    activeBtnClass: 'bg-[#DC2626] text-white border-[#DC2626]',
  },
};

const EVENT_TYPE_LABELS: Record<RosterEventType, string> = {
  service: 'Service',
  rehearsal: 'Rehearsal',
  setup: 'Setup',
};

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function AvailabilityCalendarModal({
  open,
  onClose,
}: AvailabilityCalendarModalProps) {
  const {
    profile,
    services,
    memberAvailability,
    previewNowOverrideMs,
    saveMemberAvailability,
  } = useAuth();

  const [eventFilter, setEventFilter] = useState<'all' | RosterEventType>('all');
  const [editingEventId, setEditingEventId] = useState<string | null>(null);
  const [draftStatus, setDraftStatus] = useState<AvailabilityStatus>('available');
  const [draftReason, setDraftReason] = useState<string>('');
  const [draftRepeatWeekly, setDraftRepeatWeekly] = useState<boolean>(false);
  const [saving, setSaving] = useState<boolean>(false);

  const effectiveNow = useMemo(
    () => new Date(previewNowOverrideMs ?? Date.now()),
    [previewNowOverrideMs],
  );

  const upcomingEvents = useMemo(
    () => buildUpcomingCalendarEvents(services, effectiveNow, 4),
    [services, effectiveNow],
  );

  const filteredEvents = useMemo(() => {
    if (eventFilter === 'all') return upcomingEvents;
    return upcomingEvents.filter((ev) => ev.eventType === eventFilter);
  }, [upcomingEvents, eventFilter]);

  const openEditorForEvent = (ev: UpcomingCalendarEvent) => {
    if (editingEventId === ev.id) {
      setEditingEventId(null);
      return;
    }
    const existing = profile
      ? resolveMemberAvailabilityForEvent({
          userId: profile.uid,
          date: ev.date,
          serviceName: ev.serviceName,
          eventType: ev.eventType,
          availabilityRecords: memberAvailability,
        })
      : null;

    setEditingEventId(ev.id);
    setDraftStatus(existing?.status ?? 'available');
    setDraftReason(existing?.reason ?? '');
    setDraftRepeatWeekly(existing?.repeatWeekly ?? false);
  };

  const handleSave = async (ev: UpcomingCalendarEvent) => {
    setSaving(true);
    try {
      const ok = await saveMemberAvailability({
        date: ev.date,
        serviceName: ev.serviceName,
        eventType: ev.eventType,
        dayOfWeek: ev.dayOfWeek,
        status: draftStatus,
        reason: draftReason.trim(),
        repeatWeekly: draftRepeatWeekly,
      });
      if (ok) {
        setEditingEventId(null);
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      size="lg"
      icon={<Calendar className="w-5 h-5" aria-hidden="true" />}
      title="My Availability Calendar"
      subtitle="Mark upcoming services, rehearsals and setups so your unit head plans smoothly."
    >
      <div className="space-y-4" data-testid="availability-calendar-modal">
        {/* Privacy note */}
        <div className="flex items-start gap-2 rounded-xl bg-[#FAF9F5] border border-black/8 px-3 py-2.5">
          <Lock className="w-3.5 h-3.5 text-[#5C5C5C] shrink-0 mt-0.5" aria-hidden="true" />
          <p className="text-[11px] font-medium text-[#5C5C5C] leading-relaxed">
            Any reason you add is private and visible only to your Unit Head and HOD when building rosters.
          </p>
        </div>

        {/* Event type filter */}
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: 'all', label: 'All events' },
              { id: 'service', label: 'Services' },
              { id: 'rehearsal', label: 'Rehearsals' },
              { id: 'setup', label: 'Setups' },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setEventFilter(opt.id)}
              className={`min-h-[34px] px-3 rounded-full text-xs font-bold transition-colors ${
                eventFilter === opt.id
                  ? 'bg-[#0A0A0A] text-[#FFC20E]'
                  : 'bg-[#F2F2EC] text-[#5C5C5C] hover:text-[#0A0A0A]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {/* Upcoming events list */}
        <div className="space-y-2">
          {filteredEvents.map((ev) => {
            const existing = profile
              ? resolveMemberAvailabilityForEvent({
                  userId: profile.uid,
                  date: ev.date,
                  serviceName: ev.serviceName,
                  eventType: ev.eventType,
                  availabilityRecords: memberAvailability,
                })
              : null;

            const isEditing = editingEventId === ev.id;
            const statusMeta = existing ? STATUS_META[existing.status] : null;

            return (
              <div
                key={ev.id}
                data-testid={`availability-event-${ev.eventType}-${ev.date}`}
                className={`rounded-2xl border transition-colors ${
                  isEditing
                    ? 'bg-white border-[#0A0A0A] shadow-xs'
                    : 'bg-white border-black/10 hover:border-black/25'
                }`}
              >
                <button
                  type="button"
                  onClick={() => openEditorForEvent(ev)}
                  className="w-full p-3.5 text-left flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-sm font-extrabold text-[#0A0A0A] truncate">
                        {ev.serviceName}
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-[#F2F2EC] text-[#5C5C5C] text-[10px] font-bold uppercase tracking-wider">
                        {EVENT_TYPE_LABELS[ev.eventType]}
                      </span>
                    </div>
                    <p className="text-xs font-medium text-[#5C5C5C] tabular-nums mt-0.5 inline-flex items-center gap-1.5">
                      <Clock className="w-3 h-3 shrink-0" aria-hidden="true" />
                      {DAY_NAMES[ev.dayOfWeek]} · {ev.date} · {ev.startTime}
                      {existing?.repeatWeekly && (
                        <span className="inline-flex items-center gap-0.5 text-[#0A0A0A] font-bold ml-1">
                          <Repeat className="w-3 h-3" aria-hidden="true" />
                          Weekly
                        </span>
                      )}
                    </p>
                    {existing?.reason && !isEditing && (
                      <p className="text-[11px] font-medium text-[#5C5C5C] mt-1 truncate">
                        Note: {existing.reason}
                      </p>
                    )}
                  </div>

                  <div className="shrink-0">
                    {statusMeta ? (
                      <span
                        className={`px-2.5 py-1 rounded-full text-[11px] font-bold ${statusMeta.chipClass}`}
                      >
                        {statusMeta.label}
                      </span>
                    ) : (
                      <span className="px-2.5 py-1 rounded-full bg-[#FAF9F5] border border-black/15 text-[#0A0A0A] text-[11px] font-bold">
                        Set status
                      </span>
                    )}
                  </div>
                </button>

                {isEditing && (
                  <div className="px-3.5 pb-4 pt-1 border-t border-black/8 space-y-3">
                    {/* 3 status pills */}
                    <div className="grid grid-cols-3 gap-2 pt-2">
                      {(
                        [
                          { id: 'available', label: 'Available', Icon: CheckCircle2 },
                          { id: 'tentative', label: 'Tentative', Icon: HelpCircle },
                          { id: 'unavailable', label: 'Unavailable', Icon: XCircle },
                        ] as const
                      ).map(({ id, label, Icon }) => {
                        const selected = draftStatus === id;
                        return (
                          <button
                            key={id}
                            type="button"
                            data-testid={`availability-status-${id}`}
                            onClick={() => setDraftStatus(id)}
                            className={`min-h-[44px] px-2 py-2 rounded-xl border text-xs font-extrabold inline-flex flex-col sm:flex-row items-center justify-center gap-1 transition-colors ${
                              selected
                                ? STATUS_META[id].activeBtnClass
                                : 'bg-[#FAF9F5] border-black/10 text-[#0A0A0A] hover:border-black/30'
                            }`}
                          >
                            <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            <span>{label}</span>
                          </button>
                        );
                      })}
                    </div>

                    {/* Optional reason */}
                    <label className="block">
                      <span className="block text-[11px] font-bold text-[#0A0A0A] mb-1">
                        Reason (optional — leaders only)
                      </span>
                      <input
                        type="text"
                        value={draftReason}
                        onChange={(e) => setDraftReason(e.target.value)}
                        maxLength={240}
                        placeholder={
                          draftStatus === 'unavailable'
                            ? 'e.g. Travelling for family event or exam week'
                            : draftStatus === 'tentative'
                              ? 'e.g. Might arrive 15 mins late from class'
                              : 'Optional note for your Unit Head'
                        }
                        data-testid="availability-reason-input"
                        className="w-full min-h-[42px] px-3 rounded-xl bg-[#FAF9F5] border border-black/15 text-xs font-semibold text-[#0A0A0A] placeholder:text-[#8A8A8A] focus:outline-none focus:border-[#0A0A0A] focus:bg-white"
                      />
                    </label>

                    {/* Repeat weekly toggle */}
                    <label className="flex items-center justify-between gap-3 rounded-xl bg-[#FAF9F5] border border-black/8 px-3 py-2.5 cursor-pointer">
                      <div className="flex items-center gap-2 min-w-0">
                        <Repeat className="w-4 h-4 text-[#0A0A0A] shrink-0" aria-hidden="true" />
                        <div className="min-w-0">
                          <span className="block text-xs font-bold text-[#0A0A0A]">
                            Repeat weekly
                          </span>
                          <span className="block text-[11px] font-medium text-[#5C5C5C]">
                            Apply this status to the next 4 {DAY_NAMES[ev.dayOfWeek]}s
                          </span>
                        </div>
                      </div>
                      <input
                        type="checkbox"
                        checked={draftRepeatWeekly}
                        onChange={(e) => setDraftRepeatWeekly(e.target.checked)}
                        data-testid="availability-repeat-weekly"
                        className="w-4 h-4 accent-[#0A0A0A] rounded shrink-0"
                      />
                    </label>

                    <div className="flex items-center justify-end gap-2 pt-1">
                      <Button
                        type="button"
                        variant="outlined"
                        size="sm"
                        onClick={() => setEditingEventId(null)}
                      >
                        Cancel
                      </Button>
                      <Button
                        type="button"
                        variant="primary"
                        size="sm"
                        disabled={saving}
                        leftIcon={<Check className="w-3.5 h-3.5" aria-hidden="true" />}
                        onClick={() => void handleSave(ev)}
                        data-testid="availability-save-btn"
                      >
                        {saving ? 'Saving…' : 'Save availability'}
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </BottomSheet>
  );
}
