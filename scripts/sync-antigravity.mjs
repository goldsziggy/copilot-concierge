#!/usr/bin/env node
import { realpathSync } from 'node:fs';
import { access, copyFile, lstat, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { copyEntry, GAME_DIRECTOR_DIR } from './lib/package.mjs';

// Shared skills copied byte-for-byte from root skills/ into antigravity/skills/.
// Host-specific skills (orchestrate, skill-builder) live directly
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
  'ziggy',
]);

// Core operational skills synced from root into companion plugins (excludes core's ziggy entry-point skill).
export const CORE_SKILLS = Object.freeze([
  'constitution',
  'debugging',
  'development',
  'escalate',
  'orchestrate',
  'plan',
  'review',
  'scout',
  'skill-builder',
  'sops',
]);

// Peer skill-based entry points inside plugins/game-director/ (excluded from game-director's operational skill table).
export const GAME_DIRECTOR_ENTRY_SKILLS = Object.freeze([
  'game-director',
  'gamestudio',
]);

// Private specialist role charters and studio references nested strictly inside skills/gamestudio/
// so they are never exposed as standalone top-level skills.
export const GAMESTUDIO_ROLES = Object.freeze([
  'art-director',
  'audio-designer',
  'economy-designer',
  'lead-designer',
  'level-designer',
  'modeler-3d',
  'narrative-designer',
  'playtester',
  'sprite-artist-2d',
  'tech-architect',
  'ux-vfx',
]);

export const GAMESTUDIO_REFS = Object.freeze([
  'factory-modes',
  'studio-lexicon',
]);

// Game-specific skills (including peer entry points game-director and gamestudio) authored under
// plugins/game-director/skills/ and synced into plugins/game-director/antigravity/skills/.
export const GAME_DIRECTOR_SKILLS = Object.freeze([
  'engine-godot',
  'engine-threejs',
  'engine-unity',
  'engine-unreal',
  'game-architecture',
  'game-design',
  'game-director',
  'game-economy-and-loops',
  'game-feel-and-levels',
  'gamestudio',
  'sop-balance-pass',
  'sop-feature-factory',
  'sop-perf-audit',
  'sop-playtest',
  'sop-reference-study',
  'sop-vertical-slice',
]);

export const SHARED_ANTIGRAVITY_FILES = Object.freeze([
  ['assets/ziggy-logo.png', 'antigravity/assets/logo.png'],
]);

async function exists(file) { try { await access(file); return true; } catch { return false; } }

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

async function compareDir(srcDir, dstDir, srcLabel, dstLabel, drift) {
  let srcFiles;
  let dstFiles;
  try { srcFiles = await listFiles(srcDir); } catch (error) { drift.push(`${srcLabel}: ${error.message}`); return; }
  try { dstFiles = await listFiles(dstDir); } catch { drift.push(`${dstLabel}: missing (run npm run sync:antigravity)`); return; }
  if (srcFiles.join('\n') !== dstFiles.join('\n')) {
    drift.push(`${dstLabel}: file list differs from ${srcLabel} (run npm run sync:antigravity)`);
    return;
  }
  for (const rel of srcFiles) {
    const a = normalizeTextComparison(rel, await readFile(path.join(srcDir, rel)));
    const b = normalizeTextComparison(rel, await readFile(path.join(dstDir, rel)));
    if (!a.equals(b)) drift.push(`${dstLabel}/${rel}: differs from ${srcLabel}/${rel} (run npm run sync:antigravity)`);
  }
}

async function compareFile(srcFile, dstFile, srcLabel, dstLabel, drift) {
  try {
    const a = normalizeTextComparison(srcLabel, await readFile(srcFile));
    const b = normalizeTextComparison(dstLabel, await readFile(dstFile));
    if (!a.equals(b)) drift.push(`${dstLabel}: differs from ${srcLabel} (run npm run sync:antigravity)`);
  } catch {
    drift.push(`${dstLabel}: missing (run npm run sync:antigravity)`);
  }
}

