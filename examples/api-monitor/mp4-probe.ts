import fs from 'node:fs';

export interface VideoTrackStats {
  frameCount: number;
  durationSec: number;
  averageFps: number;
  // Rate of the most common frame duration: the stream's nominal fps.
  nominalFps: number;
  // Frames a constant-rate stream of the same length would have but this one lacks.
  missingFrames: number;
}

interface Box {
  type: string;
  start: number;
  end: number;
}

function* readBoxes(buffer: Buffer, start: number, end: number): Generator<Box> {
  let offset = start;
  while (offset + 8 <= end) {
    let size = buffer.readUInt32BE(offset);
    const type = buffer.toString('latin1', offset + 4, offset + 8);
    let headerSize = 8;
    if (size === 1) {
      size = Number(buffer.readBigUInt64BE(offset + 8));
      headerSize = 16;
    } else if (size === 0) {
      size = end - offset;
    }
    if (size < headerSize) return;
    yield { type, start: offset + headerSize, end: Math.min(end, offset + size) };
    offset += size;
  }
}

function findChild(buffer: Buffer, parent: Box, type: string): Box | undefined {
  for (const box of readBoxes(buffer, parent.start, parent.end)) {
    if (box.type === type) return box;
  }
  return undefined;
}

// Reads the video track's real frame count and duration, so fps is measured, not echoed from options.
export function probeMp4VideoTrack(filePath: string): VideoTrackStats {
  const buffer = fs.readFileSync(filePath);
  const moov = [...readBoxes(buffer, 0, buffer.length)].find((box) => box.type === 'moov');
  if (!moov) throw new Error(`${filePath} has no moov box.`);

  for (const trak of readBoxes(buffer, moov.start, moov.end)) {
    if (trak.type !== 'trak') continue;
    const mdia = findChild(buffer, trak, 'mdia');
    const hdlr = mdia && findChild(buffer, mdia, 'hdlr');
    if (!mdia || !hdlr || buffer.toString('latin1', hdlr.start + 8, hdlr.start + 12) !== 'vide') {
      continue;
    }
    const mdhd = findChild(buffer, mdia, 'mdhd');
    const minf = findChild(buffer, mdia, 'minf');
    const stbl = minf && findChild(buffer, minf, 'stbl');
    const stsz = stbl && findChild(buffer, stbl, 'stsz');
    const stts = stbl && findChild(buffer, stbl, 'stts');
    if (!mdhd || !stsz || !stts) break;

    const isVersion1 = buffer.readUInt8(mdhd.start) === 1;
    const timescale = buffer.readUInt32BE(mdhd.start + (isVersion1 ? 20 : 12));
    const duration = isVersion1
      ? Number(buffer.readBigUInt64BE(mdhd.start + 24))
      : buffer.readUInt32BE(mdhd.start + 16);
    const frameCount = buffer.readUInt32BE(stsz.start + 8);
    const durationSec = duration / timescale;
    const framesByDelta = new Map<number, number>();
    const entryCount = buffer.readUInt32BE(stts.start + 4);
    for (let entry = 0; entry < entryCount; entry++) {
      const count = buffer.readUInt32BE(stts.start + 8 + entry * 8);
      const delta = buffer.readUInt32BE(stts.start + 12 + entry * 8);
      framesByDelta.set(delta, (framesByDelta.get(delta) ?? 0) + count);
    }
    const [modalDelta = 1] = [...framesByDelta.entries()].sort((a, b) => b[1] - a[1])[0] ?? [];
    const nominalFps = timescale / modalDelta;
    return {
      frameCount,
      durationSec,
      averageFps: frameCount / durationSec,
      nominalFps,
      missingFrames: Math.max(0, Math.round(durationSec * nominalFps) - frameCount),
    };
  }
  throw new Error(`${filePath} has no readable video track.`);
}
