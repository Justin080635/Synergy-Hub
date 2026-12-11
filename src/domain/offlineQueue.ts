import type {
  OfflineConflictWarning,
  OfflineQueuedAction,
  RosterEntry,
} from '../types/synergy';

export const OFFLINE_QUEUE_STORAGE_PREFIX = 'synergy_offline_queue_v1_';
export const OFFLINE_SAVED_INDICATOR_COPY =
  "Saved on your phone. Will sync when you're online";

function queueKey(uid: string): string {
  return `${OFFLINE_QUEUE_STORAGE_PREFIX}${uid}`;
}

export function readOfflineQueue(uid: string | undefined): OfflineQueuedAction[] {
  if (typeof window === 'undefined' || !uid) return [];
  try {
    const raw = window.localStorage.getItem(queueKey(uid));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is OfflineQueuedAction =>
        Boolean(item && typeof item === 'object' && typeof item.id === 'string' && item.uid === uid),
    );
  } catch {
    return [];
  }
}

export function writeOfflineQueue(
  uid: string | undefined,
  queue: readonly OfflineQueuedAction[],
): void {
  if (typeof window === 'undefined' || !uid) return;
  try {
    if (queue.length === 0) {
      window.localStorage.removeItem(queueKey(uid));
      return;
    }
    window.localStorage.setItem(queueKey(uid), JSON.stringify(queue.slice(-100)));
  } catch {
    // Storage quota full — keep in-memory state intact
  }
}

export function clearOfflineQueue(uid: string | undefined): void {
  if (typeof window === 'undefined' || !uid) return;
  try {
    window.localStorage.removeItem(queueKey(uid));
  } catch {
    // Non-fatal
  }
}

/**
 * Latest-edit-wins queue merging for personal items (checklist ticks, availability changes,
 * check-ins) and roster updates targeting the same entityKey so reconnecting applies only
 * the most recent user intent cleanly without duplicate writes.
 */
export function enqueueActionLatestWins(
  existing: readonly OfflineQueuedAction[],
  incoming: OfflineQueuedAction,
): OfflineQueuedAction[] {
  const isPersonalLatestWins =
    incoming.type === 'checklist_toggle' ||
    incoming.type === 'availability_save' ||
    incoming.type === 'attendance_checkin' ||
    incoming.type === 'duty_checklist_update' ||
    incoming.type === 'timestamp_session_save' ||
    incoming.type === 'recording_pipeline_update';

  if (isPersonalLatestWins) {
    const filtered = existing.filter(
      (item) => !(item.type === incoming.type && item.entityKey === incoming.entityKey),
    );
    return [...filtered, incoming].sort((a, b) => a.createdAtMs - b.createdAtMs);
  }

  if (incoming.type === 'roster_update') {
    const prev = existing.find(
      (item) => item.type === 'roster_update' && item.entityKey === incoming.entityKey,
    );
    // Preserve the earliest baseUpdatedAtMs so conflict checks still compare against
    // the version the leader originally saw before going offline.
    const mergedIncoming: OfflineQueuedAction = prev
      ? {
          ...incoming,
          baseUpdatedAtMs: prev.baseUpdatedAtMs ?? incoming.baseUpdatedAtMs,
        }
      : incoming;
    const filtered = existing.filter(
      (item) => !(item.type === 'roster_update' && item.entityKey === incoming.entityKey),
    );
    return [...filtered, mergedIncoming].sort((a, b) => a.createdAtMs - b.createdAtMs);
  }

  // Report drafts can also collapse per entityKey (same unit + date + service)
  const filtered = existing.filter(
    (item) => !(item.type === incoming.type && item.entityKey === incoming.entityKey),
  );
  return [...filtered, incoming].sort((a, b) => a.createdAtMs - b.createdAtMs);
}

export function parseTimestampMs(raw: unknown): number {
  if (!raw) return 0;
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (typeof raw === 'string') {
    const parsed = Date.parse(raw);
    return Number.isNaN(parsed) ? 0 : parsed;
  }
  if (typeof raw === 'object') {
    const obj = raw as { toMillis?: () => number; seconds?: number };
    if (typeof obj.toMillis === 'function') {
      try {
        return obj.toMillis();
      } catch {
        return 0;
      }
    }
    if (typeof obj.seconds === 'number') {
      return obj.seconds * 1000;
    }
  }
  return 0;
}

/**
 * Checks whether a queued leader roster change conflicts with a newer server version.
 * Returns an OfflineConflictWarning when the server entry was modified after the
 * leader went offline with different assignment/details.
 */
export function detectRosterConflict(
  queuedAction: OfflineQueuedAction,
  serverEntry: RosterEntry | null | undefined,
): OfflineConflictWarning | null {
  if (queuedAction.type !== 'roster_update' || !serverEntry) return null;
  const baseMs = queuedAction.baseUpdatedAtMs ?? 0;
  if (baseMs <= 0) return null;

  const remoteMs = parseTimestampMs(serverEntry.updatedAt);
  if (remoteMs <= baseMs) return null;

  const payload = queuedAction.payload as Partial<RosterEntry>;
  const assigneeChanged =
    (payload.assignedUserId ?? '') !== (serverEntry.assignedUserId ?? '') ||
    (payload.dutyRole ?? '') !== (serverEntry.dutyRole ?? '') ||
    (payload.setupTime ?? '') !== (serverEntry.setupTime ?? '');

  if (!assigneeChanged) return null;

  return {
    id: `conflict_${queuedAction.id}`,
    actionId: queuedAction.id,
    entityType: 'roster',
    rosterEntryId: serverEntry.id,
    summary: `Roster conflict on ${serverEntry.dutyRole} (${serverEntry.serviceName})`,
    localSummary: `Your offline edit assigned ${payload.assignedUserName || 'Unassigned'} (${payload.dutyRole || serverEntry.dutyRole}).`,
    remoteSummary: `Another leader updated this slot to ${serverEntry.assignedUserName || 'Unassigned'} while you were offline.`,
    createdAtMs: Date.now(),
  };
}
