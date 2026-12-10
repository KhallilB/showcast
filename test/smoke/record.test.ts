import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { chromium } from 'playwright';
import { captionReadingMs, createStudioStage, withTemporaryRecording } from '../../src/index.ts';

test('createStudioStage records a live local app end-to-end into WebM, MP4, VTT, and Markdown', async () => {
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'walkthrough-smoke-'));
  const server = http.createServer((_req, res) => {
    res.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      'X-Frame-Options': 'DENY',
    });
    res.end(`<!doctype html>
      <html>
        <body style="margin:0;padding:48px;font-family:sans-serif;background:#f8fafc">
          <main>
            <h1>Harbor Signal Desk</h1>
            <button id="toggle" onclick="document.getElementById('status').textContent='Beacon Active'">
              Light Beacon
            </button>
            <p id="status">Standby</p>
          </main>
        </body>
      </html>`);
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;

  try {
    const stage = await createStudioStage(chromium, {
      appUrl: `http://127.0.0.1:${port}/`,
      title: 'Smoke Test Walkthrough',
      width: 960,
      height: 540,
      deviceScaleFactor: 1,
      openingCard: {
        eyebrow: 'Smoke Check',
        title: 'Signal Desk',
        subtitle: 'Verifying Studio stage capture.',
      },
      music: { style: 'ambient', seed: 2, durationSeconds: 8 },
    });

    await stage.app.getByRole('heading', { name: 'Harbor Signal Desk' }).waitFor({ timeout: 8000 });
    await stage.hideCard(200);
    await stage.glideAndClick(stage.app.getByRole('button', { name: 'Light Beacon' }), {
      pauseBeforeMs: 120,
      pauseAfterMs: 120,
    });
    await stage.zoomTo(stage.app.locator('#status'), 1.4, 200);
    const caption = { label: 'Click and zoom', text: 'The beacon is now **active**.' };
    await stage.narrate(caption.text, 600, {
      label: caption.label,
      keyframePath: path.join(outDir, 'keyframes/01-active.png'),
      settleMs: 100,
    });
    assert.equal(
      await stage.page.locator('#studio-caption .caption-label').textContent(),
      caption.label,
    );
    assert.equal(await stage.page.locator('#studio-caption strong').textContent(), 'active');
    const shownCue = stage.cues.at(-1);
    assert.ok(shownCue, 'Expected a narration cue.');
    // The 600ms request is below the reading floor, so the stage holds longer.
    assert.ok(
      shownCue.endMs - shownCue.beginMs >= captionReadingMs(caption.text, caption.label),
      `Caption held ${shownCue.endMs - shownCue.beginMs}ms, under the reading floor.`,
    );
    await stage.zoomReset(150);
    // Trailing footage after the last caption must still count toward the duration.
    await stage.sleep(1500);

    const result = await stage.finish({ outDir, baseName: 'signal-desk' });
    const lastCueEndSec = Math.round((stage.cues.at(-1)?.endMs ?? 0) / 1000);

    assert.equal(result.errors.length, 0);
    assert.equal(result.cuesCount, 1);
    assert.ok(
      result.durationSec > lastCueEndSec,
      `Expected duration ${result.durationSec}s to include footage after the ${lastCueEndSec}s cue`,
    );
    assert.ok(result.captureMode === 'direct-gpu' || result.captureMode === 'screencast-fallback');
    assert.ok(result.webmBytes > 1000, 'Expected non-empty WebM file');
    assert.ok(result.mp4Bytes > 1000, 'Expected non-empty MP4 file');
    // 'soun' is the MP4 handler type of an audio track: the generated score was captured.
    assert.ok(fs.readFileSync(result.mp4Path).includes('soun'), 'Expected an audio track');
    const keyframeBytes = fs.readFileSync(path.join(outDir, 'keyframes/01-active.png'));
    assert.ok(keyframeBytes.byteLength > 1000, 'Expected non-empty extracted PNG keyframe');
    assert.equal(keyframeBytes.subarray(0, 4).toString('hex'), '89504e47');
    assert.match(
      fs.readFileSync(result.vttPath, 'utf8'),
      /Click and zoom\nThe beacon is now <b>active<\/b>\./,
    );
    const scriptMarkdown = fs.readFileSync(result.scriptPath, 'utf8');
    assert.match(scriptMarkdown, /# Smoke Test Walkthrough/);
    assert.match(scriptMarkdown, /`signal-desk\.webm` \+ `signal-desk\.mp4`/);
    assert.match(scriptMarkdown, new RegExp(`Duration: ~${result.durationSec}s`));
  } finally {
    server.close();
    fs.rmSync(outDir, { recursive: true, force: true });
  }
});

