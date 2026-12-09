import { seededRandom } from './random.ts';

export const SCORE_STYLES = ['warm-house', 'bright-pop', 'tech-pulse', 'lofi', 'ambient'] as const;
export type ScoreStyle = (typeof SCORE_STYLES)[number];

export type ScoreVoice =
  | 'keys'
  | 'pad'
  | 'pluck'
  | 'bass'
  | 'arp'
  | 'bell'
  | 'kick'
  | 'snare'
  | 'clap'
  | 'hat'
  | 'openHat'
  | 'shaker';

export interface ScoreNote {
  voice: ScoreVoice;
  // Seconds from the start of the track.
  start: number;
  length: number;
  // Unused (0) for drum voices.
  midi: number;
  velocity: number;
}

export interface ScoreMix {
  reverb: number;
  delay: number;
  delayBeats: number;
  brightnessHz: number;
  // Ducks pads, bass and keys under every kick, the "pumping" of house and electronic pop.
  sidechain: boolean;
  vinyl: boolean;
}

export interface ScorePlan {
  style: ScoreStyle;
  seed: number;
  bpm: number;
  durationSeconds: number;
  notes: ScoreNote[];
  mix: ScoreMix;
}

export interface ScoreRequest {
  style: ScoreStyle;
  // Each seed is a different variation: key, tempo, progression, patterns and hook.
  seed?: number;
  durationSeconds: number;
}

const MAJOR = [0, 2, 4, 5, 7, 9, 11] as const;
const MINOR = [0, 2, 3, 5, 7, 8, 10] as const;

interface BarContext {
  bar: number;
  isIntro: boolean;
  // Last bar of each 8-bar phrase, where drums fill into the next phrase.
  isFill: boolean;
  melodyOn: boolean;
  // Third bar onward of the main section, for layers that enter later.
  isBuilt: boolean;
  chordTones: number[];
  bassRoot: number;
  variant: number;
  add: (
    voice: ScoreVoice,
    beat: number,
    lengthBeats: number,
    midi?: number,
    velocity?: number,
  ) => void;
  random: () => number;
  beatSeconds: number;
}

interface StyleRecipe {
  tempo: [number, number];
  tonics: number[];
  scale: readonly number[];
  progressions: number[][];
  chordSize: 3 | 4 | 5;
  barsPerChord: 1 | 2;
  introBars: number;
  // Delay of off-beat eighths, in beats.
  swing: number;
  melodyVoice: ScoreVoice;
  mix: ScoreMix;
  playBar: (context: BarContext) => void;
}

const fourOnTheFloor = (context: BarContext) => {
  for (let beat = 0; beat < 4; beat++) context.add('kick', beat, 0.5, 0, 0.95);
};

const clapFill = (context: BarContext, voice: ScoreVoice) => {
  [3, 3.25, 3.5, 3.75].forEach((beat, step) => {
    context.add(voice, beat, 0.25, 0, 0.35 + step * 0.15);
  });
};

