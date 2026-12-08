---
name: showcast
description: "Record deterministic, 24/30/60fps product walkthrough videos (.webm, Safari .mp4, synced .vtt captions, and Markdown beat sheets) across 720p, 1080p, 1440p, and responsive mobile/tablet/desktop breakpoints using Playwright and TypeScript. Use when asked to record a product demo, walkthrough video, feature tour, README or portfolio video, or Screen Studio-style browser recording."
metadata:
  skill_id: showcast
  auto_when:
    - demo-video-recording
    - product-walkthrough
  depends_on: []
---

# Showcast

Use this skill to turn a real running web application into a smooth `24`/`30`/`60fps` product walkthrough video (`720p`, `1080p`, `1440p`, vertical `9:16`, or square `1:1`) across any responsive breakpoint (`mobile` `390×844`, `tablet` `768×1024`, `laptop` `1280×800`, `desktop` `1440×900`, or full-stage `fill`) with animated title/closing cards, GPU-composited camera pan/zoom, an SVG cursor with click ripples, a dedicated `108px` lower cinema caption bar, S-curve background music, and frame-accurate `.vtt` captions.

Read [references/director-rules.md](references/director-rules.md) before writing your recording script.

## 5-Step Recording Workflow

### 1. Start the app deterministically
- Run the target app locally against an offline build, seeded temp repository, or Playwright `onRoute` mocks—never against live production accounts or paid external APIs.
- Listen on a free loopback port (`127.0.0.1:0` or a dedicated local preview port), wait for HTTP `200`, and always close spawned servers inside a `finally` block.
- Keep temporary frames outside the application's source tree unless the user asked to commit them.

### 2. Choose resolution, breakpoint, and pace, then draft a beat sheet (45–90s, 7–12 beats)
- Pick presets matching the target surface:
  - `resolution`: `'1080p'` (default), `'1440p'` (dense code/tables), `'720p'` (lightweight PRs), `'vertical-1080p'` (`9:16`), or `'square-1080p'` (`1:1`).
  - `breakpoint`: `'fill'` (default), `'mobile'`, `'tablet'`, `'laptop'`, `'desktop'`, or `{ width, height }`.
  - `fps`: `60` (default), `30`, or `24`.
  - `pace`: `'brisk'` (`1.25×` for READMEs), `'normal'` (`1.0×`), `'calm'` (`0.85×`), or `'fast'` (`1.5×`).
- Plan one continuous story before recording:
  1. **Opening card (`~2.5s`):** Eyebrow, product name, and one plain sentence naming the problem or hook.
  2. **Product beats (`3.0–3.8s` per caption):** Drive real UI interactions in order. Pair zoomed details (`1.35×–1.72×`) with `zoomReset()` before moving across the screen.
  3. **Closing card (`~3.5s`):** Distinct headline and command or URL pill so looping video players never look duplicated.

### 3. Script the walkthrough with `createStudioStage`
Import `createStudioStage` from `showcast` (or directly from `src/index.ts` when working in a clone) and pass `chromium` from the project's `playwright` or `@playwright/test`:

```ts
import path from 'node:path';
import { chromium } from 'playwright';
import { createStudioStage } from 'showcast';

const stage = await createStudioStage(chromium, {
  appUrl: `http://127.0.0.1:${port}/`,
  title: 'My App Walkthrough',
  urlLabel: `localhost:${port} · My App`,
  resolution: '1080p',
  breakpoint: 'fill', // or 'mobile' | 'tablet' | 'laptop' | 'desktop'
  fps: 60,
  pace: 'brisk',
  audioPath: path.resolve('skills/showcast/assets/city-sunshine-cc0.mp3'),
  openingCard: {
    eyebrow: 'Local-first · TypeScript',
    title: 'My App',
    subtitle: 'One clear sentence explaining what you are about to see.',
  },
});

await stage.app.getByRole('main').waitFor({ timeout: 15_000 });
await stage.sleep(1200);
await stage.captureKeyframe(`${outDir}/keyframes/00-opening.png`);
await stage.sleep(1200);
await stage.hideCard();

await stage.narrate('Plain-English caption describing what is happening on screen.', 3400, {
  keyframePath: `${outDir}/keyframes/01-overview.png`,
});

await stage.zoomTo(stage.app.getByRole('heading', { level: 1 }).first(), 1.55);
await stage.zoomReset();
await stage.glideAndClick(stage.app.getByRole('button', { name: 'Inspect' }));

await stage.showClosingCard({
  eyebrow: 'Open source · MIT License',
  leadIn: 'Try it locally in one command.',
  title: 'Ship clear demos.',
  command: 'npx my-app',
  keyframePath: `${outDir}/keyframes/99-closing.png`,
});

const result = await stage.finish({
  outDir,
  musicCredit: '"City Sunshine" by Kevin MacLeod (CC0 1.0 Public Domain)',
});
```

### 4. Inspect every keyframe (mandatory QA gate)
Do **not** skip this step. After the first pass finishes, view **every** PNG in `keyframes/` and check `result.errors`:
- **Zero overlap:** Captions sit inside the bottom `108px` cinema reserve and never cover buttons or device borders.
- **Zero visual bugs:** No blank canvases, no mid-frame spinners, no clipped sidebars or dropdowns, sharp text/graphics under zoom, and `result.errors` is empty.
- **Fix and re-shoot:** If any frame clips text, lands off-center, or catches a layout bug, fix the timing, zoom box, or CSS and re-record before finishing.

### 5. Verify outputs and process cleanup
Confirm all four files exist and are non-empty in `outDir` (`walkthrough.webm`, `walkthrough.mp4`, `walkthrough.vtt`, `demo-script.md`) and verify no preview server processes were left running.
