import type {
  AssignableUnitId,
  KpiRecord,
  MemberTrainingProgress,
  ShoutOutRecord,
  ShoutOutScope,
  ShoutOutTag,
  TrainingCompetency,
  TrainingLevel,
  TrainingShoutOutSuggestion,
  UnitSlug,
  UserProfile,
} from '../types/synergy';
import { isValidUnitSlug } from './permissions';

export const TRAINING_LEVEL_ORDER: readonly TrainingLevel[] = [
  'learning',
  'can_assist',
  'independent',
  'can_train',
] as const;

export const TRAINING_LEVEL_META: Record<
  TrainingLevel,
  {
    label: string;
    shortLabel: string;
    rank: number;
    percent: number;
    badgeClass: string;
    cellClass: string;
  }
> = {
  learning: {
    label: 'Learning',
    shortLabel: 'Learning',
    rank: 1,
    percent: 25,
    badgeClass: 'bg-[#F2F2EC] text-[#5C5C5C] border border-black/10',
    cellClass: 'bg-[#F2F2EC] text-[#5C5C5C] border-black/10',
  },
  can_assist: {
    label: 'Can assist',
    shortLabel: 'Assist',
    rank: 2,
    percent: 50,
    badgeClass: 'bg-[#FFF4CC] text-[#0A0A0A] border border-[#FFC20E]/60',
    cellClass: 'bg-[#FFF4CC] text-[#0A0A0A] border-[#FFC20E]/65',
  },
  independent: {
    label: 'Independent',
    shortLabel: 'Indep.',
    rank: 3,
    percent: 80,
    badgeClass: 'bg-[#DCFCE7] text-[#14532D] border border-[#86EFAC]',
    cellClass: 'bg-[#DCFCE7] text-[#14532D] border-[#86EFAC]',
  },
  can_train: {
    label: 'Can train',
    shortLabel: 'Trainer',
    rank: 4,
    percent: 100,
    badgeClass: 'bg-[#0A0A0A] text-[#FFC20E] border border-[#FFC20E]/60',
    cellClass: 'bg-[#0A0A0A] text-[#FFC20E] border-[#FFC20E]/55',
  },
};

export const SHOUT_OUT_TAGS: readonly Exclude<ShoutOutTag, ''>[] = [
  'Went above and beyond',
  'Great teamwork',
  'Calm under pressure',
  'Quick setup',
  'Helpful mentor',
  'Faithful service',
] as const;

