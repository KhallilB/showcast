import type { Browser, BrowserType } from 'playwright-core';

// Enables hardware Metal/ANGLE WebGL and zero-prompt current-tab capture in headless mode.
const GPU_CAPTURE_ARGS = [
  '--autoplay-policy=no-user-gesture-required',
  '--auto-accept-this-tab-capture',
  '--enable-usermedia-screen-capturing',
  '--enable-gpu',
  '--ignore-gpu-blocklist',
  ...(process.platform === 'darwin' ? ['--use-gl=angle', '--use-angle=metal'] : []),
];

export async function launchBrowserWithGpuCapture(chromium: BrowserType): Promise<Browser> {
  for (const channel of ['chrome', 'chromium'] as const) {
    try {
      return await chromium.launch({ channel, headless: true, args: GPU_CAPTURE_ARGS });
    } catch {
      // Falls through to next installed Chromium channel or bundled headless shell.
    }
  }
  return chromium.launch({ headless: true, args: GPU_CAPTURE_ARGS });
}
