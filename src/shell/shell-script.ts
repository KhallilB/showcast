// In-page implementation of the `window.__showcast` bridge (see bridge.ts), inlined into the shell <script>.
export const SHELL_SCRIPT = `
    const cameraState = { translateX: 0, translateY: 0, scale: 1 };
    const cameraEl = document.getElementById('studio-camera');
    const viewportEl = document.getElementById('studio-viewport');
    const appFrameEl = document.getElementById('studio-app-frame');
    const captionEl = document.getElementById('studio-caption');
    const cursorEl = document.getElementById('studio-cursor');
    const touchEl = document.getElementById('studio-touch');
    const cardEl = document.getElementById('studio-card');
    const urlPillEl = document.getElementById('studio-url-pill');
    const escapeText = (raw) => String(raw ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

    const buildSCurve = (from, to, steps = 64) => {
      const curve = new Float32Array(steps);
      for (let i = 0; i < steps; i += 1) {
        const progress = i / (steps - 1);
        curve[i] = from + (to - from) * (0.5 * (1 - Math.cos(Math.PI * progress)));
      }
      return curve;
    };

    const bytesToBase64 = (bytes) => {
      let binary = '';
      for (let offset = 0; offset < bytes.length; offset += 0x8000) {
        binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
      }
      return btoa(binary);
    };

    const createAudioGraph = async (audioUrl, targetGain) => {
      const audioContext = new AudioContext({ sampleRate: 48000 });
      const destination = audioContext.createMediaStreamDestination();
      const masterGain = audioContext.createGain();
      masterGain.gain.setValueAtTime(0.0, audioContext.currentTime);
      masterGain.connect(destination);

      const response = await fetch(audioUrl);
      const decodedBuffer = await audioContext.decodeAudioData(await response.arrayBuffer());
      const sourceNode = audioContext.createBufferSource();
      sourceNode.buffer = decodedBuffer;
      sourceNode.loop = true;
      sourceNode.connect(masterGain);

      return { audioContext, destination, masterGain, sourceNode, targetGain };
    };

    window.__showcast = {
      markStageReady() { document.body.classList.add('stage-ready'); },
      setUrl(label) { urlPillEl.textContent = label; },
      setCaption(segments, label) {
        captionEl.classList.remove('visible');
        if (!segments || segments.length === 0) return;
        const lineEl = document.createElement('span');
        lineEl.className = 'caption-line';
        let wordIndex = 0;
        for (const word of segments) {
          const host = word.emphasis ? lineEl.appendChild(document.createElement('strong')) : lineEl;
          const wordEl = document.createElement('span');
          wordEl.className = 'caption-word';
          wordEl.style.setProperty('--word', String(wordIndex++));
          wordEl.textContent = word.text;
          host.appendChild(wordEl);
        }
        captionEl.replaceChildren(lineEl);
        if (label) {
          const labelEl = document.createElement('span');
          labelEl.className = 'caption-label';
          labelEl.textContent = label;
          captionEl.prepend(labelEl);
        }
        // Reflow so new words start hidden and rise in, even when a caption replaces another.
        void captionEl.offsetWidth;
        captionEl.classList.add('visible');
      },
      showClosingCard(eyebrow, leadIn, title, commandText, markup) {
        const commandHtml = commandText ? '<span class="card-cmd card-anim-4">' + escapeText(commandText) + '</span>' : '';
        cardEl.innerHTML = markup ||
          '<span class="card-eyebrow card-anim-1">' + escapeText(eyebrow) + '</span>' +
          '<p class="card-sub card-anim-2">' + escapeText(leadIn) + '</p>' +
          '<div class="card-title card-anim-3">' + escapeText(title) + '</div>' + commandHtml;
        cardEl.dataset.card = 'closing';
        cardEl.setAttribute('aria-label', title);
        cardEl.classList.remove('hidden');
      },
      hideCard() { cardEl.classList.add('hidden'); },
      showCursor(visible) { cursorEl.classList.toggle('visible', Boolean(visible)); },
      moveCursor(x, y) {
        cursorEl.classList.add('visible');
        cursorEl.style.transform = 'translate3d(' + x.toFixed(1) + 'px, ' + y.toFixed(1) + 'px, 0)';
      },
      glideCursor(points, frameMs) {
        const place = (point) => window.__showcast.moveCursor(point.x, point.y);
        const last = points[points.length - 1];
        if (points.length < 2) { if (last) place(last); return Promise.resolve(); }
        return new Promise((resolve) => {
          const startMs = performance.now();
          const step = (nowMs) => {
            // rAF timestamps mark the frame start, which can precede startMs; never index below 0.
            const position = Math.max(0, (nowMs - startMs) / frameMs);
            const index = Math.floor(position);
            if (index >= points.length - 1) { place(last); resolve(); return; }
            const from = points[index];
            const to = points[index + 1];
            const blend = position - index;
            place({ x: from.x + (to.x - from.x) * blend, y: from.y + (to.y - from.y) * blend });
            requestAnimationFrame(step);
          };
          place(points[0]);
          requestAnimationFrame(step);
        });
      },
      clickRipple(x, y) {
        const ripple = document.createElement('div');
        ripple.className = 'studio-click-ripple';
        ripple.style.left = Math.round(x) + 'px';
        ripple.style.top = Math.round(y) + 'px';
        document.body.appendChild(ripple);
        setTimeout(() => ripple.remove(), 500);
      },
      touchDown(x, y) {
        window.__showcast.touchMove(x, y);
        touchEl.classList.add('down');
      },
      touchMove(x, y) {
        touchEl.style.left = x.toFixed(1) + 'px';
        touchEl.style.top = y.toFixed(1) + 'px';
      },
      touchUp() {
        touchEl.classList.remove('down');
        window.__showcast.clickRipple(parseFloat(touchEl.style.left), parseFloat(touchEl.style.top));
      },
      applyCamera(translateX, translateY, scale) {
        cameraState.translateX = translateX;
        cameraState.translateY = translateY;
        cameraState.scale = scale;
        cameraEl.style.transform =
          'translate3d(' + translateX.toFixed(1) + 'px, ' + translateY.toFixed(1) + 'px, 0) scale(' + scale + ')';
      },
      getCameraAndViewport() {
        const rect = viewportEl.getBoundingClientRect();
        const layoutWidth = viewportEl.clientWidth || rect.width || 1;
        return {
          viewport: {
            left: rect.left,
            top: rect.top,
            width: rect.width,
            height: rect.height,
            fitScale: rect.width / layoutWidth,
          },
          camera: { ...cameraState },
        };
      },
      resetCamera() {
        cameraState.translateX = 0;
        cameraState.translateY = 0;
        cameraState.scale = 1;
        cameraEl.style.transform = 'translate3d(0px, 0px, 0) scale(1)';
      },
      async startDirectCapture({
        width,
        height,
        fps = 60,
        audioUrl = '',
        audioGain = 0.16,
        videoBitsPerSecond = 6000000,
      }) {
        if (!navigator.mediaDevices || typeof navigator.mediaDevices.getDisplayMedia !== 'function') {
          return { supported: false, reason: 'getDisplayMedia unavailable' };
        }

        await new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(resolve)),
        );

        let displayStream;
        try {
          displayStream = await Promise.race([
            navigator.mediaDevices.getDisplayMedia({
              video: {
                width: { ideal: width, max: width },
                height: { ideal: height, max: height },
                frameRate: { ideal: fps, max: fps },
              },
              audio: false,
              preferCurrentTab: true,
            }),
            new Promise((_, reject) =>
              setTimeout(() => reject(new Error('Direct tab capture timed out')), 2200),
            ),
          ]);
        } catch (error) {
          return { supported: false, reason: String(error) };
        }

        const tracks = [...displayStream.getVideoTracks()];
        let audioGraph = null;
        if (audioUrl) {
          try {
            audioGraph = await createAudioGraph(audioUrl, audioGain);
            tracks.push(...audioGraph.destination.stream.getAudioTracks());
          } catch (error) {
            for (const track of displayStream.getTracks()) track.stop();
            return { supported: false, reason: String(error) };
          }
        }

        const mimeCandidates = audioGraph
          ? [
              'video/mp4;codecs=avc1.640034,mp4a.40.2',
              'video/mp4;codecs=avc1.640033,mp4a.40.2',
              'video/mp4;codecs=avc1.64002A,mp4a.40.2',
              'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
              'video/webm;codecs=vp9,opus',
              'video/webm',
            ]
          : [
              'video/mp4;codecs=avc1.640034',
              'video/mp4;codecs=avc1.640033',
              'video/mp4;codecs=avc1.64002A',
              'video/mp4;codecs=avc1.42E01E',
              'video/webm;codecs=vp9',
              'video/webm',
            ];
        const selectedMime = mimeCandidates.find((mime) => MediaRecorder.isTypeSupported(mime));
        if (!selectedMime) {
          for (const track of displayStream.getTracks()) track.stop();
          if (audioGraph) await audioGraph.audioContext.close();
          return { supported: false, reason: 'No supported MediaRecorder video mimeType' };
        }

        const recorder = new MediaRecorder(new MediaStream(tracks), {
          mimeType: selectedMime,
          videoBitsPerSecond,
          ...(audioGraph ? { audioBitsPerSecond: 160000 } : {}),
        });
        const chunks = [];
        recorder.ondataavailable = (event) => {
          if (event.data.size > 0) chunks.push(event.data);
        };
        const stopped = new Promise((resolve) => {
          recorder.onstop = resolve;
        });

        recorder.start(1000);
        if (audioGraph) {
          const startTime = audioGraph.audioContext.currentTime + 0.08;
          audioGraph.masterGain.gain.setValueCurveAtTime(
            buildSCurve(0.0, audioGain),
            startTime,
            3.5,
          );
          audioGraph.sourceNode.start(startTime);
          window.__studioAudio = audioGraph;
        }

        document.body.classList.add('stage-ready');
        window.__studioDirectCapture = { displayStream, recorder, chunks, stopped, selectedMime };
        return { supported: true, mimeType: selectedMime };
      },
      async stopDirectCapture() {
        const capture = window.__studioDirectCapture;
        if (!capture) return { byteLength: 0, mimeType: '' };

        capture.recorder.stop();
        await capture.stopped;
        for (const track of capture.displayStream.getTracks()) track.stop();

        const activeAudio = window.__studioAudio;
        if (activeAudio) {
          try { activeAudio.sourceNode.stop(); } catch {}
          await activeAudio.audioContext.close().catch(() => {});
          window.__studioAudio = null;
        }

        appFrameEl.src = 'about:blank';
        const recordedBlob = new Blob(capture.chunks, { type: capture.selectedMime });
        window.__studioRecordedBlob = recordedBlob;
        window.__studioDirectCapture = null;
        return { byteLength: recordedBlob.size, mimeType: capture.selectedMime };
      },
      async readDirectCaptureChunk(offset, length) {
        const blob = window.__studioRecordedBlob;
        if (!blob) return '';
        const slice = blob.slice(offset, offset + length);
        const bytes = new Uint8Array(await slice.arrayBuffer());
        return bytesToBase64(bytes);
      },
      async startAudio(audioUrl, targetGain = 0.16) {
        const audioGraph = await createAudioGraph(audioUrl, targetGain);
        const startTime = audioGraph.audioContext.currentTime + 0.15;
        audioGraph.masterGain.gain.setValueCurveAtTime(
          buildSCurve(0.0, targetGain),
          startTime,
          3.5,
        );

        const recorder = new MediaRecorder(audioGraph.destination.stream, {
          mimeType: 'audio/webm;codecs=opus',
          audioBitsPerSecond: 160000,
        });
        const chunks = [];
        recorder.ondataavailable = (event) => { if (event.data.size > 0) chunks.push(event.data); };
        const stopped = new Promise((resolve) => { recorder.onstop = resolve; });
        recorder.start(500);
        audioGraph.sourceNode.start(startTime);
        document.body.classList.add('stage-ready');
        window.__studioAudio = { ...audioGraph, recorder, chunks, stopped };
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
          buildSCurve(currentLevel, 0.0),
          now + 0.02,
          durationSeconds,
        );
      },
      async stopAudio() {
        const activeAudio = window.__studioAudio;
        if (!activeAudio || !activeAudio.recorder) return '';
        activeAudio.recorder.stop();
        await activeAudio.stopped;
        try { activeAudio.sourceNode.stop(); } catch {}
        await activeAudio.audioContext.close();
        window.__studioAudio = null;
        const bytes = new Uint8Array(await new Blob(activeAudio.chunks, { type: 'audio/webm' }).arrayBuffer());
        return bytesToBase64(bytes);
      },
    };
`;
