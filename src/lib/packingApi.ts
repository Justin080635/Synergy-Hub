import { auth } from './firebase';
import type { ParsedPackingLine } from '../types/synergy';
import {
  DEFAULT_CATEGORY_LABEL,
  makePackingId,
  normalizeContainerName,
  parseSinglePackingLine,
} from '../domain/packingLists';

export interface PackingAiFallbackResponse {
  items: ParsedPackingLine[];
  doNotBring: string[];
  notes: string;
  warning?: string;
  unavailable?: boolean;
}

export async function fixUnclearPackingLinesWithAi(params: {
  unreadableLines: { lineNumber: number; rawLine: string }[];
  listTitle?: string;
  knownContainers?: string[];
}): Promise<PackingAiFallbackResponse> {
  if (params.unreadableLines.length === 0) {
    return { items: [], doNotBring: [], notes: '' };
  }

  try {
    const token = await auth.currentUser?.getIdToken().catch(() => null);
    if (!token) {
      // Offline / preview mode: apply gentle local multi-item split cleanup
      const localItems: ParsedPackingLine[] = [];
      params.unreadableLines.forEach((line) => {
        const parts = line.rawLine
          .split(/\s*(?:,|;|\band\b)\s*/i)
          .map((p) => p.trim())
          .filter((p) => p.length >= 2);
        const candidates = parts.length > 1 ? parts : [line.rawLine];
        candidates.forEach((part) => {
          const parsed = parseSinglePackingLine(part, { lineNumber: line.lineNumber });
          localItems.push({ ...parsed, needsReview: false, parseWarning: '' });
        });
      });
      return {
        items: localItems,
        doNotBring: [],
        notes: '',
        warning: 'Signed-out preview cleaned unclear lines locally.',
      };
    }

    const resp = await fetch('/api/packing/parse-fallback', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        unreadableLines: params.unreadableLines,
        listTitle: params.listTitle || '',
        knownContainers: params.knownContainers || [],
      }),
    });

    if (!resp.ok) {
      return {
        items: [],
        doNotBring: [],
        notes: '',
        warning: 'Could not reach AI helper right now — you can still edit each line directly.',
        unavailable: true,
      };
    }

    const data = (await resp.json()) as {
      items?: {
        lineNumber?: number;
        name?: string;
        quantity?: number;
        category?: string;
        container?: string;
        note?: string;
        rememberNote?: string;
        optional?: boolean;
      }[];
      doNotBring?: string[];
      notes?: string;
      warning?: string;
      unavailable?: boolean;
    };

    const mapped: ParsedPackingLine[] = (data.items || [])
      .filter((it) => it && typeof it.name === 'string' && it.name.trim().length > 0)
      .map((it, idx) => ({
        tempId: makePackingId('aipl'),
        lineNumber: typeof it.lineNumber === 'number' ? it.lineNumber : idx + 1,
        rawLine: it.name || '',
        name: String(it.name || '').trim(),
        quantity: Math.max(1, Math.min(999, Math.round(Number(it.quantity) || 1))),
        category: String(it.category || DEFAULT_CATEGORY_LABEL).trim() || DEFAULT_CATEGORY_LABEL,
        container: normalizeContainerName(String(it.container || '')),
        note: String(it.note || '').trim(),
        rememberNote: String(it.rememberNote || '').trim(),
        optional: Boolean(it.optional),
        status: 'ready',
        assignedToName: '',
        needsReview: false,
        parseWarning: '',
      }));

    return {
      items: mapped,
      doNotBring: Array.isArray(data.doNotBring) ? data.doNotBring : [],
      notes: typeof data.notes === 'string' ? data.notes : '',
      warning: data.warning,
      unavailable: data.unavailable,
    };
  } catch {
    return {
      items: [],
      doNotBring: [],
      notes: '',
      warning: 'AI helper unavailable offline — edit unclear lines directly.',
      unavailable: true,
    };
  }
}
