import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { closeFragmentGaps, type FragmentRepair } from '../../domain/mp4-fragments.ts';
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

// Patches only the moof boxes in place, so a long take is never read whole.
export function closeMp4FragmentGaps(mp4Path: string): FragmentRepair[] {
  const fd = fs.openSync(mp4Path, 'r+');
  try {
    const fileSize = fs.fstatSync(fd).size;
    const header = Buffer.alloc(16);
    const moofs: { position: number; bytes: Buffer }[] = [];
    for (let position = 0; position + 8 <= fileSize; ) {
      fs.readSync(fd, header, 0, 16, position);
      let size = header.readUInt32BE(0);
      if (size === 1) size = Number(header.readBigUInt64BE(8));
      else if (size === 0) size = fileSize - position;
      if (size < 8) break;
      if (header.toString('latin1', 4, 8) === 'moof') {
        const bytes = Buffer.alloc(size);
        fs.readSync(fd, bytes, 0, size, position);
        moofs.push({ position, bytes });
      }
      position += size;
    }

    const joinedMoofs = Buffer.concat(moofs.map((moof) => moof.bytes));
    const repairs = closeFragmentGaps(joinedMoofs);
    if (repairs.length === 0) return repairs;
    let joinedOffset = 0;
    for (const moof of moofs) {
      fs.writeSync(fd, joinedMoofs, joinedOffset, moof.bytes.length, moof.position);
      joinedOffset += moof.bytes.length;
    }
    return repairs;
  } finally {
    fs.closeSync(fd);
  }
}

// Rewrites sourceMp4Path's fragment durations first: avconvert ignores tfdt and would close held-frame gaps.
export function finalizeMp4FastStart(
  sourceMp4Path: string,
  mp4OutputPath: string,
  ffmpegBinary: string | null,
  supportsH264Mp4: boolean,
): void {
  closeMp4FragmentGaps(sourceMp4Path);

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
