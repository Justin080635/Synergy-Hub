import type {
  AssignableUnitId,
  PackingDuplicateMatch,
  PackingEventType,
  PackingItem,
  PackingItemStatus,
  PackingLibraryItem,
  PackingNewListSuggestion,
  PackingRun,
  PackingTemplate,
  PackingTextDiffChange,
  PackingTextDiffSummary,
  ParsedPackingLine,
  ParsedPackingListResult,
  UserProfile,
} from '../types/synergy';

// ---------------------------------------------------------------------------
// Metadata & Labels
// ---------------------------------------------------------------------------

export const PACKING_EVENT_TYPE_LABELS: Record<PackingEventType, string> = {
  sunday: 'Sunday Service',
  tuesday: 'Tuesday Service',
  rehearsal: 'Rehearsal',
  external_meeting: 'External Meeting',
  custom: 'Custom Event',
};

export const PACKING_EVENT_TYPES: PackingEventType[] = [
  'sunday',
  'tuesday',
  'rehearsal',
  'external_meeting',
  'custom',
];

export const PACKING_ITEM_STATUS_META: Record<
  PackingItemStatus,
  { label: string; shortLabel: string; warning: boolean; tone: 'ready' | 'amber' | 'red' }
> = {
  ready: { label: 'Ready', shortLabel: 'Ready', warning: false, tone: 'ready' },
  under_repair: {
    label: 'Under repair',
    shortLabel: 'Under repair',
    warning: true,
    tone: 'amber',
  },
  rented: {
    label: 'Rented',
    shortLabel: 'Rented',
    warning: true,
    tone: 'amber',
  },
  missing: {
    label: 'Missing',
    shortLabel: 'Missing',
    warning: true,
    tone: 'red',
  },
};

export const DEFAULT_CONTAINER_LABEL = 'Loose / Unassigned Bag';
export const DEFAULT_CATEGORY_LABEL = 'General';

// ---------------------------------------------------------------------------
// Text Normalization & IDs
// ---------------------------------------------------------------------------

export function makePackingId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

