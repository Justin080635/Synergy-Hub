import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Edit3,
  ExternalLink,
  FileText,
  Paperclip,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import {
  BottomSheet,
  Button,
  Card,
  Chip,
  EmptyState,
  Tabs,
  UnitBadge,
} from '../../components/ui';
import { useAuth, type SaveRuleInput, type SaveSopInput } from '../../context/AuthContext';
import {
  canManageRules,
  canManageSopForUnit,
  getUnitName,
} from '../../domain/permissions';
import {
  DOC_ALLOWED_EXTENSIONS,
  extractDocumentText,
  sanitizeStorageFileName,
  uploadFileToStorage,
} from '../../lib/adminApi';
import type {
  RuleCategory,
  RuleRecord,
  SopRecord,
  SopUnitScope,
  UnitSlug,
} from '../../types/synergy';
import { FileDropzone } from './FileDropzone';

interface AdminLibraryTabProps {
  initialComposerOpen?: boolean;
}

type LibraryMode = 'sops' | 'rules';

function formatUpdatedDate(raw: unknown): string {
  if (!raw) return 'Today';
  if (typeof raw === 'string') {
    const dt = new Date(raw);
    if (Number.isFinite(dt.getTime())) {
      return dt.toLocaleDateString('en-NG', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      });
    }
    return raw.slice(0, 10);
  }
  if (typeof raw === 'object' && raw !== null && 'toDate' in raw) {
    return (raw as { toDate: () => Date }).toDate().toLocaleDateString('en-NG', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  }
  return 'Recently';
}

function isSafeHttpsUrl(url: string | undefined): boolean {
  if (!url) return false;
  return /^https:\/\//i.test(url.trim());
}

