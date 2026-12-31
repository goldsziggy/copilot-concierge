import test from 'node:test';
import assert from 'node:assert/strict';
import { access, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import os from 'node:os';
import path from 'node:path';
import {
  copyAntigravityPackage,
  copyEntry,
  copyGameDirectorAntigravityPackage,
  copyGameDirectorPackage,
  copyPackage,
  copyZstackAntigravityBundle,
  createZip,
  GAME_DIRECTOR_DIR,
} from '../scripts/lib/package.mjs';
import { CORE_SKILLS, GAME_DIRECTOR_SKILLS, GAMESTUDIO_REFS, GAMESTUDIO_ROLES, syncAntigravity } from '../scripts/sync-antigravity.mjs';
import { validateRoot } from '../scripts/validate.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = async rel => (await readFile(new URL(`../${rel}`, import.meta.url), 'utf8')).replace(/\r\n/g, '\n');

async function fullRepoFixture(t) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'zstack-gd-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await copyPackage(root, dir);
  await copyAntigravityPackage(root, path.join(dir, 'antigravity'));
  await copyEntry(path.join(root, GAME_DIRECTOR_DIR), path.join(dir, GAME_DIRECTOR_DIR));
  // Restore multi-plugin marketplace catalog matching full repo root.
  await writeFile(path.join(dir, '.github/plugin/marketplace.json'), await readFile(path.join(root, '.github/plugin/marketplace.json')));
  return dir;
}

