import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Check,
  CheckCircle2,
  ClipboardList,
  Plus,
  Send,
  Trash2,
  Wrench,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  REPORT_ISSUE_TYPE_LABELS,
  prefillPostServiceReport,
} from '../../domain/operationsBatchA';
import {
  CANONICAL_UNIT_SLUGS,
  getUnitName,
  isMemberUnitConfirmed,
} from '../../domain/permissions';
import { formatIsoDateFromUtcMs, isRehearsalSchedule } from '../../domain/schedule';
import type {
  PostServiceIssue,
  ReportIssueSeverity,
  ReportIssueType,
  UnitSlug,
} from '../../types/synergy';
import { BottomSheet, Button } from '../ui';

export interface PostServiceReportModalProps {
  open: boolean;
  onClose: () => void;
  defaultUnitId?: UnitSlug;
}

const RATING_LABELS: Record<number, string> = {
  1: 'Rough',
  2: 'Needs work',
  3: 'Good',
  4: 'Strong',
  5: 'Excellent',
};

const SEVERITY_OPTIONS: Array<{
  id: ReportIssueSeverity;
  label: string;
  chipClass: string;
}> = [
  { id: 'low', label: 'Low', chipClass: 'bg-[#F2F2EC] text-[#5C5C5C]' },
  { id: 'medium', label: 'Medium', chipClass: 'bg-[#FEF3C7] text-[#78350F]' },
  { id: 'high', label: 'High', chipClass: 'bg-[#FFEDD5] text-[#9A3412]' },
  { id: 'critical', label: 'Critical', chipClass: 'bg-[#FEE2E2] text-[#991B1B]' },
];

async function compressPhotoToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const maxDim = 640;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas unavailable'));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.68);
        resolve(dataUrl);
      } catch (err) {
        reject(err);
      } finally {
        URL.revokeObjectURL(url);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Could not read photo'));
    };
    img.src = url;
  });
}

