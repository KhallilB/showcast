import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import type { Browser, Page, Route } from 'playwright-core';
import type { PendingKeyframe } from '../domain/types.ts';
import { probeFfmpegCapabilities, resolveFfmpegBinary } from './ffmpeg.ts';

export interface MuxVideoInputs {
  browser: Browser;
  tempDirectory: string;
  rawVideoPath: string;
  audioBase64: string;
  webmOutputPath: string;
  mp4OutputPath: string;
  fps?: number;
  videoBitsPerSecond?: number;
}

export interface DirectCaptureFinalizeInputs {
  browser: Browser;
  tempDirectory: string;
  rawDirectPath: string;
  directMimeType: string;
  hasAudio: boolean;
  pendingKeyframes: PendingKeyframe[];
  webmOutputPath: string;
  mp4OutputPath: string;
  fps?: number;
  videoBitsPerSecond?: number;
}

const CHUNK_READ_BYTES = 4 * 1024 * 1024;

function runCommandWithDiagnostics(binaryPath: string, args: string[]): void {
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

function finalizeMp4FastStart(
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

// Serves a local video file with HTTP 206 byte-range support so Chromium `<video>` can seek accurately.
async function fulfillRangeFileRoute(
  route: Route,
  filePath: string,
  contentType: string,
): Promise<void> {
  const stat = fs.statSync(filePath);
  const rangeHeader = route.request().headers().range;

  if (rangeHeader) {
    const match = /bytes=(\d+)-(\d*)/.exec(rangeHeader);
    if (match) {
      const start = Number(match[1]);
      const end = match[2] ? Math.min(Number(match[2]), stat.size - 1) : stat.size - 1;
      const chunk = Buffer.allocUnsafe(Math.max(0, end - start + 1));
      const fd = fs.openSync(filePath, 'r');
      try {
        fs.readSync(fd, chunk, 0, chunk.length, start);
      } finally {
        fs.closeSync(fd);
      }
      await route.fulfill({
        status: 206,
        headers: {
          'Content-Type': contentType,
          'Accept-Ranges': 'bytes',
          'Content-Range': `bytes ${start}-${end}/${stat.size}`,
          'Content-Length': String(chunk.length),
        },
        body: chunk,
      });
      return;
    }
  }

  await route.fulfill({
    status: 200,
    headers: {
      'Content-Type': contentType,
      'Accept-Ranges': 'bytes',
      'Content-Length': String(stat.size),
    },
    body: fs.readFileSync(filePath),
  });
}

async function streamPageBlobToFile(
  page: Page,
  blobKey: string,
  byteLength: number,
  targetPath: string,
): Promise<void> {
  const fd = fs.openSync(targetPath, 'w');
  try {
    for (let offset = 0; offset < byteLength; offset += CHUNK_READ_BYTES) {
      const chunkBase64 = await page.evaluate(
        async ({ key, start, length }) => {
          const store = window as unknown as Record<string, Blob | undefined>;
          const blob = store[key];
          if (!blob) return '';
          const bytes = new Uint8Array(await blob.slice(start, start + length).arrayBuffer());
          let binary = '';
          for (let index = 0; index < bytes.length; index += 0x8000) {
            binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
          }
          return btoa(binary);
        },
        { key: blobKey, start: offset, length: CHUNK_READ_BYTES },
      );
      if (chunkBase64) {
        fs.writeSync(fd, Buffer.from(chunkBase64, 'base64'));
      }
    }
  } finally {
    fs.closeSync(fd);
  }
}

function extractKeyframesWithFfmpeg(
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

async function postProcessDirectMasterInChromium({
  browser,
  tempDirectory,
  masterPath,
  masterContentType,
  secondaryContainer,
  hasAudio,
  pendingKeyframes,
  secondaryOutputPath,
  videoBitsPerSecond,
}: {
  browser: Browser;
  tempDirectory: string;
  masterPath: string;
  masterContentType: string;
  secondaryContainer: 'webm' | 'mp4';
  hasAudio: boolean;
  pendingKeyframes: PendingKeyframe[];
  secondaryOutputPath: string;
  videoBitsPerSecond: number;
}): Promise<void> {
  const postContext = await browser.newContext();
  const postPage = await postContext.newPage();

  await postPage.route('http://127.0.0.1:19998/**', async (route) => {
    const requestUrl = route.request().url();
    if (requestUrl.includes('/master-video')) {
      return fulfillRangeFileRoute(route, masterPath, masterContentType);
    }
    return route.fulfill({
      status: 200,
      contentType: 'text/html; charset=utf-8',
      body:
        '<!doctype html>' +
        '<video id="seek-video" muted playsinline preload="auto"></video>' +
        '<video id="transcode-video" playsinline preload="auto"></video>' +
        '<canvas id="frame-canvas"></canvas>',
    });
  });

  await postPage.goto('http://127.0.0.1:19998/post');

  if (pendingKeyframes.length > 0) {
    await postPage.evaluate(async () => {
      const video = document.getElementById('seek-video') as HTMLVideoElement;
      video.src = '/master-video';
      await new Promise((resolve, reject) => {
        video.onloadeddata = resolve;
        video.onerror = reject;
      });
    });

    for (const keyframe of pendingKeyframes) {
      fs.mkdirSync(path.dirname(keyframe.filePath), { recursive: true });
      const pngBase64 = await postPage.evaluate(async (timestampMs) => {
        const video = document.getElementById('seek-video') as HTMLVideoElement;
        const canvas = document.getElementById('frame-canvas') as HTMLCanvasElement;
        canvas.width = video.videoWidth || 1600;
        canvas.height = video.videoHeight || 900;

        const maxTime =
          Number.isFinite(video.duration) && video.duration > 0
            ? Math.max(0, video.duration - 0.04)
            : timestampMs / 1000;
        const targetTime = Math.max(0, Math.min(timestampMs / 1000, maxTime));

        if (Math.abs(video.currentTime - targetTime) > 0.005) {
          await new Promise<void>((resolve) => {
            video.onseeked = () => resolve();
            video.currentTime = targetTime;
          });
        }

        const context2d = canvas.getContext('2d');
        context2d?.drawImage(video, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL('image/png');
        return dataUrl.slice(dataUrl.indexOf(',') + 1);
      }, keyframe.timestampMs);

      fs.writeFileSync(keyframe.filePath, Buffer.from(pngBase64, 'base64'));
    }

    await postPage.evaluate(() => {
      const video = document.getElementById('seek-video') as HTMLVideoElement;
      video.removeAttribute('src');
      video.load();
    });
  }

  const transcodeMeta = await postPage.evaluate(
    async ({ container, includeAudio, targetBitrate }) => {
      const video = document.getElementById('transcode-video') as HTMLVideoElement & {
        captureStream(): MediaStream;
      };
      video.muted = !includeAudio;
      video.src = '/master-video';
      await new Promise((resolve, reject) => {
        video.onloadeddata = resolve;
        video.onerror = reject;
      });

      const tracks: MediaStreamTrack[] = [...video.captureStream().getVideoTracks()];
      let audioContext: AudioContext | null = null;
      if (includeAudio) {
        audioContext = new AudioContext({ sampleRate: 48000 });
        const destination = audioContext.createMediaStreamDestination();
        audioContext.createMediaElementSource(video).connect(destination);
        tracks.push(...destination.stream.getAudioTracks());
      }

      const mimeCandidates =
        container === 'webm'
          ? includeAudio
            ? ['video/webm;codecs=vp9,opus', 'video/webm']
            : ['video/webm;codecs=vp9', 'video/webm']
          : includeAudio
            ? [
                'video/mp4;codecs=avc1.640034,mp4a.40.2',
                'video/mp4;codecs=avc1.640033,mp4a.40.2',
                'video/mp4;codecs=avc1.64002A,mp4a.40.2',
                'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
                'video/mp4',
              ]
            : [
                'video/mp4;codecs=avc1.640034',
                'video/mp4;codecs=avc1.640033',
                'video/mp4;codecs=avc1.64002A',
                'video/mp4;codecs=avc1.42E01E',
                'video/mp4',
              ];

      const selectedMime = mimeCandidates.find((mime) => MediaRecorder.isTypeSupported(mime));
      if (!selectedMime) {
        throw new Error(`Chromium MediaRecorder lacks support for ${container} transcoding.`);
      }

      const recorder = new MediaRecorder(new MediaStream(tracks), {
        mimeType: selectedMime,
        videoBitsPerSecond: targetBitrate,
      });
      const chunks: Blob[] = [];
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunks.push(event.data);
      };
      const stopped = new Promise((resolve) => {
        recorder.onstop = resolve;
      });

      recorder.start(1000);
      await video.play();
      await new Promise((resolve) => {
        video.onended = resolve;
      });

      recorder.stop();
      await stopped;
      if (audioContext) await audioContext.close();

      const blob = new Blob(chunks, { type: selectedMime });
      (window as unknown as Record<string, Blob>).__showcastTranscodedBlob = blob;
      return { byteLength: blob.size };
    },
    {
      container: secondaryContainer,
      includeAudio: hasAudio,
      targetBitrate: videoBitsPerSecond,
    },
  );

  if (secondaryContainer === 'mp4') {
    const rawMp4Path = path.join(tempDirectory, 'transcoded-raw.mp4');
    await streamPageBlobToFile(
      postPage,
      '__showcastTranscodedBlob',
      transcodeMeta.byteLength,
      rawMp4Path,
    );
    finalizeMp4FastStart(rawMp4Path, secondaryOutputPath, null, false);
  } else {
    await streamPageBlobToFile(
      postPage,
      '__showcastTranscodedBlob',
      transcodeMeta.byteLength,
      secondaryOutputPath,
    );
  }

  await postContext.close();
}

export async function finalizeDirectCaptureOutputs({
  browser,
  tempDirectory,
  rawDirectPath,
  directMimeType,
  hasAudio,
  pendingKeyframes,
  webmOutputPath,
  mp4OutputPath,
  videoBitsPerSecond = 3_500_000,
}: DirectCaptureFinalizeInputs): Promise<void> {
  const ffmpegBinary = resolveFfmpegBinary();
  const capabilities = probeFfmpegCapabilities(ffmpegBinary);
  const hasFullFfmpeg = Boolean(
    ffmpegBinary && capabilities.supportsVp9 && capabilities.supportsH264Mp4,
  );
  const isMp4Master = directMimeType.startsWith('video/mp4');

  if (isMp4Master) {
    finalizeMp4FastStart(rawDirectPath, mp4OutputPath, ffmpegBinary, capabilities.supportsH264Mp4);
  } else {
    fs.copyFileSync(rawDirectPath, webmOutputPath);
  }

  const masterPath = isMp4Master ? mp4OutputPath : webmOutputPath;

  if (hasFullFfmpeg && ffmpegBinary) {
    await browser.close();
    extractKeyframesWithFfmpeg(ffmpegBinary, masterPath, pendingKeyframes);

    if (isMp4Master) {
      runCommandWithDiagnostics(ffmpegBinary, [
        '-y',
        '-i',
        mp4OutputPath,
        '-c:v',
        'libvpx-vp9',
        '-crf',
        '32',
        '-b:v',
        '0',
        '-deadline',
        'good',
        '-cpu-used',
        '4',
        '-row-mt',
        '1',
        ...(hasAudio ? ['-c:a', 'libopus', '-b:a', '128k'] : ['-an']),
        webmOutputPath,
      ]);
    } else {
      runCommandWithDiagnostics(ffmpegBinary, [
        '-y',
        '-i',
        webmOutputPath,
        '-c:v',
        'libx264',
        '-preset',
        'medium',
        '-crf',
        '21',
        '-pix_fmt',
        'yuv420p',
        ...(hasAudio ? ['-c:a', 'aac', '-b:a', '128k'] : ['-an']),
        '-movflags',
        '+faststart',
        mp4OutputPath,
      ]);
    }
    return;
  }

  await postProcessDirectMasterInChromium({
    browser,
    tempDirectory,
    masterPath,
    masterContentType: isMp4Master ? 'video/mp4' : 'video/webm',
    secondaryContainer: isMp4Master ? 'webm' : 'mp4',
    hasAudio,
    pendingKeyframes,
    secondaryOutputPath: isMp4Master ? webmOutputPath : mp4OutputPath,
    videoBitsPerSecond,
  });
}

function encodeWithFullFfmpeg({
  ffmpegBinary,
  tempDirectory,
  rawVideoPath,
  audioBase64,
  webmOutputPath,
  mp4OutputPath,
  fps,
}: {
  ffmpegBinary: string;
  tempDirectory: string;
  rawVideoPath: string;
  audioBase64: string;
  webmOutputPath: string;
  mp4OutputPath: string;
  fps?: number;
}): void {
  const inputArgs = ['-i', rawVideoPath];
  const rateArgs = fps ? ['-r', String(fps)] : [];
  const webmStreamArgs = ['-map', '0:v:0'];
  const mp4StreamArgs = ['-map', '0:v:0'];

  if (audioBase64) {
    const tempAudioPath = path.join(tempDirectory, 'recorded-audio.webm');
    fs.writeFileSync(tempAudioPath, Buffer.from(audioBase64, 'base64'));
    inputArgs.push('-i', tempAudioPath);
    webmStreamArgs.push('-map', '1:a:0', '-c:a', 'copy', '-shortest');
    mp4StreamArgs.push('-map', '1:a:0', '-c:a', 'aac', '-b:a', '128k', '-shortest');
  } else {
    webmStreamArgs.push('-an');
    mp4StreamArgs.push('-an');
  }

  runCommandWithDiagnostics(ffmpegBinary, [
    '-y',
    ...inputArgs,
    ...webmStreamArgs,
    ...rateArgs,
    '-c:v',
    'libvpx-vp9',
    '-crf',
    '33',
    '-b:v',
    '0',
    '-deadline',
    'good',
    '-cpu-used',
    '4',
    '-row-mt',
    '1',
    webmOutputPath,
  ]);

  runCommandWithDiagnostics(ffmpegBinary, [
    '-y',
    ...inputArgs,
    ...mp4StreamArgs,
    ...rateArgs,
    '-c:v',
    'libx264',
    '-preset',
    'medium',
    '-crf',
    '22',
    '-pix_fmt',
    'yuv420p',
    '-movflags',
    '+faststart',
    mp4OutputPath,
  ]);
}

/**
 * Fallback muxer for headless shells without direct tab capture or full system FFmpeg.
 * Uses Chromium MediaRecorder plus macOS `avconvert` to place the MP4 `moov` header first.
 */
async function encodeWithChromiumMediaRecorder({
  browser,
  tempDirectory,
  rawVideoPath,
  audioBase64,
  webmOutputPath,
  mp4OutputPath,
  videoBitsPerSecond,
}: MuxVideoInputs & { videoBitsPerSecond: number }): Promise<void> {
  const audioBuffer = audioBase64 ? Buffer.from(audioBase64, 'base64') : null;
  const muxContext = await browser.newContext();
  const muxPage = await muxContext.newPage();

  await muxPage.route('http://127.0.0.1:19998/**', (route) => {
    const requestUrl = route.request().url();
    if (requestUrl.endsWith('/raw-video.webm')) {
      return fulfillRangeFileRoute(route, rawVideoPath, 'video/webm');
    }
    if (audioBuffer && requestUrl.endsWith('/audio-track.webm')) {
      return route.fulfill({ status: 200, contentType: 'audio/webm', body: audioBuffer });
    }
    return route.fulfill({
      status: 200,
      contentType: 'text/html; charset=utf-8',
      body: '<!doctype html><video id="raw-video" muted playsinline></video><audio id="audio-track"></audio>',
    });
  });

  await muxPage.goto('http://127.0.0.1:19998/mux');

  const encodedStreams = await muxPage.evaluate(
    async ({ hasAudio, targetBitrate }) => {
      const videoEl = document.getElementById('raw-video') as HTMLVideoElement & {
        captureStream(): MediaStream;
      };
      videoEl.src = '/raw-video.webm';
      await new Promise((resolve, reject) => {
        videoEl.onloadeddata = resolve;
        videoEl.onerror = reject;
      });

      const combinedTracks: MediaStreamTrack[] = [...videoEl.captureStream().getVideoTracks()];
      let audioContext: AudioContext | null = null;

      if (hasAudio) {
        const audioEl = document.getElementById('audio-track') as HTMLAudioElement;
        audioEl.src = '/audio-track.webm';
        await new Promise((resolve, reject) => {
          audioEl.onloadeddata = resolve;
          audioEl.onerror = reject;
        });
        audioContext = new AudioContext({ sampleRate: 48000 });
        const streamDestination = audioContext.createMediaStreamDestination();
        audioContext.createMediaElementSource(audioEl).connect(streamDestination);
        combinedTracks.push(...streamDestination.stream.getAudioTracks());
        await audioEl.play();
      }

      const combinedStream = new MediaStream(combinedTracks);
      const webmMime = (
        hasAudio
          ? ['video/webm;codecs=vp9,opus', 'video/webm']
          : ['video/webm;codecs=vp9', 'video/webm']
      ).find((mime) => MediaRecorder.isTypeSupported(mime));
      const mp4Mime = (
        hasAudio
          ? [
              'video/mp4;codecs=avc1.640034,mp4a.40.2',
              'video/mp4;codecs=avc1.640033,mp4a.40.2',
              'video/mp4;codecs=avc1.64002A,mp4a.40.2',
              'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
              'video/mp4',
            ]
          : [
              'video/mp4;codecs=avc1.640034',
              'video/mp4;codecs=avc1.640033',
              'video/mp4;codecs=avc1.64002A',
              'video/mp4;codecs=avc1.42E01E',
              'video/mp4',
            ]
      ).find((mime) => MediaRecorder.isTypeSupported(mime));

      if (!webmMime || !mp4Mime) {
        throw new Error(
          'Full FFmpeg is not installed and headless Chromium lacks MP4 MediaRecorder support. Install ffmpeg on PATH.',
        );
      }

      const webmRecorder = new MediaRecorder(combinedStream, {
        mimeType: webmMime,
        videoBitsPerSecond: targetBitrate,
      });
      const mp4Recorder = new MediaRecorder(combinedStream, {
        mimeType: mp4Mime,
        videoBitsPerSecond: targetBitrate,
      });

      const webmChunks: Blob[] = [];
      const mp4Chunks: Blob[] = [];
      webmRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) webmChunks.push(event.data);
      };
      mp4Recorder.ondataavailable = (event) => {
        if (event.data.size > 0) mp4Chunks.push(event.data);
      };

      const webmStopped = new Promise((resolve) => {
        webmRecorder.onstop = resolve;
      });
      const mp4Stopped = new Promise((resolve) => {
        mp4Recorder.onstop = resolve;
      });

      webmRecorder.start(1000);
      mp4Recorder.start(1000);
      await videoEl.play();
      await new Promise((resolve) => {
        videoEl.onended = resolve;
      });

      webmRecorder.stop();
      mp4Recorder.stop();
      await Promise.all([webmStopped, mp4Stopped]);
      if (audioContext) await audioContext.close();

      const store = window as unknown as Record<string, Blob>;
      store.__showcastFallbackWebm = new Blob(webmChunks, { type: webmMime });
      store.__showcastFallbackMp4 = new Blob(mp4Chunks, { type: mp4Mime });
      return {
        webmByteLength: store.__showcastFallbackWebm.size,
        mp4ByteLength: store.__showcastFallbackMp4.size,
      };
    },
    { hasAudio: Boolean(audioBuffer), targetBitrate: videoBitsPerSecond },
  );

  await streamPageBlobToFile(
    muxPage,
    '__showcastFallbackWebm',
    encodedStreams.webmByteLength,
    webmOutputPath,
  );
  const unoptimizedMp4Path = path.join(tempDirectory, 'unoptimized.mp4');
  await streamPageBlobToFile(
    muxPage,
    '__showcastFallbackMp4',
    encodedStreams.mp4ByteLength,
    unoptimizedMp4Path,
  );
  await muxContext.close();

  finalizeMp4FastStart(unoptimizedMp4Path, mp4OutputPath, null, false);
}

export async function encodeRecordingOutputs(inputs: MuxVideoInputs): Promise<void> {
  const ffmpegBinary = resolveFfmpegBinary();
  const capabilities = probeFfmpegCapabilities(ffmpegBinary);

  if (ffmpegBinary && capabilities.supportsVp9 && capabilities.supportsH264Mp4) {
    await inputs.browser.close();
    encodeWithFullFfmpeg({
      ffmpegBinary,
      tempDirectory: inputs.tempDirectory,
      rawVideoPath: inputs.rawVideoPath,
      audioBase64: inputs.audioBase64,
      webmOutputPath: inputs.webmOutputPath,
      mp4OutputPath: inputs.mp4OutputPath,
      fps: inputs.fps,
    });
    return;
  }

  await encodeWithChromiumMediaRecorder({
    ...inputs,
    videoBitsPerSecond: inputs.videoBitsPerSecond ?? 2_200_000,
  });
}
