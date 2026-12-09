import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Locator } from 'playwright';
import { chromium } from 'playwright';
import type { StudioStage } from '../../src/index.ts';
import { appPointToStage, createStudioStage } from '../../src/index.ts';
import type { TrekState } from './app/main.ts';
import { FEATURED_TRAIL_ID, OFFLINE_MAP_MB, TRAILS, trailById } from './app/trails.ts';
import { TREK_CARD_STYLES, trekIntroMarkup, trekOutroMarkup } from './cards.ts';
import { startTrekServer } from './serve.ts';

// --smoke: short holds, fast pace, no soundtrack, temp output. CI runs this; it never records a full take.
const isSmoke = process.argv.includes('--smoke');
const exampleDir = import.meta.dirname;
const outDir = isSmoke
  ? fs.mkdtempSync(path.join(os.tmpdir(), 'trail-guide-smoke-'))
  : (process.env.SHOWCAST_OUT_DIR ?? path.join(exampleDir, 'output'));
const keyframePath = (name: string) => path.join(outDir, 'keyframes', name);
const hold = (milliseconds: number) => (isSmoke ? Math.min(milliseconds, 300) : milliseconds);

const FPS = 30;
const TREK_MUSIC_SEED = 3;
const TAP_TOLERANCE_PX = 1.5;
const SCROLL_TOLERANCE_PX = 15;
// Outlasts the 520ms camera transition, so targets are measured at rest.
const CAMERA_SETTLE_MS = 640;
// Cap for the article zoom; a wider fallback font (CI has no condensed faces) zooms less.
const MAX_ARTICLE_ZOOM = 1.2;
const KEYFRAMES = [
  '00-opening-card.png',
  '01-list.png',
  '02-swiped.png',
  '03-trail.png',
  '04-article-zoom.png',
  '05-profile.png',
  '06-conditions.png',
  '07-saved.png',
  '99-closing.png',
];

async function readTrekState(stage: StudioStage): Promise<TrekState> {
  const frame = stage.appFrame();
  if (!frame) throw new Error('Trek iframe is not attached.');
  return frame.evaluate(() => {
    if (!window.__trek) throw new Error('Trek handle is missing.');
    return window.__trek.getState();
  });
}

async function waitForTrekState(
  stage: StudioStage,
  isReady: (state: TrekState) => boolean,
  label: string,
  timeoutMs = 5000,
): Promise<TrekState> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const state = await readTrekState(stage);
    if (isReady(state)) return state;
    assert.ok(Date.now() < deadline, `${label}: timed out at ${JSON.stringify(state)}`);
    await stage.rawSleep(50);
  }
}

// The touch dot lands on the box centre; the app must see the touch there too.
async function tapAndVerify(stage: StudioStage, locator: Locator, label: string) {
  const box = await locator.boundingBox();
  assert.ok(box, `${label}: target is not visible.`);
  const aimed = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await stage.tap(locator, { pauseBeforeMs: hold(260), pauseAfterMs: hold(300) });
  const { lastTouch } = await readTrekState(stage);
  assert.ok(lastTouch, `${label}: the app saw no touch.`);
  const { viewport, camera } = await stage.page.evaluate(() =>
    window.__showcast.getCameraAndViewport(),
  );
  const landed = appPointToStage(lastTouch, viewport, camera);
  const missPx = Math.hypot(landed.x - aimed.x, landed.y - aimed.y);
  assert.ok(missPx <= TAP_TOLERANCE_PX, `${label}: tap landed ${missPx.toFixed(1)}px off.`);
}

async function swipeAndVerify(
  stage: StudioStage,
  fromY: number,
  toY: number,
  label: string,
): Promise<TrekState> {
  const before = await readTrekState(stage);
  await stage.swipeInApp({ x: 230, y: fromY }, { x: 230, y: toY }, { pauseAfterMs: hold(500) });
  const after = await readTrekState(stage);
  const scrolled = after.scrollY - before.scrollY;
  assert.ok(
    Math.abs(scrolled - (fromY - toY)) <= SCROLL_TOLERANCE_PX,
    `${label}: a ${fromY - toY}px swipe scrolled ${scrolled}px.`,
  );
  return after;
}

