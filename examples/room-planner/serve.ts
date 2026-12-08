import fs from 'node:fs';
import http from 'node:http';
import { stripTypeScriptTypes } from 'node:module';
import type { AddressInfo } from 'node:net';
import path from 'node:path';

const APP_ROOT = path.join(import.meta.dirname, 'app');

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.ts': 'text/javascript; charset=utf-8',
};

export interface RunningServer {
  server: http.Server;
  port: number;
  url: string;
}

// Strips types per request so the browser runs app/*.ts with no bundler (needs Node >= 22.13).
export function startRoomPlannerServer(requestedPort = 0): Promise<RunningServer> {
  return new Promise((resolve, reject) => {
    const server = http.createServer((request, response) => {
      const requestPath = new URL(request.url ?? '/', 'http://127.0.0.1').pathname;
      const relativeFile = requestPath === '/' ? 'index.html' : requestPath.replace(/^\/+/, '');
      const filePath = path.resolve(APP_ROOT, relativeFile);
      const extension = path.extname(filePath);
      const contentType = MIME_TYPES[extension];

      if (!filePath.startsWith(APP_ROOT + path.sep) || !contentType || !fs.existsSync(filePath)) {
        response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        response.end('Not found');
        return;
      }

      const source = fs.readFileSync(filePath, 'utf8');
      response.writeHead(200, { 'Content-Type': contentType, 'Cache-Control': 'no-store' });
      response.end(extension === '.ts' ? stripTypeScriptTypes(source) : source);
    });

    server.on('error', reject);
    server.listen(requestedPort, '127.0.0.1', () => {
      const { port } = server.address() as AddressInfo;
      resolve({ server, port, url: `http://127.0.0.1:${port}/` });
    });
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { url } = await startRoomPlannerServer(Number(process.env.PORT || 4181));
  console.log(`Room Planner running at ${url}`);
}
