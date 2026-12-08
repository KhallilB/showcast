import fs from 'node:fs';
import type { BrowserContext, Route } from 'playwright-core';
import { stripFrameBlockingHeaders } from '../../domain/headers.ts';
import type { StudioStageOptions } from './types.ts';

export interface StageRouteConfig {
  shellUrl: string;
  shellHtml: string;
  audioUrl: string;
  // Null when no soundtrack file exists, so the audio URL falls through to normal routing.
  audioPath: string | null;
  onRoute?: StudioStageOptions['onRoute'];
}

export async function allowStudioIframe(
  route: Route,
  transformHtml?: (html: string) => string,
): Promise<void> {
  const response = await route.fetch();
  const headers = stripFrameBlockingHeaders(response.headers());
  const body = transformHtml ? transformHtml(await response.text()) : await response.body();
  await route.fulfill({ status: response.status(), headers, body });
}

export async function installStageRoutes(
  context: BrowserContext,
  { shellUrl, shellHtml, audioUrl, audioPath, onRoute }: StageRouteConfig,
): Promise<void> {
  await context.route('**/*', async (route) => {
    const requestUrl = route.request().url();

    if (requestUrl === shellUrl) {
      return route.fulfill({
        status: 200,
        contentType: 'text/html; charset=utf-8',
        body: shellHtml,
      });
    }

    if (audioPath && requestUrl === audioUrl) {
      return route.fulfill({
        status: 200,
        contentType: 'audio/mpeg',
        body: fs.readFileSync(audioPath),
      });
    }

    if (onRoute) {
      const wasHandled = await onRoute(route, { allowStudioIframe, stripFrameBlockingHeaders });
      if (wasHandled) return;
    }

    if (route.request().resourceType() === 'document') {
      return allowStudioIframe(route);
    }

    return route.continue();
  });
}
