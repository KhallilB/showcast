# Director Guide — Making Demos Look Human

Most automated product videos fail for predictable reasons: captions cover up the buttons being clicked, the camera zooms into the middle of a giant container and clips the heading, or instant `.fill()` calls flash blue text highlights. These rules keep every recording steady and easy to follow.

## 1. Frame one clear focal point per beat

- **Stay between `1.35×` and `1.72×` zoom.** Anything under `1.3×` looks like an accidental twitch, and anything past `1.78×` cuts off surrounding UI context.
- **Pull back before crossing the screen.** Call `await stage.zoomReset()` before clicking top navigation tabs or distant sidebars so the viewer sees where you're going.
- **Tall containers frame their top automatically.** `stage.zoomTo()` clips the target to the visible part of the app. When that part is still taller or wider than the zoomed view, the camera anchors on its top-left edge instead of its midpoint, so a 2,500-pixel `<article>` opens on its heading. Target the heading itself when you want it centered.

## 2. Write plain, grounded captions

- **Describe what's on screen in everyday words.** Aim for one or two short lines (`under 115 characters`) that tell the viewer what just happened and why they care.
- **Cut marketing filler and robotic punctuation.** Skip words like *seamlessly*, *effortlessly*, *supercharge*, or *empower*. Avoid exclamation marks, em-dashes, and raw file paths unless they appear directly in the UI.
- **Hold each caption for `3.0–3.8 seconds`.** Viewers need two seconds to read the line and one second to watch the UI state it points at.
- **Make the opening and closing cards look different.** Many embeds loop automatically. Give your closing card a distinct headline and a concrete command or URL pill so viewers can tell where the video ends.

## 3. Treat keyframe inspection as a bug gate

Pass a `keyframePath` to every `stage.narrate()` call so each beat extracts a PNG still into `keyframes/` after the take finishes (with zero mid-recording screenshot stalls). Always inspect those stills after your first take:

1. **Check the lower cinema bar:** Confirm no dropdown or modal extends outside the rounded window frame, and verify captions sit cleanly in the dark bottom band.
2. **Check `result.errors`:** Showcast records every uncaught `pageerror` and `console.error` from your app. Fix real app errors instead of hiding them.
3. **Check mid-transition timing:** If a keyframe catches a half-faded modal or an empty loading skeleton, add `250–400 ms` of settle time before `narrate()` and re-run the script.
