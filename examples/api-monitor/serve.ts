import fs from 'node:fs';
import http from 'node:http';
import { stripTypeScriptTypes } from 'node:module';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { generateTelemetry, generateTrace } from './app/telemetry.ts';

const APP_ROOT = path.join(import.meta.dirname, 'app');

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.ts': 'text/javascript; charset=utf-8',
};

// Production-strict: Pulse refuses to be framed, so the stage must rewrite the document's headers.
export const FRAME_BLOCKING_HEADERS = {
  'X-Frame-Options': 'DENY',
  'Content-Security-Policy':
    "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'",
};

export interface PulseServerOptions {
  port?: number;
  // Holds trace responses so the waterfall's loading state is real, not simulated.
  traceDelayMs?: number;
}

export interface RunningServer {
  server: http.Server;
  port: number;
  url: string;
}

function sendJson(response: http.ServerResponse, status: number, body: unknown) {
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  response.end(JSON.stringify(body));
}

// Strips types per request so the browser runs app/*.ts with no bundler (needs Node >= 22.13).
export function startPulseServer({
  port = 0,
  traceDelayMs = 1100,
}: PulseServerOptions = {}): Promise<RunningServer> {
  return new Promise((resolve, reject) => {
    const server = http.createServer((request, response) => {
      const requestPath = new URL(request.url ?? '/', 'http://127.0.0.1').pathname;

      if (requestPath === '/api/telemetry') {
        sendJson(response, 200, generateTelemetry());
        return;
      }
      const traceMatch = /^\/api\/traces\/([\w-]+)$/.exec(requestPath);
      if (traceMatch) {
        const trace = generateTrace(traceMatch[1] ?? '');
        setTimeout(
          () => sendJson(response, trace ? 200 : 404, trace ?? { error: 'Unknown route' }),
          traceDelayMs,
        );
        return;
      }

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
      response.writeHead(200, {
        'Content-Type': contentType,
        'Cache-Control': 'no-store',
        ...(extension === '.html' ? FRAME_BLOCKING_HEADERS : {}),
      });
      response.end(extension === '.ts' ? stripTypeScriptTypes(source) : source);
    });

    server.on('error', reject);
    server.listen(port, '127.0.0.1', () => {
      const { port: boundPort } = server.address() as AddressInfo;
      resolve({ server, port: boundPort, url: `http://127.0.0.1:${boundPort}/` });
    });
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { url } = await startPulseServer({ port: Number(process.env.PORT || 4182) });
  console.log(`Pulse running at ${url}`);
}
