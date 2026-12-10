import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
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

test('gifski is optional and a missing executable preserves the published GIF', async (t) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'showcast-optional-gifski-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const source = path.join(directory, 'take.mp4');
  const output = path.join(directory, 'preview.gif');
  execFileSync('ffmpeg', [
    '-loglevel',
    'error',
    '-f',
    'lavfi',
    '-i',
    'testsrc2=s=64x36:r=12:d=1',
    source,
  ]);
  const original = process.env.GIFSKI_PATH;
  process.env.GIFSKI_PATH = path.join(directory, 'missing-gifski');
  t.after(() => {
    if (original === undefined) delete process.env.GIFSKI_PATH;
    else process.env.GIFSKI_PATH = original;
  });

  const clip = { startSeconds: 0, durationSeconds: 1, width: 48 };
  await writeGifPreview(source, output, clip);
  const published = fs.readFileSync(output);
  await assert.rejects(
    writeGifPreview(source, output, { ...clip, encoder: 'gifski' }),
    /install gifski.*GIFSKI_PATH/i,
  );
  assert.deepEqual(fs.readFileSync(output), published);
  assert.deepEqual(fs.readdirSync(directory).sort(), ['preview.gif', 'take.mp4']);
});

test('gifski encodes the selected frames at the requested size and clip timing', async (t) => {
  if (spawnSync(process.env.GIFSKI_PATH || 'gifski', ['--version']).status !== 0) {
    t.skip('Install gifski to exercise the optional encoder');
    return;
  }
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'showcast-gifski-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const source = path.join(directory, 'take.mp4');
  const output = path.join(directory, 'preview.gif');
  execFileSync('ffmpeg', [
    '-loglevel',
    'error',
    '-f',
    'lavfi',
    '-i',
    'testsrc2=s=96x64:r=12:d=2',
    source,
  ]);
  const clip = { startSeconds: 1, durationSeconds: 1, width: 48, encoder: 'gifski' } as const;
  await writeGifPreview(source, output, clip);
  const gif = fs.readFileSync(output);
  assert.equal(gif.readUInt16LE(6), 48);
  assert.equal(gif.readUInt16LE(8), 32);
  assert.ok(gif.includes(Buffer.from('NETSCAPE2.0')));
  const duration = execFileSync(
    'ffprobe',
    ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', output],
    { encoding: 'utf8' },
  );
  assert.ok(Math.abs(Number(duration) - 1) < 0.02, duration);
  await assert.rejects(
    writeGifPreview(source, output, { ...clip, startSeconds: 3 }),
    /startSeconds/,
  );
  assert.deepEqual(fs.readFileSync(output), gif);
});

for (const encoder of ['ffmpeg', 'gifski'] as const) {
  test(`${encoder} exports 25 frames in one second at 25 fps`, async (t) => {
    if (
      encoder === 'gifski' &&
      spawnSync(process.env.GIFSKI_PATH || 'gifski', ['--version']).status !== 0
    ) {
      t.skip('Install gifski to exercise the optional encoder');
      return;
    }
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'showcast-gif-fps-'));
    t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
    const source = path.join(directory, 'motion.mp4');
    const output = path.join(directory, 'motion.gif');
    execFileSync('ffmpeg', [
      '-loglevel',
      'error',
      '-f',
      'lavfi',
      '-i',
      'testsrc2=s=160x90:r=50:d=2',
      source,
    ]);
    await writeGifPreview(source, output, {
      startSeconds: 0.5,
      durationSeconds: 1,
      width: 160,
      fps: 25,
      encoder,
    });
    const probe = JSON.parse(
      execFileSync(
        'ffprobe',
        ['-v', 'error', '-show_entries', 'frame=pts_time,duration_time', '-of', 'json', output],
        { encoding: 'utf8' },
      ),
    );
    assert.equal(probe.frames.length, 25);
    assert.equal(Number(probe.frames[0].pts_time), 0);
    assert.ok(
      probe.frames.every(
        (frame: { duration_time: string }) => Number(frame.duration_time) === 0.04,
      ),
    );
  });
}
