# Director Rules for Showcast

Follow these rules on every recording so your walkthrough reads like a calm, human-directed product tour rather than a frantic bot run.

## 1. Camera and cursor discipline
- **One continuous session:** Never call `page.goto()` mid-video. Load `createStudioStage` once with an `openingCard`, let the app finish loading behind the title card, call `hideCard()`, and navigate strictly through real UI clicks.
- **Reset zoom before crossing the screen:** Call `await stage.zoomReset()` before clicking top navigation or controls outside the zoomed area. Clicking off-screen elements while zoomed forces jarring scroll jumps.
- **Keep zoom between `1.32×` and `1.75×`:** Below `1.3×` looks like an accidental nudge; above `1.78×` crowds out surrounding context.
- **Slice tall containers before zooming:** Never pass a multi-screen `<article>` or long scrollable wrapper directly to `stage.zoomTo()`, because aiming at its vertical midpoint scrolls past the heading and can clip sticky left columns. Measure `boundingBox()` and pass a bounded top slice (`{ x: box.x, y: box.y, width: box.width, height: 360 }`) or target the heading + first paragraph.
- **Clicking inside 3D / `<canvas>` scenes:** Use `stage.glideAndClick(locator)` for DOM elements and `stage.clickInAppAt(appX, appY)` for coordinates inside an iframe-hosted WebGL `<canvas>`.
- **Type at human speed:** Always use `await stage.typeText(locator, text)` (`pressSequentially`). Never use `.fill()` on camera—instant text insertion flashes selection highlights.

## 2. Caption and title-card writing
- **Plain, direct English:** Keep each caption to 1–2 short lines (`≤ 115` characters) naming what is visibly happening and why it matters.
- **Skip hype and robotic punctuation:** No em-dashes (`—`), no exclamation marks, no internal ticket IDs or raw file paths unless shown on screen, and no marketing filler (`seamlessly`, `effortlessly`, `supercharge`, `empower`, `magic`, `next-gen`).
- **Distinct opening and closing cards:** Give the closing card a different headline and a concrete command or URL pill so looping players have a clear ending.
- **Comfortable reading pace:** Hold each caption for `3,000–3,800 ms`.

## 3. Fidelity, encoding, and audio
- **Wait for real paint readiness:** Wait for fonts, headings, and WebGL canvases to finish painting behind the opening card before calling `hideCard()`.
- **Deferred keyframes avoid live stalls:** In `direct-gpu` mode, `captureKeyframe()` queues timestamps and extracts PNG stills from the recorded 60fps master after the take finishes so live animations never stutter.
- **Keep the chrome URL pill informative:** Update `stage.setUrl('localhost:4173/settings · Team Permissions')` on major view changes so viewers always have context.
- **Subtle audio & crisp bitrate:** Keep `audioGain` between `0.12` and `0.18` (bundled CC0 track: `assets/city-sunshine-cc0.mp3`). Default `videoBitsPerSecond` (`4.5 Mbps`) keeps 60fps `1600×900` videos crisp and compact.
