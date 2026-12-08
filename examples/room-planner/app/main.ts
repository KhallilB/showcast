import {
  createPlanGeometry,
  drawFloorPlan,
  itemCenterOnPlan,
  planToRoom,
  roomToPlan,
} from './floor-plan.ts';
import type { LightingScene, PlanPoint, RoomPlannerState } from './layout.ts';
import {
  computeFurnishedPercent,
  computeLitCoveragePercent,
  generateRoomLayout,
  hitTestItem,
  LAMP_REACH_CM,
} from './layout.ts';
import { startLightCones } from './light-cones.ts';

const PLAN_WIDTH = 720;
const PLAN_HEIGHT = 616;
const INITIALLY_LIT = ['reading-lamp'];
const SCENE_GAIN: Record<LightingScene, number> = { day: 0.22, dusk: 0.7, night: 1 };
const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function requireElement<T extends Element>(selector: string): T {
  const element = document.querySelector<T>(selector);
  if (!element) throw new Error(`Room planner markup is missing ${selector}.`);
  return element;
}

const elements = {
  plan: requireElement<HTMLElement>('#plan'),
  planCanvas: requireElement<HTMLCanvasElement>('#plan-canvas'),
  lightCanvas: requireElement<HTMLCanvasElement>('#light-canvas'),
  hotspots: requireElement<HTMLElement>('#hotspots'),
  selectedTag: requireElement<HTMLElement>('#selected-tag'),
  selectedName: requireElement<HTMLElement>('#selected-name'),
  selectedSize: requireElement<HTMLElement>('#selected-size'),
  selectedPosition: requireElement<HTMLElement>('#selected-position'),
  selectedClearance: requireElement<HTMLElement>('#selected-clearance'),
  selectedClearanceLabel: requireElement<HTMLElement>('#selected-clearance-label'),
  selectionHint: requireElement<HTMLElement>('#selection-hint'),
  selectionSpecs: requireElement<HTMLElement>('#selection-specs'),
  litCoverage: requireElement<HTMLElement>('#lit-coverage'),
  litMeter: requireElement<HTMLElement>('#lit-meter'),
  lampSwitches: requireElement<HTMLElement>('#lamp-switches'),
  saveState: requireElement<HTMLElement>('#save-state'),
  toast: requireElement<HTMLElement>('#toast'),
  toastText: requireElement<HTMLElement>('#toast-text'),
  dimensionsToggle: requireElement<HTMLButtonElement>('#toggle-dimensions'),
  clearancesToggle: requireElement<HTMLButtonElement>('#toggle-clearances'),
  snapToggle: requireElement<HTMLButtonElement>('#snap-toggle'),
};

const layout = generateRoomLayout();
const geometry = createPlanGeometry(layout, PLAN_WIDTH, PLAN_HEIGHT);
const lamps = layout.items.filter((item) => item.kind === 'lamp');
const seedLabel = layout.seed.toString(16).toUpperCase();

let selectedId: string | null = null;
let litLampIds = new Set(INITIALLY_LIT);
let scene: LightingScene = 'dusk';
let showDimensions = true;
let showClearances = false;
let savedCount = 0;
let lastClick: PlanPoint | null = null;
let litCoveragePercent = computeLitCoveragePercent(layout, litLampIds);
let displayedCoverage = litCoveragePercent;
let toastTimer = 0;

const pixelRatio = window.devicePixelRatio || 1;
for (const canvas of [elements.planCanvas, elements.lightCanvas]) {
  canvas.width = Math.round(PLAN_WIDTH * pixelRatio);
  canvas.height = Math.round(PLAN_HEIGHT * pixelRatio);
  canvas.style.width = `${PLAN_WIDTH}px`;
  canvas.style.height = `${PLAN_HEIGHT}px`;
}
const planContext = elements.planCanvas.getContext('2d');
if (!planContext) throw new Error('Canvas2D is unavailable.');
planContext.scale(pixelRatio, pixelRatio);

const lightCones = startLightCones(elements.lightCanvas, LAMP_REACH_CM * geometry.pixelsPerCm);
document.body.dataset.webgl = lightCones ? 'ready' : 'unavailable';
if (!lightCones) console.warn('WebGL is unavailable; light cones are disabled.');

