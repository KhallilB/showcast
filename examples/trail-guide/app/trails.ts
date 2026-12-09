// Trek's seeded trail data and poster artwork. Pure, so the app and the Node-side cards match.

export type Difficulty = 'Easy' | 'Moderate' | 'Hard';
export type Tone = 'ember' | 'pine' | 'rust' | 'lake' | 'dusk';

export interface Waypoint {
  mile: number;
  name: string;
  elevationFt: number;
  note: string;
  kind: 'start' | 'water' | 'climb' | 'summit';
}

export interface Trail {
  id: string;
  name: string;
  tone: Tone;
  miles: number;
  gainFt: number;
  difficulty: Difficulty;
  shape: 'Loop' | 'Out & back' | 'Point to point';
  hours: string;
  seed: number;
}

export interface ProfilePoint {
  mile: number;
  elevationFt: number;
}

export const REGION = 'Hollow Ridge';
export const FEATURED_TRAIL_ID = 'kestrel-lookout';

// Each tile is a small poster: a sky colour and a darker ground in the same hue.
export const TONES: Record<Tone, { sky: string; ground: string }> = {
  ember: { sky: '#d9572b', ground: '#7a2a12' },
  pine: { sky: '#3f7a6b', ground: '#1f4e4a' },
  rust: { sky: '#8a3b2a', ground: '#3d1810' },
  lake: { sky: '#2f6d8f', ground: '#163a4d' },
  dusk: { sky: '#5d5a7a', ground: '#2b2940' },
};

const trail = (
  id: string,
  name: string,
  tone: Tone,
  miles: number,
  gainFt: number,
  difficulty: Difficulty,
  shape: Trail['shape'],
  hours: string,
  seed: number,
): Trail => ({ id, name, tone, miles, gainFt, difficulty, shape, hours, seed });

export const TRAILS: Trail[] = [
  trail('fern-hollow', 'Fern Hollow Creek', 'pine', 3.1, 420, 'Easy', 'Loop', '1h 30m', 11),
  trail('lantern-lake', 'Lantern Lake', 'lake', 5.6, 1050, 'Moderate', 'Out & back', '3h 05m', 12),
  trail('cinder-cone', 'Cinder Cone Loop', 'rust', 7.4, 2180, 'Hard', 'Loop', '4h 50m', 13),
  trail('mossy-falls', 'Mossy Falls Spur', 'pine', 2.2, 310, 'Easy', 'Out & back', '1h 05m', 14),
  trail(
    'old-quarry',
    'Old Quarry Traverse',
    'dusk',
    6.3,
    860,
    'Moderate',
    'Point to point',
    '3h 15m',
    15,
  ),
  trail(
    'grayback-saddle',
    'Grayback Saddle',
    'dusk',
    9.8,
    2940,
    'Hard',
    'Out & back',
    '6h 10m',
    17,
  ),
  trail('blackwater-bend', 'Blackwater Bend', 'lake', 4.0, 540, 'Easy', 'Loop', '1h 55m', 19),
  trail('whitebark-ridge', 'Whitebark Ridge', 'rust', 11.2, 3310, 'Hard', 'Loop', '7h 00m', 18),
  trail(
    FEATURED_TRAIL_ID,
    'Kestrel Lookout',
    'ember',
    5.9,
    1640,
    'Moderate',
    'Out & back',
    '3h 40m',
    16,
  ),
  trail('larkspur-meadows', 'Larkspur Meadows', 'lake', 3.6, 690, 'Easy', 'Loop', '1h 50m', 20),
];

export const KESTREL_WAYPOINTS: Waypoint[] = [
  {
    mile: 0,
    name: 'Trailhead',
    elevationFt: 5572,
    note: 'Parking for 22 cars. Vault toilet.',
    kind: 'start',
  },
  {
    mile: 1.1,
    name: 'Aspen Creek',
    elevationFt: 5810,
    note: 'Last reliable water. Filter it.',
    kind: 'water',
  },
  {
    mile: 2.4,
    name: 'Switchbacks',
    elevationFt: 6620,
    note: 'Steepest stretch: 18% grade for 0.3 mi.',
    kind: 'climb',
  },
  {
    mile: 2.95,
    name: 'Kestrel Lookout',
    elevationFt: 7212,
    note: 'Fire tower, staffed on weekends.',
    kind: 'summit',
  },
];

