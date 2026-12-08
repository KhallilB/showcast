import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import type { Browser } from 'playwright-core';
import { probeFfmpegCapabilities, resolveFfmpegBinary } from './ffmpeg.ts';

export interface MuxVideoInputs {
  browser: Browser;
  tempDirectory: string;
  rawVideoPath: string;
  audioBase64: string;
  webmOutputPath: string;
  mp4OutputPath: string;
  videoBitsPerSecond?: number;
}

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

function encodeWithFullFfmpeg({
  ffmpegBinary,
  tempDirectory,
  rawVideoPath,
  audioBase64,
  webmOutputPath,
  mp4OutputPath,
}: {
  ffmpegBinary: string;
  tempDirectory: string;
  rawVideoPath: string;
  audioBase64: string;
  webmOutputPath: string;
  mp4OutputPath: string;
}): void {
  const inputArgs = ['-i', rawVideoPath];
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
 * Fallback muxer for machines without full system FFmpeg installed: uses Chromium's built-in
 * MediaRecorder for VP9+Opus and H.264+AAC, plus macOS `avconvert` to place the MP4 `moov` header first.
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
      return route.fulfill({
        status: 200,
        contentType: 'video/webm',
        body: fs.readFileSync(rawVideoPath),
      });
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
        videoEl.onloadedmetadata = resolve;
        videoEl.onerror = reject;
      });

      const combinedTracks: MediaStreamTrack[] = [...videoEl.captureStream().getVideoTracks()];
      let audioContext: AudioContext | null = null;

      if (hasAudio) {
        const audioEl = document.getElementById('audio-track') as HTMLAudioElement;
        audioEl.src = '/audio-track.webm';
        await new Promise((resolve, reject) => {
          audioEl.onloadedmetadata = resolve;
          audioEl.onerror = reject;
        });
        audioContext = new AudioContext({ sampleRate: 48000 });
        const streamDestination = audioContext.createMediaStreamDestination();
        audioContext.createMediaElementSource(audioEl).connect(streamDestination);
        combinedTracks.push(...streamDestination.stream.getAudioTracks());
        await audioEl.play();
      }

      const combinedStream = new MediaStream(combinedTracks);
      const chunksToBase64 = async (chunks: Blob[]) => {
        const bytes = new Uint8Array(await new Blob(chunks).arrayBuffer());
        let binary = '';
        for (let offset = 0; offset < bytes.length; offset += 0x8000) {
          binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
        }
        return btoa(binary);
      };

      const webmMime = ['video/webm;codecs=vp9,opus', 'video/webm'].find((mime) =>
        MediaRecorder.isTypeSupported(mime),
      );
      const mp4Mime = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4'].find((mime) =>
        MediaRecorder.isTypeSupported(mime),
      );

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

      return {
        webmBase64: await chunksToBase64(webmChunks),
        mp4Base64: await chunksToBase64(mp4Chunks),
      };
    },
    { hasAudio: Boolean(audioBuffer), targetBitrate: videoBitsPerSecond },
  );

  await muxContext.close();

  fs.writeFileSync(webmOutputPath, Buffer.from(encodedStreams.webmBase64, 'base64'));
  const unoptimizedMp4Path = path.join(tempDirectory, 'unoptimized.mp4');
  fs.writeFileSync(unoptimizedMp4Path, Buffer.from(encodedStreams.mp4Base64, 'base64'));

  if (process.platform === 'darwin' && fs.existsSync('/usr/bin/avconvert')) {
    runCommandWithDiagnostics('/usr/bin/avconvert', [
      '--source',
      unoptimizedMp4Path,
      '--preset',
      'PresetPassthrough',
      '--output',
      mp4OutputPath,
      '--replace',
    ]);
  } else {
    fs.copyFileSync(unoptimizedMp4Path, mp4OutputPath);
  }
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
    });
    return;
  }

  await encodeWithChromiumMediaRecorder({
    ...inputs,
    videoBitsPerSecond: inputs.videoBitsPerSecond ?? 2_200_000,
  });
}
