import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Browser } from 'playwright-core';
import type { ScorePlan, ScoreRequest } from '../../domain/score.ts';
import { planScore } from '../../domain/score.ts';

// Bump when synthesis changes so cached renders are not reused.
const RENDER_VERSION = 'v1';
const SAMPLE_RATE = 44_100;
// RMS of typical bundled production-music beds, so audioGain behaves the same with either.
const TARGET_RMS = 0.15;

/** Renders a generated score to a cached WAV with the browser's OfflineAudioContext. */
export async function renderScoreToFile(
  browser: Browser,
  request: ScoreRequest,
  directory = os.tmpdir(),
): Promise<string> {
  const plan = planScore(request);
  const fileName = `showcast-score-${RENDER_VERSION}-${plan.style}-${plan.seed}-${plan.durationSeconds}s.wav`;
  const filePath = path.join(directory, fileName);
  if (fs.existsSync(filePath)) return filePath;

  const page = await browser.newPage();
  try {
    await page.setContent('<!doctype html><title>score</title>');
    const wavBase64 = await page.evaluate(synthesizeInPage, {
      plan,
      sampleRate: SAMPLE_RATE,
      targetRms: TARGET_RMS,
    });
    fs.writeFileSync(filePath, Buffer.from(wavBase64, 'base64'));
    return filePath;
  } finally {
    await page.context().close();
  }
}

interface SynthesizeArgs {
  plan: ScorePlan;
  sampleRate: number;
  targetRms: number;
}

