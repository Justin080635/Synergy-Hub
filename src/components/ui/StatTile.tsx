import React, { type ReactNode } from 'react';
import { Card } from './Card';

export interface StatTileProps {
  title: string;
  value: ReactNode;
  subtitle?: string;
  badge?: ReactNode;
  action?: ReactNode;
  className?: string;
}

/**
 * Single-purpose stat tile: one title, one key number or status, and one optional action.
 */
export function StatTile({
  title,
  value,
  subtitle,
  badge,
  action,
  className = '',
}: StatTileProps) {
  return (
    <Card interactive={Boolean(action)} padding="md" className={`flex flex-col justify-between gap-4 ${className}`}>
      <div className="flex items-start justify-between gap-3">
        <p className="text-xs font-semibold text-[#5C5C5C]">{title}</p>
        {badge}
      </div>

      <div>
        <div className="text-[28px] sm:text-[32px] font-extrabold tracking-tight tabular-nums text-[#0A0A0A] leading-none">
          {value}
        </div>
        {subtitle && (
          <p className="text-xs text-[#5C5C5C] mt-2 leading-relaxed">{subtitle}</p>
        )}
      </div>

      {action && <div className="pt-1">{action}</div>}
    </Card>
  );
}
