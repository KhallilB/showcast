import {
  CAPTION_REVEAL_DELAY_MS,
  CAPTION_WORD_RISE_MS,
  CAPTION_WORD_STAGGER_MS,
} from '../domain/captions.ts';

export interface ShellStyleTokens {
  accentColor: string;
  windowBackground: string;
  canvasBackground: string;
  cardBackground: string;
  padTop: number;
  padHorizontal: number;
  padBottom: number;
  windowSizeCss: string;
  borderRadiusPx: number;
  chromeHeight: number;
  cameraTransitionMs: number;
  captionTransitionMs: number;
  cardTransitionMs: number;
}

export function buildShellStyles({
  accentColor,
  windowBackground,
  canvasBackground,
  cardBackground,
  padTop,
  padHorizontal,
  padBottom,
  windowSizeCss,
  borderRadiusPx,
  chromeHeight,
  cameraTransitionMs,
  captionTransitionMs,
  cardTransitionMs,
}: ShellStyleTokens): string {
  return `
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      width: 100vw;
      height: 100vh;
      overflow: hidden;
      background: ${canvasBackground};
      font-family: -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", sans-serif;
    }
    #studio-stage {
      position: fixed;
      inset: 0;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: ${padTop}px ${padHorizontal}px ${padBottom}px;
    }
    #studio-window {
      position: relative;
      ${windowSizeCss}
      border-radius: ${borderRadiusPx}px;
      overflow: hidden;
      background: ${windowBackground};
      box-shadow: 0 28px 72px rgba(0, 0, 0, 0.6), 0 0 0 1px rgba(255, 255, 255, 0.14);
      display: flex;
      flex-direction: column;
    }
    #studio-chrome {
      height: ${chromeHeight}px;
      flex: 0 0 ${chromeHeight}px;
      background: linear-gradient(180deg, #1e2230 0%, #161925 100%);
      border-bottom: 1px solid rgba(255, 255, 255, 0.08);
      display: flex;
      align-items: center;
      padding: 0 14px;
      gap: 7px;
      user-select: none;
      z-index: 20;
    }
    #studio-chrome.studio-chrome-mobile {
      justify-content: center;
      gap: 10px;
      padding: 0 12px;
    }
    .studio-mobile-speaker {
      width: 36px;
      height: 5px;
      border-radius: 999px;
      background: rgba(255, 255, 255, 0.22);
      flex: 0 0 auto;
    }
    .studio-traffic-dot { width: 10px; height: 10px; border-radius: 999px; }
    .studio-traffic-dot.red { background: #ff5f57; }
    .studio-traffic-dot.yellow { background: #febc2e; }
    .studio-traffic-dot.green { background: #28c840; }
    #studio-url-pill {
      margin: 0 auto;
      max-width: 78%;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font: 500 11.5px/1 ui-monospace, SFMono-Regular, Menlo, monospace;
      color: rgba(226, 232, 240, 0.78);
      background: rgba(255, 255, 255, 0.06);
      padding: 4px 14px;
      border-radius: 999px;
    }
    .studio-chrome-mobile #studio-url-pill { margin: 0; font-size: 10.5px; padding: 3px 10px; }
    #studio-viewport {
      position: relative;
      flex: 1 1 auto;
      overflow: hidden;
      background: ${windowBackground};
    }
    #studio-camera {
      width: 100%;
      height: 100%;
      transform-origin: 0 0;
      transition: transform ${cameraTransitionMs}ms cubic-bezier(0.25, 1, 0.5, 1);
      will-change: transform;
      backface-visibility: hidden;
    }
    #studio-app-frame {
      width: 100%;
      height: 100%;
      border: 0;
      display: block;
      background: ${windowBackground};
    }
    #studio-caption {
      position: fixed;
      left: 50%;
      bottom: 14px;
      transform: translate3d(-50%, 6px, 0);
      z-index: 99990;
      display: grid;
      justify-items: center;
      gap: 5px;
      max-width: min(86vw, 1280px);
      padding: 10px 26px 12px;
      border-radius: 14px;
      background: rgba(9, 13, 24, 0.92);
      box-shadow: 0 14px 36px rgba(0, 0, 0, 0.55);
      color: #ffffff;
      font: 600 clamp(18px, 1.5vw, 28px)/1.25 -apple-system, BlinkMacSystemFont, "Inter", sans-serif;
      letter-spacing: -0.01em;
      text-align: center;
      opacity: 0;
      will-change: transform, opacity;
      backface-visibility: hidden;
      transition: opacity ${captionTransitionMs}ms ease, transform ${captionTransitionMs}ms cubic-bezier(0.25, 1, 0.5, 1);
      pointer-events: none;
      text-wrap: balance;
    }
    #studio-caption.visible {
      opacity: 1;
      transform: translate3d(-50%, 0, 0);
    }
    #studio-caption .caption-label {
      font: 700 clamp(11px, 0.72vw, 14px)/1 ui-monospace, SFMono-Regular, Menlo, monospace;
      letter-spacing: 0.16em;
      text-transform: uppercase;
      color: ${accentColor};
    }
    #studio-caption strong { color: ${accentColor}; font-weight: 700; }
    #studio-caption .caption-word {
      display: inline-block;
      white-space: pre;
      opacity: 0;
      transform: translate3d(0, 7px, 0);
    }
    #studio-caption.visible .caption-word {
      opacity: 1;
      transform: none;
      transition: opacity 200ms ease-out, transform ${CAPTION_WORD_RISE_MS}ms cubic-bezier(0.2, 0.8, 0.2, 1);
      transition-delay: calc(${CAPTION_REVEAL_DELAY_MS}ms + var(--word) * ${CAPTION_WORD_STAGGER_MS}ms);
    }
    #studio-cursor {
      position: fixed;
      top: 0;
      left: 0;
      width: 30px;
      height: 30px;
      z-index: 99999;
      pointer-events: none;
      transform: translate3d(780px, 440px, 0);
      opacity: 0;
      will-change: transform, opacity;
      backface-visibility: hidden;
      transition: opacity 220ms ease;
      filter: drop-shadow(0 4px 8px rgba(0, 0, 0, 0.42));
    }
    #studio-cursor.visible { opacity: 1; }
    #studio-touch {
      position: fixed;
      left: -100px;
      top: -100px;
      width: 44px;
      height: 44px;
      margin: -22px 0 0 -22px;
      border-radius: 999px;
      background: rgba(255, 255, 255, 0.34);
      border: 2px solid rgba(255, 255, 255, 0.9);
      box-shadow: 0 6px 18px rgba(0, 0, 0, 0.28);
      z-index: 99999;
      pointer-events: none;
      opacity: 0;
      transform: scale(1.3);
      transition: opacity 200ms ease, transform 200ms cubic-bezier(0.2, 0.8, 0.2, 1);
    }
    #studio-touch.down { opacity: 1; transform: scale(1); transition-duration: 110ms; }
    .studio-click-ripple {
      position: fixed;
      width: 16px;
      height: 16px;
      margin-left: -8px;
      margin-top: -8px;
      border-radius: 999px;
      border: 2.5px solid ${accentColor};
      background: rgba(129, 140, 248, 0.25);
      z-index: 99998;
      pointer-events: none;
      animation: studio-ripple 480ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
    }
    @keyframes studio-ripple {
      0% { transform: scale(0.45); opacity: 0.95; }
      100% { transform: scale(3.2); opacity: 0; }
    }
    #studio-card {
      position: fixed;
      inset: 0;
      z-index: 99995;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 18px;
      padding: 40px;
      text-align: center;
      overflow: hidden;
      background: ${cardBackground};
      color: #f8fafc;
      opacity: 1;
      transform: scale(1);
      pointer-events: none;
      will-change: transform, opacity;
      backface-visibility: hidden;
      transition: opacity ${cardTransitionMs}ms cubic-bezier(0.16, 1, 0.3, 1), transform ${cardTransitionMs}ms cubic-bezier(0.16, 1, 0.3, 1);
    }
    #studio-card.hidden { opacity: 0; transform: scale(1.035); }
    @keyframes studio-card-rise {
      0% { opacity: 0; transform: translate3d(0, 18px, 0) scale(0.97); }
      100% { opacity: 1; transform: translate3d(0, 0, 0) scale(1); }
    }
    #studio-card .card-anim-1 { opacity: 0; animation: studio-card-rise 560ms cubic-bezier(0.16, 1, 0.3, 1) 120ms forwards; }
    #studio-card .card-anim-2 { opacity: 0; animation: studio-card-rise 640ms cubic-bezier(0.16, 1, 0.3, 1) 280ms forwards; }
    #studio-card .card-anim-3 { opacity: 0; animation: studio-card-rise 640ms cubic-bezier(0.16, 1, 0.3, 1) 460ms forwards; }
    #studio-card .card-anim-4 { opacity: 0; animation: studio-card-rise 560ms cubic-bezier(0.16, 1, 0.3, 1) 660ms forwards; }
    body:not(.stage-ready) #studio-card [class*="card-anim-"] { animation-play-state: paused; }
    #studio-card .card-eyebrow {
      font: 600 13px/1 ui-monospace, SFMono-Regular, Menlo, monospace;
      letter-spacing: 0.14em;
      text-transform: uppercase;
      color: #a5b4fc;
      padding: 7px 16px;
      border-radius: 999px;
      border: 1px solid rgba(165, 180, 252, 0.35);
      background: rgba(99, 102, 241, 0.16);
    }
    #studio-card .card-title {
      margin: 0;
      font-size: clamp(38px, 4.2vw, 68px);
      font-weight: 700;
      letter-spacing: -0.04em;
      line-height: 1.05;
      color: #ffffff;
    }
    #studio-card .card-sub {
      margin: 0;
      max-width: min(760px, 88vw);
      font-size: clamp(18px, 1.6vw, 25px);
      line-height: 1.4;
      color: #cbd5e1;
    }
    #studio-card .card-cmd {
      display: inline-block;
      margin-top: 10px;
      padding: 10px 22px;
      border-radius: 10px;
      background: rgba(15, 23, 42, 0.88);
      border: 1px solid rgba(165, 180, 252, 0.45);
      font: 600 clamp(14px, 1.25vw, 19px)/1 ui-monospace, SFMono-Regular, Menlo, monospace;
      color: #e0e7ff;
    }
`;
}
