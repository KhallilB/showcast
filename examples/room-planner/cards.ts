import type { FurnitureItem, RoomLayout } from './app/layout.ts';
import { itemCenterCm, LAMP_HALF_ANGLE, LAMP_REACH_CM } from './app/layout.ts';

// Plot's intro drafts the sheet; its outro switches the lamps on at night and stamps the command.

function lampCone(lamp: FurnitureItem, index: number): string {
  const center = itemCenterCm(lamp);
  const aim = lamp.aimRadians ?? 0;
  const edge = (angle: number) =>
    `${(center.x + Math.cos(angle) * LAMP_REACH_CM).toFixed(1)} ${(center.y + Math.sin(angle) * LAMP_REACH_CM).toFixed(1)}`;
  return (
    `<radialGradient id="cone-${index}" gradientUnits="userSpaceOnUse" cx="${center.x}" cy="${center.y}" r="${LAMP_REACH_CM}">` +
    '<stop offset="0" stop-color="#ffd58a" stop-opacity="0.85"/>' +
    '<stop offset="1" stop-color="#ffd58a" stop-opacity="0"/></radialGradient>' +
    `<path class="plot-cone" style="--lamp:${index}" fill="url(#cone-${index})" d="M ${center.x} ${center.y} L ${edge(aim - LAMP_HALF_ANGLE)} A ${LAMP_REACH_CM} ${LAMP_REACH_CM} 0 0 1 ${edge(aim + LAMP_HALF_ANGLE)} Z"/>`
  );
}

function planSvg(layout: RoomLayout, className: string): string {
  const wall = 15;
  const furniture = layout.items
    .filter((item) => item.kind !== 'lamp')
    .map((item, index) =>
      item.kind === 'round'
        ? `<circle class="plot-piece" style="--piece:${index}" cx="${item.xCm + item.widthCm / 2}" cy="${item.yCm + item.depthCm / 2}" r="${item.widthCm / 2}"/>`
        : `<rect class="plot-piece" style="--piece:${index}" x="${item.xCm}" y="${item.yCm}" width="${item.widthCm}" height="${item.depthCm}" rx="3"/>`,
    )
    .join('');
  const lamps = layout.items.filter((item) => item.kind === 'lamp');
  const cones = lamps.map(lampCone).join('');
  const bulbs = lamps
    .map((lamp, index) => {
      const center = itemCenterCm(lamp);
      return `<circle class="plot-bulb" style="--lamp:${index}" cx="${center.x}" cy="${center.y}" r="${lamp.widthCm / 2}"/>`;
    })
    .join('');
  return (
    `<svg class="${className}" viewBox="${-wall - 10} ${-wall - 10} ${layout.widthCm + wall * 2 + 20} ${layout.depthCm + wall * 2 + 20}" aria-hidden="true">` +
    `<rect class="plot-floor" x="0" y="0" width="${layout.widthCm}" height="${layout.depthCm}"/>` +
    `<g class="plot-cones">${cones}</g>` +
    `<rect class="plot-walls" pathLength="1" x="${-wall / 2}" y="${-wall / 2}" width="${layout.widthCm + wall}" height="${layout.depthCm + wall}"/>` +
    `<g class="plot-furniture">${furniture}</g>${bulbs}</svg>`
  );
}

export function plotIntroMarkup(layout: RoomLayout): string {
  return `<div class="plot-card plot-intro">
  <div class="plot-sheet">
    <div class="plot-copy">
      <span class="plot-eyebrow">A-101 · ${layout.name} · Lighting plan</span>
      <h1 class="plot-wordmark">Plot</h1>
      <p class="plot-tagline">Plan the room by how it feels after dark.</p>
    </div>
    ${planSvg(layout, 'plot-plan')}
    <dl class="plot-titleblock">
      <div><dt>Project</dt><dd>Loft 4B</dd></div>
      <div><dt>Scale</dt><dd>1:50</dd></div>
      <div><dt>Seed</dt><dd>${layout.seed.toString(16).toUpperCase()}</dd></div>
      <div><dt>Drawn with</dt><dd>Showcast</dd></div>
    </dl>
  </div>
</div>`;
}

