import type { BoundingBox, CameraState, ViewportBounds } from './types.ts';

interface AxisSpan {
  start: number;
  size: number;
}

/**
 * Undoes any active CSS camera transform on `targetBox`, clips it to the app's visible area,
 * then frames it and clamps translation so the camera never reveals empty space past the viewport.
 */
export function computeZoomTransform(
  targetBox: BoundingBox,
  viewport: ViewportBounds,
  currentCamera: CameraState,
  targetScale = 1.6,
): CameraState {
  const worldX = toWorldSpan(
    targetBox.x - viewport.left,
    targetBox.width,
    currentCamera.translateX,
    currentCamera.scale,
  );
  const worldY = toWorldSpan(
    targetBox.y - viewport.top,
    targetBox.height,
    currentCamera.translateY,
    currentCamera.scale,
  );

  const unclampedX = frameAxis(clipSpan(worldX, viewport.width), viewport.width, targetScale);
  const unclampedY = frameAxis(clipSpan(worldY, viewport.height), viewport.height, targetScale);

  const minTranslateX = viewport.width - viewport.width * targetScale;
  const minTranslateY = viewport.height - viewport.height * targetScale;

  return {
    translateX: Math.min(0, Math.max(minTranslateX, unclampedX)),
    translateY: Math.min(0, Math.max(minTranslateY, unclampedY)),
    scale: targetScale,
  };
}

function toWorldSpan(
  screenOffset: number,
  screenSize: number,
  translate: number,
  scale: number,
): AxisSpan {
  return { start: (screenOffset - translate) / scale, size: screenSize / scale };
}

// A target scrolled fully out of the app keeps its unclipped span so the clamp still pans toward it.
function clipSpan(span: AxisSpan, viewportSize: number): AxisSpan {
  const start = Math.max(0, span.start);
  const end = Math.min(viewportSize, span.start + span.size);
  return end > start ? { start, size: end - start } : span;
}

// Centers spans that fit the zoomed view; anchors oversized spans at their start so headings stay in frame.
function frameAxis(span: AxisSpan, viewportSize: number, targetScale: number): number {
  const fitsZoomedView = span.size <= viewportSize / targetScale;
  return fitsZoomedView
    ? viewportSize / 2 - (span.start + span.size / 2) * targetScale
    : -span.start * targetScale;
}