export function normalizePackingItemName(name: string): string {
  let clean = name
    .toLowerCase()
    .replace(/['"`]/g, '')
    .replace(/[^a-z0-9\s/-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // Gentle singularization for common English plurals so "speaker stands" & "speaker stand" match
  if (clean.endsWith('ies') && clean.length > 4) {
    clean = `${clean.slice(0, -3)}y`;
  } else if (
    clean.endsWith('es') &&
    /(?:boxes|cases|cables|switches|patches|pouches|crates|mixers|mics)$/.test(clean)
  ) {
    clean = clean.endsWith('boxes') || clean.endsWith('pouches') || clean.endsWith('switches') || clean.endsWith('patches')
      ? clean.slice(0, -2)
      : clean.slice(0, -1);
  } else if (clean.endsWith('s') && !clean.endsWith('ss') && !clean.endsWith('us') && clean.length > 3) {
    clean = clean.slice(0, -1);
  }

  return clean.trim();
}

export function normalizeContainerName(container: string): string {
  const clean = container
    .replace(/^[\s,;-]+|[\s,.;-]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean) return '';
  // Title-case cleanly while keeping user words recognizable
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

// ---------------------------------------------------------------------------
// Deterministic Number / Quantity Parser
// ---------------------------------------------------------------------------

const NUMBER_WORDS: Record<string, number> = {
  a: 1,
  an: 1,
  one: 1,
  single: 1,
  two: 2,
  pair: 2,
  couple: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  dozen: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
};

const WORD_NUM_PATTERN = Object.keys(NUMBER_WORDS)
  .filter((k) => k !== 'a' && k !== 'an' && k !== 'pair' && k !== 'couple' && k !== 'dozen')
  .join('|');

export function extractQuantity(text: string): { quantity: number; remainder: string; found: boolean } {
  let working = text.trim();

  // Leading phrases: "a pair of ...", "a couple of ...", "half a dozen ...", "a dozen ..."
  const specialLead = working.match(
    /^(?:(a\s+pair\s+of|pair\s+of|a\s+couple\s+of|couple\s+of|half\s+a\s+dozen|a\s+dozen|dozen)\s+)(.+)$/i
  );
  if (specialLead) {
    const phrase = specialLead[1].toLowerCase();
    const qty = phrase.includes('half') ? 6 : phrase.includes('dozen') ? 12 : 2;
    return { quantity: qty, remainder: specialLead[2].trim(), found: true };
  }

  // Leading digits: "4 speaker stands", "4x speaker stands", "4 x speaker stands", "6 of them mic cables", "4pcs ..."
  const leadDigit = working.match(
    /^(\d{1,3})\s*(?:x\b|×|pcs\b|pieces?\b|units?\b|sets?\b|of\s+them\b)?\s*(?:[-–—:]\s*)?(.+)$/i
  );
  if (leadDigit) {
    const qty = Math.max(1, Math.min(999, parseInt(leadDigit[1], 10)));
    const rest = leadDigit[2].trim();
    if (rest.length > 0 && !/^(?:m|ft|inch|inches|cm|mm|v|w|hz|khz|db|gb|tb|ch|channels?)\b/i.test(rest)) {
      return { quantity: qty, remainder: rest, found: true };
    }
  }

  // Leading "x4 ..." or "×4 ..."
  const leadX = working.match(/^[x×]\s*(\d{1,3})\s+(.+)$/i);
  if (leadX) {
    return {
      quantity: Math.max(1, Math.min(999, parseInt(leadX[1], 10))),
      remainder: leadX[2].trim(),
      found: true,
    };
  }

  // Leading number word: "Two speaker stands", "Four of them XLR cables", "Three (3) ..."
  const leadWordRegex = new RegExp(
    `^(${WORD_NUM_PATTERN})(?:\\s*\\(\\d{1,3}\\))?(?:\\s+of\\s+them|\\s+pieces?|\\s+pcs|\\s+units?)?\\s+(.+)$`,
    'i'
  );
  const leadWord = working.match(leadWordRegex);
  if (leadWord) {
    const qty = NUMBER_WORDS[leadWord[1].toLowerCase()] ?? 1;
    return { quantity: qty, remainder: leadWord[2].trim(), found: true };
  }

  // Trailing quantity: "XLR cables (6 of them)", "XLR cables - 6 of them", "XLR cables x4", "XLR cables - 4", "XLR cables, 6 of them"
  const trailOfThem = working.match(
    /^(.+?)(?:[\s,;–—-]+)(\d{1,3})\s*(?:of\s+them|pcs|pieces?|units?)\s*$/i
  );
  if (trailOfThem) {
    return {
      quantity: Math.max(1, Math.min(999, parseInt(trailOfThem[2], 10))),
      remainder: trailOfThem[1].trim(),
      found: true,
    };
  }

  const trailX = working.match(/^(.+?)\s*[x×]\s*(\d{1,3})\s*$/i);
  if (trailX) {
    return {
      quantity: Math.max(1, Math.min(999, parseInt(trailX[2], 10))),
      remainder: trailX[1].trim(),
      found: true,
    };
  }

  const trailDashNum = working.match(/^(.+?)\s*[-–—:]\s*(\d{1,3})\s*$/);
  if (trailDashNum && trailDashNum[1].trim().length >= 2) {
    return {
      quantity: Math.max(1, Math.min(999, parseInt(trailDashNum[2], 10))),
      remainder: trailDashNum[1].trim(),
      found: true,
    };
  }

  // Trailing word qty: "Mic cables - six of them"
  const trailWordRegex = new RegExp(
    `^(.+?)(?:[\\s,;–—-]+)(${WORD_NUM_PATTERN})\\s+of\\s+them\\s*$`,
    'i'
  );
  const trailWord = working.match(trailWordRegex);
  if (trailWord) {
    return {
      quantity: NUMBER_WORDS[trailWord[2].toLowerCase()] ?? 1,
      remainder: trailWord[1].trim(),
      found: true,
    };
  }

  return { quantity: 1, remainder: working, found: false };
}

// ---------------------------------------------------------------------------
// WhatsApp Stripping & Single-Line Parser
// ---------------------------------------------------------------------------

function stripEmojisAndFormatting(raw: string): string {
  let s = raw
    // Remove emojis and variation selectors / dingbats / pictographs
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0E}\u{FE0F}\u{200D}]/gu, ' ')
    // Remove WhatsApp monospace ticks, strikethrough, underline wrappers
    .replace(/```+/g, '')
    .replace(/[~_]+/g, ' ')
    .trim();

  // Strip leading bullets/numbering including WhatsApp bolded numbers like *1.*, *1*, *1)*, 1., 1), (1), - , • , *
  for (let pass = 0; pass < 3; pass += 1) {
    const prev = s;
    s = s
      .replace(/^\s*\*+\s*(\d{1,3})\s*[.):\-–—]?\s*\*+\s*/, '')
      .replace(/^\s*\(?(\d{1,3})\s*[.):\-–—]\s*/, '')
      .replace(/^\s*[•●▪▫◦‣⁃\-–—+>*]+\s+/, '')
      .replace(/^\s*\[\s*[xX✓✔ ]?\s*\]\s*/, '')
      .trim();
    if (s === prev) break;
  }

  // Remove remaining WhatsApp bold asterisks around text
  s = s.replace(/\*+/g, '');

  // Collapse whitespace
  s = s.replace(/\s+/g, ' ').trim();
  return s;
}

const OPTIONAL_CUE_REGEX =
  /\b(?:if\s+possible|if\s+it'?s\s+in\s+(?:the\s+)?store|if\s+available|if\s+needed|if\s+there\s+is\s+space|if\s+we\s+have|optional|if\s+ready|if\s+working|if\s+free|if\s+not\s+in\s+use)\b/i;

const CONTAINER_NOUNS =
  '(?:sack|bag|backpack|case|flight\\s*case|rack\\s*case|rack|box|crate|pouch|pack|tote|trunk|bin|basket|container|suitcase|duffel|duffle|cooler|bucket|folder|sleeve|kit|carton|ghana\\s+must\\s+go|gmg)';

function extractContainerPhrase(text: string): { container: string; remainder: string } {
  let working = text;

  // Pattern 1: explicit "inside the ..." or "inside ..." or "packed in ..."
  const explicitInside = working.match(
    new RegExp(
      `(?:,|;|\\s+[-–—]\\s+|\\s+)(?:packed\\s+)?(?:inside|in)\\s+(?:the\\s+|a\\s+|an\\s+)?([a-z0-9][a-z0-9\\s'/-]{1,48}?\\b${CONTAINER_NOUNS}s?)(?=$|\\s*[,;.)\\-–—]|\\s+and\\s+|\\s+with\\s+|\\s+for\\s+)`,
      'i'
    )
  );
  if (explicitInside && explicitInside.index !== undefined) {
    const container = normalizeContainerName(explicitInside[1]);
    const before = working.slice(0, explicitInside.index).trim();
    const after = working.slice(explicitInside.index + explicitInside[0].length).trim();
    const joined = [before, after].filter(Boolean).join(' ').replace(/\s*[,;]\s*$/, '').trim();
    if (joined.length >= 2) {
      return { container, remainder: joined };
    }
  }

  // Pattern 2: "inside the <anything reasonable>" even if container noun isn't in standard list (e.g. "inside the blue nylon", "inside the red trolley")
  const genericInside = working.match(
    /(?:,|;|\s+[-–—]\s+|\s+)(?:packed\s+)?inside\s+(?:the\s+|a\s+|an\s+)?([a-z0-9][a-z0-9\s'/-]{2,40}?)(?=$|\s*[,;.)\-–—])/i
  );
  if (genericInside && genericInside.index !== undefined) {
    const container = normalizeContainerName(genericInside[1]);
    const before = working.slice(0, genericInside.index).trim();
    const after = working.slice(genericInside.index + genericInside[0].length).trim();
    const joined = [before, after].filter(Boolean).join(' ').replace(/\s*[,;]\s*$/, '').trim();
    if (joined.length >= 2) {
      return { container, remainder: joined };
    }
  }

  // Pattern 3: trailing "in <descriptor> bag/sack/case..." right at end
  const trailIn = working.match(
    new RegExp(
      `^(.+?)\\s+in\\s+(?:the\\s+|a\\s+|an\\s+)?([a-z0-9][a-z0-9\\s'/-]{1,42}?\\b${CONTAINER_NOUNS}s?)\\s*$`,
      'i'
    )
  );
  if (trailIn && trailIn[1].trim().length >= 2) {
    return {
      container: normalizeContainerName(trailIn[2]),
      remainder: trailIn[1].trim(),
    };
  }

  return { container: '', remainder: working };
}

function parseStatusTag(raw: string): PackingItemStatus | null {
  const lower = raw.toLowerCase().trim();
  if (lower === 'under repair' || lower === 'under_repair' || lower === 'repair') {
    return 'under_repair';
  }
  if (lower === 'rented' || lower === 'rental') return 'rented';
  if (lower === 'missing' || lower === 'lost') return 'missing';
  if (lower === 'ready' || lower === 'ok') return 'ready';
  return null;
}

export function parseSinglePackingLine(
  rawLine: string,
  options?: {
    lineNumber?: number;
    defaultCategory?: string;
    defaultContainer?: string;
  }
): ParsedPackingLine {
  const lineNumber = options?.lineNumber ?? 1;
  const defaultCategory = options?.defaultCategory || DEFAULT_CATEGORY_LABEL;
  const defaultContainer = options?.defaultContainer || '';

  let working = stripEmojisAndFormatting(rawLine);
  let rememberNote = '';
  let status: PackingItemStatus = 'ready';
  let assignedToName = '';
  let optional = false;
  let container = defaultContainer;
  const noteParts: string[] = [];

  // 1. Extract canonical bracketed metadata tags first (ensures lossless Edit-as-text round trips)
  //    [Remember: ...], [Status: ...], [Assigned: ...]
  working = working.replace(/\[Remember:\s*([^\]]+)\]/gi, (_m, val: string) => {
    rememberNote = val.trim();
    return ' ';
  });
  working = working.replace(/\[Status:\s*([^\]]+)\]/gi, (_m, val: string) => {
    const parsed = parseStatusTag(val);
    if (parsed) status = parsed;
    return ' ';
  });
  working = working.replace(/\[Assigned:\s*([^\]]+)\]/gi, (_m, val: string) => {
    assignedToName = val.trim();
    return ' ';
  });

  // Also support inline "Remember: ..." at end of line when typed quickly
  const inlineRemember = working.match(/(?:^|\s)[-|–—;]?\s*remember:\s*(.+)$/i);
  if (inlineRemember && inlineRemember.index !== undefined && inlineRemember.index > 2) {
    rememberNote = rememberNote || inlineRemember[1].trim();
    working = working.slice(0, inlineRemember.index).trim();
  }

  // 2. Extract parenthetical (...) segments -> note, optional flag, quantity ("6 of them"), or container ("in brown bag")
  let extractedQtyFromParens: number | null = null;
  working = working.replace(/\(([^()]+)\)/g, (_m, innerRaw: string) => {
    const inner = innerRaw.trim();
    if (!inner) return ' ';

    // Check if parenthetical is purely a quantity like "(6 of them)" or "(4 pcs)"
    const parenQtyOnly = inner.match(/^(\d{1,3})\s*(?:of\s+them|pcs|pieces?|units?)?$/i);
    if (parenQtyOnly) {
      extractedQtyFromParens = Math.max(1, Math.min(999, parseInt(parenQtyOnly[1], 10)));
      return ' ';
    }

    // Check if parenthetical is purely "(optional)"
    if (/^optional$/i.test(inner)) {
      optional = true;
      return ' ';
    }

    // Check if parenthetical starts with "if ..." or has optional phrasing
    if (/^if\b/i.test(inner) || OPTIONAL_CUE_REGEX.test(inner)) {
      optional = true;
    }

    // Check if parenthetical specifies container e.g. "(inside the small white sack)"
    const parenContainer = extractContainerPhrase(`item ${inner}`);
    if (parenContainer.container && !container) {
      container = parenContainer.container;
      const leftover = parenContainer.remainder.replace(/^item\s*/i, '').trim();
      if (leftover && !/^optional$/i.test(leftover)) {
        noteParts.push(leftover);
      }
      return ' ';
    }

    // Check status cue inside parens e.g. "(under repair)" or "(rented)"
    const maybeStatus = parseStatusTag(inner);
    if (maybeStatus && maybeStatus !== 'ready') {
      status = maybeStatus;
      return ' ';
    }

    noteParts.push(inner);
    return ' ';
  });

  working = working.replace(/\s+/g, ' ').trim();

  // 3. Check optional cues outside parentheses ("if possible", "if it's in the store", "optional")
  if (OPTIONAL_CUE_REGEX.test(working)) {
    optional = true;
    const match = working.match(
      /(?:,|;|\s+[-–—]\s+|\s+)(if\s+(?:possible|it'?s\s+in\s+(?:the\s+)?store|available|needed|there\s+is\s+space|we\s+have\s+[^,;]+|ready|working|free)|optional)\b/i
    );
    if (match && match.index !== undefined) {
      const phrase = match[1].trim();
      if (!/^optional$/i.test(phrase)) {
        noteParts.push(phrase);
      }
      working = (
        working.slice(0, match.index) +
        ' ' +
        working.slice(match.index + match[0].length)
      )
        .replace(/\s+/g, ' ')
        .trim();
    }
  }

  // 4. Extract container phrase ("inside the small white sack", "in brown bag")
  const containerRes = extractContainerPhrase(working);
  if (containerRes.container) {
    container = containerRes.container;
    working = containerRes.remainder;
  }

  // 5. Extract quantity (digits or English words)
  const qtyRes = extractQuantity(working);
  let quantity = qtyRes.found ? qtyRes.quantity : 1;
  working = qtyRes.remainder;
  if (!qtyRes.found && extractedQtyFromParens !== null) {
    quantity = extractedQtyFromParens;
  }

  // 6. Clean punctuation edges on name
  let name = working
    .replace(/^[\s,.;:\-–—]+|[\s,.;:\-–—]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  // Preserve nice capitalization only if entirely lowercase
  if (name && name === name.toLowerCase()) {
    name = name.charAt(0).toUpperCase() + name.slice(1);
  }

  // Detect unreadable/ambiguous lines so "Fix with AI" can target them
  let needsReview = false;
  let parseWarning = '';
  const alphaCount = (name.match(/[a-zA-Z]/g) || []).length;
  if (!name || alphaCount < 2) {
    needsReview = true;
    parseWarning = 'Could not read an item name from this line.';
  } else if (name.length > 95 || /[?]{2,}|[^a-zA-Z0-9\s()&/.,'\-–—+:]/.test(name)) {
    needsReview = true;
    parseWarning = 'Line looks unusually long or contains unclear symbols — check or fix with AI.';
  } else if (/\band\b.+\band\b/i.test(name) && name.length > 48) {
    needsReview = true;
    parseWarning = 'Multiple items may be combined on one line — review or fix with AI.';
  }

  const note = noteParts
    .map((p) => p.replace(/^[\s,;]+|[\s,;]+$/g, ''))
    .filter(Boolean)
    .join('; ');

  return {
    tempId: makePackingId('pl'),
    lineNumber,
    rawLine,
    name: name || rawLine.trim(),
    quantity,
    category: defaultCategory,
    container,
    note,
    rememberNote,
    optional,
    status,
    assignedToName,
    needsReview,
    parseWarning,
  };
}

// ---------------------------------------------------------------------------
// Full Document Deterministic Parser
// ---------------------------------------------------------------------------

function isDoNotBringLine(cleanLine: string): boolean {
  return /^(?:please\s+)?(?:do\s+not|don'?t|never|avoid)\s+(?:bring|pack|carry|take)\b/i.test(
    cleanLine
  );
}

function extractDoNotBringItems(cleanLine: string): string[] {
  const stripped = cleanLine
    .replace(
      /^(?:please\s+)?(?:do\s+not|don'?t|never|avoid)\s+(?:bring|pack|carry|take)\s*(?:the\s+following\s*)?[:\-–—]?\s*/i,
      ''
    )
    .replace(/[.!]+$/, '')
    .trim();

  if (!stripped) return [];

  return stripped
    .split(/\s*(?:,|;|\band\b|&)\s*/i)
    .map((part) => part.replace(/^(?:any|the)\s+/i, '').trim())
    .map((part) => (part ? part.charAt(0).toUpperCase() + part.slice(1) : ''))
    .filter((part) => part.length >= 2);
}

function isClosingInstructionLine(cleanLine: string): boolean {
  return (
    /^(?:note|notes|nb|n\.b\.|reminder|important)\s*[:\-–—]/i.test(cleanLine) ||
    /^(?:please|kindly|ensure|make\s+sure|remember\s+to|cross[\s-]?check|double[\s-]?check|thank\s+you|thanks|god\s+bless|all\s+items\s+must|everyone\s+should|arrival\s+time|call\s+time|we\s+leave|bus\s+leaves)\b/i.test(
      cleanLine
    )
  );
}

function isTopTitleLine(rawTrimmed: string, cleanLine: string): boolean {
  if (/^\[[^\]]{3,80}\]$/.test(rawTrimmed)) return true;
  if (
    /\b(?:packing\s+list|pack\s+list|equipment\s+list|gear\s+list|check\s*list|kit\s+list)\b/i.test(
      cleanLine
    ) &&
    cleanLine.length <= 90 &&
    !/^\d/.test(rawTrimmed)
  ) {
    return true;
  }
  return false;
}

function isCategoryHeadingLine(rawTrimmed: string, cleanLine: string): boolean {
  if (!cleanLine || cleanLine.length > 52) return false;
  if (/^\d+[.):\s]/.test(rawTrimmed)) return false;
  if (isDoNotBringLine(cleanLine) || isClosingInstructionLine(cleanLine)) return false;

  // Ends with colon and has no quantity at start (e.g. "Audio:", "Cables & Stands:")
  if (cleanLine.endsWith(':') && !/^\d/.test(cleanLine)) {
    return true;
  }

  // ALL CAPS heading with at least 3 letters, no digits at start, not an item with container/parens
  const letters = cleanLine.replace(/[^a-zA-Z]/g, '');
  if (
    letters.length >= 3 &&
    letters === letters.toUpperCase() &&
    !/^\d/.test(cleanLine) &&
    !/\(/.test(cleanLine) &&
    cleanLine.split(/\s+/).length <= 5
  ) {
    return true;
  }

  return false;
}

function formatHeadingLabel(cleanLine: string): string {
  const noColon = cleanLine.replace(/:+$/, '').trim();
  if (!noColon) return DEFAULT_CATEGORY_LABEL;
  if (noColon === noColon.toUpperCase()) {
    return noColon
      .toLowerCase()
      .replace(/\b\w/g, (c) => c.toUpperCase());
  }
  return noColon;
}

export function parsePastedPackingList(
  rawText: string,
  options?: { fallbackTitle?: string }
): ParsedPackingListResult {
  const rawLines = rawText.replace(/\r\n/g, '\n').split('\n');
  let detectedTitle = options?.fallbackTitle?.trim() || '';
  let currentCategory = DEFAULT_CATEGORY_LABEL;
  let inDoNotBringSection = false;
  let inNotesSection = false;

  const items: ParsedPackingLine[] = [];
  const doNotBring: string[] = [];
  const noteLines: string[] = [];
  const unreadableLines: { lineNumber: number; rawLine: string; reason: string }[] = [];

  let seenFirstNonEmpty = false;

  rawLines.forEach((rawLine, idx) => {
    const lineNumber = idx + 1;
    const rawTrimmed = rawLine.trim();
    if (!rawTrimmed) {
      // Blank line resets multi-line Do-not-bring section so subsequent items parse normally
      inDoNotBringSection = false;
      return;
    }

    // Ignore pure divider lines like "-----" or "====="
    if (/^[-_=*~•.]{3,}$/.test(rawTrimmed)) {
      return;
    }

    const clean = stripEmojisAndFormatting(rawTrimmed);
    if (!clean) return;

    // 1. Top title line detection (only before any items are parsed)
    if (!seenFirstNonEmpty || (items.length === 0 && !detectedTitle)) {
      seenFirstNonEmpty = true;
      if (isTopTitleLine(rawTrimmed, clean)) {
        const bracketStripped = rawTrimmed
          .replace(/^\[|\]$/g, '')
          .replace(/\*+/g, '')
          .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, '')
          .trim();
        detectedTitle = bracketStripped || clean;
        return;
      }
    }
    seenFirstNonEmpty = true;

    // 2. "Do not bring" heading or inline list
    if (isDoNotBringLine(clean)) {
      const extracted = extractDoNotBringItems(clean);
      if (extracted.length > 0) {
        extracted.forEach((entry) => {
          if (!doNotBring.some((d) => d.toLowerCase() === entry.toLowerCase())) {
            doNotBring.push(entry);
          }
        });
        inDoNotBringSection = false;
      } else {
        // Standalone header like "Do not bring:" followed by bulleted lines
        inDoNotBringSection = true;
      }
      inNotesSection = false;
      return;
    }

    if (inDoNotBringSection) {
      // If we hit a clear category heading, exit do-not-bring section
      if (isCategoryHeadingLine(rawTrimmed, clean) || isClosingInstructionLine(clean)) {
        inDoNotBringSection = false;
      } else {
        const split = clean
          .split(/\s*(?:,|;|\band\b)\s*/i)
          .map((s) => s.trim())
          .filter((s) => s.length >= 2);
        split.forEach((entry) => {
          const titled = entry.charAt(0).toUpperCase() + entry.slice(1);
          if (!doNotBring.some((d) => d.toLowerCase() === titled.toLowerCase())) {
            doNotBring.push(titled);
          }
        });
        return;
      }
    }

    // 3. Closing instructional / Notes line (NOT an item)
    if (isClosingInstructionLine(clean)) {
      const cleanedNote = clean.replace(/^(?:note|notes|nb|n\.b\.)\s*[:\-–—]\s*/i, '').trim();
      if (cleanedNote) {
        noteLines.push(cleanedNote);
      } else {
        inNotesSection = true;
      }
      return;
    }

    if (inNotesSection && !/^\d+[.):\s]/.test(rawTrimmed) && !isCategoryHeadingLine(rawTrimmed, clean)) {
      noteLines.push(clean);
      return;
    }
    inNotesSection = false;

    // 4. Category heading line (ALL CAPS or ends with :)
    if (isCategoryHeadingLine(rawTrimmed, clean)) {
      currentCategory = formatHeadingLabel(clean);
      return;
    }

    // 5. Regular packing item line
    const parsed = parseSinglePackingLine(rawTrimmed, {
      lineNumber,
      defaultCategory: currentCategory,
    });
    items.push(parsed);
    if (parsed.needsReview) {
      unreadableLines.push({
        lineNumber,
        rawLine: rawTrimmed,
        reason: parsed.parseWarning || 'Needs manual review or AI cleanup',
      });
    }
  });

  return {
    detectedTitle,
    items,
    doNotBring,
    notes: noteLines.join('\n').trim(),
    unreadableLines,
    usedAiFallback: false,
  };
}

export function parsedLineToPackingItem(line: ParsedPackingLine): PackingItem {
  return {
    id: makePackingId('item'),
    name: line.name.trim(),
    quantity: Math.max(1, Math.round(line.quantity || 1)),
    category: line.category.trim() || DEFAULT_CATEGORY_LABEL,
    container: normalizeContainerName(line.container),
    note: line.note.trim(),
    rememberNote: line.rememberNote.trim(),
    optional: Boolean(line.optional),
    status: line.status || 'ready',
    assignedToUid: '',
    assignedToName: line.assignedToName?.trim() || '',
  };
}

// ---------------------------------------------------------------------------
// Canonical Plain-Text Formatter (Lossless Round-Trip for "Edit as text")
// ---------------------------------------------------------------------------

export function formatPackingTemplateAsText(
  template: Pick<PackingTemplate, 'title' | 'items' | 'doNotBring' | 'notes'>
): string {
  const lines: string[] = [];

  if (template.title.trim()) {
    lines.push(`[${template.title.trim()}]`);
    lines.push('');
  }

  // Preserve item order while grouping under category headers when categories change
  const categoriesUsed = new Set(
    template.items.map((it) => it.category.trim() || DEFAULT_CATEGORY_LABEL)
  );
  const showCategoryHeadings =
    categoriesUsed.size > 1 ||
    (categoriesUsed.size === 1 && !categoriesUsed.has(DEFAULT_CATEGORY_LABEL));

  let activeCategory = '';
  let counter = 1;

  template.items.forEach((item) => {
    const cat = item.category.trim() || DEFAULT_CATEGORY_LABEL;
    if (showCategoryHeadings && cat !== activeCategory) {
      if (activeCategory !== '') lines.push('');
      lines.push(`${cat}:`);
      activeCategory = cat;
    }

    const parts: string[] = [];
    parts.push(`${counter}. ${item.quantity > 1 ? `${item.quantity} ` : ''}${item.name.trim()}`);

    if (item.container.trim()) {
      parts.push(`inside ${item.container.trim()}`);
    }

    if (item.note.trim()) {
      parts.push(`(${item.note.trim()})`);
    }

    if (item.optional && !/\bif\b|optional/i.test(item.note)) {
      parts.push('(optional)');
    }

    if (item.rememberNote.trim()) {
      parts.push(`[Remember: ${item.rememberNote.trim()}]`);
    }

    if (item.status && item.status !== 'ready') {
      const label = PACKING_ITEM_STATUS_META[item.status]?.label || item.status;
      parts.push(`[Status: ${label}]`);
    }

    if (item.assignedToName.trim()) {
      parts.push(`[Assigned: ${item.assignedToName.trim()}]`);
    }

    lines.push(parts.join(' '));
    counter += 1;
  });

  if (template.doNotBring.length > 0) {
    lines.push('');
    lines.push(`Do not bring: ${template.doNotBring.join(', ')}`);
  }

  if (template.notes.trim()) {
    lines.push('');
    template.notes
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)
      .forEach((noteLine) => {
        if (/^(?:note|please|kindly|ensure|remember)/i.test(noteLine)) {
          lines.push(noteLine);
        } else {
          lines.push(`Note: ${noteLine}`);
        }
      });
  }

  return lines.join('\n').trim();
}

// ---------------------------------------------------------------------------
// Diff Engine (for "Edit as text" Change Summary before confirming)
// ---------------------------------------------------------------------------

export function diffPackingTemplates(
  prev: Pick<PackingTemplate, 'title' | 'items' | 'doNotBring' | 'notes'>,
  next: Pick<PackingTemplate, 'title' | 'items' | 'doNotBring' | 'notes'>
): PackingTextDiffSummary {
  const prevByKey = new Map<string, PackingItem[]>();
  prev.items.forEach((item) => {
    const k = normalizePackingItemName(item.name);
    const list = prevByKey.get(k) || [];
    list.push(item);
    prevByKey.set(k, list);
  });

  const matchedPrevIds = new Set<string>();
  const added: PackingItem[] = [];
  const changed: PackingTextDiffChange[] = [];

  next.items.forEach((nextItem) => {
    const k = normalizePackingItemName(nextItem.name);
    const candidates = (prevByKey.get(k) || []).filter((p) => !matchedPrevIds.has(p.id));
    if (candidates.length === 0) {
      added.push(nextItem);
      return;
    }

    const match = candidates[0];
    matchedPrevIds.add(match.id);

    const diffs: string[] = [];
    if (match.quantity !== nextItem.quantity) {
      diffs.push(`qty ${match.quantity} → ${nextItem.quantity}`);
    }
    if (match.container.trim().toLowerCase() !== nextItem.container.trim().toLowerCase()) {
      diffs.push(
        `bag ${match.container || 'none'} → ${nextItem.container || 'none'}`
      );
    }
    if (match.category.trim().toLowerCase() !== nextItem.category.trim().toLowerCase()) {
      diffs.push(`category ${match.category} → ${nextItem.category}`);
    }
    if (match.note.trim() !== nextItem.note.trim()) {
      diffs.push(`note updated`);
    }
    if (match.rememberNote.trim() !== nextItem.rememberNote.trim()) {
      diffs.push(`remember note updated`);
    }
    if (Boolean(match.optional) !== Boolean(nextItem.optional)) {
      diffs.push(nextItem.optional ? 'marked optional' : 'marked required');
    }
    if (match.status !== nextItem.status) {
      diffs.push(
        `status ${PACKING_ITEM_STATUS_META[match.status].label} → ${PACKING_ITEM_STATUS_META[nextItem.status].label}`
      );
    }
    if (diffs.length > 0) {
      changed.push({ name: nextItem.name, changes: diffs });
    }
  });

  const removed = prev.items.filter((item) => !matchedPrevIds.has(item.id));

  const prevDnb = new Set(prev.doNotBring.map((d) => d.toLowerCase().trim()));
  const nextDnb = new Set(next.doNotBring.map((d) => d.toLowerCase().trim()));
  const doNotBringAdded = next.doNotBring.filter((d) => !prevDnb.has(d.toLowerCase().trim()));
  const doNotBringRemoved = prev.doNotBring.filter((d) => !nextDnb.has(d.toLowerCase().trim()));

  const titleChanged = prev.title.trim() !== next.title.trim();
  const notesChanged = prev.notes.trim() !== next.notes.trim();

  const hasChanges =
    titleChanged ||
    notesChanged ||
    added.length > 0 ||
    removed.length > 0 ||
    changed.length > 0 ||
    doNotBringAdded.length > 0 ||
    doNotBringRemoved.length > 0;

  return {
    titleChanged,
    notesChanged,
    added,
    removed,
    changed,
    doNotBringAdded,
    doNotBringRemoved,
    hasChanges,
  };
}

// ---------------------------------------------------------------------------
// Duplicate Detection & Merge (for "Paste more items")
// ---------------------------------------------------------------------------

export function detectDuplicatePackingItems(
  existing: PackingItem[],
  incoming: PackingItem[]
): {
  uniqueIncoming: PackingItem[];
  duplicates: PackingDuplicateMatch[];
} {
  const existingByNorm = new Map<string, PackingItem>();
  existing.forEach((it) => {
    const norm = normalizePackingItemName(it.name);
    if (!existingByNorm.has(norm)) {
      existingByNorm.set(norm, it);
    }
  });

  const uniqueIncoming: PackingItem[] = [];
  const duplicates: PackingDuplicateMatch[] = [];

  incoming.forEach((inc) => {
    const norm = normalizePackingItemName(inc.name);
    const match = existingByNorm.get(norm);
    if (match) {
      duplicates.push({
        incomingTempId: inc.id,
        incomingItem: inc,
        existingItem: match,
        resolution: 'merge',
      });
    } else {
      uniqueIncoming.push(inc);
    }
  });

  return { uniqueIncoming, duplicates };
}

export function applyIncomingPackingMerge(
  existing: PackingItem[],
  uniqueIncoming: PackingItem[],
  duplicates: PackingDuplicateMatch[]
): PackingItem[] {
  const next = existing.map((item) => ({ ...item }));
  const byId = new Map<string, PackingItem>();
  next.forEach((item) => byId.set(item.id, item));

  duplicates.forEach((dup) => {
    if (dup.resolution === 'merge') {
      const target = byId.get(dup.existingItem.id);
      if (target) {
        target.quantity = Math.min(999, target.quantity + dup.incomingItem.quantity);
        if (!target.container && dup.incomingItem.container) {
          target.container = dup.incomingItem.container;
        }
        if (dup.incomingItem.note && !target.note.includes(dup.incomingItem.note)) {
          target.note = target.note
            ? `${target.note}; ${dup.incomingItem.note}`
            : dup.incomingItem.note;
        }
        if (
          dup.incomingItem.rememberNote &&
          !target.rememberNote.includes(dup.incomingItem.rememberNote)
        ) {
          target.rememberNote = target.rememberNote
            ? `${target.rememberNote}; ${dup.incomingItem.rememberNote}`
            : dup.incomingItem.rememberNote;
        }
      }
    } else {
      next.push({ ...dup.incomingItem, id: makePackingId('item') });
    }
  });

  uniqueIncoming.forEach((item) => {
    next.push({ ...item, id: item.id || makePackingId('item') });
  });

  return next;
}

// ---------------------------------------------------------------------------
// Team-Wide Item Library & Memory Engine
// ---------------------------------------------------------------------------

export function learnItemsIntoLibrary(
  existingLibrary: PackingLibraryItem[],
  items: PackingItem[],
  templateId: string,
  unitId: AssignableUnitId,
  nowIso: string
): PackingLibraryItem[] {
  if (items.length === 0) return existingLibrary;

  const map = new Map<string, PackingLibraryItem>();
  existingLibrary.forEach((entry) => {
    map.set(`${entry.unitId}::${entry.normalizedName}`, {
      ...entry,
      recentTemplateIds: [...entry.recentTemplateIds],
      coPackedCounts: { ...entry.coPackedCounts },
    });
  });

  const normalizedInBatch: string[] = [];

  items.forEach((item) => {
    const cleanName = item.name.trim();
    if (!cleanName) return;
    const norm = normalizePackingItemName(cleanName);
    if (!norm) return;
    normalizedInBatch.push(norm);

    const key = `${unitId}::${norm}`;
    const existing = map.get(key);

    if (existing) {
      const alreadyCountedThisTemplate = existing.recentTemplateIds.includes(templateId);
      const nextRecent = alreadyCountedThisTemplate
        ? existing.recentTemplateIds
        : [templateId, ...existing.recentTemplateIds].slice(0, 12);

      map.set(key, {
        ...existing,
        name: existing.name || cleanName,
        usualContainer: item.container.trim() || existing.usualContainer,
        usualNote: item.note.trim() || existing.usualNote,
        usualRememberNote: item.rememberNote.trim() || existing.usualRememberNote,
        usualQuantity: item.quantity > 0 ? item.quantity : existing.usualQuantity,
        usualCategory:
          item.category.trim() && item.category !== DEFAULT_CATEGORY_LABEL
            ? item.category.trim()
            : existing.usualCategory,
        useCount: alreadyCountedThisTemplate ? existing.useCount : existing.useCount + 1,
        recentTemplateIds: nextRecent,
        archived: false,
        lastUsedAtIso: nowIso,
        updatedAt: nowIso,
      });
    } else {
      map.set(key, {
        id: makePackingId('plib'),
        name: cleanName,
        normalizedName: norm,
        usualContainer: item.container.trim(),
        usualNote: item.note.trim(),
        usualRememberNote: item.rememberNote.trim(),
        usualQuantity: Math.max(1, item.quantity || 1),
        usualCategory: item.category.trim() || DEFAULT_CATEGORY_LABEL,
        useCount: 1,
        recentTemplateIds: templateId ? [templateId] : [],
        coPackedCounts: {},
        unitId,
        archived: false,
        lastUsedAtIso: nowIso,
        createdAt: nowIso,
        updatedAt: nowIso,
      });
    }
  });

  // Update pairwise co-packed counts (for "Often packed together" suggestions)
  const uniqueBatchNorms = Array.from(new Set(normalizedInBatch)).slice(0, 35);
  for (let i = 0; i < uniqueBatchNorms.length; i += 1) {
    const a = map.get(`${unitId}::${uniqueBatchNorms[i]}`);
    if (!a) continue;
    for (let j = 0; j < uniqueBatchNorms.length; j += 1) {
      if (i === j) continue;
      const otherNorm = uniqueBatchNorms[j];
      a.coPackedCounts[otherNorm] = Math.min(99, (a.coPackedCounts[otherNorm] || 0) + 1);
    }
  }

  return Array.from(map.values()).sort((a, b) => {
    if (b.useCount !== a.useCount) return b.useCount - a.useCount;
    return b.lastUsedAtIso.localeCompare(a.lastUsedAtIso);
  });
}

export function suggestLibraryMatches(
  library: PackingLibraryItem[],
  query: string,
  unitId?: AssignableUnitId,
  limit = 6
): PackingLibraryItem[] {
  const cleanedQuery = query
    .replace(/^\d+\s*(?:x\b)?\s*/i, '')
    .trim()
    .toLowerCase();

  const active = library.filter((entry) => !entry.archived);
  if (!cleanedQuery) {
    return active
      .filter((entry) => !unitId || entry.unitId === unitId)
      .slice(0, limit);
  }

  const normQuery = normalizePackingItemName(cleanedQuery);

  return active
    .map((entry) => {
      const nameLower = entry.name.toLowerCase();
      let score = 0;
      if (entry.normalizedName === normQuery || nameLower === cleanedQuery) {
        score += 120;
      } else if (nameLower.startsWith(cleanedQuery) || entry.normalizedName.startsWith(normQuery)) {
        score += 90;
      } else if (nameLower.includes(cleanedQuery) || entry.normalizedName.includes(normQuery)) {
        score += 60;
      } else if (entry.usualContainer.toLowerCase().includes(cleanedQuery)) {
        score += 30;
      }
      if (score === 0) return { entry, score: 0 };
      if (unitId && entry.unitId === unitId) score += 25;
      score += Math.min(20, entry.useCount * 3);
      return { entry, score };
    })
    .filter((row) => row.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((row) => row.entry);
}

export function buildNewListSuggestions(
  library: PackingLibraryItem[],
  templates: PackingTemplate[],
  eventType: PackingEventType,
  unitId: AssignableUnitId
): PackingNewListSuggestion[] {
  const activeUnitLib = library.filter((l) => !l.archived && l.unitId === unitId);
  if (activeUnitLib.length === 0) return [];

  const suggestions: PackingNewListSuggestion[] = [];

  // 1. Event-matched frequent items ("You packed 4 speaker stands in your last 3 meeting lists. Add them?")
  const matchingTemplates = templates.filter(
    (t) => t.unitId === unitId && t.eventType === eventType
  );
  const poolTemplates =
    matchingTemplates.length > 0
      ? matchingTemplates
      : templates.filter((t) => t.unitId === unitId);

  if (poolTemplates.length > 0) {
    const countByNorm = new Map<string, number>();
    poolTemplates.slice(0, 5).forEach((tpl) => {
      const seenInTpl = new Set<string>();
      tpl.items.forEach((it) => {
        const norm = normalizePackingItemName(it.name);
        if (!seenInTpl.has(norm)) {
          seenInTpl.add(norm);
          countByNorm.set(norm, (countByNorm.get(norm) || 0) + 1);
        }
      });
    });

    const frequentLibItems = activeUnitLib
      .filter((lib) => (countByNorm.get(lib.normalizedName) || 0) >= 1)
      .sort(
        (a, b) =>
          (countByNorm.get(b.normalizedName) || 0) - (countByNorm.get(a.normalizedName) || 0) ||
          b.useCount - a.useCount
      )
      .slice(0, 6);

    if (frequentLibItems.length > 0) {
      const top = frequentLibItems[0];
      const topCount = countByNorm.get(top.normalizedName) || top.useCount;
      const eventWord =
        matchingTemplates.length > 0
          ? PACKING_EVENT_TYPE_LABELS[eventType].toLowerCase()
          : 'packing';
      suggestions.push({
        id: `sug_recent_${unitId}_${eventType}`,
        kind: 'recently_used',
        headline:
          topCount >= 2
            ? `You packed ${top.usualQuantity} ${top.name} in your last ${topCount} ${eventWord} lists. Add them?`
            : `Recently used in ${PACKING_EVENT_TYPE_LABELS[eventType]}`,
        detail: `${frequentLibItems.length} remembered item${frequentLibItems.length === 1 ? '' : 's'} with saved bags & notes`,
        items: frequentLibItems,
      });
    }
  }

  // 2. Often packed together cluster based on coPackedCounts
  const withCoPacked = activeUnitLib
    .filter((l) => Object.keys(l.coPackedCounts).length > 0)
    .sort((a, b) => b.useCount - a.useCount);

  if (withCoPacked.length >= 2) {
    const anchor = withCoPacked[0];
    const partnerNorms = Object.entries(anchor.coPackedCounts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4)
      .map(([norm]) => norm);

    const cluster = [
      anchor,
      ...partnerNorms
        .map((norm) => activeUnitLib.find((l) => l.normalizedName === norm))
        .filter((x): x is PackingLibraryItem => Boolean(x)),
    ];

    if (cluster.length >= 2) {
      suggestions.push({
        id: `sug_together_${anchor.id}`,
        kind: 'often_together',
        headline: `Often packed together with ${anchor.name}`,
        detail: cluster
          .slice(0, 4)
          .map((c) => `${c.usualQuantity > 1 ? `${c.usualQuantity} ` : ''}${c.name}`)
          .join(' · '),
        items: cluster,
      });
    }
  }

  return suggestions;
}

export function renameLibraryItemInList(
  library: PackingLibraryItem[],
  itemId: string,
  newName: string,
  nowIso: string
): PackingLibraryItem[] {
  const clean = newName.trim();
  if (!clean) return library;
  const norm = normalizePackingItemName(clean);
  return library.map((entry) =>
    entry.id === itemId
      ? { ...entry, name: clean, normalizedName: norm, updatedAt: nowIso }
      : entry
  );
}

export function mergeLibraryItemsInList(
  library: PackingLibraryItem[],
  sourceId: string,
  targetId: string,
  nowIso: string
): PackingLibraryItem[] {
  if (sourceId === targetId) return library;
  const source = library.find((l) => l.id === sourceId);
  const target = library.find((l) => l.id === targetId);
  if (!source || !target) return library;

  const mergedCoPacked: Record<string, number> = { ...target.coPackedCounts };
  Object.entries(source.coPackedCounts).forEach(([k, v]) => {
    if (k !== target.normalizedName) {
      mergedCoPacked[k] = Math.min(99, (mergedCoPacked[k] || 0) + v);
    }
  });
  delete mergedCoPacked[source.normalizedName];

  const mergedRecent = Array.from(
    new Set([...target.recentTemplateIds, ...source.recentTemplateIds])
  ).slice(0, 12);

  return library
    .filter((l) => l.id !== sourceId)
    .map((entry) =>
      entry.id === targetId
        ? {
            ...entry,
            useCount: entry.useCount + source.useCount,
            usualContainer: entry.usualContainer || source.usualContainer,
            usualNote: entry.usualNote || source.usualNote,
            usualRememberNote: entry.usualRememberNote || source.usualRememberNote,
            recentTemplateIds: mergedRecent,
            coPackedCounts: mergedCoPacked,
            lastUsedAtIso:
              entry.lastUsedAtIso >= source.lastUsedAtIso
                ? entry.lastUsedAtIso
                : source.lastUsedAtIso,
            updatedAt: nowIso,
          }
        : entry
    );
}

export function archiveLibraryItemInList(
  library: PackingLibraryItem[],
  itemId: string,
  archived: boolean,
  nowIso: string
): PackingLibraryItem[] {
  return library.map((entry) =>
    entry.id === itemId ? { ...entry, archived, updatedAt: nowIso } : entry
  );
}

// ---------------------------------------------------------------------------
// Progress Calculation (Items + Bags / Containers)
// ---------------------------------------------------------------------------

export interface PackingProgressMetrics {
  totalItems: number;
  packedItems: number;
  requiredItems: number;
  packedRequiredItems: number;
  itemPercent: number;
  totalContainers: number;
  completedContainers: number;
  containerPercent: number;
  warningItemCount: number;
  packDownReturned: number;
  packDownMissing: number;
  packDownDamaged: number;
}

export function computePackingProgress(
  template: PackingTemplate,
  run: PackingRun | null | undefined
): PackingProgressMetrics {
  const items = template.items;
  const totalItems = items.length;
  let packedItems = 0;
  let requiredItems = 0;
  let packedRequiredItems = 0;
  let warningItemCount = 0;
  let packDownReturned = 0;
  let packDownMissing = 0;
  let packDownDamaged = 0;

  const containerTotals = new Map<string, { total: number; packed: number }>();

  items.forEach((item) => {
    const state = run?.itemStates?.[item.id];
    const isPacked = Boolean(state?.packed);
    if (isPacked) packedItems += 1;
    if (!item.optional) {
      requiredItems += 1;
      if (isPacked) packedRequiredItems += 1;
    }
    if (item.status !== 'ready') {
      warningItemCount += 1;
    }

    const pd = run?.packDownResults?.[item.id];
    if (pd?.status === 'returned') packDownReturned += 1;
    if (pd?.status === 'missing') packDownMissing += 1;
    if (pd?.status === 'damaged') packDownDamaged += 1;

    const bucket = item.container.trim() || DEFAULT_CONTAINER_LABEL;
    const prev = containerTotals.get(bucket) || { total: 0, packed: 0 };
    prev.total += 1;
    if (isPacked) prev.packed += 1;
    containerTotals.set(bucket, prev);
  });

  const totalContainers = containerTotals.size;
  let completedContainers = 0;
  containerTotals.forEach((entry) => {
    if (entry.total > 0 && entry.packed >= entry.total) {
      completedContainers += 1;
    }
  });

  return {
    totalItems,
    packedItems,
    requiredItems,
    packedRequiredItems,
    itemPercent: totalItems === 0 ? 0 : Math.round((packedItems / totalItems) * 100),
    totalContainers,
    completedContainers,
    containerPercent:
      totalContainers === 0 ? 0 : Math.round((completedContainers / totalContainers) * 100),
    warningItemCount,
    packDownReturned,
    packDownMissing,
    packDownDamaged,
  };
}

// ---------------------------------------------------------------------------
// Permissions (RBAC)
// ---------------------------------------------------------------------------

export function canEditPackingForUnit(
  profile: UserProfile | null | undefined,
  unitId: AssignableUnitId
): boolean {
  if (!profile) return false;
  if (profile.role === 'admin' || profile.role === 'hod') return true;
  if (profile.role === 'unit_head' && profile.unitId === unitId) return true;
  return false;
}

export function canManagePackingTemplates(profile: UserProfile | null | undefined): boolean {
  if (!profile) return false;
  return profile.role === 'admin' || profile.role === 'hod' || profile.role === 'unit_head';
}

export function canViewPackingForUnit(
  profile: UserProfile | null | undefined,
  unitId: AssignableUnitId
): boolean {
  if (!profile) return false;
  if (profile.role === 'admin' || profile.role === 'hod') return true;
  return profile.unitId === unitId;
}

export function canTickPackingRunItem(
  profile: UserProfile | null | undefined,
  templateUnitId: AssignableUnitId,
  item: PackingItem,
  run: PackingRun | null | undefined
): boolean {
  if (!profile) return false;
  if (canEditPackingForUnit(profile, templateUnitId)) return true;
  if (profile.unitId !== templateUnitId) return false;

  const assignedUid = run?.itemStates?.[item.id]?.assignedToUid || item.assignedToUid;
  const assignedName = (run?.itemStates?.[item.id]?.assignedToName || item.assignedToName || '')
    .trim()
    .toLowerCase();

  // Member can tick items explicitly assigned to them
  if (assignedUid && assignedUid === profile.uid) return true;
  if (assignedName && assignedName === profile.displayName.trim().toLowerCase()) return true;
  return false;
}