const RECIPES: Record<ScoreStyle, StyleRecipe> = {
  'warm-house': {
    tempo: [116, 122],
    tonics: [5, 7, 8, 3],
    scale: MAJOR,
    progressions: [
      [3, 4, 2, 5],
      [1, 4, 0, 5],
      [5, 3, 0, 4],
    ],
    chordSize: 4,
    barsPerChord: 1,
    introBars: 2,
    swing: 0,
    melodyVoice: 'pluck',
    mix: {
      reverb: 0.22,
      delay: 0.25,
      delayBeats: 0.75,
      brightnessHz: 14000,
      sidechain: true,
      vinyl: false,
    },
    playBar(context) {
      const stabs = [
        [0, 1.5, 3],
        [0.5, 2, 2.75],
        [0, 0.75, 2, 2.5, 3.5],
      ][context.variant % 3] ?? [0, 1.5, 3];
      for (const beat of stabs) {
        for (const midi of context.chordTones) {
          context.add('keys', beat, 0.35, midi, context.isIntro ? 0.38 : 0.55);
        }
      }
      for (const midi of context.chordTones) context.add('pad', 0, 4, midi - 12, 0.5);
      if (context.isIntro) {
        if (context.bar === 1)
          for (let step = 0; step < 16; step++) context.add('shaker', step / 4, 0.2, 0, 0.12);
        return;
      }
      fourOnTheFloor(context);
      if (context.isFill) {
        context.add('clap', 1, 0.5, 0, 0.8);
        clapFill(context, 'clap');
      } else {
        context.add('clap', 1, 0.5, 0, 0.8);
        context.add('clap', 3, 0.5, 0, 0.8);
      }
      for (let beat = 0.5; beat < 4; beat++) context.add('openHat', beat, 0.4, 0, 0.45);
      for (let step = 0; step < 16; step++) {
        context.add('shaker', step / 4, 0.2, 0, step % 2 ? 0.22 : 0.12);
      }
      const bassBeats = context.variant % 2 ? [0.5, 1.5, 2.75, 3.5] : [0.5, 1.5, 2.5, 3.5];
      bassBeats.forEach((beat, index) => {
        const octave = context.variant % 2 && index === 2 ? 12 : 0;
        context.add('bass', beat, 0.42, context.bassRoot + octave, 0.85);
      });
    },
  },
  'bright-pop': {
    tempo: [104, 112],
    tonics: [0, 2, 7, 9],
    scale: MAJOR,
    progressions: [
      [0, 4, 5, 3],
      [0, 5, 3, 4],
      [3, 0, 4, 5],
    ],
    chordSize: 3,
    barsPerChord: 1,
    introBars: 2,
    swing: 0,
    melodyVoice: 'bell',
    mix: {
      reverb: 0.18,
      delay: 0.18,
      delayBeats: 0.5,
      brightnessHz: 16000,
      sidechain: false,
      vinyl: false,
    },
    playBar(context) {
      const strums = [
        [0, 1, 1.5, 2.5, 3, 3.5],
        [0, 0.5, 1.5, 2, 3, 3.5],
      ][context.variant % 2] ?? [0, 1, 1.5, 2.5, 3, 3.5];
      const strumGapBeats = 0.012 / context.beatSeconds;
      const strings = [context.bassRoot + 12, ...context.chordTones];
      for (const beat of strums) {
        const isDown = Number.isInteger(beat);
        const ordered = isDown ? strings : [...strings].reverse().slice(0, 3);
        ordered.forEach((midi, string) => {
          context.add('pluck', beat + string * strumGapBeats, 0.9, midi, isDown ? 0.6 : 0.4);
        });
      }
      if (context.isIntro) return;
      for (const midi of context.chordTones) context.add('pad', 0, 4, midi, 0.22);
      context.add('kick', 0, 0.5, 0, 0.95);
      context.add('kick', 2, 0.5, 0, 0.85);
      if (context.variant % 2) context.add('kick', 2.5, 0.5, 0, 0.6);
      if (!context.isFill) context.add('kick', 1.75, 0.5, 0, 0.5);
      context.add('clap', 1, 0.5, 0, 0.75);
      if (context.isFill) clapFill(context, 'snare');
      else context.add('clap', 3, 0.5, 0, 0.75);
      for (let step = 0; step < 8; step++) {
        context.add('shaker', step / 2, 0.25, 0, step % 2 ? 0.26 : 0.14);
      }
      const bassLine: [number, number, number][] = [
        [0, 1, 0],
        [1.5, 0.45, 0],
        [2, 0.75, 0],
        [3, 0.45, 7],
        [3.5, 0.4, 12],
      ];
      for (const [beat, length, interval] of bassLine) {
        context.add('bass', beat, length, context.bassRoot + interval, 0.8);
      }
    },
  },
  'tech-pulse': {
    tempo: [122, 128],
    tonics: [9, 2, 4, 0],
    scale: MINOR,
    progressions: [
      [0, 5, 2, 6],
      [0, 3, 5, 4],
      [0, 6, 5, 6],
    ],
    chordSize: 3,
    barsPerChord: 1,
    introBars: 2,
    swing: 0,
    melodyVoice: 'bell',
    mix: {
      reverb: 0.16,
      delay: 0.3,
      delayBeats: 0.75,
      brightnessHz: 16000,
      sidechain: true,
      vinyl: false,
    },
    playBar(context) {
      const ladder = [...context.chordTones, ...context.chordTones.map((midi) => midi + 12)];
      const orders = [
        [0, 1, 2, 3, 4, 5, 4, 3],
        [0, 2, 1, 3, 2, 4, 3, 5],
        [0, 3, 1, 4, 2, 5, 1, 4],
      ];
      const order = orders[context.variant % 3] ?? orders[0] ?? [];
      for (let step = 0; step < 16; step++) {
        const midi = ladder[order[step % order.length] ?? 0] ?? context.chordTones[0] ?? 60;
        const accent = step % 4 === 0 ? 0.62 : 0.42;
        context.add('arp', step / 4, 0.22, midi, context.isIntro ? accent * 0.6 : accent);
      }
      for (const midi of context.chordTones) context.add('pad', 0, 4, midi - 12, 0.32);
      if (context.isIntro) {
        if (context.bar === 1)
          for (let step = 0; step < 16; step++) context.add('hat', step / 4, 0.1, 0, 0.12);
        return;
      }
      if (context.isFill) {
        for (let beat = 0; beat < 3; beat++) context.add('kick', beat, 0.5, 0, 0.95);
        clapFill(context, 'snare');
      } else {
        fourOnTheFloor(context);
      }
      context.add('clap', 1, 0.5, 0, 0.75);
      if (!context.isFill) context.add('clap', 3, 0.5, 0, 0.75);
      for (let step = 0; step < 16; step++) {
        context.add('hat', step / 4, 0.1, 0, step % 2 ? 0.3 : 0.16);
      }
      if (context.isBuilt) {
        context.add('openHat', 1.5, 0.4, 0, 0.3);
        context.add('openHat', 3.5, 0.4, 0, 0.3);
      }
      for (let beat = 0; beat < 4; beat++) {
        for (const offset of [0.25, 0.5, 0.75]) {
          context.add('bass', beat + offset, 0.2, context.bassRoot, 0.7);
        }
      }
    },
  },
  lofi: {
    tempo: [76, 86],
    tonics: [2, 3, 5, 0],
    scale: MAJOR,
    progressions: [
      [0, 5, 3, 4],
      [1, 4, 0, 5],
      [3, 2, 1, 4],
    ],
    chordSize: 5,
    barsPerChord: 1,
    introBars: 2,
    swing: 0.08,
    melodyVoice: 'bell',
    mix: {
      reverb: 0.22,
      delay: 0.35,
      delayBeats: 0.75,
      brightnessHz: 9000,
      sidechain: false,
      vinyl: true,
    },
    playBar(context) {
      context.chordTones.forEach((midi, voice) => {
        context.add('keys', voice * 0.03, 3.6, midi, 0.5 + context.random() * 0.12);
      });
      if (context.bar % 2 === 1 && !context.isIntro) {
        for (const midi of context.chordTones.slice(1)) context.add('keys', 2.5, 1.2, midi, 0.28);
      }
      if (context.isIntro) return;
      context.add('bass', 0, 1.7, context.bassRoot, 0.85);
      context.add('bass', 2.5, 1.2, context.bassRoot + (context.bar % 4 === 3 ? 7 : 12), 0.6);
      if (context.isBuilt) {
        for (const midi of context.chordTones) context.add('pad', 0, 4, midi - 12, 0.35);
      }
      context.add('kick', 0, 0.5, 0, 0.9);
      context.add('kick', 2, 0.5, 0, 0.75);
      if (context.random() < 0.4) context.add('kick', 2.5, 0.5, 0, 0.45);
      context.add('snare', 1, 0.3, 0, 0.5);
      context.add('snare', 3, 0.3, 0, 0.5);
      if (context.isBuilt) {
        for (let step = 0; step < 8; step++) {
          context.add('hat', step / 2, 0.1, 0, 0.12 + context.random() * 0.1);
        }
      }
    },
  },
  ambient: {
    tempo: [70, 80],
    tonics: [4, 7, 9, 2],
    scale: MAJOR,
    progressions: [
      [0, 3, 5, 4],
      [3, 0, 4, 5],
    ],
    chordSize: 5,
    barsPerChord: 2,
    introBars: 2,
    swing: 0,
    melodyVoice: 'bell',
    mix: {
      reverb: 0.45,
      delay: 0.4,
      delayBeats: 1,
      brightnessHz: 10000,
      sidechain: false,
      vinyl: false,
    },
    playBar(context) {
      if (context.bar % 2 === 0) {
        for (const midi of context.chordTones) context.add('pad', 0, 8, midi, 0.42);
        context.add('bass', 0, 7.5, context.bassRoot, 0.45);
      }
      if (context.isIntro) return;
      [0, 1.5, 3].forEach((beat, index) => {
        const midi = context.chordTones[(index + context.bar) % context.chordTones.length] ?? 64;
        context.add('keys', beat, 2, midi + 12, 0.32);
      });
      for (let step = 0; step < 8; step++)
        context.add('shaker', step / 2, 0.25, 0, step % 2 ? 0.1 : 0.06);
    },
  },
};

