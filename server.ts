import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import mammoth from 'mammoth';
import * as XLSX from 'xlsx';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { BOOTSTRAPPED_ADMIN_EMAIL, isValidRole } from './src/domain/permissions.ts';
import {
  DEFAULT_SYNC_DAILY_LIMIT,
  MAX_SYNC_CONTEXT_CHARS,
  MAX_SYNC_CONTEXT_ITEMS,
  MAX_SYNC_HISTORY_TURNS,
  MAX_SYNC_QUESTION_CHARS,
  SYNC_ERROR_MESSAGE,
  SYNC_FALLBACK_MESSAGE,
  SYNC_SYSTEM_PROMPT,
  SyncDailyRateLimiter,
  SyncResponseCache,
  clampDailyLimit,
} from './src/domain/syncRetrieval.ts';
import {
  SYNC_MISSING_SOP_MESSAGE,
  extractCompletedSyncStreamParts,
  normalizeSyncStructuredReply,
  structuredReplyToPlainText,
} from './src/domain/syncStructured.ts';
import {
  SyncRequestLogStore,
  classifySyncError,
  formatSyncTimingLine,
  type SyncDiagnosticCheckResult,
  type SyncDiagnosticReport,
} from './src/domain/syncDiagnostics.ts';
import type {
  SyncContextItem,
  SyncHistoryTurn,
  SyncStructuredReply,
  UserRole,
} from './src/types/synergy.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT ?? 3000);
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB

interface FirebaseAppletConfig {
  projectId: string;
  firestoreDatabaseId?: string;
  storageBucket?: string;
}

const firebaseConfig: FirebaseAppletConfig = JSON.parse(
  fs.readFileSync(path.resolve(__dirname, 'firebase-applet-config.json'), 'utf8'),
);

// ---------------------------------------------------------------------------
// Firebase ID Token Verification (RS256 against Google Secure Token certs)
// ---------------------------------------------------------------------------
const CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';
let cachedCerts: Record<string, string> = {};
let certsExpiresAtMs = 0;

async function getFirebasePublicCerts(): Promise<Record<string, string>> {
  if (Date.now() < certsExpiresAtMs && Object.keys(cachedCerts).length > 0) {
    return cachedCerts;
  }
  const resp = await fetch(CERTS_URL);
  if (!resp.ok) {
    throw new Error('Unable to verify sign-in credentials right now.');
  }
  const json = (await resp.json()) as Record<string, string>;
  const cacheControl = resp.headers.get('cache-control') ?? '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const maxAgeSec = maxAgeMatch ? Number(maxAgeMatch[1]) : 3600;
  cachedCerts = json;
  certsExpiresAtMs = Date.now() + Math.max(60, maxAgeSec) * 1000;
  return cachedCerts;
}

interface VerifiedFirebaseUser {
  uid: string;
  email: string;
  emailVerified: boolean;
}

interface AuthedRequest extends Request {
  authedUser?: VerifiedFirebaseUser;
  idToken?: string;
}

function decodeBase64UrlJson<T>(segment: string): T {
  const padded = segment.replace(/-/g, '+').replace(/_/g, '/');
  const jsonStr = Buffer.from(padded, 'base64').toString('utf8');
  return JSON.parse(jsonStr) as T;
}

async function verifyFirebaseIdToken(idToken: string): Promise<VerifiedFirebaseUser> {
  const parts = idToken.split('.');
  if (parts.length !== 3) {
    throw new Error('Invalid authentication token.');
  }
  const [headerB64, payloadB64, signatureB64] = parts;
  const header = decodeBase64UrlJson<{ alg?: string; kid?: string }>(headerB64);
  if (header.alg !== 'RS256' || !header.kid) {
    throw new Error('Unsupported token signature algorithm.');
  }

  const certs = await getFirebasePublicCerts();
  const certPem = certs[header.kid];
  if (!certPem) {
    throw new Error('Unknown signing key.');
  }

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();
  const sigBuf = Buffer.from(
    signatureB64.replace(/-/g, '+').replace(/_/g, '/'),
    'base64',
  );
  if (!verifier.verify(certPem, sigBuf)) {
    throw new Error('Invalid token signature.');
  }

  const payload = decodeBase64UrlJson<{
    aud?: string;
    iss?: string;
    sub?: string;
    exp?: number;
    iat?: number;
    email?: string;
    email_verified?: boolean;
  }>(payloadB64);

  const nowSec = Math.floor(Date.now() / 1000);
  const expectedIssuer = `https://securetoken.google.com/${firebaseConfig.projectId}`;
  if (
    payload.aud !== firebaseConfig.projectId ||
    payload.iss !== expectedIssuer ||
    !payload.sub ||
    typeof payload.exp !== 'number' ||
    payload.exp <= nowSec ||
    typeof payload.iat !== 'number' ||
    payload.iat > nowSec + 300
  ) {
    throw new Error('Authentication token expired or invalid.');
  }
  if (!payload.email_verified) {
    throw new Error('Verified email required.');
  }

  return {
    uid: payload.sub,
    email: payload.email ?? '',
    emailVerified: true,
  };
}

async function requireFirebaseAuth(
  req: AuthedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({
      error: 'Please sign in with your Synergy Hub account before uploading files.',
    });
    return;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Missing authentication token.' });
    return;
  }
  try {
    req.authedUser = await verifyFirebaseIdToken(token);
    req.idToken = token;
    next();
  } catch (err) {
    res.status(401).json({
      error:
        err instanceof Error
          ? err.message
          : 'Your session expired. Sign in again and retry.',
    });
  }
}

// ---------------------------------------------------------------------------
// Sync AI Assistant: Rate Limiter, Short-TTL Cache, Timing Logs & Config Sync
// ---------------------------------------------------------------------------
const SYNC_MODEL_NAME = 'gemini-3.5-flash-lite';
// ROOT CAUSE FIX: Passing the large flat union SYNC_RESPONSE_SCHEMA to Gemini's
// constrained-decoding FSM intermittently triggers infinite repetition loops
// ("111111..." / "ηηηηη...") until truncation ("Unterminated string in JSON").
// Using responseMimeType: 'application/json' + SYNC_JSON_SHAPE_GUIDE in
// systemInstruction with gemini-3.5-flash-lite + ThinkingLevel.LOW + strict
// server-side normalization eliminates the loop and cuts first-token latency to ~0.4-0.7s.
const SYNC_THINKING_LEVEL = ThinkingLevel.LOW;
const SYNC_MAX_OUTPUT_TOKENS = 2048;
const SYNC_MAX_RAW_OUTPUT_CHARS = 16_000;
const SYNC_STREAM_TIMEOUT_MS = 28_000;

const SYNC_JSON_SHAPE_GUIDE = `
OUTPUT JSON FORMAT (return ONLY a single valid JSON object matching this exact schema):
{
  "intro": "Short warm 1-sentence intro line summarizing the answer",
  "blocks": [
    { "type": "steps", "title": "...", "eventLabel": "...", "eventKey": "sunday|tuesday|rehearsal|setup", "sourceId": "exact SOURCE_ID", "sourceSopTitle": "...", "sourceSopVersion": "...", "steps": [{ "id": "s1", "number": 1, "text": "...", "time": "...", "whyItMatters": "...", "safety": false }] },
    { "type": "packing", "title": "...", "assignedTo": "...", "packingTime": "...", "packingVenue": "...", "setupLocation": "...", "items": ["..."] },
    { "type": "schedule", "title": "...", "scheduleItems": [{ "label": "...", "dayLabel": "...", "fallbackTimeLeft": "...", "location": "...", "highlight": true }] },
    { "type": "person_duty", "name": "...", "unitName": "...", "dutyRole": "...", "serviceName": "...", "dateIso": "YYYY-MM-DD", "setupTime": "...", "location": "...", "notes": "..." },
    { "type": "kpi", "title": "...", "currentValue": "...", "target": "...", "percent": 90, "period": "...", "ownerLevel": "unit|hod", "description": "..." },
    { "type": "contact", "name": "...", "roleLabel": "...", "unitName": "...", "note": "...", "messageText": "..." },
    { "type": "warning", "title": "...", "body": "..." },
    { "type": "action_items", "title": "...", "subtitle": "...", "items": [{ "id": "...", "text": "...", "unitId": "console|maintenance-electrical|audio-editing|quality-control", "unitName": "...", "status": "new|in_review|planned|done|verified|wont_do", "severity": "low|medium|high", "categoryLabel": "...", "equipmentTag": "...", "ownerName": "...", "dueDate": "YYYY-MM-DD", "ageLabel": "...", "repeatSummary": "..." }] },
    { "type": "text", "title": "...", "body": "..." }
  ],
  "followUps": ["2-3 short tappable follow-up questions"],
  "clarification": null,
  "citedSourceIds": ["exact SOURCE_IDs from CONTEXT"],
  "unanswered": false
}
Include ONLY the relevant block(s) for the question. Omit unused keys. Never reveal anonymous reporters.`;

async function withTransient503Retry<T>(fn: () => Promise<T>): Promise<T> {
  const delays = [600, 1400];
  let lastErr: unknown;
  for (let attempt = 0; attempt <= delays.length; attempt += 1) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isTransient503 =
        msg.includes('503') ||
        msg.includes('UNAVAILABLE') ||
        msg.toLowerCase().includes('high demand');
      if (!isTransient503 || attempt === delays.length) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, delays[attempt]));
    }
  }
  throw lastErr;
}

const syncRateLimiter = new SyncDailyRateLimiter(DEFAULT_SYNC_DAILY_LIMIT);
const syncResponseCache = new SyncResponseCache();
const syncLogStore = new SyncRequestLogStore(50);
let syncConfigLastSyncedMs = 0;

