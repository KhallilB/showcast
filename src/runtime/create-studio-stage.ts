import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type {
  Browser,
  BrowserContext,
  BrowserType,
  Frame,
  FrameLocator,
  Locator,
  Page,
  Route,
} from 'playwright-core';
import { computeZoomTransform } from '../domain/camera.ts';
import { renderScriptMarkdown, renderWebVtt } from '../domain/captions.ts';
import { stripFrameBlockingHeaders } from '../domain/headers.ts';
import { resolvePacingSpeed, resolveStageLayout, scaleDurationMs } from '../domain/presets.ts';
import { buildStudioHostHtml } from '../domain/stage-html.ts';
import type {
  BoundingBox,
  BreakpointInput,
  CameraState,
  CaptureMode,
  ClosingCardContent,
  DirectCaptureStartOptions,
  DirectCaptureStartResult,
  DirectCaptureStopResult,
  FinishRecordingOptions,
  NarrationCue,
  OpeningCardContent,
  PacingPreset,
  PendingKeyframe,
  RecordingResult,
  ResolutionPreset,
  StageLayout,
  StudioTheme,
  ViewportBounds,
} from '../domain/types.ts';
import { encodeRecordingOutputs, finalizeDirectCaptureOutputs } from './muxer.ts';

declare global {
  interface Window {
    __showcast: {
      markStageReady(): void;
      setUrl(label: string): void;
      setCaption(text: string): void;
      showClosingCard(eyebrow: string, leadIn: string, title: string, commandText: string): void;
      hideCard(): void;
      showCursor(visible: boolean): void;
      moveCursor(x: number, y: number): void;
      clickRipple(x: number, y: number): void;
      applyCamera(translateX: number, translateY: number, scale: number): void;
      getCameraAndViewport(): { viewport: ViewportBounds; camera: CameraState };
      resetCamera(): void;
      startDirectCapture(options: DirectCaptureStartOptions): Promise<DirectCaptureStartResult>;
      stopDirectCapture(): Promise<DirectCaptureStopResult>;
      readDirectCaptureChunk(offset: number, length: number): Promise<string>;
      startAudio(audioUrl: string, targetGain: number): Promise<void>;
      fadeOutAudio(durationSeconds: number): void;
      stopAudio(): Promise<string>;
    };
  }
}

export interface StudioRouteHelpers {
  allowStudioIframe: typeof allowStudioIframe;
  stripFrameBlockingHeaders: typeof stripFrameBlockingHeaders;
}

export interface StudioStageOptions {
  appUrl: string;
  title?: string;
  urlLabel?: string;
  resolution?: ResolutionPreset;
  width?: number;
  height?: number;
  breakpoint?: BreakpointInput;
  fps?: number;
  pace?: PacingPreset;
  speed?: number;
  deviceScaleFactor?: number;
  videoBitsPerSecond?: number;
  audioPath?: string | null;
  audioGain?: number;
  openingCard?: OpeningCardContent | null;
  theme?: StudioTheme;
  onRoute?: (route: Route, helpers: StudioRouteHelpers) => Promise<boolean> | boolean;
}

export interface ClickOptions {
  pauseBeforeMs?: number;
  pauseAfterMs?: number;
}

export interface NarrateOptions {
  keyframePath?: string | null;
  settleMs?: number;
}

export interface StudioStage {
  page: Page;
  context: BrowserContext;
  app: FrameLocator;
  appFrame: () => Frame | null;
  layout: StageLayout;
  speed: number;
  captureMode: CaptureMode;
  cues: NarrationCue[];
  errors: string[];
  sleep: (milliseconds: number) => Promise<void>;
  rawSleep: (milliseconds: number) => Promise<void>;
  captureKeyframe: (filePath: string) => Promise<void>;
  setUrl: (label: string) => Promise<void>;
  hideCard: (waitMs?: number) => Promise<void>;
  zoomReset: (waitMs?: number) => Promise<void>;
  zoomTo: (
    target: Locator | BoundingBox,
    scale?: number,
    waitMs?: number,
  ) => Promise<BoundingBox | null>;
  moveCursor: (x: number, y: number, waitMs?: number) => Promise<void>;
  glideAndClick: (locator: Locator, options?: ClickOptions) => Promise<void>;
  clickAt: (x: number, y: number, options?: ClickOptions) => Promise<void>;
  clickInAppAt: (appX: number, appY: number, options?: ClickOptions) => Promise<void>;
  typeText: (locator: Locator, text: string, options?: { delayMs?: number }) => Promise<void>;
  narrate: (text: string, holdMs?: number, options?: NarrateOptions) => Promise<void>;
  showClosingCard: (card: ClosingCardContent) => Promise<void>;
  finish: (options: FinishRecordingOptions) => Promise<RecordingResult>;
}