/** Arranges an original, loopable backing track as note events; the renderer turns them into audio. */
export function planScore({ style, seed = 0, durationSeconds }: ScoreRequest): ScorePlan {
  const recipe = RECIPES[style];
  if (!recipe)
    throw new Error(`Unknown score style "${style}". Use one of: ${SCORE_STYLES.join(', ')}.`);
  if (!(durationSeconds > 0)) throw new Error('planScore needs a positive durationSeconds.');

  const random = seededRandom(seed * 7919 + SCORE_STYLES.indexOf(style));
  const pick = <T>(items: readonly T[]): T => items[Math.floor(random() * items.length)] as T;
  const [minBpm, maxBpm] = recipe.tempo;
  const bpm = minBpm + Math.round(random() * (maxBpm - minBpm));
  const tonic = pick(recipe.tonics);
  const progression = pick(recipe.progressions);
  const variant = Math.floor(random() * 6);
  const beatSeconds = 60 / bpm;
  const barSeconds = beatSeconds * 4;
  const barCount = Math.ceil(durationSeconds / barSeconds);
  const motif = buildMotif(random);
  const notes: ScoreNote[] = [];

  for (let bar = 0; bar < barCount; bar++) {
    const degree = progression[Math.floor(bar / recipe.barsPerChord) % progression.length] ?? 0;
    const chord = buildChord(recipe.scale, tonic, degree, recipe.chordSize);
    const mainBar = bar - recipe.introBars;
    const barStart = bar * barSeconds;
    const add: BarContext['add'] = (voice, beat, lengthBeats, midi = 0, velocity = 1) => {
      const swung = Number.isInteger(beat * 2) && !Number.isInteger(beat) ? recipe.swing : 0;
      const isDrum = midi === 0;
      const jitter = isDrum ? 0 : (random() - 0.5) * 0.012;
      const start = Math.max(0, barStart + (beat + swung) * beatSeconds + jitter);
      if (start >= durationSeconds) return;
      notes.push({
        voice,
        start,
        length: lengthBeats * beatSeconds,
        midi,
        velocity: Math.min(1, Math.max(0.02, velocity * (0.92 + random() * 0.16))),
      });
    };
    const melodyOn = mainBar >= 4 && (mainBar - 4) % 8 < 6;
    recipe.playBar({
      bar,
      isIntro: mainBar < 0,
      isFill: mainBar >= 0 && mainBar % 8 === 7,
      melodyOn,
      isBuilt: mainBar >= 2,
      chordTones: chord.voiced,
      bassRoot: chord.bassRoot,
      variant,
      add,
      random,
      beatSeconds,
    });
    if (melodyOn) {
      const half = mainBar % 2;
      for (const step of motif.filter((motifStep) => Math.floor(motifStep.beat / 4) === half)) {
        const midi = scaleNote(recipe.scale, tonic, degree + step.degree, tonic <= 5 ? 72 : 60);
        add(recipe.melodyVoice, step.beat % 4, step.lengthBeats, midi, 0.55);
      }
    }
  }

  notes.sort((first, second) => first.start - second.start);
  return { style, seed, bpm, durationSeconds, notes, mix: { ...recipe.mix } };
}

