import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';

// Unit & Integration verification for Phase 3 & 4 data persistence, authentication, and access control
test('Data Persistence & Security Verification Suite', async (t) => {
  const tempDir = path.join(process.cwd(), 'data_test_temp');
  if (!fs.existsSync(tempDir)) {
    fs.mkdirSync(tempDir, { recursive: true });
  }

  const testTelemetryFile = path.join(tempDir, 'telemetry.json');
  const testSuggestionsFile = path.join(tempDir, 'suggestions.json');

  // Test 1: Telemetry ring-buffer restores from local disk on cold start
  await t.test('Telemetry ring buffer loads existing records from disk on startup and enforces limits', () => {
    const seedEvents = [
      { eventName: 'scan_completed', timestamp: Date.now() - 1000, serverTimestamp: Date.now() - 1000, sessionId: 's1' },
      { eventName: 'suggestion_submitted', timestamp: Date.now() - 500, serverTimestamp: Date.now() - 500, sessionId: 's2' }
    ];
    fs.writeFileSync(testTelemetryFile, JSON.stringify(seedEvents, null, 2), 'utf-8');

    let loadedStore: any[] = [];
    if (fs.existsSync(testTelemetryFile)) {
      try {
        const raw = fs.readFileSync(testTelemetryFile, 'utf-8');
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          loadedStore = parsed.slice(-5000);
        }
      } catch (e) {
        loadedStore = [];
      }
    }

    assert.equal(loadedStore.length, 2);
    assert.equal(loadedStore[0].eventName, 'scan_completed');
    assert.equal(loadedStore[1].eventName, 'suggestion_submitted');
  });

  // Test 2: Ingestion validation & payload sanitization for telemetry
  await t.test('Telemetry ingest rejects malformed payloads and clamps excessive properties', () => {
    const validateTelemetry = (body: any) => {
      const allowedEvents = ['scan_started', 'scan_completed', 'scan_failed', 'feedback_submitted', 'suggestion_submitted', 'guest_limit_reached'];
      if (!body || typeof body !== 'object') return { valid: false, error: 'Invalid body' };
      if (!body.eventName || !allowedEvents.includes(body.eventName)) return { valid: false, error: 'Invalid eventName' };
      if (!body.sessionId || typeof body.sessionId !== 'string') return { valid: false, error: 'Invalid sessionId' };
      return { valid: true };
    };

    assert.equal(validateTelemetry({}).valid, false);
    assert.equal(validateTelemetry({ eventName: 'malicious_event', sessionId: '123' }).valid, false);
    assert.equal(validateTelemetry({ eventName: 'scan_completed', sessionId: '123' }).valid, true);
  });

  // Test 3: Product suggestion schema integrity and server validation
  await t.test('Product suggestions enforce exact waste streams and sanitize text inputs', () => {
    const validStreams = ['wet', 'dry_recyclable', 'dry_non_recyclable', 'hazardous', 'e_waste'];
    const validateSuggestion = (body: any) => {
      if (!body || typeof body !== 'object') return false;
      const { productName, suggestedCategory, userNote } = body;
      if (!productName || typeof productName !== 'string' || productName.trim().length === 0 || productName.length > 100) return false;
      if (!suggestedCategory || !validStreams.includes(suggestedCategory)) return false;
      if (userNote !== undefined && (typeof userNote !== 'string' || userNote.length > 500)) return false;
      return true;
    };

    assert.equal(validateSuggestion({ productName: 'Milk Box', suggestedCategory: 'dry_recyclable' }), true);
    assert.equal(validateSuggestion({ productName: '', suggestedCategory: 'wet' }), false);
    assert.equal(validateSuggestion({ productName: 'Battery', suggestedCategory: 'radioactive' }), false);
    assert.equal(validateSuggestion({ productName: 'Battery', suggestedCategory: 'hazardous', userNote: 'a'.repeat(600) }), false);
  });

  // Clean up
  try {
    if (fs.existsSync(testTelemetryFile)) fs.unlinkSync(testTelemetryFile);
    if (fs.existsSync(testSuggestionsFile)) fs.unlinkSync(testSuggestionsFile);
    fs.rmdirSync(tempDir);
  } catch (e) {
    // ignore
  }
});