export const DEFAULT_TRAINING_COMPETENCIES: readonly TrainingCompetency[] = [
  // Console Unit
  {
    id: 'comp-console-patch',
    unitId: 'console',
    title: 'Patch a channel & stage box',
    description:
      'Route stage-box inputs to FOH console channels with clean naming, phantom power checks, and color coding.',
    dutyRoleNames: ['FOH Engineer', 'Monitor Engineer', 'Assistant Operator'],
    sopId: 'sop-console-powerup',
    sopSection: 'FOH Console Power-Up & Scene Recall · §2',
    order: 1,
    isActive: true,
  },
  {
    id: 'comp-console-linecheck',
    unitId: 'console',
    title: 'Run a full FOH line check',
    description:
      'Set clean input gain staging, high-pass filters, and verify every vocal and band channel before worship rehearsal.',
    dutyRoleNames: ['FOH Engineer', 'Assistant Operator'],
    sopId: 'sop-console-powerup',
    sopSection: 'FOH Console Power-Up & Scene Recall · §4',
    order: 2,
    isActive: true,
  },
  {
    id: 'comp-console-feedback',
    unitId: 'console',
    title: 'Ring out microphone feedback',
    description:
      'Identify resonant frequencies on podium and vocal mics and apply surgical EQ cuts without thinning speech clarity.',
    dutyRoleNames: ['FOH Engineer', 'Monitor Engineer'],
    sopId: 'sop-console-powerup',
    sopSection: 'FOH Console Power-Up & Scene Recall · §4',
    order: 3,
    isActive: true,
  },
  {
    id: 'comp-console-broadcast',
    unitId: 'console',
    title: 'Manage monitor & broadcast sends',
    description:
      'Balance choir/musician monitor mixes and maintain a clean stereo broadcast bus feed for livestream.',
    dutyRoleNames: ['Monitor Engineer', 'Stream Operator'],
    sopId: 'sop-console-powerup',
    sopSection: 'FOH Console Power-Up & Scene Recall · §3',
    order: 4,
    isActive: true,
  },
  // Maintenance & Electrical Unit
  {
    id: 'comp-elec-power',
    unitId: 'maintenance-electrical',
    title: 'Safe AC distribution & earth check',
    description:
      'Measure 220V–240V AC stage drops with a digital multimeter, verify earth ground, and isolate clean audio power.',
    dutyRoleNames: ['Power Lead', 'Generator Lead'],
    sopId: 'sop-electrical-cabling',
    sopSection: 'Stage Power Safety & Cable Dressing · §1',
    order: 1,
    isActive: true,
  },
  {
    id: 'comp-elec-cabling',
    unitId: 'maintenance-electrical',
    title: 'Stage cabling & walkway dressing',
    description:
      'Separate XLR from AC lines by 30cm, cross at 90 degrees, and tape down all congregation aisle runs cleanly.',
    dutyRoleNames: ['Cable Runner', 'Power Lead'],
    sopId: 'sop-electrical-cabling',
    sopSection: 'Stage Power Safety & Cable Dressing · §2–3',
    order: 2,
    isActive: true,
  },
  {
    id: 'comp-elec-rf-battery',
    unitId: 'maintenance-electrical',
    title: 'Wireless RF & battery prep',
    description:
      'Load fresh cells in all wireless handheld/lapel transmitters, inspect antennas, and log battery inventory.',
    dutyRoleNames: ['Cable Runner', 'Equipment Steward'],
    sopId: 'sop-electrical-cabling',
    sopSection: 'Stage Power Safety & Cable Dressing · §4',
    order: 3,
    isActive: true,
  },
  {
    id: 'comp-elec-diagnostics',
    unitId: 'maintenance-electrical',
    title: 'Faulty cable & connector repair',
    description:
      'Diagnose intermittent XLR/TRS runs with a continuity tester and execute clean bench re-termination.',
    dutyRoleNames: ['Power Lead', 'Equipment Steward'],
    sopId: 'sop-all-teardown',
    sopSection: 'Post-Service Pack-Down & Inventory · §4',
    order: 4,
    isActive: true,
  },
  // Audio Editing Unit
  {
    id: 'comp-edit-capture',
    unitId: 'audio-editing',
    title: 'Multitrack capture & redundant backup',
    description:
      'Verify 48kHz / 24-bit routing, confirm simultaneous SD card backup, and run a 2-minute pre-service test record.',
    dutyRoleNames: ['Capture Lead', 'Editor'],
    sopId: 'sop-editing-mastering',
    sopSection: 'Sermon Multitrack Capture & Mastering · §1',
    order: 1,
    isActive: true,
  },
  {
    id: 'comp-edit-cleanup',
    unitId: 'audio-editing',
    title: 'Sermon noise cleanup & mastering',
    description:
      'Apply gentle de-noise, EQ, compression, and loudness normalization to hit -16 LUFS podcast / -14 LUFS video.',
    dutyRoleNames: ['Editor', 'Mastering Lead'],
    sopId: 'sop-editing-mastering',
    sopSection: 'Sermon Multitrack Capture & Mastering · §2',
    order: 2,
    isActive: true,
  },
  {
    id: 'comp-edit-archive',
    unitId: 'audio-editing',
    title: '24h archival naming & upload QC',
    description:
      'Export verified masters using YYYY-MM-DD_ServiceName_SpeakerName_Master.wav and upload within 24 hours.',
    dutyRoleNames: ['Editor', 'Capture Lead'],
    sopId: 'sop-editing-mastering',
    sopSection: 'Sermon Multitrack Capture & Mastering · §3–4',
    order: 3,
    isActive: true,
  },
  // Quality Control Unit
  {
    id: 'comp-qc-soundwalk',
    unitId: 'quality-control',
    title: 'Sanctuary SPL & clarity walk',
    description:
      'Walk front, mid-floor, and balcony during rehearsal to confirm even speech clarity and SPL under 96 dBA.',
    dutyRoleNames: ['Sound Tester', 'QC Lead'],
    sopId: 'sop-qc-soundcheck',
    sopSection: 'Pre-Service Sound & Broadcast QC · §1–2',
    order: 1,
    isActive: true,
  },
  {
    id: 'comp-qc-stream',
    unitId: 'quality-control',
    title: 'Livestream -14 LUFS loudness audit',
    description:
      'Monitor broadcast bus on closed-back headphones for stereo image, zero hum, and stable -14 LUFS loudness.',
    dutyRoleNames: ['Sound Tester', 'Line Checker'],
    sopId: 'sop-qc-soundcheck',
    sopSection: 'Pre-Service Sound & Broadcast QC · §3',
    order: 2,
    isActive: true,
  },
  {
    id: 'comp-qc-signoff',
    unitId: 'quality-control',
    title: '15-minute readiness clearance',
    description:
      'Audit all four unit checklists and issue final green sign-off to the HOD at least 15 minutes before doors open.',
    dutyRoleNames: ['Line Checker', 'Sound Tester'],
    sopId: 'sop-qc-soundcheck',
    sopSection: 'Pre-Service Sound & Broadcast QC · §4',
    order: 3,
    isActive: true,
  },
];

