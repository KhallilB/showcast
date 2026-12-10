import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import type { GifPreviewOptions } from '../../domain/types.ts';
import { resolveFfmpegBinary } from './ffmpeg.ts';

const runFfmpeg = promisify(execFile);

export async function writeGifPreview(
  sourcePath: string,
  outputPath: string,
  { durationSeconds, width }: Required<Pick<GifPreviewOptions, 'durationSeconds' | 'width'>>,
): Promise<string> {
  const ffmpeg = resolveFfmpegBinary();
  const requirement =
    'GIF previews require FFmpeg with GIF and palette filter support. Install a full build or set FFMPEG_PATH.';
  if (!ffmpeg) throw new Error(requirement);
  const destination = path.resolve(outputPath);
  const parent = path.dirname(destination);
  fs.mkdirSync(parent, { recursive: true });
  const directory = fs.mkdtempSync(path.join(parent, '.showcast-gif-'));
  const temporaryPath = path.join(directory, 'preview.gif');
  const palette = path.join(directory, 'palette.png');
  const clipLength = String(Math.max(1 / 12, durationSeconds));
  const input = [
    '-hide_banner',
    '-loglevel',
    'error',
    '-nostdin',
    '-t',
    clipLength,
    '-i',
    path.resolve(sourcePath),
  ];
  const resize = `fps=12:start_time=0:round=up,scale='min(iw,${width})':-1:flags=lanczos`;
  try {
    try {
      // Two passes share one palette across frames without buffering the whole clip.
      await runFfmpeg(ffmpeg, [
        ...input,
        '-vf',
        `${resize},palettegen`,
        '-frames:v',
        '1',
        '-update',
        '1',
        palette,
      ]);
      await runFfmpeg(ffmpeg, [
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
    } catch (cause) {
      throw new Error(`Could not encode the GIF preview. ${requirement}`, { cause });
    }
    fs.renameSync(temporaryPath, destination);
    return outputPath;
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
}
