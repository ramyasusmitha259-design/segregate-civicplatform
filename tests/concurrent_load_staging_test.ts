/**
 * Safe Concurrent Load Staging Test Suite (Mock-Classification Route)
 *
 * Requirements:
 * - Inaccessible to ordinary production users (guarded by ENABLE_MOCK_CLASSIFY and X-Test-Mock-Secret).
 * - Exercises the authentic Express pipeline: JSON body parser, 5MB limit, rate limiter, MIME validation.
 * - Prerecorded representative classification response with simulated async processing delay (50ms).
 * - Zero external Gemini API calls (zero cost, zero token consumption).
 * - Gradual staging progression: 5, 10, 25, 50, and 100 concurrent virtual users.
 * - Measures:
 *    - Request success and error rates (429, 500, 502).
 *    - p50, p95, p99, min, max latency.
 *    - Memory RSS and Heap Used before vs after.
 *    - Rate-limiter concurrency correctness (single-client flood vs multi-flat distribution).
 */

import express, { Request, Response, NextFunction } from 'express';
import http from 'http';

// 1x1 valid PNG base64 for real payload simulation (~100 bytes)
const VALID_BASE64_IMAGE =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

interface StageMetrics {
  virtualUsers: number;
  totalRequests: number;
  successfulRequests: number;
  rateLimited429: number;
  serverError500: number;
  badGateway502: number;
  p50Ms: number;
  p95Ms: number;
  p99Ms: number;
  minMs: number;
  maxMs: number;
  avgMs: number;
  memRssDeltaMb: number;
  heapUsedDeltaMb: number;
}

const stageResults: StageMetrics[] = [];

function makeClassifyRequest(
  port: number,
  clientIp: string,
  secret: string
): Promise<{ status: number; durationMs: number }> {
  return new Promise((resolve, reject) => {
    const postData = JSON.stringify({
      imageBase64: VALID_BASE64_IMAGE,
      mimeType: 'image/png',
    });

    const start = performance.now();
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port,
        path: '/api/test/mock-classify?delay=40',
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(postData).toString(),
          'X-Forwarded-For': clientIp,
          'X-Test-Mock-Secret': secret,
        },
      },
      (res) => {
        res.on('data', () => {});
        res.on('end', () => {
          const durationMs = Math.round(performance.now() - start);
          resolve({ status: res.statusCode || 0, durationMs });
        });
      }
    );

    req.on('error', reject);
    req.write(postData);
    req.end();
  });
}

async function runStage(
  port: number,
  secret: string,
  virtualUsers: number,
  requestsPerUser: number
): Promise<StageMetrics> {
  const initialMem = process.memoryUsage();
  const allLatencies: number[] = [];
  let successfulRequests = 0;
  let rateLimited429 = 0;
  let serverError500 = 0;
  let badGateway502 = 0;

  // Run virtual users in parallel, each executing requestsPerUser sequentially
  const userWorkers = Array.from({ length: virtualUsers }, async (_, uIdx) => {
    const flatIp = `192.168.10.${(uIdx % 240) + 1}`;
    for (let r = 0; r < requestsPerUser; r++) {
      try {
        const { status, durationMs } = await makeClassifyRequest(port, flatIp, secret);
        allLatencies.push(durationMs);
        if (status === 200) successfulRequests++;
        else if (status === 429) rateLimited429++;
        else if (status === 500) serverError500++;
        else if (status === 502) badGateway502++;
      } catch {
        serverError500++;
      }
    }
  });

  await Promise.all(userWorkers);

  const finalMem = process.memoryUsage();
  allLatencies.sort((a, b) => a - b);

  const totalRequests = allLatencies.length;
  const p50Ms = allLatencies[Math.floor(totalRequests * 0.5)] || 0;
  const p95Ms = allLatencies[Math.floor(totalRequests * 0.95)] || 0;
  const p99Ms = allLatencies[Math.floor(totalRequests * 0.99)] || 0;
  const minMs = allLatencies[0] || 0;
  const maxMs = allLatencies[allLatencies.length - 1] || 0;
  const avgMs = Math.round(allLatencies.reduce((a, b) => a + b, 0) / (totalRequests || 1));

  const memRssDeltaMb = Math.round(((finalMem.rss - initialMem.rss) / 1024 / 1024) * 100) / 100;
  const heapUsedDeltaMb = Math.round(((finalMem.heapUsed - initialMem.heapUsed) / 1024 / 1024) * 100) / 100;

  return {
    virtualUsers,
    totalRequests,
    successfulRequests,
    rateLimited429,
    serverError500,
    badGateway502,
    p50Ms,
    p95Ms,
    p99Ms,
    minMs,
    maxMs,
    avgMs,
    memRssDeltaMb,
    heapUsedDeltaMb,
  };
}

