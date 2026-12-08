import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildStudioHostHtml,
  computeZoomTransform,
  recommendVideoBitrate,
  renderScriptMarkdown,
  resolvePacingSpeed,
  resolveStageLayout,
  scaleDurationMs,
} from '../src/index.ts';

test('resolveStageLayout maps 720p, 1080p, 1440p, and vertical presets with smart DPR and bitrate', () => {
  const hd = resolveStageLayout({ resolution: '720p', fps: 30 });
  assert.equal(hd.canvasWidth, 1280);
  assert.equal(hd.canvasHeight, 720);
  assert.equal(hd.deviceScaleFactor, 2);
  assert.equal(hd.fps, 30);
  assert.equal(hd.aspectRatioLabel, '16:9');

  const fullHd = resolveStageLayout({ resolution: '1080p', fps: 60 });
  assert.equal(fullHd.canvasWidth, 1920);
  assert.equal(fullHd.canvasHeight, 1080);
  assert.equal(fullHd.deviceScaleFactor, 2);

  const qhd = resolveStageLayout({ resolution: '1440p', fps: 60 });
  assert.equal(qhd.canvasWidth, 2560);
  assert.equal(qhd.canvasHeight, 1440);
  assert.equal(qhd.deviceScaleFactor, 1);
  assert.ok(
    recommendVideoBitrate(2560, 1440, 60) > recommendVideoBitrate(1920, 1080, 60),
    'Expected higher default bitrate for 1440p@60 than 1080p@60',
  );
  assert.ok(
    recommendVideoBitrate(1280, 720, 24) < recommendVideoBitrate(1280, 720, 60),
    'Expected lower default bitrate at 24fps than 60fps',
  );

  const vertical = resolveStageLayout({ resolution: 'vertical-1080p', breakpoint: 'mobile' });
  assert.equal(vertical.canvasWidth, 1080);
  assert.equal(vertical.canvasHeight, 1920);
  assert.equal(vertical.aspectRatioLabel, '9:16');
  assert.equal(vertical.appWidth, 390);
  assert.equal(vertical.appHeight, 844);
  assert.equal(vertical.chromeStyle, 'mobile');
});

test('resolveStageLayout computes fitScale < 1 when framing a tall mobile or desktop breakpoint inside 720p', () => {
  const mobileIn720p = resolveStageLayout({ resolution: '720p', breakpoint: 'mobile' });
  assert.equal(mobileIn720p.appWidth, 390);
  assert.equal(mobileIn720p.appHeight, 844);
  assert.ok(
    mobileIn720p.fitScale > 0.5 && mobileIn720p.fitScale < 0.8,
    `Expected mobile 390x844 inside 720p to scale down cleanly, got ${mobileIn720p.fitScale}`,
  );

  const desktopIn720p = resolveStageLayout({ resolution: '720p', breakpoint: 'desktop' });
  assert.equal(desktopIn720p.appWidth, 1440);
  assert.equal(desktopIn720p.appHeight, 900);
  assert.ok(desktopIn720p.fitScale < 0.9);
});

test('resolveStageLayout rejects unsupported headless frame rates above 60fps', () => {
  assert.throws(() => resolveStageLayout({ resolution: '1440p', fps: 144 }), /60/);
  assert.throws(() => resolveStageLayout({ fps: 0 }), /fps/i);
});

test('resolvePacingSpeed and scaleDurationMs scale waits and transitions inversely with speed', () => {
  assert.equal(resolvePacingSpeed('calm'), 0.85);
  assert.equal(resolvePacingSpeed('normal'), 1);
  assert.equal(resolvePacingSpeed('brisk'), 1.25);
  assert.equal(resolvePacingSpeed('fast'), 1.5);
  assert.equal(resolvePacingSpeed('normal', 2), 2);

  assert.equal(scaleDurationMs(0, 1.5), 0);
  assert.equal(scaleDurationMs(1000, 1.25), 800);
  assert.equal(scaleDurationMs(1000, 2), 500);
  assert.throws(() => resolvePacingSpeed('normal', 0), /speed/i);
});

test('computeZoomTransform accounts for fitScale when a responsive breakpoint is scaled inside the stage', () => {
  const fitScale = 0.65;
  const appWidth = 390;
  const appHeight = 844;
  const viewport = {
    left: 513,
    top: 42,
    width: appWidth * fitScale,
    height: appHeight * fitScale,
    fitScale,
  };
  const initialCamera = { translateX: 0, translateY: 0, scale: 1 };

  // Target centered at (195, 422) in the 390x844 app -> projects to center of scaled viewport on screen.
  const screenTarget = {
    x: viewport.left + (195 - 50) * fitScale,
    y: viewport.top + (422 - 30) * fitScale,
    width: 100 * fitScale,
    height: 60 * fitScale,
  };

  const zoomed = computeZoomTransform(screenTarget, viewport, initialCamera, 1.5);
  assert.equal(zoomed.scale, 1.5);
  // Centering the exact midpoint of 390x844 at 1.5x must translate by -0.25 * 390 = -97.5 and -0.25 * 844 = -211.
  assert.ok(Math.abs(zoomed.translateX - -97.5) < 0.05, `got translateX=${zoomed.translateX}`);
  assert.ok(Math.abs(zoomed.translateY - -211) < 0.05, `got translateY=${zoomed.translateY}`);
});

test('buildStudioHostHtml and renderScriptMarkdown reflect H.264 Level 5.2, breakpoint frame, and speed metadata', () => {
  const layout = resolveStageLayout({ resolution: '1440p', breakpoint: 'mobile', fps: 60 });
  const html = buildStudioHostHtml({
    appUrl: 'http://127.0.0.1:4173/',
    layout,
    speed: 1.5,
  });

  assert.match(html, /avc1\.640034/);
  assert.match(html, /studio-chrome-mobile/);
  assert.match(html, /width:\s*390px/);
  assert.match(html, /347ms/); // 520ms camera transition scaled by 1.5x

  const scriptMd = renderScriptMarkdown({
    title: 'Mobile Checkout Tour',
    width: layout.canvasWidth,
    height: layout.canvasHeight,
    aspectRatioLabel: layout.aspectRatioLabel,
    appWidth: layout.appWidth,
    appHeight: layout.appHeight,
    fps: 60,
    speed: 1.25,
    cues: [{ beginMs: 1000, endMs: 3600, text: 'Tap Pay Now on the mobile sheet.' }],
  });

  assert.match(scriptMd, /2560×1440/);
  assert.match(scriptMd, /390×844/);
  assert.match(scriptMd, /60fps/);
  assert.match(scriptMd, /1\.25×/);
});
