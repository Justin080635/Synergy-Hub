import {
  canAccessUnitRostersAndKpis,
  getUnitName,
  isLeadershipRole,
} from './permissions.ts';
import {
  DAY_NAMES,
  SHORT_DAY_NAMES,
  computeDutyTimeLeftMs,
  computeNextOccurrence,
  formatCountdown,
  formatTime12Hour,
  isRehearsalSchedule,
  parseNumericProgress,
  parseTimeHHMM,
} from './schedule.ts';
import {
  SYNC_FALLBACK_MESSAGE,
  isUnansweredReply,
  normalizeSyncQuestion,
  tokenizeForRetrieval,
} from './syncRetrieval.ts';
import {
  ACTION_CATEGORY_LABELS,
  ACTION_SEVERITY_META,
  ACTION_STATUS_META,
  buildRecurringIssueThreads,
  canViewActionItem,
  formatRelativeAge,
  isActionItemOpen,
  sanitizeActionItemForViewer,
} from './actionPoints.ts';
import type {
  ActionItem,
  ActionItemSeverity,
  ActionItemStatus,
  KpiRecord,
  MinistryUnit,
  PackingTemplate,
  RosterEntry,
  RuleRecord,
  ServiceSchedule,
  SopRecord,
  SyncActionItemRow,
  SyncActionItemsBlock,
  SyncClarification,
  SyncContactBlock,
  SyncContextItem,
  SyncKpiBlock,
  SyncPackingBlock,
  SyncPersonDutyBlock,
  SyncReplyBlock,
  SyncScheduleBlock,
  SyncSourceRef,
  SyncStepItem,
  SyncStepsBlock,
  SyncStructuredReply,
  SyncWarningBlock,
  TaskItem,
  UnitSlug,
  UserProfile,
} from '../types/synergy.ts';

export const SYNC_MISSING_SOP_MESSAGE =
  "I couldn't find a setup SOP for that yet. Please check with your unit head.";

export const SYNC_STRUCTURED_SYSTEM_ADDITIONS =
  'Reply only in the required JSON schema. Prefer steps, packing, schedule and duty blocks over plain text. Follow SOP order exactly, add timing from the roster and service schedule, never skip safety steps, and never add steps that are not in the SOP. Keep each step under 20 words.';

export type SyncProcedureEventType =
  | 'sunday'
  | 'tuesday'
  | 'rehearsal'
  | 'teardown'
  | 'ambiguous'
  | null;

// ---------------------------------------------------------------------------
// Time Helpers (Count Back Concrete Timings from Setup Deadline)
// ---------------------------------------------------------------------------
function subtractMinutesFromHHMM(hhmm: string, deltaMinutes: number): string {
  const { hour, minute } = parseTimeHHMM(hhmm);
  let total = hour * 60 + minute - deltaMinutes;
  while (total < 0) total += 24 * 60;
  const h = Math.floor(total / 60) % 24;
  const m = total % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function condenseToMaxWords(text: string, maxWords = 19): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  const words = clean.split(' ');
  if (words.length <= maxWords) return clean;

  // First try tightening filler phrases while preserving every SOP fact verbatim
  const tightened = clean
    .replace(/\bthe baseline\s+/i, '')
    .replace(/\bis green\b/i, 'green')
    .replace(/\bwireless microphone\b/i, 'wireless mic')
    .replace(/\s+/g, ' ')
    .trim();
  const tightenedWords = tightened.split(' ');
  if (tightenedWords.length <= maxWords) return tightened;

  // Otherwise cut cleanly at the last natural clause boundary before maxWords
  const slice = tightenedWords.slice(0, maxWords).join(' ');
  const lastClauseBreak = Math.max(slice.lastIndexOf(';'), slice.lastIndexOf(','));
  if (lastClauseBreak >= Math.floor(slice.length * 0.55)) {
    return `${slice.slice(0, lastClauseBreak).replace(/[,;:\-]+$/, '').trim()}.`;
  }
  return `${slice.replace(/[,;:\-]+$/, '').trim()}.`;
}

export function detectProcedureEventType(question: string): SyncProcedureEventType {
  const q = normalizeSyncQuestion(question);
  const asksProcedure =
    /\b(how do i|how to|set up|setup|prepare|prep|ready|need for|run|close down|pack down|pack-down|teardown|strike|power up|soundcheck|checklist|steps|walk me through|procedure|sop)\b/.test(
      q,
    );

  if (!asksProcedure) return null;

  if (/\b(close down|pack down|pack-down|teardown|strike|after service|post service|post-service)\b/.test(q)) {
    return 'teardown';
  }
  if (/\b(rehearsal|rehearse|soundcheck|practice)\b/.test(q)) {
    return 'rehearsal';
  }
  if (/\b(tuesday|tue|believer|believers|equip|midweek)\b/.test(q)) {
    return 'tuesday';
  }
  if (/\b(sunday|sun|experience|weekend|saturday)\b/.test(q)) {
    return 'sunday';
  }

  // Generic setup question ("How do I set up?", "Setup steps?") -> ask one quick clarification
  if (/\b(set up|setup|prepare|prep|what do i need|get ready)\b/.test(q) && !/\b(when|where|time|venue|location)\b/.test(q)) {
    return 'ambiguous';
  }

  return null;
}

// ---------------------------------------------------------------------------
// Faithful Zero-Invention SOP Step Extractor
// ---------------------------------------------------------------------------
function deriveWhyItMatters(stepText: string, sopSummary: string): string {
  const lower = stepText.toLowerCase();
  if (/amp|amplifier|pa\b/.test(lower)) {
    return 'Prevents loud speaker pops and protects the main PA drivers.';
  }
  if (/multimeter|220v|240v|ground|earth|ac power|breaker/.test(lower)) {
    return 'Confirms clean, safe voltage and prevents ground-loop hum or shock hazards.';
  }
  if (/gaffer|walkway|tape/.test(lower)) {
    return 'Eliminates trip hazards across congregation walkways.';
  }
  if (/xlr|30cm|90-degree|separate/.test(lower)) {
    return 'Stops AC power interference from inducing buzz into stage audio lines.';
  }
  if (/aes50|sync lock|scene|template/.test(lower)) {
    return 'Locks digital stage box routing and recalls clean gain staging before rehearsal.';
  }
  if (/battery|batteries|wireless/.test(lower)) {
    return 'Prevents wireless mic dropouts during live worship and teaching.';
  }
  if (/spl|96 dba|78|82 dba/.test(lower)) {
    return 'Protects congregation hearing while keeping vocals clear and comfortable.';
  }
  if (/stream|lufs|headphones|stereo/.test(lower)) {
    return 'Ensures online viewers hear balanced audio with zero hum or distortion.';
  }
  if (/sign-off|sign off|hod|15 minutes/.test(lower)) {
    return 'Confirms full department readiness before sanctuary doors open.';
  }
  if (/over-under|coil|inventory|tech store|damaged/.test(lower)) {
    return 'Extends cable lifespan and keeps every item accounted for next service.';
  }
  if (/48khz|24-bit|sd card|backup|archive|naming/.test(lower)) {
    return 'Protects sermon masters from data loss and speeds up 24-hour publishing.';
  }
  return sopSummary.length <= 92 ? sopSummary : `${sopSummary.slice(0, 89).trim()}…`;
}

function isSafetyStep(stepText: string): boolean {
  return /\b(safety|ac power|breaker|amplifier|pa |multimeter|220v|240v|earth|ground|gaffer|walkway|trip|96 dba|spl|clearance|damaged)\b/i.test(
    stepText,
  );
}

