# Usage Guide

You drive Showcast from a normal TypeScript file using Playwright. Your app runs unmodified inside a `1600×900` window while you call helpers for camera zoom, cursor movement, captions, and `60fps` recording.

## Minimal Recording Script

Start your local server, open a stage, walk through your UI inside `stage.app`, and call `stage.finish()`:

```ts
import path from 'node:path';
import { chromium } from 'playwright';
import { createStudioStage } from 'showcast';

const outDir = path.resolve('demo-output');

const stage = await createStudioStage(chromium, {
  appUrl: 'http://127.0.0.1:3000/',
  title: 'Acme Tasks Walkthrough',
  urlLabel: 'localhost:3000 · Acme Tasks',
  openingCard: {
    eyebrow: 'Local-first · TypeScript',
    title: 'Acme Tasks',
    subtitle: 'See what blocks your release before two agents edit the same file.',
  },
});

// Wait for your app to finish loading behind the opening title card
await stage.app.getByRole('heading', { name: 'Tasks' }).waitFor();
await stage.sleep(1500);
await stage.hideCard();

// Show a caption in the bottom cinema bar and queue a review keyframe
await stage.narrate('Ready work sits at the top while blocked tasks wait their turn.', 3400, {
  keyframePath: path.join(outDir, 'keyframes/01-board.png'),
});

// Zoom into a specific section, then reset before clicking top navigation
await stage.zoomTo(stage.app.getByRole('region', { name: 'Release blockers' }), 1.55);
await stage.narrate('The sidebar highlights the exact task holding up version 1.0.', 3200, {
  keyframePath: path.join(outDir, 'keyframes/02-blockers.png'),
});
await stage.zoomReset();

// Glide the cursor to a button, show a click ripple, and click it
await stage.glideAndClick(stage.app.getByRole('button', { name: 'Open review' }));

// Wrap up on a distinct closing card
await stage.showClosingCard({
  eyebrow: 'Open Source · MIT',
  leadIn: 'Run it locally in your own repository.',
  title: 'Ship with clarity.',
  command: 'npx acme-tasks up',
  keyframePath: path.join(outDir, 'keyframes/99-closing.png'),
});

const result = await stage.finish({ outDir });
console.log(result);
```

---

## `createStudioStage(chromium, options)` Options

| Option | Type | Default | What it controls |
| --- | --- | --- | --- |
| `appUrl` | `string` | *(required)* | Local URL of your running web app (mounted inside `#studio-app-frame`). |
| `title` | `string` | `'Product Walkthrough'` | Heading written at the top of `demo-script.md`. |
| `urlLabel` | `string` | `appUrl` | Text displayed in the centered browser-chrome address pill. |
| `width` | `number` | `1600` | Output video width in CSS pixels. |
| `height` | `number` | `900` | Output video height in CSS pixels (`16:9`). |
| `fps` | `number` | `60` | Target frame rate for direct GPU tab capture. |
| `deviceScaleFactor` | `number` | `2` | Renders at `2×` Retina density so `1.6×` camera zooms stay sharp. |
| `videoBitsPerSecond` | `number` | `4_500_000` | Target video bitrate (`4.5 Mbps` default for crisp `60fps` text and WebGL). |
| `audioPath` | `string \| null` | `null` | Path to an `.mp3` soundtrack played with a `3.5s` S-curve fade-in. |
| `audioGain` | `number` | `0.16` | Peak soundtrack volume (`0.0` to `1.0`). |
| `openingCard` | `OpeningCardContent \| null` | `null` | Full-frame animated title card shown on Frame 0 so startup never flashes. |
| `theme` | `StudioTheme` | Indigo obsidian | Customizes `canvasBackground`, `cardBackground`, `windowBackground`, and `accentColor`. |
| `onRoute` | `(route, helpers) => Promise<boolean>` | `undefined` | Intercepts network calls for deterministic API mocks before default routing runs. |

---

## Stage Controller Methods

