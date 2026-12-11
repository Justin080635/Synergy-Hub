import React, { useMemo, useState } from 'react';
import {
  Award,
  Globe,
  Pin,
  Plus,
  ThumbsUp,
  Trash2,
  Users,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  canDeleteShoutOut,
  canFeatureShoutOut,
  filterShoutOutsByFeed,
} from '../../domain/operationsBatchB';
import { getUnitName } from '../../domain/permissions';
import type { ShoutOutRecord, UnitSlug } from '../../types/synergy';
import { Avatar, Button, Card, UnitBadge } from '../ui';
import { SendShoutOutModal, type ShoutOutPrefill } from './SendShoutOutModal';

export interface ShoutOutsCarouselProps {
  mode?: 'carousel' | 'profile';
  recipientUserId?: string;
  unitFilterOverride?: UnitSlug | 'all';
  title?: string;
  externalPrefill?: ShoutOutPrefill | null;
  onClearExternalPrefill?: () => void;
}

function formatShoutDate(createdAt: unknown): string {
  if (typeof createdAt !== 'string' || !createdAt) return 'Recently';
  const parsed = Date.parse(createdAt);
  if (Number.isNaN(parsed)) return 'Recently';
  const diffHours = Math.max(0, Math.round((Date.now() - parsed) / 3600000));
  if (diffHours < 1) return 'Just now';
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.round(diffHours / 24);
  if (diffDays <= 6) return `${diffDays}d ago`;
  return new Date(parsed).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
  });
}

