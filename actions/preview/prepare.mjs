import { appendFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';

const { PREVIEW_URL, PREVIEW_PATH, RETENTION_DAYS, GITHUB_OUTPUT } = process.env;

if (PREVIEW_URL) {
  const url = URL.parse(PREVIEW_URL);
  if (
    !url ||
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    /[\r\n\t]/.test(PREVIEW_URL)
  ) {
    throw new Error('Supply an HTTPS preview URL without embedded credentials or control characters.');
  }
  appendFileSync(GITHUB_OUTPUT, `url=${url.href}\n`);
} else {
  if (!PREVIEW_PATH || !/\.(gif|mp4|webm)$/i.test(PREVIEW_PATH)) {
    throw new Error('Supply a preview URL or the path to a GIF, MP4, or WebM.');
  }
  const file = resolve(PREVIEW_PATH);
  if (/[\r\n*?\[\]]/.test(file) || !statSync(file).isFile()) {
    throw new Error('Supply one preview file without glob characters.');
  }
  if (!/^[1-9]\d*$/.test(RETENTION_DAYS)) {
    throw new Error('Set retention-days to a positive whole number.');
  }
  appendFileSync(GITHUB_OUTPUT, `path=${file}\n`);
}
