import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { withTemporaryRecording } from '../../src/index.ts';

test('temporary recordings remove only their own files after successful and failed runs', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'showcast-temp-test-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.writeFileSync(path.join(root, 'keep.txt'), 'unrelated');
  const directories = new Set<string>();
  for (const fail of [false, true, false]) {
    const run = withTemporaryRecording(
      async (outDir) => {
        assert.equal(path.dirname(outDir), root);
        directories.add(outDir);
        fs.writeFileSync(path.join(outDir, 'preview.gif'), 'test output');
        if (fail) throw new Error('test failed');
        return 42;
      },
      path.relative(process.cwd(), root),
    );
    if (fail) await assert.rejects(run, /test failed/);
    else assert.equal(await run, 42);
    assert.deepEqual(fs.readdirSync(root), ['keep.txt']);
  }
  assert.equal(directories.size, 3);
});