export function plotOutroMarkup(layout: RoomLayout, litCoveragePercent: number): string {
  return `<div class="plot-card plot-outro">
  ${planSvg(layout, 'plot-plan plot-plan-night')}
  <div class="plot-outro-copy">
    <span class="plot-eyebrow">Plot · a Showcast example</span>
    <p class="plot-outro-title">${litCoveragePercent}% of the floor, lit.</p>
    <p class="plot-outro-lead">Record this take yourself:</p>
    <span class="plot-stamp">npm run demo:room-planner</span>
  </div>
</div>`;
}

export const PLOT_CARD_STYLES = `
  #studio-card[data-card] { padding: 0; background: radial-gradient(120% 90% at 30% 20%, #2a2219 0%, #15130f 60%, #0b0a08 100%); }
  #studio-card.hidden { transform: none; }
  body:not(.stage-ready) .plot-card,
  body:not(.stage-ready) .plot-card * { animation-play-state: paused; }
  .plot-card { --paper: #f3efe6; --ink: #1e1f23; --amber: #e9a23b; position: absolute; inset: 0; display: grid; place-items: center; color: var(--ink); text-align: left; }
  .plot-card .plot-eyebrow { font: 700 15px ui-monospace, SFMono-Regular, Menlo, monospace; letter-spacing: 0.16em; text-transform: uppercase; color: #7a756b; }

  .plot-sheet { position: relative; display: grid; grid-template-columns: 1fr 520px; grid-template-rows: 1fr auto; gap: 0 56px; width: 1240px; height: 700px; padding: 64px 64px 0; background: var(--paper); box-shadow: 0 40px 90px rgb(0 0 0 / 0.55), 0 0 0 1px rgb(255 255 255 / 0.04); transform-origin: 50% 80%; animation: plot-sheet-in 900ms cubic-bezier(0.2, 0.8, 0.2, 1) both; transition: transform 720ms cubic-bezier(0.5, 0, 0.75, 0), opacity 620ms ease; }
  .plot-sheet::before { content: ""; position: absolute; inset: 18px; border: 1.5px solid var(--ink); pointer-events: none; }
  #studio-card.hidden .plot-sheet { transform: translate3d(0, -60px, 0) rotate(1.6deg) scale(0.94); opacity: 0; }
  @keyframes plot-sheet-in { from { transform: translate3d(0, 90px, 0) rotate(-2.4deg); opacity: 0; } to { transform: none; opacity: 1; } }

  .plot-copy { align-self: center; display: grid; gap: 18px; }
  .plot-wordmark { margin: 0; font: 600 176px/0.9 "Iowan Old Style", "Palatino Linotype", Palatino, Georgia, serif; letter-spacing: -0.03em; clip-path: inset(0 100% 0 0); animation: plot-ink 900ms cubic-bezier(0.6, 0, 0.2, 1) 1250ms forwards; }
  .plot-wordmark::after { content: "."; color: var(--amber); }
  @keyframes plot-ink { to { clip-path: inset(0 -10% 0 0); } }
  .plot-intro .plot-eyebrow, .plot-tagline { opacity: 0; animation: plot-rise 600ms cubic-bezier(0.2, 0.8, 0.2, 1) forwards; }
  .plot-intro .plot-eyebrow { animation-delay: 1050ms; }
  .plot-tagline { margin: 0; max-width: 440px; font: italic 400 30px/1.3 "Iowan Old Style", Palatino, Georgia, serif; color: #4d4e54; animation-delay: 1900ms; }
  @keyframes plot-rise { from { opacity: 0; transform: translate3d(0, 12px, 0); } to { opacity: 1; transform: none; } }

  .plot-plan { align-self: center; width: 520px; overflow: visible; }
  .plot-floor { fill: #faf7f1; }
  .plot-walls { fill: none; stroke: var(--ink); stroke-width: 15; stroke-linecap: square; stroke-dasharray: 1; stroke-dashoffset: 1; animation: plot-draw 1100ms cubic-bezier(0.65, 0, 0.35, 1) 350ms forwards; }
  @keyframes plot-draw { to { stroke-dashoffset: 0; } }
  .plot-piece { fill: #fbf8f2; stroke: var(--ink); stroke-width: 2.5; opacity: 0; animation: plot-place 420ms cubic-bezier(0.2, 0.8, 0.2, 1) calc(1150ms + var(--piece) * 90ms) forwards; transform-box: fill-box; transform-origin: center; }
  @keyframes plot-place { from { opacity: 0; transform: scale(0.85); } to { opacity: 1; transform: none; } }
  .plot-bulb { fill: #fbf8f2; stroke: var(--ink); stroke-width: 2.5; animation: plot-bulb-on 500ms ease calc(2050ms + var(--lamp) * 260ms) forwards; }
  @keyframes plot-bulb-on { to { fill: var(--amber); } }
  .plot-cone { opacity: 0; mix-blend-mode: multiply; animation: plot-glow 900ms ease calc(2100ms + var(--lamp) * 260ms) forwards; }
  @keyframes plot-glow { to { opacity: 0.9; } }

  .plot-titleblock { grid-column: 1 / -1; display: grid; grid-template-columns: repeat(4, 1fr); margin: 32px -46px 18px; border-top: 1.5px solid var(--ink); }
  .plot-titleblock div { padding: 14px 18px 16px; border-left: 1.5px solid var(--ink); opacity: 0; animation: plot-rise 500ms ease calc(1500ms + var(--cell, 0) * 110ms) forwards; }
  .plot-titleblock div:first-child { border-left: 0; }
  .plot-titleblock div:nth-child(2) { --cell: 1; } .plot-titleblock div:nth-child(3) { --cell: 2; } .plot-titleblock div:nth-child(4) { --cell: 3; }
  .plot-titleblock dt { font: 700 12px ui-monospace, Menlo, monospace; letter-spacing: 0.14em; text-transform: uppercase; color: #7a756b; }
  .plot-titleblock dd { margin: 4px 0 0; font: 600 22px "Iowan Old Style", Palatino, Georgia, serif; }

  .plot-outro { grid-template-columns: 560px 620px; gap: 80px; place-content: center; color: #efe9dd; background: radial-gradient(80% 70% at 30% 50%, #1c1a16 0%, #0b0a08 70%); animation: plot-dim 1200ms ease both; }
  @keyframes plot-dim { from { background-color: #f3efe6; opacity: 0; } to { opacity: 1; } }
  .plot-plan-night { width: 560px; }
  .plot-plan-night .plot-floor { fill: #16181e; }
  .plot-plan-night .plot-walls { stroke: #c9c2b4; stroke-dashoffset: 0; animation: none; }
  .plot-plan-night .plot-piece { fill: #20232b; stroke: #8f897c; opacity: 1; animation: none; }
  .plot-plan-night .plot-cone { mix-blend-mode: screen; animation: plot-glow 900ms ease calc(700ms + var(--lamp) * 450ms) forwards; }
  .plot-plan-night .plot-bulb { fill: #3a3d45; stroke: #8f897c; animation: plot-flicker 900ms linear calc(500ms + var(--lamp) * 450ms) forwards; }
  @keyframes plot-flicker { 0% { fill: #3a3d45; } 12% { fill: #f6c36a; } 22% { fill: #3a3d45; } 38% { fill: #f6c36a; } 46% { fill: #8a6a33; } 60%, 100% { fill: #ffd27a; } }
  .plot-outro-copy { display: grid; gap: 22px; justify-items: start; }
  .plot-outro .plot-eyebrow { color: #9a9483; opacity: 0; animation: plot-rise 600ms ease 900ms forwards; }
  .plot-outro-title { margin: 0; font: 600 76px/1.05 "Iowan Old Style", Palatino, Georgia, serif; letter-spacing: -0.02em; opacity: 0; animation: plot-rise 700ms cubic-bezier(0.2, 0.8, 0.2, 1) 1300ms forwards; }
  .plot-outro-lead { margin: 6px 0 0; font: 400 26px ui-sans-serif, system-ui, sans-serif; color: #b4ad9f; opacity: 0; animation: plot-rise 600ms ease 1800ms forwards; }
  .plot-stamp { padding: 14px 24px; border: 2px solid var(--amber); color: #ffd27a; font: 700 26px ui-monospace, SFMono-Regular, Menlo, monospace; transform: rotate(-1.5deg); opacity: 0; animation: plot-stamp 420ms cubic-bezier(0.3, 1.6, 0.5, 1) 2150ms forwards; }
  @keyframes plot-stamp { from { opacity: 0; transform: rotate(-1.5deg) scale(1.35); } to { opacity: 1; transform: rotate(-1.5deg) scale(1); } }
`;
