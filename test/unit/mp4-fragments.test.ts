import assert from 'node:assert/strict';
import test from 'node:test';
import { fillFragmentGaps } from '../../src/domain/mp4-fragments.ts';

const TRUN_DATA_OFFSET = 0x1;
const TRUN_FIRST_SAMPLE_FLAGS = 0x4;
const TRUN_SAMPLE_DURATION = 0x100;
const TRUN_SAMPLE_SIZE = 0x200;
const TRUN_COMPOSITION_OFFSET = 0x800;

function box(type: string, ...payloads: Uint8Array[]): Uint8Array {
  const size = 8 + payloads.reduce((total, payload) => total + payload.length, 0);
  const bytes = new Uint8Array(size);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, size);
  for (let index = 0; index < 4; index++) bytes[4 + index] = type.charCodeAt(index);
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
  for (const [index, value] of values.entries()) view.setUint32(index * 4, value);
  return bytes;
}

function fullBoxHeader(version: number, flags: number): Uint8Array {
  return words(((version & 0xff) << 24) | (flags & 0xffffff));
}

interface TrafSpec {
  trackId: number;
  baseTime: number;
  durations: number[];
  tfdtVersion?: 0 | 1;
  trunFlags?: number;
}

function traf({ trackId, baseTime, durations, tfdtVersion = 1, trunFlags }: TrafSpec): Uint8Array {
  const flags = trunFlags ?? TRUN_DATA_OFFSET | TRUN_SAMPLE_DURATION | TRUN_SAMPLE_SIZE;
  const tfdtPayload =
    tfdtVersion === 1 ? words(Math.floor(baseTime / 2 ** 32), baseTime >>> 0) : words(baseTime);
  const trunHead = [durations.length];
  if (flags & TRUN_DATA_OFFSET) trunHead.push(0);
  if (flags & TRUN_FIRST_SAMPLE_FLAGS) trunHead.push(0x02000000);
  const samples = durations.flatMap((duration) => {
    const fields: number[] = [];
    if (flags & TRUN_SAMPLE_DURATION) fields.push(duration);
    if (flags & TRUN_SAMPLE_SIZE) fields.push(1234);
    if (flags & TRUN_COMPOSITION_OFFSET) fields.push(0);
    return fields;
  });
  return box(
    'traf',
    box('tfhd', fullBoxHeader(0, 0x020020), words(trackId, 0x01010000)),
    box('tfdt', fullBoxHeader(tfdtVersion, 0), tfdtPayload),
    box('trun', fullBoxHeader(1, flags), words(...trunHead, ...samples)),
  );
}

function moof(...trafs: TrafSpec[]): Uint8Array {
  return box('moof', box('mfhd', fullBoxHeader(0, 0), words(1)), ...trafs.map(traf));
}

// Reads back each traf's per-sample durations, in order, for one track.
function durationsOf(moofs: Uint8Array[], trackId: number, trunFlags?: number): number[][] {
  const flags = trunFlags ?? TRUN_DATA_OFFSET | TRUN_SAMPLE_DURATION | TRUN_SAMPLE_SIZE;
  const fieldCount = [
    TRUN_SAMPLE_DURATION,
    TRUN_SAMPLE_SIZE,
    0x400,
    TRUN_COMPOSITION_OFFSET,
  ].filter((bit) => flags & bit).length;
  const result: number[][] = [];
  for (const moofBytes of moofs) {
    const view = new DataView(moofBytes.buffer, moofBytes.byteOffset, moofBytes.byteLength);
    let offset = 8;
    while (offset < moofBytes.length) {
      const size = view.getUint32(offset);
      const type = String.fromCharCode(...moofBytes.subarray(offset + 4, offset + 8));
      if (type === 'traf') {
        const tfhdStart = offset + 8;
        const tfhdSize = view.getUint32(tfhdStart);
        if (view.getUint32(tfhdStart + 12) === trackId) {
          const tfdtSize = view.getUint32(tfhdStart + tfhdSize);
          const trunStart = tfhdStart + tfhdSize + tfdtSize;
          const count = view.getUint32(trunStart + 12);
          let sample = trunStart + 16;
          if (flags & TRUN_DATA_OFFSET) sample += 4;
          if (flags & TRUN_FIRST_SAMPLE_FLAGS) sample += 4;
          const durations: number[] = [];
          for (let index = 0; index < count; index++) {
            durations.push(view.getUint32(sample));
            sample += fieldCount * 4;
          }
          result.push(durations);
        }
      }
      offset += size;
    }
  }
  return result;
}

