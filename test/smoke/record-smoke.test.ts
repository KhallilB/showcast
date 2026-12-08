import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { chromium } from 'playwright';
import { createStudioStage } from '../../src/index.ts';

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
    });

    await stage.app.getByRole('heading', { name: 'Harbor Signal Desk' }).waitFor({ timeout: 8000 });
    await stage.hideCard(200);
    await stage.glideAndClick(stage.app.getByRole('button', { name: 'Light Beacon' }), {
      pauseBeforeMs: 120,
      pauseAfterMs: 120,
    });
    await stage.zoomTo(stage.app.locator('#status'), 1.4, 200);
    await stage.narrate('Beacon switches from standby to active.', 600, {
      keyframePath: path.join(outDir, 'keyframes/01-active.png'),
      settleMs: 100,
    });
    await stage.zoomReset(150);

    const result = await stage.finish({ outDir });

    assert.equal(result.errors.length, 0);
    assert.equal(result.cuesCount, 1);
    assert.ok(result.captureMode === 'direct-gpu' || result.captureMode === 'screencast-fallback');
    assert.ok(result.webmBytes > 1000, 'Expected non-empty WebM file');
    assert.ok(result.mp4Bytes > 1000, 'Expected non-empty MP4 file');
    const keyframeBytes = fs.readFileSync(path.join(outDir, 'keyframes/01-active.png'));
    assert.ok(keyframeBytes.byteLength > 1000, 'Expected non-empty extracted PNG keyframe');
    assert.equal(keyframeBytes.subarray(0, 4).toString('hex'), '89504e47');
    assert.match(fs.readFileSync(result.vttPath, 'utf8'), /Beacon switches from standby to active/);
    assert.match(fs.readFileSync(result.scriptPath, 'utf8'), /# Smoke Test Walkthrough/);
  } finally {
    server.close();
    fs.rmSync(outDir, { recursive: true, force: true });
  }
});
