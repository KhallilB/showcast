import type { TelemetrySnapshot } from './app/telemetry.ts';

// Pulse's look: scanlines settle and request bars rise; the outro holds a steady heartbeat.

const BAR_COUNT = 48;
const HEARTBEAT_PATH =
  'M0 60 H120 L132 48 L140 60 H170 L178 66 L190 6 L202 92 L212 60 H252 Q266 40 282 60 H400';

function requestBars(telemetry: TelemetrySnapshot): string {
  const samples: number[] = [];
  for (let index = 0; index < BAR_COUNT; index++) {
    const route = telemetry.routes[index % telemetry.routes.length];
    const history = route?.history ?? [0];
    samples.push((history[Math.floor(index / 2) % history.length] ?? 0) / (route?.p95Ms || 1));
  }
  const peak = Math.max(...samples);
  return samples
    .map((sample, index) => {
      const heightPercent = 18 + (sample / peak) * 78;
      const isLate = index >= BAR_COUNT - 6;
      return `<i class="pulse-bar${isLate ? ' pulse-bar-hot' : ''}" style="--bar:${index};--h:${heightPercent.toFixed(1)}%"></i>`;
    })
    .join('');
}

function heartbeatSvg(className: string): string {
  return `<svg class="${className}" viewBox="0 0 400 100" preserveAspectRatio="none" aria-hidden="true"><path pathLength="1" d="${HEARTBEAT_PATH}"/></svg>`;
}

export function pulseIntroMarkup(telemetry: TelemetrySnapshot): string {
  return `<div class="pulse-card pulse-intro">
  <div class="pulse-scanlines" aria-hidden="true"></div>
  <div class="pulse-copy">
    <span class="pulse-eyebrow">checkout-api · prod · eu-west-1</span>
    <h1 class="pulse-wordmark">Pulse</h1>
    <p class="pulse-tagline">Find the slow span before the pager does.</p>
  </div>
  <div class="pulse-bars" aria-hidden="true">${requestBars(telemetry)}</div>
  ${heartbeatSvg('pulse-trace')}
  <dl class="pulse-readouts">
    <div><dt>Req / min</dt><dd>${telemetry.vitals.requestsPerMinute.toLocaleString('en-US')}</dd></div>
    <div><dt>p95</dt><dd class="pulse-amber">${telemetry.vitals.p95Ms} ms</dd></div>
    <div><dt>Errors</dt><dd>${telemetry.vitals.errorPercent.toFixed(2)}%</dd></div>
  </dl>
  <span class="pulse-wipe" aria-hidden="true"></span>
</div>`;
}

export function pulseOutroMarkup(armedRoute: string, thresholdMs: number): string {
  return `<div class="pulse-card pulse-outro">
  <div class="pulse-scanlines pulse-scanlines-calm" aria-hidden="true"></div>
  <div class="pulse-monitor-line" aria-hidden="true">${heartbeatSvg('pulse-steady')}${heartbeatSvg('pulse-steady')}${heartbeatSvg('pulse-steady')}</div>
  <div class="pulse-outro-copy">
    <span class="pulse-eyebrow">Pulse · a Showcast example</span>
    <p class="pulse-outro-title">Steady again.</p>
    <p class="pulse-outro-lead">Alert armed on ${armedRoute} · p95 &gt; ${thresholdMs} ms</p>
    <p class="pulse-command"><span class="pulse-prompt">$</span> npm run demo:api-monitor<span class="pulse-caret"></span></p>
  </div>
</div>`;
}

