export interface CloudLayerSpec {
  tile: number;
  tiles: 1 | 2;
  fade?: 'left' | 'right';
  height: number;
  frequency: string;
  seed: number;
  cover: string;
}

export const CLOUD_LAYERS = {
  far: {
    tile: 480,
    tiles: 2,
    height: 360,
    frequency: '0.0078 0.0195',
    seed: 11,
    cover: '3.2 0 0 0 -1.3',
  },
  near: {
    tile: 480,
    tiles: 2,
    height: 360,
    frequency: '0.0126 0.033',
    seed: 4,
    cover: '3 0 0 0 -1.35',
  },
  veilLeft: {
    tile: 360,
    tiles: 1,
    fade: 'right',
    height: 360,
    frequency: '0.0096 0.027',
    seed: 23,
    cover: '3 0 0 0 -1.45',
  },
  veilRight: {
    tile: 360,
    tiles: 1,
    fade: 'left',
    height: 360,
    frequency: '0.0096 0.027',
    seed: 31,
    cover: '3 0 0 0 -1.45',
  },
} satisfies Record<string, CloudLayerSpec>;

function buildCloudSvg(spec: CloudLayerSpec, color: string): string {
  const { tile, height } = spec;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${tile * spec.tiles}" height="${height}">` +
    `<filter id="cloud" x="0" y="0" width="100%" height="100%" primitiveUnits="userSpaceOnUse">` +
    `<feTurbulence x="0" y="0" width="${tile}" height="${height}" type="fractalNoise" ` +
    `baseFrequency="${spec.frequency}" numOctaves="4" seed="${spec.seed}" stitchTiles="stitch"/>` +
    `<feTile result="noise"/>` +
    `<feColorMatrix in="noise" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  ${spec.cover}" result="cloud"/>` +
    `<feFlood flood-color="${color}"/>` +
    `<feComposite in2="cloud" operator="in"/>` +
    `</filter>` +
    `<rect width="100%" height="100%" filter="url(#cloud)"/>` +
    `</svg>`
  );
}

// Bakes each procedural SVG turbulence layer into a lightweight bitmap once so CSS compositor drifts cost zero CPU.
export async function renderCloudDataUrl(spec: CloudLayerSpec, color: string): Promise<string> {
  const svgImage = new Image();
  svgImage.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(buildCloudSvg(spec, color))}`;
  await svgImage.decode();

  const canvas = document.createElement('canvas');
  canvas.width = spec.tile * spec.tiles;
  canvas.height = spec.height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('2D canvas unavailable for cloud layer');
  context.drawImage(svgImage, 0, 0);

  if (spec.fade) {
    const width = canvas.width;
    const gradient =
      spec.fade === 'right'
        ? context.createLinearGradient(0, 0, width, 0)
        : context.createLinearGradient(width, 0, 0, 0);
    gradient.addColorStop(0.55, 'black');
    gradient.addColorStop(1, 'transparent');
    context.globalCompositeOperation = 'destination-in';
    context.fillStyle = gradient;
    context.fillRect(0, 0, width, canvas.height);
  }

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve));
  if (!blob) throw new Error('Failed to encode cloud texture');
  return URL.createObjectURL(blob);
}
