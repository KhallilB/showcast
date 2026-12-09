import assert from 'node:assert/strict';
import test from 'node:test';
import { minimumJerk, planCursorGlide } from '../../src/index.ts';

const FRAME_MS = 1000 / 60;

test('planCursorGlide starts at the origin, lands exactly on target, and samples once per frame', () => {
  const glide = planCursorGlide({ x: 100, y: 200 }, { x: 700, y: 520 }, { seed: 3 });

  assert.deepEqual(glide.points[0], { x: 100, y: 200 });
  assert.deepEqual(glide.points.at(-1), { x: 700, y: 520 });
  assert.equal(glide.points.length, Math.ceil(glide.durationMs / FRAME_MS) + 1);
});

test('planCursorGlide takes longer for longer moves and scales with pace', () => {
  const short = planCursorGlide({ x: 0, y: 0 }, { x: 100, y: 0 });
  const long = planCursorGlide({ x: 0, y: 0 }, { x: 900, y: 0 });
  const brisk = planCursorGlide({ x: 0, y: 0 }, { x: 900, y: 0 }, { speed: 2 });

  assert.ok(short.durationMs > 0);
  assert.ok(long.durationMs > short.durationMs * 1.4, 'distance should stretch the glide');
  assert.ok(Math.abs(brisk.durationMs - long.durationMs / 2) <= 1, 'speed 2 should halve it');
});

test('planCursorGlide does not move when already on target', () => {
  const glide = planCursorGlide({ x: 40, y: 40 }, { x: 40, y: 40 });

  assert.equal(glide.durationMs, 0);
  assert.deepEqual(glide.points, [{ x: 40, y: 40 }]);
});

test('planCursorGlide arcs instead of travelling in a straight line, deterministically per seed', () => {
  const glide = planCursorGlide({ x: 0, y: 300 }, { x: 600, y: 300 }, { seed: 7 });
  const maxDeviation = Math.max(...glide.points.map((point) => Math.abs(point.y - 300)));

  assert.ok(maxDeviation > 12, `expected a visible arc, got ${maxDeviation.toFixed(1)}px`);
  assert.deepEqual(glide, planCursorGlide({ x: 0, y: 300 }, { x: 600, y: 300 }, { seed: 7 }));
});

test('planCursorGlide overshoots long moves slightly and settles, but not short ones', () => {
  const along = (glide: ReturnType<typeof planCursorGlide>) =>
    Math.max(...glide.points.map((point) => point.x));

  assert.ok(along(planCursorGlide({ x: 0, y: 0 }, { x: 800, y: 0 })) > 802);
  assert.ok(along(planCursorGlide({ x: 0, y: 0 }, { x: 120, y: 0 })) <= 120);
});

test('planCursorGlide eases in and out like a hand, not at constant speed', () => {
  const { points } = planCursorGlide({ x: 0, y: 0 }, { x: 600, y: 0 }, { seed: 1 });
  const stepLength = (index: number) => {
    const from = points[index];
    const to = points[index + 1];
    if (!from || !to) throw new Error('missing sample');
    return Math.hypot(to.x - from.x, to.y - from.y);
  };
  const middle = Math.floor(points.length / 2);

  assert.ok(stepLength(0) < stepLength(middle) / 3, 'start should be slow');
  assert.ok(stepLength(points.length - 2) < stepLength(middle) / 3, 'arrival should be slow');
});

test('minimumJerk maps 0→0, 0.5→0.5 and 1→1 monotonically', () => {
  assert.equal(minimumJerk(0), 0);
  assert.equal(minimumJerk(0.5), 0.5);
  assert.equal(minimumJerk(1), 1);
  for (let step = 1; step <= 10; step++) {
    assert.ok(minimumJerk(step / 10) >= minimumJerk((step - 1) / 10));
  }
});
