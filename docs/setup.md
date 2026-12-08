# Setup Guide

Showcast runs on Node.js and uses Playwright's Chromium browser to drive and record your local web app at `60fps`. You don't need paid voiceover API keys, cloud accounts, or a React video bundler.

## 1. Prerequisites

| Requirement | Minimum version | Why you need it |
| --- | --- | --- |
| **Node.js** | `22.6+` (`22.18+` or `24+` runs `.ts` directly) | Runs TypeScript recording scripts with zero extra build tools. |
| **Playwright / Chrome** | `1.48+` | Drives your app at `2×` Retina resolution and captures the GPU tab at `60fps`. |
| **FFmpeg** *(Linux / Windows only)* | `6.0+` | Encodes `.webm` and Safari `.mp4` files. Optional on macOS. |

### Video encoding by operating system

- **macOS (zero extra installs):** Showcast captures a single-pass `60fps` hardware H.264 `.mp4` directly from Chrome's GPU compositor, indexes it with Apple's `/usr/bin/avconvert` for instant Safari streaming, and exports `.webm` plus keyframe PNGs offline after the take. Installing `brew install ffmpeg` is also supported and speeds up secondary `.webm` transcoding.
- **Linux and Windows:** Install `ffmpeg` on your `PATH` (`sudo apt-get install ffmpeg` or `winget install Gyan.FFmpeg`). Playwright's bundled `ffmpeg` binary omits audio and MP4 encoders, so system `ffmpeg` is required on non-macOS machines and CI runners.

---

## 2. Install as an AI Coding-Agent Skill

If you use Claude Code, Codex, Cursor, or Gemini/Antigravity, install the bundled `showcast` skill so your agent knows how to plan beats, script `createStudioStage`, and inspect every keyframe before handing you a video.

Install with the Skills CLI:

```bash
npx skills add KhallilB/showcast
```

Or clone the repository and symlink the skill folder directly into your local agent directory:

```bash
git clone https://github.com/KhallilB/showcast.git
ln -s "$PWD/showcast/skills/showcast" ~/.claude/skills/showcast
ln -s "$PWD/showcast/skills/showcast" ~/.codex/skills/showcast
```

---

## 3. Use in Your Own Repository

Add `showcast` and `playwright` as development dependencies in the project you want to record, then make sure Chromium is installed:

```bash
npm install -D github:KhallilB/showcast playwright
npx playwright install chromium
```

If you cloned `showcast` directly to try the included 3D Coastal Field Almanac demo, install dependencies and run the demo script:

```bash
git clone https://github.com/KhallilB/showcast.git
cd showcast
npm install
npx playwright install chromium
npm run demo
```

That builds the standalone 3D book app, records a full `60fps` `1600×900` walkthrough with music and captions, and writes `walkthrough.mp4`, `walkthrough.webm`, `walkthrough.vtt`, `demo-script.md`, and `keyframes/*.png` into `examples/field-almanac/output/`.