test('game-director companion plugin ships 1 agent, 26 skills (10 synced core + game-director & gamestudio entry points + 14 game skills) and exact Constitution parity', async () => {
  const result = await validateRoot(root);
  assert.deepEqual(result.errors, []);
  assert.ok(result.gameDirector, 'validateRoot checks plugins/game-director');
  assert.equal(result.gameDirector.agents, 1);
  assert.equal(result.gameDirector.skills, CORE_SKILLS.length + GAME_DIRECTOR_SKILLS.length);
  assert.equal(result.gameDirector.skills, 26);
  assert.equal(result.gameDirector.antigravity.agents, 1);
  assert.equal(result.gameDirector.antigravity.skills, CORE_SKILLS.length + GAME_DIRECTOR_SKILLS.length);

  // Exact Constitution parity across root, Copilot game-director, and Antigravity game-director.
  const rootArticles = await read('skills/constitution/articles.md');
  const rootConst = await read('skills/constitution/SKILL.md');
  assert.equal(await read(`${GAME_DIRECTOR_DIR}/skills/constitution/articles.md`), rootArticles);
  assert.equal(await read(`${GAME_DIRECTOR_DIR}/skills/constitution/SKILL.md`), rootConst);
  assert.equal(await read(`${GAME_DIRECTOR_DIR}/antigravity/skills/constitution/articles.md`), rootArticles);
  assert.equal(await read(`${GAME_DIRECTOR_DIR}/antigravity/skills/constitution/SKILL.md`), rootConst);

  // Core's ziggy entry-point skill is not copied into companion game-director.
  await assert.rejects(access(path.join(root, GAME_DIRECTOR_DIR, 'skills/ziggy')), { code: 'ENOENT' });
  await assert.rejects(access(path.join(root, GAME_DIRECTOR_DIR, 'antigravity/skills/ziggy')), { code: 'ENOENT' });

  // All 4 engines + economy/loops + 6 SOPs present and reachable from agents and game-director entry point.
  const copilotAgent = await read(`${GAME_DIRECTOR_DIR}/com.github.copilot/agents/game-director.agent.md`);
  const agyAgent = await read(`${GAME_DIRECTOR_DIR}/antigravity/agents/game-director.md`);
  const gdSkill = await read(`${GAME_DIRECTOR_DIR}/skills/game-director/SKILL.md`);
  assert.equal(await read(`${GAME_DIRECTOR_DIR}/antigravity/skills/game-director/SKILL.md`), gdSkill);
  assert.ok(Buffer.byteLength(gdSkill) <= 8192, 'game-director entry-point skill stays within 8 KiB');
  for (const skill of ['constitution', 'game-design', 'game-economy-and-loops', 'game-architecture', 'game-feel-and-levels', 'engine-threejs', 'engine-unity', 'engine-unreal', 'engine-godot', 'sop-vertical-slice', 'sop-feature-factory', 'sop-reference-study', 'sop-balance-pass', 'sop-perf-audit', 'sop-playtest']) {
    assert.ok(copilotAgent.includes(`\`${skill}\``), `Copilot game-director references ${skill}`);
    assert.ok(agyAgent.includes(`\`${skill}\``), `Antigravity game-director references ${skill}`);
    assert.ok(gdSkill.includes(`\`${skill}\``), `game-director entry-point skill references ${skill}`);
  }

  // /gamestudio peer entry point stays byte-synced, <= 8 KiB, swarm-first, and keeps all 11 role charters private.
  const gsSkill = await read(`${GAME_DIRECTOR_DIR}/skills/gamestudio/SKILL.md`);
  assert.equal(await read(`${GAME_DIRECTOR_DIR}/antigravity/skills/gamestudio/SKILL.md`), gsSkill);
  assert.ok(Buffer.byteLength(gsSkill) <= 8192, 'gamestudio entry-point skill stays within 8 KiB');
  assert.equal(GAMESTUDIO_ROLES.length, 11);
  for (const role of GAMESTUDIO_ROLES) {
    assert.ok(gsSkill.includes(`(roles/${role}.md)`), `gamestudio links private role ${role}`);
    assert.equal(
      await read(`${GAME_DIRECTOR_DIR}/antigravity/skills/gamestudio/roles/${role}.md`),
      await read(`${GAME_DIRECTOR_DIR}/skills/gamestudio/roles/${role}.md`),
    );
  }
  for (const ref of GAMESTUDIO_REFS) {
    assert.ok(gsSkill.includes(`(references/${ref}.md)`), `gamestudio links private reference ${ref}`);
    assert.equal(
      await read(`${GAME_DIRECTOR_DIR}/antigravity/skills/gamestudio/references/${ref}.md`),
      await read(`${GAME_DIRECTOR_DIR}/skills/gamestudio/references/${ref}.md`),
    );
  }

  // Progressive-discovery deep references stay linked and byte-synced across Copilot & Antigravity.
  const expectedProgressiveRefs = [
    ['game-feel-and-levels', 'combat-feel-field-notes.md'],
    ['game-feel-and-levels', 'camera-and-3cs-field-notes.md'],
    ['game-feel-and-levels', 'level-and-encounter-field-notes.md'],
    ['game-feel-and-levels', 'game-ui-and-polish-field-notes.md'],
    ['game-feel-and-levels', '3d-modeling-and-rigging-field-notes.md'],
    ['game-feel-and-levels', '2d-sprite-and-atlas-field-notes.md'],
    ['game-design', 'storytelling-laws.md'],
    ['game-economy-and-loops', 'progression-and-ftue-field-notes.md'],
    ['game-architecture', 'game-systems-and-ai-patterns.md'],
  ];
  for (const [skillName, refFile] of expectedProgressiveRefs) {
    const skillBody = await read(`${GAME_DIRECTOR_DIR}/skills/${skillName}/SKILL.md`);
    assert.ok(skillBody.includes(`(references/${refFile})`), `${skillName}/SKILL.md links references/${refFile}`);
    assert.equal(
      await read(`${GAME_DIRECTOR_DIR}/antigravity/skills/${skillName}/references/${refFile}`),
      await read(`${GAME_DIRECTOR_DIR}/skills/${skillName}/references/${refFile}`),
      `Antigravity parity for ${skillName}/references/${refFile}`,
    );
  }
});

