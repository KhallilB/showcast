import type { PulseState, RouteSummary, TelemetrySnapshot, Trace } from './telemetry.ts';
import { ALERT_THRESHOLD_MS, createSeededRandom } from './telemetry.ts';
import { startVitals } from './vitals.ts';

const SLOW_RATIO = 2;

function requireElement<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Pulse markup is missing #${id}.`);
  return element as T;
}

const filterInput = requireElement<HTMLInputElement>('route-filter');
const routeList = requireElement<HTMLUListElement>('route-list');
const routesEmpty = requireElement('routes-empty');
const routesCount = requireElement('routes-count');
const waterfall = requireElement('waterfall');
const waterfallRows = requireElement('wf-rows');
const waterfallAxis = requireElement('wf-axis');
const readout = requireElement('readout');
const armButton = requireElement<HTMLButtonElement>('arm-alert');
const toast = requireElement('toast');

let telemetry: TelemetrySnapshot | null = null;
let currentTrace: Trace | null = null;
let traceRequest = 0;
let toastTimer = 0;
const state: PulseState = {
  filter: '',
  visibleRouteIds: [],
  selectedRouteId: null,
  selectedSpanId: null,
  waterfall: 'loading',
  traceId: null,
  armedAlerts: [],
  lastClick: null,
};

