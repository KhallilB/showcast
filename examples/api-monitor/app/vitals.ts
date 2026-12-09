// ICU-style sweep: each channel redraws left to right, erasing just ahead of the head.
const SWEEP_PERIOD_MS = 4200;
const ERASE_GAP_PX = 16;
const BEAT_PX = 64;
const NOISE_LENGTH = 1024;

type Wave = (sample: number) => number;

function createWaves(random: () => number): Record<string, Wave> {
  const noise = Array.from({ length: NOISE_LENGTH }, () => random() * 2 - 1);
  const noiseAt = (sample: number) =>
    noise[((Math.floor(sample) % NOISE_LENGTH) + NOISE_LENGTH) % NOISE_LENGTH] ?? 0;

  const heartbeat = (sample: number) => {
    const phase = ((sample % BEAT_PX) + BEAT_PX) % BEAT_PX;
    if (phase >= 8 && phase < 15) return 0.08 * Math.sin(((phase - 8) / 7) * Math.PI);
    if (phase >= 20 && phase < 22) return -0.07;
    if (phase >= 22 && phase < 25) return 0.72 * Math.sin(((phase - 22) / 3) * Math.PI);
    if (phase >= 25 && phase < 28) return -0.2 * Math.sin(((phase - 25) / 3) * Math.PI);
    if (phase >= 36 && phase < 47) return 0.15 * Math.sin(((phase - 36) / 11) * Math.PI);
    return 0;
  };

  return {
    rpm: (sample) =>
      0.5 + 0.17 * Math.sin(sample / 23) + 0.08 * Math.sin(sample / 7.3) + noiseAt(sample) * 0.05,
    p95: (sample) => 0.22 + heartbeat(sample) + noiseAt(sample) * 0.015,
    err: (sample) => {
      const blip = Math.floor(sample / 150) % 3 === 1 && sample % 150 > 70 && sample % 150 < 76;
      return (
        0.18 +
        noiseAt(sample) * 0.025 +
        (blip ? 0.28 * Math.sin((((sample % 150) - 70) / 6) * Math.PI) : 0)
      );
    },
  };
}

const CHANNEL_COLORS: Record<string, string> = {
  rpm: '92, 242, 160',
  p95: '255, 181, 71',
  err: '92, 242, 160',
};

export function startVitals(canvases: Iterable<HTMLCanvasElement>, random: () => number) {
  const waves = createWaves(random);
  const channels = [...canvases].map((canvas) => {
    const channel = canvas.closest<HTMLElement>('.channel')?.dataset.channel ?? 'rpm';
    const context = canvas.getContext('2d');
    return { canvas, context, wave: waves[channel] ?? waves.rpm, color: CHANNEL_COLORS[channel] };
  });
  const startMs = performance.now();

  const drawSegment = (
    context: CanvasRenderingContext2D,
    wave: Wave,
    fromX: number,
    toX: number,
    offset: number,
    height: number,
  ) => {
    if (toX <= fromX) return;
    context.beginPath();
    for (let x = fromX; x <= toX; x++) {
      const y = height - 6 - wave(offset + x) * (height - 12);
      if (x === fromX) context.moveTo(x, y);
      else context.lineTo(x, y);
    }
    context.stroke();
  };

  const frame = (now: number) => {
    const elapsed = now - startMs;
    for (const { canvas, context, wave, color } of channels) {
      if (!context || !wave) continue;
      const ratio = window.devicePixelRatio || 1;
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      if (canvas.width !== Math.round(width * ratio)) {
        canvas.width = Math.round(width * ratio);
        canvas.height = Math.round(height * ratio);
      }
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      context.clearRect(0, 0, width, height);
      const cycle = Math.floor(elapsed / SWEEP_PERIOD_MS);
      const headX = Math.floor(((elapsed % SWEEP_PERIOD_MS) / SWEEP_PERIOD_MS) * width);
      context.lineWidth = 1.6;
      context.lineJoin = 'round';

      context.strokeStyle = `rgba(${color}, 0.38)`;
      context.shadowBlur = 0;
      drawSegment(context, wave, headX + ERASE_GAP_PX, width, (cycle - 1) * width, height);

      context.strokeStyle = `rgba(${color}, 0.95)`;
      context.shadowColor = `rgba(${color}, 0.7)`;
      context.shadowBlur = 6;
      drawSegment(context, wave, 0, headX, cycle * width, height);

      const headY = height - 6 - wave(cycle * width + headX) * (height - 12);
      context.fillStyle = `rgb(${color})`;
      context.shadowBlur = 10;
      context.beginPath();
      context.arc(headX, headY, 2.2, 0, Math.PI * 2);
      context.fill();
      context.shadowBlur = 0;
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