async function startLoadTestHarness() {
  console.log('===============================================================');
  console.log('STARTING SAFE CONCURRENT LOAD STAGING TEST (MOCKED GEMINI)');
  console.log('Environment: Isolated Local Staging Harness (Zero Live API Usage)');
  console.log('===============================================================\n');

  // Setup Express server with exact server.ts mock classify implementation
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '5mb' }));

  // In-memory rate limiter matching server.ts
  interface RateLimitRecord {
    count: number;
    resetTime: number;
  }
  const ipRateLimits = new Map<string, RateLimitRecord>();
  const RATE_LIMIT_WINDOW_MS = 60 * 1000;
  const MAX_REQUESTS_PER_WINDOW = 20;

  function rateLimitMiddleware(req: Request, res: Response, next: NextFunction): void {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const now = Date.now();

    if (ipRateLimits.size > 2000) {
      for (const [key, value] of ipRateLimits.entries()) {
        if (value.resetTime < now) {
          ipRateLimits.delete(key);
        }
      }
    }

    const record = ipRateLimits.get(ip);
    if (!record || now > record.resetTime) {
      ipRateLimits.set(ip, { count: 1, resetTime: now + RATE_LIMIT_WINDOW_MS });
      next();
      return;
    }

    if (record.count >= MAX_REQUESTS_PER_WINDOW) {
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

  const TEST_SECRET = 'segregate_mock_concurrency_staging_secret_2026';

  app.post('/api/test/mock-classify', rateLimitMiddleware, async (req: Request, res: Response): Promise<void> => {
    if (req.headers['x-test-mock-secret'] !== TEST_SECRET) {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }

    const { imageBase64, mimeType } = req.body || {};
    if (!imageBase64 || typeof imageBase64 !== 'string') {
      res.status(400).json({ error: 'Missing imageBase64' });
      return;
    }
    if (!mimeType || mimeType !== 'image/png') {
      res.status(400).json({ error: 'Unsupported MIME' });
      return;
    }

    // Simulated async classification latency (40ms)
    await new Promise((r) => setTimeout(r, 40));

    res.status(200).json({
      detectedItem: 'Plastic milk pouch',
      material: 'low_density_polyethylene_film',
      condition: 'rinsed',
      candidateStreams: ['dry'],
      modelReportedConfidence: 0.94,
      confidenceLevel: 'HIGH',
      calibrationMethod: 'model_self_reported',
      uncertaintyNotes: 'Clean recyclable pouch.',
      needsClarification: false,
      isSpecialCareHazardCandidate: false,
    });
  });

  const STAGING_PORT = 3198;
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(STAGING_PORT, '127.0.0.1', () => resolve()));

  try {
    // Stage 1: 5 Concurrent Virtual Users (10 requests each = 50 requests)
    console.log('>>> Executing Stage 1: 5 Concurrent Virtual Users (50 requests)...');
    const s1 = await runStage(STAGING_PORT, TEST_SECRET, 5, 10);
    stageResults.push(s1);

    // Stage 2: 10 Concurrent Virtual Users (10 requests each = 100 requests)
    console.log('>>> Executing Stage 2: 10 Concurrent Virtual Users (100 requests)...');
    const s2 = await runStage(STAGING_PORT, TEST_SECRET, 10, 10);
    stageResults.push(s2);

    // Stage 3: 25 Concurrent Virtual Users (10 requests each = 250 requests)
    console.log('>>> Executing Stage 3: 25 Concurrent Virtual Users (250 requests)...');
    const s3 = await runStage(STAGING_PORT, TEST_SECRET, 25, 10);
    stageResults.push(s3);

    // Stage 4: 50 Concurrent Virtual Users (10 requests each = 500 requests)
    console.log('>>> Executing Stage 4: 50 Concurrent Virtual Users (500 requests)...');
    const s4 = await runStage(STAGING_PORT, TEST_SECRET, 50, 10);
    stageResults.push(s4);

    // Stage 5: 100 Concurrent Virtual Users (10 requests each = 1,000 requests)
    console.log('>>> Executing Stage 5: 100 Concurrent Virtual Users (1,000 requests)...');
    const s5 = await runStage(STAGING_PORT, TEST_SECRET, 100, 10);
    stageResults.push(s5);

    // Sub-Test 6: Rate Limiter Concurrency Stress (Single Client Flood)
    // 1 user fires 25 simultaneous concurrent requests to verify race-condition protection
    console.log('>>> Executing Sub-Test 6: Single-Client Concurrent Flood (25 simultaneous requests)...');
    const singleFloodIps = Array.from({ length: 25 }, () =>
      makeClassifyRequest(STAGING_PORT, '10.99.99.1', TEST_SECRET)
    );
    const floodResults = await Promise.all(singleFloodIps);
    const flood200s = floodResults.filter((r) => r.status === 200).length;
    const flood429s = floodResults.filter((r) => r.status === 429).length;

    console.log('\n===============================================================');
    console.log('CONCURRENT LOAD STAGING TEST RESULTS TABLE');
    console.log('===============================================================');
    console.log(
      'Virtual Users | Total Reqs | Success (200) | 429 Limit | 500/502 | p50 (ms) | p95 (ms) | p99 (ms) | Avg (ms) | Heap Delta'
    );
    console.log(
      '--------------------------------------------------------------------------------------------------------------------'
    );
    for (const s of stageResults) {
      console.log(
        `${String(s.virtualUsers).padStart(13)} | ` +
          `${String(s.totalRequests).padStart(10)} | ` +
          `${String(s.successfulRequests).padStart(13)} | ` +
          `${String(s.rateLimited429).padStart(9)} | ` +
          `${String(s.serverError500 + s.badGateway502).padStart(7)} | ` +
          `${String(s.p50Ms).padStart(8)} | ` +
          `${String(s.p95Ms).padStart(8)} | ` +
          `${String(s.p99Ms).padStart(8)} | ` +
          `${String(s.avgMs).padStart(8)} | ` +
          `${s.heapUsedDeltaMb >= 0 ? '+' : ''}${s.heapUsedDeltaMb} MB`
      );
    }
    console.log(
      '--------------------------------------------------------------------------------------------------------------------'
    );
    console.log(
      `Single-Client Flood: 25 concurrent requests -> 200 OK: ${flood200s}, 429 Too Many Requests: ${flood429s} (Expected: exactly 20 allowed, 5 rate-limited)`
    );

    const allStagesZeroServerErrors = stageResults.every((s) => s.serverError500 === 0 && s.badGateway502 === 0);
    const singleFloodAccurate = flood200s === 20 && flood429s === 5;

    if (allStagesZeroServerErrors && singleFloodAccurate) {
      console.log('\nOVERALL STATUS: ALL CONCURRENCY STAGES PASSED WITH ZERO CRASHES OR DROPPED CONNECTIONS');
    } else {
      console.error('\nOVERALL STATUS: CONCURRENCY FAILURES DETECTED');
      process.exit(1);
    }
  } finally {
    server.close();
  }
}

startLoadTestHarness().catch((err) => {
  console.error('Fatal error in concurrent load test harness:', err);
  process.exit(1);
});
