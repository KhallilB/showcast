import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { chromium } from 'playwright';
import { createStudioStage } from '../../src/index.ts';
import { finalizeMp4FastStart } from '../../src/runtime/encoding/encoder-commands.ts';

interface Box {
  type: string;
  start: number;
  end: number;
}

function childBoxes(mp4: Buffer, start: number, end: number): Box[] {
  const boxes: Box[] = [];
  for (let offset = start; offset + 8 <= end; ) {
    const size = mp4.readUInt32BE(offset) || end - offset;
    boxes.push({
      type: mp4.toString('latin1', offset + 4, offset + 8),
      start: offset + 8,
      end: offset + size,
    });
    offset += size;
  }
  return boxes;
}

function child(mp4: Buffer, parent: Box, type: string): Box {
  const found = childBoxes(mp4, parent.start, parent.end).find((box) => box.type === type);
  assert.ok(found, `Missing ${type} box.`);
  return found;
}

function videoTrack(mp4: Buffer): { trackId: number; timescale: number; sttsDurations: number[] } {
  const moov = childBoxes(mp4, 0, mp4.length).find((box) => box.type === 'moov');
  assert.ok(moov, 'Missing moov box.');
  for (const trak of childBoxes(mp4, moov.start, moov.end).filter((box) => box.type === 'trak')) {
    const mdia = child(mp4, trak, 'mdia');
    if (
      mp4.toString(
        'latin1',
        child(mp4, mdia, 'hdlr').start + 8,
        child(mp4, mdia, 'hdlr').start + 12,
      ) !== 'vide'
    )
      continue;
    const tkhd = child(mp4, trak, 'tkhd');
    const mdhd = child(mp4, mdia, 'mdhd');
    const stts = child(mp4, child(mp4, child(mp4, mdia, 'minf'), 'stbl'), 'stts');
    const sttsDurations: number[] = [];
    for (let entry = 0; entry < mp4.readUInt32BE(stts.start + 4); entry++) {
      const count = mp4.readUInt32BE(stts.start + 8 + entry * 8);
      sttsDurations.push(
        ...Array<number>(count).fill(mp4.readUInt32BE(stts.start + 12 + entry * 8)),
      );
    }
    return {
      trackId: mp4.readUInt32BE(tkhd.start + (mp4[tkhd.start] === 1 ? 20 : 12)),
      timescale: mp4.readUInt32BE(mdhd.start + (mp4[mdhd.start] === 1 ? 20 : 12)),
      sttsDurations,
    };
  }
  assert.fail('Missing video track.');
}

// Assumes MediaRecorder's layout: one trun per traf, per-sample durations present.
function videoFragments(
  mp4: Buffer,
  trackId: number,
): { startTicks: number; durations: number[] }[] {
  const fragments: { startTicks: number; durations: number[] }[] = [];
  for (const moof of childBoxes(mp4, 0, mp4.length).filter((box) => box.type === 'moof')) {
    for (const traf of childBoxes(mp4, moof.start, moof.end).filter((box) => box.type === 'traf')) {
      if (mp4.readUInt32BE(child(mp4, traf, 'tfhd').start + 4) !== trackId) continue;
      const tfdt = child(mp4, traf, 'tfdt');
      const trun = child(mp4, traf, 'trun');
      const flags = mp4.readUInt32BE(trun.start) & 0xffffff;
      assert.ok(flags & 0x100, 'Expected per-sample durations in trun.');
      const stride = [0x200, 0x400, 0x800].reduce(
        (bytes, flag) => bytes + (flags & flag ? 4 : 0),
        4,
      );
      let cursor = trun.start + 8 + (flags & 0x1 ? 4 : 0) + (flags & 0x4 ? 4 : 0);
      const durations: number[] = [];
      for (let sample = 0; sample < mp4.readUInt32BE(trun.start + 4); sample++, cursor += stride) {
        durations.push(mp4.readUInt32BE(cursor));
      }
      const startTicks =
        mp4[tfdt.start] === 1
          ? Number(mp4.readBigUInt64BE(tfdt.start + 4))
          : mp4.readUInt32BE(tfdt.start + 4);
      fragments.push({ startTicks, durations });
    }
  }
  return fragments;
}

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);