const DIRECT_CHUNK_BYTES = 4 * 1024 * 1024;

export async function allowStudioIframe(
  route: Route,
  transformHtml?: (html: string) => string,
): Promise<void> {
  const response = await route.fetch();
  const headers = stripFrameBlockingHeaders(response.headers());
  const body = transformHtml ? transformHtml(await response.text()) : await response.body();
  await route.fulfill({ status: response.status(), headers, body });
}

function isLocator(target: Locator | BoundingBox): target is Locator {
  return typeof (target as Locator).boundingBox === 'function';
}

async function launchBrowserWithGpuCapture(
  chromium: BrowserType,
  launchArgs: string[],
): Promise<Browser> {
  for (const channel of ['chrome', 'chromium'] as const) {
    try {
      return await chromium.launch({ channel, headless: true, args: launchArgs });
    } catch {
      // Falls through to next installed Chromium channel or bundled headless shell.
    }
  }
  return chromium.launch({ headless: true, args: launchArgs });
}

export async function createStudioStage(
  chromium: BrowserType,
  {
    appUrl,
    title = 'Product Walkthrough',
    urlLabel = appUrl,
    resolution,
    width,
    height,
    breakpoint,
    fps = 60,
    pace = 'normal',
    speed,
    deviceScaleFactor,
    videoBitsPerSecond,
    audioPath = null,
    audioGain = 0.16,
    openingCard = null,
    theme = {},
    onRoute,
  }: StudioStageOptions,
): Promise<StudioStage> {
  if (!appUrl) {
    throw new Error('createStudioStage requires a non-empty appUrl.');
  }

  const layout = resolveStageLayout({
    resolution,
    width,
    height,
    breakpoint,
    fps,
    deviceScaleFactor,
    videoBitsPerSecond,
  });
  const resolvedSpeed = resolvePacingSpeed(pace, speed);

  const tempDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'showcast-'));
  const rawVideoDirectory = path.join(tempDirectory, 'raw-video');
  fs.mkdirSync(rawVideoDirectory, { recursive: true });

  const appOrigin = new URL(appUrl).origin;
  const studioShellUrl = `${appOrigin}/__showcast`;
  const studioAudioUrl = `${appOrigin}/__showcast-audio/track.mp3`;
  const hasAudioTrack = Boolean(audioPath && fs.existsSync(audioPath));

  // Enables hardware Metal/ANGLE WebGL and zero-prompt current-tab capture in headless mode.
  const launchArgs = [
    '--autoplay-policy=no-user-gesture-required',
    '--auto-accept-this-tab-capture',
    '--enable-usermedia-screen-capturing',
    '--enable-gpu',
    '--ignore-gpu-blocklist',
    ...(process.platform === 'darwin' ? ['--use-gl=angle', '--use-angle=metal'] : []),
  ];

  const browser = await launchBrowserWithGpuCapture(chromium, launchArgs);

  const openStageContext = async (enableRecordVideo: boolean) => {
    const nextContext = await browser.newContext({
      viewport: { width: layout.canvasWidth, height: layout.canvasHeight },
      deviceScaleFactor: layout.deviceScaleFactor,
      ...(enableRecordVideo
        ? {
            recordVideo: {
              dir: rawVideoDirectory,
              size: { width: layout.canvasWidth, height: layout.canvasHeight },
            },
          }
        : {}),
    });

    const nextPage = await nextContext.newPage();
    const nextErrors: string[] = [];
    nextPage.on('pageerror', (error) => nextErrors.push(`pageerror: ${error.message}`));
    nextPage.on('console', (message) => {
      if (message.type() === 'error') {
        nextErrors.push(`console.error: ${message.text()}`);
      }
    });

    await nextContext.route('**/*', async (route) => {
      const requestUrl = route.request().url();

      if (requestUrl === studioShellUrl) {
        return route.fulfill({
          status: 200,
          contentType: 'text/html; charset=utf-8',
          body: buildStudioHostHtml({
            appUrl,
            urlLabel,
            openingCard,
            theme,
            layout,
            speed: resolvedSpeed,
          }),
        });
      }

      if (hasAudioTrack && audioPath && requestUrl === studioAudioUrl) {
        return route.fulfill({
          status: 200,
          contentType: 'audio/mpeg',
          body: fs.readFileSync(audioPath),
        });
      }

      if (onRoute) {
        const wasHandled = await onRoute(route, { allowStudioIframe, stripFrameBlockingHeaders });
        if (wasHandled) return;
      }

      if (route.request().resourceType() === 'document') {
        return allowStudioIframe(route);
      }

      return route.continue();
    });

    await nextPage.goto(studioShellUrl, { waitUntil: 'load' });
    return { context: nextContext, page: nextPage, errors: nextErrors };
  };

  let activeSession = await openStageContext(false);
  let captureMode: CaptureMode = 'direct-gpu';
  let recordingStartMs = Date.now();

  const directStart = await activeSession.page.evaluate(
    (captureConfig) => window.__showcast.startDirectCapture(captureConfig),
    {
      width: layout.canvasWidth,
      height: layout.canvasHeight,
      fps: layout.fps,
      audioUrl: hasAudioTrack ? studioAudioUrl : '',
      audioGain,
      videoBitsPerSecond: layout.videoBitsPerSecond,
    },
  );

  if (directStart.supported) {
    recordingStartMs = Date.now();
  } else {
    // Headless shells without getDisplayMedia (e.g. Linux CI headless_shell) fall back to recordVideo.
    await activeSession.context.close();
    captureMode = 'screencast-fallback';
    recordingStartMs = Date.now();
    activeSession = await openStageContext(true);
    if (hasAudioTrack) {
      await activeSession.page.evaluate(
        ({ url, gain }) => window.__showcast.startAudio(url, gain),
        { url: studioAudioUrl, gain: audioGain },
      );
    } else {
      await activeSession.page.evaluate(() => window.__showcast.markStageReady());
    }
  }

  const { context, page, errors } = activeSession;
  const cues: NarrationCue[] = [];
  const pendingKeyframes: PendingKeyframe[] = [];
  const rawSleep = (milliseconds: number) =>
    new Promise<void>((resolve) => setTimeout(resolve, Math.max(0, milliseconds)));
  const sleep = (milliseconds: number) => rawSleep(scaleDurationMs(milliseconds, resolvedSpeed));

  const app = page.frameLocator('#studio-app-frame');
  const appFrame = () => page.frames().find((frame) => frame !== page.mainFrame()) ?? null;

  // Queues keyframes for post-take extraction in direct-gpu mode so screenshots never stall live capture.
  const captureKeyframe = async (filePath: string) => {
    if (captureMode === 'direct-gpu') {
      pendingKeyframes.push({
        filePath,
        timestampMs: Math.max(0, Date.now() - recordingStartMs),
      });
      return;
    }
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    await page.screenshot({ path: filePath });
  };

  const clickAt = async (
    x: number,
    y: number,
    { pauseBeforeMs = 360, pauseAfterMs = 320 }: ClickOptions = {},
  ) => {
    await page.evaluate((point) => window.__showcast.moveCursor(point.x, point.y), { x, y });
    await sleep(pauseBeforeMs);
    await page.evaluate((point) => window.__showcast.clickRipple(point.x, point.y), { x, y });
    await page.mouse.click(x, y);
    await sleep(pauseAfterMs);
  };

  // Converts inner-iframe coordinates into outer stage coordinates under both fitScale and active camera zoom.
  const clickInAppAt = async (appX: number, appY: number, options?: ClickOptions) => {
    const { viewport, camera } = await page.evaluate(() =>
      window.__showcast.getCameraAndViewport(),
    );
    const fitScale = viewport.fitScale && viewport.fitScale > 0 ? viewport.fitScale : 1;
    const pageX = viewport.left + (camera.translateX + appX * camera.scale) * fitScale;
    const pageY = viewport.top + (camera.translateY + appY * camera.scale) * fitScale;
    await clickAt(pageX, pageY, options);
  };

  return {
    page,
    context,
    app,
    appFrame,
    layout,
    speed: resolvedSpeed,
    captureMode,
    cues,
    errors,
    sleep,
    rawSleep,
    captureKeyframe,
    clickAt,
    clickInAppAt,
    setUrl: (label: string) =>
      page.evaluate((nextLabel) => window.__showcast.setUrl(nextLabel), label),
    hideCard: async (waitMs = 540) => {
      await page.evaluate(() => window.__showcast.hideCard());
      await sleep(waitMs);
    },
    zoomReset: async (waitMs = 500) => {
      await page.evaluate(() => window.__showcast.resetCamera());
      await sleep(waitMs);
    },
    zoomTo: async (target: Locator | BoundingBox, scale = 1.6, waitMs = 540) => {
      const targetBox = isLocator(target) ? await target.boundingBox() : target;
      if (!targetBox) return null;

      const { viewport, camera } = await page.evaluate(() =>
        window.__showcast.getCameraAndViewport(),
      );
      const nextCamera = computeZoomTransform(targetBox, viewport, camera, scale);
      await page.evaluate(
        (next) => window.__showcast.applyCamera(next.translateX, next.translateY, next.scale),
        nextCamera,
      );
      await sleep(waitMs);
      return targetBox;
    },
    moveCursor: async (x: number, y: number, waitMs = 380) => {
      await page.evaluate((point) => window.__showcast.moveCursor(point.x, point.y), { x, y });
      await sleep(waitMs);
    },
    glideAndClick: async (
      locator: Locator,
      { pauseBeforeMs = 360, pauseAfterMs = 320 }: ClickOptions = {},
    ) => {
      const box = await locator.boundingBox();
      if (!box) {
        throw new Error('glideAndClick target element is not visible (no boundingBox).');
      }
      const centerX = box.x + box.width / 2;
      const centerY = box.y + box.height / 2;
      await page.evaluate((point) => window.__showcast.moveCursor(point.x, point.y), {
        x: centerX,
        y: centerY,
      });
      await sleep(pauseBeforeMs);
      await page.evaluate((point) => window.__showcast.clickRipple(point.x, point.y), {
        x: centerX,
        y: centerY,
      });
      await locator.click();
      await sleep(pauseAfterMs);
    },
    typeText: async (locator: Locator, text: string, { delayMs = 30 } = {}) => {
      await locator.focus();
      await locator.pressSequentially(text, {
        delay: scaleDurationMs(delayMs, resolvedSpeed),
      });
    },
    narrate: async (
      text: string,
      holdMs = 3200,
      { keyframePath = null, settleMs = 240 }: NarrateOptions = {},
    ) => {
      const beginMs = Date.now() - recordingStartMs;
      await page.evaluate((captionText) => window.__showcast.setCaption(captionText), text);
      if (keyframePath) {
        const waitBeforeShot = Math.min(settleMs, holdMs);
        await sleep(waitBeforeShot);
        await captureKeyframe(keyframePath);
        await sleep(Math.max(0, holdMs - waitBeforeShot));
      } else {
        await sleep(holdMs);
      }
      cues.push({ beginMs, endMs: Date.now() - recordingStartMs, text });
    },
    showClosingCard: async ({
      eyebrow = '',
      leadIn = '',
      title: cardTitle,
      command = '',
      fadeSeconds = 3.5,
      holdMs = 3600,
      keyframePath,
    }: ClosingCardContent) => {
      const scaledFadeSeconds = Number((fadeSeconds / resolvedSpeed).toFixed(2));
      await page.evaluate(
        (card) => {
          window.__showcast.showCursor(false);
          window.__showcast.setCaption('');
          window.__showcast.fadeOutAudio(card.fadeSeconds);
          window.__showcast.showClosingCard(
            card.eyebrow,
            card.leadIn,
            card.cardTitle,
            card.command,
          );
        },
        { eyebrow, leadIn, cardTitle, command, fadeSeconds: scaledFadeSeconds },
      );

      if (keyframePath) {
        const waitBeforeShot = Math.min(1100, holdMs);
        await sleep(waitBeforeShot);
        await captureKeyframe(keyframePath);
        await sleep(Math.max(0, holdMs - waitBeforeShot));
      } else {
        await sleep(holdMs);
      }
    },
    finish: async ({
      outDir,
      baseName = 'walkthrough',
      musicCredit = null,
      videoBitsPerSecond: finishBitrate,
    }: FinishRecordingOptions): Promise<RecordingResult> => {
      if (!outDir) {
        throw new Error('finish() requires a valid outDir path.');
      }
      fs.mkdirSync(outDir, { recursive: true });

      const webmPath = path.join(outDir, `${baseName}.webm`);
      const mp4Path = path.join(outDir, `${baseName}.mp4`);
      const vttPath = path.join(outDir, `${baseName}.vtt`);
      const scriptPath = path.join(outDir, 'demo-script.md');
      const targetBitrate = finishBitrate ?? layout.videoBitsPerSecond;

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
        }),
      );

      return {
        webmPath,
        mp4Path,
        vttPath,
        scriptPath,
        webmBytes: fs.statSync(webmPath).size,
        mp4Bytes: fs.statSync(mp4Path).size,
        width: layout.canvasWidth,
        height: layout.canvasHeight,
        appWidth: layout.appWidth,
        appHeight: layout.appHeight,
        fps: layout.fps,
        speed: resolvedSpeed,
        durationSec: Math.round((cues.at(-1)?.endMs ?? 0) / 1000),
        cuesCount: cues.length,
        captureMode,
        errors,
      };
    },
  };
}
