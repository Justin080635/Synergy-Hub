import { auth } from './firebase';
import type { ActionItem, ActionItemCategory, ActionItemSeverity, UnitSlug } from '../types/synergy';

async function getOptionalAuthHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  try {
    const token = await auth.currentUser?.getIdToken();
    if (token) headers.Authorization = `Bearer ${token}`;
  } catch {
    // Preview mode or offline — caller gracefully falls back to deterministic logic
  }
  return headers;
}

export async function requestSemanticSimilarItems(params: {
  draftText: string;
  equipmentTag?: string;
  candidates: readonly ActionItem[];
}): Promise<{ matchedIds: string[]; reason: string; usedAi: boolean }> {
  if (!auth.currentUser || params.candidates.length === 0) {
    return { matchedIds: [], reason: '', usedAi: false };
  }
  try {
    const headers = await getOptionalAuthHeaders();
    const res = await fetch('/api/actions/find-similar', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        draftText: params.draftText,
        equipmentTag: params.equipmentTag ?? '',
        candidates: params.candidates.slice(0, 30).map((c) => ({
          id: c.id,
          text: c.text,
          equipmentTag: c.equipmentTag,
          category: c.category,
        })),
      }),
    });
    if (!res.ok) return { matchedIds: [], reason: '', usedAi: false };
    const data = (await res.json()) as { matchedIds?: string[]; reason?: string; usedAi?: boolean };
    return {
      matchedIds: Array.isArray(data.matchedIds) ? data.matchedIds : [],
      reason: typeof data.reason === 'string' ? data.reason : '',
      usedAi: Boolean(data.usedAi),
    };
  } catch {
    return { matchedIds: [], reason: '', usedAi: false };
  }
}

export interface AiExtractedMeetingItem {
  text: string;
  ownerName?: string;
  dueDate?: string;
  unitId?: UnitSlug;
  category?: ActionItemCategory;
  equipmentTag?: string;
  severity?: ActionItemSeverity;
}

export async function requestAiMeetingNotesExtraction(params: {
  text: string;
  defaultUnitId: UnitSlug;
  memberNames: string[];
}): Promise<{
  sourceMeetingDate: string;
  items: AiExtractedMeetingItem[];
  usedAi: boolean;
}> {
  if (!auth.currentUser) {
    return { sourceMeetingDate: '', items: [], usedAi: false };
  }
  try {
    const headers = await getOptionalAuthHeaders();
    const res = await fetch('/api/admin/parse-meeting-notes', {
      method: 'POST',
      headers,
      body: JSON.stringify(params),
    });
    if (!res.ok) return { sourceMeetingDate: '', items: [], usedAi: false };
    const data = (await res.json()) as {
      sourceMeetingDate?: string;
      items?: AiExtractedMeetingItem[];
      usedAi?: boolean;
    };
    return {
      sourceMeetingDate: typeof data.sourceMeetingDate === 'string' ? data.sourceMeetingDate : '',
      items: Array.isArray(data.items) ? data.items : [],
      usedAi: Boolean(data.usedAi),
    };
  } catch {
    return { sourceMeetingDate: '', items: [], usedAi: false };
  }
}
