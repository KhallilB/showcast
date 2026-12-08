# Contributing to Walkthrough Studio

Thanks for helping improve Walkthrough Studio. Keeping the core small and zero-dependency makes it reliable across projects and AI coding agents.

## Local Workflow

1. Requires **Node.js 22.6+** (Node 22.18+ or 24+ runs `.ts` scripts directly).
2. Install development dependencies and Playwright Chromium:

```bash
npm install
npx playwright install chromium
```

3. Prove behavior changes with a failing test first (`test/*.test.ts` for pure domain/FFmpeg logic, `test/smoke/*.test.ts` for Playwright capture behavior), then make the smallest clean TypeScript fix.
4. Format and run the full check suite before opening a pull request:

```bash
npm run format
npm run check
```

## Guidelines

- **Zero runtime dependencies:** Keep `"dependencies": {}` in `package.json`. Put test, build, and example-only packages in `"devDependencies"`.
- **Pure domain core:** Files in `src/domain/` cannot import `node:*`, `playwright`, or `src/runtime/`. Biome checks this automatically during `npm run lint`.
- **Clean TypeScript & comments:** Use descriptive variable names and keep files focused (under 350 lines). Add a short 1–3 line comment only when a constraint or browser quirk isn't obvious from the code itself.
- **Skill parity:** When adding or changing a `StudioStage` method, update `docs/usage-guide.md` and `skills/walkthrough-studio/SKILL.md` in the same change.
