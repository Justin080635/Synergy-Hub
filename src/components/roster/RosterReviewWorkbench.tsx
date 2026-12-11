import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  Check,
  CheckCircle2,
  Columns,
  Edit3,
  FileText,
  List,
  Mail,
  Plus,
  RefreshCw,
  Save,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { Avatar, Button, Card, Chip, UnitBadge } from '../ui';
import { SmartMemberPicker } from './SmartMemberPicker';
import { useAuth } from '../../context/AuthContext';
import { CANONICAL_UNIT_SLUGS, getUnitName } from '../../domain/permissions';
import {
  detectCrossRosterConflicts,
  detectMissingEditorsForTimestampRows,
  formatRosterDateFriendly,
  formatRosterPersonDisplay,
  getIsoWeekday,
  matchMemberAccount,
  resolveServiceForDate,
  revalidateParsedRoster,
  toIsoDate,
  validateRosterDraftRow,
  type CrossRosterConflict,
  type UnassignedMonthService,
  type UnreadableRosterLine,
} from '../../domain/rosterParser';
import { resolveDutyTypeForRosterEntry } from '../../domain/dutyPipeline';
import { DAY_NAMES, formatTime12Hour } from '../../domain/schedule';
import type {
  AssignableUnitId,
  DutyRole,
  ParsedRosterDraftRow,
  RosterEventType,
  UnitSlug,
} from '../../types/synergy';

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

export interface RosterReviewWorkbenchProps {
  title: string;
  rawText: string;
  sourceMode: 'paste' | 'manual' | 'upload';
  month: number | null;
  year: number | null;
  detectedUnitId: AssignableUnitId;
  detectedDutyRoleName: string;
  needsUnitSelection: boolean;
  lockedUnitId: UnitSlug | null;
  rows: ParsedRosterDraftRow[];
  unreadableLines: UnreadableRosterLine[];
  aiFallbackNote?: string | null;
  retryingAi?: boolean;
  saving?: boolean;
  onRowsChange: (nextRows: ParsedRosterDraftRow[]) => void;
  onSelectRosterUnit: (unitId: UnitSlug) => void;
  onRetryAiFallback?: () => void;
  onSaveDraft: () => void;
  onDiscard: () => void;
  onPublish: () => void;
}

interface GroupedDateCard {
  date: string;
  weekdayIndex: number | null;
  groupLabel: string;
  serviceName: string;
  serviceTime: string;
  setupTime: string;
  setupDayLabel: string;
  rows: ParsedRosterDraftRow[];
}

