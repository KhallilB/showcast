import assert from 'node:assert/strict';
import test from 'node:test';
import { appPointToStage, computeZoomTransform } from '../../src/index.ts';

test('computeZoomTransform undoes active camera transform and clamps to viewport edges', () => {
  const viewport = { left: 20, top: 46, width: 1560, height: 730 };
  const initialCamera = { translateX: 0, translateY: 0, scale: 1 };

  const firstZoom = computeZoomTransform(
    { x: 220, y: 146, width: 200, height: 100 },
    viewport,
    initialCamera,
    1.6,
  );

  assert.equal(firstZoom.scale, 1.6);
  assert.ok(firstZoom.translateX <= 0 && firstZoom.translateX >= viewport.width * (1 - 1.6));
  assert.ok(firstZoom.translateY <= 0 && firstZoom.translateY >= viewport.height * (1 - 1.6));

  // Target center at (300, 150) in untransformed viewport coordinates, projected through firstZoom.
  const screenBoxUnderFirstZoom = {
    x: viewport.left + firstZoom.translateX + 300 * firstZoom.scale - (200 * firstZoom.scale) / 2,
    y: viewport.top + firstZoom.translateY + 150 * firstZoom.scale - (100 * firstZoom.scale) / 2,
    width: 200 * firstZoom.scale,
    height: 100 * firstZoom.scale,
  };

  const chainedZoom = computeZoomTransform(screenBoxUnderFirstZoom, viewport, firstZoom, 1.6);
  assert.ok(Math.abs(chainedZoom.translateX - firstZoom.translateX) < 0.01);
  assert.ok(Math.abs(chainedZoom.translateY - firstZoom.translateY) < 0.01);
});

test('computeZoomTransform frames the top of a target taller than the zoomed view', () => {
  const viewport = { left: 20, top: 46, width: 1560, height: 730 };
  const unzoomed = { translateX: 0, translateY: 0, scale: 1 };

  // 2,400px article starting at app y=100: view top lands on the article top, not its midpoint.
  const tallArticle = computeZoomTransform(
    { x: 220, y: 146, width: 900, height: 2400 },
    viewport,
    unzoomed,
    1.55,
  );
  assert.ok(Math.abs(tallArticle.translateY - -100 * 1.55) < 0.01);
  // Width fits the zoomed view, so it stays centered horizontally.
  assert.ok(Math.abs(tallArticle.translateX - (1560 / 2 - 650 * 1.55)) < 0.01);

  // Article scrolled 500px past its top: frame its first visible row (app y=0).
  const scrolledArticle = computeZoomTransform(
    { x: 220, y: 46 - 500, width: 900, height: 2400 },
    viewport,
    unzoomed,
    1.55,
  );
  assert.ok(Math.abs(scrolledArticle.translateY) < 0.01);
});

test('computeZoomTransform still reaches a target that the current zoom has pushed off-screen', () => {
  const viewport = { left: 20, top: 46, width: 1560, height: 730 };
  const zoomedTopLeft = { translateX: 0, translateY: 0, scale: 1.6 };

  // App point (1400, 600) projects to screen (2260, 1006), past the window edge.
  const offScreenBox = {
    x: viewport.left + 1380 * 1.6,
    y: viewport.top + 580 * 1.6,
    width: 40 * 1.6,
    height: 40 * 1.6,
  };
  const panned = computeZoomTransform(offScreenBox, viewport, zoomedTopLeft, 1.6);
  assert.ok(Math.abs(panned.translateX - viewport.width * (1 - 1.6)) < 0.01);
  assert.ok(Math.abs(panned.translateY - viewport.height * (1 - 1.6)) < 0.01);
});

test('computeZoomTransform accounts for fitScale when a responsive breakpoint is scaled inside the stage', () => {
  const fitScale = 0.65;
  const appWidth = 390;
  const appHeight = 844;
  const viewport = {
    left: 513,
    top: 42,
    width: appWidth * fitScale,
    height: appHeight * fitScale,
    fitScale,
  };
  const initialCamera = { translateX: 0, translateY: 0, scale: 1 };

  // Target centered at (195, 422) in the 390x844 app -> projects to center of scaled viewport on screen.
  const screenTarget = {
    x: viewport.left + (195 - 50) * fitScale,
    y: viewport.top + (422 - 30) * fitScale,
    width: 100 * fitScale,
    height: 60 * fitScale,
  };

  const zoomed = computeZoomTransform(screenTarget, viewport, initialCamera, 1.5);
  assert.equal(zoomed.scale, 1.5);
  // Centering the exact midpoint of 390x844 at 1.5x must translate by -0.25 * 390 = -97.5 and -0.25 * 844 = -211.
  assert.ok(Math.abs(zoomed.translateX - -97.5) < 0.05, `got translateX=${zoomed.translateX}`);
  assert.ok(Math.abs(zoomed.translateY - -211) < 0.05, `got translateY=${zoomed.translateY}`);
});

test('appPointToStage maps an app point through camera zoom and device fitScale', () => {
  const viewport = { left: 445, top: 72, width: 267.2, height: 578.6, fitScale: 0.6851 };
  const camera = { translateX: -100, translateY: -200, scale: 1.5 };

  const stagePoint = appPointToStage({ x: 195, y: 420 }, viewport, camera);

  assert.ok(Math.abs(stagePoint.x - (445 + (-100 + 195 * 1.5) * 0.6851)) < 1e-9);
  assert.ok(Math.abs(stagePoint.y - (72 + (-200 + 420 * 1.5) * 0.6851)) < 1e-9);
});

test('appPointToStage treats a missing fitScale as 1', () => {
  const stagePoint = appPointToStage(
    { x: 10, y: 20 },
    { left: 5, top: 7, width: 100, height: 100 },
    { translateX: 0, translateY: 0, scale: 1 },
  );

  assert.deepEqual(stagePoint, { x: 15, y: 27 });
});
