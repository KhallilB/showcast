import fs from 'node:fs';
import path from 'node:path';
import type { Browser, BrowserContext, Page } from 'playwright-core';
import { renderScriptMarkdown, renderWebVtt } from '../../domain/captions.ts';
import { resolveGifPreview } from '../../domain/presets.ts';
import type {
  CaptureMode,
  FinishRecordingOptions,
  NarrationCue,
  PendingKeyframe,
  RecordingResult,
  StageLayout,
  VideoFormatPreset,
} from '../../domain/types.ts';
import { finalizeDirectCaptureOutputs } from '../encoding/direct-capture.ts';
import { writeGifPreview } from '../encoding/gif-preview.ts';
import { encodeRecordingOutputs } from '../encoding/screencast.ts';

const DIRECT_CHUNK_BYTES = 4 * 1024 * 1024;

export interface RecordingSession {
  browser: Browser;
  context: BrowserContext;
  page: Page;
  tempDirectory: string;
  captureMode: CaptureMode;
  hasAudioTrack: boolean;
  pendingKeyframes: PendingKeyframe[];
  cues: NarrationCue[];
  errors: string[];
  layout: StageLayout;
  title: string;
  speed: number;
  recordingStartMs: number;
}

export function finishRecording<F extends VideoFormatPreset>(
  session: RecordingSession,
  options: FinishRecordingOptions<F>,
): Promise<RecordingResult<F>>;
export async function finishRecording(
  {
    browser,
    context,
    page,
    tempDirectory,
    captureMode,
    hasAudioTrack,
    pendingKeyframes,
    cues,
    errors,
    layout,
    title,
    speed: resolvedSpeed,
    recordingStartMs,
  }: RecordingSession,
  {
    outDir,
    baseName = 'walkthrough',
    format = 'both',
    gifPreview,
    musicCredit = null,
    videoBitsPerSecond: finishBitrate,
  }: FinishRecordingOptions,
): Promise<RecordingResult<VideoFormatPreset>> {
  if (!outDir) {
    throw new Error('finish() requires a valid outDir path.');
  }
  if (format !== 'both' && format !== 'mp4' && format !== 'webm') {
    throw new Error("finish() format must be 'both', 'mp4', or 'webm'.");
  }
  const preview = resolveGifPreview(gifPreview);
  fs.mkdirSync(outDir, { recursive: true });

  const webmPath = format === 'mp4' ? null : path.join(outDir, `${baseName}.webm`);
  const mp4Path = format === 'webm' ? null : path.join(outDir, `${baseName}.mp4`);
  const vttPath = path.join(outDir, `${baseName}.vtt`);
  const scriptPath = path.join(outDir, 'demo-script.md');
  const targetBitrate = finishBitrate ?? layout.videoBitsPerSecond;
  // Measured on the cue clock at stop, so footage after the last caption (closing card) counts.
  const durationMs = Math.max(0, Date.now() - recordingStartMs);

  try {
    if (captureMode === 'direct-gpu') {
      const directStop = await page.evaluate(() => window.__showcast.stopDirectCapture());
      const rawExtension = directStop.mimeType.startsWith('video/mp4') ? 'mp4' : 'webm';
      const rawDirectPath = path.join(tempDirectory, `direct-raw.${rawExtension}`);

      const rawFd = fs.openSync(rawDirectPath, 'w');
      try {
        for (let offset = 0; offset < directStop.byteLength; offset += DIRECT_CHUNK_BYTES) {
          const chunkBase64 = await page.evaluate(
            ({ start, length }) => window.__showcast.readDirectCaptureChunk(start, length),
            { start: offset, length: DIRECT_CHUNK_BYTES },
          );
          if (chunkBase64) {
            fs.writeSync(rawFd, Buffer.from(chunkBase64, 'base64'));
          }
        }
      } finally {
        fs.closeSync(rawFd);
      }

      await context.close();
      await finalizeDirectCaptureOutputs({
        browser,
        tempDirectory,
        rawDirectPath,
        directMimeType: directStop.mimeType,
        hasAudio: hasAudioTrack,
        pendingKeyframes,
        webmOutputPath: webmPath,
        mp4OutputPath: mp4Path,
        fps: layout.fps,
        videoBitsPerSecond: targetBitrate,
      });
    } else {
      const audioBase64 = await page.evaluate(() => window.__showcast.stopAudio());
      const recordedVideo = page.video();
      if (!recordedVideo) {
        throw new Error('Playwright video recording handle was missing on context close.');
      }

      await context.close();
      const rawVideoPath = await recordedVideo.path();

      await encodeRecordingOutputs({
        browser,
        tempDirectory,
        rawVideoPath,
        audioBase64,
        webmOutputPath: webmPath,
        mp4OutputPath: mp4Path,
        fps: layout.fps,
        videoBitsPerSecond: targetBitrate,
      });
    }
  } finally {
    await browser.close().catch(() => {});
    fs.rmSync(tempDirectory, { recursive: true, force: true });
  }

  fs.writeFileSync(vttPath, renderWebVtt(cues));
  fs.writeFileSync(
    scriptPath,
    renderScriptMarkdown({
      title,
      width: layout.canvasWidth,
      height: layout.canvasHeight,
      aspectRatioLabel: layout.aspectRatioLabel,
      appWidth: layout.appWidth,
      appHeight: layout.appHeight,
      fps: layout.fps,
      speed: resolvedSpeed,
      cues,
      musicCredit,
      baseName,
      durationMs,
      format,
    }),
  );

  const previewSource = mp4Path ?? webmPath;
  const gifPath =
    preview && previewSource
      ? await writeGifPreview(
          previewSource,
          preview.outputPath ?? path.join(outDir, `${baseName}.gif`),
          preview,
        )
      : null;

  return {
    gifPath,
    gifBytes: gifPath ? fs.statSync(gifPath).size : 0,
    webmPath,
    mp4Path,
    vttPath,
    scriptPath,
    webmBytes: webmPath ? fs.statSync(webmPath).size : 0,
    mp4Bytes: mp4Path ? fs.statSync(mp4Path).size : 0,
    width: layout.canvasWidth,
    height: layout.canvasHeight,
    appWidth: layout.appWidth,
    appHeight: layout.appHeight,
    fps: layout.fps,
    speed: resolvedSpeed,
    durationSec: Math.round(durationMs / 1000),
    cuesCount: cues.length,
    captureMode,
    errors,
  };
}
