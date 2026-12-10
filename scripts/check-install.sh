#!/usr/bin/env bash
set -euo pipefail
project_root=$PWD
playwright_version=$(node -p "require('playwright/package.json').version")
node_types_version=$(node -p "require('@types/node/package.json').version")
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
cd "$work"
npm init -y >/dev/null
npm install --no-audit --no-fund "$1" \
  "playwright@$playwright_version" "@types/node@$node_types_version"
cat > consumer.mts <<'TS'
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { createStudioStage, withTemporaryRecording, type GifPreviewOptions } from 'showcast';
const preview: GifPreviewOptions = { outputPath: 'docs/media/quick-tour.gif' };
assert.ok(preview.outputPath);
const finished = await withTemporaryRecording(async (outDir) => {
  assert.ok(existsSync(outDir));
  return outDir;
});
assert.equal(existsSync(finished), false);
assert.equal(typeof createStudioStage, 'function');
TS
node consumer.mts
"$project_root/node_modules/.bin/tsc" --noEmit --strict --target es2023 --module nodenext consumer.mts
