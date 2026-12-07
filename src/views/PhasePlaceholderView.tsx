import React, { useState } from 'react';
import { motion } from 'motion/react';
import {
  BarChart3,
  Lock,
  ShieldCheck,
  SlidersHorizontal,
  UserCheck,
} from 'lucide-react';
import {
  Button,
  Card,
  Carousel,
  Chip,
  EmptyState,
  ProgressBar,
  ProgressRing,
  RosterTimeline,
  UnitBadge,
  UnitKpiAccent,
} from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { UNCONFIRMED_MEMBER_BANNER_TEXT } from '../domain/onboarding';
import {
  canAccessAdminPanel,
  canAccessUnitRostersAndKpis,
  getUnitName,
  isLeadershipRole,
} from '../domain/permissions';
import { parseNumericProgress } from '../domain/schedule';
import { getUnitTheme } from '../domain/unitThemes';
import type { NavTabId } from '../types/synergy';

interface PhasePlaceholderViewProps {
  section: 'rosters' | 'kpis';
  onNavigate: (tab: NavTabId) => void;
}

export function PhasePlaceholderView({ section, onNavigate }: PhasePlaceholderViewProps) {
  const { profile, units, rosterEntries, unitKpis, hodKpis } = useAuth();
  const [unitFilter, setUnitFilter] = useState<string>('all');

  if (!profile) return null;

  const unitLabel = getUnitName(profile.unitId, units);
  const canSeeHodKpis = isLeadershipRole(profile.role);
  const canOpenAdmin = canAccessAdminPanel(profile.role);
  const canSeeUnitRosterAndKpis = canAccessUnitRostersAndKpis(
    profile.role,
    profile.unitConfirmed,
  );

  // Enforce Phase 5 unconfirmed-member lockout in UI as well as Firestore rules
  if (!canSeeUnitRosterAndKpis) {
    return (
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
        className="space-y-6 max-w-2xl"
        data-testid={`unconfirmed-locked-${section}`}
      >
        <div>
          <h2 className="text-[28px] font-extrabold tracking-tight text-[#0A0A0A] leading-tight">
            {section === 'rosters' ? 'Service roster' : 'Performance KPIs'}
          </h2>
          <p className="text-sm text-[#5C5C5C] mt-1">
            {section === 'rosters'
              ? 'Unit rosters and packing assignments appear once your unit spot is confirmed.'
              : 'Unit KPI targets unlock as soon as your unit head confirms your spot.'}
          </p>
        </div>

        <div className="rounded-[16px] bg-[#FFF4CC] border border-[#FFC20E] px-5 py-4 flex items-start gap-3">
          <span className="w-9 h-9 rounded-full bg-[#FFC20E] text-[#0A0A0A] flex items-center justify-center shrink-0">
            <Lock className="w-4 h-4" aria-hidden="true" />
          </span>
          <div>
            <p className="text-sm font-extrabold text-[#0A0A0A]">
              {UNCONFIRMED_MEMBER_BANNER_TEXT}
            </p>
            <p className="text-xs text-[#5C5C5C] mt-0.5 leading-relaxed">
              Requested department: <strong className="text-[#0A0A0A]">{unitLabel}</strong>.
              While you wait, you have full access to service schedules, SOPs, team rules,
              and general Sync questions.
            </p>
          </div>
        </div>

        <Card padding="none">
          <EmptyState
            illustration="calm"
            unitId={profile.unitId}
            title={
              section === 'rosters'
                ? 'Unit rosters are locked until confirmed'
                : 'Unit KPIs are locked until confirmed'
            }
            description="Your Unit Head or Admin can confirm your spot in one tap, and everything for your unit will unlock automatically."
            action={
              <div className="flex flex-wrap items-center justify-center gap-2.5">
                <Button variant="primary" onClick={() => onNavigate('library')}>
                  Browse SOPs &amp; Rules
                </Button>
                <Button variant="outlined" onClick={() => onNavigate('dashboard')}>
                  Back to Home
                </Button>
              </div>
            }
          />
        </Card>
      </motion.div>
    );
  }

  if (section === 'rosters') {
    const filteredRoster =
      unitFilter === 'all'
        ? rosterEntries
        : rosterEntries.filter((r) => r.unitId === unitFilter);

    return (
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
        className="space-y-6"
      >
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h2 className="text-[28px] font-extrabold tracking-tight text-[#0A0A0A] leading-tight">
              Service roster
            </h2>
            <p className="text-sm text-[#5C5C5C] mt-1">
              See who&apos;s packing, when to set up, and where each unit serves.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {rosterEntries.length > 0 && (
              <div>
                <label htmlFor="roster-unit-filter" className="sr-only">
                  Filter roster by unit
                </label>
                <select
                  id="roster-unit-filter"
                  value={unitFilter}
                  onChange={(e) => setUnitFilter(e.target.value)}
                  className="min-h-[44px] pl-4 pr-9 py-2 rounded-xl border border-[#0A0A0A]/15 bg-white text-sm font-medium text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
                >
                  <option value="all">All visible units</option>
                  {units.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {canOpenAdmin && (
              <Button
                variant="outlined"
                size="sm"
                onClick={() => onNavigate('admin')}
                leftIcon={<SlidersHorizontal className="w-4 h-4" aria-hidden="true" />}
              >
                Manage rosters
              </Button>
            )}
          </div>
        </div>

        {filteredRoster.length === 0 ? (
          <Card padding="none">
            <EmptyState
              illustration="calm"
              unitId={unitFilter !== 'all' ? unitFilter : profile.unitId}
              title="Nothing assigned yet. Enjoy the calm."
              description="Once rosters are added for upcoming services, your team's packing and setup assignments will show up here."
              action={
                canOpenAdmin ? (
                  <Button variant="primary" onClick={() => onNavigate('admin')}>
                    Open Admin Panel
                  </Button>
                ) : undefined
              }
            />
          </Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredRoster.map((entry) => {
              const isMine = entry.assignedUserId === profile.uid;
              return (
                <Card key={entry.id} interactive padding="md" className="space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1.5 min-w-0">
                      <UnitBadge
                        unitId={entry.unitId}
                        label={getUnitName(entry.unitId, units)}
                        size="sm"
                      />
                      <h3 className="text-base font-extrabold text-[#0A0A0A]">
                        {entry.dutyRole}
                      </h3>
                      <p className="text-xs text-[#5C5C5C]">
                        {entry.serviceName} ·{' '}
                        <span className="font-mono tabular-nums">{entry.date}</span>
                      </p>
                    </div>
                    {isMine && <Chip tone="yellow">Your duty</Chip>}
                  </div>

                  <div className="flex items-center gap-2 text-xs text-[#5C5C5C]">
                    <UserCheck className="w-3.5 h-3.5 text-[#0A0A0A] shrink-0" aria-hidden="true" />
                    <span>
                      Who&apos;s packing:{' '}
                      <strong className="text-[#0A0A0A] font-semibold">
                        {entry.assignedUserName}
                      </strong>
                    </span>
                  </div>

                  <div className="pt-3 border-t border-[#0A0A0A]/[0.06]">
                    <RosterTimeline
                      packingTime={entry.packingTime}
                      packingVenue={entry.packingVenue}
                      setupTime={entry.setupTime}
                      setupLocation={entry.setupLocation}
                      serviceName={entry.serviceName}
                    />
                  </div>
                </Card>
              );
            })}
          </div>
        )}
      </motion.div>
    );
  }

  // KPIs View (strict role scoping: HOD KPIs NEVER rendered for members, archived hidden from active view)
  const activeUnitKpis = unitKpis.filter((k) => !k.isArchived);
  const activeHodKpis = hodKpis.filter((k) => !k.isArchived);

  const unitKpiSlides = activeUnitKpis.map((kpi) => {
    const pct = parseNumericProgress(kpi.currentValue, kpi.target);
    const kpiTheme = getUnitTheme(kpi.unitId);
    return (
      <Card
        key={kpi.id}
        interactive
        padding="md"
        className={`relative overflow-hidden h-full min-h-[224px] flex flex-col justify-between gap-4 ${kpiTheme?.kpiCardAccentClass ?? ''}`}
      >
        <UnitKpiAccent unitId={kpi.unitId} />
        <div className="relative z-10 flex items-start justify-between gap-3">
          <div className="space-y-1.5 min-w-0">
            <UnitBadge
              unitId={kpi.unitId}
              label={getUnitName(kpi.unitId, units)}
              size="sm"
            />
            <h4 className="text-base font-extrabold text-[#0A0A0A] leading-snug">
              {kpi.title}
            </h4>
            <p className="text-xs text-[#5C5C5C]">{kpi.period}</p>
          </div>
          <ProgressRing value={pct} size={56} strokeWidth={5} label={kpi.title} />
        </div>

        <div className="relative z-10 space-y-2.5">
          <div className="flex items-baseline gap-1.5">
            <span className="text-[28px] font-extrabold tracking-tight tabular-nums text-[#0A0A0A] leading-none">
              {kpi.currentValue}
            </span>
            <span className="text-sm font-semibold text-[#5C5C5C] tabular-nums">
              / {kpi.target}
            </span>
          </div>
          <ProgressBar
            value={pct}
            ariaLabel={`${kpi.title} progress`}
            height="sm"
            unitId={kpi.unitId}
          />
          <p className="text-xs text-[#5C5C5C] leading-relaxed">{kpi.description}</p>
        </div>
      </Card>
    );
  });

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
      className="space-y-7"
    >
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-[28px] font-extrabold tracking-tight text-[#0A0A0A] leading-tight">
            Performance KPIs
          </h2>
          <p className="text-sm text-[#5C5C5C] mt-1">
            Clear unit and leadership targets, protected by your role in Firestore.
          </p>
        </div>

        {canOpenAdmin && (
          <Button
            variant="outlined"
            size="sm"
            onClick={() => onNavigate('admin')}
            leftIcon={<SlidersHorizontal className="w-4 h-4" aria-hidden="true" />}
          >
            Manage KPIs
          </Button>
        )}
      </div>

      {/* Explicit Visibility Scope Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card padding="md" className="space-y-2">
          <div className="flex items-center gap-2.5">
            <span
              className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${
                canSeeHodKpis
                  ? 'bg-[#FFC20E] text-[#0A0A0A]'
                  : 'bg-[#F2F2EC] text-[#5C5C5C]'
              }`}
              aria-hidden="true"
            >
              {canSeeHodKpis ? (
                <ShieldCheck className="w-4 h-4" />
              ) : (
                <Lock className="w-4 h-4" />
              )}
            </span>
            <h3 className="text-sm font-extrabold text-[#0A0A0A]">HOD-level KPIs</h3>
          </div>
          <p className="text-sm text-[#5C5C5C] leading-relaxed">
            {canSeeHodKpis
              ? profile.role === 'unit_head'
                ? 'Visible to your Unit Head role (read-only). Only Admins and the HOD can add or update these.'
                : 'Visible and editable for your leadership role. Never shown to general members.'
              : 'Leadership only. Hidden from member accounts directly in Firestore security rules.'}
          </p>
        </Card>

        <Card padding="md" className="space-y-2">
          <div className="flex items-center gap-2.5">
            <span
              className="w-8 h-8 rounded-full bg-[#FFF4CC] text-[#0A0A0A] flex items-center justify-center shrink-0"
              aria-hidden="true"
            >
              <BarChart3 className="w-4 h-4" />
            </span>
            <h3 className="text-sm font-extrabold text-[#0A0A0A]">Unit-level KPIs</h3>
          </div>
          <p className="text-sm text-[#5C5C5C] leading-relaxed">
            {profile.role === 'admin' || profile.role === 'hod'
              ? 'You can view and manage KPIs across all four ministry units.'
              : profile.role === 'unit_head'
                ? `You can view and update KPIs specifically for ${unitLabel}.`
                : profile.unitId
                  ? `You can view live targets published for ${unitLabel}.`
                  : 'Pick your unit on Home to see your unit goals.'}
          </p>
        </Card>
      </div>

      {/* HOD KPIs — strictly rendered ONLY for leadership */}
      {canSeeHodKpis && activeHodKpis.length > 0 && (
        <section className="space-y-3">
          <h3 className="text-base font-extrabold text-[#0A0A0A]">
            HOD-level KPIs (Leadership)
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {activeHodKpis.map((kpi) => {
              const pct = parseNumericProgress(kpi.currentValue, kpi.target);
              return (
                <Card key={kpi.id} interactive padding="md" className="space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <Chip tone="dark" className="mb-2">
                        Department-wide
                      </Chip>
                      <h4 className="text-base font-extrabold text-[#0A0A0A]">
                        {kpi.title}
                      </h4>
                      <p className="text-xs text-[#5C5C5C] mt-0.5">{kpi.period}</p>
                    </div>
                    <ProgressRing value={pct} size={56} strokeWidth={5} label={kpi.title} />
                  </div>
                  <div className="space-y-2">
                    <div className="flex items-baseline gap-1.5">
                      <span className="text-[28px] font-extrabold tabular-nums text-[#0A0A0A] leading-none">
                        {kpi.currentValue}
                      </span>
                      <span className="text-sm font-semibold text-[#5C5C5C] tabular-nums">
                        / {kpi.target}
                      </span>
                    </div>
                    <ProgressBar value={pct} ariaLabel={`${kpi.title} progress`} height="sm" />
                    <p className="text-xs text-[#5C5C5C] leading-relaxed">
                      {kpi.description}
                    </p>
                  </div>
                </Card>
              );
            })}
          </div>
        </section>
      )}

      {/* Unit KPIs Carousel */}
      <section className="space-y-3">
        {activeUnitKpis.length === 0 ? (
          <Card padding="none">
            <EmptyState
              illustration="calm"
              unitId={profile.unitId}
              title="No active unit KPIs yet"
              description="Targets will show up here as soon as your Unit Head or HOD publishes them."
              action={
                !profile.unitId ? (
                  <Button variant="primary" onClick={() => onNavigate('dashboard')}>
                    Pick your unit on Home
                  </Button>
                ) : undefined
              }
            />
          </Card>
        ) : (
          <Carousel
            ariaLabel="Unit-level KPIs"
            items={unitKpiSlides}
            slideClassName="w-[88%] sm:w-[68%] md:w-[calc(50%-8px)]"
            headerLeft={
              <div>
                <h3 className="text-base font-extrabold text-[#0A0A0A]">
                  Unit-level KPIs
                </h3>
                <p className="text-xs text-[#5C5C5C]">
                  Swipe through current targets
                </p>
              </div>
            }
          />
        )}
      </section>
    </motion.div>
  );
}
