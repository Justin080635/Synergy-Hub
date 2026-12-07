import type { UserRole } from '../types/synergy';

export type SyncThemeKey =
  | 'console'
  | 'maintenance-electrical'
  | 'audio-editing'
  | 'quality-control'
  | 'leadership';

export const SYNC_SLOW_PHRASE = 'Taking a little longer than usual. Hang tight.';
export const SYNC_PHRASE_INTERVAL_MS = 1700;
export const SYNC_SLOW_THRESHOLD_MS = 8000;

export const SYNC_PHRASE_POOLS: Record<SyncThemeKey, readonly string[]> = {
  console: [
    'Riding the faders...',
    'Checking levels on your question...',
    'Finding the right channel...',
    'Balancing the mix...',
    'Patching into the console notes...',
    'Dialing in the monitor bus...',
  ],
  'maintenance-electrical': [
    'Tracing the circuit...',
    'Powering up the answer...',
    'Checking connections...',
    'Sending a current through the roster...',
    'Testing the continuity...',
    'Inspecting the power rack...',
  ],
  'audio-editing': [
    'Scrubbing the timeline...',
    'Trimming the answer...',
    'Lining up the cuts...',
    'Rendering your reply...',
    'Normalizing the audio notes...',
    'Syncing the session markers...',
  ],
  'quality-control': [
    'Double-checking the details...',
    'Scanning the SOPs...',
    'Verifying everything lines up...',
    'Signing off on this answer...',
    'Running the pre-service check...',
    'Confirming every checklist item...',
  ],
  leadership: [
    'Gathering the roster...',
    'Reading the SOPs for you...',
    'Piecing it together...',
    'Almost ready...',
    'Checking across the schedule...',
    'Pulling the latest team details...',
  ],
};

/**
 * Resolves which Sync visual & phrase theme applies to the signed-in user.
 * Admin, HOD, and unassigned users get the default Synergy leadership mark & phrases;
 * unit members and unit heads get their specific unit's Sync experience.
 */
export function resolveSyncThemeKey(
  unitId: string | null | undefined,
  role?: UserRole | null,
): SyncThemeKey {
  if (role === 'admin' || role === 'hod' || !unitId) {
    return 'leadership';
  }
  switch (unitId) {
    case 'console':
    case 'maintenance-electrical':
    case 'audio-editing':
    case 'quality-control':
      return unitId;
    default:
      return 'leadership';
  }
}

/**
 * Returns a context-aware opening status phrase when the user's question
 * references packing, setup, roster, SOPs, rules, or KPIs.
 */
export function getContextAwareLeadPhrase(question: string): string | null {
  const q = question.toLowerCase();

  if (/\b(pack|packing|gear|kit|bring|carry|cables?|equipment|bag)\b/.test(q)) {
    return 'Looking through the packing list...';
  }
  if (/\b(setup|set up|saturday|venue|location|call time|arrive|arrival)\b/.test(q)) {
    return "Checking Saturday's setup time...";
  }
  if (/\b(kpis?|targets?|metrics?|scores?|goals?|performance)\b/.test(q)) {
    return 'Checking your unit KPIs...';
  }
  if (/\b(sops?|manuals?|guides?|procedures?|how do|steps?|protocols?|rules?|conduct|policy)\b/.test(q)) {
    return 'Searching the SOPs and rules...';
  }
  if (/\b(rosters?|duty|duties|schedules?|shifts?|services?|assigned|unassigned|who)\b/.test(q)) {
    return 'Checking the upcoming roster...';
  }
  return null;
}

/**
 * Builds a deterministic, non-repeating phrase queue for a Sync thinking cycle.
 * Guarantees no two adjacent phrases are identical (including wrap-around).
 */
export function buildSyncStatusPhraseQueue(
  unitId: string | null | undefined,
  role: UserRole | null | undefined,
  question: string,
  rotationOffset = 0,
): string[] {
  const themeKey = resolveSyncThemeKey(unitId, role);
  const pool = SYNC_PHRASE_POOLS[themeKey];
  const offset = ((rotationOffset % pool.length) + pool.length) % pool.length;
  const rotated = [...pool.slice(offset), ...pool.slice(0, offset)];

  const lead = getContextAwareLeadPhrase(question);
  const combined = lead ? [lead, ...rotated.filter((p) => p !== lead)] : rotated;

  // Deduplicate adjacent entries just in case
  const safe: string[] = [];
  for (const phrase of combined) {
    if (safe.length === 0 || safe[safe.length - 1] !== phrase) {
      safe.push(phrase);
    }
  }
  return safe;
}

/**
 * Computes the next phrase index ensuring it never equals the previous index
 * when the queue has at least 2 entries.
 */
export function getNextPhraseIndex(currentIndex: number, queueLength: number): number {
  if (queueLength <= 1) return 0;
  return (currentIndex + 1) % queueLength;
}
