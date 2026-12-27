# Distributing and releasing zstack

zstack ships native plugins for both GitHub Copilot (Agent Plugins 1.0 via `.github/plugin/marketplace.json` and `dist/ziggy-<version>.zip` + `dist/game-director-<version>.zip`) and Google Antigravity (`antigravity/` / `dist/ziggy-antigravity-<version>.zip` + `plugins/game-director/antigravity/` / `dist/game-director-antigravity-<version>.zip`). It requires **Node.js 20+** only (no npm dependencies, no Python).

## Local and CI checks

```sh
npm test
npm run validate
npm run package
```

- `npm run sync:antigravity` copies the 9 shared skills (including the `ziggy` skill-based entry point), logo asset (`assets/ziggy-logo.png`), and package version from the repository root into `antigravity/`, and syncs zstack's 10 operational core skills + `game-director` skill entry point + 12 game-dev skills and version across `plugins/game-director/` (Copilot & Antigravity).
- `npm run validate` verifies `plugin.json`, `package.json`, `.github/plugin/marketplace.json`, the Copilot `ziggy` profile, all 11 shipped core skills (including `skills/ziggy/SKILL.md`), SOPs, Constitution Articles, local Markdown links, the `antigravity/` plugin, and the companion `plugins/game-director/` plugin (23 skills across Copilot & Antigravity).
- `npm run package` runs `validate`, stages only distributable plugin files, and builds deterministic pure-Node ZIPs + `.sha256` checksums at `dist/ziggy-<version>.zip`, `dist/ziggy-antigravity-<version>.zip`, `dist/game-director-<version>.zip`, and `dist/game-director-antigravity-<version>.zip`. It refuses to overwrite existing archives.
- CI (`.github/workflows/ci.yml`) runs all three commands on Ubuntu, macOS and Windows with Node 20 and 22.
- Optional local host checks (no model calls or persistent install): `node scripts/check-native-catalog.mjs` (Copilot CLI) and `agy plugin validate --strict ./antigravity` (Antigravity CLI).

## Preparing and publishing a release

1. Bump `version` identically in `package.json`, `plugin.json`, `antigravity/plugin.json`, `plugins/game-director/plugin.json`, and `plugins/game-director/antigravity/plugin.json`, sync `.github/plugin/marketplace.json` with `node scripts/validate.mjs --write-catalog`, sync plugins with `npm run sync:antigravity`, and update `CHANGELOG.md`.
2. Run `npm test`, `npm run validate`, and `npm run package`, and inspect the built ZIPs and checksums.
3. Merge to `main`, create and push an annotated tag `v<version>`:
   ```sh
   git tag -a v<version> -m "zstack <version>"
   git push origin v<version>
   ```
4. Dispatch `.github/workflows/release.yml` for that tag (`draft: true` to review first, or `draft: false` to publish directly). The workflow runs `node scripts/release-check.mjs --tag v<version>`, tests, validates, packages, verifies checksums (`--artifacts`), and creates the GitHub Release attaching all four ZIPs and `.sha256` files.

Optional public listing in `github/awesome-copilot` is separate and requires its external-plugin intake and maintainer review.

## Pinned GitHub Actions

| Action | Release | Pinned commit |
| --- | --- | --- |
| checkout | v7.0.1 | `3d3c42e5aac5ba805825da76410c181273ba90b1` |
| setup-node | v7.1.0 | `949feb2413d6458794dcd2491c4babbbce0c15c1` |
| upload-artifact | v7.0.2 | `cf430e030ddbb5b0abf93d22962f4752f3646cd9` |
