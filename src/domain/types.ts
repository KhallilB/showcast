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
}

export interface CameraState {
  translateX: number;
  translateY: number;
  scale: number;
}

export interface NarrationCue {
  beginMs: number;
  endMs: number;
  text: string;
}

export interface OpeningCardContent {
  eyebrow: string;
  title: string;
  subtitle: string;
}

export interface ClosingCardContent {
  eyebrow?: string;
  leadIn?: string;
  title: string;
  command?: string;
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
}

export interface ScriptMarkdownOptions {
  title: string;
  width: number;
  height: number;
  cues: NarrationCue[];
  musicCredit?: string | null;
}

export interface FinishRecordingOptions {
  outDir: string;
  baseName?: string;
  musicCredit?: string | null;
  videoBitsPerSecond?: number;
}

export interface RecordingResult {
  webmPath: string;
  mp4Path: string;
  vttPath: string;
  scriptPath: string;
  webmBytes: number;
  mp4Bytes: number;
  durationSec: number;
  cuesCount: number;
  errors: string[];
}
