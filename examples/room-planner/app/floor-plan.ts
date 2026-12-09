import type { FurnitureItem, LightingScene, PlanPoint, RoomLayout } from './layout.ts';

export interface PlanGeometry {
  cssWidth: number;
  cssHeight: number;
  pixelsPerCm: number;
  originX: number;
  originY: number;
}

export interface PlanOverlays {
  selectedId: string | null;
  litLampIds: ReadonlySet<string>;
  scene: LightingScene;
  showDimensions: boolean;
  showClearances: boolean;
}

interface ScenePalette {
  paper: string;
  floor: string;
  gridMinor: string;
  gridMajor: string;
  wall: string;
  ink: string;
  inkMuted: string;
  fill: string;
  rug: string;
}

const SCENE_PALETTES: Record<LightingScene, ScenePalette> = {
  day: {
    paper: '#e9e3d7',
    floor: '#f6f2ea',
    gridMinor: '#ebe5d9',
    gridMajor: '#ddd5c6',
    wall: '#24252a',
    ink: '#2a2b30',
    inkMuted: '#8a8478',
    fill: '#fbf8f2',
    rug: '#ece4d4',
  },
  dusk: {
    paper: '#2b2e36',
    floor: '#3b3f4a',
    gridMinor: '#424653',
    gridMajor: '#4d5260',
    wall: '#121317',
    ink: '#ece5d8',
    inkMuted: '#9a9789',
    fill: '#474b57',
    rug: '#434654',
  },
  night: {
    paper: '#101217',
    floor: '#181a20',
    gridMinor: '#1d2027',
    gridMajor: '#252831',
    wall: '#050608',
    ink: '#c9c2b4',
    inkMuted: '#6f6c64',
    fill: '#21242c',
    rug: '#1f2129',
  },
};

const WALL_CM = 15;
const REDLINE = '#e0452b';
const LAMP_AMBER = '#f2b24c';
const MONO = 'ui-monospace, SFMono-Regular, Menlo, monospace';
const WINDOW_SPAN_CM = { from: 150, to: 290 };
const DOOR_SPAN_CM = { from: 395, to: 480 };

export function createPlanGeometry(
  layout: RoomLayout,
  cssWidth: number,
  cssHeight: number,
): PlanGeometry {
  const marginX = 48;
  const marginTop = 34;
  const marginBottom = 58;
  const pixelsPerCm = Math.min(
    (cssWidth - marginX * 2) / (layout.widthCm + WALL_CM * 2),
    (cssHeight - marginTop - marginBottom) / (layout.depthCm + WALL_CM * 2),
  );
  return {
    cssWidth,
    cssHeight,
    pixelsPerCm,
    originX: (cssWidth - layout.widthCm * pixelsPerCm) / 2,
    originY: marginTop + WALL_CM * pixelsPerCm,
  };
}

export function roomToPlan(geometry: PlanGeometry, xCm: number, yCm: number): PlanPoint {
  return {
    x: geometry.originX + xCm * geometry.pixelsPerCm,
    y: geometry.originY + yCm * geometry.pixelsPerCm,
  };
}

export function planToRoom(geometry: PlanGeometry, x: number, y: number): PlanPoint {
  return {
    x: (x - geometry.originX) / geometry.pixelsPerCm,
    y: (y - geometry.originY) / geometry.pixelsPerCm,
  };
}

export function itemCenterOnPlan(geometry: PlanGeometry, item: FurnitureItem): PlanPoint {
  return roomToPlan(geometry, item.xCm + item.widthCm / 2, item.yCm + item.depthCm / 2);
}

export function drawFloorPlan(
  context: CanvasRenderingContext2D,
  geometry: PlanGeometry,
  layout: RoomLayout,
  overlays: PlanOverlays,
): void {
  const palette = SCENE_PALETTES[overlays.scene];
  context.fillStyle = palette.paper;
  context.fillRect(0, 0, geometry.cssWidth, geometry.cssHeight);

  drawShell(context, geometry, layout, palette);
  drawGrid(context, geometry, layout, palette);
  if (overlays.showClearances) drawClearances(context, geometry, layout, palette);

  for (const item of layout.items) {
    drawItem(context, geometry, item, palette, overlays.litLampIds.has(item.id));
  }
  for (const item of layout.items) drawTag(context, geometry, item, palette);

  const selected = layout.items.find((item) => item.id === overlays.selectedId);
  if (selected) {
    drawRedline(context, geometry, selected);
    if (overlays.showDimensions) drawDimensions(context, geometry, selected);
  }

  drawScaleBar(context, geometry, layout, palette);
  drawNorthArrow(context, geometry, palette);
}

