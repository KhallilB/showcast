import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveGifPreview } from '../../src/domain/presets.ts';
import {
  recommendVideoBitrate,
  resolvePacingSpeed,
  resolveStageLayout,
  scaleDurationMs,
} from '../../src/index.ts';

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

test('GIF previews are opt-in and support independent length and width overrides', () => {
  assert.equal(resolveGifPreview(undefined), null);
  assert.equal(resolveGifPreview(false), null);
  assert.deepEqual(resolveGifPreview(true), {
    startSeconds: 0,
    durationSeconds: 2,
    width: 480,
    fps: 20,
  });
  assert.deepEqual(resolveGifPreview({ width: 320 }), {
    startSeconds: 0,
    durationSeconds: 2,
    fps: 20,
    width: 320,
  });
  assert.deepEqual(resolveGifPreview({ durationSeconds: 1.5 }), {
    startSeconds: 0,
    durationSeconds: 1.5,
    fps: 20,
    width: 480,
  });
  for (const durationSeconds of [0, -1, Number.NaN, Infinity]) {
    assert.throws(() => resolveGifPreview({ durationSeconds }), /durationSeconds/);
  }
  for (const startSeconds of [-1, Number.NaN, Infinity]) {
    assert.throws(() => resolveGifPreview({ startSeconds }), /startSeconds/);
  }
  for (const width of [0, 1.5, Infinity, 65536]) {
    assert.throws(() => resolveGifPreview({ width }), /width/);
  }
});

test('GIF output paths must name a GIF file', () => {
  for (const outputPath of ['', ' ', 'docs/demo.mp4']) {
    assert.throws(() => resolveGifPreview({ outputPath }), /outputPath/);
  }
  assert.equal(resolveGifPreview({ outputPath: 'docs/demo.gif' })?.outputPath, 'docs/demo.gif');
});

test('GIF previews select an explicit encoder and reject unsupported encoders', () => {
  for (const encoder of ['ffmpeg', 'gifski'] as const) {
    assert.equal(resolveGifPreview({ encoder })?.encoder, encoder);
  }
  // @ts-expect-error JavaScript callers can supply unsupported encoders.
  assert.throws(() => resolveGifPreview({ encoder: 'unknown' }), /encoder/);
});

test('GIF sampling accepts whole frame rates from 1 to 50', () => {
  for (const fps of [1, 12, 20, 25, 30, 50]) {
    assert.equal(resolveGifPreview({ fps })?.fps, fps);
  }
  for (const fps of [0, -1, 12.5, 51, Infinity, NaN]) {
    assert.throws(() => resolveGifPreview({ fps }), /fps/);
  }
});
