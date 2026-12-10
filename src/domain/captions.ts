import { formatAspectRatio } from './presets.ts';
import type { NarrationCue, ScriptMarkdownOptions } from './types.ts';

export function formatVttTimestamp(milliseconds: number): string {
  const clampedMs = Math.max(0, Math.round(milliseconds));
  const hours = Math.floor(clampedMs / 3_600_000);
  const minutes = Math.floor((clampedMs % 3_600_000) / 60_000);
  const seconds = Math.floor((clampedMs % 60_000) / 1000);
  const remainderMs = clampedMs % 1000;

  return (
    `${String(hours).padStart(2, '0')}:` +
    `${String(minutes).padStart(2, '0')}:` +
    `${String(seconds).padStart(2, '0')}.` +
    `${String(remainderMs).padStart(3, '0')}`
  );
}

export interface CaptionSegment {
  text: string;
  emphasis: boolean;
}

// Adult subtitle reading speed; a faster `pace` never shortens a caption below this.
export const CAPTION_READING_CPS = 17;
const MIN_CAPTION_MS = 1200;
const LABEL_GLANCE_MS = 400;
const EMPHASIS_PATTERN = /\*\*([^*]+)\*\*/g;

// Word rise timing, shared by the shell CSS so keyframes wait exactly as long as the reveal.
export const CAPTION_REVEAL_DELAY_MS = 110;
export const CAPTION_WORD_STAGGER_MS = 32;
export const CAPTION_WORD_RISE_MS = 260;

export function parseCaptionEmphasis(text: string): CaptionSegment[] {
  const segments: CaptionSegment[] = [];
  let cursor = 0;
  for (const match of text.matchAll(EMPHASIS_PATTERN)) {
    if (match.index > cursor) {
      segments.push({ text: text.slice(cursor, match.index), emphasis: false });
    }
    segments.push({ text: match[1] ?? '', emphasis: true });
    cursor = match.index + match[0].length;
  }
  if (cursor < text.length) segments.push({ text: text.slice(cursor), emphasis: false });
  return segments;
}

// One entry per word, split after each space, in the order the shell reveals them.
export function parseCaptionWords(text: string): CaptionSegment[] {
  return parseCaptionEmphasis(text).flatMap(({ text: part, emphasis }) =>
    part.split(/(?<= )/).map((word) => ({ text: word, emphasis })),
  );
}

export function captionRevealMs(text: string): number {
  const wordCount = parseCaptionWords(text).length;
  return (
    CAPTION_REVEAL_DELAY_MS +
    Math.max(0, wordCount - 1) * CAPTION_WORD_STAGGER_MS +
    CAPTION_WORD_RISE_MS
  );
}

export function captionPlainText(text: string): string {
  return parseCaptionEmphasis(text)
    .map((segment) => segment.text)
    .join('');
}

export function captionReadingMs(text: string, label?: string): number {
  const readMs = Math.round((captionPlainText(text).length / CAPTION_READING_CPS) * 1000);
  return Math.max(MIN_CAPTION_MS, readMs) + (label ? LABEL_GLANCE_MS : 0);
}

const escapeVttText = (text: string) =>
  text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

function formatVttCueText({ text, label }: NarrationCue): string {
  const line = parseCaptionEmphasis(text)
    .map(({ text: part, emphasis }) =>
      emphasis ? `<b>${escapeVttText(part)}</b>` : escapeVttText(part),
    )
    .join('');
  return label ? `${escapeVttText(label)}\n${line}` : line;
}

export function renderWebVtt(cues: NarrationCue[]): string {
  const lines = ['WEBVTT', ''];
  for (const cue of cues) {
    lines.push(`${formatVttTimestamp(cue.beginMs)} --> ${formatVttTimestamp(cue.endMs)}`);
    lines.push(formatVttCueText(cue));
    lines.push('');
  }
  return lines.join('\n');
}

function formatMinuteSecondClock(milliseconds: number): string {
  const totalSeconds = Math.max(0, Math.round(milliseconds / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

export function renderScriptMarkdown({
  title,
  width,
  height,
  aspectRatioLabel,
  appWidth,
  appHeight,
  fps,
  speed,
  cues,
  musicCredit = null,
  baseName = 'walkthrough',
  format = 'both',
  durationMs = cues.at(-1)?.endMs ?? 0,
}: ScriptMarkdownOptions): string {
  const videoFiles = (format === 'both' ? ['webm', 'mp4'] : [format])
    .map((extension) => `\`${baseName}.${extension}\``)
    .join(' + ');
  const durationSeconds = Math.round(durationMs / 1000);
  const ratio = aspectRatioLabel ?? formatAspectRatio(width, height);
  const rateDetail = fps ? ` @ \`${fps}fps\`` : '';
  const speedDetail = speed && speed !== 1 ? ` (\`${speed}×\` pace)` : '';
  const hasDistinctViewport =
    appWidth !== undefined &&
    appHeight !== undefined &&
    (appWidth !== width || appHeight !== height);

  const lines = [
    `# ${title}`,
    '',
    `- Resolution: \`${width}×${height}\` (${ratio} studio stage)${rateDetail}${speedDetail}`,
    ...(hasDistinctViewport ? [`- App Breakpoint: \`${appWidth}×${appHeight}\``] : []),
    `- Duration: ~${durationSeconds}s`,
    `- Video: ${videoFiles}`,
    `- Captions: \`${baseName}.vtt\``,
    ...(musicCredit ? [`- Music: ${musicCredit}`] : []),
    '',
    '| Timestamp | Narration |',
    '| --- | --- |',
    ...cues.map(
      (cue) =>
        `| \`${formatMinuteSecondClock(cue.beginMs)}–${formatMinuteSecondClock(cue.endMs)}\` | ${cue.label ? `*${cue.label}* · ` : ''}${cue.text} |`,
    ),
    '',
  ];
  return lines.join('\n');
}
