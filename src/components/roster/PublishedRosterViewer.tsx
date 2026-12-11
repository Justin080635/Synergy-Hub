import React, { useMemo, useState } from 'react';
import {
  Archive,
  Backpack,
  Calendar,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  ClipboardPaste,
  Disc3,
  Download,
  FileText,
  List,
  Radio,
  Search,
  SlidersHorizontal,
  UserCheck,
} from 'lucide-react';
import {
  Avatar,
  Button,
  Card,
  Chip,
  EmptyState,
  RosterTimeline,
  UnitBadge,
} from '../ui';
import { DutyStatusChip, MemberDutyPanel } from './MemberDutyActionsModal';
import { RosterInputWorkspace } from './RosterInputWorkspace';
import { PackingSection } from '../packing/PackingSection';
import { ConsoleLiveFeedbackFeed, RecordingPipelineBoard } from '../duties';
import { useAuth } from '../../context/AuthContext';
import {
  canViewLiveFeedbackFeed,
  canViewPipeline,
} from '../../domain/dutyPipeline';
import {
  canAccessAdminPanel,
  getUnitName,
} from '../../domain/permissions';
import { exportRosterAsPdf, exportRosterAsPng } from '../../domain/rosterExport';
import { formatRosterDateFriendly, toIsoDate } from '../../domain/rosterParser';
import { ROSTER_EVENT_TYPE_LABELS } from '../../domain/rosterRoles';
import { formatTime12Hour } from '../../domain/schedule';
import type { NavTabId, RosterEntry, UnitSlug } from '../../types/synergy';

const MONTH_LABELS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

interface PublishedRosterViewerProps {
  onNavigate: (tab: NavTabId) => void;
}

