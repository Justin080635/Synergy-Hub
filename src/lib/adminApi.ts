import { getDownloadURL, ref, uploadBytesResumable } from 'firebase/storage';
import type { User } from 'firebase/auth';
import * as XLSX from 'xlsx';
import { storage } from './firebase';
import type { RawParsedRosterRow } from '../domain/rosterParser';

export const MAX_UPLOAD_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB

export const ROSTER_ALLOWED_EXTENSIONS = ['.xlsx', '.xls', '.csv', '.pdf'] as const;
export const DOC_ALLOWED_EXTENSIONS = [
  '.pdf',
  '.docx',
  '.doc',
  '.xlsx',
  '.xls',
  '.csv',
  '.txt',
  '.md',
] as const;

export function getExtension(fileName: string): string {
  const dot = fileName.lastIndexOf('.');
  return dot >= 0 ? fileName.slice(dot).toLowerCase() : '';
}

export function sanitizeStorageFileName(fileName: string): string {
  const cleaned = fileName
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .replace(/_+/g, '_')
    .slice(0, 140);
  return cleaned || `document_${Date.now()}`;
}

export function validateUploadFile(
  file: File,
  allowedExtensions: readonly string[],
  kindLabel: string,
): string | null {
  if (!file) return `Choose a ${kindLabel} file first.`;
  if (file.size === 0) {
    return `That file is empty (0 bytes). Pick a valid ${kindLabel} file and try again.`;
  }
  if (file.size > MAX_UPLOAD_SIZE_BYTES) {
    return `That file is over 10 MB. Compress or split it and upload again.`;
  }
  const ext = getExtension(file.name);
  if (!allowedExtensions.includes(ext)) {
    return `Unsupported file type (${ext || 'unknown'}). Upload ${allowedExtensions.join(', ')}.`;
  }
  return null;
}

/**
 * Uploads a file to Firebase Storage with progress reporting (0–100).
 * In preview mode, simulates progress cleanly without touching Firebase Storage.
 */
export async function uploadFileToStorage(params: {
  file: File;
  storagePath: string;
  isPreviewMode: boolean;
  onProgress?: (percent: number) => void;
}): Promise<{ fileUrl: string; storagePath: string; fileName: string }> {
  const { file, storagePath, isPreviewMode, onProgress } = params;

  if (isPreviewMode) {
    onProgress?.(35);
    await new Promise((r) => setTimeout(r, 120));
    onProgress?.(100);
    return {
      fileUrl: '',
      storagePath,
      fileName: file.name.slice(0, 200),
    };
  }

  return new Promise((resolve, reject) => {
    const storageRef = ref(storage, storagePath);
    const task = uploadBytesResumable(storageRef, file, {
      contentType: file.type || 'application/octet-stream',
    });

    task.on(
      'state_changed',
      (snapshot) => {
        if (snapshot.totalBytes > 0) {
          const pct = Math.round((snapshot.bytesTransferred / snapshot.totalBytes) * 100);
          onProgress?.(pct);
        }
      },
      (error) => {
        const msg =
          error?.code === 'storage/unauthorized'
            ? 'Your role does not have permission to upload files to this unit.'
            : 'We could not upload that file to cloud storage right now. Check your connection and try again.';
        reject(new Error(msg));
      },
      async () => {
        try {
          const fileUrl = await getDownloadURL(task.snapshot.ref);
          onProgress?.(100);
          resolve({
            fileUrl,
            storagePath,
            fileName: file.name.slice(0, 200),
          });
        } catch {
          reject(new Error('File uploaded, but we could not fetch its download link.'));
        }
      },
    );
  });
}

/**
 * Deterministic preview-only spreadsheet parser so preview testing can validate real
 * good and malformed files without needing live Firebase Auth credentials.
 */
