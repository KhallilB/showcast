# Showcast

Record smooth `60fps`, captioned product walkthrough videos from your real running web app across `720p`, `1080p`, `1440p`, and responsive mobile/tablet/desktop breakpoints using Playwright and TypeScript. Showcast frames your localhost app with GPU-composited camera pan and zoom, an animated cursor with click ripples, opening and closing title cards, soft background music, and a dedicated lower caption bar that never covers your UI.

You don't need voiceover API keys, cloud accounts, or a React video bundler, and `package.json` ships with **zero runtime dependencies**.

![Showcast recording of the Plot room planner](https://raw.githubusercontent.com/KhallilB/showcast/ab1ba989a4b78389726da8e63e47476290ed4bcf/docs/media/quick-tour.gif)

## Default recording outputs

| Output file | Format | Why it's included |
| --- | --- | --- |
| `walkthrough.mp4` | H.264 (`+faststart`, up to Level `5.2`) + AAC | Ready for Safari, iOS, QuickTime, and social embeds up to `1440p @ 60fps`. |
| `walkthrough.webm` | VP9 + Opus | Compact playback for Chrome, Firefox, Edge, and documentation sites. |
| `walkthrough.vtt` | WebVTT captions | Frame-accurate `<track kind="captions">` subtitles for accessibility. |
| `demo-script.md` | Markdown table | Timestamped narration table (`MM:SS–MM:SS`), resolution, breakpoint, FPS, and pace specs. |
| `keyframes/*.png` | Beat stills | Per-beat PNG frames extracted post-take so you or your AI agent catch UI bugs without stalling live capture. |

---

## Quick Start

### Option A — Use with your AI coding agent (Claude Code, Codex, Cursor, Gemini)

Install the bundled `showcast` skill in one command, then ask your coding agent to record a walkthrough of any local web app:

```bash
npx skills add KhallilB/showcast
```

The skill teaches your agent how to boot your app deterministically, pick the right resolution and responsive breakpoint, drive Playwright through `createStudioStage`, and inspect every keyframe screenshot for clipped UI or console errors before delivering the video.

### Option B — Script your own app in TypeScript

Once the first stable release is on npm, install the prebuilt package:

```bash
npm install -D showcast
```

Reuse your project's Playwright and installed Chrome. The [setup guide](docs/guides/setup.md#3-use-in-your-own-repository) covers the pre-release Git install, projects without Playwright, and the Chromium fallback.

Import `chromium` from the Playwright package your project uses. This example uses `playwright`:

```ts
import path from 'node:path';
import { chromium } from 'playwright';
import { createStudioStage } from 'showcast';

const outDir = path.resolve('demo-output');

const stage = await createStudioStage(chromium, {
  appUrl: 'http://127.0.0.1:3000/',
  title: 'My App Walkthrough',
  urlLabel: 'localhost:3000 · My App',
  resolution: '1080p', // '720p' | '900p' | '1080p' | '1440p' | 'vertical-1080p' | 'square-1080p'
  breakpoint: 'fill',  // or 'mobile' (390x844), 'tablet' (768x1024), 'laptop' (1280x800), 'desktop' (1440x900)
  fps: 60,             // 24 | 30 | 60
  pace: 'brisk',       // 'calm' (0.85x) | 'normal' (1.0x) | 'brisk' (1.25x) | 'fast' (1.5x)
  openingCard: {
    eyebrow: 'Local-first · TypeScript',
    title: 'My App',
    subtitle: 'See your whole workflow in under a minute.',
  },
});

await stage.app.getByRole('main').waitFor();
await stage.sleep(1400);
await stage.hideCard();

await stage.narrate('The dashboard shows **4** items waiting for review.', 3400, {
  label: 'Live app',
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

await stage.finish({ outDir }); // format defaults to both MP4 and WebM
```

---

For a single video, use `await stage.finish({ outDir, format: 'mp4' })` or select `'webm'`. Both presets keep captions, the demo script, and any requested keyframes.

For a looping README or issue preview, add `gifPreview: true` to export the first two seconds at 20 fps and up to 480 px wide. Set `gifPreview.fps` to tune motion and file size. FFmpeg is the default GIF encoder. For higher quality, install the optional gifski CLI and set `gifPreview.encoder` to `'gifski'`. Both encoders require a full FFmpeg installation.

```ts
await stage.finish({
  outDir,
  format: 'mp4',
  gifPreview: { outputPath: 'docs/media/quick-tour.gif', durationSeconds: 3, width: 640 },
});
```

Share an existing HTTPS preview or a local recording from CI with one [GitHub Actions step](skills/showcast/references/ci-previews.md). A local GIF, MP4, or WebM expires after seven days by default.

## Resolutions, Breakpoints & Pacing Presets

| Preset Group | Built-in Values | What It Does |
| --- | --- | --- |
| **`resolution`** | `'720p'` (`1280×720`), `'900p'` (`1600×900`), `'1080p'` (`1920×1080`), `'1440p'` (`2560×1440`), `'vertical-1080p'` (`1080×1920`), `'square-1080p'` (`1080×1080`) | Sets output video dimensions, aspect ratio, H.264 profile level (up to `5.2`), smart DPR cap, and default bitrate. |
| **`breakpoint`** | `'fill'` *(default)*, `'mobile-sm'` (`375×667`), `'mobile'` (`390×844`), `'tablet'` (`768×1024`), `'tablet-landscape'` (`1024×768`), `'laptop'` (`1280×800`), `'desktop'` (`1440×900`), `'desktop-wide'` (`1920×1080`), or `{ width, height }` | Locks the inner `<iframe>` layout size so real CSS `@media` queries fire, auto-fits the device bezel inside any output resolution, and switches between desktop/tablet/mobile chrome. |
| **`fps`** | `24`, `30`, `60` *(default `60`)* | Controls GPU tab capture frame rate and FFmpeg fallback output rate. |
| **`pace` / `speed`** | `'calm'` (`0.85×`), `'normal'` (`1.0×`), `'brisk'` (`1.25×`), `'fast'` (`1.5×`), or numeric `speed` (`0.25–3.0`) | Scales camera/cursor transitions, typing cadence, and caption holds during recording so audio stays at natural `1.0×` pitch and `.vtt` cues stay exact. |

---

## How It Works

```mermaid
flowchart LR
  App["Your Local Web App<br/>(Any Responsive Breakpoint)"] --> Frame["Showcast Device Stage<br/>720p / 1080p / 1440p / 9:16"]
  Frame --> Overlay["GPU Camera Zoom + SVG Cursor<br/>+ 108px Lower Caption Bar"]
  Audio["Optional Generated Score or Own Track<br/>WebAudio S-Curve Fades"] --> Capture["Single-Pass 24/30/60fps Tab Capture<br/>(or Screencast Fallback in CI)"]
  Overlay --> Capture
  Capture --> Bundle["walkthrough.mp4 + .webm<br/>+ walkthrough.vtt + keyframes"]
```

- **Locked 60fps up to 1440p:** Captures the live GPU-composited tab directly (`direct-gpu`) using H.264 High Profile Level `5.2` (`avc1.640034`), falling back automatically to `recordVideo` on stripped CI headless shells.
- **True responsive breakpoints:** Frame a `390×844` mobile sheet inside a `1080p` landscape tour or a `1080×1920` vertical Reel while keeping zoom and click math pixel-accurate.
- **Zero mid-take screenshot freezes:** Keyframes are timestamped during the take and extracted offline after recording stops so `page.screenshot()` never stalls live animations.
- **Works out of the box on macOS:** Uses `ffmpeg` when installed, or Chrome's hardware `MediaRecorder` plus Apple's `/usr/bin/avconvert` so you get fast-start Safari `.mp4` files with zero extra installs.

---

## Documentation

- [**Setup Guide**](./docs/guides/setup.md) — Prerequisites, OS encoding details, and installing the AI agent skill across Claude Code, Codex, and Cursor.
- [**Usage Guide**](https://github.com/KhallilB/showcast/blob/HEAD/docs/guides/usage.md) — Full TypeScript API reference, resolution/breakpoint/pacing presets, camera & cursor helpers, `<canvas>` clicks, and `onRoute` API mocking.
- [**Director Guide**](https://github.com/KhallilB/showcast/blob/HEAD/docs/guides/directing.md) — Practical rules for human pacing, framing tall scrollable containers, plain-English captions, and keyframe QA.
- [**Contributing**](https://github.com/KhallilB/showcast/blob/HEAD/CONTRIBUTING.md) — Local development, domain boundary checks, and test commands.

## License

[MIT](./LICENSE)
