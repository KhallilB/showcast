# Director Guide — Making Demos Look Human

Most automated product videos fail for predictable reasons: captions cover up the buttons being clicked, the camera zooms into the middle of a giant container and clips the heading, or instant `.fill()` calls flash blue text highlights. These rules keep every recording steady and easy to follow.

## 1. Pick the right resolution, breakpoint, and pace

- **Match output resolution to where the video lives:** Use `'1080p'` (`1920×1080`) for general GitHub READMEs and docs, `'1440p'` (`2560×1440`) when showcasing dense code/tables, `'720p'` (`1280×720`) for lightweight PR attachments, and `'vertical-1080p'` (`1080×1920`) with `breakpoint: 'mobile'` for mobile-first Reels/Shorts.
- **Use `'brisk'` (`1.25×`) for READMEs and `'normal'` (`1.0×`) for tutorials:** Scaling via Showcast's `pace` option speeds up cursor/camera glides and holds during recording without distorting soundtrack pitch or drifting `.vtt` subtitles.

## 2. Frame one clear focal point per beat

- **Stay between `1.35×` and `1.72×` zoom.** Anything under `1.3×` looks like an accidental twitch, and anything past `1.78×` cuts off surrounding UI context.
- **Pull back before crossing the screen.** Call `await stage.zoomReset()` before clicking top navigation tabs or distant sidebars so the viewer sees where you're going.
- **Slice tall scrollable containers.** If you pass a 2,500-pixel-tall `<article>` directly to `stage.zoomTo()`, the camera centers on pixel `1,250`—skipping your heading and clipping sticky left navigation. Grab `boundingBox()` first and pass the top `360px` slice instead:

```ts
const articleBox = await stage.app.locator('article').first().boundingBox();
if (articleBox) {
  await stage.zoomTo(
    { x: articleBox.x, y: articleBox.y, width: articleBox.width, height: 360 },
    1.4,
  );
}
```

## 3. Write plain, grounded captions

- **Describe what's on screen in everyday words.** Aim for one or two short lines (`under 115 characters`) that tell the viewer what just happened and why they care.
- **Cut marketing filler and robotic punctuation.** Skip words like *seamlessly*, *effortlessly*, *supercharge*, or *empower*. Avoid exclamation marks, em-dashes, and raw file paths unless they appear directly in the UI.
- **Hold each caption for `3.0–3.8 seconds` (before `pace` scaling).** Viewers need two seconds to read the line and one second to watch the UI state it points at.
- **Make the opening and closing cards look different.** Many embeds loop automatically. Give your closing card a distinct headline and a concrete command or URL pill so viewers can tell where the video ends.

## 4. Treat keyframe inspection as a bug gate

Pass a `keyframePath` to every `stage.narrate()` call so each beat extracts a PNG still into `keyframes/` after the take finishes (with zero mid-recording screenshot stalls). Always inspect those stills after your first take:

1. **Check the lower cinema bar:** Confirm no dropdown or modal extends outside the rounded device frame, and verify captions sit cleanly in the dark bottom band.
2. **Check `result.errors`:** Showcast records every uncaught `pageerror` and `console.error` from your app. Fix real app errors instead of hiding them.
3. **Check mid-transition timing:** If a keyframe catches a half-faded modal or an empty loading skeleton, add `250–400 ms` of settle time before `narrate()` and re-run the script.
