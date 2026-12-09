import { scaleDurationMs } from '../domain/presets.ts';
import type { StudioHostHtmlOptions } from '../domain/types.ts';
import { SHELL_SCRIPT } from './shell-script.ts';
import { buildShellStyles } from './shell-styles.ts';

function escapeHtml(value = ''): string {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

/**
 * Builds the persistent Showcast HTML shell hosting the target app inside an iframe.
 * Supports fixed responsive breakpoint frames (`mobile`, `tablet`, `laptop`, `desktop`) or full-stage fill.
 */
export function buildStudioHostHtml({
  appUrl,
  urlLabel = appUrl,
  openingCard = null,
  theme = {},
  layout,
  speed = 1,
  cardStyles = '',
}: StudioHostHtmlOptions): string {
  const accentColor = theme.accentColor ?? '#818cf8';
  const windowBackground = theme.windowBackground ?? '#f8fafc';
  const canvasBackground =
    theme.canvasBackground ??
    'radial-gradient(125% 100% at 20% 12%, #1e1b4b 0%, #0f172a 55%, #070b14 100%)';
  const cardBackground =
    theme.cardBackground ??
    'radial-gradient(110% 100% at 50% 25%, #1e1b4b 0%, #0b1120 68%, #070a12 100%)';

  const padTop = layout?.stagePaddingTop ?? 16;
  const padHorizontal = layout?.stagePaddingHorizontal ?? 20;
  const padBottom = layout?.stagePaddingBottom ?? 108;
  const chromeStyle = layout?.chromeStyle ?? 'desktop';
  const chromeHeight = layout?.chromeHeight ?? 30;
  const isFillWindow = layout?.isFillWindow ?? true;
  const fitScale = layout?.fitScale ?? 1;

  const borderRadiusPx = chromeStyle === 'mobile' ? 24 : chromeStyle === 'tablet' ? 18 : 14;
  const windowSizeCss = isFillWindow
    ? 'width: 100%;\n      height: 100%;'
    : `width: ${layout?.appWidth ?? 1280}px;\n      height: ${(layout?.appHeight ?? 800) + chromeHeight}px;\n      flex: 0 0 auto;\n      transform: scale(${fitScale});\n      transform-origin: center center;`;

  const cameraTransitionMs = scaleDurationMs(520, speed);
  const captionTransitionMs = scaleDurationMs(260, speed);
  const cardTransitionMs = scaleDurationMs(640, speed);

  const cardAttributes =
    ` data-card="opening"` +
    (openingCard ? ` aria-label="${escapeHtml(openingCard.title)}"` : ' class="hidden"');
  const defaultCardMarkup = (card: NonNullable<StudioHostHtmlOptions['openingCard']>) =>
    `<span class="card-eyebrow card-anim-1">${escapeHtml(card.eyebrow)}</span>` +
    `<div class="card-title card-anim-2">${escapeHtml(card.title)}</div>` +
    `<p class="card-sub card-anim-3">${escapeHtml(card.subtitle).replaceAll('\n', '<br/>')}</p>`;
  const openingCardMarkup = openingCard
    ? (openingCard.markup ?? defaultCardMarkup(openingCard))
    : '';

  const chromeMarkup =
    chromeStyle === 'mobile'
      ? `<div id="studio-chrome" class="studio-chrome-mobile">
        <span class="studio-mobile-speaker"></span>
        <span id="studio-url-pill">${escapeHtml(urlLabel)}</span>
      </div>`
      : `<div id="studio-chrome" class="studio-chrome-${chromeStyle}">
        <span class="studio-traffic-dot red"></span>
        <span class="studio-traffic-dot yellow"></span>
        <span class="studio-traffic-dot green"></span>
        <span id="studio-url-pill">${escapeHtml(urlLabel)}</span>
      </div>`;

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Showcast</title>
  <style>${buildShellStyles({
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
  })}${cardStyles}  </style>
</head>
<body>
  <div id="studio-stage">
    <div id="studio-window">
      ${chromeMarkup}
      <div id="studio-viewport">
        <div id="studio-camera">
          <iframe id="studio-app-frame" src="${escapeHtml(appUrl)}" title="Application"></iframe>
        </div>
      </div>
    </div>
  </div>
  <div id="studio-caption"></div>
  <div id="studio-cursor">
    <svg viewBox="0 0 24 24" width="30" height="30" fill="none">
      <path d="M4.5 2.5L19.5 11.2L12.6 13.1L9.4 20.5L4.5 2.5Z" fill="#0f172a" stroke="#ffffff" stroke-width="1.8" stroke-linejoin="round"/>
    </svg>
  </div>
  <div id="studio-touch"></div>
  <div id="studio-card"${cardAttributes}>${openingCardMarkup}</div>
  <script>${SHELL_SCRIPT}  </script>
</body>
</html>`;
}
