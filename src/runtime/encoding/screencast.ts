import fs from 'node:fs';
import path from 'node:path';
import type { Browser } from 'playwright-core';
import { fulfillRangeFileRoute, streamPageBlobToFile } from './browser-file-transfer.ts';
import { finalizeMp4FastStart, runCommandWithDiagnostics } from './encoder-commands.ts';
import { probeFfmpegCapabilities, resolveFfmpegBinary } from './ffmpeg.ts';

export interface ScreencastEncodeInputs {
  browser: Browser;
  tempDirectory: string;
  rawVideoPath: string;
  audioBase64: string;
  webmOutputPath: string;
  mp4OutputPath: string;
  fps?: number;
  videoBitsPerSecond?: number;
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
}: ScreencastEncodeInputs & { videoBitsPerSecond: number }): Promise<void> {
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

export async function encodeRecordingOutputs(inputs: ScreencastEncodeInputs): Promise<void> {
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