test('validateRoot catches game-director tool restrictions, SOP defects, gamestudio role privacy violations, manifest drift and skill drift', async t => {
  const dir = await fullRepoFixture(t);

  // Copilot tools restriction rejected
  const copilotAgentPath = path.join(dir, GAME_DIRECTOR_DIR, 'com.github.copilot/agents/game-director.agent.md');
  const copilotOrig = await readFile(copilotAgentPath, 'utf8');
  await writeFile(copilotAgentPath, copilotOrig.replace('user-invocable: true', 'user-invocable: true\ntools: [view]'));
  assert.match((await validateRoot(dir)).errors.join('\n'), /game-director must not restrict tools/);
  await writeFile(copilotAgentPath, copilotOrig);

  // Antigravity unverified tool rejected
  const agyAgentPath = path.join(dir, GAME_DIRECTOR_DIR, 'antigravity/agents/game-director.md');
  const agyOrig = await readFile(agyAgentPath, 'utf8');
  await writeFile(agyAgentPath, agyOrig.replace('  - list_plugin_accounts', '  - list_plugin_accounts\n  - fake_unity_tool'));
  assert.match((await validateRoot(dir)).errors.join('\n'), /unverified Antigravity tool "fake_unity_tool"/);
  await writeFile(agyAgentPath, agyOrig);

  // Broken game SOP Article citation rejected
  const sopPath = path.join(dir, GAME_DIRECTOR_DIR, 'skills/sop-vertical-slice/SKILL.md');
  const sopOrig = await readFile(sopPath, 'utf8');
  await writeFile(sopPath, sopOrig.replace('Article 1', 'Article 99'));
  assert.match((await validateRoot(dir)).errors.join('\n'), /cites unknown Article 99/);
  await writeFile(sopPath, sopOrig);

  // Entry-point skill table drift rejected
  const gdSkillPath = path.join(dir, GAME_DIRECTOR_DIR, 'skills/game-director/SKILL.md');
  const gdSkillOrig = await readFile(gdSkillPath, 'utf8');
  await writeFile(gdSkillPath, gdSkillOrig.replace(/^\|[^\n]+\| `engine-godot` \|\n/m, ''));
  assert.match((await validateRoot(dir)).errors.join('\n'), /skills\/game-director\/SKILL\.md: skill table.*differs from operational skills/);
  await writeFile(gdSkillPath, gdSkillOrig);

  // Missing gamestudio private role link & leaked SKILL.md under roles/ rejected
  const gsSkillPath = path.join(dir, GAME_DIRECTOR_DIR, 'skills/gamestudio/SKILL.md');
  const gsSkillOrig = await readFile(gsSkillPath, 'utf8');
  await writeFile(gsSkillPath, gsSkillOrig.replace('(roles/ux-vfx.md)', '(roles/missing.md)'));
  assert.match((await validateRoot(dir)).errors.join('\n'), /missing relative link to roles\/ux-vfx\.md/);
  await writeFile(gsSkillPath, gsSkillOrig);

  const leakedRoleSkill = path.join(dir, GAME_DIRECTOR_DIR, 'skills/gamestudio/roles/SKILL.md');
  await writeFile(leakedRoleSkill, '---\nname: roles\ndescription: "Leaked nested skill should be rejected by validator."\n---\n');
  assert.match((await validateRoot(dir)).errors.join('\n'), /private gamestudio files must never use SKILL\.md/);
  await rm(leakedRoleSkill);

  // Sync drift caught and recovered cleanly by syncAntigravity
  const drifted = path.join(dir, GAME_DIRECTOR_DIR, 'antigravity/skills/gamestudio/roles/playtester.md');
  await writeFile(drifted, (await readFile(drifted, 'utf8')) + '\nDrift.\n');
  assert.match((await validateRoot(dir)).errors.join('\n'), /differs from plugins\/game-director\/skills\/gamestudio\/roles\/playtester\.md/);
  await syncAntigravity(dir);
  assert.deepEqual((await validateRoot(dir)).errors, []);
});

