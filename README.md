# Showcast

Record smooth `60fps`, captioned product walkthrough videos from your real running web app using Playwright and TypeScript. Showcast wraps your localhost app in a clean `1600×900` (`2×` Retina) browser stage with GPU-composited camera pan and zoom, an animated cursor with click ripples, opening and closing title cards, soft background music, and a dedicated lower caption bar that never covers your UI.

You don't need voiceover API keys, cloud accounts, or a React video bundler, and `package.json` ships with **zero runtime dependencies**.

![The Coastal Field Almanac — 3D Procedural Book Demo recorded with Showcast](./examples/field-almanac/output/hero-almanac.png)

## What You Get on Every Run

| Output file | Format | Why it's included |
| --- | --- | --- |
| `walkthrough.mp4` | `60fps` H.264 (`+faststart`) + AAC | Ready for Safari, iOS, QuickTime, and social embeds out of the box. |
| `walkthrough.webm` | VP9 + Opus | Compact playback for Chrome, Firefox, Edge, and documentation sites. |
| `walkthrough.vtt` | WebVTT captions | Frame-accurate `<track kind="captions">` subtitles for accessibility. |
| `demo-script.md` | Markdown table | Timestamped narration table (`MM:SS–MM:SS`) and recording specs. |
| `keyframes/*.png` | Beat stills | Exact per-beat PNG frames extracted post-take so you or your AI agent catch UI bugs without stalling live capture. |

---

## Quick Start

### Option A — Use with your AI coding agent (Claude Code, Codex, Cursor, Gemini)

Install the bundled `showcast` skill in one command, then ask your coding agent to record a walkthrough of any local web app:

```bash
npx skills add KhallilB/showcast
```

The skill teaches your agent how to boot your app deterministically, plan a plain-English beat sheet, drive Playwright through `createStudioStage`, and inspect every keyframe screenshot for clipped UI or console errors before delivering the video.

### Option B — Try the included 3D Book Demo locally

Clone this repository and run the standalone **Coastal Field Almanac** demo—an interactive 3D lighthouse keeper's handbook drawn procedurally in Three.js and HTML canvas:

```bash
git clone https://github.com/KhallilB/showcast.git
cd showcast
npm install
npx playwright install chromium
npm run demo
```

In about a minute, you'll find `walkthrough.mp4`, `walkthrough.webm`, `walkthrough.vtt`, `demo-script.md`, and `keyframes/*.png` inside [`examples/field-almanac/output/`](./examples/field-almanac/).

### Option C — Script your own app in TypeScript

Install `showcast` and `playwright` as dev dependencies:

```bash
npm install -D github:KhallilB/showcast playwright
npx playwright install chromium
```

Then drive your local app with `createStudioStage`:

```ts
import path from 'node:path';
import { chromium } from 'playwright';
import { createStudioStage } from 'showcast';

const outDir = path.resolve('demo-output');

const stage = await createStudioStage(chromium, {
  appUrl: 'http://127.0.0.1:3000/',
  title: 'My App Walkthrough',
  urlLabel: 'localhost:3000 · My App',
  openingCard: {
    eyebrow: 'Local-first · TypeScript',
    title: 'My App',
    subtitle: 'See your whole workflow in under a minute.',
  },
});

await stage.app.getByRole('main').waitFor();
await stage.sleep(1400);
await stage.hideCard();

await stage.narrate('Start on the main dashboard to see everything waiting for review.', 3400, {
  keyframePath: path.join(outDir, 'keyframes/01-dashboard.png'),
});

await stage.zoomTo(stage.app.getByRole('heading', { level: 1 }).first(), 1.55);
await stage.zoomReset();
await stage.glideAndClick(stage.app.getByRole('button', { name: 'Approve' }));

await stage.showClosingCard({
  eyebrow: 'Open Source · MIT',
  leadIn: 'Run it locally in one command.',
  title: 'Try it today.',
  command: 'npx my-app',
  keyframePath: path.join(outDir, 'keyframes/99-closing.png'),
});

await stage.finish({ outDir });
```

---

## How It Works

```mermaid
flowchart LR
  App["Your Local Web App<br/>(React, Vue, Svelte, Three.js)"] --> Frame["Showcast Iframe Shell<br/>1600x900 @ 2x Retina DPR"]
  Frame --> Overlay["GPU Camera Zoom + SVG Cursor<br/>+ 108px Lower Caption Bar"]
  Audio["Optional CC0 Soundtrack<br/>WebAudio S-Curve Fades"] --> Capture["Single-Pass 60fps Tab Capture<br/>(or Screencast Fallback in CI)"]
  Overlay --> Capture
  Capture --> Bundle["walkthrough.mp4 + .webm<br/>+ walkthrough.vtt + keyframes"]
```

- **Locked 60fps GPU capture:** Instead of throttling through CDP JPEG screencasts, Showcast captures the live GPU-composited tab directly at `60fps` (`direct-gpu`) with a single hardware encoder, falling back automatically to `recordVideo` on stripped CI headless shells.
- **Zero mid-take screenshot freezes:** Keyframes are timestamped during the take and extracted offline after recording stops so `page.screenshot()` never stalls live CSS or WebGL motion.
- **Captions never cover buttons:** The stage reserves a dedicated `108px` bottom band outside the browser window so two-line captions never collide with footers or dialogs.
- **Works out of the box on macOS:** Uses `ffmpeg` when installed, or Chrome's hardware `MediaRecorder` plus Apple's `/usr/bin/avconvert` so you get fast-start Safari `.mp4` files with zero extra installs.

---

## Documentation

- [**Setup Guide**](./docs/setup.md) — Prerequisites, OS encoding details, and installing the AI agent skill across Claude Code, Codex, and Cursor.
- [**Usage Guide**](./docs/usage-guide.md) — Full TypeScript API reference, camera & cursor helpers, 3D `<canvas>` coordinate clicks, and `onRoute` API mocking.
- [**Director Guide**](./docs/director-guide.md) — Practical rules for human pacing, slicing tall scrollable containers, plain-English captions, and keyframe QA.
- [**3D Coastal Field Almanac Example**](./examples/field-almanac/record-walkthrough.ts) — Complete recording script for the procedural Three.js book demo.
- [**Contributing**](./CONTRIBUTING.md) — Local development, domain boundary checks, and test commands.

## License

[MIT](./LICENSE)
