import type { BrowserContext, Frame, FrameLocator, Locator, Page, Route } from 'playwright-core';
import type { stripFrameBlockingHeaders } from '../../domain/headers.ts';
import type { ScoreStyle } from '../../domain/score.ts';
import type {
  BoundingBox,
  BreakpointInput,
  CaptureMode,
  ClosingCardContent,
  FinishRecordingOptions,
  NarrationCue,
  OpeningCardContent,
  PacingPreset,
  RecordingResult,
  ResolutionPreset,
  StageLayout,
  StudioTheme,
  VideoFormatPreset,
} from '../../domain/types.ts';
import type { allowStudioIframe } from './route-handler.ts';

export interface StudioRouteHelpers {
  allowStudioIframe: typeof allowStudioIframe;
  stripFrameBlockingHeaders: typeof stripFrameBlockingHeaders;
}

export interface StageMusic {
  style: ScoreStyle;
  // Each seed is a different variation of the style.
  seed?: number;
  // Loops if the take runs longer; the stage fades it out at finish.
  durationSeconds?: number;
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
  // Your own track; wins over `music`.
  audioPath?: string | null;
  // Original generated music, rendered once and cached; no download needed.
  music?: StageMusic | null;
  audioGain?: number;
  openingCard?: OpeningCardContent | null;
  theme?: StudioTheme;
  cardStyles?: string;
  onRoute?: (route: Route, helpers: StudioRouteHelpers) => Promise<boolean> | boolean;
  // 'touch' gives the app a touch device (coarse pointer, no hover) and enables tap and swipe.
  input?: 'mouse' | 'touch';
}

export interface ClickOptions {
  pauseBeforeMs?: number;
  pauseAfterMs?: number;
}

export interface SwipeOptions {
  durationMs?: number;
  holdMs?: number;
  pauseAfterMs?: number;
}

export interface NarrateOptions {
  // Two to four plain words naming what is on screen, shown above the line.
  label?: string;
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
  tap: (locator: Locator, options?: ClickOptions) => Promise<void>;
  tapInAppAt: (appX: number, appY: number, options?: ClickOptions) => Promise<void>;
  // App coordinates, so a 140px swipe scrolls the app about 140px at any zoom.
  swipeInApp: (
    from: { x: number; y: number },
    to: { x: number; y: number },
    options?: SwipeOptions,
  ) => Promise<void>;
  typeText: (locator: Locator, text: string, options?: { delayMs?: number }) => Promise<void>;
  narrate: (text: string, holdMs?: number, options?: NarrateOptions) => Promise<void>;
  showClosingCard: (card: ClosingCardContent) => Promise<void>;
  finish: <F extends VideoFormatPreset = 'both'>(
    options: FinishRecordingOptions<F>,
  ) => Promise<RecordingResult<F>>;
}
