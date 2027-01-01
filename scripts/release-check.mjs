#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { realpathSync } from 'node:fs';
import { access, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const localStatePaths = [
  '.zstack/project-notes.md',
  '.zstack/memory.json',
  '.config/zstack/memory.json',
];

export function assertNoTrackedLocalState(root) {
  const tracked = execFileSync('git', ['ls-files', '-z', '--', ...localStatePaths], {
    cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
  }).split('\0').filter(Boolean);
  if (tracked.length) {
    throw new Error(`Private local state must not be tracked for release: ${tracked.join(', ')}. Untrack the file without deleting the local copy before releasing.`);
  }
}

async function exists(file) { try { await access(file); return true; } catch { return false; } }

async function verifyArchiveChecksum(root, relativeArchive) {
  const sha256 = createHash('sha256').update(await readFile(path.join(root, relativeArchive))).digest('hex');
  const checksum = await readFile(path.join(root, `${relativeArchive}.sha256`), 'utf8');
  if (checksum !== `${sha256}  ${path.basename(relativeArchive)}\n`) {
    throw new Error(`Release ZIP checksum does not match its SHA-256 file: ${relativeArchive}`);
  }
  return sha256;
}

function isEntrypoint(url, argv1 = process.argv[1]) {
  if (!argv1) return false;
  try { return realpathSync(fileURLToPath(url)) === realpathSync(path.resolve(argv1)); }
  catch { return fileURLToPath(url) === path.resolve(argv1); }
}

if (isEntrypoint(import.meta.url)) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const args = process.argv.slice(2);
  const semver = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*)(?:\.(?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*))*))?(?:\+([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/;
  const git = (...parameters) => execFileSync('git', parameters, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

  try {
    let tag;
    let artifacts = false;
    for (let i = 0; i < args.length; i++) {
      if (args[i] === '--tag' && tag === undefined && args[i + 1]) tag = args[++i];
      else if (args[i] === '--artifacts' && !artifacts) artifacts = true;
      else throw new Error('Usage: node scripts/release-check.mjs --tag v<version> [--artifacts]');
    }
    if (!tag) throw new Error('An existing --tag v<version> is required; this check never creates tags');

    const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
    const plugin = JSON.parse(await readFile(path.join(root, 'plugin.json'), 'utf8'));
    if (pkg.name !== 'zstack' || plugin.name !== 'ziggy' || pkg.version !== plugin.version) {
      throw new Error('package.json (zstack) and plugin.json (ziggy) must have valid zstack identity and matching version');
    }
    if (typeof pkg.version !== 'string' || !semver.test(pkg.version) || tag !== `v${pkg.version}`) {
      throw new Error('Tag must be v followed by the exact valid SemVer in package.json and plugin.json');
    }
    assertNoTrackedLocalState(root);
    const agyManifestPath = path.join(root, 'antigravity/plugin.json');
    if (artifacts || await exists(agyManifestPath)) {
      const agy = JSON.parse(await readFile(agyManifestPath, 'utf8'));
      if (agy.name !== 'ziggy' || agy.version !== pkg.version) {
        throw new Error('antigravity/plugin.json must declare name ziggy and match package.json version');
      }
    }
    const gdManifestPath = path.join(root, 'plugins/game-director/plugin.json');
    const gdAgyManifestPath = path.join(root, 'plugins/game-director/antigravity/plugin.json');
    const hasGameDirector = await exists(gdManifestPath);
    if (hasGameDirector) {
      const gd = JSON.parse(await readFile(gdManifestPath, 'utf8'));
      const gdAgy = JSON.parse(await readFile(gdAgyManifestPath, 'utf8'));
      if (gd.name !== 'game-director' || gd.version !== pkg.version) {
        throw new Error('plugins/game-director/plugin.json must declare name game-director and match package.json version');
      }
      if (gdAgy.name !== 'game-director' || gdAgy.version !== pkg.version) {
        throw new Error('plugins/game-director/antigravity/plugin.json must declare name game-director and match package.json version');
      }
    }
    const grokManifestPath = path.join(root, 'grok/plugin.json');
    const hasGrok = await exists(grokManifestPath);
    if (hasGrok) {
      const grok = JSON.parse(await readFile(grokManifestPath, 'utf8'));
      if (grok.name !== 'zstack-gamestudio' || grok.version !== pkg.version) {
        throw new Error('grok/plugin.json must declare name zstack-gamestudio and match package.json version');
      }
    }
    const commit = git('rev-parse', '--verify', `refs/tags/${tag}^{commit}`);
    if (commit !== git('rev-parse', '--verify', 'HEAD')) throw new Error('Release tag does not point to the checked-out commit');
    if (git('status', '--porcelain', '--untracked-files=normal')) throw new Error('Release source must be clean, including nonignored untracked files');

    const archive = `dist/ziggy-${pkg.version}.zip`;
    const antigravityArchive = `dist/ziggy-antigravity-${pkg.version}.zip`;
    const gameDirectorArchive = `dist/game-director-${pkg.version}.zip`;
    const gameDirectorAntigravityArchive = `dist/game-director-antigravity-${pkg.version}.zip`;
    const zstackAntigravityArchive = `dist/zstack-antigravity-${pkg.version}.zip`;
    const grokPluginArchive = `dist/zstack-grok-plugin-${pkg.version}.zip`;
    const grokBotArchive = `dist/zstack-grokbot-${pkg.version}.zip`;
    let sha256;
    let antigravitySha256;
    let gameDirectorSha256;
    let gameDirectorAntigravitySha256;
    let zstackAntigravitySha256;
    let grokPluginSha256;
    let grokBotSha256;
    if (artifacts) {
      sha256 = await verifyArchiveChecksum(root, archive);
      antigravitySha256 = await verifyArchiveChecksum(root, antigravityArchive);
      if (hasGameDirector) {
        gameDirectorSha256 = await verifyArchiveChecksum(root, gameDirectorArchive);
        gameDirectorAntigravitySha256 = await verifyArchiveChecksum(root, gameDirectorAntigravityArchive);
        zstackAntigravitySha256 = await verifyArchiveChecksum(root, zstackAntigravityArchive);
      }
      if (hasGrok) {
        grokPluginSha256 = await verifyArchiveChecksum(root, grokPluginArchive);
        grokBotSha256 = await verifyArchiveChecksum(root, grokBotArchive);
      }
    }
    console.log(JSON.stringify({
      tag,
      version: pkg.version,
      commit,
      archive,
      antigravityArchive,
      ...(hasGameDirector && { gameDirectorArchive, gameDirectorAntigravityArchive, zstackAntigravityArchive }),
      ...(hasGrok && { grokPluginArchive, grokBotArchive }),
      ...(sha256 && {
        sha256,
        antigravitySha256,
        ...(gameDirectorSha256 && { gameDirectorSha256, gameDirectorAntigravitySha256, zstackAntigravitySha256 }),
        ...(grokPluginSha256 && { grokPluginSha256, grokBotSha256 }),
      }),
    }, null, 2));
  } catch (error) {
    console.error(`Release check failed: ${error.message}`);
    process.exitCode = 1;
  }
}
