#!/usr/bin/env node
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import path from 'node:path';
import os from 'node:os';
import {
  copyAntigravityPackage,
  copyGameDirectorAntigravityPackage,
  copyGameDirectorPackage,
  copyGrokBotPackage,
  copyGrokPluginPackage,
  copyPackage,
  copyZstackAntigravityBundle,
  createZip,
} from './lib/package.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const stages = [];

async function buildArchive(stageFn, archivePath, prefix) {
  const stage = await mkdtemp(path.join(os.tmpdir(), 'zstack-release-'));
  stages.push(stage);
  await stageFn(root, stage);
  await createZip(stage, archivePath, prefix);
  const sha256 = createHash('sha256').update(await readFile(archivePath)).digest('hex');
  await writeFile(`${archivePath}.sha256`, `${sha256}  ${path.basename(archivePath)}\n`);
  return { archive: archivePath, sha256 };
}

try {
  execFileSync(process.execPath, [path.join(root, 'scripts/validate.mjs')], { stdio: 'inherit' });
  const { version } = JSON.parse(await readFile(path.join(root, 'plugin.json'), 'utf8'));
  const destination = path.join(root, 'dist');
  await mkdir(destination, { recursive: true });
  const copilot = await buildArchive(copyPackage, path.join(destination, `ziggy-${version}.zip`), 'ziggy');
  const antigravity = await buildArchive(copyAntigravityPackage, path.join(destination, `ziggy-antigravity-${version}.zip`), 'ziggy');
  const gameDirector = await buildArchive(copyGameDirectorPackage, path.join(destination, `game-director-${version}.zip`), 'game-director');
  const gameDirectorAntigravity = await buildArchive(copyGameDirectorAntigravityPackage, path.join(destination, `game-director-antigravity-${version}.zip`), 'game-director');
  const zstackAntigravity = await buildArchive(copyZstackAntigravityBundle, path.join(destination, `zstack-antigravity-${version}.zip`), 'zstack');
  const zstackGrokPlugin = await buildArchive(copyGrokPluginPackage, path.join(destination, `zstack-grok-plugin-${version}.zip`), 'zstack-gamestudio');
  const zstackGrokBot = await buildArchive(copyGrokBotPackage, path.join(destination, `zstack-grokbot-${version}.zip`), 'grok-bots');
  console.log(JSON.stringify({ copilot, antigravity, gameDirector, gameDirectorAntigravity, zstackAntigravity, zstackGrokPlugin, zstackGrokBot }, null, 2));
} catch (error) { console.error(`Packaging failed: ${error.message}`); process.exitCode = 1; }
finally {
  for (const stage of stages) await rm(stage, { recursive: true, force: true });
}
