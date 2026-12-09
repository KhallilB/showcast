import { REGION, TRAILS } from './app/trails.ts';

// Trek's look: a park poster assembles band by band, lifts away, and the outro climbs to the tower.

const DISPLAY_FONT =
  '"Oswald", "DIN Condensed", "Avenir Next Condensed", "Arial Narrow", sans-serif';
const BODY_FONT = '"Work Sans", -apple-system, "Segoe UI", "Helvetica Neue", Arial, sans-serif';
const SKY_BANDS = ['#f7b877', '#f9cb95', '#fbdcb4'];
const FAR_RANGE =
  'M0 1240 L220 1010 L340 1100 L560 760 L760 1060 L900 940 L1080 1060 L1080 1920 L0 1920 Z';
const SNOW_CAP = 'M560 760 L612 820 L584 826 L560 800 L536 826 L508 820 Z';
const NEAR_RANGE =
  'M0 1380 L180 1290 L420 1360 L660 1250 L900 1330 L1080 1290 L1080 1920 L0 1920 Z';
const ASCENT =
  'M120 1480 C240 1450 340 1400 420 1360 S520 1280 560 1210 L600 1180 L570 1150 L620 1120 L590 1090 L640 1060 L620 1010 L566 770';

function posterBackdrop(): string {
  const bands = SKY_BANDS.map(
    (color, index) =>
      `<rect class="trek-band" style="--band:${index}" x="0" y="${300 + index * 130}" width="1080" height="130" fill="${color}"/>`,
  ).join('');
  return `<svg class="trek-poster" viewBox="0 0 1080 1920" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    ${bands}
    <circle class="trek-sun" cx="800" cy="640" r="130" fill="#fff1d6"/>
    <g class="trek-far"><path d="${FAR_RANGE}" fill="#3f7a6b"/><path d="${SNOW_CAP}" fill="#fbf7f0"/></g>
    <g class="trek-tower"><rect x="554" y="690" width="12" height="70" fill="#1d2b2a"/><path d="M536 690 L584 690 L560 664 Z" fill="#1d2b2a"/></g>
    <path class="trek-near" d="${NEAR_RANGE}" fill="#1f4e4a"/>
  </svg>`;
}

export function trekIntroMarkup(): string {
  return `<div class="trek-card trek-intro">
  ${posterBackdrop()}
  <div class="trek-copy">
    <span class="trek-eyebrow">Wilderness trail guide</span>
    <h1 class="trek-wordmark">Trek</h1>
  </div>
  <div class="trek-footer">
    <p class="trek-tagline">Pick a trail. Carry it with you.</p>
    <p class="trek-ticket"><span>${REGION}</span><span>${TRAILS.length} trails · 20 mi</span></p>
  </div>
</div>`;
}

export function trekOutroMarkup(trailName: string, savedMegabytes: number): string {
  return `<div class="trek-card trek-outro">
  ${posterBackdrop()}
  <svg class="trek-ascent" viewBox="0 0 1080 1920" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <mask id="trek-ascent-reveal" maskUnits="userSpaceOnUse"><path class="trek-ascent-mask" pathLength="100" d="${ASCENT}"/></mask>
    <path class="trek-ascent-line" mask="url(#trek-ascent-reveal)" d="${ASCENT}"/>
  </svg>
  <div class="trek-copy">
    <span class="trek-eyebrow">Saved for the trail</span>
    <p class="trek-outro-title">${trailName}</p>
  </div>
  <div class="trek-footer">
    <p class="trek-outro-lead">${savedMegabytes} MB offline · ready without signal</p>
    <p class="trek-command"><span>Run it</span>npm run demo:trail-guide</p>
  </div>
</div>`;
}

