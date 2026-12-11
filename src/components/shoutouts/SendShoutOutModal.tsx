import React, { useEffect, useMemo, useState } from 'react';
import { Award, Check, Pin, Send } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  SHOUT_OUT_TAGS,
  canFeatureShoutOut,
} from '../../domain/operationsBatchB';
import { getUnitName } from '../../domain/permissions';
import type {
  ShoutOutScope,
  ShoutOutTag,
  UnitSlug,
  UserProfile,
} from '../../types/synergy';
import { Avatar, BottomSheet, Button } from '../ui';

export interface ShoutOutPrefill {
  recipientUid: string;
  message: string;
  tag: ShoutOutTag;
  scope?: ShoutOutScope;
  fromSuggestionId?: string;
}

export interface SendShoutOutModalProps {
  open: boolean;
  onClose: () => void;
  defaultUnitId?: UnitSlug;
  prefill?: ShoutOutPrefill | null;
}

export function SendShoutOutModal({
  open,
  onClose,
  defaultUnitId,
  prefill,
}: SendShoutOutModalProps) {
  const { profile, directory, units, sendShoutOut } = useAuth();

  const recipients = useMemo<UserProfile[]>(() => {
    if (!profile) return [];
    return directory
      .filter((m) => m.isActive && m.uid !== profile.uid)
      .sort((a, b) => {
        const aSameUnit = a.unitId === (defaultUnitId || profile.unitId) ? 0 : 1;
        const bSameUnit = b.unitId === (defaultUnitId || profile.unitId) ? 0 : 1;
        if (aSameUnit !== bSameUnit) return aSameUnit - bSameUnit;
        return a.displayName.localeCompare(b.displayName);
      });
  }, [defaultUnitId, directory, profile]);

  const [recipientUid, setRecipientUid] = useState('');
  const [scope, setScope] = useState<ShoutOutScope>('unit');
  const [tag, setTag] = useState<ShoutOutTag>('Great teamwork');
  const [message, setMessage] = useState('');
  const [featured, setFeatured] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [search, setSearch] = useState('');

  useEffect(() => {
    if (!open) return;
    if (prefill) {
      setRecipientUid(prefill.recipientUid);
      setMessage(prefill.message);
      setTag(prefill.tag);
      setScope(prefill.scope ?? 'unit');
      setFeatured(false);
      setSearch('');
      return;
    }
    setRecipientUid((prev) => {
      if (prev && recipients.some((r) => r.uid === prev)) return prev;
      return recipients[0]?.uid ?? '';
    });
    setScope('unit');
    setTag('Great teamwork');
    setMessage('');
    setFeatured(false);
    setSearch('');
  }, [open, prefill, recipients]);

  const selectedRecipient = useMemo(
    () => recipients.find((r) => r.uid === recipientUid) ?? null,
    [recipientUid, recipients],
  );

  const filteredRecipients = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return recipients;
    return recipients.filter(
      (r) =>
        r.displayName.toLowerCase().includes(q) ||
        getUnitName(r.unitId, units).toLowerCase().includes(q),
    );
  }, [recipients, search, units]);

  const isCrossUnitNonExec = Boolean(
    profile &&
      profile.role !== 'admin' &&
      profile.role !== 'hod' &&
      selectedRecipient?.unitId &&
      profile.unitId &&
      selectedRecipient.unitId !== profile.unitId,
  );

  const effectiveScope: ShoutOutScope = isCrossUnitNonExec ? 'department' : scope;

  useEffect(() => {
    if (isCrossUnitNonExec && scope !== 'department') {
      setScope('department');
    }
  }, [isCrossUnitNonExec, scope]);

  if (!profile) return null;

  const targetUnitId = (selectedRecipient?.unitId ||
    defaultUnitId ||
    profile.unitId ||
    'console') as UnitSlug;

  const canLeaderFeature = canFeatureShoutOut(profile, {
    unitId: targetUnitId,
    scope: effectiveScope,
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRecipient || !message.trim() || submitting) return;
    setSubmitting(true);
    try {
      const created = await sendShoutOut({
        recipient: selectedRecipient,
        scope: effectiveScope,
        message: message.trim(),
        tag,
        featured: canLeaderFeature && featured,
        fromSuggestionId: prefill?.fromSuggestionId,
      });
      if (created) {
        onClose();
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Send a shout-out"
      subtitle="Recognise a teammate for faithful service, teamwork, or stepping up."
      icon={<Award className="w-5 h-5" aria-hidden="true" />}
      size="lg"
    >
      <form
        id="send-shoutout-form"
        onSubmit={(e) => void handleSubmit(e)}
        className="space-y-4"
        data-testid="send-shoutout-form"
      >
        {/* Recipient selection */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="shoutout-recipient-search"
              className="text-xs font-extrabold text-[#0A0A0A]"
            >
              Who are you celebrating?
            </label>
            {selectedRecipient && (
              <span className="text-[11px] font-bold text-[#5C5C5C]">
                {getUnitName(selectedRecipient.unitId, units)}
              </span>
            )}
          </div>
          {recipients.length > 5 && (
            <input
              id="shoutout-recipient-search"
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search teammates..."
              className="w-full min-h-[40px] px-3.5 rounded-xl bg-white border border-black/12 text-xs font-medium text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
            />
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-40 overflow-y-auto pr-0.5">
            {filteredRecipients.map((member) => {
              const active = member.uid === recipientUid;
              return (
                <button
                  key={member.uid}
                  type="button"
                  data-testid={`shoutout-recipient-${member.uid}`}
                  onClick={() => setRecipientUid(member.uid)}
                  className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-left transition-colors ${
                    active
                      ? 'bg-[#FFF4CC] border-[#0A0A0A] text-[#0A0A0A]'
                      : 'bg-white border-black/10 hover:border-black/30 text-[#0A0A0A]'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <Avatar
                      name={member.displayName}
                      src={member.photoURL}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <p className="text-xs font-bold truncate">
                        {member.displayName}
                      </p>
                      <p className="text-[10px] font-medium text-[#5C5C5C] truncate">
                        {getUnitName(member.unitId, units)}
                      </p>
                    </div>
                  </div>
                  {active && (
                    <span className="w-5 h-5 rounded-full bg-[#0A0A0A] text-[#FFC20E] flex items-center justify-center shrink-0">
                      <Check className="w-3 h-3" aria-hidden="true" />
                    </span>
                  )}
                </button>
              );
            })}
            {filteredRecipients.length === 0 && (
              <p className="text-xs text-[#5C5C5C] py-3 col-span-full text-center">
                No teammates found matching &ldquo;{search}&rdquo;.
              </p>
            )}
          </div>
        </div>

        {/* Feed scope */}
        <div className="space-y-1.5">
          <span className="text-xs font-extrabold text-[#0A0A0A]">
            Where should this appear?
          </span>
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                {
                  id: 'unit',
                  label: 'Unit feed',
                  sub: isCrossUnitNonExec
                    ? 'Same-unit teammates only'
                    : 'Visible to their unit',
                },
                {
                  id: 'department',
                  label: 'All department',
                  sub: 'Visible across Technical Team',
                },
              ] as const
            ).map((opt) => {
              const active = effectiveScope === opt.id;
              const disabled = opt.id === 'unit' && isCrossUnitNonExec;
              return (
                <button
                  key={opt.id}
                  type="button"
                  disabled={disabled}
                  data-testid={`shoutout-scope-${opt.id}`}
                  onClick={() => !disabled && setScope(opt.id)}
                  className={`p-3 rounded-xl border text-left transition-colors ${
                    disabled
                      ? 'bg-black/[0.03] text-[#5C5C5C]/70 border-black/10 cursor-not-allowed'
                      : active
                        ? 'bg-[#0A0A0A] text-white border-[#0A0A0A]'
                        : 'bg-white text-[#0A0A0A] border-black/10 hover:border-black/30'
                  }`}
                >
                  <p className="text-xs font-extrabold">{opt.label}</p>
                  <p
                    className={`text-[11px] mt-0.5 ${
                      active ? 'text-white/75' : 'text-[#5C5C5C]'
                    }`}
                  >
                    {opt.sub}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Optional tag */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold text-[#0A0A0A]">
              Tag (optional)
            </span>
            {tag && (
              <button
                type="button"
                onClick={() => setTag('')}
                className="text-[11px] font-bold text-[#5C5C5C] hover:text-[#0A0A0A]"
              >
                Clear tag
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {SHOUT_OUT_TAGS.map((option) => {
              const active = tag === option;
              return (
                <button
                  key={option}
                  type="button"
                  onClick={() => setTag(active ? '' : option)}
                  className={`px-3 py-1.5 rounded-full text-xs font-bold transition-colors border ${
                    active
                      ? 'bg-[#FFC20E] text-[#0A0A0A] border-[#0A0A0A]'
                      : 'bg-white text-[#0A0A0A] border-black/10 hover:bg-[#FFF4CC]'
                  }`}
                >
                  {option}
                </button>
              );
            })}
          </div>
        </div>

        {/* Short message */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label
              htmlFor="shoutout-message-input"
              className="text-xs font-extrabold text-[#0A0A0A]"
            >
              Your message
            </label>
            <span className="text-[11px] font-medium text-[#5C5C5C] tabular-nums">
              {message.length}/400
            </span>
          </div>
          <textarea
            id="shoutout-message-input"
            data-testid="shoutout-message-input"
            rows={3}
            maxLength={400}
            required
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Share a quick, genuine thank-you for how they served..."
            className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-black/15 text-sm text-[#0A0A0A] placeholder:text-[#5C5C5C]/70 focus:outline-none focus:border-[#0A0A0A] focus:ring-2 focus:ring-[#FFC20E]/45 resize-none"
          />
        </div>

        {/* Leader-only Feature toggle */}
        {canLeaderFeature && (
          <label className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[#FFF4CC]/65 border border-[#FFC20E]/60 cursor-pointer">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-8 h-8 rounded-full bg-[#0A0A0A] text-[#FFC20E] flex items-center justify-center shrink-0">
                <Pin className="w-4 h-4" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="text-xs font-extrabold text-[#0A0A0A]">
                  Feature this shout-out
                </p>
                <p className="text-[11px] text-[#5C5C5C]">
                  Highlight at the front of the team dashboard carousel.
                </p>
              </div>
            </div>
            <input
              type="checkbox"
              checked={featured}
              onChange={(e) => setFeatured(e.target.checked)}
              className="w-4 h-4 accent-[#0A0A0A]"
            />
          </label>
        )}

        <div className="flex items-center justify-end gap-2 pt-1">
          <Button type="button" variant="outlined" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="submit"
            variant="primary"
            size="sm"
            data-testid="shoutout-submit-btn"
            disabled={!selectedRecipient || message.trim().length < 2 || submitting}
            loading={submitting}
            loadingLabel="Sending..."
            leftIcon={<Send className="w-3.5 h-3.5" aria-hidden="true" />}
          >
            Send shout-out
          </Button>
        </div>
      </form>
    </BottomSheet>
  );
}
