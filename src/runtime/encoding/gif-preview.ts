import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { DEFAULT_GIF_FPS } from '../../domain/presets.ts';
import type { GifPreviewOptions } from '../../domain/types.ts';
import { resolveFfmpegBinary } from './ffmpeg.ts';
import { encodeWithGifski } from './gifski.ts';

const runFfmpeg = promisify(execFile);

export async function writeGifPreview(
  sourcePath: string,
  outputPath: string,
  {
    startSeconds,
    durationSeconds,
    width,
    encoder = 'ffmpeg',
    fps = DEFAULT_GIF_FPS,
  }: Pick<GifPreviewOptions, 'encoder' | 'fps'> &
    Required<Pick<GifPreviewOptions, 'startSeconds' | 'durationSeconds' | 'width'>>,
): Promise<string> {
  const ffmpeg = resolveFfmpegBinary();
  const requirement =
    encoder === 'gifski'
      ? 'GIF frame extraction requires FFmpeg. Install a full build or set FFMPEG_PATH.'
      : 'GIF previews require FFmpeg with GIF and palette filter support. Install a full build or set FFMPEG_PATH.';
  if (!ffmpeg) throw new Error(requirement);
  const destination = path.resolve(outputPath);
  const parent = path.dirname(destination);
  fs.mkdirSync(parent, { recursive: true });
  const directory = fs.mkdtempSync(path.join(parent, '.showcast-gif-'));
  const temporaryPath = path.join(directory, 'preview.gif');
  const clipLength = String(Math.max(1 / fps, durationSeconds));
  const input = [
    '-hide_banner',
    '-loglevel',
    'error',
    '-nostdin',
    '-ss',
    String(startSeconds),
    '-t',
    clipLength,
    '-i',
    path.resolve(sourcePath),
  ];
  const resize = `fps=${fps}:start_time=0:round=up,scale='min(iw,${width})':-1:flags=lanczos`;
  try {
    if (encoder === 'gifski') {
      await encodeWithGifski(ffmpeg, input, resize, clipLength, width, fps, temporaryPath);
    } else {
      const palette = path.join(directory, 'palette.png');
      const encode = (args: string[]) =>
        runFfmpeg(ffmpeg, args).catch((cause: unknown) => {
          throw new Error(`Could not encode the GIF preview. ${requirement}`, { cause });
        });
      // Two passes share one palette across frames without buffering the whole clip.
      await encode([
        ...input,
        '-vf',
        `${resize},palettegen`,
        '-frames:v',
        '1',
        '-update',
        '1',
        palette,
      ]);
      if (!fs.existsSync(palette)) {
        throw new RangeError('No preview frames. Choose a startSeconds within the recording.');
      }
      await encode([
        ...input,
        '-i',
        palette,
        '-filter_complex',
        `[0:v]${resize}[v];[v][1:v]paletteuse=dither=bayer:diff_mode=rectangle`,
        '-an',
        '-t',
        clipLength,
        '-loop',
        '0',
        temporaryPath,
      ]);
    }
    fs.renameSync(temporaryPath, destination);
    return outputPath;
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
}
