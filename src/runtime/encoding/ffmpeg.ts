import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export interface ResolveFfmpegOptions {
  env?: NodeJS.ProcessEnv;
  existsSync?: (candidatePath: string) => boolean;
  readdirSync?: (directoryPath: string) => string[];
  findOnPath?: () => string | null;
  homeDir?: string;
  platform?: NodeJS.Platform;
}

export interface FfmpegCapabilities {
  supportsVp9: boolean;
  supportsH264Mp4: boolean;
}

function findSystemFfmpegOnPath(): string | null {
  const lookupCommand = process.platform === 'win32' ? 'where' : 'which';
  try {
    const output = execFileSync(lookupCommand, ['ffmpeg'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    const firstMatch = output.split(/\r?\n/)[0]?.trim();
    return firstMatch || null;
  } catch {
    return null;
  }
}

export function resolveFfmpegBinary({
  env = process.env,
  existsSync = fs.existsSync,
  readdirSync = fs.readdirSync,
  findOnPath = findSystemFfmpegOnPath,
  homeDir = os.homedir(),
  platform = process.platform,
}: ResolveFfmpegOptions = {}): string | null {
  if (env.FFMPEG_PATH && existsSync(env.FFMPEG_PATH)) {
    return env.FFMPEG_PATH;
  }

  const systemBinary = findOnPath();
  if (systemBinary && existsSync(systemBinary)) {
    return systemBinary;
  }

  const playwrightCacheRoots =
    platform === 'darwin'
      ? [path.join(homeDir, 'Library/Caches/ms-playwright')]
      : platform === 'win32'
        ? [path.join(env.LOCALAPPDATA || path.join(homeDir, 'AppData/Local'), 'ms-playwright')]
        : [path.join(homeDir, '.cache/ms-playwright')];

  const cachedBinaryName =
    platform === 'darwin'
      ? 'ffmpeg-mac'
      : platform === 'win32'
        ? 'ffmpeg-win64.exe'
        : 'ffmpeg-linux';

  for (const cacheRoot of playwrightCacheRoots) {
    if (!existsSync(cacheRoot)) continue;
    const ffmpegFolders = readdirSync(cacheRoot)
      .filter((entry) => entry.startsWith('ffmpeg-'))
      .sort()
      .reverse();

    for (const folder of ffmpegFolders) {
      const candidate = path.join(cacheRoot, folder, cachedBinaryName);
      if (existsSync(candidate)) return candidate;
    }
  }

  return null;
}

// Playwright's bundled FFmpeg omits libx264 and audio encoders, so we probe before choosing a muxer.
export function probeFfmpegCapabilities(
  ffmpegBinaryPath: string | null,
  readEncodersOutput?: (binaryPath: string) => string,
): FfmpegCapabilities {
  if (!ffmpegBinaryPath) {
    return { supportsVp9: false, supportsH264Mp4: false };
  }

  const runProbe =
    readEncodersOutput ??
    ((binaryPath: string) =>
      execFileSync(binaryPath, ['-encoders'], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      }));

  try {
    const encodersText = runProbe(ffmpegBinaryPath);
    const hasVp9 = encodersText.includes('libvpx-vp9');
    const hasH264 = encodersText.includes('libx264');
    const hasAudio = encodersText.includes('aac') && encodersText.includes('opus');
    return {
      supportsVp9: hasVp9,
      supportsH264Mp4: hasH264 && hasAudio,
    };
  } catch {
    return { supportsVp9: false, supportsH264Mp4: false };
  }
}
