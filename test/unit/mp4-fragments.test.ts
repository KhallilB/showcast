import assert from 'node:assert/strict';
import test from 'node:test';
import { closeFragmentGaps } from '../../src/domain/mp4-fragments.ts';

const TRUN_DATA_OFFSET = 0x1;
const TRUN_FIRST_SAMPLE_FLAGS = 0x4;
const TRUN_SAMPLE_DURATION = 0x100;
const TRUN_SAMPLE_SIZE = 0x200;

function box(type: string, ...payloads: Uint8Array[]): Uint8Array {
  const size = 8 + payloads.reduce((total, payload) => total + payload.length, 0);
  const bytes = new Uint8Array(size);
  new DataView(bytes.buffer).setUint32(0, size);
  bytes.set(new TextEncoder().encode(type), 4);
  let offset = 8;
  for (const payload of payloads) {
    bytes.set(payload, offset);
    offset += payload.length;
  }
  return bytes;
}

function words(...values: number[]): Uint8Array {
  const bytes = new Uint8Array(values.length * 4);
  const view = new DataView(bytes.buffer);
  values.forEach((value, index) => {
    view.setUint32(index * 4, value);
  });
  return bytes;
}

interface TrackRun {
  trackId: number;
  baseDecodeTime: number;
  durations: number[];
  tfdtVersion?: 0 | 1;
  trunFlags?: number;
}

function traf({
  trackId,
  baseDecodeTime,
  durations,
  tfdtVersion = 1,
  trunFlags = TRUN_DATA_OFFSET | TRUN_SAMPLE_DURATION | TRUN_SAMPLE_SIZE,
}: TrackRun): Uint8Array {
  const tfhd = box('tfhd', words(0x020020, trackId, 0x01010000));
  const tfdt =
    tfdtVersion === 1
      ? box('tfdt', words(0x01000000, Math.floor(baseDecodeTime / 2 ** 32), baseDecodeTime >>> 0))
      : box('tfdt', words(0, baseDecodeTime));
  const header = [trunFlags | 0x01000000, durations.length, 0];
  if (trunFlags & TRUN_FIRST_SAMPLE_FLAGS) header.push(0x02000000);
  const perSample = durations.flatMap((duration) => [
    ...(trunFlags & TRUN_SAMPLE_DURATION ? [duration] : []),
    ...(trunFlags & TRUN_SAMPLE_SIZE ? [100] : []),
  ]);
  return box('traf', tfhd, tfdt, box('trun', words(...header, ...perSample)));
}

function fragmentedMp4(...fragments: TrackRun[][]): Uint8Array {
  const parts = [box('ftyp', words(0x69736f6d)), box('moov', box('mvex'))];
  for (const fragment of fragments) {
    parts.push(box('moof', box('mfhd', words(0, 1)), ...fragment.map(traf)));
    parts.push(box('mdat', new Uint8Array(16)));
  }
  return box('wrap', ...parts).subarray(8);
}

function sampleDurations(mp4: Uint8Array, trackId: number): number[][] {
  const view = new DataView(mp4.buffer, mp4.byteOffset, mp4.byteLength);
  const result: number[][] = [];
  for (let offset = 0; offset + 8 <= mp4.length; offset++) {
    if (new TextDecoder().decode(mp4.subarray(offset + 4, offset + 8)) !== 'traf') continue;
    const tfhdStart = offset + 8;
    if (view.getUint32(tfhdStart + 12) !== trackId) continue;
    const trunStart =
      tfhdStart + view.getUint32(tfhdStart) + view.getUint32(tfhdStart + view.getUint32(tfhdStart));
    const flags = view.getUint32(trunStart + 8) & 0xffffff;
    const count = view.getUint32(trunStart + 12);
    let cursor =
      trunStart +
      16 +
      (flags & TRUN_DATA_OFFSET ? 4 : 0) +
      (flags & TRUN_FIRST_SAMPLE_FLAGS ? 4 : 0);
    const stride = (flags & TRUN_SAMPLE_DURATION ? 4 : 0) + (flags & TRUN_SAMPLE_SIZE ? 4 : 0);
    const durations: number[] = [];
    for (let index = 0; index < count; index++, cursor += stride) {
      durations.push(view.getUint32(cursor));
    }
    result.push(durations);
  }
  return result;
}

