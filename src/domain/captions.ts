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

export function renderWebVtt(cues: NarrationCue[]): string {
  const lines = ['WEBVTT', ''];
  for (const cue of cues) {
    lines.push(`${formatVttTimestamp(cue.beginMs)} --> ${formatVttTimestamp(cue.endMs)}`);
    lines.push(cue.text);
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
  durationMs = cues.at(-1)?.endMs ?? 0,
}: ScriptMarkdownOptions): string {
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
    `- Video: \`${baseName}.webm\` + \`${baseName}.mp4\``,
    `- Captions: \`${baseName}.vtt\``,
    ...(musicCredit ? [`- Music: ${musicCredit}`] : []),
    '',
    '| Timestamp | Narration |',
    '| --- | --- |',
    ...cues.map(
      (cue) =>
        `| \`${formatMinuteSecondClock(cue.beginMs)}–${formatMinuteSecondClock(cue.endMs)}\` | ${cue.text} |`,
    ),
    '',
  ];
  return lines.join('\n');
}
