# Spec: capability demo suite (replaces `examples/field-almanac`)

Status: draft, validated against `src/` at `61f0ae5`.

## Goal

Replace the Three.js almanac with three small, dependency-free demo apps. Each one exercises a distinct slice of the Showcast API end to end and records a short take that can be linked from the README.

## Decisions

1. Ship three demos: `room-planner`, `api-monitor`, `trail-guide`. `beat-pad` waits for a spike on capturing app audio (see "Deferred").
2. Keep WebGL coverage. `room-planner` renders its light cones with a small raw WebGL shader (no Three.js). It is the only demo that exercises the ANGLE/Metal GPU path that `createStudioStage` launches Chromium for.
3. App code stays TypeScript and no bundler is needed. Each demo's `serve.ts` strips types on request with `node:module` `stripTypeScriptTypes`. This needs Node ≥ 22.13 for the examples only. The library keeps `>=22.6.0`.
4. Make live data deterministic. Charts and furniture positions come from a seeded PRNG, so two takes match frame for frame.
5. Done: `computeZoomTransform` now clips the target to the visible app area and anchors oversized targets on their top-left edge. `trail-guide` proves the fix end to end instead of demonstrating a workaround.

## Validated capability map

| Capability | Exists today | Owner demo | Notes |
|---|---|---|---|
| `clickInAppAt` at 1.0× and while zoomed | yes, no test | room-planner | Highest-value item. Inverse math is only covered by eye today. |
| Raw WebGL + Canvas2D at 60fps | yes | room-planner | Replaces the almanac's WebGL coverage. |
| Bottom app UI vs 108px caption bar | yes, by layout | room-planner | The app window ends 108px above the bottom by padding, and a unit test already asserts it. The demo is a visual check only. |
| `glideAndClick` + `typeText` | yes | api-monitor | `typeText` already uses `pressSequentially`. |
| Chained `zoomTo(A)` → `zoomTo(B)` | yes, unit-tested | api-monitor | First end-to-end proof. |
| Frame-blocking headers + `onRoute` | yes, smoke-tested (XFO only) | api-monitor | The demo must also handle the document request itself through `helpers.allowStudioIframe(route, transformHtml)`. That is the untested seam. Mocking an API alone is trivial. |
| Async content before keyframes | pattern, not an API | api-monitor | Use `locator.waitFor()` on the loaded waterfall, then `narrate(..., { keyframePath, settleMs })`. There is no `stage.waitFor`. |
| No soundtrack (`audioPath: null`) | yes, default | api-monitor | |
| Tall container zoom | yes, unit-tested | trail-guide | Pass the whole `<article>`; no manual slice. |
| `zoomReset` before sticky-nav click | yes, rule only | trail-guide | While zoomed, the sticky nav sits outside the clipped camera viewport. |
| Smooth in-app scroll | **no API** | trail-guide | Use `appFrame().evaluate(el.scrollTo({ behavior: 'smooth' }))` for now. Add `stage.scrollTo` only if the demo script turns out ugly. |
| SPA routes + `setUrl` | yes | trail-guide | `setUrl` only changes the URL pill text. |
| Theme | yes | all | The default `windowBackground` is already light (`#f8fafc`). The dark demos are the ones that exercise a non-default theme. |

## Corrections to the original proposal

- **"2× Retina sharpness" in the output: false.** Direct capture asks for at most `width × height` (`stage-html.ts`), so the video is 1600×900. `deviceScaleFactor: 2` only makes the browser render at 2× before the capture scales it down. Call it "supersampled", not "Retina".
- **"Strict CSP" survives: false.** `stripFrameBlockingHeaders` drops the whole CSP header, not just `frame-ancestors`. The demo proves the header is removed, not that the app works under CSP.
- **Dropdown clipping against the window frame:** an app popover cannot leave its iframe, so any clipping comes from the app itself. Drop this claim.
- **"~1,900 lines":** about 2,650 lines of source in `examples/field-almanac`.
- **"Zero A/V sync drift":** unverified. Nothing in the repo measures it.

## Deferred: `beat-pad` / `audioSource: 'app'`

Today `getDisplayMedia` runs with `audio: false`. Music comes from a separate `AudioContext` graph in the shell, which is recorded and then muxed. Capturing app audio is a new feature and needs a 1-day spike that answers two questions:

1. Can the shell hook the same-origin iframe's `AudioContext` destination into its own mixer? The shell is served at `${appOrigin}/__showcast`, so it is same-origin with the app. That route would work in both capture modes. [likely]
2. Does headless tab-capture audio work? It would cover `direct-gpu` only, and `screencast-fallback` (Linux CI) has no audio path at all. [unverified]

Build `beat-pad` only if the first approach works in both modes and measured drift is under one frame (16.7 ms) over 60 s.

## Repository cleanup

- Delete `examples/field-almanac/`. Remove `three`, `@types/three`, `@fontsource/*` and `esbuild`.
- Update every reference: `package.json` scripts, `.gitignore` lines 3–6, `README.md` (hero image and example link), `AGENTS.md`, `docs/setup.md` and the `ci.yml` "Build 3D Almanac demo bundle" step.
- Scripts: `demo` runs room-planner, `demo:all` runs all three, and `demo:<name>` runs one.
- CI typechecks the demos and runs one demo in a short `--smoke` mode. Do not record full takes in CI.
- Fonts: without `@fontsource`, macOS and Linux render different system fonts. Accept this, or vendor one small OFL font as a `.woff2` asset.

## Acceptance

- `npm run check` passes with no Three.js, esbuild or fontsource in the lockfile.
- Each demo produces `.mp4`, `.webm`, `.vtt`, `demo-script.md` and keyframes with `result.errors.length === 0`.
- room-planner: a zoomed `clickInAppAt` toggles the lamp. Assert the app state, not just the pixels.
- api-monitor: no keyframe shows the skeleton. Assert that the waterfall locator is visible before each keyframe.
- trail-guide: `zoomTo(article)` frames the title with no manual slicing. Also add a unit test for the clipped `computeZoomTransform`.