function drawShell(
  context: CanvasRenderingContext2D,
  geometry: PlanGeometry,
  layout: RoomLayout,
  palette: ScenePalette,
) {
  const outer = roomToPlan(geometry, -WALL_CM, -WALL_CM);
  const inner = roomToPlan(geometry, 0, 0);
  const wall = WALL_CM * geometry.pixelsPerCm;
  const innerWidth = layout.widthCm * geometry.pixelsPerCm;
  const innerDepth = layout.depthCm * geometry.pixelsPerCm;

  context.fillStyle = palette.wall;
  context.fillRect(outer.x, outer.y, innerWidth + wall * 2, innerDepth + wall * 2);
  context.fillStyle = palette.floor;
  context.fillRect(inner.x, inner.y, innerWidth, innerDepth);

  const eastWallX = inner.x + innerWidth;
  const windowTop = roomToPlan(geometry, 0, WINDOW_SPAN_CM.from).y;
  const windowBottom = roomToPlan(geometry, 0, WINDOW_SPAN_CM.to).y;
  context.fillStyle = palette.paper;
  context.fillRect(eastWallX, windowTop, wall, windowBottom - windowTop);
  context.strokeStyle = palette.ink;
  context.lineWidth = 1;
  for (const offset of [0, wall / 2, wall]) {
    strokeLine(
      context,
      { x: eastWallX + offset, y: windowTop },
      { x: eastWallX + offset, y: windowBottom },
    );
  }

  const doorTop = roomToPlan(geometry, 0, DOOR_SPAN_CM.from).y;
  const doorBottom = roomToPlan(geometry, 0, DOOR_SPAN_CM.to).y;
  const doorWidth = doorBottom - doorTop;
  context.fillStyle = palette.floor;
  context.fillRect(eastWallX - 1, doorTop, wall + 2, doorWidth);
  context.strokeStyle = palette.ink;
  context.lineWidth = 1.5;
  strokeLine(context, { x: eastWallX, y: doorTop }, { x: eastWallX - doorWidth, y: doorTop });
  context.lineWidth = 0.75;
  context.setLineDash([3, 3]);
  context.beginPath();
  context.arc(eastWallX, doorTop, doorWidth, Math.PI / 2, Math.PI);
  context.stroke();
  context.setLineDash([]);
}

function drawGrid(
  context: CanvasRenderingContext2D,
  geometry: PlanGeometry,
  layout: RoomLayout,
  palette: ScenePalette,
) {
  context.lineWidth = 1;
  for (let cm = 50; cm < layout.widthCm; cm += 50) {
    context.strokeStyle = cm % 100 === 0 ? palette.gridMajor : palette.gridMinor;
    strokeLine(context, roomToPlan(geometry, cm, 0), roomToPlan(geometry, cm, layout.depthCm));
  }
  for (let cm = 50; cm < layout.depthCm; cm += 50) {
    context.strokeStyle = cm % 100 === 0 ? palette.gridMajor : palette.gridMinor;
    strokeLine(context, roomToPlan(geometry, 0, cm), roomToPlan(geometry, layout.widthCm, cm));
  }
}

