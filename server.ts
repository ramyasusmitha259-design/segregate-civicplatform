import express, { Request, Response, NextFunction } from 'express';
import path from 'path';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import { createServer as createViteServer } from 'vite';
import { knowledgeReviewService, KnowledgeReviewError } from './src/core/services/KnowledgeReviewService';
import { getAuthorizedPlatformOwnerEmail } from './src/core/config/platformOwner';
import { registerMunicipalPersistenceAdapter } from './src/core/services/MunicipalPersistenceAdapter';
import { MunicipalDiskStore } from './src/server/MunicipalDiskStore';
import { municipalDataRegistry } from './src/core/services/MunicipalDataRegistry';
import { parseAndValidateCsv } from './src/modules/municipal/CsvDataParser';
import {
  municipalAdministration,
  AUTHORIZED_PLATFORM_OWNER_EMAIL,
  DEFAULT_PILOT_MUNICIPALITY_ID,
} from './src/core/services/MunicipalAdministrationService';
import {
  ROLE_PERMISSIONS,
  PERMISSION_DESCRIPTIONS,
  hasMunicipalPermission,
  getAllowedWorkspacesForRole,
  isPlatformWideRole,
  MunicipalRole,
} from './src/core/types/municipal';
import { wardOperations } from './src/modules/municipal/operations/WardOperationsService';
import { civicIssuesService } from './src/modules/municipal/issues/CivicIssuesService';
import { municipalIntelligenceService } from './src/modules/municipal/intelligence/MunicipalIntelligenceService';
import { civicWorkflowService } from './src/core/services/CivicWorkflowService';
import { establishmentService } from './src/core/services/EstablishmentService';
import { ESTABLISHMENT_CATEGORIES, SPECIALIZED_STREAM_REGISTRY } from './src/core/types/establishment';
import { ConsentedHouseholdActivityRecord, IntelligenceDataMode } from './src/core/types/intelligence';
import { OperationalWasteCategory } from './src/core/types/operations';

// Register consistent server-side atomic JSON disk persistence for all Dewas Municipal Pilot services
// Explicit scope note: single-instance demonstration persistence only, not production cloud storage.
const municipalDiskStore = new MunicipalDiskStore();
// Validate the store before services can seed missing domains.
municipalDiskStore.read('datasets');
registerMunicipalPersistenceAdapter(municipalDiskStore);
municipalDataRegistry.reloadFromPersistence();
municipalAdministration.reloadFromPersistence();
wardOperations.reloadFromPersistence();
civicIssuesService.reloadFromPersistence();
civicWorkflowService.reloadFromPersistence();
establishmentService.reloadFromPersistence();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function resolvePort(): number {
  const portIdx = process.argv.indexOf('--port');
  if (portIdx !== -1 && process.argv[portIdx + 1]) {
    const p = parseInt(process.argv[portIdx + 1], 10);
    if (!isNaN(p)) return p;
  }
  if (process.env.APP_PORT) {
    const p = parseInt(process.env.APP_PORT, 10);
    if (!isNaN(p)) return p;
  }
  // In this AI Studio container, Nginx listens on 8080 and proxies to localhost:3000.
  // Avoid colliding with Nginx by never binding Node server directly to 8080.
  if (process.env.PORT && process.env.PORT !== '8080') {
    const p = parseInt(process.env.PORT, 10);
    if (!isNaN(p)) return p;
  }
  return 3000;
}
const PORT = resolvePort();
const app = express();

// Configure proxy trust:
// On Google Cloud Run (*.run.app), incoming requests pass through 1 reverse proxy hop:
// the Google Front End (GFE) load balancer. Setting 'trust proxy' to 1 instructs Express
// to trust only the immediate upstream proxy hop and extract the verified client IP
// from the rightmost position in X-Forwarded-For, preventing clients from spoofing
// earlier entries. Configurable via TRUST_PROXY_HOPS if behind additional CDN layers.
const trustProxyHops = parseInt(process.env.TRUST_PROXY_HOPS || '1', 10);
app.set('trust proxy', trustProxyHops);

// Resolve default Firebase Project ID from firebase-applet-config.json (single source of truth with client)
let defaultFirebaseProjectId = 'strategic-harbor-15p7n';
try {
  const configPath = path.join(__dirname, 'firebase-applet-config.json');
  if (existsSync(configPath)) {
    const rawConfig = JSON.parse(readFileSync(configPath, 'utf-8'));
    if (typeof rawConfig?.projectId === 'string' && rawConfig.projectId.trim()) {
      defaultFirebaseProjectId = rawConfig.projectId.trim();
    }
  }
} catch (err) {
  console.warn('[Segregate Server] Could not read firebase-applet-config.json, falling back to default project ID:', err);
}

// Project ID precedence:
// 1. process.env.VITE_FIREBASE_PROJECT_ID (explicit runtime environment override).
//    NOTE: Any override MUST match the client project configured in firebase-applet-config.json;
//    otherwise token audience and issuer validation in verifyFirebaseIdToken() will reject client tokens with HTTP 401.
// 2. defaultFirebaseProjectId derived dynamically from firebase-applet-config.json (canonical project ID).
// 3. Fallback literal 'strategic-harbor-15p7n' if config file reading fails.
const FIREBASE_PROJECT_ID = process.env.VITE_FIREBASE_PROJECT_ID?.trim() || defaultFirebaseProjectId;
// Product Owner administrator email who is explicitly authorized to view the analytics dashboard
const ADMIN_EMAIL = (process.env.ADMIN_EMAIL || getAuthorizedPlatformOwnerEmail() || AUTHORIZED_PLATFORM_OWNER_EMAIL).toLowerCase().trim();

// Durable Storage for General User Improvement Suggestions
interface StoredUserSuggestion {
  id: string;
  category: 'missing_item' | 'confusing_instructions' | 'feature_request' | 'accessibility' | 'other';
  description: string;
  language: string;
  timestamp: number;
  isGuest: boolean;
  userId?: string;
}

const DATA_DIR = process.env.SEGREGATE_DATA_DIR || path.join(__dirname, 'data');
const SUGGESTIONS_FILE = path.join(DATA_DIR, 'suggestions.json');
const TELEMETRY_FILE = path.join(DATA_DIR, 'telemetry.json');

// In-Memory Ring Buffer for Privacy-Conscious Telemetry Storage
// Holds up to 5,000 recent events for aggregation and funnel calculations
export interface ServerTelemetryEvent {
  id: string;
  sessionId: string;
  visitorId: string;
  eventType: string;
  clientTimestamp: number;
  serverTimestamp: number;
  durationMs?: number;
  userId?: string;
  isGuest: boolean;
  metadata?: any;
}

const telemetryEventsStore: ServerTelemetryEvent[] = [];
const MAX_TELEMETRY_STORAGE = 5000;

let suggestionsStore: StoredUserSuggestion[] = [];

try {
  if (!existsSync(DATA_DIR)) {
    mkdirSync(DATA_DIR, { recursive: true });
  }
  if (existsSync(SUGGESTIONS_FILE)) {
    const raw = readFileSync(SUGGESTIONS_FILE, 'utf-8');
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      suggestionsStore = parsed;
    }
  }
  if (existsSync(TELEMETRY_FILE)) {
    const rawTel = readFileSync(TELEMETRY_FILE, 'utf-8');
    const parsedTel = JSON.parse(rawTel);
    if (Array.isArray(parsedTel)) {
      telemetryEventsStore.push(...parsedTel.slice(-MAX_TELEMETRY_STORAGE));
    }
  }
} catch (e) {
  console.warn('[Segregate Server] Failed to initialize persistent storage from disk:', e);
}

function persistSuggestions(): boolean {
  try {
    if (!existsSync(DATA_DIR)) {
      mkdirSync(DATA_DIR, { recursive: true });
    }
    writeFileSync(SUGGESTIONS_FILE, JSON.stringify(suggestionsStore, null, 2), 'utf-8');
    return true;
  } catch (e) {
    console.error('[Segregate Server] Failed to persist suggestions to disk:', e);
    return false;
  }
}

function persistTelemetry(): void {
  try {
    if (!existsSync(DATA_DIR)) {
      mkdirSync(DATA_DIR, { recursive: true });
    }
    // Only persist the most recent 1000 events to prevent excessive disk churn
    const slice = telemetryEventsStore.slice(-1000);
    writeFileSync(TELEMETRY_FILE, JSON.stringify(slice, null, 2), 'utf-8');
  } catch (e) {
    console.warn('[Segregate Server] Failed to persist telemetry buffer to disk:', e);
  }
}

// Google Public Certificate Cache for Firebase ID Token Verification
interface GoogleCertCache {
  certs: Record<string, string>;
  expiresAt: number;
}
let googleCertCache: GoogleCertCache | null = null;

async function fetchGooglePublicCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (googleCertCache && now < googleCertCache.expiresAt) {
    return googleCertCache.certs;
  }
  try {
    const res = await fetch(
      'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com'
    );
    if (!res.ok) {
      throw new Error(`Failed to fetch Google certs: HTTP ${res.status}`);
    }
    const cacheControl = res.headers.get('cache-control') || '';
    let maxAge = 3600;
    const match = cacheControl.match(/max-age=(\d+)/);
    if (match) maxAge = parseInt(match[1], 10);

    const certs = (await res.json()) as Record<string, string>;
    googleCertCache = {
      certs,
      expiresAt: now + maxAge * 1000,
    };
    return certs;
  } catch (err) {
    console.warn('Could not refresh Google public certificates:', err);
    return googleCertCache?.certs || {};
  }
}

async function verifyFirebaseIdToken(token: string): Promise<{
  valid: boolean;
  userId: string | null;
  email: string | null;
  error?: string;
}> {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) {
      return { valid: false, userId: null, email: null, error: 'Malformed JWT structure' };
    }
    const header = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    const signature = parts[2];

    if (header.alg !== 'RS256' || !header.kid) {
      return { valid: false, userId: null, email: null, error: 'Invalid algorithm or missing kid' };
    }

    const certs = await fetchGooglePublicCerts();
    const cert = certs[header.kid];
    if (!cert) {
      // In offline/test environments, check if we cannot verify signature
      return { valid: false, userId: null, email: null, error: 'Certificate for key ID not found' };
    }

    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${parts[0]}.${parts[1]}`);
    const isSignatureValid = verifier.verify(cert, signature, 'base64url');

    if (!isSignatureValid) {
      return { valid: false, userId: null, email: null, error: 'Cryptographic signature verification failed' };
    }

    const nowSec = Math.floor(Date.now() / 1000);
    if (payload.aud !== FIREBASE_PROJECT_ID) {
      return { valid: false, userId: null, email: null, error: 'Audience mismatch' };
    }
    if (payload.iss !== `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`) {
      return { valid: false, userId: null, email: null, error: 'Issuer mismatch' };
    }
    if (payload.exp && payload.exp < nowSec) {
      return { valid: false, userId: null, email: null, error: 'Token has expired' };
    }
    if (payload.auth_time && payload.auth_time > nowSec + 300) {
      return { valid: false, userId: null, email: null, error: 'Token auth_time is in the future' };
    }
    if (!payload.sub || typeof payload.sub !== 'string') {
      return { valid: false, userId: null, email: null, error: 'Missing token subject' };
    }

    const extractedEmail = typeof payload.email === 'string' ? payload.email.toLowerCase().trim() : null;
    return {
      valid: true,
      userId: payload.user_id || payload.sub,
      email: extractedEmail,
    };
  } catch (err: any) {
    return { valid: false, userId: null, email: null, error: err?.message || 'Token verification error' };
  }
}

// ============================================================================
// GEMINI QUOTA PROTECTION, IN-MEMORY CLASSIFICATION CACHE & USAGE LIMITS
// ============================================================================

export const CLASSIFICATION_CACHE_VERSION = 'v1_swm2026';
export const TAXONOMY_CACHE_VERSION = 'india_v1';
export const CLASSIFY_CACHE_MAX_ENTRIES = parseInt(process.env.CLASSIFY_CACHE_MAX_ENTRIES || '500', 10);
export const CLASSIFY_CACHE_TTL_MS = parseInt(process.env.CLASSIFY_CACHE_TTL_MS || String(24 * 60 * 60 * 1000), 10); // 24h default

export interface ClassificationCacheEntry {
  output: any; // AiRecognitionOutput
  cachedAt: number;
  expiresAt: number;
}

// In-Memory Ring / Map Cache for Identical Image Waste Classifications
// Key format: classify:<classVersion>:<taxVersion>:<model>:<sha256Hex>
// ARCHITECTURAL NOTES & LIMITATIONS:
// 1. This cache is stored strictly in-memory per Node.js server instance.
// 2. It resets on server restart and is local to each container instance (not globally synchronized across multi-region Cloud Run replicas without paid distributed infrastructure).
// 3. Raw image bytes, base64 data, user IDs, IP addresses, and personal information are NEVER stored in this cache.
export const classificationCache = new Map<string, ClassificationCacheEntry>();

export function pruneClassificationCache(): void {
  const now = Date.now();
  for (const [key, entry] of classificationCache.entries()) {
    if (entry.expiresAt <= now) {
      classificationCache.delete(key);
    }
  }
  while (classificationCache.size >= CLASSIFY_CACHE_MAX_ENTRIES) {
    const oldestKey = classificationCache.keys().next().value;
    if (oldestKey) {
      classificationCache.delete(oldestKey);
    } else {
      break;
    }
  }
}

export function computeImageHash(sanitizedBase64: string): string {
  const imageBuffer = Buffer.from(sanitizedBase64, 'base64');
  return crypto.createHash('sha256').update(imageBuffer).digest('hex');
}

export function isDefinitiveSafeClassification(output: any): boolean {
  if (!output || typeof output !== 'object') return false;
  // Never cache abstentions or low confidence
  if (output.confidenceLevel !== 'HIGH' && output.confidenceLevel !== 'MEDIUM') {
    return false;
  }
  // Never cache items that require clarification
  if (output.needsClarification) {
    return false;
  }
  // Never cache unidentified items or empty names
  if (
    !output.detectedItem ||
    typeof output.detectedItem !== 'string' ||
    output.detectedItem.trim() === '' ||
    output.detectedItem === 'Unidentified item'
  ) {
    return false;
  }
  // Must have at least one candidate stream
  if (!Array.isArray(output.candidateStreams) || output.candidateStreams.length === 0) {
    return false;
  }
  // Never cache if model reported confidence is too low (< 0.6)
  if (typeof output.modelReportedConfidence === 'number' && output.modelReportedConfidence < 0.6) {
    return false;
  }
  return true;
}

export function isGeminiQuotaExhausted(err: any): boolean {
  if (!err) return false;
  const status = err.status || err.statusCode || err.code || err.error?.code;
  const msg = `${err.message || ''} ${err.error?.message || ''} ${err.error?.status || ''}`.toUpperCase();
  if (status === 429) {
    return true;
  }
  if (
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('QUOTA') ||
    msg.includes('RATE_LIMIT_EXCEEDED') ||
    msg.includes('CAPACITY LIMIT')
  ) {
    return true;
  }
  return false;
}

// Configurable Daily Usage Ceilings (defaults tailored for free-tier pilot testing):
export const GEMINI_DAILY_LIMIT_TOTAL = parseInt(process.env.GEMINI_DAILY_LIMIT_TOTAL || '200', 10);
export const GEMINI_DAILY_LIMIT_PER_USER = parseInt(process.env.GEMINI_DAILY_LIMIT_PER_USER || '30', 10);
export const GEMINI_DAILY_LIMIT_PER_GUEST = parseInt(process.env.GEMINI_DAILY_LIMIT_PER_GUEST || '15', 10);

// In-Memory daily request tracking counters
// ARCHITECTURAL NOTES & LIMITATIONS:
// 1. Counters reset on server restart and upon daily rollover (UTC day).
// 2. Local to each server process; they do not enforce a globally synchronized ceiling across distributed containers.
let dailyTrackingDay = new Date().toISOString().slice(0, 10);
let dailyTotalGeminiRequests = 0;
const dailyUserGeminiRequests = new Map<string, number>();
const dailyGuestGeminiRequests = new Map<string, number>();

export function checkAndResetDailyUsage(): void {
  const today = new Date().toISOString().slice(0, 10);
  if (today !== dailyTrackingDay) {
    dailyTrackingDay = today;
    dailyTotalGeminiRequests = 0;
    dailyUserGeminiRequests.clear();
    dailyGuestGeminiRequests.clear();
  }
}

export function resetDailyUsageForTesting(): void {
  dailyTrackingDay = new Date().toISOString().slice(0, 10);
  dailyTotalGeminiRequests = 0;
  dailyUserGeminiRequests.clear();
  dailyGuestGeminiRequests.clear();
}

export function resetClassificationCacheForTesting(): void {
  classificationCache.clear();
}

export function getDailyUsageForTesting(): { total: number; userCount: number; guestCount: number } {
  let userCount = 0;
  for (const count of dailyUserGeminiRequests.values()) userCount += count;
  let guestCount = 0;
  for (const count of dailyGuestGeminiRequests.values()) guestCount += count;
  return {
    total: dailyTotalGeminiRequests,
    userCount,
    guestCount,
  };
}

// Multi-Tier Rate Limiters:
// Segregates classification, telemetry, and suggestions into isolated buckets.
// For /api/classify, authenticates users get isolated account buckets, and guest IP
// limit defaults to 60 req/min (configurable via RATE_LIMIT_CLASSIFY_MAX) to prevent
// locking out multiple families sharing an apartment complex building Wi-Fi NAT router.
interface RateLimitRecord {
  count: number;
  resetTime: number;
}

const classifyRateLimits = new Map<string, RateLimitRecord>();
const CLASSIFY_WINDOW_MS = 60 * 1000;
const CLASSIFY_MAX_REQUESTS = parseInt(process.env.RATE_LIMIT_CLASSIFY_MAX || '60', 10);
const CLASSIFY_AUTH_MAX_REQUESTS = 30; // 30 scans/min per authenticated account

async function classifyRateLimitMiddleware(req: Request, res: Response, next: NextFunction): Promise<void> {
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  const now = Date.now();

  let rateLimitKey = `ip:${ip}`;
  let maxAllowed = CLASSIFY_MAX_REQUESTS;

  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const rawToken = authHeader.substring(7).trim();
    // Cryptographically verify token before assigning user-specific bucket
    const verification = await verifyFirebaseIdToken(rawToken);
    (req as any).authVerification = verification;

    if (verification.valid && verification.userId) {
      rateLimitKey = `user:${verification.userId}`;
      maxAllowed = CLASSIFY_AUTH_MAX_REQUESTS;
    } else {
      // Invalid, malformed, expired, or unverifiable tokens fall back to guest/IP bucket
      rateLimitKey = `ip:${ip}`;
      maxAllowed = CLASSIFY_MAX_REQUESTS;
    }
  }

  // Periodic pruning of expired records to avoid unbounded in-memory map growth
  if (classifyRateLimits.size > 2000) {
    for (const [key, value] of classifyRateLimits.entries()) {
      if (value.resetTime < now) {
        classifyRateLimits.delete(key);
      }
    }
  }

  const record = classifyRateLimits.get(rateLimitKey);

  if (!record || now > record.resetTime) {
    classifyRateLimits.set(rateLimitKey, { count: 1, resetTime: now + CLASSIFY_WINDOW_MS });
    next();
    return;
  }

  if (record.count >= maxAllowed) {
    const retryAfter = Math.ceil((record.resetTime - now) / 1000);
    res.setHeader('Retry-After', retryAfter.toString());
    res.status(429).json({
      error: 'Too many requests. Please wait before submitting another image scan.',
      retryAfter,
    });
    return;
  }

  record.count += 1;
  next();
}

// Telemetry Rate Limiter: Dedicated bucket so telemetry flushes never exhaust classification quotas
const telemetryRateLimits = new Map<string, RateLimitRecord>();
const TELEMETRY_WINDOW_MS = 60 * 1000;
const TELEMETRY_MAX_REQUESTS = 120; // 120 batch posts per minute per IP

function telemetryRateLimitMiddleware(req: Request, res: Response, next: NextFunction): void {
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  const now = Date.now();

  if (telemetryRateLimits.size > 2000) {
    for (const [key, value] of telemetryRateLimits.entries()) {
      if (value.resetTime < now) {
        telemetryRateLimits.delete(key);
      }
    }
  }

  const record = telemetryRateLimits.get(ip);
  if (!record || now > record.resetTime) {
    telemetryRateLimits.set(ip, { count: 1, resetTime: now + TELEMETRY_WINDOW_MS });
    next();
    return;
  }

  if (record.count >= TELEMETRY_MAX_REQUESTS) {
    const retryAfter = Math.ceil((record.resetTime - now) / 1000);
    res.setHeader('Retry-After', retryAfter.toString());
    res.status(429).json({
      error: 'Too many telemetry events submitted. Please wait.',
      retryAfter,
    });
    return;
  }

  record.count += 1;
  next();
}

// Suggestions Rate Limiter: Dedicated bucket preventing spam submissions
const suggestionsRateLimits = new Map<string, RateLimitRecord>();
const SUGGESTIONS_WINDOW_MS = 60 * 1000;
const SUGGESTIONS_MAX_REQUESTS = 20; // 20 suggestions per minute per IP

function suggestionsRateLimitMiddleware(req: Request, res: Response, next: NextFunction): void {
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  const now = Date.now();

  if (suggestionsRateLimits.size > 2000) {
    for (const [key, value] of suggestionsRateLimits.entries()) {
      if (value.resetTime < now) {
        suggestionsRateLimits.delete(key);
      }
    }
  }

  const record = suggestionsRateLimits.get(ip);
  if (!record || now > record.resetTime) {
    suggestionsRateLimits.set(ip, { count: 1, resetTime: now + SUGGESTIONS_WINDOW_MS });
    next();
    return;
  }

  if (record.count >= SUGGESTIONS_MAX_REQUESTS) {
    const retryAfter = Math.ceil((record.resetTime - now) / 1000);
    res.setHeader('Retry-After', retryAfter.toString());
    res.status(429).json({
      error: 'Too many suggestions submitted. Please wait before submitting another suggestion.',
      retryAfter,
    });
    return;
  }

  record.count += 1;
  next();
}

// Legacy alias for general use
const rateLimitMiddleware = classifyRateLimitMiddleware;

// 5MB JSON body limit with clean 413 handling
app.use(express.json({ limit: '5mb' }));

// Express JSON parsing error / 413 payload too large handler
app.use((err: any, _req: Request, res: Response, next: NextFunction) => {
  if (err && (err.type === 'entity.too.large' || err.status === 413)) {
    res.status(413).json({ error: 'Image payload too large. Maximum allowed size is 5MB.' });
    return;
  }
  if (err instanceof SyntaxError && 'body' in err) {
    res.status(400).json({ error: 'Invalid JSON payload format.' });
    return;
  }
  next(err);
});

// Allowed MIME types whitelist
const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

const SYSTEM_PROMPT = `
You are an expert waste material visual observer for household waste sorting in India under the Solid Waste Management Rules, 2026.
Your role is to strictly observe and describe the physical object in the image.
Do NOT invent disposal facilities, collection schedules, or municipal centers.

