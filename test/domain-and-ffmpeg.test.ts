import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildStudioHostHtml,
  computeZoomTransform,
  formatVttTimestamp,
  probeFfmpegCapabilities,
  renderScriptMarkdown,
  renderWebVtt,
  resolveFfmpegBinary,
  stripFrameBlockingHeaders,
} from '../src/index.ts';

test('formatVttTimestamp and renderWebVtt format millisecond cues into valid WebVTT', () => {
  assert.equal(formatVttTimestamp(-120), '00:00:00.000');
  assert.equal(formatVttTimestamp(65_432), '00:01:05.432');

  const vtt = renderWebVtt([
    { beginMs: 1200, endMs: 4600, text: 'Click the brass clasp to open the almanac.' },
    { beginMs: 5000, endMs: 8250, text: 'Pull a ribbon to jump straight to a chapter.' },
  ]);

  assert.match(vtt, /^WEBVTT\n\n00:00:01\.200 --> 00:00:04\.600\nClick the brass clasp/);
  assert.match(vtt, /00:00:05\.000 --> 00:00:08\.250\nPull a ribbon to jump straight/);
});

test('renderScriptMarkdown emits resolution metadata and MM:SS cue table', () => {
  const markdown = renderScriptMarkdown({
    title: 'Coastal Field Almanac Walkthrough',
    width: 1600,
    height: 900,
    musicCredit: '"City Sunshine" by Kevin MacLeod (CC0)',
    cues: [{ beginMs: 4000, endMs: 7600, text: 'Handmade paper grain is painted onto canvas.' }],
  });

  assert.match(markdown, /# Coastal Field Almanac Walkthrough/);
  assert.match(markdown, /1600×900/);
  assert.match(markdown, /"City Sunshine" by Kevin MacLeod/);
  assert.match(markdown, /\| `00:04–00:08` \| Handmade paper grain is painted onto canvas\. \|/);
});

test('stripFrameBlockingHeaders removes CSP and X-Frame-Options case-insensitively', () => {
  const cleaned = stripFrameBlockingHeaders({
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Security-Policy': "default-src 'self'; frame-ancestors 'none'",
    'content-security-policy-report-only': "default-src 'self'",
    'X-Frame-Options': 'DENY',
    'Cache-Control': 'no-store',
  });

  assert.deepEqual(cleaned, {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
  });
});

test('computeZoomTransform undoes active camera transform and clamps to viewport edges', () => {
  const viewport = { left: 20, top: 46, width: 1560, height: 730 };
  const initialCamera = { translateX: 0, translateY: 0, scale: 1 };

  const firstZoom = computeZoomTransform(
    { x: 220, y: 146, width: 200, height: 100 },
    viewport,
    initialCamera,
    1.6,
  );

  assert.equal(firstZoom.scale, 1.6);
  assert.ok(firstZoom.translateX <= 0 && firstZoom.translateX >= viewport.width * (1 - 1.6));
  assert.ok(firstZoom.translateY <= 0 && firstZoom.translateY >= viewport.height * (1 - 1.6));

  // Target center at (300, 150) in untransformed viewport coordinates, projected through firstZoom.
  const screenBoxUnderFirstZoom = {
    x: viewport.left + firstZoom.translateX + 300 * firstZoom.scale - (200 * firstZoom.scale) / 2,
    y: viewport.top + firstZoom.translateY + 150 * firstZoom.scale - (100 * firstZoom.scale) / 2,
    width: 200 * firstZoom.scale,
    height: 100 * firstZoom.scale,
  };

  const chainedZoom = computeZoomTransform(screenBoxUnderFirstZoom, viewport, firstZoom, 1.6);
  assert.ok(Math.abs(chainedZoom.translateX - firstZoom.translateX) < 0.01);
  assert.ok(Math.abs(chainedZoom.translateY - firstZoom.translateY) < 0.01);
});

test('computeZoomTransform frames the top of a target taller than the zoomed view', () => {
  const viewport = { left: 20, top: 46, width: 1560, height: 730 };
  const unzoomed = { translateX: 0, translateY: 0, scale: 1 };

  // 2,400px article starting at app y=100: view top lands on the article top, not its midpoint.
  const tallArticle = computeZoomTransform(
    { x: 220, y: 146, width: 900, height: 2400 },
    viewport,
    unzoomed,
    1.55,
  );
  assert.ok(Math.abs(tallArticle.translateY - -100 * 1.55) < 0.01);
  // Width fits the zoomed view, so it stays centered horizontally.
  assert.ok(Math.abs(tallArticle.translateX - (1560 / 2 - 650 * 1.55)) < 0.01);

  // Article scrolled 500px past its top: frame its first visible row (app y=0).
  const scrolledArticle = computeZoomTransform(
    { x: 220, y: 46 - 500, width: 900, height: 2400 },
    viewport,
    unzoomed,
    1.55,
  );
  assert.ok(Math.abs(scrolledArticle.translateY) < 0.01);
});

test('computeZoomTransform still reaches a target that the current zoom has pushed off-screen', () => {
  const viewport = { left: 20, top: 46, width: 1560, height: 730 };
  const zoomedTopLeft = { translateX: 0, translateY: 0, scale: 1.6 };

  // App point (1400, 600) projects to screen (2260, 1006), past the window edge.
  const offScreenBox = {
    x: viewport.left + 1380 * 1.6,
    y: viewport.top + 580 * 1.6,
    width: 40 * 1.6,
    height: 40 * 1.6,
  };
  const panned = computeZoomTransform(offScreenBox, viewport, zoomedTopLeft, 1.6);
  assert.ok(Math.abs(panned.translateX - viewport.width * (1 - 1.6)) < 0.01);
  assert.ok(Math.abs(panned.translateY - viewport.height * (1 - 1.6)) < 0.01);
});

test('buildStudioHostHtml escapes HTML entities and reserves the 108px lower caption bar', () => {
  const html = buildStudioHostHtml({
    appUrl: 'http://127.0.0.1:4173/',
    urlLabel: 'localhost:4173 · <Almanac>',
    openingCard: {
      eyebrow: 'Three.js · Canvas',
      title: 'Coastal <Almanac>',
      subtitle: 'Tides & night signals.',
    },
  });

  assert.match(html, /<title>Showcast<\/title>/);
  assert.match(html, /padding:\s*16px 20px 108px/);
  assert.match(html, /backface-visibility:\s*hidden/);
  assert.match(html, /window\.__showcast\s*=/);
  assert.match(html, /startDirectCapture\(/);
  assert.match(html, /id="studio-app-frame" src="http:\/\/127\.0\.0\.1:4173\/"/);
  assert.match(html, /Coastal &lt;Almanac&gt;/);
  assert.doesNotMatch(html, /Coastal <Almanac>/);
});

test('resolveFfmpegBinary and probeFfmpegCapabilities distinguish full vs stripped FFmpeg', () => {
  const envPath = resolveFfmpegBinary({
    env: { FFMPEG_PATH: '/opt/bin/ffmpeg' },
    existsSync: (candidate) => candidate === '/opt/bin/ffmpeg',
    readdirSync: () => [],
    findOnPath: () => null,
    homeDir: '/Users/demo',
    platform: 'darwin',
  });
  assert.equal(envPath, '/opt/bin/ffmpeg');

  const cachePath = resolveFfmpegBinary({
    env: {},
    existsSync: (candidate) =>
      candidate === '/Users/demo/Library/Caches/ms-playwright' ||
      candidate === '/Users/demo/Library/Caches/ms-playwright/ffmpeg-1013/ffmpeg-mac',
    readdirSync: () => ['chromium-1200', 'ffmpeg-1011', 'ffmpeg-1013'],
    findOnPath: () => null,
    homeDir: '/Users/demo',
    platform: 'darwin',
  });
  assert.equal(cachePath, '/Users/demo/Library/Caches/ms-playwright/ffmpeg-1013/ffmpeg-mac');

  const stripped = probeFfmpegCapabilities('/cache/ffmpeg-mac', () => ' V....D libvpx-vp9\n');
  assert.equal(stripped.supportsVp9, true);
  assert.equal(stripped.supportsH264Mp4, false);

  const full = probeFfmpegCapabilities(
    '/usr/local/bin/ffmpeg',
    () => ' V....D libvpx-vp9\n V....D libx264\n A....D aac\n A....D libopus\n',
  );
  assert.equal(full.supportsVp9, true);
  assert.equal(full.supportsH264Mp4, true);
});