export function buildTrainingProgressId(userId: string, competencyId: string): string {
  return `${userId}__${competencyId}`;
}

export function isValidTrainingLevel(value: string): value is TrainingLevel {
  return (TRAINING_LEVEL_ORDER as readonly string[]).includes(value);
}

/**
 * Designated trainer: a confirmed member who already holds `can_train` on at least
 * one active competency inside the target unit.
 */
export function isDesignatedUnitTrainer(
  actor: Pick<UserProfile, 'uid' | 'role' | 'unitId' | 'unitConfirmed'>,
  targetUnitId: UnitSlug,
  progressRecords: readonly MemberTrainingProgress[],
): boolean {
  if (actor.role !== 'member') return false;
  if (actor.unitConfirmed === false) return false;
  if (actor.unitId !== targetUnitId) return false;
  return progressRecords.some(
    (rec) =>
      rec.userId === actor.uid &&
      rec.unitId === targetUnitId &&
      rec.level === 'can_train',
  );
}

/**
 * Mirrors Firestore training write rules:
 * - Admin & HOD: any unit
 * - Unit Head: strictly their own unit
 * - Designated Trainer (`can_train` in same unit): can assess teammates in their own unit
 *   (cannot self-promote own competencies to prevent self-certification).
 */
export function canEditMemberTraining(
  actor: Pick<UserProfile, 'uid' | 'role' | 'unitId' | 'unitConfirmed'>,
  targetUnitId: UnitSlug,
  targetMemberUid: string,
  progressRecords: readonly MemberTrainingProgress[],
): boolean {
  if (actor.role === 'admin' || actor.role === 'hod') return true;
  if (actor.role === 'unit_head') {
    return actor.unitId === targetUnitId;
  }
  if (actor.uid === targetMemberUid) return false;
  return isDesignatedUnitTrainer(actor, targetUnitId, progressRecords);
}

export function canViewTeamTrainingMatrix(
  actor: Pick<UserProfile, 'uid' | 'role' | 'unitId' | 'unitConfirmed'>,
  targetUnitId: UnitSlug,
  progressRecords: readonly MemberTrainingProgress[],
): boolean {
  if (actor.role === 'admin' || actor.role === 'hod') return true;
  if (actor.role === 'unit_head') return actor.unitId === targetUnitId;
  return isDesignatedUnitTrainer(actor, targetUnitId, progressRecords);
}

export interface MemberCompetencyDetail {
  competency: TrainingCompetency;
  progress: MemberTrainingProgress | null;
  level: TrainingLevel;
  percent: number;
  signOffRequested: boolean;
}

export interface MemberTrainingSummary {
  unitId: UnitSlug;
  items: MemberCompetencyDetail[];
  overallPercent: number;
  totalCompetencies: number;
  independentOrAboveCount: number;
  canTrainCount: number;
  pendingSignOffCount: number;
}