// Restyles the shell's cursor, click ring and caption too; trusted author CSS only.
export const PULSE_CARD_STYLES = `
  #studio-card[data-card] { padding: 0; background: #050706; }
  body:not(.stage-ready) .pulse-card,
  body:not(.stage-ready) .pulse-card * { animation-play-state: paused; }
  .pulse-card { --phosphor: #5cf2a0; --dim: #2e7a55; --amber: #ffb547; --text: #cfe9da; --muted: #6b8679; position: absolute; inset: 0; overflow: hidden; color: var(--text); text-align: left; font-family: ui-monospace, "SF Mono", SFMono-Regular, Menlo, monospace; font-variant-numeric: tabular-nums; background: radial-gradient(90% 80% at 50% 45%, #0c1410 0%, #050706 70%); }
  .pulse-eyebrow { font-size: 13px; font-weight: 600; letter-spacing: 0.18em; text-transform: uppercase; color: var(--muted); }

  .pulse-scanlines { position: absolute; inset: 0; z-index: 3; pointer-events: none; background: repeating-linear-gradient(180deg, rgb(0 0 0 / 0.55) 0 1px, transparent 1px 3px); animation: pulse-settle 1100ms steps(9, end) both; }
  .pulse-scanlines::after { content: ""; position: absolute; left: 0; right: 0; top: 0; height: 120px; background: linear-gradient(180deg, transparent, rgb(92 242 160 / 0.07), transparent); animation: pulse-roll 1100ms linear both; }
  @keyframes pulse-settle { 0% { opacity: 1; transform: translateY(-6px); filter: brightness(2.4); } 40% { opacity: 0.9; transform: translateY(3px); } 100% { opacity: 0.35; transform: none; filter: none; } }
  @keyframes pulse-roll { from { transform: translateY(-140px); } to { transform: translateY(760px); } }
  .pulse-scanlines-calm { opacity: 0.3; animation: none; }
  .pulse-scanlines-calm::after { animation: pulse-roll 3600ms linear infinite; }

  .pulse-copy { position: absolute; left: 96px; top: 92px; display: grid; gap: 14px; z-index: 2; }
  .pulse-intro .pulse-eyebrow { opacity: 0; animation: pulse-on 120ms steps(2) 900ms forwards; }
  .pulse-wordmark { margin: 0; font-size: 120px; font-weight: 700; line-height: 0.9; letter-spacing: 0.22em; text-transform: uppercase; color: var(--text); text-shadow: 0 0 26px rgb(92 242 160 / 0.35); clip-path: inset(0 100% 0 0); animation: pulse-type 520ms steps(5, end) 1150ms forwards; }
  @keyframes pulse-type { to { clip-path: inset(0 -6% 0 0); } }
  .pulse-tagline { margin: 6px 0 0; font-size: 22px; color: var(--muted); opacity: 0; animation: pulse-on 160ms steps(2) 1800ms forwards; }
  @keyframes pulse-on { to { opacity: 1; } }

  .pulse-bars { position: absolute; left: 96px; right: 96px; bottom: 96px; height: 250px; display: flex; align-items: flex-end; gap: 6px; z-index: 1; }
  .pulse-bar { flex: 1; height: var(--h); background: linear-gradient(180deg, rgb(92 242 160 / 0.55), rgb(92 242 160 / 0.08)); border-top: 2px solid var(--phosphor); transform-origin: bottom; transform: scaleY(0); animation: pulse-rise 520ms cubic-bezier(0.2, 0.7, 0.2, 1) calc(300ms + var(--bar) * 14ms) forwards; }
  .pulse-bar-hot { background: linear-gradient(180deg, rgb(255 181 71 / 0.6), rgb(255 181 71 / 0.08)); border-top-color: var(--amber); box-shadow: 0 -6px 18px rgb(255 181 71 / 0.25); }
  @keyframes pulse-rise { to { transform: scaleY(1); } }

  .pulse-trace { position: absolute; left: 640px; right: 96px; top: 120px; height: 140px; z-index: 2; overflow: visible; }
  .pulse-trace path, .pulse-steady path { fill: none; stroke: var(--phosphor); stroke-width: 2.4; stroke-linejoin: round; stroke-linecap: round; vector-effect: non-scaling-stroke; filter: drop-shadow(0 0 6px rgb(92 242 160 / 0.8)); }
  .pulse-trace path { stroke-dasharray: 1; stroke-dashoffset: 1; animation: pulse-draw 900ms linear 1300ms forwards; }
  @keyframes pulse-draw { to { stroke-dashoffset: 0; } }

  .pulse-readouts { position: absolute; right: 96px; top: 300px; display: flex; gap: 40px; margin: 0; z-index: 2; }
  .pulse-readouts div { opacity: 0; animation: pulse-on 120ms steps(2) calc(2000ms + var(--cell, 0) * 140ms) forwards; }
  .pulse-readouts div:nth-child(2) { --cell: 1; } .pulse-readouts div:nth-child(3) { --cell: 2; }
  .pulse-readouts dt { font-size: 12px; font-weight: 600; letter-spacing: 0.16em; text-transform: uppercase; color: var(--muted); }
  .pulse-readouts dd { margin: 4px 0 0; font-size: 28px; font-weight: 600; color: var(--phosphor); }
  .pulse-readouts .pulse-amber { color: var(--amber); }

  /* Exit: a hard scanline wipe drops through the card and reveals the app. */
  #studio-card.hidden[data-card="opening"] { opacity: 1; transform: none; clip-path: inset(100% 0 0 0); transition: clip-path 380ms linear; }
  .pulse-wipe { position: absolute; left: 0; right: 0; top: 0; height: 3px; z-index: 4; background: #d9ffe9; box-shadow: 0 0 18px 4px var(--phosphor); opacity: 0; }
  #studio-card.hidden .pulse-wipe { opacity: 1; top: 100%; transition: top 380ms linear; }

  .pulse-monitor-line { position: absolute; left: 0; top: 150px; width: 300%; height: 170px; display: flex; opacity: 0; animation: pulse-scroll 2600ms linear infinite, pulse-on 300ms linear forwards; }
  .pulse-steady { flex: 1; height: 100%; overflow: visible; }
  @keyframes pulse-scroll { from { transform: translateX(0); } to { transform: translateX(-33.333%); } }
  .pulse-outro-copy { position: absolute; left: 96px; top: 340px; z-index: 2; display: grid; gap: 14px; justify-items: start; }
  .pulse-outro .pulse-eyebrow { opacity: 0; animation: pulse-on 120ms steps(2) 500ms forwards; }
  .pulse-outro-title { margin: 0; font-size: 64px; font-weight: 700; letter-spacing: 0.04em; color: var(--text); text-shadow: 0 0 22px rgb(92 242 160 / 0.3); clip-path: inset(0 100% 0 0); animation: pulse-type 600ms steps(13, end) 800ms forwards; }
  .pulse-outro-lead { margin: 0; font-size: 19px; color: var(--amber); opacity: 0; animation: pulse-on 140ms steps(2) 1350ms forwards; }
  .pulse-command { margin: 14px 0 0; padding: 14px 20px; border: 1px solid var(--dim); background: rgb(92 242 160 / 0.06); font-size: 24px; color: var(--phosphor); opacity: 0; animation: pulse-on 140ms steps(2) 1650ms forwards; }
  .pulse-prompt { color: var(--muted); margin-right: 12px; }
  .pulse-caret { display: inline-block; width: 12px; height: 24px; margin-left: 8px; vertical-align: -4px; background: var(--phosphor); animation: pulse-blink 1s steps(2, jump-none) infinite; }
  @keyframes pulse-blink { 50% { opacity: 0; } }

  /* Crosshair cursor centred on the click point, with a square pulse ring. */
  #studio-cursor svg { display: none; }
  #studio-cursor::before, #studio-cursor::after { content: ""; position: absolute; background-repeat: no-repeat; }
  #studio-cursor::before { left: -13px; top: -1px; width: 26px; height: 2px; background-image: linear-gradient(90deg, #5cf2a0 0 9px, transparent 9px 17px, #5cf2a0 17px 26px); }
  #studio-cursor::after { left: -1px; top: -13px; width: 2px; height: 26px; background-image: linear-gradient(180deg, #5cf2a0 0 9px, transparent 9px 17px, #5cf2a0 17px 26px); }
  #studio-cursor { filter: drop-shadow(0 0 3px rgb(92 242 160 / 0.9)) drop-shadow(0 0 1px #000); }
  .studio-click-ripple { width: 14px; height: 14px; margin-left: -7px; margin-top: -7px; border-radius: 0; border: 1.5px solid #5cf2a0; background: transparent; box-shadow: 0 0 10px rgb(92 242 160 / 0.6); animation: pulse-ring 420ms cubic-bezier(0.2, 0.8, 0.3, 1) forwards; }
  @keyframes pulse-ring { 0% { transform: scale(0.6); opacity: 1; } 100% { transform: scale(2.8); opacity: 0; } }

  /* Monospace lower third: label over the line, one amber value. */
  #studio-caption { left: 20px; bottom: 18px; max-width: 1040px; justify-items: start; gap: 6px; padding: 0 0 0 16px; border-radius: 0; border-left: 3px solid #5cf2a0; background: none; box-shadow: none; color: #eaf6ef; font: 600 24px/1.25 ui-monospace, "SF Mono", SFMono-Regular, Menlo, monospace; letter-spacing: 0; text-align: left; text-shadow: 0 2px 12px rgb(0 0 0 / 0.9); transform: translate3d(0, 6px, 0); }
  #studio-caption.visible { transform: translate3d(0, 0, 0); }
  #studio-caption .caption-label { display: flex; align-items: center; gap: 10px; font-size: 12px; letter-spacing: 0.18em; color: #5cf2a0; text-shadow: none; }
  #studio-caption .caption-label::after { content: ""; width: 120px; height: 1px; background: linear-gradient(90deg, #5cf2a0, transparent); }
  #studio-caption strong { color: #ffb547; text-shadow: 0 0 16px rgb(255 181 71 / 0.5); }
`;
