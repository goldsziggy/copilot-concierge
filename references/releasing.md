# Distributing and releasing Concierge

Concierge ships native plugins for both GitHub Copilot (Agent Plugins 1.0 via `.github/plugin/marketplace.json` and `dist/copilot-concierge-<version>.zip`) and Google Antigravity (`antigravity/` and `dist/concierge-antigravity-<version>.zip`). It requires **Node.js 20+** only (no npm dependencies, no Python).

## Local and CI checks

```sh
npm test
npm run validate
npm run package
```

- `npm run sync:antigravity` copies the 8 shared skills, logo asset, and package version from the repository root into `antigravity/`.
- `npm run validate` verifies `plugin.json`, `package.json`, `.github/plugin/marketplace.json`, the Copilot `concierge` profile, all 10 shipped skills, SOPs, Constitution Articles, local Markdown links, and the complete `antigravity/` plugin (including manifest schema, verified tool names, agent boundaries, and shared-skill sync).
- `npm run package` runs `validate`, stages only distributable plugin files, and builds deterministic pure-Node ZIPs + `.sha256` checksums at `dist/copilot-concierge-<version>.zip` and `dist/concierge-antigravity-<version>.zip`. It refuses to overwrite existing archives.
- CI (`.github/workflows/ci.yml`) runs all three commands on Ubuntu, macOS and Windows with Node 20 and 22.
- Optional local host checks (no model calls or persistent install): `node scripts/check-native-catalog.mjs` (Copilot CLI) and `agy plugin validate --strict ./antigravity` (Antigravity CLI).

## Preparing and publishing a release

1. Bump `version` identically in `package.json` and `plugin.json`, sync `.github/plugin/marketplace.json` with `node scripts/validate.mjs --write-catalog`, sync `antigravity/` with `npm run sync:antigravity`, and update `CHANGELOG.md`.
2. Run `npm test`, `npm run validate`, and `npm run package`, and inspect the built ZIP and checksum.
3. Merge to `main`, create and push an annotated tag `v<version>`:
   ```sh
   git tag -a v<version> -m "Concierge <version>"
   git push origin v<version>
   ```
4. Dispatch `.github/workflows/release.yml` for that tag (`draft: true` to review first). The workflow runs `node scripts/release-check.mjs --tag v<version>`, tests, validates, packages, verifies checksums (`--artifacts`), and creates the GitHub Release attaching the ZIP and `.sha256` file.

Optional public listing in `github/awesome-copilot` is separate and requires its external-plugin intake and maintainer review.

## Pinned GitHub Actions

| Action | Release | Pinned commit |
| --- | --- | --- |
| checkout | v7.0.1 | `3d3c42e5aac5ba805825da76410c181273ba90b1` |
| setup-node | v7.1.0 | `949feb2413d6458794dcd2491c4babbbce0c15c1` |
| upload-artifact | v7.0.2 | `cf430e030ddbb5b0abf93d22962f4752f3646cd9` |
