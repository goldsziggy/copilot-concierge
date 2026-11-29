# Distributing and releasing Concierge

Concierge is a native Copilot Agent Plugins 1.0 package distributed via its Git-hosted marketplace (`.github/plugin/marketplace.json`) and a versioned release ZIP. It requires **Node.js 20+** only (no npm dependencies, no Python).

## Local and CI checks

```sh
npm test
npm run validate
npm run package
```

- `npm run validate` verifies `plugin.json`, `package.json`, `.github/plugin/marketplace.json`, both agent profiles, all shipped skills, SOPs, Constitution Articles and local Markdown links.
- `npm run package` runs `validate`, stages only distributable plugin files (`PACKAGE_FILES`), builds a deterministic pure-Node ZIP at `dist/copilot-concierge-<version>.zip` and writes its `.sha256` checksum. It refuses to overwrite an existing archive.
- CI (`.github/workflows/ci.yml`) runs all three commands on Ubuntu and Windows with Node 20 and 22.
- Optional offline CLI catalog check (no model calls or persistent install): `node scripts/check-native-catalog.mjs`.

## Preparing and publishing a release

1. Bump `version` identically in `package.json` and `plugin.json`, sync `.github/plugin/marketplace.json` with `node scripts/validate.mjs --write-catalog`, and update `CHANGELOG.md`.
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