### Accessing your app (`stage.app` and `stage.appFrame()`)
Your app runs inside an `<iframe>` so camera zooms and cursor overlays never collide with your app's CSS. Use `stage.app` (a standard Playwright `FrameLocator`) for all normal queries like `stage.app.getByRole(...)` or `stage.app.getByText(...)`. When you need to run `evaluate()` inside your app's window, call `stage.appFrame()`.

### Camera pan and zoom
- **`await stage.zoomTo(target, scale = 1.6, waitMs = 540)`:** Accepts either a Playwright `Locator` or a manual `{ x, y, width, height }` box. You can chain `zoomTo()` calls back-to-back without resetting first—the camera math automatically undoes the current transform and clamps to the window edges. Targets are clipped to the visible app area, and any target larger than the zoomed view is framed from its top-left edge instead of its center.
- **`await stage.zoomReset(waitMs = 500)`:** Smoothly pulls back to `1.0×` full-window framing. Always reset zoom before clicking navigation bars outside the zoomed area.

### Cursor movement, clicks, and typing
- **`await stage.glideAndClick(locator, { pauseBeforeMs, pauseAfterMs })`:** Glides the SVG cursor to the element's center, triggers an expanding click ripple, and performs a real Playwright `.click()`.
- **`await stage.clickInAppAt(appX, appY, options)`:** Clicks specific `(x, y)` coordinates measured inside your app's iframe (ideal for Three.js / WebGL `<canvas>` scenes), automatically translating for any active camera zoom.
- **`await stage.typeText(locator, text, { delayMs = 30 })`:** Focuses an input and types one character at a time so viewers see natural typing without selection flashes.

### Captions, cards, and URL updates
- **`await stage.narrate(text, holdMs = 3200, { keyframePath, settleMs })`:** Fades in a caption inside the bottom `108px` cinema bar, queues a keyframe timestamp once transitions settle, waits `holdMs`, and records an exact WebVTT cue.
- **`await stage.setUrl(label)`:** Updates the browser-chrome pill when your SPA changes views.
- **`await stage.hideCard(waitMs = 540)`:** Fades out the opening card to reveal your live app.
- **`await stage.showClosingCard({ eyebrow, leadIn, title, command, fadeSeconds, holdMs, keyframePath })`:** Hides the cursor and caption bar, starts a smooth S-curve audio fade-out, and animates in the closing screen.

---

## Mocking API Routes Deterministically

Pass `onRoute` to stub backend responses while keeping Showcast's automatic CSP/`X-Frame-Options` iframe header stripping intact. Return `true` when you handle a route, or `false` to let the request continue normally:

```ts
const stage = await createStudioStage(chromium, {
  appUrl: 'http://127.0.0.1:4000/',
  onRoute: async (route) => {
    if (route.request().url().endsWith('/api/deploy') && route.request().method() === 'POST') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ status: 'deployed', commit: '9282fe4' }),
      });
      return true;
    }
    return false;
  },
});
```

---

## Output Bundle (`stage.finish()`)

Calling `await stage.finish({ outDir, baseName = 'walkthrough', musicCredit, videoBitsPerSecond })` stops recording, extracts queued keyframe PNGs offline, finalizes both video containers, cleans up temporary files, and returns metadata (`captureMode`, `mp4Bytes`, `webmBytes`, `durationSec`, `errors`) alongside four files in `outDir`:

| File | Format | Purpose |
| --- | --- | --- |
| `walkthrough.mp4` | `60fps` H.264 (`+faststart`) + AAC | Universal playback for Safari, iOS, QuickTime, and social uploads. |
| `walkthrough.webm` | VP9 video + Opus audio | Compact playback for Chrome, Firefox, Edge, and docs sites. |
| `walkthrough.vtt` | WebVTT subtitle track | Frame-accurate `<track kind="captions">` accessibility and muted viewing. |
| `demo-script.md` | Markdown table | Human-readable beat sheet with `MM:SS–MM:SS` timestamps and video specs. |