export function ShoutOutsCarousel({
  mode = 'carousel',
  recipientUserId,
  unitFilterOverride,
  title,
  externalPrefill,
  onClearExternalPrefill,
}: ShoutOutsCarouselProps) {
  const {
    profile,
    units,
    shoutOuts,
    toggleShoutOutLike,
    toggleShoutOutFeatured,
    deleteShoutOut,
  } = useAuth();

  const [feed, setFeed] = useState<'all' | 'unit' | 'department'>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const effectiveModalOpen = modalOpen || Boolean(externalPrefill);

  const viewerUnitId =
    unitFilterOverride && unitFilterOverride !== 'all'
      ? unitFilterOverride
      : profile?.unitId || '';

  const visibleShoutOuts = useMemo<ShoutOutRecord[]>(() => {
    if (mode === 'profile' && recipientUserId) {
      return shoutOuts
        .filter((s) => s.recipientUserId === recipientUserId)
        .sort((a, b) => {
          const aMs = typeof a.createdAt === 'string' ? Date.parse(a.createdAt) || 0 : 0;
          const bMs = typeof b.createdAt === 'string' ? Date.parse(b.createdAt) || 0 : 0;
          return bMs - aMs;
        });
    }
    const base =
      unitFilterOverride && unitFilterOverride !== 'all'
        ? shoutOuts.filter(
            (s) => s.unitId === unitFilterOverride || s.scope === 'department',
          )
        : shoutOuts;
    return filterShoutOutsByFeed(base, feed, viewerUnitId);
  }, [feed, mode, recipientUserId, shoutOuts, unitFilterOverride, viewerUnitId]);

  if (!profile) return null;

  const handleCloseModal = () => {
    setModalOpen(false);
    onClearExternalPrefill?.();
  };

  const renderCard = (item: ShoutOutRecord) => {
    const likes = Array.isArray(item.likedByUserIds) ? item.likedByUserIds : [];
    const hasLiked = likes.includes(profile.uid);
    const canFeature = canFeatureShoutOut(profile, item);
    const canDelete = canDeleteShoutOut(profile, item);
    const isConfirmingDelete = confirmDeleteId === item.id;

    return (
      <article
        key={item.id}
        data-testid={`shoutout-card-${item.id}`}
        className={`${
          mode === 'carousel'
            ? 'snap-start shrink-0 w-[300px] sm:w-[340px]'
            : 'w-full'
        } rounded-2xl p-4 border flex flex-col justify-between gap-3 transition-colors ${
          item.featured
            ? 'bg-gradient-to-br from-[#FFF9E6] via-white to-[#FFF4CC]/60 border-[#FFC20E]'
            : 'bg-white border-black/8'
        }`}
      >
        <div className="space-y-2.5">
          {/* Top badges row */}
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-1.5 flex-wrap">
              {item.featured && (
                <span
                  data-testid={`shoutout-featured-badge-${item.id}`}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#0A0A0A] text-[#FFC20E] text-[10px] font-extrabold"
                >
                  <Pin className="w-2.5 h-2.5" aria-hidden="true" />
                  Featured
                </span>
              )}
              {item.tag && (
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-[#FFF4CC] text-[#0A0A0A] text-[10px] font-extrabold">
                  {item.tag}
                </span>
              )}
            </div>

            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-[#5C5C5C]">
              {item.scope === 'department' ? (
                <>
                  <Globe className="w-3 h-3" aria-hidden="true" />
                  Department
                </>
              ) : (
                <>
                  <Users className="w-3 h-3" aria-hidden="true" />
                  {getUnitName(item.unitId, units)}
                </>
              )}
            </span>
          </div>

          {/* Recipient header */}
          <div className="flex items-center gap-2.5">
            <Avatar
              name={item.recipientName}
              src={item.recipientPhotoURL}
              size="sm"
            />
            <div className="min-w-0">
              <p className="text-sm font-extrabold text-[#0A0A0A] truncate">
                {item.recipientName}
              </p>
              <div className="flex items-center gap-1.5 mt-0.5">
                <UnitBadge
                  unitId={item.recipientUnitId}
                  label={getUnitName(item.recipientUnitId, units)}
                  size="sm"
                />
              </div>
            </div>
          </div>

          {/* Warm appreciation message */}
          <p className="text-sm text-[#0A0A0A] leading-relaxed">
            &ldquo;{item.message}&rdquo;
          </p>
        </div>

        {/* Footer: sender + simple thumbs-up + leader controls */}
        <div className="pt-2.5 border-t border-black/6 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[11px] font-bold text-[#5C5C5C] truncate">
              From {item.senderName} · {formatShoutDate(item.createdAt)}
            </p>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              data-testid={`shoutout-like-btn-${item.id}`}
              aria-pressed={hasLiked}
              aria-label={
                hasLiked ? 'Remove thumbs-up reaction' : 'React with thumbs-up'
              }
              onClick={() => void toggleShoutOutLike(item.id)}
              className={`min-h-[32px] px-2.5 rounded-full inline-flex items-center gap-1.5 text-xs font-extrabold transition-all active:scale-95 ${
                hasLiked
                  ? 'bg-[#FFC20E] text-[#0A0A0A]'
                  : 'bg-[#F2F2EC] text-[#0A0A0A] hover:bg-[#FFF4CC]'
              }`}
            >
              <ThumbsUp className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="tabular-nums">{likes.length}</span>
            </button>

            {canFeature && (
              <button
                type="button"
                data-testid={`shoutout-feature-btn-${item.id}`}
                aria-label={
                  item.featured ? 'Unfeature shout-out' : 'Feature shout-out'
                }
                title={item.featured ? 'Unfeature' : 'Feature'}
                onClick={() => void toggleShoutOutFeatured(item.id)}
                className={`min-h-[32px] min-w-[32px] rounded-full inline-flex items-center justify-center transition-colors ${
                  item.featured
                    ? 'bg-[#0A0A0A] text-[#FFC20E]'
                    : 'text-[#5C5C5C] hover:bg-black/8 hover:text-[#0A0A0A]'
                }`}
              >
                <Pin className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}

            {canDelete &&
              (isConfirmingDelete ? (
                <button
                  type="button"
                  data-testid={`shoutout-confirm-delete-btn-${item.id}`}
                  onClick={() => {
                    setConfirmDeleteId(null);
                    void deleteShoutOut(item.id);
                  }}
                  className="min-h-[32px] px-2.5 rounded-full bg-[#DC2626] text-white text-[11px] font-extrabold hover:bg-[#B91C1C]"
                >
                  Remove
                </button>
              ) : (
                <button
                  type="button"
                  data-testid={`shoutout-delete-btn-${item.id}`}
                  aria-label="Remove shout-out"
                  title="Remove shout-out"
                  onClick={() => setConfirmDeleteId(item.id)}
                  className="min-h-[32px] min-w-[32px] rounded-full inline-flex items-center justify-center text-[#5C5C5C] hover:bg-[#FEE2E2] hover:text-[#DC2626] transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              ))}
          </div>
        </div>
      </article>
    );
  };

  return (
    <Card
      className="p-5 sm:p-6 space-y-4"
      data-testid={
        mode === 'profile' ? 'profile-shoutouts-section' : 'shoutouts-carousel-section'
      }
    >
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="w-9 h-9 rounded-full bg-[#FFC20E] text-[#0A0A0A] inline-flex items-center justify-center shrink-0">
            <Award className="w-4 h-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h3 className="font-display text-base sm:text-lg font-extrabold text-[#0A0A0A] leading-tight">
              {title ||
                (mode === 'profile' ? 'Shout-Outs Received' : 'Team Shout-Outs')}
            </h3>
            <p className="text-xs font-medium text-[#5C5C5C]">
              {mode === 'profile'
                ? 'Appreciation notes from your teammates and leaders.'
                : 'Celebrate teammates serving with excellence across the team.'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {mode === 'carousel' && (
            <div
              className="inline-flex items-center rounded-full bg-[#F2F2EC] p-0.5"
              role="tablist"
              aria-label="Filter shout-outs feed"
            >
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'unit', label: 'Unit' },
                  { id: 'department', label: 'Department' },
                ] as const
              ).map((tab) => {
                const active = feed === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    data-testid={`shoutout-feed-tab-${tab.id}`}
                    onClick={() => setFeed(tab.id)}
                    className={`px-3 py-1.5 rounded-full text-xs font-bold transition-colors ${
                      active
                        ? 'bg-[#0A0A0A] text-[#FFC20E]'
                        : 'text-[#5C5C5C] hover:text-[#0A0A0A]'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          )}

          <Button
            type="button"
            variant="primary"
            size="sm"
            data-testid="open-send-shoutout-btn"
            onClick={() => setModalOpen(true)}
            leftIcon={<Plus className="w-3.5 h-3.5" aria-hidden="true" />}
          >
            Send shout-out
          </Button>
        </div>
      </div>

      {/* Cards */}
      {visibleShoutOuts.length === 0 ? (
        <div className="rounded-2xl bg-[#FAFAF7] border border-black/8 p-5 text-center space-y-2">
          <p className="text-sm font-bold text-[#0A0A0A]">
            {mode === 'profile'
              ? 'No shout-outs on your profile yet.'
              : 'No shout-outs in this feed yet.'}
          </p>
          <p className="text-xs text-[#5C5C5C]">
            Be the first to appreciate a teammate who served well this week.
          </p>
        </div>
      ) : mode === 'carousel' ? (
        <div
          className="flex gap-3 overflow-x-auto snap-x snap-mandatory pb-2 -mx-1 px-1"
          data-testid="shoutouts-carousel-track"
        >
          {visibleShoutOuts.map(renderCard)}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {visibleShoutOuts.map(renderCard)}
        </div>
      )}

      <SendShoutOutModal
        open={effectiveModalOpen}
        onClose={handleCloseModal}
        defaultUnitId={
          unitFilterOverride && unitFilterOverride !== 'all'
            ? unitFilterOverride
            : (profile.unitId as UnitSlug) || 'console'
        }
        prefill={externalPrefill ?? null}
      />
    </Card>
  );
}
