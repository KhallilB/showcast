// MediaRecorder writes a one-frame guess as each fragment's last duration; the next tfdt holds the
// true start. AVFoundation sums durations and ignores tfdt, so unfilled gaps shift later media early.
export interface FragmentGapFill {
  trackId: number;
  baseTime: number;
  addedTicks: number;
}

interface BoxRange {
  type: string;
  start: number;
  end: number;
}

interface TrackFragment {
  view: DataView;
  baseTime: number;
  totalDuration: number;
  lastDurationOffset: number;
}

const TFDT_VERSION_1 = 1;
const TRUN_DATA_OFFSET = 0x1;
const TRUN_FIRST_SAMPLE_FLAGS = 0x4;
const TRUN_SAMPLE_DURATION = 0x100;
const TRUN_PER_SAMPLE_FIELDS = [0x100, 0x200, 0x400, 0x800];
const MAX_UINT32 = 0xffffffff;

function* childBoxes(view: DataView, start: number, end: number): Generator<BoxRange> {
  let offset = start;
  while (offset + 8 <= end) {
    let size = view.getUint32(offset);
    let headerSize = 8;
    if (size === 1) {
      if (offset + 16 > end) return;
      size = Number(view.getBigUint64(offset + 8));
      headerSize = 16;
    } else if (size === 0) {
      size = end - offset;
    }
    if (size < headerSize || offset + size > end) return;
    const type = String.fromCharCode(
      view.getUint8(offset + 4),
      view.getUint8(offset + 5),
      view.getUint8(offset + 6),
      view.getUint8(offset + 7),
    );
    yield { type, start: offset + headerSize, end: offset + size };
    offset += size;
  }
}

function findChild(view: DataView, parent: BoxRange, type: string): BoxRange | undefined {
  for (const child of childBoxes(view, parent.start, parent.end)) {
    if (child.type === type) return child;
  }
  return undefined;
}

// Null when any duration is implied by defaults: those cannot be rewritten in place.
function readTrackFragment(
  view: DataView,
  traf: BoxRange,
): { trackId: number; fragment: TrackFragment | null } | null {
  const tfhd = findChild(view, traf, 'tfhd');
  if (!tfhd || tfhd.end - tfhd.start < 8) return null;
  const trackId = view.getUint32(tfhd.start + 4);

  const tfdt = findChild(view, traf, 'tfdt');
  if (!tfdt || tfdt.end - tfdt.start < 8) return { trackId, fragment: null };
  const isVersion1 = view.getUint8(tfdt.start) === TFDT_VERSION_1;
  if (isVersion1 && tfdt.end - tfdt.start < 12) return { trackId, fragment: null };
  const baseTime = isVersion1
    ? Number(view.getBigUint64(tfdt.start + 4))
    : view.getUint32(tfdt.start + 4);

  let totalDuration = 0;
  let lastDurationOffset = -1;
  for (const trun of childBoxes(view, traf.start, traf.end)) {
    if (trun.type !== 'trun') continue;
    if (trun.end - trun.start < 8) return { trackId, fragment: null };
    const flags = view.getUint32(trun.start) & 0xffffff;
    if (!(flags & TRUN_SAMPLE_DURATION)) return { trackId, fragment: null };
    const sampleCount = view.getUint32(trun.start + 4);
    const stride = TRUN_PER_SAMPLE_FIELDS.filter((bit) => flags & bit).length * 4;
    let sampleOffset = trun.start + 8;
    if (flags & TRUN_DATA_OFFSET) sampleOffset += 4;
    if (flags & TRUN_FIRST_SAMPLE_FLAGS) sampleOffset += 4;
    if (sampleOffset + sampleCount * stride > trun.end) return { trackId, fragment: null };
    for (let sample = 0; sample < sampleCount; sample++) {
      totalDuration += view.getUint32(sampleOffset);
      lastDurationOffset = sampleOffset;
      sampleOffset += stride;
    }
  }
  if (lastDurationOffset < 0) return { trackId, fragment: null };
  return { trackId, fragment: { view, baseTime, totalDuration, lastDurationOffset } };
}

// Rewrites `moof` boxes in place so each track's durations reach its next fragment's tfdt.
export function fillFragmentGaps(moofs: Uint8Array[]): FragmentGapFill[] {
  const fills: FragmentGapFill[] = [];
  const previousByTrack = new Map<number, TrackFragment | null>();

  for (const bytes of moofs) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const [moof] = childBoxes(view, 0, bytes.byteLength);
    if (moof?.type !== 'moof') continue;

    for (const traf of childBoxes(view, moof.start, moof.end)) {
      if (traf.type !== 'traf') continue;
      const parsed = readTrackFragment(view, traf);
      if (!parsed) continue;
      const previous = previousByTrack.get(parsed.trackId);
      const current = parsed.fragment;
      if (previous && current) {
        const gap = current.baseTime - (previous.baseTime + previous.totalDuration);
        const lastDuration = previous.view.getUint32(previous.lastDurationOffset);
        if (gap > 0 && lastDuration + gap <= MAX_UINT32) {
          previous.view.setUint32(previous.lastDurationOffset, lastDuration + gap);
          fills.push({ trackId: parsed.trackId, baseTime: current.baseTime, addedTicks: gap });
        }
      }
      previousByTrack.set(parsed.trackId, current);
    }
  }
  return fills;
}
