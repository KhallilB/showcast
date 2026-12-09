# Director Guide — Making Demos Look Human

Most automated product videos fail for predictable reasons: captions cover up the buttons being clicked, the camera zooms into the middle of a giant container and clips the heading, or instant `.fill()` calls flash blue text highlights. These rules keep every recording steady and easy to follow.

## 1. Pick the right resolution, breakpoint, and pace

- **Match output resolution to where the video lives:** Use `'1080p'` (`1920×1080`) for general GitHub READMEs and docs, `'1440p'` (`2560×1440`) when showcasing dense code/tables, `'720p'` (`1280×720`) for lightweight PR attachments, and `'vertical-1080p'` (`1080×1920`) with `breakpoint: 'mobile'` for mobile-first Reels/Shorts.
- **Use `'brisk'` (`1.25×`) for READMEs and `'normal'` (`1.0×`) for tutorials:** Scaling via Showcast's `pace` option speeds up cursor/camera glides and holds during recording without distorting soundtrack pitch or drifting `.vtt` subtitles.

## 2. Frame one clear focal point per beat

- **Stay between `1.35×` and `1.72×` zoom.** Anything under `1.3×` looks like an accidental twitch, and anything past `1.78×` cuts off surrounding UI context.
- **Pull back before crossing the screen.** Call `await stage.zoomReset()` before clicking top navigation tabs or distant sidebars so the viewer sees where you're going.
- **Tall containers frame their top automatically.** `stage.zoomTo()` clips the target to the visible part of the app. When that part is still taller or wider than the zoomed view, the camera anchors on its top-left edge instead of its midpoint, so a 2,500-pixel `<article>` opens on its heading. Target the heading itself when you want it centered.

## 3. Write plain, grounded captions

- **Give each caption a label and a line.** The `label` is 2–4 plain words naming what is on screen, such as `Zoom` or `Typing`. The line says what just happened in one idea, under about 50 characters.
- **Use simple, everyday words.** Explain it the way you would to a colleague. Skip slogans, wordplay and punchy phrasing unless you want that style.
- **Highlight one value.** Wrap the number or result that matters in `**…**`. It shows in the accent color, and as `<b>` in the `.vtt` file.
- **Cut marketing filler and robotic punctuation.** Skip words like *seamlessly*, *effortlessly*, *supercharge*, or *empower*. Avoid exclamation marks, em-dashes, and raw file paths unless they appear directly in the UI.
- **Let the stage time the reading.** `narrate` holds a caption at least as long as it takes to read, about 17 characters a second, even at a fast `pace`. If a beat feels slow, shorten the line rather than the hold.
- **Make the opening and closing cards look different.** Many embeds loop automatically. Give your closing card a distinct headline and a concrete command or URL pill so viewers can tell where the video ends.

## 4. Treat keyframe inspection as a bug gate

Pass a `keyframePath` to every `stage.narrate()` call so each beat extracts a PNG still into `keyframes/` after the take finishes (with zero mid-recording screenshot stalls). Always inspect those stills after your first take:

1. **Check the lower cinema bar:** Confirm no dropdown or modal extends outside the rounded device frame, and verify captions sit cleanly in the dark bottom band.
2. **Check `result.errors`:** Showcast records every uncaught `pageerror` and `console.error` from your app. Fix real app errors instead of hiding them.
3. **Check mid-transition timing:** If a keyframe catches a half-faded modal or an empty loading skeleton, add `250–400 ms` of settle time before `narrate()` and re-run the script.
