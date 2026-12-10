export type CaptureMode = 'direct-gpu' | 'screencast-fallback';

export type ResolutionPreset =
  | '720p'
  | '900p'
  | '1080p'
  | '1440p'
  | 'vertical-1080p'
  | 'square-1080p';

export type ChromeStyle = 'desktop' | 'tablet' | 'mobile';

export type BreakpointPreset =
  | 'fill'
  | 'mobile-sm'
  | 'mobile'
  | 'tablet'
  | 'tablet-landscape'
  | 'laptop'
  | 'desktop'
  | 'desktop-wide';

export interface CustomBreakpoint {
  width: number;
  height: number;
  chrome?: ChromeStyle;
}

export type BreakpointInput = BreakpointPreset | CustomBreakpoint;

export type FrameRatePreset = 24 | 30 | 60;

export type PacingPreset = 'calm' | 'normal' | 'brisk' | 'fast';

export interface StageLayoutInput {
  resolution?: ResolutionPreset;
  width?: number;
  height?: number;
  breakpoint?: BreakpointInput;
  fps?: number;
  deviceScaleFactor?: number;
  videoBitsPerSecond?: number;
}

export interface StageLayout {
  canvasWidth: number;
  canvasHeight: number;
  appWidth: number;
  appHeight: number;
  fitScale: number;
  isFillWindow: boolean;
  chromeStyle: ChromeStyle;
  chromeHeight: number;
  stagePaddingTop: number;
  stagePaddingHorizontal: number;
  stagePaddingBottom: number;
  deviceScaleFactor: number;
  fps: number;
  videoBitsPerSecond: number;
  aspectRatioLabel: string;
}

export interface BoundingBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ViewportBounds {
  left: number;
  top: number;
  width: number;
  height: number;
  fitScale?: number;
}

export interface CameraState {
  translateX: number;
  translateY: number;
  scale: number;
}

export interface NarrationCue {
  beginMs: number;
  endMs: number;
  // `**value**` marks the one highlighted value.
  text: string;
  // Names the capability on screen, shown above the line.
  label?: string;
}

export interface PendingKeyframe {
  filePath: string;
  timestampMs: number;
}

export interface OpeningCardContent {
  eyebrow?: string;
  // Also the card's accessible label when `markup` replaces the default layout.
  title: string;
  subtitle?: string;
  // Trusted product markup shown instead of the default card; style it with `cardStyles`.
  markup?: string;
}

export interface ClosingCardContent {
  eyebrow?: string;
  leadIn?: string;
  title: string;
  command?: string;
  markup?: string;
  fadeSeconds?: number;
  holdMs?: number;
  keyframePath?: string;
}

export interface StudioTheme {
  canvasBackground?: string;
  cardBackground?: string;
  windowBackground?: string;
  accentColor?: string;
}

export interface StudioHostHtmlOptions {
  appUrl: string;
  urlLabel?: string;
  openingCard?: OpeningCardContent | null;
  theme?: StudioTheme;
  layout?: StageLayout;
  speed?: number;
  // Extra CSS appended after the shell styles, for product card markup and motion.
  cardStyles?: string;
}

export interface DirectCaptureStartOptions {
  width: number;
  height: number;
  fps?: number;
  audioUrl?: string;
  audioGain?: number;
  videoBitsPerSecond?: number;
}

export interface DirectCaptureStartResult {
  supported: boolean;
  mimeType?: string;
  reason?: string;
}

export interface DirectCaptureStopResult {
  byteLength: number;
  mimeType: string;
}

export type VideoFormatPreset = 'both' | 'mp4' | 'webm';

export interface ScriptMarkdownOptions {
  format?: VideoFormatPreset;
  title: string;
  width: number;
  height: number;
  aspectRatioLabel?: string;
  appWidth?: number;
  appHeight?: number;
  fps?: number;
  speed?: number;
  cues: NarrationCue[];
  musicCredit?: string | null;
  // File stem of the .webm/.mp4/.vtt outputs; defaults to `walkthrough`.
  baseName?: string;
  // Full take length; falls back to the last cue's end when omitted.
  durationMs?: number;
}

export interface GifPreviewOptions {
  fps?: number;
  encoder?: 'ffmpeg' | 'gifski';
  startSeconds?: number;
  outputPath?: string;
  durationSeconds?: number;
  width?: number;
}

export interface FinishRecordingOptions<F extends VideoFormatPreset = VideoFormatPreset> {
  format?: F;
  gifPreview?: boolean | GifPreviewOptions;
  outDir: string;
  baseName?: string;
  musicCredit?: string | null;
  videoBitsPerSecond?: number;
}

export interface RecordingResult<F extends VideoFormatPreset = 'both'> {
  webmPath: F extends 'mp4' ? string | null : string;
  mp4Path: F extends 'webm' ? string | null : string;
  vttPath: string;
  scriptPath: string;
  gifPath: string | null;
  gifBytes: number;
  webmBytes: number;
  mp4Bytes: number;
  width: number;
  height: number;
  appWidth: number;
  appHeight: number;
  fps: number;
  speed: number;
  durationSec: number;
  cuesCount: number;
  captureMode: CaptureMode;
  errors: string[];
}