async function main() {
  const trail = trailById(FEATURED_TRAIL_ID);
  assert.ok(trail, 'Seeded data is missing the featured trail.');
  const { server, url } = await startTrekServer({ offlineDelayMs: isSmoke ? 400 : 1200 });

  let stage: StudioStage | undefined;
  try {
    stage = await createStudioStage(chromium, {
      appUrl: url,
      title: 'Trek trail guide — Showcast demo',
      urlLabel: 'trek.app/trails',
      resolution: 'vertical-1080p',
      breakpoint: 'mobile',
      input: 'touch',
      fps: FPS,
      pace: isSmoke ? 'fast' : 'normal',
      // Unhurried and open, like the walk itself; generated, so nothing to license.
      music: isSmoke ? null : { style: 'ambient', seed: TREK_MUSIC_SEED, durationSeconds: 60 },
      audioGain: 0.2,
      theme: {
        canvasBackground: '#1d2b2a',
        cardBackground: '#f6a65c',
        windowBackground: '#fbf7f0',
        accentColor: '#d9572b',
      },
      openingCard: { title: 'Trek', markup: trekIntroMarkup() },
      cardStyles: TREK_CARD_STYLES,
    });

    assert.equal(stage.layout.canvasWidth, 1080);
    assert.equal(stage.layout.canvasHeight, 1920);
    assert.equal(stage.layout.appWidth, 390);
    assert.equal(stage.layout.appHeight, 844);

    const listRows = stage.app.locator('.trail-row');
    await listRows.first().waitFor({ timeout: 15_000 });
    const coarsePointer = await listRows
      .first()
      .evaluate(
        () => matchMedia('(pointer: coarse)').matches && !matchMedia('(hover: hover)').matches,
      );
    assert.ok(coarsePointer, 'Trek should see a touch device: coarse pointer, no hover.');

    // The sheet unfolds by ~1.3s and the legend lands by ~2.1s; the fold-away exit takes 560ms.
    await stage.sleep(hold(2500));
    await stage.captureKeyframe(keyframePath('00-opening-card.png'));
    await stage.sleep(hold(500));
    await stage.hideCard(hold(620));

    await stage.narrate(
      `Compare **distance**, climb and time for ${TRAILS.length} nearby trails.`,
      hold(3400),
      {
        label: 'Trail list',
        keyframePath: keyframePath('01-list.png'),
        settleMs: 900,
      },
    );

    const kestrelRow = stage.app.locator(`[data-trail="${FEATURED_TRAIL_ID}"]`);
    await swipeAndVerify(stage, 720, 280, 'List swipe');
    const rowBox = await kestrelRow.boundingBox();
    const tabBox = await stage.app.locator('.tabbar').boundingBox();
    assert.ok(
      rowBox && tabBox && rowBox.y + rowBox.height <= tabBox.y,
      'Kestrel row is still under the tab bar.',
    );
    await stage.narrate(
      `**${trail.name}** fits a half day: ${trail.miles} mi, ${trail.hours}.`,
      hold(3000),
      {
        label: 'Browse',
        keyframePath: keyframePath('02-swiped.png'),
      },
    );

    await tapAndVerify(stage, kestrelRow, 'Trail row tap');
    await stage.app.locator('#trail-title').waitFor({ timeout: 5000 });
    assert.equal((await readTrekState(stage)).path, `/trails/${FEATURED_TRAIL_ID}`);
    await stage.setUrl(`trek.app/trails/${FEATURED_TRAIL_ID}`);
    await stage.narrate('Open a trail to see its route up to the **fire tower**.', hold(3200), {
      label: 'Trail page',
      keyframePath: keyframePath('03-trail.png'),
      settleMs: 1500,
    });

    // The article is taller than the phone; zoomTo anchors it at the top, so the title stays framed.
    const unzoomed = await stage.page.evaluate(() => window.__showcast.getCameraAndViewport());
    const unzoomedTitle = await stage.app.locator('#trail-title').boundingBox();
    assert.ok(unzoomedTitle, 'The trail title is not visible before the zoom.');
    const titleRight = unzoomedTitle.x + unzoomedTitle.width - unzoomed.viewport.left;
    const articleZoom = Math.min(
      MAX_ARTICLE_ZOOM,
      Math.floor((unzoomed.viewport.width / titleRight) * 100) / 100,
    );
    await stage.zoomTo(stage.app.locator('#trail-article'), articleZoom, CAMERA_SETTLE_MS);
    const { viewport, camera } = await stage.page.evaluate(() =>
      window.__showcast.getCameraAndViewport(),
    );
    assert.ok(
      camera.scale === articleZoom &&
        Math.abs(camera.translateX) < 0.5 &&
        Math.abs(camera.translateY) < 0.5,
      `Tall article zoom did not anchor at its top-left edge: ${JSON.stringify(camera)}`,
    );
    const titleBox = await stage.app.locator('#trail-title').boundingBox();
    assert.ok(
      titleBox &&
        titleBox.y >= viewport.top &&
        titleBox.y + titleBox.height <= viewport.top + viewport.height &&
        titleBox.x >= viewport.left &&
        titleBox.x + titleBox.width <= viewport.left + viewport.width,
      'The trail title is outside the zoomed view.',
    );
    await stage.narrate('Check distance, climb and time **before you go**.', hold(3000), {
      label: 'At a glance',
      keyframePath: keyframePath('04-article-zoom.png'),
    });

    // The sticky nav sits outside the zoomed view, so the camera resets before the tap.
    await stage.zoomReset(CAMERA_SETTLE_MS);
    await tapAndVerify(
      stage,
      stage.app.locator('.section-nav [data-section="profile"]'),
      'Profile tab tap',
    );
    await waitForTrekState(stage, (state) => state.section === 'profile', 'Profile scroll');
    await stage.sleep(hold(500));
    await stage.zoomTo(stage.app.locator('#profile'), 1.3, CAMERA_SETTLE_MS);
    await stage.narrate(
      `Pace yourself: **${trail.gainFt.toLocaleString('en-US')} ft** of climb to the top.`,
      hold(3200),
      { label: 'Elevation', keyframePath: keyframePath('05-profile.png') },
    );

    await stage.zoomReset(CAMERA_SETTLE_MS);
    const afterConditions = await swipeAndVerify(stage, 620, 340, 'Waypoint swipe');
    assert.equal(afterConditions.section, 'waypoints', 'The swipe did not reach the waypoints.');
    await stage.narrate('Snow above 6,900 ft this week? Pack **traction**.', hold(3000), {
      label: 'Conditions',
      keyframePath: keyframePath('06-conditions.png'),
    });

    const saveButton = stage.app.locator('#save-offline');
    await tapAndVerify(stage, saveButton, 'Save tap');
    assert.equal(
      await saveButton.getAttribute('aria-busy'),
      'true',
      'The download state never showed.',
    );
    await waitForTrekState(
      stage,
      (state) => state.saved.includes(FEATURED_TRAIL_ID),
      'Offline save',
    );
    await stage.narrate(
      `Saved in **${OFFLINE_MAP_MB} MB**: the map works with no signal.`,
      hold(3200),
      {
        label: 'Saved offline',
        keyframePath: keyframePath('07-saved.png'),
        settleMs: 500,
      },
    );

    // Keyframe once the trail has reached the summit (~1.8s).
    await stage.showClosingCard({
      title: 'Trek',
      markup: trekOutroMarkup(trail.name, OFFLINE_MAP_MB),
      fadeSeconds: 3,
      holdMs: hold(2200),
    });
    await stage.captureKeyframe(keyframePath('99-closing.png'));
    await stage.sleep(hold(1800));

    const result = await stage.finish({
      outDir,
      baseName: 'trail-guide',
      musicCredit: isSmoke
        ? null
        : `Original score generated by Showcast (ambient, seed ${TREK_MUSIC_SEED})`,
    });

    assert.deepEqual(result.errors, [], 'The take logged page errors.');
    for (const filePath of [result.mp4Path, result.webmPath, result.vttPath, result.scriptPath]) {
      assert.ok(fs.statSync(filePath).size > 0, `Expected non-empty ${filePath}`);
    }
    for (const name of KEYFRAMES) {
      assert.ok(fs.statSync(keyframePath(name)).size > 1000, `Expected keyframe ${name}`);
    }
    assert.equal(result.fps, FPS);

    console.log(
      `Trek ${isSmoke ? 'smoke run' : 'take'} OK: ${result.width}×${result.height}, ` +
        `${result.durationSec.toFixed(1)}s, ${result.captureMode}${isSmoke ? '' : ` → ${outDir}`}`,
    );
  } finally {
    // A failed assertion must not leave Chromium running and hang the process.
    await stage?.context
      .browser()
      ?.close()
      .catch(() => {});
    server.close();
    if (isSmoke) fs.rmSync(outDir, { recursive: true, force: true });
  }
}

await main();