async function parseRosterLocallyForPreview(file: File): Promise<{
  rows: RawParsedRosterRow[];
  warnings: string[];
}> {
  const ext = getExtension(file.name);
  const buf = await file.arrayBuffer();

  if (ext === '.pdf') {
    const header = new TextDecoder('ascii').decode(buf.slice(0, 5));
    if (header !== '%PDF-') {
      throw new Error(
        'That file does not look like a valid PDF. Export it again as a PDF or Excel (.xlsx) file and retry.',
      );
    }
    throw new Error(
      'Sign in with Google to parse PDF rosters with Gemini AI, or upload a .xlsx / .csv roster in preview mode.',
    );
  }

  let workbook: XLSX.WorkBook;
  try {
    workbook = XLSX.read(new Uint8Array(buf), { type: 'array', cellDates: true });
  } catch {
    throw new Error(
      'We could not read that spreadsheet. Check that it is a valid .xlsx or .csv file and try again.',
    );
  }

  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) {
    throw new Error('This spreadsheet has no readable sheets.');
  }

  const sheet = workbook.Sheets[firstSheetName];
  const jsonRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
    raw: false,
    defval: '',
  });

  if (jsonRows.length === 0) {
    throw new Error(
      'No roster rows were found in this file. Make sure it has columns for date, unit, duty, and member name.',
    );
  }

  const pick = (row: Record<string, unknown>, candidates: string[]): string => {
    for (const key of Object.keys(row)) {
      const lower = key.trim().toLowerCase();
      if (candidates.some((c) => lower.includes(c))) {
        const val = String(row[key] ?? '').trim();
        if (val) return val;
      }
    }
    return '';
  };

  const rows: RawParsedRosterRow[] = jsonRows
    .map((r) => ({
      date: pick(r, ['date', 'day']),
      service: pick(r, ['service', 'event']),
      unit: pick(r, ['unit', 'team', 'dept']),
      duty: pick(r, ['duty', 'role', 'position', 'assignment']),
      memberName: pick(r, ['member', 'name', 'assignee', 'person', 'who']),
      packingItems: pick(r, ['packing item', 'items', 'gear', 'equipment', 'pack']),
      packingTime: pick(r, ['packing time', 'pack time']),
      packingVenue: pick(r, ['packing venue', 'venue', 'pickup', 'store']),
      setupLocation: pick(r, ['setup location', 'location', 'station', 'booth']),
      setupTime: pick(r, ['setup time', 'call time']),
      notes: pick(r, ['note', 'comment']),
    }))
    .filter(
      (row) =>
        Boolean(row.date || row.service || row.unit || row.duty || row.memberName),
    );

  if (rows.length === 0) {
    throw new Error(
      'We could not find recognizable roster columns (date, unit, duty, member name). Check the headers or enter duties manually.',
    );
  }

  return { rows, warnings: [] };
}

/**
 * Sends an uploaded Excel (.xlsx) or PDF roster to the server-side Gemini parser endpoint.
 */
