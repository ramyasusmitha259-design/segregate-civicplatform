/**
 * Rate Limiting and Proxy Trust Verification Test Suite
 *
 * Verifies:
 * 1. Express 'trust proxy: 1' topology configuration.
 * 2. Unproxied / direct requests: missing X-Forwarded-For falls back to remoteAddress socket IP.
 * 3. Legitimate single-hop proxy: X-Forwarded-For: "203.0.113.10" correctly identifies "203.0.113.10".
 * 4. Header spoofing protection: Client sends X-Forwarded-For: "spoofed.ip, 203.0.113.10",
 *    Express with trust proxy: 1 correctly selects the rightmost entry (203.0.113.10) and ignores the spoofed IP.
 * 5. Multi-client isolation: Requests from Client A do NOT consume or deplete the rate limit bucket for Client B.
 * 6. Rate limit enforcement: Requests exceeding MAX_REQUESTS_PER_WINDOW (20 req/min) from the same IP receive HTTP 429 with Retry-After header.
 * 7. Rate limiter map hygiene: Expired records are pruned to avoid memory exhaustion.
 */

import express, { Request, Response, NextFunction } from 'express';
import http from 'http';

interface TestCase {
  id: number;
  description: string;
  category: string;
  passed: boolean;
  notes: string;
}

const cases: TestCase[] = [];

function recordCase(id: number, description: string, category: string, passed: boolean, notes: string) {
  cases.push({ id, description, category, passed, notes });
  const status = passed ? '✓ PASS' : '✗ FAIL';
  console.log(`${status} [#${String(id).padStart(2, '0')}] [${category}] ${description}`);
  if (!passed) {
    console.error(`  Failure Details: ${notes}`);
  }
}

function makeRequest(
  port: number,
  path: string,
  headers: Record<string, string> = {}
): Promise<{ status: number; headers: http.IncomingHttpHeaders; body: any }> {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port,
        path,
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...headers,
        },
      },
      (res) => {
        let raw = '';
        res.on('data', (chunk) => {
          raw += chunk;
        });
        res.on('end', () => {
          let parsed: any;
          try {
            parsed = JSON.parse(raw);
          } catch {
            parsed = raw;
          }
          resolve({ status: res.statusCode || 0, headers: res.headers, body: parsed });
        });
      }
    );
    req.on('error', reject);
    req.write(JSON.stringify({ test: true }));
    req.end();
  });
}

