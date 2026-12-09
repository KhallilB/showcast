import type { Trail } from './trails.ts';
import {
  elevationProfile,
  FEATURED_TRAIL_ID,
  KESTREL_CONDITIONS,
  KESTREL_POSTER,
  KESTREL_WAYPOINTS,
  OFFLINE_MAP_MB,
  peakPath,
  REGION,
  TONES,
  TRAILS,
  trailById,
} from './trails.ts';

type Section = 'overview' | 'profile' | 'waypoints';

export interface TrekState {
  path: string;
  scrollY: number;
  section: Section | null;
  saved: string[];
  saving: boolean;
  lastTouch: { x: number; y: number } | null;
}

declare global {
  interface Window {
    __trek?: { getState: () => TrekState };
  }
}

const view = document.getElementById('view') as HTMLElement;
const savedBadge = document.getElementById('saved-badge') as HTMLOutputElement;
const saved = new Set<string>();
let saving = false;
let activeSection: Section | null = null;
let lastTouch: { x: number; y: number } | null = null;

const formatNumber = (value: number) => value.toLocaleString('en-US');
const formatMile = (mile: number) =>
  mile.toFixed(Number.isInteger(Math.round(mile * 100) / 10) ? 1 : 2);

function trailTile(trail: Trail) {
  const tone = TONES[trail.tone];
  return `<span class="tile" style="background:${tone.sky}">
    <svg viewBox="0 0 84 84" aria-hidden="true"><path d="${peakPath(trail, 84, 84)}" fill="${tone.ground}" /></svg>
    <span class="tile-miles">${trail.miles}<small> mi</small></span>
  </span>`;
}

function renderList() {
  const rows = TRAILS.map(
    (trail) => `<li>
      <a class="trail-row" href="/trails/${trail.id}" data-trail="${trail.id}">
        ${trailTile(trail)}
        <span class="trail-copy">
          <span class="trail-name">${trail.name}</span>
          <span class="trail-meta"><b>+${formatNumber(trail.gainFt)} ft</b> · ${trail.difficulty} · ${trail.hours}</span>
          ${trail.id === FEATURED_TRAIL_ID ? '<span class="trail-note">Snow above 6,900 ft</span>' : ''}
        </span>
      </a>
    </li>`,
  ).join('');
  view.innerHTML = `<section class="list-page">
    <header class="poster-header">
      <svg viewBox="0 0 390 270" aria-hidden="true">
        <rect x="0" y="62" width="390" height="40" fill="#f7b877" />
        <rect x="0" y="102" width="390" height="36" fill="#f9cb95" />
        <rect x="0" y="138" width="390" height="40" fill="#fbdcb4" />
        <circle cx="292" cy="132" r="40" fill="#fff1d6" />
        <path d="M0 196 L80 120 L120 150 L196 84 L268 160 L330 118 L390 160 L390 270 L0 270 Z" fill="#3f7a6b" />
        <path d="M196 84 L214 102 L204 104 L196 96 L188 104 L178 102 Z" fill="#fbf7f0" />
        <path d="M0 226 L60 196 L150 222 L240 184 L330 214 L390 200 L390 270 L0 270 Z" fill="#1f4e4a" />
      </svg>
      <div class="poster-title">
        <span class="poster-eyebrow">Wilderness trail guide</span>
        <h1>Hollow<br />Ridge</h1>
      </div>
      <p class="poster-count">${TRAILS.length} trails · within 20 mi</p>
    </header>
    <div class="filters" role="group" aria-label="Difficulty">
      <button type="button" aria-pressed="true">All</button>
      <button type="button" aria-pressed="false">Easy</button>
      <button type="button" aria-pressed="false">Moderate</button>
      <button type="button" aria-pressed="false">Hard</button>
    </div>
    <ol class="trail-list" aria-label="Trails">${rows}</ol>
  </section>`;
}