export async function parseRosterFileWithGemini(params: {
  file: File;
  firebaseUser: User | null;
  isPreviewMode: boolean;
  lockedUnitId?: string;
  memberNames: string[];
  serviceNames: string[];
  onProgress?: (percent: number) => void;
}): Promise<{ rows: RawParsedRosterRow[]; warnings: string[] }> {
  const {
    file,
    firebaseUser,
    isPreviewMode,
    lockedUnitId,
    memberNames,
    serviceNames,
    onProgress,
  } = params;

  const validationError = validateUploadFile(file, ROSTER_ALLOWED_EXTENSIONS, 'roster');
  if (validationError) {
    throw new Error(validationError);
  }

  onProgress?.(20);

  if (isPreviewMode || !firebaseUser) {
    const local = await parseRosterLocallyForPreview(file);
    onProgress?.(100);
    return local;
  }

  const idToken = await firebaseUser.getIdToken();
  const formData = new FormData();
  formData.append('file', file);
  if (lockedUnitId) formData.append('lockedUnitId', lockedUnitId);
  formData.append('memberNames', memberNames.join(', '));
  formData.append('serviceNames', serviceNames.join(', '));

  onProgress?.(55);

  const response = await fetch('/api/admin/parse-roster', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${idToken}`,
    },
    body: formData,
  });

  onProgress?.(90);

  const data = (await response.json().catch(() => ({}))) as {
    rows?: RawParsedRosterRow[];
    warnings?: string[];
    error?: string;
  };

  if (!response.ok) {
    throw new Error(
      data.error || 'We could not parse that roster file. Check the format and try again.',
    );
  }

  onProgress?.(100);
  return {
    rows: Array.isArray(data.rows) ? data.rows : [],
    warnings: Array.isArray(data.warnings) ? data.warnings : [],
  };
}

/**
 * Fallback helper called ONLY when the deterministic rule-based parser leaves unreadable lines.
 * Never blocks or throws away already-parsed deterministic rows if AI is offline or unavailable.
 */
export async function parseUnreadableRosterLinesWithGemini(params: {
  unreadableLines: { lineNumber: number; text: string; reason: string }[];
  titleLine: string;
  month: number | null;
  year: number | null;
  unitHint?: string;
  dutyRoleHint?: string;
  memberNames: string[];
  serviceNames: string[];
  firebaseUser: User | null;
  isPreviewMode: boolean;
}): Promise<{
  rows: RawParsedRosterRow[];
  warnings: string[];
  unavailable: boolean;
}> {
  if (params.unreadableLines.length === 0) {
    return { rows: [], warnings: [], unavailable: false };
  }

  // Offline or preview mode: keep readable deterministic rows & surface unreadable lines for manual fix
  if (
    params.isPreviewMode ||
    !params.firebaseUser ||
    (typeof navigator !== 'undefined' && !navigator.onLine)
  ) {
    return {
      rows: [],
      warnings: [
        'AI helper is offline right now. Your readable lines were converted — review or fix the flagged lines manually below.',
      ],
      unavailable: true,
    };
  }

  try {
    const idToken = await params.firebaseUser.getIdToken();
    const response = await fetch('/api/admin/parse-roster-fallback', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        unreadableLines: params.unreadableLines.map((l) => ({
          lineNumber: l.lineNumber,
          text: l.text,
        })),
        titleLine: params.titleLine,
        month: params.month,
        year: params.year,
        unitHint: params.unitHint ?? '',
        dutyRoleHint: params.dutyRoleHint ?? '',
        memberNames: params.memberNames.slice(0, 120),
        serviceNames: params.serviceNames.slice(0, 20),
      }),
    });

    if (!response.ok) {
      return {
        rows: [],
        warnings: [
          'AI fallback could not be reached. Your readable lines are ready — fix the remaining lines manually below.',
        ],
        unavailable: true,
      };
    }

    const data = (await response.json().catch(() => ({}))) as {
      rows?: RawParsedRosterRow[];
      warnings?: string[];
      unavailable?: boolean;
    };

    return {
      rows: Array.isArray(data.rows) ? data.rows : [],
      warnings: Array.isArray(data.warnings) ? data.warnings : [],
      unavailable: Boolean(data.unavailable),
    };
  } catch {
    return {
      rows: [],
      warnings: [
        'AI fallback is temporarily unavailable. Your readable lines are ready — fix any flagged lines manually below.',
      ],
      unavailable: true,
    };
  }
}

/**
 * Extracts searchable plain text from an uploaded SOP or Rules document via server-side API.
 */
export async function extractDocumentText(params: {
  file: File;
  firebaseUser: User | null;
  isPreviewMode: boolean;
  onProgress?: (percent: number) => void;
}): Promise<{ extractedText: string; summary: string; fileName: string }> {
  const { file, firebaseUser, isPreviewMode, onProgress } = params;

  const validationError = validateUploadFile(file, DOC_ALLOWED_EXTENSIONS, 'document');
  if (validationError) {
    throw new Error(validationError);
  }

  onProgress?.(25);

  if (isPreviewMode || !firebaseUser) {
    const ext = getExtension(file.name);
    if (ext === '.txt' || ext === '.md' || ext === '.csv') {
      const text = (await file.text()).trim();
      if (!text) throw new Error('That file has no readable text.');
      onProgress?.(100);
      return {
        extractedText: text.slice(0, 39000),
        summary: text.split(/\r?\n/)[0]?.slice(0, 240) ?? '',
        fileName: file.name,
      };
    }
    if (ext === '.xlsx' || ext === '.xls') {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(new Uint8Array(buf), { type: 'array' });
      const sheet = wb.Sheets[wb.SheetNames[0]];
      const csv = sheet ? XLSX.utils.sheet_to_csv(sheet).trim() : '';
      if (!csv) throw new Error('That spreadsheet is empty.');
      onProgress?.(100);
      return {
        extractedText: csv.slice(0, 39000),
        summary: csv.split(/\r?\n/)[0]?.slice(0, 240) ?? '',
        fileName: file.name,
      };
    }
    onProgress?.(100);
    return {
      extractedText: `Uploaded file "${file.name}". Sign in with Google to run automatic PDF/Word extraction, or paste the guide text here.`,
      summary: `Uploaded guide: ${file.name}`,
      fileName: file.name,
    };
  }

  const idToken = await firebaseUser.getIdToken();
  const formData = new FormData();
  formData.append('file', file);

  onProgress?.(60);

  const response = await fetch('/api/admin/extract-document', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${idToken}`,
    },
    body: formData,
  });

  onProgress?.(90);

  const data = (await response.json().catch(() => ({}))) as {
    extractedText?: string;
    summary?: string;
    fileName?: string;
    error?: string;
  };

  if (!response.ok) {
    throw new Error(
      data.error || 'We could not extract text from that file. You can still type or paste it below.',
    );
  }

  onProgress?.(100);
  return {
    extractedText: data.extractedText ?? '',
    summary: data.summary ?? '',
    fileName: data.fileName ?? file.name,
  };
}
