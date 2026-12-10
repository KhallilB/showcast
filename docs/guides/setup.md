# Setup Guide

Showcast runs on Node.js and uses Playwright's Chromium browser to drive and record your local web app across `720p`, `1080p`, `1440p`, and responsive device breakpoints at up to `60fps`. You don't need paid voiceover API keys, cloud accounts, or a React video bundler.

## 1. Prerequisites

| Requirement | Minimum version | Why you need it |
| --- | --- | --- |
| **Node.js** | `22.6+` (`22.18+` or `24+` runs `.ts` directly) | Runs TypeScript recording scripts with zero extra build tools. |
| **Playwright / Chrome** | `1.48+` | Drives your app across desktop/mobile breakpoints and captures the GPU tab up to `1440p @ 60fps`. |
| **FFmpeg** | `6.0+` | Encodes `.webm` and Safari `.mp4` files. Required for GIF previews on every OS. Otherwise optional on macOS. |

### Video encoding by operating system

- **macOS (zero extra installs):** Showcast captures a single-pass `24`/`30`/`60fps` hardware H.264 `.mp4` directly from Chrome's GPU compositor, indexes it with Apple's `/usr/bin/avconvert` for instant Safari streaming, and exports `.webm` plus keyframe PNGs offline after the take. Installing `brew install ffmpeg` is also supported and speeds up secondary `.webm` transcoding.
- **Linux and Windows:** Install `ffmpeg` on your `PATH` (`sudo apt-get install ffmpeg` or `winget install Gyan.FFmpeg`). Playwright's bundled `ffmpeg` binary omits audio and MP4 encoders, so system `ffmpeg` is required on non-macOS machines and CI runners.

---

## 2. Install as an AI Coding-Agent Skill

If you use Claude Code, Codex, Cursor, or Gemini/Antigravity, install the bundled `showcast` skill so your agent knows how to plan beats, pick resolutions and breakpoints, script `createStudioStage`, and inspect every keyframe before handing you a video.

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

For a published release, install the prebuilt package and the browser:

```bash
npm install -D showcast playwright
npx playwright install chromium
```

For an unreleased revision, install from GitHub. npm builds the library during installation:

```bash
npm install -D github:KhallilB/showcast playwright
npx playwright install chromium
```

If you cloned `showcast` directly to work on the toolkit or run the verification suite, install dependencies and run `npm run check`:

```bash
git clone https://github.com/KhallilB/showcast.git
cd showcast
npm install
npx playwright install chromium
npm run check
```
