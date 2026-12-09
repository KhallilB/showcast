import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { chromium } from 'playwright';
import type { StudioStage } from '../../src/index.ts';
import { createStudioStage } from '../../src/index.ts';

const TOUCH_APP = `<!doctype html>
<html>
  <head>
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <style>
      body { margin: 0; font-family: sans-serif; height: 3000px; background: linear-gradient(#e0f2fe, #0c4a6e); }
      #pad { position: absolute; left: 140px; top: 380px; width: 110px; height: 80px; border: 0; }
      #second { position: absolute; left: 40px; top: 120px; width: 120px; height: 56px; border: 0; }
    </style>
  </head>
  <body>
    <p id="state">Untapped</p>
    <button id="second" onclick="document.getElementById('state').textContent = 'Second'">Second</button>
    <button id="pad" onclick="document.getElementById('state').textContent = 'Pad'">Pad</button>
    <script>
      window.__touches = [];
      addEventListener('touchstart', (event) => {
        const touch = event.touches[0];
        window.__touches.push({ x: touch.clientX, y: touch.clientY });
      });
    </script>
  </body>
</html>`;

test('touch input taps by app coordinates under zoom and fitScale, and swipes without flinging', async () => {
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'showcast-touch-smoke-'));
  const server = http.createServer((_req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(TOUCH_APP);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  let stage: StudioStage | undefined;

  try {
    stage = await createStudioStage(chromium, {
      appUrl: `http://127.0.0.1:${port}/`,
      title: 'Touch Smoke',
      resolution: '720p',
      breakpoint: 'mobile',
      fps: 30,
      deviceScaleFactor: 1,
      input: 'touch',
    });
    const appState = stage.app.locator('#state');
    await appState.waitFor({ timeout: 8000 });

    const coarsePointer = await appState.evaluate(() => matchMedia('(pointer: coarse)').matches);
    assert.equal(coarsePointer, true, 'the app should see a touch device');

    // Waits out the 520ms camera transition so targets are read at rest.
    await stage.zoomTo(stage.app.locator('#pad'), 1.5, 600);
    await stage.tapInAppAt(195, 420, { pauseBeforeMs: 50, pauseAfterMs: 120 });
    assert.equal(await appState.textContent(), 'Pad');
    const firstTouch = await appState.evaluate(
      () => (window as unknown as { __touches: { x: number; y: number }[] }).__touches[0],
    );
    assert.ok(firstTouch, 'expected a touchstart in the app');
    assert.ok(
      Math.hypot(firstTouch.x - 195, firstTouch.y - 420) <= 1,
      `tap landed at ${firstTouch.x},${firstTouch.y}, not 195,420`,
    );

    await stage.zoomReset(600);
    await stage.tap(stage.app.locator('#second'), { pauseBeforeMs: 50, pauseAfterMs: 120 });
    assert.equal(await appState.textContent(), 'Second');

    await stage.swipeInApp({ x: 195, y: 640 }, { x: 195, y: 500 }, { pauseAfterMs: 600 });
    const scrolledBy = await appState.evaluate(() => window.scrollY);
    assert.ok(Math.abs(scrolledBy - 140) <= 15, `a 140px swipe scrolled ${scrolledBy}px`);

    const result = await stage.finish({ outDir });
    assert.equal(result.errors.length, 0);
  } finally {
    // A failed assertion must not leave Chromium running and hang the test process.
    await stage?.context
      .browser()
      ?.close()
      .catch(() => {});
    server.close();
    fs.rmSync(outDir, { recursive: true, force: true });
  }
});