test('fast-start keeps a frame held across a keyframe boundary on the timeline', async (t) => {
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'showcast-fast-start-'));
  const rawPath = path.join(outDir, 'raw.mp4');
  // Repaints every frame, or every 200 ms in step mode, so MediaRecorder's ~100-frame keyframe lands on a hold.
  const server = http.createServer((_req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(`<!doctype html><body style="margin:0;background:#111">
      <div id="counter" style="font:96px sans-serif;color:#fff;padding:40px">0</div>
      <script>
        const counter = document.getElementById('counter');
        let frame = 0;
        const tick = () => {
          frame++;
          const label = window.mode === 'step' ? 's' + Math.floor(performance.now() / 200) : 'c' + frame;
          if (counter.textContent !== label) counter.textContent = label;
          requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      </script>`);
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
    const browser = stage.page.context().browser();
    try {
      if (stage.captureMode !== 'direct-gpu') {
        t.skip(`MediaRecorder fragments need direct capture; got ${stage.captureMode}.`);
        return;
      }
      const setMode = (mode: string) =>
        stage.appFrame()?.evaluate((nextMode) => {
          (window as unknown as { mode: string }).mode = nextMode;
        }, mode);

      await stage.rawSleep(2000);
      await setMode('step');
      await stage.rawSleep(12000);
      await setMode('run');
      await stage.rawSleep(500);

      const stop = await stage.page.evaluate(() => window.__showcast.stopDirectCapture());
      assert.match(stop.mimeType, /^video\/mp4/);
      const rawChunks: Buffer[] = [];
      for (let offset = 0; offset < stop.byteLength; offset += 4 << 20) {
        const chunk = await stage.page.evaluate(
          ({ start }) => window.__showcast.readDirectCaptureChunk(start, 4 << 20),
          { start: offset },
        );
        rawChunks.push(Buffer.from(chunk, 'base64'));
      }
      fs.writeFileSync(rawPath, Buffer.concat(rawChunks));
    } finally {
      await browser?.close();
    }

    const raw = fs.readFileSync(rawPath);
    const rawVideo = videoTrack(raw);
    const rawFragments = videoFragments(raw, rawVideo.trackId);
    const heldGapsMs = rawFragments.slice(1).map((fragment, index) => {
      const previous = rawFragments[index];
      assert.ok(previous);
      return (
        ((fragment.startTicks - previous.startTicks - sum(previous.durations)) /
          rawVideo.timescale) *
        1000
      );
    });
    assert.ok(
      heldGapsMs.some((gapMs) => gapMs >= 100),
      `Expected a frame held across a keyframe boundary; gaps were ${heldGapsMs.map(Math.round).join(', ')} ms.`,
    );

    const finalPath = path.join(outDir, 'final.mp4');
    finalizeMp4FastStart(rawPath, finalPath, null, false);
    const final = fs.readFileSync(finalPath);
    const finalVideo = videoTrack(final);
    const finalIsFragmented = childBoxes(final, 0, final.length).some((box) => box.type === 'moof');
    const finalFragments = finalIsFragmented ? videoFragments(final, finalVideo.trackId) : null;

    let firstSampleIndex = 0;
    for (const [index, fragment] of rawFragments.entries()) {
      const expectedS = fragment.startTicks / rawVideo.timescale;
      const previous = finalFragments?.[index - 1];
      const actualS = finalFragments
        ? previous
          ? (previous.startTicks + sum(previous.durations)) / finalVideo.timescale
          : 0
        : sum(finalVideo.sttsDurations.slice(0, firstSampleIndex)) / finalVideo.timescale;
      const shiftMs = (actualS - expectedS) * 1000;
      assert.ok(
        Math.abs(shiftMs) < 2,
        `Fragment ${index} starts ${shiftMs.toFixed(1)} ms off its recorded time ${expectedS.toFixed(3)} s.`,
      );
      firstSampleIndex += fragment.durations.length;
    }
  } finally {
    server.close();
    fs.rmSync(outDir, { recursive: true, force: true });
  }
});
