import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import type { PendingKeyframe } from '../../domain/types.ts';

export function runCommandWithDiagnostics(binaryPath: string, args: string[]): void {
  try {
    execFileSync(binaryPath, args, { stdio: ['ignore', 'ignore', 'pipe'] });
  } catch (error) {
    const stderr =
      error && typeof error === 'object' && 'stderr' in error && Buffer.isBuffer(error.stderr)
        ? error.stderr.toString('utf8').trim()
        : String(error);
    throw new Error(`Video encoding failed (${path.basename(binaryPath)}): ${stderr}`);
  }
}

export function finalizeMp4FastStart(
  sourceMp4Path: string,
  mp4OutputPath: string,
  ffmpegBinary: string | null,
  supportsH264Mp4: boolean,
): void {
  if (ffmpegBinary && supportsH264Mp4) {
    runCommandWithDiagnostics(ffmpegBinary, [
      '-y',
      '-i',
      sourceMp4Path,
      '-c',
      'copy',
      '-movflags',
      '+faststart',
      mp4OutputPath,
    ]);
    return;
  }

  if (process.platform === 'darwin' && fs.existsSync('/usr/bin/avconvert')) {
    runCommandWithDiagnostics('/usr/bin/avconvert', [
      '--source',
      sourceMp4Path,
      '--preset',
      'PresetPassthrough',
      '--output',
      mp4OutputPath,
      '--replace',
    ]);
    return;
  }

  fs.copyFileSync(sourceMp4Path, mp4OutputPath);
}

export function extractKeyframesWithFfmpeg(
  ffmpegBinary: string,
  masterVideoPath: string,
  pendingKeyframes: PendingKeyframe[],
): void {
  for (const keyframe of pendingKeyframes) {
    fs.mkdirSync(path.dirname(keyframe.filePath), { recursive: true });
    const timestampSeconds = Math.max(0, keyframe.timestampMs / 1000).toFixed(3);
    runCommandWithDiagnostics(ffmpegBinary, [
      '-y',
      '-ss',
      timestampSeconds,
      '-i',
      masterVideoPath,
      '-frames:v',
      '1',
      '-update',
      '1',
      keyframe.filePath,
    ]);
  }
}