Analyze the image and return a valid JSON object strictly matching this schema:
{
  "detectedItem": "common name of item (e.g. Laptop, Mobile phone, AA battery, Milk pouch, Vegetable peels, Sanitary pad)",
  "material": "primary material (e.g. e_waste_electronics, plastic_ldpe, organic_food, paper, cardboard, glass, metal, sanitary_composite, e_waste_chemical)",
  "condition": "clean" | "food_soiled" | "wet" | "broken" | "intact" | "mixed",
  "deviceLifecycle": "reusable_working" | "repairable" | "non_functional_ewaste" | "hazardous_battery_damaged" | "emergency_hazard" | "not_applicable",
  "batteryCondition": "intact" | "swollen" | "punctured_damaged" | "overheating_hot" | "smoking_fire" | "not_applicable",
  "candidateStreams": ["wet" | "dry" | "sanitary" | "special_care"],
  "modelReportedConfidence": number between 0.0 and 1.0,
  "confidenceLevel": "HIGH" | "MEDIUM" | "LOW" | "UNKNOWN_ABSTAIN",
  "uncertaintyNotes": "reason for uncertainty if confidence is not high (e.g. blurry image, unclear material, complex assembly)",
  "needsClarification": boolean (true if item could be food-grade vs hazardous/medical, ambiguous material, or electronics condition unknown),
  "clarificationQuestion": {
    "en": "Short clear question for user in English",
    "te": "సహజమైన చిన్న తెలుగు ప్రశ్న",
    "hi": "सरल और स्पष्ट हिंदी प्रश्न"
  },
  "clarificationOptions": [
    {
      "id": "opt_1",
      "label": { "en": "Option 1 English", "te": "ఆప్షన్ 1 తెలుగు", "hi": "विकल्प 1 हिंदी" },
      "material": "material_name",
      "candidateStream": "wet" | "dry" | "sanitary" | "special_care",
      "deviceLifecycle": "reusable_working" | "repairable" | "non_functional_ewaste" | "hazardous_battery_damaged" | "emergency_hazard",
      "batteryCondition": "intact" | "swollen" | "punctured_damaged" | "overheating_hot" | "smoking_fire"
    }
  ],
  "isSpecialCareHazardCandidate": boolean (true if potentially battery, chemical, medicine, bulb, electronic, or pesticide)
}

Critical guidelines:
- If the item is clearly not recognizable or image is completely dark/blurry, set modelReportedConfidence < 0.4 and confidenceLevel to "UNKNOWN_ABSTAIN".
- If the item is potentially hazardous or special-care (e.g. medicine foil, battery, bulb, tube, charger, laptop, phone), flag isSpecialCareHazardCandidate: true.
- If the item is packaging that could be either food wrapper or medicine blister, set needsClarification: true with visual choices.
- If the image shows an identifiable container (e.g. transparent bottle, flask, jug) but the liquid contents inside cannot be reliably identified (e.g. water vs cooking oil vs household chemical), set needsClarification: true and clarify the liquid contents without guessing from color alone.
- CRITICAL ELECTRONICS AND BATTERY CONDITION RULES:
  * Never assume an electronic device's internal working condition or battery safety from an image alone.
  * If the item is an electronic device (laptop, computer, mobile phone, tablet, power bank, electronic appliance):
    - If there is visible smoke, fire, swelling, or punctures, set batteryCondition ('swollen', 'punctured_damaged', 'smoking_fire') and deviceLifecycle ('hazardous_battery_damaged' or 'emergency_hazard') with isSpecialCareHazardCandidate: true.
    - If the device appears intact externally, its functional condition cannot be known from a photo. You MUST set needsClarification: true with a clear question asking if the device still works and if the battery is swollen, hot, or smoking.
    - Provide 3-4 distinct clarification options covering:
      1. Still switches on and functions normally (reusable_working, special_care)
      2. Does not work / end-of-life (non_functional_ewaste, special_care)
      3. Battery swollen or physically damaged (hazardous_battery_damaged, batteryCondition: swollen, special_care)
      4. Device unusually hot or emitting smoke (emergency_hazard, batteryCondition: smoking_fire, special_care)
  * For non-electronic items (e.g. vegetable peels, cardboard, water bottle), set deviceLifecycle: 'not_applicable', batteryCondition: 'not_applicable', and do NOT ask electronics questions.
