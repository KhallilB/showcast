import type { BoundingBox, CameraState, ViewportBounds } from './types.ts';

interface AxisSpan {
  start: number;
  size: number;
}

/**
 * Undoes any active CSS camera transform (and device-frame fitScale) on `targetBox`,
 * clips to the visible app area, and frames oversized spans from their top-left edge.
 */
export function computeZoomTransform(
  targetBox: BoundingBox,
  viewport: ViewportBounds,
  currentCamera: CameraState,
  targetScale = 1.6,
): CameraState {
  const fitScale = viewport.fitScale && viewport.fitScale > 0 ? viewport.fitScale : 1;
  const unscaledWidth = viewport.width / fitScale;
  const unscaledHeight = viewport.height / fitScale;

  const worldX = toWorldSpan(
    (targetBox.x - viewport.left) / fitScale,
    targetBox.width / fitScale,
    currentCamera.translateX,
    currentCamera.scale,
  );
  const worldY = toWorldSpan(
    (targetBox.y - viewport.top) / fitScale,
    targetBox.height / fitScale,
    currentCamera.translateY,
    currentCamera.scale,
  );

  const unclampedX = frameAxis(clipSpan(worldX, unscaledWidth), unscaledWidth, targetScale);
  const unclampedY = frameAxis(clipSpan(worldY, unscaledHeight), unscaledHeight, targetScale);

  const minTranslateX = unscaledWidth - unscaledWidth * targetScale;
  const minTranslateY = unscaledHeight - unscaledHeight * targetScale;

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

// Maps an iframe point to stage pixels under the live camera and device-frame fitScale.
export function appPointToStage(
  appPoint: { x: number; y: number },
  viewport: ViewportBounds,
  camera: CameraState,
): { x: number; y: number } {
  const fitScale = viewport.fitScale && viewport.fitScale > 0 ? viewport.fitScale : 1;
  return {
    x: viewport.left + (camera.translateX + appPoint.x * camera.scale) * fitScale,
    y: viewport.top + (camera.translateY + appPoint.y * camera.scale) * fitScale,
  };
}
