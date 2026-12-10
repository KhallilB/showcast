import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const prepare = fileURLToPath(new URL('../../actions/preview/prepare.mjs', import.meta.url));

function run(inputs: Record<string, string>) {
  const cwd = mkdtempSync(path.join(realpathSync(tmpdir()), 'showcast-preview-test-'));
  try {
    const output = path.join(cwd, 'output');
    writeFileSync(output, '');
    writeFileSync(path.join(cwd, 'tour.mp4'), 'fixture');
    const result = spawnSync(process.execPath, [prepare], {
      cwd,
      env: { GITHUB_OUTPUT: output, RETENTION_DAYS: '7', ...inputs },
      encoding: 'utf8',
    });
    return { ...result, output: readFileSync(output, 'utf8'), cwd };
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}

test('a hosted preview takes precedence without reading or uploading a file', () => {
  const url = 'https://preview.example/tour?id=1';
  const result = run({ PREVIEW_URL: url, PREVIEW_PATH: 'absent.gif' });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.output, `url=${url}\n`);
});

test('a local video resolves to one upload path', () => {
  const result = run({ PREVIEW_PATH: 'tour.mp4' });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.output, `path=${path.join(result.cwd, 'tour.mp4')}\n`);
});

test('rejects unusable preview inputs before publishing an output', () => {
  const cases: Record<string, string>[] = [
    {},
    { PREVIEW_URL: 'http://preview.example/tour' },
    { PREVIEW_URL: 'https://user:pass@preview.example/tour' },
    { PREVIEW_URL: 'https://preview.example/\npath=value' },
    { PREVIEW_PATH: 'missing.gif' },
    { PREVIEW_PATH: 'output' },
    { PREVIEW_PATH: '*.mp4' },
    { PREVIEW_PATH: 'tour.mp4', RETENTION_DAYS: '0' },
  ];
  for (const inputs of cases) {
    const result = run(inputs);
    assert.equal(result.status, 1);
    assert.equal(result.output, '');
  }
});
