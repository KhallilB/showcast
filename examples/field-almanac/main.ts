import '@fontsource/cinzel/500.css';
import '@fontsource/cinzel/700.css';
import '@fontsource/eb-garamond/400.css';
import '@fontsource/eb-garamond/400-italic.css';
import '@fontsource/eb-garamond/500.css';
import '@fontsource/eb-garamond/600.css';
import './book.css';

import { FIELD_ALMANAC_DATA } from './almanac-data.ts';
import { type AlmanacBookHandle, mountAlmanacBook } from './book-engine.js';
import { CLOUD_LAYERS, type CloudLayerSpec, renderCloudDataUrl } from './clouds.ts';

declare global {
  interface Window {
    __almanacBook?: AlmanacBookHandle | null;
    __almanacSpreadLabel?: string;
  }
}

async function mountCloudImage(
  parentSelector: string,
  className: string,
  spec: CloudLayerSpec,
  cssVariableName: string,
): Promise<void> {
  const container = document.querySelector(parentSelector);
  if (!container) return;
  const color = getComputedStyle(document.documentElement).getPropertyValue(cssVariableName).trim();
  try {
    const objectUrl = await renderCloudDataUrl(spec, color || '#fbfcfb');
    const image = document.createElement('img');
    image.className = className;
    image.src = objectUrl;
    image.alt = '';
    image.setAttribute('aria-hidden', 'true');
    container.appendChild(image);
  } catch {
    // Cloud layers are decorative; the radial sky gradient stands on its own if canvas encoding is unavailable.
  }
}

function bootAlmanacStage(): void {
  const stageEl = document.getElementById('almanac-stage');
  const hostEl = document.getElementById('book-host');
  if (!stageEl || !hostEl) return;

  void mountCloudImage(
    '#mist-back',
    'tome__mist tome__mist--far',
    CLOUD_LAYERS.far,
    '--cloud-dark',
  );
  void mountCloudImage('#mist-back', 'tome__mist', CLOUD_LAYERS.near, '--cloud-light');
  void mountCloudImage('#veil-left', 'tome__veil-cloud', CLOUD_LAYERS.veilLeft, '--cloud-light');
  void mountCloudImage('#veil-right', 'tome__veil-cloud', CLOUD_LAYERS.veilRight, '--cloud-light');

  const bookHandle = mountAlmanacBook(hostEl, {
    data: FIELD_ALMANAC_DATA,
    onReady: () => {
      stageEl.dataset.ready = 'true';
    },
    onOpenChange: (isOpen) => {
      if (isOpen) stageEl.dataset.open = 'true';
      else delete stageEl.dataset.open;
    },
    onSpreadChange: (spreadIndex, label) => {
      stageEl.dataset.spread = String(spreadIndex);
      window.__almanacSpreadLabel = label;
    },
  });

  stageEl.dataset.spread = '0';
  window.__almanacBook = bookHandle;
}

bootAlmanacStage();
