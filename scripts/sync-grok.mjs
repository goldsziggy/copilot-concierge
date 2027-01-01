#!/usr/bin/env node
import { realpathSync } from 'node:fs';
import { access, copyFile, lstat, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import os from 'node:os';
import path from 'node:path';
import { copyEntry, GAME_DIRECTOR_DIR } from './lib/package.mjs';
import { CORE_SKILLS, GAME_DIRECTOR_SKILLS, GAMESTUDIO_REFS, GAMESTUDIO_ROLES } from './sync-antigravity.mjs';

export const GROK_DIR = 'grok';
export const GROK_BOTS_DIR = 'grok-bots';
export const GROK_MARKETPLACE_FILE = '.grok-plugin/marketplace.json';

export const GROK_BOTS = Object.freeze([
  '00-studio-director',
  '01-design-and-economy',
  '02-gameplay-engineer',
  '03-art-ux-vfx',
  '04-audio-voice',
  '05-playtester-qa',
]);

// Skills whose SKILL.md is directly authored for GrokBuild/GrokBot (pin-free, auto default, native subagents/workflows).
export const GROK_ADAPTED_SKILLS = Object.freeze([
  'gamestudio',
  'orchestrate',
  'skill-builder',
]);

// Core operational skills synced from root skills/ into grok/skills/.
export const GROK_SYNCED_CORE_SKILLS = Object.freeze(
  CORE_SKILLS.filter(name => !GROK_ADAPTED_SKILLS.includes(name)),
);

// Game Director skills synced from plugins/game-director/skills/ into grok/skills/ (with deterministic de-pinning).
export const GROK_SYNCED_GAME_SKILLS = Object.freeze(
  GAME_DIRECTOR_SKILLS.filter(name => !GROK_ADAPTED_SKILLS.includes(name)),
);

// Private gamestudio role charters & refs synced from plugins/game-director/skills/gamestudio/.
// `playtester.md` and `factory-modes.md` are authored directly under grok/skills/gamestudio/.
export const GROK_ADAPTED_ROLES = Object.freeze(['playtester']);
export const GROK_ADAPTED_REFS = Object.freeze(['factory-modes']);
export const GROK_SYNCED_ROLES = Object.freeze(
  GAMESTUDIO_ROLES.filter(name => !GROK_ADAPTED_ROLES.includes(name)),
);
export const GROK_SYNCED_REFS = Object.freeze(
  GAMESTUDIO_REFS.filter(name => !GROK_ADAPTED_REFS.includes(name)),
);

export const GROK_WORKFLOWS = Object.freeze([
  'game-factory',
  'game-playtest',
  'game-asset-pilot',
  'game-balance',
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

// Deterministically strips Antigravity-only Google model pins and flips defaults to `auto`/`full`
// for GrokBuild and GrokBot while keeping canonical skills single-sourced in zstack.
export function adaptTextForGrok(relPath, text) {
  let out = text.replace(/\r\n/g, '\n');

  if (relPath.endsWith('sop-feature-factory/SKILL.md')) {
    out = out
      .replace(/with progressive craft playbooks and Gemini Helium QA/g, 'with progressive craft playbooks and independent playtest QA')
      .replace(/Data-Driven Implementation & Right-Sized Carbon -> Neon XHigh Waves/g, 'Data-Driven Implementation & Right-Sized Parallel Waves')
      .replace(
        /When the root prompt runs on \*\*Gemini Carbon\*\*[^\n]*/g,
        '**Avoid serial micro-subagent thrash:** when `F1..FN` touch disjoint files/modules, fan out up to 3 parallel `spawn_subagent` / workflow `host.agent` workers (inheriting the active model with zero pins) followed by 1 unified independent playtest QA sweep and targeted fix wave rather than spawning 3 separate serial subagents per small feature.',
      )
      .replace(/independent \*\*Gemini Helium\*\* visual\/playtest QA/g, 'independent visual/playtest QA')
      .replace(/\| Helium QA`\)/g, '| Playtest QA`)');
  } else if (relPath.endsWith('game-director/SKILL.md')) {
    out = out
      .replace(/build\/verify\/Helium-QA each/g, 'build/verify/playtest-QA each')
      .replace(/defaults \(`auto`, `guided`\)/g, 'defaults (`auto`, `full`)')
      .replace(/dispatch an independent \*\*Gemini Helium\*\* reviewer\/playtester/g, 'dispatch an independent reviewer/playtester');
  } else if (relPath.endsWith('sop-vertical-slice/SKILL.md')) {
    out = out
      .replace(/\(via `orchestrate` on \*\*Gemini Helium\*\* where available,/g, '(via `orchestrate` where available,');
  } else if (relPath.endsWith('studio-lexicon.md')) {
    out = out
      .replace(/require live \*\*Gemini Helium\*\* full-frame/g, 'require live independent playtest full-frame');
  }

  return out;
}

function normalizeBytes(rel, bytes, adapt = false) {
  if (!/\.(?:md|mjs|js|json|html|txt|svg)$/i.test(rel)) return bytes;
  const text = bytes.toString('utf8').replace(/\r\n/g, '\n');
  return Buffer.from(adapt ? adaptTextForGrok(rel, text) : text, 'utf8');
}

async function copyAdaptedDir(srcDir, dstDir, relPrefix) {
  await rm(dstDir, { recursive: true, force: true });
  await mkdir(dstDir, { recursive: true });
  for (const rel of await listFiles(srcDir)) {
    const src = path.join(srcDir, rel);
    const dst = path.join(dstDir, rel);
    await mkdir(path.dirname(dst), { recursive: true });
    const raw = await readFile(src);
    if (/\.(?:md)$/i.test(rel)) {
      const adapted = adaptTextForGrok(`${relPrefix}/${rel}`, raw.toString('utf8'));
      await writeFile(dst, adapted, 'utf8');
    } else {
      await copyFile(src, dst);
    }
  }
}

async function compareAdaptedDir(srcDir, dstDir, srcLabel, dstLabel, relPrefix, drift) {
  let srcFiles;
  let dstFiles;
  try { srcFiles = await listFiles(srcDir); } catch (error) { drift.push(`${srcLabel}: ${error.message}`); return; }
  try { dstFiles = await listFiles(dstDir); } catch { drift.push(`${dstLabel}: missing (run npm run sync:grok)`); return; }
  if (srcFiles.join('\n') !== dstFiles.join('\n')) {
    drift.push(`${dstLabel}: file list differs from ${srcLabel} (run npm run sync:grok)`);
    return;
  }
  for (const rel of srcFiles) {
    const a = normalizeBytes(`${relPrefix}/${rel}`, await readFile(path.join(srcDir, rel)), /\.(?:md)$/i.test(rel));
    const b = normalizeBytes(`${relPrefix}/${rel}`, await readFile(path.join(dstDir, rel)), false);
    if (!a.equals(b)) drift.push(`${dstLabel}/${rel}: differs from ${srcLabel}/${rel} (run npm run sync:grok)`);
  }
}

async function compareAdaptedFile(srcFile, dstFile, srcLabel, dstLabel, relPath, drift) {
  try {
    const a = normalizeBytes(relPath, await readFile(srcFile), /\.(?:md)$/i.test(relPath));
    const b = normalizeBytes(relPath, await readFile(dstFile), false);
    if (!a.equals(b)) drift.push(`${dstLabel}: differs from ${srcLabel} (run npm run sync:grok)`);
  } catch {
    drift.push(`${dstLabel}: missing (run npm run sync:grok)`);
  }
}

export async function compareSharedGrok(root) {
  const drift = [];
  const grokRoot = path.join(root, GROK_DIR);
  const gdRoot = path.join(root, GAME_DIRECTOR_DIR);

  for (const skill of GROK_SYNCED_CORE_SKILLS) {
    await compareAdaptedDir(
      path.join(root, 'skills', skill),
      path.join(grokRoot, 'skills', skill),
      `skills/${skill}`,
      `${GROK_DIR}/skills/${skill}`,
      skill,
      drift,
    );
  }

  for (const skill of GROK_SYNCED_GAME_SKILLS) {
    await compareAdaptedDir(
      path.join(gdRoot, 'skills', skill),
      path.join(grokRoot, 'skills', skill),
      `${GAME_DIRECTOR_DIR}/skills/${skill}`,
      `${GROK_DIR}/skills/${skill}`,
      skill,
      drift,
    );
  }

  for (const role of GROK_SYNCED_ROLES) {
    await compareAdaptedFile(
      path.join(gdRoot, 'skills', 'gamestudio', 'roles', `${role}.md`),
      path.join(grokRoot, 'skills', 'gamestudio', 'roles', `${role}.md`),
      `${GAME_DIRECTOR_DIR}/skills/gamestudio/roles/${role}.md`,
      `${GROK_DIR}/skills/gamestudio/roles/${role}.md`,
      `gamestudio/roles/${role}.md`,
      drift,
    );
  }

  for (const ref of GROK_SYNCED_REFS) {
    await compareAdaptedFile(
      path.join(gdRoot, 'skills', 'gamestudio', 'references', `${ref}.md`),
      path.join(grokRoot, 'skills', 'gamestudio', 'references', `${ref}.md`),
      `${GAME_DIRECTOR_DIR}/skills/gamestudio/references/${ref}.md`,
      `${GROK_DIR}/skills/gamestudio/references/${ref}.md`,
      `gamestudio/references/${ref}.md`,
      drift,
    );
  }

  const botsRoot = path.join(root, GROK_BOTS_DIR);
  if (await exists(botsRoot)) {
    for (const botId of GROK_BOTS) {
      const botDir = path.join(botsRoot, botId);
      const manifestPath = path.join(botDir, 'manifest.json');
      if (!await exists(manifestPath)) {
        drift.push(`${GROK_BOTS_DIR}/${botId}/manifest.json: missing`);
        continue;
      }
      const botManifest = JSON.parse(await readFile(manifestPath, 'utf8'));
      const expectedSkills = [...new Set(botManifest.skills || [])].sort();
      const wfRoot = path.join(botDir, 'workflows');
      let actualSkills = [];
      try {
        actualSkills = (await readdir(wfRoot)).sort();
      } catch {
        drift.push(`${GROK_BOTS_DIR}/${botId}/workflows: missing (run npm run sync:grok)`);
        continue;
      }
      if (actualSkills.join('\n') !== expectedSkills.join('\n')) {
        drift.push(`${GROK_BOTS_DIR}/${botId}/workflows: skill list (${actualSkills.join(', ')}) differs from manifest (${expectedSkills.join(', ')}) (run npm run sync:grok)`);
        continue;
      }
      for (const skill of expectedSkills) {
        await compareAdaptedDir(
          path.join(grokRoot, 'skills', skill),
          path.join(wfRoot, skill),
          `${GROK_DIR}/skills/${skill}`,
          `${GROK_BOTS_DIR}/${botId}/workflows/${skill}`,
          skill,
          drift,
        );
      }
    }
  }

  return drift;
}

async function syncVersion(manifestPath, version) {
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  let changed = false;
  if (typeof manifest.version === 'string' && manifest.version !== version) {
    manifest.version = version;
    changed = true;
  }
  if (Array.isArray(manifest.plugins)) {
    for (const entry of manifest.plugins) {
      if (entry.version !== version) {
        entry.version = version;
        changed = true;
      }
    }
  }
  if (changed) await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
}

export async function syncGrok(root) {
  const rootManifest = JSON.parse(await readFile(path.join(root, 'plugin.json'), 'utf8'));
  const grokRoot = path.join(root, GROK_DIR);
  const gdRoot = path.join(root, GAME_DIRECTOR_DIR);

  for (const skill of GROK_SYNCED_CORE_SKILLS) {
    await copyAdaptedDir(
      path.join(root, 'skills', skill),
      path.join(grokRoot, 'skills', skill),
      skill,
    );
  }

  for (const skill of GROK_SYNCED_GAME_SKILLS) {
    await copyAdaptedDir(
      path.join(gdRoot, 'skills', skill),
      path.join(grokRoot, 'skills', skill),
      skill,
    );
  }

  await mkdir(path.join(grokRoot, 'skills', 'gamestudio', 'roles'), { recursive: true });
  for (const role of GROK_SYNCED_ROLES) {
    const src = path.join(gdRoot, 'skills', 'gamestudio', 'roles', `${role}.md`);
    const dst = path.join(grokRoot, 'skills', 'gamestudio', 'roles', `${role}.md`);
    const adapted = adaptTextForGrok(`gamestudio/roles/${role}.md`, await readFile(src, 'utf8'));
    await writeFile(dst, adapted, 'utf8');
  }

  await mkdir(path.join(grokRoot, 'skills', 'gamestudio', 'references'), { recursive: true });
  for (const ref of GROK_SYNCED_REFS) {
    const src = path.join(gdRoot, 'skills', 'gamestudio', 'references', `${ref}.md`);
    const dst = path.join(grokRoot, 'skills', 'gamestudio', 'references', `${ref}.md`);
    const adapted = adaptTextForGrok(`gamestudio/references/${ref}.md`, await readFile(src, 'utf8'));
    await writeFile(dst, adapted, 'utf8');
  }

  if (await exists(path.join(grokRoot, 'plugin.json'))) {
    await syncVersion(path.join(grokRoot, 'plugin.json'), rootManifest.version);
  }
  if (await exists(path.join(root, GROK_MARKETPLACE_FILE))) {
    await syncVersion(path.join(root, GROK_MARKETPLACE_FILE), rootManifest.version);
  }

  let botsSynced = 0;
  const botsRoot = path.join(root, GROK_BOTS_DIR);
  if (await exists(botsRoot)) {
    for (const botId of GROK_BOTS) {
      const botDir = path.join(botsRoot, botId);
      const manifestPath = path.join(botDir, 'manifest.json');
      if (!await exists(manifestPath)) continue;
      const botManifest = JSON.parse(await readFile(manifestPath, 'utf8'));
      const wfRoot = path.join(botDir, 'workflows');
      await rm(wfRoot, { recursive: true, force: true });
      await mkdir(wfRoot, { recursive: true });
      for (const skill of botManifest.skills || []) {
        await copyEntry(path.join(grokRoot, 'skills', skill), path.join(wfRoot, skill));
      }
      botsSynced++;
    }
  }

  return {
    coreSkills: GROK_SYNCED_CORE_SKILLS.length,
    gameSkills: GROK_SYNCED_GAME_SKILLS.length,
    roles: GROK_SYNCED_ROLES.length,
    refs: GROK_SYNCED_REFS.length,
    bots: botsSynced,
    version: rootManifest.version,
  };
}

export async function installGrokWorkflows(root, targetDir = path.join(os.homedir(), '.grok', 'workflows')) {
  const srcDir = path.join(root, GROK_DIR, 'workflows');
  await mkdir(targetDir, { recursive: true });
  const installed = [];
  for (const wf of GROK_WORKFLOWS) {
    const filename = `${wf}.js`;
    const dst = path.join(targetDir, filename);
    await rm(dst, { force: true });
    await copyEntry(path.join(srcDir, filename), dst);
    installed.push(dst);
  }
  return installed;
}

function isEntrypoint(url, argv1 = process.argv[1]) {
  if (!argv1) return false;
  try { return realpathSync(fileURLToPath(url)) === realpathSync(path.resolve(argv1)); }
  catch { return fileURLToPath(url) === path.resolve(argv1); }
}

if (isEntrypoint(import.meta.url)) {
  const args = process.argv.slice(2);
  const doInstallWorkflows = args.includes('--install-workflows');
  const targetArg = args.find(arg => !arg.startsWith('--'));
  const root = path.resolve(targetArg ?? path.join(path.dirname(fileURLToPath(import.meta.url)), '..'));
  try {
    const result = await syncGrok(root);
    let extra = '';
    if (doInstallWorkflows) {
      const installed = await installGrokWorkflows(root);
      extra = ` + installed ${installed.length} workflow(s) to ~/.grok/workflows/`;
    }
    const botsMsg = result.bots ? `, ${result.bots} bot folders` : '';
    console.log(`Synced Grok plugin: ${result.coreSkills} core + ${result.gameSkills} game skills, ${result.roles} roles, ${result.refs} ref(s)${botsMsg} (version ${result.version})${extra}.`);
  } catch (error) {
    console.error(`Grok sync failed: ${error.message}`);
    process.exitCode = 1;
  }
}
