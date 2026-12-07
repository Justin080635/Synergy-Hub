import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Copy,
  Edit3,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  BottomSheet,
  Button,
  Card,
  Chip,
  EmptyState,
  UnitBadge,
} from '../../components/ui';
import { useAuth, type SaveRosterInput } from '../../context/AuthContext';
import { canManageRosterForUnit, getUnitName } from '../../domain/permissions';
import {
  buildDraftRosterRows,
  duplicateMostRecentRosterWeek,
  parsePackingItemsInput,
  validateRosterDraftRow,
} from '../../domain/rosterParser';
import { formatTime12Hour, getNextUpcomingService } from '../../domain/schedule';
import { parseRosterFileWithGemini } from '../../lib/adminApi';
import type {
  AssignableUnitId,
  ParsedRosterDraftRow,
  RosterEntry,
  UnitSlug,
} from '../../types/synergy';
import { FileDropzone } from './FileDropzone';

interface AdminRostersTabProps {
  initialUploadOpen?: boolean;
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
  unitId: defaultUnit,
  dutyRole: '',
  assignedUserId: '',
  assignedUserName: '',
  packingItems: [],
  packingTime: '13:30',
  packingVenue: defaultVenue,
  setupLocation: '',
  setupTime: defaultSetupTime,
  notes: '',
});

