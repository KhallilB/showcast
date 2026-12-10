import { execFile, spawn } from 'node:child_process';
import { once } from 'node:events';
import type { Writable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { promisify } from 'node:util';

const runGifski = promisify(execFile);

export async function encodeWithGifski(
  ffmpeg: string,
  input: string[],
  resize: string,
  clipLength: string,
  width: number,
  fps: number,
  output: string,
): Promise<void> {
  const decoder = spawn(
    ffmpeg,
    [
      ...input,
      '-vf',
      `${resize}:out_color_matrix=bt709:out_range=tv`,
      '-t',
      clipLength,
      '-pix_fmt',
      'yuv444p',
      '-f',
      'yuv4mpegpipe',
      'pipe:1',
    ],
    { stdio: ['ignore', 'pipe', 'inherit'] },
  );
  const encoder = runGifski(process.env.GIFSKI_PATH || 'gifski', [
    '--quiet',
    '--quality',
    '100',
    '--fps',
    String(fps),
    '--width',
    String(width),
    '--y4m-color-override',
    'bt709',
    '--output',
    output,
    '-',
  ]);

  // Both children must exit before the caller can remove an incomplete preview.
  const [encoded, decoded, transferred] = await Promise.allSettled([
    encoder.catch((cause: unknown) => {
      decoder.kill();
      throw cause;
    }),
    once(decoder, 'close'),
    pipeline(decoder.stdout, encoder.child.stdin as Writable),
  ]);
  if (encoded.status === 'rejected') {
    const cause = encoded.reason as NodeJS.ErrnoException & { stderr?: string };
    if (cause.code === 'ENOENT') {
      throw new Error('Install gifski on PATH or set GIFSKI_PATH to its executable.', { cause });
    }
    if (
      decoded.status === 'fulfilled' &&
      decoded.value[0] === 0 &&
      cause.stderr?.includes('no usable frames')
    ) {
      throw new RangeError('No preview frames. Choose a startSeconds within the recording.');
    }
    throw new Error('Could not encode the GIF preview with gifski.', { cause });
  }
  if (decoded.status === 'rejected') throw decoded.reason;
  if (decoded.value[0] !== 0) throw new Error('FFmpeg failed to extract frames for gifski.');
  if (transferred.status === 'rejected') throw transferred.reason;
}
