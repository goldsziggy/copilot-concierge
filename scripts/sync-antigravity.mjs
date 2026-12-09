#!/usr/bin/env node
import { realpathSync } from 'node:fs';
import { copyFile, lstat, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { copyEntry } from './lib/package.mjs';

// Shared skills copied byte-for-byte from root skills/ into antigravity/skills/.
// Host-specific skills (concierge-front, orchestrate, skill-builder) live directly
// in each platform's skills directory.
export const SHARED_ANTIGRAVITY_SKILLS = Object.freeze([
  'constitution',
  'debugging',
  'development',
  'escalate',
  'plan',
  'review',
  'scout',
  'sops',
]);

export const SHARED_ANTIGRAVITY_FILES = Object.freeze([
  ['assets/concierge-copilot.png', 'antigravity/assets/logo.png'],
]);

async function listFiles(dir, base = dir) {
  const entries = [];
  for (const name of (await readdir(dir)).sort()) {
    const full = path.join(dir, name);
    const info = await lstat(full);
    if (info.isSymbolicLink()) throw new Error(`Symbolic link is not allowed: ${full}`);
    if (info.isDirectory()) entries.push(...await listFiles(full, base));
    else if (info.isFile()) entries.push(path.relative(base, full).split(path.sep).join('/'));
  }
  return entries;
}

function normalizeTextComparison(rel, bytes) {
  return /\.(?:md|mjs|js|json|html|txt|svg)$/i.test(rel)
    ? Buffer.from(bytes.toString('utf8').replace(/\r\n/g, '\n'), 'utf8')
    : bytes;
}

export async function compareSharedAntigravity(root) {
  const drift = [];
  for (const skill of SHARED_ANTIGRAVITY_SKILLS) {
    const srcDir = path.join(root, 'skills', skill);
    const dstDir = path.join(root, 'antigravity', 'skills', skill);
    let srcFiles;
    let dstFiles;
    try { srcFiles = await listFiles(srcDir); } catch (error) { drift.push(`skills/${skill}: ${error.message}`); continue; }
    try { dstFiles = await listFiles(dstDir); } catch { drift.push(`antigravity/skills/${skill}: missing (run npm run sync:antigravity)`); continue; }
    if (srcFiles.join('\n') !== dstFiles.join('\n')) {
      drift.push(`antigravity/skills/${skill}: file list differs from skills/${skill} (run npm run sync:antigravity)`);
      continue;
    }
    for (const rel of srcFiles) {
      const a = normalizeTextComparison(rel, await readFile(path.join(srcDir, rel)));
      const b = normalizeTextComparison(rel, await readFile(path.join(dstDir, rel)));
      if (!a.equals(b)) drift.push(`antigravity/skills/${skill}/${rel}: differs from skills/${skill}/${rel} (run npm run sync:antigravity)`);
    }
  }
  for (const [srcRel, dstRel] of SHARED_ANTIGRAVITY_FILES) {
    try {
      const a = await readFile(path.join(root, srcRel));
      const b = await readFile(path.join(root, dstRel));
      if (!a.equals(b)) drift.push(`${dstRel}: differs from ${srcRel} (run npm run sync:antigravity)`);
    } catch {
      drift.push(`${dstRel}: missing (run npm run sync:antigravity)`);
    }
  }
  return drift;
}

export async function syncAntigravity(root) {
  const copilotManifest = JSON.parse(await readFile(path.join(root, 'plugin.json'), 'utf8'));
  for (const skill of SHARED_ANTIGRAVITY_SKILLS) {
    const srcDir = path.join(root, 'skills', skill);
    const dstDir = path.join(root, 'antigravity', 'skills', skill);
    await rm(dstDir, { recursive: true, force: true });
    await copyEntry(srcDir, dstDir);
  }
  for (const [srcRel, dstRel] of SHARED_ANTIGRAVITY_FILES) {
    const dst = path.join(root, dstRel);
    await mkdir(path.dirname(dst), { recursive: true });
    await copyFile(path.join(root, srcRel), dst);
  }
  const agyManifestPath = path.join(root, 'antigravity', 'plugin.json');
  try {
    const agyManifest = JSON.parse(await readFile(agyManifestPath, 'utf8'));
    if (agyManifest.version !== copilotManifest.version) {
      agyManifest.version = copilotManifest.version;
      await writeFile(agyManifestPath, `${JSON.stringify(agyManifest, null, 2)}\n`);
    }
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  return { skills: SHARED_ANTIGRAVITY_SKILLS.length, files: SHARED_ANTIGRAVITY_FILES.length, version: copilotManifest.version };
}

function isEntrypoint(url, argv1 = process.argv[1]) {
  if (!argv1) return false;
  try { return realpathSync(fileURLToPath(url)) === realpathSync(path.resolve(argv1)); }
  catch { return fileURLToPath(url) === path.resolve(argv1); }
}

if (isEntrypoint(import.meta.url)) {
  const root = path.resolve(process.argv[2] ?? path.join(path.dirname(fileURLToPath(import.meta.url)), '..'));
  try {
    const result = await syncAntigravity(root);
    console.log(`Synced ${result.skills} shared skills and ${result.files} asset(s) to antigravity/ (version ${result.version}).`);
  } catch (error) {
    console.error(`Sync failed: ${error.message}`);
    process.exitCode = 1;
  }
}
