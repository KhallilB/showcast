import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type {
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
import { buildStudioHostHtml } from '../domain/stage-html.ts';
import type {
  BoundingBox,
  CameraState,
  ClosingCardContent,
  FinishRecordingOptions,
  NarrationCue,
  OpeningCardContent,
  RecordingResult,
  StudioTheme,
  ViewportBounds,
} from '../domain/types.ts';
import { encodeRecordingOutputs } from './muxer.ts';

declare global {
  interface Window {
    __walkthroughStudio: {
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
  width?: number;
  height?: number;
  deviceScaleFactor?: number;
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
  cues: NarrationCue[];
  errors: string[];
  sleep: (milliseconds: number) => Promise<void>;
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

export async function createStudioStage(
  chromium: BrowserType,
  {
    appUrl,
    title = 'Product Walkthrough',
    urlLabel = appUrl,
    width = 1600,
    height = 900,
    deviceScaleFactor = 2,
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

  const tempDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'walkthrough-studio-'));
  const rawVideoDirectory = path.join(tempDirectory, 'raw-video');
  fs.mkdirSync(rawVideoDirectory, { recursive: true });

  const appOrigin = new URL(appUrl).origin;
  const studioShellUrl = `${appOrigin}/__walkthrough-studio`;
  const studioAudioUrl = `${appOrigin}/__walkthrough-audio/track.mp3`;

  // Enables hardware Metal/ANGLE WebGL in headless mode so 3D Three.js canvases render at full speed.
  const launchArgs = [
    '--autoplay-policy=no-user-gesture-required',
    '--enable-gpu',
    '--ignore-gpu-blocklist',
    ...(process.platform === 'darwin' ? ['--use-gl=angle', '--use-angle=metal'] : []),
  ];

  let browser: Awaited<ReturnType<BrowserType['launch']>>;
  try {
    browser = await chromium.launch({ channel: 'chrome', headless: true, args: launchArgs });
  } catch {
    browser = await chromium.launch({ headless: true, args: launchArgs });
  }

  const context = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor,
    recordVideo: { dir: rawVideoDirectory, size: { width, height } },
  });

  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') {
      errors.push(`console.error: ${message.text()}`);
    }
  });

  await context.route('**/*', async (route) => {
    const requestUrl = route.request().url();

    if (requestUrl === studioShellUrl) {
      return route.fulfill({
        status: 200,
        contentType: 'text/html; charset=utf-8',
        body: buildStudioHostHtml({ appUrl, urlLabel, openingCard, theme }),
      });
    }

    if (audioPath && requestUrl === studioAudioUrl) {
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

  const cues: NarrationCue[] = [];
  const sleep = (milliseconds: number) =>
    new Promise<void>((resolve) => setTimeout(resolve, milliseconds));

  const recordingStartMs = Date.now();
  await page.goto(studioShellUrl, { waitUntil: 'domcontentloaded' });

  if (audioPath && fs.existsSync(audioPath)) {
    await page.evaluate(({ url, gain }) => window.__walkthroughStudio.startAudio(url, gain), {
      url: studioAudioUrl,
      gain: audioGain,
    });
  }

  const app = page.frameLocator('#studio-app-frame');
  const appFrame = () => page.frames().find((frame) => frame !== page.mainFrame()) ?? null;

  const captureKeyframe = async (filePath: string) => {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    await page.screenshot({ path: filePath });
  };

  const clickAt = async (
    x: number,
    y: number,
    { pauseBeforeMs = 360, pauseAfterMs = 320 }: ClickOptions = {},
  ) => {
    await page.evaluate((point) => window.__walkthroughStudio.moveCursor(point.x, point.y), {
      x,
      y,
    });
    await sleep(pauseBeforeMs);
    await page.evaluate((point) => window.__walkthroughStudio.clickRipple(point.x, point.y), {
      x,
      y,
    });
    await page.mouse.click(x, y);
    await sleep(pauseAfterMs);
  };

  // Converts inner-iframe coordinates into outer Studio viewport coordinates under the active camera zoom.
  const clickInAppAt = async (appX: number, appY: number, options?: ClickOptions) => {
    const { viewport, camera } = await page.evaluate(() =>
      window.__walkthroughStudio.getCameraAndViewport(),
    );
    const pageX = viewport.left + camera.translateX + appX * camera.scale;
    const pageY = viewport.top + camera.translateY + appY * camera.scale;
    await clickAt(pageX, pageY, options);
  };

  return {
    page,
    context,
    app,
    appFrame,
    cues,
    errors,
    sleep,
    captureKeyframe,
    clickAt,
    clickInAppAt,
    setUrl: (label: string) =>
      page.evaluate((nextLabel) => window.__walkthroughStudio.setUrl(nextLabel), label),
    hideCard: async (waitMs = 540) => {
      await page.evaluate(() => window.__walkthroughStudio.hideCard());
      await sleep(waitMs);
    },
    zoomReset: async (waitMs = 500) => {
      await page.evaluate(() => window.__walkthroughStudio.resetCamera());
      await sleep(waitMs);
    },
    zoomTo: async (target: Locator | BoundingBox, scale = 1.6, waitMs = 540) => {
      const targetBox = isLocator(target) ? await target.boundingBox() : target;
      if (!targetBox) return null;

      const { viewport, camera } = await page.evaluate(() =>
        window.__walkthroughStudio.getCameraAndViewport(),
      );
      const nextCamera = computeZoomTransform(targetBox, viewport, camera, scale);
      await page.evaluate(
        (next) =>
          window.__walkthroughStudio.applyCamera(next.translateX, next.translateY, next.scale),
        nextCamera,
      );
      await sleep(waitMs);
      return targetBox;
    },
    moveCursor: async (x: number, y: number, waitMs = 380) => {
      await page.evaluate((point) => window.__walkthroughStudio.moveCursor(point.x, point.y), {
        x,
        y,
      });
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
      await page.evaluate((point) => window.__walkthroughStudio.moveCursor(point.x, point.y), {
        x: centerX,
        y: centerY,
      });
      await sleep(pauseBeforeMs);
      await page.evaluate((point) => window.__walkthroughStudio.clickRipple(point.x, point.y), {
        x: centerX,
        y: centerY,
      });
      await locator.click();
      await sleep(pauseAfterMs);
    },
    typeText: async (locator: Locator, text: string, { delayMs = 30 } = {}) => {
      await locator.focus();
      await locator.pressSequentially(text, { delay: delayMs });
    },
    narrate: async (
      text: string,
      holdMs = 3200,
      { keyframePath = null, settleMs = 240 }: NarrateOptions = {},
    ) => {
      const beginMs = Date.now() - recordingStartMs;
      await page.evaluate(
        (captionText) => window.__walkthroughStudio.setCaption(captionText),
        text,
      );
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
      await page.evaluate(
        (card) => {
          window.__walkthroughStudio.showCursor(false);
          window.__walkthroughStudio.setCaption('');
          window.__walkthroughStudio.fadeOutAudio(card.fadeSeconds);
          window.__walkthroughStudio.showClosingCard(
            card.eyebrow,
            card.leadIn,
            card.cardTitle,
            card.command,
          );
        },
        { eyebrow, leadIn, cardTitle, command, fadeSeconds },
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
      videoBitsPerSecond,
    }: FinishRecordingOptions): Promise<RecordingResult> => {
      if (!outDir) {
        throw new Error('finish() requires a valid outDir path.');
      }
      fs.mkdirSync(outDir, { recursive: true });

      const audioBase64 = await page.evaluate(() => window.__walkthroughStudio.stopAudio());
      const recordedVideo = page.video();
      if (!recordedVideo) {
        throw new Error('Playwright video recording handle was missing on context close.');
      }

      await context.close();
      const rawVideoPath = await recordedVideo.path();

      const webmPath = path.join(outDir, `${baseName}.webm`);
      const mp4Path = path.join(outDir, `${baseName}.mp4`);
      const vttPath = path.join(outDir, `${baseName}.vtt`);
      const scriptPath = path.join(outDir, 'demo-script.md');

      try {
        await encodeRecordingOutputs({
          browser,
          tempDirectory,
          rawVideoPath,
          audioBase64,
          webmOutputPath: webmPath,
          mp4OutputPath: mp4Path,
          videoBitsPerSecond,
        });
      } finally {
        await browser.close().catch(() => {});
        fs.rmSync(tempDirectory, { recursive: true, force: true });
      }

      fs.writeFileSync(vttPath, renderWebVtt(cues));
      fs.writeFileSync(
        scriptPath,
        renderScriptMarkdown({ title, width, height, cues, musicCredit }),
      );

      return {
        webmPath,
        mp4Path,
        vttPath,
        scriptPath,
        webmBytes: fs.statSync(webmPath).size,
        mp4Bytes: fs.statSync(mp4Path).size,
        durationSec: Math.round((cues.at(-1)?.endMs ?? 0) / 1000),
        cuesCount: cues.length,
        errors,
      };
    },
  };
}
