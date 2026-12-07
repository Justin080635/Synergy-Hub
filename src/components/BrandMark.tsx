import React from 'react';

interface BrandMarkProps {
  size?: 'sm' | 'md' | 'lg';
  inverted?: boolean;
}

export function BrandMark({ size = 'md', inverted = false }: BrandMarkProps) {
  const dims =
    size === 'sm'
      ? 'w-8 h-8 rounded-lg'
      : size === 'lg'
        ? 'w-11 h-11 rounded-xl'
        : 'w-9 h-9 rounded-xl';

  return (
    <span
      className={`${dims} ${
        inverted ? 'bg-[#FFC20E] text-[#0A0A0A]' : 'bg-[#0A0A0A] text-[#FFC20E]'
      } inline-flex items-center justify-center shrink-0`}
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        className="w-5 h-5"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M4 12h3l2.2-5 3.6 10 2.2-5H20" />
        <path d="M5 18h14" strokeOpacity="0.45" />
      </svg>
    </span>
  );
}