test('fillFragmentGaps extends the last sample of a fragment up to the next fragment start', () => {
  // A 30 fps frame held 667 ms before a keyframe: MediaRecorder writes 999 ticks, tfdt says 21009.
  const moofs = [
    moof({ trackId: 2, baseTime: 0, durations: [9000, 9000, 999] }),
    moof({ trackId: 2, baseTime: 39_009, durations: [9000, 999] }),
  ];

  const fills = fillFragmentGaps(moofs);

  assert.deepEqual(durationsOf(moofs, 2), [
    [9000, 9000, 21_009],
    [9000, 999],
  ]);
  assert.deepEqual(fills, [{ trackId: 2, baseTime: 39_009, addedTicks: 20_010 }]);
});

test('fillFragmentGaps repairs each track independently when one moof carries several tracks', () => {
  const moofs = [
    moof(
      { trackId: 1, baseTime: 0, durations: [1023, 1024, 1008] },
      { trackId: 2, baseTime: 0, durations: [9000, 999] },
    ),
    moof(
      { trackId: 1, baseTime: 3100, durations: [1024] },
      { trackId: 2, baseTime: 30_000, durations: [999] },
    ),
    moof(
      { trackId: 1, baseTime: 4124, durations: [1024] },
      { trackId: 2, baseTime: 31_000, durations: [999] },
    ),
  ];

  fillFragmentGaps(moofs);

  assert.deepEqual(durationsOf(moofs, 1), [[1023, 1024, 1053], [1024], [1024]]);
  assert.deepEqual(durationsOf(moofs, 2), [[9000, 21_000], [1000], [999]]);
});

test('fillFragmentGaps leaves contiguous and overlapping fragments untouched', () => {
  const moofs = [
    moof({ trackId: 1, baseTime: 0, durations: [1000, 1000] }),
    moof({ trackId: 1, baseTime: 2000, durations: [1000, 1000] }),
    moof({ trackId: 1, baseTime: 3500, durations: [1000] }),
  ];
  const before = moofs.map((bytes) => bytes.slice());

  assert.deepEqual(fillFragmentGaps(moofs), []);
  assert.deepEqual(moofs, before);
});

test('fillFragmentGaps reads 32-bit tfdt and skips optional trun fields', () => {
  const trunFlags =
    TRUN_DATA_OFFSET |
    TRUN_FIRST_SAMPLE_FLAGS |
    TRUN_SAMPLE_DURATION |
    TRUN_SAMPLE_SIZE |
    TRUN_COMPOSITION_OFFSET;
  const moofs = [
    moof({ trackId: 3, baseTime: 5000, durations: [100, 100], tfdtVersion: 0, trunFlags }),
    moof({ trackId: 3, baseTime: 5600, durations: [100], tfdtVersion: 0, trunFlags }),
  ];

  fillFragmentGaps(moofs);

  assert.deepEqual(durationsOf(moofs, 3, trunFlags), [[100, 500], [100]]);
});

test('fillFragmentGaps cannot patch a fragment whose durations live outside the trun', () => {
  const trunFlags = TRUN_DATA_OFFSET | TRUN_SAMPLE_SIZE;
  const moofs = [
    moof({ trackId: 1, baseTime: 0, durations: [1000], trunFlags }),
    moof({ trackId: 1, baseTime: 5000, durations: [1000], trunFlags }),
  ];
  const before = moofs.map((bytes) => bytes.slice());

  assert.deepEqual(fillFragmentGaps(moofs), []);
  assert.deepEqual(moofs, before);
});

test('fillFragmentGaps ignores bytes that are not a moof', () => {
  const notMoof = box('mdat', words(1, 2, 3));
  const truncated = moof({ trackId: 1, baseTime: 0, durations: [1000] }).slice(0, 20);

  assert.deepEqual(fillFragmentGaps([notMoof, truncated]), []);
});

test('fillFragmentGaps skips tfdt and trun boxes too short for their fields', () => {
  const tfhd = box('tfhd', fullBoxHeader(0, 0x020020), words(1, 0));
  const shortBoxes: [string, Uint8Array][] = [
    ['empty tfdt', box('moof', box('traf', tfhd, box('tfdt')))],
    [
      'version 1 tfdt without its time',
      box('moof', box('traf', tfhd, box('tfdt', fullBoxHeader(1, 0)))),
    ],
    [
      'empty trun',
      box('moof', box('traf', tfhd, box('tfdt', fullBoxHeader(1, 0), words(0, 0)), box('trun'))),
    ],
    [
      'trun without a sample count',
      box(
        'moof',
        box(
          'traf',
          tfhd,
          box('tfdt', fullBoxHeader(1, 0), words(0, 0)),
          box('trun', fullBoxHeader(1, 0x301)),
        ),
      ),
    ],
  ];

  for (const [name, shortMoof] of shortBoxes) {
    const before = shortMoof.slice();
    assert.doesNotThrow(
      () => fillFragmentGaps([shortMoof, moof({ trackId: 1, baseTime: 9000, durations: [1000] })]),
      name,
    );
    assert.deepEqual(shortMoof, before, name);
  }
});