// Runs inside Chromium; must stay self-contained because Playwright serialises it.
async function synthesizeInPage({ plan, sampleRate, targetRms }: SynthesizeArgs): Promise<string> {
  let seedState = (plan.seed * 0x9e3779b1 + 0x5c0e) >>> 0;
  const random = () => {
    seedState = (seedState + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(seedState ^ (seedState >>> 15), seedState | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
  const frequency = (midi: number) => 440 * 2 ** ((midi - 69) / 12);
  const beatSeconds = 60 / plan.bpm;
  const context = new OfflineAudioContext(
    2,
    Math.ceil(plan.durationSeconds * sampleRate),
    sampleRate,
  );

  const master = context.createGain();
  const tone = context.createBiquadFilter();
  tone.type = 'lowpass';
  tone.frequency.value = plan.mix.brightnessHz;
  const glue = context.createDynamicsCompressor();
  glue.threshold.value = -16;
  glue.ratio.value = 3;
  glue.attack.value = 0.015;
  glue.release.value = 0.2;
  master.connect(tone).connect(glue).connect(context.destination);

  const noise = context.createBuffer(2, sampleRate * 2, sampleRate);
  for (let channel = 0; channel < 2; channel++) {
    const data = noise.getChannelData(channel);
    for (let index = 0; index < data.length; index++) data[index] = random() * 2 - 1;
  }

  const reverb = context.createConvolver();
  const impulse = context.createBuffer(2, Math.ceil(sampleRate * 2.6), sampleRate);
  for (let channel = 0; channel < 2; channel++) {
    const data = impulse.getChannelData(channel);
    for (let index = 0; index < data.length; index++) {
      data[index] = (random() * 2 - 1) * Math.exp((-index / sampleRate) * 2.4);
    }
  }
  reverb.buffer = impulse;
  const reverbReturn = context.createGain();
  reverbReturn.gain.value = plan.mix.reverb;
  reverb.connect(reverbReturn).connect(master);

  const delay = context.createDelay(4);
  delay.delayTime.value = Math.min(3.9, beatSeconds * plan.mix.delayBeats);
  const feedback = context.createGain();
  feedback.gain.value = 0.3;
  const delayTone = context.createBiquadFilter();
  delayTone.type = 'lowpass';
  delayTone.frequency.value = 3400;
  delay.connect(delayTone).connect(feedback).connect(delay);
  const delayReturn = context.createGain();
  delayReturn.gain.value = plan.mix.delay;
  delayTone.connect(delayReturn).connect(master);

  // Ducked under each kick when the style asks for sidechain pumping.
  const pump = context.createGain();
  pump.connect(master);

  const bus = (
    level: number,
    pan: number,
    reverbSend: number,
    delaySend: number,
    pumped: boolean,
  ) => {
    const input = context.createGain();
    input.gain.value = level;
    const panner = context.createStereoPanner();
    panner.pan.value = pan;
    input.connect(panner).connect(pumped && plan.mix.sidechain ? pump : master);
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
    return input;
  };

  const buses = {
    keys: bus(0.2, -0.15, 0.5, 0.1, true),
    pad: bus(0.09, 0, 0.8, 0, true),
    pluck: bus(0.32, -0.2, 0.35, 0.25, false),
    bass: bus(0.24, 0, 0, 0, true),
    arp: bus(0.16, 0.12, 0.25, 0.5, true),
    bell: bus(0.14, 0.25, 0.5, 0.6, false),
    kick: bus(0.7, 0, 0, 0, false),
    snare: bus(0.4, 0.03, 0.25, 0, false),
    clap: bus(0.42, -0.03, 0.3, 0, false),
    hat: bus(0.3, 0.22, 0, 0, false),
    openHat: bus(0.22, 0.15, 0.1, 0, false),
    shaker: bus(0.28, -0.28, 0.1, 0, false),
  };

  const envelope = (start: number, peak: number, attack: number, decayTo: number, end: number) => {
    const gain = context.createGain();
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(peak, start + attack);
    gain.gain.exponentialRampToValueAtTime(
      Math.max(0.0001, decayTo),
      Math.max(start + attack + 0.01, end),
    );
    gain.gain.exponentialRampToValueAtTime(0.0001, end + 0.25);
    return gain;
  };

  const oscillator = (
    type: OscillatorType,
    hz: number,
    start: number,
    stop: number,
    detune = 0,
  ) => {
    const node = context.createOscillator();
    node.type = type;
    node.frequency.value = hz;
    node.detune.value = detune;
    node.start(start);
    node.stop(stop);
    return node;
  };

  const noiseBurst = (
    destination: AudioNode,
    start: number,
    decaySeconds: number,
    filterType: BiquadFilterType,
    filterHz: number,
    peak: number,
    q = 0.8,
  ) => {
    const source = context.createBufferSource();
    source.buffer = noise;
    const filter = context.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.value = filterHz;
    filter.Q.value = q;
    const gain = context.createGain();
    gain.gain.setValueAtTime(peak, start);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + decaySeconds);
    source.connect(filter).connect(gain).connect(destination);
    source.start(start, random() * 1.5);
    source.stop(start + decaySeconds + 0.02);
  };

  // FM pair: a decaying modulation index gives tine pianos and bells their bright attack.
  const fmVoice = (
    destination: AudioNode,
    hz: number,
    start: number,
    length: number,
    velocity: number,
    ratio: number,
    index: number,
    decaySeconds: number,
  ) => {
    const stop = start + length + 0.4;
    const carrier = oscillator('sine', hz, start, stop);
    const modulator = oscillator('sine', hz * ratio, start, stop);
    const depth = context.createGain();
    depth.gain.setValueAtTime(hz * index * velocity, start);
    depth.gain.exponentialRampToValueAtTime(hz * 0.15 + 0.01, start + decaySeconds);
    modulator.connect(depth).connect(carrier.frequency);
    const amp = envelope(start, velocity, 0.004, velocity * 0.3, start + Math.max(0.05, length));
    carrier.connect(amp).connect(destination);
  };

  const pluckCache = new Map<number, AudioBuffer>();
  // Karplus–Strong string; playbackRate corrects the integer period so chords stay in tune.
  const pluck = (midi: number, start: number, length: number, velocity: number) => {
    const hz = frequency(midi);
    const period = Math.max(2, Math.floor(sampleRate / hz));
    let buffer = pluckCache.get(midi);
    if (!buffer) {
      buffer = context.createBuffer(1, Math.ceil(sampleRate * 1.8), sampleRate);
      const data = buffer.getChannelData(0);
      const ring = new Float32Array(period);
      for (let index = 0; index < period; index++) ring[index] = random() * 2 - 1;
      let cursor = 0;
      for (let index = 0; index < data.length; index++) {
        const next = (cursor + 1) % period;
        const value = ring[cursor] ?? 0;
        ring[cursor] = 0.4985 * (value + (ring[next] ?? 0));
        data[index] = value;
        cursor = next;
      }
      pluckCache.set(midi, buffer);
    }
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = hz / (sampleRate / (period + 0.5));
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 2200 + velocity * 4200;
    const gain = context.createGain();
    gain.gain.setValueAtTime(velocity, start);
    gain.gain.setTargetAtTime(0.0001, start + Math.max(0.1, length), 0.08);
    source.connect(filter).connect(gain).connect(buses.pluck);
    source.start(start);
    source.stop(start + Math.min(1.8, length + 0.6));
  };

  for (const note of plan.notes) {
    const { start, length, velocity, midi } = note;
    const hz = frequency(midi);
    switch (note.voice) {
      case 'keys':
        fmVoice(buses.keys, hz, start, length, velocity, 1, 2.4, 0.6);
        break;
      case 'bell':
        fmVoice(buses.bell, hz, start, Math.max(length, 1.2), velocity, 3.5, 3.2, 0.9);
        break;
      case 'pad': {
        const stop = start + length + 0.9;
        const filter = context.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = 1800;
        const amp = envelope(
          start,
          velocity,
          Math.min(0.6, length / 3),
          velocity * 0.85,
          start + length,
        );
        oscillator('sawtooth', hz, start, stop, -8).connect(filter);
        oscillator('sawtooth', hz, start, stop, 8).connect(filter);
        filter.connect(amp).connect(buses.pad);
        break;
      }
      case 'pluck':
        pluck(midi, start, length, velocity);
        break;
      case 'bass': {
        const stop = start + length + 0.3;
        const filter = context.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = 650;
        const amp = envelope(start, velocity, 0.006, velocity * 0.7, start + length);
        oscillator('sine', hz, start, stop).connect(amp);
        oscillator('triangle', hz, start, stop).connect(filter).connect(amp);
        amp.connect(buses.bass);
        break;
      }
      case 'arp': {
        const filter = context.createBiquadFilter();
        filter.type = 'lowpass';
        filter.Q.value = 5;
        filter.frequency.setValueAtTime(900 + 5200 * velocity, start);
        filter.frequency.exponentialRampToValueAtTime(520, start + 0.18);
        const amp = envelope(start, velocity, 0.002, 0.001, start + length + 0.05);
        oscillator('sawtooth', hz, start, start + length + 0.35)
          .connect(filter)
          .connect(amp);
        amp.connect(buses.arp);
        break;
      }
      case 'kick': {
        const body = oscillator('sine', 160, start, start + 0.45);
        body.frequency.setValueAtTime(160, start);
        body.frequency.exponentialRampToValueAtTime(48, start + 0.11);
        const amp = context.createGain();
        amp.gain.setValueAtTime(velocity, start);
        amp.gain.exponentialRampToValueAtTime(0.0001, start + 0.42);
        body.connect(amp).connect(buses.kick);
        noiseBurst(buses.kick, start, 0.012, 'highpass', 3000, velocity * 0.25);
        if (plan.mix.sidechain) {
          pump.gain.setValueAtTime(0.32, start);
          pump.gain.setTargetAtTime(1, start + 0.02, 0.085);
        }
        break;
      }
      case 'snare': {
        noiseBurst(buses.snare, start, 0.18, 'bandpass', 1900, velocity);
        const body = oscillator('triangle', 190, start, start + 0.12);
        const amp = context.createGain();
        amp.gain.setValueAtTime(velocity * 0.6, start);
        amp.gain.exponentialRampToValueAtTime(0.0001, start + 0.1);
        body.connect(amp).connect(buses.snare);
        break;
      }
      case 'clap':
        for (const offset of [0, 0.011, 0.022]) {
          noiseBurst(buses.clap, start + offset, 0.025, 'bandpass', 1300, velocity, 1.2);
        }
        noiseBurst(buses.clap, start + 0.03, 0.17, 'bandpass', 1250, velocity * 0.7, 1.2);
        break;
      case 'hat':
        noiseBurst(buses.hat, start, 0.055, 'highpass', 7000, velocity);
        break;
      case 'openHat':
        noiseBurst(buses.openHat, start, 0.3, 'highpass', 6500, velocity);
        break;
      case 'shaker':
        noiseBurst(buses.shaker, start, 0.06, 'bandpass', 7000, velocity, 1.5);
        break;
    }
  }

  if (plan.mix.vinyl) {
    const hissBus = bus(0.012, 0, 0, 0, false);
    const hiss = context.createBufferSource();
    hiss.buffer = noise;
    hiss.loop = true;
    const hissTone = context.createBiquadFilter();
    hissTone.type = 'bandpass';
    hissTone.frequency.value = 3000;
    hissTone.Q.value = 0.4;
    hiss.connect(hissTone).connect(hissBus);
    hiss.start(0);
    const crackle = bus(0.06, 0, 0, 0, false);
    for (let time = 0.2; time < plan.durationSeconds; time += 0.05 + random() * 0.35) {
      noiseBurst(crackle, time, 0.008, 'highpass', 2500, 0.3 + random() * 0.7);
    }
  }

  const rendered = await context.startRendering();
  const left = rendered.getChannelData(0);
  const right = rendered.getChannelData(1);
  let sumSquares = 0;
  let peak = 0;
  for (let index = 0; index < left.length; index++) {
    const l = left[index] ?? 0;
    const r = right[index] ?? 0;
    sumSquares += l * l + r * r;
    peak = Math.max(peak, Math.abs(l), Math.abs(r));
  }
  const rms = Math.sqrt(sumSquares / Math.max(1, left.length * 2));
  const gain = Math.min(targetRms / Math.max(1e-6, rms), 0.97 / Math.max(1e-6, peak));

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
  for (let frame = 0; frame < frameCount; frame++) {
    const offset = 44 + frame * 4;
    wav.setInt16(offset, Math.max(-1, Math.min(1, (left[frame] ?? 0) * gain)) * 32767, true);
    wav.setInt16(offset + 2, Math.max(-1, Math.min(1, (right[frame] ?? 0) * gain)) * 32767, true);
  }

  const bytes = new Uint8Array(wav.buffer);
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  }
  return btoa(binary);
}