export function computeMemberTrainingSummary(
  userId: string,
  unitId: UnitSlug,
  competencies: readonly TrainingCompetency[],
  progressRecords: readonly MemberTrainingProgress[],
): MemberTrainingSummary {
  const unitComps = competencies
    .filter((c) => c.unitId === unitId && c.isActive)
    .sort((a, b) => a.order - b.order);

  const progressByCompId = new Map<string, MemberTrainingProgress>();
  for (const rec of progressRecords) {
    if (rec.userId === userId && rec.unitId === unitId) {
      progressByCompId.set(rec.competencyId, rec);
    }
  }

  const items: MemberCompetencyDetail[] = unitComps.map((competency) => {
    const progress = progressByCompId.get(competency.id) ?? null;
    const level: TrainingLevel = progress?.level ?? 'learning';
    return {
      competency,
      progress,
      level,
      percent: TRAINING_LEVEL_META[level].percent,
      signOffRequested: Boolean(progress?.signOffRequested),
    };
  });

  const totalCompetencies = items.length;
  const overallPercent =
    totalCompetencies === 0
      ? 0
      : Math.round(
          items.reduce((sum, item) => sum + item.percent, 0) / totalCompetencies,
        );
  const independentOrAboveCount = items.filter(
    (item) => item.level === 'independent' || item.level === 'can_train',
  ).length;
  const canTrainCount = items.filter((item) => item.level === 'can_train').length;
  const pendingSignOffCount = items.filter((item) => item.signOffRequested).length;

  return {
    unitId,
    items,
    overallPercent,
    totalCompetencies,
    independentOrAboveCount,
    canTrainCount,
    pendingSignOffCount,
  };
}

export interface RoleTrainingBadge {
  level: TrainingLevel;
  label: string;
  matchedCompetencyCount: number;
  readyForRole: boolean;
}

/**
 * Resolves a member's training level for a specific duty role inside SmartMemberPicker.
 * If multiple competencies map to that role, uses the lowest achieved level across
 * matched competencies (conservative readiness) or falls back to unit average if the
 * role has no explicit competency links.
 */
export function resolveMemberTrainingLevelForRole(
  userId: string,
  unitId: UnitSlug,
  dutyRoleName: string | undefined,
  competencies: readonly TrainingCompetency[],
  progressRecords: readonly MemberTrainingProgress[],
): RoleTrainingBadge | null {
  const unitComps = competencies.filter((c) => c.unitId === unitId && c.isActive);
  if (unitComps.length === 0) return null;

  const normalizedRole = (dutyRoleName ?? '').trim().toLowerCase();
  const matchedComps = normalizedRole
    ? unitComps.filter((c) =>
        c.dutyRoleNames.some((r) => {
          const rn = r.trim().toLowerCase();
          return (
            rn === normalizedRole ||
            rn.includes(normalizedRole) ||
            normalizedRole.includes(rn)
          );
        }),
      )
    : [];

  const targetComps = matchedComps.length > 0 ? matchedComps : unitComps;
  const progressByCompId = new Map<string, MemberTrainingProgress>();
  for (const rec of progressRecords) {
    if (rec.userId === userId && rec.unitId === unitId) {
      progressByCompId.set(rec.competencyId, rec);
    }
  }

  let lowestRank = 5;
  let lowestLevel: TrainingLevel = 'learning';
  for (const comp of targetComps) {
    const level: TrainingLevel = progressByCompId.get(comp.id)?.level ?? 'learning';
    const rank = TRAINING_LEVEL_META[level].rank;
    if (rank < lowestRank) {
      lowestRank = rank;
      lowestLevel = level;
    }
  }

  return {
    level: lowestLevel,
    label: TRAINING_LEVEL_META[lowestLevel].label,
    matchedCompetencyCount: matchedComps.length,
    readyForRole: lowestLevel === 'independent' || lowestLevel === 'can_train',
  };
}

export interface TeamTrainingMatrixRow {
  member: UserProfile;
  cells: Array<{
    competencyId: string;
    level: TrainingLevel;
    progress: MemberTrainingProgress | null;
    signOffRequested: boolean;
  }>;
  overallPercent: number;
  independentCount: number;
}

export interface TeamTrainingGap {
  competency: TrainingCompetency;
  readyCount: number;
  totalMembers: number;
  pendingRequests: number;
}

export interface TeamTrainingMatrix {
  unitId: UnitSlug;
  competencies: TrainingCompetency[];
  rows: TeamTrainingMatrixRow[];
  gaps: TeamTrainingGap[];
  pendingSignOffCount: number;
  unitReadinessPercent: number;
}

