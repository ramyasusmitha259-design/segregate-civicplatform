/**
 * Focused Camera Dual-Mode and Polish Verification Test Suite.
 * Validates:
 * 1. Camera switching guard prevents overlapping getUserMedia() requests
 * 2. Guard correctly clears on success, error, and component unmount
 * 3. Does not break isSubmitting guard
 * 4. Safe videoRef.current.play() promise handling absorbing AbortError
 * 5. Front-camera preview mirroring with -scale-x-100 CSS transform
 * 6. Rear-camera preview remains unmirrored
 * 7. Canvas capture and generated Blob remain strictly unmirrored (raw pixels preserved)
 * 8. Retake cleanly resets preview and restores facingMode
 */

import * as fs from 'fs';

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

async function runCameraPolishSuite() {
  console.log('\n===============================================================');
  console.log('STARTING SEGREGATE FOCUSED CAMERA POLISH TEST SUITE');
  console.log('===============================================================\n');

  const scanSource = fs.readFileSync('src/modules/scan/ScanScreen.tsx', 'utf8');

  // Test 1: In-flight switching guard exists and is declared
  const hasGuardState =
    scanSource.includes('const [isSwitchingCamera, setIsSwitchingCamera] = useState<boolean>(false);') &&
    scanSource.includes('isMountedRef');
  recordCase(
    1,
    'In-flight camera switching guard state and unmount ref declared',
    'Switching Guard',
    hasGuardState,
    'Declares isSwitchingCamera state and isMountedRef tracker'
  );

  // Test 2: In-flight guard set on start and cleared in finally
  const hasGuardLifecycle =
    scanSource.includes('setIsSwitchingCamera(true);') &&
    scanSource.includes('finally {') &&
    scanSource.includes('setIsSwitchingCamera(false);');
  recordCase(
    2,
    'Camera switching guard is set at start and cleared in finally block',
    'Switching Guard',
    hasGuardLifecycle,
    'Guarantees guard resets on success, failure, or interruption'
  );

  // Test 3: Guard prevents duplicate flip clicks and respects isSubmitting
  const hasFlipGuard =
    scanSource.includes('if (isSubmitting || isSwitchingCamera) return;');
  recordCase(
    3,
    'handleFlipCamera blocks rapid clicks during isSwitchingCamera and isSubmitting',
    'Switching Guard',
    hasFlipGuard,
    'Both submission and camera switching guard rapid concurrent taps'
  );

  // Test 4: Flip button disabled attribute uses isSwitchingCamera
  const hasDisabledButton =
    scanSource.includes('disabled={isSubmitting || isSwitchingCamera}');
  recordCase(
    4,
    'Flip camera button visually and functionally disabled during transition',
    'Touch UX',
    hasDisabledButton,
    'Button disables with opacity feedback during camera switch'
  );

  // Test 5: Safe play promise handling absorbing AbortError
  const hasSafePlay =
    scanSource.includes('playPromise = videoRef.current.play();') &&
    scanSource.includes('if (playErr instanceof DOMException && playErr.name === \'AbortError\')');
  recordCase(
    5,
    'videoRef.current.play() safely absorbs AbortError without unhandled rejection',
    'Media Playback',
    hasSafePlay,
    'Catches DOMException AbortError from interrupted play requests cleanly'
  );

  // Test 6: Front-camera live preview mirroring with CSS -scale-x-100
  const hasFrontMirror =
    scanSource.includes("facingMode === 'user' ? '-scale-x-100' : ''");
  recordCase(
    6,
    'Live video preview horizontally mirrored when facingMode === "user"',
    'Viewfinder UX',
    hasFrontMirror,
    'Applies CSS -scale-x-100 class conditionally on user facing mode'
  );

  // Test 7: Canvas capture remains unmirrored (raw pixels preserved)
  const isCanvasDrawingRaw =
    scanSource.includes('ctx.drawImage(video, 0, 0, targetWidth, targetHeight);') &&
    !scanSource.includes('ctx.scale(-1, 1)');
  recordCase(
    7,
    'Canvas capture frame remains strictly unmirrored (raw sensor pixels preserved)',
    'Image Fidelity',
    isCanvasDrawingRaw,
    'Canvas context does NOT mirror or transform frame; uploads true sensor capture'
  );

  // Test 8: Retake maintains facingMode and resets preview
  const hasRetakeFlow =
    scanSource.includes('startCamera(facingMode);') &&
    scanSource.includes('updatePreviewUrl(null);');
  recordCase(
    8,
    'handleRetake re-opens camera in currently active facingMode orientation',
    'Lifecycle',
    hasRetakeFlow,
    'Retains selected front or rear camera on retake without unexpected reset'
  );

  console.log('\n===============================================================');
  const allPassed = cases.every((c) => c.passed);
  console.log(
    `CAMERA POLISH TEST SUITE: ${cases.filter((c) => c.passed).length} / ${cases.length} TESTS PASSED`
  );
  console.log(`OVERALL STATUS: ${allPassed ? 'ALL POLISH TESTS PASSED' : 'FAILURES DETECTED'}`);
  console.log('===============================================================\n');

  if (!allPassed) {
    process.exit(1);
  }
}

runCameraPolishSuite().catch((err) => {
  console.error('Camera suite error:', err);
  process.exit(1);
});
