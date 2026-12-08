export type FurnitureKind = 'rect' | 'round' | 'lamp';
export type Facing = 'north' | 'south' | 'east' | 'west';
export type LightingScene = 'day' | 'dusk' | 'night';

export interface FurnitureItem {
  id: string;
  tag: number;
  label: string;
  kind: FurnitureKind;
  // Room coordinates in centimetres, measured from the north-west inner wall corner.
  xCm: number;
  yCm: number;
  widthCm: number;
  depthCm: number;
  facing?: Facing;
  clearanceCm?: number;
  aimRadians?: number;
  lumens?: number;
}

export interface RoomLayout {
  seed: number;
  name: string;
  widthCm: number;
  depthCm: number;
  items: FurnitureItem[];
}

export interface PlanPoint {
  x: number;
  y: number;
}

export interface RoomPlannerState {
  selectedId: string | null;
  litLampIds: string[];
  scene: LightingScene;
  savedCount: number;
  litCoveragePercent: number;
  // Where the last plan click landed, in iframe CSS pixels.
  lastClick: PlanPoint | null;
}

export interface RoomPlannerHandle {
  getState: () => RoomPlannerState;
  // Item centres in iframe CSS pixels, ready for `stage.clickInAppAt`.
  getTargets: () => Record<string, PlanPoint>;
}

declare global {
  interface Window {
    __roomPlanner?: RoomPlannerHandle;
  }
}

export const ROOM_SEED = 0x4b5eed;
export const LAMP_REACH_CM = 290;
// Matches the shader's cone edge, so the coverage figure agrees with what is drawn.
export const LAMP_HALF_ANGLE = 0.5;
const BULB_RADIUS_CM = 40;

