import React from 'react';

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'TM';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export interface AvatarProps {
  name: string;
  src?: string;
  size?: 'sm' | 'md' | 'lg';
  inverted?: boolean;
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<AvatarProps['size']>, string> = {
  sm: 'w-9 h-9 text-xs',
  md: 'w-12 h-12 text-sm',
  lg: 'w-14 h-14 text-base',
};

export function Avatar({
  name,
  src,
  size = 'md',
  inverted = false,
  className = '',
}: AvatarProps) {
  if (src) {
    return (
      <img
        src={src}
        alt={name}
        referrerPolicy="no-referrer"
        className={`rounded-full object-cover shrink-0 ring-2 ${
          inverted ? 'ring-white/20' : 'ring-[#FFC20E]/45'
        } ${SIZE_CLASSES[size]} ${className}`}
      />
    );
  }

  return (
    <span
      aria-hidden="true"
      className={`rounded-full font-extrabold flex items-center justify-center shrink-0 select-none ${
        inverted
          ? 'bg-[#FFC20E] text-[#0A0A0A]'
          : 'bg-[#0A0A0A] text-[#FFC20E]'
      } ${SIZE_CLASSES[size]} ${className}`}
    >
      {getInitials(name)}
    </span>
  );
}
