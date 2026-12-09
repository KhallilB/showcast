import assert from 'node:assert/strict';
import test from 'node:test';
import { planTouchSwipe } from '../../src/index.ts';

test('planTouchSwipe starts at the origin, ends on the target, and steps every 16ms', () => {
  const swipe = planTouchSwipe({ x: 200, y: 600 }, { x: 200, y: 460 }, { durationMs: 400 });

  assert.equal(swipe.stepMs, 16);
  assert.deepEqual(swipe.points[0], { x: 200, y: 600 });
  assert.deepEqual(swipe.points.at(-1), { x: 200, y: 460 });
  assert.ok(swipe.points.length >= 400 / 16, 'one point per step across the move');
});

test('planTouchSwipe eases in and out so no single step jumps', () => {
  const swipe = planTouchSwipe({ x: 0, y: 600 }, { x: 0, y: 460 }, { durationMs: 400 });
  const stepSizes = swipe.points.slice(1).map((point, index) => {
    const previous = swipe.points[index] as { x: number; y: number };
    return Math.hypot(point.x - previous.x, point.y - previous.y);
  });

  assert.ok(Math.max(...stepSizes) < 140 * 0.15, 'largest step stays a small share of the swipe');
  assert.ok((stepSizes[0] ?? 0) < (stepSizes[Math.floor(stepSizes.length / 3)] ?? 0));
});

test('planTouchSwipe holds the last point before release so the swipe does not fling', () => {
  const swipe = planTouchSwipe({ x: 0, y: 600 }, { x: 0, y: 460 }, { durationMs: 400, holdMs: 48 });
  const tail = swipe.points.slice(-4);

  assert.deepEqual(tail, Array(4).fill({ x: 0, y: 460 }), 'held for at least 48ms of steps');
});

test('planTouchSwipe scales its duration with pace', () => {
  const normal = planTouchSwipe({ x: 0, y: 0 }, { x: 0, y: 300 }, { durationMs: 480, holdMs: 0 });
  const brisk = planTouchSwipe(
    { x: 0, y: 0 },
    { x: 0, y: 300 },
    { durationMs: 480, holdMs: 0, speed: 2 },
  );

  assert.ok(Math.abs(brisk.points.length - (normal.points.length - 1) / 2 - 1) <= 1);
});

test('planTouchSwipe carries the finger past the target by the slop the scroller ignores', () => {
  const swipe = planTouchSwipe({ x: 100, y: 600 }, { x: 100, y: 460 }, { slopPx: 15, holdMs: 0 });

  assert.deepEqual(swipe.points[0], { x: 100, y: 600 });
  assert.deepEqual(swipe.points.at(-1), { x: 100, y: 445 });
});
