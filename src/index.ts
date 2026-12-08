export { computeZoomTransform } from './domain/camera.ts';
export { formatVttTimestamp, renderScriptMarkdown, renderWebVtt } from './domain/captions.ts';
export { stripFrameBlockingHeaders } from './domain/headers.ts';
export { buildStudioHostHtml } from './domain/stage-html.ts';
export type {
  BoundingBox,
  CameraState,
  CaptureMode,
  ClosingCardContent,
  DirectCaptureStartOptions,
  DirectCaptureStartResult,
  DirectCaptureStopResult,
  FinishRecordingOptions,
  NarrationCue,
  OpeningCardContent,
  PendingKeyframe,
  RecordingResult,
  ScriptMarkdownOptions,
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
