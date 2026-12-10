import fs from 'node:fs';
import path from 'node:path';
import type { Browser } from 'playwright-core';
import type { PendingKeyframe } from '../../domain/types.ts';
import { fulfillRangeFileRoute, streamPageBlobToFile } from './browser-file-transfer.ts';
import {
  extractKeyframesWithFfmpeg,
  finalizeMp4FastStart,
  runCommandWithDiagnostics,
} from './encoder-commands.ts';
import { probeFfmpegCapabilities, resolveFfmpegBinary } from './ffmpeg.ts';

export interface DirectCaptureFinalizeInputs {
  browser: Browser;
  tempDirectory: string;
  rawDirectPath: string;
  directMimeType: string;
  hasAudio: boolean;
  pendingKeyframes: PendingKeyframe[];
  webmOutputPath: string | null;
  mp4OutputPath: string | null;
  fps?: number;
  videoBitsPerSecond?: number;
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
  secondaryOutputPath: string | null;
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

  if (!secondaryOutputPath) {
    await postContext.close();
    return;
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

  const masterPath = isMp4Master
    ? (mp4OutputPath ?? path.join(tempDirectory, 'master.mp4'))
    : (webmOutputPath ?? rawDirectPath);
  const secondaryOutputPath = isMp4Master ? webmOutputPath : mp4OutputPath;
  if (isMp4Master) {
    finalizeMp4FastStart(rawDirectPath, masterPath, ffmpegBinary, capabilities.supportsH264Mp4);
  } else if (webmOutputPath) {
    fs.copyFileSync(rawDirectPath, webmOutputPath);
  }
  if (!secondaryOutputPath && pendingKeyframes.length === 0) return;

  if (hasFullFfmpeg && ffmpegBinary) {
    await browser.close();
    extractKeyframesWithFfmpeg(ffmpegBinary, masterPath, pendingKeyframes);

    if (!secondaryOutputPath) return;
    if (isMp4Master) {
      runCommandWithDiagnostics(ffmpegBinary, [
        '-y',
        '-i',
        masterPath,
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
        secondaryOutputPath,
      ]);
    } else {
      runCommandWithDiagnostics(ffmpegBinary, [
        '-y',
        '-i',
        masterPath,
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
        secondaryOutputPath,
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
    secondaryOutputPath,
    videoBitsPerSecond,
  });
}
