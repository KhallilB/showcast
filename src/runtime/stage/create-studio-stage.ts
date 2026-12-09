import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { BrowserType, Locator } from 'playwright-core';
import { computeZoomTransform } from '../../domain/camera.ts';
import { captionReadingMs, captionRevealMs, parseCaptionWords } from '../../domain/captions.ts';
import { planCursorGlide } from '../../domain/cursor-motion.ts';
import { resolvePacingSpeed, resolveStageLayout, scaleDurationMs } from '../../domain/presets.ts';
import type {
  BoundingBox,
  CaptureMode,
  ClosingCardContent,
  NarrationCue,
  PendingKeyframe,
} from '../../domain/types.ts';
import '../../shell/bridge.ts';
import { buildStudioHostHtml } from '../../shell/build-shell-html.ts';
import { renderScoreToFile } from '../audio/render-score.ts';
import { finishRecording } from './finish-recording.ts';
import { launchBrowserWithGpuCapture } from './launch-browser.ts';
import { installStageRoutes } from './route-handler.ts';
import type { ClickOptions, NarrateOptions, StudioStage, StudioStageOptions } from './types.ts';

function isLocator(target: Locator | BoundingBox): target is Locator {
  return typeof (target as Locator).boundingBox === 'function';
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
    music = null,
    audioGain = 0.16,
    openingCard = null,
    theme = {},
    cardStyles = '',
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

  const shellHtml = buildStudioHostHtml({
    appUrl,
    urlLabel,
    openingCard,
    theme,
    layout,
    speed: resolvedSpeed,
    cardStyles,
  });
  const browser = await launchBrowserWithGpuCapture(chromium);
  let soundtrackPath = audioPath;
  if (!soundtrackPath && music) {
    try {
      soundtrackPath = await renderScoreToFile(browser, { durationSeconds: 90, ...music });
    } catch (error) {
      await browser.close().catch(() => {});
      throw error;
    }
  }
  const hasAudioTrack = Boolean(soundtrackPath && fs.existsSync(soundtrackPath));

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

    await installStageRoutes(nextContext, {
      shellUrl: studioShellUrl,
      shellHtml,
      audioUrl: studioAudioUrl,
      audioPath: hasAudioTrack ? soundtrackPath : null,
      onRoute,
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

  let cursorPosition = { x: layout.canvasWidth * 0.5, y: layout.canvasHeight * 0.62 };
  let glideCount = 0;

  // Resolves once the drawn cursor rests on the target, so clicks never fire mid-flight.
  const glideCursorTo = async (x: number, y: number) => {
    const glide = planCursorGlide(
      cursorPosition,
      { x, y },
      {
        seed: glideCount,
        speed: resolvedSpeed,
      },
    );
    glideCount += 1;
    cursorPosition = { x, y };
    await page.evaluate(({ points, frameMs }) => window.__showcast.glideCursor(points, frameMs), {
      points: glide.points,
      frameMs: 1000 / 60,
    });
  };

  // A short human settle after arrival, but never less than the caller's requested lead time.
  const settleBeforeClick = async (glideStartMs: number, pauseBeforeMs: number) => {
    const elapsedMs = Date.now() - glideStartMs;
    const remainingMs = scaleDurationMs(pauseBeforeMs, resolvedSpeed) - elapsedMs;
    await rawSleep(Math.max(scaleDurationMs(90, resolvedSpeed), remainingMs));
  };

  const clickAt = async (
    x: number,
    y: number,
    { pauseBeforeMs = 360, pauseAfterMs = 320 }: ClickOptions = {},
  ) => {
    const glideStartMs = Date.now();
    await glideCursorTo(x, y);
    await settleBeforeClick(glideStartMs, pauseBeforeMs);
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
      const glideStartMs = Date.now();
      await glideCursorTo(x, y);
      await rawSleep(scaleDurationMs(waitMs, resolvedSpeed) - (Date.now() - glideStartMs));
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
      const glideStartMs = Date.now();
      await glideCursorTo(centerX, centerY);
      await settleBeforeClick(glideStartMs, pauseBeforeMs);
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
      { label, keyframePath = null, settleMs = 240 }: NarrateOptions = {},
    ) => {
      const beginMs = Date.now() - recordingStartMs;
      // Pace may shorten a hold, but never below the time it takes to read the caption.
      const shownMs = Math.max(
        scaleDurationMs(holdMs, resolvedSpeed),
        captionReadingMs(text, label),
      );
      await page.evaluate(
        (caption) => window.__showcast.setCaption(caption.segments, caption.label),
        { segments: parseCaptionWords(text), label: label ?? null },
      );
      if (keyframePath) {
        // CSS reveal time is not pace-scaled; the shot waits until every word has risen.
        const waitBeforeShot = Math.min(
          Math.max(scaleDurationMs(settleMs, resolvedSpeed), captionRevealMs(text)),
          shownMs,
        );
        await rawSleep(waitBeforeShot);
        await captureKeyframe(keyframePath);
        await rawSleep(shownMs - waitBeforeShot);
      } else {
        await rawSleep(shownMs);
      }
      cues.push({
        beginMs,
        endMs: Date.now() - recordingStartMs,
        text,
        ...(label ? { label } : {}),
      });
    },
    showClosingCard: async ({
      eyebrow = '',
      leadIn = '',
      title: cardTitle,
      command = '',
      markup = '',
      fadeSeconds = 3.5,
      holdMs = 3600,
      keyframePath,
    }: ClosingCardContent) => {
      const scaledFadeSeconds = Number((fadeSeconds / resolvedSpeed).toFixed(2));
      await page.evaluate(
        (card) => {
          window.__showcast.showCursor(false);
          window.__showcast.setCaption([]);
          window.__showcast.fadeOutAudio(card.fadeSeconds);
          window.__showcast.showClosingCard(
            card.eyebrow,
            card.leadIn,
            card.cardTitle,
            card.command,
            card.markup,
          );
        },
        { eyebrow, leadIn, cardTitle, command, markup, fadeSeconds: scaledFadeSeconds },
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
    finish: (options) =>
      finishRecording(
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
        },
        options,
      ),
  };
}
