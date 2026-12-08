import type { BoundingBox, CameraState, ViewportBounds } from './types.ts';

/**
 * Undoes any active CSS camera transform on `targetBox` before computing the next zoom,
 * then clamps translation so the camera never reveals empty space past the app viewport.
 */
export function computeZoomTransform(
  targetBox: BoundingBox,
  viewport: ViewportBounds,
  currentCamera: CameraState,
  targetScale = 1.6,
): CameraState {
  const centerScreenX = targetBox.x + targetBox.width / 2;
  const centerScreenY = targetBox.y + targetBox.height / 2;

  const worldCenterX =
    (centerScreenX - viewport.left - currentCamera.translateX) / currentCamera.scale;
  const worldCenterY =
    (centerScreenY - viewport.top - currentCamera.translateY) / currentCamera.scale;

  const unclampedX = viewport.width / 2 - worldCenterX * targetScale;
  const unclampedY = viewport.height / 2 - worldCenterY * targetScale;

  const minTranslateX = viewport.width - viewport.width * targetScale;
  const minTranslateY = viewport.height - viewport.height * targetScale;

  return {
    translateX: Math.min(0, Math.max(minTranslateX, unclampedX)),
    translateY: Math.min(0, Math.max(minTranslateY, unclampedY)),
    scale: targetScale,
  };
}
