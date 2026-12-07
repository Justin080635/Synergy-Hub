import React from 'react';
import { CalendarClock, MapPin, Package, Wrench } from 'lucide-react';
import { formatTime12Hour } from '../../domain/schedule';

export interface RosterTimelineProps {
  packingTime: string;
  packingVenue: string;
  setupTime: string;
  setupLocation: string;
  serviceName: string;
  serviceTime?: string;
  setupActive?: boolean;
  className?: string;
}

/**
 * Member-first visual timeline showing Pack -> Set up -> Service milestones.
 */
export function RosterTimeline({
  packingTime,
  packingVenue,
  setupTime,
  setupLocation,
  serviceName,
  serviceTime,
  setupActive = false,
  className = '',
}: RosterTimelineProps) {
  const steps = [
    {
      id: 'pack',
      label: 'What to pack',
      time: formatTime12Hour(packingTime),
      detail: packingVenue,
      icon: Package,
      highlight: false,
    },
    {
      id: 'setup',
      label: 'When to set up',
      time: formatTime12Hour(setupTime),
      detail: setupLocation,
      icon: Wrench,
      highlight: setupActive,
    },
    {
      id: 'service',
      label: serviceName,
      time: serviceTime ? formatTime12Hour(serviceTime) : 'Service start',
      detail: 'Ready for live service',
      icon: CalendarClock,
      highlight: false,
    },
  ];

  return (
    <ol className={`relative space-y-3 ${className}`} aria-label="Service preparation timeline">
      {steps.map((step, idx) => {
        const Icon = step.icon;
        const isLast = idx === steps.length - 1;
        return (
          <li key={step.id} className="relative flex items-start gap-3">
            {!isLast && (
              <span
                aria-hidden="true"
                className="absolute left-[15px] top-8 bottom-[-12px] w-[2px] bg-[#EFEFEA]"
              />
            )}
            <span
              aria-hidden="true"
              className={`relative z-10 w-8 h-8 rounded-full flex items-center justify-center shrink-0 transition-colors ${
                step.highlight
                  ? 'bg-[#FFC20E] text-[#0A0A0A] ring-2 ring-[#0A0A0A]'
                  : idx === 0
                    ? 'bg-[#FFF4CC] text-[#0A0A0A]'
                    : 'bg-[#F2F2EC] text-[#0A0A0A]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
            </span>

            <div className="min-w-0 flex-1 pt-0.5">
              <div className="flex items-baseline justify-between gap-2">
                <p className="text-xs font-bold text-[#0A0A0A]">{step.label}</p>
                <span className="text-xs font-mono font-semibold tabular-nums text-[#0A0A0A] shrink-0">
                  {step.time}
                </span>
              </div>
              <p className="text-xs text-[#5C5C5C] mt-0.5 flex items-start gap-1 leading-snug">
                {idx === 1 && <MapPin className="w-3 h-3 shrink-0 mt-0.5 text-[#5C5C5C]" aria-hidden="true" />}
                <span>{step.detail}</span>
              </p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
