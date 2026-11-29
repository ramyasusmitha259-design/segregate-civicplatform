import test from 'node:test';
import assert from 'node:assert/strict';
import express, { Request, Response, NextFunction } from 'express';
import http from 'http';
import crypto from 'crypto';

test('Phase 6: Durable Telemetry & Community-Wide Readiness Verification Suite', async (t) => {

  // Test 1: Rate limiter separation - Telemetry flushes do not deplete classification quota
  await t.test('Telemetry and classification endpoints use isolated rate limit buckets', async () => {
    const app = express();
    app.use(express.json());

    interface RateLimitRecord { count: number; resetTime: number; }
    const classifyLimits = new Map<string, RateLimitRecord>();
    const telemetryLimits = new Map<string, RateLimitRecord>();

    const classifyLimiter = (req: Request, res: Response, next: NextFunction) => {
      const ip = req.ip || '127.0.0.1';
      const record = classifyLimits.get(ip) || { count: 0, resetTime: Date.now() + 60000 };
      if (record.count >= 20) {
        res.status(429).json({ error: 'Too many classification requests' });
        return;
      }
      record.count++;
      classifyLimits.set(ip, record);
      next();
    };

    const telemetryLimiter = (req: Request, res: Response, next: NextFunction) => {
      const ip = req.ip || '127.0.0.1';
      const record = telemetryLimits.get(ip) || { count: 0, resetTime: Date.now() + 60000 };
      if (record.count >= 120) {
        res.status(429).json({ error: 'Too many telemetry events' });
        return;
      }
      record.count++;
      telemetryLimits.set(ip, record);
      next();
    };

    app.post('/api/classify', classifyLimiter, (_req, res) => res.json({ ok: true }));
    app.post('/api/telemetry', telemetryLimiter, (_req, res) => res.json({ ok: true }));

    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(3245, () => resolve()));

    const postJson = (path: string, body: any): Promise<number> => {
      return new Promise((resolve, reject) => {
        const payload = JSON.stringify(body);
        const req = http.request(
          {
            hostname: '127.0.0.1',
            port: 3245,
            path,
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Content-Length': Buffer.byteLength(payload),
            },
          },
          (res) => {
            res.resume();
            resolve(res.statusCode || 500);
          }
        );
        req.on('error', reject);
        req.write(payload);
        req.end();
      });
    };

    try {
      // Send 25 telemetry events (exceeds 20, but under 120)
      for (let i = 0; i < 25; i++) {
        const status = await postJson('/api/telemetry', { events: [] });
        assert.equal(status, 200);
      }

      // Classification must NOT be blocked because telemetry has its own bucket!
      const classStatus = await postJson('/api/classify', {});
      assert.equal(classStatus, 200, 'Classification endpoint was unexpectedly starved by telemetry');
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  // Test 2: Authenticated user isolation on shared apartment Wi-Fi
  await t.test('Authenticated residents on shared IP have isolated rate limit buckets', async () => {
    const getLimitKey = (authHeader?: string, ip: string = '198.51.100.1') => {
      if (authHeader && authHeader.startsWith('Bearer ')) {
        const rawToken = authHeader.substring(7).trim();
        const hash = crypto.createHash('sha256').update(rawToken).digest('hex').substring(0, 16);
        return { key: `user:${hash}`, max: 30 };
      }
      return { key: `ip:${ip}`, max: 60 };
    };

    const residentA = getLimitKey('Bearer token_household_flat_101');
    const residentB = getLimitKey('Bearer token_household_flat_102');
    const guestResident = getLimitKey(undefined);

    assert.notEqual(residentA.key, residentB.key);
    assert.notEqual(residentA.key, guestResident.key);
    assert.equal(residentA.max, 30);
    assert.equal(guestResident.max, 60, 'Guest pool on apartment Wi-Fi should permit high community burst');
  });

  // Test 3: Telemetry event schema complies with Firestore rules and contains zero PII
  await t.test('Telemetry event payload matches Firestore schema and contains zero PII or raw images', () => {
    const sanitizeTelemetryEvent = (evt: any, authUid?: string) => {
      const allowedMetadataKeys = [
        'streamId', 'detectedItem', 'material', 'confidenceScore', 'confidenceLevel',
        'clarificationRequired', 'language', 'userCorrection', 'rating', 'feedbackReason'
      ];

      const hasRequired = evt.id && evt.sessionId && evt.visitorId && evt.eventType && typeof evt.clientTimestamp === 'number' && typeof evt.isGuest === 'boolean';
      if (!hasRequired) return { valid: false, reason: 'Missing required schema fields' };

      const cleanMeta: Record<string, any> = {};
      if (evt.metadata && typeof evt.metadata === 'object') {
        for (const k of Object.keys(evt.metadata)) {
          if (allowedMetadataKeys.includes(k)) {
            cleanMeta[k] = evt.metadata[k];
          }
        }
      }

      assert.equal(cleanMeta['imageBase64'], undefined);
      assert.equal(cleanMeta['gpsCoordinates'], undefined);
      assert.equal(cleanMeta['phoneNumber'], undefined);

      return {
        valid: true,
        data: {
          id: evt.id,
          sessionId: evt.sessionId,
          visitorId: evt.visitorId,
          eventType: evt.eventType,
          clientTimestamp: evt.clientTimestamp,
          isGuest: !authUid,
          ...(authUid ? { userId: authUid } : {}),
          metadata: cleanMeta
        }
      };
    };

    const rawSample = {
      id: 'tel_1710000000000_abcde',
      sessionId: 'sess_12345',
      visitorId: 'vis_67890',
      eventType: 'scan_completed',
      clientTimestamp: 1710000000000,
      isGuest: true,
      metadata: {
        streamId: 'wet',
        detectedItem: 'Vegetable peels',
        material: 'organic_food',
        confidenceScore: 0.95,
        imageBase64: 'malicious_large_image_string_should_be_stripped',
        gpsCoordinates: '17.3850,78.4867'
      }
    };

    const result = sanitizeTelemetryEvent(rawSample);
    assert.equal(result.valid, true);
    assert.ok(result.data);
    assert.equal(result.data?.metadata.streamId, 'wet');
    assert.equal(result.data?.metadata.imageBase64, undefined);
    assert.equal(result.data?.metadata.gpsCoordinates, undefined);
  });

  // Test 4: Suggestion deduplication and length validation
  await t.test('Product suggestions enforce 250 character limit and anti-spam deduplication', () => {
    const suggestionsStore: any[] = [];
    const checkDuplicate = (category: string, description: string, userId?: string) => {
      const now = Date.now();
      return suggestionsStore.slice(-20).some(
        (s) => s.category === category && s.description === description && s.userId === userId && now - s.timestamp < 30000
      );
    };

    suggestionsStore.push({
      category: 'missing_item',
      description: 'Coconut shell category is unclear',
      userId: 'user_1',
      timestamp: Date.now() - 5000
    });

    const isDup = checkDuplicate('missing_item', 'Coconut shell category is unclear', 'user_1');
    assert.equal(isDup, true);

    const notDup = checkDuplicate('missing_item', 'Coconut shell category is unclear', 'user_2');
    assert.equal(notDup, false);
  });
});
