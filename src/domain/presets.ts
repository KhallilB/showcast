import type {
  BreakpointInput,
  BreakpointPreset,
  ChromeStyle,
  GifPreviewOptions,
  PacingPreset,
  ResolutionPreset,
  StageLayout,
  StageLayoutInput,
} from './types.ts';

export const RESOLUTION_PRESETS: Record<ResolutionPreset, { width: number; height: number }> = {
  '720p': { width: 1280, height: 720 },
  '900p': { width: 1600, height: 900 },
  '1080p': { width: 1920, height: 1080 },
  '1440p': { width: 2560, height: 1440 },
  'vertical-1080p': { width: 1080, height: 1920 },
  'square-1080p': { width: 1080, height: 1080 },
};

export const BREAKPOINT_PRESETS: Record<
  Exclude<BreakpointPreset, 'fill'>,
  { width: number; height: number; chrome: ChromeStyle }
> = {
  'mobile-sm': { width: 375, height: 667, chrome: 'mobile' },
  mobile: { width: 390, height: 844, chrome: 'mobile' },
  tablet: { width: 768, height: 1024, chrome: 'tablet' },
  'tablet-landscape': { width: 1024, height: 768, chrome: 'tablet' },
  laptop: { width: 1280, height: 800, chrome: 'desktop' },
  desktop: { width: 1440, height: 900, chrome: 'desktop' },
  'desktop-wide': { width: 1920, height: 1080, chrome: 'desktop' },
};

export const PACING_SPEEDS: Record<PacingPreset, number> = {
  calm: 0.85,
  normal: 1,
  brisk: 1.25,
  fast: 1.5,
};

function greatestCommonDivisor(a: number, b: number): number {
  let x = Math.abs(Math.round(a));
  let y = Math.abs(Math.round(b));
  while (y !== 0) {
    const remainder = x % y;
    x = y;
    y = remainder;
  }
  return x || 1;
}

export function formatAspectRatio(width: number, height: number): string {
  const divisor = greatestCommonDivisor(width, height);
  const ratioW = Math.round(width / divisor);
  const ratioH = Math.round(height / divisor);
  if (ratioW === 8 && ratioH === 5) return '16:10';
  if (ratioW === 5 && ratioH === 8) return '10:16';
  return `${ratioW}:${ratioH}`;
}

export function recommendVideoBitrate(width: number, height: number, fps = 60): number {
  const pixelsPerSecond = width * height * fps;
  const rawBitrate = Math.round(pixelsPerSecond * 0.055);
  return Math.min(16_000_000, Math.max(1_800_000, rawBitrate));
}

export function resolvePacingSpeed(pace: PacingPreset = 'normal', speed?: number): number {
  const resolved = speed ?? PACING_SPEEDS[pace];
  if (!Number.isFinite(resolved) || resolved < 0.25 || resolved > 3) {
    throw new Error(`Invalid recording speed "${resolved}". Expected a number between 0.25 and 3.`);
  }
  return resolved;
}

export function scaleDurationMs(milliseconds: number, speed = 1): number {
  if (milliseconds <= 0) return 0;
  return Math.max(16, Math.round(milliseconds / speed));
}

function resolveBreakpointSpec(breakpoint?: BreakpointInput): {
  isFillWindow: boolean;
  width: number;
  height: number;
  chrome: ChromeStyle;
} {
  if (!breakpoint || breakpoint === 'fill') {
    return { isFillWindow: true, width: 0, height: 0, chrome: 'desktop' };
  }

  if (typeof breakpoint === 'string') {
    const preset = BREAKPOINT_PRESETS[breakpoint];
    return {
      isFillWindow: false,
      width: preset.width,
      height: preset.height,
      chrome: preset.chrome,
    };
  }

  if (breakpoint.width < 240 || breakpoint.height < 240) {
    throw new Error('Custom breakpoint width and height must each be at least 240px.');
  }

  const inferredChrome: ChromeStyle =
    breakpoint.chrome ??
    (breakpoint.width <= 540 ? 'mobile' : breakpoint.width <= 1024 ? 'tablet' : 'desktop');

  return {
    isFillWindow: false,
    width: Math.round(breakpoint.width),
    height: Math.round(breakpoint.height),
    chrome: inferredChrome,
  };
}

/**
 * Resolves output video canvas dimensions, responsive app breakpoint geometry,
 * DPR cap, frame rate, and target bitrate from high-level Showcast stage options.
 */
