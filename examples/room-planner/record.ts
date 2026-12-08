import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
import type { StudioStage } from '../../src/index.ts';
import { createStudioStage } from '../../src/index.ts';
import type { PlanPoint, RoomPlannerState } from './app/layout.ts';
import { startRoomPlannerServer } from './serve.ts';

// --smoke: short holds, fast pace, no soundtrack, temp output. CI runs this; it never records a full take.
const isSmoke = process.argv.includes('--smoke');
const exampleDir = import.meta.dirname;
const repoRoot = path.resolve(exampleDir, '../..');
const outDir = isSmoke
  ? fs.mkdtempSync(path.join(os.tmpdir(), 'room-planner-smoke-'))
  : (process.env.SHOWCAST_OUT_DIR ?? path.join(exampleDir, 'output'));
const keyframePath = (name: string) => path.join(outDir, 'keyframes', name);
const hold = (milliseconds: number) => (isSmoke ? Math.min(milliseconds, 300) : milliseconds);

const ZOOM_SCALE = 1.6;
// Sub-pixel rounding only; a dropped fitScale or zoom term misses by tens of pixels.
const CLICK_TOLERANCE_PX = 1.5;

function assertClickLanded(state: RoomPlannerState, target: PlanPoint, label: string) {
  assert.ok(state.lastClick, `${label}: the plan saw no click.`);
  const missPx = Math.hypot(state.lastClick.x - target.x, state.lastClick.y - target.y);
  assert.ok(
    missPx <= CLICK_TOLERANCE_PX,
    `${label}: click landed ${missPx.toFixed(1)}px off target.`,
  );
}

async function readPlannerState(stage: StudioStage): Promise<RoomPlannerState> {
  const frame = stage.appFrame();
  if (!frame) throw new Error('Room planner iframe is not attached.');
  return frame.evaluate(() => {
    if (!window.__roomPlanner) throw new Error('Room planner handle is missing.');
    return window.__roomPlanner.getState();
  });
}

async function readPlannerTarget(stage: StudioStage, itemId: string): Promise<PlanPoint> {
  const frame = stage.appFrame();
  if (!frame) throw new Error('Room planner iframe is not attached.');
  const target = await frame.evaluate((id) => window.__roomPlanner?.getTargets()[id], itemId);
  if (!target) throw new Error(`Room planner has no target named ${itemId}.`);
  return target;
}

