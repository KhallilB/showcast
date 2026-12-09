import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Locator } from 'playwright';
import { chromium } from 'playwright';
import type { BoundingBox, StudioStage } from '../../src/index.ts';
import { createStudioStage } from '../../src/index.ts';
import type { PulseState } from './app/telemetry.ts';
import {
  ALERT_THRESHOLD_MS,
  generateTelemetry,
  generateTrace,
  SLOW_ROUTE_ID,
  SLOW_SPAN_ID,
} from './app/telemetry.ts';
import { PULSE_CARD_STYLES, pulseIntroMarkup, pulseOutroMarkup } from './cards.ts';
import { probeMp4VideoTrack } from './mp4-probe.ts';
import { startPulseServer } from './serve.ts';

// --smoke: short holds, fast pace, no soundtrack, temp output. CI runs this; it never records a full take.
const isSmoke = process.argv.includes('--smoke');
const exampleDir = import.meta.dirname;
const outDir = isSmoke
  ? fs.mkdtempSync(path.join(os.tmpdir(), 'api-monitor-smoke-'))
  : (process.env.SHOWCAST_OUT_DIR ?? path.join(exampleDir, 'output'));
const keyframePath = (name: string) => path.join(outDir, 'keyframes', name);
const hold = (milliseconds: number) => (isSmoke ? Math.min(milliseconds, 300) : milliseconds);

const FPS = 30;
// Sub-pixel rounding only; a dropped zoom term misses by tens of pixels.
const CLICK_TOLERANCE_PX = 1.5;
const PULSE_MUSIC_SEED = 5;
// The readout plus its button must fit the 566px viewport, so this zoom stays gentle.
const READOUT_ZOOM = 1.3;
const KEYFRAMES = [
  '00-opening-card.png',
  '01-overview.png',
  '02-filtered.png',
  '03-trace.png',
  '04-span-zoom.png',
  '05-readout.png',
  '06-alert-armed.png',
  '99-closing.png',
];

async function readPulseState(stage: StudioStage): Promise<PulseState> {
  const frame = stage.appFrame();
  if (!frame) throw new Error('Pulse iframe is not attached.');
  return frame.evaluate(() => {
    if (!window.__pulse) throw new Error('Pulse handle is missing.');
    return window.__pulse.getState();
  });
}

const readCameraAndViewport = (stage: StudioStage) =>
  stage.page.evaluate(() => window.__showcast.getCameraAndViewport());

// Maps an iframe point to stage pixels under fitScale and the live camera.
async function appPointToStage(stage: StudioStage, point: { x: number; y: number }) {
  const { viewport, camera } = await readCameraAndViewport(stage);
  const fitScale = viewport.fitScale || 1;
  return {
    x: viewport.left + (camera.translateX + point.x * camera.scale) * fitScale,
    y: viewport.top + (camera.translateY + point.y * camera.scale) * fitScale,
  };
}

// The drawn cursor glides to the box centre; the app must see the click land there too.
async function glideClickAndVerify(stage: StudioStage, locator: Locator, label: string) {
  const box = await locator.boundingBox();
  assert.ok(box, `${label}: target is not visible.`);
  const aimed = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await stage.glideAndClick(locator, { pauseBeforeMs: hold(200), pauseAfterMs: hold(260) });
  const { lastClick } = await readPulseState(stage);
  assert.ok(lastClick, `${label}: the app saw no click.`);
  const landed = await appPointToStage(stage, lastClick);
  const missPx = Math.hypot(landed.x - aimed.x, landed.y - aimed.y);
  assert.ok(missPx <= CLICK_TOLERANCE_PX, `${label}: click landed ${missPx.toFixed(1)}px off.`);
}

// Rests the cursor on what the caption is about, so it never hovers a stale spot after a zoom.
async function pointAt(stage: StudioStage, locator: Locator, offset = { x: 0, y: 0 }) {
  const box = await locator.boundingBox();
  if (!box) return;
  const x = box.x + box.width / 2 + offset.x;
  await stage.moveCursor(x, box.y + box.height / 2 + offset.y, hold(420));
}

function unionBox(boxes: (BoundingBox | null)[]): BoundingBox {
  const present = boxes.filter((box): box is BoundingBox => box !== null);
  assert.ok(present.length > 0, 'No boxes to frame.');
  const left = Math.min(...present.map((box) => box.x));
  const top = Math.min(...present.map((box) => box.y));
  const right = Math.max(...present.map((box) => box.x + box.width));
  const bottom = Math.max(...present.map((box) => box.y + box.height));
  return { x: left, y: top, width: right - left, height: bottom - top };
}