export function PublishedRosterViewer({ onNavigate }: PublishedRosterViewerProps) {
  const {
    profile,
    units,
    directory,
    rosterEntries,
    packingTemplates,
    recordingPipelines,
    liveFeedbackItems,
    rosterSection,
    setRosterSection,
    notify,
  } = useAuth();
  const [unitFilter, setUnitFilter] = useState<string>('all');
  const [timeScope, setTimeScope] = useState<'upcoming' | 'past'>('upcoming');
  const [viewMode, setViewMode] = useState<'cards' | 'calendar'>('cards');
  const [searchQuery, setSearchQuery] = useState('');
  const [showAddRoster, setShowAddRoster] = useState(false);
  const [exportingPng, setExportingPng] = useState(false);
  const [selectedCalDate, setSelectedCalDate] = useState<string | null>(null);

  const todayIso = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const initialDate = useMemo(() => {
    const firstUpcoming = rosterEntries.find((r) => r.date >= todayIso);
    const ref = firstUpcoming?.date || todayIso;
    return {
      year: Number(ref.slice(0, 4)) || new Date().getFullYear(),
      month: Number(ref.slice(5, 7)) || new Date().getMonth() + 1,
    };
  }, [rosterEntries, todayIso]);

  const [calYear, setCalYear] = useState(initialDate.year);
  const [calMonth, setCalMonth] = useState(initialDate.month);

  if (!profile) return null;

  const canFilterAllUnits = profile.role === 'admin' || profile.role === 'hod';
  const canCreateRoster =
    profile.role === 'admin' || profile.role === 'hod' || profile.role === 'unit_head';
  const lockedUnit: UnitSlug | null =
    profile.role === 'unit_head' && profile.unitId ? profile.unitId : null;
  const unitLabel = getUnitName(profile.unitId, units);
  const canOpenAdmin = canAccessAdminPanel(profile.role);

  const photoByUid = useMemo(() => {
    const map = new Map<string, string>();
    for (const m of directory) {
      if (m.photoURL) map.set(m.uid, m.photoURL);
    }
    return map;
  }, [directory]);

  const scopedEntries = useMemo(
    () =>
      canFilterAllUnits
        ? rosterEntries
        : rosterEntries.filter(
            (r) =>
              (profile.unitId && r.unitId === profile.unitId) ||
              r.assignedUserId === profile.uid,
          ),
    [canFilterAllUnits, rosterEntries, profile.unitId, profile.uid],
  );

  // Highlighted "My upcoming duties" section
  const myUpcomingDuties = useMemo(
    () =>
      rosterEntries
        .filter((r) => r.assignedUserId === profile.uid && r.date >= todayIso)
        .sort((a, b) => a.date.localeCompare(b.date)),
    [rosterEntries, profile.uid, todayIso],
  );

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return scopedEntries
      .filter((r) => (!canFilterAllUnits || unitFilter === 'all' ? true : r.unitId === unitFilter))
      .filter((r) => (timeScope === 'upcoming' ? r.date >= todayIso : r.date < todayIso))
      .filter((r) => {
        if (!q) return true;
        return (
          r.assignedUserName.toLowerCase().includes(q) ||
          r.dutyRole.toLowerCase().includes(q) ||
          r.serviceName.toLowerCase().includes(q) ||
          r.date.includes(q) ||
          getUnitName(r.unitId, units).toLowerCase().includes(q)
        );
      })
      .sort((a, b) =>
        timeScope === 'upcoming' ? a.date.localeCompare(b.date) : b.date.localeCompare(a.date),
      );
  }, [scopedEntries, canFilterAllUnits, unitFilter, timeScope, todayIso, searchQuery, units]);

  // Group cards cleanly by date
  const groupedByDate = useMemo(() => {
    const map = new Map<string, RosterEntry[]>();
    for (const e of filteredEntries) {
      const list = map.get(e.date) ?? [];
      list.push(e);
      map.set(e.date, list);
    }
    return Array.from(map.entries()).map(([date, entries]) => ({
      date,
      serviceName: entries[0]?.serviceName || 'Church Service',
      setupTime: entries[0]?.setupTime || '',
      entries,
    }));
  }, [filteredEntries]);

  // Calendar grid cells
  const calendarCells = useMemo(() => {
    const firstWd = new Date(Date.UTC(calYear, calMonth - 1, 1)).getUTCDay();
    const days = new Date(Date.UTC(calYear, calMonth, 0)).getUTCDate();
    const byDate = new Map<string, RosterEntry[]>();
    for (const e of scopedEntries) {
      if (canFilterAllUnits && unitFilter !== 'all' && e.unitId !== unitFilter) continue;
      const list = byDate.get(e.date) ?? [];
      list.push(e);
      byDate.set(e.date, list);
    }
    const cells: Array<
      | { empty: true; key: string }
      | { empty: false; key: string; day: number; iso: string; entries: RosterEntry[] }
    > = [];
    for (let i = 0; i < firstWd; i += 1) {
      cells.push({ empty: true, key: `rpad-${i}` });
    }
    for (let d = 1; d <= days; d += 1) {
      const iso = toIsoDate(calYear, calMonth, d);
      cells.push({
        empty: false,
        key: iso,
        day: d,
        iso,
        entries: byDate.get(iso) ?? [],
      });
    }
    return cells;
  }, [calYear, calMonth, scopedEntries, canFilterAllUnits, unitFilter]);

  const shiftMonth = (delta: number) => {
    const dt = new Date(Date.UTC(calYear, calMonth - 1 + delta, 1));
    setCalYear(dt.getUTCFullYear());
    setCalMonth(dt.getUTCMonth() + 1);
    setSelectedCalDate(null);
  };

  const buildExportMeta = () => {
    const scopeUnit: UnitSlug | 'all' = canFilterAllUnits
      ? unitFilter === 'all'
        ? 'all'
        : (unitFilter as UnitSlug)
      : (profile.unitId || 'all');
    const title =
      scopeUnit === 'all'
        ? 'Technical Team Service Roster'
        : `${getUnitName(scopeUnit, units)} Roster`;
    const entriesForExport =
      viewMode === 'calendar'
        ? scopedEntries.filter((e) =>
            e.date.startsWith(`${calYear}-${String(calMonth).padStart(2, '0')}`),
          )
        : filteredEntries;
    const subtitle =
      viewMode === 'calendar'
        ? `${MONTH_LABELS[calMonth - 1]} ${calYear} · ${entriesForExport.length} assignments`
        : `${timeScope === 'upcoming' ? 'Upcoming' : 'Archived'} · ${entriesForExport.length} assignments`;
    return {
      title,
      subtitle,
      entries: entriesForExport.length > 0 ? entriesForExport : filteredEntries,
      units,
      unitScope: scopeUnit,
    };
  };

  const handleExportPng = async () => {
    const meta = buildExportMeta();
    if (meta.entries.length === 0) {
      notify('error', 'No roster entries to export in this view.');
      return;
    }
    setExportingPng(true);
    try {
      const fileName = await exportRosterAsPng(meta);
      notify('success', `WhatsApp image saved (${fileName}).`);
    } catch {
      notify('error', 'Could not export image in this browser.');
    } finally {
      setExportingPng(false);
    }
  };

  const handleExportPdf = () => {
    const meta = buildExportMeta();
    if (meta.entries.length === 0) {
      notify('error', 'No roster entries to export in this view.');
      return;
    }
    const fileName = exportRosterAsPdf(meta);
    notify('success', `PDF roster downloaded (${fileName}).`);
  };

  const selectedDateEntries = useMemo(
    () =>
      selectedCalDate
        ? scopedEntries.filter(
            (e) =>
              e.date === selectedCalDate &&
              (!canFilterAllUnits || unitFilter === 'all' || e.unitId === unitFilter),
          )
        : [],
    [selectedCalDate, scopedEntries, canFilterAllUnits, unitFilter],
  );

  return (
    <div className="space-y-6" data-testid="member-roster-view">
      {/* Top Section Switcher: Schedule | Pack | Pipeline | Live Feed */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-1 border-b border-[#0A0A0A]/10">
        <div
          className="inline-flex flex-wrap items-center rounded-2xl bg-white border border-[#0A0A0A]/12 p-1 gap-1"
          role="tablist"
          aria-label="Roster sections"
        >
          <button
            type="button"
            role="tab"
            aria-selected={rosterSection === 'schedule'}
            data-testid="roster-tab-schedule"
            onClick={() => setRosterSection('schedule')}
            className={`inline-flex items-center gap-2 min-h-[40px] px-4 py-1.5 rounded-xl text-xs sm:text-sm font-extrabold transition-colors whitespace-nowrap shrink-0 ${
              rosterSection === 'schedule'
                ? 'bg-[#0A0A0A] text-[#FFC20E]'
                : 'text-[#5C5C5C] hover:text-[#0A0A0A]'
            }`}
          >
            <Calendar className="w-4 h-4" aria-hidden="true" />
            <span>Schedule</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={rosterSection === 'pack'}
            data-testid="roster-tab-pack"
            onClick={() => setRosterSection('pack')}
            className={`inline-flex items-center gap-2 min-h-[40px] px-4 py-1.5 rounded-xl text-xs sm:text-sm font-extrabold transition-colors whitespace-nowrap shrink-0 ${
              rosterSection === 'pack'
                ? 'bg-[#0A0A0A] text-[#FFC20E]'
                : 'text-[#5C5C5C] hover:text-[#0A0A0A]'
            }`}
          >
            <Backpack className="w-4 h-4" aria-hidden="true" />
            <span>Pack</span>
            {packingTemplates.length > 0 && (
              <span
                className={`px-1.5 py-0.5 rounded-md text-[10px] font-extrabold tabular-nums ${
                  rosterSection === 'pack'
                    ? 'bg-[#FFC20E]/20 text-[#FFC20E]'
                    : 'bg-[#0A0A0A]/8 text-[#0A0A0A]'
                }`}
              >
                {packingTemplates.length}
              </span>
            )}
          </button>
          {(profile.role === 'admin' ||
            profile.role === 'hod' ||
            profile.unitId === 'audio-editing' ||
            profile.unitId === 'quality-control' ||
            recordingPipelines.some((p) => canViewPipeline(profile, p))) && (
            <button
              type="button"
              role="tab"
              aria-selected={rosterSection === 'pipeline'}
              data-testid="roster-tab-pipeline"
              onClick={() => setRosterSection('pipeline')}
              className={`inline-flex items-center gap-2 min-h-[40px] px-4 py-1.5 rounded-xl text-xs sm:text-sm font-extrabold transition-colors whitespace-nowrap shrink-0 ${
                rosterSection === 'pipeline'
                  ? 'bg-[#0A0A0A] text-[#FFC20E]'
                  : 'text-[#5C5C5C] hover:text-[#0A0A0A]'
              }`}
            >
              <Disc3 className="w-4 h-4" aria-hidden="true" />
              <span>Pipeline</span>
              {recordingPipelines.filter((p) => canViewPipeline(profile, p) && p.stage !== 'published').length > 0 && (
                <span
                  className={`px-1.5 py-0.5 rounded-md text-[10px] font-extrabold tabular-nums ${
                    rosterSection === 'pipeline'
                      ? 'bg-[#FFC20E]/20 text-[#FFC20E]'
                      : 'bg-[#0A0A0A]/8 text-[#0A0A0A]'
                  }`}
                >
                  {recordingPipelines.filter((p) => canViewPipeline(profile, p) && p.stage !== 'published').length}
                </span>
              )}
            </button>
          )}
          {canViewLiveFeedbackFeed(profile) && (
            <button
              type="button"
              role="tab"
              aria-selected={rosterSection === 'live_feed'}
              data-testid="roster-tab-live-feed"
              onClick={() => setRosterSection('live_feed')}
              className={`inline-flex items-center gap-2 min-h-[40px] px-4 py-1.5 rounded-xl text-xs sm:text-sm font-extrabold transition-colors whitespace-nowrap shrink-0 ${
                rosterSection === 'live_feed'
                  ? 'bg-[#0A0A0A] text-[#FFC20E]'
                  : 'text-[#5C5C5C] hover:text-[#0A0A0A]'
              }`}
            >
              <Radio className="w-4 h-4" aria-hidden="true" />
              <span>Live Feed</span>
              {liveFeedbackItems.filter((i) => i.status !== 'fixed').length > 0 && (
                <span
                  className={`px-1.5 py-0.5 rounded-md text-[10px] font-extrabold tabular-nums ${
                    rosterSection === 'live_feed'
                      ? 'bg-[#FFC20E]/20 text-[#FFC20E]'
                      : 'bg-[#0A0A0A]/8 text-[#0A0A0A]'
                  }`}
                >
                  {liveFeedbackItems.filter((i) => i.status !== 'fixed').length}
                </span>
              )}
            </button>
          )}
        </div>
      </div>

      {rosterSection === 'pack' ? (
        <PackingSection />
      ) : rosterSection === 'pipeline' ? (
        <RecordingPipelineBoard />
      ) : rosterSection === 'live_feed' ? (
        <ConsoleLiveFeedbackFeed />
      ) : (
        <>
      {/* Header + Primary Actions */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h2 className="text-[28px] font-extrabold tracking-tight text-[#0A0A0A] leading-tight">
            Service roster
          </h2>
          <p className="text-sm text-[#5C5C5C] mt-1">
            {canFilterAllUnits
              ? 'Visual calendar, team assignments, archives, and WhatsApp-ready exports across all units.'
              : `Your upcoming duties and the ${unitLabel} service roster.`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {canCreateRoster && (
            <Button
              type="button"
              variant="primary"
              size="sm"
              onClick={() => setShowAddRoster((v) => !v)}
              leftIcon={<ClipboardPaste className="w-4 h-4" aria-hidden="true" />}
              data-testid="roster-page-add-btn"
            >
              {showAddRoster ? 'Close add roster' : 'Add roster'}
            </Button>
          )}
          <Button
            type="button"
            variant="outlined"
            size="sm"
            loading={exportingPng}
            loadingLabel="Creating..."
            onClick={() => void handleExportPng()}
            leftIcon={<Download className="w-4 h-4" aria-hidden="true" />}
            data-testid="roster-export-png-btn"
          >
            WhatsApp PNG
          </Button>
          <Button
            type="button"
            variant="outlined"
            size="sm"
            onClick={handleExportPdf}
            leftIcon={<FileText className="w-4 h-4" aria-hidden="true" />}
            data-testid="roster-export-pdf-btn"
          >
            Export PDF
          </Button>
          {canOpenAdmin && (
            <Button
              type="button"
              variant="tertiary"
              size="sm"
              onClick={() => onNavigate('admin')}
              leftIcon={<SlidersHorizontal className="w-4 h-4" aria-hidden="true" />}
            >
              Manage
            </Button>
          )}
        </div>
      </div>

      {/* Inline Add Roster Workspace for Admin / HOD / Unit Head */}
      {showAddRoster && canCreateRoster && (
        <RosterInputWorkspace
          lockedUnitId={lockedUnit}
          onClose={() => setShowAddRoster(false)}
          onPublished={() => setShowAddRoster(false)}
        />
      )}

      {/* Highlighted Section: My Upcoming Duties */}
      {myUpcomingDuties.length > 0 && (
        <div
          className="rounded-[24px] bg-[#0A0A0A] text-white border border-black/15 p-5 sm:p-6 space-y-4 shadow-sm"
          data-testid="my-upcoming-duties-card"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#FFC20E]">
                My upcoming duties
              </span>
              <h3 className="text-base font-extrabold text-white mt-0.5">
                You have {myUpcomingDuties.length}{' '}
                {myUpcomingDuties.length === 1 ? 'service duty' : 'service duties'} coming up
              </h3>
            </div>
            {profile.unitId && <UnitBadge unitId={profile.unitId} label={unitLabel} size="sm" />}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {myUpcomingDuties.slice(0, 4).map((duty) => (
              <div
                key={duty.id}
                className="rounded-2xl bg-white/[0.07] border border-white/12 p-3.5 space-y-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-xs font-extrabold text-[#FFC20E]">
                      {formatRosterDateFriendly(duty.date)}
                    </p>
                    <p className="text-sm font-extrabold text-white mt-0.5">{duty.dutyRole}</p>
                    <p className="text-xs text-white/70">
                      {duty.serviceName} · Setup {formatTime12Hour(duty.setupTime)}
                    </p>
                  </div>
                  {duty.confirmationStatus && <DutyStatusChip status={duty.confirmationStatus} />}
                </div>
                <div className="rounded-xl bg-white text-[#0A0A0A] p-2.5">
                  <MemberDutyPanel
                    entry={duty}
                    defaultExpandSop={false}
                    variant="inline"
                    hideDuplicateMeta
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Controls Bar: Upcoming/Past Archive + Card/Calendar Toggle + Unit Filter + Search */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-full bg-white border border-black/10 p-1">
            <button
              type="button"
              onClick={() => setTimeScope('upcoming')}
              data-testid="roster-scope-upcoming-btn"
              className={`min-h-[34px] px-3.5 rounded-full text-xs font-extrabold inline-flex items-center gap-1.5 transition-colors ${
                timeScope === 'upcoming'
                  ? 'bg-[#0A0A0A] text-[#FFC20E]'
                  : 'text-[#5C5C5C] hover:text-[#0A0A0A]'
              }`}
            >
              <CalendarClock className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Upcoming</span>
            </button>
            <button
              type="button"
              onClick={() => setTimeScope('past')}
              data-testid="roster-scope-past-btn"
              className={`min-h-[34px] px-3.5 rounded-full text-xs font-extrabold inline-flex items-center gap-1.5 transition-colors ${
                timeScope === 'past'
                  ? 'bg-[#0A0A0A] text-[#FFC20E]'
                  : 'text-[#5C5C5C] hover:text-[#0A0A0A]'
              }`}
            >
              <Archive className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Past archive</span>
            </button>
          </div>

          <div className="inline-flex rounded-full bg-white border border-black/10 p-1">
            <button
              type="button"
              onClick={() => setViewMode('cards')}
              data-testid="roster-mode-cards-btn"
              className={`min-h-[34px] px-3 rounded-full text-xs font-extrabold inline-flex items-center gap-1.5 transition-colors ${
                viewMode === 'cards'
                  ? 'bg-[#0A0A0A] text-[#FFC20E]'
                  : 'text-[#5C5C5C] hover:text-[#0A0A0A]'
              }`}
            >
              <List className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Cards</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('calendar')}
              data-testid="roster-mode-calendar-btn"
              className={`min-h-[34px] px-3 rounded-full text-xs font-extrabold inline-flex items-center gap-1.5 transition-colors ${
                viewMode === 'calendar'
                  ? 'bg-[#0A0A0A] text-[#FFC20E]'
                  : 'text-[#5C5C5C] hover:text-[#0A0A0A]'
              }`}
            >
              <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Calendar</span>
            </button>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 flex-1 md:max-w-md">
          <div className="relative flex-1">
            <Search
              className="w-4 h-4 text-[#737373] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search name, duty, or date..."
              data-testid="roster-search-input"
              className="w-full min-h-[40px] pl-9 pr-3 rounded-xl border border-black/12 bg-white text-xs font-medium text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
            />
          </div>

          {canFilterAllUnits && (
            <select
              aria-label="Filter roster by unit"
              value={unitFilter}
              onChange={(e) => setUnitFilter(e.target.value)}
              data-testid="roster-unit-filter"
              className="min-h-[40px] px-3 rounded-xl border border-black/12 bg-white text-xs font-bold text-[#0A0A0A]"
            >
              <option value="all">All units</option>
              {units.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {/* VIEW 1: VISUAL MONTH CALENDAR */}
      {viewMode === 'calendar' && (
        <Card padding="md" className="space-y-4" data-testid="published-roster-calendar">
          <div className="flex items-center justify-between">
            <button
              type="button"
              aria-label="Previous month"
              onClick={() => shiftMonth(-1)}
              className="w-9 h-9 rounded-full bg-[#FAFAF7] border border-black/10 hover:bg-black/5 flex items-center justify-center"
            >
              <ChevronLeft className="w-4 h-4" aria-hidden="true" />
            </button>
            <h3 className="text-base font-extrabold text-[#0A0A0A]">
              {MONTH_LABELS[calMonth - 1]} {calYear}
            </h3>
            <button
              type="button"
              aria-label="Next month"
              onClick={() => shiftMonth(1)}
              className="w-9 h-9 rounded-full bg-[#FAFAF7] border border-black/10 hover:bg-black/5 flex items-center justify-center"
            >
              <ChevronRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          <div className="grid grid-cols-7 gap-1.5 text-center">
            {WEEKDAY_SHORT.map((w) => (
              <div
                key={w}
                className="py-1 text-[11px] font-extrabold uppercase tracking-wider text-[#737373]"
              >
                {w}
              </div>
            ))}
            {calendarCells.map((cell) => {
              if (cell.empty) {
                return <div key={cell.key} className="min-h-[76px] rounded-xl bg-[#FAFAF7]/50" />;
              }
              const isMine = cell.entries.some((e) => e.assignedUserId === profile.uid);
              const isSelected = selectedCalDate === cell.iso;
              return (
                <button
                  key={cell.key}
                  type="button"
                  onClick={() => setSelectedCalDate(cell.iso)}
                  className={`min-h-[78px] p-1.5 sm:p-2 rounded-xl border text-left flex flex-col justify-between transition-all ${
                    isSelected
                      ? 'border-[#0A0A0A] ring-2 ring-[#FFC20E]/60 bg-white'
                      : isMine
                        ? 'border-[#FFC20E] bg-[#FFF4CC]/35'
                        : cell.entries.length > 0
                          ? 'border-black/12 bg-white hover:border-black/30'
                          : 'border-black/6 bg-[#FAFAF7]/40'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs font-extrabold text-[#0A0A0A] tabular-nums">
                      {cell.day}
                    </span>
                    {cell.entries.length > 0 && (
                      <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded-full bg-[#0A0A0A] text-[#FFC20E] tabular-nums">
                        {cell.entries.length}
                      </span>
                    )}
                  </div>
                  <div className="space-y-0.5 mt-1">
                    {cell.entries.slice(0, 2).map((e) => (
                      <div
                        key={e.id}
                        className="text-[10px] font-bold text-[#0A0A0A] truncate bg-black/[0.05] rounded px-1 py-0.5"
                      >
                        {e.assignedUserName || e.dutyRole}
                      </div>
                    ))}
                    {cell.entries.length > 2 && (
                      <div className="text-[10px] font-bold text-[#737373]">
                        +{cell.entries.length - 2} more
                      </div>
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          {selectedCalDate && (
            <div className="pt-4 border-t border-black/8 space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-extrabold text-[#0A0A0A]">
                  {formatRosterDateFriendly(selectedCalDate)} ({selectedDateEntries.length})
                </h4>
                <button
                  type="button"
                  onClick={() => setSelectedCalDate(null)}
                  className="text-xs font-bold text-[#5C5C5C] hover:text-[#0A0A0A]"
                >
                  Close
                </button>
              </div>
              {selectedDateEntries.length === 0 ? (
                <p className="text-xs text-[#5C5C5C]">No duties scheduled for this date.</p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {selectedDateEntries.map((entry) => (
                    <div
                      key={entry.id}
                      className="rounded-xl border border-black/10 bg-[#FAFAF7] p-3 flex items-center justify-between gap-2"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Avatar
                          name={entry.assignedUserName || 'Unassigned'}
                          src={photoByUid.get(entry.assignedUserId)}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-extrabold text-[#0A0A0A] truncate">
                            {entry.assignedUserName || 'Unassigned'}
                          </p>
                          <p className="text-[11px] font-semibold text-[#5C5C5C] truncate">
                            {entry.dutyRole} · {getUnitName(entry.unitId, units)}
                          </p>
                        </div>
                      </div>
                      {entry.assignedUserId === profile.uid && <Chip tone="yellow">You</Chip>}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </Card>
      )}

      {/* VIEW 2: GROUPED VISUAL DATE CARDS */}
      {viewMode === 'cards' && (
        <>
          {groupedByDate.length === 0 ? (
            <Card padding="none">
              <EmptyState
                illustration="calm"
                unitId={unitFilter !== 'all' ? unitFilter : profile.unitId}
                title={
                  timeScope === 'past'
                    ? 'No archived rosters match your search'
                    : 'Nothing assigned yet. Enjoy the calm.'
                }
                description={
                  timeScope === 'past'
                    ? 'Past services automatically archive here once their date passes.'
                    : 'Once rosters are published for upcoming services, every date and role will appear here.'
                }
                action={
                  canCreateRoster && timeScope === 'upcoming' ? (
                    <Button variant="primary" onClick={() => setShowAddRoster(true)}>
                      Add roster
                    </Button>
                  ) : undefined
                }
              />
            </Card>
          ) : (
            <div className="space-y-4">
              {groupedByDate.map((group) => (
                <Card
                  key={group.date}
                  padding="md"
                  className="space-y-4"
                  data-testid={`published-date-card-${group.date}`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-black/6">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="px-3 py-1 rounded-xl bg-[#0A0A0A] text-[#FFC20E] text-xs font-extrabold tabular-nums">
                        {formatRosterDateFriendly(group.date)}
                      </span>
                      <div>
                        <h3 className="text-sm font-extrabold text-[#0A0A0A]">
                          {group.serviceName}
                        </h3>
                        {group.setupTime && (
                          <p className="text-[11px] font-semibold text-[#737373]">
                            Setup by {formatTime12Hour(group.setupTime)}
                          </p>
                        )}
                      </div>
                    </div>
                    <Chip tone="neutral">
                      {group.entries.length}{' '}
                      {group.entries.length === 1 ? 'person' : 'people'}
                    </Chip>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {group.entries.map((entry) => {
                      const isMine = entry.assignedUserId === profile.uid;
                      const eventLabel = ROSTER_EVENT_TYPE_LABELS[entry.eventType ?? 'service'];
                      return (
                        <div
                          key={entry.id}
                          data-testid={`roster-card-${entry.id}`}
                          className={`rounded-2xl border p-3.5 space-y-3 ${
                            isMine
                              ? 'border-[#FFC20E] bg-[#FFFDF5]'
                              : 'border-black/8 bg-[#FAFAF7]/50'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <Avatar
                                name={entry.assignedUserName || 'Unassigned'}
                                src={photoByUid.get(entry.assignedUserId)}
                                size="sm"
                              />
                              <div className="min-w-0">
                                <p className="text-sm font-extrabold text-[#0A0A0A] truncate">
                                  {entry.assignedUserName || 'Unassigned'}
                                </p>
                                <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                                  <span className="text-xs font-bold text-[#5C5C5C]">
                                    {entry.dutyRole}
                                  </span>
                                  <UnitBadge
                                    unitId={entry.unitId}
                                    label={getUnitName(entry.unitId, units)}
                                    size="sm"
                                  />
                                  {entry.eventType && entry.eventType !== 'service' && (
                                    <Chip tone="neutral">{eventLabel}</Chip>
                                  )}
                                </div>
                              </div>
                            </div>

                            <div className="shrink-0">
                              {isMine ? (
                                <Chip tone="yellow">Your duty</Chip>
                              ) : !entry.assignedUserId ? (
                                <Chip tone="yellow">Placeholder</Chip>
                              ) : entry.confirmationStatus ? (
                                <DutyStatusChip status={entry.confirmationStatus} />
                              ) : null}
                            </div>
                          </div>

                          {entry.backupUserName && (
                            <p className="text-xs text-[#5C5C5C] flex items-center gap-1.5">
                              <UserCheck className="w-3.5 h-3.5 text-[#0A0A0A]" aria-hidden="true" />
                              Backup:{' '}
                              <strong className="text-[#0A0A0A]">{entry.backupUserName}</strong>
                            </p>
                          )}

                          <div className="pt-2 border-t border-black/6">
                            <RosterTimeline
                              packingTime={entry.packingTime}
                              packingVenue={entry.packingVenue}
                              setupTime={entry.setupTime}
                              setupLocation={entry.setupLocation}
                              serviceName={entry.serviceName}
                            />
                          </div>

                          {isMine && (
                            <MemberDutyPanel
                              entry={entry}
                              defaultExpandSop={false}
                              variant="inline"
                              hideDuplicateMeta
                            />
                          )}
                        </div>
                      );
                    })}
                  </div>
                </Card>
              ))}
            </div>
          )}
        </>
      )}
        </>
      )}
    </div>
  );
}
