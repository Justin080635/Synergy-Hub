import React from 'react';
import { motion } from 'motion/react';
import {
  BarChart3,
  Lock,
  ShieldCheck,
  SlidersHorizontal,
} from 'lucide-react';
import {
  Button,
  Card,
  Carousel,
  Chip,
  EmptyState,
  ProgressBar,
  ProgressRing,
  UnitBadge,
  UnitKpiAccent,
} from '../components/ui';
import { PublishedRosterViewer } from '../components/roster/PublishedRosterViewer';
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
import { computeActionPointMetrics } from '../domain/actionPoints';
import type { NavTabId } from '../types/synergy';

interface PhasePlaceholderViewProps {
  section: 'rosters' | 'kpis';
  onNavigate: (tab: NavTabId) => void;
}

export function PhasePlaceholderView({ section, onNavigate }: PhasePlaceholderViewProps) {
  const { profile, units, unitKpis, hodKpis, actionItems } = useAuth();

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
        className="space-y-6 max-w-3xl mx-auto"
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
    return (
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
      >
        <PublishedRosterViewer onNavigate={onNavigate} />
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

      {/* Action Points Operational KPIs Strip */}
      {(() => {
        const scopedItems =
          profile.role === 'admin' || profile.role === 'hod'
            ? actionItems
            : actionItems.filter((a) => a.unitId === profile.unitId);
        const apMetrics = computeActionPointMetrics(scopedItems);
        return (
          <Card padding="md" className="space-y-3" data-testid="kpi-action-points-strip">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#666666]">
                  Action points health · {profile.role === 'admin' || profile.role === 'hod' ? 'All units' : unitLabel}
                </p>
                <p className="text-sm font-bold text-[#0A0A0A] mt-0.5">
                  Weekly review follow-through &amp; recurring fault rate
                </p>
              </div>
              <Button variant="outlined" size="sm" onClick={() => onNavigate('actions')}>
                Open Weekly Review
              </Button>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div className="rounded-[12px] bg-[#FAFAF7] border border-[#EBEBE5] p-3">
                <p className="text-[11px] font-semibold text-[#5C5C5C]">Open items</p>
                <p className="text-2xl font-extrabold tabular-nums text-[#0A0A0A] mt-1">
                  {apMetrics.openCount}
                </p>
                <p className="text-[11px] text-[#666666] mt-0.5">
                  {apMetrics.waitingVerificationCount} awaiting verify
                </p>
              </div>
              <div className="rounded-[12px] bg-[#FAFAF7] border border-[#EBEBE5] p-3">
                <p className="text-[11px] font-semibold text-[#5C5C5C]">Avg days to close</p>
                <p className="text-2xl font-extrabold tabular-nums text-[#0A0A0A] mt-1">
                  {apMetrics.avgDaysToClose > 0 ? `${apMetrics.avgDaysToClose}d` : '—'}
                </p>
                <p className="text-[11px] text-[#666666] mt-0.5">
                  {apMetrics.closedCount} resolved
                </p>
              </div>
              <div className="rounded-[12px] bg-[#FAFAF7] border border-[#EBEBE5] p-3">
                <p className="text-[11px] font-semibold text-[#5C5C5C]">Repeat rate</p>
                <p className="text-2xl font-extrabold tabular-nums text-[#0A0A0A] mt-1">
                  {apMetrics.repeatRatePercent}%
                </p>
                <p className="text-[11px] text-[#666666] mt-0.5">
                  {apMetrics.topRepeatThreads.length} repeat thread{apMetrics.topRepeatThreads.length === 1 ? '' : 's'}
                </p>
              </div>
            </div>
          </Card>
        );
      })()}

      {/* Explicit Visibility Scope Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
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