export function buildTeamTrainingMatrix(
  unitId: UnitSlug,
  members: readonly UserProfile[],
  competencies: readonly TrainingCompetency[],
  progressRecords: readonly MemberTrainingProgress[],
): TeamTrainingMatrix {
  const unitComps = competencies
    .filter((c) => c.unitId === unitId && c.isActive)
    .sort((a, b) => a.order - b.order);

  const unitMembers = members
    .filter(
      (m) =>
        m.isActive &&
        m.unitId === unitId &&
        (m.role === 'member' || m.role === 'unit_head'),
    )
    .sort((a, b) => a.displayName.localeCompare(b.displayName));

  const progressMap = new Map<string, MemberTrainingProgress>();
  for (const rec of progressRecords) {
    if (rec.unitId === unitId) {
      progressMap.set(buildTrainingProgressId(rec.userId, rec.competencyId), rec);
    }
  }

  let pendingSignOffCount = 0;

  const rows: TeamTrainingMatrixRow[] = unitMembers.map((member) => {
    const cells = unitComps.map((comp) => {
      const progress =
        progressMap.get(buildTrainingProgressId(member.uid, comp.id)) ?? null;
      const level: TrainingLevel = progress?.level ?? 'learning';
      const signOffRequested = Boolean(progress?.signOffRequested);
      if (signOffRequested) pendingSignOffCount += 1;
      return {
        competencyId: comp.id,
        level,
        progress,
        signOffRequested,
      };
    });

    const overallPercent =
      cells.length === 0
        ? 0
        : Math.round(
            cells.reduce(
              (sum, cell) => sum + TRAINING_LEVEL_META[cell.level].percent,
              0,
            ) / cells.length,
          );
    const independentCount = cells.filter(
      (c) => c.level === 'independent' || c.level === 'can_train',
    ).length;

    return {
      member,
      cells,
      overallPercent,
      independentCount,
    };
  });

  const gaps: TeamTrainingGap[] = unitComps
    .map((comp) => {
      let readyCount = 0;
      let pendingRequests = 0;
      for (const row of rows) {
        const cell = row.cells.find((c) => c.competencyId === comp.id);
        if (cell && (cell.level === 'independent' || cell.level === 'can_train')) {
          readyCount += 1;
        }
        if (cell?.signOffRequested) {
          pendingRequests += 1;
        }
      }
      return {
        competency: comp,
        readyCount,
        totalMembers: rows.length,
        pendingRequests,
      };
    })
    .sort((a, b) => a.readyCount - b.readyCount);

  const totalCells = rows.length * unitComps.length;
  const readyCells = rows.reduce((sum, row) => sum + row.independentCount, 0);
  const unitReadinessPercent =
    totalCells === 0 ? 0 : Math.round((readyCells / totalCells) * 100);

  return {
    unitId,
    competencies: unitComps,
    rows,
    gaps,
    pendingSignOffCount,
    unitReadinessPercent,
  };
}

/**
 * Feeds training milestone progress directly into a unit's training KPI
 * (matching KPIs whose title mentions "training" or "competenc" or "certif").
 */
export function applyTrainingReadinessToUnitKpis(
  unitKpis: readonly KpiRecord[],
  unitId: UnitSlug,
  unitReadinessPercent: number,
  nowIso: string = new Date().toISOString(),
): { updatedKpis: KpiRecord[]; changedKpiId: string | null } {
  let changedKpiId: string | null = null;
  const updatedKpis = unitKpis.map((kpi) => {
    if (
      kpi.ownerLevel === 'unit' &&
      kpi.unitId === unitId &&
      !kpi.isArchived &&
      /train|competenc|skill|certif/i.test(kpi.title)
    ) {
      changedKpiId = kpi.id;
      const clamped = Math.max(0, Math.min(100, Math.round(unitReadinessPercent)));
      return {
        ...kpi,
        currentValue: `${clamped}%`,
        updatedAt: nowIso,
      };
    }
    return kpi;
  });
  return { updatedKpis, changedKpiId };
}

/**
 * Triggers a friendly shout-out suggestion to the leader whenever a member
 * advances to `independent` or `can_train` on a competency.
 */