// mulberry32: tiny and identical across engines, so two takes place furniture identically.
export function createSeededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = state;
    mixed = Math.imul(mixed ^ (mixed >>> 15), mixed | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

type ItemBlueprint = Omit<FurnitureItem, 'xCm' | 'yCm' | 'tag'> & {
  baseXCm: number;
  baseYCm: number;
  jitterCm: number;
};

// Ordered bottom to top: the rug draws first, lamps last.
const BLUEPRINTS: ItemBlueprint[] = [
  {
    id: 'rug',
    label: 'Wool rug',
    kind: 'rect',
    baseXCm: 70,
    baseYCm: 250,
    widthCm: 250,
    depthCm: 170,
    jitterCm: 15,
  },
  {
    id: 'bookshelf',
    label: 'Walnut bookshelf',
    kind: 'rect',
    baseXCm: 30,
    baseYCm: 0,
    widthCm: 180,
    depthCm: 35,
    jitterCm: 0,
    facing: 'south',
    clearanceCm: 60,
  },
  {
    id: 'desk',
    label: 'Oak desk',
    kind: 'rect',
    baseXCm: 360,
    baseYCm: 25,
    widthCm: 140,
    depthCm: 70,
    jitterCm: 20,
    facing: 'south',
    clearanceCm: 90,
  },
  {
    id: 'chair',
    label: 'Task chair',
    kind: 'round',
    baseXCm: 405,
    baseYCm: 115,
    widthCm: 55,
    depthCm: 55,
    jitterCm: 8,
  },
  {
    id: 'sofa',
    label: 'Linen sofa',
    kind: 'rect',
    baseXCm: 80,
    baseYCm: 430,
    widthCm: 220,
    depthCm: 90,
    jitterCm: 15,
    facing: 'north',
    clearanceCm: 75,
  },
  {
    id: 'table',
    label: 'Coffee table',
    kind: 'rect',
    baseXCm: 140,
    baseYCm: 300,
    widthCm: 110,
    depthCm: 60,
    jitterCm: 10,
  },
  {
    id: 'plant',
    label: 'Fiddle-leaf fig',
    kind: 'round',
    baseXCm: 500,
    baseYCm: 300,
    widthCm: 50,
    depthCm: 50,
    jitterCm: 20,
  },
  {
    id: 'reading-lamp',
    label: 'Reading lamp',
    kind: 'lamp',
    baseXCm: 330,
    baseYCm: 445,
    widthCm: 36,
    depthCm: 36,
    jitterCm: 10,
    aimRadians: Math.PI * 1.08,
    lumens: 800,
  },
  {
    id: 'arc-lamp',
    label: 'Arc lamp',
    kind: 'lamp',
    baseXCm: 530,
    baseYCm: 45,
    widthCm: 36,
    depthCm: 36,
    jitterCm: 10,
    aimRadians: Math.PI * 0.9,
    lumens: 1100,
  },
];

export function generateRoomLayout(seed = ROOM_SEED): RoomLayout {
  const random = createSeededRandom(seed);
  const snapToFiveCm = (value: number) => Math.round(value / 5) * 5;
  const items = BLUEPRINTS.map(({ baseXCm, baseYCm, jitterCm, ...item }, index) => ({
    ...item,
    tag: index + 1,
    xCm: snapToFiveCm(baseXCm + (random() * 2 - 1) * jitterCm),
    yCm: Math.max(0, snapToFiveCm(baseYCm + (random() * 2 - 1) * jitterCm)),
  }));
  return { seed, name: 'Living room', widthCm: 600, depthCm: 540, items };
}

// Lamps sit on top and the rug underneath, so hit-testing walks the list back to front.
export function hitTestItem(layout: RoomLayout, xCm: number, yCm: number): FurnitureItem | null {
  for (let index = layout.items.length - 1; index >= 0; index--) {
    const item = layout.items[index];
    if (!item) continue;
    const inside =
      xCm >= item.xCm &&
      xCm <= item.xCm + item.widthCm &&
      yCm >= item.yCm &&
      yCm <= item.yCm + item.depthCm;
    if (inside) return item;
  }
  return null;
}

export function itemCenterCm(item: FurnitureItem): PlanPoint {
  return { x: item.xCm + item.widthCm / 2, y: item.yCm + item.depthCm / 2 };
}

// Share of floor inside any lit lamp's cone or bulb glow, sampled on a 10 cm grid.
export function computeLitCoveragePercent(
  layout: RoomLayout,
  litLampIds: ReadonlySet<string>,
): number {
  const litLamps = layout.items.filter((item) => item.kind === 'lamp' && litLampIds.has(item.id));
  if (litLamps.length === 0) return 0;

  const stepCm = 10;
  let litSamples = 0;
  let totalSamples = 0;
  for (let yCm = stepCm / 2; yCm < layout.depthCm; yCm += stepCm) {
    for (let xCm = stepCm / 2; xCm < layout.widthCm; xCm += stepCm) {
      totalSamples += 1;
      const isLit = litLamps.some((lamp) => {
        const center = itemCenterCm(lamp);
        const offsetX = xCm - center.x;
        const offsetY = yCm - center.y;
        const distance = Math.hypot(offsetX, offsetY);
        if (distance <= BULB_RADIUS_CM) return true;
        if (distance > LAMP_REACH_CM) return false;
        const angleDelta = Math.abs(
          ((Math.atan2(offsetY, offsetX) - (lamp.aimRadians ?? 0) + Math.PI * 3) % (Math.PI * 2)) -
            Math.PI,
        );
        return angleDelta <= LAMP_HALF_ANGLE;
      });
      if (isLit) litSamples += 1;
    }
  }
  return Math.round((litSamples / totalSamples) * 100);
}

export function computeFurnishedPercent(layout: RoomLayout): number {
  const footprint = layout.items
    .filter((item) => item.id !== 'rug' && item.kind !== 'lamp')
    .reduce((total, item) => total + item.widthCm * item.depthCm, 0);
  return Math.round((footprint / (layout.widthCm * layout.depthCm)) * 100);
}
