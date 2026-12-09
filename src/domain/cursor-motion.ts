export interface CursorPoint {
  x: number;
  y: number;
}

export interface CursorGlide {
  // One sample per frame; the first is the origin and the last is exactly the target.
  points: CursorPoint[];
  durationMs: number;
}

export interface CursorGlideOptions {
  seed?: number;
  speed?: number;
  frameMs?: number;
}

const OVERSHOOT_MIN_DISTANCE_PX = 300;
const SETTLE_SHARE = 0.16;

// Minimum-jerk profile: the smooth bell-shaped velocity of a practised hand reaching for a target.
export function minimumJerk(progress: number): number {
  const t = Math.min(1, Math.max(0, progress));
  return t * t * t * (10 - 15 * t + 6 * t * t);
}

/**
 * Plans a humanlike pointer move: a gentle seeded arc, Fitts-style duration that grows with
 * distance, minimum-jerk easing, and a small overshoot-and-settle on long moves.
 */
export function planCursorGlide(
  from: CursorPoint,
  to: CursorPoint,
  { seed = 0, speed = 1, frameMs = 1000 / 60 }: CursorGlideOptions = {},
): CursorGlide {
  const deltaX = to.x - from.x;
  const deltaY = to.y - from.y;
  const distance = Math.hypot(deltaX, deltaY);
  if (distance < 0.5) return { points: [{ ...to }], durationMs: 0 };

  const random = seededRandom(seed);
  const unitX = deltaX / distance;
  const unitY = deltaY / distance;
  const bendSide = random() < 0.5 ? -1 : 1;
  const bend = distance * (0.08 + random() * 0.06) * bendSide;
  const control = {
    x: from.x + deltaX / 2 - unitY * bend,
    y: from.y + deltaY / 2 + unitX * bend,
  };

  const overshootPx = distance > OVERSHOOT_MIN_DISTANCE_PX ? Math.min(16, distance * 0.02) : 0;
  const reachEnd = {
    x: to.x + unitX * overshootPx - unitY * overshootPx * 0.3 * bendSide,
    y: to.y + unitY * overshootPx + unitX * overshootPx * 0.3 * bendSide,
  };
  const reachShare = overshootPx > 0 ? 1 - SETTLE_SHARE : 1;

  const fittsMs = 240 + 110 * Math.log2(1 + distance / 40);
  const durationMs = Math.round(Math.min(1200, fittsMs) / speed);
  const frameCount = Math.ceil(durationMs / frameMs);

  const points: CursorPoint[] = [];
  for (let frame = 0; frame <= frameCount; frame++) {
    const progress = Math.min(1, (frame * frameMs) / durationMs);
    if (progress <= reachShare) {
      points.push(quadraticPoint(from, control, reachEnd, minimumJerk(progress / reachShare)));
    } else {
      const settle = minimumJerk((progress - reachShare) / SETTLE_SHARE);
      points.push(lerpPoint(reachEnd, to, settle));
    }
  }
  points[0] = { ...from };
  points[points.length - 1] = { ...to };
  return { points, durationMs };
}

function quadraticPoint(start: CursorPoint, control: CursorPoint, end: CursorPoint, t: number) {
  const inverse = 1 - t;
  return {
    x: inverse * inverse * start.x + 2 * inverse * t * control.x + t * t * end.x,
    y: inverse * inverse * start.y + 2 * inverse * t * control.y + t * t * end.y,
  };
}

function lerpPoint(start: CursorPoint, end: CursorPoint, t: number): CursorPoint {
  return { x: start.x + (end.x - start.x) * t, y: start.y + (end.y - start.y) * t };
}

function seededRandom(seed: number): () => number {
  let state = (seed * 0x9e3779b1) >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), state | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}
