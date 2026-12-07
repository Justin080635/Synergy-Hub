import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { ShieldCheck } from 'lucide-react';
import {
  Button,
  Card,
  Chip,
  EmptyState,
  Tabs,
  UnitBadge,
  type TabOption,
} from '../components/ui';
import { useAuth } from '../context/AuthContext';
import {
  ROLE_LABELS,
  canAccessAdminPanel,
  getAllowedAdminSubTabs,
  getUnitName,
} from '../domain/permissions';
import type { AdminSubTabId, NavTabId } from '../types/synergy';
import { AdminHomeTab } from './admin/AdminHomeTab';
import { AdminKpisTab } from './admin/AdminKpisTab';
import { AdminLibraryTab } from './admin/AdminLibraryTab';
import { AdminMembersTab } from './admin/AdminMembersTab';
import { AdminMinistryContentTab } from './admin/AdminMinistryContentTab';
import { AdminRostersTab } from './admin/AdminRostersTab';
import { AdminSyncTab } from './admin/AdminSyncTab';

interface AdminPanelViewProps {
  onNavigate: (tab: NavTabId) => void;
}

const SUB_TAB_LABELS: Record<AdminSubTabId, string> = {
  overview: 'Overview',
  rosters: 'Rosters',
  library: 'SOPs & Rules',
  kpis: 'KPIs',
  members: 'Members',
  content: 'Ministry Info',
  sync: 'Sync AI',
};

export function AdminPanelView({ onNavigate }: AdminPanelViewProps) {
  const {
    profile,
    units,
    rosterEntries,
    sops,
    rules,
    unitKpis,
    hodKpis,
    directory,
    syncUnanswered,
  } = useAuth();

  const allowedTabs = profile ? getAllowedAdminSubTabs(profile.role) : [];
  const [subTab, setSubTab] = useState<AdminSubTabId>('overview');
  const [composerTrigger, setComposerTrigger] = useState<{
    tab: AdminSubTabId;
    nonce: number;
  } | null>(null);

  useEffect(() => {
    if (allowedTabs.length > 0 && !allowedTabs.includes(subTab)) {
      setSubTab(allowedTabs[0]);
    }
  }, [allowedTabs, subTab]);

  if (!profile) return null;

  // Hard UI guard backing up Firestore + Storage rules
  if (!canAccessAdminPanel(profile.role)) {
    return (
      <Card padding="none">
        <EmptyState
          illustration="calm"
          title="Leadership access only"
          description="The Admin Panel is restricted to Admins, the Head of Department, and Unit Heads."
          action={
            <Button variant="primary" onClick={() => onNavigate('dashboard')}>
              Back to Home
            </Button>
          }
        />
      </Card>
    );
  }

  const isUnitHead = profile.role === 'unit_head';
  const unitName = getUnitName(profile.unitId, units);
  const pendingNewMembersCount = directory.filter(
    (m) =>
      m.role === 'member' &&
      m.unitConfirmed === false &&
      (!isUnitHead || m.unitId === profile.unitId),
  ).length;

  const tabOptions: TabOption<AdminSubTabId>[] = allowedTabs.map((id) => {
    if (id === 'library' && isUnitHead) {
      return { id, label: 'SOPs', count: sops.length };
    }
    if (id === 'library') {
      return { id, label: SUB_TAB_LABELS[id], count: sops.length + rules.length };
    }
    if (id === 'rosters') {
      return { id, label: SUB_TAB_LABELS[id], count: rosterEntries.length };
    }
    if (id === 'kpis') {
      return {
        id,
        label: SUB_TAB_LABELS[id],
        count: unitKpis.length + hodKpis.length,
      };
    }
    if (id === 'members') {
      return {
        id,
        label: isUnitHead ? 'New members' : SUB_TAB_LABELS[id],
        count: isUnitHead ? pendingNewMembersCount : directory.length,
      };
    }
    if (id === 'sync') {
      const openCount = syncUnanswered.filter((u) => !u.resolved).length;
      return { id, label: SUB_TAB_LABELS[id], count: openCount };
    }
    return { id, label: SUB_TAB_LABELS[id] };
  });

  const handleQuickAction = (targetTab: AdminSubTabId, openComposer = false) => {
    if (!allowedTabs.includes(targetTab)) return;
    setSubTab(targetTab);
    if (openComposer) {
      setComposerTrigger({ tab: targetTab, nonce: Date.now() });
    }
  };

  const handleSelectSubTab = (next: AdminSubTabId) => {
    setComposerTrigger(null);
    setSubTab(next);
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
      className="space-y-6"
    >
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <Chip
              tone="dark"
              icon={<ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />}
            >
              {ROLE_LABELS[profile.role]}
            </Chip>
            {isUnitHead && (
              <UnitBadge unitId={profile.unitId} label={unitName} size="sm" />
            )}
          </div>
          <h2 className="text-[28px] font-extrabold tracking-tight text-[#0A0A0A] leading-tight">
            {isUnitHead ? `${unitName} admin` : 'Admin panel'}
          </h2>
          <p className="text-sm text-[#5C5C5C]">
            {isUnitHead
              ? `Confirm new volunteers and manage rosters, SOPs, and KPIs strictly for ${unitName}.`
              : 'Manage rosters, SOPs, department rules, KPIs, onboarding info, and team accounts.'}
          </p>
        </div>
      </div>

      {/* Sub-navigation Tabs (horizontally scrollable on narrow phones) */}
      <div className="overflow-x-auto no-scrollbar -mx-1 px-1 pb-1">
        <Tabs
          ariaLabel="Admin panel sections"
          value={subTab}
          onChange={handleSelectSubTab}
          options={tabOptions}
        />
      </div>

      {/* Active Sub-Tab */}
      {subTab === 'overview' && (
        <AdminHomeTab onQuickAction={handleQuickAction} />
      )}
      {subTab === 'rosters' && (
        <AdminRostersTab
          key={`rosters-${composerTrigger?.tab === 'rosters' ? composerTrigger.nonce : 'base'}`}
          initialUploadOpen={composerTrigger?.tab === 'rosters'}
        />
      )}
      {subTab === 'library' && (
        <AdminLibraryTab
          key={`library-${composerTrigger?.tab === 'library' ? composerTrigger.nonce : 'base'}`}
          initialComposerOpen={composerTrigger?.tab === 'library'}
        />
      )}
      {subTab === 'kpis' && (
        <AdminKpisTab
          key={`kpis-${composerTrigger?.tab === 'kpis' ? composerTrigger.nonce : 'base'}`}
          initialComposerOpen={composerTrigger?.tab === 'kpis'}
        />
      )}
      {subTab === 'members' && allowedTabs.includes('members') && (
        <AdminMembersTab
          key={`members-${composerTrigger?.tab === 'members' ? composerTrigger.nonce : 'base'}`}
          initialInviteOpen={composerTrigger?.tab === 'members'}
        />
      )}
      {subTab === 'content' && allowedTabs.includes('content') && (
        <AdminMinistryContentTab />
      )}
      {subTab === 'sync' && allowedTabs.includes('sync') && <AdminSyncTab />}
    </motion.div>
  );
}
