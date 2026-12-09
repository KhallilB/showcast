import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { chromium } from 'playwright';
import { createStudioStage } from '../../src/index.ts';

const HOLD_MS = 150;

interface Box {
  type: string;
  start: number;
  end: number;
}

function children(buffer: Buffer, parent: Box): Box[] {
  const boxes: Box[] = [];
  let offset = parent.start;
  while (offset + 8 <= parent.end) {
    let size = buffer.readUInt32BE(offset);
    let headerSize = 8;
    if (size === 1) {
      size = Number(buffer.readBigUInt64BE(offset + 8));
      headerSize = 16;
    } else if (size === 0) {
      size = parent.end - offset;
    }
    if (size < headerSize) break;
    const type = buffer.toString('latin1', offset + 4, offset + 8);
    boxes.push({ type, start: offset + headerSize, end: offset + size });
    offset += size;
  }
  return boxes;
}

function child(buffer: Buffer, parent: Box | undefined, type: string): Box | undefined {
  return parent && children(buffer, parent).find((box) => box.type === type);
}

// Per-frame durations (ms) and 1-based sync sample numbers from a non-fragmented MP4's video track.
function readVideoSampleTable(
  filePath: string,
): { frameDurationsMs: number[]; syncSamples: number[] } | null {
  const buffer = fs.readFileSync(filePath);
  const moov = child(buffer, { type: 'file', start: 0, end: buffer.length }, 'moov');
  for (const trak of moov ? children(buffer, moov).filter((box) => box.type === 'trak') : []) {
    const mdia = child(buffer, trak, 'mdia');
    const hdlr = child(buffer, mdia, 'hdlr');
    if (!hdlr || buffer.toString('latin1', hdlr.start + 8, hdlr.start + 12) !== 'vide') continue;
    const mdhd = child(buffer, mdia, 'mdhd');
    const stbl = child(buffer, child(buffer, mdia, 'minf'), 'stbl');
    const stts = child(buffer, stbl, 'stts');
    const stss = child(buffer, stbl, 'stss');
    if (!mdhd || !stts || !stss) return null;
    const timescale = buffer.readUInt32BE(
      mdhd.start + (buffer.readUInt8(mdhd.start) === 1 ? 20 : 12),
    );
    const frameDurationsMs: number[] = [];
    for (let entry = 0; entry < buffer.readUInt32BE(stts.start + 4); entry++) {
      const count = buffer.readUInt32BE(stts.start + 8 + entry * 8);
      const delta = buffer.readUInt32BE(stts.start + 12 + entry * 8);
      for (let frame = 0; frame < count; frame++) frameDurationsMs.push((delta / timescale) * 1000);
    }
    const syncSamples: number[] = [];
    for (let entry = 0; entry < buffer.readUInt32BE(stss.start + 4); entry++) {
      syncSamples.push(buffer.readUInt32BE(stss.start + 8 + entry * 4));
    }
    return { frameDurationsMs, syncSamples };
  }
  return null;
}

test('direct capture keeps the held frame before each MediaRecorder keyframe', async (t) => {
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'showcast-fragment-smoke-'));
  // Repaints every HOLD_MS, so tab capture emits one long-held frame per change and Chrome's
  // ~100-frame keyframe interval lands on a held frame about 15 s in.
  const server = http.createServer((_req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(`<!doctype html>
      <body style="margin:0;background:#000">
        <script>
          const tick = () => {
            const dark = Math.floor(performance.now() / ${HOLD_MS}) % 2 === 0;
            document.body.style.background = dark ? '#000' : '#fff';
            requestAnimationFrame(tick);
          };
          requestAnimationFrame(tick);
        </script>
      </body>`);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;

  try {
    const stage = await createStudioStage(chromium, {
      appUrl: `http://127.0.0.1:${port}/`,
      width: 640,
      height: 360,
      deviceScaleFactor: 1,
      fps: 30,
    });
    await stage.rawSleep(19_000);
    const result = await stage.finish({ outDir, baseName: 'fragment-timing' });
    assert.equal(result.errors.length, 0);

    if (result.captureMode !== 'direct-gpu') {
      t.skip('screencast fallback does not use MediaRecorder fragments');
      return;
    }
    const table = readVideoSampleTable(result.mp4Path);
    if (!table) {
      t.skip('no remuxer here, so the MP4 stays fragmented and keeps its tfdt timing');
      return;
    }

    const laterKeyframes = table.syncSamples.filter((sample) => sample > 1);
    assert.ok(laterKeyframes.length > 0, `Expected a keyframe after frame 1: ${table.syncSamples}`);
    for (const keyframe of laterKeyframes) {
      const heldMs = table.frameDurationsMs[keyframe - 2] ?? 0;
      assert.ok(
        heldMs >= HOLD_MS * 0.6,
        `Frame before keyframe ${keyframe} lasts ${heldMs.toFixed(1)}ms; the page held it ~${HOLD_MS}ms, so later video shifts early.`,
      );
    }
  } finally {
    server.close();
    fs.rmSync(outDir, { recursive: true, force: true });
  }
});
