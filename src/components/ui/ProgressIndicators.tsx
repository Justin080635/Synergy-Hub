import React from 'react';
import { motion } from 'motion/react';

export interface ProgressRingProps {
  value: number; // 0..100
  size?: number;
  strokeWidth?: number;
  label?: string;
  sublabel?: string;
  trackColor?: string;
  fillColor?: string;
  className?: string;
}

export function ProgressRing({
  value,
  size = 64,
  strokeWidth = 6,
  label,
  sublabel,
  trackColor = '#EFEFEA',
  fillColor = '#FFC20E',
  className = '',
}: ProgressRingProps) {
  const clamped = Math.max(0, Math.min(100, value));
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - clamped / 100);

  return (
    <div
      className={`relative inline-flex items-center justify-center shrink-0 ${className}`}
      style={{ width: size, height: size }}
      role="progressbar"
      aria-valuenow={clamped}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={label ?? 'Progress'}
    >
      <svg width={size} height={size} className="-rotate-90" aria-hidden="true">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={trackColor}
          strokeWidth={strokeWidth}
        />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={clamped === 100 ? '#16A34A' : fillColor}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          initial={{ strokeDashoffset: circumference }}
          animate={{ strokeDashoffset: dashOffset }}
          transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center leading-none">
        <span className="text-xs font-extrabold tabular-nums text-[#0A0A0A]">
          {Math.round(clamped)}%
        </span>
        {sublabel && (
          <span className="text-[10px] font-medium text-[#5C5C5C] mt-0.5">
            {sublabel}
          </span>
        )}
      </div>
    </div>
  );
}

export interface ProgressBarProps {
  value: number; // 0..100
  ariaLabel: string;
  completeGreen?: boolean;
  height?: 'sm' | 'md';
  unitId?: string | null;
  className?: string;
}

export function ProgressBar({
  value,
  ariaLabel,
  completeGreen = false,
  height = 'md',
  unitId,
  className = '',
}: ProgressBarProps) {
  const clamped = Math.max(0, Math.min(100, value));
  const barColor = completeGreen && clamped === 100 ? 'bg-[#16A34A]' : 'bg-[#FFC20E]';

  return (
    <div
      role="progressbar"
      aria-label={ariaLabel}
      aria-valuenow={clamped}
      aria-valuemin={0}
      aria-valuemax={100}
      className={`relative w-full rounded-full bg-[#EFEFEA] overflow-hidden ${
        height === 'sm' ? 'h-2' : 'h-2.5'
      } ${className}`}
    >
      <motion.div
        className={`h-full rounded-full ${barColor}`}
        initial={{ scaleX: 0 }}
        animate={{ scaleX: clamped / 100 }}
        style={{ transformOrigin: 'left center' }}
        transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
      />
      {unitId === 'audio-editing' && clamped > 0 && (
        <span
          aria-hidden="true"
          className="unit-bar-playhead pointer-events-none absolute inset-y-0 left-0 w-1 rounded-full bg-[#0A0A0A]/80"
        />
      )}
    </div>
  );
}
