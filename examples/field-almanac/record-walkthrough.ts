import path from 'node:path';
import { chromium } from 'playwright';
import { createStudioStage } from '../../src/index.ts';
import type { AlmanacBookHandle } from './book-engine.d.ts';
import { startStaticBookServer } from './serve-book.ts';

const exampleDir = import.meta.dirname;
const repoRoot = path.resolve(exampleDir, '../..');
const outputDir = process.env.WALKTHROUGH_OUT_DIR ?? path.join(exampleDir, 'output');
const keyframeDir = path.join(outputDir, 'keyframes');
const audioTrackPath = path.join(
  repoRoot,
  'skills/walkthrough-studio/assets/city-sunshine-cc0.mp3',
);

async function readBookTargets(stage: Awaited<ReturnType<typeof createStudioStage>>) {
  const frame = stage.appFrame();
  if (!frame) throw new Error('Inner application iframe is not attached.');
  return frame.evaluate(() => {
    const handle = (window as Window & { __almanacBook?: AlmanacBookHandle }).__almanacBook;
    if (!handle) throw new Error('3D Almanac handle has not initialized.');
    return handle.getInteractiveTargets();
  });
}

async function main() {
  const { server, port, url } = await startStaticBookServer(path.join(exampleDir, 'dist'));

  try {
    const stage = await createStudioStage(chromium, {
      appUrl: url,
      title: 'The Coastal Field Almanac — 3D Book Walkthrough',
      urlLabel: `localhost:${port} · Coastal Field Almanac`,
      audioPath: audioTrackPath,
      openingCard: {
        eyebrow: 'Walkthrough Studio · Playwright + TypeScript',
        title: 'The Coastal Almanac',
        subtitle:
          'An interactive 3D lighthouse keeper handbook drawn in procedural Three.js and canvas.',
      },
    });

    await stage.app.locator('#almanac-stage[data-ready="true"]').waitFor({ timeout: 15_000 });
    // Allows the book's initial emerge dolly and cover glint to settle behind the title card.
    await stage.sleep(1300);
    await stage.captureKeyframe(path.join(keyframeDir, '00-opening-card.png'));
    await stage.sleep(1300);
    await stage.hideCard(600);
    await stage.sleep(1200);

    // 1. Closed floating leather-and-brass book
    await stage.narrate(
      'Every pebble of leather grain, brass corner plate, and silk ribbon is painted procedurally in code.',
      3500,
      { keyframePath: path.join(keyframeDir, '01-closed-almanac.png') },
    );

    // 2. Click the front cover to unhook the animated brass clasps and swing open to Contents
    const closedTargets = await readBookTargets(stage);
    await stage.clickInAppAt(closedTargets.coverCenter.x, closedTargets.coverCenter.y, {
      pauseBeforeMs: 380,
      pauseAfterMs: 1750,
    });
    await stage.setUrl(`localhost:${port}/#contents · Bookplate & Contents`);
    await stage.narrate(
      'Click the cover to unhook the brass clasps and open the station bookplate and contents.',
      3500,
      { keyframePath: path.join(keyframeDir, '02-open-contents.png') },
    );

    // 3. Click Chapter I ("Fresnel Lens") right on the painted 3D Contents page
    const contentsTargets = await readBookTargets(stage);
    const opticsTocRow = contentsTargets.tocRows[1];
    if (!opticsTocRow) throw new Error('Missing Optics TOC hotspot');
    await stage.clickInAppAt(opticsTocRow.x, opticsTocRow.y, {
      pauseBeforeMs: 360,
      pauseAfterMs: 1350,
    });
    await stage.setUrl(`localhost:${port}/#optics · Chapter I: Fresnel Lens`);
    await stage.narrate(
      'Selecting a chapter bends the parchment sheet across the spine to Watch Desk and Fresnel Lens.',
      3400,
      { keyframePath: path.join(keyframeDir, '03-spread-optics.png') },
    );

    // 4. Zoom 1.56x into the 3D spread to show crisp letterpress serif ink and verso show-through
    const canvasBox = await stage.app.locator('canvas').first().boundingBox();
    if (canvasBox) {
      await stage.zoomTo(
        {
          x: canvasBox.x + canvasBox.width * 0.28,
          y: canvasBox.y + canvasBox.height * 0.16,
          width: canvasBox.width * 0.44,
          height: canvasBox.height * 0.56,
        },
        1.56,
      );
    }
    await stage.narrate(
      'High-DPI rendering keeps letterpress serif type, paper fibres, and ink show-through sharp under zoom.',
      3600,
      { keyframePath: path.join(keyframeDir, '04-zoom-letterpress.png') },
    );
    await stage.zoomReset(520);

    // 5. Click the outlined "Read the keeper notes ->" button painted directly onto Chapter I
    const opticsTargets = await readBookTargets(stage);
    await stage.clickInAppAt(opticsTargets.rightPageAction.x, opticsTargets.rightPageAction.y, {
      pauseBeforeMs: 360,
      pauseAfterMs: 1350,
    });
    await stage.setUrl(`localhost:${port}/#squalls · Keeper Notes & Line Squalls`);
    await stage.narrate(
      'In-page buttons turn forward to prism maintenance notes alongside Chapter II on winter line squalls.',
      3500,
      { keyframePath: path.join(keyframeDir, '05-notes-and-squalls.png') },
    );

    // 6. Pull the hanging "Signals" silk ribbon below the fore-edge to jump to Coastal Signs
    const squallTargets = await readBookTargets(stage);
    const signalsRibbon = squallTargets.ribbons.Signals;
    if (signalsRibbon) {
      await stage.clickInAppAt(signalsRibbon.x, signalsRibbon.y, {
        pauseBeforeMs: 420,
        pauseAfterMs: 1350,
      });
    }
    await stage.setUrl(`localhost:${port}/#signals · Coastal Field Signs`);
    await stage.narrate(
      'Pulling any hanging brocade ribbon flips straight to that section, from barometer gusts to fog shadows.',
      3500,
      { keyframePath: path.join(keyframeDir, '06-ribbon-signals.png') },
    );

    // 7. Pull the pale "Stores" ribbon to cascade across sheets to Station Stores
    const signalsTargets = await readBookTargets(stage);
    const storesRibbon = signalsTargets.ribbons.Stores;
    if (storesRibbon) {
      await stage.clickInAppAt(storesRibbon.x, storesRibbon.y, {
        pauseBeforeMs: 420,
        pauseAfterMs: 1500,
      });
    }
    await stage.setUrl(`localhost:${port}/#stores · Station Stores & Ledger`);
    await stage.narrate(
      'Jumping several chapters cascades multiple sheets in sequence to the weekly oil and wick ledger.',
      3500,
      { keyframePath: path.join(keyframeDir, '07-cascade-stores.png') },
    );

    // 8. Turn the outer fore-edge to the final leaf and click "Close the almanac" to swing the cover shut
    const storesTargets = await readBookTargets(stage);
    await stage.clickInAppAt(
      storesTargets.rightPageOuterMargin.x,
      storesTargets.rightPageOuterMargin.y,
      {
        pauseBeforeMs: 340,
        pauseAfterMs: 1350,
      },
    );
    await stage.setUrl(`localhost:${port}/#handoff · Relief Handoff & End of Watch`);
    await stage.narrate(
      'The closing leaf logs relief handoff notes before folding the leather cover and brass clasps shut.',
      2800,
      { keyframePath: path.join(keyframeDir, '08-final-leaf.png') },
    );

    const finisTargets = await readBookTargets(stage);
    await stage.clickInAppAt(finisTargets.finisCloseAction.x, finisTargets.finisCloseAction.y, {
      pauseBeforeMs: 340,
      pauseAfterMs: 2500,
    });
    await stage.setUrl(`localhost:${port} · Coastal Field Almanac`);
    await stage.captureKeyframe(path.join(keyframeDir, '09-closed-end.png'));

    // 9. Distinct closing card with S-curve audio fade-out
    await stage.showClosingCard({
      eyebrow: 'Zero runtime dependencies · TypeScript · Installable Agent Skill',
      leadIn: 'Point your coding agent at any local web app and ship a verified walkthrough.',
      title: 'Record real apps in code.',
      command: 'npx skills add KhallilB/walkthrough-studio',
      keyframePath: path.join(keyframeDir, '10-closing-card.png'),
    });

    const result = await stage.finish({
      outDir: outputDir,
      musicCredit: '"City Sunshine" by Kevin MacLeod (CC0 1.0 Public Domain)',
    });

    console.log(JSON.stringify(result, null, 2));
  } finally {
    server.close();
  }
}

await main();
