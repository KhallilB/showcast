import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { createStudioStage, type GifPreviewOptions, withTemporaryRecording } from 'showcast';

const preview: GifPreviewOptions = {
  outputPath: 'docs/media/quick-tour.gif',
  encoder: 'gifski',
  fps: 25,
};
assert.ok(preview.outputPath);
const setupGuide = new URL('../docs/guides/setup.md', import.meta.resolve('showcast'));
assert.ok(existsSync(setupGuide), 'Packed README must include its setup guide');
const finished = await withTemporaryRecording(async (outDir) => {
  assert.ok(existsSync(outDir));
  return outDir;
});
assert.equal(existsSync(finished), false);
assert.equal(typeof createStudioStage, 'function');
