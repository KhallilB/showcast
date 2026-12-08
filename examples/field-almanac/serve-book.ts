import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
};

export function startStaticBookServer(
  distDir = path.join(import.meta.dirname, 'dist'),
  requestedPort = 0,
): Promise<{ server: http.Server; port: number; url: string }> {
  const resolvedRoot = path.resolve(distDir);

  return new Promise((resolve, reject) => {
    const server = http.createServer((request, response) => {
      const requestPath = new URL(request.url ?? '/', 'http://127.0.0.1').pathname;
      const relativeFile = requestPath === '/' ? 'index.html' : requestPath.replace(/^\/+/, '');
      const candidatePath = path.resolve(resolvedRoot, relativeFile);

      if (
        !candidatePath.startsWith(resolvedRoot) ||
        !fs.existsSync(candidatePath) ||
        fs.statSync(candidatePath).isDirectory()
      ) {
        response.writeHead(404);
        response.end('Not found');
        return;
      }

      const extension = path.extname(candidatePath);
      response.writeHead(200, {
        'Content-Type': MIME_TYPES[extension] ?? 'application/octet-stream',
        'Cache-Control': 'no-cache',
      });
      fs.createReadStream(candidatePath).pipe(response);
    });

    server.on('error', reject);
    server.listen(requestedPort, '127.0.0.1', () => {
      const { port } = server.address() as AddressInfo;
      resolve({ server, port, url: `http://127.0.0.1:${port}/` });
    });
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { url } = await startStaticBookServer(
    path.join(import.meta.dirname, 'dist'),
    Number(process.env.PORT || 4180),
  );
  console.log(`Coastal Field Almanac running at ${url}`);
}
