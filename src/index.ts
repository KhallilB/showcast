export { computeZoomTransform } from './domain/camera.ts';
export { formatVttTimestamp, renderScriptMarkdown, renderWebVtt } from './domain/captions.ts';
export { stripFrameBlockingHeaders } from './domain/headers.ts';
export {
  BREAKPOINT_PRESETS,
  formatAspectRatio,
  PACING_SPEEDS,
  RESOLUTION_PRESETS,
  recommendVideoBitrate,
  resolvePacingSpeed,
  resolveStageLayout,
  scaleDurationMs,
} from './domain/presets.ts';
export { buildStudioHostHtml } from './domain/stage-html.ts';
export type {
  BoundingBox,
  BreakpointInput,
  BreakpointPreset,
  CameraState,
  CaptureMode,
  ChromeStyle,
  ClosingCardContent,
  CustomBreakpoint,
  DirectCaptureStartOptions,
  DirectCaptureStartResult,
  DirectCaptureStopResult,
  FinishRecordingOptions,
  FrameRatePreset,
  NarrationCue,
  OpeningCardContent,
  PacingPreset,
  PendingKeyframe,
  RecordingResult,
  ResolutionPreset,
  ScriptMarkdownOptions,
  StageLayout,
  StageLayoutInput,
  StudioHostHtmlOptions,
  StudioTheme,
  ViewportBounds,
} from './domain/types.ts';
export type {
  ClickOptions,
  NarrateOptions,
  StudioRouteHelpers,
  StudioStage,
  StudioStageOptions,
} from './runtime/create-studio-stage.ts';
export { allowStudioIframe, createStudioStage } from './runtime/create-studio-stage.ts';
export type { FfmpegCapabilities, ResolveFfmpegOptions } from './runtime/ffmpeg.ts';
export { probeFfmpegCapabilities, resolveFfmpegBinary } from './runtime/ffmpeg.ts';
