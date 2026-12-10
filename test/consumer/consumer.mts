import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { createStudioStage, type GifPreviewOptions, withTemporaryRecording } from 'showcast';

const preview: GifPreviewOptions = { outputPath: 'docs/media/quick-tour.gif' };
assert.ok(preview.outputPath);
const finished = await withTemporaryRecording(async (outDir) => {
  assert.ok(existsSync(outDir));
  return outDir;
});
assert.equal(existsSync(finished), false);
assert.equal(typeof createStudioStage, 'function');
