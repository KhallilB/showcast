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
  webmOutputPath: string | null;
  mp4OutputPath: string | null;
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
  webmOutputPath: string | null;
  mp4OutputPath: string | null;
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

  if (webmOutputPath) {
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
  }

  if (mp4OutputPath) {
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
    async ({ hasAudio, targetBitrate, formats }) => {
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
      const webmCandidates = hasAudio
        ? ['video/webm;codecs=vp9,opus', 'video/webm']
        : ['video/webm;codecs=vp9', 'video/webm'];
      const mp4Candidates = hasAudio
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

      const recordings = formats.map((format) => {
        const candidates = format === 'webm' ? webmCandidates : mp4Candidates;
        const mimeType = candidates.find((mime) => MediaRecorder.isTypeSupported(mime));
        if (!mimeType) throw new Error(`Chromium cannot encode ${format}. Install ffmpeg on PATH.`);
        const recorder = new MediaRecorder(combinedStream, {
          mimeType,
          videoBitsPerSecond: targetBitrate,
        });
        const chunks: Blob[] = [];
        recorder.ondataavailable = ({ data }) => {
          if (data.size) chunks.push(data);
        };
        const blob = new Promise<Blob>((resolve) => {
          recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType }));
        });
        return { format, recorder, blob };
      });
      for (const { recorder } of recordings) recorder.start(1000);
      await videoEl.play();
      await new Promise((resolve) => {
        videoEl.onended = resolve;
      });

      for (const { recorder } of recordings) recorder.stop();
      const store = window as unknown as Record<string, Blob>;
      const streams = await Promise.all(
        recordings.map(async ({ format, blob }) => {
          const key = `__showcastFallback_${format}`;
          store[key] = await blob;
          return { format, key, bytes: store[key].size };
        }),
      );
      if (audioContext) await audioContext.close();
      return streams;
    },
    {
      hasAudio: Boolean(audioBuffer),
      targetBitrate: videoBitsPerSecond,
      formats: [...(webmOutputPath ? ['webm'] : []), ...(mp4OutputPath ? ['mp4'] : [])],
    },
  );

  for (const { format, key, bytes } of encodedStreams) {
    if (format === 'mp4' && mp4OutputPath) {
      const rawMp4Path = path.join(tempDirectory, 'unoptimized.mp4');
      await streamPageBlobToFile(muxPage, key, bytes, rawMp4Path);
      finalizeMp4FastStart(rawMp4Path, mp4OutputPath, null, false);
    } else if (webmOutputPath) {
      await streamPageBlobToFile(muxPage, key, bytes, webmOutputPath);
    }
  }
  await muxContext.close();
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