async function refreshSyncDailyLimitFromFirestore(idToken: string): Promise<void> {
  if (Date.now() - syncConfigLastSyncedMs < 60_000) return;
  syncConfigLastSyncedMs = Date.now();
  try {
    const dbId = firebaseConfig.firestoreDatabaseId || '(default)';
    const url = `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/${encodeURIComponent(dbId)}/documents/syncConfig/default`;
    const resp = await fetch(url, {
      headers: { Authorization: `Bearer ${idToken}` },
    });
    if (!resp.ok) return;
    const json = (await resp.json()) as {
      fields?: { dailyLimitPerUser?: { integerValue?: string; doubleValue?: number } };
    };
    const rawInt = json.fields?.dailyLimitPerUser?.integerValue;
    const rawNum = rawInt ? Number(rawInt) : json.fields?.dailyLimitPerUser?.doubleValue;
    if (typeof rawNum === 'number' && Number.isFinite(rawNum)) {
      syncRateLimiter.setLimit(clampDailyLimit(rawNum));
    }
  } catch {
    // Non-fatal: keep current in-memory limit
  }
}

async function verifyServerAdmin(
  user: VerifiedFirebaseUser,
  idToken: string,
): Promise<boolean> {
  if (
    user.emailVerified &&
    user.email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()
  ) {
    return true;
  }
  try {
    const dbId = firebaseConfig.firestoreDatabaseId || '(default)';
    const url = `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/${encodeURIComponent(dbId)}/documents/admins/${encodeURIComponent(user.uid)}`;
    const resp = await fetch(url, {
      headers: { Authorization: `Bearer ${idToken}` },
    });
    return resp.ok;
  } catch {
    return false;
  }
}

const verifiedRoleCache = new Map<string, { role: UserRole; expiresAtMs: number }>();
const VERIFIED_ROLE_CACHE_TTL_MS = 60_000;

async function fetchVerifiedUserRole(
  user: VerifiedFirebaseUser,
  idToken: string,
  fallbackRole: UserRole,
): Promise<UserRole> {
  if (
    user.emailVerified &&
    user.email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()
  ) {
    return 'admin';
  }
  const cached = verifiedRoleCache.get(user.uid);
  if (cached && Date.now() < cached.expiresAtMs) {
    return cached.role;
  }
  try {
    const dbId = firebaseConfig.firestoreDatabaseId || '(default)';
    const url = `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/${encodeURIComponent(dbId)}/documents/users/${encodeURIComponent(user.uid)}`;
    const resp = await fetch(url, {
      headers: { Authorization: `Bearer ${idToken}` },
    });
    if (!resp.ok) return 'member';
    const json = (await resp.json()) as {
      fields?: { role?: { stringValue?: string } };
    };
    const storedRole = json.fields?.role?.stringValue ?? '';
    const verified: UserRole = isValidRole(storedRole) ? storedRole : 'member';
    verifiedRoleCache.set(user.uid, {
      role: verified,
      expiresAtMs: Date.now() + VERIFIED_ROLE_CACHE_TTL_MS,
    });
    return verified;
  } catch {
    return fallbackRole === 'member' ? 'member' : 'member';
  }
}

// ---------------------------------------------------------------------------
// Shared Server-Side Gemini Client
// ---------------------------------------------------------------------------
function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured on the server. Add it in Settings > Secrets to parse files with Gemini.',
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

// ---------------------------------------------------------------------------
// Upload Helpers
// ---------------------------------------------------------------------------
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 },
});

function getFileExtension(fileName: string): string {
  const idx = fileName.lastIndexOf('.');
  return idx >= 0 ? fileName.slice(idx).toLowerCase() : '';
}

function isPdfBuffer(buf: Buffer): boolean {
  return buf.length >= 5 && buf.subarray(0, 5).toString('ascii') === '%PDF-';
}

function extractSpreadsheetText(buffer: Buffer): { text: string; rowCount: number } {
  const workbook = XLSX.read(buffer, { type: 'buffer', cellDates: true });
  if (!workbook.SheetNames || workbook.SheetNames.length === 0) {
    throw new Error('This spreadsheet has no readable sheets.');
  }

  const sections: string[] = [];
  let totalRows = 0;

  for (const sheetName of workbook.SheetNames.slice(0, 8)) {
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) continue;
    const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
      header: 1,
      raw: false,
      defval: '',
    });
    const nonEmpty = rows.filter(
      (r) => Array.isArray(r) && r.some((cell) => String(cell ?? '').trim().length > 0),
    );
    if (nonEmpty.length === 0) continue;
    totalRows += nonEmpty.length;
    const lines = nonEmpty.slice(0, 250).map((r) =>
      r.map((cell) => String(cell ?? '').replace(/\s+/g, ' ').trim()).join(' | '),
    );
    sections.push(`--- Sheet: ${sheetName} ---\n${lines.join('\n')}`);
  }

  const combined = sections.join('\n\n').trim();
  if (!combined || totalRows === 0) {
    throw new Error('The uploaded spreadsheet appears to be empty.');
  }

  return { text: combined.slice(0, 38000), rowCount: totalRows };
}

function formatGeminiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('GEMINI_API_KEY') || raw.includes('API_KEY_INVALID') || raw.includes('PERMISSION_DENIED')) {
    return {
      status: 503,
      message:
        'Gemini parsing is unavailable right now. Please check the API key in Settings > Secrets, or add entries manually.',
    };
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    return {
      status: 429,
      message: 'Parsing quota was reached temporarily. Wait a moment and try again, or enter rows manually.',
    };
  }
  return {
    status: 500,
    message: 'We ran into a snag reading that file. Check the file format and try again.',
  };
}

// ---------------------------------------------------------------------------
// Express App & API Routes
// ---------------------------------------------------------------------------
const app = express();
app.use(express.json({ limit: '2mb' }));

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ ok: true });
});

