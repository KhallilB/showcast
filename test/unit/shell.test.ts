import assert from 'node:assert/strict';
import test from 'node:test';
import { buildStudioHostHtml, resolveStageLayout } from '../../src/index.ts';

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

test('buildStudioHostHtml reflects H.264 Level 5.2, breakpoint frame, and speed scaling', () => {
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
});

test('buildStudioHostHtml renders product card markup and styles in place of the default card', () => {
  const html = buildStudioHostHtml({
    appUrl: 'http://127.0.0.1:4173/',
    openingCard: { title: 'Plot', markup: '<div class="plot-intro"><svg></svg>Plot</div>' },
    cardStyles: '.plot-intro { color: #e9a23b; }',
  });

  assert.match(html, /<div class="plot-intro"><svg><\/svg>Plot<\/div>/);
  assert.match(html, /\.plot-intro \{ color: #e9a23b; \}/);
  assert.match(
    html,
    /id="studio-card" data-card="opening" aria-label="Plot"><div class="plot-intro">/,
  );
});

test('buildStudioHostHtml keeps the default card when no markup is given', () => {
  const html = buildStudioHostHtml({
    appUrl: 'http://127.0.0.1:4173/',
    openingCard: { eyebrow: 'Demo', title: 'Signal Desk', subtitle: 'Verifying capture.' },
  });

  assert.match(html, /class="card-eyebrow card-anim-1">Demo</);
  assert.match(html, /id="studio-card" data-card="opening" aria-label="Signal Desk"/);
});
