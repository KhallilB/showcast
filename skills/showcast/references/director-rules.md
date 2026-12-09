# Director Rules for Showcast

Follow these rules on every recording so your walkthrough reads like a calm, human-directed product tour rather than a frantic bot run.

## 1. Resolution, breakpoint, and pacing selection
- **Match resolution to destination:** Default to `'1080p'` (`1920×1080`) for READMEs and docs, `'1440p'` (`2560×1440`) for dense developer dashboards, `'720p'` (`1280×720`) for compact PR attachments, and `'vertical-1080p'` (`1080×1920`) with `breakpoint: 'mobile'` for `9:16` vertical demos.
- **Trigger real responsive `@media` queries:** Set `breakpoint: 'mobile'` (`390×844`) or `'tablet'` (`768×1024`) instead of shrinking the outer video resolution when testing responsive layouts.
- **Scale pacing during capture, never post-hoc:** Use `pace: 'brisk'` (`1.25×`) or `'fast'` (`1.5×`) rather than speeding up the exported MP4 afterwards so music pitch stays natural and `.vtt` cues remain exact.

## 2. Camera and cursor discipline
- **One continuous session:** Never call `page.goto()` mid-video. Load `createStudioStage` once with an `openingCard`, let the app finish loading behind the title card, call `hideCard()`, and navigate strictly through real UI clicks.
- **Reset zoom before crossing the screen:** Call `await stage.zoomReset()` before clicking top navigation or controls outside the zoomed area. Clicking off-screen elements while zoomed forces jarring scroll jumps.
- **Keep zoom between `1.32×` and `1.75×`:** Below `1.3×` looks like an accidental nudge; above `1.78×` crowds out surrounding context.
- **Tall containers frame their top:** `stage.zoomTo()` clips the target to the visible app area and, when it still overflows the zoomed view, anchors on its top-left edge. Passing a multi-screen `<article>` opens on its heading; target the heading itself to center it.
- **Clicking inside `<canvas>` / WebGL scenes:** Use `stage.glideAndClick(locator)` for DOM elements and `stage.clickInAppAt(appX, appY)` for coordinates inside an iframe-hosted `<canvas>` (compensates automatically for both device `fitScale` and active camera zoom).
- **Type at human speed:** Always use `await stage.typeText(locator, text)` (`pressSequentially`). Never use `.fill()` on camera—instant text insertion flashes selection highlights.

## 3. Caption and title-card writing
- **Label plus line:** Pass `label` with 2–4 plain words naming what is on screen (`Zoom`, `Typing`, `Click while zoomed`). Keep the line to one idea in `≤ 50` characters.
- **Simple words:** Write the way you would explain it to a colleague. Use short, everyday words. No slogans, wordplay or punchy phrasing unless the user asks for it.
- **One highlight:** Wrap the one number or result that matters in `**…**`. Never more than one.
- **Say what happened, not how:** "The payment step takes **528 ms**", not "The readout: 528 ms, 3.8× its baseline".
- **No hype or robotic punctuation:** No em-dashes, exclamation marks, ticket IDs, raw file paths, or filler (`seamlessly`, `supercharge`, `magic`).
- **Reading time is automatic:** `narrate` holds each caption at least as long as it takes to read (about 17 characters a second), even at `brisk`. If a beat drags, shorten the line.
- **Distinct closing card:** Give it a different headline and a command or URL pill so looping players have a clear ending.

## 4. Fidelity, encoding, and audio
- **Wait for real paint readiness:** Wait for fonts, headings, and canvases to finish painting behind the opening card before calling `hideCard()`.
- **Deferred keyframes avoid live stalls:** In `direct-gpu` mode, `captureKeyframe()` queues timestamps and extracts PNG stills from the recorded master after the take finishes so live animations never stutter.
- **Keep the chrome URL pill informative:** Update `stage.setUrl('localhost:4173/settings · Team Permissions')` on major view changes so viewers always have context.
- **Subtle audio & auto-scaled bitrate:** Keep `audioGain` between `0.12` and `0.18` (generated `music: { style, seed }`, or your own track via `audioPath`). Default `videoBitsPerSecond` scales automatically with `width × height × fps`.
