import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';

// Bump when the composition changes so cached renders are not reused.
const SCORE_VERSION = 'plot-evening-v1';
const SAMPLE_RATE = 44_100;

export interface ScoreOptions {
  durationSeconds: number;
  // RMS of a reference track, so the stage's audioGain behaves the same as with it.
  referenceTrackPath?: string;
}

/**
 * Renders Plot's original soundtrack (seeded lo-fi: electric piano, bass, brushed drums,
 * bell melody, vinyl) with an OfflineAudioContext and caches the WAV in the temp folder.
 */
export async function renderPlotScore({
  durationSeconds,
  referenceTrackPath,
}: ScoreOptions): Promise<string> {
  const cachePath = path.join(os.tmpdir(), `showcast-${SCORE_VERSION}-${durationSeconds}s.wav`);
  if (fs.existsSync(cachePath)) return cachePath;

  const referenceBase64 = referenceTrackPath
    ? fs.readFileSync(referenceTrackPath).toString('base64')
    : '';
  const browser = await launchAnyChromium();
  try {
    const page = await browser.newPage();
    await page.setContent('<!doctype html><title>score</title>');
    const wavBase64 = await page.evaluate(composeInPage, {
      durationSeconds,
      sampleRate: SAMPLE_RATE,
      referenceBase64,
    });
    fs.writeFileSync(cachePath, Buffer.from(wavBase64, 'base64'));
    return cachePath;
  } finally {
    await browser.close();
  }
}

// Same channel order as the stage: installed Chrome first, then bundled Chromium.
async function launchAnyChromium() {
  for (const channel of ['chrome', 'chromium'] as const) {
    try {
      return await chromium.launch({ channel, headless: true });
    } catch {
      // Try the next channel.
    }
  }
  return chromium.launch({ headless: true });
}

interface ComposeArgs {
  durationSeconds: number;
  sampleRate: number;
  referenceBase64: string;
}

