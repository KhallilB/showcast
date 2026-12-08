import type { StudioHostHtmlOptions } from './types.ts';

function escapeHtml(value = ''): string {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

/**
 * Builds the persistent outer Studio HTML shell hosting the target app inside an iframe.
 * Reserves a dedicated 108px lower cinema bar so 2-line captions never overlap application UI.
 */
export function buildStudioHostHtml({
  appUrl,
  urlLabel = appUrl,
  openingCard = null,
  theme = {},
}: StudioHostHtmlOptions): string {
  const accentColor = theme.accentColor ?? '#818cf8';
  const windowBackground = theme.windowBackground ?? '#f8fafc';
  const canvasBackground =
    theme.canvasBackground ??
    'radial-gradient(125% 100% at 20% 12%, #1e1b4b 0%, #0f172a 55%, #070b14 100%)';
  const cardBackground =
    theme.cardBackground ??
    'radial-gradient(110% 100% at 50% 25%, #1e1b4b 0%, #0b1120 68%, #070a12 100%)';

  const cardHiddenAttr = openingCard ? '' : ' class="hidden"';
  const openingCardMarkup = openingCard
    ? `<span class="card-eyebrow card-anim-1">${escapeHtml(openingCard.eyebrow)}</span>` +
      `<div class="card-title card-anim-2">${escapeHtml(openingCard.title)}</div>` +
      `<p class="card-sub card-anim-3">${escapeHtml(openingCard.subtitle).replaceAll('\n', '<br/>')}</p>`
    : '';

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Walkthrough Studio</title>
  <style>
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      width: 100vw;
      height: 100vh;
      overflow: hidden;
      background: ${canvasBackground};
      font-family: -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", sans-serif;
    }
    #studio-stage {
      position: fixed;
      inset: 0;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 16px 20px 108px;
    }
    #studio-window {
      position: relative;
      width: 100%;
      height: 100%;
      border-radius: 14px;
      overflow: hidden;
      background: ${windowBackground};
      box-shadow: 0 28px 72px rgba(0, 0, 0, 0.6), 0 0 0 1px rgba(255, 255, 255, 0.14);
      display: flex;
      flex-direction: column;
    }
    #studio-chrome {
      height: 30px;
      flex: 0 0 30px;
      background: linear-gradient(180deg, #1e2230 0%, #161925 100%);
      border-bottom: 1px solid rgba(255, 255, 255, 0.08);
      display: flex;
      align-items: center;
      padding: 0 14px;
      gap: 7px;
      user-select: none;
      z-index: 20;
    }
    .studio-traffic-dot { width: 10px; height: 10px; border-radius: 999px; }
    .studio-traffic-dot.red { background: #ff5f57; }
    .studio-traffic-dot.yellow { background: #febc2e; }
    .studio-traffic-dot.green { background: #28c840; }
    #studio-url-pill {
      margin: 0 auto;
      font: 500 11.5px/1 ui-monospace, SFMono-Regular, Menlo, monospace;
      color: rgba(226, 232, 240, 0.78);
      background: rgba(255, 255, 255, 0.06);
      padding: 4px 16px;
      border-radius: 999px;
    }
    #studio-viewport {
      position: relative;
      flex: 1 1 auto;
      overflow: hidden;
      background: ${windowBackground};
    }
    #studio-camera {
      width: 100%;
      height: 100%;
      transform-origin: 0 0;
      transition: transform 520ms cubic-bezier(0.25, 1, 0.5, 1);
      will-change: transform;
    }
    #studio-app-frame {
      width: 100%;
      height: 100%;
      border: 0;
      display: block;
      background: ${windowBackground};
    }
    #studio-caption {
      position: fixed;
      left: 50%;
      bottom: 16px;
      transform: translateX(-50%) translateY(6px);
      z-index: 99990;
      max-width: 82%;
      min-width: 480px;
      padding: 14px 28px;
      border-radius: 14px;
      background: rgba(9, 13, 24, 0.96);
      border: 1.5px solid rgba(165, 180, 252, 0.45);
      box-shadow: 0 14px 36px rgba(0, 0, 0, 0.6);
      color: #ffffff;
      font: 600 21px/1.35 -apple-system, BlinkMacSystemFont, "Inter", sans-serif;
      letter-spacing: -0.015em;
      text-align: center;
      opacity: 0;
      transition: opacity 260ms ease, transform 260ms cubic-bezier(0.25, 1, 0.5, 1);
      pointer-events: none;
      text-wrap: balance;
    }
    #studio-caption.visible {
      opacity: 1;
      transform: translateX(-50%) translateY(0);
    }
    #studio-cursor {
      position: fixed;
      top: 0;
      left: 0;
      width: 30px;
      height: 30px;
      z-index: 99999;
      pointer-events: none;
      transform: translate(780px, 440px);
      opacity: 0;
      transition: transform 400ms cubic-bezier(0.25, 1, 0.5, 1), opacity 220ms ease;
      filter: drop-shadow(0 4px 8px rgba(0, 0, 0, 0.42));
    }
    #studio-cursor.visible { opacity: 1; }
    .studio-click-ripple {
      position: fixed;
      width: 16px;
      height: 16px;
      margin-left: -8px;
      margin-top: -8px;
      border-radius: 999px;
      border: 2.5px solid ${accentColor};
      background: rgba(129, 140, 248, 0.25);
      z-index: 99998;
      pointer-events: none;
      animation: studio-ripple 480ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
    }
    @keyframes studio-ripple {
      0% { transform: scale(0.45); opacity: 0.95; }
      100% { transform: scale(3.2); opacity: 0; }
    }
    #studio-card {
      position: fixed;
      inset: 0;
      z-index: 99995;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 18px;
      padding: 40px;
      text-align: center;
      overflow: hidden;
      background: ${cardBackground};
      color: #f8fafc;
      opacity: 1;
      transform: scale(1);
      pointer-events: none;
      transition: opacity 640ms cubic-bezier(0.16, 1, 0.3, 1), transform 640ms cubic-bezier(0.16, 1, 0.3, 1);
    }
    #studio-card.hidden { opacity: 0; transform: scale(1.035); }
    @keyframes studio-card-rise {
      0% { opacity: 0; transform: translateY(18px) scale(0.97); }
      100% { opacity: 1; transform: translateY(0) scale(1); }
    }
    #studio-card .card-anim-1 { opacity: 0; animation: studio-card-rise 560ms cubic-bezier(0.16, 1, 0.3, 1) 120ms forwards; }
    #studio-card .card-anim-2 { opacity: 0; animation: studio-card-rise 640ms cubic-bezier(0.16, 1, 0.3, 1) 280ms forwards; }
    #studio-card .card-anim-3 { opacity: 0; animation: studio-card-rise 640ms cubic-bezier(0.16, 1, 0.3, 1) 460ms forwards; }
    #studio-card .card-anim-4 { opacity: 0; animation: studio-card-rise 560ms cubic-bezier(0.16, 1, 0.3, 1) 660ms forwards; }
    #studio-card .card-eyebrow {
      font: 600 13px/1 ui-monospace, SFMono-Regular, Menlo, monospace;
      letter-spacing: 0.14em;
      text-transform: uppercase;
      color: #a5b4fc;
      padding: 7px 16px;
      border-radius: 999px;
      border: 1px solid rgba(165, 180, 252, 0.35);
      background: rgba(99, 102, 241, 0.16);
    }
    #studio-card .card-title {
      margin: 0;
      font-size: 62px;
      font-weight: 700;
      letter-spacing: -0.04em;
      line-height: 1.05;
      color: #ffffff;
    }
    #studio-card .card-sub {
      margin: 0;
      max-width: 760px;
      font-size: 24px;
      line-height: 1.4;
      color: #cbd5e1;
    }
    #studio-card .card-cmd {
      display: inline-block;
      margin-top: 10px;
      padding: 10px 22px;
      border-radius: 10px;
      background: rgba(15, 23, 42, 0.88);
      border: 1px solid rgba(165, 180, 252, 0.45);
      font: 600 18px/1 ui-monospace, SFMono-Regular, Menlo, monospace;
      color: #e0e7ff;
    }
  </style>
