import fs from 'node:fs';
import path from 'node:path';
import { build } from 'esbuild';

const exampleDir = import.meta.dirname;
const outDir = path.join(exampleDir, 'dist');

export async function buildAlmanacExample(): Promise<string> {
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(outDir, { recursive: true });

  await build({
    entryPoints: [path.join(exampleDir, 'main.ts')],
    bundle: true,
    format: 'esm',
    target: 'es2022',
    outfile: path.join(outDir, 'app.js'),
    loader: {
      '.woff2': 'file',
      '.woff': 'file',
    },
    logLevel: 'silent',
  });

  fs.copyFileSync(path.join(exampleDir, 'index.html'), path.join(outDir, 'index.html'));
  return outDir;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const builtDir = await buildAlmanacExample();
  console.log(`Built 3D Almanac demo -> ${builtDir}`);
}
