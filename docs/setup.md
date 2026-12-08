# Setup Guide

Walkthrough Studio runs on Node.js and uses Playwright's Chromium browser to drive and record your local web app. You don't need paid voiceover API keys, cloud accounts, or a React video bundler.

## 1. Prerequisites

| Requirement | Minimum version | Why you need it |
| --- | --- | --- |
| **Node.js** | `22.6+` (`22.18+` or `24+` runs `.ts` directly) | Runs TypeScript recording scripts with zero extra build tools. |
| **Playwright Chromium** | `1.48+` | Drives your app at `2×` Retina resolution and captures the stage. |
| **FFmpeg** *(Linux / Windows only)* | `6.0+` | Encodes `.webm` and Safari `.mp4` files. Optional on macOS. |

### Video encoding by operating system

- **macOS (zero extra installs):** If you haven't installed `ffmpeg`, Walkthrough Studio falls back to Chrome's built-in `MediaRecorder` and Apple's `/usr/bin/avconvert` tool so Safari `.mp4` streaming works out of the box. Installing `brew install ffmpeg` is still supported and uses two-pass `libvpx-vp9` and `libx264` encoding automatically.
- **Linux and Windows:** Install `ffmpeg` on your `PATH` (`sudo apt-get install ffmpeg` or `winget install Gyan.FFmpeg`). Playwright's bundled `ffmpeg` binary omits audio and MP4 encoders, so system `ffmpeg` is required on non-macOS machines.

---

## 2. Install as an AI Coding-Agent Skill

If you use Claude Code, Codex, Cursor, or Gemini/Antigravity, install the bundled `walkthrough-studio` skill so your agent knows how to plan beats, script `createStudioStage`, and inspect every keyframe before handing you a video.

Install with the Skills CLI:

```bash
npx skills add KhallilB/walkthrough-studio
```

Or clone the repository and symlink the skill folder directly into your local agent directory:

```bash
git clone https://github.com/KhallilB/walkthrough-studio.git
ln -s "$PWD/walkthrough-studio/skills/walkthrough-studio" ~/.claude/skills/walkthrough-studio
ln -s "$PWD/walkthrough-studio/skills/walkthrough-studio" ~/.codex/skills/walkthrough-studio
```

---

## 3. Use in Your Own Repository

Add `walkthrough-studio` and `playwright` as development dependencies in the project you want to record, then make sure Chromium is installed:

```bash
npm install -D github:KhallilB/walkthrough-studio playwright
npx playwright install chromium
```

If you cloned `walkthrough-studio` directly to try the included 3D Coastal Field Almanac demo, install dependencies and run the demo script:

```bash
git clone https://github.com/KhallilB/walkthrough-studio.git
cd walkthrough-studio
npm install
npx playwright install chromium
npm run demo
```

That builds the standalone 3D book app, records a full `1600×900` walkthrough with music and captions, and writes `walkthrough.webm`, `walkthrough.mp4`, `walkthrough.vtt`, `demo-script.md`, and `keyframes/*.png` into `examples/field-almanac/output/`.