test('game-director packaging is deterministic and keeps ziggy standalone ZIP self-contained', async t => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'zstack-gd-pkg-'));
  t.after(() => rm(dir, { recursive: true, force: true }));

  const coreStage = path.join(dir, 'core');
  await copyPackage(root, coreStage);
  const coreCatalog = JSON.parse(await readFile(path.join(coreStage, '.github/plugin/marketplace.json'), 'utf8'));
  assert.deepEqual(coreCatalog.plugins.map(p => p.name), ['ziggy'], 'standalone ziggy ZIP omits companion plugins');
  await access(path.join(coreStage, 'skills/ziggy/SKILL.md'));
  await assert.rejects(access(path.join(coreStage, 'plugins')), { code: 'ENOENT' });

  const gdStage = path.join(dir, 'gd');
  await copyGameDirectorPackage(root, gdStage);
  await access(path.join(gdStage, 'plugin.json'));
  await access(path.join(gdStage, 'com.github.copilot/agents/game-director.agent.md'));
  await access(path.join(gdStage, 'skills/game-director/SKILL.md'));
  await access(path.join(gdStage, 'skills/gamestudio/SKILL.md'));
  await access(path.join(gdStage, 'skills/gamestudio/roles/playtester.md'));
  await access(path.join(gdStage, 'skills/gamestudio/references/studio-lexicon.md'));
  await assert.rejects(access(path.join(gdStage, 'skills/ziggy')), { code: 'ENOENT' });
  await access(path.join(gdStage, 'skills/constitution/articles.md'));
  await access(path.join(gdStage, 'skills/scout/scripts/repomap.mjs'));
  await access(path.join(gdStage, 'skills/game-economy-and-loops/SKILL.md'));
  const gdCatalog = JSON.parse(await readFile(path.join(gdStage, '.github/plugin/marketplace.json'), 'utf8'));
  assert.deepEqual(gdCatalog.plugins.map(p => p.name), ['game-director']);

  const gdAgyStage = path.join(dir, 'gd-agy');
  await copyGameDirectorAntigravityPackage(root, gdAgyStage);
  await access(path.join(gdAgyStage, 'plugin.json'));
  await access(path.join(gdAgyStage, 'agents/game-director.md'));
  await access(path.join(gdAgyStage, 'skills/game-director/SKILL.md'));
  await access(path.join(gdAgyStage, 'skills/gamestudio/SKILL.md'));
  await access(path.join(gdAgyStage, 'skills/gamestudio/roles/ux-vfx.md'));
  await access(path.join(gdAgyStage, 'skills/engine-unreal/SKILL.md'));
  await access(path.join(gdAgyStage, 'skills/sop-playtest/SKILL.md'));
  await access(path.join(gdAgyStage, 'hooks.json'));
  await access(path.join(gdAgyStage, 'README.md'));

  const unifiedStage = path.join(dir, 'zstack-agy');
  await copyZstackAntigravityBundle(root, unifiedStage);
  await access(path.join(unifiedStage, 'plugin.json'));
  await access(path.join(unifiedStage, 'agents/ziggy.md'));
  await access(path.join(unifiedStage, 'agents/game-director.md'));
  await access(path.join(unifiedStage, 'skills/ziggy/SKILL.md'));
  await access(path.join(unifiedStage, 'skills/game-director/SKILL.md'));
  await access(path.join(unifiedStage, 'skills/gamestudio/SKILL.md'));
  await access(path.join(unifiedStage, 'skills/gamestudio/roles/lead-designer.md'));
  await access(path.join(unifiedStage, 'skills/sop-playtest/SKILL.md'));
  await access(path.join(unifiedStage, 'hooks.json'));

  const zipA = path.join(dir, 'gd-a.zip');
  const zipB = path.join(dir, 'gd-b.zip');
  await createZip(gdStage, zipA, 'game-director');
  await createZip(gdStage, zipB, 'game-director');
  assert.deepEqual(await readFile(zipA), await readFile(zipB), 'game-director ZIP is deterministic');
});