function drawClearances(
  context: CanvasRenderingContext2D,
  geometry: PlanGeometry,
  layout: RoomLayout,
  palette: ScenePalette,
) {
  for (const item of layout.items) {
    if (!item.clearanceCm || !item.facing) continue;
    const zone = clearanceZoneCm(item, item.clearanceCm);
    const topLeft = roomToPlan(geometry, zone.x, zone.y);
    const width = zone.width * geometry.pixelsPerCm;
    const height = zone.height * geometry.pixelsPerCm;

    context.save();
    context.beginPath();
    context.rect(topLeft.x, topLeft.y, width, height);
    context.clip();
    context.strokeStyle = 'rgb(56 132 255 / 0.45)';
    context.lineWidth = 1;
    for (let offset = -height; offset < width; offset += 7) {
      strokeLine(
        context,
        { x: topLeft.x + offset, y: topLeft.y + height },
        { x: topLeft.x + offset + height, y: topLeft.y },
      );
    }
    context.restore();

    context.strokeStyle = 'rgb(56 132 255 / 0.8)';
    context.setLineDash([4, 3]);
    context.strokeRect(topLeft.x, topLeft.y, width, height);
    context.setLineDash([]);
    context.fillStyle = palette.ink;
    context.font = `600 10px ${MONO}`;
    context.textAlign = 'center';
    context.fillText(`${item.clearanceCm}`, topLeft.x + width / 2, topLeft.y + height / 2 + 3);
    context.textAlign = 'start';
  }
}

function clearanceZoneCm(item: FurnitureItem, clearanceCm: number) {
  switch (item.facing) {
    case 'north':
      return { x: item.xCm, y: item.yCm - clearanceCm, width: item.widthCm, height: clearanceCm };
    case 'east':
      return { x: item.xCm + item.widthCm, y: item.yCm, width: clearanceCm, height: item.depthCm };
    case 'west':
      return { x: item.xCm - clearanceCm, y: item.yCm, width: clearanceCm, height: item.depthCm };
    default:
      return { x: item.xCm, y: item.yCm + item.depthCm, width: item.widthCm, height: clearanceCm };
  }
}

function drawItem(
  context: CanvasRenderingContext2D,
  geometry: PlanGeometry,
  item: FurnitureItem,
  palette: ScenePalette,
  isLit: boolean,
) {
  const topLeft = roomToPlan(geometry, item.xCm, item.yCm);
  const width = item.widthCm * geometry.pixelsPerCm;
  const height = item.depthCm * geometry.pixelsPerCm;
  const center = itemCenterOnPlan(geometry, item);
  const radius = width / 2;
  context.strokeStyle = palette.ink;
  context.lineWidth = 1.25;

  if (item.kind === 'lamp') {
    context.beginPath();
    context.arc(center.x, center.y, radius, 0, Math.PI * 2);
    context.fillStyle = isLit ? LAMP_AMBER : palette.fill;
    context.fill();
    context.stroke();
    // Ceiling-fixture symbol: a circle crossed by an X.
    const arm = radius * 0.62;
    context.strokeStyle = isLit ? '#5a3608' : palette.ink;
    strokeLine(
      context,
      { x: center.x - arm, y: center.y - arm },
      { x: center.x + arm, y: center.y + arm },
    );
    strokeLine(
      context,
      { x: center.x - arm, y: center.y + arm },
      { x: center.x + arm, y: center.y - arm },
    );
    return;
  }

  if (item.kind === 'round') {
    context.beginPath();
    context.arc(center.x, center.y, radius, 0, Math.PI * 2);
    context.fillStyle = palette.fill;
    context.fill();
    context.stroke();
    if (item.id === 'plant') {
      for (let leaf = 0; leaf < 7; leaf++) {
        const angle = (leaf / 7) * Math.PI * 2 + 0.3;
        strokeLine(context, center, {
          x: center.x + Math.cos(angle) * radius * 0.85,
          y: center.y + Math.sin(angle) * radius * 0.85,
        });
      }
    } else {
      context.beginPath();
      context.arc(center.x, center.y, radius * 0.72, Math.PI * 1.15, Math.PI * 1.85);
      context.stroke();
    }
    return;
  }

  context.fillStyle = item.id === 'rug' ? palette.rug : palette.fill;
  context.beginPath();
  context.roundRect(topLeft.x, topLeft.y, width, height, item.id === 'rug' ? 0 : 3);
  context.fill();
  context.stroke();
  drawItemDetail(context, item, topLeft, width, height, palette);

  if (item.widthCm >= 100 && item.id !== 'rug') {
    context.fillStyle = palette.ink;
    context.font = `600 9.5px ${MONO}`;
    context.textAlign = 'center';
    context.fillText(item.label.toUpperCase(), center.x, center.y + 3);
    context.textAlign = 'start';
  }
}