export function RosterReviewWorkbench({
  title,
  rawText,
  month,
  year,
  detectedUnitId,
  detectedDutyRoleName,
  needsUnitSelection,
  lockedUnitId,
  rows,
  unreadableLines,
  aiFallbackNote,
  retryingAi = false,
  saving = false,
  onRowsChange,
  onSelectRosterUnit,
  onRetryAiFallback,
  onSaveDraft,
  onDiscard,
  onPublish,
}: RosterReviewWorkbenchProps) {
  const {
    profile,
    units,
    services,
    directory,
    memberDetailsByUid,
    dutyRoles,
    dutyTypes,
    rosterEntries,
    memberAvailability,
    inviteOrAddMember,
    notify,
  } = useAuth();

  const [viewMode, setViewMode] = useState<'cards' | 'calendar'>('cards');
  const [showRawText, setShowRawText] = useState(false);
  const [editingRowId, setEditingRowId] = useState<string | null>(null);
  const [invitingRowId, setInvitingRowId] = useState<string | null>(null);
  const [inviteEmail, setInviteEmail] = useState('');
  const [sendingInvite, setSendingInvite] = useState(false);
  const [selectedCalendarDate, setSelectedCalendarDate] = useState<string | null>(null);

  const activeMembers = useMemo(
    () => directory.filter((m) => m.isActive !== false),
    [directory],
  );

  // Revalidate live on every edit (weekday mismatch, outside month, duplicates, unassigned services)
  const revalidated = useMemo(
    () =>
      revalidateParsedRoster({
        rows,
        month,
        year,
        services,
      }),
    [rows, month, year, services],
  );

  const displayRows = revalidated.rows;
  const unassignedServices = revalidated.unassignedServices;

  // Cross-roster soft conflict detection against existing published roster entries
  const crossConflicts = useMemo(
    () => detectCrossRosterConflicts(displayRows, rosterEntries, units),
    [displayRows, rosterEntries, units],
  );

  // Warn before service if a Time Stamp date has no Audio Editor assigned yet
  const missingEditorWarnings = useMemo(
    () => detectMissingEditorsForTimestampRows(displayRows, rosterEntries),
    [displayRows, rosterEntries],
  );

  const conflictsByRowId = useMemo(() => {
    const map = new Map<string, CrossRosterConflict[]>();
    for (const c of crossConflicts) {
      const list = map.get(c.rowTempId) ?? [];
      list.push(c);
      map.set(c.rowTempId, list);
    }
    return map;
  }, [crossConflicts]);

  // Row-level validation (allows placeholders!)
  const validationsByRowId = useMemo(() => {
    const map = new Map<string, ReturnType<typeof validateRosterDraftRow>>();
    for (const row of displayRows) {
      map.set(row.tempId, validateRosterDraftRow(row, lockedUnitId, { allowPlaceholders: true }));
    }
    return map;
  }, [displayRows, lockedUnitId]);

  const blockingErrorCount = useMemo(
    () =>
      displayRows.filter((r) => {
        const v = validationsByRowId.get(r.tempId);
        return v ? !v.isValid : true;
      }).length,
    [displayRows, validationsByRowId],
  );

  const matchedCount = useMemo(
    () => displayRows.filter((r) => Boolean(r.assignedUserId)).length,
    [displayRows],
  );

  const unmatchedPlaceholderCount = useMemo(
    () => displayRows.filter((r) => !r.assignedUserId && !r.isOpenSlot).length,
    [displayRows],
  );

  const warningRowCount = useMemo(
    () =>
      displayRows.filter(
        (r) =>
          (r.validationWarnings && r.validationWarnings.length > 0) ||
          ((conflictsByRowId.get(r.tempId)?.length ?? 0) > 0 &&
            r.crossRosterResolution !== 'keep_both'),
      ).length,
    [displayRows, conflictsByRowId],
  );

  // Target month/year for the calendar grid
  const effectiveYear = useMemo(() => {
    if (year) return year;
    const valid = displayRows.find((r) => /^\d{4}-\d{2}-\d{2}$/.test(r.date));
    return valid ? Number(valid.date.slice(0, 4)) : new Date().getFullYear();
  }, [year, displayRows]);

  const effectiveMonth = useMemo(() => {
    if (month) return month;
    const valid = displayRows.find((r) => /^\d{4}-\d{2}-\d{2}$/.test(r.date));
    return valid ? Number(valid.date.slice(5, 7)) : new Date().getMonth() + 1;
  }, [month, displayRows]);

  // Group rows into Date Cards, then optionally group Date Cards by weekday section headers
  const dateCards = useMemo<GroupedDateCard[]>(() => {
    const map = new Map<string, ParsedRosterDraftRow[]>();
    for (const r of displayRows) {
      const key = `${r.groupLabel || ''}::${r.date || 'undated'}`;
      const list = map.get(key) ?? [];
      list.push(r);
      map.set(key, list);
    }
    const cards: GroupedDateCard[] = [];
    for (const [, groupRows] of map.entries()) {
      const first = groupRows[0];
      const wd = getIsoWeekday(first.date);
      cards.push({
        date: first.date,
        weekdayIndex: wd,
        groupLabel: first.groupLabel || (wd !== null ? `${DAY_NAMES[wd]}s` : 'Unscheduled'),
        serviceName: first.serviceName || 'Church Service',
        serviceTime: first.serviceTime || '',
        setupTime: first.setupTime || '',
        setupDayLabel: first.setupDayLabel || '',
        rows: groupRows,
      });
    }
    return cards;
  }, [displayRows]);

  const sections = useMemo(() => {
    const order: string[] = [];
    const byLabel = new Map<string, GroupedDateCard[]>();
    for (const card of dateCards) {
      const key = card.groupLabel;
      if (!byLabel.has(key)) {
        order.push(key);
        byLabel.set(key, []);
      }
      byLabel.get(key)!.push(card);
    }
    return order.map((label) => ({
      label,
      cards: (byLabel.get(label) ?? []).sort((a, b) => a.date.localeCompare(b.date)),
    }));
  }, [dateCards]);

  // Calendar grid cells for effectiveYear / effectiveMonth
  const calendarCells = useMemo(() => {
    const firstWeekday = new Date(Date.UTC(effectiveYear, effectiveMonth - 1, 1)).getUTCDay();
    const daysInMonth = new Date(Date.UTC(effectiveYear, effectiveMonth, 0)).getUTCDate();
    const rowsByDate = new Map<string, ParsedRosterDraftRow[]>();
    for (const r of displayRows) {
      const list = rowsByDate.get(r.date) ?? [];
      list.push(r);
      rowsByDate.set(r.date, list);
    }
    const unassignedByDate = new Map<string, UnassignedMonthService>();
    for (const u of unassignedServices) {
      unassignedByDate.set(u.date, u);
    }

    const cells: Array<
      | { empty: true; key: string }
      | {
          empty: false;
          key: string;
          day: number;
          iso: string;
          rows: ParsedRosterDraftRow[];
          unassigned?: UnassignedMonthService;
        }
    > = [];
    for (let i = 0; i < firstWeekday; i += 1) {
      cells.push({ empty: true, key: `pad-${i}` });
    }
    for (let d = 1; d <= daysInMonth; d += 1) {
      const iso = toIsoDate(effectiveYear, effectiveMonth, d);
      cells.push({
        empty: false,
        key: iso,
        day: d,
        iso,
        rows: rowsByDate.get(iso) ?? [],
        unassigned: unassignedByDate.get(iso),
      });
    }
    return cells;
  }, [effectiveYear, effectiveMonth, displayRows, unassignedServices]);

  const updateRow = (tempId: string, patch: Partial<ParsedRosterDraftRow>) => {
    onRowsChange(
      rows.map((r) => {
        if (r.tempId !== tempId) return r;
        const next: ParsedRosterDraftRow = { ...r, ...patch };
        // If date changed, refresh linked service schedule and clear stale expectedWeekday
        if (patch.date && patch.date !== r.date) {
          const svc = resolveServiceForDate(patch.date, services);
          next.serviceName = svc.serviceName;
          next.serviceTime = svc.serviceTime;
          next.setupTime = svc.setupTime;
          next.setupDayLabel = svc.setupDayLabel;
          next.expectedWeekday = null;
        }
        return next;
      }),
    );
  };

  const removeRow = (tempId: string) => {
    onRowsChange(rows.filter((r) => r.tempId !== tempId));
    if (editingRowId === tempId) setEditingRowId(null);
  };

  const handleAssignMemberToRow = (row: ParsedRosterDraftRow, userId: string, userName: string) => {
    const member = activeMembers.find((m) => m.uid === userId);
    updateRow(row.tempId, {
      assignedUserId: userId,
      assignedUserName: userId ? userName : row.rawMemberName || 'Unassigned',
      assignedUserPhotoURL: member?.photoURL ?? '',
      matchConfidence: userId ? 'exact' : 'unmatched',
      matchScorePercent: userId ? 100 : 0,
      isOpenSlot: !userId && (!row.rawMemberName || row.rawMemberName === 'Unassigned'),
      crossRosterResolution: 'pending',
    });
  };

  const handleAddRowForDate = (targetDate: string, service?: UnassignedMonthService) => {
    const unitId: AssignableUnitId = lockedUnitId || detectedUnitId || (rows[0]?.unitId ?? '');
    const svc = service ?? resolveServiceForDate(targetDate, services);
    const unitObj = units.find((u) => u.id === unitId);
    const defaultRole =
      detectedDutyRoleName ||
      rows[0]?.dutyRole ||
      (unitId ? getUnitName(unitId, units) : 'Duty Role');
    const newId = `draft-add-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    const wd = getIsoWeekday(targetDate);
    const newRow: ParsedRosterDraftRow = {
      tempId: newId,
      date: targetDate,
      serviceName: svc.serviceName,
      serviceTime: svc.serviceTime,
      eventType: svc.eventType,
      unitId,
      rawUnitLabel: unitId ? getUnitName(unitId, units) : '',
      dutyRole: defaultRole,
      personTitle: '',
      rawMemberName: '',
      assignedUserId: '',
      assignedUserName: 'Unassigned',
      assignedUserPhotoURL: '',
      matchConfidence: 'unmatched',
      matchScorePercent: 0,
      isOpenSlot: true,
      groupLabel: wd !== null ? `${DAY_NAMES[wd]}s` : '',
      expectedWeekday: null,
      packingItems: [],
      packingTime: '13:30',
      packingVenue: unitObj?.packingVenueDefault || 'Main Auditorium Tech Store',
      setupLocation: 'Main Sanctuary',
      setupTime: svc.setupTime || '15:00',
      setupDayLabel: svc.setupDayLabel || '',
      notes: '',
      validationWarnings: [],
    };
    onRowsChange([...rows, newRow]);
    setEditingRowId(newId);
    setViewMode('cards');
  };

  const handleInvitePlaceholder = async (row: ParsedRosterDraftRow) => {
    const cleanName = (row.assignedUserName || row.rawMemberName || '').trim();
    const targetUnit: UnitSlug =
      (row.unitId || lockedUnitId || detectedUnitId || 'console') as UnitSlug;

    if (profile?.role === 'admin' && inviteEmail.trim().includes('@')) {
      setSendingInvite(true);
      try {
        const ok = await inviteOrAddMember({
          displayName: cleanName.replace(/^(Brother|Sister|Pastor|Deacon|Minister)\s+/i, ''),
          email: inviteEmail.trim(),
          role: 'member',
          unitId: targetUnit,
        });
        if (ok) {
          setInvitingRowId(null);
          setInviteEmail('');
          // Re-match after invite adds placeholder profile to directory
          const matched = matchMemberAccount(cleanName, directory, targetUnit, memberDetailsByUid);
          if (matched.uid) {
            handleAssignMemberToRow(row, matched.uid, matched.displayName);
          }
        }
      } finally {
        setSendingInvite(false);
      }
      return;
    }

    // For Unit Heads / HODs or quick WhatsApp invite share
    const inviteText = `Hi ${formatRosterPersonDisplay(row)}! You're on the ${getUnitName(targetUnit, units)} roster for ${formatRosterDateFriendly(row.date)} (${row.serviceName}). Join Synergy Hub so your duties auto-link to your account: ${window.location.origin}`;
    try {
      await navigator.clipboard.writeText(inviteText);
      notify('success', `Invite message copied for ${formatRosterPersonDisplay(row)}. Send it on WhatsApp!`);
    } catch {
      notify('success', `Share ${window.location.origin} with ${formatRosterPersonDisplay(row)} to join Synergy Hub.`);
    }
    setInvitingRowId(null);
    setInviteEmail('');
  };

  const unitCatalogRoles: DutyRole[] = useMemo(() => {
    const target = lockedUnitId || detectedUnitId;
    if (!target) return dutyRoles;
    return dutyRoles.filter((r) => r.unitId === target);
  }, [dutyRoles, lockedUnitId, detectedUnitId]);

  const publishDisabled =
    displayRows.length === 0 || blockingErrorCount > 0 || (needsUnitSelection && !detectedUnitId);

  return (
    <div className="space-y-5" data-testid="roster-review-workbench">
      {/* Top Summary & Action Bar */}
      <Card padding="none" className="overflow-hidden border border-[#FFC20E]/60">
        <div className="p-5 bg-[#0A0A0A] text-white flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#FFC20E]">
                Roster Preview
              </span>
              <span className="text-xs font-semibold text-white/60">·</span>
              <span className="text-xs font-bold text-white/85">
                {MONTH_LABELS[effectiveMonth - 1]} {effectiveYear}
              </span>
              {detectedUnitId && (
                <UnitBadge
                  unitId={detectedUnitId}
                  label={getUnitName(detectedUnitId, units)}
                  size="sm"
                />
              )}
              {detectedDutyRoleName && (
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#FFC20E]/18 text-[#FFC20E]">
                  Duty: {detectedDutyRoleName}
                </span>
              )}
            </div>
            <h4 className="text-lg font-extrabold tracking-tight text-white truncate">
              {title || `${MONTH_LABELS[effectiveMonth - 1]} ${effectiveYear} Roster`}
            </h4>
            <div className="flex flex-wrap items-center gap-2 text-xs text-white/75">
              <span className="tabular-nums font-semibold">
                {displayRows.length} {displayRows.length === 1 ? 'assignment' : 'assignments'}
              </span>
              <span>·</span>
              <span className="text-[#34D399] font-semibold tabular-nums">
                {matchedCount} matched
              </span>
              {unmatchedPlaceholderCount > 0 && (
                <>
                  <span>·</span>
                  <span className="text-[#FFC20E] font-semibold tabular-nums">
                    {unmatchedPlaceholderCount} not yet on app
                  </span>
                </>
              )}
              {warningRowCount > 0 && (
                <>
                  <span>·</span>
                  <span className="text-[#FDE68A] font-semibold tabular-nums">
                    {warningRowCount} to review
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Button
              type="button"
              variant="tertiary"
              size="sm"
              onClick={onDiscard}
              className="!text-white/80 hover:!bg-white/10"
            >
              Discard
            </Button>
            <Button
              type="button"
              variant="outlined"
              size="sm"
              onClick={onSaveDraft}
              leftIcon={<Save className="w-3.5 h-3.5" aria-hidden="true" />}
              className="!bg-white/10 !text-white !border-white/20 hover:!bg-white/15"
              data-testid="review-save-draft-btn"
            >
              Save as draft
            </Button>
            <Button
              type="button"
              variant="primary"
              size="sm"
              disabled={publishDisabled}
              loading={saving}
              loadingLabel="Publishing..."
              onClick={onPublish}
              leftIcon={<CheckCircle2 className="w-4 h-4" aria-hidden="true" />}
              data-testid="review-publish-roster-btn"
            >
              Publish roster
            </Button>
          </div>
        </div>

        {/* View Toggle Toolbar */}
        <div className="px-5 py-3 bg-[#FAFAF7] border-b border-black/8 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setViewMode('cards')}
              data-testid="review-view-cards-btn"
              className={`min-h-[36px] px-3.5 rounded-full text-xs font-bold inline-flex items-center gap-1.5 transition-colors ${
                viewMode === 'cards'
                  ? 'bg-[#0A0A0A] text-[#FFC20E]'
                  : 'bg-white border border-black/10 text-[#0A0A0A] hover:bg-black/5'
              }`}
            >
              <List className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Card list</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('calendar')}
              data-testid="review-view-calendar-btn"
              className={`min-h-[36px] px-3.5 rounded-full text-xs font-bold inline-flex items-center gap-1.5 transition-colors ${
                viewMode === 'calendar'
                  ? 'bg-[#0A0A0A] text-[#FFC20E]'
                  : 'bg-white border border-black/10 text-[#0A0A0A] hover:bg-black/5'
              }`}
            >
              <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Month calendar</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {rawText.trim().length > 0 && (
              <button
                type="button"
                onClick={() => setShowRawText((v) => !v)}
                data-testid="review-toggle-raw-btn"
                className={`min-h-[36px] px-3.5 rounded-full text-xs font-bold inline-flex items-center gap-1.5 transition-colors ${
                  showRawText
                    ? 'bg-[#FFC20E] text-[#0A0A0A]'
                    : 'bg-white border border-black/10 text-[#0A0A0A] hover:bg-black/5'
                }`}
              >
                <Columns className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{showRawText ? 'Hide pasted text' : 'Compare with pasted text'}</span>
              </button>
            )}
            <Button
              type="button"
              variant="outlined"
              size="sm"
              onClick={() =>
                handleAddRowForDate(
                  toIsoDate(effectiveYear, effectiveMonth, Math.min(28, new Date().getDate())),
                )
              }
              leftIcon={<Plus className="w-3.5 h-3.5" aria-hidden="true" />}
              data-testid="review-add-row-btn"
            >
              Add entry
            </Button>
          </div>
        </div>
      </Card>

      {/* Missing Audio Editor Warning for Time Stamp rosters */}
      {missingEditorWarnings.length > 0 && (
        <Card
          padding="md"
          className="bg-red-50/75 border-red-200 space-y-2"
          data-testid="review-missing-editor-warnings"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-1">
              <h5 className="text-sm font-extrabold text-red-900">
                Missing Audio Editor on {missingEditorWarnings.length}{' '}
                {missingEditorWarnings.length === 1 ? 'timestamp date' : 'timestamp dates'}
              </h5>
              <p className="text-xs text-red-800">
                When timestamps are sent after service, they go straight to the Audio Editor assigned for that date. Assign an Audio Editor or alert the Audio Editing Unit Head before service:
              </p>
              <ul className="space-y-1 pt-1">
                {missingEditorWarnings.slice(0, 6).map((w) => (
                  <li key={w.date} className="text-xs font-semibold text-red-900">
                    · {formatRosterDateFriendly(w.date)} — {w.message}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </Card>
      )}

      {/* Duty-Role Heading Prompt: Ask which Unit owns this duty before publishing */}
      {needsUnitSelection && !detectedUnitId && (
        <Card
          padding="md"
          className="bg-[#FFF4CC]/65 border-[#FFC20E] space-y-3"
          data-testid="review-unit-prompt-card"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-5 h-5 text-[#0A0A0A] shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-1">
              <h5 className="text-sm font-extrabold text-[#0A0A0A]">
                Which ministry unit does &ldquo;{detectedDutyRoleName || 'this roster'}&rdquo; belong to?
              </h5>
              <p className="text-xs text-[#5C5C5C]">
                We recognised <strong>{detectedDutyRoleName || 'this heading'}</strong> as a duty role rather than a unit name. Pick its unit below before saving — we&apos;ll save it under that unit and reuse the duty automatically.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {CANONICAL_UNIT_SLUGS.map((slug) => (
              <button
                key={slug}
                type="button"
                onClick={() => onSelectRosterUnit(slug)}
                data-testid={`review-pick-unit-${slug}`}
                className="min-h-[40px] px-4 rounded-xl bg-white border border-black/15 text-xs font-extrabold text-[#0A0A0A] hover:border-[#0A0A0A] hover:bg-[#FFC20E]/25 transition-colors"
              >
                {getUnitName(slug, units)}
              </button>
            ))}
          </div>
        </Card>
      )}

      {/* Unreadable Lines Banner (if any lines couldn't be parsed deterministically) */}
      {(unreadableLines.length > 0 || aiFallbackNote) && (
        <Card
          padding="md"
          className="bg-[#FFF4CC]/50 border-[#FFC20E] space-y-3"
          data-testid="review-unreadable-lines-card"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-start gap-2">
              <FileText className="w-4 h-4 text-[#0A0A0A] shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <h5 className="text-xs font-extrabold text-[#0A0A0A]">
                  {unreadableLines.length > 0
                    ? `${unreadableLines.length} ${unreadableLines.length === 1 ? 'line needed' : 'lines needed'} a closer look`
                    : 'Parser note'}
                </h5>
                <p className="text-xs text-[#5C5C5C]">
                  {aiFallbackNote ||
                    'Your readable entries were converted cleanly. Review any skipped lines below or add them manually.'}
                </p>
              </div>
            </div>
            {unreadableLines.length > 0 && onRetryAiFallback && (
              <Button
                type="button"
                variant="outlined"
                size="sm"
                loading={retryingAi}
                loadingLabel="Checking..."
                onClick={onRetryAiFallback}
                leftIcon={<RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />}
              >
                Retry AI helper
              </Button>
            )}
          </div>
          {unreadableLines.length > 0 && (
            <div className="space-y-1.5">
              {unreadableLines.map((line) => (
                <div
                  key={`${line.lineNumber}-${line.text}`}
                  className="rounded-xl bg-white border border-black/10 px-3 py-2 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <span className="font-mono text-[11px] font-bold text-[#737373] mr-2">
                      Line {line.lineNumber}
                    </span>
                    <span className="font-semibold text-[#0A0A0A] break-all">{line.text}</span>
                    <span className="text-[#737373] ml-2">— {line.reason}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      {/* Main Content Area (Optional Side-by-Side Raw Text + Visual Preview) */}
      <div
        className={
          showRawText && rawText.trim().length > 0
            ? 'grid grid-cols-1 lg:grid-cols-[340px_1fr] gap-5 items-start'
            : ''
        }
      >
        {showRawText && rawText.trim().length > 0 && (
          <Card
            padding="md"
            className="space-y-2.5 lg:sticky lg:top-24 bg-[#FAFAF7]"
            data-testid="review-raw-text-panel"
          >
            <div className="flex items-center justify-between">
              <h5 className="text-xs font-extrabold uppercase tracking-wider text-[#5C5C5C]">
                Original pasted text
              </h5>
              <button
                type="button"
                onClick={() => setShowRawText(false)}
                className="text-xs font-bold text-[#5C5C5C] hover:text-[#0A0A0A]"
              >
                Hide
              </button>
            </div>
            <div className="rounded-xl bg-white border border-black/10 p-3 max-h-[520px] overflow-y-auto font-mono text-xs leading-relaxed text-[#0A0A0A] space-y-0.5">
              {rawText.split(/\r?\n/).map((line, i) => (
                <div key={i} className="flex gap-2.5">
                  <span className="text-[#A3A3A3] select-none w-5 text-right shrink-0">
                    {i + 1}
                  </span>
                  <span className="whitespace-pre-wrap break-words">
                    {line || '\u00A0'}
                  </span>
                </div>
              ))}
            </div>
          </Card>
        )}

        <div className="space-y-5 min-w-0">
          {/* VIEW A: MONTH CALENDAR PREVIEW */}
          {viewMode === 'calendar' && (
            <Card padding="md" className="space-y-4" data-testid="review-calendar-view">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h5 className="text-sm font-extrabold text-[#0A0A0A]">
                  {MONTH_LABELS[effectiveMonth - 1]} {effectiveYear}
                </h5>
                <div className="flex flex-wrap items-center gap-3 text-[11px] font-semibold text-[#5C5C5C]">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#10B981]" /> Matched
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#FFC20E]" /> Needs review / placeholder
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full border border-dashed border-[#0A0A0A]/40" /> Unassigned service
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-7 gap-1.5 text-center">
                {WEEKDAY_SHORT.map((d) => (
                  <div
                    key={d}
                    className="py-1 text-[11px] font-extrabold uppercase tracking-wider text-[#737373]"
                  >
                    {d}
                  </div>
                ))}
                {calendarCells.map((cell) => {
                  if (cell.empty) {
                    return <div key={cell.key} className="min-h-[78px] rounded-xl bg-[#FAFAF7]/50" />;
                  }
                  const hasRows = cell.rows.length > 0;
                  const hasAttention = cell.rows.some(
                    (r) =>
                      !r.assignedUserId ||
                      (r.validationWarnings?.length ?? 0) > 0 ||
                      (conflictsByRowId.get(r.tempId)?.length ?? 0) > 0,
                  );
                  const isSelected = selectedCalendarDate === cell.iso;

                  return (
                    <button
                      key={cell.key}
                      type="button"
                      onClick={() => {
                        setSelectedCalendarDate(cell.iso);
                        if (!hasRows && cell.unassigned) {
                          handleAddRowForDate(cell.iso, cell.unassigned);
                        }
                      }}
                      className={`min-h-[82px] p-1.5 sm:p-2 rounded-xl border text-left flex flex-col justify-between transition-all ${
                        isSelected
                          ? 'border-[#0A0A0A] ring-2 ring-[#FFC20E]/60 bg-white'
                          : hasRows
                            ? hasAttention
                              ? 'border-[#FFC20E] bg-[#FFF4CC]/35 hover:bg-[#FFF4CC]/55'
                              : 'border-black/10 bg-white hover:border-black/25'
                            : cell.unassigned
                              ? 'border-dashed border-black/20 bg-[#FAFAF7] hover:border-[#0A0A0A]'
                              : 'border-black/6 bg-[#FAFAF7]/40 hover:bg-white'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-xs font-extrabold text-[#0A0A0A] tabular-nums">
                          {cell.day}
                        </span>
                        {hasRows && (
                          <span
                            className={`w-2 h-2 rounded-full ${
                              hasAttention ? 'bg-[#FFC20E]' : 'bg-[#10B981]'
                            }`}
                          />
                        )}
                      </div>
                      <div className="space-y-0.5 mt-1">
                        {cell.rows.slice(0, 2).map((r) => (
                          <div
                            key={r.tempId}
                            className="text-[10px] font-bold text-[#0A0A0A] truncate bg-black/[0.05] rounded px-1 py-0.5"
                          >
                            {r.isOpenSlot ? 'Open' : r.assignedUserName || r.rawMemberName}
                          </div>
                        ))}
                        {cell.rows.length > 2 && (
                          <div className="text-[10px] font-bold text-[#5C5C5C]">
                            +{cell.rows.length - 2} more
                          </div>
                        )}
                        {!hasRows && cell.unassigned && (
                          <div className="text-[10px] font-bold text-[#737373] truncate">
                            + Assign
                          </div>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>

              {selectedCalendarDate && (
                <div className="pt-2 border-t border-black/8 flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#0A0A0A]">
                    Selected: {formatRosterDateFriendly(selectedCalendarDate)}
                  </span>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="outlined"
                      size="sm"
                      onClick={() => handleAddRowForDate(selectedCalendarDate)}
                      leftIcon={<Plus className="w-3.5 h-3.5" aria-hidden="true" />}
                    >
                      Add duty on this date
                    </Button>
                    <Button
                      type="button"
                      variant="tertiary"
                      size="sm"
                      onClick={() => setViewMode('cards')}
                    >
                      Edit in cards
                    </Button>
                  </div>
                </div>
              )}
            </Card>
          )}

          {/* VIEW B: GROUPED CARD LIST PREVIEW */}
          {viewMode === 'cards' && (
            <div className="space-y-5" data-testid="review-cards-view">
              {sections.map((section) => (
                <div key={section.label} className="space-y-3">
                  <div className="flex items-center gap-2">
                    <h5 className="text-xs font-extrabold uppercase tracking-wider text-[#0A0A0A]">
                      {section.label}
                    </h5>
                    <span className="text-xs font-semibold text-[#737373] tabular-nums">
                      ({section.cards.length} {section.cards.length === 1 ? 'date' : 'dates'})
                    </span>
                    <div className="h-px bg-black/8 flex-1" />
                  </div>

                  <div className="space-y-3">
                    {section.cards.map((card) => {
                      const cardHasWarning = card.rows.some(
                        (r) =>
                          (r.validationWarnings?.length ?? 0) > 0 ||
                          !r.assignedUserId ||
                          ((conflictsByRowId.get(r.tempId)?.length ?? 0) > 0 &&
                            r.crossRosterResolution !== 'keep_both'),
                      );

                      return (
                        <Card
                          key={`${section.label}-${card.date}`}
                          padding="md"
                          className={`space-y-3.5 transition-all ${
                            cardHasWarning ? 'border-[#FFC20E] bg-[#FFFDF5]' : ''
                          }`}
                          data-testid={`review-date-card-${card.date}`}
                        >
                          {/* Date Card Header */}
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2.5 border-b border-black/6">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="inline-flex items-center px-3 py-1 rounded-xl bg-[#0A0A0A] text-[#FFC20E] text-xs font-extrabold tabular-nums">
                                {formatRosterDateFriendly(card.date)}
                              </span>
                              <div>
                                <p className="text-sm font-extrabold text-[#0A0A0A]">
                                  {card.serviceName}
                                  {card.serviceTime ? (
                                    <span className="font-semibold text-[#5C5C5C] ml-1.5">
                                      · {formatTime12Hour(card.serviceTime)}
                                    </span>
                                  ) : null}
                                </p>
                                {(card.setupDayLabel || card.setupTime) && (
                                  <p className="text-[11px] font-semibold text-[#737373]">
                                    Setup deadline:{' '}
                                    {card.setupDayLabel
                                      ? /\d/.test(card.setupDayLabel)
                                        ? card.setupDayLabel
                                        : `${card.setupDayLabel} ${formatTime12Hour(card.setupTime)}`
                                      : formatTime12Hour(card.setupTime)}
                                  </p>
                                )}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleAddRowForDate(card.date)}
                              className="self-start sm:self-center text-xs font-bold text-[#0A0A0A] hover:underline inline-flex items-center gap-1"
                            >
                              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                              Add person
                            </button>
                          </div>

                          {/* Assigned People Chips & Inline Controls */}
                          <div className="space-y-2.5">
                            {card.rows.map((row) => {
                              const rowConflicts = conflictsByRowId.get(row.tempId) ?? [];
                              const isEditing = editingRowId === row.tempId;
                              const isInviting = invitingRowId === row.tempId;
                              const val = validationsByRowId.get(row.tempId);
                              const displayFullName = formatRosterPersonDisplay(row);

                              return (
                                <div
                                  key={row.tempId}
                                  className={`rounded-2xl border p-3 space-y-2.5 transition-colors ${
                                    (row.validationWarnings?.length ?? 0) > 0
                                      ? 'border-[#FFC20E] bg-[#FFF4CC]/35'
                                      : !row.assignedUserId && !row.isOpenSlot
                                        ? 'border-[#FFC20E]/70 bg-[#FFF4CC]/20'
                                        : 'border-black/8 bg-white'
                                  }`}
                                  data-testid={`review-row-${row.tempId}`}
                                >
                                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                                    {/* Avatar + Name + Duty Role + Status Chip */}
                                    <div className="flex items-center gap-3 min-w-0">
                                      <Avatar
                                        name={row.assignedUserName || row.rawMemberName || 'Open'}
                                        src={row.assignedUserPhotoURL || undefined}
                                        size="sm"
                                      />
                                      <div className="min-w-0">
                                        <div className="flex flex-wrap items-center gap-1.5">
                                          <span className="text-sm font-extrabold text-[#0A0A0A] truncate">
                                            {displayFullName}
                                          </span>
                                          <Chip tone="neutral">{row.dutyRole}</Chip>
                                          {(() => {
                                            const resolvedDt = resolveDutyTypeForRosterEntry(
                                              {
                                                dutyTypeId: row.dutyTypeId,
                                                dutyRole: row.dutyRole,
                                                unitId: (row.unitId || 'audio-editing') as UnitSlug,
                                                packingItems: row.packingItems,
                                              },
                                              dutyTypes,
                                            );
                                            if (!resolvedDt) return null;
                                            return (
                                              <span
                                                data-testid={`review-row-dutytype-${row.tempId}`}
                                                className="text-[11px] font-bold text-[#8A6100]"
                                              >
                                                Checklist: {resolvedDt.name}
                                                {row.dutyMode
                                                  ? ` (${row.dutyMode === 'online' ? 'Online' : 'Onsite'})`
                                                  : ''}
                                              </span>
                                            );
                                          })()}
                                          {row.unitId && (
                                            <UnitBadge
                                              unitId={row.unitId}
                                              label={getUnitName(row.unitId, units)}
                                              size="sm"
                                            />
                                          )}
                                        </div>

                                        <div className="flex flex-wrap items-center gap-1.5 mt-1">
                                          {row.isOpenSlot ? (
                                            <Chip tone="neutral">Open slot (TBA)</Chip>
                                          ) : row.assignedUserId ? (
                                            <Chip
                                              tone="success"
                                              icon={<Check className="w-3 h-3" aria-hidden="true" />}
                                            >
                                              {row.matchConfidence === 'partial' && row.matchScorePercent
                                                ? `Matched (${row.matchScorePercent}%)`
                                                : 'Matched'}
                                            </Chip>
                                          ) : (
                                            <Chip
                                              tone="yellow"
                                              icon={<AlertTriangle className="w-3 h-3" aria-hidden="true" />}
                                            >
                                              Not yet on the app
                                            </Chip>
                                          )}

                                          {row.matchConfidence === 'partial' &&
                                            row.rawMemberName &&
                                            row.rawMemberName.toLowerCase() !==
                                              displayFullName.toLowerCase() && (
                                              <span className="text-[11px] font-medium text-[#737373]">
                                                from &ldquo;{row.rawMemberName}&rdquo;
                                              </span>
                                            )}

                                          {((rowConflicts.length > 0 &&
                                            row.crossRosterResolution !== 'keep_both') ||
                                            row.validationWarnings?.some((w) =>
                                              w.toLowerCase().includes('twice'),
                                            )) && (
                                            <Chip
                                              tone="yellow"
                                              icon={<AlertTriangle className="w-3 h-3" aria-hidden="true" />}
                                            >
                                              Conflict
                                            </Chip>
                                          )}

                                          {val && !val.isValid && (
                                            <Chip tone="danger">
                                              Needs: {val.missingFields.join(', ')}
                                            </Chip>
                                          )}
                                        </div>
                                      </div>
                                    </div>

                                    {/* Row Action Buttons */}
                                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                                      {!row.assignedUserId && !row.isOpenSlot && (
                                        <Button
                                          type="button"
                                          variant="outlined"
                                          size="sm"
                                          onClick={() => {
                                            setInvitingRowId(isInviting ? null : row.tempId);
                                            setInviteEmail('');
                                          }}
                                          leftIcon={<Mail className="w-3.5 h-3.5" aria-hidden="true" />}
                                          data-testid={`review-invite-btn-${row.tempId}`}
                                        >
                                          Invite
                                        </Button>
                                      )}
                                      <Button
                                        type="button"
                                        variant={isEditing ? 'primary' : 'outlined'}
                                        size="sm"
                                        onClick={() =>
                                          setEditingRowId(isEditing ? null : row.tempId)
                                        }
                                        leftIcon={<Edit3 className="w-3.5 h-3.5" aria-hidden="true" />}
                                        data-testid={`review-edit-btn-${row.tempId}`}
                                      >
                                        {isEditing ? 'Done' : !row.assignedUserId ? 'Fix / Match' : 'Edit'}
                                      </Button>
                                      <button
                                        type="button"
                                        aria-label="Remove assignment"
                                        onClick={() => removeRow(row.tempId)}
                                        className="w-8 h-8 rounded-xl border border-black/10 hover:bg-[#FEF2F2] hover:border-[#DC2626]/30 text-[#5C5C5C] hover:text-[#DC2626] flex items-center justify-center transition-colors"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                                      </button>
                                    </div>
                                  </div>

                                  {/* Quick Invite Inline Drawer for "Not yet on the app" placeholders */}
                                  {isInviting && (
                                    <div className="rounded-xl bg-white border border-[#FFC20E] p-3 space-y-2">
                                      <p className="text-xs font-bold text-[#0A0A0A]">
                                        Invite {displayFullName} to Synergy Hub
                                      </p>
                                      <p className="text-[11px] text-[#5C5C5C]">
                                        Their duty stays saved as a placeholder and automatically links when they sign up.
                                      </p>
                                      <div className="flex flex-col sm:flex-row gap-2">
                                        {profile?.role === 'admin' && (
                                          <input
                                            type="email"
                                            value={inviteEmail}
                                            onChange={(e) => setInviteEmail(e.target.value)}
                                            placeholder="Email address (optional for WhatsApp copy)"
                                            className="flex-1 min-h-[38px] px-3 rounded-xl border border-black/15 text-xs bg-white"
                                          />
                                        )}
                                        <Button
                                          type="button"
                                          variant="primary"
                                          size="sm"
                                          loading={sendingInvite}
                                          onClick={() => void handleInvitePlaceholder(row)}
                                          leftIcon={<UserPlus className="w-3.5 h-3.5" aria-hidden="true" />}
                                        >
                                          {profile?.role === 'admin' && inviteEmail.includes('@')
                                            ? 'Send account invite'
                                            : 'Copy WhatsApp invite'}
                                        </Button>
                                        <Button
                                          type="button"
                                          variant="tertiary"
                                          size="sm"
                                          onClick={() => setInvitingRowId(null)}
                                        >
                                          Cancel
                                        </Button>
                                      </div>
                                    </div>
                                  )}

                                  {/* Validation Warnings (weekday mismatch, outside month, duplicate) */}
                                  {row.validationWarnings && row.validationWarnings.length > 0 && (
                                    <div className="space-y-1.5">
                                      {row.validationWarnings.map((warn, idx) => (
                                        <div
                                          key={idx}
                                          data-testid="review-validation-warning"
                                          className="rounded-xl bg-[#FFF4CC] border border-[#FFC20E] px-3 py-2 flex items-center justify-between gap-2 text-xs text-[#0A0A0A]"
                                        >
                                          <div className="flex items-center gap-2 min-w-0">
                                            <AlertTriangle
                                              className="w-3.5 h-3.5 shrink-0 text-[#92400E]"
                                              aria-hidden="true"
                                            />
                                            <span className="font-semibold">{warn}</span>
                                          </div>
                                          <button
                                            type="button"
                                            onClick={() => setEditingRowId(row.tempId)}
                                            className="text-[11px] font-extrabold underline shrink-0"
                                          >
                                            Fix
                                          </button>
                                        </div>
                                      ))}
                                    </div>
                                  )}

                                  {/* Cross-Roster Soft Warnings (NEVER blocking — Keep both or Change) */}
                                  {rowConflicts.length > 0 && (
                                    <div className="space-y-1.5">
                                      {rowConflicts.map((conflict) => (
                                        <div
                                          key={conflict.id}
                                          data-testid="cross-roster-soft-warning"
                                          className={`rounded-xl px-3 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs border ${
                                            row.crossRosterResolution === 'keep_both'
                                              ? 'bg-[#FAFAF7] border-black/10 text-[#5C5C5C]'
                                              : 'bg-[#FFF4CC] border-[#FFC20E] text-[#0A0A0A]'
                                          }`}
                                        >
                                          <div className="flex items-center gap-2 min-w-0">
                                            <AlertTriangle
                                              className={`w-3.5 h-3.5 shrink-0 ${
                                                row.crossRosterResolution === 'keep_both'
                                                  ? 'text-[#737373]'
                                                  : 'text-[#92400E]'
                                              }`}
                                              aria-hidden="true"
                                            />
                                            <span className="font-bold">
                                              {conflict.message}
                                              {row.crossRosterResolution === 'keep_both'
                                                ? ' (Keeping both)'
                                                : ''}
                                            </span>
                                          </div>
                                          <div className="flex items-center gap-1.5 shrink-0">
                                            {row.crossRosterResolution !== 'keep_both' && (
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  updateRow(row.tempId, {
                                                    crossRosterResolution: 'keep_both',
                                                  })
                                                }
                                                data-testid="cross-roster-keep-both-btn"
                                                className="px-2.5 py-1 rounded-lg bg-white border border-black/15 text-[11px] font-extrabold text-[#0A0A0A] hover:bg-black/5"
                                              >
                                                Keep both
                                              </button>
                                            )}
                                            <button
                                              type="button"
                                              onClick={() => setEditingRowId(row.tempId)}
                                              data-testid="cross-roster-change-btn"
                                              className="px-2.5 py-1 rounded-lg bg-[#0A0A0A] text-[#FFC20E] text-[11px] font-extrabold"
                                            >
                                              Change
                                            </button>
                                          </div>
                                        </div>
                                      ))}
                                    </div>
                                  )}

                                  {/* Inline Field Editor */}
                                  {isEditing && (
                                    <div className="pt-2.5 border-t border-black/8 space-y-3">
                                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                                        <div>
                                          <label className="block text-[11px] font-bold text-[#5C5C5C] mb-1">
                                            Date
                                          </label>
                                          <input
                                            type="date"
                                            value={row.date}
                                            onChange={(e) =>
                                              updateRow(row.tempId, { date: e.target.value })
                                            }
                                            className="w-full min-h-[38px] px-2.5 rounded-xl border border-black/15 text-xs font-mono bg-white"
                                          />
                                        </div>

                                        <div>
                                          <label className="block text-[11px] font-bold text-[#5C5C5C] mb-1">
                                            Service
                                          </label>
                                          <input
                                            type="text"
                                            value={row.serviceName}
                                            onChange={(e) =>
                                              updateRow(row.tempId, { serviceName: e.target.value })
                                            }
                                            className="w-full min-h-[38px] px-2.5 rounded-xl border border-black/15 text-xs bg-white"
                                          />
                                        </div>

                                        <div>
                                          <label className="block text-[11px] font-bold text-[#5C5C5C] mb-1">
                                            Ministry unit
                                          </label>
                                          <select
                                            value={row.unitId}
                                            disabled={Boolean(lockedUnitId)}
                                            onChange={(e) =>
                                              updateRow(row.tempId, {
                                                unitId: e.target.value as AssignableUnitId,
                                              })
                                            }
                                            className="w-full min-h-[38px] px-2.5 rounded-xl border border-black/15 text-xs bg-white disabled:bg-[#FAFAF7]"
                                          >
                                            <option value="">Choose unit...</option>
                                            {CANONICAL_UNIT_SLUGS.map((slug) => (
                                              <option key={slug} value={slug}>
                                                {getUnitName(slug, units)}
                                              </option>
                                            ))}
                                          </select>
                                        </div>

                                        <div>
                                          <label className="block text-[11px] font-bold text-[#5C5C5C] mb-1">
                                            Duty role
                                          </label>
                                          <input
                                            type="text"
                                            value={row.dutyRole}
                                            list={`duty-roles-${row.tempId}`}
                                            onChange={(e) =>
                                              updateRow(row.tempId, { dutyRole: e.target.value })
                                            }
                                            className="w-full min-h-[38px] px-2.5 rounded-xl border border-black/15 text-xs bg-white"
                                          />
                                          <datalist id={`duty-roles-${row.tempId}`}>
                                            {unitCatalogRoles.map((dr) => (
                                              <option key={dr.id} value={dr.name} />
                                            ))}
                                          </datalist>
                                        </div>
                                      </div>

                                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                                        <div>
                                          <label className="block text-[11px] font-bold text-[#5C5C5C] mb-1">
                                            Event type
                                          </label>
                                          <select
                                            value={row.eventType ?? 'service'}
                                            onChange={(e) =>
                                              updateRow(row.tempId, {
                                                eventType: e.target.value as RosterEventType,
                                              })
                                            }
                                            className="w-full min-h-[38px] px-2.5 rounded-xl border border-black/15 text-xs bg-white"
                                          >
                                            <option value="service">Service</option>
                                            <option value="rehearsal">Rehearsal</option>
                                            <option value="setup">Setup</option>
                                          </select>
                                        </div>
                                        <div>
                                          <label className="block text-[11px] font-bold text-[#5C5C5C] mb-1">
                                            Setup deadline
                                          </label>
                                          <input
                                            type="text"
                                            value={row.setupTime}
                                            onChange={(e) =>
                                              updateRow(row.tempId, { setupTime: e.target.value })
                                            }
                                            className="w-full min-h-[38px] px-2.5 rounded-xl border border-black/15 text-xs font-mono bg-white"
                                          />
                                        </div>
                                        <div>
                                          <label className="block text-[11px] font-bold text-[#5C5C5C] mb-1">
                                            Notes
                                          </label>
                                          <input
                                            type="text"
                                            value={row.notes}
                                            placeholder="Optional note"
                                            onChange={(e) =>
                                              updateRow(row.tempId, { notes: e.target.value })
                                            }
                                            className="w-full min-h-[38px] px-2.5 rounded-xl border border-black/15 text-xs bg-white"
                                          />
                                        </div>
                                      </div>

                                      {/* SmartMemberPicker for fixing member matches */}
                                      <SmartMemberPicker
                                        label="Assigned member"
                                        helperText={
                                          !row.assignedUserId && row.rawMemberName
                                            ? `Keep "${displayFullName}" as a placeholder, or pick an existing account below.`
                                            : undefined
                                        }
                                        unitId={(row.unitId || lockedUnitId || 'console') as UnitSlug}
                                        dutyRoleName={row.dutyRole}
                                        requiredSkills={[]}
                                        date={row.date}
                                        serviceName={row.serviceName}
                                        eventType={row.eventType ?? 'service'}
                                        selectedUserId={row.assignedUserId}
                                        selectedUserName={displayFullName}
                                        onSelect={(uid, name) =>
                                          handleAssignMemberToRow(row, uid, name)
                                        }
                                        members={activeMembers}
                                        memberDetailsByUid={memberDetailsByUid}
                                        rosterEntries={rosterEntries}
                                        availabilityRecords={memberAvailability}
                                        allowOtherUnits
                                        emptyOptionLabel={
                                          row.rawMemberName && !row.isOpenSlot
                                            ? `Keep placeholder (${displayFullName})`
                                            : 'Leave open (TBA)'
                                        }
                                      />
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </Card>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Unassigned Services This Month Panel */}
          {unassignedServices.length > 0 && (
            <Card
              padding="md"
              className="space-y-3 bg-[#FFF4CC]/30 border-[#FFC20E]/70"
              data-testid="review-unassigned-services-card"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h5 className="text-sm font-extrabold text-[#0A0A0A]">
                    Unassigned services in {MONTH_LABELS[effectiveMonth - 1]} {effectiveYear} (
                    {unassignedServices.length})
                  </h5>
                  <p className="text-xs text-[#5C5C5C]">
                    These Sundays and Tuesdays don&apos;t have anyone assigned yet. Tap to fill them now or publish as-is.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {unassignedServices.map((svc) => (
                  <div
                    key={svc.date}
                    data-testid={`unassigned-service-${svc.date}`}
                    className="rounded-xl bg-white border border-black/10 px-3.5 py-2.5 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-extrabold text-[#0A0A0A]">
                        {formatRosterDateFriendly(svc.date)}
                      </p>
                      <p className="text-[11px] font-semibold text-[#5C5C5C] truncate">
                        {svc.serviceName} · {formatTime12Hour(svc.serviceTime)}
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="outlined"
                      size="sm"
                      onClick={() => handleAddRowForDate(svc.date, svc)}
                      leftIcon={<Plus className="w-3.5 h-3.5" aria-hidden="true" />}
                      data-testid={`assign-unassigned-${svc.date}`}
                    >
                      Assign
                    </Button>
                  </div>
                ))}
              </div>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
