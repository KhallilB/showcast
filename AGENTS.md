# Showcast — Agent & Contributor Guide

Showcast is a zero-runtime-dependency TypeScript library (`dependencies: {}`) and installable AI coding-agent skill (`skills/showcast/`) for recording smooth `24`/`30`/`60fps`, deterministic product walkthrough videos across `720p`, `1080p`, `1440p`, and responsive device breakpoints with Playwright.

## Architecture & Boundaries

- **`src/domain/` (pure logic, zero I/O):** Resolution, breakpoint, and pacing presets (`presets.ts`), `fitScale`-aware camera inverse-transform math (`camera.ts`), WebVTT & Markdown formatters (`captions.ts`), frame-header filtering (`headers.ts`), Showcast HTML shell with direct GPU tab capture (`stage-html.ts`), and shared types (`types.ts`). Enforced by `biome.json` (`noRestrictedImports` forbids Node built-ins, runtime modules, and Playwright in `src/domain/`).
- **`src/runtime/` (Playwright & encoding):** FFmpeg discovery and encoder probing (`ffmpeg.ts`), post-take MP4 fast-start, offline keyframe extraction, and dual WebM/MP4 encoding (`muxer.ts`), and the Playwright stage controller with automatic CI screencast fallback (`create-studio-stage.ts`).
- **`skills/showcast/`:** Portable `SKILL.md`, `references/director-rules.md`, and CC0 soundtrack asset (`assets/city-sunshine-cc0.mp3`).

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