function profileSvg(): string {
  const points = elevationProfile(KESTREL_WAYPOINTS, 16);
  const width = 334;
  const height = 120;
  const lowFt = 5300;
  const highFt = 7400;
  const lastMile = KESTREL_WAYPOINTS.at(-1)?.mile ?? 1;
  const toX = (mile: number) => (mile / lastMile) * width;
  const toY = (feet: number) => height - ((feet - lowFt) / (highFt - lowFt)) * height;
  const ridge = points
    .map(
      (point, index) =>
        `${index === 0 ? 'M' : 'L'}${toX(point.mile).toFixed(1)} ${toY(point.elevationFt).toFixed(1)}`,
    )
    .join(' ');
  const snowY = toY(6900);
  const markers = KESTREL_WAYPOINTS.map((waypoint) => {
    const x = toX(waypoint.mile);
    const y = toY(waypoint.elevationFt);
    if (waypoint.kind === 'summit') {
      return `<path class="summit-flag" d="M${x - 12} ${y + 2} L${x} ${y - 14} L${x + 2} ${y + 2} Z" />`;
    }
    return `<circle class="cairn cairn-${waypoint.kind}" cx="${Math.max(6, x)}" cy="${y}" r="5" />`;
  }).join('');
  return `<svg class="profile" viewBox="0 0 ${width} ${height}" role="img" aria-label="Elevation profile: 5,572 ft at the trailhead to 7,212 ft at the lookout">
    <rect class="snow-band" x="0" y="0" width="${width}" height="${snowY.toFixed(1)}" />
    <text class="snow-label" x="8" y="16">Snow above 6,900 ft</text>
    <path class="ridge-far" d="${ridge} L${width} ${height} L0 ${height} Z" />
    <path class="ridge-near" d="M0 ${height - 6} L${width * 0.3} ${height - 12} L${width * 0.6} ${height - 22} L${width} ${height - 30} L${width} ${height} L0 ${height} Z" />
    ${markers}
  </svg>`;
}

function renderDetail(trail: Trail) {
  const isFeatured = trail.id === FEATURED_TRAIL_ID;
  const isSaved = saved.has(trail.id);
  const poster = KESTREL_POSTER;
  const bands = poster.bands
    .map(
      (band) =>
        `<rect x="0" y="${band.y}" width="${poster.width}" height="${band.height}" fill="${band.color}" />`,
    )
    .join('');
  const waypointRows = KESTREL_WAYPOINTS.map(
    (waypoint) => `<li class="waypoint waypoint-${waypoint.kind}">
      <span class="waypoint-mile">${formatMile(waypoint.mile)}<small>mi</small></span>
      <span class="waypoint-copy">
        <b class="waypoint-name">${waypoint.name}</b>
        <span class="waypoint-note">${formatNumber(waypoint.elevationFt)} ft · ${waypoint.note}</span>
      </span>
    </li>`,
  ).join('');
  view.innerHTML = `<article class="detail-page" id="trail-article" aria-labelledby="trail-title">
    <header class="detail-poster">
      <svg viewBox="0 0 ${poster.width} ${poster.height}" aria-hidden="true">
        ${bands}
        <circle cx="${poster.sun.x}" cy="${poster.sun.y}" r="${poster.sun.r}" fill="#fbdcb4" />
        <path d="${poster.farRange}" fill="#3f7a6b" />
        <path d="${poster.snowCap}" fill="#fbf7f0" />
        <rect x="${poster.tower.x - 4}" y="${poster.tower.y - 24}" width="8" height="24" fill="#1d2b2a" />
        <path d="M${poster.tower.x - 10} ${poster.tower.y - 24} L${poster.tower.x + 10} ${poster.tower.y - 24} L${poster.tower.x} ${poster.tower.y - 34} Z" fill="#1d2b2a" />
        <path d="${poster.nearRange}" fill="#1f4e4a" />
        <mask id="route-reveal" maskUnits="userSpaceOnUse"><path class="route-reveal" pathLength="100" d="${poster.route}" /></mask>
        <path class="route-line" mask="url(#route-reveal)" d="${poster.route}" />
      </svg>
      <a class="back" href="/" aria-label="Back to trails">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
      </a>
      <div class="detail-title">
        <span class="poster-eyebrow">${REGION} · ${trail.shape}</span>
        <h1 id="trail-title">${trail.name}</h1>
      </div>
    </header>
    <dl class="stats">
      <div><dt>Miles</dt><dd>${trail.miles}</dd></div>
      <div><dt>Climb</dt><dd>${formatNumber(trail.gainFt)}</dd></div>
      <div><dt>Hours</dt><dd>${trail.hours.replace('h ', ':').replace('m', '')}</dd></div>
      <div><dt>Level</dt><dd class="stat-word">${trail.difficulty}</dd></div>
    </dl>
    <nav class="section-nav" aria-label="On this trail">
      <a href="#overview" data-section="overview">Overview</a>
      <a href="#profile" data-section="profile">The climb</a>
      <a href="#waypoints" data-section="waypoints">Waypoints</a>
    </nav>
    <section id="overview" class="detail-section">
      <h2>Overview</h2>
      <p>A steady climb from the Aspen Creek trailhead through aspen and lodgepole to a staffed fire tower, with a view across the whole ${REGION} range.</p>
      <p><b>Fill up at Aspen Creek</b>: there is no water above mile 1.1. Storms build fast in summer, so be off the summit by noon.</p>
    </section>
    <section id="profile" class="detail-section">
      <h2>The climb</h2>
      <figure class="profile-card">
        ${isFeatured ? profileSvg() : ''}
        <figcaption>Climbs <b>${formatNumber(trail.gainFt)} ft</b> to <b>7,212 ft</b>. Steepest near mile 2.4.</figcaption>
      </figure>
    </section>
    <section id="waypoints" class="detail-section">
      <h2>Waypoints</h2>
      <p class="condition" role="note"><span class="condition-tag">Conditions</span>${KESTREL_CONDITIONS}</p>
      <ol class="waypoints">${waypointRows}</ol>
    </section>
    <div class="save-bar">
      <button class="save-button" id="save-offline" type="button" aria-describedby="save-status" ${isSaved ? 'data-saved="true"' : ''}>
        <span class="save-fill" aria-hidden="true"></span>
        <span class="save-label">${isSaved ? 'Saved offline' : 'Save offline'}</span>
      </button>
      <output class="save-status" id="save-status">${isSaved ? `${OFFLINE_MAP_MB} MB · ready without signal` : `${OFFLINE_MAP_MB} MB map + profile`}</output>
    </div>
  </article>`;
}

