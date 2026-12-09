import type { CaptionSegment } from '../domain/captions.ts';
import type { CursorPoint } from '../domain/cursor-motion.ts';
import type {
  CameraState,
  DirectCaptureStartOptions,
  DirectCaptureStartResult,
  DirectCaptureStopResult,
  ViewportBounds,
} from '../domain/types.ts';

// Contract between the shell page (shell-script.ts implements it) and the Node runtime (calls it).
export interface ShowcastBridge {
  markStageReady(): void;
  setUrl(label: string): void;
  // One segment per word; an empty list hides the caption.
  setCaption(segments: CaptionSegment[], label?: string | null): void;
  showClosingCard(
    eyebrow: string,
    leadIn: string,
    title: string,
    commandText: string,
    markup?: string,
  ): void;
  hideCard(): void;
  showCursor(visible: boolean): void;
  moveCursor(x: number, y: number): void;
  // Plays a planned path frame by frame; resolves once the cursor rests on the last point.
  glideCursor(points: CursorPoint[], frameMs: number): Promise<void>;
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
}

declare global {
  interface Window {
    __showcast: ShowcastBridge;
  }
}
