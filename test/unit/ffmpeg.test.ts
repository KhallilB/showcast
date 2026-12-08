import assert from 'node:assert/strict';
import test from 'node:test';
import { probeFfmpegCapabilities, resolveFfmpegBinary } from '../../src/index.ts';

test('resolveFfmpegBinary and probeFfmpegCapabilities distinguish full vs stripped FFmpeg', () => {
  const envPath = resolveFfmpegBinary({
    env: { FFMPEG_PATH: '/opt/bin/ffmpeg' },
    existsSync: (candidate) => candidate === '/opt/bin/ffmpeg',
    readdirSync: () => [],
    findOnPath: () => null,
    homeDir: '/Users/demo',
    platform: 'darwin',
  });
  assert.equal(envPath, '/opt/bin/ffmpeg');

  const cachePath = resolveFfmpegBinary({
    env: {},
    existsSync: (candidate) =>
      candidate === '/Users/demo/Library/Caches/ms-playwright' ||
      candidate === '/Users/demo/Library/Caches/ms-playwright/ffmpeg-1013/ffmpeg-mac',
    readdirSync: () => ['chromium-1200', 'ffmpeg-1011', 'ffmpeg-1013'],
    findOnPath: () => null,
    homeDir: '/Users/demo',
    platform: 'darwin',
  });
  assert.equal(cachePath, '/Users/demo/Library/Caches/ms-playwright/ffmpeg-1013/ffmpeg-mac');

  const stripped = probeFfmpegCapabilities('/cache/ffmpeg-mac', () => ' V....D libvpx-vp9\n');
  assert.equal(stripped.supportsVp9, true);
  assert.equal(stripped.supportsH264Mp4, false);

  const full = probeFfmpegCapabilities(
    '/usr/local/bin/ffmpeg',
    () => ' V....D libvpx-vp9\n V....D libx264\n A....D aac\n A....D libopus\n',
  );
  assert.equal(full.supportsVp9, true);
  assert.equal(full.supportsH264Mp4, true);
});