// Runs inside Chromium; must stay self-contained because Playwright serialises it.
async function composeInPage({
  durationSeconds,
  sampleRate,
  referenceBase64,
}: ComposeArgs): Promise<string> {
  let seedState = 0x50107;
  const random = () => {
    seedState = (seedState + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(seedState ^ (seedState >>> 15), seedState | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
  const frequency = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

  const context = new OfflineAudioContext(2, Math.ceil(durationSeconds * sampleRate), sampleRate);
  const beat = 60 / 82;
  const bar = beat * 4;
  const barCount = Math.ceil(durationSeconds / bar);

  const master = context.createGain();
  master.gain.value = 0.9;
  const warmth = context.createBiquadFilter();
  warmth.type = 'lowpass';
  warmth.frequency.value = 8200;
  const glue = context.createDynamicsCompressor();
  glue.threshold.value = -18;
  glue.ratio.value = 3;
  glue.attack.value = 0.02;
  glue.release.value = 0.25;
  master.connect(warmth).connect(glue).connect(context.destination);

  const noiseBuffer = (seconds: number) => {
    const buffer = context.createBuffer(2, Math.ceil(seconds * sampleRate), sampleRate);
    for (let channel = 0; channel < 2; channel++) {
      const data = buffer.getChannelData(channel);
      for (let index = 0; index < data.length; index++) data[index] = random() * 2 - 1;
    }
    return buffer;
  };

  // Small room: exponentially decaying seeded noise as the impulse response.
  const reverb = context.createConvolver();
  const impulse = noiseBuffer(2.4);
  for (let channel = 0; channel < 2; channel++) {
    const data = impulse.getChannelData(channel);
    for (let index = 0; index < data.length; index++) {
      data[index] = (data[index] ?? 0) * Math.exp((-index / sampleRate) * 2.6);
    }
  }
  reverb.buffer = impulse;
  const reverbReturn = context.createGain();
  reverbReturn.gain.value = 0.22;
  reverb.connect(reverbReturn).connect(master);

  const delay = context.createDelay(2);
  delay.delayTime.value = beat * 0.75;
  const feedback = context.createGain();
  feedback.gain.value = 0.32;
  const delayTone = context.createBiquadFilter();
  delayTone.type = 'lowpass';
  delayTone.frequency.value = 3200;
  delay.connect(delayTone).connect(feedback).connect(delay);
  const delayReturn = context.createGain();
  delayReturn.gain.value = 0.35;
  delayTone.connect(delayReturn).connect(master);

  const route = (node: AudioNode, level: number, pan: number, reverbSend = 0, delaySend = 0) => {
    const gain = context.createGain();
    gain.gain.value = level;
    const panner = context.createStereoPanner();
    panner.pan.value = pan;
    node.connect(gain).connect(panner).connect(master);
    if (reverbSend > 0) {
      const send = context.createGain();
      send.gain.value = reverbSend;
      panner.connect(send).connect(reverb);
    }
    if (delaySend > 0) {
      const send = context.createGain();
      send.gain.value = delaySend;
      panner.connect(send).connect(delay);
    }
    return gain;
  };

  const electricPiano = route(context.createGain(), 0.2, -0.12, 0.6);
  const bassBus = route(context.createGain(), 0.34, 0);
  const padBus = route(context.createGain(), 0.07, 0.1, 0.8);
  const drumBus = route(context.createGain(), 0.5, 0, 0.12);
  const bellBus = route(context.createGain(), 0.085, 0.22, 0.5, 0.55);

  const playTone = (
    destination: AudioNode,
    midi: number,
    start: number,
    length: number,
    {
      type = 'sine' as OscillatorType,
      attack = 0.008,
      peak = 1,
      sustain = 0.35,
      cutoff = 2600,
    } = {},
  ) => {
    const oscillator = context.createOscillator();
    oscillator.type = type;
    oscillator.frequency.value = frequency(midi);
    oscillator.detune.value = (random() - 0.5) * 8;
    const tone = context.createBiquadFilter();
    tone.type = 'lowpass';
    tone.frequency.value = cutoff;
    const envelope = context.createGain();
    envelope.gain.setValueAtTime(0, start);
    envelope.gain.linearRampToValueAtTime(peak, start + attack);
    envelope.gain.exponentialRampToValueAtTime(
      Math.max(0.001, peak * sustain),
      start + length * 0.6,
    );
    envelope.gain.exponentialRampToValueAtTime(0.0001, start + length + 0.4);
    oscillator.connect(tone).connect(envelope).connect(destination);
    oscillator.start(start);
    oscillator.stop(start + length + 0.5);
  };

  const pianoNote = (midi: number, start: number, length: number, velocity: number) => {
    playTone(electricPiano, midi, start, length, {
      type: 'triangle',
      peak: velocity,
      cutoff: 2200,
    });
    playTone(electricPiano, midi + 12, start, length * 0.4, {
      peak: velocity * 0.22,
      cutoff: 5000,
    });
  };

  const noiseHit = (
    destination: AudioNode,
    start: number,
    length: number,
    filterType: BiquadFilterType,
    filterFrequency: number,
    peak: number,
  ) => {
    const source = context.createBufferSource();
    source.buffer = noiseBuffer(length + 0.05);
    const filter = context.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.value = filterFrequency;
    const envelope = context.createGain();
    envelope.gain.setValueAtTime(peak, start);
    envelope.gain.exponentialRampToValueAtTime(0.0001, start + length);
    source.connect(filter).connect(envelope).connect(destination);
    source.start(start);
  };

  const kick = (start: number, peak: number) => {
    const oscillator = context.createOscillator();
    oscillator.frequency.setValueAtTime(118, start);
    oscillator.frequency.exponentialRampToValueAtTime(44, start + 0.16);
    const envelope = context.createGain();
    envelope.gain.setValueAtTime(peak, start);
    envelope.gain.exponentialRampToValueAtTime(0.0001, start + 0.42);
    oscillator.connect(envelope).connect(drumBus);
    oscillator.start(start);
    oscillator.stop(start + 0.45);
  };

  // Dmaj9 → Bm9 → Gmaj7 → A9sus4, voiced around middle C for a warm, unhurried loop.
  const progression = [
    { root: 38, voicing: [54, 57, 61, 64] },
    { root: 35, voicing: [54, 57, 61, 62] },
    { root: 43, voicing: [54, 59, 62, 66] },
    { root: 45, voicing: [55, 59, 62, 64] },
  ];
  const pentatonic = [74, 76, 78, 81, 83, 86];
  const swing = beat * 0.08;

  for (let barIndex = 0; barIndex < barCount; barIndex++) {
    const chord = progression[barIndex % progression.length];
    if (!chord) continue;
    const barStart = barIndex * bar + 0.05;
    const isOutro = barIndex >= barCount - 2;

    chord.voicing.forEach((midi, voice) => {
      pianoNote(midi, barStart + voice * 0.022, bar * 0.9, 0.5 + random() * 0.12);
    });
    if (barIndex % 2 === 1 && !isOutro) {
      chord.voicing.slice(1).forEach((midi, voice) => {
        pianoNote(midi, barStart + beat * 2.5 + swing + voice * 0.018, beat * 1.2, 0.28);
      });
    }

    if (barIndex >= 2) {
      playTone(bassBus, chord.root, barStart, beat * 1.7, {
        attack: 0.02,
        sustain: 0.6,
        cutoff: 400,
      });
      playTone(
        bassBus,
        chord.root + (barIndex % 4 === 3 ? 7 : 12),
        barStart + beat * 2.5 + swing,
        beat * 1.2,
        {
          attack: 0.02,
          peak: 0.7,
          sustain: 0.5,
          cutoff: 400,
        },
      );
    }

    if (barIndex >= 4 && !isOutro) {
      for (const midi of chord.voicing) {
        playTone(padBus, midi - 12, barStart, bar, {
          type: 'sawtooth',
          attack: 1.1,
          peak: 0.5,
          sustain: 0.9,
          cutoff: 900,
        });
      }
    }

    if (barIndex >= 2 && !isOutro) {
      kick(barStart, 0.9);
      kick(barStart + beat * 2, 0.75);
      if (random() < 0.4) kick(barStart + beat * 2.5 + swing, 0.45);
      noiseHit(drumBus, barStart + beat, 0.12, 'bandpass', 1900, 0.32);
      noiseHit(drumBus, barStart + beat * 3, 0.12, 'bandpass', 1900, 0.32);
      if (barIndex >= 4) {
        for (let eighth = 0; eighth < 8; eighth++) {
          const offset = eighth * (beat / 2) + (eighth % 2 === 1 ? swing : 0);
          noiseHit(drumBus, barStart + offset, 0.035, 'highpass', 7200, 0.08 + random() * 0.07);
        }
      }
    }

    if (barIndex >= 6 && barIndex < barCount - 1) {
      const noteCount = 2 + Math.floor(random() * 3);
      for (let note = 0; note < noteCount; note++) {
        const step = Math.floor(random() * 8);
        const midi = pentatonic[Math.floor(random() * pentatonic.length)] ?? 78;
        playTone(bellBus, midi, barStart + step * (beat / 2) + (step % 2 ? swing : 0), beat, {
          attack: 0.004,
          sustain: 0.2,
          cutoff: 6000,
        });
      }
    }
  }

  // Vinyl bed: quiet filtered hiss plus seeded crackle pops.
  const hiss = context.createBufferSource();
  hiss.buffer = noiseBuffer(durationSeconds);
  const hissTone = context.createBiquadFilter();
  hissTone.type = 'bandpass';
  hissTone.frequency.value = 3000;
  hissTone.Q.value = 0.4;
  hiss.connect(hissTone).connect(route(context.createGain(), 0.012, 0));
  hiss.start(0);
  const crackleBus = route(context.createGain(), 0.06, 0);
  for (let time = 0.2; time < durationSeconds; time += 0.05 + random() * 0.35) {
    noiseHit(crackleBus, time, 0.008, 'highpass', 2500, 0.3 + random() * 0.7);
  }

  const rendered = await context.startRendering();

  const rms = (buffer: AudioBuffer) => {
    let sum = 0;
    let count = 0;
    for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
      const data = buffer.getChannelData(channel);
      for (let index = 0; index < data.length; index += 4) {
        sum += (data[index] ?? 0) ** 2;
        count += 1;
      }
    }
    return Math.sqrt(sum / Math.max(1, count));
  };

  let targetRms = 0.12;
  if (referenceBase64) {
    const bytes = Uint8Array.from(atob(referenceBase64), (char) => char.charCodeAt(0));
    const reference = await new AudioContext().decodeAudioData(bytes.buffer);
    targetRms = rms(reference);
  }
  let peak = 0;
  for (let channel = 0; channel < 2; channel++) {
    for (const sample of rendered.getChannelData(channel)) peak = Math.max(peak, Math.abs(sample));
  }
  const gain = Math.min(targetRms / Math.max(1e-6, rms(rendered)), 0.97 / Math.max(1e-6, peak));

  const frameCount = rendered.length;
  const wav = new DataView(new ArrayBuffer(44 + frameCount * 4));
  const writeText = (offset: number, text: string) => {
    for (let index = 0; index < text.length; index++)
      wav.setUint8(offset + index, text.charCodeAt(index));
  };
  writeText(0, 'RIFF');
  wav.setUint32(4, 36 + frameCount * 4, true);
  writeText(8, 'WAVE');
  writeText(12, 'fmt ');
  wav.setUint32(16, 16, true);
  wav.setUint16(20, 1, true);
  wav.setUint16(22, 2, true);
  wav.setUint32(24, sampleRate, true);
  wav.setUint32(28, sampleRate * 4, true);
  wav.setUint16(32, 4, true);
  wav.setUint16(34, 16, true);
  writeText(36, 'data');
  wav.setUint32(40, frameCount * 4, true);
  const left = rendered.getChannelData(0);
  const right = rendered.getChannelData(1);
  for (let frame = 0; frame < frameCount; frame++) {
    const offset = 44 + frame * 4;
    wav.setInt16(offset, Math.max(-1, Math.min(1, (left[frame] ?? 0) * gain)) * 32767, true);
    wav.setInt16(offset + 2, Math.max(-1, Math.min(1, (right[frame] ?? 0) * gain)) * 32767, true);
  }

  const wavBytes = new Uint8Array(wav.buffer);
  let binary = '';
  for (let offset = 0; offset < wavBytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...wavBytes.subarray(offset, offset + 0x8000));
  }
  return btoa(binary);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const repoRoot = path.resolve(import.meta.dirname, '../..');
  const scorePath = await renderPlotScore({
    durationSeconds: 48,
    referenceTrackPath: path.join(repoRoot, 'skills/showcast/assets/city-sunshine-cc0.mp3'),
  });
  console.log(`Plot score rendered to ${scorePath}`);
}
