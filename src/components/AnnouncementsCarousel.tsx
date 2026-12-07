import React from 'react';
import { Calendar, Megaphone, Trash2 } from 'lucide-react';
import { Card, Carousel, Chip } from './ui';
import { getUnitName } from '../domain/permissions';
import type { AnnouncementRecord, MinistryUnit } from '../types/synergy';

interface AnnouncementsCarouselProps {
  announcements: AnnouncementRecord[];
  units: MinistryUnit[];
  heading?: string;
  subheading?: string;
  canDelete?: (announcement: AnnouncementRecord) => boolean;
  onDelete?: (announcementId: string) => void;
  headerRight?: React.ReactNode;
}

export function AnnouncementsCarousel({
  announcements,
  units,
  heading = 'Team announcements',
  subheading = 'Updates from your leadership team',
  canDelete,
  onDelete,
  headerRight,
}: AnnouncementsCarouselProps) {
  if (announcements.length === 0) return null;

  const slides = announcements.map((item) => {
    const audienceLabel = item.targetUnits.includes('all')
      ? 'All units'
      : item.targetUnits.map((slug) => getUnitName(slug, units)).join(' · ');

    const deletable = Boolean(canDelete && onDelete && canDelete(item));

    return (
      <Card
        key={item.id}
        interactive
        padding="md"
        data-testid={`announcement-card-${item.id}`}
        className="h-full flex flex-col justify-between gap-3.5 border-[#FFC20E]/35 bg-gradient-to-br from-[#FFFFFF] via-[#FFFFFF] to-[#FFF4CC]/35"
      >
        <div className="space-y-2.5">
          <div className="flex items-start justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <Chip
                tone="yellow"
                icon={<Megaphone className="w-3 h-3" aria-hidden="true" />}
                className="text-[11px] py-0.5 px-2.5"
              >
                {audienceLabel}
              </Chip>
              {item.eventDate && (
                <Chip
                  tone="neutral"
                  icon={<Calendar className="w-3 h-3" aria-hidden="true" />}
                  className="text-[11px] py-0.5 px-2.5 font-mono tabular-nums"
                >
                  {item.eventDate}
                </Chip>
              )}
            </div>

            {deletable && (
              <button
                type="button"
                onClick={() => onDelete?.(item.id)}
                aria-label={`Remove announcement ${item.title}`}
                className="min-h-[32px] min-w-[32px] rounded-full flex items-center justify-center text-[#5C5C5C] hover:text-[#991B1B] hover:bg-[#FEE2E2]/60 shrink-0 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          <h4 className="text-base font-extrabold text-[#0A0A0A] leading-snug">
            {item.title}
          </h4>
          <p className="text-sm text-[#5C5C5C] leading-relaxed">{item.message}</p>
        </div>

        <p className="text-[11px] font-semibold text-[#5C5C5C] pt-2 border-t border-[#0A0A0A]/[0.06]">
          Posted by <span className="text-[#0A0A0A]">{item.authorName}</span>
        </p>
      </Card>
    );
  });

  return (
    <Carousel
      ariaLabel={heading}
      items={slides}
      slideClassName="w-[88%] sm:w-[76%] md:w-[calc(50%-8px)]"
      headerLeft={
        <div>
          <h3 className="text-base font-extrabold text-[#0A0A0A]">{heading}</h3>
          <p className="text-xs text-[#5C5C5C]">{subheading}</p>
        </div>
      }
      headerRight={headerRight}
    />
  );
}