export function resolveStageLayout({
  resolution,
  width,
  height,
  breakpoint,
  fps = 60,
  deviceScaleFactor,
  videoBitsPerSecond,
}: StageLayoutInput = {}): StageLayout {
  if (!Number.isFinite(fps) || fps < 1 || fps > 60) {
    throw new Error(
      `Unsupported fps "${fps}". Headless browser capture supports 1–60fps (e.g. 24, 30, or 60).`,
    );
  }

  const presetDimensions = resolution ? RESOLUTION_PRESETS[resolution] : null;
  const hasExplicitSize = width !== undefined || height !== undefined;
  const fallbackDimensions = hasExplicitSize
    ? { width: 1600, height: 900 }
    : RESOLUTION_PRESETS['1080p'];

  const canvasWidth = Math.round(width ?? presetDimensions?.width ?? fallbackDimensions.width);
  const canvasHeight = Math.round(height ?? presetDimensions?.height ?? fallbackDimensions.height);

  if (canvasWidth < 320 || canvasHeight < 320) {
    throw new Error('Stage width and height must each be at least 320px.');
  }

  const stagePaddingTop = 16;
  const stagePaddingHorizontal = 20;
  const stagePaddingBottom = 108;

  const availableWidth = Math.max(200, canvasWidth - stagePaddingHorizontal * 2);
  const availableHeight = Math.max(200, canvasHeight - stagePaddingTop - stagePaddingBottom);

  const breakpointSpec = resolveBreakpointSpec(breakpoint);
  const chromeStyle = breakpointSpec.chrome;
  const chromeHeight = chromeStyle === 'mobile' ? 28 : 30;

  let appWidth: number;
  let appHeight: number;
  let fitScale: number;

  if (breakpointSpec.isFillWindow) {
    appWidth = availableWidth;
    appHeight = Math.max(160, availableHeight - chromeHeight);
    fitScale = 1;
  } else {
    appWidth = breakpointSpec.width;
    appHeight = breakpointSpec.height;
    const totalDeviceHeight = appHeight + chromeHeight;
    fitScale = Number(
      Math.min(2.2, availableWidth / appWidth, availableHeight / totalDeviceHeight).toFixed(4),
    );
  }

  // Caps default DPR to 1 at 1440p+ so 60fps GPU capture never stalls on 5K backing textures.
  const resolvedDpr = deviceScaleFactor ?? (canvasWidth * canvasHeight >= 2560 * 1440 ? 1 : 2);
  const resolvedFps = Math.round(fps);
  const resolvedBitrate =
    videoBitsPerSecond ?? recommendVideoBitrate(canvasWidth, canvasHeight, resolvedFps);

  return {
    canvasWidth,
    canvasHeight,
    appWidth,
    appHeight,
    fitScale,
    isFillWindow: breakpointSpec.isFillWindow,
    chromeStyle,
    chromeHeight,
    stagePaddingTop,
    stagePaddingHorizontal,
    stagePaddingBottom,
    deviceScaleFactor: resolvedDpr,
    fps: resolvedFps,
    videoBitsPerSecond: resolvedBitrate,
    aspectRatioLabel: formatAspectRatio(canvasWidth, canvasHeight),
  };
}

export const DEFAULT_GIF_FPS = 20;

export function resolveGifPreview(preview: boolean | GifPreviewOptions | undefined) {
  if (preview === undefined || preview === false) return null;
  if (preview !== true && (!preview || typeof preview !== 'object' || Array.isArray(preview))) {
    throw new TypeError('gifPreview must be a boolean or an options object.');
  }
  const options = preview === true ? {} : preview;
  const {
    startSeconds = 0,
    durationSeconds = 2,
    width = 480,
    fps = DEFAULT_GIF_FPS,
    outputPath,
  } = options;
  if (
    options.encoder !== undefined &&
    options.encoder !== 'ffmpeg' &&
    options.encoder !== 'gifski'
  ) {
    throw new TypeError("gifPreview.encoder must be 'ffmpeg' or 'gifski'.");
  }
  if (
    outputPath !== undefined &&
    (typeof outputPath !== 'string' || !outputPath.toLowerCase().endsWith('.gif'))
  ) {
    throw new TypeError('gifPreview.outputPath must name a .gif file.');
  }
  if (!Number.isFinite(startSeconds) || startSeconds < 0) {
    throw new RangeError('gifPreview.startSeconds must be a non-negative finite number.');
  }
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) {
    throw new RangeError('gifPreview.durationSeconds must be a positive finite number.');
  }
  if (!Number.isInteger(width) || width < 1 || width > 65535) {
    throw new RangeError('gifPreview.width must be an integer between 1 and 65535.');
  }
  if (!Number.isInteger(fps) || fps < 1 || fps > 50) {
    throw new RangeError('gifPreview.fps must be an integer between 1 and 50.');
  }
  return { ...options, startSeconds, durationSeconds, width, fps };
}