// 1. Parse uploaded Excel (.xlsx/.xls/.csv) or PDF roster using Gemini
app.post(
  '/api/admin/parse-roster',
  requireFirebaseAuth,
  (req: Request, res: Response, next: NextFunction) => {
    upload.single('file')(req, res, (err: unknown) => {
      if (err) {
        const message =
          err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE'
            ? 'That file is larger than 10 MB. Upload a smaller roster file.'
            : 'We could not accept that file upload. Try again with a .xlsx or .pdf file.';
        res.status(400).json({ error: message });
        return;
      }
      next();
    });
  },
  async (req: AuthedRequest, res: Response) => {
    const file = req.file;
    if (!file || !file.buffer || file.buffer.length === 0) {
      res.status(400).json({
        error: 'The uploaded file is empty. Pick an Excel (.xlsx) or PDF roster with schedule rows.',
      });
      return;
    }

    const ext = getFileExtension(file.originalname);
    const allowedExts = ['.xlsx', '.xls', '.csv', '.pdf'];
    if (!allowedExts.includes(ext)) {
      res.status(400).json({
        error: `Unsupported file type (${ext || 'unknown'}). Upload an Excel (.xlsx, .xls, .csv) or PDF (.pdf) roster.`,
      });
      return;
    }

    const lockedUnit = typeof req.body?.lockedUnitId === 'string' ? req.body.lockedUnitId.trim() : '';
    const memberNamesRaw = typeof req.body?.memberNames === 'string' ? req.body.memberNames.slice(0, 4000) : '';
    const serviceNamesRaw = typeof req.body?.serviceNames === 'string' ? req.body.serviceNames.slice(0, 1000) : '';

    const systemInstruction = [
      'You extract church Technical Team Ministry service rosters for Disciples Christian Network (Africa/Lagos timezone).',
      'Return ONLY structured JSON matching the provided schema.',
      'Canonical unit slugs are: "console" (Console), "maintenance-electrical" (Maintenance & Electrical), "audio-editing" (Audio Editing), "quality-control" (Quality Control).',
      'Format dates as YYYY-MM-DD when possible and times as 24-hour HH:mm when possible.',
      'If a field is missing in the source file, leave it as an empty string "" or empty array [] — NEVER invent fake members or fake dates.',
      lockedUnit ? `Scope hint: prioritize rows belonging to unit "${lockedUnit}".` : '',
      serviceNamesRaw ? `Known church services: ${serviceNamesRaw}` : '',
      memberNamesRaw ? `Known team member names: ${memberNamesRaw}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    const responseSchema = {
      type: Type.OBJECT,
      properties: {
        rows: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              date: { type: Type.STRING, description: 'Service date in YYYY-MM-DD format if available' },
              service: { type: Type.STRING, description: 'Church service name (e.g. The Experience, Believer\'s Equip)' },
              unit: { type: Type.STRING, description: 'Unit name or canonical slug' },
              duty: { type: Type.STRING, description: 'Assigned duty or role' },
              memberName: { type: Type.STRING, description: 'Assigned member full name' },
              packingItems: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: 'List of equipment items to pack',
              },
              packingTime: { type: Type.STRING, description: 'Time to pack gear (HH:mm or readable time)' },
              packingVenue: { type: Type.STRING, description: 'Pickup venue / tech store location' },
              setupLocation: { type: Type.STRING, description: 'Where to set up inside the venue' },
              setupTime: { type: Type.STRING, description: 'Setup completion time (HH:mm or readable time)' },
              notes: { type: Type.STRING, description: 'Optional extra notes' },
            },
          },
        },
        warnings: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: 'Any rows or columns that looked ambiguous or incomplete',
        },
      },
      required: ['rows'],
    };

    try {
      const ai = getGeminiClient();
      let contents: unknown;

      if (ext === '.pdf') {
        if (!isPdfBuffer(file.buffer)) {
          res.status(400).json({
            error: 'That file does not look like a valid PDF. Export it again as a PDF or Excel (.xlsx) file and retry.',
          });
          return;
        }
        contents = {
          parts: [
            {
              inlineData: {
                mimeType: 'application/pdf',
                data: file.buffer.toString('base64'),
              },
            },
            {
              text: 'Extract every technical team roster assignment row from this PDF into the JSON schema.',
            },
          ],
        };
      } else {
        let extracted;
        try {
          extracted = extractSpreadsheetText(file.buffer);
        } catch (parseErr) {
          res.status(400).json({
            error:
              parseErr instanceof Error
                ? parseErr.message
                : 'We could not read that spreadsheet. Save it as a clean .xlsx file and try again.',
          });
          return;
        }
        contents = `Extract every technical team roster assignment row from the following spreadsheet table into the JSON schema:\n\n${extracted.text}`;
      }

      const geminiResp = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: contents as Parameters<typeof ai.models.generateContent>[0]['contents'],
        config: {
          systemInstruction,
          responseMimeType: 'application/json',
          responseSchema,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });

      const rawText = (geminiResp.text ?? '').trim();
      if (!rawText) {
        res.status(422).json({
          error: 'No readable roster rows were found in that file. Try a clearer file or enter duties manually.',
        });
        return;
      }

      let parsedJson: { rows?: unknown[]; warnings?: string[] };
      try {
        parsedJson = JSON.parse(rawText) as { rows?: unknown[]; warnings?: string[] };
      } catch {
        res.status(422).json({
          error: 'The roster file was too messy to parse cleanly. Simplify the table columns or enter duties manually.',
        });
        return;
      }

      const rows = Array.isArray(parsedJson.rows) ? parsedJson.rows.slice(0, 120) : [];
      if (rows.length === 0) {
        res.status(422).json({
          error: 'No roster assignments were found in this file. Check that it lists dates, duties, and team members.',
        });
        return;
      }

      res.json({
        rows,
        warnings: Array.isArray(parsedJson.warnings) ? parsedJson.warnings.slice(0, 10) : [],
        fileName: file.originalname,
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  },
);

// 1b. AI Fallback for ONLY the unreadable lines of a pasted roster (deterministic parser runs first on client)
app.post(
  '/api/admin/parse-roster-fallback',
  requireFirebaseAuth,
  async (req: AuthedRequest, res: Response) => {
    const body = (req.body ?? {}) as {
      unreadableLines?: { lineNumber?: number; text?: string }[];
      titleLine?: string;
      month?: number | null;
      year?: number | null;
      unitHint?: string;
      dutyRoleHint?: string;
      memberNames?: string[];
      serviceNames?: string[];
    };

    const rawLines = Array.isArray(body.unreadableLines)
      ? body.unreadableLines
          .filter((item) => item && typeof item.text === 'string' && item.text.trim().length > 0)
          .slice(0, 60)
      : [];

    if (rawLines.length === 0) {
      res.json({ rows: [], warnings: [], unavailable: false });
      return;
    }

    const titleLine = typeof body.titleLine === 'string' ? body.titleLine.slice(0, 200) : '';
    const unitHint = typeof body.unitHint === 'string' ? body.unitHint.slice(0, 80) : '';
    const dutyRoleHint = typeof body.dutyRoleHint === 'string' ? body.dutyRoleHint.slice(0, 80) : '';
    const month = typeof body.month === 'number' && body.month >= 1 && body.month <= 12 ? body.month : null;
    const year = typeof body.year === 'number' && body.year >= 2020 && body.year <= 2099 ? body.year : null;
    const memberNames = Array.isArray(body.memberNames)
      ? body.memberNames.filter((n): n is string => typeof n === 'string').slice(0, 120).join(', ')
      : '';
    const serviceNames = Array.isArray(body.serviceNames)
      ? body.serviceNames.filter((n): n is string => typeof n === 'string').slice(0, 20).join(', ')
      : '';

    const systemInstruction = [
      'You are a fallback parser for ONLY the unreadable lines from a pasted church Technical Team roster (Disciples Christian Network, Africa/Lagos).',
      'Return ONLY structured JSON matching the schema.',
      'Extract one row per (date, person) assignment you can reliably read from the provided lines.',
      'If a line is clearly noise, a greeting, or not a roster assignment, skip it and list it in unresolvedLines.',
      'Format dates as YYYY-MM-DD using the month/year context when day-only.',
      'Never invent people or dates that are not present in the lines.',
      titleLine ? `Roster heading: ${titleLine}` : '',
      month && year ? `Target month/year: ${year}-${String(month).padStart(2, '0')}` : '',
      unitHint ? `Unit hint: ${unitHint}` : '',
      dutyRoleHint ? `Default duty role: ${dutyRoleHint}` : '',
      serviceNames ? `Known services: ${serviceNames}` : '',
      memberNames ? `Known members: ${memberNames}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    const responseSchema = {
      type: Type.OBJECT,
      properties: {
        rows: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              date: { type: Type.STRING, description: 'Service date in YYYY-MM-DD format' },
              service: { type: Type.STRING, description: 'Service name if stated' },
              unit: { type: Type.STRING, description: 'Unit name or canonical slug if stated' },
              duty: { type: Type.STRING, description: 'Duty role name if stated' },
              memberName: { type: Type.STRING, description: 'Assigned person name (keep title like Brother/Sister if present)' },
              notes: { type: Type.STRING, description: 'Optional note' },
            },
            required: ['date', 'memberName'],
          },
        },
        unresolvedLines: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: 'Lines that still could not be interpreted as roster assignments',
        },
      },
      required: ['rows'],
    };

    try {
      const ai = getGeminiClient();
      const linesBlock = rawLines
        .map((l, idx) => `Line ${l.lineNumber ?? idx + 1}: ${String(l.text).slice(0, 240)}`)
        .join('\n');

      const geminiResp = await ai.models.generateContent({
        model: 'gemini-3.5-flash-lite',
        contents: `Parse these remaining unreadable roster lines into structured assignments:\n\n${linesBlock}`,
        config: {
          systemInstruction,
          responseMimeType: 'application/json',
          responseSchema,
        },
      });

      const rawText = (geminiResp.text ?? '').trim();
      if (!rawText) {
        res.json({
          rows: [],
          warnings: ['AI helper could not interpret the remaining lines. Fix them manually below.'],
          unavailable: false,
        });
        return;
      }

      const parsed = JSON.parse(rawText) as {
        rows?: unknown[];
        unresolvedLines?: string[];
      };

      res.json({
        rows: Array.isArray(parsed.rows) ? parsed.rows.slice(0, 60) : [],
        warnings: Array.isArray(parsed.unresolvedLines)
          ? parsed.unresolvedLines.slice(0, 20).map((line) => `Still unreadable: ${line}`)
          : [],
        unavailable: false,
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(200).json({
        rows: [],
        warnings: [formatted.message],
        unavailable: true,
      });
    }
  },
);

