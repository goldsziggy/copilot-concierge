#!/usr/bin/env node
// Pure-Node in-place Antigravity plugin updater.
// Useful on hosts where `agy plugin install` cannot rename active plugin directories while
// Antigravity is running. Syncs files cleanly into ~/.gemini/config/plugins/<name>/.
import { copyFile, lstat, mkdir, readdir, rm } from 'node:fs/promises';
import { realpathSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { copyZstackAntigravityBundle } from './lib/package.mjs';

async function syncDirectoryInPlace(src, dst, warnings = []) {
  await mkdir(dst, { recursive: true });
  const srcEntries = new Map();
  for (const entry of await readdir(src, { withFileTypes: true })) {
    srcEntries.set(entry.name, entry);
  }
  // Remove stale entries no longer in source; warn instead of aborting on locked stale files.
  for (const entry of await readdir(dst, { withFileTypes: true })) {
    if (!srcEntries.has(entry.name)) {
      const stalePath = path.join(dst, entry.name);
      try {
        await rm(stalePath, { recursive: true, force: true });
      } catch (error) {
        if (error.code === 'EPERM' || error.code === 'EBUSY') {
          warnings.push(`Could not remove locked stale path ${stalePath}: ${error.message}`);
        } else {
          throw error;
        }
      }
    }
  }
  for (const [name] of srcEntries) {
    const srcPath = path.join(src, name);
    const dstPath = path.join(dst, name);
    const info = await lstat(srcPath);
    if (info.isSymbolicLink()) throw new Error(`Refusing symbolic link: ${srcPath}`);
    if (info.isDirectory()) {
      await syncDirectoryInPlace(srcPath, dstPath, warnings);
    } else {
      await copyFile(srcPath, dstPath);
    }
  }
}

export function parseUpdateArgs(args) {
  let mode = 'separate';
  let pluginsDir;
  let help = false;
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--help' || arg === '-h') { help = true; continue; }
    if (arg === '--unified') { mode = 'unified'; continue; }
    if (arg === '--plugins-dir') {
      const next = args[i + 1];
      if (!next || next.startsWith('--')) throw new Error('Missing directory path after --plugins-dir');
      pluginsDir = path.resolve(next);
      i++;
      continue;
    }
    throw new Error(`Unknown option: ${arg}`);
  }
  return { mode, pluginsDir, help };
}

export async function updateAntigravityPlugins({
  root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'),
  pluginsDir = path.join(os.homedir(), '.gemini', 'config', 'plugins'),
  mode = 'separate',
} = {}) {
  const updated = [];
  const warnings = [];
  if (mode === 'unified') {
    const tmpStage = path.join(os.tmpdir(), `zstack-unified-${process.pid}-${Date.now()}`);
    try {
      await copyZstackAntigravityBundle(root, tmpStage);
      const target = path.join(pluginsDir, 'zstack');
      await syncDirectoryInPlace(tmpStage, target, warnings);
      updated.push({ name: 'zstack', path: target });
    } finally {
      await rm(tmpStage, { recursive: true, force: true });
    }
    return { updated, warnings };
  }

  for (const [name, relSrc] of [
    ['ziggy', 'antigravity'],
    ['game-director', 'plugins/game-director/antigravity'],
  ]) {
    const src = path.join(root, relSrc);
    const dst = path.join(pluginsDir, name);
    await syncDirectoryInPlace(src, dst, warnings);
    updated.push({ name, path: dst });
  }
  return { updated, warnings };
}

function isEntrypoint(url, argv1 = process.argv[1]) {
  if (!argv1) return false;
  try { return realpathSync(fileURLToPath(url)) === realpathSync(path.resolve(argv1)); }
  catch { return fileURLToPath(url) === path.resolve(argv1); }
}

if (isEntrypoint(import.meta.url)) {
  try {
    const { mode, pluginsDir, help } = parseUpdateArgs(process.argv.slice(2));
    if (help) {
      console.log('Sync zstack Antigravity plugins in place into ~/.gemini/config/plugins/.\n\nUsage: node scripts/update-antigravity.mjs [--unified] [--plugins-dir DIR]');
      process.exit(0);
    }
    const result = await updateAntigravityPlugins({ mode, ...(pluginsDir && { pluginsDir }) });
    console.log(JSON.stringify({ mode, ...result }, null, 2));
  } catch (error) {
    console.error(`Antigravity plugin update failed: ${error.message}`);
    process.exitCode = 1;
  }
}
