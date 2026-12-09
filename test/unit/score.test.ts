import assert from 'node:assert/strict';
import test from 'node:test';
import type { ScoreStyle } from '../../src/index.ts';
import { planScore, SCORE_STYLES } from '../../src/index.ts';

const TEMPO_RANGES: Record<ScoreStyle, [number, number]> = {
  'warm-house': [116, 122],
  'bright-pop': [104, 112],
  'tech-pulse': [122, 128],
  lofi: [76, 86],
  ambient: [70, 80],
};

test('planScore is deterministic for a style and seed', () => {
  const first = planScore({ style: 'warm-house', seed: 7, durationSeconds: 40 });
  const second = planScore({ style: 'warm-house', seed: 7, durationSeconds: 40 });

  assert.deepEqual(first, second);
});

test('planScore makes a different variation for each seed, inside the style tempo range', () => {
  const plans = [0, 1, 2, 3].map((seed) =>
    planScore({ style: 'bright-pop', seed, durationSeconds: 40 }),
  );
  const fingerprints = new Set(plans.map((plan) => JSON.stringify(plan.notes)));

  assert.equal(fingerprints.size, plans.length);
  for (const plan of plans) {
    assert.ok(plan.bpm >= 104 && plan.bpm <= 112, `bpm ${plan.bpm}`);
  }
});

test('every style fills the requested duration and keeps notes inside it', () => {
  for (const style of SCORE_STYLES) {
    const plan = planScore({ style, seed: 3, durationSeconds: 45 });
    const [minBpm, maxBpm] = TEMPO_RANGES[style];
    const lastStart = Math.max(...plan.notes.map((note) => note.start));

    assert.ok(plan.bpm >= minBpm && plan.bpm <= maxBpm, `${style} bpm ${plan.bpm}`);
    assert.ok(
      plan.notes.every((note) => note.start >= 0 && note.start < 45),
      style,
    );
    assert.ok(
      plan.notes.every((note) => note.length > 0 && note.velocity > 0),
      style,
    );
    assert.ok(lastStart > 45 - (60 / plan.bpm) * 8, `${style} ends early at ${lastStart}`);
  }
});

test('four-on-the-floor styles keep every kick on the beat grid', () => {
  for (const style of ['warm-house', 'tech-pulse'] as const) {
    const plan = planScore({ style, seed: 5, durationSeconds: 30 });
    const beatSeconds = 60 / plan.bpm;
    const kicks = plan.notes.filter((note) => note.voice === 'kick');

    assert.ok(kicks.length > 20, `${style} has ${kicks.length} kicks`);
    for (const kick of kicks) {
      const beats = kick.start / beatSeconds;
      assert.ok(Math.abs(beats - Math.round(beats)) < 1e-6, `${style} kick at ${beats} beats`);
    }
  }
});

test('styles are audibly distinct in their instrumentation', () => {
  const voicesOf = (style: ScoreStyle) =>
    new Set(planScore({ style, seed: 1, durationSeconds: 30 }).notes.map((note) => note.voice));

  assert.ok(voicesOf('tech-pulse').has('arp'));
  assert.ok(voicesOf('bright-pop').has('pluck'));
  assert.ok(!voicesOf('ambient').has('kick'));
  assert.ok(planScore({ style: 'lofi', seed: 1, durationSeconds: 30 }).mix.vinyl);
  assert.ok(planScore({ style: 'warm-house', seed: 1, durationSeconds: 30 }).mix.sidechain);
});

test('planScore rejects an unknown style and a non-positive duration', () => {
  assert.throws(
    () => planScore({ style: 'polka' as ScoreStyle, durationSeconds: 30 }),
    /Unknown score style/,
  );
  assert.throws(() => planScore({ style: 'lofi', durationSeconds: 0 }), /durationSeconds/);
});
