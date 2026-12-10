# Usage Guide

You drive Showcast from a normal TypeScript file using Playwright. Your app runs unmodified inside the stage while you choose the output resolution (`720p`, `1080p`, `1440p`, vertical `9:16`, or square `1:1`), responsive breakpoint (`mobile`, `tablet`, `laptop`, `desktop`), frame rate (`24`/`30`/`60fps`), and walkthrough pacing speed.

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
  resolution: '1080p',
  fps: 60,
  pace: 'brisk',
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
await stage.narrate('Ready work sits above **2** blocked tasks.', 3400, {
  label: 'Board view',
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
| `resolution` | `ResolutionPreset` | `'1080p'` | Output video preset: `'720p'` (`1280×720`), `'900p'` (`1600×900`), `'1080p'` (`1920×1080`), `'1440p'` (`2560×1440`), `'vertical-1080p'` (`1080×1920`), or `'square-1080p'` (`1080×1080`). |
| `width` / `height` | `number` | Preset dimensions | Overrides output video dimensions in CSS pixels. |
| `breakpoint` | `BreakpointInput` | `'fill'` | Locks inner app viewport size so responsive CSS `@media` queries fire: `'fill'`, `'mobile-sm'` (`375×667`), `'mobile'` (`390×844`), `'tablet'` (`768×1024`), `'tablet-landscape'` (`1024×768`), `'laptop'` (`1280×800`), `'desktop'` (`1440×900`), `'desktop-wide'` (`1920×1080`), or `{ width, height, chrome }`. |
| `fps` | `number` | `60` | Capture frame rate (`1–60`, typically `24`, `30`, or `60`). |
| `pace` | `PacingPreset` | `'normal'` | Named walkthrough speed: `'calm'` (`0.85×`), `'normal'` (`1.0×`), `'brisk'` (`1.25×`), or `'fast'` (`1.5×`). |
| `speed` | `number` | From `pace` | Numeric speed multiplier (`0.25–3.0`) overriding `pace`. Scales transitions, typing, and holds without shifting audio pitch. |
| `deviceScaleFactor` | `number` | `2` (`1` at `1440p+`) | Backing pixel density so `1.6×` zooms stay crisp while `1440p@60` stays locked at `60fps`. |
| `videoBitsPerSecond` | `number` | Auto (`1.8–16 Mbps`) | Scales automatically with `width × height × fps` unless overridden. |
| `audioPath` | `string \| null` | `null` | Path to your own soundtrack (`.mp3`, `.wav`, `.m4a`), played with a `3.5s` S-curve fade-in. Wins over `music`. |
| `music` | `{ style, seed?, durationSeconds? } \| null` | `null` | Original music generated in the browser and cached in the temp folder, so nothing is downloaded or licensed. `style` is `'warm-house'`, `'bright-pop'`, `'tech-pulse'`, `'lofi'` or `'ambient'`; each `seed` is a different variation (key, tempo, progression, patterns, hook). Loops if the take is longer than `durationSeconds` (default `90`). |
| `audioGain` | `number` | `0.16` | Peak soundtrack volume (`0.0` to `1.0`). |
| `openingCard` | `OpeningCardContent \| null` | `null` | Full-frame animated title card shown on Frame 0 so startup never flashes. |
| `theme` | `StudioTheme` | Indigo obsidian | Customizes `canvasBackground`, `cardBackground`, `windowBackground`, and `accentColor`. |
| `onRoute` | `(route, helpers) => Promise<boolean>` | `undefined` | Intercepts network calls for deterministic API mocks before default routing runs. |
| `input` | `'mouse' \| 'touch'` | `'mouse'` | `'touch'` gives the app a touch device (`(pointer: coarse)`, no hover) and enables `tap`, `tapInAppAt` and `swipeInApp`. |

---

## Recording Responsive Mobile & Tablet Breakpoints

To record a mobile or tablet UI, set `breakpoint` independently of `resolution`. Showcast locks the iframe's CSS viewport to the exact breakpoint width (`window.innerWidth === 390` for `'mobile'`), renders mobile or tablet bezel chrome, and centers/scales the device inside your chosen video canvas:

```ts
// Frame a 390x844 mobile app inside a 1440p 16:9 landscape video (or 'vertical-1080p' for 9:16 Reels)
const stage = await createStudioStage(chromium, {
  appUrl: 'http://127.0.0.1:3000/',
  resolution: '1440p',
  breakpoint: 'mobile',
  fps: 60,
  pace: 'brisk',
});
```

Both `stage.zoomTo()` and `stage.clickInAppAt()` automatically account for device-frame scaling (`fitScale`) as well as active camera zoom.

---

## Stage Controller Methods

### Accessing your app (`stage.app` and `stage.appFrame()`)
Your app runs inside an `<iframe>` so camera zooms and cursor overlays never collide with your app's CSS. Use `stage.app` (a standard Playwright `FrameLocator`) for all normal queries like `stage.app.getByRole(...)` or `stage.app.getByText(...)`. When you need to run `evaluate()` inside your app's window, call `stage.appFrame()`.

### Camera pan, zoom, and timing
- **`await stage.zoomTo(target, scale = 1.6, waitMs = 540)`:** Accepts either a Playwright `Locator` or a manual `{ x, y, width, height }` box. You can chain `zoomTo()` calls back-to-back without resetting first—the camera math automatically undoes the current transform and clamps to the device edges. Targets are clipped to the visible app area, and any target larger than the zoomed view is framed from its top-left edge instead of its center.
- **`await stage.zoomReset(waitMs = 500)`:** Smoothly pulls back to `1.0×` full-window framing. Always reset zoom before clicking navigation bars outside the zoomed area.
- **`await stage.sleep(ms)` vs `await stage.rawSleep(ms)`:** `sleep(ms)` scales inversely with `pace`/`speed`; use `rawSleep(ms)` only when waiting on fixed wall-clock timers inside your app.

### Cursor movement, clicks, and typing
- **`await stage.glideAndClick(locator, { pauseBeforeMs, pauseAfterMs })`:** Glides the SVG cursor to the element's center, triggers an expanding click ripple, and performs a real Playwright `.click()`.
- **`await stage.clickInAppAt(appX, appY, options)`:** Clicks specific `(x, y)` coordinates measured inside your app's iframe (ideal for `<canvas>` or WebGL scenes), automatically translating for device `fitScale` and active camera zoom.
- **`await stage.typeText(locator, text, { delayMs = 30 })`:** Focuses an input and types one character at a time (scaled by `pace`/`speed`) so viewers see natural typing without selection flashes.

### Touch: taps and swipes (`input: 'touch'`)
- **`await stage.tap(locator, { pauseBeforeMs, pauseAfterMs })`:** Shows a thumb dot on the element's center, then sends a real touch tap.
- **`await stage.tapInAppAt(appX, appY, options)`:** Taps app coordinates, translated for `fitScale` and camera zoom like `clickInAppAt`.
- **`await stage.swipeInApp(from, to, { durationMs = 420, holdMs = 48, pauseAfterMs })`:** Drags a finger between two app points in 16 ms steps and rests before lifting, so the page scrolls by about `from.y - to.y` without flinging. The finger travels about 15 px further, the distance Chromium ignores before scrolling starts.

Wait for a camera move to finish (about 520 ms at normal pace) before measuring or tapping a target.

### Captions, cards, and URL updates
- **`await stage.narrate(text, holdMs = 3200, { label, keyframePath, settleMs })`:** Shows a caption in the bottom `108px` cinema bar: an optional short `label` above one line, with one `**value**` highlighted. It queues a keyframe once transitions settle and holds for `holdMs` (pace-scaled), but never less than the time needed to read the caption. It then records an exact WebVTT cue.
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

Use `await stage.finish({ outDir, format: 'mp4' })` for an MP4, `'webm'` for a WebM, or `'both'` (the default) for both videos. Captions, the demo script, and requested keyframes accompany every preset.

The result reports the path and bytes of each exported video. An omitted video has a null path and zero bytes. A previous take in the same directory keeps its files. Use a fresh directory for a bundle containing only this take.

| File | Format | Purpose |
| --- | --- | --- |
| `walkthrough.mp4` | H.264 (`+faststart`) + AAC | Universal playback for Safari, iOS, QuickTime, and social uploads. |
| `walkthrough.webm` | VP9 video + Opus audio | Compact playback for Chrome, Firefox, Edge, and docs sites. |
| `walkthrough.gif` | Looping GIF, 20 fps by default | Optional inline preview for a README or issue. |
| `walkthrough.vtt` | WebVTT subtitle track | Frame-accurate `<track kind="captions">` accessibility and muted viewing. |
| `demo-script.md` | Markdown table | Human-readable beat sheet with `MM:SS–MM:SS` timestamps, resolution, breakpoint, FPS, and pace. |


### Embed a looping preview

Use a GIF to show one action in your README or issue. Start just before the click and leave the result on screen long enough to read. Share the MP4 for the full walkthrough.

With a full FFmpeg build on your PATH (or at `FFMPEG_PATH`), pass `gifPreview: true` for a two-second loop at 20 fps and up to 480 px wide. To pick the action yourself, set the start time and length in seconds. Showcast keeps the aspect ratio.

```ts
const result = await stage.finish({
  outDir: 'recordings',
  baseName: 'quick-tour',
  format: 'mp4',
  gifPreview: {
    outputPath: 'docs/media/quick-tour.gif',
    startSeconds: 4,
    durationSeconds: 7,
    width: 800,
  },
});
console.log(`Preview size: ${(result.gifBytes / 1024 ** 2).toFixed(2)} MiB`);
```

Embed it with `![Quick tour](docs/media/quick-tour.gif)`. The result includes `gifPath` and `gifBytes`. With the preview off, these are `null` and `0`.

| What you see | What to change |
| --- | --- |
| The loop is too large to embed | For a 5 MiB target, start with 7–15 seconds at 20 fps and check `result.gifBytes`. Trim idle time first, then reduce `width` if the text stays readable. |
| The cursor jumps during a glide or zoom | Try `gifPreview.fps: 25` when the recording captured at least 25 fps. The preview accepts whole numbers from 1 to 50. Raising it above the capture rate adds no new motion. |
| Gradients look rough | Install the optional [gifski CLI](https://gif.ski/) and set `gifPreview.encoder` to `'gifski'`. Keep FFmpeg installed to extract frames. If gifski is outside your PATH, set `GIFSKI_PATH` to its executable. |

If the selected encoder fails, the full video, its sidecars, and any previous GIF at the destination are already safe on disk.


### Keep test recordings temporary

Put the recording and its assertions inside `withTemporaryRecording`. It creates a unique directory and removes it when your callback returns or throws. Pass an existing or new parent directory as the optional second argument to choose where test files live.

```ts
import assert from 'node:assert/strict';
import { withTemporaryRecording } from 'showcast';

await withTemporaryRecording(async (outDir) => {
  const result = await stage.finish({ outDir, gifPreview: true });
  assert.ok(result.gifBytes > 0);
});
```

To keep a GIF, set `gifPreview.outputPath` to a file outside the temporary directory. Relative paths start at the process working directory. Showcast creates missing parent directories and replaces the previous GIF at that path only after encoding succeeds.

### Configure CI previews

Showcast CI links the room-planner preview in the job summary. By default it uploads `quick-tour.gif` as a single-file Actions artifact. To use this action in your own repository, follow the [preview setup for consuming repos](../../skills/showcast/references/ci-previews.md). Set these repository variables under **Settings → Secrets and variables → Actions → Variables**.

| Variable | Default | What you can change |
| --- | --- | --- |
| `SHOWCAST_CI_PREVIEWS` | Enabled | Set to `false` to skip the GIF export and upload. The demo smoke test still runs. |
| `SHOWCAST_PREVIEW_URL` | Unset | Share this existing HTTPS URL and skip the CI GIF export and upload. Your host controls expiry. |
| `SHOWCAST_PREVIEW_RETENTION_DAYS` | `7` | Positive number of days to keep new preview artifacts, within your repository's retention limit. |
| `SHOWCAST_PREVIEW_WIDTH` | `800` | Maximum room-planner preview width in pixels. |
| `SHOWCAST_PREVIEW_SECONDS` | `7` | Seconds of the room-planner night-mode and lamp interaction. |

To refresh this repository's README preview locally, run the following from the repository root. Set `SHOWCAST_PREVIEW_PATH` to choose another filename. The same width and duration variables work locally.

```sh
SHOWCAST_PREVIEW_PATH=docs/media/quick-tour.gif npm run demo:room-planner -- --smoke
```
