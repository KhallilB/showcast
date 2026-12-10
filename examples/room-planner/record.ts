import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import type { StudioStage } from '../../src/index.ts';
import { createStudioStage, withTemporaryRecording } from '../../src/index.ts';
import type { PlanPoint, RoomPlannerState } from './app/layout.ts';
import { generateRoomLayout } from './app/layout.ts';
import { PLOT_CARD_STYLES, plotIntroMarkup, plotOutroMarkup } from './cards.ts';
import { startRoomPlannerServer } from './serve.ts';

// --smoke: short holds, fast pace, no soundtrack, temp output. CI runs this; it never records a full take.
const isSmoke = process.argv.includes('--smoke');
const exampleDir = import.meta.dirname;
const hold = (milliseconds: number) => (isSmoke ? Math.min(milliseconds, 300) : milliseconds);

const ZOOM_SCALE = 1.6;
// Sub-pixel rounding only; a dropped fitScale or zoom term misses by tens of pixels.
const CLICK_TOLERANCE_PX = 1.5;
// Seed 2 is the slowest warm-house variation (116 BPM), suiting Plot's unhurried pace.
const PLOT_MUSIC_SEED = 2;
const KEYFRAMES = [
  '01-plan.png',
  '02-desk-selected.png',
  '03-title-block.png',
  '04-clearances.png',
  '05-lamp-on.png',
  '06-lamp-switch.png',
  '07-layout-saved.png',
];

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

// Idle browsing while a caption plays: the cursor drifts over pieces like someone reading the plan.
async function browsePlan(stage: StudioStage, itemIds: string[]) {
  for (const itemId of itemIds) {
    const target = await readPlannerTarget(stage, itemId);
    const { viewport, camera } = await stage.page.evaluate(() =>
      window.__showcast.getCameraAndViewport(),
    );
    const fitScale = viewport.fitScale || 1;
    await stage.moveCursor(
      viewport.left + (camera.translateX + target.x * camera.scale) * fitScale,
      viewport.top + (camera.translateY + target.y * camera.scale) * fitScale,
      hold(650),
    );
  }
}