</head>
<body>
  <div id="studio-stage">
    <div id="studio-window">
      <div id="studio-chrome">
        <span class="studio-traffic-dot red"></span>
        <span class="studio-traffic-dot yellow"></span>
        <span class="studio-traffic-dot green"></span>
        <span id="studio-url-pill">${escapeHtml(urlLabel)}</span>
      </div>
      <div id="studio-viewport">
        <div id="studio-camera">
          <iframe id="studio-app-frame" src="${escapeHtml(appUrl)}" title="Application"></iframe>
        </div>
      </div>
    </div>
  </div>
  <div id="studio-caption"></div>
  <div id="studio-cursor">
    <svg viewBox="0 0 24 24" width="30" height="30" fill="none">
      <path d="M4.5 2.5L19.5 11.2L12.6 13.1L9.4 20.5L4.5 2.5Z" fill="#0f172a" stroke="#ffffff" stroke-width="1.8" stroke-linejoin="round"/>
    </svg>
  </div>
  <div id="studio-card"${cardHiddenAttr}>${openingCardMarkup}</div>
  <script>
    const cameraState = { translateX: 0, translateY: 0, scale: 1 };
    const cameraEl = document.getElementById('studio-camera');
    const viewportEl = document.getElementById('studio-viewport');
    const captionEl = document.getElementById('studio-caption');
    const cursorEl = document.getElementById('studio-cursor');
    const cardEl = document.getElementById('studio-card');
    const urlPillEl = document.getElementById('studio-url-pill');
    const escapeText = (raw) => String(raw ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

    window.__walkthroughStudio = {
      setUrl(label) { urlPillEl.textContent = label; },
      setCaption(text) {
        if (!text) { captionEl.classList.remove('visible'); return; }
        captionEl.textContent = text;
        captionEl.classList.add('visible');
      },
      showClosingCard(eyebrow, leadIn, title, commandText) {
        const commandHtml = commandText ? '<span class="card-cmd card-anim-4">' + escapeText(commandText) + '</span>' : '';
        cardEl.innerHTML =
          '<span class="card-eyebrow card-anim-1">' + escapeText(eyebrow) + '</span>' +
          '<p class="card-sub card-anim-2">' + escapeText(leadIn) + '</p>' +
          '<div class="card-title card-anim-3">' + escapeText(title) + '</div>' + commandHtml;
        cardEl.classList.remove('hidden');
      },
      hideCard() { cardEl.classList.add('hidden'); },
      showCursor(visible) { cursorEl.classList.toggle('visible', Boolean(visible)); },
      moveCursor(x, y) {
        cursorEl.classList.add('visible');
        cursorEl.style.transform = 'translate(' + Math.round(x) + 'px, ' + Math.round(y) + 'px)';
      },
      clickRipple(x, y) {
        const ripple = document.createElement('div');
        ripple.className = 'studio-click-ripple';
        ripple.style.left = Math.round(x) + 'px';
        ripple.style.top = Math.round(y) + 'px';
        document.body.appendChild(ripple);
        setTimeout(() => ripple.remove(), 500);
      },
      applyCamera(translateX, translateY, scale) {
        cameraState.translateX = translateX;
        cameraState.translateY = translateY;
        cameraState.scale = scale;
        cameraEl.style.transform =
          'translate(' + translateX.toFixed(1) + 'px, ' + translateY.toFixed(1) + 'px) scale(' + scale + ')';
      },
      getCameraAndViewport() {
        const rect = viewportEl.getBoundingClientRect();
        return {
          viewport: { left: rect.left, top: rect.top, width: rect.width, height: rect.height },
          camera: { ...cameraState },
        };
      },
      resetCamera() {
        cameraState.translateX = 0;
        cameraState.translateY = 0;
        cameraState.scale = 1;
        cameraEl.style.transform = 'translate(0px, 0px) scale(1)';
      },
      async startAudio(audioUrl, targetGain = 0.16) {
        const audioContext = new AudioContext({ sampleRate: 48000 });
        const destination = audioContext.createMediaStreamDestination();
        const masterGain = audioContext.createGain();
        const buildSCurve = (from, to, steps = 64) => {
          const curve = new Float32Array(steps);
          for (let i = 0; i < steps; i += 1) {
            const progress = i / (steps - 1);
            curve[i] = from + (to - from) * (0.5 * (1 - Math.cos(Math.PI * progress)));
          }
          return curve;
        };
        const startTime = audioContext.currentTime + 0.15;
        masterGain.gain.setValueAtTime(0.0, audioContext.currentTime);
        masterGain.gain.setValueCurveAtTime(buildSCurve(0.0, targetGain), startTime, 3.5);
        masterGain.connect(destination);

        const response = await fetch(audioUrl);
        const decodedBuffer = await audioContext.decodeAudioData(await response.arrayBuffer());
        const sourceNode = audioContext.createBufferSource();
        sourceNode.buffer = decodedBuffer;
        sourceNode.loop = true;
        sourceNode.connect(masterGain);

        const recorder = new MediaRecorder(destination.stream, {
          mimeType: 'audio/webm;codecs=opus',
          audioBitsPerSecond: 160000,
        });
        const chunks = [];
        recorder.ondataavailable = (event) => { if (event.data.size > 0) chunks.push(event.data); };
        const stopped = new Promise((resolve) => { recorder.onstop = resolve; });
        recorder.start(500);
        sourceNode.start(startTime);
        window.__studioAudio = { audioContext, masterGain, sourceNode, recorder, chunks, stopped, buildSCurve, targetGain };
      },
      fadeOutAudio(durationSeconds = 3.5) {
        const activeAudio = window.__studioAudio;
        if (!activeAudio) return;
        const now = activeAudio.audioContext.currentTime;
        const currentLevel = Math.max(
          0.0001,
          Math.min(activeAudio.targetGain, activeAudio.masterGain.gain.value || activeAudio.targetGain),
        );
        activeAudio.masterGain.gain.cancelScheduledValues(now);
        activeAudio.masterGain.gain.setValueAtTime(currentLevel, now);
        activeAudio.masterGain.gain.setValueCurveAtTime(
          activeAudio.buildSCurve(currentLevel, 0.0),
          now + 0.02,
          durationSeconds,
        );
      },
      async stopAudio() {
        const activeAudio = window.__studioAudio;
        if (!activeAudio) return '';
        activeAudio.recorder.stop();
        await activeAudio.stopped;
        try { activeAudio.sourceNode.stop(); } catch {}
        await activeAudio.audioContext.close();
        const bytes = new Uint8Array(await new Blob(activeAudio.chunks, { type: 'audio/webm' }).arrayBuffer());
        let binary = '';
        for (let offset = 0; offset < bytes.length; offset += 0x8000) {
          binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
        }
        return btoa(binary);
      },
    };
  </script>
</body>
</html>`;
}