interface MotifStep {
  beat: number;
  lengthBeats: number;
  // Scale steps above the current chord root, so the hook follows the harmony.
  degree: number;
}

// A two-bar hook on the eighth-note grid, leaning on chord tones like a sung line.
function buildMotif(random: () => number): MotifStep[] {
  const rhythms = [
    [0, 1, 1.5, 3, 4.5, 5, 6],
    [0.5, 1, 2, 3.5, 4, 5.5],
    [0, 0.5, 1.5, 2.5, 4, 4.5, 6.5],
  ];
  const rhythm = rhythms[Math.floor(random() * rhythms.length)] ?? rhythms[0] ?? [];
  const contour = [0, 2, 4, 2, 1, 4, 5, 7];
  return rhythm.map((beat, index) => ({
    beat,
    lengthBeats: (rhythm[index + 1] ?? 8) - beat,
    degree: random() < 0.7 ? (contour[index] ?? 0) : Math.floor(random() * 6),
  }));
}

function buildChord(scale: readonly number[], tonic: number, degree: number, size: number) {
  const pitchClasses: number[] = [];
  for (let tone = 0; tone < size; tone++) {
    pitchClasses.push((tonic + (scale[(degree + tone * 2) % 7] ?? 0)) % 12);
  }
  // Five-note chords drop the root so the voicing stays open, as a keyboard player would.
  const voicedClasses = size === 5 ? pitchClasses.slice(1) : pitchClasses;
  const voiced = voicedClasses
    .map((pitchClass) => nearestMidi(pitchClass, 64))
    .sort((a, b) => a - b);
  return { voiced, bassRoot: 36 + (pitchClasses[0] ?? 0) };
}

function nearestMidi(pitchClass: number, center: number): number {
  const below = center - ((((center - pitchClass) % 12) + 12) % 12);
  return center - below <= 6 ? below : below + 12;
}

function scaleNote(scale: readonly number[], tonic: number, degree: number, base: number): number {
  const octave = Math.floor(degree / 7);
  const index = ((degree % 7) + 7) % 7;
  return base + tonic + (scale[index] ?? 0) + octave * 12;
}
