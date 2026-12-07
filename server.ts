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
// Sync AI Assistant: Rate Limiter, Short-TTL Cache & Firestore Config Sync
// ---------------------------------------------------------------------------
const syncRateLimiter = new SyncDailyRateLimiter(DEFAULT_SYNC_DAILY_LIMIT);
const syncResponseCache = new SyncResponseCache();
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

const SYNC_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    intro: {
      type: Type.STRING,
      description: 'Short warm 1-sentence intro line summarizing the answer.',
    },
    blocks: {
      type: Type.ARRAY,
      description: 'Ordered structured visual cards to render one by one.',
      items: {
        type: Type.OBJECT,
        properties: {
          type: {
            type: Type.STRING,
            enum: [
              'steps',
              'packing',
              'schedule',
              'person_duty',
              'kpi',
              'contact',
              'warning',
              'text',
            ],
          },
          title: { type: Type.STRING },
          body: { type: Type.STRING },
          sourceId: { type: Type.STRING },
          eventLabel: { type: Type.STRING },
          eventKey: { type: Type.STRING },
          sourceSopTitle: { type: Type.STRING },
          sourceSopVersion: { type: Type.STRING },
          steps: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                id: { type: Type.STRING },
                number: { type: Type.NUMBER },
                text: { type: Type.STRING },
                time: { type: Type.STRING },
                whyItMatters: { type: Type.STRING },
                safety: { type: Type.BOOLEAN },
              },
              required: ['number', 'text'],
            },
          },
          items: {
            type: Type.ARRAY,
            description: 'Packing items (strings) OR schedule timeline entries (objects).',
            items: { type: Type.STRING },
          },
          assignedTo: { type: Type.STRING },
          packingTime: { type: Type.STRING },
          packingVenue: { type: Type.STRING },
          setupLocation: { type: Type.STRING },
          scheduleItems: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                label: { type: Type.STRING },
                dayLabel: { type: Type.STRING },
                fallbackTimeLeft: { type: Type.STRING },
                location: { type: Type.STRING },
                highlight: { type: Type.BOOLEAN },
              },
              required: ['label', 'dayLabel'],
            },
          },
          name: { type: Type.STRING },
          unitId: { type: Type.STRING },
          unitName: { type: Type.STRING },
          dutyRole: { type: Type.STRING },
          serviceName: { type: Type.STRING },
          dateIso: { type: Type.STRING },
          setupTime: { type: Type.STRING },
          fallbackTimeLeft: { type: Type.STRING },
          location: { type: Type.STRING },
          notes: { type: Type.STRING },
          currentValue: { type: Type.STRING },
          target: { type: Type.STRING },
          percent: { type: Type.NUMBER },
          period: { type: Type.STRING },
          ownerLevel: { type: Type.STRING },
          description: { type: Type.STRING },
          roleLabel: { type: Type.STRING },
          note: { type: Type.STRING },
          messageText: { type: Type.STRING },
          contactEmail: { type: Type.STRING },
        },
        required: ['type'],
      },
    },
    followUps: {
      type: Type.ARRAY,
      description: '2 to 3 short tappable follow-up chip labels.',
      items: { type: Type.STRING },
    },
    clarification: {
      type: Type.OBJECT,
      properties: {
        prompt: { type: Type.STRING },
        options: { type: Type.ARRAY, items: { type: Type.STRING } },
      },
    },
    citedSourceIds: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    unanswered: { type: Type.BOOLEAN },
  },
  required: ['intro', 'blocks', 'followUps', 'citedSourceIds', 'unanswered'],
};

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
  const user = req.authedUser;
  const idToken = req.idToken;
  if (!user || !idToken) {
    res.status(401).json({ error: 'Please sign in to ask Sync.' });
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
    res.status(429).json({
      error: `You've reached today's Sync message limit (${quotaResult.limit}/day). Try again tomorrow or browse SOPs & Rosters directly.`,
      quota: quotaPayload,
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

  try {
    const ai = getGeminiClient();

    if (wantsStream) {
      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.setHeader('X-Accel-Buffering', 'no');
      res.flushHeaders?.();

      const stream = await ai.models.generateContentStream({
        model: 'gemini-3.1-flash-lite',
        contents: prompt,
        config: {
          systemInstruction,
          thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
          responseMimeType: 'application/json',
          responseSchema: SYNC_RESPONSE_SCHEMA,
        },
      });

      let fullRaw = '';
      let emittedIntro = false;
      let emittedBlocksCount = 0;

      for await (const chunk of stream) {
        const piece = chunk.text ?? '';
        if (!piece) continue;
        fullRaw += piece;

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

      const parsed = normalizeGeminiRawStructuredJson(fullRaw, validSourceIds);
      if (history.length === 0) {
        syncResponseCache.set(cacheKey, {
          answer: parsed.answer,
          citedSourceIds: parsed.citedSourceIds,
          unanswered: parsed.unanswered,
          structured: parsed.structured,
        });
      }

      writeSseEvent(res, 'done', {
        structured: parsed.structured,
        answer: parsed.answer,
        citedSourceIds: parsed.citedSourceIds,
        unanswered: parsed.unanswered,
        cached: false,
        quota: quotaPayload,
      });
      res.end();
      return;
    }

    // Non-streaming JSON fallback (structured JSON + minimal thinking)
    const geminiResp = await ai.models.generateContent({
      model: 'gemini-3.1-flash-lite',
      contents: prompt,
      config: {
        systemInstruction,
        thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
        responseMimeType: 'application/json',
        responseSchema: SYNC_RESPONSE_SCHEMA,
      },
    });

    const rawText = (geminiResp.text ?? '').trim();
    if (!rawText) {
      res.status(503).json({
        error: SYNC_ERROR_MESSAGE,
        quota: syncRateLimiter.getStatus(user.uid),
      });
      return;
    }

    const parsed = normalizeGeminiRawStructuredJson(rawText, validSourceIds);
    if (history.length === 0) {
      syncResponseCache.set(cacheKey, {
        answer: parsed.answer,
        citedSourceIds: parsed.citedSourceIds,
        unanswered: parsed.unanswered,
        structured: parsed.structured,
      });
    }

    res.json({
      structured: parsed.structured,
      answer: parsed.answer,
      citedSourceIds: parsed.citedSourceIds,
      unanswered: parsed.unanswered,
      cached: false,
      quota: quotaPayload,
    });
  } catch (err) {
    console.error('[Sync] Gemini request failed:', err instanceof Error ? err.message : 'unknown');
    if (res.headersSent) {
      writeSseEvent(res, 'error', { error: SYNC_ERROR_MESSAGE, quota: quotaPayload });
      res.end();
      return;
    }
    res.status(503).json({
      error: SYNC_ERROR_MESSAGE,
      quota: syncRateLimiter.getStatus(user.uid),
    });
  }
});

// ---------------------------------------------------------------------------
// Frontend Serving (Vite Middleware in Dev / Static dist in Prod)
// ---------------------------------------------------------------------------
async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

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

void startServer();
