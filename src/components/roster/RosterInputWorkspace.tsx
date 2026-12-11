import React, { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  CalendarPlus,
  ChevronLeft,
  ChevronRight,
  ClipboardPaste,
  Copy,
  FileSpreadsheet,
  FolderOpen,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { Button, Card, Chip } from '../ui';
import { FileDropzone } from '../../views/admin/FileDropzone';
import { SmartMemberPicker } from './SmartMemberPicker';
import { RosterReviewWorkbench } from './RosterReviewWorkbench';
import { useAuth, type SaveRosterInput } from '../../context/AuthContext';
import { CANONICAL_UNIT_SLUGS, getUnitName } from '../../domain/permissions';
import {
  buildCopyLastMonthDrafts,
  buildDraftRosterRows,
  formatRosterDateFriendly,
  formatRosterPersonDisplay,
  getIsoWeekday,
  matchMemberAccount,
  parsePastedRosterText,
  resolveServiceForDate,
  toIsoDate,
  type UnreadableRosterLine,
} from '../../domain/rosterParser';
import { DAY_NAMES } from '../../domain/schedule';
import {
  parseRosterFileWithGemini,
  parseUnreadableRosterLinesWithGemini,
} from '../../lib/adminApi';
import type {
  AssignableUnitId,
  ParsedRosterDraftRow,
  RosterEventType,
  SavedRosterDraft,
  UnitSlug,
} from '../../types/synergy';

const DRAFTS_STORAGE_KEY = 'synergy_roster_drafts_v1';

const PASTE_PLACEHOLDER = `AUDIO EDITING ROSTER – DECEMBER 2026
Tuesday 1st December
Brother King Praise
Sunday, 6th December
Brother Olamilekan
Tuesday, 8th December
Brother Justin
Sunday, 13th December
Sister Shemilore`;

const SAMPLE_AUDIO_EDITING = PASTE_PLACEHOLDER;

const SAMPLE_TIME_STAMP = `*TIME STAMP ROSTER - DECEMBER 2026*
*Sundays*
6th December
Bro Justin & Sis Ada
13 Dec
Brother King Praise, Sister Shemilore
Dec 20
Bro Olamilekon
27/12
TBA

Tuesdays
1st December
Brother King Praise
8/12
Bro Justin and Sis Ada`;

const SAMPLE_QC_LISTENING = `QUALITY CONTROL ROSTER - DECEMBER 2026
Online
Sunday 6th December
Sister Ada
Sunday 13th December
Brother Justin

Onsite
Sunday 6th December
Brother King Praise`;

const MONTH_NAMES = [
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

type InputTab = 'paste' | 'manual' | 'upload';

function loadSavedDrafts(uid: string): SavedRosterDraft[] {
  try {
    const raw = window.localStorage.getItem(`${DRAFTS_STORAGE_KEY}:${uid}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as SavedRosterDraft[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function persistSavedDrafts(uid: string, drafts: SavedRosterDraft[]): void {
  try {
    window.localStorage.setItem(`${DRAFTS_STORAGE_KEY}:${uid}`, JSON.stringify(drafts.slice(0, 12)));
  } catch {
    // ignore storage quota errors
  }
}

export interface RosterInputWorkspaceProps {
  lockedUnitId: UnitSlug | null;
  initialTab?: InputTab;
  onClose?: () => void;
  onPublished?: () => void;
}

export function RosterInputWorkspace({
  lockedUnitId,
  initialTab = 'paste',
  onClose,
  onPublished,
}: RosterInputWorkspaceProps) {
  const {
    profile,
    firebaseUser,
    isPreviewMode,
    units,
    services,
    directory,
    memberDetailsByUid,
    dutyRoles,
    dutyTypes,
    rosterEntries,
    memberAvailability,
    saveDutyRole,
    saveRosterEntriesBatch,
    notify,
  } = useAuth();

  const uidKey = profile?.uid || 'anon';
  const [activeTab, setActiveTab] = useState<InputTab>(initialTab);
  const [savedDrafts, setSavedDrafts] = useState<SavedRosterDraft[]>(() =>
    loadSavedDrafts(uidKey),
  );
  const [activeDraftId, setActiveDraftId] = useState<string | null>(null);

  // Paste tab state
  const [pasteText, setPasteText] = useState('');
  const [pasteUnitId, setPasteUnitId] = useState<AssignableUnitId>(lockedUnitId ?? '');
  const [convertingPaste, setConvertingPaste] = useState(false);

  // Manual tab state
  const today = useMemo(() => new Date(), []);
  const [calYear, setCalYear] = useState<number>(today.getFullYear());
  const [calMonth, setCalMonth] = useState<number>(today.getMonth() + 1);
  const [manualUnitId, setManualUnitId] = useState<UnitSlug>(lockedUnitId ?? 'console');
  const [manualDate, setManualDate] = useState<string>(() =>
    toIsoDate(today.getFullYear(), today.getMonth() + 1, today.getDate()),
  );
  const [manualEventType, setManualEventType] = useState<RosterEventType>('service');
  const [manualServiceName, setManualServiceName] = useState<string>(
    () => resolveServiceForDate(toIsoDate(today.getFullYear(), today.getMonth() + 1, today.getDate()), services).serviceName,
  );
  const [manualDutyRole, setManualDutyRole] = useState<string>('');
  const [manualMemberUid, setManualMemberUid] = useState<string>('');
  const [manualMemberName, setManualMemberName] = useState<string>('');
  const [manualNotes, setManualNotes] = useState<string>('');
  const [repeatWeekly, setRepeatWeekly] = useState<boolean>(false);

  // Upload tab state
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadSuccess, setUploadSuccess] = useState<string | null>(null);

  // Unified review state (shared by Paste, Manual, and Upload!)
  const [reviewOpen, setReviewOpen] = useState(false);
  const [reviewTitle, setReviewTitle] = useState('');
  const [reviewSourceMode, setReviewSourceMode] = useState<'paste' | 'manual' | 'upload'>('paste');
  const [reviewRawText, setReviewRawText] = useState('');
  const [reviewMonth, setReviewMonth] = useState<number | null>(null);
  const [reviewYear, setReviewYear] = useState<number | null>(null);
  const [reviewUnitId, setReviewUnitId] = useState<AssignableUnitId>(lockedUnitId ?? '');
  const [reviewDutyRoleName, setReviewDutyRoleName] = useState('');
  const [reviewNeedsUnitSelection, setReviewNeedsUnitSelection] = useState(false);
  const [reviewRows, setReviewRows] = useState<ParsedRosterDraftRow[]>([]);
  const [reviewUnreadableLines, setReviewUnreadableLines] = useState<UnreadableRosterLine[]>([]);
  const [reviewAiNote, setReviewAiNote] = useState<string | null>(null);
  const [retryingAi, setRetryingAi] = useState(false);
  const [publishing, setPublishing] = useState(false);

  useEffect(() => {
    setSavedDrafts(loadSavedDrafts(uidKey));
  }, [uidKey]);

  const activeMembers = useMemo(
    () => directory.filter((m) => m.isActive !== false),
    [directory],
  );

  const unitDutyRoles = useMemo(
    () => dutyRoles.filter((r) => r.unitId === (lockedUnitId ?? manualUnitId)),
    [dutyRoles, lockedUnitId, manualUnitId],
  );

  // Sync manual service name automatically when date changes
  const handleSelectManualDate = (iso: string) => {
    setManualDate(iso);
    const svc = resolveServiceForDate(iso, services);
    setManualServiceName(svc.serviceName);
    setManualEventType(svc.eventType);
  };

  // Manual calendar cells
  const manualCalendarCells = useMemo(() => {
    const firstWd = new Date(Date.UTC(calYear, calMonth - 1, 1)).getUTCDay();
    const days = new Date(Date.UTC(calYear, calMonth, 0)).getUTCDate();
    const draftCountByDate = new Map<string, number>();
    for (const r of reviewRows) {
      draftCountByDate.set(r.date, (draftCountByDate.get(r.date) ?? 0) + 1);
    }
    const publishedCountByDate = new Map<string, number>();
    for (const e of rosterEntries) {
      if (e.unitId === (lockedUnitId ?? manualUnitId)) {
        publishedCountByDate.set(e.date, (publishedCountByDate.get(e.date) ?? 0) + 1);
      }
    }

    const cells: Array<
      | { empty: true; key: string }
      | {
          empty: false;
          key: string;
          day: number;
          iso: string;
          draftCount: number;
          publishedCount: number;
        }
    > = [];
    for (let i = 0; i < firstWd; i += 1) {
      cells.push({ empty: true, key: `mpad-${i}` });
    }
    for (let d = 1; d <= days; d += 1) {
      const iso = toIsoDate(calYear, calMonth, d);
      cells.push({
        empty: false,
        key: iso,
        day: d,
        iso,
        draftCount: draftCountByDate.get(iso) ?? 0,
        publishedCount: publishedCountByDate.get(iso) ?? 0,
      });
    }
    return cells;
  }, [calYear, calMonth, reviewRows, rosterEntries, lockedUnitId, manualUnitId]);

  const shiftManualMonth = (delta: number) => {
    const dt = new Date(Date.UTC(calYear, calMonth - 1 + delta, 1));
    setCalYear(dt.getUTCFullYear());
    setCalMonth(dt.getUTCMonth() + 1);
  };

  // -------------------------------------------------------------------------
  // 1. PASTE TAB: Rule-based parser first, AI fallback ONLY for unreadable lines
  // -------------------------------------------------------------------------
  const handleConvertPaste = async () => {
    const trimmed = pasteText.trim();
    if (!trimmed) {
      notify('error', 'Paste a roster into the box first.');
      return;
    }

    setConvertingPaste(true);
    setReviewAiNote(null);
    try {
      const deterministic = parsePastedRosterText({
        text: trimmed,
        directory: activeMembers,
        memberDetailsByUid,
        services,
        units,
        dutyRoles,
        dutyTypes,
        selectedUnitId: lockedUnitId || pasteUnitId,
        lockedUnitId,
      });

      let mergedRows = [...deterministic.rows];
      let remainingUnreadable = [...deterministic.unreadableLines];
      let aiNote: string | null = null;

      // Only invoke AI fallback if deterministic parser left unreadable lines
      if (remainingUnreadable.length > 0) {
        const aiResult = await parseUnreadableRosterLinesWithGemini({
          unreadableLines: remainingUnreadable,
          titleLine: deterministic.titleLine,
          month: deterministic.month,
          year: deterministic.year,
          unitHint: deterministic.detectedUnitId || pasteUnitId,
          dutyRoleHint: deterministic.detectedDutyRoleName,
          memberNames: activeMembers.map((m) => m.displayName),
          serviceNames: services.map((s) => s.name),
          firebaseUser,
          isPreviewMode,
        });

        if (aiResult.rows.length > 0) {
          const extraDrafts = buildDraftRosterRows(
            aiResult.rows,
            activeMembers,
            lockedUnitId || deterministic.detectedUnitId || pasteUnitId || null,
            services,
            memberDetailsByUid,
          );
          mergedRows = [...mergedRows, ...extraDrafts];
          remainingUnreadable = [];
          aiNote = `Recovered ${extraDrafts.length} extra ${extraDrafts.length === 1 ? 'line' : 'lines'} with AI fallback.`;
        } else if (aiResult.warnings.length > 0) {
          aiNote = aiResult.warnings[0];
        }
      }

      if (mergedRows.length === 0 && remainingUnreadable.length === 0) {
        notify(
          'error',
          'We could not find any dates or names in that text. Check the format or try an example.',
        );
        return;
      }

      const effUnit = lockedUnitId || deterministic.detectedUnitId || pasteUnitId;
      const needsUnit = !effUnit && (deterministic.needsUnitSelection || mergedRows.some((r) => !r.unitId));

      setReviewTitle(
        deterministic.titleLine ||
          (effUnit ? `${getUnitName(effUnit, units)} Roster` : 'Pasted Roster'),
      );
      setReviewSourceMode('paste');
      setReviewRawText(trimmed);
      setReviewMonth(deterministic.month);
      setReviewYear(deterministic.year);
      setReviewUnitId(effUnit);
      setReviewDutyRoleName(deterministic.detectedDutyRoleName);
      setReviewNeedsUnitSelection(needsUnit);
      setReviewRows(mergedRows);
      setReviewUnreadableLines(remainingUnreadable);
      setReviewAiNote(aiNote);
      setActiveDraftId(null);
      setReviewOpen(true);
    } finally {
      setConvertingPaste(false);
    }
  };

  const handleRetryAiFallback = async () => {
    if (reviewUnreadableLines.length === 0) return;
    setRetryingAi(true);
    try {
      const aiResult = await parseUnreadableRosterLinesWithGemini({
        unreadableLines: reviewUnreadableLines,
        titleLine: reviewTitle,
        month: reviewMonth,
        year: reviewYear,
        unitHint: reviewUnitId,
        dutyRoleHint: reviewDutyRoleName,
        memberNames: activeMembers.map((m) => m.displayName),
        serviceNames: services.map((s) => s.name),
        firebaseUser,
        isPreviewMode,
      });
      if (aiResult.rows.length > 0) {
        const extra = buildDraftRosterRows(
          aiResult.rows,
          activeMembers,
          lockedUnitId || reviewUnitId || null,
          services,
          memberDetailsByUid,
        );
        setReviewRows((prev) => [...prev, ...extra]);
        setReviewUnreadableLines([]);
        setReviewAiNote(
          `Recovered ${extra.length} ${extra.length === 1 ? 'assignment' : 'assignments'} from the flagged lines.`,
        );
      } else if (aiResult.warnings.length > 0) {
        setReviewAiNote(aiResult.warnings[0]);
      }
    } finally {
      setRetryingAi(false);
    }
  };

  // -------------------------------------------------------------------------
  // 2. MANUAL TAB: Add entry (with Repeat Weekly) & Copy Last Month -> Review
  // -------------------------------------------------------------------------
  const handleAddManualEntry = (e: React.FormEvent) => {
    e.preventDefault();
    const targetUnit: UnitSlug = lockedUnitId ?? manualUnitId;
    if (!manualDate || manualDutyRole.trim().length < 2) {
      notify('error', 'Choose a date and enter or pick a duty role.');
      return;
    }

    const datesToAdd: string[] = [manualDate];
    if (repeatWeekly) {
      const startWd = getIsoWeekday(manualDate);
      const [y, m, startD] = manualDate.split('-').map(Number);
      const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
      for (let d = startD + 7; d <= daysInMonth; d += 7) {
        const iso = toIsoDate(y, m, d);
        if (getIsoWeekday(iso) === startWd) {
          datesToAdd.push(iso);
        }
      }
    }

    const unitObj = units.find((u) => u.id === targetUnit);
    const memberObj = activeMembers.find((m) => m.uid === manualMemberUid);

    const created: ParsedRosterDraftRow[] = datesToAdd.map((iso, idx) => {
      const svc = resolveServiceForDate(iso, services);
      const wd = getIsoWeekday(iso);
      return {
        tempId: `manual-${Date.now().toString(36)}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
        date: iso,
        serviceName: manualServiceName.trim() || svc.serviceName,
        serviceTime: svc.serviceTime,
        eventType: manualEventType,
        unitId: targetUnit,
        rawUnitLabel: getUnitName(targetUnit, units),
        dutyRole: manualDutyRole.trim(),
        personTitle: '',
        rawMemberName: manualMemberName || '',
        assignedUserId: manualMemberUid,
        assignedUserName: manualMemberUid ? manualMemberName : 'Unassigned',
        assignedUserPhotoURL: memberObj?.photoURL ?? '',
        matchConfidence: manualMemberUid ? 'exact' : 'unmatched',
        matchScorePercent: manualMemberUid ? 100 : 0,
        isOpenSlot: !manualMemberUid,
        groupLabel: wd !== null ? `${DAY_NAMES[wd]}s` : '',
        expectedWeekday: null,
        packingItems: [],
        packingTime: '13:30',
        packingVenue: unitObj?.packingVenueDefault || 'Main Auditorium Tech Store',
        setupLocation: 'Main Sanctuary',
        setupTime: svc.setupTime || '15:00',
        setupDayLabel: svc.setupDayLabel || '',
        notes: manualNotes.trim(),
        validationWarnings: [],
      };
    });

    const [y, m] = manualDate.split('-').map(Number);
    setReviewRows((prev) => [...prev, ...created]);
    setReviewTitle(`${getUnitName(targetUnit, units)} — ${MONTH_NAMES[m - 1]} ${y}`);
    setReviewSourceMode('manual');
    setReviewRawText('');
    setReviewMonth(m);
    setReviewYear(y);
    setReviewUnitId(targetUnit);
    setReviewDutyRoleName('');
    setReviewNeedsUnitSelection(false);
    setReviewUnreadableLines([]);
    setManualNotes('');
    notify(
      'success',
      `Added ${created.length} ${created.length === 1 ? 'duty' : 'duties'} to your review list.`,
    );
  };

  const handleCopyLastMonth = () => {
    const targetUnit: UnitSlug = lockedUnitId ?? manualUnitId;
    const copied = buildCopyLastMonthDrafts({
      entries: rosterEntries,
      directory: activeMembers,
      targetYear: calYear,
      targetMonth: calMonth,
      unitScope: targetUnit,
      services,
    });
    if (copied.length === 0) {
      notify(
        'error',
        `No earlier published roster entries found for ${getUnitName(targetUnit, units)} to copy.`,
      );
      return;
    }
    setReviewRows(copied);
    setReviewTitle(`${getUnitName(targetUnit, units)} — ${MONTH_NAMES[calMonth - 1]} ${calYear}`);
    setReviewSourceMode('manual');
    setReviewRawText('');
    setReviewMonth(calMonth);
    setReviewYear(calYear);
    setReviewUnitId(targetUnit);
    setReviewDutyRoleName('');
    setReviewNeedsUnitSelection(false);
    setReviewUnreadableLines([]);
    setReviewOpen(true);
    notify('success', `Copied ${copied.length} duties into ${MONTH_NAMES[calMonth - 1]} ${calYear} for review.`);
  };

  // -------------------------------------------------------------------------
  // 3. UPLOAD TAB: Existing Excel & PDF parser routed into the SAME review screen
  // -------------------------------------------------------------------------
  const handleFileUpload = async (file: File) => {
    setUploading(true);
    setUploadProgress(15);
    setUploadError(null);
    setUploadSuccess(null);

    try {
      const result = await parseRosterFileWithGemini({
        file,
        firebaseUser,
        isPreviewMode,
        lockedUnitId: lockedUnitId ?? undefined,
        memberNames: activeMembers.map((m) => m.displayName),
        serviceNames: services.map((s) => s.name),
        onProgress: setUploadProgress,
      });

      const drafts = buildDraftRosterRows(
        result.rows,
        activeMembers,
        lockedUnitId,
        services,
        memberDetailsByUid,
      );
      if (drafts.length === 0) {
        setUploadError('No valid roster rows were found in that file.');
        return;
      }

      const firstValid = drafts.find((r) => /^\d{4}-\d{2}-\d{2}$/.test(r.date));
      const m = firstValid ? Number(firstValid.date.slice(5, 7)) : null;
      const y = firstValid ? Number(firstValid.date.slice(0, 4)) : null;
      const detectedUnit =
        lockedUnitId ||
        (drafts.every((r) => r.unitId && r.unitId === drafts[0].unitId) ? drafts[0].unitId : '');

      setUploadSuccess(`Extracted ${drafts.length} duties from ${file.name}.`);
      setReviewTitle(file.name.replace(/\.[^.]+$/, ''));
      setReviewSourceMode('upload');
      setReviewRawText('');
      setReviewMonth(m);
      setReviewYear(y);
      setReviewUnitId(detectedUnit);
      setReviewDutyRoleName('');
      setReviewNeedsUnitSelection(drafts.some((r) => !r.unitId));
      setReviewRows(drafts);
      setReviewUnreadableLines([]);
      setReviewAiNote(result.warnings.length > 0 ? result.warnings.join(' · ') : null);
      setReviewOpen(true);
    } catch (err) {
      setUploadError(
        err instanceof Error
          ? err.message
          : 'We could not read that roster file. Check the format and try again.',
      );
    } finally {
      setUploading(false);
    }
  };

  // -------------------------------------------------------------------------
  // Review Actions: Unit Picker, Save Draft, Resume Draft, Publish
  // -------------------------------------------------------------------------
  const handleSelectRosterUnit = (chosenUnit: UnitSlug) => {
    const unitObj = units.find((u) => u.id === chosenUnit);
    setReviewUnitId(chosenUnit);
    setReviewNeedsUnitSelection(false);
    // Apply chosen unit to all rows and re-run fuzzy match with preferred unit!
    setReviewRows((prev) =>
      prev.map((row) => {
        const reMatched =
          row.isOpenSlot || row.assignedUserId
            ? null
            : matchMemberAccount(
                row.rawMemberName || row.assignedUserName,
                activeMembers,
                chosenUnit,
                memberDetailsByUid,
              );
        return {
          ...row,
          unitId: chosenUnit,
          rawUnitLabel: getUnitName(chosenUnit, units),
          packingVenue: row.packingVenue || unitObj?.packingVenueDefault || 'Main Auditorium Tech Store',
          ...(reMatched && reMatched.uid
            ? {
                assignedUserId: reMatched.uid,
                assignedUserName: reMatched.displayName,
                assignedUserPhotoURL: reMatched.photoURL,
                matchConfidence: reMatched.confidence,
                matchScorePercent: reMatched.scorePercent,
              }
            : {}),
        };
      }),
    );
  };

  const handleSaveDraft = () => {
    const id = activeDraftId || `draft-${Date.now().toString(36)}`;
    const draft: SavedRosterDraft = {
      id,
      title: reviewTitle || 'Untitled Roster Draft',
      sourceMode: reviewSourceMode,
      rawText: reviewRawText,
      unitId: reviewUnitId,
      detectedDutyRoleName: reviewDutyRoleName,
      month: reviewMonth,
      year: reviewYear,
      rows: reviewRows,
      unreadableLines: reviewUnreadableLines,
      savedAtIso: new Date().toISOString(),
    };
    const next = [draft, ...savedDrafts.filter((d) => d.id !== id)];
    setSavedDrafts(next);
    setActiveDraftId(id);
    persistSavedDrafts(uidKey, next);
    notify('success', 'Draft saved. You can come back and publish it anytime.');
  };

  const handleResumeDraft = (draft: SavedRosterDraft) => {
    setActiveDraftId(draft.id);
    setReviewTitle(draft.title);
    setReviewSourceMode(draft.sourceMode);
    setReviewRawText(draft.rawText);
    setReviewUnitId(draft.unitId);
    setReviewDutyRoleName(draft.detectedDutyRoleName);
    setReviewNeedsUnitSelection(!draft.unitId && draft.rows.some((r) => !r.unitId));
    setReviewMonth(draft.month);
    setReviewYear(draft.year);
    setReviewRows(draft.rows);
    setReviewUnreadableLines(draft.unreadableLines);
    setReviewAiNote(null);
    setReviewOpen(true);
  };

  const handleDeleteDraft = (id: string) => {
    const next = savedDrafts.filter((d) => d.id !== id);
    setSavedDrafts(next);
    persistSavedDrafts(uidKey, next);
    if (activeDraftId === id) setActiveDraftId(null);
  };

  const handlePublishRoster = async () => {
    if (reviewRows.length === 0) return;

    setPublishing(true);
    try {
      // Auto-create/reuse custom duty role (e.g. "Time Stamp") under chosen unit
      let createdOrMatchedRoleId = '';
      const targetUnit = (lockedUnitId || reviewUnitId || reviewRows[0]?.unitId) as UnitSlug;
      if (reviewDutyRoleName && targetUnit) {
        const existingRole = dutyRoles.find(
          (dr) =>
            dr.unitId === targetUnit &&
            dr.name.trim().toLowerCase() === reviewDutyRoleName.trim().toLowerCase(),
        );
        if (existingRole) {
          createdOrMatchedRoleId = existingRole.id;
        } else {
          await saveDutyRole({
            unitId: targetUnit,
            name: reviewDutyRoleName.trim(),
            description: `Duty role created automatically from "${reviewTitle || reviewDutyRoleName}".`,
            linkedSopId: '',
            linkedSopSection: '',
            requiredSkills: [],
            peopleNeeded: 1,
          });
        }
      }

      const payload: SaveRosterInput[] = reviewRows.map((row) => {
        const rowUnit = (lockedUnitId || row.unitId || targetUnit) as UnitSlug;
        const matchedCatalogRole =
          dutyRoles.find(
            (dr) =>
              dr.unitId === rowUnit &&
              dr.name.trim().toLowerCase() === row.dutyRole.trim().toLowerCase(),
          )?.id || createdOrMatchedRoleId;

        return {
          date: row.date,
          serviceName: row.serviceName,
          eventType: row.eventType ?? 'service',
          unitId: rowUnit,
          dutyRoleId: matchedCatalogRole,
          dutyRole: row.dutyRole.trim() || getUnitName(rowUnit, units),
          dutyTypeId: row.dutyTypeId || undefined,
          dutyMode: row.dutyMode || undefined,
          assignedUserId: row.assignedUserId || '',
          assignedUserName: row.isOpenSlot
            ? 'Unassigned'
            : formatRosterPersonDisplay(row),
          backupUserId: '',
          backupUserName: '',
          confirmationStatus: 'pending',
          packingItems: row.packingItems,
          packingTime: row.packingTime || '13:30',
          packingVenue:
            row.packingVenue ||
            units.find((u) => u.id === rowUnit)?.packingVenueDefault ||
            'Main Auditorium Tech Store',
          setupLocation: row.setupLocation || 'Main Sanctuary',
          setupTime: row.setupTime || '15:00',
          notes: row.notes || '',
        };
      });

      const auditLabel = `Published "${reviewTitle || 'Roster'}" (${payload.length} ${payload.length === 1 ? 'assignment' : 'assignments'}) via ${reviewSourceMode}.`;
      const ok = await saveRosterEntriesBatch(payload, auditLabel);
      if (ok) {
        if (activeDraftId) {
          handleDeleteDraft(activeDraftId);
        }
        setReviewRows([]);
        setReviewOpen(false);
        setPasteText('');
        onPublished?.();
      }
    } finally {
      setPublishing(false);
    }
  };

  return (
    <div className="space-y-5" data-testid="roster-input-workspace">
      {/* If Review Screen is active, render the full Visual Preview & Review Workbench */}
      {reviewOpen ? (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setReviewOpen(false)}
              className="text-xs font-extrabold text-[#5C5C5C] hover:text-[#0A0A0A] inline-flex items-center gap-1"
              data-testid="review-back-to-input-btn"
            >
              <ChevronLeft className="w-4 h-4" aria-hidden="true" />
              Back to roster input
            </button>
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                aria-label="Close Add Roster workspace"
                className="w-8 h-8 rounded-full hover:bg-black/5 flex items-center justify-center text-[#5C5C5C]"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            )}
          </div>

          <RosterReviewWorkbench
            title={reviewTitle}
            rawText={reviewRawText}
            sourceMode={reviewSourceMode}
            month={reviewMonth}
            year={reviewYear}
            detectedUnitId={lockedUnitId || reviewUnitId}
            detectedDutyRoleName={reviewDutyRoleName}
            needsUnitSelection={reviewNeedsUnitSelection}
            lockedUnitId={lockedUnitId}
            rows={reviewRows}
            unreadableLines={reviewUnreadableLines}
            aiFallbackNote={reviewAiNote}
            retryingAi={retryingAi}
            saving={publishing}
            onRowsChange={setReviewRows}
            onSelectRosterUnit={handleSelectRosterUnit}
            onRetryAiFallback={
              reviewUnreadableLines.length > 0 ? () => void handleRetryAiFallback() : undefined
            }
            onSaveDraft={handleSaveDraft}
            onDiscard={() => {
              setReviewRows([]);
              setReviewUnreadableLines([]);
              setReviewOpen(false);
            }}
            onPublish={() => void handlePublishRoster()}
          />
        </div>
      ) : (
        <Card padding="none" className="overflow-hidden border border-black/10">
          {/* Header & Input Mode Tabs */}
          <div className="p-5 bg-[#0A0A0A] text-white flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h4 className="text-base font-extrabold text-white">Add roster</h4>
              <p className="text-xs text-white/70 mt-0.5">
                Paste straight from WhatsApp or Notes, build on the calendar, or upload an Excel/PDF sheet.
              </p>
            </div>
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                aria-label="Close Add Roster"
                className="self-end sm:self-center w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="px-5 pt-4 pb-3 bg-[#FAFAF7] border-b border-black/8 flex flex-wrap items-center gap-2">
            {(
              [
                { id: 'paste' as const, label: 'Paste roster', icon: ClipboardPaste },
                { id: 'manual' as const, label: 'Fill in manually', icon: CalendarPlus },
                { id: 'upload' as const, label: 'Upload Excel / PDF', icon: FileSpreadsheet },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  data-testid={`roster-input-tab-${tab.id}`}
                  className={`min-h-[40px] px-4 rounded-full text-xs font-extrabold inline-flex items-center gap-1.5 transition-colors ${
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

          {/* Saved Drafts Strip (if any) */}
          {savedDrafts.length > 0 && (
            <div className="px-5 py-3 bg-[#FFF4CC]/35 border-b border-[#FFC20E]/40 space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-extrabold text-[#0A0A0A]">
                <FolderOpen className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Saved drafts ({savedDrafts.length})</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {savedDrafts.map((d) => (
                  <div
                    key={d.id}
                    className="inline-flex items-center gap-2 rounded-xl bg-white border border-black/10 px-3 py-1.5 text-xs"
                  >
                    <button
                      type="button"
                      onClick={() => handleResumeDraft(d)}
                      className="font-bold text-[#0A0A0A] hover:underline"
                      data-testid={`resume-draft-${d.id}`}
                    >
                      {d.title} ({d.rows.length})
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete draft ${d.title}`}
                      onClick={() => handleDeleteDraft(d.id)}
                      className="text-[#737373] hover:text-[#DC2626]"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TAB 1: PASTE ROSTER (PRIMARY) */}
          {activeTab === 'paste' && (
            <div className="p-5 bg-white space-y-4" data-testid="roster-paste-panel">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                <div className="space-y-1">
                  <label
                    htmlFor="roster-paste-textarea"
                    className="block text-xs font-extrabold text-[#0A0A0A]"
                  >
                    Paste your roster text
                  </label>
                  <p className="text-xs text-[#5C5C5C]">
                    Works with WhatsApp formatting, headings like &ldquo;*Sundays*&rdquo;, multiple names per date, and shorthand titles (Bro, Sis, Pst).
                  </p>
                </div>

                <div className="w-full sm:w-56">
                  <label
                    htmlFor="roster-paste-unit"
                    className="block text-[11px] font-bold text-[#5C5C5C] mb-1"
                  >
                    Ministry unit (auto-detected)
                  </label>
                  <select
                    id="roster-paste-unit"
                    value={lockedUnitId ?? pasteUnitId}
                    disabled={Boolean(lockedUnitId)}
                    onChange={(e) => setPasteUnitId(e.target.value as AssignableUnitId)}
                    className="w-full min-h-[40px] px-3 rounded-xl border border-black/15 text-xs font-semibold text-[#0A0A0A] bg-white disabled:bg-[#FAFAF7]"
                    data-testid="roster-paste-unit-select"
                  >
                    <option value="">Auto-detect from heading</option>
                    {CANONICAL_UNIT_SLUGS.map((slug) => (
                      <option key={slug} value={slug}>
                        {getUnitName(slug, units)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <textarea
                id="roster-paste-textarea"
                rows={10}
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
                placeholder={PASTE_PLACEHOLDER}
                data-testid="roster-paste-textarea"
                className="w-full rounded-2xl border border-black/15 bg-[#FAFAF7] focus:bg-white focus:border-[#0A0A0A] focus:outline-none p-4 text-sm font-mono leading-relaxed text-[#0A0A0A] placeholder:text-[#A3A3A3]"
              />

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-bold text-[#737373]">Try an example:</span>
                  <button
                    type="button"
                    onClick={() => setPasteText(SAMPLE_AUDIO_EDITING)}
                    data-testid="load-sample-audio-btn"
                    className="px-3 py-1.5 rounded-full bg-[#FAFAF7] border border-black/10 hover:border-[#0A0A0A] text-[11px] font-bold text-[#0A0A0A] transition-colors"
                  >
                    Audio Editing Dec 2026
                  </button>
                  <button
                    type="button"
                    onClick={() => setPasteText(SAMPLE_TIME_STAMP)}
                    data-testid="load-sample-timestamp-btn"
                    className="px-3 py-1.5 rounded-full bg-[#FAFAF7] border border-black/10 hover:border-[#0A0A0A] text-[11px] font-bold text-[#0A0A0A] transition-colors"
                  >
                    Time Stamp Dec 2026
                  </button>
                  <button
                    type="button"
                    onClick={() => setPasteText(SAMPLE_QC_LISTENING)}
                    data-testid="load-sample-qc-btn"
                    className="px-3 py-1.5 rounded-full bg-[#FAFAF7] border border-black/10 hover:border-[#0A0A0A] text-[11px] font-bold text-[#0A0A0A] transition-colors"
                  >
                    QC Listening Dec 2026
                  </button>
                </div>

                <Button
                  type="button"
                  variant="primary"
                  size="md"
                  loading={convertingPaste}
                  loadingLabel="Converting..."
                  disabled={!pasteText.trim()}
                  onClick={() => void handleConvertPaste()}
                  data-testid="convert-roster-btn"
                >
                  Convert to roster
                </Button>
              </div>
            </div>
          )}

          {/* TAB 2: FILL IN MANUALLY (CALENDAR + FORM + COPY LAST MONTH) */}
          {activeTab === 'manual' && (
            <div className="p-5 bg-white space-y-5" data-testid="roster-manual-panel">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-black/8">
                <div>
                  <h5 className="text-sm font-extrabold text-[#0A0A0A]">
                    Build roster on the calendar
                  </h5>
                  <p className="text-xs text-[#5C5C5C]">
                    Tap any date, assign members with live skills &amp; availability, or copy last month&apos;s pattern in one tap.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    variant="outlined"
                    size="sm"
                    onClick={handleCopyLastMonth}
                    leftIcon={<Copy className="w-3.5 h-3.5" aria-hidden="true" />}
                    data-testid="manual-copy-last-month-btn"
                  >
                    Copy last month
                  </Button>
                  {reviewRows.length > 0 && (
                    <Button
                      type="button"
                      variant="primary"
                      size="sm"
                      onClick={() => setReviewOpen(true)}
                      leftIcon={<Calendar className="w-3.5 h-3.5" aria-hidden="true" />}
                      data-testid="manual-open-review-btn"
                    >
                      Preview &amp; publish ({reviewRows.length})
                    </Button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-[1.05fr_1fr] gap-5 items-start">
                {/* Interactive Month Calendar */}
                <div className="rounded-2xl border border-black/10 bg-[#FAFAF7] p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <button
                      type="button"
                      aria-label="Previous month"
                      onClick={() => shiftManualMonth(-1)}
                      className="w-8 h-8 rounded-full bg-white border border-black/10 hover:bg-black/5 flex items-center justify-center"
                    >
                      <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                    </button>
                    <span className="text-sm font-extrabold text-[#0A0A0A]">
                      {MONTH_NAMES[calMonth - 1]} {calYear}
                    </span>
                    <button
                      type="button"
                      aria-label="Next month"
                      onClick={() => shiftManualMonth(1)}
                      className="w-8 h-8 rounded-full bg-white border border-black/10 hover:bg-black/5 flex items-center justify-center"
                    >
                      <ChevronRight className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>

                  <div className="grid grid-cols-7 gap-1 text-center">
                    {WEEKDAY_SHORT.map((w) => (
                      <div
                        key={w}
                        className="py-1 text-[10px] font-extrabold uppercase tracking-wider text-[#737373]"
                      >
                        {w}
                      </div>
                    ))}
                    {manualCalendarCells.map((cell) => {
                      if (cell.empty) {
                        return <div key={cell.key} className="h-12" />;
                      }
                      const selected = manualDate === cell.iso;
                      const wd = getIsoWeekday(cell.iso);
                      const isRegularServiceDay = wd === 0 || wd === 2;
                      return (
                        <button
                          key={cell.key}
                          type="button"
                          onClick={() => handleSelectManualDate(cell.iso)}
                          className={`h-12 rounded-xl border text-xs font-extrabold flex flex-col items-center justify-center gap-0.5 transition-all ${
                            selected
                              ? 'bg-[#0A0A0A] text-[#FFC20E] border-[#0A0A0A]'
                              : isRegularServiceDay
                                ? 'bg-white border-black/15 text-[#0A0A0A] hover:border-[#0A0A0A]'
                                : 'bg-white/60 border-black/6 text-[#5C5C5C] hover:bg-white'
                          }`}
                        >
                          <span className="tabular-nums">{cell.day}</span>
                          {(cell.draftCount > 0 || cell.publishedCount > 0) && (
                            <span className="flex items-center gap-0.5">
                              {cell.draftCount > 0 && (
                                <span className="w-1.5 h-1.5 rounded-full bg-[#FFC20E]" />
                              )}
                              {cell.publishedCount > 0 && (
                                <span className="w-1.5 h-1.5 rounded-full bg-[#10B981]" />
                              )}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex items-center justify-between text-[11px] font-semibold text-[#5C5C5C] pt-1">
                    <span>Selected: {formatRosterDateFriendly(manualDate)}</span>
                    <div className="flex items-center gap-2.5">
                      <span className="inline-flex items-center gap-1">
                        <span className="w-2 h-2 rounded-full bg-[#FFC20E]" /> Draft
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <span className="w-2 h-2 rounded-full bg-[#10B981]" /> Published
                      </span>
                    </div>
                  </div>
                </div>

                {/* Manual Assignment Form */}
                <form onSubmit={handleAddManualEntry} className="space-y-3.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-bold text-[#5C5C5C] mb-1">
                        Ministry unit
                      </label>
                      <select
                        value={lockedUnitId ?? manualUnitId}
                        disabled={Boolean(lockedUnitId)}
                        onChange={(e) => setManualUnitId(e.target.value as UnitSlug)}
                        className="w-full min-h-[40px] px-3 rounded-xl border border-black/15 text-xs font-semibold bg-white disabled:bg-[#FAFAF7]"
                      >
                        {CANONICAL_UNIT_SLUGS.map((slug) => (
                          <option key={slug} value={slug}>
                            {getUnitName(slug, units)}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-[#5C5C5C] mb-1">
                        Event type
                      </label>
                      <select
                        value={manualEventType}
                        onChange={(e) => setManualEventType(e.target.value as RosterEventType)}
                        className="w-full min-h-[40px] px-3 rounded-xl border border-black/15 text-xs font-semibold bg-white"
                      >
                        <option value="service">Service</option>
                        <option value="rehearsal">Rehearsal</option>
                        <option value="setup">Setup</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-bold text-[#5C5C5C] mb-1">
                        Date
                      </label>
                      <input
                        type="date"
                        value={manualDate}
                        onChange={(e) => handleSelectManualDate(e.target.value)}
                        className="w-full min-h-[40px] px-3 rounded-xl border border-black/15 text-xs font-mono bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-[#5C5C5C] mb-1">
                        Service
                      </label>
                      <input
                        type="text"
                        value={manualServiceName}
                        onChange={(e) => setManualServiceName(e.target.value)}
                        placeholder="The Experience"
                        className="w-full min-h-[40px] px-3 rounded-xl border border-black/15 text-xs bg-white"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-[#5C5C5C] mb-1">
                      Duty role
                    </label>
                    <input
                      type="text"
                      value={manualDutyRole}
                      onChange={(e) => setManualDutyRole(e.target.value)}
                      placeholder="e.g. FOH Engineer, Audio Editing, Time Stamp"
                      className="w-full min-h-[40px] px-3 rounded-xl border border-black/15 text-xs bg-white"
                      data-testid="manual-duty-role-input"
                    />
                    {unitDutyRoles.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 mt-2">
                        {unitDutyRoles.slice(0, 6).map((dr) => (
                          <button
                            key={dr.id}
                            type="button"
                            onClick={() => setManualDutyRole(dr.name)}
                            className={`px-2.5 py-1 rounded-full text-[11px] font-bold border transition-colors ${
                              manualDutyRole === dr.name
                                ? 'bg-[#0A0A0A] text-[#FFC20E] border-[#0A0A0A]'
                                : 'bg-[#FAFAF7] text-[#0A0A0A] border-black/10 hover:border-[#0A0A0A]'
                            }`}
                          >
                            {dr.name}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <SmartMemberPicker
                    label="Assign member"
                    unitId={lockedUnitId ?? manualUnitId}
                    dutyRoleName={manualDutyRole}
                    requiredSkills={[]}
                    date={manualDate}
                    serviceName={manualServiceName}
                    eventType={manualEventType}
                    selectedUserId={manualMemberUid}
                    selectedUserName={manualMemberName}
                    onSelect={(uid, name) => {
                      setManualMemberUid(uid);
                      setManualMemberName(name);
                    }}
                    members={activeMembers}
                    memberDetailsByUid={memberDetailsByUid}
                    rosterEntries={rosterEntries}
                    availabilityRecords={memberAvailability}
                    allowOtherUnits
                  />

                  <div>
                    <label className="block text-[11px] font-bold text-[#5C5C5C] mb-1">
                      Notes (optional)
                    </label>
                    <input
                      type="text"
                      value={manualNotes}
                      onChange={(e) => setManualNotes(e.target.value)}
                      placeholder="Setup or handover notes..."
                      className="w-full min-h-[40px] px-3 rounded-xl border border-black/15 text-xs bg-white"
                    />
                  </div>

                  <label className="flex items-center gap-2.5 rounded-xl bg-[#FAFAF7] border border-black/8 px-3.5 py-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={repeatWeekly}
                      onChange={(e) => setRepeatWeekly(e.target.checked)}
                      className="w-4 h-4 accent-[#0A0A0A] rounded"
                      data-testid="manual-repeat-weekly-checkbox"
                    />
                    <span className="text-xs font-bold text-[#0A0A0A]">
                      Repeat weekly for the rest of {MONTH_NAMES[calMonth - 1]}
                    </span>
                  </label>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <Button
                      type="submit"
                      variant="primary"
                      size="md"
                      leftIcon={<Plus className="w-4 h-4" aria-hidden="true" />}
                      data-testid="manual-add-to-draft-btn"
                    >
                      Add to draft
                    </Button>

                    {reviewRows.length > 0 && (
                      <Button
                        type="button"
                        variant="outlined"
                        size="md"
                        onClick={() => setReviewOpen(true)}
                      >
                        Review &amp; publish ({reviewRows.length})
                      </Button>
                    )}
                  </div>
                </form>
              </div>

              {reviewRows.length > 0 && (
                <div className="pt-3 border-t border-black/8 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold text-[#0A0A0A]">
                      Draft queue ({reviewRows.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => setReviewOpen(true)}
                      className="text-xs font-extrabold text-[#0A0A0A] underline"
                    >
                      Open visual preview →
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {reviewRows.slice(-6).map((r) => (
                      <Chip key={r.tempId} tone="yellow">
                        {formatRosterDateFriendly(r.date)} · {formatRosterPersonDisplay(r)} ({r.dutyRole})
                      </Chip>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 3: UPLOAD EXCEL / PDF (ROUTES INTO THE EXACT SAME REVIEW SCREEN) */}
          {activeTab === 'upload' && (
            <div className="p-5 bg-white space-y-4" data-testid="roster-upload-panel">
              <div>
                <h5 className="text-sm font-extrabold text-[#0A0A0A]">
                  Upload Excel (.xlsx, .csv) or PDF roster
                </h5>
                <p className="text-xs text-[#5C5C5C] mt-0.5">
                  Parsed rows open straight into the visual preview screen so you can check matches, warnings, and unassigned dates before publishing.
                </p>
              </div>
              <FileDropzone
                id="roster-file-upload-unified"
                label="Drop your roster spreadsheet or PDF here"
                helperText="Supports .xlsx, .xls, .csv, and .pdf up to 10 MB"
                accept=".xlsx,.xls,.csv,.pdf,application/pdf,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv"
                busy={uploading}
                progress={uploadProgress}
                errorMessage={uploadError}
                successMessage={uploadSuccess}
                onSelectFile={(file) => void handleFileUpload(file)}
              />
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