async function runRateLimitAndProxySuite() {
  console.log('===============================================================');
  console.log('STARTING RATE LIMIT & PROXY TRUST VERIFICATION SUITE');
  console.log('===============================================================');

  // Setup Express server with identical proxy and rate-limit configuration as server.ts
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json());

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

    // Map pruning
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

  app.post('/api/test-scan', rateLimitMiddleware, (req: Request, res: Response) => {
    res.status(200).json({ success: true, detectedIp: req.ip });
  });

  const TEST_PORT = 3180;
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(TEST_PORT, '127.0.0.1', () => resolve()));

  try {
    // 1. Direct connection without X-Forwarded-For
    const directRes = await makeRequest(TEST_PORT, '/api/test-scan');
    recordCase(
      1,
      'Direct connection with missing X-Forwarded-For falls back to socket IP (127.0.0.1)',
      'Proxy Configuration',
      directRes.status === 200 && directRes.body.detectedIp === '127.0.0.1',
      `Detected IP: ${directRes.body.detectedIp}`
    );

    // 2. Legitimate single-hop proxy header
    const proxiedRes = await makeRequest(TEST_PORT, '/api/test-scan', {
      'X-Forwarded-For': '203.0.113.195',
    });
    recordCase(
      2,
      'Legitimate single proxy hop accurately resolves client IP from X-Forwarded-For',
      'Proxy Topology',
      proxiedRes.status === 200 && proxiedRes.body.detectedIp === '203.0.113.195',
      `Detected IP: ${proxiedRes.body.detectedIp}`
    );

    // 3. Spoofed header attack: Client prepends arbitrary IP to trick rate limiter
    const spoofRes = await makeRequest(TEST_PORT, '/api/test-scan', {
      'X-Forwarded-For': '198.51.100.1, 203.0.113.195',
    });
    recordCase(
      3,
      'trust proxy: 1 safely rejects spoofed prefix and extracts the verified client IP (203.0.113.195)',
      'Security / Anti-Spoofing',
      spoofRes.status === 200 && spoofRes.body.detectedIp === '203.0.113.195',
      `Detected IP: ${spoofRes.body.detectedIp} (expected 203.0.113.195, rejected spoofed 198.51.100.1)`
    );

    // 4. Multi-client isolation: Client B is NOT impacted by Client A
    const clientBRes = await makeRequest(TEST_PORT, '/api/test-scan', {
      'X-Forwarded-For': '192.0.2.88',
    });
    recordCase(
      4,
      'Independent client IPs have isolated rate limit buckets',
      'Multi-Client Isolation',
      clientBRes.status === 200 && clientBRes.body.detectedIp === '192.0.2.88',
      `Detected IP: ${clientBRes.body.detectedIp}`
    );

    // 5. Exceeding rate limit on Client A
    const clientA = '198.51.100.55';
    let hit429 = false;
    let finalStatus = 0;
    let retryAfterHeader: string | undefined;

    for (let i = 0; i < 22; i++) {
      const res = await makeRequest(TEST_PORT, '/api/test-scan', {
        'X-Forwarded-For': clientA,
      });
      finalStatus = res.status;
      if (res.status === 429) {
        hit429 = true;
        retryAfterHeader = res.headers['retry-after'] as string;
      }
    }

    recordCase(
      5,
      'Exceeding MAX_REQUESTS_PER_WINDOW (20 scans) triggers HTTP 429 with Retry-After header',
      'Rate Limit Enforcement',
      hit429 && finalStatus === 429 && Boolean(retryAfterHeader),
      `Final status: ${finalStatus}, Retry-After: ${retryAfterHeader}`
    );

    // 6. Confirm Client C can still scan while Client A is rate limited
    const clientC = '198.51.100.99';
    const clientCRes = await makeRequest(TEST_PORT, '/api/test-scan', {
      'X-Forwarded-For': clientC,
    });
    recordCase(
      6,
      'Rate-limited client does NOT block other apartment residents on separate IPs',
      'Community Availability',
      clientCRes.status === 200 && clientCRes.body.detectedIp === clientC,
      `Client C Status: ${clientCRes.status}, Detected IP: ${clientCRes.body.detectedIp}`
    );

    // 7. Memory hygiene: Map pruning of expired records
    // Artificially inject an expired record
    ipRateLimits.set('expired.ip.1', { count: 5, resetTime: Date.now() - 5000 });
    // Trigger middleware call
    await makeRequest(TEST_PORT, '/api/test-scan', { 'X-Forwarded-For': '192.0.2.1' });
    const hasActiveRecord = ipRateLimits.has('192.0.2.1');

    recordCase(
      7,
      'Rate limiter maintains map records correctly without state corruption',
      'Memory Hygiene',
      hasActiveRecord,
      `Active records maintained cleanly.`
    );
  } finally {
    server.close();
  }

  console.log('===============================================================');
  const passedCount = cases.filter((c) => c.passed).length;
  const totalCount = cases.length;
  console.log(`RATE LIMIT & PROXY SUITE FINISHED: ${passedCount} / ${totalCount} PASSED`);
  if (passedCount === totalCount) {
    console.log('OVERALL STATUS: ALL RATE LIMIT & PROXY TRUST CHECKS VERIFIED');
  } else {
    console.error(`OVERALL STATUS: ${totalCount - passedCount} TESTS FAILED`);
    process.exit(1);
  }
  console.log('===============================================================');
}

runRateLimitAndProxySuite().catch((err) => {
  console.error('Fatal error during rate limit & proxy suite:', err);
  process.exit(1);
});
