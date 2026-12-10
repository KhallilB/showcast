import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { type FragmentGapFill, fillFragmentGaps } from '../../domain/mp4-fragments.ts';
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

// Reads only the top-level moof boxes, so mdat payloads never load into memory.
export function fillFragmentGapsInFile(filePath: string): FragmentGapFill[] {
  const fd = fs.openSync(filePath, 'r+');
  try {
    const fileSize = fs.fstatSync(fd).size;
    const header = Buffer.alloc(16);
    const moofs: { offset: number; bytes: Buffer }[] = [];
    let offset = 0;
    while (offset + 8 <= fileSize) {
      fs.readSync(fd, header, 0, 16, offset);
      let size = header.readUInt32BE(0);
      if (size === 1) size = Number(header.readBigUInt64BE(8));
      else if (size === 0) size = fileSize - offset;
      if (size < 8 || offset + size > fileSize) break;
      if (header.toString('latin1', 4, 8) === 'moof') {
        const bytes = Buffer.alloc(size);
        fs.readSync(fd, bytes, 0, size, offset);
        moofs.push({ offset, bytes });
      }
      offset += size;
    }

    const fills = fillFragmentGaps(moofs.map((moof) => moof.bytes));
    if (fills.length > 0) {
      for (const moof of moofs) fs.writeSync(fd, moof.bytes, 0, moof.bytes.length, moof.offset);
    }
    return fills;
  } finally {
    fs.closeSync(fd);
  }
}

export function finalizeMp4FastStart(
  sourceMp4Path: string,
  mp4OutputPath: string,
  ffmpegBinary: string | null,
  supportsH264Mp4: boolean,
): void {
  // Rewrites the raw source in place; FFmpeg already honours tfdt, avconvert does not.
  fillFragmentGapsInFile(sourceMp4Path);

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
      // Keep the preceding keyframe so a cue on the final held image still has a frame.
      '-copyts',
      '-noaccurate_seek',
      '-ss',
      timestampSeconds,
      '-i',
      masterVideoPath,
      '-vf',
      `tpad=stop_mode=clone:stop_duration=${Number(timestampSeconds) + 1},select='gte(t,${timestampSeconds})',setpts=PTS-STARTPTS`,
      '-frames:v',
      '1',
      '-update',
      '1',
      keyframe.filePath,
    ]);
  }
}
