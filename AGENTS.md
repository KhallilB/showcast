# Showcast — Agent & Contributor Guide

Showcast is a zero-runtime-dependency TypeScript library (`dependencies: {}`) and installable AI coding-agent skill (`skills/showcast/`) for recording smooth `24`/`30`/`60fps`, deterministic product walkthrough videos across `720p`, `1080p`, `1440p`, and responsive device breakpoints with Playwright.

## Architecture & Boundaries

```
src/
  index.ts                  Public API barrel. Every export goes through here; nothing else is public.
  domain/                   Pure logic, zero I/O.
    camera.ts               fitScale-aware zoom/pan inverse-transform math
    captions.ts             WebVTT + demo-script Markdown formatters
    cursor-motion.ts        Humanlike cursor glide planning
    headers.ts              Frame-blocking header filtering
    presets.ts              Resolution, breakpoint, fps and pacing presets
    random.ts               Seeded random shared by cursor and score
    score.ts                Generated music: styles and seeded variations as note events
    types.ts                Shared types
  shell/                    The in-browser Showcast page, built as strings. Pure, zero I/O.
    bridge.ts               window.__showcast contract shared by shell and runtime
    build-shell-html.ts     Page markup and options
    shell-styles.ts         Page CSS
    shell-script.ts         In-page camera, cursor, caption, capture and audio code
  runtime/                  Node + Playwright side.
    audio/
      render-score.ts         Renders a score plan to a cached WAV in Chromium
    stage/
      create-studio-stage.ts  Wires options into the StudioStage API (camera, cursor, narration)
      launch-browser.ts       Chromium launch with GPU tab-capture flags
      route-handler.ts        Request interception, shell/audio serving, iframe header stripping
      finish-recording.ts     finish(): stop capture, encode, write .vtt and demo-script.md
      types.ts                Public stage option and API types
    encoding/
      ffmpeg.ts               FFmpeg discovery and encoder probing
      encoder-commands.ts     FFmpeg/avconvert commands: fast-start, keyframes
      browser-file-transfer.ts  Node <-> page byte streaming for large blobs
      direct-capture.ts       Output path for direct GPU tab capture
      screencast.ts           Output path for the CI screencast fallback
test/
  unit/<module>.test.ts     One file per src module, fast and pure
  smoke/record.test.ts      End-to-end headless recordings
docs/
  guides/                   setup.md, usage.md, directing.md
  specs/                    Local design specs (gitignored, not published)
skills/showcast/            Portable SKILL.md and references/director-rules.md (no bundled audio)
```

- **Dependency direction:** `runtime → shell → domain`. `domain/` and `shell/` cannot import `node:*`, Playwright, or `runtime/`, and `domain/` cannot import `shell/`. `biome.json` enforces this (`noRestrictedImports`).
- **Where new code goes:** pure math, formatting or presets → `domain/`. Anything that runs inside the shell page → `shell/`. Anything that needs Node or Playwright → `runtime/stage/` (driving the page) or `runtime/encoding/` (producing files).
- **Public API:** export from `src/index.ts` only. Internal module paths may move freely; the `exports` map hides them.
- **Tests:** add `test/unit/<module>.test.ts` next to the module's name. Playwright behavior goes in `test/smoke/`.
- **Examples:** each demo lives in `examples/<name>/` with `app/`, `serve.ts` and `record.ts`.

## Verification Commands

```bash
npm run lint         # Biome formatting + domain boundary check
npm run typecheck    # TypeScript strict check
npm run build        # Compile ESM + .d.ts into dist/
npm run test:unit    # Fast pure unit tests
npm run test:smoke   # End-to-end headless Playwright recording & mobile-breakpoint smoke tests
npm run check        # Full lint + typecheck + build + unit + smoke suite
```

## Code & Comment Style

- Use clear, self-explanatory variable names (`cameraState`, `viewportBounds`, `fitScale`, `captureMode`, `pendingKeyframes`).
- Keep inline comments to 1 line and doc comments to 3 lines max. Explain *why* a non-obvious constraint or tradeoff exists—never narrate obvious code.
