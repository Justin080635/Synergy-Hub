import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  Briefcase,
  Calendar,
  CalendarClock,
  Check,
  ClipboardList,
  ClipboardPaste,
  Copy,
  Disc3,
  Edit3,
  History,
  Plus,
  Search,
  Shield,
  Trash2,
  Upload,
  UserPlus,
  XCircle,
} from 'lucide-react';
import {
  BottomSheet,
  Button,
  Card,
  Chip,
  EmptyState,
  UnitBadge,
} from '../../components/ui';
import { UnitAvailabilityGrid } from '../../components/operations/UnitAvailabilityGrid';
import { DutyRoleCatalogSection } from '../../components/roster/DutyRoleCatalogSection';
import { DutyStatusChip } from '../../components/roster/MemberDutyActionsModal';
import { RosterInputWorkspace } from '../../components/roster/RosterInputWorkspace';
import { SmartMemberPicker } from '../../components/roster/SmartMemberPicker';
import {
  ConsoleLiveFeedbackFeed,
  DutyTypeBuilderSection,
  LeaderDutyStatusBoard,
  RecordingPipelineBoard,
} from '../../components/duties';
import { useAuth, type SaveRosterInput } from '../../context/AuthContext';
import {
  ROLE_LABELS,
  canManageRosterForUnit,
  getUnitName,
} from '../../domain/permissions';
import { parsePackingItemsInput } from '../../domain/rosterParser';
import {
  ROSTER_EVENT_TYPE_LABELS,
  buildCopyLastWeekDrafts,
  detectDoubleBookings,
  detectUnassignedRoleGaps,
  resolveDutyRoleForEntry,
  suggestAvailableBackups,
} from '../../domain/rosterRoles';
import { formatTime12Hour, getNextUpcomingService } from '../../domain/schedule';
import type {
  DutyRole,
  RosterEntry,
  RosterEventType,
  UnitSlug,
  UserProfile,
} from '../../types/synergy';

interface AdminRostersTabProps {
  initialUploadOpen?: boolean;
}

type RosterSubTab = 'assignments' | 'duty_types' | 'pipeline' | 'availability' | 'catalog' | 'swaps' | 'log';

const AUDIT_ACTION_LABELS: Record<string, string> = {
  role_created: 'Role created',
  role_updated: 'Role updated',
  role_deleted: 'Role deleted',
  duty_assigned: 'Duty assigned',
  duty_updated: 'Duty updated',
  duty_deleted: 'Duty deleted',
  week_copied: 'Week copied',
  duty_confirmed: 'Duty confirmed',
  duty_declined: 'Duty declined',
  swap_requested: 'Swap requested',
  swap_approved: 'Swap approved',
  swap_rejected: 'Swap rejected',
};