async function record(outDir: string) {
  const keyframePath = (name: string) => path.join(outDir, 'keyframes', name);
  const previewPath = process.env.SHOWCAST_PREVIEW_PATH;
  const layout = generateRoomLayout();
  const { server, port, url } = await startRoomPlannerServer();

  try {
    const stage = await createStudioStage(chromium, {
      appUrl: url,
      title: 'Plot room planner — Showcast demo',
      urlLabel: `localhost:${port} · Plot`,
      resolution: isSmoke && previewPath ? 'square-1080p' : '1080p',
      // 768×1024 + chrome is taller than the 956px stage, so fitScale < 1 on every click below.
      breakpoint: 'tablet',
      fps: 60,
      pace: isSmoke ? 'fast' : 'normal',
      // Calm, warm deep house to match Plot's evening palette; generated, so nothing to license.
      music: isSmoke ? null : { style: 'warm-house', seed: PLOT_MUSIC_SEED, durationSeconds: 60 },
      audioGain: 0.2,
      theme: {
        canvasBackground:
          'radial-gradient(120% 100% at 20% 12%, #3a2a14 0%, #1b1a1d 55%, #0b0b0d 100%)',
        windowBackground: '#f3efe6',
        accentColor: '#e9a23b',
      },
      openingCard: { title: 'Plot', markup: plotIntroMarkup(layout) },
      cardStyles: PLOT_CARD_STYLES,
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

    // The intro drafts the sheet over ~3s before lifting away.
    await stage.sleep(hold(3300));
    await stage.captureKeyframe(keyframePath('00-opening-card.png'));
    await stage.sleep(hold(500));
    await stage.hideCard(hold(950));

    await Promise.all([
      stage.narrate('Plot shows a floor plan and how the lamps light it.', hold(3800), {
        label: 'WebGL recording',
        keyframePath: keyframePath('01-plan.png'),
        settleMs: 1800,
      }),
      browsePlan(stage, ['sofa', 'rug', 'bookshelf']),
    ]);

    // 1.0× click: only the fitScale inverse is in play.
    const deskTarget = await readPlannerTarget(stage, 'desk');
    await stage.clickInAppAt(deskTarget.x, deskTarget.y, {
      pauseBeforeMs: hold(300),
      pauseAfterMs: hold(420),
    });
    const deskState = await readPlannerState(stage);
    assert.equal(deskState.selectedId, 'desk', '1.0× click missed the desk.');
    assertClickLanded(deskState, deskTarget, '1.0× desk click');
    await stage.narrate('Clicking the **desk** selects it.', hold(3000), {
      label: 'Click in a scaled tablet',
      keyframePath: keyframePath('02-desk-selected.png'),
    });

    await stage.zoomTo(stage.app.locator('.tb-selection'), 1.75, hold(800));
    await stage.narrate('The panel shows the desk size and clearance.', hold(2800), {
      label: 'Zoom',
      keyframePath: keyframePath('03-title-block.png'),
    });
    await stage.zoomReset(hold(700));

    await stage.glideAndClick(stage.app.getByRole('button', { name: 'Clearances' }), {
      pauseBeforeMs: hold(260),
      pauseAfterMs: hold(500),
    });
    await stage.narrate('The chair needs **90 cm** to pull out.', hold(2400), {
      label: 'Button click',
      keyframePath: keyframePath('04-clearances.png'),
    });

    await stage.narrate('Switch to Night, then click the arc lamp.', hold(2000));
    const nightCue = stage.cues.at(-1);
    assert.ok(nightCue);
    const previewStartSeconds = Math.max(0, nightCue.endMs / 1000 - 0.6);
    await stage.glideAndClick(stage.app.getByRole('button', { name: 'Night' }), {
      pauseBeforeMs: hold(240),
      pauseAfterMs: hold(1100),
    });
    const nightState = await readPlannerState(stage);
    assert.equal(nightState.scene, 'night', 'Night scene did not switch.');

    // 1.6× click: camera zoom and fitScale are both inverted.
    await stage.zoomTo(stage.app.locator('#hotspot-arc-lamp'), ZOOM_SCALE, hold(800));
    const { camera } = await stage.page.evaluate(() => window.__showcast.getCameraAndViewport());
    assert.equal(camera.scale, ZOOM_SCALE, 'Camera did not zoom before the lamp click.');
    const lampTarget = await readPlannerTarget(stage, 'arc-lamp');
    await stage.clickInAppAt(lampTarget.x, lampTarget.y, {
      pauseBeforeMs: hold(380),
      pauseAfterMs: hold(700),
    });
    const lampState = await readPlannerState(stage);
    assertClickLanded(lampState, lampTarget, '1.6× lamp click');
    assert.equal(lampState.selectedId, 'arc-lamp', '1.6× click missed the arc lamp.');
    assert.ok(lampState.litLampIds.includes('arc-lamp'), '1.6× click did not switch the lamp on.');
    assert.ok(
      lampState.litCoveragePercent > nightState.litCoveragePercent,
      'Lit floor share did not rise with the arc lamp.',
    );
    await stage.rawSleep(750);
    // Chained move: the camera travels from the lamp to the meter it just changed.
    await stage.zoomTo(stage.app.locator('.tb-lighting'), 1.75, hold(900));
    await stage.narrate(
      `With the arc lamp on, **${lampState.litCoveragePercent}%** of the floor is lit.`,
      hold(3400),
      { label: 'Click while zoomed', keyframePath: keyframePath('05-lamp-on.png') },
    );
    await stage.zoomReset(hold(700));

    await stage.glideAndClick(stage.app.getByRole('switch', { name: /Reading lamp/ }), {
      pauseBeforeMs: hold(300),
      pauseAfterMs: hold(500),
    });
    const switchState = await readPlannerState(stage);
    assert.ok(
      !switchState.litLampIds.includes('reading-lamp'),
      'Reading lamp switch did not turn it off.',
    );
    await stage.narrate('Each lamp also has a keyboard switch.', hold(2800), {
      label: 'Switch toggle',
      keyframePath: keyframePath('06-lamp-switch.png'),
    });

    await stage.glideAndClick(stage.app.getByRole('button', { name: 'Save layout' }), {
      pauseBeforeMs: hold(320),
      pauseAfterMs: hold(300),
    });
    await stage.app.locator('#toast.visible').waitFor({ timeout: 4000 });
    const savedState = await readPlannerState(stage);
    assert.equal(savedState.savedCount, 1, 'Save layout did not register.');
    await stage.narrate('The layout is saved as **v1**.', hold(2800), {
      label: 'Save',
      keyframePath: keyframePath('07-layout-saved.png'),
    });

    // Keyframe after the outro's lamps and stamp have landed (~2.6s), not at the default 1.1s.
    await stage.showClosingCard({
      title: 'Plot',
      markup: plotOutroMarkup(layout, savedState.litCoveragePercent),
      fadeSeconds: 4,
      holdMs: hold(2800),
    });
    await stage.captureKeyframe(keyframePath('99-closing.png'));
    await stage.sleep(hold(1900));

    const result = await stage.finish({
      outDir,
      baseName: 'room-planner',
      gifPreview: previewPath
        ? {
            outputPath: previewPath,
            startSeconds: previewStartSeconds,
            width: Number(process.env.SHOWCAST_PREVIEW_WIDTH || 800),
            durationSeconds: Number(process.env.SHOWCAST_PREVIEW_SECONDS || 7),
          }
        : false,
      musicCredit: isSmoke
        ? null
        : `Original score generated by Showcast (warm-house, seed ${PLOT_MUSIC_SEED})`,
    });

    assert.deepEqual(result.errors, [], 'The take logged page errors.');
    for (const filePath of [result.mp4Path, result.webmPath, result.vttPath, result.scriptPath]) {
      assert.ok(fs.statSync(filePath).size > 0, `Expected non-empty ${filePath}`);
    }
    for (const name of KEYFRAMES) {
      assert.ok(fs.statSync(keyframePath(name)).size > 1000, `Expected keyframe ${name}`);
    }

    console.log(
      `Room planner ${isSmoke ? 'smoke run' : 'take'} OK: ${result.width}×${result.height}, ` +
        `${result.fps}fps, ${result.durationSec.toFixed(1)}s, ${result.captureMode}, ` +
        `fitScale ${stage.layout.fitScale}${isSmoke ? '' : ` → ${outDir}`}`,
    );
  } finally {
    server.close();
  }
}

if (isSmoke) await withTemporaryRecording(record);
else await record(process.env.SHOWCAST_OUT_DIR ?? path.join(exampleDir, 'output'));
