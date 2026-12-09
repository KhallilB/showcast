import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CAPTION_REVEAL_DELAY_MS,
  CAPTION_WORD_RISE_MS,
  CAPTION_WORD_STAGGER_MS,
  captionPlainText,
  captionReadingMs,
  captionRevealMs,
  formatVttTimestamp,
  parseCaptionEmphasis,
  renderScriptMarkdown,
  renderWebVtt,
  resolveStageLayout,
} from '../../src/index.ts';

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
    title: 'Room Planner Walkthrough',
    width: 1600,
    height: 900,
    musicCredit: '"City Sunshine" by Kevin MacLeod (CC0)',
    cues: [{ beginMs: 4000, endMs: 7600, text: 'Snap the standing desk against the north wall.' }],
  });

  assert.match(markdown, /# Room Planner Walkthrough/);
  assert.match(markdown, /1600×900/);
  assert.match(markdown, /"City Sunshine" by Kevin MacLeod/);
  assert.match(markdown, /\| `00:04–00:08` \| Snap the standing desk against the north wall\. \|/);
});

test('renderScriptMarkdown names the real output files and the full take duration', () => {
  const markdown = renderScriptMarkdown({
    title: 'Room Planner Walkthrough',
    width: 1920,
    height: 1080,
    baseName: 'room-planner',
    durationMs: 22_890,
    cues: [{ beginMs: 2800, endMs: 19_470, text: 'The toast sits clear of the caption bar.' }],
  });

  assert.match(markdown, /- Video: `room-planner\.webm` \+ `room-planner\.mp4`/);
  assert.match(markdown, /- Captions: `room-planner\.vtt`/);
  assert.match(markdown, /- Duration: ~23s/);
  assert.doesNotMatch(markdown, /walkthrough\./);
});

test('renderScriptMarkdown falls back to walkthrough files and the last cue end', () => {
  const markdown = renderScriptMarkdown({
    title: 'Defaults',
    width: 1280,
    height: 720,
    cues: [{ beginMs: 1000, endMs: 6400, text: 'Only cue.' }],
  });

  assert.match(markdown, /- Video: `walkthrough\.webm` \+ `walkthrough\.mp4`/);
  assert.match(markdown, /- Duration: ~6s/);
});

test('renderScriptMarkdown reflects canvas size, breakpoint frame, fps, and speed metadata', () => {
  const layout = resolveStageLayout({ resolution: '1440p', breakpoint: 'mobile', fps: 60 });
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

test('parseCaptionEmphasis splits one **value** out and keeps stray markers literal', () => {
  assert.deepEqual(parseCaptionEmphasis('One call is eating **528 ms**.'), [
    { text: 'One call is eating ', emphasis: false },
    { text: '528 ms', emphasis: true },
    { text: '.', emphasis: false },
  ]);
  assert.deepEqual(parseCaptionEmphasis('Costs 2 ** 3 units'), [
    { text: 'Costs 2 ** 3 units', emphasis: false },
  ]);
  assert.equal(
    captionPlainText('Type “checkout” and 11 routes become **2**.'),
    'Type “checkout” and 11 routes become 2.',
  );
});

test('captionReadingMs holds a caption long enough to read at 17 characters a second', () => {
  // 26 visible characters; the ** markers are not read.
  assert.equal(captionReadingMs('One call is eating **528 ms**.'), Math.round((26 / 17) * 1000));
  assert.equal(
    captionReadingMs('One call is eating **528 ms**.', 'Waits for real data'),
    Math.round((26 / 17) * 1000) + 400,
  );
  assert.equal(captionReadingMs('Saved.'), 1200, 'Short captions still get a minimum glance.');
});

test('renderWebVtt puts the label on its own line and marks emphasis with <b>', () => {
  const vtt = renderWebVtt([
    {
      beginMs: 0,
      endMs: 2400,
      label: 'Chained zoom',
      text: 'That retry made checkout **3.8× slower** & <late>.',
    },
  ]);
  assert.match(
    vtt,
    /\nChained zoom\nThat retry made checkout <b>3\.8× slower<\/b> &amp; &lt;late&gt;\.\n/,
  );
});

test('renderScriptMarkdown shows the label before the line', () => {
  const markdown = renderScriptMarkdown({
    title: 'Pulse',
    width: 1280,
    height: 720,
    cues: [
      {
        beginMs: 1000,
        endMs: 3400,
        label: 'Chained zoom',
        text: 'That retry made checkout **3.8× slower**.',
      },
    ],
  });
  assert.match(
    markdown,
    /\| \*Chained zoom\* · That retry made checkout \*\*3\.8× slower\*\*\. \|/,
  );
});

test('captionRevealMs covers the staggered word rise so keyframes never catch half a caption', () => {
  // Words split after each space, as the shell renders them: 'One ', 'call ', 'is ', 'eating ', '528 ', 'ms', '.'.
  const wordCount = 7;
  assert.equal(
    captionRevealMs('One call is eating **528 ms**.'),
    CAPTION_REVEAL_DELAY_MS + (wordCount - 1) * CAPTION_WORD_STAGGER_MS + CAPTION_WORD_RISE_MS,
  );
});
