import fs from 'node:fs';
import type { Page, Route } from 'playwright-core';

const CHUNK_READ_BYTES = 4 * 1024 * 1024;

// Serves a local video file with HTTP 206 byte-range support so Chromium `<video>` can seek accurately.
export async function fulfillRangeFileRoute(
  route: Route,
  filePath: string,
  contentType: string,
): Promise<void> {
  const stat = fs.statSync(filePath);
  const rangeHeader = route.request().headers().range;

  if (rangeHeader) {
    const match = /bytes=(\d+)-(\d*)/.exec(rangeHeader);
    if (match) {
      const start = Number(match[1]);
      const end = match[2] ? Math.min(Number(match[2]), stat.size - 1) : stat.size - 1;
      const chunk = Buffer.allocUnsafe(Math.max(0, end - start + 1));
      const fd = fs.openSync(filePath, 'r');
      try {
        fs.readSync(fd, chunk, 0, chunk.length, start);
      } finally {
        fs.closeSync(fd);
      }
      await route.fulfill({
        status: 206,
        headers: {
          'Content-Type': contentType,
          'Accept-Ranges': 'bytes',
          'Content-Range': `bytes ${start}-${end}/${stat.size}`,
          'Content-Length': String(chunk.length),
        },
        body: chunk,
      });
      return;
    }
  }

  await route.fulfill({
    status: 200,
    headers: {
      'Content-Type': contentType,
      'Accept-Ranges': 'bytes',
      'Content-Length': String(stat.size),
    },
    body: fs.readFileSync(filePath),
  });
}

export async function streamPageBlobToFile(
  page: Page,
  blobKey: string,
  byteLength: number,
  targetPath: string,
): Promise<void> {
  const fd = fs.openSync(targetPath, 'w');
  try {
    for (let offset = 0; offset < byteLength; offset += CHUNK_READ_BYTES) {
      const chunkBase64 = await page.evaluate(
        async ({ key, start, length }) => {
          const store = window as unknown as Record<string, Blob | undefined>;
          const blob = store[key];
          if (!blob) return '';
          const bytes = new Uint8Array(await blob.slice(start, start + length).arrayBuffer());
          let binary = '';
          for (let index = 0; index < bytes.length; index += 0x8000) {
            binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
          }
          return btoa(binary);
        },
        { key: blobKey, start: offset, length: CHUNK_READ_BYTES },
      );
      if (chunkBase64) {
        fs.writeSync(fd, Buffer.from(chunkBase64, 'base64'));
      }
    }
  } finally {
    fs.closeSync(fd);
  }
}