export function buildShoutOutSuggestionForMilestone(params: {
  member: Pick<UserProfile, 'uid' | 'displayName' | 'photoURL'>;
  unitId: UnitSlug;
  competency: Pick<TrainingCompetency, 'id' | 'title'>;
  previousLevel: TrainingLevel;
  nextLevel: TrainingLevel;
  nowIso?: string;
}): TrainingShoutOutSuggestion | null {
  const { member, unitId, competency, previousLevel, nextLevel } = params;
  const prevRank = TRAINING_LEVEL_META[previousLevel].rank;
  const nextRank = TRAINING_LEVEL_META[nextLevel].rank;
  if (nextRank <= prevRank) return null;
  if (nextLevel !== 'independent' && nextLevel !== 'can_train') return null;

  const isTrainer = nextLevel === 'can_train';
  return {
    id: `suggest_${member.uid}_${competency.id}_${nextLevel}`,
    memberUid: member.uid,
    memberName: member.displayName,
    memberPhotoURL: member.photoURL || '',
    unitId,
    competencyTitle: competency.title,
    newLevel: nextLevel,
    suggestedMessage: isTrainer
      ? `${member.displayName} is now certified to train others on "${competency.title}". Thank you for investing in the team!`
      : `${member.displayName} reached Independent level on "${competency.title}"! Grateful for your steady growth and excellence.`,
    suggestedTag: isTrainer ? 'Helpful mentor' : 'Went above and beyond',
    createdAtIso: params.nowIso ?? new Date().toISOString(),
  };
}

// ---------------------------------------------------------------------------
// Shout-Outs (recognition only — strictly NO leaderboards or rankings)
// ---------------------------------------------------------------------------

export function canReadShoutOut(
  actor: Pick<UserProfile, 'role' | 'unitId' | 'unitConfirmed'>,
  shoutOut: Pick<ShoutOutRecord, 'scope' | 'unitId'>,
): boolean {
  if (actor.role === 'admin' || actor.role === 'hod') return true;
  if (shoutOut.scope === 'department') return true;
  if (!actor.unitId || !isValidUnitSlug(actor.unitId)) return false;
  if (actor.role === 'unit_head') return actor.unitId === shoutOut.unitId;
  return actor.unitConfirmed !== false && actor.unitId === shoutOut.unitId;
}

export function canFeatureShoutOut(
  actor: Pick<UserProfile, 'role' | 'unitId'>,
  shoutOut: Pick<ShoutOutRecord, 'unitId' | 'scope'>,
): boolean {
  if (actor.role === 'admin' || actor.role === 'hod') return true;
  if (actor.role === 'unit_head') {
    return Boolean(actor.unitId) && actor.unitId === shoutOut.unitId;
  }
  return false;
}

export function canDeleteShoutOut(
  actor: Pick<UserProfile, 'uid' | 'role' | 'unitId'>,
  shoutOut: Pick<ShoutOutRecord, 'unitId' | 'senderUserId'>,
): boolean {
  if (actor.role === 'admin' || actor.role === 'hod') return true;
  if (actor.role === 'unit_head') {
    return Boolean(actor.unitId) && actor.unitId === shoutOut.unitId;
  }
  return false;
}

export function toggleShoutOutThumbsUp(
  shoutOut: ShoutOutRecord,
  userId: string,
): ShoutOutRecord {
  const existing = Array.isArray(shoutOut.likedByUserIds)
    ? shoutOut.likedByUserIds
    : [];
  const alreadyLiked = existing.includes(userId);
  const nextLikes = alreadyLiked
    ? existing.filter((id) => id !== userId)
    : [...existing, userId].slice(0, 200);
  return {
    ...shoutOut,
    likedByUserIds: nextLikes,
  };
}

export function filterShoutOutsByFeed(
  shoutOuts: readonly ShoutOutRecord[],
  feed: 'all' | 'unit' | 'department',
  viewerUnitId: AssignableUnitId,
): ShoutOutRecord[] {
  const filtered = shoutOuts.filter((s) => {
    if (feed === 'department') return s.scope === 'department';
    if (feed === 'unit') {
      return Boolean(viewerUnitId) && s.unitId === viewerUnitId;
    }
    return true;
  });

  // Featured items first, then newest first — never ranked by like count (no leaderboards)
  return [...filtered].sort((a, b) => {
    if (a.featured !== b.featured) return a.featured ? -1 : 1;
    const aMs = typeof a.createdAt === 'string' ? Date.parse(a.createdAt) || 0 : 0;
    const bMs = typeof b.createdAt === 'string' ? Date.parse(b.createdAt) || 0 : 0;
    return bMs - aMs;
  });
}

export function isValidShoutOutScope(value: string): value is ShoutOutScope {
  return value === 'unit' || value === 'department';
}