// Invisible boxes over each item give the recorder a Locator to zoom to.
for (const item of layout.items) {
  const hotspot = document.createElement('div');
  const topLeft = roomToPlan(geometry, item.xCm, item.yCm);
  hotspot.id = `hotspot-${item.id}`;
  hotspot.className = 'hotspot';
  hotspot.style.left = `${topLeft.x}px`;
  hotspot.style.top = `${topLeft.y}px`;
  hotspot.style.width = `${item.widthCm * geometry.pixelsPerCm}px`;
  hotspot.style.height = `${item.depthCm * geometry.pixelsPerCm}px`;
  elements.hotspots.append(hotspot);
}

// Lamp switches are the keyboard path to the same state a plan click changes.
const lampSwitchButtons = new Map<string, HTMLButtonElement>();
for (const lamp of lamps) {
  const row = document.createElement('li');
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'lamp-switch';
  button.setAttribute('role', 'switch');
  button.innerHTML = `<span>${lamp.label} <small>${lamp.lumens} lm</small></span><span class="track" aria-hidden="true"></span>`;
  button.addEventListener('click', () => toggleLamp(lamp.id));
  row.append(button);
  elements.lampSwitches.append(row);
  lampSwitchButtons.set(lamp.id, button);
}

function toggleLamp(lampId: string) {
  litLampIds = new Set(litLampIds);
  if (litLampIds.has(lampId)) litLampIds.delete(lampId);
  else litLampIds.add(lampId);
  litCoveragePercent = computeLitCoveragePercent(layout, litLampIds);
  markDirty();
  render();
}

function markDirty() {
  elements.saveState.dataset.state = 'dirty';
  elements.saveState.textContent = 'Unsaved changes';
}