function formatAuditTime(createdAt: unknown): string {
  if (!createdAt) return 'Just now';
  if (typeof createdAt === 'string') {
    const parsed = Date.parse(createdAt);
    if (Number.isFinite(parsed)) {
      return new Date(parsed).toLocaleString('en-GB', {
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      });
    }
    return createdAt;
  }
  if (
    typeof createdAt === 'object' &&
    createdAt !== null &&
    'toDate' in createdAt &&
    typeof (createdAt as { toDate: () => Date }).toDate === 'function'
  ) {
    return (createdAt as { toDate: () => Date }).toDate().toLocaleString('en-GB', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  }
  return 'Recently';
}

const EMPTY_MANUAL_FORM = (
  defaultDate: string,
  defaultService: string,
  defaultUnit: UnitSlug,
  defaultSetupTime: string,
  defaultVenue: string,
): SaveRosterInput => ({
  date: defaultDate,
  serviceName: defaultService,
  eventType: 'service',
  unitId: defaultUnit,
  dutyRoleId: '',
  dutyRole: '',
  assignedUserId: '',
  assignedUserName: '',
  backupUserId: '',
  backupUserName: '',
  confirmationStatus: 'pending',
  packingItems: [],
  packingTime: '13:30',
  packingVenue: defaultVenue,
  setupLocation: 'Main Sanctuary',
  setupTime: defaultSetupTime,
  notes: '',
});

export function AdminRostersTab({ initialUploadOpen = false }: AdminRostersTabProps) {
  const {
    profile,
    units,
    services,
    directory,
    memberDetailsByUid,
    dutyRoles,
    dutyTypes,
    rosterEntries,
    recordingPipelines,
    dutySwaps,
    rosterAuditLogs,
    memberAvailability,
    saveRosterEntry,
    saveRosterEntriesBatch,
    deleteRosterEntry,
    reviewDutySwap,
    notify,
  } = useAuth();

  const isUnitHead = profile?.role === 'unit_head';
  const lockedUnit: UnitSlug | null =
    isUnitHead && profile?.unitId ? profile.unitId : null;

  const nextService = useMemo(() => getNextUpcomingService(services, new Date()), [services]);
  const defaultUnit: UnitSlug = lockedUnit ?? 'console';
  const defaultVenue =
    units.find((u) => u.id === defaultUnit)?.packingVenueDefault ??
    'Main Auditorium Tech Store';

  const [subTab, setSubTab] = useState<RosterSubTab>('assignments');
  const [showAddRoster, setShowAddRoster] = useState(initialUploadOpen);
  const [addRosterInitialTab, setAddRosterInitialTab] = useState<'paste' | 'manual' | 'upload'>(
    initialUploadOpen ? 'paste' : 'paste',
  );
  const [copyingWeek, setCopyingWeek] = useState(false);
  const [reviewingSwapId, setReviewingSwapId] = useState<string | null>(null);
  const [assigningBackupKey, setAssigningBackupKey] = useState<string | null>(null);

  const [unitFilter, setUnitFilter] = useState<string>(lockedUnit ?? 'all');
  const [searchQuery, setSearchQuery] = useState('');

  const [sheetOpen, setSheetOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [manualForm, setManualForm] = useState<SaveRosterInput>(() =>
    EMPTY_MANUAL_FORM(
      nextService?.serviceDateIso ?? new Date().toISOString().slice(0, 10),
      nextService?.service.name ?? 'The Experience',
      defaultUnit,
      nextService?.service.setupTime ?? '15:00',
      defaultVenue,
    ),
  );
  const [packingItemsText, setPackingItemsText] = useState('');
  const [savingSingle, setSavingSingle] = useState(false);

  const activeMembers = useMemo(
    () => directory.filter((m) => m.isActive !== false),
    [directory],
  );

  const effectiveUnitScope: UnitSlug | 'all' =
    lockedUnit ?? (unitFilter !== 'all' ? (unitFilter as UnitSlug) : 'all');

  const scopedEntries = useMemo(
    () =>
      rosterEntries.filter(
        (entry) => effectiveUnitScope === 'all' || entry.unitId === effectiveUnitScope,
      ),
    [rosterEntries, effectiveUnitScope],
  );

  const visibleEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return scopedEntries.filter((entry) => {
      if (!q) return true;
      return (
        entry.dutyRole.toLowerCase().includes(q) ||
        entry.assignedUserName.toLowerCase().includes(q) ||
        (entry.backupUserName ?? '').toLowerCase().includes(q) ||
        entry.serviceName.toLowerCase().includes(q) ||
        entry.date.includes(q)
      );
    });
  }, [scopedEntries, searchQuery]);

  const scopedDutyRoles = useMemo(
    () =>
      dutyRoles.filter((r) => (lockedUnit ? r.unitId === lockedUnit : true)),
    [dutyRoles, lockedUnit],
  );

  const scopedSwaps = useMemo(() => {
    const list = dutySwaps.filter((s) =>
      lockedUnit ? s.unitId === lockedUnit : true,
    );
    return [...list].sort((a, b) => {
      if (a.status === 'pending' && b.status !== 'pending') return -1;
      if (a.status !== 'pending' && b.status === 'pending') return 1;
      return b.date.localeCompare(a.date);
    });
  }, [dutySwaps, lockedUnit]);

  const pendingSwapsCount = useMemo(
    () => scopedSwaps.filter((s) => s.status === 'pending').length,
    [scopedSwaps],
  );

  const scopedAuditLogs = useMemo(
    () =>
      rosterAuditLogs.filter((log) =>
        lockedUnit ? log.unitId === lockedUnit : true,
      ),
    [rosterAuditLogs, lockedUnit],
  );

  const doubleBookings = useMemo(
    () => detectDoubleBookings(scopedEntries),
    [scopedEntries],
  );

  const targetGapDate = useMemo(() => {
    if (nextService?.serviceDateIso) {
      const hasOnNext = scopedEntries.some(
        (e) => e.date === nextService.serviceDateIso,
      );
      if (hasOnNext) return nextService.serviceDateIso;
    }
    if (scopedEntries.length > 0) {
      return scopedEntries.reduce(
        (max, e) => (e.date > max ? e.date : max),
        scopedEntries[0].date,
      );
    }
    return nextService?.serviceDateIso ?? new Date().toISOString().slice(0, 10);
  }, [nextService, scopedEntries]);

  const unassignedGaps = useMemo(
    () =>
      detectUnassignedRoleGaps({
        dutyRoles: scopedDutyRoles,
        entries: scopedEntries,
        targetDate: targetGapDate,
        serviceName: nextService?.service.name ?? 'The Experience',
        unitFilter: effectiveUnitScope,
      }),
    [scopedDutyRoles, scopedEntries, targetGapDate, nextService, effectiveUnitScope],
  );

  const formUnitRoles = useMemo(
    () =>
      dutyRoles
        .filter((r) => r.unitId === (lockedUnit ?? manualForm.unitId))
        .sort((a, b) => a.name.localeCompare(b.name)),
    [dutyRoles, lockedUnit, manualForm.unitId],
  );

  const selectedFormCatalogRole = useMemo(
    () =>
      formUnitRoles.find(
        (r) =>
          (manualForm.dutyRoleId && r.id === manualForm.dutyRoleId) ||
          r.name.toLowerCase() === manualForm.dutyRole.trim().toLowerCase(),
      ) ?? null,
    [formUnitRoles, manualForm.dutyRoleId, manualForm.dutyRole],
  );

  if (!profile) return null;

  const handleCopyLastWeekAssignments = async () => {
    const drafts = buildCopyLastWeekDrafts({
      entries: rosterEntries,
      unitScope: effectiveUnitScope,
    });
    if (drafts.length === 0) {
      notify('error', 'There are no saved duties from a previous week to copy yet.');
      return;
    }
    setCopyingWeek(true);
    try {
      await saveRosterEntriesBatch(
        drafts,
        `Copied ${drafts.length} assignment${drafts.length === 1 ? '' : 's'} forward to ${drafts[0].date}`,
      );
    } finally {
      setCopyingWeek(false);
    }
  };

  const handleAssignQuickBackup = async (
    entry: RosterEntry,
    backupMember: UserProfile,
  ) => {
    setAssigningBackupKey(`${entry.id}-${backupMember.uid}`);
    try {
      await saveRosterEntry({
        id: entry.id,
        date: entry.date,
        serviceName: entry.serviceName,
        eventType: entry.eventType ?? 'service',
        unitId: entry.unitId,
        dutyRoleId: entry.dutyRoleId,
        dutyRole: entry.dutyRole,
        assignedUserId: backupMember.uid,
        assignedUserName: backupMember.displayName,
        backupUserId:
          entry.backupUserId === backupMember.uid ? '' : entry.backupUserId,
        backupUserName:
          entry.backupUserId === backupMember.uid ? '' : entry.backupUserName,
        confirmationStatus: 'pending',
        declineReason: '',
        packingItems: entry.packingItems,
        packingTime: entry.packingTime,
        packingVenue: entry.packingVenue,
        setupLocation: entry.setupLocation,
        setupTime: entry.setupTime,
        notes: entry.notes,
      });
    } finally {
      setAssigningBackupKey(null);
    }
  };

  const handleReviewSwap = async (swapId: string, decision: 'approved' | 'rejected') => {
    setReviewingSwapId(swapId);
    try {
      await reviewDutySwap(swapId, decision);
    } finally {
      setReviewingSwapId(null);
    }
  };

  const openAddSheet = (prefill?: {
    unitId?: UnitSlug;
    dutyRole?: DutyRole;
    date?: string;
    serviceName?: string;
  }) => {
    const unitSlug = lockedUnit ?? prefill?.unitId ?? defaultUnit;
    const venue =
      units.find((u) => u.id === unitSlug)?.packingVenueDefault ?? defaultVenue;
    setEditingId(undefined);
    setManualForm({
      ...EMPTY_MANUAL_FORM(
        prefill?.date ?? nextService?.serviceDateIso ?? new Date().toISOString().slice(0, 10),
        prefill?.serviceName ?? nextService?.service.name ?? 'The Experience',
        unitSlug,
        nextService?.service.setupTime ?? '15:00',
        venue,
      ),
      dutyRoleId: prefill?.dutyRole?.id ?? '',
      dutyRole: prefill?.dutyRole?.name ?? '',
    });
    setPackingItemsText('');
    setSubTab('assignments');
    setSheetOpen(true);
  };

  const openEditSheet = (entry: RosterEntry) => {
    setEditingId(entry.id);
    setManualForm({
      id: entry.id,
      date: entry.date,
      serviceName: entry.serviceName,
      eventType: entry.eventType ?? 'service',
      unitId: entry.unitId,
      dutyRoleId: entry.dutyRoleId ?? '',
      dutyRole: entry.dutyRole,
      assignedUserId: entry.assignedUserId,
      assignedUserName: entry.assignedUserName,
      backupUserId: entry.backupUserId ?? '',
      backupUserName: entry.backupUserName ?? '',
      confirmationStatus: entry.confirmationStatus ?? 'pending',
      declineReason: entry.declineReason ?? '',
      packingItems: entry.packingItems,
      packingTime: entry.packingTime,
      packingVenue: entry.packingVenue,
      setupLocation: entry.setupLocation,
      setupTime: entry.setupTime,
      notes: entry.notes,
    });
    setPackingItemsText(entry.packingItems.join(', '));
    setSheetOpen(true);
  };

  const handleSaveManual = async (e: React.FormEvent) => {
    e.preventDefault();
    if (
      !manualForm.date ||
      manualForm.serviceName.trim().length < 2 ||
      manualForm.dutyRole.trim().length < 2 ||
      manualForm.packingVenue.trim().length < 2 ||
      manualForm.setupLocation.trim().length < 2
    ) {
      notify('error', 'Fill in date, service, duty role, packing venue, and setup location.');
      return;
    }

    setSavingSingle(true);
    try {
      const ok = await saveRosterEntry({
        ...manualForm,
        id: editingId,
        unitId: lockedUnit ?? manualForm.unitId,
        assignedUserId: manualForm.assignedUserId || '',
        assignedUserName: manualForm.assignedUserId
          ? manualForm.assignedUserName
          : 'Unassigned',
        packingItems: parsePackingItemsInput(packingItemsText),
      });
      if (ok) {
        setSheetOpen(false);
      }
    } finally {
      setSavingSingle(false);
    }
  };

  return (
    <div className="space-y-6" data-testid="admin-rosters-tab">
      {/* Action Header + Sub-tabs */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h3 className="text-lg font-extrabold text-[#0A0A0A]">
            Roster roles &amp; assignments
          </h3>
          <p className="text-xs text-[#5C5C5C] mt-0.5">
            {lockedUnit
              ? `Manage duty roles, assignments, swaps, and history for ${getUnitName(lockedUnit, units)}.`
              : 'Assign duty roles with skill matching, backups, swap approvals, and full change logs.'}
          </p>
        </div>

        {subTab === 'assignments' && (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                setAddRosterInitialTab('paste');
                setShowAddRoster((v) => !v);
              }}
              leftIcon={<ClipboardPaste className="w-4 h-4" aria-hidden="true" />}
              data-testid="admin-add-roster-btn"
            >
              {showAddRoster ? 'Hide add roster' : 'Add roster'}
            </Button>
            <Button
              variant="outlined"
              size="sm"
              onClick={() => openAddSheet()}
              leftIcon={<Plus className="w-4 h-4" aria-hidden="true" />}
              data-testid="admin-add-duty-btn"
            >
              Quick duty
            </Button>
            <Button
              variant="outlined"
              size="sm"
              loading={copyingWeek}
              loadingLabel="Copying..."
              onClick={() => void handleCopyLastWeekAssignments()}
              leftIcon={<Copy className="w-4 h-4" aria-hidden="true" />}
              data-testid="copy-last-week-btn"
            >
              Copy last week
            </Button>
            <Button
              variant="outlined"
              size="sm"
              onClick={() => {
                setAddRosterInitialTab('upload');
                setShowAddRoster(true);
              }}
              leftIcon={<Upload className="w-4 h-4" aria-hidden="true" />}
              data-testid="admin-upload-roster-btn"
            >
              Upload file
            </Button>
          </div>
        )}
      </div>

      {/* Segmented Sub-Tabs: Assignments | Duty Types | Pipeline | Availability | Role Catalog | Swaps | Change Log */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {(
          [
            {
              id: 'assignments' as const,
              label: `Assignments (${scopedEntries.length})`,
              icon: CalendarClock,
            },
            {
              id: 'duty_types' as const,
              label: `Duty Types (${dutyTypes.length})`,
              icon: ClipboardList,
            },
            {
              id: 'pipeline' as const,
              label: `Pipeline (${recordingPipelines.length})`,
              icon: Disc3,
            },
            {
              id: 'availability' as const,
              label: 'Availability',
              icon: Calendar,
            },
            {
              id: 'catalog' as const,
              label: `Role Catalog (${scopedDutyRoles.length})`,
              icon: Briefcase,
            },
            {
              id: 'swaps' as const,
              label:
                pendingSwapsCount > 0
                  ? `Swaps (${pendingSwapsCount} pending)`
                  : `Swaps (${scopedSwaps.length})`,
              icon: ArrowLeftRight,
            },
            {
              id: 'log' as const,
              label: `Change Log (${scopedAuditLogs.length})`,
              icon: History,
            },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id)}
              data-testid={`roster-subtab-${tab.id}`}
              className={`min-h-[40px] px-4 py-2 rounded-full text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                active
                  ? 'bg-[#0A0A0A] text-[#FFC20E]'
                  : 'bg-white border border-black/10 text-[#0A0A0A] hover:bg-black/5'
              }`}
            >
              <Icon className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* SUB-TAB 1a: DUTY TYPES BUILDER & GLOBAL DEADLINES */}
      {subTab === 'duty_types' && <DutyTypeBuilderSection />}

      {/* SUB-TAB 1a2: RECORDING PIPELINE & LIVE DUTY STATUS */}
      {subTab === 'pipeline' && (
        <div className="space-y-6">
          <LeaderDutyStatusBoard unitFilter={effectiveUnitScope} />
          <RecordingPipelineBoard />
          <ConsoleLiveFeedbackFeed />
        </div>
      )}

      {/* SUB-TAB 1b: UNIT AVAILABILITY GRID */}
      {subTab === 'availability' && (
        <UnitAvailabilityGrid
          defaultUnitId={
            lockedUnit ?? (unitFilter !== 'all' ? (unitFilter as UnitSlug) : 'console')
          }
          allowUnitSwitch={!lockedUnit}
        />
      )}

      {/* SUB-TAB 2: DUTY ROLE CATALOG */}
      {subTab === 'catalog' && (
        <DutyRoleCatalogSection
          lockedUnitId={lockedUnit}
          onAssignRole={(role) => openAddSheet({ unitId: role.unitId, dutyRole: role })}
        />
      )}

      {/* SUB-TAB 3: SWAP REQUESTS */}
      {subTab === 'swaps' && (
        <div className="space-y-3" data-testid="admin-swaps-panel">
          {scopedSwaps.length === 0 ? (
            <Card padding="md">
              <EmptyState
                illustration="calm"
                title="No swap requests yet"
                description="When a member requests a duty swap with a qualified teammate, it will appear here for one-tap approval."
              />
            </Card>
          ) : (
            scopedSwaps.map((swap) => (
              <Card
                key={swap.id}
                padding="md"
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                data-testid={`admin-swap-row-${swap.id}`}
              >
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <UnitBadge
                      unitId={swap.unitId}
                      label={getUnitName(swap.unitId, units)}
                      size="sm"
                    />
                    <Chip
                      tone={
                        swap.status === 'approved'
                          ? 'success'
                          : swap.status === 'rejected'
                            ? 'danger'
                            : 'yellow'
                      }
                    >
                      {swap.status === 'pending'
                        ? 'Pending approval'
                        : swap.status === 'approved'
                          ? 'Approved'
                          : 'Declined'}
                    </Chip>
                  </div>
                  <p className="text-sm font-extrabold text-[#0A0A0A]">
                    {swap.dutyRole}: {swap.requesterUserName} → {swap.targetUserName}
                  </p>
                  <p className="text-xs text-[#5C5C5C]">
                    {swap.serviceName} ·{' '}
                    <span className="font-mono tabular-nums">{swap.date}</span>
                    {swap.reason ? ` · "${swap.reason}"` : ''}
                  </p>
                  {swap.reviewedByName && (
                    <p className="text-[11px] font-semibold text-[#5C5C5C]">
                      Reviewed by {swap.reviewedByName}
                    </p>
                  )}
                </div>

                {swap.status === 'pending' && (
                  <div className="flex items-center gap-2 shrink-0">
                    <Button
                      type="button"
                      variant="primary"
                      size="sm"
                      loading={reviewingSwapId === swap.id}
                      loadingLabel="Approving..."
                      onClick={() => void handleReviewSwap(swap.id, 'approved')}
                      leftIcon={<Check className="w-3.5 h-3.5" aria-hidden="true" />}
                      data-testid={`admin-approve-swap-${swap.id}`}
                    >
                      Approve
                    </Button>
                    <Button
                      type="button"
                      variant="outlined"
                      size="sm"
                      disabled={reviewingSwapId === swap.id}
                      onClick={() => void handleReviewSwap(swap.id, 'rejected')}
                      leftIcon={<XCircle className="w-3.5 h-3.5" aria-hidden="true" />}
                    >
                      Decline
                    </Button>
                  </div>
                )}
              </Card>
            ))
          )}
        </div>
      )}

      {/* SUB-TAB 4: CHANGE LOG */}
      {subTab === 'log' && (
        <Card padding="none" className="overflow-hidden" data-testid="admin-audit-log-panel">
          {scopedAuditLogs.length === 0 ? (
            <div className="p-6">
              <EmptyState
                illustration="calm"
                title="No roster changes logged yet"
                description="Every role creation, assignment, backup change, decline, and swap decision is logged here automatically."
              />
            </div>
          ) : (
            <div className="divide-y divide-[#0A0A0A]/[0.06]">
              {scopedAuditLogs.map((log) => (
                <div
                  key={log.id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <UnitBadge
                        unitId={log.unitId}
                        label={getUnitName(log.unitId, units)}
                        size="sm"
                      />
                      <Chip tone="neutral">
                        {AUDIT_ACTION_LABELS[log.action] ?? log.action}
                      </Chip>
                    </div>
                    <p className="text-sm font-bold text-[#0A0A0A]">{log.summary}</p>
                    <p className="text-xs text-[#5C5C5C]">
                      By <strong className="text-[#0A0A0A]">{log.actorName}</strong> (
                      {ROLE_LABELS[log.actorRole]})
                    </p>
                  </div>
                  <span className="text-xs font-mono tabular-nums text-[#5C5C5C] shrink-0">
                    {formatAuditTime(log.createdAt)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      {/* SUB-TAB 1: ASSIGNMENTS */}
      {subTab === 'assignments' && (
        <div className="space-y-6">
          {/* Smart Help Alerts: Double-bookings + Unassigned/Declined Role Gaps */}
          {(doubleBookings.length > 0 || unassignedGaps.length > 0) && (
            <Card
              padding="md"
              className="space-y-3 bg-[#FFF4CC]/35 border-[#FFC20E]"
              data-testid="roster-smart-help-card"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-[#0A0A0A]" aria-hidden="true" />
                  <h4 className="text-sm font-extrabold text-[#0A0A0A]">
                    Smart Help · Schedule checks
                  </h4>
                </div>
                <span className="text-xs font-semibold text-[#5C5C5C] tabular-nums">
                  {doubleBookings.length} conflict{doubleBookings.length === 1 ? '' : 's'} ·{' '}
                  {unassignedGaps.length} open role{unassignedGaps.length === 1 ? '' : 's'}
                </span>
              </div>

              {doubleBookings.map((warn) => (
                <div
                  key={`${warn.userId}-${warn.date}-${warn.serviceName}`}
                  data-testid="double-booking-warning"
                  className="rounded-xl bg-[#FEF2F2] border border-[#DC2626]/25 px-3.5 py-2.5 flex items-start gap-2 text-xs text-[#991B1B]"
                >
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <div>
                    <span className="font-extrabold">Double-booking warning:</span>{' '}
                    {warn.userName} is booked for{' '}
                    <strong>{warn.roles.join(' & ')}</strong> on {warn.date} (
                    {warn.serviceName}).
                  </div>
                </div>
              ))}

              {unassignedGaps.length > 0 && (
                <div className="space-y-2">
                  {unassignedGaps.slice(0, 6).map((gap) => {
                    const entry = gap.entryId
                      ? scopedEntries.find((e) => e.id === gap.entryId)
                      : undefined;
                    const catalogRole = gap.dutyRoleId
                      ? scopedDutyRoles.find((r) => r.id === gap.dutyRoleId)
                      : undefined;
                    const backups =
                      gap.kind === 'declined_entry' && entry
                        ? suggestAvailableBackups({
                            entry,
                            dutyRole: resolveDutyRoleForEntry(entry, scopedDutyRoles),
                            members: activeMembers,
                            memberDetailsByUid,
                            rosterEntries,
                            maxResults: 2,
                          })
                        : [];

                    return (
                      <div
                        key={gap.id}
                        className="rounded-xl bg-white border border-black/8 px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                      >
                        <div className="min-w-0 text-xs">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Chip
                              tone={gap.kind === 'declined_entry' ? 'danger' : 'accent'}
                            >
                              {gap.kind === 'declined_entry'
                                ? 'Declined'
                                : gap.kind === 'open_entry'
                                  ? 'Unassigned'
                                  : `Needs ${gap.shortfall}`}
                            </Chip>
                            <span className="font-extrabold text-[#0A0A0A]">
                              {gap.dutyRoleName}
                            </span>
                            <span className="text-[#5C5C5C]">
                              · {getUnitName(gap.unitId, units)} · {gap.date}
                            </span>
                          </div>
                          {gap.declineReason && (
                            <p className="text-[11px] text-[#991B1B] mt-1">
                              Reason: &ldquo;{gap.declineReason}&rdquo;
                            </p>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          {backups.map((b) =>
                            entry ? (
                              <Button
                                key={b.member.uid}
                                type="button"
                                variant="outlined"
                                size="sm"
                                loading={
                                  assigningBackupKey === `${entry.id}-${b.member.uid}`
                                }
                                loadingLabel="Assigning..."
                                onClick={() =>
                                  void handleAssignQuickBackup(entry, b.member)
                                }
                                leftIcon={
                                  <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
                                }
                              >
                                Assign {b.member.displayName}
                              </Button>
                            ) : null,
                          )}
                          <Button
                            type="button"
                            variant="primary"
                            size="sm"
                            onClick={() => {
                              if (entry) {
                                openEditSheet(entry);
                              } else {
                                openAddSheet({
                                  unitId: gap.unitId,
                                  dutyRole: catalogRole,
                                  date: gap.date,
                                  serviceName: gap.serviceName,
                                });
                              }
                            }}
                          >
                            {entry ? 'Assign' : 'Fill slot'}
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </Card>
          )}

      {/* Unified Add Roster Workspace: Paste (primary) | Manual Calendar | Upload Excel/PDF -> Visual Review */}
      {showAddRoster && (
        <RosterInputWorkspace
          key={addRosterInitialTab}
          lockedUnitId={lockedUnit}
          initialTab={addRosterInitialTab}
          onClose={() => setShowAddRoster(false)}
          onPublished={() => setShowAddRoster(false)}
        />
      )}

      {/* Search & Filter Bar for Saved Roster */}
      <div className="flex flex-col md:flex-row gap-3">
        <div className="relative flex-1">
          <Search
            className="w-4 h-4 text-[#5C5C5C] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <label htmlFor="admin-roster-search" className="sr-only">
            Search roster duties
          </label>
          <input
            id="admin-roster-search"
            type="search"
            placeholder="Search by duty, member, service, or date..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full min-h-[44px] pl-11 pr-4 py-2.5 rounded-xl border border-[#0A0A0A]/12 bg-white text-sm text-[#0A0A0A] placeholder:text-[#5C5C5C]/70 focus:outline-none focus:border-[#0A0A0A]"
          />
        </div>

        {!lockedUnit && (
          <div>
            <label htmlFor="admin-roster-unit-filter" className="sr-only">
              Filter by unit
            </label>
            <select
              id="admin-roster-unit-filter"
              value={unitFilter}
              onChange={(e) => setUnitFilter(e.target.value)}
              className="w-full md:w-auto min-h-[44px] pl-4 pr-9 py-2.5 rounded-xl border border-[#0A0A0A]/12 bg-white text-sm text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
            >
              <option value="all">All 4 units</option>
              {units.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Saved Roster Entries — Table on Desktop, Collapsed Cards on Mobile */}
      <Card padding="none" className="overflow-hidden">
        {visibleEntries.length === 0 ? (
          <EmptyState
            illustration="calm"
            title="No roster duties saved yet"
            description="Upload an Excel or PDF schedule, duplicate last week, or add a duty manually to get started."
            action={
              <Button variant="primary" size="sm" onClick={() => openAddSheet()}>
                Add first duty
              </Button>
            }
          />
        ) : (
          <>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#0A0A0A]/[0.06] bg-[#FAFAF7] text-xs font-bold text-[#5C5C5C]">
                    <th className="py-3.5 px-5">Date &amp; Service</th>
                    <th className="py-3.5 px-4">Unit</th>
                    <th className="py-3.5 px-4">Duty &amp; Member</th>
                    <th className="py-3.5 px-4">Packing &amp; Setup</th>
                    <th className="py-3.5 px-5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#0A0A0A]/[0.06] text-sm">
                  {visibleEntries.map((entry) => {
                    const editable = canManageRosterForUnit(
                      profile.role,
                      profile.unitId,
                      entry.unitId,
                    );
                    const eventLabel = ROSTER_EVENT_TYPE_LABELS[entry.eventType ?? 'service'];
                    return (
                      <tr key={entry.id} className="hover:bg-[#FAFAF7]/70">
                        <td className="py-3.5 px-5 align-top whitespace-nowrap">
                          <p className="font-mono text-xs font-bold text-[#0A0A0A] tabular-nums">
                            {entry.date}
                          </p>
                          <p className="text-xs text-[#5C5C5C] mt-0.5">{entry.serviceName}</p>
                          <Chip tone="neutral" className="mt-1 text-[10px] py-0.5 px-2">
                            {eventLabel}
                          </Chip>
                        </td>
                        <td className="py-3.5 px-4 align-top whitespace-nowrap">
                          <UnitBadge
                            unitId={entry.unitId}
                            label={getUnitName(entry.unitId, units)}
                            size="sm"
                          />
                        </td>
                        <td className="py-3.5 px-4 align-top">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <p className="font-bold text-[#0A0A0A]">{entry.dutyRole}</p>
                            {entry.assignedUserId ? (
                              <DutyStatusChip status={entry.confirmationStatus} />
                            ) : (
                              <Chip tone="urgent" className="text-[10px] py-0.5 px-2">
                                Unassigned
                              </Chip>
                            )}
                          </div>
                          <p className="text-xs text-[#5C5C5C] mt-1">
                            Assigned:{' '}
                            <strong className="text-[#0A0A0A]">
                              {entry.assignedUserName || 'Unassigned'}
                            </strong>
                          </p>
                          {entry.backupUserName && (
                            <p className="text-xs text-[#5C5C5C] mt-0.5 inline-flex items-center gap-1">
                              <Shield className="w-3 h-3 text-[#0A0A0A]" aria-hidden="true" />
                              Backup:{' '}
                              <strong className="text-[#0A0A0A]">
                                {entry.backupUserName}
                              </strong>
                            </p>
                          )}
                          {entry.confirmationStatus === 'declined' && entry.declineReason && (
                            <p className="text-[11px] font-semibold text-[#991B1B] mt-1">
                              Declined: &ldquo;{entry.declineReason}&rdquo;
                            </p>
                          )}
                        </td>
                        <td className="py-3.5 px-4 align-top text-xs text-[#5C5C5C]">
                          <p>
                            Pack <span className="font-mono text-[#0A0A0A]">{formatTime12Hour(entry.packingTime)}</span> · {entry.packingVenue}
                          </p>
                          <p className="mt-0.5">
                            Set up <span className="font-mono text-[#0A0A0A]">{formatTime12Hour(entry.setupTime)}</span> · {entry.setupLocation}
                          </p>
                        </td>
                        <td className="py-3.5 px-5 align-top text-right whitespace-nowrap">
                          {editable && (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => openEditSheet(entry)}
                                aria-label={`Edit ${entry.dutyRole}`}
                                className="min-h-[38px] min-w-[38px] rounded-full hover:bg-[#FFF4CC] text-[#0A0A0A] inline-flex items-center justify-center"
                              >
                                <Edit3 className="w-4 h-4" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                onClick={() => deleteRosterEntry(entry.id)}
                                aria-label={`Delete ${entry.dutyRole}`}
                                className="min-h-[38px] min-w-[38px] rounded-full hover:bg-[#FEF2F2] text-[#5C5C5C] hover:text-[#DC2626] inline-flex items-center justify-center"
                              >
                                <Trash2 className="w-4 h-4" aria-hidden="true" />
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Collapsed Cards */}
            <div className="md:hidden divide-y divide-[#0A0A0A]/[0.06]">
              {visibleEntries.map((entry) => {
                const editable = canManageRosterForUnit(
                  profile.role,
                  profile.unitId,
                  entry.unitId,
                );
                const eventLabel = ROSTER_EVENT_TYPE_LABELS[entry.eventType ?? 'service'];
                return (
                  <div key={entry.id} className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <UnitBadge
                            unitId={entry.unitId}
                            label={getUnitName(entry.unitId, units)}
                            size="sm"
                          />
                          <Chip tone="neutral" className="text-[10px] py-0.5 px-2">
                            {eventLabel}
                          </Chip>
                          {entry.assignedUserId ? (
                            <DutyStatusChip status={entry.confirmationStatus} />
                          ) : (
                            <Chip tone="urgent" className="text-[10px] py-0.5 px-2">
                              Unassigned
                            </Chip>
                          )}
                        </div>
                        <p className="text-sm font-extrabold text-[#0A0A0A]">
                          {entry.dutyRole}
                        </p>
                        <p className="text-xs text-[#5C5C5C]">
                          {entry.serviceName} ·{' '}
                          <span className="font-mono tabular-nums">{entry.date}</span>
                        </p>
                      </div>
                      {editable && (
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => openEditSheet(entry)}
                            aria-label={`Edit ${entry.dutyRole}`}
                            className="min-h-[40px] min-w-[40px] rounded-full bg-[#FAFAF7] hover:bg-[#FFF4CC] text-[#0A0A0A] inline-flex items-center justify-center"
                          >
                            <Edit3 className="w-4 h-4" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteRosterEntry(entry.id)}
                            aria-label={`Delete ${entry.dutyRole}`}
                            className="min-h-[40px] min-w-[40px] rounded-full bg-[#FAFAF7] hover:bg-[#FEF2F2] text-[#5C5C5C] hover:text-[#DC2626] inline-flex items-center justify-center"
                          >
                            <Trash2 className="w-4 h-4" aria-hidden="true" />
                          </button>
                        </div>
                      )}
                    </div>
                    <div className="text-xs text-[#5C5C5C] space-y-1 bg-[#FAFAF7] rounded-xl p-3">
                      <p>
                        Assigned:{' '}
                        <strong className="text-[#0A0A0A]">
                          {entry.assignedUserName || 'Unassigned'}
                        </strong>
                        {entry.backupUserName ? (
                          <span>
                            {' '}
                            · Backup:{' '}
                            <strong className="text-[#0A0A0A]">
                              {entry.backupUserName}
                            </strong>
                          </span>
                        ) : null}
                      </p>
                      <p>
                        Pack {formatTime12Hour(entry.packingTime)} · {entry.packingVenue}
                      </p>
                      <p>
                        Set up {formatTime12Hour(entry.setupTime)} · {entry.setupLocation}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </Card>
        </div>
      )}

      {/* Manual Add / Edit Duty Glass BottomSheet */}
      <BottomSheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title={editingId ? 'Edit roster duty' : 'Add roster duty'}
        subtitle="Pick a duty role, smart-match a member, and assign an optional backup."
        icon={<CalendarClock className="w-5 h-5" aria-hidden="true" />}
        size="lg"
        footer={
          <>
            <Button variant="outlined" size="sm" onClick={() => setSheetOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              loading={savingSingle}
              loadingLabel="Saving..."
              onClick={handleSaveManual}
            >
              {editingId ? 'Save changes' : 'Save duty'}
            </Button>
          </>
        }
      >
        <form onSubmit={handleSaveManual} className="space-y-4">
          {/* Event type selector */}
          <div className="space-y-1">
            <span className="block text-xs font-bold text-[#0A0A0A]">Event type</span>
            <div className="grid grid-cols-3 gap-2">
              {(['service', 'rehearsal', 'setup'] as RosterEventType[]).map((evt) => (
                <button
                  key={evt}
                  type="button"
                  onClick={() => setManualForm((p) => ({ ...p, eventType: evt }))}
                  className={`min-h-[40px] rounded-xl text-xs font-bold border transition-colors ${
                    (manualForm.eventType ?? 'service') === evt
                      ? 'bg-[#0A0A0A] text-[#FFC20E] border-[#0A0A0A]'
                      : 'bg-white text-[#0A0A0A] border-[#0A0A0A]/15 hover:bg-[#FAFAF7]'
                  }`}
                >
                  {ROSTER_EVENT_TYPE_LABELS[evt]}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label htmlFor="manual-roster-date" className="block text-xs font-bold text-[#0A0A0A] mb-1">
                Date
              </label>
              <input
                id="manual-roster-date"
                type="date"
                required
                value={manualForm.date}
                onChange={(e) => setManualForm((p) => ({ ...p, date: e.target.value }))}
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#0A0A0A]/15 bg-white text-sm font-mono text-[#0A0A0A]"
              />
            </div>

            <div>
              <label htmlFor="manual-roster-service" className="block text-xs font-bold text-[#0A0A0A] mb-1">
                Service / Event
              </label>
              <input
                id="manual-roster-service"
                type="text"
                list="synergy-services-list"
                required
                placeholder="The Experience"
                value={manualForm.serviceName}
                onChange={(e) => setManualForm((p) => ({ ...p, serviceName: e.target.value }))}
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#0A0A0A]/15 bg-white text-sm text-[#0A0A0A]"
              />
              <datalist id="synergy-services-list">
                {services.map((s) => (
                  <option key={s.id} value={s.name} />
                ))}
              </datalist>
            </div>

            <div>
              <label htmlFor="manual-roster-unit" className="block text-xs font-bold text-[#0A0A0A] mb-1">
                Unit
              </label>
              <select
                id="manual-roster-unit"
                value={lockedUnit ?? manualForm.unitId}
                disabled={Boolean(lockedUnit)}
                onChange={(e) => {
                  const nextUnit = e.target.value as UnitSlug;
                  const meta = units.find((u) => u.id === nextUnit);
                  setManualForm((p) => ({
                    ...p,
                    unitId: nextUnit,
                    dutyRoleId: '',
                    packingVenue: p.packingVenue || meta?.packingVenueDefault || '',
                  }));
                }}
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#0A0A0A]/15 bg-white text-sm text-[#0A0A0A]"
              >
                {units.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="manual-roster-role-catalog" className="block text-xs font-bold text-[#0A0A0A] mb-1">
                Duty role catalog
              </label>
              <select
                id="manual-roster-role-catalog"
                value={manualForm.dutyRoleId ?? ''}
                onChange={(e) => {
                  const picked = formUnitRoles.find((r) => r.id === e.target.value);
                  setManualForm((p) => ({
                    ...p,
                    dutyRoleId: picked?.id ?? '',
                    dutyRole: picked ? picked.name : p.dutyRole,
                  }));
                }}
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#0A0A0A]/15 bg-white text-sm font-semibold text-[#0A0A0A]"
              >
                <option value="">Custom duty role...</option>
                {formUnitRoles.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name} (Needs {r.peopleNeeded})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="manual-roster-duty" className="block text-xs font-bold text-[#0A0A0A] mb-1">
              Duty role title
            </label>
            <input
              id="manual-roster-duty"
              type="text"
              required
              placeholder="e.g. FOH Engineer"
              value={manualForm.dutyRole}
              onChange={(e) =>
                setManualForm((p) => ({
                  ...p,
                  dutyRole: e.target.value,
                  dutyRoleId:
                    selectedFormCatalogRole &&
                    selectedFormCatalogRole.name !== e.target.value
                      ? ''
                      : p.dutyRoleId,
                }))
              }
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#0A0A0A]/15 bg-white text-sm text-[#0A0A0A]"
            />
          </div>

          {/* Smart Primary Member Picker */}
          <SmartMemberPicker
            label="Primary assignee"
            unitId={lockedUnit ?? manualForm.unitId}
            dutyRoleName={manualForm.dutyRole}
            requiredSkills={selectedFormCatalogRole?.requiredSkills ?? []}
            date={manualForm.date}
            serviceName={manualForm.serviceName}
            eventType={manualForm.eventType ?? 'service'}
            selectedUserId={manualForm.assignedUserId}
            selectedUserName={manualForm.assignedUserName}
            onSelect={(uid, name) =>
              setManualForm((p) => ({
                ...p,
                assignedUserId: uid,
                assignedUserName: name,
                backupUserId: uid && uid === p.backupUserId ? '' : p.backupUserId,
                backupUserName: uid && uid === p.backupUserId ? '' : p.backupUserName,
              }))
            }
            members={activeMembers}
            memberDetailsByUid={memberDetailsByUid}
            rosterEntries={rosterEntries}
            availabilityRecords={memberAvailability}
            excludeEntryId={editingId}
            allowOtherUnits={!lockedUnit}
            defaultExpanded
            testId="admin-primary-member-picker"
          />

          {/* Smart Backup Slot Picker */}
          <SmartMemberPicker
            label="Backup slot (optional)"
            helperText="Suggested first to the unit head if the primary member declines."
            unitId={lockedUnit ?? manualForm.unitId}
            dutyRoleName={manualForm.dutyRole}
            requiredSkills={selectedFormCatalogRole?.requiredSkills ?? []}
            date={manualForm.date}
            serviceName={manualForm.serviceName}
            eventType={manualForm.eventType ?? 'service'}
            selectedUserId={manualForm.backupUserId ?? ''}
            selectedUserName={manualForm.backupUserName ?? ''}
            onSelect={(uid, name) =>
              setManualForm((p) => ({
                ...p,
                backupUserId: uid,
                backupUserName: name,
              }))
            }
            members={activeMembers}
            memberDetailsByUid={memberDetailsByUid}
            rosterEntries={rosterEntries}
            excludeEntryId={editingId}
            excludeUserId={manualForm.assignedUserId || undefined}
            emptyOptionLabel="No backup assigned"
            allowOtherUnits={!lockedUnit}
            testId="admin-backup-member-picker"
          />

          <div>
            <label htmlFor="manual-roster-items" className="block text-xs font-bold text-[#0A0A0A] mb-1">
              What to pack (comma-separated)
            </label>
            <textarea
              id="manual-roster-items"
              rows={2}
              placeholder="Behringer Wing Console, 4x Wireless Mics, Headphones"
              value={packingItemsText}
              onChange={(e) => setPackingItemsText(e.target.value)}
              className="w-full p-3 rounded-xl border border-[#0A0A0A]/15 bg-white text-sm text-[#0A0A0A]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label htmlFor="manual-roster-packtime" className="block text-xs font-bold text-[#0A0A0A] mb-1">
                When to pack
              </label>
              <input
                id="manual-roster-packtime"
                type="text"
                required
                placeholder="13:30"
                value={manualForm.packingTime}
                onChange={(e) => setManualForm((p) => ({ ...p, packingTime: e.target.value }))}
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#0A0A0A]/15 bg-white text-sm font-mono text-[#0A0A0A]"
              />
            </div>

            <div>
              <label htmlFor="manual-roster-setuptime" className="block text-xs font-bold text-[#0A0A0A] mb-1">
                When to set up
              </label>
              <input
                id="manual-roster-setuptime"
                type="text"
                required
                placeholder="15:00"
                value={manualForm.setupTime}
                onChange={(e) => setManualForm((p) => ({ ...p, setupTime: e.target.value }))}
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#0A0A0A]/15 bg-white text-sm font-mono text-[#0A0A0A]"
              />
            </div>

            <div>
              <label htmlFor="manual-roster-venue" className="block text-xs font-bold text-[#0A0A0A] mb-1">
                Pickup venue
              </label>
              <input
                id="manual-roster-venue"
                type="text"
                required
                placeholder="Main Auditorium Tech Store"
                value={manualForm.packingVenue}
                onChange={(e) => setManualForm((p) => ({ ...p, packingVenue: e.target.value }))}
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#0A0A0A]/15 bg-white text-sm text-[#0A0A0A]"
              />
            </div>

            <div>
              <label htmlFor="manual-roster-location" className="block text-xs font-bold text-[#0A0A0A] mb-1">
                Where to set up
              </label>
              <input
                id="manual-roster-location"
                type="text"
                required
                placeholder="Main Sanctuary FOH Booth"
                value={manualForm.setupLocation}
                onChange={(e) => setManualForm((p) => ({ ...p, setupLocation: e.target.value }))}
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#0A0A0A]/15 bg-white text-sm text-[#0A0A0A]"
              />
            </div>
          </div>

          <div>
            <label htmlFor="manual-roster-notes" className="block text-xs font-bold text-[#0A0A0A] mb-1">
              Notes (optional)
            </label>
            <input
              id="manual-roster-notes"
              type="text"
              placeholder="Any quick reminder for setup..."
              value={manualForm.notes}
              onChange={(e) => setManualForm((p) => ({ ...p, notes: e.target.value }))}
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#0A0A0A]/15 bg-white text-sm text-[#0A0A0A]"
            />
          </div>
        </form>
      </BottomSheet>
    </div>
  );
}