async function main() {
  const telemetry = generateTelemetry();
  const slowTrace = generateTrace(SLOW_ROUTE_ID);
  const slowSpan = slowTrace?.spans.find((span) => span.id === SLOW_SPAN_ID);
  assert.ok(slowTrace && slowSpan, 'Seeded checkout trace is missing its slow span.');
  const slowRoute = telemetry.routes.find((route) => route.id === SLOW_ROUTE_ID);
  assert.ok(slowRoute, 'Seeded telemetry is missing the checkout route.');
  const slowRouteLabel = `${slowRoute.method} ${slowRoute.path}`;

  const { server, port, url } = await startPulseServer({ traceDelayMs: isSmoke ? 450 : 1100 });

  try {
    // The bare app really refuses framing; the stage must rewrite its document to mount it.
    const direct = await fetch(url);
    assert.equal(direct.headers.get('x-frame-options'), 'DENY');
    assert.match(direct.headers.get('content-security-policy') ?? '', /frame-ancestors 'none'/);

    const appOrigin = new URL(url).origin;
    let documentsRewritten = 0;

    const stage = await createStudioStage(chromium, {
      appUrl: url,
      title: 'Pulse API monitor — Showcast demo',
      urlLabel: `localhost:${port} · Pulse`,
      resolution: '720p',
      fps: FPS,
      pace: isSmoke ? 'fast' : 'brisk',
      // Minimal electronic for an on-call console; generated, so nothing to license.
      music: isSmoke ? null : { style: 'tech-pulse', seed: PULSE_MUSIC_SEED, durationSeconds: 60 },
      audioGain: 0.2,
      theme: {
        canvasBackground:
          'radial-gradient(110% 90% at 50% 0%, #0f1d16 0%, #070a08 55%, #030403 100%)',
        cardBackground: '#050706',
        windowBackground: '#060807',
        accentColor: '#5cf2a0',
      },
      openingCard: { title: 'Pulse', markup: pulseIntroMarkup(telemetry) },
      cardStyles: PULSE_CARD_STYLES,
      onRoute: async (route, { allowStudioIframe }) => {
        const request = route.request();
        if (request.resourceType() !== 'document' || !request.url().startsWith(appOrigin)) {
          return false;
        }
        documentsRewritten += 1;
        await allowStudioIframe(route, (html) =>
          html.replace('<body>', '<body data-recorded="true">'),
        );
        return true;
      },
    });

    assert.equal(stage.layout.canvasWidth, 1280);
    assert.equal(stage.layout.canvasHeight, 720);
    assert.equal(stage.layout.fps, FPS);

    await stage.app.locator('body[data-ready="true"]').waitFor({ timeout: 15_000 });
    assert.ok(documentsRewritten >= 1, 'onRoute never handled the app document.');
    assert.equal(
      await stage.app.locator('body').getAttribute('data-recorded'),
      'true',
      'transformHtml did not reach the framed document.',
    );

    const waterfall = stage.app.locator('#waterfall');
    const waterfallReady = stage.app.locator('#waterfall[data-state="ready"] .wf-rows');
    const narrateFrame = async (text: string, holdMs: number, name: string, settleMs = 260) => {
      await waterfallReady.waitFor({ state: 'visible', timeout: 5000 });
      assert.equal(
        await waterfall.getAttribute('data-state'),
        'ready',
        `${name}: skeleton showing.`,
      );
      await stage.narrate(text, hold(holdMs), { keyframePath: keyframePath(name), settleMs });
    };

    // Scanlines settle and bars rise by ~2.3s; the scanline wipe takes 380ms.
    await stage.sleep(hold(2700));
    await stage.captureKeyframe(keyframePath('00-opening-card.png'));
    await stage.sleep(hold(400));
    await stage.hideCard(hold(420));

    const browseRoutes = async () => {
      for (const routeId of ['get-search', SLOW_ROUTE_ID, 'post-auth-token']) {
        const box = await stage.app.locator(`#route-${routeId}`).boundingBox();
        if (box) await stage.moveCursor(box.x + 80, box.y + box.height / 2, hold(700));
      }
    };
    await Promise.all([
      narrateFrame(
        'Pulse watches checkout-api: throughput, p95 and errors sweep like vital signs.',
        3600,
        '01-overview.png',
        1500,
      ),
      browseRoutes(),
    ]);

    const filter = stage.app.getByLabel('Filter routes');
    await glideClickAndVerify(stage, filter, 'Filter field click');
    await stage.typeText(filter, 'checkout', { delayMs: 85 });
    const filtered = await readPulseState(stage);
    assert.deepEqual(filtered.visibleRouteIds, [SLOW_ROUTE_ID, 'post-checkout-confirm']);
    await narrateFrame(
      `Typing narrows ${telemetry.routes.length} routes to 2. Checkout's p95 sits at ${slowRoute.p95Ms} ms.`,
      3000,
      '02-filtered.png',
    );

    await glideClickAndVerify(stage, stage.app.locator(`#route-${SLOW_ROUTE_ID}`), 'Route click');
    assert.equal(await waterfall.getAttribute('data-state'), 'loading', 'Skeleton never showed.');
    await Promise.all([
      stage.narrate(
        'The trace API answers in about a second, and the stage waits for it.',
        hold(1500),
      ),
      waterfallReady.waitFor({ state: 'visible', timeout: 5000 }),
    ]);
    await narrateFrame(
      `${slowRouteLabel} took ${slowTrace.totalMs} ms. One span glows amber.`,
      3000,
      '03-trace.png',
      900,
    );

    await glideClickAndVerify(stage, stage.app.locator(`#span-${SLOW_SPAN_ID}`), 'Span click');
    assert.equal((await readPulseState(stage)).selectedSpanId, SLOW_SPAN_ID);

    // Chained zoom: span group first, then straight across to its readout without resetting.
    const spanGroup = unionBox(
      await Promise.all(
        [SLOW_SPAN_ID, 'psp-attempt-1', 'psp-backoff', 'psp-attempt-2'].map((spanId) =>
          stage.app.locator(`#span-${spanId}`).boundingBox(),
        ),
      ),
    );
    await stage.zoomTo(spanGroup, 1.7, hold(650));
    await pointAt(stage, stage.app.locator(`#span-${SLOW_SPAN_ID} .wf-bar`));
    const firstCamera = (await readCameraAndViewport(stage)).camera;
    assert.equal(firstCamera.scale, 1.7, 'First zoom did not land.');
    await narrateFrame(
      'Up close: the provider answered 429, Pulse backed off 250 ms, and the retry passed.',
      3400,
      '04-span-zoom.png',
    );
    const readoutBody = unionBox([
      await stage.app.locator('#readout > .label').boundingBox(),
      await stage.app.locator('#arm-alert').boundingBox(),
    ]);
    await stage.zoomTo(readoutBody, READOUT_ZOOM, hold(650));
    await pointAt(stage, stage.app.locator('#span-duration'));
    const secondCamera = (await readCameraAndViewport(stage)).camera;
    assert.equal(secondCamera.scale, READOUT_ZOOM, 'Chained zoom did not land.');
    assert.notEqual(secondCamera.translateX, firstCamera.translateX, 'Chained zoom did not pan.');
    const ratio = (slowSpan.durationMs / slowSpan.baselineP95Ms).toFixed(1);
    await narrateFrame(
      `The readout: ${slowSpan.durationMs} ms, ${ratio}× its baseline, ${Math.round((slowSpan.durationMs / slowTrace.totalMs) * 100)}% of the request.`,
      3200,
      '05-readout.png',
    );

    // Zoomed click: the arm button sits under the readout camera.
    await glideClickAndVerify(stage, stage.app.locator('#arm-alert'), 'Zoomed arm click');
    const armed = await readPulseState(stage);
    assert.deepEqual(armed.armedAlerts, [SLOW_ROUTE_ID], 'Alert did not arm.');
    await stage.zoomReset(hold(600));
    await stage.app.locator('#toast.visible').waitFor({ timeout: 3000 });
    await pointAt(stage, stage.app.locator('.route-alert'), { x: 34, y: 16 });
    await narrateFrame(
      `Alert armed: Pulse pages on-call when checkout p95 passes ${ALERT_THRESHOLD_MS} ms.`,
      3000,
      '06-alert-armed.png',
    );

    // Keyframe once the title has typed and the command has landed (~1.8s).
    await stage.showClosingCard({
      title: 'Pulse',
      markup: pulseOutroMarkup(slowRouteLabel, ALERT_THRESHOLD_MS),
      fadeSeconds: 3,
      holdMs: hold(3000),
    });
    await stage.captureKeyframe(keyframePath('99-closing.png'));
    await stage.sleep(hold(1600));

    const result = await stage.finish({
      outDir,
      baseName: 'api-monitor',
      musicCredit: isSmoke
        ? null
        : `Original score generated by Showcast (tech-pulse, seed ${PULSE_MUSIC_SEED})`,
    });

    assert.deepEqual(result.errors, [], 'The take logged page errors.');
    for (const filePath of [result.mp4Path, result.webmPath, result.vttPath, result.scriptPath]) {
      assert.ok(fs.statSync(filePath).size > 0, `Expected non-empty ${filePath}`);
    }
    for (const name of KEYFRAMES) {
      assert.ok(fs.statSync(keyframePath(name)).size > 1000, `Expected keyframe ${name}`);
    }
    const video = probeMp4VideoTrack(result.mp4Path);
    assert.ok(
      Math.abs(video.nominalFps - FPS) < 0.5,
      `MP4 runs at ${video.nominalFps.toFixed(2)}fps, expected ${FPS}.`,
    );

    console.log(
      `Pulse ${isSmoke ? 'smoke run' : 'take'} OK: ${result.width}×${result.height}, ` +
        `${video.nominalFps.toFixed(2)}fps nominal, ${video.missingFrames} static or dropped frames, ` +
        `${result.durationSec.toFixed(1)}s, ${result.captureMode}${isSmoke ? '' : ` → ${outDir}`}`,
    );
  } finally {
    server.close();
    if (isSmoke) fs.rmSync(outDir, { recursive: true, force: true });
  }
}

await main();
