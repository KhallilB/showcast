export interface FragmentRepair {
  trackId: number;
  fragmentIndex: number;
  fromTicks: number;
  toTicks: number;
}

interface TrackFragment {
  fragmentIndex: number;
  baseDecodeTime: number;
  // Duration field offsets of every sample; null when a run relies on default durations.
  durationOffsets: number[] | null;
}

interface Box {
  type: string;
  start: number;
  end: number;
}

const TRUN_DATA_OFFSET = 0x1;
const TRUN_FIRST_SAMPLE_FLAGS = 0x4;
const TRUN_SAMPLE_DURATION = 0x100;
const TRUN_SAMPLE_SIZE = 0x200;
const TRUN_SAMPLE_FLAGS = 0x400;
const TRUN_COMPOSITION_OFFSET = 0x800;

function* childBoxes(view: DataView, start: number, end: number): Generator<Box> {
  let offset = start;
  while (offset + 8 <= end) {
    let size = view.getUint32(offset);
    let headerSize = 8;
    if (size === 1) {
      size = Number(view.getBigUint64(offset + 8));
      headerSize = 16;
    } else if (size === 0) {
      size = end - offset;
    }
    if (size < headerSize) return;
    const type = String.fromCharCode(
      view.getUint8(offset + 4),
      view.getUint8(offset + 5),
      view.getUint8(offset + 6),
      view.getUint8(offset + 7),
    );
    yield { type, start: offset + headerSize, end: Math.min(end, offset + size) };
    offset += size;
  }
}

function readTrackFragment(
  view: DataView,
  traf: Box,
  fragmentIndex: number,
): (TrackFragment & { trackId: number }) | null {
  let trackId: number | null = null;
  let baseDecodeTime: number | null = null;
  let durationOffsets: number[] | null = [];

  for (const child of childBoxes(view, traf.start, traf.end)) {
    if (child.type === 'tfhd') {
      trackId = view.getUint32(child.start + 4);
    } else if (child.type === 'tfdt') {
      baseDecodeTime =
        view.getUint8(child.start) === 1
          ? Number(view.getBigUint64(child.start + 4))
          : view.getUint32(child.start + 4);
    } else if (child.type === 'trun') {
      const flags = view.getUint32(child.start) & 0xffffff;
      if (!(flags & TRUN_SAMPLE_DURATION)) {
        durationOffsets = null;
        continue;
      }
      const sampleCount = view.getUint32(child.start + 4);
      let cursor = child.start + 8;
      if (flags & TRUN_DATA_OFFSET) cursor += 4;
      if (flags & TRUN_FIRST_SAMPLE_FLAGS) cursor += 4;
      const stride =
        4 +
        (flags & TRUN_SAMPLE_SIZE ? 4 : 0) +
        (flags & TRUN_SAMPLE_FLAGS ? 4 : 0) +
        (flags & TRUN_COMPOSITION_OFFSET ? 4 : 0);
      if (cursor + sampleCount * stride > child.end) {
        durationOffsets = null;
        continue;
      }
      for (let index = 0; index < sampleCount; index++, cursor += stride) {
        durationOffsets?.push(cursor);
      }
    }
  }

  if (trackId === null || baseDecodeTime === null) return null;
  return { trackId, fragmentIndex, baseDecodeTime, durationOffsets };
}

// MediaRecorder gives a fragment's last sample a one-frame guess; the next fragment's tfdt
// holds the true start. AVFoundation trusts durations over tfdt, so rewrite the guess in place.
export function closeFragmentGaps(mp4: Uint8Array): FragmentRepair[] {
  const view = new DataView(mp4.buffer, mp4.byteOffset, mp4.byteLength);
  const fragmentsByTrack = new Map<number, TrackFragment[]>();
  let fragmentIndex = 0;

  for (const topLevel of childBoxes(view, 0, mp4.byteLength)) {
    if (topLevel.type !== 'moof') continue;
    for (const child of childBoxes(view, topLevel.start, topLevel.end)) {
      if (child.type !== 'traf') continue;
      const fragment = readTrackFragment(view, child, fragmentIndex);
      if (!fragment) continue;
      const trackFragments = fragmentsByTrack.get(fragment.trackId) ?? [];
      trackFragments.push(fragment);
      fragmentsByTrack.set(fragment.trackId, trackFragments);
    }
    fragmentIndex++;
  }

  const repairs: FragmentRepair[] = [];
  for (const [trackId, fragments] of fragmentsByTrack) {
    for (const [index, fragment] of fragments.entries()) {
      const nextFragment = fragments[index + 1];
      const lastOffset = fragment.durationOffsets?.at(-1);
      if (!nextFragment || !fragment.durationOffsets || lastOffset === undefined) continue;

      let lastSampleStart = fragment.baseDecodeTime;
      for (const offset of fragment.durationOffsets.slice(0, -1))
        lastSampleStart += view.getUint32(offset);
      const fromTicks = view.getUint32(lastOffset);
      const toTicks = nextFragment.baseDecodeTime - lastSampleStart;
      if (toTicks <= 0 || toTicks > 0xffffffff || toTicks === fromTicks) continue;

      view.setUint32(lastOffset, toTicks);
      repairs.push({ trackId, fragmentIndex: fragment.fragmentIndex, fromTicks, toTicks });
    }
  }
  return repairs;
}