async function main() {
  const { server, port, url } = await startRoomPlannerServer();

  try {
    const stage = await createStudioStage(chromium, {
      appUrl: url,
      title: 'Plot room planner — Showcast demo',
      urlLabel: `localhost:${port} · Plot`,
      resolution: '1080p',
      // 768×1024 + chrome is taller than the 956px stage, so fitScale < 1 on every click below.
      breakpoint: 'tablet',
      fps: 60,
      pace: isSmoke ? 'fast' : 'normal',
      audioPath: isSmoke
        ? null
        : path.join(repoRoot, 'skills/showcast/assets/city-sunshine-cc0.mp3'),
      theme: {
        canvasBackground:
          'radial-gradient(120% 100% at 20% 12%, #3a2a14 0%, #1b1a1d 55%, #0b0b0d 100%)',
        cardBackground:
          'radial-gradient(110% 100% at 50% 25%, #3a2a14 0%, #161517 68%, #0b0b0d 100%)',
        windowBackground: '#f3efe6',
        accentColor: '#e9a23b',
      },
      openingCard: {
        eyebrow: 'Showcast · tablet breakpoint · 60fps',
        title: 'Plot',
        subtitle:
          'A drawing-sheet room planner: Canvas2D plan, WebGL lamp light, coordinate clicks.',
      },
    });

    assert.ok(
      stage.layout.fitScale < 1,
      `Expected a scaled tablet frame, got ${stage.layout.fitScale}`,
    );

    await stage.app.locator('body[data-ready="true"]').waitFor({ timeout: 15_000 });
    const webglStatus = await stage.app.locator('body').getAttribute('data-webgl');
    if (isSmoke && webglStatus !== 'ready') {
      console.warn(`WebGL is ${webglStatus} in this browser; light cones are not exercised.`);
    } else {
      assert.equal(webglStatus, 'ready', 'Expected WebGL light cones to initialise.');
    }

    await stage.sleep(hold(1200));
    await stage.captureKeyframe(keyframePath('00-opening-card.png'));
    await stage.sleep(hold(1000));
    await stage.hideCard(hold(600));

    await stage.narrate(
      'A seeded plan drawn in Canvas2D, with warm lamp light from a WebGL shader.',
      hold(3400),
      { keyframePath: keyframePath('01-plan.png') },
    );

    // 1.0× click: only the fitScale inverse is in play.
    const deskTarget = await readPlannerTarget(stage, 'desk');
    await stage.clickInAppAt(deskTarget.x, deskTarget.y, {
      pauseBeforeMs: hold(420),
      pauseAfterMs: hold(360),
    });
    const deskState = await readPlannerState(stage);
    assert.equal(deskState.selectedId, 'desk', '1.0× click missed the desk.');
    assertClickLanded(deskState, deskTarget, '1.0× desk click');
    await stage.narrate(
      'A click by app coordinates redlines the desk, even inside a scaled-down tablet frame.',
      hold(3200),
      { keyframePath: keyframePath('02-desk-selected.png') },
    );

    await stage.glideAndClick(stage.app.getByRole('button', { name: 'Clearances' }), {
      pauseBeforeMs: hold(360),
      pauseAfterMs: hold(300),
    });
    await stage.narrate('Clearances show the 90 cm the desk chair needs.', hold(2600), {
      keyframePath: keyframePath('03-clearances.png'),
    });

    await stage.glideAndClick(stage.app.getByRole('button', { name: 'Night' }), {
      pauseBeforeMs: hold(360),
      pauseAfterMs: hold(700),
    });
    const nightState = await readPlannerState(stage);
    assert.equal(nightState.scene, 'night', 'Night scene did not switch.');

    // 1.6× click: camera zoom and fitScale are both inverted.
    await stage.zoomTo(stage.app.locator('#hotspot-arc-lamp'), ZOOM_SCALE, hold(700));
    const { camera } = await stage.page.evaluate(() => window.__showcast.getCameraAndViewport());
    assert.equal(camera.scale, ZOOM_SCALE, 'Camera did not zoom before the lamp click.');
    const lampTarget = await readPlannerTarget(stage, 'arc-lamp');
    await stage.clickInAppAt(lampTarget.x, lampTarget.y, {
      pauseBeforeMs: hold(420),
      pauseAfterMs: hold(500),
    });
    const lampState = await readPlannerState(stage);
    assertClickLanded(lampState, lampTarget, '1.6× lamp click');
    assert.equal(lampState.selectedId, 'arc-lamp', '1.6× click missed the arc lamp.');
    assert.ok(lampState.litLampIds.includes('arc-lamp'), '1.6× click did not switch the lamp on.');
    assert.ok(
      lampState.litCoveragePercent > nightState.litCoveragePercent,
      'Lit floor share did not rise with the arc lamp.',
    );
    await stage.narrate(
      `At night, a 1.6× zoomed click lights the arc lamp: lit floor rises from ${nightState.litCoveragePercent}% to ${lampState.litCoveragePercent}%.`,
      hold(3600),
      { keyframePath: keyframePath('04-lamp-on.png') },
    );
    await stage.zoomReset(hold(600));

    await stage.glideAndClick(stage.app.getByRole('button', { name: 'Save layout' }), {
      pauseBeforeMs: hold(380),
      pauseAfterMs: hold(300),
    });
    await stage.app.locator('#toast.visible').waitFor({ timeout: 4000 });
    assert.equal((await readPlannerState(stage)).savedCount, 1, 'Save layout did not register.');
    await stage.narrate(
      'Saved as v1. The action bar and toast sit clear of the caption bar.',
      hold(3000),
      {
        keyframePath: keyframePath('05-layout-saved.png'),
      },
    );

    await stage.showClosingCard({
      eyebrow: 'Showcast · examples/room-planner',
      leadIn: 'Record it yourself.',
      title: 'Plan the take. Click by coordinates.',
      command: 'npm run demo:room-planner',
      holdMs: hold(3400),
      keyframePath: keyframePath('99-closing.png'),
    });

    const result = await stage.finish({
      outDir,
      baseName: 'room-planner',
      musicCredit: isSmoke ? null : '"City Sunshine" by Kevin MacLeod (CC0 1.0 Public Domain)',
    });

    assert.deepEqual(result.errors, [], 'The take logged page errors.');
    for (const filePath of [result.mp4Path, result.webmPath, result.vttPath, result.scriptPath]) {
      assert.ok(fs.statSync(filePath).size > 0, `Expected non-empty ${filePath}`);
    }
    for (const name of [
      '01-plan.png',
      '02-desk-selected.png',
      '03-clearances.png',
      '04-lamp-on.png',
      '05-layout-saved.png',
    ]) {
      assert.ok(fs.statSync(keyframePath(name)).size > 1000, `Expected keyframe ${name}`);
    }

    console.log(
      `Room planner ${isSmoke ? 'smoke run' : 'take'} OK: ${result.width}×${result.height}, ` +
        `${result.fps}fps, ${result.durationSec.toFixed(1)}s, ${result.captureMode}, ` +
        `fitScale ${stage.layout.fitScale}${isSmoke ? '' : ` → ${outDir}`}`,
    );
  } finally {
    server.close();
    if (isSmoke) fs.rmSync(outDir, { recursive: true, force: true });
  }
}

await main();