// Restyles the shell's card exit, touch dot, ripple and captions; trusted author CSS only.
export const TREK_CARD_STYLES = `
  #studio-card[data-card] { padding: 0; background: #f6a65c; }
  body:not(.stage-ready) .trek-card,
  body:not(.stage-ready) .trek-card * { animation-play-state: paused; }
  .trek-card { --paper: #fbf7f0; --ink: #1d2b2a; position: absolute; inset: 0; overflow: hidden; color: var(--ink); text-align: left; font-family: ${BODY_FONT}; background: #f6a65c; }
  .trek-poster, .trek-ascent { position: absolute; inset: 0; width: 100%; height: 100%; }
  .trek-band { transform: translateX(-100%); animation: trek-slide 520ms cubic-bezier(0.2, 0.8, 0.2, 1) calc(150ms + var(--band) * 110ms) forwards; }
  @keyframes trek-slide { to { transform: none; } }
  .trek-sun { transform: translateY(260px); opacity: 0; animation: trek-sunrise 900ms cubic-bezier(0.2, 0.8, 0.2, 1) 420ms forwards; }
  @keyframes trek-sunrise { to { transform: none; opacity: 1; } }
  .trek-far, .trek-near, .trek-tower { transform: translateY(640px); animation: trek-rise 760ms cubic-bezier(0.2, 0.8, 0.2, 1) forwards; }
  .trek-far { animation-delay: 560ms; } .trek-tower { animation-delay: 700ms; } .trek-near { animation-delay: 680ms; }
  .trek-outro .trek-band, .trek-outro .trek-sun, .trek-outro .trek-far, .trek-outro .trek-near, .trek-outro .trek-tower { animation: none; transform: none; opacity: 1; }
  @keyframes trek-rise { to { transform: none; } }

  .trek-copy { position: absolute; left: 84px; right: 84px; top: 96px; display: grid; gap: 40px; }
  .trek-eyebrow { font: 700 30px/1 ${BODY_FONT}; letter-spacing: 0.2em; text-transform: uppercase; color: #5a2a12; opacity: 0; animation: trek-fade 420ms ease-out 900ms forwards; }
  .trek-wordmark { margin: 0; font: 700 300px/0.86 ${DISPLAY_FONT}; letter-spacing: 0.01em; text-transform: uppercase; color: #2a1408; clip-path: inset(100% 0 0 0); animation: trek-reveal 620ms cubic-bezier(0.2, 0.8, 0.2, 1) 1000ms forwards; }
  @keyframes trek-reveal { to { clip-path: inset(-10% 0 -10% 0); } }
  @keyframes trek-fade { to { opacity: 1; } }
  .trek-footer { position: absolute; left: 84px; right: 84px; bottom: 150px; display: grid; gap: 34px; opacity: 0; animation: trek-fade 480ms ease-out 1400ms forwards; }
  .trek-tagline { margin: 0; font: 600 54px/1.1 ${DISPLAY_FONT}; letter-spacing: 0.04em; text-transform: uppercase; color: var(--paper); }
  .trek-ticket { display: flex; justify-content: space-between; margin: 0; padding: 26px 32px; background: var(--paper); box-shadow: 0 0 0 4px var(--ink); font: 600 32px/1 ${DISPLAY_FONT}; letter-spacing: 0.12em; text-transform: uppercase; }

  /* Exit: the poster lifts off the top like a sheet pulled from a stack. */
  #studio-card.hidden[data-card="opening"] { opacity: 1; transform: translateY(-104%); transition: transform 620ms cubic-bezier(0.6, 0, 0.8, 0.3); }

  .trek-ascent-line { fill: none; stroke: var(--paper); stroke-width: 9; stroke-dasharray: 22 18; stroke-linecap: round; }
  .trek-ascent-mask { fill: none; stroke: #ffffff; stroke-width: 40; stroke-dasharray: 100; stroke-dashoffset: 100; animation: trek-climb 1500ms cubic-bezier(0.3, 0.1, 0.2, 1) 200ms forwards; }
  @keyframes trek-climb { to { stroke-dashoffset: 0; } }
  .trek-outro .trek-eyebrow { animation-delay: 300ms; }
  .trek-outro-title { margin: 0; font: 700 150px/0.9 ${DISPLAY_FONT}; text-transform: uppercase; color: #2a1408; opacity: 0; animation: trek-fade 480ms ease-out 450ms forwards; }
  .trek-outro .trek-footer { animation-delay: 1200ms; }
  .trek-outro-lead { margin: 0; font: 600 40px/1.2 ${DISPLAY_FONT}; letter-spacing: 0.06em; text-transform: uppercase; color: var(--paper); }
  .trek-command { display: grid; gap: 12px; margin: 0; padding: 26px 32px; background: var(--paper); box-shadow: 0 0 0 4px var(--ink); font: 600 36px/1 ui-monospace, "SF Mono", Menlo, monospace; }
  .trek-command span { font: 700 18px/1 ${BODY_FONT}; letter-spacing: 0.18em; text-transform: uppercase; color: #4b5a58; }

  /* Touch: an ink-ringed thumb dot that reads on paper and poster colour. */
  #studio-touch { background: rgb(29 43 42 / 0.18); border: 2.5px solid rgb(29 43 42 / 0.8); box-shadow: 0 0 0 2px rgb(251 247 240 / 0.75), 0 8px 18px rgb(0 0 0 / 0.25); }
  .studio-click-ripple { border-color: #1d2b2a; background: rgb(217 87 43 / 0.2); }

  /* Captions: a square ink ticket with a poster-orange label. */
  #studio-caption { bottom: 18px; width: max-content; max-width: 1000px; gap: 8px; padding: 14px 30px 16px; border-radius: 0; background: #1d2b2a; color: #fbf7f0; box-shadow: 0 0 0 3px #fbf7f0, 0 16px 34px rgb(0 0 0 / 0.45); font: 600 27px/1.25 ${BODY_FONT}; }
  #studio-caption .caption-label { font: 600 17px/1 ${DISPLAY_FONT}; letter-spacing: 0.16em; color: #f6a65c; }
  #studio-caption strong { color: #f6a65c; }
`;