function setTab() {
  const onList = location.pathname === '/';
  document
    .querySelector('[data-tab="trails"]')
    ?.setAttribute('aria-current', onList ? 'page' : 'false');
}

function updateActiveSection() {
  const sections = [...document.querySelectorAll<HTMLElement>('.detail-section')];
  if (sections.length === 0) {
    activeSection = null;
    return;
  }
  const navBottom =
    (document.querySelector('.section-nav')?.getBoundingClientRect().bottom ?? 0) + 24;
  const current = sections
    .filter((section) => section.getBoundingClientRect().top <= navBottom)
    .at(-1);
  activeSection = (current?.id as Section | undefined) ?? null;
  for (const link of document.querySelectorAll<HTMLAnchorElement>('.section-nav a')) {
    link.toggleAttribute('aria-current', link.dataset.section === activeSection);
  }
}

function render() {
  const match = /^\/trails\/([\w-]+)$/.exec(location.pathname);
  const trail = match ? trailById(match[1] ?? '') : undefined;
  if (trail) renderDetail(trail);
  else renderList();
  window.scrollTo(0, 0);
  document.body.dataset.page = trail ? 'detail' : 'list';
  setTab();
  updateActiveSection();
}

async function saveOffline(button: HTMLButtonElement) {
  const trailId = location.pathname.split('/').at(-1) ?? '';
  if (saving || saved.has(trailId)) return;
  saving = true;
  const status = document.getElementById('save-status') as HTMLOutputElement;
  button.setAttribute('aria-busy', 'true');
  button.dataset.saving = 'true';
  status.textContent = 'Downloading map tiles…';
  const response = await fetch(`/api/offline/${trailId}`);
  const { megabytes } = (await response.json()) as { megabytes: number };
  saved.add(trailId);
  saving = false;
  button.removeAttribute('aria-busy');
  button.dataset.saving = 'done';
  button.dataset.saved = 'true';
  (button.querySelector('.save-label') as HTMLElement).textContent = 'Saved offline';
  status.textContent = `${megabytes} MB · ready without signal`;
  savedBadge.hidden = false;
  savedBadge.textContent = String(saved.size);
}

document.addEventListener('click', (event) => {
  const target = event.target as Element;
  const sectionLink = target.closest<HTMLAnchorElement>('.section-nav a');
  if (sectionLink) {
    event.preventDefault();
    document
      .getElementById(sectionLink.dataset.section ?? '')
      ?.scrollIntoView({ behavior: 'smooth' });
    return;
  }
  const saveButton = target.closest<HTMLButtonElement>('#save-offline');
  if (saveButton) {
    void saveOffline(saveButton);
    return;
  }
  const link = target.closest<HTMLAnchorElement>('a[href^="/"]');
  if (link) {
    event.preventDefault();
    if (link.pathname !== location.pathname) history.pushState(null, '', link.pathname);
    render();
  }
});

addEventListener('popstate', render);
addEventListener('scroll', updateActiveSection, { passive: true });
addEventListener(
  'touchstart',
  (event) => {
    const touch = event.touches[0];
    if (touch) lastTouch = { x: touch.clientX, y: touch.clientY };
  },
  { passive: true },
);

window.__trek = {
  getState: () => ({
    path: location.pathname,
    scrollY: window.scrollY,
    section: activeSection,
    saved: [...saved],
    saving,
    lastTouch,
  }),
};

render();
