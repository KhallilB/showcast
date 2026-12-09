import { type CursorPoint, minimumJerk } from './cursor-motion.ts';

export interface TouchSwipe {
  // One touch point per step; the trailing repeats are the hold before release.
  points: CursorPoint[];
  stepMs: number;
}

export interface TouchSwipeOptions {
  durationMs?: number;
  // Resting on the last point zeroes release velocity, so the scroller does not fling.
  holdMs?: number;
  speed?: number;
  // Distance a scroller ignores before it starts tracking; the finger travels this much further.
  slopPx?: number;
}

const TOUCH_STEP_MS = 16;

export function planTouchSwipe(
  from: CursorPoint,
  target: CursorPoint,
  { durationMs = 420, holdMs = 48, speed = 1, slopPx = 0 }: TouchSwipeOptions = {},
): TouchSwipe {
  const distance = Math.hypot(target.x - from.x, target.y - from.y);
  const reach = distance > 0 ? (distance + slopPx) / distance : 1;
  const to = {
    x: from.x + (target.x - from.x) * reach,
    y: from.y + (target.y - from.y) * reach,
  };
  const moveSteps = Math.max(1, Math.ceil(durationMs / speed / TOUCH_STEP_MS));
  const points: CursorPoint[] = [];
  for (let step = 0; step <= moveSteps; step++) {
    const eased = minimumJerk(step / moveSteps);
    points.push({ x: from.x + (to.x - from.x) * eased, y: from.y + (to.y - from.y) * eased });
  }
  points[0] = { ...from };
  points[moveSteps] = { ...to };
  for (let step = 0; step < Math.ceil(holdMs / TOUCH_STEP_MS); step++) points.push({ ...to });
  return { points, stepMs: TOUCH_STEP_MS };
}