test('createStudioStage frames a 390x844 mobile breakpoint inside 720p at 30fps and brisk pace', async () => {
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'showcast-mobile-smoke-'));
  const server = http.createServer((_req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(`<!doctype html>
      <html>
        <head>
          <style>
            body { margin: 0; padding: 20px; font-family: sans-serif; background: #ffffff; }
            #bp-badge::after { content: 'desktop'; }
            @media (max-width: 500px) { #bp-badge::after { content: 'mobile'; } }
            #pad { position: absolute; left: 140px; top: 380px; width: 110px; height: 80px; background: #0ea5e9; border: 0; color: #fff; }
          </style>
        </head>
        <body>
          <h1>Mobile Sheet</h1>
          <p id="bp-badge">Mode: </p>
          <p id="tap-state">Untapped</p>
          <button id="pad" onclick="document.getElementById('tap-state').textContent = 'Tapped ' + window.innerWidth">Tap</button>
        </body>
      </html>`);
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;

  try {
    const stage = await createStudioStage(chromium, {
      appUrl: `http://127.0.0.1:${port}/`,
      title: 'Mobile 720p Walkthrough',
      resolution: '720p',
      breakpoint: 'mobile',
      fps: 30,
      pace: 'brisk',
      deviceScaleFactor: 1,
    });

    await stage.app.getByRole('heading', { name: 'Mobile Sheet' }).waitFor({ timeout: 8000 });
    await stage.zoomTo(stage.app.locator('#pad'), 1.5, 200);
    // Clicks inside the 390x844 iframe by app coordinates while both fitScale (< 1) and camera zoom (1.5x) are active.
    await stage.clickInAppAt(195, 420, { pauseBeforeMs: 50, pauseAfterMs: 50 });
    // The visible cursor must have arrived where the real click landed, not still be travelling.
    const clickPoint = await stage.page.evaluate(() => {
      const { viewport, camera } = window.__showcast.getCameraAndViewport();
      const fitScale = viewport.fitScale || 1;
      return {
        x: viewport.left + (camera.translateX + 195 * camera.scale) * fitScale,
        y: viewport.top + (camera.translateY + 420 * camera.scale) * fitScale,
      };
    });
    const cursorPoint = await stage.page.evaluate(() => {
      const cursor = document.getElementById('studio-cursor') as HTMLElement;
      const matrix = new DOMMatrix(getComputedStyle(cursor).transform);
      return { x: matrix.e, y: matrix.f };
    });
    assert.ok(
      Math.hypot(cursorPoint.x - clickPoint.x, cursorPoint.y - clickPoint.y) <= 1.5,
      `Cursor drawn at ${cursorPoint.x},${cursorPoint.y} but clicked ${clickPoint.x},${clickPoint.y}`,
    );
    await stage.narrate('Mobile media query triggers inside a 720p video frame.', 500);
    await stage.zoomReset(150);
    await stage.showClosingCard({
      title: 'Mobile sheet',
      markup: '<div id="custom-closing">Tap complete</div>',
      holdMs: 200,
    });
    assert.equal(await stage.page.locator('#custom-closing').textContent(), 'Tap complete');
    assert.equal(await stage.page.locator('#studio-card').getAttribute('data-card'), 'closing');

    const tapText = await stage.app.locator('#tap-state').textContent();
    assert.equal(tapText, 'Tapped 390');

    const computedBadge = await stage.app
      .locator('#bp-badge')
      .evaluate((el) => getComputedStyle(el, '::after').content);
    assert.match(computedBadge, /mobile/);

    const result = await stage.finish({ outDir });
    assert.equal(result.errors.length, 0);
    assert.equal(result.width, 1280);
    assert.equal(result.height, 720);
    assert.equal(result.appWidth, 390);
    assert.equal(result.appHeight, 844);
    assert.equal(result.fps, 30);
    assert.equal(result.speed, 1.25);
    assert.match(fs.readFileSync(result.scriptPath, 'utf8'), /1280×720/);
    assert.match(fs.readFileSync(result.scriptPath, 'utf8'), /390×844/);
  } finally {
    server.close();
    fs.rmSync(outDir, { recursive: true, force: true });
  }
});

