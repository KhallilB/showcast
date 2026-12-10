import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export async function withTemporaryRecording<T>(
  record: (outDir: string) => Promise<T>,
  parentDir = os.tmpdir(),
): Promise<T> {
  fs.mkdirSync(parentDir, { recursive: true });
  const outDir = fs.mkdtempSync(path.resolve(parentDir, 'showcast-take-'));
  try {
    return await record(outDir);
  } finally {
    fs.rmSync(outDir, { recursive: true, force: true });
  }
}