export function extractSopStepsWithTimings(params: {
  sop: SopRecord;
  setupTimeHHMM: string;
  packingTimeHHMM?: string;
  eventKey: string;
}): SyncStepItem[] {
  const { sop, setupTimeHHMM, packingTimeHHMM, eventKey } = params;
  const rawLines = sop.extractedText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  // Faithfully preserve numbered/bulleted lines from the SOP only — never invent extra steps
  const parsedLines = rawLines
    .map((line) => line.replace(/^\d+[\.\)]\s+|^[-•*]\s+/, '').trim())
    .filter((line) => line.length >= 6);

  if (parsedLines.length === 0) return [];

  // Calculate counted-back times ending at setupTimeHHMM (for teardown, omit pre-setup times)
  const isTeardown = eventKey === 'teardown';
  const totalWindowMins = (() => {
    if (!packingTimeHHMM) return Math.min(75, parsedLines.length * 15);
    const s = parseTimeHHMM(setupTimeHHMM);
    const p = parseTimeHHMM(packingTimeHHMM);
    const diff = s.hour * 60 + s.minute - (p.hour * 60 + p.minute);
    return diff >= 20 && diff <= 180 ? diff : Math.min(75, parsedLines.length * 15);
  })();

  const stepInterval = parsedLines.length > 1 ? Math.floor(totalWindowMins / parsedLines.length) : 15;

  return parsedLines.map((rawStep, idx) => {
    const minsBeforeDeadline = (parsedLines.length - 1 - idx) * stepInterval;
    const stepTime = isTeardown
      ? idx === 0
        ? 'After dismissal'
        : undefined
      : formatTime12Hour(subtractMinutesFromHHMM(setupTimeHHMM, minsBeforeDeadline));

    return {
      id: `${sop.id}-${eventKey}-step-${idx + 1}`,
      number: idx + 1,
      text: condenseToMaxWords(rawStep, 19),
      time: stepTime,
      whyItMatters: deriveWhyItMatters(rawStep, sop.summary),
      sourceSopTitle: sop.title,
      sourceSopVersion: sop.version,
      sourceId: `sop:${sop.id}`,
      safety: isSafetyStep(rawStep),
    };
  });
}

// ---------------------------------------------------------------------------
// Incremental Streaming JSON Parser (Streams intro + blocks one by one!)
// ---------------------------------------------------------------------------
export interface ExtractedStreamProgress {
  intro: string | null;
  blocks: SyncReplyBlock[];
}

function readJsonStringAt(input: string, openQuoteIdx: number): { value: string; endIdx: number } | null {
  if (input[openQuoteIdx] !== '"') return null;
  let i = openQuoteIdx + 1;
  while (i < input.length) {
    const ch = input[i];
    if (ch === '\\') {
      i += 2;
      continue;
    }
    if (ch === '"') {
      try {
        const parsed = JSON.parse(input.slice(openQuoteIdx, i + 1)) as string;
        return { value: parsed, endIdx: i };
      } catch {
        return null;
      }
    }
    i += 1;
  }
  return null;
}

/**
 * Extracts completed `"intro"` and each completed `{...}` item in `"blocks": [...]`
 * from a partially streamed JSON response so UI cards render one by one as they arrive.
 */