for (const format of ['mp4', 'webm'] as const) {
  test(`finish writes only the requested ${format} and its sidecars`, async (t) => {
    const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'showcast-format-'));
    t.after(() => fs.rmSync(outDir, { recursive: true, force: true }));
    const stage = await createStudioStage(chromium, {
      appUrl: 'http://127.0.0.1/',
      resolution: '720p',
      fps: 24,
      onRoute: async (route) => {
        await route.fulfill({ contentType: 'text/html', body: '<main>Export preview</main>' });
        return true;
      },
    });
    await stage.app.getByRole('main').waitFor();
    await stage.narrate('Export preview', 1400, { keyframePath: path.join(outDir, 'frame.png') });
    const result = await stage.finish({ outDir, format });
    assert.equal(result.gifPath, null);
    assert.equal(result.gifBytes, 0);
    const other = format === 'mp4' ? 'webm' : 'mp4';
    assert.equal(result[`${other}Path`], null);
    assert.equal(result[`${other}Bytes`], 0);
    assert.equal(
      result[`${format}Bytes`],
      fs.statSync(path.join(outDir, `walkthrough.${format}`)).size,
    );
    assert.ok(result[`${format}Bytes`] > 1000);
    assert.deepEqual(
      fs.readdirSync(outDir).sort(),
      ['demo-script.md', 'frame.png', `walkthrough.${format}`, 'walkthrough.vtt'].sort(),
    );
    assert.ok(
      fs.readFileSync(result.scriptPath, 'utf8').includes(`- Video: \`walkthrough.${format}\`\n`),
    );
  });
}

test('finish adds a looping GIF preview from the selected video', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'showcast-gif-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const published = path.join(root, 'docs', 'media', 'quick-tour.gif');
  for (const [outputPath, width, fps] of [
    [undefined, 240, undefined],
    [published, 240, 12],
    [published, 320, 25],
  ] as const) {
    await withTemporaryRecording(async (outDir) => {
      const stage = await createStudioStage(chromium, {
        appUrl: 'http://127.0.0.1/',
        width: 640,
        height: 360,
        onRoute: async (route) => {
          await route.fulfill({ contentType: 'text/html', body: '<main>GIF preview</main>' });
          return true;
        },
      });
      await stage.app.getByRole('main').waitFor();
      await stage.narrate('Preview this recording.', 1600);
      const result = await stage.finish({
        outDir,
        baseName: 'demo',
        format: 'webm',
        gifPreview: { durationSeconds: 1, width, fps, outputPath },
      });
      assert.equal(result.gifPath, outputPath ?? path.join(outDir, 'demo.gif'));
      const gif = fs.readFileSync(result.gifPath);
      assert.equal(gif.length, result.gifBytes);
      assert.equal(gif.toString('ascii', 0, 6), 'GIF89a');
      assert.equal(gif.readUInt16LE(6), width);
      assert.equal(gif.readUInt16LE(8), (width * 9) / 16);
      assert.ok(
        gif.includes(Buffer.concat([Buffer.from('NETSCAPE2.0'), Buffer.from([3, 1, 0, 0])])),
      );
      const probe = JSON.parse(
        execFileSync(
          'ffprobe',
          [
            '-v',
            'error',
            '-show_entries',
            'stream=duration,nb_frames',
            '-of',
            'json',
            result.gifPath,
          ],
          { encoding: 'utf8' },
        ),
      ).streams[0];
      assert.equal(Number(probe.nb_frames), fps ?? 20);
      assert.ok(Math.abs(Number(probe.duration) - 1) < 0.02, probe.duration);
      assert.ok(fs.statSync(result.webmPath).size > 0);
      assert.equal(result.mp4Path, null);
    }, root);
    assert.deepEqual(fs.readdirSync(root), outputPath ? ['docs'] : []);
    if (outputPath) {
      assert.deepEqual(fs.readdirSync(path.dirname(published)), ['quick-tour.gif']);
      assert.equal(fs.readFileSync(published).toString('ascii', 0, 6), 'GIF89a');
    }
  }
});