export const KESTREL_CONDITIONS = 'Snow above 6,900 ft · reported 2 days ago';
export const OFFLINE_MAP_MB = 14.2;

export function seededRandom(seed: number): () => number {
  let state = seed >>> 0 || 1;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

export function trailById(id: string): Trail | undefined {
  return TRAILS.find((candidate) => candidate.id === id);
}

// A flat poster mountain range; taller peaks for trails with more climb.
export function peakPath(source: Trail, width: number, height: number): string {
  const random = seededRandom(source.seed);
  const relief = 0.25 + Math.min(1, source.gainFt / 3400) * 0.55;
  const points = [`M0 ${height}`, `L0 ${(height * (0.75 - random() * 0.1)).toFixed(1)}`];
  const ridges = 4;
  for (let index = 1; index < ridges; index++) {
    const x = (index / ridges) * width + (random() - 0.5) * width * 0.12;
    const lift = index % 2 === 1 ? relief : relief * 0.45;
    points.push(`L${x.toFixed(1)} ${(height * (1 - lift - random() * 0.12)).toFixed(1)}`);
  }
  points.push(
    `L${width} ${(height * (0.6 - random() * 0.1)).toFixed(1)}`,
    `L${width} ${height}`,
    'Z',
  );
  return points.join(' ');
}

// Smooth climb between waypoint anchors, with seeded undulation; anchors stay exact.
export function elevationProfile(
  waypoints: Waypoint[],
  seed: number,
  samples = 96,
): ProfilePoint[] {
  const random = seededRandom(seed);
  const phaseA = random() * 6.28;
  const phaseB = random() * 6.28;
  const lastMile = waypoints.at(-1)?.mile ?? 1;
  const points: ProfilePoint[] = [];
  for (let index = 0; index <= samples; index++) {
    const mile = (index / samples) * lastMile;
    const nextIndex = Math.max(
      1,
      waypoints.findIndex((waypoint) => waypoint.mile >= mile),
    );
    const from = waypoints[nextIndex - 1] as Waypoint;
    const to = (waypoints[nextIndex] ?? from) as Waypoint;
    const span = Math.max(0.0001, to.mile - from.mile);
    const local = Math.min(1, Math.max(0, (mile - from.mile) / span));
    const eased = local * local * (3 - 2 * local);
    const wobble =
      Math.sin(local * Math.PI) *
      (Math.sin(mile * 7 + phaseA) * 38 + Math.sin(mile * 17 + phaseB) * 14);
    points.push({
      mile,
      elevationFt: Math.round(
        from.elevationFt + (to.elevationFt - from.elevationFt) * eased + wobble,
      ),
    });
  }
  return points;
}

// The Kestrel poster: stepped sky, two ranges, the fire tower and a dashed route to it.
// The route enters from the right and stays above y 226, clear of the title band.
export const KESTREL_POSTER = {
  width: 390,
  height: 330,
  bands: [
    { y: 70, height: 44, color: '#e2703f' },
    { y: 114, height: 40, color: '#ec8f57' },
    { y: 154, height: 40, color: '#f4ae74' },
  ],
  sun: { x: 96, y: 150, r: 46 },
  farRange: 'M0 240 L90 176 L150 204 L250 96 L320 170 L390 140 L390 330 L0 330 Z',
  snowCap: 'M250 96 L270 118 L258 120 L250 110 L242 120 L230 118 Z',
  nearRange: 'M0 280 L80 248 L170 270 L260 236 L390 262 L390 330 L0 330 Z',
  route:
    'M390 226 C350 226 306 220 276 208 S238 196 228 188 L240 178 L224 170 L240 160 L232 148 L248 106',
  tower: { x: 250, y: 96 },
};