export function AdminRostersTab({ initialUploadOpen = false }: AdminRostersTabProps) {
  const {
    profile,
    firebaseUser,
    isPreviewMode,
    units,
    services,
    directory,
    rosterEntries,
    saveRosterEntry,
    saveRosterEntriesBatch,
    deleteRosterEntry,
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

  const [showUploader, setShowUploader] = useState(initialUploadOpen);
  const [parsing, setParsing] = useState(false);
  const [parseProgress, setParseProgress] = useState(0);
  const [parseError, setParseError] = useState<string | null>(null);
  const [parseSuccess, setParseSuccess] = useState<string | null>(null);
  const [parseWarnings, setParseWarnings] = useState<string[]>([]);

  const [draftRows, setDraftRows] = useState<ParsedRosterDraftRow[]>([]);
  const [savingBatch, setSavingBatch] = useState(false);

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

  const visibleEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return rosterEntries.filter((entry) => {
      if (lockedUnit && entry.unitId !== lockedUnit) return false;
      if (!lockedUnit && unitFilter !== 'all' && entry.unitId !== unitFilter) return false;
      if (!q) return true;
      return (
        entry.dutyRole.toLowerCase().includes(q) ||
        entry.assignedUserName.toLowerCase().includes(q) ||
        entry.serviceName.toLowerCase().includes(q) ||
        entry.date.includes(q)
      );
    });
  }, [lockedUnit, rosterEntries, searchQuery, unitFilter]);

  const draftValidations = useMemo(
    () => draftRows.map((row) => validateRosterDraftRow(row, lockedUnit)),
    [draftRows, lockedUnit],
  );

  const invalidDraftCount = draftValidations.filter((v) => !v.isValid).length;

  if (!profile) return null;

  const handleFileUpload = async (file: File) => {
    setParsing(true);
    setParseProgress(10);
    setParseError(null);
    setParseSuccess(null);
    setParseWarnings([]);

    try {
      const result = await parseRosterFileWithGemini({
        file,
        firebaseUser,
        isPreviewMode,
        lockedUnitId: lockedUnit ?? undefined,
        memberNames: activeMembers.map((m) => m.displayName),
        serviceNames: services.map((s) => s.name),
        onProgress: setParseProgress,
      });

      const drafts = buildDraftRosterRows(result.rows, activeMembers, lockedUnit);
      if (drafts.length === 0) {
        setParseError(
          'No roster rows were found in that file. Check the table columns or add duties manually.',
        );
        return;
      }

      setDraftRows(drafts);
      setParseWarnings(result.warnings);
      setParseSuccess(
        `Parsed ${drafts.length} ${drafts.length === 1 ? 'row' : 'rows'} from "${file.name}". Review highlighted cells below before saving.`,
      );
    } catch (err) {
      setParseError(
        err instanceof Error
          ? err.message
          : 'We could not read that roster file. Check the format and try again.',
      );
    } finally {
      setParsing(false);
    }
  };

  const handleDuplicateLastWeek = () => {
    const duplicated = duplicateMostRecentRosterWeek(
      rosterEntries,
      activeMembers,
      lockedUnit,
    );
    if (duplicated.length === 0) {
      notify('error', 'There are no saved duties from a previous week to duplicate yet.');
      return;
    }
    setDraftRows(duplicated);
    setParseWarnings([]);
    setParseError(null);
    setParseSuccess(
      `Duplicated ${duplicated.length} ${duplicated.length === 1 ? 'duty' : 'duties'} shifted forward by 7 days. Review and tap Save roster.`,
    );
    setShowUploader(false);
  };

  const updateDraftCell = (
    tempId: string,
    patch: Partial<ParsedRosterDraftRow>,
  ) => {
    setDraftRows((prev) =>
      prev.map((row) => (row.tempId === tempId ? { ...row, ...patch } : row)),
    );
  };

  const removeDraftRow = (tempId: string) => {
    setDraftRows((prev) => prev.filter((row) => row.tempId !== tempId));
  };

  const handleSaveReviewedRoster = async () => {
    if (draftRows.length === 0 || invalidDraftCount > 0) {
      notify(
        'error',
        `Fix ${invalidDraftCount} highlighted ${invalidDraftCount === 1 ? 'row' : 'rows'} before saving.`,
      );
      return;
    }

    setSavingBatch(true);
    try {
      const payload: SaveRosterInput[] = draftRows.map((row) => ({
        date: row.date,
        serviceName: row.serviceName,
        unitId: row.unitId as UnitSlug,
        dutyRole: row.dutyRole,
        assignedUserId: row.assignedUserId,
        assignedUserName: row.assignedUserName,
        packingItems: row.packingItems,
        packingTime: row.packingTime,
        packingVenue: row.packingVenue,
        setupLocation: row.setupLocation,
        setupTime: row.setupTime,
        notes: row.notes,
      }));
      const ok = await saveRosterEntriesBatch(payload);
      if (ok) {
        setDraftRows([]);
        setParseSuccess(null);
        setParseWarnings([]);
        setShowUploader(false);
      }
    } finally {
      setSavingBatch(false);
    }
  };

  const openAddSheet = () => {
    setEditingId(undefined);
    setManualForm(
      EMPTY_MANUAL_FORM(
        nextService?.serviceDateIso ?? new Date().toISOString().slice(0, 10),
        nextService?.service.name ?? 'The Experience',
        defaultUnit,
        nextService?.service.setupTime ?? '15:00',
        defaultVenue,
      ),
    );
    setPackingItemsText('');
    setSheetOpen(true);
  };

  const openEditSheet = (entry: RosterEntry) => {
    setEditingId(entry.id);
    setManualForm({
      id: entry.id,
      date: entry.date,
      serviceName: entry.serviceName,
      unitId: entry.unitId,
      dutyRole: entry.dutyRole,
      assignedUserId: entry.assignedUserId,
      assignedUserName: entry.assignedUserName,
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
      !manualForm.assignedUserId ||
      manualForm.packingVenue.trim().length < 2 ||
      manualForm.setupLocation.trim().length < 2
    ) {
      notify('error', 'Fill in date, service, duty, member, packing venue, and setup location.');
      return;
    }

    setSavingSingle(true);
    try {
      const ok = await saveRosterEntry({
        ...manualForm,
        id: editingId,
        unitId: lockedUnit ?? manualForm.unitId,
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
    <div className="space-y-6">
      {/* Action Header — One Primary Yellow CTA */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h3 className="text-lg font-extrabold text-[#0A0A0A]">
            Roster management
          </h3>
          <p className="text-xs text-[#5C5C5C] mt-0.5">
            {lockedUnit
              ? `Upload or manage duties for ${getUnitName(lockedUnit, units)}.`
              : 'Upload an Excel or PDF schedule for Gemini to parse, or manage duties manually.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {draftRows.length === 0 && (
            <Button
              variant="primary"
              size="sm"
              onClick={() => setShowUploader((v) => !v)}
              leftIcon={<Upload className="w-4 h-4" aria-hidden="true" />}
            >
              {showUploader ? 'Hide uploader' : 'Upload roster'}
            </Button>
          )}
          <Button
            variant="outlined"
            size="sm"
            onClick={openAddSheet}
            leftIcon={<Plus className="w-4 h-4" aria-hidden="true" />}
          >
            Add duty
          </Button>
          <Button
            variant="outlined"
            size="sm"
            onClick={handleDuplicateLastWeek}
            leftIcon={<Copy className="w-4 h-4" aria-hidden="true" />}
          >
            Duplicate last week
          </Button>
        </div>
      </div>

      {/* Drag & Drop Roster Uploader */}
      {showUploader && (
        <Card padding="md" className="space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h4 className="text-sm font-extrabold text-[#0A0A0A]">
                Upload Excel (.xlsx) or PDF roster
              </h4>
              <p className="text-xs text-[#5C5C5C] mt-0.5">
                Gemini parses dates, services, units, duties, members, packing gear, and setup
                times into a review table before anything is saved.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowUploader(false)}
              aria-label="Close roster uploader"
              className="w-9 h-9 rounded-full hover:bg-[#0A0A0A]/5 flex items-center justify-center text-[#5C5C5C]"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          <FileDropzone
            id="roster-file-upload"
            label="Drop your roster spreadsheet or PDF here"
            helperText="Supports .xlsx, .xls, .csv, and .pdf up to 10 MB"
            accept=".xlsx,.xls,.csv,.pdf,application/pdf,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv"
            busy={parsing}
            progress={parseProgress}
            errorMessage={parseError}
            successMessage={parseSuccess}
            onSelectFile={handleFileUpload}
          />
        </Card>
      )}

      {/* Review Table Before Saving */}
      {draftRows.length > 0 && (
        <Card padding="none" className="overflow-hidden border border-[#FFC20E]/60">
          <div className="p-5 bg-[#FFF4CC]/45 border-b border-[#0A0A0A]/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h4 className="text-base font-extrabold text-[#0A0A0A]">
                  Review roster before saving ({draftRows.length})
                </h4>
                {invalidDraftCount > 0 ? (
                  <Chip tone="danger" icon={<AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />}>
                    {invalidDraftCount} {invalidDraftCount === 1 ? 'row needs' : 'rows need'} fixing
                  </Chip>
                ) : (
                  <Chip tone="success" icon={<CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />}>
                    All rows ready
                  </Chip>
                )}
              </div>
              <p className="text-xs text-[#5C5C5C]">
                Fix any highlighted field or unmatched member account below, then save to publish
                instantly to member dashboards.
              </p>
              {parseWarnings.length > 0 && (
                <p className="text-xs text-[#92400E] font-medium">
                  Note: {parseWarnings.join(' · ')}
                </p>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <Button
                variant="outlined"
                size="sm"
                onClick={() => {
                  setDraftRows([]);
                  setParseSuccess(null);
                  setParseWarnings([]);
                }}
              >
                Discard
              </Button>
              <Button
                variant="primary"
                size="sm"
                disabled={invalidDraftCount > 0}
                loading={savingBatch}
                loadingLabel="Saving..."
                onClick={handleSaveReviewedRoster}
              >
                Save roster
              </Button>
            </div>
          </div>

          {/* Desktop Review Table (No glass on dense tables) */}
          <div className="hidden lg:block overflow-x-auto bg-white">
            <table className="w-full text-left border-collapse min-w-[980px]">
              <thead>
                <tr className="border-b border-[#0A0A0A]/[0.06] bg-[#FAFAF7] text-[11px] font-bold text-[#5C5C5C]">
                  <th className="py-3 px-3">Date &amp; Service</th>
                  <th className="py-3 px-3">Unit</th>
                  <th className="py-3 px-3">Duty</th>
                  <th className="py-3 px-3">Member Account</th>
                  <th className="py-3 px-3">Packing (Items / Time / Venue)</th>
                  <th className="py-3 px-3">Setup (Time / Location)</th>
                  <th className="py-3 px-3 text-right">Remove</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#0A0A0A]/[0.06] text-xs">
                {draftRows.map((row, idx) => {
                  const val = draftValidations[idx];
                  const cellErr = (field: string) =>
                    val.missingFields.includes(field)
                      ? 'border-[#DC2626] bg-[#FEF2F2]/60'
                      : 'border-[#0A0A0A]/12 bg-white';
                  return (
                    <tr
                      key={row.tempId}
                      className={val.isValid ? 'bg-white' : 'bg-[#FFF4CC]/30'}
                    >
                      <td className="p-3 align-top space-y-1.5 w-[168px]">
                        <input
                          type="date"
                          aria-label={`Row ${idx + 1} date`}
                          value={row.date}
                          onChange={(e) => updateDraftCell(row.tempId, { date: e.target.value })}
                          className={`w-full min-h-[38px] px-2.5 rounded-xl border text-xs font-mono ${cellErr('date')}`}
                        />
                        <input
                          type="text"
                          aria-label={`Row ${idx + 1} service`}
                          placeholder="Service name"
                          value={row.serviceName}
                          onChange={(e) =>
                            updateDraftCell(row.tempId, { serviceName: e.target.value })
                          }
                          className={`w-full min-h-[38px] px-2.5 rounded-xl border text-xs ${cellErr('serviceName')}`}
                        />
                      </td>

                      <td className="p-3 align-top w-[160px]">
                        <select
                          aria-label={`Row ${idx + 1} unit`}
                          value={row.unitId}
                          disabled={Boolean(lockedUnit)}
                          onChange={(e) =>
                            updateDraftCell(row.tempId, {
                              unitId: e.target.value as AssignableUnitId,
                            })
                          }
                          className={`w-full min-h-[38px] px-2.5 rounded-xl border text-xs ${cellErr('unitId')}`}
                        >
                          <option value="">Select unit...</option>
                          {units.map((u) => (
                            <option key={u.id} value={u.id}>
                              {u.name}
                            </option>
                          ))}
                        </select>
                        {!row.unitId && row.rawUnitLabel && (
                          <p className="text-[11px] text-[#DC2626] mt-1">
                            Unmatched: &ldquo;{row.rawUnitLabel}&rdquo;
                          </p>
                        )}
                      </td>

                      <td className="p-3 align-top w-[160px]">
                        <input
                          type="text"
                          aria-label={`Row ${idx + 1} duty`}
                          placeholder="Duty / role"
                          value={row.dutyRole}
                          onChange={(e) =>
                            updateDraftCell(row.tempId, { dutyRole: e.target.value })
                          }
                          className={`w-full min-h-[38px] px-2.5 rounded-xl border text-xs ${cellErr('dutyRole')}`}
                        />
                      </td>

                      <td className="p-3 align-top w-[180px]">
                        <select
                          aria-label={`Row ${idx + 1} member`}
                          value={row.assignedUserId}
                          onChange={(e) => {
                            const found = activeMembers.find((m) => m.uid === e.target.value);
                            updateDraftCell(row.tempId, {
                              assignedUserId: found?.uid ?? '',
                              assignedUserName: found?.displayName ?? row.rawMemberName,
                              matchConfidence: found ? 'exact' : 'unmatched',
                            });
                          }}
                          className={`w-full min-h-[38px] px-2.5 rounded-xl border text-xs ${cellErr('assignedUserId')}`}
                        >
                          <option value="">Match member...</option>
                          {activeMembers.map((m) => (
                            <option key={m.uid} value={m.uid}>
                              {m.displayName} ({getUnitName(m.unitId, units)})
                            </option>
                          ))}
                        </select>
                        {!row.assignedUserId && (
                          <p className="text-[11px] text-[#DC2626] mt-1 font-semibold">
                            {row.rawMemberName
                              ? `Unmatched: "${row.rawMemberName}"`
                              : 'Pick a member account'}
                          </p>
                        )}
                      </td>

                      <td className="p-3 align-top space-y-1.5 min-w-[200px]">
                        <input
                          type="text"
                          aria-label={`Row ${idx + 1} packing items`}
                          placeholder="Items (comma-separated)"
                          value={row.packingItems.join(', ')}
                          onChange={(e) =>
                            updateDraftCell(row.tempId, {
                              packingItems: parsePackingItemsInput(e.target.value),
                            })
                          }
                          className="w-full min-h-[38px] px-2.5 rounded-xl border border-[#0A0A0A]/12 bg-white text-xs"
                        />
                        <div className="grid grid-cols-2 gap-1.5">
                          <input
                            type="text"
                            aria-label={`Row ${idx + 1} packing time`}
                            placeholder="13:30"
                            value={row.packingTime}
                            onChange={(e) =>
                              updateDraftCell(row.tempId, { packingTime: e.target.value })
                            }
                            className={`w-full min-h-[36px] px-2 rounded-xl border text-xs font-mono ${cellErr('packingTime')}`}
                          />
                          <input
                            type="text"
                            aria-label={`Row ${idx + 1} packing venue`}
                            placeholder="Pickup venue"
                            value={row.packingVenue}
                            onChange={(e) =>
                              updateDraftCell(row.tempId, { packingVenue: e.target.value })
                            }
                            className={`w-full min-h-[36px] px-2 rounded-xl border text-xs ${cellErr('packingVenue')}`}
                          />
                        </div>
                      </td>

                      <td className="p-3 align-top space-y-1.5 w-[170px]">
                        <input
                          type="text"
                          aria-label={`Row ${idx + 1} setup time`}
                          placeholder="15:00"
                          value={row.setupTime}
                          onChange={(e) =>
                            updateDraftCell(row.tempId, { setupTime: e.target.value })
                          }
                          className={`w-full min-h-[38px] px-2.5 rounded-xl border text-xs font-mono ${cellErr('setupTime')}`}
                        />
                        <input
                          type="text"
                          aria-label={`Row ${idx + 1} setup location`}
                          placeholder="Setup location"
                          value={row.setupLocation}
                          onChange={(e) =>
                            updateDraftCell(row.tempId, { setupLocation: e.target.value })
                          }
                          className={`w-full min-h-[38px] px-2.5 rounded-xl border text-xs ${cellErr('setupLocation')}`}
                        />
                      </td>

                      <td className="p-3 align-top text-right">
                        <button
                          type="button"
                          onClick={() => removeDraftRow(row.tempId)}
                          aria-label={`Remove draft row ${idx + 1}`}
                          className="min-h-[38px] min-w-[38px] rounded-full hover:bg-[#FEF2F2] text-[#5C5C5C] hover:text-[#DC2626] inline-flex items-center justify-center"
                        >
                          <Trash2 className="w-4 h-4" aria-hidden="true" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile Collapsed Review Cards */}
          <div className="lg:hidden divide-y divide-[#0A0A0A]/[0.06] bg-white">
            {draftRows.map((row, idx) => {
              const val = draftValidations[idx];
              const fieldCls = (field: string) =>
                val.missingFields.includes(field)
                  ? 'border-[#DC2626] bg-[#FEF2F2]/60'
                  : 'border-[#0A0A0A]/12 bg-white';
              return (
                <div
                  key={row.tempId}
                  className={`p-4 space-y-3 ${val.isValid ? 'bg-white' : 'bg-[#FFF4CC]/30'}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-[#0A0A0A]">
                      Row #{idx + 1}
                    </span>
                    <div className="flex items-center gap-2">
                      <Chip tone={val.isValid ? 'success' : 'danger'}>
                        {val.isValid ? 'Ready' : 'Needs fix'}
                      </Chip>
                      <button
                        type="button"
                        onClick={() => removeDraftRow(row.tempId)}
                        aria-label={`Remove draft row ${idx + 1}`}
                        className="min-h-[36px] min-w-[36px] rounded-full hover:bg-[#FEF2F2] text-[#5C5C5C] hover:text-[#DC2626] inline-flex items-center justify-center"
                      >
                        <Trash2 className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <input
                      type="date"
                      value={row.date}
                      onChange={(e) => updateDraftCell(row.tempId, { date: e.target.value })}
                      className={`min-h-[42px] px-3 rounded-xl border text-xs font-mono ${fieldCls('date')}`}
                    />
                    <input
                      type="text"
                      placeholder="Service"
                      value={row.serviceName}
                      onChange={(e) => updateDraftCell(row.tempId, { serviceName: e.target.value })}
                      className={`min-h-[42px] px-3 rounded-xl border text-xs ${fieldCls('serviceName')}`}
                    />
                    <select
                      value={row.unitId}
                      disabled={Boolean(lockedUnit)}
                      onChange={(e) =>
                        updateDraftCell(row.tempId, { unitId: e.target.value as AssignableUnitId })
                      }
                      className={`min-h-[42px] px-3 rounded-xl border text-xs ${fieldCls('unitId')}`}
                    >
                      <option value="">Unit...</option>
                      {units.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.name}
                        </option>
                      ))}
                    </select>
                    <select
                      value={row.assignedUserId}
                      onChange={(e) => {
                        const found = activeMembers.find((m) => m.uid === e.target.value);
                        updateDraftCell(row.tempId, {
                          assignedUserId: found?.uid ?? '',
                          assignedUserName: found?.displayName ?? row.rawMemberName,
                          matchConfidence: found ? 'exact' : 'unmatched',
                        });
                      }}
                      className={`min-h-[42px] px-3 rounded-xl border text-xs ${fieldCls('assignedUserId')}`}
                    >
                      <option value="">Match member...</option>
                      {activeMembers.map((m) => (
                        <option key={m.uid} value={m.uid}>
                          {m.displayName}
                        </option>
                      ))}
                    </select>
                  </div>

                  <input
                    type="text"
                    placeholder="Duty / role"
                    value={row.dutyRole}
                    onChange={(e) => updateDraftCell(row.tempId, { dutyRole: e.target.value })}
                    className={`w-full min-h-[42px] px-3 rounded-xl border text-xs ${fieldCls('dutyRole')}`}
                  />

                  <div className="grid grid-cols-2 gap-2.5">
                    <input
                      type="text"
                      placeholder="Pack time (13:30)"
                      value={row.packingTime}
                      onChange={(e) => updateDraftCell(row.tempId, { packingTime: e.target.value })}
                      className={`min-h-[42px] px-3 rounded-xl border text-xs font-mono ${fieldCls('packingTime')}`}
                    />
                    <input
                      type="text"
                      placeholder="Setup time (15:00)"
                      value={row.setupTime}
                      onChange={(e) => updateDraftCell(row.tempId, { setupTime: e.target.value })}
                      className={`min-h-[42px] px-3 rounded-xl border text-xs font-mono ${fieldCls('setupTime')}`}
                    />
                    <input
                      type="text"
                      placeholder="Pickup venue"
                      value={row.packingVenue}
                      onChange={(e) => updateDraftCell(row.tempId, { packingVenue: e.target.value })}
                      className={`min-h-[42px] px-3 rounded-xl border text-xs ${fieldCls('packingVenue')}`}
                    />
                    <input
                      type="text"
                      placeholder="Setup location"
                      value={row.setupLocation}
                      onChange={(e) =>
                        updateDraftCell(row.tempId, { setupLocation: e.target.value })
                      }
                      className={`min-h-[42px] px-3 rounded-xl border text-xs ${fieldCls('setupLocation')}`}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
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
              <Button variant="primary" size="sm" onClick={openAddSheet}>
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
                    return (
                      <tr key={entry.id} className="hover:bg-[#FAFAF7]/70">
                        <td className="py-3.5 px-5 align-top whitespace-nowrap">
                          <p className="font-mono text-xs font-bold text-[#0A0A0A] tabular-nums">
                            {entry.date}
                          </p>
                          <p className="text-xs text-[#5C5C5C] mt-0.5">{entry.serviceName}</p>
                        </td>
                        <td className="py-3.5 px-4 align-top whitespace-nowrap">
                          <UnitBadge
                            unitId={entry.unitId}
                            label={getUnitName(entry.unitId, units)}
                            size="sm"
                          />
                        </td>
                        <td className="py-3.5 px-4 align-top">
                          <p className="font-bold text-[#0A0A0A]">{entry.dutyRole}</p>
                          <p className="text-xs text-[#5C5C5C] mt-0.5">
                            Who&apos;s packing: <strong className="text-[#0A0A0A]">{entry.assignedUserName}</strong>
                          </p>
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
                return (
                  <div key={entry.id} className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="space-y-1 min-w-0">
                        <UnitBadge
                          unitId={entry.unitId}
                          label={getUnitName(entry.unitId, units)}
                          size="sm"
                        />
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
                        Who&apos;s packing: <strong className="text-[#0A0A0A]">{entry.assignedUserName}</strong>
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

      {/* Manual Add / Edit Duty Glass BottomSheet */}
      <BottomSheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title={editingId ? 'Edit roster duty' : 'Add roster duty'}
        subtitle="Saved entries show up right away on the assigned member's dashboard."
        icon={<CalendarClock className="w-5 h-5" aria-hidden="true" />}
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
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label htmlFor="manual-roster-date" className="block text-xs font-bold text-[#0A0A0A] mb-1">
                Service date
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
                Service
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
              <label htmlFor="manual-roster-member" className="block text-xs font-bold text-[#0A0A0A] mb-1">
                Who&apos;s packing / serving
              </label>
              <select
                id="manual-roster-member"
                required
                value={manualForm.assignedUserId}
                onChange={(e) => {
                  const found = activeMembers.find((m) => m.uid === e.target.value);
                  setManualForm((p) => ({
                    ...p,
                    assignedUserId: found?.uid ?? '',
                    assignedUserName: found?.displayName ?? '',
                  }));
                }}
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#0A0A0A]/15 bg-white text-sm text-[#0A0A0A]"
              >
                <option value="">Select member...</option>
                {activeMembers.map((m) => (
                  <option key={m.uid} value={m.uid}>
                    {m.displayName} · {getUnitName(m.unitId, units)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="manual-roster-duty" className="block text-xs font-bold text-[#0A0A0A] mb-1">
              Duty / role
            </label>
            <input
              id="manual-roster-duty"
              type="text"
              required
              placeholder="e.g. FOH Digital Console Lead"
              value={manualForm.dutyRole}
              onChange={(e) => setManualForm((p) => ({ ...p, dutyRole: e.target.value }))}
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#0A0A0A]/15 bg-white text-sm text-[#0A0A0A]"
            />
          </div>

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
