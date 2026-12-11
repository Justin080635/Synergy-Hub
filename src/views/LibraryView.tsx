import React, { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  Backpack,
  BookOpen,
  ExternalLink,
  FileText,
  Paperclip,
  Search,
  ShieldCheck,
  SlidersHorizontal,
} from 'lucide-react';
import {
  BottomSheet,
  Button,
  Card,
  Chip,
  EmptyState,
  Tabs,
  UnitBadge,
} from '../components/ui';
import { useAuth } from '../context/AuthContext';
import {
  canAccessAdminPanel,
  getUnitName,
  isAdminOrHodRole,
} from '../domain/permissions';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import type { NavTabId, RuleRecord, SopRecord } from '../types/synergy';

interface LibraryViewProps {
  onNavigate: (tab: NavTabId) => void;
}

type LibraryTab = 'sops' | 'rules';

function formatUpdatedDate(raw: unknown): string {
  if (!raw) return 'Recently updated';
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
  return 'Recently updated';
}

function isSafeHttpsUrl(url: string | undefined): boolean {
  if (!url) return false;
  return /^https:\/\//i.test(url.trim());
}

export function LibraryView({ onNavigate }: LibraryViewProps) {
  const { profile, units, sops, rules, packingTemplates, openPackingSection } = useAuth();
  const [tab, setTab] = useState<LibraryTab>('sops');
  const [searchQuery, setSearchQuery] = useState('');
  const [unitFilter, setUnitFilter] = useState<string>('all');
  const [selectedSop, setSelectedSop] = useState<SopRecord | null>(null);
  const [selectedRule, setSelectedRule] = useState<RuleRecord | null>(null);

  const debouncedQuery = useDebouncedValue(searchQuery, 180);

  if (!profile) return null;

  const canManage = canAccessAdminPanel(profile.role);
  const canFilterAllUnits = isAdminOrHodRole(profile.role);

  const visibleRules = useMemo(
    () => rules.filter((r) => r.isActive),
    [rules],
  );

  const filteredSops = useMemo(() => {
    const q = debouncedQuery.trim().toLowerCase();
    return sops.filter((s) => {
      if (canFilterAllUnits && unitFilter !== 'all' && s.unitId !== unitFilter) {
        return false;
      }
      if (!q) return true;
      return (
        s.title.toLowerCase().includes(q) ||
        s.summary.toLowerCase().includes(q) ||
        s.extractedText.toLowerCase().includes(q) ||
        s.version.toLowerCase().includes(q) ||
        getUnitName(s.unitId, units).toLowerCase().includes(q)
      );
    });
  }, [canFilterAllUnits, debouncedQuery, sops, unitFilter, units]);

  const filteredRules = useMemo(() => {
    const q = debouncedQuery.trim().toLowerCase();
    return visibleRules.filter((r) => {
      if (!q) return true;
      return (
        r.title.toLowerCase().includes(q) ||
        r.content.toLowerCase().includes(q) ||
        r.version.toLowerCase().includes(q) ||
        (r.category === 'code_of_conduct' ? 'code of conduct' : 'department rule').includes(q)
      );
    });
  }, [debouncedQuery, visibleRules]);

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
      className="space-y-6"
    >
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-[28px] font-extrabold tracking-tight text-[#0A0A0A] leading-tight">
            SOPs &amp; rules
          </h2>
          <p className="text-sm text-[#5C5C5C] mt-1">
            Searchable step-by-step unit guides, department rules, and our code of conduct.
          </p>
        </div>

        {canManage && (
          <Button
            variant="outlined"
            size="sm"
            onClick={() => onNavigate('admin')}
            leftIcon={<SlidersHorizontal className="w-4 h-4" aria-hidden="true" />}
          >
            Manage in Admin
          </Button>
        )}
      </div>

      {/* Tabs + Search + Unit Filter */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <Tabs
          ariaLabel="Library category"
          value={tab}
          onChange={setTab}
          options={[
            { id: 'sops', label: 'Unit SOPs', count: sops.length },
            { id: 'rules', label: 'Rules & code of conduct', count: visibleRules.length },
          ]}
        />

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
              placeholder={
                tab === 'sops'
                  ? 'Search SOPs, gear steps, or keywords...'
                  : 'Search rules and code of conduct...'
              }
              aria-label="Search library"
              className="w-full min-h-[44px] pl-10 pr-4 py-2 rounded-xl border border-[#0A0A0A]/15 bg-white text-sm text-[#0A0A0A] placeholder:text-[#5C5C5C]/70 focus:outline-none focus:border-[#0A0A0A]"
            />
          </div>

          {tab === 'sops' && canFilterAllUnits && (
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

      {/* SOPs Grid */}
      {tab === 'sops' && (
        <>
          {filteredSops.length === 0 ? (
            <Card padding="none">
              <EmptyState
                illustration="library"
                unitId={unitFilter !== 'all' ? unitFilter : profile.unitId}
                title={searchQuery ? 'No matching SOPs found' : 'No unit SOPs published yet'}
                description={
                  searchQuery
                    ? 'Try a shorter keyword or clear your search filter.'
                    : 'Your unit guides will appear here as soon as leadership publishes them.'
                }
                action={
                  searchQuery ? (
                    <Button variant="outlined" onClick={() => setSearchQuery('')}>
                      Clear search
                    </Button>
                  ) : undefined
                }
              />
            </Card>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredSops.map((sop) => (
                <Card
                  key={sop.id}
                  interactive
                  padding="md"
                  className="flex flex-col justify-between gap-4"
                >
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      {sop.unitId === 'all' ? (
                        <Chip tone="dark">All units</Chip>
                      ) : (
                        <UnitBadge
                          unitId={sop.unitId}
                          label={getUnitName(sop.unitId, units)}
                          size="sm"
                        />
                      )}
                      <div className="flex items-center gap-1.5">
                        <Chip tone="accent" className="font-mono">
                          {sop.version || 'v1.0'}
                        </Chip>
                      </div>
                    </div>

                    <h3 className="text-base font-extrabold text-[#0A0A0A] leading-snug">
                      {sop.title}
                    </h3>

                    <p className="text-xs text-[#5C5C5C] leading-relaxed line-clamp-3">
                      {sop.summary || sop.extractedText}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#0A0A0A]/[0.06]">
                    <span className="text-[11px] font-mono tabular-nums text-[#5C5C5C]">
                      Updated {formatUpdatedDate(sop.updatedAt)}
                    </span>
                    <div className="flex items-center gap-2">
                      {sop.unitId !== 'all' && (
                        <Button
                          variant="tertiary"
                          size="sm"
                          onClick={() => {
                            const matchTpl = packingTemplates.find((t) => t.unitId === sop.unitId);
                            openPackingSection({
                              unitId: sop.unitId,
                              templateId: matchTpl?.id ?? null,
                            });
                            onNavigate('rosters');
                          }}
                          leftIcon={<Backpack className="w-3.5 h-3.5" aria-hidden="true" />}
                        >
                          Pack list
                        </Button>
                      )}
                      <Button
                        variant="outlined"
                        size="sm"
                        onClick={() => setSelectedSop(sop)}
                        leftIcon={<BookOpen className="w-3.5 h-3.5" aria-hidden="true" />}
                      >
                        Read SOP
                      </Button>
                    </div>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </>
      )}

      {/* Rules & Code of Conduct Grid */}
      {tab === 'rules' && (
        <>
          {filteredRules.length === 0 ? (
            <Card padding="none">
              <EmptyState
                illustration="library"
                title={
                  searchQuery
                    ? 'No matching rules found'
                    : 'No department rules published yet'
                }
                description={
                  searchQuery
                    ? 'Try another search term or clear your search filter.'
                    : 'Department standards and code of conduct will appear here once published.'
                }
                action={
                  searchQuery ? (
                    <Button variant="outlined" onClick={() => setSearchQuery('')}>
                      Clear search
                    </Button>
                  ) : undefined
                }
              />
            </Card>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredRules.map((rule) => (
                <Card
                  key={rule.id}
                  interactive
                  padding="md"
                  className="flex flex-col justify-between gap-4"
                >
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Chip
                        tone={rule.category === 'code_of_conduct' ? 'dark' : 'neutral'}
                        icon={<ShieldCheck className="w-3 h-3" aria-hidden="true" />}
                      >
                        {rule.category === 'code_of_conduct'
                          ? 'Code of conduct'
                          : 'Department rule'}
                      </Chip>
                      <Chip tone="accent" className="font-mono">
                        {rule.version || 'v1.0'}
                      </Chip>
                    </div>

                    <h3 className="text-base font-extrabold text-[#0A0A0A] leading-snug">
                      {rule.title}
                    </h3>

                    <p className="text-xs text-[#5C5C5C] leading-relaxed line-clamp-3">
                      {rule.content}
                    </p>
                  </div>

                  <div className="flex items-center justify-between gap-3 pt-3 border-t border-[#0A0A0A]/[0.06]">
                    <span className="text-[11px] font-mono tabular-nums text-[#5C5C5C]">
                      Updated {formatUpdatedDate(rule.updatedAt)}
                    </span>
                    <Button
                      variant="outlined"
                      size="sm"
                      onClick={() => setSelectedRule(rule)}
                      leftIcon={<FileText className="w-3.5 h-3.5" aria-hidden="true" />}
                    >
                      Read policy
                    </Button>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </>
      )}

      {/* SOP Reader BottomSheet (Solid white body container for AA readability — no glass on dense SOP text) */}
      <BottomSheet
        open={Boolean(selectedSop)}
        onClose={() => setSelectedSop(null)}
        title={selectedSop?.title ?? 'SOP'}
        subtitle={
          selectedSop
            ? `${getUnitName(selectedSop.unitId, units)} · ${selectedSop.version || 'v1.0'} · Updated ${formatUpdatedDate(selectedSop.updatedAt)}`
            : undefined
        }
        icon={<BookOpen className="w-5 h-5" aria-hidden="true" />}
        size="lg"
        footer={
          <>
            {selectedSop && isSafeHttpsUrl(selectedSop.fileUrl) && (
              <a
                href={selectedSop.fileUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 rounded-full border border-[#0A0A0A]/15 bg-white text-xs font-bold text-[#0A0A0A] hover:bg-[#FAFAF7]"
              >
                <Paperclip className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Open file</span>
                <ExternalLink className="w-3 h-3" aria-hidden="true" />
              </a>
            )}
            {selectedSop && selectedSop.unitId !== 'all' && (
              <Button
                variant="outlined"
                size="sm"
                leftIcon={<Backpack className="w-3.5 h-3.5" aria-hidden="true" />}
                onClick={() => {
                  const targetUnit = selectedSop.unitId;
                  const matchTpl = packingTemplates.find((t) => t.unitId === targetUnit);
                  setSelectedSop(null);
                  openPackingSection({
                    unitId: targetUnit,
                    templateId: matchTpl?.id ?? null,
                  });
                  onNavigate('rosters');
                }}
              >
                Open unit packing lists
              </Button>
            )}
            <Button variant="secondary" size="sm" onClick={() => setSelectedSop(null)}>
              Done
            </Button>
          </>
        }
      >
        {selectedSop && (
          <div className="rounded-2xl bg-white p-5 border border-[#0A0A0A]/[0.08] space-y-3">
            {selectedSop.summary && (
              <p className="text-sm font-semibold text-[#0A0A0A] leading-relaxed pb-3 border-b border-[#0A0A0A]/[0.06]">
                {selectedSop.summary}
              </p>
            )}
            <div className="text-sm text-[#0A0A0A] leading-relaxed whitespace-pre-wrap">
              {selectedSop.extractedText}
            </div>
          </div>
        )}
      </BottomSheet>

      {/* Rule Reader BottomSheet */}
      <BottomSheet
        open={Boolean(selectedRule)}
        onClose={() => setSelectedRule(null)}
        title={selectedRule?.title ?? 'Department Rule'}
        subtitle={
          selectedRule
            ? `${
                selectedRule.category === 'code_of_conduct'
                  ? 'Code of conduct'
                  : 'Department rule'
              } · ${selectedRule.version || 'v1.0'} · Updated ${formatUpdatedDate(selectedRule.updatedAt)}`
            : undefined
        }
        icon={<ShieldCheck className="w-5 h-5" aria-hidden="true" />}
        size="lg"
        footer={
          <>
            {selectedRule && isSafeHttpsUrl(selectedRule.fileUrl) && (
              <a
                href={selectedRule.fileUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 rounded-full border border-[#0A0A0A]/15 bg-white text-xs font-bold text-[#0A0A0A] hover:bg-[#FAFAF7]"
              >
                <Paperclip className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Open document</span>
                <ExternalLink className="w-3 h-3" aria-hidden="true" />
              </a>
            )}
            <Button variant="secondary" size="sm" onClick={() => setSelectedRule(null)}>
              Done
            </Button>
          </>
        }
      >
        {selectedRule && (
          <div className="rounded-2xl bg-white p-5 border border-[#0A0A0A]/[0.08]">
            <div className="text-sm text-[#0A0A0A] leading-relaxed whitespace-pre-wrap">
              {selectedRule.content}
            </div>
          </div>
        )}
      </BottomSheet>
    </motion.div>
  );
}