export function extractCompletedSyncStreamParts(
  partialJson: string,
  validSourceIds?: Set<string>,
): ExtractedStreamProgress {
  let intro: string | null = null;
  const blocks: SyncReplyBlock[] = [];

  // 1. Extract completed "intro" string if present
  const introKeyMatch = /"intro"\s*:\s*/.exec(partialJson);
  if (introKeyMatch) {
    const startIdx = introKeyMatch.index + introKeyMatch[0].length;
    const parsedIntro = readJsonStringAt(partialJson, startIdx);
    if (parsedIntro) {
      intro = parsedIntro.value.trim();
    }
  }

  // 2. Extract each completed object inside "blocks": [ ... ]
  const blocksKeyMatch = /"blocks"\s*:\s*\[/.exec(partialJson);
  if (blocksKeyMatch) {
    let i = blocksKeyMatch.index + blocksKeyMatch[0].length;
    let inString = false;
    let escape = false;
    let depth = 0;
    let objStart = -1;

    while (i < partialJson.length) {
      const ch = partialJson[i];
      if (inString) {
        if (escape) {
          escape = false;
        } else if (ch === '\\') {
          escape = true;
        } else if (ch === '"') {
          inString = false;
        }
        i += 1;
        continue;
      }

      if (ch === '"') {
        inString = true;
      } else if (ch === '{') {
        if (depth === 0) objStart = i;
        depth += 1;
      } else if (ch === '}') {
        depth -= 1;
        if (depth === 0 && objStart >= 0) {
          const objSlice = partialJson.slice(objStart, i + 1);
          try {
            const rawObj = JSON.parse(objSlice) as Record<string, unknown>;
            const cleanBlock = sanitizeSyncBlock(rawObj, validSourceIds);
            if (cleanBlock) blocks.push(cleanBlock);
          } catch {
            // Incomplete or invalid object; skip gracefully
          }
          objStart = -1;
        }
      } else if (ch === ']' && depth === 0) {
        break;
      }
      i += 1;
    }
  }

  return { intro, blocks };
}

// ---------------------------------------------------------------------------
// Strict Sanitizer & Schema Normalizer for Gemini Structured JSON Output
// ---------------------------------------------------------------------------
function cleanStr(val: unknown, maxLen = 280): string {
  return typeof val === 'string' ? val.trim().slice(0, maxLen) : '';
}

function cleanOptionalSourceId(val: unknown, validSourceIds?: Set<string>): string | undefined {
  const id = cleanStr(val, 120);
  if (!id) return undefined;
  if (validSourceIds && !validSourceIds.has(id)) return undefined;
  return id;
}

export function sanitizeSyncBlock(
  raw: Record<string, unknown>,
  validSourceIds?: Set<string>,
): SyncReplyBlock | null {
  const type = cleanStr(raw.type, 32);
  const sourceId = cleanOptionalSourceId(raw.sourceId, validSourceIds);

  switch (type) {
    case 'steps': {
      const rawSteps = Array.isArray(raw.steps) ? raw.steps : [];
      const steps: SyncStepItem[] = rawSteps
        .slice(0, 12)
        .map((s, idx) => {
          const rec = (s && typeof s === 'object' ? s : {}) as Record<string, unknown>;
          const text = condenseToMaxWords(cleanStr(rec.text, 200), 20);
          if (!text) return null;
          return {
            id: cleanStr(rec.id, 80) || `step-${idx + 1}`,
            number: typeof rec.number === 'number' && rec.number > 0 ? Math.round(rec.number) : idx + 1,
            text,
            time: cleanStr(rec.time, 40) || undefined,
            whyItMatters: cleanStr(rec.whyItMatters, 160) || undefined,
            sourceSopTitle: cleanStr(rec.sourceSopTitle, 120) || cleanStr(raw.sourceSopTitle, 120) || undefined,
            sourceSopVersion: cleanStr(rec.sourceSopVersion, 24) || cleanStr(raw.sourceSopVersion, 24) || undefined,
            sourceId: cleanOptionalSourceId(rec.sourceId, validSourceIds) ?? sourceId,
            safety: Boolean(rec.safety) || isSafetyStep(text),
          };
        })
        .filter((s): s is NonNullable<typeof s> => s !== null);

      if (steps.length === 0) return null;
      return {
        type: 'steps',
        title: cleanStr(raw.title, 120) || 'Step-by-step checklist',
        eventLabel: cleanStr(raw.eventLabel, 80) || undefined,
        eventKey: cleanStr(raw.eventKey, 40) || undefined,
        sourceSopTitle: cleanStr(raw.sourceSopTitle, 120) || steps[0].sourceSopTitle,
        sourceSopVersion: cleanStr(raw.sourceSopVersion, 24) || steps[0].sourceSopVersion,
        sourceId,
        steps,
      };
    }

    case 'packing': {
      const items = Array.isArray(raw.items)
        ? raw.items
            .map((x) => cleanStr(x, 120))
            .filter(Boolean)
            .slice(0, 20)
        : [];
      if (items.length === 0) return null;
      return {
        type: 'packing',
        title: cleanStr(raw.title, 100) || 'Packing list',
        items,
        assignedTo: cleanStr(raw.assignedTo, 80) || 'Assigned member',
        packingTime: cleanStr(raw.packingTime, 40) || 'Check roster',
        packingVenue: cleanStr(raw.packingVenue, 140) || 'Tech Store',
        setupLocation: cleanStr(raw.setupLocation, 140) || undefined,
        sourceId,
      };
    }

    case 'schedule': {
      const rawItems = Array.isArray(raw.items) ? raw.items : [];
      const items = rawItems
        .slice(0, 6)
        .map((it) => {
          const rec = (it && typeof it === 'object' ? it : {}) as Record<string, unknown>;
          const label = cleanStr(rec.label, 80);
          const dayLabel = cleanStr(rec.dayLabel, 60);
          if (!label || !dayLabel) return null;
          return {
            label,
            dayLabel,
            targetIsoMs:
              typeof rec.targetIsoMs === 'number' && Number.isFinite(rec.targetIsoMs)
                ? rec.targetIsoMs
                : undefined,
            fallbackTimeLeft: cleanStr(rec.fallbackTimeLeft, 40) || undefined,
            location: cleanStr(rec.location, 120) || undefined,
            highlight: Boolean(rec.highlight),
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);
      if (items.length === 0) return null;
      return {
        type: 'schedule',
        title: cleanStr(raw.title, 100) || 'Upcoming schedule',
        items,
        sourceId,
      };
    }

    case 'person_duty': {
      const name = cleanStr(raw.name, 80);
      const dutyRole = cleanStr(raw.dutyRole, 120);
      if (!name && !dutyRole) return null;
      return {
        type: 'person_duty',
        name: name || 'Team Member',
        unitId: cleanStr(raw.unitId, 40) || undefined,
        unitName: cleanStr(raw.unitName, 60) || 'Technical Team',
        dutyRole: dutyRole || 'Scheduled Duty',
        serviceName: cleanStr(raw.serviceName, 80) || 'Upcoming Service',
        dateIso: cleanStr(raw.dateIso, 20),
        setupTime: cleanStr(raw.setupTime, 32),
        targetIsoMs:
          typeof raw.targetIsoMs === 'number' && Number.isFinite(raw.targetIsoMs)
            ? raw.targetIsoMs
            : undefined,
        fallbackTimeLeft: cleanStr(raw.fallbackTimeLeft, 40) || undefined,
        location: cleanStr(raw.location, 140) || 'Main Sanctuary',
        notes: cleanStr(raw.notes, 200) || undefined,
        sourceId,
      };
    }

    case 'kpi': {
      const title = cleanStr(raw.title, 120);
      const target = cleanStr(raw.target, 40);
      const currentValue = cleanStr(raw.currentValue, 40);
      if (!title) return null;
      const pct =
        typeof raw.percent === 'number' && Number.isFinite(raw.percent)
          ? Math.max(0, Math.min(100, Math.round(raw.percent)))
          : parseNumericProgress(currentValue, target);
      return {
        type: 'kpi',
        title,
        currentValue: currentValue || '0',
        target: target || '100%',
        percent: pct,
        period: cleanStr(raw.period, 40) || undefined,
        unitName: cleanStr(raw.unitName, 60) || undefined,
        ownerLevel: raw.ownerLevel === 'hod' ? 'hod' : 'unit',
        description: cleanStr(raw.description, 200) || undefined,
        sourceId,
      };
    }

    case 'contact': {
      const name = cleanStr(raw.name, 80);
      if (!name) return null;
      return {
        type: 'contact',
        name,
        roleLabel: cleanStr(raw.roleLabel, 60) || 'Unit Head',
        unitId: cleanStr(raw.unitId, 40) || undefined,
        unitName: cleanStr(raw.unitName, 60) || 'Technical Team',
        note: cleanStr(raw.note, 160) || undefined,
        messageText: cleanStr(raw.messageText, 180) || undefined,
        contactEmail: cleanStr(raw.contactEmail, 120) || undefined,
      };
    }

    case 'warning': {
      const body = cleanStr(raw.body, 260);
      if (!body) return null;
      return {
        type: 'warning',
        title: cleanStr(raw.title, 80) || 'Don’t miss this',
        body,
        sourceId,
      };
    }

    case 'action_items': {
      const rawItems = Array.isArray(raw.items) ? raw.items : [];
      const validStatuses = new Set<ActionItemStatus>([
        'new',
        'in_review',
        'planned',
        'done',
        'verified',
        'wont_do',
      ]);
      const validSeverities = new Set<ActionItemSeverity>(['low', 'medium', 'high']);
      const validUnits = new Set<UnitSlug>([
        'console',
        'maintenance-electrical',
        'audio-editing',
        'quality-control',
      ]);
      const items: SyncActionItemRow[] = rawItems
        .slice(0, 8)
        .map((it, idx) => {
          const rec = (it && typeof it === 'object' ? it : {}) as Record<string, unknown>;
          const text = cleanStr(rec.text, 220);
          if (!text) return null;
          const rawStatus = cleanStr(rec.status, 24) as ActionItemStatus;
          const rawSev = cleanStr(rec.severity, 16) as ActionItemSeverity;
          const rawUnit = cleanStr(rec.unitId, 32) as UnitSlug;
          return {
            id: cleanStr(rec.id, 80) || `act-${idx + 1}`,
            text,
            unitId: validUnits.has(rawUnit) ? rawUnit : 'console',
            unitName: cleanStr(rec.unitName, 60) || 'Technical Team',
            status: validStatuses.has(rawStatus) ? rawStatus : 'new',
            severity: validSeverities.has(rawSev) ? rawSev : 'medium',
            categoryLabel: cleanStr(rec.categoryLabel, 48) || 'Action point',
            equipmentTag: cleanStr(rec.equipmentTag, 80) || undefined,
            ownerName: cleanStr(rec.ownerName, 60) || undefined,
            dueDate: cleanStr(rec.dueDate, 20) || undefined,
            ageLabel: cleanStr(rec.ageLabel, 24) || 'Recent',
            repeatSummary: cleanStr(rec.repeatSummary, 160) || undefined,
            sourceId: cleanOptionalSourceId(rec.sourceId, validSourceIds) ?? sourceId,
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);
      if (items.length === 0) return null;
      return {
        type: 'action_items',
        title: cleanStr(raw.title, 100) || 'Action points',
        subtitle: cleanStr(raw.subtitle, 120) || undefined,
        items,
        sourceId,
      };
    }

    case 'text': {
      const body = cleanStr(raw.body, 600);
      if (!body) return null;
      return { type: 'text', body };
    }

    default:
      return null;
  }
}

export function structuredReplyToPlainText(reply: SyncStructuredReply): string {
  const parts: string[] = [];
  if (reply.intro) parts.push(reply.intro);
  for (const block of reply.blocks) {
    if (block.type === 'steps') {
      parts.push(
        `${block.title}:\n${block.steps
          .map((s) => `${s.number}. ${s.time ? `[${s.time}] ` : ''}${s.text}`)
          .join('\n')}`,
      );
    } else if (block.type === 'packing') {
      parts.push(
        `${block.title} (${block.assignedTo} · ${block.packingTime} at ${block.packingVenue}):\n${block.items.map((i) => `- ${i}`).join('\n')}`,
      );
    } else if (block.type === 'schedule') {
      parts.push(
        block.items.map((i) => `- ${i.label}: ${i.dayLabel}`).join('\n'),
      );
    } else if (block.type === 'person_duty') {
      parts.push(
        `${block.name} — ${block.dutyRole} (${block.unitName}) at ${block.location} by ${block.setupTime}.`,
      );
    } else if (block.type === 'kpi') {
      parts.push(`- ${block.title}: ${block.currentValue} / ${block.target} (${block.percent}%)`);
    } else if (block.type === 'contact') {
      parts.push(`Contact ${block.name} (${block.unitName}).`);
    } else if (block.type === 'warning') {
      parts.push(`Important: ${block.body}`);
    } else if (block.type === 'action_items') {
      parts.push(
        `${block.title}:\n${block.items
          .map(
            (i) =>
              `- [${ACTION_STATUS_META[i.status]?.label ?? i.status}] ${i.text}${i.repeatSummary ? ` (${i.repeatSummary})` : ''}`,
          )
          .join('\n')}`,
      );
    } else if (block.type === 'text') {
      parts.push(block.body);
    }
  }
  return parts.join('\n\n').trim() || SYNC_FALLBACK_MESSAGE;
}

export function normalizeSyncStructuredReply(
  raw: Record<string, unknown>,
  validSourceIds: Set<string>,
): SyncStructuredReply {
  const intro = cleanStr(raw.intro, 240);
  const rawBlocks = Array.isArray(raw.blocks) ? raw.blocks : [];
  const blocks = rawBlocks
    .slice(0, 8)
    .map((b) =>
      b && typeof b === 'object' ? sanitizeSyncBlock(b as Record<string, unknown>, validSourceIds) : null,
    )
    .filter((b): b is SyncReplyBlock => b !== null);

  const rawFollowUps = Array.isArray(raw.followUps) ? raw.followUps : [];
  const followUps = Array.from(
    new Set(rawFollowUps.map((f) => cleanStr(f, 52)).filter(Boolean)),
  ).slice(0, 4);

  let clarification: SyncClarification | null = null;
  if (raw.clarification && typeof raw.clarification === 'object') {
    const c = raw.clarification as Record<string, unknown>;
    const prompt = cleanStr(c.prompt, 160);
    const options = Array.isArray(c.options)
      ? c.options.map((o) => cleanStr(o, 40)).filter(Boolean).slice(0, 4)
      : [];
    if (prompt && options.length >= 2) {
      clarification = { prompt, options };
    }
  }

  const rawCited = Array.isArray(raw.citedSourceIds) ? raw.citedSourceIds : [];
  const blockSources = blocks
    .map((b) => ('sourceId' in b ? b.sourceId : undefined))
    .filter((id): id is string => Boolean(id));
  const citedSourceIds = Array.from(
    new Set(
      [...rawCited.map((id) => cleanStr(id, 120)), ...blockSources].filter((id) =>
        validSourceIds.has(id),
      ),
    ),
  ).slice(0, 5);

  const plainCheck = `${intro} ${blocks.map((b) => (b.type === 'text' ? b.body : '')).join(' ')}`.trim();
  const isMissingSop = /couldn't find a setup sop|could not find a setup sop/i.test(plainCheck);
  const unanswered =
    Boolean(raw.unanswered) ||
    isMissingSop ||
    (!clarification && isUnansweredReply(plainCheck || intro, citedSourceIds, Boolean(raw.unanswered)));

  if (unanswered) {
    const message = isMissingSop ? SYNC_MISSING_SOP_MESSAGE : SYNC_FALLBACK_MESSAGE;
    return {
      intro: message,
      blocks: [],
      followUps: ['Show my SOP', 'When and where is setup?'],
      clarification: null,
      citedSourceIds: [],
      unanswered: true,
    };
  }

  return {
    intro: intro || 'Here is what I found for you:',
    blocks,
    followUps,
    clarification,
    citedSourceIds,
    unanswered: false,
  };
}

// ---------------------------------------------------------------------------
// Share with Team Formatter (clean copy-ready checklist)
// ---------------------------------------------------------------------------
export function formatStepsForTeamShare(block: SyncStepsBlock, unitName: string): string {
  const header = `Synergy Hub · ${unitName} — ${block.title}`;
  const eventLine = block.eventLabel ? `Event: ${block.eventLabel}` : '';
  const sourceLine = block.sourceSopTitle
    ? `Source: ${block.sourceSopTitle}${block.sourceSopVersion ? ` (${block.sourceSopVersion})` : ''}`
    : '';

  const lines = block.steps.map((step) => {
    const timePrefix = step.time ? `[${step.time}] ` : '';
    const safetyTag = step.safety ? ' [SAFETY]' : '';
    return `${step.number}. ${timePrefix}${step.text}${safetyTag}`;
  });

  return [header, eventLine, '', ...lines, '', sourceLine]
    .filter((line, idx, arr) => !(line === '' && arr[idx - 1] === ''))
    .join('\n')
    .trim();
}

// ---------------------------------------------------------------------------
// Rich Structured Grounded Builders (Instant Lookups + SOP-Guided Flow)
// ---------------------------------------------------------------------------
export interface StructuredSyncBuildInput {
  question: string;
  profile: UserProfile;
  units: readonly MinistryUnit[];
  services: readonly ServiceSchedule[];
  rosterEntries: readonly RosterEntry[];
  sops: readonly SopRecord[];
  rules: readonly RuleRecord[];
  tasks: readonly TaskItem[];
  unitKpis: readonly KpiRecord[];
  hodKpis: readonly KpiRecord[];
  actionItems?: readonly ActionItem[];
  myAuthoredActionItemIds?: readonly string[];
  packingTemplates?: readonly PackingTemplate[];
  contextItems: readonly SyncContextItem[];
  sourceLookup: Record<string, SyncSourceRef>;
  now?: Date;
  hasHistory?: boolean;
}

function findServiceForEvent(
  services: readonly ServiceSchedule[],
  eventType: Exclude<SyncProcedureEventType, null | 'ambiguous'>,
): ServiceSchedule | null {
  const active = services.filter((s) => s.isActive);
  if (eventType === 'rehearsal') {
    return active.find((s) => isRehearsalSchedule(s)) ?? null;
  }
  if (eventType === 'tuesday') {
    return (
      active.find((s) => !isRehearsalSchedule(s) && (s.dayOfWeek === 2 || /tuesday|equip/i.test(s.name))) ??
      null
    );
  }
  // sunday or teardown defaults to main Sunday service
  return (
    active.find((s) => !isRehearsalSchedule(s) && (s.dayOfWeek === 0 || /experience|sunday/i.test(s.name))) ??
    active[0] ??
    null
  );
}

function findUnitSopForEvent(
  sops: readonly SopRecord[],
  unitId: string,
  eventType: Exclude<SyncProcedureEventType, null | 'ambiguous'>,
): SopRecord | null {
  if (eventType === 'teardown') {
    return (
      sops.find((s) => s.unitId === unitId && /teardown|pack-down|strike|close/i.test(`${s.title} ${s.summary}`)) ??
      sops.find((s) => s.unitId === 'all' && /teardown|pack-down|strike|close/i.test(`${s.title} ${s.summary}`)) ??
      null
    );
  }

  // Strictly match the user's own unit SOP (never borrow another unit's SOP!)
  const unitSops = sops.filter((s) => s.unitId === unitId);
  if (unitSops.length === 0) return null;

  if (eventType === 'rehearsal') {
    return (
      unitSops.find((s) => /rehearsal|soundcheck|sign-off|power|cabling|safety|capture/i.test(`${s.title} ${s.summary} ${s.extractedText}`)) ??
      unitSops[0]
    );
  }

  return unitSops[0];
}

function buildScheduleCard(
  services: readonly ServiceSchedule[],
  focusService: ServiceSchedule | null,
  setupLocation: string | undefined,
  now: Date,
): SyncScheduleBlock | null {
  const active = services.filter((s) => s.isActive);
  if (active.length === 0) return null;

  const target = focusService ?? active[0];
  const occ = computeNextOccurrence(target, now);
  const rehearsalSvc = active.find((s) => isRehearsalSchedule(s));
  const items: SyncScheduleBlock['items'] = [
    {
      label: `${target.name} setup deadline`,
      dayLabel: `${SHORT_DAY_NAMES[target.setupDayOfWeek]} · ${formatTime12Hour(target.setupTime)}`,
      targetIsoMs: occ.setupStartMs,
      fallbackTimeLeft: occ.setupInProgress
        ? 'Setup in progress'
        : formatCountdown(occ.msUntilSetup),
      location: setupLocation,
      highlight: true,
    },
  ];

  if (rehearsalSvc && rehearsalSvc.id !== target.id && target.dayOfWeek === 0) {
    const rehOcc = computeNextOccurrence(rehearsalSvc, now);
    items.push({
      label: rehearsalSvc.name,
      dayLabel: `${SHORT_DAY_NAMES[rehearsalSvc.dayOfWeek]} · ${formatTime12Hour(rehearsalSvc.startTime)}`,
      targetIsoMs: rehOcc.serviceStartMs,
      fallbackTimeLeft: formatCountdown(rehOcc.msUntilService),
    });
  }

  items.push({
    label: `${target.name} starts`,
    dayLabel: `${SHORT_DAY_NAMES[target.dayOfWeek]} · ${formatTime12Hour(target.startTime)}`,
    targetIsoMs: occ.serviceStartMs,
    fallbackTimeLeft: formatCountdown(occ.msUntilService),
  });

  return {
    type: 'schedule',
    title: `${target.name} timeline`,
    items,
    sourceId: `service:${target.id}`,
  };
}

function buildPersonDutyCard(
  entry: RosterEntry,
  units: readonly MinistryUnit[],
  now: Date,
): SyncPersonDutyBlock {
  const timeLeftMs = computeDutyTimeLeftMs(entry.date, entry.setupTime, now);
  return {
    type: 'person_duty',
    name: entry.assignedUserName,
    unitId: entry.unitId,
    unitName: getUnitName(entry.unitId, units),
    dutyRole: entry.dutyRole,
    serviceName: entry.serviceName,
    dateIso: entry.date,
    setupTime: formatTime12Hour(entry.setupTime),
    targetIsoMs: timeLeftMs !== null ? now.getTime() + timeLeftMs : undefined,
    fallbackTimeLeft:
      timeLeftMs === null
        ? undefined
        : timeLeftMs <= 0
          ? 'Setup in progress'
          : `${formatCountdown(timeLeftMs)} left`,
    location: entry.setupLocation,
    notes: entry.notes || undefined,
    sourceId: `roster:${entry.id}`,
  };
}

function buildPackingCard(entry: RosterEntry, title = 'Your packing list'): SyncPackingBlock {
  return {
    type: 'packing',
    title,
    items: entry.packingItems,
    assignedTo: entry.assignedUserName,
    packingTime: formatTime12Hour(entry.packingTime),
    packingVenue: entry.packingVenue,
    setupLocation: entry.setupLocation,
    sourceId: `roster:${entry.id}`,
  };
}

function buildKpiCard(kpi: KpiRecord, units: readonly MinistryUnit[]): SyncKpiBlock {
  return {
    type: 'kpi',
    title: kpi.title,
    currentValue: kpi.currentValue,
    target: kpi.target,
    percent: parseNumericProgress(kpi.currentValue, kpi.target),
    period: kpi.period,
    unitName: kpi.ownerLevel === 'hod' ? 'Department (HOD)' : getUnitName(kpi.unitId, units),
    ownerLevel: kpi.ownerLevel,
    description: kpi.description,
    sourceId: kpi.ownerLevel === 'hod' ? `hod_kpi:${kpi.id}` : `kpi:${kpi.id}`,
  };
}

/**
 * Builds an SOP-guided step-by-step structured reply directly from the user's unit SOP,
 * service schedule (Sunday / Tuesday / Rehearsal), and roster entry.
 * NEVER invents steps; flags missing SOP with the exact required message.
 */
export function buildSopGuidedStructuredReply(
  input: StructuredSyncBuildInput,
  eventType: Exclude<SyncProcedureEventType, null>,
): SyncStructuredReply {
  const { profile, units, services, rosterEntries, sops, now = new Date() } = input;
  const unitName = getUnitName(profile.unitId, units);

  // Ask ONE quick clarifying question when event type is unclear
  if (eventType === 'ambiguous') {
    return {
      intro: `Happy to walk you through ${unitName} setup step by step. Which event are you preparing for?`,
      blocks: [],
      followUps: [],
      clarification: {
        prompt: 'Pick the event so I can pull the exact schedule and deadlines:',
        options: ['Sunday', 'Tuesday', 'Rehearsal'],
      },
      citedSourceIds: [],
      unanswered: false,
    };
  }

  const targetService = findServiceForEvent(services, eventType);
  const setupTimeHHMM = targetService?.setupTime ?? (eventType === 'tuesday' ? '14:00' : '15:00');
  const eventLabel =
    eventType === 'teardown'
      ? 'Post-Service Teardown'
      : targetService
        ? `${targetService.name} (${DAY_NAMES[targetService.dayOfWeek]})`
        : eventType === 'tuesday'
          ? "Believer's Equip (Tuesday)"
          : eventType === 'rehearsal'
            ? 'Saturday Rehearsal'
            : 'The Experience (Sunday)';

  const matchingSop = findUnitSopForEvent(sops, profile.unitId, eventType);

  // Never invent steps if no SOP exists for this unit/event
  if (!matchingSop) {
    return {
      intro: SYNC_MISSING_SOP_MESSAGE,
      blocks: [],
      followUps: ['What should I pack?', 'When and where is setup?'],
      clarification: null,
      citedSourceIds: [],
      unanswered: true,
    };
  }

  // Match the user's own unit roster entry first (never pull rosters for unconfirmed members)
  const canReadUnitRosters = canAccessUnitRostersAndKpis(profile.role, profile.unitConfirmed);
  const myRoster = canReadUnitRosters
    ? rosterEntries.find(
        (r) => r.unitId === profile.unitId && r.assignedUserId === profile.uid,
      ) ??
      rosterEntries.find((r) => r.unitId === profile.unitId) ??
      rosterEntries.find((r) => r.assignedUserId === profile.uid) ??
      null
    : null;

  const steps = extractSopStepsWithTimings({
    sop: matchingSop,
    setupTimeHHMM,
    packingTimeHHMM: myRoster?.packingTime,
    eventKey: eventType,
  });

  if (steps.length === 0) {
    return {
      intro: SYNC_MISSING_SOP_MESSAGE,
      blocks: [],
      followUps: ['What should I pack?', 'When and where is setup?'],
      clarification: null,
      citedSourceIds: [],
      unanswered: true,
    };
  }

  const cited: string[] = [`sop:${matchingSop.id}`];
  const blocks: SyncReplyBlock[] = [];

  // 1. Faithful SOP Steps Card
  const stepsBlock: SyncStepsBlock = {
    type: 'steps',
    title:
      eventType === 'teardown'
        ? `${unitName} pack-down steps`
        : eventType === 'rehearsal'
          ? `${unitName} rehearsal checklist`
          : `${unitName} setup steps`,
    eventLabel,
    eventKey: eventType,
    sourceSopTitle: matchingSop.title,
    sourceSopVersion: matchingSop.version,
    sourceId: `sop:${matchingSop.id}`,
    steps,
  };
  blocks.push(stepsBlock);

  // 2. For rehearsal or packing-heavy prep, include the user's Packing Card too
  if (myRoster && myRoster.packingItems.length > 0 && eventType === 'rehearsal') {
    cited.push(`roster:${myRoster.id}`);
    blocks.push(buildPackingCard(myRoster, 'What to bring for rehearsal'));
  }

  // 3. Schedule Timeline Card with live time-left chips
  if (targetService && eventType !== 'teardown') {
    const schedCard = buildScheduleCard(services, targetService, myRoster?.setupLocation, now);
    if (schedCard) {
      cited.push(`service:${targetService.id}`);
      blocks.push(schedCard);
    }
  }

  // 4. Must-not-miss safety / deadline Warning Callout (grounded ONLY in the SOP steps!)
  const safetyStep = steps.find((s) => s.safety);
  if (safetyStep) {
    const warningBlock: SyncWarningBlock = {
      type: 'warning',
      title: 'Must not miss',
      body: `${safetyStep.text}${targetService && eventType !== 'teardown' ? ` Finish setup by ${DAY_NAMES[targetService.setupDayOfWeek]} ${formatTime12Hour(targetService.setupTime)}.` : ''}`,
      sourceId: `sop:${matchingSop.id}`,
    };
    blocks.push(warningBlock);
  }

  const followUps =
    eventType === 'rehearsal'
      ? ['What should I pack?', 'How do I set up for Sunday?', "Who's on setup?"]
      : eventType === 'tuesday'
        ? ['What should I pack?', 'How do I set up for Sunday?', 'What do I need for rehearsal?']
        : eventType === 'teardown'
          ? ['What should I pack?', 'When and where is setup?']
          : ['What should I pack?', 'Setup for Tuesday?', 'What do I need for rehearsal?'];

  const deadlineNote =
    targetService && eventType !== 'teardown'
      ? ` Setup deadline is ${DAY_NAMES[targetService.setupDayOfWeek]} by ${formatTime12Hour(targetService.setupTime)}.`
      : '';

  return {
    intro: `Here is your ${unitName} guide for ${eventLabel}, straight from ${matchingSop.title} (${matchingSop.version}).${deadlineNote}`,
    blocks,
    followUps,
    clarification: null,
    citedSourceIds: Array.from(new Set(cited)),
    unanswered: false,
  };
}

/**
 * Zero-AI-Call Instant Structured Lookup for simple factual queries
 * (packing, setup time, my duty, who is packing, KPIs, unit contact, and ambiguous setup clarification).
 * Strictly enforces RBAC; returns null for open-ended / SOP questions so Gemini streams them.
 */
export function tryStructuredInstantLookup(
  input: StructuredSyncBuildInput,
): SyncStructuredReply | null {
  const {
    question,
    profile,
    units,
    services,
    rosterEntries,
    unitKpis,
    hodKpis,
    contextItems,
    sourceLookup,
    now = new Date(),
    hasHistory = false,
  } = input;

  const q = normalizeSyncQuestion(question);
  if (!q || hasHistory || q.length > 100) return null;

  // 0. Action Points & Recurring Issues Instant Structured Lookup (strictly permission-scoped & anonymized)
  const actionItemsList = input.actionItems ?? [];
  const myAuthoredIds = input.myAuthoredActionItemIds ?? [];
  const asksActionHistory =
    /\b(come up before|came up before|happened before|seen before|raised before|recurring|repeat issue|repeat issues|before)\b/.test(
      q,
    ) && /\b(issue|issues|action|point|equalizer|eq|mic|hum|buzz|fault|problem|cable|amp|power|speaker|monitor|console|mixer|recorder|stream|broken)\b/.test(q);
  const asksOpenIssues =
    /\b(open|still open|pending|unresolved|waiting)\b/.test(q) &&
    /\b(issue|issues|action|actions|point|points|item|items|fault|faults|problem|problems)\b/.test(q);
  const asksRecurringDashboard =
    /\b(recurring|repeat|repeating)\b/.test(q) &&
    /\b(issue|issues|action|actions|point|points|problem|problems|fault|faults)\b/.test(q);

  if (asksActionHistory || asksOpenIssues || asksRecurringDashboard) {
    const isAdminOrHod = profile.role === 'admin' || profile.role === 'hod';

    // Detect if a specific unit was named in the question
    const mentionedUnit: UnitSlug | null = /\bconsole\b/.test(q)
      ? 'console'
      : /\b(maintenance|electrical|power)\b/.test(q)
        ? 'maintenance-electrical'
        : /\b(audio editing|editing|podcast|mastering)\b/.test(q)
          ? 'audio-editing'
          : /\b(quality control|qc|quality)\b/.test(q)
            ? 'quality-control'
            : null;

    // Strict permission boundary: members & unit heads cannot query another unit's issues
    if (mentionedUnit && !isAdminOrHod && profile.unitId !== mentionedUnit) {
      return {
        intro: SYNC_FALLBACK_MESSAGE,
        blocks: [],
        followUps: ['What issues are still open?', 'Has the equalizer issue come up before?'],
        clarification: null,
        citedSourceIds: [],
        unanswered: true,
      };
    }

    // Filter to items the viewer is allowed to see, and NEVER expose anonymous authors
    const visibleItems = actionItemsList
      .filter((item) => canViewActionItem(profile, item, myAuthoredIds))
      .map((item) => sanitizeActionItemForViewer(item, 'member'));

    const scopedItems = mentionedUnit
      ? visibleItems.filter((item) => item.unitId === mentionedUnit)
      : visibleItems;

    const recurringThreads = buildRecurringIssueThreads(scopedItems);
    const threadByKey = new Map(recurringThreads.map((t) => [t.threadId, t]));

    const toRow = (item: ActionItem): SyncActionItemRow => {
      const thread = threadByKey.get(item.linkedThreadId || item.id);
      return {
        id: item.id,
        text: item.text,
        unitId: item.unitId,
        unitName: getUnitName(item.unitId, units),
        status: item.status,
        severity: item.severity,
        categoryLabel: ACTION_CATEGORY_LABELS[item.category] ?? item.category,
        equipmentTag: item.equipmentTag || undefined,
        ownerName: item.ownerName || undefined,
        dueDate: item.dueDate || undefined,
        ageLabel: formatRelativeAge(item.createdAt, now),
        repeatSummary: thread?.timelineSummary,
        sourceId: `action:${item.id}`,
      };
    };

    if (asksActionHistory && !asksOpenIssues) {
      const genericHistoryWords = new Set([
        'has', 'have', 'had', 'issue', 'issues', 'problem', 'problems', 'come', 'came', 'up',
        'before', 'ever', 'happened', 'raised', 'seen', 'any', 'earlier', 'past', 'history',
        'recurring', 'repeat', 'repeating', 'times', 'been', 'action', 'point', 'points',
        'console', 'maintenance', 'electrical', 'audio', 'editing', 'quality', 'control',
      ]);
      const topicTokens = tokenizeForRetrieval(question).filter(
        (t) => !genericHistoryWords.has(t),
      );
      const expandedTokens = topicTokens.flatMap((t) =>
        t === 'eq' ? ['eq', 'equalizer'] : t === 'equalizer' ? ['equalizer', 'eq'] : [t],
      );

      const matchedItems =
        expandedTokens.length > 0
          ? scopedItems.filter((item) => {
              const hay = `${item.text} ${item.equipmentTag} ${(item.tags || []).join(' ')} ${item.resolutionNote || ''}`.toLowerCase();
              return expandedTokens.some((tok) => hay.includes(tok));
            })
          : recurringThreads.flatMap((t) => t.items);

      if (matchedItems.length === 0) {
        const topicLabel = topicTokens.length > 0 ? topicTokens.join(' ') : 'that issue';
        return {
          intro: `I didn't find any earlier reports matching "${topicLabel}" in the action points you can view.`,
          blocks: [],
          followUps: ['What issues are still open?', 'Show recurring issues'],
          clarification: null,
          citedSourceIds: [],
          unanswered: false,
        };
      }

      // Group matched items by thread to compute repeat count accurately
      const matchedThread = recurringThreads.find((t) =>
        t.items.some((ti) => matchedItems.some((m) => m.id === ti.id)),
      );
      const sortedMatched = [...matchedItems]
        .sort((a, b) => (b.eventDate || '').localeCompare(a.eventDate || ''))
        .slice(0, 5);
      const rows = sortedMatched.map(toRow);
      const countText = matchedThread
        ? `Yes — this came up ${matchedThread.count} times (${matchedThread.timelineSummary}).`
        : matchedItems.length >= 2
          ? `Yes — I found ${matchedItems.length} related reports in your visible history.`
          : `I found 1 earlier report matching that in your visible history.`;

      const block: SyncActionItemsBlock = {
        type: 'action_items',
        title: matchedThread?.equipmentTag
          ? `${matchedThread.equipmentTag} history`
          : 'Matching issue history',
        subtitle: matchedThread?.timelineSummary ?? `${matchedItems.length} report(s) found`,
        items: rows,
        sourceId: `action:${sortedMatched[0].id}`,
      };

      return {
        intro: countText,
        blocks: [block],
        followUps: ['What issues are still open?', 'Show my SOP'],
        clarification: null,
        citedSourceIds: sortedMatched
          .map((m) => `action:${m.id}`)
          .filter((id) => Boolean(sourceLookup[id])),
        unanswered: false,
      };
    }

    if (asksRecurringDashboard && !asksOpenIssues) {
      if (recurringThreads.length === 0) {
        return {
          intro: 'No recurring issues have been flagged in the action points you can view.',
          blocks: [],
          followUps: ['What issues are still open?'],
          clarification: null,
          citedSourceIds: [],
          unanswered: false,
        };
      }
      const latestPerThread = recurringThreads
        .slice(0, 5)
        .map((t) => t.items[t.items.length - 1]);
      const block: SyncActionItemsBlock = {
        type: 'action_items',
        title: mentionedUnit
          ? `Recurring issues · ${getUnitName(mentionedUnit, units)}`
          : 'Recurring issues',
        subtitle: `${recurringThreads.length} repeat thread${recurringThreads.length === 1 ? '' : 's'} tracked`,
        items: latestPerThread.map(toRow),
        sourceId: `action:${latestPerThread[0].id}`,
      };
      return {
        intro: `Here ${recurringThreads.length === 1 ? 'is 1 recurring issue' : `are ${recurringThreads.length} recurring issues`} in your scope:`,
        blocks: [block],
        followUps: ['What issues are still open?', 'Has the equalizer issue come up before?'],
        clarification: null,
        citedSourceIds: latestPerThread
          .map((m) => `action:${m.id}`)
          .filter((id) => Boolean(sourceLookup[id])),
        unanswered: false,
      };
    }

    // Open issues query ("What issues are still open for Console?")
    const openItems = scopedItems
      .filter((item) => isActionItemOpen(item.status))
      .sort(
        (a, b) =>
          ACTION_SEVERITY_META[b.severity].weight - ACTION_SEVERITY_META[a.severity].weight ||
          (b.eventDate || '').localeCompare(a.eventDate || ''),
      );

    const scopeLabel = mentionedUnit
      ? getUnitName(mentionedUnit, units)
      : isAdminOrHod
        ? 'all units'
        : getUnitName(profile.unitId, units);

    if (openItems.length === 0) {
      return {
        intro: `Nothing waiting for ${scopeLabel}. Great setup, team.`,
        blocks: [],
        followUps: ['Has the equalizer issue come up before?', 'When and where is setup?'],
        clarification: null,
        citedSourceIds: [],
        unanswered: false,
      };
    }

    const topOpen = openItems.slice(0, 6);
    const block: SyncActionItemsBlock = {
      type: 'action_items',
      title: `Open issues · ${scopeLabel}`,
      subtitle: `${openItems.length} open item${openItems.length === 1 ? '' : 's'} awaiting review or fix`,
      items: topOpen.map(toRow),
      sourceId: `action:${topOpen[0].id}`,
    };

    return {
      intro: `There ${openItems.length === 1 ? 'is 1 open issue' : `are ${openItems.length} open issues`} for ${scopeLabel}:`,
      blocks: [block],
      followUps: ['Has the equalizer issue come up before?', 'When and where is setup?'],
      clarification: null,
      citedSourceIds: topOpen
        .map((m) => `action:${m.id}`)
        .filter((id) => Boolean(sourceLookup[id])),
      unanswered: false,
    };
  }

  // Ambiguous setup question ("How do I set up?") -> immediate clarification chips
  const procType = detectProcedureEventType(question);
  if (procType === 'ambiguous') {
    return buildSopGuidedStructuredReply(input, 'ambiguous');
  }

  // Open-ended / SOP / procedural questions go to Gemini streaming (or preview SOP builder)
  const isOpenOrProcedure =
    procType !== null ||
    /\b(how|why|explain|troubleshoot|fix|issue|problem|steps|step|guide|walkthrough|procedure|protocol|sop|sops|manual|rule|rules|conduct|policy|dress|compare|summarize|help me|what if|feedback|hum|buzz|gain|eq|lufs)\b/.test(
      q,
    );
  if (isOpenOrProcedure) return null;

  const isLeader = isLeadershipRole(profile.role);
  const isAdminOrHod = profile.role === 'admin' || profile.role === 'hod';
  const canReadUnitData = canAccessUnitRostersAndKpis(profile.role, profile.unitConfirmed);
  const permittedRosters = canReadUnitData
    ? rosterEntries.filter(
        (e) => isAdminOrHod || e.assignedUserId === profile.uid || e.unitId === profile.unitId,
      )
    : [];
  const myRoster =
    permittedRosters.find(
      (e) => e.unitId === profile.unitId && e.assignedUserId === profile.uid,
    ) ??
    permittedRosters.find((e) => e.unitId === profile.unitId) ??
    permittedRosters.find((e) => e.assignedUserId === profile.uid) ??
    null;

  // 1. Strict HOD KPI check (zero leak for members!)
  if (/\bhod\b/.test(q) && /\b(kpi|kpis|target|targets|metric|metrics|goal|goals|score)\b/.test(q)) {
    if (!isLeader || hodKpis.length === 0) {
      return {
        intro: SYNC_FALLBACK_MESSAGE,
        blocks: [],
        followUps: ["What are my unit's KPIs?", 'What am I doing this week?'],
        clarification: null,
        citedSourceIds: [],
        unanswered: true,
      };
    }
    const visibleHod = hodKpis.filter((k) => !k.isArchived).slice(0, 4);
    return {
      intro: 'Here are the current HOD-level KPIs:',
      blocks: visibleHod.map((k) => buildKpiCard(k, units)),
      followUps: ["What are my unit's KPIs?", 'Which duties are unassigned?'],
      clarification: null,
      citedSourceIds: visibleHod.map((k) => `hod_kpi:${k.id}`),
      unanswered: false,
    };
  }

  // 2. Unassigned duties (leadership only)
  if (/\b(unassigned|missing|open duties|coverage)\b/.test(q)) {
    const cov = contextItems.find((i) => i.kind === 'unit_coverage');
    if (!isLeader || !cov) {
      return {
        intro: SYNC_FALLBACK_MESSAGE,
        blocks: [],
        followUps: ['What am I doing this week?', 'When and where is setup?'],
        clarification: null,
        citedSourceIds: [],
        unanswered: true,
      };
    }
    const ref = sourceLookup[cov.id];
    const bullets = ref?.detailBullets ?? [cov.content];
    return {
      intro: 'Here is the upcoming duty coverage status:',
      blocks: [
        {
          type: 'warning',
          title: ref?.detailTitle ?? 'Coverage check',
          body: bullets.join(' '),
          sourceId: cov.id,
        },
      ],
      followUps: ['Who is packing what?', 'When and where is setup?'],
      clarification: null,
      citedSourceIds: [cov.id],
      unanswered: false,
    };
  }

  // 3. Who is packing / Who's on setup?
  if (/\bwho\b/.test(q) && /\b(pack|packing|bringing|gear|setup|set up|serving|duty)\b/.test(q)) {
    if (permittedRosters.length === 0) return null;
    const top = permittedRosters.slice(0, 3);
    return {
      intro: 'Here is who is scheduled for packing and setup:',
      blocks: top.map((entry) => buildPersonDutyCard(entry, units, now)),
      followUps: ['What should I pack?', 'How do I set up for Sunday?', 'When and where is setup?'],
      clarification: null,
      citedSourceIds: top.map((e) => `roster:${e.id}`),
      unanswered: false,
    };
  }

  // 4. What should I pack?
  if (/\b(what should i pack|what am i packing|my packing|packing list|what to pack|what do i pack|show packing)\b/.test(q)) {
    const matchingTemplates = (input.packingTemplates ?? []).filter(
      (tpl) =>
        profile.role === 'admin' ||
        profile.role === 'hod' ||
        tpl.unitId === profile.unitId,
    );
    const activeTpl =
      matchingTemplates.find((tpl) => tpl.unitId === profile.unitId) ??
      matchingTemplates[0] ??
      null;

    if (activeTpl) {
      const blocks: SyncReplyBlock[] = [
        {
          type: 'packing',
          title: activeTpl.title,
          templateId: activeTpl.id,
          items: activeTpl.items.map(
            (it) =>
              `${it.quantity > 1 ? `${it.quantity}x ` : ''}${it.name}${it.container ? ` (${it.container})` : ''}`,
          ),
          assignedTo: myRoster?.assignedUserName || profile.displayName,
          packingTime: myRoster?.packingTime
            ? formatTime12Hour(myRoster.packingTime)
            : 'Check roster',
          packingVenue: myRoster?.packingVenue || 'Tech Store',
          setupLocation: myRoster?.setupLocation,
          doNotBring: activeTpl.doNotBring,
          rememberNotes: activeTpl.items
            .filter((it) => it.rememberNote.trim().length > 0)
            .map((it) => `${it.name}: ${it.rememberNote}`)
            .slice(0, 4),
          containers: Array.from(
            new Set(activeTpl.items.map((it) => it.container.trim()).filter(Boolean)),
          ),
          sourceId: `packing:${activeTpl.id}`,
        },
      ];
      if (myRoster) {
        blocks.push(buildPersonDutyCard(myRoster, units, now));
      }
      return {
        intro: `Here is "${activeTpl.title}" (${activeTpl.items.length} item${activeTpl.items.length === 1 ? '' : 's'}).`,
        blocks,
        followUps: ['How do I set up for Sunday?', 'Who is packing what?', 'When and where is setup?'],
        clarification: null,
        citedSourceIds: [
          `packing:${activeTpl.id}`,
          ...(myRoster ? [`roster:${myRoster.id}`] : []),
        ],
        unanswered: false,
      };
    }

    if (!myRoster) return null;
    const blocks: SyncReplyBlock[] = [
      buildPackingCard(myRoster, `${getUnitName(myRoster.unitId, units)} packing list`),
      buildPersonDutyCard(myRoster, units, now),
    ];
    return {
      intro: `You have ${myRoster.packingItems.length} item${myRoster.packingItems.length === 1 ? '' : 's'} to pack for ${myRoster.serviceName}.`,
      blocks,
      followUps: ['How do I set up for Sunday?', 'Who is packing what?', 'When and where is setup?'],
      clarification: null,
      citedSourceIds: [`roster:${myRoster.id}`],
      unanswered: false,
    };
  }

  // 5. What am I doing this week / My duty?
  if (/\b(what am i doing|my duty|my duties|my role|my shift|assigned to me|what is my duty)\b/.test(q)) {
    if (!canReadUnitData) {
      return {
        intro: 'Your unit head will confirm your spot shortly. Once confirmed, your duties and unit roster will appear here.',
        blocks: [],
        followUps: ['When is the next service?', 'Show my SOP'],
        clarification: null,
        citedSourceIds: [],
        unanswered: false,
      };
    }
    if (!myRoster) return null;
    const blocks: SyncReplyBlock[] = [buildPersonDutyCard(myRoster, units, now)];
    if (myRoster.packingItems.length > 0) {
      blocks.push(buildPackingCard(myRoster, 'Gear on your list'));
    }
    return {
      intro: `You're on ${myRoster.dutyRole} for ${myRoster.serviceName}.`,
      blocks,
      followUps: ['How do I set up for Sunday?', 'What should I pack?', 'What do I need for rehearsal?'],
      clarification: null,
      citedSourceIds: [`roster:${myRoster.id}`],
      unanswered: false,
    };
  }

  // 6. When and where is setup / next service?
  if (
    (/\b(setup|set up)\b/.test(q) && /\b(when|where|time|venue|location|what time|saturday)\b/.test(q)) ||
    /\b(next service|service time|what time is (church|service|the experience|believer)|when is (the next service|the experience|believer|church|service|rehearsal))\b/.test(
      q,
    )
  ) {
    const focusEvent = /\brehearsal\b/.test(q)
      ? findServiceForEvent(services, 'rehearsal')
      : /\b(tuesday|equip)\b/.test(q)
        ? findServiceForEvent(services, 'tuesday')
        : findServiceForEvent(services, 'sunday');
    const schedBlock = buildScheduleCard(services, focusEvent, myRoster?.setupLocation, now);
    if (!schedBlock) return null;
    const blocks: SyncReplyBlock[] = [schedBlock];
    const cited: string[] = schedBlock.sourceId ? [schedBlock.sourceId] : [];
    if (myRoster) {
      blocks.push(buildPersonDutyCard(myRoster, units, now));
      cited.push(`roster:${myRoster.id}`);
    }
    return {
      intro: 'Here are your live setup and service times (Africa/Lagos):',
      blocks,
      followUps: ['How do I set up for Sunday?', 'What should I pack?', 'Setup for Tuesday?'],
      clarification: null,
      citedSourceIds: Array.from(new Set(cited)),
      unanswered: false,
    };
  }

  // 7. Unit KPIs (strictly hidden until member unit is confirmed)
  if (/\b(my unit|unit'?s?|our)\b/.test(q) && /\b(kpi|kpis|target|targets|metric|metrics)\b/.test(q)) {
    if (!canReadUnitData) {
      return {
        intro: 'Your unit head will confirm your spot shortly. Once confirmed, your unit KPIs will appear here.',
        blocks: [],
        followUps: ['When is the next service?', 'Show my SOP'],
        clarification: null,
        citedSourceIds: [],
        unanswered: false,
      };
    }
    const visibleUnitKpis = unitKpis
      .filter((k) => !k.isArchived && (isAdminOrHod || k.unitId === profile.unitId))
      .slice(0, 4);
    if (visibleUnitKpis.length === 0) return null;
    return {
      intro: `Here are the active KPIs for ${getUnitName(profile.unitId, units)}:`,
      blocks: visibleUnitKpis.map((k) => buildKpiCard(k, units)),
      followUps: ['What am I doing this week?', 'How do I set up for Sunday?'],
      clarification: null,
      citedSourceIds: visibleUnitKpis.map((k) => `kpi:${k.id}`),
      unanswered: false,
    };
  }

  // 8. Contact / Unit Head lookup
  if (/\b(contact|unit head|who leads|lead|message|reach)\b/.test(q)) {
    const unit = units.find((u) => u.id === profile.unitId);
    if (!unit) return null;
    const contactBlock: SyncContactBlock = {
      type: 'contact',
      name: unit.leadName || `${unit.name} Lead`,
      roleLabel: 'Unit Head',
      unitId: unit.id,
      unitName: unit.name,
      note: `Default pickup: ${unit.packingVenueDefault}`,
      messageText: `Hi ${unit.leadName || 'Unit Head'}, quick question about ${unit.name} setup for upcoming service.`,
    };
    return {
      intro: `Here is your ${unit.name} lead contact:`,
      blocks: [contactBlock],
      followUps: ['When and where is setup?', 'What should I pack?'],
      clarification: null,
      citedSourceIds: [],
      unanswered: false,
    };
  }

  return null;
}

/**
 * Deterministic Grounded Structured Responder for preview mode (?autostart=1)
 * and unit testing. Strictly honors RBAC and never invents SOP steps.
 */
export function buildStructuredPreviewReply(
  input: StructuredSyncBuildInput,
): SyncStructuredReply {
  const { question, profile, units, sops, rules, now = new Date() } = input;

  // 1. Instant structured lookups first
  const instant = tryStructuredInstantLookup({ ...input, hasHistory: false });
  if (instant) return instant;

  // 2. SOP-guided step-by-step flow (Sunday, Tuesday, Rehearsal, Teardown, or Ambiguous)
  const procEvent = detectProcedureEventType(question);
  if (procEvent) {
    return buildSopGuidedStructuredReply(input, procEvent);
  }

  const q = normalizeSyncQuestion(question);
  const tokens = tokenizeForRetrieval(question);
  const isAdminOrHod = profile.role === 'admin' || profile.role === 'hod';

  // 3. Direct SOP query ("Show my SOP", "Console power up", etc.)
  const permittedSops = sops.filter(
    (s) => isAdminOrHod || s.unitId === 'all' || s.unitId === profile.unitId,
  );
  if (/\b(sop|sops|guide|procedure|power|console|cable|master|soundcheck|teardown|steps|workflow|check|checks)\b/.test(q)) {
    const ownSop =
      permittedSops.find((s) => s.unitId === profile.unitId) ??
      permittedSops[0] ??
      null;
    if (!ownSop) {
      return {
        intro: SYNC_MISSING_SOP_MESSAGE,
        blocks: [],
        followUps: ['What should I pack?', 'When and where is setup?'],
        clarification: null,
        citedSourceIds: [],
        unanswered: true,
      };
    }
    return buildSopGuidedStructuredReply(input, 'sunday');
  }

  // 4. Rules & Code of Conduct
  const permittedRules = rules.filter((r) => isAdminOrHod || r.isActive);
  if (/\b(rule|rules|conduct|policy|punctuality|late|48|hours|stewardship|dress)\b/.test(q)) {
    const matchedRule =
      permittedRules.find((r) =>
        tokens.some((t) => `${r.title} ${r.content}`.toLowerCase().includes(t)),
      ) ?? permittedRules[0];
    if (matchedRule) {
      return {
        intro: `From ${matchedRule.title} (${matchedRule.version}):`,
        blocks: [
          {
            type: 'warning',
            title: matchedRule.title,
            body: matchedRule.content,
            sourceId: `rule:${matchedRule.id}`,
          },
        ],
        followUps: ['How do I set up for Sunday?', 'When and where is setup?'],
        clarification: null,
        citedSourceIds: [`rule:${matchedRule.id}`],
        unanswered: false,
      };
    }
  }

  // 5. Contact / help fallback if asking who to talk to
  if (/\b(help|question|unit head|hod|admin)\b/.test(q)) {
    const unit = units.find((u) => u.id === profile.unitId);
    if (unit) {
      return {
        intro: `For anything outside the stored SOPs, reach out to your ${unit.name} lead:`,
        blocks: [
          {
            type: 'contact',
            name: unit.leadName || `${unit.name} Lead`,
            roleLabel: 'Unit Head',
            unitId: unit.id,
            unitName: unit.name,
            note: `Pickup bay: ${unit.packingVenueDefault}`,
            messageText: `Hi ${unit.leadName || 'Unit Head'}, I have a quick question about ${unit.name}.`,
          },
        ],
        followUps: ['How do I set up for Sunday?', 'What should I pack?'],
        clarification: null,
        citedSourceIds: [],
        unanswered: false,
      };
    }
  }

  // 6. Never guess — exact fallback
  void now;
  return {
    intro: SYNC_FALLBACK_MESSAGE,
    blocks: [],
    followUps: ['How do I set up for Sunday?', 'What should I pack?'],
    clarification: null,
    citedSourceIds: [],
    unanswered: true,
  };
}
