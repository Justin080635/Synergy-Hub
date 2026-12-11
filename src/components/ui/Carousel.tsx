import React, { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

export interface CarouselProps {
  items: readonly ReactNode[];
  ariaLabel: string;
  slideClassName?: string;
  headerLeft?: ReactNode;
  headerRight?: ReactNode;
  className?: string;
  showDots?: boolean;
}

/**
 * Scroll-snap horizontal carousel:
 * - Touch swipe on mobile
 * - Arrow buttons and clickable progress dots on desktop (dots also shown on mobile)
 */
export function Carousel({
  items,
  ariaLabel,
  slideClassName = 'w-full',
  headerLeft,
  headerRight,
  className = '',
  showDots = true,
}: CarouselProps) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);

  const count = items.length;

  const updateActiveFromScroll = useCallback(() => {
    const el = trackRef.current;
    if (!el || count <= 1) return;
    const children = Array.from(el.children) as HTMLElement[];
    if (children.length === 0) return;

    const scrollLeft = el.scrollLeft;
    let closest = 0;
    let minDiff = Number.POSITIVE_INFINITY;

    children.forEach((child, idx) => {
      const diff = Math.abs(child.offsetLeft - scrollLeft);
      if (diff < minDiff) {
        minDiff = diff;
        closest = idx;
      }
    });

    setActiveIndex(closest);
  }, [count]);

  useEffect(() => {
    if (activeIndex >= count && count > 0) {
      setActiveIndex(0);
    }
  }, [activeIndex, count]);

  const scrollToIndex = (index: number) => {
    const el = trackRef.current;
    if (!el || count === 0) return;
    const clamped = Math.max(0, Math.min(count - 1, index));
    const child = el.children[clamped] as HTMLElement | undefined;
    if (child) {
      el.scrollTo({ left: child.offsetLeft, behavior: 'smooth' });
      setActiveIndex(clamped);
    }
  };

  if (count === 0) return null;

  return (
    <div className={`space-y-3 ${className}`} role="region" aria-roledescription="carousel" aria-label={ariaLabel}>
      {(headerLeft || headerRight || count > 1) && (
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">{headerLeft}</div>

          <div className="flex items-center gap-2 shrink-0">
            {headerRight}
            {count > 1 && (
              <div className="hidden sm:inline-flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => scrollToIndex(activeIndex - 1)}
                  disabled={activeIndex === 0}
                  aria-label={`Previous ${ariaLabel}`}
                  className="w-9 h-9 rounded-full bg-white border border-[#0A0A0A]/10 text-[#0A0A0A] flex items-center justify-center hover:bg-[#FFF4CC] disabled:opacity-35 transition-all active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0A0A0A]"
                >
                  <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => scrollToIndex(activeIndex + 1)}
                  disabled={activeIndex >= count - 1}
                  aria-label={`Next ${ariaLabel}`}
                  className="w-9 h-9 rounded-full bg-white border border-[#0A0A0A]/10 text-[#0A0A0A] flex items-center justify-center hover:bg-[#FFF4CC] disabled:opacity-35 transition-all active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0A0A0A]"
                >
                  <ChevronRight className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      <div
        ref={trackRef}
        onScroll={updateActiveFromScroll}
        className="carousel-track flex gap-4 lg:gap-5 overflow-x-auto py-1.5 -my-1.5 px-1 -mx-1"
      >
        {items.map((item, idx) => (
          <div
            key={idx}
            className={`snap-start shrink-0 ${slideClassName}`}
          >
            {item}
          </div>
        ))}
      </div>

      {showDots && count > 1 && (
        <div className="flex items-center justify-center gap-2 pt-0.5" role="tablist" aria-label={`${ariaLabel} slides`}>
          {items.map((_, idx) => {
            const isActive = idx === activeIndex;
            return (
              <button
                key={idx}
                type="button"
                role="tab"
                aria-selected={isActive}
                aria-label={`Go to slide ${idx + 1} of ${count}`}
                onClick={() => scrollToIndex(idx)}
                className="min-w-[28px] min-h-[28px] flex items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#0A0A0A]"
              >
                <span
                  className={`block h-2 rounded-full transition-all duration-200 ${
                    isActive
                      ? 'w-6 bg-[#0A0A0A]'
                      : 'w-2 bg-[#0A0A0A]/20 hover:bg-[#0A0A0A]/40'
                  }`}
                />
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