function drawItemDetail(
  context: CanvasRenderingContext2D,
  item: FurnitureItem,
  topLeft: PlanPoint,
  width: number,
  height: number,
  palette: ScenePalette,
) {
  context.lineWidth = 0.75;
  context.strokeStyle = palette.inkMuted;
  if (item.id === 'sofa') {
    const back = height * 0.28;
    const arm = width * 0.08;
    strokeLine(
      context,
      { x: topLeft.x, y: topLeft.y + height - back },
      { x: topLeft.x + width, y: topLeft.y + height - back },
    );
    strokeLine(
      context,
      { x: topLeft.x + arm, y: topLeft.y },
      { x: topLeft.x + arm, y: topLeft.y + height - back },
    );
    strokeLine(
      context,
      { x: topLeft.x + width - arm, y: topLeft.y },
      { x: topLeft.x + width - arm, y: topLeft.y + height - back },
    );
    strokeLine(
      context,
      { x: topLeft.x + width / 2, y: topLeft.y },
      { x: topLeft.x + width / 2, y: topLeft.y + height - back },
    );
  } else if (item.id === 'bookshelf') {
    for (let bay = 1; bay < 4; bay++) {
      const x = topLeft.x + (width / 4) * bay;
      strokeLine(context, { x, y: topLeft.y }, { x, y: topLeft.y + height });
    }
  } else if (item.id === 'desk' || item.id === 'table') {
    context.strokeRect(topLeft.x + 4, topLeft.y + 4, width - 8, height - 8);
  } else if (item.id === 'rug') {
    context.setLineDash([2, 4]);
    context.strokeRect(topLeft.x + 6, topLeft.y + 6, width - 12, height - 12);
    context.setLineDash([]);
  }
}

function drawTag(
  context: CanvasRenderingContext2D,
  geometry: PlanGeometry,
  item: FurnitureItem,
  palette: ScenePalette,
) {
  const anchor = roomToPlan(geometry, item.xCm + item.widthCm, item.yCm);
  // Keynotes sit on the top-right corner, clear of the centred label.
  const x = item.kind === 'rect' ? anchor.x : anchor.x + 2;
  const y = item.kind === 'rect' ? anchor.y : anchor.y - 2;
  context.beginPath();
  context.arc(x, y, 7.5, 0, Math.PI * 2);
  context.fillStyle = palette.paper;
  context.fill();
  context.strokeStyle = palette.ink;
  context.lineWidth = 1;
  context.stroke();
  context.fillStyle = palette.ink;
  context.font = `700 9px ${MONO}`;
  context.textAlign = 'center';
  context.fillText(String(item.tag), x, y + 3);
  context.textAlign = 'start';
}

function drawRedline(
  context: CanvasRenderingContext2D,
  geometry: PlanGeometry,
  item: FurnitureItem,
) {
  const inset = 5;
  const topLeft = roomToPlan(geometry, item.xCm, item.yCm);
  const width = item.widthCm * geometry.pixelsPerCm + inset * 2;
  const height = item.depthCm * geometry.pixelsPerCm + inset * 2;
  const left = topLeft.x - inset;
  const top = topLeft.y - inset;

  context.strokeStyle = REDLINE;
  context.lineWidth = 1.5;
  context.setLineDash([5, 3]);
  context.strokeRect(left, top, width, height);
  context.setLineDash([]);
  context.fillStyle = '#fff';
  for (const [x, y] of [
    [left, top],
    [left + width, top],
    [left, top + height],
    [left + width, top + height],
  ] as const) {
    context.fillRect(x - 3, y - 3, 6, 6);
    context.strokeRect(x - 3, y - 3, 6, 6);
  }
}

