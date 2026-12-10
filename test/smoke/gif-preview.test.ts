import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { writeGifPreview } from '../../src/runtime/encoding/gif-preview.ts';

test('preview seeks past the intro in both palette and GIF passes', async (t) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'showcast-preview-seek-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const source = path.join(directory, 'two-scenes.mp4');
  const output = path.join(directory, 'clip.gif');
  execFileSync('ffmpeg', [
    '-loglevel',
    'error',
    '-f',
    'lavfi',
    '-i',
    'color=red:s=32x32:d=1',
    '-f',
    'lavfi',
    '-i',
    'color=blue:s=32x32:d=1',
    '-filter_complex',
    'concat=n=2:v=1:a=0',
    source,
  ]);
  await writeGifPreview(source, output, { startSeconds: 1, durationSeconds: 0.5, width: 32 });
  const pixel = execFileSync('ffmpeg', [
    '-loglevel',
    'error',
    '-i',
    output,
    '-frames:v',
    '1',
    '-vf',
    'scale=1:1',
    '-pix_fmt',
    'rgb24',
    '-f',
    'rawvideo',
    '-',
  ]);
  assert.ok(
    pixel.readUInt8(2) > 200 && pixel.readUInt8(0) < 30,
    `Expected the blue scene, got RGB ${[...pixel]}`,
  );
  const published = fs.readFileSync(output);
  await assert.rejects(
    writeGifPreview(source, output, { startSeconds: 3, durationSeconds: 1, width: 32 }),
    /startSeconds/,
  );
  assert.deepEqual(fs.readFileSync(output), published);
});
