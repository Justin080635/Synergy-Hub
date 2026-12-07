import React, { useMemo } from 'react';
import { Cake } from 'lucide-react';
import { Avatar, Card, Chip, UnitBadge } from './ui';
import {
  MONTH_NAMES,
  getBirthdaysInMonth,
  getLagosMonthAndDay,
} from '../domain/memberDetails';
import { getUnitName } from '../domain/permissions';
import type { MemberDetails, MinistryUnit, UserProfile } from '../types/synergy';

interface BirthdaysThisMonthCardProps {
  members: readonly UserProfile[];
  memberDetailsByUid: Record<string, MemberDetails>;
  units: MinistryUnit[];
  now?: Date;
  heading?: string;
  subheading?: string;
  showUnit?: boolean;
  onSelectMember?: (member: UserProfile) => void;
  testId?: string;
}

export function BirthdaysThisMonthCard({
  members,
  memberDetailsByUid,
  units,
  now,
  heading,
  subheading,
  showUnit = false,
  onSelectMember,
  testId = 'birthdays-this-month-card',
}: BirthdaysThisMonthCardProps) {
  const effectiveNow = useMemo(() => now ?? new Date(), [now]);
  const { month } = useMemo(
    () => getLagosMonthAndDay(effectiveNow),
    [effectiveNow],
  );
  const monthName = MONTH_NAMES[month - 1] ?? 'This month';

  const birthdays = useMemo(
    () => getBirthdaysInMonth(members, memberDetailsByUid, effectiveNow),
    [effectiveNow, memberDetailsByUid, members],
  );

  return (
    <Card padding="md" className="space-y-4" data-testid={testId}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="w-9 h-9 rounded-full bg-[#FFF4CC] text-[#0A0A0A] flex items-center justify-center shrink-0">
            <Cake className="w-4 h-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h3 className="text-base font-extrabold text-[#0A0A0A] leading-snug">
              {heading ?? `Birthdays in ${monthName}`}
            </h3>
            <p className="text-xs text-[#5C5C5C]">
              {subheading ?? 'Celebrate team members on their special day'}
            </p>
          </div>
        </div>

        <Chip tone={birthdays.length > 0 ? 'yellow' : 'neutral'}>
          {birthdays.length}{' '}
          {birthdays.length === 1 ? 'celebrant' : 'celebrants'}
        </Chip>
      </div>

      {birthdays.length === 0 ? (
        <p className="text-xs text-[#5C5C5C] rounded-xl bg-[#FAFAF7] px-3.5 py-3">
          No birthdays recorded for {monthName} yet.
        </p>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {birthdays.map((entry) => {
            const interactive = Boolean(onSelectMember);
            const Wrapper = interactive ? 'button' : 'div';
            return (
              <Wrapper
                key={entry.member.uid}
                {...(interactive
                  ? {
                      type: 'button' as const,
                      onClick: () => onSelectMember?.(entry.member),
                    }
                  : {})}
                data-testid={`birthday-entry-${entry.member.uid}`}
                className={`w-full text-left rounded-2xl px-3.5 py-2.5 border transition-colors flex items-center justify-between gap-3 ${
                  entry.isToday
                    ? 'bg-[#FFFDF2] border-[#FFC20E]'
                    : 'bg-[#FAFAF7] border-[#0A0A0A]/[0.06]'
                } ${interactive ? 'hover:bg-[#FFF4CC]/60 cursor-pointer' : ''}`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Avatar
                    name={entry.member.displayName}
                    src={entry.member.photoURL}
                    size="sm"
                  />
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-[#0A0A0A] truncate">
                      {entry.details.preferredName || entry.member.displayName}
                    </p>
                    <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                      {showUnit && entry.member.unitId && (
                        <UnitBadge
                          unitId={entry.member.unitId}
                          label={getUnitName(entry.member.unitId, units)}
                          size="sm"
                        />
                      )}
                      {!showUnit && (
                        <span className="text-[11px] text-[#5C5C5C] truncate">
                          {entry.details.memberType === 'student'
                            ? entry.details.hostel || 'Student'
                            : entry.details.memberType === 'professional'
                              ? 'Professional'
                              : entry.member.memberCode}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <Chip
                  tone={entry.isToday ? 'yellow' : 'neutral'}
                  className="shrink-0 font-mono text-[11px]"
                >
                  {entry.isToday ? `${entry.label} · Today!` : entry.label}
                </Chip>
              </Wrapper>
            );
          })}
        </div>
      )}
    </Card>
  );
}