`;

app.post('/api/classify', rateLimitMiddleware, async (req: Request, res: Response): Promise<void> => {
  try {
    const { imageBase64, mimeType } = req.body || {};

    // 1. Validation: Body and Fields
    if (!imageBase64 || typeof imageBase64 !== 'string') {
      res.status(400).json({ error: 'Missing or invalid "imageBase64" in request body.' });
      return;
    }

    if (!mimeType || typeof mimeType !== 'string' || !ALLOWED_MIME_TYPES.has(mimeType)) {
      res.status(400).json({
        error: `Unsupported MIME type "${mimeType}". Allowed types: image/jpeg, image/png, image/webp.`,
      });
      return;
    }

    // Basic Base64 sanity check (reject empty or truncated strings)
    const sanitizedBase64 = imageBase64.replace(/\s/g, '');
    if (sanitizedBase64.length < 50) {
      res.status(400).json({ error: 'Image payload is too small or truncated.' });
      return;
    }

    // 2. Compute SHA-256 Hash of Normalized Image Bytes and Inspect In-Memory Cache
    const imageHash = computeImageHash(sanitizedBase64);
    const primaryModel = process.env.GEMINI_MODEL || 'gemini-3.8-flash';
    const cacheKey = `classify:${CLASSIFICATION_CACHE_VERSION}:${TAXONOMY_CACHE_VERSION}:${primaryModel}:${imageHash}`;

    const cachedEntry = classificationCache.get(cacheKey);
    if (cachedEntry && Date.now() < cachedEntry.expiresAt) {
      // CACHE HIT: Return cached result immediately without invoking Gemini API or spending daily limit
      res.status(200).json({ ...cachedEntry.output, cached: true });
      return;
    }

    // 3. Authentication Context
    // Guest scans are explicitly supported under IP rate limiting.
    // If an authenticated Bearer token is provided, cryptographically verify it with Google's public certs.
    const authHeader = req.headers.authorization;
    let userId: string | null = null;
    if (authHeader) {
      if (!authHeader.startsWith('Bearer ')) {
        res.status(401).json({ error: 'Invalid Authorization header format. Must be Bearer token.' });
        return;
      }
      const token = authHeader.substring(7).trim();
      const verification = (req as any).authVerification || (await verifyFirebaseIdToken(token));
      if (!verification.valid) {
        res.status(401).json({ error: `Unauthorized: ${verification.error || 'Token verification failed'}` });
        return;
      }
      userId = verification.userId;
    }

    // 4. Server-Side Daily Gemini Request Ceilings
    checkAndResetDailyUsage();

    if (dailyTotalGeminiRequests >= GEMINI_DAILY_LIMIT_TOTAL) {
      res.status(429).json({
        error: 'Daily AI vision capacity limit reached for this application. Please use manual catalogue search.',
        code: 'QUOTA_EXHAUSTED',
        isQuotaExhausted: true,
        limitType: 'daily_total',
        retryAfter: 3600,
      });
      return;
    }

    const guestSessionId =
      typeof req.headers['x-guest-session-id'] === 'string'
        ? (req.headers['x-guest-session-id'] as string).trim()
        : null;
    const guestKey = guestSessionId
      ? `guest_session:${guestSessionId}`
      : `guest_ip:${req.ip || req.socket.remoteAddress || 'unknown'}`;

    if (userId) {
      const userCount = dailyUserGeminiRequests.get(userId) || 0;
      if (userCount >= GEMINI_DAILY_LIMIT_PER_USER) {
        res.status(429).json({
          error: 'You have reached your daily image scan limit. Please use manual catalogue search.',
          code: 'QUOTA_EXHAUSTED',
          isQuotaExhausted: true,
          limitType: 'user_daily',
          retryAfter: 3600,
        });
        return;
      }
    } else {
      const guestCount = dailyGuestGeminiRequests.get(guestKey) || 0;
      if (guestCount >= GEMINI_DAILY_LIMIT_PER_GUEST) {
        res.status(429).json({
          error: 'Guest daily image scan limit reached. Please sign in or use manual catalogue search.',
          code: 'QUOTA_EXHAUSTED',
          isQuotaExhausted: true,
          limitType: 'guest_daily',
          retryAfter: 3600,
        });
        return;
      }
    }

    // 5. Verify Server-Side Gemini API Key
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      res.status(500).json({ error: 'Server AI service is temporarily unavailable.' });
      return;
    }

    // 6. Initialize Google Gen AI with validated models
    const ai = new GoogleGenAI({ apiKey });
    const fallbackModel = 'gemini-3.1-flash-lite';
    const modelsToTry = [primaryModel];
    if (primaryModel !== fallbackModel) {
      modelsToTry.push(fallbackModel);
    }

    let lastError: any = null;
    let responseText: string | null = null;
    let quotaExhausted = false;

    for (let mIdx = 0; mIdx < modelsToTry.length; mIdx++) {
      const modelName = modelsToTry[mIdx];
      let attempt = 0;
      // Primary model gets 2 attempts for transient non-quota errors (503, connection timeouts).
      // Fallback model gets at most 1 attempt if primary failed with non-quota error.
      const maxAttempts = mIdx === 0 ? 2 : 1;

      while (attempt < maxAttempts) {
        attempt++;
        try {
          // Increment daily usage counter only when dispatching request to Gemini
          dailyTotalGeminiRequests++;
          if (userId) {
            dailyUserGeminiRequests.set(userId, (dailyUserGeminiRequests.get(userId) || 0) + 1);
          } else {
            dailyGuestGeminiRequests.set(guestKey, (dailyGuestGeminiRequests.get(guestKey) || 0) + 1);
          }

          const result = await ai.models.generateContent({
            model: modelName,
            contents: [
              { text: SYSTEM_PROMPT },
              {
                inlineData: {
                  mimeType,
                  data: sanitizedBase64,
                },
              },
            ],
            config: {
              responseMimeType: 'application/json',
              temperature: 0.1,
            },
          });

          if (result && result.text) {
            responseText = result.text.trim();
            break;
          }
        } catch (err: any) {
          lastError = err;
          console.error(`[Classify Error with ${modelName} (attempt ${attempt}/${maxAttempts})]:`, err?.message || err);

          if (isGeminiQuotaExhausted(err)) {
            // STOP further calls immediately for this scan!
            // Do NOT retry this model, and do NOT attempt fallback model!
            quotaExhausted = true;
            break;
          }

          // Only retry for transient network errors (HTTP 503, ETIMEDOUT, ECONNRESET)
          const isTransient =
            err?.status === 503 ||
            err?.code === 'ECONNRESET' ||
            err?.code === 'ETIMEDOUT';

          if (attempt < maxAttempts && isTransient) {
            await new Promise((r) => setTimeout(r, 400));
            continue;
          }
          break;
        }
      }

      // If quota was exhausted or valid response obtained, stop model iteration immediately!
      if (quotaExhausted || responseText) {
        break;
      }
    }

    if (!responseText) {
      if (quotaExhausted) {
        res.setHeader('Retry-After', '60');
        res.status(429).json({
          error: 'AI vision capacity limit reached. Image recognition is temporarily unavailable.',
          code: 'QUOTA_EXHAUSTED',
          isQuotaExhausted: true,
          retryAfter: 60,
        });
        return;
      }

      const isTimeoutOrConn =
        lastError?.code === 'ETIMEDOUT' || lastError?.code === 'ECONNRESET';

      if (isTimeoutOrConn) {
        res.status(504).json({
          error: 'AI service request timed out. Please check connection and retry.',
          code: 'SERVICE_TIMEOUT',
        });
        return;
      }

      res.status(502).json({
        error: 'AI analysis service failed to process the image.',
        code: 'SERVICE_UNAVAILABLE',
      });
      return;
    }

    // 7. Parse and map to AiRecognitionOutput contract
    let parsed: any;
    try {
      parsed = JSON.parse(responseText);
    } catch {
      res.status(502).json({ error: 'AI vision service returned malformed structured data.' });
      return;
    }

    const score =
      typeof parsed.modelReportedConfidence === 'number'
        ? parsed.modelReportedConfidence
        : typeof parsed.confidenceScore === 'number'
        ? parsed.confidenceScore
        : 0.7;

    let confidenceLevel = parsed.confidenceLevel || 'MEDIUM';
    if (score >= 0.85) {
      confidenceLevel = 'HIGH';
    } else if (score >= 0.6) {
      confidenceLevel = 'MEDIUM';
    } else if (score >= 0.4) {
      confidenceLevel = 'LOW';
    } else {
      confidenceLevel = 'UNKNOWN_ABSTAIN';
    }

    const fallbackCandidateStreams = confidenceLevel === 'UNKNOWN_ABSTAIN' ? [] : ['dry'];
    const output = {
      detectedItem: parsed.detectedItem || 'Unidentified item',
      material: parsed.material || 'unknown_material',
      condition: parsed.condition || 'intact',
      candidateStreams: Array.isArray(parsed.candidateStreams) ? parsed.candidateStreams : fallbackCandidateStreams,
      modelReportedConfidence: score,
      confidenceLevel,
      calibrationMethod: 'model_self_reported',
      uncertaintyNotes: parsed.uncertaintyNotes,
      needsClarification: Boolean(parsed.needsClarification),
      clarificationQuestion: parsed.clarificationQuestion,
      clarificationOptions: Array.isArray(parsed.clarificationOptions) ? parsed.clarificationOptions : undefined,
      isSpecialCareHazardCandidate: Boolean(parsed.isSpecialCareHazardCandidate),
      deviceLifecycle: parsed.deviceLifecycle || undefined,
      batteryCondition: parsed.batteryCondition || undefined,
    };

    // 8. Cache only successful, safe, and definitive classifications
    if (isDefinitiveSafeClassification(output)) {
      pruneClassificationCache();
      const now = Date.now();
      classificationCache.set(cacheKey, {
        output,
        cachedAt: now,
        expiresAt: now + CLASSIFY_CACHE_TTL_MS,
      });
    }

    res.status(200).json(output);
  } catch (error: any) {
    res.status(500).json({ error: 'Internal server error while analyzing waste item.' });
  }
});

// Genuinely isolated mock-classification route for staging and concurrency verification
// STRICT PRODUCTION GUARDS:
// 1. Only mounted when ENABLE_MOCK_CLASSIFY === 'true' (disabled in production by default).
// 2. Inaccessible to unauthorized callers: if TEST_MOCK_SECRET is configured, enforces X-Test-Mock-Secret header.
// 3. Exercises identical rate-limiting, JSON parser, base64 payload validation, and RS256 Firebase token checks.
// 4. Returns authentic prerecorded AiRecognitionOutput without invoking external Gemini API or spending quota.
if (process.env.ENABLE_MOCK_CLASSIFY === 'true') {
  app.post('/api/test/mock-classify', rateLimitMiddleware, async (req: Request, res: Response): Promise<void> => {
    try {
      const mockSecret = process.env.TEST_MOCK_SECRET;
      if (mockSecret && req.headers['x-test-mock-secret'] !== mockSecret) {
        res.status(403).json({ error: 'Forbidden: Test route access denied.' });
        return;
      }

      const { imageBase64, mimeType } = req.body || {};
      if (!imageBase64 || typeof imageBase64 !== 'string') {
        res.status(400).json({ error: 'Missing or invalid "imageBase64" in request body.' });
        return;
      }
      if (!mimeType || typeof mimeType !== 'string' || !ALLOWED_MIME_TYPES.has(mimeType)) {
        res.status(400).json({
          error: `Unsupported MIME type "${mimeType}". Allowed types: image/jpeg, image/png, image/webp.`,
        });
        return;
      }
      const sanitizedBase64 = imageBase64.replace(/\s/g, '');
      if (sanitizedBase64.length < 50) {
        res.status(400).json({ error: 'Image payload is too small or truncated.' });
        return;
      }

      // Cryptographic Firebase token validation if provided
      const authHeader = req.headers.authorization;
      if (authHeader) {
        if (!authHeader.startsWith('Bearer ')) {
          res.status(401).json({ error: 'Invalid Authorization header format. Must be Bearer token.' });
          return;
        }
        const token = authHeader.substring(7).trim();
        const verification = (req as any).authVerification || (await verifyFirebaseIdToken(token));
        if (!verification.valid) {
          res.status(401).json({ error: `Unauthorized: ${verification.error || 'Token verification failed'}` });
          return;
        }
      }

      // Simulated realistic asynchronous processing latency (default: 40ms, max: 500ms)
      const delayMs = Math.min(Math.max(parseInt((req.query.delay as string) || '40', 10), 0), 500);
      if (delayMs > 0) {
        await new Promise((r) => setTimeout(r, delayMs));
      }

      // Authentic representative prerecorded AiRecognitionOutput
      res.status(200).json({
        detectedItem: 'Plastic milk pouch',
        material: 'low_density_polyethylene_film',
        condition: 'rinsed',
        candidateStreams: ['dry'],
        modelReportedConfidence: 0.94,
        confidenceLevel: 'HIGH',
        calibrationMethod: 'model_self_reported',
        uncertaintyNotes: 'Clean recyclable low-density polyethylene pouch.',
        needsClarification: false,
        isSpecialCareHazardCandidate: false,
      });
    } catch {
      res.status(500).json({ error: 'Mock classification failed.' });
    }
  });
}

// POST /api/telemetry: Ingestion Endpoint
// Accepts batches of telemetry from authenticated users and guest visitors.
// Sanitizes payloads to ensure zero PII or raw images enter the telemetry store.
app.post('/api/telemetry', telemetryRateLimitMiddleware, async (req: Request, res: Response): Promise<void> => {
  try {
    const { events } = req.body || {};
    if (!Array.isArray(events) || events.length === 0) {
      res.status(400).json({ error: 'Expected non-empty "events" array.' });
      return;
    }

    // Optional verification of authorization header
    let userId: string | undefined;
    let isGuest = true;
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.substring(7).trim();
      const verification = await verifyFirebaseIdToken(token);
      if (verification.valid && verification.userId) {
        userId = verification.userId;
        isGuest = false;
      }
    }

    const now = Date.now();
    for (const evt of events.slice(0, 50)) {
      if (!evt.eventType || typeof evt.eventType !== 'string') continue;

      // Privacy scrubbing: reject any payloads containing personal data or image data
      const cleanMetadata: any = {};
      if (evt.metadata && typeof evt.metadata === 'object') {
        const allowedKeys = [
          'streamId',
          'detectedItem',
          'material',
          'confidenceScore',
          'confidenceLevel',
          'clarificationRequired',
          'clarificationOptionId',
          'isSpecialCareCandidate',
          'language',
          'previousLanguage',
          'route',
          'audioPromptId',
          'errorReason',
          'userCorrection',
          'rating',
          'feedbackReason',
          'feedbackNote',
          'searchQueryLength',
          'collectionContext',
          'onboardingStep',
          'authProvider',
          'completedQuestions',
          'suggestionCategory',
          'suggestionLength',
        ];
        for (const k of allowedKeys) {
          if (k in evt.metadata) {
            cleanMetadata[k] = evt.metadata[k];
          }
        }
      }

      // Validate client-provided event ID if present (matches Firestore isValidId contract: 1-128 chars, alphanumeric, underscore, hyphen)
      const isValidClientEventId =
        typeof evt.id === 'string' &&
        evt.id.length > 0 &&
        evt.id.length <= 128 &&
        /^[a-zA-Z0-9_-]+$/.test(evt.id);

      const assignedId = isValidClientEventId
        ? evt.id
        : `tel_${now}_${Math.random().toString(36).substring(2, 7)}`;

      const stored: ServerTelemetryEvent = {
        id: assignedId,
        sessionId: String(evt.sessionId || 'unknown_session').slice(0, 64),
        visitorId: String(evt.visitorId || 'unknown_visitor').slice(0, 64),
        eventType: evt.eventType.slice(0, 64),
        clientTimestamp: typeof evt.clientTimestamp === 'number' ? evt.clientTimestamp : now,
        serverTimestamp: now,
        durationMs: typeof evt.durationMs === 'number' ? evt.durationMs : undefined,
        userId,
        isGuest,
        metadata: Object.keys(cleanMetadata).length > 0 ? cleanMetadata : undefined,
      };

      telemetryEventsStore.push(stored);
      if (telemetryEventsStore.length > MAX_TELEMETRY_STORAGE) {
        telemetryEventsStore.shift();
      }
    }

    // Persist telemetry buffer to disk
    persistTelemetry();

    res.status(200).json({ success: true, count: events.length });
  } catch (err: any) {
    // Isolated telemetry intake failure
    res.status(500).json({ error: 'Failed to ingest telemetry events.' });
  }
});

// Allowed suggestion categories and languages
const ALLOWED_SUGGESTION_CATEGORIES = new Set([
  'missing_item',
  'confusing_instructions',
  'feature_request',
  'accessibility',
  'other',
]);
const ALLOWED_LANGUAGES = new Set(['en', 'te', 'hi']);

// POST /api/suggestions: Ingestion endpoint for general product improvements
// Accepts suggestions from authenticated users and guest visitors.
// Validates category, sanitizes description (max 250 characters, strips HTML), and persists securely.
app.post('/api/suggestions', suggestionsRateLimitMiddleware, async (req: Request, res: Response): Promise<void> => {
  try {
    const { category, description, language, userId: claimedUserId } = req.body || {};

    // 1. Category validation
    if (!category || typeof category !== 'string' || !ALLOWED_SUGGESTION_CATEGORIES.has(category)) {
      res.status(400).json({
        error: 'Invalid or missing suggestion category. Allowed: missing_item, confusing_instructions, feature_request, accessibility, other.',
      });
      return;
    }

    // 2. Description validation & sanitization
    if (!description || typeof description !== 'string') {
      res.status(400).json({ error: 'Suggestion description is required.' });
      return;
    }

    const trimmed = description.trim();
    if (trimmed.length === 0) {
      res.status(400).json({ error: 'Suggestion description cannot be empty.' });
      return;
    }

    if (trimmed.length > 250) {
      res.status(400).json({ error: 'Suggestion description exceeds maximum limit of 250 characters.' });
      return;
    }

    // HTML stripping and control char sanitization
    const sanitizedDescription = trimmed
      .replace(/<[^>]*>/g, '')
      .replace(/[\u0000-\u001F\u007F-\u009F]/g, '')
      .trim();

    if (sanitizedDescription.length === 0) {
      res.status(400).json({ error: 'Suggestion description contains only invalid or stripped characters.' });
      return;
    }

    // 3. Language validation
    const lang = (typeof language === 'string' && ALLOWED_LANGUAGES.has(language)) ? language : 'en';

    // 4. Authentication Context & Server-Side Identity Verification
    let verifiedUserId: string | undefined;
    let isGuest = true;
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.substring(7).trim();
      const verification = await verifyFirebaseIdToken(token);
      if (verification.valid && verification.userId) {
        verifiedUserId = verification.userId;
        isGuest = false;
      } else {
        res.status(401).json({ error: `Unauthorized: ${verification.error || 'Token verification failed'}` });
        return;
      }
    }

    // Identity validation: If client sends a claimed userId, it MUST match verified token
    if (claimedUserId && typeof claimedUserId === 'string') {
      if (isGuest || claimedUserId !== verifiedUserId) {
        res.status(403).json({ error: 'Forbidden: Cannot submit suggestion on behalf of another user identity.' });
        return;
      }
    }

    // Deduplication check: reject immediate exact duplicates within 30 seconds
    const now = Date.now();
    const isDuplicate = suggestionsStore.slice(-20).some(
      (s) =>
        s.category === category &&
        s.description === sanitizedDescription &&
        s.userId === verifiedUserId &&
        now - s.timestamp < 30000
    );
    if (isDuplicate) {
      res.status(409).json({ error: 'A duplicate suggestion was recently submitted. Please wait before submitting again.' });
      return;
    }

    // 5. Create and persist suggestion record
    const newSuggestion: StoredUserSuggestion = {
      id: `sug_${now}_${Math.random().toString(36).substring(2, 7)}`,
      category: category as any,
      description: sanitizedDescription,
      language: lang,
      timestamp: now,
      isGuest,
      userId: verifiedUserId,
    };

    suggestionsStore.push(newSuggestion);
    if (suggestionsStore.length > 1000) {
      suggestionsStore.shift();
    }

    const persisted = persistSuggestions();
    if (!persisted) {
      // Revert in-memory mutation so state remains consistent with disk
      suggestionsStore.pop();
      res.status(500).json({ error: 'Failed to save suggestion due to storage failure. Please try again.' });
      return;
    }

    res.status(200).json({ success: true, id: newSuggestion.id });
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to submit suggestion.' });
  }
});

// GET /api/admin/suggestions: Exclusively for product owner
// STRICT SERVER-SIDE AUTHORIZATION:
// 1. Must supply a valid Firebase ID token (Bearer).
// 2. Token MUST be cryptographically verified against Google's public certs.
// 3. Email in token claims MUST match ADMIN_EMAIL (product owner).
app.get('/api/admin/suggestions', async (req: Request, res: Response): Promise<void> => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({
        error: 'Unauthorized: Missing or invalid Authorization header.',
      });
      return;
    }

    const token = authHeader.substring(7).trim();
    const verification = await verifyFirebaseIdToken(token);
    if (!verification.valid) {
      res.status(401).json({
        error: `Unauthorized: ${verification.error || 'Token verification failed'}`,
      });
      return;
    }

    const userEmail = verification.email;
    if (!userEmail || userEmail.toLowerCase() !== ADMIN_EMAIL.toLowerCase()) {
      res.status(403).json({
        error: 'Forbidden: Viewing user suggestions is restricted exclusively to the authorized administrator identity.',
      });
      return;
    }

    res.status(200).json({
      suggestions: [...suggestionsStore].reverse(),
    });
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to retrieve suggestions.' });
  }
});

// GET /api/admin/analytics: Exclusively for product owner
// STRICT SERVER-SIDE AUTHORIZATION:
// 1. Must supply a valid Firebase ID token (Bearer).
// 2. Token MUST be cryptographically verified against Google's public certs.
// 3. Email in token claims MUST match ADMIN_EMAIL (product owner).
// Any other request (guest, missing token, wrong email, invalid token) receives HTTP 401 or 403.
app.get('/api/admin/analytics', async (req: Request, res: Response): Promise<void> => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({
        error: 'Unauthorized: Missing or invalid Authorization header.',
      });
      return;
    }

    const token = authHeader.substring(7).trim();
    const verification = await verifyFirebaseIdToken(token);
    if (!verification.valid) {
      res.status(401).json({
        error: `Unauthorized: ${verification.error || 'Token verification failed'}`,
      });
      return;
    }

    // Role / Identity Enforcement
    const userEmail = verification.email;
    if (!userEmail || userEmail.toLowerCase() !== ADMIN_EMAIL.toLowerCase()) {
      res.status(403).json({
        error: 'Forbidden: Analytics dashboard is restricted exclusively to the authorized administrator identity.',
      });
      return;
    }

    // Date filtering parameters (inclusive of entire end day)
    const startDateParam = req.query.startDate as string;
    const endDateParam = req.query.endDate as string;
    let startMs = 0;
    if (startDateParam) {
      startMs = startDateParam.includes('T')
        ? new Date(startDateParam).getTime()
        : new Date(`${startDateParam}T00:00:00.000Z`).getTime();
    }
    let endMs = Number.MAX_SAFE_INTEGER;
    if (endDateParam) {
      endMs = endDateParam.includes('T')
        ? new Date(endDateParam).getTime()
        : new Date(`${endDateParam}T23:59:59.999Z`).getTime();
    }

    const filtered = telemetryEventsStore.filter((e) => {
      const ts = e.serverTimestamp || e.clientTimestamp;
      return ts >= startMs && ts <= endMs;
    });

    // Compute Metrics Aggregations
    let scansStarted = 0;
    let scansSucceeded = 0;
    let scansFailed = 0;
    let scansAbstained = 0;
    let actionsClaimed = 0;
    let actionsVerified = 0;

    let clarifOpened = 0;
    let clarifSelected = 0;
    let clarifNotSure = 0;
    let clarifCustomSubmitted = 0;
    let clarifAbandoned = 0;

    let totalConfidence = 0;
    let confidenceCount = 0;
    let highConf = 0;
    let medConf = 0;
    let lowConf = 0;
    let abstainConf = 0;
    let corrections = 0;
    let positiveFb = 0;
    let negativeFb = 0;

    let voiceReadouts = 0;
    let langSwitches = 0;
    const langCounts: Record<string, number> = { en: 0, te: 0, hi: 0 };
    let manualSearches = 0;
    let catalogSelected = 0;
    let customDescribed = 0;

    const uniqueVisitors = new Set<string>();
    const uniqueSessions = new Set<string>();
    const authUsers = new Set<string>();
    const guestVisitors = new Set<string>();

    const scanToResultDurations: number[] = [];
    const clarifDurations: number[] = [];
    const resultToClaimDurations: number[] = [];

    for (const evt of filtered) {
      if (evt.visitorId) uniqueVisitors.add(evt.visitorId);
      if (evt.sessionId) uniqueSessions.add(evt.sessionId);
      if (evt.userId) {
        authUsers.add(evt.userId);
      } else {
        guestVisitors.add(evt.visitorId);
      }

      switch (evt.eventType) {
        case 'scan_started':
          scansStarted++;
          break;
        case 'scan_succeeded':
          scansSucceeded++;
          if (evt.durationMs) scanToResultDurations.push(evt.durationMs);
          if (evt.metadata?.confidenceScore !== undefined) {
            totalConfidence += evt.metadata.confidenceScore;
            confidenceCount++;
          }
          if (evt.metadata?.confidenceLevel === 'HIGH') highConf++;
          else if (evt.metadata?.confidenceLevel === 'MEDIUM') medConf++;
          else if (evt.metadata?.confidenceLevel === 'LOW') lowConf++;
          else if (evt.metadata?.confidenceLevel === 'UNKNOWN_ABSTAIN') abstainConf++;
          else if (evt.metadata?.confidenceScore !== undefined) {
            if (evt.metadata.confidenceScore >= 0.85) highConf++;
            else if (evt.metadata.confidenceScore >= 0.6) medConf++;
            else if (evt.metadata.confidenceScore >= 0.4) lowConf++;
            else abstainConf++;
          }
          break;
        case 'scan_failed':
          scansFailed++;
          break;
        case 'scan_abstained':
          scansAbstained++;
          // Include confidence information from scan_abstained events
          if (evt.metadata?.confidenceScore !== undefined) {
            totalConfidence += evt.metadata.confidenceScore;
            confidenceCount++;
          }
          if (evt.metadata?.confidenceLevel === 'HIGH') highConf++;
          else if (evt.metadata?.confidenceLevel === 'MEDIUM') medConf++;
          else if (evt.metadata?.confidenceLevel === 'LOW') lowConf++;
          else if (evt.metadata?.confidenceLevel === 'UNKNOWN_ABSTAIN') abstainConf++;
          else if (evt.metadata?.confidenceScore !== undefined) {
            if (evt.metadata.confidenceScore >= 0.85) highConf++;
            else if (evt.metadata.confidenceScore >= 0.6) medConf++;
            else if (evt.metadata.confidenceScore >= 0.4) lowConf++;
            else abstainConf++;
          } else {
            abstainConf++;
          }
          break;
        case 'action_claim_submitted':
          actionsClaimed++;
          if (evt.durationMs) resultToClaimDurations.push(evt.durationMs);
          if (evt.metadata?.userCorrection) corrections++;
          break;
        case 'clarification_opened':
          clarifOpened++;
          break;
        case 'clarification_selected':
          clarifSelected++;
          if (evt.durationMs) clarifDurations.push(evt.durationMs);
          break;
        case 'clarification_not_sure':
          clarifNotSure++;
          if (evt.durationMs) clarifDurations.push(evt.durationMs);
          break;
        case 'clarification_custom_submitted':
          clarifCustomSubmitted++;
          if (evt.durationMs) clarifDurations.push(evt.durationMs);
          break;
        case 'clarification_abandoned':
          clarifAbandoned++;
          break;
        case 'audio_playback_started':
          voiceReadouts++;
          break;
        case 'language_changed':
          langSwitches++;
          if (evt.metadata?.language && evt.metadata.language in langCounts) {
            langCounts[evt.metadata.language]++;
          }
          break;
        case 'manual_search_opened':
          manualSearches++;
          break;
        case 'manual_catalog_selected':
          catalogSelected++;
          break;
        case 'manual_custom_described':
          customDescribed++;
          break;
        case 'user_feedback_submitted':
          if (evt.metadata?.rating === 'accurate') positiveFb++;
          if (evt.metadata?.rating === 'inaccurate') negativeFb++;
          break;
      }
    }

    const median = (arr: number[]) => {
      if (arr.length === 0) return 0;
      const s = [...arr].sort((a, b) => a - b);
      const mid = Math.floor(s.length / 2);
      return s.length % 2 !== 0 ? s[mid] : Math.round((s[mid - 1] + s[mid]) / 2);
    };

    const totalWorkflowEntries = scansStarted + catalogSelected + customDescribed;
    const opticalConvRate = scansStarted > 0 ? Math.round((scansSucceeded / scansStarted) * 1000) / 10 : 0;
    const workflowActionConvRate = totalWorkflowEntries > 0 ? Math.round((actionsClaimed / totalWorkflowEntries) * 1000) / 10 : 0;
    const clarifDrop = clarifOpened > 0 ? Math.round((clarifAbandoned / clarifOpened) * 1000) / 10 : 0;

    const report = {
      generatedAt: new Date().toISOString(),
      adminEmail: userEmail,
      dateRange: {
        startDate: startDateParam || (filtered[0] ? new Date(filtered[0].serverTimestamp).toISOString() : new Date().toISOString()),
        endDate: endDateParam || new Date().toISOString(),
      },
      funnel: {
        scansStarted,
        scansSucceeded,
        scansFailed,
        scansAbstained,
        manualCatalogSelected: catalogSelected,
        manualCustomDescribed: customDescribed,
        totalWorkflowEntries,
        actionsClaimed,
        opticalScanConversionPercent: opticalConvRate,
        workflowActionConversionPercent: workflowActionConvRate,
        conversionRatePercent: workflowActionConvRate,
      },
      clarification: {
        opened: clarifOpened,
        selected: clarifSelected,
        notSure: clarifNotSure,
        customSubmitted: clarifCustomSubmitted,
        abandoned: clarifAbandoned,
        dropOffRatePercent: clarifDrop,
      },
      aiQuality: {
        avgConfidenceScore: confidenceCount > 0 ? Math.round((totalConfidence / confidenceCount) * 100) / 100 : 0,
        highConfidenceCount: highConf,
        mediumConfidenceCount: medConf,
        lowConfidenceCount: lowConf,
        abstainConfidenceCount: abstainConf,
        correctionsObserved: corrections,
        rulesEngineCorrectionsCount: corrections,
        positiveFeedbackCount: positiveFb,
        negativeFeedbackCount: negativeFb,
        modelFailuresObserved: scansFailed,
      },
      adoption: {
        voiceReadoutsPlayed: voiceReadouts,
        languageSwitchesCount: langSwitches,
        languagesUsed: langCounts,
        manualSearchesCount: manualSearches,
        catalogItemsSelected: catalogSelected,
        customItemsDescribed: customDescribed,
      },
      durations: {
        medianCaptureToResultMs: median(scanToResultDurations),
        medianClarificationDurationMs: median(clarifDurations),
        medianResultToActionClaimMs: median(resultToClaimDurations),
      },
      repeatUsage: {
        uniqueVisitors: uniqueVisitors.size,
        totalSessions: uniqueSessions.size,
        sessionsPerVisitor: uniqueVisitors.size > 0 ? Math.round((uniqueSessions.size / uniqueVisitors.size) * 10) / 10 : 1,
        authenticatedUsersCount: authUsers.size,
        guestVisitorsCount: guestVisitors.size,
      },
      actionsAudit: {
        totalClaimedActions: actionsClaimed,
        totalCollectorVerifiedActions: actionsVerified, // Strict separation: unverified actions are never labeled as verified
        unverifiedRatioPercent: 100,
      },
      recentEventsSample: filtered.slice(-25).reverse(),
    };

    res.status(200).json(report);
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to generate analytics report.' });
  }
});

// ============================================================================
// PHASE 9 STAGE 4: ADMIN KNOWLEDGE REVIEW & SUGGESTION PROMOTION ENDPOINTS
// ============================================================================

// GET /api/admin/knowledge/records: List knowledge records by reviewStatus
app.get('/api/admin/knowledge/records', async (req: Request, res: Response): Promise<void> => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Unauthorized: Missing or invalid Authorization header.' });
      return;
    }

    const token = authHeader.substring(7).trim();
    const verification = await verifyFirebaseIdToken(token);
    if (!verification.valid) {
      res.status(401).json({ error: `Unauthorized: ${verification.error || 'Token verification failed'}` });
      return;
    }

    const userEmail = verification.email;
    if (!userEmail || userEmail.toLowerCase() !== ADMIN_EMAIL.toLowerCase()) {
      res.status(403).json({ error: 'Forbidden: Access restricted to authorized administrator identity.' });
      return;
    }

    const statusQuery = req.query.status as any;
    const records = await knowledgeReviewService.getAllRecords(statusQuery);
    res.status(200).json({ records });
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to retrieve knowledge records.' });
  }
});

// GET /api/admin/knowledge/revisions/:recordId: Get revision history for record
app.get('/api/admin/knowledge/revisions/:recordId', async (req: Request, res: Response): Promise<void> => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Unauthorized: Missing or invalid Authorization header.' });
      return;
    }

    const token = authHeader.substring(7).trim();
    const verification = await verifyFirebaseIdToken(token);
    if (!verification.valid) {
      res.status(401).json({ error: `Unauthorized: ${verification.error || 'Token verification failed'}` });
      return;
    }

    const userEmail = verification.email;
    if (!userEmail || userEmail.toLowerCase() !== ADMIN_EMAIL.toLowerCase()) {
      res.status(403).json({ error: 'Forbidden: Access restricted to authorized administrator identity.' });
      return;
    }

    const recordId = req.params.recordId;
    const revisions = await knowledgeReviewService.getRevisions(recordId);
    res.status(200).json({ revisions });
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to retrieve revisions.' });
  }
});

// POST /api/admin/knowledge/promote: Promote raw user suggestion to PENDING_REVIEW draft record
app.post('/api/admin/knowledge/promote', async (req: Request, res: Response): Promise<void> => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Unauthorized: Missing or invalid Authorization header.' });
      return;
    }

    const token = authHeader.substring(7).trim();
    const verification = await verifyFirebaseIdToken(token);
    if (!verification.valid) {
      res.status(401).json({ error: `Unauthorized: ${verification.error || 'Token verification failed'}` });
      return;
    }

    const userEmail = verification.email;
    if (!userEmail || userEmail.toLowerCase() !== ADMIN_EMAIL.toLowerCase()) {
      res.status(403).json({ error: 'Forbidden: Promotion flow restricted to authorized administrator identity.' });
      return;
    }

    const payload = req.body;
    if (!payload?.suggestionId || !payload?.draftRecord) {
      res.status(400).json({ error: 'Malformed promotion payload: suggestionId and draftRecord required.' });
      return;
    }

    const curator = {
      uid: verification.userId || 'admin_uid',
      email: userEmail,
      role: 'PRODUCT_OWNER' as const,
    };

    const result = await knowledgeReviewService.promoteSuggestion(payload, curator);
    res.status(201).json({ success: true, record: result.record, revision: result.revision });
  } catch (err: any) {
    if (err instanceof KnowledgeReviewError) {
      res.status(400).json({ error: err.message, code: err.code, details: err.details });
      return;
    }
    res.status(500).json({ error: err?.message || 'Failed to promote suggestion.' });
  }
});

// POST /api/admin/knowledge/review: Approve, reject, or deprecate record
app.post('/api/admin/knowledge/review', async (req: Request, res: Response): Promise<void> => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Unauthorized: Missing or invalid Authorization header.' });
      return;
    }

    const token = authHeader.substring(7).trim();
    const verification = await verifyFirebaseIdToken(token);
    if (!verification.valid) {
      res.status(401).json({ error: `Unauthorized: ${verification.error || 'Token verification failed'}` });
      return;
    }

    const userEmail = verification.email;
    if (!userEmail || userEmail.toLowerCase() !== ADMIN_EMAIL.toLowerCase()) {
      res.status(403).json({ error: 'Forbidden: Review flow restricted to authorized administrator identity.' });
      return;
    }

    const { action, recordId, reviewDecision, modifiedFields } = req.body || {};
    if (!action || !recordId || !reviewDecision) {
      res.status(400).json({ error: 'Malformed review payload: action, recordId, and reviewDecision required.' });
      return;
    }

    // Anchor reviewer UID and email to verified auth token to prevent identity spoofing
    const anchoredDecision = {
      ...reviewDecision,
      reviewerUid: verification.userId || reviewDecision.reviewerUid || 'admin_uid',
      reviewerEmail: userEmail,
      reviewerRole: reviewDecision.reviewerRole || 'PRODUCT_OWNER',
    };

    let result;
    if (action === 'APPROVE') {
      result = await knowledgeReviewService.approveRecord(recordId, anchoredDecision, modifiedFields);
    } else if (action === 'REJECT') {
      result = await knowledgeReviewService.rejectRecord(recordId, anchoredDecision);
    } else if (action === 'DEPRECATE') {
      result = await knowledgeReviewService.deprecateRecord(recordId, anchoredDecision);
    } else {
      res.status(400).json({ error: `Unsupported review action '${action}'. Must be APPROVE, REJECT, or DEPRECATE.` });
      return;
    }

    res.status(200).json({ success: true, record: result.record, revision: result.revision });
  } catch (err: any) {
    if (err instanceof KnowledgeReviewError) {
      res.status(400).json({ error: err.message, code: err.code, details: err.details });
      return;
    }
    res.status(500).json({ error: err?.message || 'Failed to process review action.' });
  }
});

// ============================================================================
// STAGE 3A–3D SHARED MUNICIPAL AUTHENTICATION & ERROR MAPPING
// ============================================================================

function mapMunicipalErrorStatus(err: any, defaultStatus = 400): number {
  const msg = typeof err?.message === 'string' ? err.message : '';
  if (msg.startsWith('Unauthorized') || msg.startsWith('Forbidden')) return 403;
  if (msg.toLowerCase().includes('not found')) return 404;
  return defaultStatus;
}

// Authenticate caller token and resolve municipal role strictly from server-verified email
async function authenticateMunicipalUser(req: Request, res: Response): Promise<{
  userId: string;
  email: string;
  role: MunicipalRole;
} | null> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Unauthorized: Missing or invalid Authorization header.' });
    return null;
  }

  const token = authHeader.substring(7).trim();
  const verification = await verifyFirebaseIdToken(token);
  if (!verification.valid || !verification.email) {
    res.status(401).json({ error: `Unauthorized: ${verification.error || 'Token verification failed'}` });
    return null;
  }

  const role = municipalAdministration.getUserRoleByEmail(verification.email);
  return {
    userId: verification.userId || 'unknown',
    email: verification.email,
    role,
  };
}

function canReadMunicipalAdminData(role: MunicipalRole): boolean {
  return (
    role !== 'CITIZEN' &&
    (hasMunicipalPermission(role, 'MUNICIPALITY_PROFILE_MANAGE') ||
      hasMunicipalPermission(role, 'WARD_MASTER_MANAGE') ||
      hasMunicipalPermission(role, 'WARD_OFFICER_ASSIGN') ||
      hasMunicipalPermission(role, 'WARD_OPERATIONS_VIEW') ||
      hasMunicipalPermission(role, 'WARD_ISSUES_REVIEW') ||
      hasMunicipalPermission(role, 'MUNICIPAL_INTELLIGENCE_VIEW'))
  );
}

// GET /api/municipal/admin/me: Verified caller role, permissions, workspaces, and ward scope
// Safe for any signed-in user; returns CITIZEN role for non-staff without leaking internal municipal data.
app.get('/api/municipal/admin/me', async (req: Request, res: Response): Promise<void> => {
  try {
    const auth = await authenticateMunicipalUser(req, res);
    if (!auth) return;

    const permissions = municipalAdministration.getEffectivePermissionsForUser(auth.email);
    const isMunicipalStaff = auth.role !== 'CITIZEN';
    const staffProfile = municipalAdministration.getUserByEmail(auth.email);
    const municipalityId = staffProfile?.municipalityId || DEFAULT_PILOT_MUNICIPALITY_ID;
    const municipality = municipalAdministration.getMunicipalityProfile(municipalityId);
    const accessibleWardNumbers = isMunicipalStaff
      ? municipalAdministration
          .getAllWards(municipalityId)
          .filter((w) => municipalAdministration.canUserAccessWardNumber(auth.email, w.wardNumber, municipalityId))
          .map((w) => w.wardNumber)
      : [];

    const allowedWorkspaces = getAllowedWorkspacesForRole(auth.role);
    const assignedCollectionAreas = isMunicipalStaff
      ? municipalAdministration
          .getCollectionAreas(municipalityId)
          .filter(
            (ca) =>
              isPlatformWideRole(auth.role) ||
              staffProfile?.assignedCollectionAreaIds?.includes(ca.collectionAreaId) ||
              accessibleWardNumbers.includes(ca.wardNumber)
          )
      : [];
    const supervisor =
      isMunicipalStaff && staffProfile?.supervisorUserId
        ? municipalAdministration.getUserById(staffProfile.supervisorUserId)
        : null;

    res.status(200).json({
      userId: staffProfile?.userId || auth.userId,
      displayName: staffProfile?.displayName || auth.email,
      email: auth.email,
      role: auth.role,
      designationTitle: staffProfile?.designationTitle || (isMunicipalStaff ? auth.role : 'Citizen Resident'),
      municipalityId,
      municipalityName: municipality.municipalityName,
      permissions,
      allowedWorkspaces,
      isMunicipalStaff,
      accessibleWardNumbers,
      assignedZoneNumbers: staffProfile?.assignedZoneNumbers || [],
      assignedCollectionAreas,
      responsibilities: staffProfile?.responsibilities || [],
      supervisor: supervisor
        ? {
            userId: supervisor.userId,
            displayName: supervisor.displayName,
            designationTitle: supervisor.designationTitle || supervisor.role,
            email: supervisor.email,
          }
        : null,
      persistenceNotice: municipalDiskStore.getStorageDescription(),
      environmentNotice:
        'Competition demonstration for Dewas Municipal Corporation. Not officially adopted or connected to live municipal infrastructure.',
    });
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to verify municipal access profile.' });
  }
});

// ============================================================================
// STAGE 3A: DEWAS MUNICIPAL DATA REGISTRY & INGESTION ENDPOINTS
// ============================================================================

function canReadMunicipalDatasets(role: MunicipalRole): boolean {
  return (
    role !== 'CITIZEN' &&
    (hasMunicipalPermission(role, 'MUNICIPAL_DATASETS_MANAGE') ||
      hasMunicipalPermission(role, 'MUNICIPAL_REPORTS_REVIEW') ||
      hasMunicipalPermission(role, 'MUNICIPAL_INTELLIGENCE_VIEW'))
  );
}

// GET /api/municipal/datasets: List registered Dewas datasets
app.get('/api/municipal/datasets', async (req: Request, res: Response): Promise<void> => {
  try {
    const auth = await authenticateMunicipalUser(req, res);
    if (!auth) return;

    if (!canReadMunicipalDatasets(auth.role)) {
      res.status(403).json({ error: 'Forbidden: Municipal Data Registry access is restricted to authorized municipal personnel.' });
      return;
    }

    const category = typeof req.query.category === 'string' && req.query.category !== 'ALL' ? req.query.category : null;
    const datasets = category
      ? municipalDataRegistry.getDatasetsByCategory(category as any)
      : municipalDataRegistry.getAllDatasets();

    res.status(200).json({
      datasets,
      totalCount: datasets.length,
      userRole: auth.role,
      canManageDatasets: hasMunicipalPermission(auth.role, 'MUNICIPAL_DATASETS_MANAGE'),
      persistenceNotice: municipalDiskStore.getStorageDescription(),
    });
  } catch (err: any) {
    res.status(mapMunicipalErrorStatus(err, 500)).json({ error: err.message || 'Failed to retrieve municipal datasets.' });
  }
});

// GET /api/municipal/datasets/:datasetId: Retrieve single dataset with full records and audit trail
app.get('/api/municipal/datasets/:datasetId', async (req: Request, res: Response): Promise<void> => {
  try {
    const auth = await authenticateMunicipalUser(req, res);
    if (!auth) return;

    if (!canReadMunicipalDatasets(auth.role)) {
      res.status(403).json({ error: 'Forbidden: Insufficient privileges to inspect municipal datasets.' });
      return;
    }

    const dataset = municipalDataRegistry.getDatasetById(req.params.datasetId);
    if (!dataset) {
      res.status(404).json({ error: `Dataset '${req.params.datasetId}' not found.` });
      return;
    }

    res.status(200).json({ dataset, userRole: auth.role });
  } catch (err: any) {
    res.status(mapMunicipalErrorStatus(err, 500)).json({ error: err.message || 'Failed to retrieve dataset.' });
  }
});

// GET /api/municipal/datasets/:datasetId/audit: Retrieve dataset import and review audit history
app.get('/api/municipal/datasets/:datasetId/audit', async (req: Request, res: Response): Promise<void> => {
  try {
    const auth = await authenticateMunicipalUser(req, res);
    if (!auth) return;

    if (!canReadMunicipalDatasets(auth.role)) {
      res.status(403).json({ error: 'Forbidden: Insufficient privileges to inspect dataset audit history.' });
      return;
    }

    const dataset = municipalDataRegistry.getDatasetById(req.params.datasetId);
    if (!dataset) {
      res.status(404).json({ error: `Dataset '${req.params.datasetId}' not found.` });
      return;
    }

    res.status(200).json({
      datasetId: dataset.datasetId,
      auditHistory: dataset.importHistory || [],
      userRole: auth.role,
    });
  } catch (err: any) {
    res.status(mapMunicipalErrorStatus(err, 500)).json({ error: err.message || 'Failed to retrieve dataset audit history.' });
  }
});

// POST /api/municipal/datasets: Register new municipal dataset
app.post('/api/municipal/datasets', async (req: Request, res: Response): Promise<void> => {
  try {
    const auth = await authenticateMunicipalUser(req, res);
    if (!auth) return;

    if (!hasMunicipalPermission(auth.role, 'MUNICIPAL_DATASETS_MANAGE')) {
      res.status(403).json({ error: 'Forbidden: MUNICIPAL_DATASETS_MANAGE permission required to register datasets.' });
      return;
    }

    const {
      datasetName,
      category,
      sourceOrganisation,
      sourceDocument,
      sourceUrl,
      geographicCoverage,
      reportingPeriodStart,
      reportingPeriodEnd,
      measurementUnit,
      dataClassification,
      notes,
      initialRecords,
    } = req.body || {};

    if (!datasetName || !category || !sourceOrganisation || !sourceDocument || !measurementUnit || !dataClassification) {
      res.status(400).json({
        error: 'Missing mandatory dataset fields: datasetName, category, sourceOrganisation, sourceDocument, measurementUnit, and dataClassification are required.',
      });
      return;
    }

    const created = municipalDataRegistry.registerDataset(
      {
        datasetName,
        category,
        sourceOrganisation,
        sourceDocument,
        sourceUrl: sourceUrl || '',
        geographicCoverage,
        reportingPeriodStart: reportingPeriodStart || new Date().toISOString().split('T')[0],
        reportingPeriodEnd: reportingPeriodEnd || new Date().toISOString().split('T')[0],
        measurementUnit,
        dataClassification,
        notes,
        initialRecords: Array.isArray(initialRecords) ? initialRecords : undefined,
      },
      auth.email
    );

    res.status(201).json({ success: true, dataset: created });
  } catch (err: any) {
    res.status(mapMunicipalErrorStatus(err)).json({ error: err.message || 'Failed to register municipal dataset.' });
  }
});

// PUT /api/municipal/datasets/:datasetId: Update dataset metadata
app.put('/api/municipal/datasets/:datasetId', async (req: Request, res: Response): Promise<void> => {
  try {
    const auth = await authenticateMunicipalUser(req, res);
    if (!auth) return;

    if (!hasMunicipalPermission(auth.role, 'MUNICIPAL_DATASETS_MANAGE')) {
      res.status(403).json({ error: 'Forbidden: MUNICIPAL_DATASETS_MANAGE permission required to update dataset metadata.' });
      return;
    }

    const updates = req.body?.updates || req.body;
    if (!updates || typeof updates !== 'object' || Object.keys(updates).length === 0) {
      res.status(400).json({ error: 'Metadata updates object is required.' });
      return;
    }

    const updated = municipalDataRegistry.updateMetadata(req.params.datasetId, updates, auth.email);
    res.status(200).json({ success: true, dataset: updated });
  } catch (err: any) {
    res.status(mapMunicipalErrorStatus(err)).json({ error: err.message || 'Failed to update dataset metadata.' });
  }
});

// POST /api/municipal/datasets/:datasetId/import: Server-side CSV validation & dataset record ingestion
app.post('/api/municipal/datasets/:datasetId/import', async (req: Request, res: Response): Promise<void> => {
  try {
    const auth = await authenticateMunicipalUser(req, res);
    if (!auth) return;

    if (!hasMunicipalPermission(auth.role, 'MUNICIPAL_DATASETS_MANAGE')) {
      res.status(403).json({ error: 'Forbidden: MUNICIPAL_DATASETS_MANAGE permission required to import dataset records.' });
      return;
    }

    const existing = municipalDataRegistry.getDatasetById(req.params.datasetId);
    if (!existing) {
      res.status(404).json({ error: `Dataset '${req.params.datasetId}' not found.` });
      return;
    }

    const { csvText, fileName, records, notes } = req.body || {};

    if (typeof csvText === 'string' && csvText.trim().length > 0) {
      const preview = parseAndValidateCsv(csvText, existing.category, fileName || 'uploaded_dataset.csv', csvText.length);
      if (!preview.canImport) {
        res.status(400).json({
          error: `CSV validation failed with ${preview.fatalErrorsCount} fatal error(s).`,
          preview,
        });
        return;
      }

      const updated = municipalDataRegistry.importRecords(
        existing.datasetId,
        preview.allParsedRows,
        auth.email,
        notes || `Imported ${preview.validRowsCount} validated records from ${preview.fileName}`
      );
      res.status(200).json({ success: true, dataset: updated, preview });
      return;
    }

    if (Array.isArray(records) && records.length > 0) {
      const updated = municipalDataRegistry.importRecords(existing.datasetId, records, auth.email, notes);
      res.status(200).json({ success: true, dataset: updated });
      return;
    }

    res.status(400).json({ error: 'Either non-empty csvText or validated records array is required for import.' });
  } catch (err: any) {
    res.status(mapMunicipalErrorStatus(err)).json({ error: err.message || 'Failed to import dataset records.' });
  }
});

// POST /api/municipal/datasets/:datasetId/status: Update dataset verification status
app.post('/api/municipal/datasets/:datasetId/status', async (req: Request, res: Response): Promise<void> => {
  try {
    const auth = await authenticateMunicipalUser(req, res);
    if (!auth) return;

    if (!hasMunicipalPermission(auth.role, 'MUNICIPAL_DATASETS_MANAGE')) {
      res.status(403).json({ error: 'Forbidden: MUNICIPAL_DATASETS_MANAGE permission required to alter dataset verification status.' });
      return;
    }

    const { verificationStatus, reviewNote } = req.body || {};
    if (!verificationStatus) {
      res.status(400).json({ error: 'verificationStatus is required.' });
      return;
    }

    const updated = municipalDataRegistry.updateVerificationStatus(
      req.params.datasetId,
      verificationStatus,
      auth.email,
      reviewNote
    );
    res.status(200).json({ success: true, dataset: updated });
  } catch (err: any) {
    res.status(mapMunicipalErrorStatus(err)).json({ error: err.message || 'Failed to update verification status.' });
  }
});

// POST /api/municipal/datasets/reset: Reset datasets to Dewas pilot baseline (Platform Owner only)
app.post('/api/municipal/datasets/reset', async (req: Request, res: Response): Promise<void> => {
  try {
    const auth = await authenticateMunicipalUser(req, res);
    if (!auth) return;

    if (!hasMunicipalPermission(auth.role, 'MUNICIPAL_PILOT_CREATE_CONFIG')) {
      res.status(403).json({ error: 'Forbidden: Only Platform Owner can reset the Dewas pilot dataset baseline.' });
      return;
    }

    municipalDataRegistry.resetToDewasPilotSeed(auth.email);
    res.status(200).json({ success: true, datasets: municipalDataRegistry.getAllDatasets() });
  } catch (err: any) {
    res.status(mapMunicipalErrorStatus(err)).json({ error: err.message || 'Failed to reset municipal datasets.' });
  }
});

// ============================================================================
// STAGE 3B: DEWAS MUNICIPAL ADMINISTRATION & WARD MANAGEMENT ENDPOINTS
// ============================================================================

// GET /api/municipal/admin/profile: Fetch municipality profile (authorized municipal roles only)
app.get('/api/municipal/admin/profile', async (req: Request, res: Response): Promise<void> => {
  try {
    const auth = await authenticateMunicipalUser(req, res);
    if (!auth) return;

    if (!canReadMunicipalAdminData(auth.role)) {
      res.status(403).json({ error: 'Forbidden: Citizens and unauthorized roles cannot access internal municipal administration profile data.' });
      return;
    }

    const profile = municipalAdministration.getMunicipalityProfile();
    res.status(200).json({
      profile,
      userRole: auth.role,
      persistenceNotice: municipalDiskStore.getStorageDescription(),
    });
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to retrieve municipality profile.' });
  }
});

// PUT /api/municipal/admin/profile: Update municipality profile
app.put('/api/municipal/admin/profile', async (req: Request, res: Response): Promise<void> => {
  try {
    const auth = await authenticateMunicipalUser(req, res);
    if (!auth) return;

    if (!hasMunicipalPermission(auth.role, 'MUNICIPALITY_PROFILE_MANAGE')) {
      res.status(403).json({ error: 'Forbidden: Insufficient privileges to modify municipality profile.' });
      return;
    }

    const { updates, reason } = req.body || {};
    if (!updates || !reason) {
      res.status(400).json({ error: 'Malformed request: updates and mandatory reason required.' });
      return;
    }

    const updated = municipalAdministration.updateMunicipalityProfile(updates, auth.email, reason);
    res.status(200).json({ success: true, profile: updated });
  } catch (err: any) {
    res.status(mapMunicipalErrorStatus(err)).json({ error: err.message || 'Failed to update municipality profile.' });
  }
});

// GET /api/municipal/admin/wards: List jurisdiction-scoped wards (authorized municipal roles only)
app.get('/api/municipal/admin/wards', async (req: Request, res: Response): Promise<void> => {
  try {
    const auth = await authenticateMunicipalUser(req, res);
    if (!auth) return;

    if (!canReadMunicipalAdminData(auth.role)) {
      res.status(403).json({ error: 'Forbidden: Citizens and unauthorized roles cannot access internal ward master records.' });
      return;
    }

    const municipalityId =
      municipalAdministration.getUserByEmail(auth.email)?.municipalityId || DEFAULT_PILOT_MUNICIPALITY_ID;
    const scopedWards = municipalAdministration.getAllWards(municipalityId).filter((ward) =>
      municipalAdministration.canUserAccessWardNumber(auth.email, ward.wardNumber, municipalityId)
    );

    res.status(200).json({
      wards: scopedWards,
      totalCount: scopedWards.length,
      userRole: auth.role,
    });
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to retrieve ward master records.' });
  }
});

// PUT /api/municipal/admin/wards/:wardNumber: Update ward records & verification status
app.put('/api/municipal/admin/wards/:wardNumber', async (req: Request, res: Response): Promise<void> => {
  try {
    const auth = await authenticateMunicipalUser(req, res);
    if (!auth) return;

    if (!hasMunicipalPermission(auth.role, 'WARD_MASTER_MANAGE')) {
      res.status(403).json({ error: 'Forbidden: Insufficient privileges to update ward master records.' });
      return;
    }

    const wardNum = parseInt(req.params.wardNumber, 10);
    const { updates, reason } = req.body || {};
    if (isNaN(wardNum) || !updates || !reason) {
      res.status(400).json({ error: 'Malformed request: valid wardNumber, updates, and mandatory reason required.' });
      return;
    }

    const updatedWard = municipalAdministration.updateWard(wardNum, updates, auth.email, reason);
    res.status(200).json({ success: true, ward: updatedWard });
  } catch (err: any) {
    res.status(mapMunicipalErrorStatus(err)).json({ error: err.message || 'Failed to update ward.' });
  }
});

// GET /api/municipal/admin/staff: List municipal staff directory (authorized municipal roles only)
app.get('/api/municipal/admin/staff', async (req: Request, res: Response): Promise<void> => {
  try {
    const auth = await authenticateMunicipalUser(req, res);
    if (!auth) return;

    if (
      auth.role === 'CITIZEN' ||
      (!hasMunicipalPermission(auth.role, 'WARD_OFFICER_ASSIGN') &&
        !hasMunicipalPermission(auth.role, 'WARD_ISSUES_REVIEW') &&
        !hasMunicipalPermission(auth.role, 'MUNICIPAL_REPORTS_REVIEW'))
    ) {
      res.status(403).json({ error: 'Forbidden: Internal municipal staff directory is restricted to authorized personnel.' });
      return;
    }

    const staff = municipalAdministration.getAllStaffUsers();
    res.status(200).json({ staff, userRole: auth.role });
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to retrieve municipal staff directory.' });
  }
});

// GET /api/municipal/admin/assignments: Get ward staff assignments (authorized municipal roles only; scoped for ward staff)
app.get('/api/municipal/admin/assignments', async (req: Request, res: Response): Promise<void> => {
  try {
    const auth = await authenticateMunicipalUser(req, res);
    if (!auth) return;

    if (!canReadMunicipalAdminData(auth.role)) {
      res.status(403).json({ error: 'Forbidden: Citizens and unauthorized roles cannot view municipal staff assignments.' });
      return;
    }

    const allAssignments = municipalAdministration.getAllAssignments();
    const canViewAll =
      hasMunicipalPermission(auth.role, 'WARD_OFFICER_ASSIGN') ||
      hasMunicipalPermission(auth.role, 'MUNICIPAL_REPORTS_REVIEW');

    const scopedAssignments = canViewAll
      ? allAssignments
      : allAssignments.filter((a) => a.userEmail.toLowerCase().trim() === auth.email.toLowerCase().trim());

    res.status(200).json({ assignments: scopedAssignments, userRole: auth.role });
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to retrieve ward assignments.' });
  }
});

// POST /api/municipal/admin/assignments: Create officer ward assignment
app.post('/api/municipal/admin/assignments', async (req: Request, res: Response): Promise<void> => {
  try {
    const auth = await authenticateMunicipalUser(req, res);
    if (!auth) return;

    if (!hasMunicipalPermission(auth.role, 'WARD_OFFICER_ASSIGN')) {
      res.status(403).json({ error: 'Forbidden: Insufficient privileges to assign officers to wards.' });
      return;
    }

    const { userId, role, assignedWards, assignedZones, effectiveFrom, reason } = req.body || {};
    if (!userId || !role || !Array.isArray(assignedWards) || assignedWards.length === 0 || !reason) {
      res.status(400).json({ error: 'Malformed request: userId, role, non-empty assignedWards, and reason required.' });
      return;
    }

    const assignment = municipalAdministration.assignOfficerToWards(
      userId,
      role,
      assignedWards,
      assignedZones || [1],
      effectiveFrom || new Date().toISOString().split('T')[0],
      auth.email,
      reason
    );

    res.status(200).json({ success: true, assignment });
  } catch (err: any) {
    res.status(mapMunicipalErrorStatus(err)).json({ error: err.message || 'Failed to create officer assignment.' });
  }
});

// POST /api/municipal/admin/assignments/:assignmentId/revoke: Revoke ward assignment
app.post('/api/municipal/admin/assignments/:assignmentId/revoke', async (req: Request, res: Response): Promise<void> => {
  try {
    const auth = await authenticateMunicipalUser(req, res);
    if (!auth) return;

    if (!hasMunicipalPermission(auth.role, 'WARD_OFFICER_ASSIGN')) {
      res.status(403).json({ error: 'Forbidden: Insufficient privileges to revoke ward assignments.' });
      return;
    }

    const assignmentId = req.params.assignmentId;
    const { reason } = req.body || {};
    if (!assignmentId || !reason) {
      res.status(400).json({ error: 'Assignment ID and mandatory revocation reason required.' });
      return;
    }

    const revoked = municipalAdministration.revokeAssignment(assignmentId, auth.email, reason);
    res.status(200).json({ success: true, assignment: revoked });
  } catch (err: any) {
    res.status(mapMunicipalErrorStatus(err)).json({ error: err.message || 'Failed to revoke assignment.' });
  }
});

// GET /api/municipal/admin/audit-logs: Administrative audit log
app.get('/api/municipal/admin/audit-logs', async (req: Request, res: Response): Promise<void> => {
  try {
    const auth = await authenticateMunicipalUser(req, res);
    if (!auth) return;

    if (!hasMunicipalPermission(auth.role, 'MUNICIPAL_REPORTS_REVIEW') && !hasMunicipalPermission(auth.role, 'PLATFORM_METRICS_VIEW')) {
      res.status(403).json({ error: 'Forbidden: Insufficient privileges to view municipal audit logs.' });
      return;
    }

    const logs = municipalAdministration.getAllAuditLogs();
    res.status(200).json({ auditLogs: logs });
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to retrieve administrative audit logs.' });
  }
});

// GET /api/municipal/admin/role-matrix: Publicly inspect central role-permission matrix
app.get('/api/municipal/admin/role-matrix', (_req: Request, res: Response): void => {
  const serializableMatrix: Record<string, string[]> = {};
  for (const [role, permSet] of Object.entries(ROLE_PERMISSIONS)) {
    serializableMatrix[role] = Array.from(permSet);
  }
  res.status(200).json({
    matrix: serializableMatrix,
    descriptions: PERMISSION_DESCRIPTIONS,
    enforcementNotice: 'Enforced server-side on all authenticated municipal operations.',
  });
});

// ============================================================================
// STAGE 3C: DEWAS WARD OPERATIONS & FIELD INSPECTION MANAGEMENT ENDPOINTS
// ============================================================================

// GET /api/municipal/operations/inspections: List inspection records scoped to caller jurisdiction
app.get('/api/municipal/operations/inspections', async (req: Request, res: Response): Promise<void> => {
  try {
    const auth = await authenticateMunicipalUser(req, res);
    if (!auth) return;

    if (!hasMunicipalPermission(auth.role, 'WARD_OPERATIONS_VIEW')) {
      res.status(403).json({ error: 'Forbidden: Insufficient privileges to view ward operations.' });
      return;
    }

    const { wardNumber, category, reviewStatus, severity, startDate, endDate, search } = req.query;
    const filterOptions: any = {};
    if (wardNumber && wardNumber !== 'ALL') filterOptions.wardNumber = parseInt(wardNumber as string, 10);
    if (category && category !== 'ALL') filterOptions.category = category as any;
    if (reviewStatus && reviewStatus !== 'ALL') filterOptions.reviewStatus = reviewStatus as any;
    if (severity && severity !== 'ALL') filterOptions.severity = severity as any;
    if (startDate) filterOptions.startDate = startDate as string;
    if (endDate) filterOptions.endDate = endDate as string;
    if (search) filterOptions.search = search as string;

    const records = wardOperations.getInspections(auth.email, filterOptions);
    res.status(200).json({ inspections: records, totalCount: records.length, userRole: auth.role });
  } catch (err: any) {
    res.status(mapMunicipalErrorStatus(err)).json({ error: err.message || 'Failed to retrieve field inspections.' });
  }
});

// GET /api/municipal/operations/inspections/:id: Get specific inspection record
app.get('/api/municipal/operations/inspections/:id', async (req: Request, res: Response): Promise<void> => {
  try {
    const auth = await authenticateMunicipalUser(req, res);
    if (!auth) return;

    const record = wardOperations.getInspectionById(req.params.id, auth.email);
    if (!record) {
      res.status(404).json({ error: `Inspection record '${req.params.id}' not found.` });
      return;
    }
    res.status(200).json({ inspection: record });
  } catch (err: any) {
    res.status(mapMunicipalErrorStatus(err, 403)).json({ error: err.message || 'Access to inspection record denied.' });
  }
});

// POST /api/municipal/operations/inspections: Submit new field inspection record
app.post('/api/municipal/operations/inspections', async (req: Request, res: Response): Promise<void> => {
  try {
    const auth = await authenticateMunicipalUser(req, res);
    if (!auth) return;

    if (!hasMunicipalPermission(auth.role, 'FIELD_INSPECTION_RECORD')) {
      res.status(403).json({ error: 'Forbidden: Insufficient privileges to submit field inspections.' });
      return;
    }

    const {
      wardNumber,
      category,
      observationDetails,
      wasteCategory,
      collectionStatus,
      segregationStatus,
      severity,
      supportingEvidence,
      inspectorRemarks,
      isSimulated,
    } = req.body || {};

    if (!wardNumber || !category || !observationDetails || !wasteCategory || !collectionStatus || !segregationStatus || !severity) {
      res.status(400).json({ error: 'Malformed request: Missing mandatory inspection fields.' });
      return;
    }

    // Only PLATFORM_OWNER or MUNICIPAL_ADMIN may explicitly tag a record as sandbox simulated; default is non-simulated (false).
    const allowSimulatedFlag = auth.role === 'PLATFORM_OWNER' || auth.role === 'MUNICIPAL_ADMIN';

    const created = wardOperations.submitInspection(
      {
        wardNumber: parseInt(wardNumber, 10),
        category,
        observationDetails,
        wasteCategory,
        collectionStatus,
        segregationStatus,
        severity,
        supportingEvidence,
        inspectorRemarks,
        isSimulated: allowSimulatedFlag ? Boolean(isSimulated) : false,
      },
      auth.email
    );

    res.status(201).json({ success: true, inspection: created });
  } catch (err: any) {
    res.status(mapMunicipalErrorStatus(err)).json({ error: err.message || 'Failed to submit inspection record.' });
  }
});

// POST /api/municipal/operations/inspections/:id/review: Adjudicate review / verification
app.post('/api/municipal/operations/inspections/:id/review', async (req: Request, res: Response): Promise<void> => {
  try {
    const auth = await authenticateMunicipalUser(req, res);
    if (!auth) return;

    const { action, reviewRemarks } = req.body || {};
    if (!action || !reviewRemarks) {
      res.status(400).json({ error: 'Review action and mandatory reviewRemarks required.' });
      return;
    }

    const updated = wardOperations.reviewInspection(req.params.id, action, reviewRemarks, auth.email);
    res.status(200).json({ success: true, inspection: updated });
  } catch (err: any) {
    res.status(mapMunicipalErrorStatus(err)).json({ error: err.message || 'Failed to process inspection review.' });
  }
});

// PUT /api/municipal/operations/inspections/:id: Edit inspection observation
app.put('/api/municipal/operations/inspections/:id', async (req: Request, res: Response): Promise<void> => {
  try {
    const auth = await authenticateMunicipalUser(req, res);
    if (!auth) return;

    const { updates, reason } = req.body || {};
    if (!updates || !reason) {
      res.status(400).json({ error: 'Updates payload and mandatory audit reason required.' });
      return;
    }

    const updated = wardOperations.editInspection(req.params.id, updates, auth.email, reason);
    res.status(200).json({ success: true, inspection: updated });
  } catch (err: any) {
    res.status(mapMunicipalErrorStatus(err)).json({ error: err.message || 'Failed to update inspection record.' });
  }
});

// GET /api/municipal/operations/metrics: Operational dashboard metrics
app.get('/api/municipal/operations/metrics', async (req: Request, res: Response): Promise<void> => {
  try {
    const auth = await authenticateMunicipalUser(req, res);
    if (!auth) return;

    if (!hasMunicipalPermission(auth.role, 'WARD_OPERATIONS_VIEW')) {
      res.status(403).json({ error: 'Forbidden: Insufficient privileges to view operational metrics.' });
      return;
    }

    const metrics = wardOperations.getOperationalMetrics(auth.email);
    res.status(200).json({ metrics, userRole: auth.role });
  } catch (err: any) {
    res.status(mapMunicipalErrorStatus(err, 500)).json({ error: err.message || 'Failed to compute operational metrics.' });
  }
});

// ============================================================================
// STAGE 3D: CIVIC WASTE ISSUE REPORTING & TRACKING ENDPOINTS
// ============================================================================

const mapCivicIssueErrorStatus = mapMunicipalErrorStatus;

// POST /api/municipal/issues: Citizen/establishment issue submission (Rate limited)
app.post('/api/municipal/issues', rateLimitMiddleware, async (req: Request, res: Response): Promise<void> => {
  try {
    const {
      municipalityId,
      category,
      title,
      description,
      wasteCategory,
      wardNumber,
      locality,
      reportingEntityType,
      affectedEstablishmentName,
      observedAt,
      contactInfo,
      supportingEvidence,
      citizenRemarks,
      isSimulatedDemo,
    } = req.body || {};

    if (!category || !title || !description || !wasteCategory || !reportingEntityType) {
      res.status(400).json({
        error: 'Missing mandatory fields: category, title, description, wasteCategory, and reportingEntityType are required.',
      });
      return;
    }

    // Determine actor identifier (Optional Bearer token or anonymous citizen)
    let actorEmail = 'CITIZEN_ANONYMOUS';
    let allowSimulatedFlag = false;
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.substring(7).trim();
      const verification = (req as any).authVerification || (await verifyFirebaseIdToken(token));
      if (verification.valid && verification.email) {
        actorEmail = verification.email;
        const resolvedRole = municipalAdministration.getUserRoleByEmail(actorEmail);
        if (resolvedRole === 'PLATFORM_OWNER' || resolvedRole === 'SUPER_ADMIN' || resolvedRole === 'MUNICIPAL_ADMIN') {
          allowSimulatedFlag = true;
        }
      }
    }

    const result = civicIssuesService.submitIssue(
      {
        municipalityId: typeof municipalityId === 'string' && municipalityId.trim() ? municipalityId.trim() : undefined,
        category,
        title,
        description,
        wasteCategory,
        wardNumber: wardNumber !== undefined && wardNumber !== null && wardNumber !== '' ? parseInt(wardNumber, 10) : null,
        locality,
        reportingEntityType,
        affectedEstablishmentName,
        observedAt,
        contactInfo,
        supportingEvidence,
        citizenRemarks,
        isSimulatedDemo: allowSimulatedFlag ? Boolean(isSimulatedDemo) : false,
      },
      actorEmail
    );

    // Return sanitized citizen-safe tracking view instead of raw internal report
    const tracking = civicIssuesService.getPublicIssueTracking(result.issueId, result.trackingToken);

    res.status(201).json({
      success: true,
      issueId: result.issueId,
      trackingToken: result.trackingToken,
      tracking,
    });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to submit civic waste issue.' });
  }
});

// POST /api/municipal/issues/track: Privacy-safe public citizen tracking lookup (token in JSON body, never URL query)
app.post('/api/municipal/issues/track', rateLimitMiddleware, (req: Request, res: Response): void => {
  try {
    const issueId = typeof req.body?.issueId === 'string' ? req.body.issueId.trim() : '';
    const token =
      (typeof req.body?.trackingToken === 'string' ? req.body.trackingToken.trim() : '') ||
      (typeof req.body?.token === 'string' ? req.body.token.trim() : '') ||
      (typeof req.headers['x-tracking-token'] === 'string' ? req.headers['x-tracking-token'].trim() : '');

    if (!issueId || !token) {
      res.status(400).json({ error: 'Both issueId and private trackingToken are required in the request body.' });
      return;
    }

    const trackingView = civicIssuesService.getPublicIssueTracking(issueId, token);
    res.status(200).json({ tracking: trackingView });
  } catch (err: any) {
    res.status(401).json({
      error: err.message || 'Invalid issue reference ID or private tracking token.',
    });
  }
});

// GET /api/municipal/issues/track/:issueId: Header-authenticated tracking lookup (rejects query-string tokens for privacy)
app.get('/api/municipal/issues/track/:issueId', rateLimitMiddleware, (req: Request, res: Response): void => {
  try {
    if (req.query.token) {
      res.status(400).json({
        error: 'Tracking tokens are not accepted in URL query parameters to prevent log and browser-history leakage. Use POST /api/municipal/issues/track or pass X-Tracking-Token header.',
      });
      return;
    }

    const token = typeof req.headers['x-tracking-token'] === 'string' ? req.headers['x-tracking-token'].trim() : '';
    if (!token) {
      res.status(401).json({ error: 'Tracking access key token is required via X-Tracking-Token header or POST /api/municipal/issues/track.' });
      return;
    }

    const trackingView = civicIssuesService.getPublicIssueTracking(req.params.issueId, token);
    res.status(200).json({ tracking: trackingView });
  } catch (err: any) {
    res.status(401).json({
      error: err.message || 'Invalid issue reference ID or private tracking token.',
    });
  }
});

// POST /api/municipal/issues/:issueId/feedback: Citizen feedback on resolution (token via body or header, never URL query)
app.post('/api/municipal/issues/:issueId/feedback', rateLimitMiddleware, (req: Request, res: Response): void => {
  try {
    if (req.query.token) {
      res.status(400).json({
        error: 'Tracking tokens are not accepted in URL query parameters. Pass trackingToken in the JSON request body or X-Tracking-Token header.',
      });
      return;
    }

    const token =
      (typeof req.body?.trackingToken === 'string' ? req.body.trackingToken.trim() : '') ||
      (typeof req.body?.token === 'string' ? req.body.token.trim() : '') ||
      (typeof req.headers['x-tracking-token'] === 'string' ? req.headers['x-tracking-token'].trim() : '');
    const { feedbackStatus, comments } = req.body || {};

    if (!token) {
      res.status(401).json({ error: 'Tracking access key token is required for feedback submission.' });
      return;
    }

    if (!feedbackStatus) {
      res.status(400).json({ error: 'feedbackStatus rating is required.' });
      return;
    }

    civicIssuesService.submitCitizenFeedback(req.params.issueId, token, feedbackStatus, comments);
    const tracking = civicIssuesService.getPublicIssueTracking(req.params.issueId, token);
    res.status(200).json({ success: true, tracking });
  } catch (err: any) {
    const status = typeof err?.message === 'string' && err.message.startsWith('Unauthorized') ? 401 : 400;
    res.status(status).json({ error: err.message || 'Failed to record feedback.' });
  }
});

// GET /api/municipal/issues: Authenticated list query (jurisdiction-scoped)
app.get('/api/municipal/issues', async (req: Request, res: Response): Promise<void> => {
  try {
    const auth = await authenticateMunicipalUser(req, res);
    if (!auth) return;

    const {
      municipalityId,
      wardNumber,
      category,
      status,
      priority,
      reportingEntityType,
      dataClassification,
      searchQuery,
      startDate,
      endDate,
    } = req.query;

    const parsedWard =
      wardNumber === 'ALL' || !wardNumber
        ? 'ALL'
        : wardNumber === 'UNASSIGNED'
        ? 'UNASSIGNED'
        : parseInt(wardNumber as string, 10);

    const issues = civicIssuesService.getIssues(auth.email, {
      municipalityId: typeof municipalityId === 'string' && municipalityId.trim() ? municipalityId.trim() : undefined,
      wardNumber: parsedWard as any,
      category: category as any,
      status: status as any,
      priority: priority as any,
      reportingEntityType: reportingEntityType as any,
      dataClassification: dataClassification as any,
      searchQuery: searchQuery as string,
      startDate: startDate as string,
      endDate: endDate as string,
    });

    res.status(200).json({ issues, count: issues.length, userRole: auth.role });
  } catch (err: any) {
    res.status(mapCivicIssueErrorStatus(err)).json({ error: err.message || 'Failed to retrieve municipal issues.' });
  }
});

// GET /api/municipal/issues/:id: Authenticated issue details
app.get('/api/municipal/issues/:id', async (req: Request, res: Response): Promise<void> => {
  try {
    const auth = await authenticateMunicipalUser(req, res);
    if (!auth) return;

    const issue = civicIssuesService.getIssueById(req.params.id, auth.email);
    res.status(200).json({ issue, userRole: auth.role });
  } catch (err: any) {
    res.status(mapCivicIssueErrorStatus(err, 403)).json({ error: err.message || 'Access to issue record denied.' });
  }
});

// POST /api/municipal/issues/:id/transition: Transition issue lifecycle status
app.post('/api/municipal/issues/:id/transition', async (req: Request, res: Response): Promise<void> => {
  try {
    const auth = await authenticateMunicipalUser(req, res);
    if (!auth) return;

    const { newStatus, justification, publicMessage } = req.body || {};
    if (!newStatus || !justification) {
      res.status(400).json({ error: 'newStatus and mandatory justification remarks are required.' });
      return;
    }

    const updated = civicIssuesService.transitionStatus(
      req.params.id,
      newStatus,
      justification,
      auth.email,
      publicMessage
    );
    res.status(200).json({ success: true, issue: updated });
  } catch (err: any) {
    res.status(mapCivicIssueErrorStatus(err)).json({ error: err.message || 'Failed to transition issue status.' });
  }
});

// POST /api/municipal/issues/:id/assign: Assign or reassign issue to staff
app.post('/api/municipal/issues/:id/assign', async (req: Request, res: Response): Promise<void> => {
  try {
    const auth = await authenticateMunicipalUser(req, res);
    if (!auth) return;

    const { targetStaffEmail, instructions } = req.body || {};
    if (!targetStaffEmail || !instructions) {
      res.status(400).json({ error: 'targetStaffEmail and assignment instructions are required.' });
      return;
    }

    const updated = civicIssuesService.assignIssue(req.params.id, targetStaffEmail, instructions, auth.email);
    res.status(200).json({ success: true, issue: updated });
  } catch (err: any) {
    res.status(mapCivicIssueErrorStatus(err)).json({ error: err.message || 'Failed to assign issue.' });
  }
});

// POST /api/municipal/issues/:id/priority: Change priority rating
app.post('/api/municipal/issues/:id/priority', async (req: Request, res: Response): Promise<void> => {
  try {
    const auth = await authenticateMunicipalUser(req, res);
    if (!auth) return;

    const { priority, justification } = req.body || {};
    if (!priority || !justification) {
      res.status(400).json({ error: 'Priority rating and mandatory justification are required.' });
      return;
    }

    const updated = civicIssuesService.updatePriority(req.params.id, priority, justification, auth.email);
    res.status(200).json({ success: true, issue: updated });
  } catch (err: any) {
    res.status(mapCivicIssueErrorStatus(err)).json({ error: err.message || 'Failed to update priority.' });
  }
});

// POST /api/municipal/issues/:id/link-inspection: Link existing Stage 3C inspection
app.post('/api/municipal/issues/:id/link-inspection', async (req: Request, res: Response): Promise<void> => {
  try {
    const auth = await authenticateMunicipalUser(req, res);
    if (!auth) return;

    const { inspectionId, summary } = req.body || {};
    if (!inspectionId) {
      res.status(400).json({ error: 'Stage 3C inspectionId is required.' });
      return;
    }

    const updated = civicIssuesService.linkStage3CInspection(req.params.id, inspectionId, auth.email, summary);
    res.status(200).json({ success: true, issue: updated });
  } catch (err: any) {
    res.status(mapCivicIssueErrorStatus(err)).json({ error: err.message || 'Failed to link inspection.' });
  }
});

// POST /api/municipal/issues/:id/create-inspection: Create and link new Stage 3C inspection
app.post('/api/municipal/issues/:id/create-inspection', async (req: Request, res: Response): Promise<void> => {
  try {
    const auth = await authenticateMunicipalUser(req, res);
    if (!auth) return;

    const { category, observationDetails, wasteCategory, collectionStatus, segregationStatus, severity, inspectorRemarks } =
      req.body || {};

    if (!category || !observationDetails || !wasteCategory || !collectionStatus || !segregationStatus || !severity) {
      res.status(400).json({ error: 'Missing mandatory inspection creation fields.' });
      return;
    }

    const result = civicIssuesService.createAndLinkInspection(
      req.params.id,
      {
        category,
        observationDetails,
        wasteCategory,
        collectionStatus,
        segregationStatus,
        severity,
        inspectorRemarks,
      },
      auth.email
    );

    res.status(201).json({ success: true, issue: result.issue, inspection: result.inspection });
  } catch (err: any) {
    res.status(mapCivicIssueErrorStatus(err)).json({ error: err.message || 'Failed to create and link inspection.' });
  }
});

// POST /api/municipal/issues/:id/duplicate: Mark issue as duplicate of primary
app.post('/api/municipal/issues/:id/duplicate', async (req: Request, res: Response): Promise<void> => {
  try {
    const auth = await authenticateMunicipalUser(req, res);
    if (!auth) return;

    const { primaryIssueId, reason } = req.body || {};
    if (!primaryIssueId || !reason) {
      res.status(400).json({ error: 'primaryIssueId and mandatory justification reason are required.' });
      return;
    }

    const updated = civicIssuesService.markDuplicate(req.params.id, primaryIssueId, reason, auth.email);
    res.status(200).json({ success: true, issue: updated });
  } catch (err: any) {
    res.status(mapCivicIssueErrorStatus(err)).json({ error: err.message || 'Failed to link duplicate issue.' });
  }
});

// POST /api/municipal/issues/:id/remark: Add internal administrative remark
app.post('/api/municipal/issues/:id/remark', async (req: Request, res: Response): Promise<void> => {
  try {
    const auth = await authenticateMunicipalUser(req, res);
    if (!auth) return;

    const { remark } = req.body || {};
    if (!remark) {
      res.status(400).json({ error: 'Remark text is required.' });
      return;
    }

    const updated = civicIssuesService.addInternalRemark(req.params.id, remark, auth.email);
    res.status(200).json({ success: true, issue: updated });
  } catch (err: any) {
    res.status(mapCivicIssueErrorStatus(err)).json({ error: err.message || 'Failed to add internal remark.' });
  }
});

// GET /api/municipal/issues-metrics: Issue operational metrics
app.get('/api/municipal/issues-metrics', async (req: Request, res: Response): Promise<void> => {
  try {
    const auth = await authenticateMunicipalUser(req, res);
    if (!auth) return;

    if (!hasMunicipalPermission(auth.role, 'WARD_ISSUES_REVIEW')) {
      res.status(403).json({ error: 'Forbidden: Insufficient privileges to view issue metrics.' });
      return;
    }

    const dataClassification = (req.query.dataClassification as any) || 'ALL';
    const metrics = civicIssuesService.getIssueMetrics(auth.email, dataClassification);
    res.status(200).json({ metrics, userRole: auth.role });
  } catch (err: any) {
    res.status(mapCivicIssueErrorStatus(err, 500)).json({ error: err.message || 'Failed to compute civic issue metrics.' });
  }
});

// GET /api/municipal/issues-audit-logs: Jurisdiction-scoped civic issue audit logs
app.get('/api/municipal/issues-audit-logs', async (req: Request, res: Response): Promise<void> => {
  try {
    const auth = await authenticateMunicipalUser(req, res);
    if (!auth) return;

    if (!hasMunicipalPermission(auth.role, 'WARD_ISSUES_REVIEW')) {
      res.status(403).json({ error: 'Forbidden: Insufficient privileges to view civic issue audit logs.' });
      return;
    }

    const auditLogs = civicIssuesService.getAuditLogs(auth.email);
    res.status(200).json({ auditLogs, count: auditLogs.length, userRole: auth.role });
  } catch (err: any) {
    res.status(mapCivicIssueErrorStatus(err, 500)).json({ error: err.message || 'Failed to retrieve civic issue audit logs.' });
  }
});

// ============================================================================
// STAGE 3E: DEWAS MUNICIPAL WASTE INTELLIGENCE & PUBLIC TRANSPARENCY ENDPOINTS
// ============================================================================

const CONTRIBUTOR_HASH_SALT = process.env.INTELLIGENCE_PRIVACY_SALT || 'dewas-swm-2026-privacy-salt';

function normalizeTelemetryStreamToOperationalWaste(stream?: string): OperationalWasteCategory {
  const s = (stream || '').toLowerCase().trim();
  if (s === 'wet' || s === 'biodegradable') return 'wet';
  if (s === 'dry' || s === 'recyclable') return 'dry';
  if (s === 'sanitary') return 'sanitary';
  if (s === 'domestic_hazardous' || s === 'hazardous') return 'domestic_hazardous';
  if (s === 'special_care' || s === 'e_waste') return 'special_care';
  if (s === 'mixed') return 'mixed';
  return 'unclassified';
}

/**
 * Extracts strictly consented, anonymized household/AI records from server telemetry
 * without exposing visitorId, userId, email, or IP/GPS location inference.
 */
function buildConsentedHouseholdActivityFromBuffer(): ConsentedHouseholdActivityRecord[] {
  const results: ConsentedHouseholdActivityRecord[] = [];
  for (const evt of telemetryEventsStore) {
    const consented = Boolean(evt.metadata?.consentedForMunicipalAggregation === true);
    if (!consented) continue;

    if (evt.eventType !== 'scan_succeeded' && evt.eventType !== 'action_claim_submitted') continue;

    const rawContributor = evt.userId || evt.visitorId || 'anonymous';
    const hashedContributor = crypto
      .createHash('sha256')
      .update(`${CONTRIBUTOR_HASH_SALT}:${rawContributor}`)
      .digest('hex')
      .slice(0, 16);

    const rawWard = evt.metadata?.voluntaryWardNumber;
    const voluntaryWardNumber =
      typeof rawWard === 'number' && Number.isInteger(rawWard) && rawWard >= 1 && rawWard <= 45
        ? rawWard
        : null;

    const tsMs = evt.serverTimestamp || evt.clientTimestamp;
    const timestamp = tsMs ? new Date(tsMs).toISOString() : new Date().toISOString();

    results.push({
      recordId: evt.id,
      anonymousContributorKey: hashedContributor,
      timestamp,
      voluntaryWardNumber,
      wasteCategory: normalizeTelemetryStreamToOperationalWaste(
        evt.metadata?.streamId || evt.metadata?.wasteCategory
      ),
      sourceClassification: evt.eventType === 'scan_succeeded' ? 'AI_OBSERVED' : 'CITIZEN_REPORTED',
      activityType: evt.eventType === 'scan_succeeded' ? 'AI_SCAN' : 'HOUSEHOLD_SORTING_ACTION',
      consentedForMunicipalAggregation: true,
    });
  }
  return results;
}

function parseIntelligenceMode(raw?: unknown): IntelligenceDataMode {
  return raw === 'SIMULATED_SANDBOX' ? 'SIMULATED_SANDBOX' : 'LIVE_NON_SIMULATED';
}

// GET /api/municipal/intelligence: Authenticated, role & ward-jurisdiction-scoped intelligence bundle
app.get('/api/municipal/intelligence', async (req: Request, res: Response): Promise<void> => {
  try {
    const auth = await authenticateMunicipalUser(req, res);
    if (!auth) return;

    if (!hasMunicipalPermission(auth.role, 'MUNICIPAL_INTELLIGENCE_VIEW')) {
      res.status(403).json({
        error: 'Forbidden: Citizens and unauthorized roles cannot access internal Municipal Waste Intelligence analytics.',
      });
      return;
    }

    const mode = parseIntelligenceMode(req.query.mode);
    const {
      startDate,
      endDate,
      wardNumber,
      dataClassification,
      recordCategory,
      inspectionCategory,
      reviewStatus,
      issueCategory,
    } = req.query;

    const parsedWard =
      !wardNumber || wardNumber === 'ALL'
        ? 'ALL'
        : wardNumber === 'UNASSIGNED'
        ? 'UNASSIGNED'
        : parseInt(String(wardNumber), 10);

    const consentedRecords = buildConsentedHouseholdActivityFromBuffer();
    const intelligence = municipalIntelligenceService.getMunicipalIntelligence(
      auth.email,
      {
        mode,
        startDate: startDate ? String(startDate) : undefined,
        endDate: endDate ? String(endDate) : undefined,
        wardNumber: parsedWard as any,
        dataClassification: (dataClassification as any) || 'ALL',
        recordCategory: (recordCategory as any) || 'ALL',
        inspectionCategory: (inspectionCategory as any) || 'ALL',
        reviewStatus: (reviewStatus as any) || 'ALL',
        issueCategory: (issueCategory as any) || 'ALL',
      },
      consentedRecords
    );

    res.status(200).json({
      intelligence,
      userRole: auth.role,
      persistenceNotice: municipalDiskStore.getStorageDescription(),
      householdParticipationAnalytics: {
        enabled: consentedRecords.length > 0,
        consentedRecordCount: consentedRecords.length,
        disclosure:
          consentedRecords.length > 0
            ? 'Showing only explicitly consented anonymized household activity.'
            : 'Household participation analytics are disabled pending an explicit opt-in consent and voluntary ward selection workflow.',
      },
    });
  } catch (err: any) {
    res.status(mapCivicIssueErrorStatus(err)).json({
      error: err.message || 'Failed to compute municipal waste intelligence.',
    });
  }
});

// GET /api/municipal/intelligence/data-quality: Authenticated data quality & coverage audit
app.get('/api/municipal/intelligence/data-quality', async (req: Request, res: Response): Promise<void> => {
  try {
    const auth = await authenticateMunicipalUser(req, res);
    if (!auth) return;

    if (!hasMunicipalPermission(auth.role, 'MUNICIPAL_INTELLIGENCE_VIEW')) {
      res.status(403).json({ error: 'Forbidden: Insufficient privileges to inspect municipal data quality.' });
      return;
    }

    const mode = parseIntelligenceMode(req.query.mode);
    const consentedRecords = buildConsentedHouseholdActivityFromBuffer();
    const bundle = municipalIntelligenceService.getMunicipalIntelligence(auth.email, { mode }, consentedRecords);
    res.status(200).json({ dataQuality: bundle.dataQuality, dataMode: mode, userRole: auth.role });
  } catch (err: any) {
    res.status(mapCivicIssueErrorStatus(err)).json({
      error: err.message || 'Failed to compute municipal data quality report.',
    });
  }
});

// GET /api/municipal/intelligence/recommendations: Authenticated traceable decision-support recommendations
app.get('/api/municipal/intelligence/recommendations', async (req: Request, res: Response): Promise<void> => {
  try {
    const auth = await authenticateMunicipalUser(req, res);
    if (!auth) return;

    if (!hasMunicipalPermission(auth.role, 'MUNICIPAL_INTELLIGENCE_VIEW')) {
      res.status(403).json({ error: 'Forbidden: Insufficient privileges to access municipal recommendations.' });
      return;
    }

    const mode = parseIntelligenceMode(req.query.mode);
    const consentedRecords = buildConsentedHouseholdActivityFromBuffer();
    const bundle = municipalIntelligenceService.getMunicipalIntelligence(auth.email, { mode }, consentedRecords);
    res.status(200).json({ decisionSupport: bundle.decisionSupport, dataMode: mode, userRole: auth.role });
  } catch (err: any) {
    res.status(mapCivicIssueErrorStatus(err)).json({
      error: err.message || 'Failed to compute municipal recommendations.',
    });
  }
});

// GET /api/public/municipalities: Privacy-safe public directory of registered municipalities
app.get('/api/public/municipalities', rateLimitMiddleware, (_req: Request, res: Response): void => {
  try {
    const municipalities = municipalAdministration.getMunicipalities().map((m) => ({
      municipalityId: m.municipalityId,
      municipalityName: m.municipalityName,
      state: m.state,
      district: m.district,
      localBodyType: m.localBodyType,
      registeredWardCount: m.registeredWardCount,
      administrativeZonesCount: m.administrativeZonesCount,
      administrativeStatus: m.administrativeStatus,
      isDefaultPilot: m.municipalityId === DEFAULT_PILOT_MUNICIPALITY_ID,
    }));
    res.status(200).json({
      municipalities,
      defaultMunicipalityId: DEFAULT_PILOT_MUNICIPALITY_ID,
    });
  } catch {
    res.status(500).json({ error: 'Failed to load public municipality directory.' });
  }
});

// GET /api/public/municipalities/:municipalityId/wards: Privacy-safe public ward list for a municipality
app.get('/api/public/municipalities/:municipalityId/wards', rateLimitMiddleware, (req: Request, res: Response): void => {
  try {
    const municipalityId = String(req.params.municipalityId || '').trim().toLowerCase();
    const municipality = municipalAdministration.getMunicipalityById(municipalityId);
    if (!municipality) {
      res.status(404).json({ error: `Municipality '${municipalityId}' not found.` });
      return;
    }
    const wards = municipalAdministration
      .getAllWards(municipality.municipalityId)
      .filter((w) => w.wardStatus !== 'INACTIVE')
      .map((w) => ({
        wardNumber: w.wardNumber,
        officialWardName: w.officialWardName,
        zoneNumber: w.zoneNumber ?? null,
        status: w.wardStatus,
      }));
    res.status(200).json({
      municipalityId: municipality.municipalityId,
      municipalityName: municipality.municipalityName,
      wards,
      totalCount: wards.length,
    });
  } catch {
    res.status(500).json({ error: 'Failed to load ward directory for the selected municipality.' });
  }
});

// GET /api/public/transparency: Citizen-safe, strictly privacy-filtered Public Transparency Dashboard
app.get('/api/public/transparency', rateLimitMiddleware, (req: Request, res: Response): void => {
  try {
    const mode = parseIntelligenceMode(req.query.mode);
    const municipalityId =
      typeof req.query.municipalityId === 'string' && req.query.municipalityId.trim()
        ? req.query.municipalityId.trim().toLowerCase()
        : undefined;
    const consentedRecords = buildConsentedHouseholdActivityFromBuffer();
    const transparency = municipalIntelligenceService.getPublicTransparencyDashboard(
      mode,
      consentedRecords,
      municipalityId
    );
    res.status(200).json({
      transparency,
      persistenceNotice:
        'This demonstration uses local server storage. It is not connected to a production municipal data system.',
      householdParticipationAnalytics: {
        enabled: consentedRecords.length > 0,
        consentedRecordCount: consentedRecords.length,
        disclosure:
          'Household participation analytics are disabled pending an explicit opt-in consent flow; zero unconsented household records are aggregated.',
      },
    });
  } catch (err: any) {
    if (typeof err?.message === 'string' && err.message.startsWith('NotFound:')) {
      res.status(404).json({ error: err.message.replace(/^NotFound:\s*/, '') });
      return;
    }
    res.status(500).json({ error: 'Failed to load public waste transparency dashboard.' });
  }
});

// ============================================================================
// SORTWISE CIVIC WORKSPACES: MULTI-MUNICIPALITY, FLEXIBLE STAFFING,
// SANITATION WORKER OPS, VERIFICATION QUEUE, CORRECTIVE ACTIONS & REPORTING
// ============================================================================

app.get('/api/municipal/civic/municipalities', async (req: Request, res: Response): Promise<void> => {
  try {
    const auth = await authenticateMunicipalUser(req, res);
    if (!auth) return;
    if (auth.role === 'CITIZEN') {
      res.status(403).json({ error: 'Forbidden: Municipal directory requires authorised staff access.' });
      return;
    }
    const municipalities = municipalAdministration.getMunicipalities(auth.email);
    res.status(200).json({
      municipalities,
      canManageMultiple: municipalAdministration.verifyPermission(auth.email, 'MULTI_MUNICIPALITY_MANAGE'),
      userRole: auth.role,
    });
  } catch (err: any) {
    res.status(mapMunicipalErrorStatus(err, 500)).json({ error: err.message || 'Failed to list municipalities.' });
  }
});

app.post('/api/municipal/civic/municipalities', async (req: Request, res: Response): Promise<void> => {
  try {
    const auth = await authenticateMunicipalUser(req, res);
    if (!auth) return;
    if (!municipalAdministration.verifyPermission(auth.email, 'MULTI_MUNICIPALITY_MANAGE')) {
      res.status(403).json({ error: 'Forbidden: Only Super Admin / Platform Owner can onboard new municipalities.' });
      return;
    }
    const { reason, ...input } = req.body || {};
    const created = municipalAdministration.createMunicipality(input, auth.email, reason || 'Municipality onboarding');
    res.status(201).json({ success: true, municipality: created });
  } catch (err: any) {
    res.status(mapMunicipalErrorStatus(err, 400)).json({ error: err.message || 'Failed to onboard municipality.' });
  }
});

app.get('/api/municipal/civic/zones', async (req: Request, res: Response): Promise<void> => {
  try {
    const auth = await authenticateMunicipalUser(req, res);
    if (!auth) return;
    if (auth.role === 'CITIZEN') {
      res.status(403).json({ error: 'Forbidden: Internal zone records require municipal staff access.' });
      return;
    }
    const staff = municipalAdministration.getUserByEmail(auth.email);
    const requestedMuni = typeof req.query.municipalityId === 'string' ? req.query.municipalityId : undefined;
    const municipalityId = isPlatformWideRole(auth.role) && requestedMuni ? requestedMuni : staff?.municipalityId || DEFAULT_PILOT_MUNICIPALITY_ID;
    const zones = municipalAdministration.getZones(municipalityId);
    res.status(200).json({ zones, municipalityId, userRole: auth.role });
  } catch (err: any) {
    res.status(mapMunicipalErrorStatus(err, 500)).json({ error: err.message || 'Failed to load zones.' });
  }
});

app.post('/api/municipal/civic/zones', async (req: Request, res: Response): Promise<void> => {
  try {
    const auth = await authenticateMunicipalUser(req, res);
    if (!auth) return;
    const { reason, ...input } = req.body || {};
    const zone = municipalAdministration.createZone(input, auth.email, reason || 'Zone configuration');
    res.status(201).json({ success: true, zone });
  } catch (err: any) {
    res.status(mapMunicipalErrorStatus(err, 400)).json({ error: err.message || 'Failed to create zone.' });
  }
});

app.get('/api/municipal/civic/collection-areas', async (req: Request, res: Response): Promise<void> => {
  try {
    const auth = await authenticateMunicipalUser(req, res);
    if (!auth) return;
    if (auth.role === 'CITIZEN') {
      res.status(403).json({ error: 'Forbidden: Collection areas require municipal staff access.' });
      return;
    }
    const staff = municipalAdministration.getUserByEmail(auth.email);
    const requestedMuni = typeof req.query.municipalityId === 'string' ? req.query.municipalityId : undefined;
    const municipalityId = isPlatformWideRole(auth.role) && requestedMuni ? requestedMuni : staff?.municipalityId || DEFAULT_PILOT_MUNICIPALITY_ID;
    const wardNumber = typeof req.query.wardNumber === 'string' && req.query.wardNumber ? parseInt(req.query.wardNumber, 10) : undefined;
    const allAreas = municipalAdministration.getCollectionAreas(municipalityId, wardNumber);
    const scoped = allAreas.filter((ca) =>
      municipalAdministration.canUserAccessWardNumber(auth.email, ca.wardNumber, municipalityId)
    );
    res.status(200).json({ collectionAreas: scoped, municipalityId, userRole: auth.role });
  } catch (err: any) {
    res.status(mapMunicipalErrorStatus(err, 500)).json({ error: err.message || 'Failed to load collection areas.' });
  }
});

app.post('/api/municipal/civic/collection-areas', async (req: Request, res: Response): Promise<void> => {
  try {
    const auth = await authenticateMunicipalUser(req, res);
    if (!auth) return;
    const { reason, ...input } = req.body || {};
    const collectionArea = municipalAdministration.createCollectionArea(input, auth.email, reason || 'Collection area added');
    res.status(201).json({ success: true, collectionArea });
  } catch (err: any) {
    res.status(mapMunicipalErrorStatus(err, 400)).json({ error: err.message || 'Failed to create collection area.' });
  }
});

app.get('/api/municipal/civic/designations', async (req: Request, res: Response): Promise<void> => {
  try {
    const auth = await authenticateMunicipalUser(req, res);
    if (!auth) return;
    if (auth.role === 'CITIZEN') {
      res.status(403).json({ error: 'Forbidden: Municipal designations require authorised staff access.' });
      return;
    }
    const staff = municipalAdministration.getUserByEmail(auth.email);
    const requestedMuni = typeof req.query.municipalityId === 'string' ? req.query.municipalityId : undefined;
    const municipalityId = isPlatformWideRole(auth.role) && requestedMuni ? requestedMuni : staff?.municipalityId || DEFAULT_PILOT_MUNICIPALITY_ID;
    const designations = municipalAdministration.getDesignations(municipalityId);
    res.status(200).json({ designations, municipalityId, userRole: auth.role });
  } catch (err: any) {
    res.status(mapMunicipalErrorStatus(err, 500)).json({ error: err.message || 'Failed to load designations.' });
  }
});

app.post('/api/municipal/civic/designations', async (req: Request, res: Response): Promise<void> => {
  try {
    const auth = await authenticateMunicipalUser(req, res);
    if (!auth) return;
    const { reason, ...input } = req.body || {};
    const designation = municipalAdministration.createDesignation(input, auth.email, reason || 'Custom designation created');
    res.status(201).json({ success: true, designation });
  } catch (err: any) {
    res.status(mapMunicipalErrorStatus(err, 400)).json({ error: err.message || 'Failed to create designation.' });
  }
});

app.post('/api/municipal/civic/staff', async (req: Request, res: Response): Promise<void> => {
  try {
    const auth = await authenticateMunicipalUser(req, res);
    if (!auth) return;
    const { reason, ...input } = req.body || {};
    const staffMember = municipalAdministration.registerStaffUser(input, auth.email, reason || 'Personnel registered');
    res.status(201).json({ success: true, staffMember });
  } catch (err: any) {
    res.status(mapMunicipalErrorStatus(err, 400)).json({ error: err.message || 'Failed to register personnel.' });
  }
});

app.post('/api/municipal/civic/staff/reassign', async (req: Request, res: Response): Promise<void> => {
  try {
    const auth = await authenticateMunicipalUser(req, res);
    if (!auth) return;
    const { userId, role, assignedWards, assignedZones, effectiveFrom, reason, designationTitle, assignedCollectionAreaIds, replaceExistingActive } = req.body || {};
    if (!userId || !role || !Array.isArray(assignedWards) || !reason) {
      res.status(400).json({ error: 'userId, role, assignedWards[], and reason are required.' });
      return;
    }
    const assignment = municipalAdministration.assignOfficerToWards(
      userId,
      role,
      assignedWards,
      Array.isArray(assignedZones) ? assignedZones : [],
      effectiveFrom || new Date().toISOString().split('T')[0],
      auth.email,
      reason,
      {
        designationTitle,
        assignedCollectionAreaIds,
        replaceExistingActive: replaceExistingActive !== false,
      }
    );
    res.status(201).json({ success: true, assignment });
  } catch (err: any) {
    res.status(mapMunicipalErrorStatus(err, 400)).json({ error: err.message || 'Failed to reassign personnel.' });
  }
});

app.get('/api/municipal/civic/worker-assignments', async (req: Request, res: Response): Promise<void> => {
  try {
    const auth = await authenticateMunicipalUser(req, res);
    if (!auth) return;
    if (auth.role === 'CITIZEN') {
      res.status(403).json({ error: 'Forbidden: Worker assignments require authorised staff access.' });
      return;
    }
    const staff = municipalAdministration.getUserByEmail(auth.email);
    const requestedMuni = typeof req.query.municipalityId === 'string' ? req.query.municipalityId : undefined;
    const municipalityId = isPlatformWideRole(auth.role) && requestedMuni ? requestedMuni : staff?.municipalityId || DEFAULT_PILOT_MUNICIPALITY_ID;
    const workerUserId = auth.role === 'SANITATION_WORKER' ? staff?.userId : (typeof req.query.workerUserId === 'string' ? req.query.workerUserId : undefined);
    const workerAssignments = municipalAdministration.getWorkerAssignments(municipalityId, workerUserId);
    res.status(200).json({ workerAssignments, municipalityId, userRole: auth.role });
  } catch (err: any) {
    res.status(mapMunicipalErrorStatus(err, 500)).json({ error: err.message || 'Failed to load worker assignments.' });
  }
});

app.post('/api/municipal/civic/worker-assignments', async (req: Request, res: Response): Promise<void> => {
  try {
    const auth = await authenticateMunicipalUser(req, res);
    if (!auth) return;
    const { reason, ...input } = req.body || {};
    const workerAssignment = municipalAdministration.assignWorkerToCollectionAreas(
      input,
      auth.email,
      reason || 'Worker collection area assignment'
    );
    res.status(201).json({ success: true, workerAssignment });
  } catch (err: any) {
    res.status(mapMunicipalErrorStatus(err, 400)).json({ error: err.message || 'Failed to assign worker.' });
  }
});

app.get('/api/municipal/civic/wards/:wardNumber/escalation-path', async (req: Request, res: Response): Promise<void> => {
  try {
    const auth = await authenticateMunicipalUser(req, res);
    if (!auth) return;
    if (auth.role === 'CITIZEN') {
      res.status(403).json({ error: 'Forbidden: Internal escalation pathways are restricted to municipal personnel.' });
      return;
    }
    const wardNumber = parseInt(req.params.wardNumber, 10);
    if (isNaN(wardNumber)) {
      res.status(400).json({ error: 'Valid numeric wardNumber required.' });
      return;
    }
    const staff = municipalAdministration.getUserByEmail(auth.email);
    const requestedMuni = typeof req.query.municipalityId === 'string' ? req.query.municipalityId : undefined;
    const municipalityId = isPlatformWideRole(auth.role) && requestedMuni ? requestedMuni : staff?.municipalityId || DEFAULT_PILOT_MUNICIPALITY_ID;
    const escalationPathway = municipalAdministration.resolveWardEscalationPath(wardNumber, municipalityId);
    res.status(200).json({ escalationPathway, userRole: auth.role });
  } catch (err: any) {
    res.status(mapMunicipalErrorStatus(err, 400)).json({ error: err.message || 'Failed to resolve escalation pathway.' });
  }
});

app.get('/api/municipal/civic/collections', async (req: Request, res: Response): Promise<void> => {
  try {
    const auth = await authenticateMunicipalUser(req, res);
    if (!auth) return;
    const wardNumber = typeof req.query.wardNumber === 'string' && req.query.wardNumber ? parseInt(req.query.wardNumber, 10) : undefined;
    const onlyMine = req.query.onlyMine === 'true';
    const municipalityId = typeof req.query.municipalityId === 'string' ? req.query.municipalityId : undefined;
    const records = civicWorkflowService.getCollectionRecords(auth.email, { municipalityId, wardNumber, onlyMine });
    res.status(200).json({ records, count: records.length, userRole: auth.role });
  } catch (err: any) {
    res.status(mapMunicipalErrorStatus(err, 403)).json({ error: err.message || 'Failed to load collection records.' });
  }
});

app.post('/api/municipal/civic/collections', async (req: Request, res: Response): Promise<void> => {
  try {
    const auth = await authenticateMunicipalUser(req, res);
    if (!auth) return;
    const body = req.body || {};
    const record = civicWorkflowService.logCollectionActivity(
      {
        ...body,
        isSimulated: isPlatformWideRole(auth.role) ? Boolean(body.isSimulated) : false,
      },
      auth.email
    );
    res.status(201).json({ success: true, record });
  } catch (err: any) {
    res.status(mapMunicipalErrorStatus(err, 400)).json({ error: err.message || 'Failed to log collection activity.' });
  }
});

app.get('/api/municipal/civic/observations', async (req: Request, res: Response): Promise<void> => {
  try {
    const auth = await authenticateMunicipalUser(req, res);
    if (!auth) return;
    const wardNumber = typeof req.query.wardNumber === 'string' && req.query.wardNumber ? parseInt(req.query.wardNumber, 10) : undefined;
    const zoneNumber = typeof req.query.zoneNumber === 'string' && req.query.zoneNumber ? parseInt(req.query.zoneNumber, 10) : undefined;
    const verificationStatus = typeof req.query.verificationStatus === 'string' ? (req.query.verificationStatus as any) : 'ALL';
    const wasteCategory = typeof req.query.wasteCategory === 'string' ? (req.query.wasteCategory as any) : 'ALL';
    const onlyMine = req.query.onlyMine === 'true';
    const municipalityId = typeof req.query.municipalityId === 'string' ? req.query.municipalityId : undefined;

    const observations = civicWorkflowService.getWorkerObservations(auth.email, {
      municipalityId,
      wardNumber,
      zoneNumber,
      verificationStatus,
      wasteCategory,
      onlyMine,
    });
    res.status(200).json({ observations, count: observations.length, userRole: auth.role });
  } catch (err: any) {
    res.status(mapMunicipalErrorStatus(err, 403)).json({ error: err.message || 'Failed to load worker observations.' });
  }
});

app.post('/api/municipal/civic/observations', async (req: Request, res: Response): Promise<void> => {
  try {
    const auth = await authenticateMunicipalUser(req, res);
    if (!auth) return;
    const body = req.body || {};
    const observation = civicWorkflowService.submitWorkerObservation(
      {
        ...body,
        isSimulated: isPlatformWideRole(auth.role) ? Boolean(body.isSimulated) : false,
      },
      auth.email
    );
    res.status(201).json({ success: true, observation });
  } catch (err: any) {
    res.status(mapMunicipalErrorStatus(err, 400)).json({ error: err.message || 'Failed to submit worker observation.' });
  }
});

app.post('/api/municipal/civic/observations/:observationId/verify', async (req: Request, res: Response): Promise<void> => {
  try {
    const auth = await authenticateMunicipalUser(req, res);
    if (!auth) return;
    const { decision, reason, duplicateOfObservationId } = req.body || {};
    if (!decision || !reason) {
      res.status(400).json({ error: 'decision (VERIFIED | REJECTED | DUPLICATE) and reason are required.' });
      return;
    }
    const observation = civicWorkflowService.verifyWorkerObservation(
      req.params.observationId,
      decision,
      reason,
      auth.email,
      duplicateOfObservationId
    );
    res.status(200).json({ success: true, observation });
  } catch (err: any) {
    res.status(mapMunicipalErrorStatus(err, 400)).json({ error: err.message || 'Failed to verify observation.' });
  }
});

app.get('/api/municipal/civic/actions', async (req: Request, res: Response): Promise<void> => {
  try {
    const auth = await authenticateMunicipalUser(req, res);
    if (!auth) return;
    const wardNumber = typeof req.query.wardNumber === 'string' && req.query.wardNumber ? parseInt(req.query.wardNumber, 10) : undefined;
    const status = typeof req.query.status === 'string' ? (req.query.status as any) : 'ALL';
    const onlyAssignedToMe = req.query.onlyAssignedToMe === 'true';
    const municipalityId = typeof req.query.municipalityId === 'string' ? req.query.municipalityId : undefined;
    const actions = civicWorkflowService.getCorrectiveActions(auth.email, {
      municipalityId,
      wardNumber,
      status,
      onlyAssignedToMe,
    });
    res.status(200).json({ actions, count: actions.length, userRole: auth.role });
  } catch (err: any) {
    res.status(mapMunicipalErrorStatus(err, 403)).json({ error: err.message || 'Failed to load corrective actions.' });
  }
});

app.post('/api/municipal/civic/actions', async (req: Request, res: Response): Promise<void> => {
  try {
    const auth = await authenticateMunicipalUser(req, res);
    if (!auth) return;
    const body = req.body || {};
    const action = civicWorkflowService.createCorrectiveAction(
      {
        ...body,
        isSimulated: isPlatformWideRole(auth.role) ? Boolean(body.isSimulated) : false,
      },
      auth.email
    );
    res.status(201).json({ success: true, action });
  } catch (err: any) {
    res.status(mapMunicipalErrorStatus(err, 400)).json({ error: err.message || 'Failed to create corrective action.' });
  }
});

app.put('/api/municipal/civic/actions/:actionId', async (req: Request, res: Response): Promise<void> => {
  try {
    const auth = await authenticateMunicipalUser(req, res);
    if (!auth) return;
    const { status, completionRemarks, afterConditionSummary, completionEvidenceDataUrl, escalationReason } = req.body || {};
    if (!status) {
      res.status(400).json({ error: 'status is required.' });
      return;
    }
    const action = civicWorkflowService.updateCorrectiveAction(
      req.params.actionId,
      { status, completionRemarks, afterConditionSummary, completionEvidenceDataUrl, escalationReason },
      auth.email
    );
    res.status(200).json({ success: true, action });
  } catch (err: any) {
    res.status(mapMunicipalErrorStatus(err, 400)).json({ error: err.message || 'Failed to update corrective action.' });
  }
});

app.get('/api/municipal/civic/ward-dashboard', async (req: Request, res: Response): Promise<void> => {
  try {
    const auth = await authenticateMunicipalUser(req, res);
    if (!auth) return;
    const wardNumber = typeof req.query.wardNumber === 'string' && req.query.wardNumber ? parseInt(req.query.wardNumber, 10) : undefined;
    const zoneNumber = typeof req.query.zoneNumber === 'string' && req.query.zoneNumber ? parseInt(req.query.zoneNumber, 10) : undefined;
    const municipalityId = typeof req.query.municipalityId === 'string' ? req.query.municipalityId : undefined;
    const wasteCategory = typeof req.query.wasteCategory === 'string' ? (req.query.wasteCategory as any) : 'ALL';
    const startDate = typeof req.query.startDate === 'string' ? req.query.startDate : undefined;
    const endDate = typeof req.query.endDate === 'string' ? req.query.endDate : undefined;

    const dashboard = civicWorkflowService.getWardMonitoringDashboard(auth.email, {
      municipalityId,
      wardNumber,
      zoneNumber,
      wasteCategory,
      startDate,
      endDate,
    });
    res.status(200).json({ dashboard, persistenceNotice: municipalDiskStore.getStorageDescription(), userRole: auth.role });
  } catch (err: any) {
    res.status(mapMunicipalErrorStatus(err, 403)).json({ error: err.message || 'Failed to compute ward monitoring dashboard.' });
  }
});

app.get('/api/municipal/civic/municipal-dashboard', async (req: Request, res: Response): Promise<void> => {
  try {
    const auth = await authenticateMunicipalUser(req, res);
    if (!auth) return;
    const wardNumber = typeof req.query.wardNumber === 'string' && req.query.wardNumber ? parseInt(req.query.wardNumber, 10) : undefined;
    const zoneNumber = typeof req.query.zoneNumber === 'string' && req.query.zoneNumber ? parseInt(req.query.zoneNumber, 10) : undefined;
    const municipalityId = typeof req.query.municipalityId === 'string' ? req.query.municipalityId : undefined;
    const wasteCategory = typeof req.query.wasteCategory === 'string' ? (req.query.wasteCategory as any) : 'ALL';
    const startDate = typeof req.query.startDate === 'string' ? req.query.startDate : undefined;
    const endDate = typeof req.query.endDate === 'string' ? req.query.endDate : undefined;

    const dashboard = civicWorkflowService.getMunicipalOverviewDashboard(auth.email, {
      municipalityId,
      wardNumber,
      zoneNumber,
      wasteCategory,
      startDate,
      endDate,
    });
    res.status(200).json({ dashboard, persistenceNotice: municipalDiskStore.getStorageDescription(), userRole: auth.role });
  } catch (err: any) {
    res.status(mapMunicipalErrorStatus(err, 403)).json({ error: err.message || 'Failed to compute municipal overview dashboard.' });
  }
});

app.post('/api/municipal/civic/reports/generate', async (req: Request, res: Response): Promise<void> => {
  try {
    const auth = await authenticateMunicipalUser(req, res);
    if (!auth) return;
    const { municipalityId, cadence, periodStart, periodEnd } = req.body || {};
    const report = civicWorkflowService.generatePeriodicReport(auth.email, {
      municipalityId,
      cadence: cadence === 'QUARTERLY' ? 'QUARTERLY' : 'MONTHLY',
      periodStart,
      periodEnd,
    });
    res.status(200).json({ success: true, report });
  } catch (err: any) {
    res.status(mapMunicipalErrorStatus(err, 403)).json({ error: err.message || 'Failed to generate periodic report.' });
  }
});

// ============================================================================
// BUSINESS & ESTABLISHMENT WORKSPACE ENDPOINTS
// ============================================================================

app.get('/api/municipal/establishments/categories', (_req: Request, res: Response): void => {
  res.status(200).json({
    categories: ESTABLISHMENT_CATEGORIES,
    specializedStreams: SPECIALIZED_STREAM_REGISTRY,
  });
});

app.get('/api/municipal/establishments/overview', async (req: Request, res: Response): Promise<void> => {
  try {
    const auth = await authenticateMunicipalUser(req, res);
    if (!auth) return;
    const municipalityId =
      typeof req.query.municipalityId === 'string' && req.query.municipalityId
        ? req.query.municipalityId
        : DEFAULT_PILOT_MUNICIPALITY_ID;
    const overview = establishmentService.getMunicipalEstablishmentsOverview(municipalityId, auth.email);
    res.status(200).json({ overview, userRole: auth.role });
  } catch (err: any) {
    res.status(mapMunicipalErrorStatus(err, 403)).json({ error: err.message || 'Failed to fetch establishment overview.' });
  }
});

app.get('/api/municipal/establishments', async (req: Request, res: Response): Promise<void> => {
  try {
    const auth = await authenticateMunicipalUser(req, res);
    if (!auth) return;
    const municipalityId = typeof req.query.municipalityId === 'string' ? req.query.municipalityId : undefined;
    const wardNumber = typeof req.query.wardNumber === 'string' && req.query.wardNumber ? parseInt(req.query.wardNumber, 10) : undefined;
    const category = typeof req.query.category === 'string' ? (req.query.category as any) : undefined;
    const registrationStatus = typeof req.query.registrationStatus === 'string' ? (req.query.registrationStatus as any) : undefined;
    const search = typeof req.query.search === 'string' ? req.query.search : undefined;

    const establishments = establishmentService.getEstablishments(auth.email, {
      municipalityId,
      wardNumber,
      category,
      registrationStatus,
      search,
    });
    res.status(200).json({ establishments, count: establishments.length, userRole: auth.role });
  } catch (err: any) {
    res.status(mapMunicipalErrorStatus(err, 403)).json({ error: err.message || 'Failed to fetch establishments.' });
  }
});

app.get('/api/municipal/establishments/:id', async (req: Request, res: Response): Promise<void> => {
  try {
    const auth = await authenticateMunicipalUser(req, res);
    if (!auth) return;
    const establishment = establishmentService.getEstablishmentById(req.params.id, auth.email);
    res.status(200).json({ establishment, userRole: auth.role });
  } catch (err: any) {
    res.status(mapMunicipalErrorStatus(err, 404)).json({ error: err.message || 'Establishment not found.' });
  }
});

app.post('/api/municipal/establishments', async (req: Request, res: Response): Promise<void> => {
  try {
    const auth = await authenticateMunicipalUser(req, res);
    if (!auth) return;
    const establishment = establishmentService.registerEstablishment(req.body, auth.email);
    res.status(201).json({ success: true, establishment });
  } catch (err: any) {
    res.status(mapMunicipalErrorStatus(err, 400)).json({ error: err.message || 'Failed to register establishment.' });
  }
});

app.put('/api/municipal/establishments/:id', async (req: Request, res: Response): Promise<void> => {
  try {
    const auth = await authenticateMunicipalUser(req, res);
    if (!auth) return;
    const updates = req.body?.updates || req.body;
    const establishment = establishmentService.updateEstablishment(req.params.id, updates, auth.email);
    res.status(200).json({ success: true, establishment });
  } catch (err: any) {
    res.status(mapMunicipalErrorStatus(err, 400)).json({ error: err.message || 'Failed to update establishment.' });
  }
});

app.post('/api/municipal/establishments/:id/verify', async (req: Request, res: Response): Promise<void> => {
  try {
    const auth = await authenticateMunicipalUser(req, res);
    if (!auth) return;
    const remarks = req.body?.remarks || 'Verified by municipal officer.';
    const establishment = establishmentService.verifyEstablishment(req.params.id, auth.email, remarks);
    res.status(200).json({ success: true, establishment });
  } catch (err: any) {
    res.status(mapMunicipalErrorStatus(err, 403)).json({ error: err.message || 'Failed to verify establishment.' });
  }
});

app.post('/api/municipal/establishments/:id/reject', async (req: Request, res: Response): Promise<void> => {
  try {
    const auth = await authenticateMunicipalUser(req, res);
    if (!auth) return;
    const reason = req.body?.reason || 'Registration rejected.';
    const establishment = establishmentService.rejectEstablishment(req.params.id, auth.email, reason);
    res.status(200).json({ success: true, establishment });
  } catch (err: any) {
    res.status(mapMunicipalErrorStatus(err, 403)).json({ error: err.message || 'Failed to reject establishment.' });
  }
});

app.get('/api/municipal/establishments/:id/handovers', async (req: Request, res: Response): Promise<void> => {
  try {
    const auth = await authenticateMunicipalUser(req, res);
    if (!auth) return;
    const handovers = establishmentService.getHandovers(req.params.id, auth.email);
    res.status(200).json({ handovers, count: handovers.length, userRole: auth.role });
  } catch (err: any) {
    res.status(mapMunicipalErrorStatus(err, 400)).json({ error: err.message || 'Failed to get handovers.' });
  }
});

app.post('/api/municipal/establishments/:id/handovers', async (req: Request, res: Response): Promise<void> => {
  try {
    const auth = await authenticateMunicipalUser(req, res);
    if (!auth) return;
    const handover = establishmentService.logHandover(req.params.id, req.body, auth.email);
    res.status(201).json({ success: true, handover });
  } catch (err: any) {
    res.status(mapMunicipalErrorStatus(err, 400)).json({ error: err.message || 'Failed to log handover.' });
  }
});

app.post('/api/municipal/establishments/handovers/:id/confirm', async (req: Request, res: Response): Promise<void> => {
  try {
    const auth = await authenticateMunicipalUser(req, res);
    if (!auth) return;
    const { compliance, remarks, vehicleNumber } = req.body || {};
    const handover = establishmentService.confirmHandoverByWorker(req.params.id, auth.email, {
      compliance: compliance || 'FULL_COMPLIANCE',
      remarks,
      vehicleNumber,
    });
    res.status(200).json({ success: true, handover });
  } catch (err: any) {
    res.status(mapMunicipalErrorStatus(err, 403)).json({ error: err.message || 'Failed to confirm handover.' });
  }
});

app.get('/api/municipal/establishments/:id/inspections', async (req: Request, res: Response): Promise<void> => {
  try {
    const auth = await authenticateMunicipalUser(req, res);
    if (!auth) return;
    const inspections = establishmentService.getInspections(req.params.id, auth.email);
    res.status(200).json({ inspections, count: inspections.length, userRole: auth.role });
  } catch (err: any) {
    res.status(mapMunicipalErrorStatus(err, 400)).json({ error: err.message || 'Failed to get inspections.' });
  }
});

app.post('/api/municipal/establishments/:id/inspections', async (req: Request, res: Response): Promise<void> => {
  try {
    const auth = await authenticateMunicipalUser(req, res);
    if (!auth) return;
    const inspection = establishmentService.recordInspection(req.params.id, req.body, auth.email);
    res.status(201).json({ success: true, inspection });
  } catch (err: any) {
    res.status(mapMunicipalErrorStatus(err, 403)).json({ error: err.message || 'Failed to record inspection.' });
  }
});

app.post('/api/municipal/establishments/inspections/:id/close', async (req: Request, res: Response): Promise<void> => {
  try {
    const auth = await authenticateMunicipalUser(req, res);
    if (!auth) return;
    const remarks = req.body?.remarks || 'Closed by municipal official.';
    const inspection = establishmentService.closeInspection(req.params.id, auth.email, remarks);
    res.status(200).json({ success: true, inspection });
  } catch (err: any) {
    res.status(mapMunicipalErrorStatus(err, 403)).json({ error: err.message || 'Failed to close inspection.' });
  }
});

app.get('/api/municipal/establishments/:id/dashboard', async (req: Request, res: Response): Promise<void> => {
  try {
    const auth = await authenticateMunicipalUser(req, res);
    if (!auth) return;
    const dashboard = establishmentService.getEstablishmentDashboard(req.params.id, auth.email);
    res.status(200).json({ dashboard, userRole: auth.role });
  } catch (err: any) {
    res.status(mapMunicipalErrorStatus(err, 404)).json({ error: err.message || 'Failed to fetch establishment dashboard.' });
  }
});

app.post('/api/municipal/establishments/:id/bwg-apply', async (req: Request, res: Response): Promise<void> => {
  try {
    const auth = await authenticateMunicipalUser(req, res);
    if (!auth) return;
    const establishment = establishmentService.applyForBwgRegistration(req.params.id, req.body, auth.email);
    res.status(200).json({ success: true, establishment });
  } catch (err: any) {
    res.status(mapMunicipalErrorStatus(err, 400)).json({ error: err.message || 'Failed to submit BWG application.' });
  }
});

app.post('/api/municipal/establishments/:id/bwg-verify', async (req: Request, res: Response): Promise<void> => {
  try {
    const auth = await authenticateMunicipalUser(req, res);
    if (!auth) return;
    const result = establishmentService.verifyBwgRegistration(req.params.id, req.body, auth.email);
    res.status(200).json({ success: true, ...result });
  } catch (err: any) {
    res.status(mapMunicipalErrorStatus(err, 403)).json({ error: err.message || 'Failed to verify BWG registration.' });
  }
});

app.get('/api/municipal/establishments/:id/on-site-processing', async (req: Request, res: Response): Promise<void> => {
  try {
    const auth = await authenticateMunicipalUser(req, res);
    if (!auth) return;
    const records = establishmentService.getOnSiteProcessingRecords(req.params.id, auth.email);
    res.status(200).json({ records, count: records.length, userRole: auth.role });
  } catch (err: any) {
    res.status(mapMunicipalErrorStatus(err, 400)).json({ error: err.message || 'Failed to fetch on-site processing records.' });
  }
});

app.post('/api/municipal/establishments/:id/on-site-processing', async (req: Request, res: Response): Promise<void> => {
  try {
    const auth = await authenticateMunicipalUser(req, res);
    if (!auth) return;
    const record = establishmentService.logOnSiteProcessing(req.params.id, req.body, auth.email);
    res.status(201).json({ success: true, record });
  } catch (err: any) {
    res.status(mapMunicipalErrorStatus(err, 400)).json({ error: err.message || 'Failed to log on-site processing.' });
  }
});

app.get('/api/municipal/establishments/:id/epr-agreements', async (req: Request, res: Response): Promise<void> => {
  try {
    const auth = await authenticateMunicipalUser(req, res);
    if (!auth) return;
    const agreements = establishmentService.getBwgResponsibilityAgreements(req.params.id, auth.email);
    res.status(200).json({ agreements, count: agreements.length, userRole: auth.role });
  } catch (err: any) {
    res.status(mapMunicipalErrorStatus(err, 400)).json({ error: err.message || 'Failed to fetch EPR agreements.' });
  }
});

app.post('/api/municipal/establishments/:id/epr-agreements', async (req: Request, res: Response): Promise<void> => {
  try {
    const auth = await authenticateMunicipalUser(req, res);
    if (!auth) return;
    const agreement = establishmentService.registerBwgResponsibilityAgreement(req.params.id, req.body, auth.email);
    res.status(201).json({ success: true, agreement });
  } catch (err: any) {
    res.status(mapMunicipalErrorStatus(err, 400)).json({ error: err.message || 'Failed to register EPR agreement.' });
  }
});

app.get('/api/municipal/establishments/:id/certificates', async (req: Request, res: Response): Promise<void> => {
  try {
    const auth = await authenticateMunicipalUser(req, res);
    if (!auth) return;
    const certificates = establishmentService.getBwgCertificates(req.params.id, auth.email);
    res.status(200).json({ certificates, count: certificates.length, userRole: auth.role });
  } catch (err: any) {
    res.status(mapMunicipalErrorStatus(err, 400)).json({ error: err.message || 'Failed to fetch certificates.' });
  }
});

app.post('/api/municipal/establishments/:id/certificates/record', async (req: Request, res: Response): Promise<void> => {
  try {
    const auth = await authenticateMunicipalUser(req, res);
    if (!auth) return;
    const result = establishmentService.recordOfficialCertificate(req.params.id, req.body, auth.email);
    res.status(201).json({ success: true, ...result });
  } catch (err: any) {
    res.status(mapMunicipalErrorStatus(err, 400)).json({ error: err.message || 'Failed to record official certificate.' });
  }
});

app.post('/api/municipal/establishments/:id/bwg-reject', async (req: Request, res: Response): Promise<void> => {
  try {
    const auth = await authenticateMunicipalUser(req, res);
    if (!auth) return;
    const establishment = establishmentService.rejectBwgApplication(req.params.id, req.body.reason, auth.email);
    res.status(200).json({ success: true, establishment });
  } catch (err: any) {
    res.status(mapMunicipalErrorStatus(err, 400)).json({ error: err.message || 'Failed to reject BWG application.' });
  }
});

app.get('/api/municipal/certificates/verify-qr/:token', (req: Request, res: Response): void => {
  try {
    const verification = establishmentService.verifyQrToken(req.params.token);
    res.status(200).json(verification);
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to verify QR token.' });
  }
});

app.get('/api/municipal/establishments/:id/inventory', async (req: Request, res: Response): Promise<void> => {
  try {
    const auth = await authenticateMunicipalUser(req, res);
    if (!auth) return;
    const inventories = establishmentService.getStreamInventories(req.params.id, auth.email);
    res.status(200).json({ inventories, count: inventories.length, userRole: auth.role });
  } catch (err: any) {
    res.status(mapMunicipalErrorStatus(err, 400)).json({ error: err.message || 'Failed to fetch stream inventories.' });
  }
});

app.post('/api/municipal/establishments/:id/inventory', async (req: Request, res: Response): Promise<void> => {
  try {
    const auth = await authenticateMunicipalUser(req, res);
    if (!auth) return;
    const inventory = establishmentService.recordStreamInventory(req.params.id, req.body, auth.email);
    res.status(201).json({ success: true, inventory });
  } catch (err: any) {
    res.status(mapMunicipalErrorStatus(err, 400)).json({ error: err.message || 'Failed to record stream inventory.' });
  }
});

app.get('/api/municipal/establishments/:id/recycler-transfers', async (req: Request, res: Response): Promise<void> => {
  try {
    const auth = await authenticateMunicipalUser(req, res);
    if (!auth) return;
    const transfers = establishmentService.getPlasticRecyclerTransfers(req.params.id, auth.email);
    res.status(200).json({ transfers, count: transfers.length, userRole: auth.role });
  } catch (err: any) {
    res.status(mapMunicipalErrorStatus(err, 400)).json({ error: err.message || 'Failed to fetch recycler transfers.' });
  }
});

app.post('/api/municipal/establishments/:id/recycler-transfers', async (req: Request, res: Response): Promise<void> => {
  try {
    const auth = await authenticateMunicipalUser(req, res);
    if (!auth) return;
    const transfer = establishmentService.recordPlasticRecyclerTransfer(req.params.id, req.body, auth.email);
    res.status(201).json({ success: true, transfer });
  } catch (err: any) {
    res.status(mapMunicipalErrorStatus(err, 400)).json({ error: err.message || 'Failed to record recycler transfer.' });
  }
});

// JSON 404 handler for unmatched /api/* routes (must precede SPA fallback so unknown API paths never return HTML)
app.all('/api/*', (req: Request, res: Response): void => {
  res.status(404).json({
    error: `API endpoint not found: ${req.method} ${req.originalUrl}`,
    code: 'API_NOT_FOUND',
  });
});

// Vite or static production middleware
async function setupServer() {
  if (process.env.NODE_ENV === 'production') {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const host = process.env.APP_HOST || '0.0.0.0';
  app.listen(PORT, host, () => {
    console.log(`[Segregate Server] Running on http://${host}:${PORT} (PID: ${process.pid})`);
  });
}

setupServer().catch((err) => {
  console.error('[Segregate Server] Failed to start:', err);
  process.exit(1);
});

export default app;