function animateCoverage() {
  if (prefersReducedMotion) {
    displayedCoverage = litCoveragePercent;
    elements.litCoverage.textContent = String(displayedCoverage);
    return;
  }
  const from = displayedCoverage;
  const to = litCoveragePercent;
  const startMs = performance.now();
  const step = (nowMs: number) => {
    const progress = Math.min(1, (nowMs - startMs) / 700);
    const eased = 1 - (1 - progress) ** 3;
    displayedCoverage = Math.round(from + (to - from) * eased);
    elements.litCoverage.textContent = String(displayedCoverage);
    if (progress < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

function renderSelection() {
  const selected = layout.items.find((item) => item.id === selectedId);
  elements.selectedTag.textContent = selected ? String(selected.tag) : '–';
  elements.selectedTag.toggleAttribute('data-empty', !selected);
  elements.selectionHint.hidden = Boolean(selected);
  elements.selectionSpecs.hidden = !selected;
  elements.selectedName.textContent = selected?.label ?? 'Nothing selected';
  elements.selectedSize.textContent = selected
    ? `${selected.widthCm} × ${selected.depthCm} cm`
    : '–';
  elements.selectedPosition.textContent = selected
    ? `W ${selected.xCm} · N ${selected.yCm} cm`
    : '–';
  elements.selectedClearanceLabel.textContent = selected?.kind === 'lamp' ? 'Output' : 'Clearance';
  elements.selectedClearance.textContent =
    selected?.clearanceCm && selected.facing
      ? `${selected.clearanceCm} cm ${selected.facing}`
      : selected?.kind === 'lamp'
        ? `${selected.lumens} lm · 2700 K`
        : '–';
}

function render() {
  drawFloorPlan(planContext as CanvasRenderingContext2D, geometry, layout, {
    selectedId,
    litLampIds,
    scene,
    showDimensions,
    showClearances,
  });
  lightCones?.setGain(SCENE_GAIN[scene]);
  lightCones?.setLamps(
    lamps.map((lamp) => ({
      ...itemCenterOnPlan(geometry, lamp),
      aimRadians: lamp.aimRadians ?? 0,
      lit: litLampIds.has(lamp.id),
    })),
  );

  renderSelection();
  for (const [lampId, button] of lampSwitchButtons) {
    button.setAttribute('aria-checked', String(litLampIds.has(lampId)));
  }
  elements.litMeter.style.width = `${litCoveragePercent}%`;
  if (displayedCoverage !== litCoveragePercent) animateCoverage();

  for (const button of document.querySelectorAll<HTMLButtonElement>('.segmented button')) {
    button.setAttribute('aria-pressed', String(button.dataset.scene === scene));
  }
  elements.dimensionsToggle.setAttribute('aria-pressed', String(showDimensions));
  elements.clearancesToggle.setAttribute('aria-pressed', String(showClearances));

  document.body.dataset.scene = scene;
  document.body.dataset.selected = selectedId ?? '';
  document.body.dataset.lit = [...litLampIds].sort().join(' ');
}

elements.plan.addEventListener('click', (event) => {
  lastClick = { x: event.clientX, y: event.clientY };
  const canvasBounds = elements.planCanvas.getBoundingClientRect();
  const roomPoint = planToRoom(
    geometry,
    event.clientX - canvasBounds.left,
    event.clientY - canvasBounds.top,
  );
  const item = hitTestItem(layout, roomPoint.x, roomPoint.y);
  selectedId = item?.id ?? null;
  if (item?.kind === 'lamp') {
    toggleLamp(item.id);
    return;
  }
  render();
});

for (const button of document.querySelectorAll<HTMLButtonElement>('.segmented button')) {
  button.addEventListener('click', () => {
    scene = (button.dataset.scene as LightingScene | undefined) ?? scene;
    render();
  });
}

elements.dimensionsToggle.addEventListener('click', () => {
  showDimensions = !showDimensions;
  render();
});

elements.clearancesToggle.addEventListener('click', () => {
  showClearances = !showClearances;
  render();
});

elements.snapToggle.addEventListener('click', () => {
  const isPressed = elements.snapToggle.getAttribute('aria-pressed') === 'true';
  elements.snapToggle.setAttribute('aria-pressed', String(!isPressed));
});

requireElement<HTMLButtonElement>('#save-layout').addEventListener('click', () => {
  savedCount += 1;
  elements.saveState.dataset.state = 'saved';
  elements.saveState.textContent = `Saved · v${savedCount}`;
  elements.toastText.textContent = `Layout saved as v${savedCount} · ${litCoveragePercent}% of the floor lit`;
  elements.toast.classList.add('visible');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => elements.toast.classList.remove('visible'), 4200);
});

requireElement<HTMLButtonElement>('#reset-layout').addEventListener('click', () => {
  selectedId = null;
  litLampIds = new Set(INITIALLY_LIT);
  litCoveragePercent = computeLitCoveragePercent(layout, litLampIds);
  markDirty();
  render();
});

requireElement<HTMLElement>('#seed-chip').textContent = `SEED ${seedLabel}`;
requireElement<HTMLElement>('#action-status').textContent =
  `${layout.items.length} items · grid 50 cm · seed ${seedLabel}`;
requireElement<HTMLElement>('#room-area').textContent =
  `${((layout.widthCm * layout.depthCm) / 10_000).toFixed(1)} m²`;
requireElement<HTMLElement>('#room-furnished').textContent = `${computeFurnishedPercent(layout)}%`;
requireElement<HTMLElement>('#room-items').textContent =
  `${layout.items.length} · ${lamps.length} lamps`;

window.__roomPlanner = {
  getState: (): RoomPlannerState => ({
    selectedId,
    litLampIds: [...litLampIds].sort(),
    scene,
    savedCount,
    litCoveragePercent,
    lastClick,
  }),
  getTargets: () => {
    const canvasBounds = elements.planCanvas.getBoundingClientRect();
    const targets: Record<string, PlanPoint> = {};
    for (const item of layout.items) {
      const center = itemCenterOnPlan(geometry, item);
      targets[item.id] = { x: canvasBounds.left + center.x, y: canvasBounds.top + center.y };
    }
    return targets;
  },
};

elements.litCoverage.textContent = String(displayedCoverage);
render();
document.body.dataset.ready = 'true';
