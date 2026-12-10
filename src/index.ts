export { appPointToStage, computeZoomTransform } from './domain/camera.ts';
export type { CaptionSegment } from './domain/captions.ts';
export {
  CAPTION_READING_CPS,
  CAPTION_REVEAL_DELAY_MS,
  CAPTION_WORD_RISE_MS,
  CAPTION_WORD_STAGGER_MS,
  captionPlainText,
  captionReadingMs,
  captionRevealMs,
  formatVttTimestamp,
  parseCaptionEmphasis,
  parseCaptionWords,
  renderScriptMarkdown,
  renderWebVtt,
} from './domain/captions.ts';
export type { CursorGlide, CursorGlideOptions, CursorPoint } from './domain/cursor-motion.ts';
export { minimumJerk, planCursorGlide } from './domain/cursor-motion.ts';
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
export type {
  ScoreMix,
  ScoreNote,
  ScorePlan,
  ScoreRequest,
  ScoreStyle,
  ScoreVoice,
} from './domain/score.ts';
export { planScore, SCORE_STYLES } from './domain/score.ts';
export type { TouchSwipe, TouchSwipeOptions } from './domain/touch.ts';
export { planTouchSwipe } from './domain/touch.ts';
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
  GifPreviewOptions,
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
  VideoFormatPreset,
  ViewportBounds,
} from './domain/types.ts';
export type { FfmpegCapabilities, ResolveFfmpegOptions } from './runtime/encoding/ffmpeg.ts';
export { probeFfmpegCapabilities, resolveFfmpegBinary } from './runtime/encoding/ffmpeg.ts';
export { createStudioStage } from './runtime/stage/create-studio-stage.ts';
export { allowStudioIframe } from './runtime/stage/route-handler.ts';
export { withTemporaryRecording } from './runtime/stage/temporary-recording.ts';
export type {
  ClickOptions,
  NarrateOptions,
  StageMusic,
  StudioRouteHelpers,
  StudioStage,
  StudioStageOptions,
  SwipeOptions,
} from './runtime/stage/types.ts';
export { buildStudioHostHtml } from './shell/build-shell-html.ts';