test('closeFragmentGaps stretches a held last sample to the next fragment start', () => {
  const mp4 = fragmentedMp4(
    [{ trackId: 1, baseDecodeTime: 0, durations: [1000, 1000, 1000], trunFlags: 0x305 }],
    [{ trackId: 1, baseDecodeTime: 9000, durations: [1000, 1000], trunFlags: 0x305 }],
  );

  const repairs = closeFragmentGaps(mp4);

  assert.deepEqual(sampleDurations(mp4, 1), [
    [1000, 1000, 7000],
    [1000, 1000],
  ]);
  assert.deepEqual(repairs, [{ trackId: 1, fragmentIndex: 0, fromTicks: 1000, toTicks: 7000 }]);
});

test('closeFragmentGaps repairs each track against its own next fragment', () => {
  const mp4 = fragmentedMp4(
    [
      { trackId: 2, baseDecodeTime: 0, durations: [1024, 1024] },
      { trackId: 1, baseDecodeTime: 0, durations: [1000, 1000] },
    ],
    [
      { trackId: 2, baseDecodeTime: 2048, durations: [1024] },
      { trackId: 1, baseDecodeTime: 5000, durations: [1000] },
    ],
  );

  closeFragmentGaps(mp4);

  assert.deepEqual(sampleDurations(mp4, 2), [[1024, 1024], [1024]]);
  assert.deepEqual(sampleDurations(mp4, 1), [[1000, 4000], [1000]]);
});

test('closeFragmentGaps reads version 0 tfdt and 64-bit version 1 tfdt', () => {
  const version0 = fragmentedMp4(
    [{ trackId: 1, baseDecodeTime: 0, durations: [500], tfdtVersion: 0 }],
    [{ trackId: 1, baseDecodeTime: 800, durations: [500], tfdtVersion: 0 }],
  );
  const wide = 2 ** 32 + 10;
  const version1 = fragmentedMp4(
    [{ trackId: 1, baseDecodeTime: wide, durations: [500] }],
    [{ trackId: 1, baseDecodeTime: wide + 900, durations: [500] }],
  );

  closeFragmentGaps(version0);
  closeFragmentGaps(version1);

  assert.deepEqual(sampleDurations(version0, 1), [[800], [500]]);
  assert.deepEqual(sampleDurations(version1, 1), [[900], [500]]);
});

test('closeFragmentGaps leaves contiguous, overlapping and final fragments alone', () => {
  const mp4 = fragmentedMp4(
    [{ trackId: 1, baseDecodeTime: 0, durations: [1000, 1000] }],
    [{ trackId: 1, baseDecodeTime: 2000, durations: [1000, 1000] }],
    [{ trackId: 1, baseDecodeTime: 3000, durations: [1000] }],
  );
  const before = mp4.slice();

  assert.deepEqual(closeFragmentGaps(mp4), []);
  assert.deepEqual(mp4, before);
});

test('closeFragmentGaps skips runs without per-sample durations and plain MP4s', () => {
  const defaultDurations = fragmentedMp4(
    [
      {
        trackId: 1,
        baseDecodeTime: 0,
        durations: [1000],
        trunFlags: TRUN_DATA_OFFSET | TRUN_SAMPLE_SIZE,
      },
    ],
    [{ trackId: 1, baseDecodeTime: 5000, durations: [1000] }],
  );
  const plain = box('wrap', box('ftyp', words(0)), box('moov'), box('mdat')).subarray(8);
  const before = defaultDurations.slice();

  assert.deepEqual(closeFragmentGaps(defaultDurations), []);
  assert.deepEqual(defaultDurations, before);
  assert.deepEqual(closeFragmentGaps(plain), []);
});

test('closeFragmentGaps ignores a trun whose sample count overruns its box', () => {
  const mp4 = fragmentedMp4(
    [{ trackId: 1, baseDecodeTime: 0, durations: [1000, 1000] }],
    [{ trackId: 1, baseDecodeTime: 9000, durations: [1000] }],
  );
  const view = new DataView(mp4.buffer, mp4.byteOffset, mp4.byteLength);
  const firstTrun = new TextDecoder('latin1').decode(mp4).indexOf('trun');
  view.setUint32(firstTrun + 8, 3);
  const before = mp4.slice();

  assert.deepEqual(closeFragmentGaps(mp4), []);
  assert.deepEqual(mp4, before);
});