// 1c. AI Fallback for ONLY the unclear/unreadable lines of a pasted packing list (deterministic parser runs first on client)
app.post(
  '/api/packing/parse-fallback',
  requireFirebaseAuth,
  async (req: AuthedRequest, res: Response) => {
    const body = (req.body ?? {}) as {
      unreadableLines?: { lineNumber?: number; rawLine?: string }[];
      listTitle?: string;
      knownContainers?: string[];
    };

    const rawLines = Array.isArray(body.unreadableLines)
      ? body.unreadableLines
          .filter((item) => item && typeof item.rawLine === 'string' && item.rawLine.trim().length > 0)
          .slice(0, 40)
      : [];

    if (rawLines.length === 0) {
      res.json({ items: [], doNotBring: [], notes: '', unavailable: false });
      return;
    }

    const listTitle = typeof body.listTitle === 'string' ? body.listTitle.slice(0, 140) : '';
    const knownContainers = Array.isArray(body.knownContainers)
      ? body.knownContainers.filter((c): c is string => typeof c === 'string').slice(0, 30).join(', ')
      : '';

    const systemInstruction = [
      'You are a fallback parser for ONLY the unclear lines from a pasted church Technical Team packing list.',
      'Return ONLY structured JSON matching the schema.',
      'Split combined items onto separate entries when appropriate, normalize quantities as positive integers, extract container/bag names, parenthetical notes, optional flags ("if possible", "if available", "if in store"), and any "Do not bring" items or closing instructions.',
      'Never invent items not present in the source lines.',
      listTitle ? `List title: ${listTitle}` : '',
      knownContainers ? `Known bags/containers: ${knownContainers}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    const responseSchema = {
      type: Type.OBJECT,
      properties: {
        items: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              lineNumber: { type: Type.INTEGER },
              name: { type: Type.STRING },
              quantity: { type: Type.INTEGER },
              category: { type: Type.STRING },
              container: { type: Type.STRING },
              note: { type: Type.STRING },
              rememberNote: { type: Type.STRING },
              optional: { type: Type.BOOLEAN },
            },
            required: ['name', 'quantity'],
          },
        },
        doNotBring: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
        },
        notes: { type: Type.STRING },
      },
      required: ['items'],
    };

    try {
      const ai = getGeminiClient();
      const linesBlock = rawLines
        .map((l, idx) => `Line ${l.lineNumber ?? idx + 1}: ${String(l.rawLine).slice(0, 240)}`)
        .join('\n');

      const geminiResp = await withTransient503Retry(() =>
        ai.models.generateContent({
          model: 'gemini-3.5-flash-lite',
          contents: `Clean and structure these unclear packing list lines:\n\n${linesBlock}`,
          config: {
            systemInstruction,
            responseMimeType: 'application/json',
            responseSchema,
          },
        })
      );

      const rawText = (geminiResp.text ?? '').trim();
      if (!rawText) {
        res.json({ items: [], doNotBring: [], notes: '', unavailable: false });
        return;
      }

      const parsed = JSON.parse(rawText) as {
        items?: unknown[];
        doNotBring?: string[];
        notes?: string;
      };

      res.json({
        items: Array.isArray(parsed.items) ? parsed.items.slice(0, 60) : [],
        doNotBring: Array.isArray(parsed.doNotBring) ? parsed.doNotBring.slice(0, 30) : [],
        notes: typeof parsed.notes === 'string' ? parsed.notes.slice(0, 600) : '',
        unavailable: false,
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(200).json({
        items: [],
        doNotBring: [],
        notes: '',
        warning: formatted.message,
        unavailable: true,
      });
    }
  },
);

// 2. Extract searchable text & summary from uploaded SOP / Rules document (PDF, Word, Excel, Text)
app.post(
  '/api/admin/extract-document',
  requireFirebaseAuth,
  (req: Request, res: Response, next: NextFunction) => {
    upload.single('file')(req, res, (err: unknown) => {
      if (err) {
        const message =
          err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE'
            ? 'That document is larger than 10 MB. Upload a smaller file.'
            : 'We could not accept that document upload. Try a PDF, Word (.docx), or Excel (.xlsx) file.';
        res.status(400).json({ error: message });
        return;
      }
      next();
    });
  },
  async (req: AuthedRequest, res: Response) => {
    const file = req.file;
    if (!file || !file.buffer || file.buffer.length === 0) {
      res.status(400).json({
        error: 'The uploaded document is empty. Pick a PDF, Word (.docx), or Excel (.xlsx) file.',
      });
      return;
    }

    const ext = getFileExtension(file.originalname);
    const allowedExts = ['.pdf', '.docx', '.doc', '.xlsx', '.xls', '.csv', '.txt', '.md'];
    if (!allowedExts.includes(ext)) {
      res.status(400).json({
        error: `Unsupported file type (${ext || 'unknown'}). Upload a PDF, Word (.docx), or Excel (.xlsx) file.`,
      });
      return;
    }

    try {
      let extractedText = '';
      let summary = '';

      if (ext === '.docx') {
        try {
          const result = await mammoth.extractRawText({ buffer: file.buffer });
          extractedText = (result.value ?? '').trim();
        } catch {
          res.status(400).json({
            error: 'We could not read that Word document. Re-save it as .docx or paste the text directly.',
          });
          return;
        }
      } else if (ext === '.xlsx' || ext === '.xls' || ext === '.csv') {
        try {
          extractedText = extractSpreadsheetText(file.buffer).text;
        } catch (parseErr) {
          res.status(400).json({
            error:
              parseErr instanceof Error
                ? parseErr.message
                : 'We could not read that spreadsheet. Save it as .xlsx and try again.',
          });
          return;
        }
      } else if (ext === '.txt' || ext === '.md') {
        extractedText = file.buffer.toString('utf8').trim();
      } else if (ext === '.pdf' || ext === '.doc') {
        if (ext === '.pdf' && !isPdfBuffer(file.buffer)) {
          res.status(400).json({
            error: 'That file does not look like a valid PDF. Export it again and retry.',
          });
          return;
        }
        const ai = getGeminiClient();
        const mimeType = ext === '.pdf' ? 'application/pdf' : 'application/msword';
        const geminiResp = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType,
                  data: file.buffer.toString('base64'),
                },
              },
              {
                text: 'Extract all readable text cleanly in reading order for a searchable ministry SOP/rules library, plus a 1-sentence summary (max 240 chars). Return JSON matching the schema.',
              },
            ],
          },
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                extractedText: { type: Type.STRING },
                summary: { type: Type.STRING },
              },
              required: ['extractedText', 'summary'],
            },
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          },
        });
        const parsed = JSON.parse((geminiResp.text ?? '{}').trim()) as {
          extractedText?: string;
          summary?: string;
        };
        extractedText = (parsed.extractedText ?? '').trim();
        summary = (parsed.summary ?? '').trim();
      }

      if (!extractedText) {
        res.status(422).json({
          error: 'No readable text was found inside that file. You can still paste or type the content below.',
        });
        return;
      }

      if (!summary) {
        const firstLine = extractedText
          .split(/\r?\n/)
          .map((l) => l.trim())
          .find((l) => l.length > 15);
        summary = (firstLine ?? extractedText).slice(0, 240);
      }

      res.json({
        fileName: file.originalname,
        extractedText: extractedText.slice(0, 39000),
        summary: summary.slice(0, 380),
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  },
);

// 3. Sync AI Assistant: Get current user's daily quota
app.get('/api/sync/quota', requireFirebaseAuth, async (req: AuthedRequest, res: Response) => {
  const uid = req.authedUser?.uid;
  if (!uid || !req.idToken) {
    res.status(401).json({ error: 'Please sign in first.' });
    return;
  }
  await refreshSyncDailyLimitFromFirestore(req.idToken);
  res.json({ quota: syncRateLimiter.getStatus(uid) });
});

// 4. Sync AI Assistant: Admin updates per-user daily message limit
app.put(
  '/api/admin/sync-config',
  requireFirebaseAuth,
  async (req: AuthedRequest, res: Response) => {
    const user = req.authedUser;
    const idToken = req.idToken;
    if (!user || !idToken) {
      res.status(401).json({ error: 'Please sign in first.' });
      return;
    }
    const isAdminUser = await verifyServerAdmin(user, idToken);
    if (!isAdminUser) {
      res.status(403).json({ error: 'Only Admins can update Sync rate limits.' });
      return;
    }
    const rawLimit = Number(req.body?.dailyLimitPerUser);
    if (!Number.isFinite(rawLimit)) {
      res.status(400).json({ error: 'Provide a valid daily message limit between 5 and 200.' });
      return;
    }
    const applied = syncRateLimiter.setLimit(clampDailyLimit(rawLimit));
    syncConfigLastSyncedMs = Date.now();
    res.json({ dailyLimitPerUser: applied, quota: syncRateLimiter.getStatus(user.uid) });
  },
);

// 5. Sync AI Assistant: Structured JSON Streaming Q&A endpoint (gemini-3.1-flash-lite, minimal thinking)

function writeSseEvent(res: Response, event: string, data: unknown): void {
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

// Structured JSON output is guided via SYNC_JSON_SHAPE_GUIDE + responseMimeType: 'application/json'
// and strictly validated by normalizeGeminiRawStructuredJson below (avoiding Gemini's
// constrained-decoding repetition loop on large flat union responseSchema objects).

function normalizeGeminiRawStructuredJson(
  rawText: string,
  validSourceIds: Set<string>,
): {
  structured: SyncStructuredReply;
  answer: string;
  citedSourceIds: string[];
  unanswered: boolean;
} {
  let rawObj: Record<string, unknown> | null = null;
  const trimmed = rawText.trim();
  const stripped = trimmed.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();

  try {
    const parsed = JSON.parse(stripped) as unknown;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      rawObj = parsed as Record<string, unknown>;
    }
  } catch {
    // Fallback to partial extraction if stream truncated
    const partial = extractCompletedSyncStreamParts(stripped, validSourceIds);
    if (partial.intro || partial.blocks.length > 0) {
      rawObj = {
        intro: partial.intro ?? '',
        blocks: partial.blocks,
        followUps: ['What should I pack?', 'When and where is setup?'],
        citedSourceIds: partial.blocks
          .map((b) => ('sourceId' in b ? b.sourceId : undefined))
          .filter((id): id is string => Boolean(id)),
        unanswered: false,
      };
    }
  }

  if (!rawObj) {
    const fallbackStructured: SyncStructuredReply = {
      intro: SYNC_FALLBACK_MESSAGE,
      blocks: [],
      followUps: ['How do I set up for Sunday?', 'What should I pack?'],
      clarification: null,
      citedSourceIds: [],
      unanswered: true,
    };
    return {
      structured: fallbackStructured,
      answer: SYNC_FALLBACK_MESSAGE,
      citedSourceIds: [],
      unanswered: true,
    };
  }

  // Map scheduleItems -> items for schedule blocks before normalization
  if (Array.isArray(rawObj.blocks)) {
    rawObj = {
      ...rawObj,
      blocks: rawObj.blocks.map((b) => {
        if (b && typeof b === 'object') {
          const rec = b as Record<string, unknown>;
          if (rec.type === 'schedule' && Array.isArray(rec.scheduleItems) && !Array.isArray(rec.items)) {
            return { ...rec, items: rec.scheduleItems };
          }
        }
        return b;
      }),
    };
  }

  const structured = normalizeSyncStructuredReply(rawObj, validSourceIds);
  const answer = structuredReplyToPlainText(structured);
  return {
    structured,
    answer,
    citedSourceIds: structured.citedSourceIds,
    unanswered: structured.unanswered,
  };
}

app.post('/api/sync/ask', requireFirebaseAuth, async (req: AuthedRequest, res: Response) => {
  const reqStartedMs = Date.now();
  const reqId = `sync-${reqStartedMs.toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const user = req.authedUser;
  const idToken = req.idToken;
  if (!user || !idToken) {
    res.status(401).json({
      error: 'Please sign in to ask Sync.',
      errorType: 'auth',
      retryable: true,
    });
    return;
  }

  const rawQuestion = typeof req.body?.question === 'string' ? req.body.question.trim() : '';
  if (!rawQuestion) {
    res.status(400).json({ error: 'Please enter a question for Sync.' });
    return;
  }

  const wantsStream =
    req.body?.stream === true ||
    (typeof req.headers.accept === 'string' && req.headers.accept.includes('text/event-stream'));

  const question = rawQuestion.slice(0, MAX_SYNC_QUESTION_CHARS);
  const unitId = typeof req.body?.unitId === 'string' ? req.body.unitId.slice(0, 60) : '';
  const userName =
    typeof req.body?.userName === 'string' && req.body.userName.trim()
      ? req.body.userName.trim().slice(0, 80)
      : 'Team Member';
  const contextHash =
    typeof req.body?.contextHash === 'string' ? req.body.contextHash.slice(0, 40) : 'none';

  // Refresh daily limit in background if already synced once; verify role (60s server-side cache)
  if (syncConfigLastSyncedMs > 0) {
    void refreshSyncDailyLimitFromFirestore(idToken);
  }
  const [verifiedRole] = await Promise.all([
    fetchVerifiedUserRole(user, idToken, 'member'),
    syncConfigLastSyncedMs === 0 ? refreshSyncDailyLimitFromFirestore(idToken) : Promise.resolve(),
  ]);
  const isMember = verifiedRole === 'member';

  // Sanitize & hard-cap incoming context items + defense-in-depth HOD stripping for members
  const rawItems = Array.isArray(req.body?.contextItems) ? req.body.contextItems : [];
  const sanitizedItems: SyncContextItem[] = [];
  let totalContextChars = 0;

  for (const item of rawItems) {
    if (sanitizedItems.length >= MAX_SYNC_CONTEXT_ITEMS) break;
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const id = typeof rec.id === 'string' ? rec.id.trim().slice(0, 120) : '';
    const kind = typeof rec.kind === 'string' ? rec.kind.trim() : '';
    const label = typeof rec.label === 'string' ? rec.label.trim().slice(0, 100) : '';
    const content = typeof rec.content === 'string' ? rec.content.trim().slice(0, 1100) : '';
    if (!id || !label || !content) continue;
    // STRICT server-side guard: members NEVER get HOD KPIs or leadership coverage data
    if (isMember && (kind === 'hod_kpi' || kind === 'unit_coverage')) {
      continue;
    }
    if (totalContextChars + content.length > MAX_SYNC_CONTEXT_CHARS) {
      const left = MAX_SYNC_CONTEXT_CHARS - totalContextChars;
      if (left < 140) break;
      sanitizedItems.push({
        id,
        kind: kind as SyncContextItem['kind'],
        label,
        content: `${content.slice(0, left)}...`,
      });
      totalContextChars += left;
      break;
    }
    sanitizedItems.push({
      id,
      kind: kind as SyncContextItem['kind'],
      label,
      content,
    });
    totalContextChars += content.length;
  }

  // Sanitize compact session history (last 6 turns max)
  const rawHistory = Array.isArray(req.body?.history) ? req.body.history : [];
  const history: SyncHistoryTurn[] = rawHistory
    .slice(-MAX_SYNC_HISTORY_TURNS)
    .filter(
      (h: unknown): h is SyncHistoryTurn =>
        Boolean(h) &&
        typeof h === 'object' &&
        ((h as SyncHistoryTurn).role === 'user' || (h as SyncHistoryTurn).role === 'assistant') &&
        typeof (h as SyncHistoryTurn).text === 'string' &&
        (h as SyncHistoryTurn).text.trim().length > 0,
    )
    .map((h: SyncHistoryTurn) => ({
      role: h.role,
      text: h.text.trim().slice(0, 360),
    }));

  const contextFetchMs = Math.max(1, Date.now() - reqStartedMs);

  // Check short-TTL cache for repeated standalone questions (saves tokens & latency)
  const cacheKey = SyncResponseCache.buildKey({
    uid: user.uid,
    role: verifiedRole,
    unitId,
    contextHash,
    question,
  });

  if (history.length === 0) {
    const cached = syncResponseCache.get(cacheKey);
    if (cached) {
      const quota = syncRateLimiter.getStatus(user.uid);
      const cachedStructured: SyncStructuredReply = cached.structured ?? {
        intro: cached.answer,
        blocks: [],
        followUps: ['What should I pack?', 'When and where is setup?'],
        clarification: null,
        citedSourceIds: cached.citedSourceIds,
        unanswered: cached.unanswered,
      };
      const totalMs = Math.max(1, Date.now() - reqStartedMs);
      const timings = {
        contextFetchMs,
        modelCallMs: 0,
        firstTokenMs: 0,
        parseMs: 0,
        totalMs,
      };
      syncLogStore.add({
        id: reqId,
        timestamp: new Date().toISOString(),
        source: 'server',
        userRole: verifiedRole,
        model: SYNC_MODEL_NAME,
        mode: 'cache',
        ok: true,
        httpStatus: 200,
        timings,
      });
      console.info(
        formatSyncTimingLine(reqId, timings, {
          mode: 'cache',
          model: SYNC_MODEL_NAME,
          ok: true,
        }),
      );
      if (wantsStream) {
        res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache, no-transform');
        res.setHeader('Connection', 'keep-alive');
        res.setHeader('X-Accel-Buffering', 'no');
        res.flushHeaders?.();
        if (cachedStructured.intro) {
          writeSseEvent(res, 'intro', { intro: cachedStructured.intro });
        }
        cachedStructured.blocks.forEach((block, index) => {
          writeSseEvent(res, 'block', { index, block });
        });
        writeSseEvent(res, 'done', {
          structured: cachedStructured,
          answer: cached.answer,
          citedSourceIds: cached.citedSourceIds,
          unanswered: cached.unanswered,
          cached: true,
          quota,
          requestId: reqId,
          timings,
        });
        res.end();
        return;
      }
      res.json({
        structured: cachedStructured,
        answer: cached.answer,
        citedSourceIds: cached.citedSourceIds,
        unanswered: cached.unanswered,
        cached: true,
        quota,
        requestId: reqId,
        timings,
      });
      return;
    }
  }

  // Enforce per-user daily rate limit
  const quotaResult = syncRateLimiter.consume(user.uid);
  const quotaPayload = {
    used: quotaResult.used,
    limit: quotaResult.limit,
    remaining: quotaResult.remaining,
    dateKey: quotaResult.dateKey,
  };
  if (!quotaResult.allowed) {
    const limitMsg = `You've reached today's Sync message limit (${quotaResult.limit}/day). Try again tomorrow or browse SOPs & Rosters directly.`;
    syncLogStore.add({
      id: reqId,
      timestamp: new Date().toISOString(),
      source: 'server',
      userRole: verifiedRole,
      model: SYNC_MODEL_NAME,
      mode: 'error',
      ok: false,
      httpStatus: 429,
      errorType: 'rate_limit',
      errorMessage: limitMsg,
      timings: { contextFetchMs, totalMs: Math.max(1, Date.now() - reqStartedMs) },
    });
    res.status(429).json({
      error: limitMsg,
      errorType: 'rate_limit',
      retryable: false,
      quota: quotaPayload,
      requestId: reqId,
    });
    return;
  }

  const validSourceIds = new Set(sanitizedItems.map((i) => i.id));
  const formattedContext =
    sanitizedItems.length > 0
      ? sanitizedItems
          .map((item) => `[SOURCE_ID: ${item.id} | LABEL: ${item.label}]\n${item.content}`)
          .join('\n\n---\n\n')
      : 'No matching Synergy Hub records were found for this question.';

  const historyBlock =
    history.length > 0
      ? `\n\nRECENT CONVERSATION:\n${history
          .map((turn) => `${turn.role === 'user' ? 'User' : 'Sync'}: ${turn.text}`)
          .join('\n')}`
      : '';

  const systemInstruction = [
    SYNC_SYSTEM_PROMPT,
    `Current user: ${userName} (role: ${verifiedRole}, unit: ${unitId || 'unassigned'}).`,
    'For "schedule" blocks, put timeline items in "scheduleItems". For "packing" blocks, put item strings in "items".',
    'Include exact SOURCE_ID values from CONTEXT in "citedSourceIds" and each block\'s "sourceId".',
    `If the user asks for a setup/procedure SOP and NO matching SOP exists in CONTEXT for their unit, set unanswered=true and intro="${SYNC_MISSING_SOP_MESSAGE}" with blocks=[].`,
    `If any other answer is not in CONTEXT, set unanswered=true and intro="${SYNC_FALLBACK_MESSAGE}" with blocks=[].`,
  ].join('\n');

  const prompt = `CONTEXT:\n${formattedContext}${historyBlock}\n\nUSER QUESTION:\n${question}`;

  const modelStartedMs = Date.now();
  let firstTokenMs: number | null = null;
  let modelCallMs = 0;

  try {
    // Validate key/client BEFORE starting SSE headers so missing-key returns clean HTTP 503 JSON
    const ai = getGeminiClient();

    const openStreamWithRetry = () =>
      withTransient503Retry(() =>
        ai.models.generateContentStream({
          model: SYNC_MODEL_NAME,
          contents: prompt,
          config: {
            systemInstruction: `${systemInstruction}\n${SYNC_JSON_SHAPE_GUIDE}`,
            thinkingConfig: { thinkingLevel: SYNC_THINKING_LEVEL },
            responseMimeType: 'application/json',
            maxOutputTokens: SYNC_MAX_OUTPUT_TOKENS,
          },
        }),
      );

    if (wantsStream) {
      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.setHeader('X-Accel-Buffering', 'no');
      res.flushHeaders?.();

      const stream = await Promise.race([
        openStreamWithRetry(),
        new Promise<never>((_, reject) =>
          setTimeout(
            () => reject(new Error('Request timed out waiting for Sync model stream.')),
            SYNC_STREAM_TIMEOUT_MS,
          ),
        ),
      ]);

      let fullRaw = '';
      let emittedIntro = false;
      let emittedBlocksCount = 0;
      const streamDeadlineMs = Date.now() + SYNC_STREAM_TIMEOUT_MS;

      for await (const chunk of stream) {
        if (Date.now() > streamDeadlineMs) {
          throw new Error('Request timed out while streaming Sync response.');
        }
        const piece = chunk.text ?? '';
        if (!piece) continue;
        if (firstTokenMs === null) {
          firstTokenMs = Math.max(1, Date.now() - modelStartedMs);
        }
        fullRaw += piece;
        if (fullRaw.length > SYNC_MAX_RAW_OUTPUT_CHARS) {
          throw new Error('RUNAWAY_OUTPUT: Sync response exceeded maximum structured size.');
        }

        const normalizedRawForStream = fullRaw.replace(/"scheduleItems"\s*:/g, '"items":');
        const extracted = extractCompletedSyncStreamParts(normalizedRawForStream, validSourceIds);

        if (!emittedIntro && extracted.intro) {
          emittedIntro = true;
          writeSseEvent(res, 'intro', { intro: extracted.intro });
        }
        while (emittedBlocksCount < extracted.blocks.length) {
          const nextBlock = extracted.blocks[emittedBlocksCount];
          writeSseEvent(res, 'block', { index: emittedBlocksCount, block: nextBlock });
          emittedBlocksCount += 1;
        }
      }

      modelCallMs = Math.max(1, Date.now() - modelStartedMs);
      if (!fullRaw.trim()) {
        throw new Error('Model returned an empty JSON response.');
      }

      const parseStartedMs = Date.now();
      const parsed = normalizeGeminiRawStructuredJson(fullRaw, validSourceIds);
      const parseMs = Math.max(1, Date.now() - parseStartedMs);
      const totalMs = Math.max(1, Date.now() - reqStartedMs);
      const timings = {
        contextFetchMs,
        modelCallMs,
        firstTokenMs,
        parseMs,
        totalMs,
      };

      if (history.length === 0) {
        syncResponseCache.set(cacheKey, {
          answer: parsed.answer,
          citedSourceIds: parsed.citedSourceIds,
          unanswered: parsed.unanswered,
          structured: parsed.structured,
        });
      }

      syncLogStore.add({
        id: reqId,
        timestamp: new Date().toISOString(),
        source: 'server',
        userRole: verifiedRole,
        model: SYNC_MODEL_NAME,
        mode: 'stream',
        ok: true,
        httpStatus: 200,
        timings,
      });
      console.info(
        formatSyncTimingLine(reqId, timings, {
          mode: 'stream',
          model: SYNC_MODEL_NAME,
          ok: true,
        }),
      );

      writeSseEvent(res, 'done', {
        structured: parsed.structured,
        answer: parsed.answer,
        citedSourceIds: parsed.citedSourceIds,
        unanswered: parsed.unanswered,
        cached: false,
        quota: quotaPayload,
        requestId: reqId,
        timings,
      });
      res.end();
      return;
    }

    // Non-streaming JSON fallback
    const geminiResp = await Promise.race([
      withTransient503Retry(() =>
        ai.models.generateContent({
          model: SYNC_MODEL_NAME,
          contents: prompt,
          config: {
            systemInstruction: `${systemInstruction}\n${SYNC_JSON_SHAPE_GUIDE}`,
            thinkingConfig: { thinkingLevel: SYNC_THINKING_LEVEL },
            responseMimeType: 'application/json',
            maxOutputTokens: SYNC_MAX_OUTPUT_TOKENS,
          },
        }),
      ),
      new Promise<never>((_, reject) =>
        setTimeout(
          () => reject(new Error('Request timed out waiting for Sync response.')),
          SYNC_STREAM_TIMEOUT_MS,
        ),
      ),
    ]);

    modelCallMs = Math.max(1, Date.now() - modelStartedMs);
    const rawText = (geminiResp.text ?? '').trim();
    if (!rawText) {
      throw new Error('Model returned an empty JSON response.');
    }

    const parseStartedMs = Date.now();
    const parsed = normalizeGeminiRawStructuredJson(rawText, validSourceIds);
    const parseMs = Math.max(1, Date.now() - parseStartedMs);
    const totalMs = Math.max(1, Date.now() - reqStartedMs);
    const timings = {
      contextFetchMs,
      modelCallMs,
      firstTokenMs: modelCallMs,
      parseMs,
      totalMs,
    };

    if (history.length === 0) {
      syncResponseCache.set(cacheKey, {
        answer: parsed.answer,
        citedSourceIds: parsed.citedSourceIds,
        unanswered: parsed.unanswered,
        structured: parsed.structured,
      });
    }

    syncLogStore.add({
      id: reqId,
      timestamp: new Date().toISOString(),
      source: 'server',
      userRole: verifiedRole,
      model: SYNC_MODEL_NAME,
      mode: 'json',
      ok: true,
      httpStatus: 200,
      timings,
    });
    console.info(
      formatSyncTimingLine(reqId, timings, {
        mode: 'json',
        model: SYNC_MODEL_NAME,
        ok: true,
      }),
    );

    res.json({
      structured: parsed.structured,
      answer: parsed.answer,
      citedSourceIds: parsed.citedSourceIds,
      unanswered: parsed.unanswered,
      cached: false,
      quota: quotaPayload,
      requestId: reqId,
      timings,
    });
  } catch (err) {
    const rawErrMsg = err instanceof Error ? err.message : String(err);
    const errStatus =
      typeof err === 'object' && err !== null && 'status' in err
        ? Number((err as { status?: number }).status)
        : undefined;
    const classified = classifySyncError(rawErrMsg, errStatus);
    const httpStatus =
      classified.type === 'quota_exceeded' || classified.type === 'rate_limit'
        ? 429
        : classified.type === 'timeout'
          ? 504
          : classified.type === 'auth'
            ? 401
            : 503;

    const totalMs = Math.max(1, Date.now() - reqStartedMs);
    const timings = {
      contextFetchMs,
      modelCallMs: modelCallMs || Math.max(1, Date.now() - modelStartedMs),
      firstTokenMs,
      totalMs,
    };
    syncLogStore.add({
      id: reqId,
      timestamp: new Date().toISOString(),
      source: 'server',
      userRole: verifiedRole,
      model: SYNC_MODEL_NAME,
      mode: 'error',
      ok: false,
      httpStatus,
      errorType: classified.type,
      errorMessage: rawErrMsg.slice(0, 320),
      timings,
    });
    console.error(
      formatSyncTimingLine(reqId, timings, {
        mode: 'error',
        model: SYNC_MODEL_NAME,
        ok: false,
        errorType: classified.type,
      }),
      rawErrMsg.slice(0, 240),
    );

    if (res.headersSent) {
      writeSseEvent(res, 'error', {
        error: classified.friendlyMessage,
        errorType: classified.type,
        retryable: classified.retryable,
        quota: quotaPayload,
        requestId: reqId,
      });
      res.end();
      return;
    }
    res.status(httpStatus).json({
      error: classified.friendlyMessage,
      errorType: classified.type,
      retryable: classified.retryable,
      quota: syncRateLimiter.getStatus(user.uid),
      requestId: reqId,
    });
  }
});

// ---------------------------------------------------------------------------
// Temporary Admin-Only Sync Diagnostics & Timing Logs (remove later)
// ---------------------------------------------------------------------------
app.get(
  '/api/admin/sync-logs',
  requireFirebaseAuth,
  async (req: AuthedRequest, res: Response) => {
    const user = req.authedUser;
    const idToken = req.idToken;
    if (!user || !idToken) {
      res.status(401).json({ error: 'Please sign in first.' });
      return;
    }
    const isAdminUser = await verifyServerAdmin(user, idToken);
    if (!isAdminUser) {
      res.status(403).json({ error: 'Admin access required.' });
      return;
    }
    res.json({
      configuredModel: SYNC_MODEL_NAME,
      configuredThinkingLevel: SYNC_THINKING_LEVEL,
      logs: syncLogStore.list(25),
      summary: syncLogStore.getErrorSummary(),
    });
  },
);

app.post(
  '/api/admin/sync-diagnostics',
  requireFirebaseAuth,
  async (req: AuthedRequest, res: Response) => {
    const user = req.authedUser;
    const idToken = req.idToken;
    if (!user || !idToken) {
      res.status(401).json({ error: 'Please sign in first.' });
      return;
    }
    const isAdminUser = await verifyServerAdmin(user, idToken);
    if (!isAdminUser) {
      res.status(403).json({ error: 'Admin access required to run Sync diagnostics.' });
      return;
    }

    const checks: SyncDiagnosticCheckResult[] = [];
    const apiKey = process.env.GEMINI_API_KEY?.trim() ?? '';
    let ai: GoogleGenAI | null = null;

    // Check A: Server-side API key presence + tiny test call
    {
      const t0 = Date.now();
      if (!apiKey) {
        checks.push({
          id: 'a',
          label: 'a. Server Gemini API key & tiny test call',
          status: 'fail',
          durationMs: Date.now() - t0,
          summary: 'GEMINI_API_KEY is missing on the server.',
          errorText: 'process.env.GEMINI_API_KEY is empty or undefined on the server.',
          details: { keyPresent: false, serverSideOnly: true },
        });
      } else {
        try {
          ai = getGeminiClient();
          const tinyResp = await Promise.race([
            withTransient503Retry(() =>
              ai!.models.generateContent({
                model: SYNC_MODEL_NAME,
                contents: 'Reply with OK',
              }),
            ),
            new Promise<never>((_, reject) =>
              setTimeout(() => reject(new Error('Tiny test call timed out after 15s.')), 15_000),
            ),
          ]);
          const replyText = (tinyResp.text ?? '').trim();
          checks.push({
            id: 'a',
            label: 'a. Server Gemini API key & tiny test call',
            status: replyText ? 'pass' : 'fail',
            durationMs: Date.now() - t0,
            summary: replyText
              ? `Server key present & valid (test call replied "${replyText.slice(0, 24)}").`
              : 'Tiny test call returned an empty response.',
            errorText: replyText ? undefined : 'Empty text from generateContent.',
            details: { keyPresent: true, serverSideOnly: true, sampleReply: replyText.slice(0, 40) },
          });
        } catch (err) {
          checks.push({
            id: 'a',
            label: 'a. Server Gemini API key & tiny test call',
            status: 'fail',
            durationMs: Date.now() - t0,
            summary: 'Server key test call failed.',
            errorText: err instanceof Error ? err.message : String(err),
            details: { keyPresent: true, serverSideOnly: true },
          });
        }
      }
    }

    // Check B: Model availability & list of models usable by this key
    {
      const t0 = Date.now();
      if (!ai) {
        checks.push({
          id: 'b',
          label: 'b. Model name valid & list available models',
          status: 'fail',
          durationMs: Date.now() - t0,
          summary: `Cannot check "${SYNC_MODEL_NAME}" because Gemini client failed in check (a).`,
          errorText: 'Skipped due to missing/invalid server API key.',
        });
      } else {
        try {
          const pager = await ai.models.list();
          const availableModels: string[] = [];
          for await (const m of pager) {
            if (m.name) availableModels.push(m.name.replace(/^models\//, ''));
            if (availableModels.length >= 60) break;
          }
          const hasConfiguredModel = availableModels.includes(SYNC_MODEL_NAME);
          checks.push({
            id: 'b',
            label: 'b. Model name valid & list available models',
            status: hasConfiguredModel ? 'pass' : 'fail',
            durationMs: Date.now() - t0,
            summary: hasConfiguredModel
              ? `"${SYNC_MODEL_NAME}" is available (${availableModels.length} models listed for this key).`
              : `"${SYNC_MODEL_NAME}" was NOT found in the ${availableModels.length} models returned for this key.`,
            errorText: hasConfiguredModel
              ? undefined
              : `Configured model "${SYNC_MODEL_NAME}" missing from ai.models.list().`,
            details: {
              configuredModel: SYNC_MODEL_NAME,
              thinkingLevel: SYNC_THINKING_LEVEL,
              availableModels,
            },
          });
        } catch (err) {
          checks.push({
            id: 'b',
            label: 'b. Model name valid & list available models',
            status: 'fail',
            durationMs: Date.now() - t0,
            summary: 'Failed to list models for this API key.',
            errorText: err instanceof Error ? err.message : String(err),
          });
        }
      }
    }

    // Check C (server Firestore check via user's idToken using rule-compliant :runQuery filters)
    {
      const t0 = Date.now();
      const dbId = firebaseConfig.firestoreDatabaseId || '(default)';
      const runQueryUrl = `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/${encodeURIComponent(dbId)}/documents:runQuery`;
      const unitValues = [
        'console',
        'maintenance-electrical',
        'audio-editing',
        'quality-control',
      ].map((s) => ({ stringValue: s }));

      const targets = [
        {
          name: 'rosterEntries',
          structuredQuery: {
            from: [{ collectionId: 'rosterEntries' }],
            where: {
              fieldFilter: {
                field: { fieldPath: 'unitId' },
                op: 'IN',
                value: { arrayValue: { values: unitValues } },
              },
            },
            limit: 5,
          },
        },
        {
          name: 'sops',
          structuredQuery: {
            from: [{ collectionId: 'sops' }],
            where: {
              fieldFilter: {
                field: { fieldPath: 'unitId' },
                op: 'IN',
                value: { arrayValue: { values: [{ stringValue: 'all' }, ...unitValues] } },
              },
            },
            limit: 5,
          },
        },
        {
          name: 'rules',
          structuredQuery: {
            from: [{ collectionId: 'rules' }],
            where: {
              fieldFilter: {
                field: { fieldPath: 'isActive' },
                op: 'IN',
                value: {
                  arrayValue: {
                    values: [{ booleanValue: true }, { booleanValue: false }],
                  },
                },
              },
            },
            limit: 5,
          },
        },
        {
          name: 'services',
          structuredQuery: {
            from: [{ collectionId: 'services' }],
            where: {
              fieldFilter: {
                field: { fieldPath: 'isActive' },
                op: 'IN',
                value: {
                  arrayValue: {
                    values: [{ booleanValue: true }, { booleanValue: false }],
                  },
                },
              },
            },
            limit: 5,
          },
        },
      ];

      const perCollection: Record<
        string,
        { ok: boolean; status: number; count?: number; durationMs?: number; error?: string }
      > = {};
      const failures: string[] = [];

      await Promise.all(
        targets.map(async (t) => {
          const colStart = Date.now();
          try {
            const resp = await fetch(runQueryUrl, {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${idToken}`,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({ structuredQuery: t.structuredQuery }),
            });
            const colMs = Math.max(1, Date.now() - colStart);
            if (resp.ok) {
              const rows = (await resp.json()) as Array<{ document?: unknown }>;
              const docCount = Array.isArray(rows)
                ? rows.filter((r) => Boolean(r && r.document)).length
                : 0;
              perCollection[t.name] = {
                ok: true,
                status: resp.status,
                count: docCount,
                durationMs: colMs,
              };
            } else {
              const errTxt = (await resp.text()).slice(0, 220);
              perCollection[t.name] = {
                ok: false,
                status: resp.status,
                durationMs: colMs,
                error: errTxt,
              };
              failures.push(`${t.name}: HTTP ${resp.status} ${errTxt}`);
            }
          } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            perCollection[t.name] = {
              ok: false,
              status: 0,
              durationMs: Math.max(1, Date.now() - colStart),
              error: msg,
            };
            failures.push(`${t.name}: ${msg}`);
          }
        }),
      );

      checks.push({
        id: 'c',
        label: 'c. Signed-in user Firestore context fetch (roster, SOPs, rules, schedule)',
        status: failures.length === 0 ? 'pass' : 'fail',
        durationMs: Math.max(1, Date.now() - t0),
        summary:
          failures.length === 0
            ? 'All 4 collections (rosterEntries, sops, rules, services) readable under Firestore rules.'
            : `${failures.length} of 4 collections failed Firestore read checks.`,
        errorText: failures.length > 0 ? failures.join(' | ') : undefined,
        details: { perCollection },
      });
    }

    // Check D: Structured-output JSON responseSchema validation
    {
      const t0 = Date.now();
      if (!ai) {
        checks.push({
          id: 'd',
          label: 'd. Structured-output JSON schema validation',
          status: 'fail',
          durationMs: Date.now() - t0,
          summary: 'Skipped because Gemini client failed in check (a).',
          errorText: 'No Gemini client available.',
        });
      } else {
        try {
          const schemaResp = await Promise.race([
            withTransient503Retry(() =>
              ai!.models.generateContent({
                model: SYNC_MODEL_NAME,
                contents:
                  'CONTEXT:\n[SOURCE_ID: diag-sop | LABEL: Console Test SOP]\n1. Power on mixer.\n2. Check wireless mics.\n\nUSER QUESTION:\nHow do I set up Console?',
                config: {
                  systemInstruction: `${SYNC_SYSTEM_PROMPT}\n${SYNC_JSON_SHAPE_GUIDE}`,
                  thinkingConfig: { thinkingLevel: SYNC_THINKING_LEVEL },
                  responseMimeType: 'application/json',
                  maxOutputTokens: SYNC_MAX_OUTPUT_TOKENS,
                },
              }),
            ),
            new Promise<never>((_, reject) =>
              setTimeout(() => reject(new Error('Schema test timed out after 20s.')), 20_000),
            ),
          ]);
          const raw = (schemaResp.text ?? '').trim();
          const jsonObj = JSON.parse(raw) as Record<string, unknown>;
          const requiredKeys = ['intro', 'blocks', 'followUps', 'citedSourceIds', 'unanswered'];
          const missingKeys = requiredKeys.filter((k) => !(k in jsonObj));
          const normalized = normalizeGeminiRawStructuredJson(raw, new Set(['diag-sop']));
          const valid = missingKeys.length === 0 && Array.isArray(jsonObj.blocks);
          checks.push({
            id: 'd',
            label: 'd. Structured-output JSON schema validation',
            status: valid ? 'pass' : 'fail',
            durationMs: Date.now() - t0,
            summary: valid
              ? `Valid JSON returned (${raw.length} chars, ${normalized.structured.blocks.length} block(s), all required schema keys present).`
              : `JSON parsed but missing schema keys: ${missingKeys.join(', ')}.`,
            errorText: valid ? undefined : `Missing keys: ${missingKeys.join(', ')}`,
            details: {
              rawChars: raw.length,
              blockTypes: normalized.structured.blocks.map((b) => b.type),
              thinkingLevel: SYNC_THINKING_LEVEL,
            },
          });
        } catch (err) {
          checks.push({
            id: 'd',
            label: 'd. Structured-output JSON schema validation',
            status: 'fail',
            durationMs: Date.now() - t0,
            summary: 'Structured-output schema test failed or returned invalid JSON.',
            errorText: err instanceof Error ? err.message : String(err),
          });
        }
      }
    }

    // Check E: Streaming test & time-to-first-token
    {
      const t0 = Date.now();
      if (!ai) {
        checks.push({
          id: 'e',
          label: 'e. Streaming first-token & completion check',
          status: 'fail',
          durationMs: Date.now() - t0,
          summary: 'Skipped because Gemini client failed in check (a).',
          errorText: 'No Gemini client available.',
        });
      } else {
        try {
          let firstTokenAtMs: number | null = null;
          let chunks = 0;
          let totalChars = 0;
          let raw = '';

          const stream = await Promise.race([
            withTransient503Retry(() =>
              ai!.models.generateContentStream({
                model: SYNC_MODEL_NAME,
                contents:
                  'CONTEXT:\n[SOURCE_ID: diag-rule | LABEL: Punctuality Rule]\nArrive 15 minutes before setup.\n\nUSER QUESTION:\nWhen should I arrive?',
                config: {
                  systemInstruction: `${SYNC_SYSTEM_PROMPT}\n${SYNC_JSON_SHAPE_GUIDE}`,
                  thinkingConfig: { thinkingLevel: SYNC_THINKING_LEVEL },
                  responseMimeType: 'application/json',
                  maxOutputTokens: SYNC_MAX_OUTPUT_TOKENS,
                },
              }),
            ),
            new Promise<never>((_, reject) =>
              setTimeout(
                () => reject(new Error('Stream hung before opening (15s timeout).')),
                15_000,
              ),
            ),
          ]);

          const deadline = Date.now() + 20_000;
          for await (const chunk of stream) {
            if (Date.now() > deadline) {
              throw new Error(
                firstTokenAtMs === null
                  ? 'Stream hung before first token (20s timeout).'
                  : 'Stream hung mid-response (20s timeout).',
              );
            }
            const piece = chunk.text ?? '';
            if (!piece) continue;
            chunks += 1;
            if (firstTokenAtMs === null) {
              firstTokenAtMs = Math.max(1, Date.now() - t0);
            }
            raw += piece;
            totalChars += piece.length;
            if (totalChars > SYNC_MAX_RAW_OUTPUT_CHARS) {
              throw new Error('RUNAWAY_OUTPUT: Stream exceeded safe output cap.');
            }
          }

          JSON.parse(raw);
          const totalMs = Math.max(1, Date.now() - t0);
          checks.push({
            id: 'e',
            label: 'e. Streaming first-token & completion check',
            status: firstTokenAtMs !== null ? 'pass' : 'fail',
            durationMs: totalMs,
            summary:
              firstTokenAtMs !== null
                ? `First token in ${firstTokenAtMs}ms, completed in ${totalMs}ms across ${chunks} chunks (${totalChars} chars).`
                : 'Stream completed with zero text tokens.',
            errorText: firstTokenAtMs !== null ? undefined : 'No text tokens emitted by stream.',
            details: { firstTokenMs: firstTokenAtMs, totalMs, chunks, totalChars },
          });
        } catch (err) {
          checks.push({
            id: 'e',
            label: 'e. Streaming first-token & completion check',
            status: 'fail',
            durationMs: Date.now() - t0,
            summary: 'Streaming check failed or hung.',
            errorText: err instanceof Error ? err.message : String(err),
          });
        }
      }
    }

    // Check F: Quota, rate-limit, CORS & network error log inspection
    {
      const t0 = Date.now();
      const quotaStatus = syncRateLimiter.getStatus(user.uid);
      const summary = syncLogStore.getErrorSummary();
      const hasBlockingIssues =
        quotaStatus.remaining <= 0 ||
        summary.quotaOrRateLimitErrors.length > 0 ||
        summary.networkOrCorsErrors.length > 0 ||
        summary.otherErrors.length > 0;

      const errorLines = [
        ...summary.quotaOrRateLimitErrors.map((e) => `[quota/rate-limit] ${e.errorMessage}`),
        ...summary.networkOrCorsErrors.map((e) => `[network/cors] ${e.errorMessage}`),
        ...summary.otherErrors.map((e) => `[${e.errorType || 'error'}] ${e.errorMessage}`),
      ];

      checks.push({
        id: 'f',
        label: 'f. Quota, rate-limit, CORS & network log audit',
        status: hasBlockingIssues ? 'fail' : 'pass',
        durationMs: Math.max(1, Date.now() - t0),
        summary: hasBlockingIssues
          ? `Found ${summary.errorCount} logged Sync error(s); daily quota ${quotaStatus.remaining}/${quotaStatus.limit} remaining.`
          : `No quota, rate-limit, CORS, or network errors in server logs (${summary.totalLogged} recent request(s); ${quotaStatus.remaining}/${quotaStatus.limit} quota left).`,
        errorText: errorLines.length > 0 ? errorLines.slice(0, 5).join(' | ') : undefined,
        details: {
          quota: quotaStatus,
          totalLogged: summary.totalLogged,
          errorCount: summary.errorCount,
        },
      });
    }

    const report: SyncDiagnosticReport = {
      ranAt: new Date().toISOString(),
      configuredModel: SYNC_MODEL_NAME,
      configuredThinkingLevel: SYNC_THINKING_LEVEL,
      allPassed: checks.every((c) => c.status === 'pass'),
      checks,
      recentLogs: syncLogStore.list(20),
    };

    res.json(report);
  },
);

// 7. Action Points: Optional Gemini semantic similarity helper (supplements deterministic 8-week matcher)
app.post(
  '/api/actions/find-similar',
  requireFirebaseAuth,
  async (req: AuthedRequest, res: Response) => {
    const draftText = typeof req.body?.draftText === 'string' ? req.body.draftText.trim() : '';
    const equipmentTag = typeof req.body?.equipmentTag === 'string' ? req.body.equipmentTag.trim() : '';
    const candidates = Array.isArray(req.body?.candidates)
      ? (req.body.candidates as { id: string; text: string; equipmentTag?: string; category?: string }[]).slice(0, 30)
      : [];

    if (!draftText || candidates.length === 0) {
      res.json({ matchedIds: [], reason: '', usedAi: false });
      return;
    }

    try {
      const ai = getGeminiClient();
      const prompt = [
        'You help a church technical team detect recurring issues.',
        `New issue: "${draftText.slice(0, 300)}" (Equipment: "${equipmentTag.slice(0, 80)}")`,
        'Past issues from the last 8 weeks:',
        ...candidates.map(
          (c) => `- [${c.id}] (${c.category || 'general'} | ${c.equipmentTag || 'none'}): ${String(c.text || '').slice(0, 180)}`,
        ),
        'Return JSON with matchedIds (up to 3 candidate IDs describing the same underlying technical issue) and a short 1-sentence reason.',
      ].join('\n');

      const geminiResp = await withTransient503Retry(() =>
        ai.models.generateContent({
          model: 'gemini-3.5-flash-lite',
          contents: prompt,
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                matchedIds: { type: Type.ARRAY, items: { type: Type.STRING } },
                reason: { type: Type.STRING },
              },
              required: ['matchedIds', 'reason'],
            },
            thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
            maxOutputTokens: 220,
          },
        }),
      );

      const parsed = JSON.parse((geminiResp.text ?? '{}').trim()) as {
        matchedIds?: string[];
        reason?: string;
      };
      const validIds = new Set(candidates.map((c) => c.id));
      const matchedIds = (parsed.matchedIds ?? []).filter((id) => validIds.has(id)).slice(0, 3);
      res.json({
        matchedIds,
        reason: typeof parsed.reason === 'string' ? parsed.reason.slice(0, 200) : '',
        usedAi: true,
      });
    } catch {
      res.json({ matchedIds: [], reason: '', usedAi: false, unavailable: true });
    }
  },
);

// 8. Action Points: Optional Gemini fallback for unstructured meeting notes extraction
app.post(
  '/api/admin/parse-meeting-notes',
  requireFirebaseAuth,
  async (req: AuthedRequest, res: Response) => {
    const rawText = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
    const defaultUnitId = typeof req.body?.defaultUnitId === 'string' ? req.body.defaultUnitId : 'console';
    const memberNames = Array.isArray(req.body?.memberNames)
      ? (req.body.memberNames as string[]).slice(0, 60)
      : [];

    if (!rawText || rawText.length < 10) {
      res.status(400).json({ error: 'Paste meeting notes before extracting action points.' });
      return;
    }

    try {
      const ai = getGeminiClient();
      const prompt = [
        'Extract concrete technical team action items from these meeting notes.',
        `Valid units: console, maintenance-electrical, audio-editing, quality-control (default: ${defaultUnitId}).`,
        `Valid categories: equipment_fault, audio_sound, power_electrical, setup_cabling, broadcast_stream, roster_people, sop_process, safety_other.`,
        memberNames.length > 0 ? `Known team members: ${memberNames.join(', ')}` : '',
        'Return JSON with sourceMeetingDate (YYYY-MM-DD or empty) and items array (text, ownerName, dueDate YYYY-MM-DD or empty, unitId, category, equipmentTag, severity low|medium|high).',
        '',
        'MEETING NOTES:',
        rawText.slice(0, 8000),
      ].join('\n');

      const geminiResp = await withTransient503Retry(() =>
        ai.models.generateContent({
          model: 'gemini-3.5-flash-lite',
          contents: prompt,
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                sourceMeetingDate: { type: Type.STRING },
                items: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      text: { type: Type.STRING },
                      ownerName: { type: Type.STRING },
                      dueDate: { type: Type.STRING },
                      unitId: { type: Type.STRING },
                      category: { type: Type.STRING },
                      equipmentTag: { type: Type.STRING },
                      severity: { type: Type.STRING },
                    },
                    required: ['text'],
                  },
                },
              },
              required: ['items'],
            },
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            maxOutputTokens: 1200,
          },
        }),
      );

      const parsed = JSON.parse((geminiResp.text ?? '{}').trim()) as {
        sourceMeetingDate?: string;
        items?: {
          text: string;
          ownerName?: string;
          dueDate?: string;
          unitId?: string;
          category?: string;
          equipmentTag?: string;
          severity?: string;
        }[];
      };

      res.json({
        sourceMeetingDate: typeof parsed.sourceMeetingDate === 'string' ? parsed.sourceMeetingDate : '',
        items: Array.isArray(parsed.items) ? parsed.items.slice(0, 20) : [],
        usedAi: true,
      });
    } catch {
      res.json({ sourceMeetingDate: '', items: [], usedAi: false, unavailable: true });
    }
  },
);

// ---------------------------------------------------------------------------
// Frontend Serving (Vite Middleware in Dev / Static dist in Prod)
// ---------------------------------------------------------------------------
async function startServer() {
  const isProd =
    process.env.NODE_ENV === 'production' ||
    Boolean(process.env.K_SERVICE) ||
    Boolean(process.env.CLOUD_RUN_JOB);

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Synergy Hub server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Synergy Hub server:', err);
  process.exit(1);
});
