# Contributing to Showcast

Thanks for helping improve Showcast. Keeping the core small and zero-dependency makes it reliable across projects and AI coding agents.

## Local Workflow

1. Requires **Node.js 22.6+** (Node 22.18+ or 24+ runs `.ts` scripts directly).
2. Install development dependencies and Playwright Chromium:

```bash
npm install
npx playwright install chromium
```

3. Prove behavior changes with a failing test first (`test/unit/<module>.test.ts` for pure logic and FFmpeg probing, `test/smoke/*.test.ts` for Playwright capture behavior), then make the smallest clean TypeScript fix.
4. Format and run the full check suite before opening a pull request:

```bash
npm run format
npm run check
```

## Guidelines

- **Zero runtime dependencies:** Keep `"dependencies": {}` in `package.json`. Put test, build, and example-only packages in `"devDependencies"`.
- **Pure core:** Files in `src/domain/` and `src/shell/` cannot import `node:*`, `playwright`, or `src/runtime/`, and `src/domain/` cannot import `src/shell/`. Biome checks this automatically during `npm run lint`. See `AGENTS.md` for where new code goes.
- **Clean TypeScript & comments:** Use descriptive variable names and keep files focused. Add a short 1–3 line comment only when a constraint or browser quirk isn't obvious from the code itself.
- **Skill parity:** When adding or changing a `StudioStage` method, update `docs/guides/usage.md` and `skills/showcast/SKILL.md` in the same change.

## Publish a prebuilt npm release

For the first release, run `npm ci` and `npm run check` from the release checkout. Pack the build and test it from a temporary consumer project with Node 24:

```bash
archive=$(npm pack --ignore-scripts --silent)
(
  set -e
  consumer=$(mktemp -d)
  trap 'rm -rf "$consumer"' EXIT
  cp test/consumer/* "$consumer/"
  npm --prefix "$consumer" install-test "$PWD/$archive"
)
```

After the test passes, publish that archive from an authenticated npm account with `npm publish "./$archive" --access public`.

In the package's npm settings, add GitHub Actions as a trusted publisher for `KhallilB/showcast`, workflow `release.yml`, with direct publishing enabled. For subsequent versions, update the manifest and lockfile, then publish a GitHub Release tagged `v<version>`. CI installs the packed archive into a fresh project. The release job publishes those exact bytes after all checks pass. Prereleases use the `next` npm tag.