const escapeHtml = (text: string) =>
  text.replace(/[&<>"]/g, (character) => `&#${character.charCodeAt(0)};`);
const formatMs = (milliseconds: number) => `${Math.round(milliseconds).toLocaleString('en-US')}`;
const isSlowRoute = (route: RouteSummary) => route.p95Ms >= ALERT_THRESHOLD_MS;

function sparkline(history: number[]): string {
  const max = Math.max(...history);
  const min = Math.min(...history);
  const range = Math.max(1, max - min);
  const points = history
    .map((value, index) => {
      const x = (index / (history.length - 1)) * 40;
      const y = 15 - ((value - min) / range) * 14;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
  return `<svg class="route-spark" viewBox="0 0 40 16" aria-hidden="true"><polyline points="${points}"/></svg>`;
}

function highlight(text: string, query: string): string {
  if (!query) return escapeHtml(text);
  const index = text.toLowerCase().indexOf(query);
  if (index < 0) return escapeHtml(text);
  return (
    escapeHtml(text.slice(0, index)) +
    `<mark>${escapeHtml(text.slice(index, index + query.length))}</mark>` +
    escapeHtml(text.slice(index + query.length))
  );
}

function renderRoutes() {
  if (!telemetry) return;
  const query = state.filter.trim().toLowerCase();
  const visible = telemetry.routes.filter((route) =>
    `${route.method} ${route.path} ${route.service}`.toLowerCase().includes(query),
  );
  state.visibleRouteIds = visible.map((route) => route.id);
  routeList.innerHTML = visible
    .map(
      (route) => `<li class="route" role="option" id="route-${route.id}" data-route-id="${route.id}"
        data-slow="${isSlowRoute(route)}" aria-selected="${route.id === state.selectedRouteId}">
        <span class="route-name"><span class="route-method" data-method="${route.method}">${route.method}</span><span class="route-path">${highlight(route.path, query)}</span></span>
        ${sparkline(route.history)}
        <span class="route-p95">${formatMs(route.p95Ms)}<small>ms</small></span>
        ${state.armedAlerts.includes(route.id) ? '<span class="route-alert">Alert</span>' : ''}
      </li>`,
    )
    .join('');
  routesEmpty.hidden = visible.length > 0;
  routesCount.textContent = `${visible.length} of ${telemetry.routes.length} routes`;
}

function renderAxis(totalMs: number) {
  const ticks = [0, 0.2, 0.4, 0.6, 0.8, 1];
  waterfallAxis.innerHTML = ticks
    .map(
      (fraction) =>
        `<span style="left:${fraction * 100}%">${fraction === 1 ? '' : `${formatMs(totalMs * fraction)} ms`}</span>`,
    )
    .join('');
}

function renderTrace(trace: Trace) {
  const route = telemetry?.routes.find((candidate) => candidate.id === trace.routeId);
  const title = requireElement('trace-title');
  title.textContent = route ? `${route.method} ${route.path}` : trace.routeId;
  const total = requireElement('trace-total');
  total.textContent = `${formatMs(trace.totalMs)} ms`;
  total.dataset.tone = route && trace.totalMs >= ALERT_THRESHOLD_MS ? 'slow' : '';
  requireElement('trace-status').textContent = `${trace.statusCode} OK`;
  requireElement('trace-id').textContent = trace.traceId;
  renderAxis(trace.totalMs);

  waterfallRows.innerHTML = trace.spans
    .map((span, order) => {
      const startPercent = (span.startMs / trace.totalMs) * 100;
      const widthPercent = (span.durationMs / trace.totalMs) * 100;
      const labelOnLeft = startPercent + widthPercent > 78;
      const timeStyle = labelOnLeft
        ? `right:calc(${100 - startPercent}% + 8px)`
        : `left:calc(${startPercent + widthPercent}% + 8px)`;
      return `<div class="wf-row" role="option" id="span-${span.id}" data-span-id="${span.id}"
        data-depth="${span.depth}" data-status="${span.status}" aria-selected="${span.id === state.selectedSpanId}"
        style="--depth:${span.depth};--order:${order};--start:${startPercent}%;--end:${startPercent + widthPercent}%">
        <span class="wf-name"><span>${escapeHtml(span.name)}</span></span>
        <span class="wf-track">
          <span class="wf-bar" style="left:${startPercent}%;width:${widthPercent}%"></span>
          <span class="wf-time" style="${timeStyle}">${formatMs(span.durationMs)} ms</span>
        </span>
      </div>`;
    })
    .join('');
}

function renderReadout() {
  const span = currentTrace?.spans.find((candidate) => candidate.id === state.selectedSpanId);
  if (!currentTrace || !span) return;
  const sharePercent = Math.round((span.durationMs / currentTrace.totalMs) * 100);
  readout.dataset.status = span.status;
  requireElement('span-name').textContent = span.name;
  requireElement('span-service').textContent = `service · ${span.service}`;
  requireElement('span-duration').textContent = formatMs(span.durationMs);
  requireElement('share-fill').style.width = `${sharePercent}%`;
  requireElement('span-share').textContent = `${sharePercent}% of request`;
  requireElement('span-baseline').textContent = span.baselineP95Ms
    ? `${formatMs(span.baselineP95Ms)} ms`
    : '–';
  const delta = requireElement('span-delta');
  const ratio = span.baselineP95Ms ? span.durationMs / span.baselineP95Ms : 0;
  delta.textContent = span.baselineP95Ms ? `${ratio.toFixed(1)}×` : '–';
  delta.dataset.tone = ratio >= SLOW_RATIO ? 'slow' : '';
  const statusCell = requireElement('span-status');
  statusCell.textContent = { ok: 'OK', slow: 'Slow', error: 'Error', wait: 'Waiting' }[span.status];
  statusCell.dataset.tone = span.status === 'ok' || span.status === 'wait' ? '' : span.status;
  requireElement('span-start').textContent = `+${formatMs(span.startMs)} ms`;
  requireElement('span-detail').textContent = span.detail;
  const armed = state.selectedRouteId ? state.armedAlerts.includes(state.selectedRouteId) : false;
  armButton.setAttribute('aria-pressed', String(armed));
  armButton.textContent = armed
    ? `Alert armed · p95 > ${ALERT_THRESHOLD_MS} ms`
    : `Arm alert · p95 > ${ALERT_THRESHOLD_MS} ms`;
}

function selectSpan(spanId: string) {
  state.selectedSpanId = spanId;
  for (const row of waterfallRows.querySelectorAll<HTMLElement>('.wf-row')) {
    row.setAttribute('aria-selected', String(row.dataset.spanId === spanId));
  }
  renderReadout();
}

async function loadTrace(routeId: string) {
  const request = ++traceRequest;
  state.waterfall = 'loading';
  waterfall.dataset.state = 'loading';
  waterfall.setAttribute('aria-busy', 'true');
  requireElement('trace-title').textContent = 'Acquiring…';
  try {
    const response = await fetch(`/api/traces/${encodeURIComponent(routeId)}`);
    if (!response.ok) throw new Error(`Trace request failed: ${response.status}`);
    const trace = (await response.json()) as Trace;
    if (request !== traceRequest) return;
    currentTrace = trace;
    state.traceId = trace.traceId;
    state.selectedSpanId = trace.spans[0]?.id ?? null;
    renderTrace(trace);
    renderReadout();
    state.waterfall = 'ready';
    waterfall.dataset.state = 'ready';
    waterfall.setAttribute('aria-busy', 'false');
  } catch (error) {
    if (request !== traceRequest) return;
    state.waterfall = 'error';
    waterfall.dataset.state = 'error';
    waterfall.setAttribute('aria-busy', 'false');
    requireElement('trace-title').textContent = 'Trace unavailable';
    throw error;
  }
}

function selectRoute(routeId: string) {
  if (routeId === state.selectedRouteId) return;
  state.selectedRouteId = routeId;
  for (const row of routeList.querySelectorAll<HTMLElement>('.route')) {
    row.setAttribute('aria-selected', String(row.dataset.routeId === routeId));
  }
  void loadTrace(routeId);
}

function showToast(text: string) {
  requireElement('toast-text').textContent = text;
  toast.classList.add('visible');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast.classList.remove('visible'), 4200);
}

function armAlert() {
  const routeId = state.selectedRouteId;
  const route = telemetry?.routes.find((candidate) => candidate.id === routeId);
  if (!routeId || !route || state.armedAlerts.includes(routeId)) return;
  state.armedAlerts.push(routeId);
  renderRoutes();
  renderReadout();
  showToast(`Alert armed · ${route.method} ${route.path} · p95 > ${ALERT_THRESHOLD_MS} ms`);
}

document.addEventListener(
  'pointerdown',
  (event) => {
    state.lastClick = { x: event.clientX, y: event.clientY };
  },
  true,
);
document.addEventListener('keydown', (event) => {
  if (event.key === '/' && document.activeElement !== filterInput) {
    event.preventDefault();
    filterInput.focus();
  }
});
filterInput.addEventListener('input', () => {
  state.filter = filterInput.value;
  renderRoutes();
});
routeList.addEventListener('click', (event) => {
  const row = (event.target as HTMLElement).closest<HTMLElement>('.route');
  if (row?.dataset.routeId) selectRoute(row.dataset.routeId);
});
waterfallRows.addEventListener('click', (event) => {
  const row = (event.target as HTMLElement).closest<HTMLElement>('.wf-row');
  if (row?.dataset.spanId) selectSpan(row.dataset.spanId);
});
armButton.addEventListener('click', armAlert);

window.__pulse = { getState: () => structuredClone(state) };

async function boot() {
  if (document.body.dataset.recorded === 'true') requireElement('rec-badge').hidden = false;
  const response = await fetch('/api/telemetry');
  telemetry = (await response.json()) as TelemetrySnapshot;
  const { vitals } = telemetry;
  requireElement('vital-rpm').textContent = vitals.requestsPerMinute.toLocaleString('en-US');
  requireElement('vital-p95').textContent = formatMs(vitals.p95Ms);
  requireElement('vital-err').textContent = vitals.errorPercent.toFixed(2);
  startVitals(
    document.querySelectorAll<HTMLCanvasElement>('.channel-trace'),
    createSeededRandom(telemetry.seed),
  );

  const firstRoute = telemetry.routes[0];
  renderRoutes();
  if (firstRoute) {
    selectRoute(firstRoute.id);
    while (state.waterfall === 'loading') await new Promise((resolve) => setTimeout(resolve, 30));
  }
  document.body.dataset.ready = 'true';
}

void boot();