export function AdminLibraryTab({ initialComposerOpen = false }: AdminLibraryTabProps) {
  const {
    profile,
    firebaseUser,
    isPreviewMode,
    units,
    sops,
    rules,
    saveSop,
    deleteSop,
    saveRuleDoc,
    deleteRuleDoc,
  } = useAuth();

  if (!profile) return null;

  const isUnitHead = profile.role === 'unit_head';
  const lockedUnit: UnitSlug | null = isUnitHead && profile.unitId ? profile.unitId : null;
  const allowRules = canManageRules(profile.role);

  const [mode, setMode] = useState<LibraryMode>('sops');
  const [searchQuery, setSearchQuery] = useState('');
  const [unitFilter, setUnitFilter] = useState<string>(lockedUnit ?? 'all');

  // SOP Sheet State
  const [sopSheetOpen, setSopSheetOpen] = useState(initialComposerOpen);
  const [sopForm, setSopForm] = useState<SaveSopInput>({
    title: '',
    unitId: lockedUnit ?? 'console',
    version: 'v1.0',
    summary: '',
    fileUrl: '',
    fileName: '',
    storagePath: '',
    extractedText: '',
  });
  const [sopSaving, setSopSaving] = useState(false);

  // Rule Sheet State
  const [ruleSheetOpen, setRuleSheetOpen] = useState(false);
  const [ruleForm, setRuleForm] = useState<SaveRuleInput>({
    title: '',
    category: 'department_rule',
    unitId: 'all',
    version: 'v1.0',
    content: '',
    fileUrl: '',
    fileName: '',
    storagePath: '',
    orderIndex: rules.length + 1,
    isActive: true,
  });
  const [ruleSaving, setRuleSaving] = useState(false);

  // Shared Upload State inside active sheet
  const [uploadBusy, setUploadBusy] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadSuccess, setUploadSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (initialComposerOpen) {
      setMode('sops');
      openCreateSop();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialComposerOpen]);

  const resetUploadStatus = () => {
    setUploadBusy(false);
    setUploadProgress(0);
    setUploadError(null);
    setUploadSuccess(null);
  };

  const openCreateSop = () => {
    resetUploadStatus();
    setSopForm({
      title: '',
      unitId: lockedUnit ?? 'console',
      version: 'v1.0',
      summary: '',
      fileUrl: '',
      fileName: '',
      storagePath: '',
      extractedText: '',
    });
    setSopSheetOpen(true);
  };

  const openEditSop = (sop: SopRecord) => {
    resetUploadStatus();
    setSopForm({
      id: sop.id,
      title: sop.title,
      unitId: lockedUnit ?? sop.unitId,
      version: sop.version || 'v1.0',
      summary: sop.summary,
      fileUrl: sop.fileUrl,
      fileName: sop.fileName,
      storagePath: sop.storagePath ?? '',
      extractedText: sop.extractedText,
    });
    setSopSheetOpen(true);
  };

  const openCreateRule = () => {
    resetUploadStatus();
    setRuleForm({
      title: '',
      category: 'department_rule',
      unitId: 'all',
      version: 'v1.0',
      content: '',
      fileUrl: '',
      fileName: '',
      storagePath: '',
      orderIndex: rules.length + 1,
      isActive: true,
    });
    setRuleSheetOpen(true);
  };

  const openEditRule = (rule: RuleRecord) => {
    resetUploadStatus();
    setRuleForm({
      id: rule.id,
      title: rule.title,
      category: rule.category,
      unitId: rule.unitId || 'all',
      version: rule.version || 'v1.0',
      content: rule.content,
      fileUrl: rule.fileUrl ?? '',
      fileName: rule.fileName ?? '',
      storagePath: rule.storagePath ?? '',
      orderIndex: rule.orderIndex,
      isActive: rule.isActive,
    });
    setRuleSheetOpen(true);
  };

  const handleUploadForSop = async (file: File) => {
    setUploadBusy(true);
    setUploadProgress(10);
    setUploadError(null);
    setUploadSuccess(null);

    try {
      const scope = lockedUnit ?? sopForm.unitId;
      const safeName = `${Date.now()}_${sanitizeStorageFileName(file.name)}`;
      const storagePath = `sops/${scope}/${safeName}`;

      const uploaded = await uploadFileToStorage({
        file,
        storagePath,
        isPreviewMode,
        onProgress: (pct) => setUploadProgress(Math.round(pct * 0.55)),
      });

      const extracted = await extractDocumentText({
        file,
        firebaseUser,
        isPreviewMode,
        onProgress: (pct) => setUploadProgress(55 + Math.round(pct * 0.45)),
      });

      const suggestedTitle = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
      setSopForm((prev) => ({
        ...prev,
        title: prev.title.trim() ? prev.title : suggestedTitle.slice(0, 140),
        fileUrl: uploaded.fileUrl,
        fileName: uploaded.fileName,
        storagePath: uploaded.storagePath,
        summary: prev.summary.trim() ? prev.summary : extracted.summary.slice(0, 300),
        extractedText: extracted.extractedText || prev.extractedText,
      }));
      setUploadSuccess(
        `Attached "${uploaded.fileName}" and extracted searchable text for members & Sync.`,
      );
    } catch (err) {
      setUploadError(
        err instanceof Error
          ? err.message
          : 'Could not upload or extract text from that file. You can type the SOP text manually below.',
      );
    } finally {
      setUploadBusy(false);
    }
  };

  const handleUploadForRule = async (file: File) => {
    setUploadBusy(true);
    setUploadProgress(10);
    setUploadError(null);
    setUploadSuccess(null);

    try {
      const safeName = `${Date.now()}_${sanitizeStorageFileName(file.name)}`;
      const storagePath = `rules/${safeName}`;

      const uploaded = await uploadFileToStorage({
        file,
        storagePath,
        isPreviewMode,
        onProgress: (pct) => setUploadProgress(Math.round(pct * 0.55)),
      });

      const extracted = await extractDocumentText({
        file,
        firebaseUser,
        isPreviewMode,
        onProgress: (pct) => setUploadProgress(55 + Math.round(pct * 0.45)),
      });

      const suggestedTitle = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
      setRuleForm((prev) => ({
        ...prev,
        title: prev.title.trim() ? prev.title : suggestedTitle.slice(0, 140),
        fileUrl: uploaded.fileUrl,
        fileName: uploaded.fileName,
        storagePath: uploaded.storagePath,
        content: extracted.extractedText || prev.content,
      }));
      setUploadSuccess(
        `Attached "${uploaded.fileName}" and filled the policy text below for review.`,
      );
    } catch (err) {
      setUploadError(
        err instanceof Error
          ? err.message
          : 'Could not upload or extract text from that file. You can type the rule text below.',
      );
    } finally {
      setUploadBusy(false);
    }
  };

  const handleSubmitSop = async (e: React.FormEvent) => {
    e.preventDefault();
    setSopSaving(true);
    try {
      const ok = await saveSop({
        ...sopForm,
        unitId: lockedUnit ?? sopForm.unitId,
      });
      if (ok) {
        setSopSheetOpen(false);
      }
    } finally {
      setSopSaving(false);
    }
  };

  const handleSubmitRule = async (e: React.FormEvent) => {
    e.preventDefault();
    setRuleSaving(true);
    try {
      const ok = await saveRuleDoc(ruleForm);
      if (ok) {
        setRuleSheetOpen(false);
      }
    } finally {
      setRuleSaving(false);
    }
  };

  const filteredSops = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sops.filter((s) => {
      if (lockedUnit && s.unitId !== lockedUnit && s.unitId !== 'all') return false;
      if (!lockedUnit && unitFilter !== 'all' && s.unitId !== unitFilter) return false;
      if (!q) return true;
      return (
        s.title.toLowerCase().includes(q) ||
        s.summary.toLowerCase().includes(q) ||
        s.extractedText.toLowerCase().includes(q) ||
        s.version.toLowerCase().includes(q)
      );
    });
  }, [lockedUnit, searchQuery, sops, unitFilter]);

  const filteredRules = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return rules.filter((r) => {
      if (!q) return true;
      return (
        r.title.toLowerCase().includes(q) ||
        r.content.toLowerCase().includes(q) ||
        r.version.toLowerCase().includes(q)
      );
    });
  }, [rules, searchQuery]);

  const activePrimaryAction = () => {
    if (mode === 'rules' && allowRules) {
      openCreateRule();
    } else {
      openCreateSop();
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Single Primary Yellow CTA */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h3 className="text-lg font-extrabold text-[#0A0A0A]">
            {allowRules ? 'SOPs & department rules' : `${getUnitName(profile.unitId, units)} SOPs`}
          </h3>
          <p className="text-xs text-[#5C5C5C] mt-0.5">
            Upload PDF, Word, or Excel guides or write them directly. Extracted text stays searchable for members and Sync.
          </p>
        </div>

        <Button
          variant="primary"
          size="sm"
          onClick={activePrimaryAction}
          leftIcon={<Plus className="w-4 h-4" aria-hidden="true" />}
        >
          {mode === 'rules' && allowRules ? 'Add rule' : 'Add SOP'}
        </Button>
      </div>

      {/* Mode Switch + Search + Unit Filter */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        {allowRules ? (
          <Tabs
            ariaLabel="Library management section"
            value={mode}
            onChange={setMode}
            options={[
              { id: 'sops', label: 'Unit SOPs', count: sops.length },
              { id: 'rules', label: 'Rules & code of conduct', count: rules.length },
            ]}
          />
        ) : (
          <Chip tone="accent">
            Scoped to {getUnitName(profile.unitId, units)}
          </Chip>
        )}

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 flex-1 md:max-w-md justify-end">
          <div className="relative flex-1">
            <Search
              className="w-4 h-4 text-[#5C5C5C] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={mode === 'sops' ? 'Search SOPs...' : 'Search rules...'}
              aria-label={mode === 'sops' ? 'Search SOPs' : 'Search rules'}
              className="w-full min-h-[44px] pl-10 pr-4 py-2 rounded-xl border border-[#0A0A0A]/15 bg-white text-sm text-[#0A0A0A] placeholder:text-[#5C5C5C]/70 focus:outline-none focus:border-[#0A0A0A]"
            />
          </div>

          {mode === 'sops' && !lockedUnit && (
            <select
              aria-label="Filter SOPs by unit"
              value={unitFilter}
              onChange={(e) => setUnitFilter(e.target.value)}
              className="min-h-[44px] pl-3.5 pr-8 py-2 rounded-xl border border-[#0A0A0A]/15 bg-white text-sm font-medium text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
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

      {/* SOPs List (Desktop Table + Mobile Cards) */}
      {mode === 'sops' && (
        <>
          {filteredSops.length === 0 ? (
            <Card padding="none">
              <EmptyState
                illustration="library"
                title="No SOPs match your filter"
                description="Upload a unit SOP file or type a step-by-step guide so members always know the exact standard."
                action={
                  <Button variant="outlined" onClick={openCreateSop}>
                    Add first SOP
                  </Button>
                }
              />
            </Card>
          ) : (
            <>
              {/* Desktop Table (no glass on dense tables) */}
              <Card padding="none" className="hidden lg:block overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[#0A0A0A]/[0.08] bg-[#FAFAF7] text-[11px] font-bold uppercase tracking-wider text-[#5C5C5C]">
                        <th className="py-3.5 px-5">SOP title</th>
                        <th className="py-3.5 px-4">Unit</th>
                        <th className="py-3.5 px-4">Version</th>
                        <th className="py-3.5 px-4">Attachment</th>
                        <th className="py-3.5 px-4">Updated</th>
                        <th className="py-3.5 px-5 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#0A0A0A]/[0.06] text-sm">
                      {filteredSops.map((sop) => {
                        const editable = canManageSopForUnit(
                          profile.role,
                          profile.unitId,
                          sop.unitId,
                        );
                        return (
                          <tr key={sop.id} className="hover:bg-[#FAFAF7]/70 transition-colors">
                            <td className="py-3.5 px-5 max-w-[300px]">
                              <p className="font-bold text-[#0A0A0A] leading-snug">
                                {sop.title}
                              </p>
                              {sop.summary && (
                                <p className="text-xs text-[#5C5C5C] truncate mt-0.5">
                                  {sop.summary}
                                </p>
                              )}
                            </td>
                            <td className="py-3.5 px-4">
                              {sop.unitId === 'all' ? (
                                <Chip tone="dark">All units</Chip>
                              ) : (
                                <UnitBadge
                                  unitId={sop.unitId}
                                  label={getUnitName(sop.unitId, units)}
                                  size="sm"
                                />
                              )}
                            </td>
                            <td className="py-3.5 px-4">
                              <Chip tone="accent" className="font-mono">
                                {sop.version || 'v1.0'}
                              </Chip>
                            </td>
                            <td className="py-3.5 px-4 text-xs text-[#5C5C5C]">
                              {sop.fileName ? (
                                isSafeHttpsUrl(sop.fileUrl) ? (
                                  <a
                                    href={sop.fileUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1.5 font-semibold text-[#0A0A0A] hover:underline"
                                  >
                                    <Paperclip className="w-3.5 h-3.5" aria-hidden="true" />
                                    <span className="truncate max-w-[140px]">{sop.fileName}</span>
                                    <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
                                  </a>
                                ) : (
                                  <span className="inline-flex items-center gap-1.5 font-medium">
                                    <Paperclip className="w-3.5 h-3.5" aria-hidden="true" />
                                    <span className="truncate max-w-[140px]">{sop.fileName}</span>
                                  </span>
                                )
                              ) : (
                                <span>Manual text</span>
                              )}
                            </td>
                            <td className="py-3.5 px-4 text-xs font-mono tabular-nums text-[#5C5C5C] whitespace-nowrap">
                              {formatUpdatedDate(sop.updatedAt)}
                            </td>
                            <td className="py-3.5 px-5 text-right whitespace-nowrap">
                              {editable ? (
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => openEditSop(sop)}
                                    aria-label={`Edit ${sop.title}`}
                                    className="min-h-[36px] min-w-[36px] rounded-full inline-flex items-center justify-center text-[#0A0A0A] hover:bg-[#0A0A0A]/8 transition-colors"
                                  >
                                    <Edit3 className="w-4 h-4" aria-hidden="true" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => deleteSop(sop.id)}
                                    aria-label={`Delete ${sop.title}`}
                                    className="min-h-[36px] min-w-[36px] rounded-full inline-flex items-center justify-center text-[#DC2626] hover:bg-[#FEF2F2] transition-colors"
                                  >
                                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                                  </button>
                                </div>
                              ) : (
                                <span className="text-xs text-[#5C5C5C]">Read-only</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </Card>

              {/* Mobile Cards */}
              <div className="lg:hidden space-y-3">
                {filteredSops.map((sop) => {
                  const editable = canManageSopForUnit(
                    profile.role,
                    profile.unitId,
                    sop.unitId,
                  );
                  return (
                    <Card key={sop.id} padding="md" className="space-y-3">
                      <div className="flex items-start justify-between gap-2.5">
                        <div className="space-y-1.5 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            {sop.unitId === 'all' ? (
                              <Chip tone="dark">All units</Chip>
                            ) : (
                              <UnitBadge
                                unitId={sop.unitId}
                                label={getUnitName(sop.unitId, units)}
                                size="sm"
                              />
                            )}
                            <Chip tone="accent" className="font-mono">
                              {sop.version || 'v1.0'}
                            </Chip>
                          </div>
                          <h4 className="text-base font-extrabold text-[#0A0A0A] leading-snug">
                            {sop.title}
                          </h4>
                        </div>
                        <span className="text-[11px] font-mono tabular-nums text-[#5C5C5C] shrink-0">
                          {formatUpdatedDate(sop.updatedAt)}
                        </span>
                      </div>

                      {sop.summary && (
                        <p className="text-xs text-[#5C5C5C] leading-relaxed">
                          {sop.summary}
                        </p>
                      )}

                      <div className="flex items-center justify-between gap-3 pt-2 border-t border-[#0A0A0A]/[0.06]">
                        <span className="text-xs text-[#5C5C5C] truncate">
                          {sop.fileName ? sop.fileName : 'Typed guide'}
                        </span>
                        {editable && (
                          <div className="flex items-center gap-2 shrink-0">
                            <Button
                              variant="outlined"
                              size="sm"
                              onClick={() => openEditSop(sop)}
                            >
                              Edit
                            </Button>
                            <button
                              type="button"
                              onClick={() => deleteSop(sop.id)}
                              aria-label={`Delete ${sop.title}`}
                              className="min-h-[40px] min-w-[40px] rounded-full inline-flex items-center justify-center text-[#DC2626] hover:bg-[#FEF2F2]"
                            >
                              <Trash2 className="w-4 h-4" aria-hidden="true" />
                            </button>
                          </div>
                        )}
                      </div>
                    </Card>
                  );
                })}
              </div>
            </>
          )}
        </>
      )}

      {/* Rules & Code of Conduct List (Admin & HOD only) */}
      {mode === 'rules' && allowRules && (
        <>
          {filteredRules.length === 0 ? (
            <Card padding="none">
              <EmptyState
                illustration="library"
                title="No department rules yet"
                description="Publish department standards and code of conduct so every volunteer stays aligned."
                action={
                  <Button variant="outlined" onClick={openCreateRule}>
                    Add first rule
                  </Button>
                }
              />
            </Card>
          ) : (
            <>
              <Card padding="none" className="hidden lg:block overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[#0A0A0A]/[0.08] bg-[#FAFAF7] text-[11px] font-bold uppercase tracking-wider text-[#5C5C5C]">
                        <th className="py-3.5 px-5">Rule / policy</th>
                        <th className="py-3.5 px-4">Category</th>
                        <th className="py-3.5 px-4">Version</th>
                        <th className="py-3.5 px-4">Status</th>
                        <th className="py-3.5 px-4">Updated</th>
                        <th className="py-3.5 px-5 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#0A0A0A]/[0.06] text-sm">
                      {filteredRules.map((rule) => (
                        <tr key={rule.id} className="hover:bg-[#FAFAF7]/70 transition-colors">
                          <td className="py-3.5 px-5 max-w-[340px]">
                            <p className="font-bold text-[#0A0A0A] leading-snug">
                              {rule.title}
                            </p>
                            <p className="text-xs text-[#5C5C5C] truncate mt-0.5">
                              {rule.content}
                            </p>
                          </td>
                          <td className="py-3.5 px-4">
                            <Chip
                              tone={
                                rule.category === 'code_of_conduct' ? 'dark' : 'neutral'
                              }
                            >
                              {rule.category === 'code_of_conduct'
                                ? 'Code of conduct'
                                : 'Department rule'}
                            </Chip>
                          </td>
                          <td className="py-3.5 px-4">
                            <Chip tone="accent" className="font-mono">
                              {rule.version || 'v1.0'}
                            </Chip>
                          </td>
                          <td className="py-3.5 px-4">
                            <Chip tone={rule.isActive ? 'success' : 'neutral'}>
                              {rule.isActive ? 'Active' : 'Draft'}
                            </Chip>
                          </td>
                          <td className="py-3.5 px-4 text-xs font-mono tabular-nums text-[#5C5C5C] whitespace-nowrap">
                            {formatUpdatedDate(rule.updatedAt)}
                          </td>
                          <td className="py-3.5 px-5 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => openEditRule(rule)}
                                aria-label={`Edit ${rule.title}`}
                                className="min-h-[36px] min-w-[36px] rounded-full inline-flex items-center justify-center text-[#0A0A0A] hover:bg-[#0A0A0A]/8 transition-colors"
                              >
                                <Edit3 className="w-4 h-4" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                onClick={() => deleteRuleDoc(rule.id)}
                                aria-label={`Delete ${rule.title}`}
                                className="min-h-[36px] min-w-[36px] rounded-full inline-flex items-center justify-center text-[#DC2626] hover:bg-[#FEF2F2] transition-colors"
                              >
                                <Trash2 className="w-4 h-4" aria-hidden="true" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>

              <div className="lg:hidden space-y-3">
                {filteredRules.map((rule) => (
                  <Card key={rule.id} padding="md" className="space-y-3">
                    <div className="flex items-start justify-between gap-2.5">
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <Chip
                            tone={
                              rule.category === 'code_of_conduct' ? 'dark' : 'neutral'
                            }
                          >
                            {rule.category === 'code_of_conduct'
                              ? 'Code of conduct'
                              : 'Department rule'}
                          </Chip>
                          <Chip tone="accent" className="font-mono">
                            {rule.version || 'v1.0'}
                          </Chip>
                        </div>
                        <h4 className="text-base font-extrabold text-[#0A0A0A] leading-snug">
                          {rule.title}
                        </h4>
                      </div>
                      <Chip tone={rule.isActive ? 'success' : 'neutral'}>
                        {rule.isActive ? 'Active' : 'Draft'}
                      </Chip>
                    </div>

                    <p className="text-xs text-[#5C5C5C] line-clamp-3 leading-relaxed">
                      {rule.content}
                    </p>

                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#0A0A0A]/[0.06]">
                      <span className="text-[11px] font-mono tabular-nums text-[#5C5C5C]">
                        Updated {formatUpdatedDate(rule.updatedAt)}
                      </span>
                      <div className="flex items-center gap-2">
                        <Button
                          variant="outlined"
                          size="sm"
                          onClick={() => openEditRule(rule)}
                        >
                          Edit
                        </Button>
                        <button
                          type="button"
                          onClick={() => deleteRuleDoc(rule.id)}
                          aria-label={`Delete ${rule.title}`}
                          className="min-h-[40px] min-w-[40px] rounded-full inline-flex items-center justify-center text-[#DC2626] hover:bg-[#FEF2F2]"
                        >
                          <Trash2 className="w-4 h-4" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  </Card>
                ))}
              </div>
            </>
          )}
        </>
      )}

      {/* SOP Create/Edit BottomSheet */}
      <BottomSheet
        open={sopSheetOpen}
        onClose={() => setSopSheetOpen(false)}
        title={sopForm.id ? 'Edit SOP' : 'Add unit SOP'}
        subtitle="Upload a PDF, Word, or Excel file or type your step-by-step guide"
        icon={<BookOpen className="w-5 h-5" aria-hidden="true" />}
        size="lg"
        footer={
          <>
            <Button
              variant="outlined"
              size="sm"
              onClick={() => setSopSheetOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              form="admin-sop-form"
              variant="primary"
              size="sm"
              loading={sopSaving}
              loadingLabel="Saving..."
              disabled={uploadBusy}
            >
              {sopForm.id ? 'Save SOP' : 'Publish SOP'}
            </Button>
          </>
        }
      >
        <form id="admin-sop-form" onSubmit={handleSubmitSop} className="space-y-4">
          <FileDropzone
            id="sop-file-upload"
            label="Drop a PDF, Word, or Excel SOP (optional)"
            helperText="Up to 10 MB · Stored in Firebase Storage & text extracted for search"
            accept={DOC_ALLOWED_EXTENSIONS.join(',')}
            busy={uploadBusy}
            progress={uploadProgress}
            errorMessage={uploadError}
            successMessage={uploadSuccess}
            onSelectFile={handleUploadForSop}
          />

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label
                htmlFor="sop-title"
                className="block text-xs font-bold text-[#0A0A0A] mb-1.5"
              >
                SOP title
              </label>
              <input
                id="sop-title"
                type="text"
                required
                minLength={3}
                maxLength={160}
                value={sopForm.title}
                onChange={(e) => setSopForm((f) => ({ ...f, title: e.target.value }))}
                placeholder="e.g. Digital Console Startup & Gain Staging"
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#0A0A0A]/15 bg-white text-sm text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
              />
            </div>

            <div>
              <label
                htmlFor="sop-version"
                className="block text-xs font-bold text-[#0A0A0A] mb-1.5"
              >
                Version
              </label>
              <input
                id="sop-version"
                type="text"
                required
                maxLength={32}
                value={sopForm.version}
                onChange={(e) => setSopForm((f) => ({ ...f, version: e.target.value }))}
                placeholder="v1.0"
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#0A0A0A]/15 bg-white text-sm font-mono text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="sop-unit"
              className="block text-xs font-bold text-[#0A0A0A] mb-1.5"
            >
              Unit tag
            </label>
            <select
              id="sop-unit"
              value={lockedUnit ?? sopForm.unitId}
              disabled={Boolean(lockedUnit)}
              onChange={(e) =>
                setSopForm((f) => ({ ...f, unitId: e.target.value as SopUnitScope }))
              }
              className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#0A0A0A]/15 bg-white text-sm text-[#0A0A0A] disabled:bg-[#F2F2EC] focus:outline-none focus:border-[#0A0A0A]"
            >
              {!lockedUnit && <option value="all">All units (Department-wide)</option>}
              {units.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="sop-summary"
              className="block text-xs font-bold text-[#0A0A0A] mb-1.5"
            >
              Short summary
            </label>
            <input
              id="sop-summary"
              type="text"
              maxLength={300}
              value={sopForm.summary}
              onChange={(e) => setSopForm((f) => ({ ...f, summary: e.target.value }))}
              placeholder="One-sentence overview shown in the library list"
              className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#0A0A0A]/15 bg-white text-sm text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
            />
          </div>

          <div>
            <label
              htmlFor="sop-text"
              className="block text-xs font-bold text-[#0A0A0A] mb-1.5"
            >
              Guide content (extracted or typed)
            </label>
            <textarea
              id="sop-text"
              rows={7}
              required
              value={sopForm.extractedText}
              onChange={(e) =>
                setSopForm((f) => ({ ...f, extractedText: e.target.value }))
              }
              placeholder="Write numbered steps or review extracted text from your uploaded file..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#0A0A0A]/15 bg-white text-sm text-[#0A0A0A] leading-relaxed focus:outline-none focus:border-[#0A0A0A]"
            />
          </div>
        </form>
      </BottomSheet>

      {/* Rule / Code of Conduct BottomSheet (Admin & HOD only) */}
      {allowRules && (
        <BottomSheet
          open={ruleSheetOpen}
          onClose={() => setRuleSheetOpen(false)}
          title={ruleForm.id ? 'Edit department rule' : 'Add rule or code of conduct'}
          subtitle="Upload a document or write the standard directly"
          icon={<ShieldCheck className="w-5 h-5" aria-hidden="true" />}
          size="lg"
          footer={
            <>
              <Button
                variant="outlined"
                size="sm"
                onClick={() => setRuleSheetOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                form="admin-rule-form"
                variant="primary"
                size="sm"
                loading={ruleSaving}
                loadingLabel="Saving..."
                disabled={uploadBusy}
              >
                {ruleForm.id ? 'Save rule' : 'Publish rule'}
              </Button>
            </>
          }
        >
          <form id="admin-rule-form" onSubmit={handleSubmitRule} className="space-y-4">
            <FileDropzone
              id="rule-file-upload"
              label="Drop a PDF, Word, or Excel policy file (optional)"
              helperText="Up to 10 MB · Stored in Firebase Storage & text extracted"
              accept={DOC_ALLOWED_EXTENSIONS.join(',')}
              busy={uploadBusy}
              progress={uploadProgress}
              errorMessage={uploadError}
              successMessage={uploadSuccess}
              onSelectFile={handleUploadForRule}
            />

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label
                  htmlFor="rule-title"
                  className="block text-xs font-bold text-[#0A0A0A] mb-1.5"
                >
                  Title
                </label>
                <input
                  id="rule-title"
                  type="text"
                  required
                  minLength={3}
                  maxLength={160}
                  value={ruleForm.title}
                  onChange={(e) => setRuleForm((f) => ({ ...f, title: e.target.value }))}
                  placeholder="e.g. Call Time & Punctuality Standard"
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#0A0A0A]/15 bg-white text-sm text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
                />
              </div>

              <div>
                <label
                  htmlFor="rule-version"
                  className="block text-xs font-bold text-[#0A0A0A] mb-1.5"
                >
                  Version
                </label>
                <input
                  id="rule-version"
                  type="text"
                  required
                  maxLength={32}
                  value={ruleForm.version}
                  onChange={(e) =>
                    setRuleForm((f) => ({ ...f, version: e.target.value }))
                  }
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#0A0A0A]/15 bg-white text-sm font-mono text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="rule-category"
                  className="block text-xs font-bold text-[#0A0A0A] mb-1.5"
                >
                  Category
                </label>
                <select
                  id="rule-category"
                  value={ruleForm.category}
                  onChange={(e) =>
                    setRuleForm((f) => ({
                      ...f,
                      category: e.target.value as RuleCategory,
                    }))
                  }
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#0A0A0A]/15 bg-white text-sm text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
                >
                  <option value="department_rule">Department rule</option>
                  <option value="code_of_conduct">Code of conduct</option>
                </select>
              </div>

              <div className="flex items-end">
                <label className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#0A0A0A]/15 bg-white flex items-center justify-between gap-3 cursor-pointer">
                  <span className="text-sm font-semibold text-[#0A0A0A]">
                    Visible to members
                  </span>
                  <input
                    type="checkbox"
                    checked={ruleForm.isActive}
                    onChange={(e) =>
                      setRuleForm((f) => ({ ...f, isActive: e.target.checked }))
                    }
                    className="w-5 h-5 accent-[#0A0A0A] rounded"
                  />
                </label>
              </div>
            </div>

            <div>
              <label
                htmlFor="rule-content"
                className="block text-xs font-bold text-[#0A0A0A] mb-1.5"
              >
                Policy text
              </label>
              <textarea
                id="rule-content"
                rows={7}
                required
                value={ruleForm.content}
                onChange={(e) =>
                  setRuleForm((f) => ({ ...f, content: e.target.value }))
                }
                placeholder="Write the rule or code of conduct clearly for every team member..."
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#0A0A0A]/15 bg-white text-sm text-[#0A0A0A] leading-relaxed focus:outline-none focus:border-[#0A0A0A]"
              />
            </div>

            {ruleForm.fileName && (
              <p className="text-xs text-[#5C5C5C] flex items-center gap-1.5">
                <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                Attached file: <strong className="text-[#0A0A0A]">{ruleForm.fileName}</strong>
              </p>
            )}
          </form>
        </BottomSheet>
      )}
    </div>
  );
}