// Architectural dimension strings: width above, depth beside, offsets to the north and west walls.
function drawDimensions(
  context: CanvasRenderingContext2D,
  geometry: PlanGeometry,
  item: FurnitureItem,
) {
  const topLeft = roomToPlan(geometry, item.xCm, item.yCm);
  const bottomRight = roomToPlan(geometry, item.xCm + item.widthCm, item.yCm + item.depthCm);
  const wallCorner = roomToPlan(geometry, 0, 0);
  const placeBelow = item.yCm < 60;
  const widthLineY = placeBelow ? bottomRight.y + 18 : topLeft.y - 18;
  const depthLineX = item.xCm + item.widthCm > 520 ? topLeft.x - 18 : bottomRight.x + 18;

  context.strokeStyle = REDLINE;
  context.fillStyle = REDLINE;
  context.lineWidth = 1;
  dimensionLine(
    context,
    { x: topLeft.x, y: widthLineY },
    { x: bottomRight.x, y: widthLineY },
    `${item.widthCm}`,
  );
  dimensionLine(
    context,
    { x: depthLineX, y: topLeft.y },
    { x: depthLineX, y: bottomRight.y },
    `${item.depthCm}`,
  );

  context.setLineDash([2, 3]);
  const midY = (topLeft.y + bottomRight.y) / 2;
  const midX = (topLeft.x + bottomRight.x) / 2;
  // Offsets under 30 cm would bury their label in the wall poché.
  if (item.xCm >= 30) {
    dimensionLine(context, { x: wallCorner.x, y: midY }, { x: topLeft.x, y: midY }, `${item.xCm}`);
  }
  if (item.yCm >= 30) {
    dimensionLine(context, { x: midX, y: wallCorner.y }, { x: midX, y: topLeft.y }, `${item.yCm}`);
  }
  context.setLineDash([]);
}

function dimensionLine(
  context: CanvasRenderingContext2D,
  from: PlanPoint,
  to: PlanPoint,
  label: string,
) {
  strokeLine(context, from, to);
  for (const end of [from, to]) {
    strokeLine(context, { x: end.x - 3, y: end.y + 3 }, { x: end.x + 3, y: end.y - 3 });
  }
  const isHorizontal = Math.abs(to.y - from.y) < 1;
  const midX = (from.x + to.x) / 2;
  const midY = (from.y + to.y) / 2;
  context.save();
  context.font = `700 10px ${MONO}`;
  const textWidth = context.measureText(label).width;
  context.translate(midX, midY);
  if (!isHorizontal) context.rotate(-Math.PI / 2);
  context.fillStyle = 'rgb(255 255 255 / 0.92)';
  context.fillRect(-textWidth / 2 - 3, -7, textWidth + 6, 13);
  context.fillStyle = REDLINE;
  context.textAlign = 'center';
  context.fillText(label, 0, 3.5);
  context.restore();
}

function drawScaleBar(
  context: CanvasRenderingContext2D,
  geometry: PlanGeometry,
  layout: RoomLayout,
  palette: ScenePalette,
) {
  const start = roomToPlan(geometry, -WALL_CM, layout.depthCm + WALL_CM);
  const y = start.y + 24;
  const metre = 100 * geometry.pixelsPerCm;
  for (let segment = 0; segment < 2; segment++) {
    context.fillStyle = segment % 2 === 0 ? palette.ink : palette.paper;
    context.fillRect(start.x + metre * segment, y, metre, 5);
  }
  context.strokeStyle = palette.ink;
  context.lineWidth = 1;
  context.strokeRect(start.x, y, metre * 2, 5);
  context.fillStyle = palette.inkMuted;
  context.font = `600 9px ${MONO}`;
  ['0', '1', '2 m'].forEach((label, index) => {
    context.fillText(label, start.x + metre * index - (index === 0 ? 0 : 3), y + 17);
  });
  context.fillText('1:50', start.x + metre * 2 + 12, y + 6);
}

function drawNorthArrow(
  context: CanvasRenderingContext2D,
  geometry: PlanGeometry,
  palette: ScenePalette,
) {
  const x = geometry.cssWidth - 44;
  const y = geometry.cssHeight - 30;
  context.strokeStyle = palette.ink;
  context.lineWidth = 1;
  context.beginPath();
  context.arc(x, y, 13, 0, Math.PI * 2);
  context.stroke();
  context.fillStyle = palette.ink;
  context.beginPath();
  context.moveTo(x, y - 11);
  context.lineTo(x + 5, y + 6);
  context.lineTo(x, y + 2);
  context.closePath();
  context.fill();
  context.font = `700 9px ${MONO}`;
  context.fillText('N', x - 22, y + 3);
}

function strokeLine(context: CanvasRenderingContext2D, from: PlanPoint, to: PlanPoint) {
  context.beginPath();
  context.moveTo(from.x, from.y);
  context.lineTo(to.x, to.y);
  context.stroke();
}