export function PostServiceReportModal({
  open,
  onClose,
  defaultUnitId,
}: PostServiceReportModalProps) {
  const {
    profile,
    units,
    services,
    directory,
    rosterEntries,
    attendanceRecords,
    postServiceReports,
    previewNowOverrideMs,
    submitPostServiceReport,
  } = useAuth();

  const canSwitchUnits = profile?.role === 'hod' || profile?.role === 'admin';
  const canDelegateReporter =
    profile?.role === 'unit_head' ||
    profile?.role === 'hod' ||
    profile?.role === 'admin';

  const todayIso = useMemo(
    () => formatIsoDateFromUtcMs(previewNowOverrideMs ?? Date.now()),
    [previewNowOverrideMs],
  );

  const activeServices = useMemo(
    () => services.filter((s) => s.isActive),
    [services],
  );

  const [selectedUnit, setSelectedUnit] = useState<UnitSlug>(
    defaultUnitId || (profile?.unitId as UnitSlug) || 'console',
  );
  const [serviceName, setServiceName] = useState<string>(
    activeServices[0]?.name || 'Sunday Celebration Service',
  );
  const [eventType, setEventType] = useState<'service' | 'rehearsal'>('service');
  const [eventDate, setEventDate] = useState<string>(todayIso);
  const [assignedReporterUid, setAssignedReporterUid] = useState<string>('');
  const [overallRating, setOverallRating] = useState<number>(4);
  const [whatWentWell, setWhatWentWell] = useState<string>('');
  const [issues, setIssues] = useState<PostServiceIssue[]>([]);
  const [equipmentFaults, setEquipmentFaults] = useState<string>('');
  const [attendanceCount, setAttendanceCount] = useState<number>(0);
  const [expectedCount, setExpectedCount] = useState<number>(0);
  const [rosterSummary, setRosterSummary] = useState<string>('');
  const [followUpActions, setFollowUpActions] = useState<string>('');

  // Draft new issue state
  const [showAddIssue, setShowAddIssue] = useState<boolean>(false);
  const [newIssueType, setNewIssueType] = useState<ReportIssueType>('audio');
  const [newIssueSeverity, setNewIssueSeverity] = useState<ReportIssueSeverity>('medium');
  const [newIssueNotes, setNewIssueNotes] = useState<string>('');
  const [newIssueResolved, setNewIssueResolved] = useState<boolean>(false);
  const [newIssuePhoto, setNewIssuePhoto] = useState<string>('');
  const [photoError, setPhotoError] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);

  const effectiveUnit: UnitSlug = canSwitchUnits
    ? selectedUnit
    : ((defaultUnitId || profile?.unitId || 'console') as UnitSlug);

  const unitMembers = useMemo(
    () =>
      directory.filter(
        (m) =>
          m.unitId === effectiveUnit &&
          m.isActive !== false &&
          isMemberUnitConfirmed(m.role, m.unitConfirmed),
      ),
    [directory, effectiveUnit],
  );

  // Compute prefill whenever modal opens or unit/event changes
  const prefill = useMemo(
    () =>
      prefillPostServiceReport({
        unitId: effectiveUnit,
        serviceName,
        eventType,
        eventDate,
        rosterEntries,
        attendanceRecords,
        existingReports: postServiceReports,
        unitMembers,
      }),
    [
      effectiveUnit,
      serviceName,
      eventType,
      eventDate,
      rosterEntries,
      attendanceRecords,
      postServiceReports,
      unitMembers,
    ],
  );

  useEffect(() => {
    if (!open) return;
    if (defaultUnitId) {
      setSelectedUnit(defaultUnitId);
    } else if (profile?.unitId) {
      setSelectedUnit(profile.unitId as UnitSlug);
    }
    setEventDate(todayIso);
    if (activeServices[0]) {
      setServiceName(activeServices[0].name);
      setEventType(isRehearsalSchedule(activeServices[0]) ? 'rehearsal' : 'service');
    }
    setOverallRating(4);
    setWhatWentWell('');
    setEquipmentFaults('');
    setFollowUpActions('');
    setAssignedReporterUid('');
    setShowAddIssue(false);
    setNewIssueNotes('');
    setNewIssuePhoto('');
    setPhotoError('');
  }, [open, defaultUnitId, profile?.unitId, todayIso, activeServices]);

  // Apply prefilled roster, attendance, and carried-over open issues when scope changes
  useEffect(() => {
    if (!open) return;
    setAttendanceCount(prefill.attendanceCount);
    setExpectedCount(prefill.expectedCount);
    setRosterSummary(prefill.rosterSummary);
    setIssues(prefill.carriedOverIssues);
  }, [
    open,
    effectiveUnit,
    serviceName,
    eventType,
    eventDate,
    prefill.attendanceCount,
    prefill.expectedCount,
    prefill.rosterSummary,
    prefill.carriedOverIssues,
  ]);

  const handleSelectService = (nextName: string) => {
    setServiceName(nextName);
    const matched = activeServices.find((s) => s.name === nextName);
    if (matched) {
      setEventType(isRehearsalSchedule(matched) ? 'rehearsal' : 'service');
    }
  };

  const toggleIssueResolved = (issueId: string) => {
    setIssues((prev) =>
      prev.map((item) =>
        item.id === issueId ? { ...item, resolved: !item.resolved } : item,
      ),
    );
  };

  const removeIssue = (issueId: string) => {
    setIssues((prev) => prev.filter((item) => item.id !== issueId));
  };

  const handleIssuePhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setPhotoError('');
    try {
      const compressed = await compressPhotoToDataUrl(file);
      if (compressed.length > 140_000) {
        setPhotoError('Photo is too large. Try a smaller image.');
        return;
      }
      setNewIssuePhoto(compressed);
    } catch {
      setPhotoError('Could not process that photo.');
    }
  };

  const handleAddIssue = () => {
    const cleaned = newIssueNotes.trim();
    if (!cleaned) return;
    const item: PostServiceIssue = {
      id: `iss_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      type: newIssueType,
      severity: newIssueSeverity,
      resolved: newIssueResolved,
      notes: cleaned.slice(0, 400),
      ...(newIssuePhoto ? { photoDataUrl: newIssuePhoto } : {}),
    };
    setIssues((prev) => [...prev, item]);
    setNewIssueNotes('');
    setNewIssueResolved(false);
    setNewIssuePhoto('');
    setShowAddIssue(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const assignedMember = unitMembers.find((m) => m.uid === assignedReporterUid);
      const saved = await submitPostServiceReport({
        unitId: effectiveUnit,
        serviceName: serviceName.trim() || 'Sunday Celebration Service',
        eventType,
        eventDate,
        assignedReporterUserId: assignedMember?.uid,
        assignedReporterName: assignedMember?.displayName,
        overallRating,
        whatWentWell: whatWentWell.trim() || 'Service ran smoothly with unit setup completed on schedule.',
        issues,
        equipmentFaults: equipmentFaults.trim(),
        attendanceCount: Math.max(0, Math.round(attendanceCount)),
        expectedCount: Math.max(0, Math.round(expectedCount)),
        rosterSummary: rosterSummary.trim(),
        followUpActions: followUpActions.trim(),
      });
      if (saved) {
        onClose();
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      size="lg"
      icon={<ClipboardList className="w-5 h-5" aria-hidden="true" />}
      title="Post-Service Report"
      subtitle="Prefilled with your unit's roster, QR check-ins, and any carried-over open issues."
    >
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="space-y-4"
        data-testid="post-service-report-form"
      >
        {/* Unit / Event / Date row */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          {canSwitchUnits ? (
            <label className="block">
              <span className="block text-[11px] font-bold uppercase tracking-wider text-[#5C5C5C] mb-1">
                Unit
              </span>
              <select
                value={effectiveUnit}
                onChange={(e) => setSelectedUnit(e.target.value as UnitSlug)}
                className="w-full min-h-[42px] px-3 rounded-xl bg-white border border-black/15 text-xs font-bold text-[#0A0A0A]"
              >
                {CANONICAL_UNIT_SLUGS.map((slug) => (
                  <option key={slug} value={slug}>
                    {getUnitName(slug, units)}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <div>
              <span className="block text-[11px] font-bold uppercase tracking-wider text-[#5C5C5C] mb-1">
                Unit
              </span>
              <div className="min-h-[42px] px-3 rounded-xl bg-[#FAF9F5] border border-black/10 flex items-center text-xs font-bold text-[#0A0A0A]">
                {getUnitName(effectiveUnit, units)}
              </div>
            </div>
          )}

          <label className="block">
            <span className="block text-[11px] font-bold uppercase tracking-wider text-[#5C5C5C] mb-1">
              Service / Rehearsal
            </span>
            <select
              value={serviceName}
              onChange={(e) => handleSelectService(e.target.value)}
              className="w-full min-h-[42px] px-3 rounded-xl bg-white border border-black/15 text-xs font-bold text-[#0A0A0A]"
            >
              {activeServices.map((s) => (
                <option key={s.id} value={s.name}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="block text-[11px] font-bold uppercase tracking-wider text-[#5C5C5C] mb-1">
              Date
            </span>
            <input
              type="date"
              value={eventDate}
              onChange={(e) => setEventDate(e.target.value)}
              className="w-full min-h-[42px] px-3 rounded-xl bg-white border border-black/15 text-xs font-bold text-[#0A0A0A]"
            />
          </label>
        </div>

        {/* Prefilled Roster & Check-in Context */}
        <div
          className="rounded-xl bg-[#FAF9F5] border border-black/10 p-3 space-y-1.5"
          data-testid="report-prefill-summary"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#0A0A0A]">
              Prefilled from Roster & Check-In
            </span>
            <span className="px-2 py-0.5 rounded-full bg-[#FFF4CC] text-[#0A0A0A] text-[11px] font-bold tabular-nums">
              {attendanceCount} / {expectedCount} checked in
            </span>
          </div>
          <p className="text-xs font-medium text-[#5C5C5C] leading-relaxed">
            {rosterSummary}
          </p>
        </div>

        {/* Overall Rating 1-5 */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold text-[#0A0A0A]">
              Overall service rating
            </span>
            <span className="text-xs font-bold text-[#5C5C5C]">
              {overallRating}/5 · {RATING_LABELS[overallRating]}
            </span>
          </div>
          <div className="grid grid-cols-5 gap-2">
            {[1, 2, 3, 4, 5].map((score) => {
              const selected = overallRating === score;
              return (
                <button
                  key={score}
                  type="button"
                  data-testid={`report-rating-${score}`}
                  onClick={() => setOverallRating(score)}
                  className={`min-h-[46px] rounded-xl border text-center flex flex-col items-center justify-center ${
                    selected
                      ? 'bg-[#0A0A0A] text-[#FFC20E] border-[#0A0A0A] shadow-xs'
                      : 'bg-white border-black/15 text-[#0A0A0A] hover:border-black/40'
                  }`}
                >
                  <span className="text-base font-extrabold tabular-nums leading-none">
                    {score}
                  </span>
                  <span
                    className={`text-[9px] font-bold mt-1 ${
                      selected ? 'text-white/90' : 'text-[#5C5C5C]'
                    }`}
                  >
                    {RATING_LABELS[score]}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* What went well */}
        <label className="block">
          <span className="block text-xs font-extrabold text-[#0A0A0A] mb-1">
            What went well
          </span>
          <textarea
            rows={2}
            value={whatWentWell}
            onChange={(e) => setWhatWentWell(e.target.value)}
            placeholder="e.g. Soundcheck wrapped 20 minutes early, zero feedback during worship, clean handover."
            data-testid="report-what-went-well"
            className="w-full p-3 rounded-xl bg-white border border-black/15 text-xs font-medium text-[#0A0A0A] placeholder:text-[#8A8A8A] focus:outline-none focus:border-[#0A0A0A]"
          />
        </label>

        {/* Issues (with Carried-Over Open Issues & Add New Issue) */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div>
              <span className="text-xs font-extrabold text-[#0A0A0A]">
                Issues ({issues.length})
              </span>
              {prefill.carriedOverIssues.length > 0 && (
                <p className="text-[11px] font-medium text-[#92400E]">
                  {prefill.carriedOverIssues.length} open{' '}
                  {prefill.carriedOverIssues.length === 1 ? 'issue' : 'issues'} carried over from previous service
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => setShowAddIssue((v) => !v)}
              data-testid="report-add-issue-toggle"
              className="min-h-[34px] px-3 rounded-full bg-[#FAF9F5] border border-black/15 hover:border-black/35 text-xs font-bold text-[#0A0A0A] inline-flex items-center gap-1 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              Log issue
            </button>
          </div>

          {issues.length > 0 && (
            <div className="space-y-2" data-testid="report-issues-list">
              {issues.map((issue) => {
                const sevMeta =
                  SEVERITY_OPTIONS.find((s) => s.id === issue.severity) ??
                  SEVERITY_OPTIONS[1];
                return (
                  <div
                    key={issue.id}
                    className={`rounded-xl border p-3 space-y-2 ${
                      issue.resolved
                        ? 'bg-[#ECFDF5]/70 border-[#A7F3D0]'
                        : 'bg-white border-black/12'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="px-2 py-0.5 rounded-md bg-[#0A0A0A] text-[#FFC20E] text-[10px] font-bold">
                          {REPORT_ISSUE_TYPE_LABELS[issue.type]}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${sevMeta.chipClass}`}
                        >
                          {sevMeta.label}
                        </span>
                        {issue.carriedOverFromDate && (
                          <span className="px-2 py-0.5 rounded-full bg-[#FEF3C7] text-[#92400E] text-[10px] font-bold inline-flex items-center gap-1">
                            <AlertTriangle className="w-2.5 h-2.5" aria-hidden="true" />
                            Carried over ({issue.carriedOverFromDate})
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => toggleIssueResolved(issue.id)}
                          data-testid={`toggle-issue-resolved-${issue.id}`}
                          className={`px-2.5 py-1 rounded-full text-[10px] font-bold inline-flex items-center gap-1 transition-colors ${
                            issue.resolved
                              ? 'bg-[#16A34A] text-white'
                              : 'bg-[#FAF9F5] border border-black/15 text-[#0A0A0A] hover:bg-[#DCFCE7]'
                          }`}
                        >
                          {issue.resolved ? (
                            <>
                              <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                              Resolved
                            </>
                          ) : (
                            'Mark resolved'
                          )}
                        </button>
                        {!issue.carriedOverFromDate && (
                          <button
                            type="button"
                            onClick={() => removeIssue(issue.id)}
                            aria-label="Remove issue"
                            className="p-1 rounded-lg text-[#5C5C5C] hover:text-[#DC2626]"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </div>

                    <p className="text-xs font-medium text-[#0A0A0A] leading-relaxed">
                      {issue.notes}
                    </p>

                    {issue.photoDataUrl && (
                      <img
                        src={issue.photoDataUrl}
                        alt="Issue attachment"
                        className="w-24 h-20 object-cover rounded-lg border border-black/10"
                      />
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Add New Issue Panel */}
          {showAddIssue && (
            <div className="rounded-xl bg-[#FAF9F5] border border-black/15 p-3 space-y-2.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <label className="block">
                  <span className="block text-[10px] font-bold uppercase tracking-wider text-[#5C5C5C] mb-1">
                    Issue type
                  </span>
                  <select
                    value={newIssueType}
                    onChange={(e) => setNewIssueType(e.target.value as ReportIssueType)}
                    className="w-full min-h-[38px] px-2.5 rounded-lg bg-white border border-black/15 text-xs font-bold text-[#0A0A0A]"
                  >
                    {(
                      Object.entries(REPORT_ISSUE_TYPE_LABELS) as Array<
                        [ReportIssueType, string]
                      >
                    ).map(([key, label]) => (
                      <option key={key} value={key}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block">
                  <span className="block text-[10px] font-bold uppercase tracking-wider text-[#5C5C5C] mb-1">
                    Severity
                  </span>
                  <select
                    value={newIssueSeverity}
                    onChange={(e) =>
                      setNewIssueSeverity(e.target.value as ReportIssueSeverity)
                    }
                    className="w-full min-h-[38px] px-2.5 rounded-lg bg-white border border-black/15 text-xs font-bold text-[#0A0A0A]"
                  >
                    {SEVERITY_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <textarea
                rows={2}
                value={newIssueNotes}
                onChange={(e) => setNewIssueNotes(e.target.value)}
                placeholder="Describe what happened and any workaround used..."
                data-testid="new-issue-notes-input"
                className="w-full p-2.5 rounded-lg bg-white border border-black/15 text-xs font-medium text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
              />

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-3">
                  <label className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0A0A0A] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={newIssueResolved}
                      onChange={(e) => setNewIssueResolved(e.target.checked)}
                      className="w-4 h-4 accent-[#0A0A0A]"
                    />
                    Resolved on site
                  </label>

                  <label className="inline-flex items-center gap-1 text-xs font-bold text-[#0A0A0A] cursor-pointer hover:underline">
                    <Camera className="w-3.5 h-3.5 text-[#5C5C5C]" aria-hidden="true" />
                    <span>{newIssuePhoto ? 'Photo attached' : 'Add photo'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => void handleIssuePhoto(e)}
                      className="hidden"
                    />
                  </label>
                </div>

                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={!newIssueNotes.trim()}
                  onClick={handleAddIssue}
                  leftIcon={<Check className="w-3.5 h-3.5" aria-hidden="true" />}
                  data-testid="confirm-add-issue-btn"
                >
                  Add issue
                </Button>
              </div>
              {photoError && (
                <p className="text-[11px] font-semibold text-[#B91C1C]">{photoError}</p>
              )}
            </div>
          )}
        </div>

        {/* Attendance Count + Equipment Faults */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <label className="block">
            <span className="block text-xs font-extrabold text-[#0A0A0A] mb-1">
              Attendance count
            </span>
            <input
              type="number"
              min={0}
              max={200}
              value={attendanceCount}
              onChange={(e) =>
                setAttendanceCount(Math.max(0, Number.parseInt(e.target.value || '0', 10)))
              }
              data-testid="report-attendance-count"
              className="w-full min-h-[42px] px-3 rounded-xl bg-white border border-black/15 text-sm font-bold text-[#0A0A0A] tabular-nums"
            />
          </label>

          <label className="block sm:col-span-2">
            <span className="block text-xs font-extrabold text-[#0A0A0A] mb-1 inline-flex items-center gap-1">
              <Wrench className="w-3.5 h-3.5 text-[#5C5C5C]" aria-hidden="true" />
              Equipment faults (if any)
            </span>
            <input
              type="text"
              value={equipmentFaults}
              onChange={(e) => setEquipmentFaults(e.target.value)}
              placeholder="e.g. Stage box ch 4 XLR latch loose, spare mic battery weak"
              data-testid="report-equipment-faults"
              className="w-full min-h-[42px] px-3 rounded-xl bg-white border border-black/15 text-xs font-medium text-[#0A0A0A]"
            />
          </label>
        </div>

        {/* Follow-up actions */}
        <label className="block">
          <span className="block text-xs font-extrabold text-[#0A0A0A] mb-1">
            Follow-up actions before next service
          </span>
          <textarea
            rows={2}
            value={followUpActions}
            onChange={(e) => setFollowUpActions(e.target.value)}
            placeholder="e.g. Replace AA batteries in mic rack and re-test wireless receiver before Wednesday rehearsal."
            data-testid="report-follow-up-actions"
            className="w-full p-3 rounded-xl bg-white border border-black/15 text-xs font-medium text-[#0A0A0A] placeholder:text-[#8A8A8A] focus:outline-none focus:border-[#0A0A0A]"
          />
        </label>

        {/* Optional Assign Reporter */}
        {canDelegateReporter && unitMembers.length > 0 && (
          <label className="block">
            <span className="block text-[11px] font-bold uppercase tracking-wider text-[#5C5C5C] mb-1">
              Delegate next report to (optional)
            </span>
            <select
              value={assignedReporterUid}
              onChange={(e) => setAssignedReporterUid(e.target.value)}
              className="w-full min-h-[40px] px-3 rounded-xl bg-[#FAF9F5] border border-black/10 text-xs font-semibold text-[#0A0A0A]"
            >
              <option value="">Myself (Unit Head / Leader)</option>
              {unitMembers.map((m) => (
                <option key={m.uid} value={m.uid}>
                  {m.displayName}
                </option>
              ))}
            </select>
          </label>
        )}

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-black/8">
          <Button type="button" variant="outlined" size="md" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="submit"
            variant="primary"
            size="md"
            disabled={submitting}
            leftIcon={<Send className="w-4 h-4" aria-hidden="true" />}
            data-testid="submit-post-service-report-btn"
          >
            {submitting ? 'Submitting…' : 'Submit report'}
          </Button>
        </div>
      </form>
    </BottomSheet>
  );
}