export async function compareSharedAntigravity(root) {
  const drift = [];
  for (const skill of SHARED_ANTIGRAVITY_SKILLS) {
    await compareDir(
      path.join(root, 'skills', skill),
      path.join(root, 'antigravity', 'skills', skill),
      `skills/${skill}`,
      `antigravity/skills/${skill}`,
      drift,
    );
  }
  for (const [srcRel, dstRel] of SHARED_ANTIGRAVITY_FILES) {
    await compareFile(path.join(root, srcRel), path.join(root, dstRel), srcRel, dstRel, drift);
  }

  const gdRoot = path.join(root, GAME_DIRECTOR_DIR);
  if (await exists(gdRoot)) {
    for (const skill of CORE_SKILLS) {
      await compareDir(
        path.join(root, 'skills', skill),
        path.join(gdRoot, 'skills', skill),
        `skills/${skill}`,
        `${GAME_DIRECTOR_DIR}/skills/${skill}`,
        drift,
      );
      await compareDir(
        path.join(root, 'antigravity', 'skills', skill),
        path.join(gdRoot, 'antigravity', 'skills', skill),
        `antigravity/skills/${skill}`,
        `${GAME_DIRECTOR_DIR}/antigravity/skills/${skill}`,
        drift,
      );
    }
    for (const skill of GAME_DIRECTOR_SKILLS) {
      await compareDir(
        path.join(gdRoot, 'skills', skill),
        path.join(gdRoot, 'antigravity', 'skills', skill),
        `${GAME_DIRECTOR_DIR}/skills/${skill}`,
        `${GAME_DIRECTOR_DIR}/antigravity/skills/${skill}`,
        drift,
      );
    }
    await compareFile(
      path.join(root, 'assets/ziggy-logo.png'),
      path.join(gdRoot, 'antigravity/assets/logo.png'),
      'assets/ziggy-logo.png',
      `${GAME_DIRECTOR_DIR}/antigravity/assets/logo.png`,
      drift,
    );
    if (await exists(path.join(root, 'com.github.copilot/hooks'))) {
      await compareDir(
        path.join(root, 'com.github.copilot/hooks'),
        path.join(gdRoot, 'com.github.copilot/hooks'),
        'com.github.copilot/hooks',
        `${GAME_DIRECTOR_DIR}/com.github.copilot/hooks`,
        drift,
      );
    }
    if (await exists(path.join(root, 'antigravity/hooks.json'))) {
      await compareFile(
        path.join(root, 'antigravity/hooks.json'),
        path.join(gdRoot, 'antigravity/hooks.json'),
        'antigravity/hooks.json',
        `${GAME_DIRECTOR_DIR}/antigravity/hooks.json`,
        drift,
      );
      await compareDir(
        path.join(root, 'antigravity/hooks'),
        path.join(gdRoot, 'antigravity/hooks'),
        'antigravity/hooks',
        `${GAME_DIRECTOR_DIR}/antigravity/hooks`,
        drift,
      );
    }
  }
  return drift;
}

async function syncVersion(manifestPath, version) {
  try {
    const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
    if (manifest.version !== version) {
      manifest.version = version;
      await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
    }
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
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
  await syncVersion(path.join(root, 'antigravity', 'plugin.json'), copilotManifest.version);

  let companionSynced = 0;
  const gdRoot = path.join(root, GAME_DIRECTOR_DIR);
  if (await exists(gdRoot)) {
    for (const skill of CORE_SKILLS) {
      const dstCopilot = path.join(gdRoot, 'skills', skill);
      await rm(dstCopilot, { recursive: true, force: true });
      await copyEntry(path.join(root, 'skills', skill), dstCopilot);

      const dstAgy = path.join(gdRoot, 'antigravity', 'skills', skill);
      await rm(dstAgy, { recursive: true, force: true });
      await copyEntry(path.join(root, 'antigravity', 'skills', skill), dstAgy);
      companionSynced++;
    }
    for (const skill of GAME_DIRECTOR_SKILLS) {
      const dstAgy = path.join(gdRoot, 'antigravity', 'skills', skill);
      await rm(dstAgy, { recursive: true, force: true });
      await copyEntry(path.join(gdRoot, 'skills', skill), dstAgy);
      companionSynced++;
    }
    const gdLogo = path.join(gdRoot, 'antigravity', 'assets', 'logo.png');
    await mkdir(path.dirname(gdLogo), { recursive: true });
    await copyFile(path.join(root, 'assets/ziggy-logo.png'), gdLogo);

    if (await exists(path.join(root, 'com.github.copilot/hooks'))) {
      const dstCopilotHooks = path.join(gdRoot, 'com.github.copilot/hooks');
      await rm(dstCopilotHooks, { recursive: true, force: true });
      await copyEntry(path.join(root, 'com.github.copilot/hooks'), dstCopilotHooks);
    }
    if (await exists(path.join(root, 'antigravity/hooks.json'))) {
      await copyFile(path.join(root, 'antigravity/hooks.json'), path.join(gdRoot, 'antigravity/hooks.json'));
      const dstAgyHooks = path.join(gdRoot, 'antigravity/hooks');
      await rm(dstAgyHooks, { recursive: true, force: true });
      await copyEntry(path.join(root, 'antigravity/hooks'), dstAgyHooks);
    }

    await syncVersion(path.join(gdRoot, 'plugin.json'), copilotManifest.version);
    await syncVersion(path.join(gdRoot, 'antigravity', 'plugin.json'), copilotManifest.version);
  }

  return {
    skills: SHARED_ANTIGRAVITY_SKILLS.length,
    files: SHARED_ANTIGRAVITY_FILES.length,
    companionSkills: companionSynced,
    version: copilotManifest.version,
  };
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
    const companionMsg = result.companionSkills ? ` + ${result.companionSkills} game-director skills` : '';
    console.log(`Synced ${result.skills} shared skills${companionMsg} and ${result.files} asset(s) (version ${result.version}).`);
  } catch (error) {
    console.error(`Sync failed: ${error.message}`);
    process.exitCode = 1;
  }
}
