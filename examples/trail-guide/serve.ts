import fs from 'node:fs';
import http from 'node:http';
import { stripTypeScriptTypes } from 'node:module';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { OFFLINE_MAP_MB, trailById } from './app/trails.ts';

const APP_ROOT = path.join(import.meta.dirname, 'app');

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.ts': 'text/javascript; charset=utf-8',
};

export interface TrekServerOptions {
  port?: number;
  // Holds the offline download so the save button's progress state is real.
  offlineDelayMs?: number;
}

export interface RunningServer {
  server: http.Server;
  port: number;
  url: string;
}

// Serves app/*.ts with types stripped (Node >= 22.13); extensionless paths are SPA routes.
export function startTrekServer({
  port = 0,
  offlineDelayMs = 1200,
}: TrekServerOptions = {}): Promise<RunningServer> {
  return new Promise((resolve, reject) => {
    const server = http.createServer((request, response) => {
      const requestPath = new URL(request.url ?? '/', 'http://127.0.0.1').pathname;

      const offlineMatch = /^\/api\/offline\/([\w-]+)$/.exec(requestPath);
      if (offlineMatch) {
        const known = Boolean(trailById(offlineMatch[1] ?? ''));
        setTimeout(() => {
          response.writeHead(known ? 200 : 404, {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': 'no-store',
          });
          response.end(
            JSON.stringify(known ? { megabytes: OFFLINE_MAP_MB } : { error: 'Unknown trail' }),
          );
        }, offlineDelayMs);
        return;
      }

      const extension = path.extname(requestPath);
      const relativeFile = extension ? requestPath.replace(/^\/+/, '') : 'index.html';
      const filePath = path.resolve(APP_ROOT, relativeFile);
      const contentType = MIME_TYPES[path.extname(filePath)];

      if (!filePath.startsWith(APP_ROOT + path.sep) || !contentType || !fs.existsSync(filePath)) {
        response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        response.end('Not found');
        return;
      }

      const source = fs.readFileSync(filePath, 'utf8');
      response.writeHead(200, { 'Content-Type': contentType, 'Cache-Control': 'no-store' });
      response.end(path.extname(filePath) === '.ts' ? stripTypeScriptTypes(source) : source);
    });

    server.on('error', reject);
    server.listen(port, '127.0.0.1', () => {
      const { port: boundPort } = server.address() as AddressInfo;
      resolve({ server, port: boundPort, url: `http://127.0.0.1:${boundPort}/` });
    });
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { url } = await startTrekServer({ port: Number(process.env.PORT || 4183) });
  console.log(`Trek running at ${url}`);
}
