# Walkthrough Studio — Agent & Contributor Guide

Walkthrough Studio is a zero-runtime-dependency TypeScript library (`dependencies: {}`) and installable AI coding-agent skill (`skills/walkthrough-studio/`) for recording deterministic product walkthrough videos with Playwright.

## Architecture & Boundaries

- **`src/domain/` (pure logic, zero I/O):** Camera inverse-transform math (`camera.ts`), WebVTT & Markdown formatters (`captions.ts`), frame-header filtering (`headers.ts`), Studio HTML shell (`stage-html.ts`), and shared types (`types.ts`). Enforced by `biome.json` (`noRestrictedImports` forbids Node built-ins, runtime modules, and Playwright in `src/domain/`).
- **`src/runtime/` (Playwright & encoding):** FFmpeg discovery and encoder probing (`ffmpeg.ts`), dual WebM/MP4 muxing with Chromium `MediaRecorder` + `avconvert` fallback (`muxer.ts`), and the Playwright stage controller (`create-studio-stage.ts`).
- **`skills/walkthrough-studio/`:** Portable `SKILL.md`, `references/director-rules.md`, and CC0 soundtrack asset (`assets/city-sunshine-cc0.mp3`).
- **`examples/field-almanac/`:** Standalone generic 3D procedural book demo (`The Coastal Field Almanac`) built with Three.js and recorded via `record-walkthrough.ts`.

## Verification Commands

```bash
npm run lint         # Biome formatting + domain boundary check
npm run typecheck    # TypeScript strict check
npm run build        # Compile ESM + .d.ts into dist/
npm run test:unit    # Fast pure unit tests
npm run test:smoke   # End-to-end headless Playwright recording smoke test
npm run check        # Full lint + typecheck + build + unit + smoke suite
npm run demo         # Build and record the 3D Coastal Field Almanac walkthrough
```

## Code & Comment Style

- Use clear, self-explanatory variable names (`cameraState`, `viewportBounds`, `targetScale`, `audioBase64`).
- Keep inline comments to 1 line and doc comments to 3 lines max. Explain *why* a non-obvious constraint or tradeoff exists—never narrate obvious code.
