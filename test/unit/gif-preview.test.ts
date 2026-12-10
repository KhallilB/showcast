import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { writeGifPreview } from '../../src/runtime/encoding/gif-preview.ts';

test('an encoder failure preserves the previous preview and cleans up temporary files', async (t) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'showcast-preview-failure-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const output = path.join(directory, 'preview.gif');
  fs.writeFileSync(output, 'previous preview');
  const originalBinary = process.env.FFMPEG_PATH;
  process.env.FFMPEG_PATH = process.execPath;
  t.after(() => {
    if (originalBinary === undefined) delete process.env.FFMPEG_PATH;
    else process.env.FFMPEG_PATH = originalBinary;
  });
  await assert.rejects(
    writeGifPreview(path.join(directory, 'take.mp4'), output, {
      startSeconds: 0,
      width: 240,
      durationSeconds: 1,
    }),
    /Could not encode the GIF preview.*FFMPEG_PATH/,
  );
  assert.deepEqual(fs.readdirSync(directory), ['preview.gif']);
  assert.equal(fs.readFileSync(output, 'utf8'), 'previous preview');
});
