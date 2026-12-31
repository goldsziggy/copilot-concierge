import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import os from 'node:os';
import path from 'node:path';
import { copyAntigravityPackage, copyGameDirectorAntigravityPackage, copyPackage, copyZstackAntigravityBundle, createZip } from '../scripts/lib/package.mjs';
import { syncAntigravity, SHARED_ANTIGRAVITY_SKILLS } from '../scripts/sync-antigravity.mjs';
import { ANTIGRAVITY_VERIFIED_TOOLS, validateRoot, yamlList } from '../scripts/validate.mjs';
import { ZSTACK_SKILLS, frontmatter } from '../scripts/check-custom.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = async rel => (await readFile(new URL(`../${rel}`, import.meta.url), 'utf8')).replace(/\r\n/g, '\n');

async function dualFixture(t) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'zstack-agy-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await copyPackage(root, dir);
  await copyAntigravityPackage(root, path.join(dir, 'antigravity'));
  return dir;
}

test('Antigravity plugin ships one ziggy agent within budget, verified tools and shared skills', async () => {
  const result = await validateRoot(root);
  assert.deepEqual(result.errors, []);
  assert.ok(result.antigravity, 'repo root validates antigravity plugin');
  assert.equal(result.antigravity.agents, 1);
  assert.equal(result.antigravity.skills, ZSTACK_SKILLS.length);

  const agentFiles = (await readdir(new URL('../antigravity/agents/', import.meta.url))).sort();
  assert.deepEqual(agentFiles, ['ziggy.md']);

  const ziggy = await read('antigravity/agents/ziggy.md');
  const meta = frontmatter(ziggy);
  assert.deepEqual(meta.problems, []);
  assert.equal(meta.fields.mainAgent, 'true');
  assert.equal(meta.fields.subagent, 'false');
  assert.equal(meta.fields.inheritMcp, 'true');

  const tools = yamlList(meta.raw, 'tools');
  for (const tool of tools) {
    assert.ok(ANTIGRAVITY_VERIFIED_TOOLS.includes(tool), `verified tool ${tool}`);
  }
  assert.ok(tools.includes('ask_question') && tools.includes('write_file') && tools.includes('invoke_subagent'));
  assert.ok(tools.includes('list_plugin_accounts'), 'ziggy can inspect plugin accounts');
  assert.ok(!tools.includes('schedule'), 'ziggy omits retired stall-watchdog schedule tool');
  for (const mcpPseudoTool of ['call_mcp_tool', 'list_resources', 'read_resource']) {
    assert.ok(!tools.includes(mcpPseudoTool), `ziggy relies on inheritMcp: true instead of static ${mcpPseudoTool}`);
  }
  assert.ok(Buffer.byteLength(ziggy) < 16000, 'antigravity ziggy stays under 16 KB');

  const builder = await read('antigravity/skills/skill-builder/SKILL.md');
  for (const name of ZSTACK_SKILLS) assert.ok(builder.includes(`\`${name}\``), `antigravity skill-builder reserves ${name}`);

  for (const section of ['## Changes', '## Proof', '## Next steps']) {
    assert.ok(ziggy.includes(section), `antigravity summary artifact includes ${section}`);
  }
  assert.doesNotMatch(ziggy, /CONCIERGE-RESULT|CONCIERGE-BRIEF|CONCIERGE-REPORT/, 'retired relay markers are gone');

  const ziggySkill = await read('antigravity/skills/ziggy/SKILL.md');
  assert.equal(ziggySkill, await read('skills/ziggy/SKILL.md'), 'antigravity ziggy entry-point skill stays byte-synced');

  const orchestrate = await read('antigravity/skills/orchestrate/SKILL.md');
  assert.match(orchestrate, /proof\/screenshot file paths/i, 'antigravity orchestrate surfaces proof/screenshot paths');
  assert.match(orchestrate, /enable_write_tools/, 'antigravity orchestrate uses snake_case define_subagent params');
  assert.doesNotMatch(orchestrate, /\bEnable(?:Write|Subagent|MCP)Tools\b/, 'antigravity orchestrate avoids PascalCase define_subagent params');
});

test('validateRoot catches Antigravity manifest drift, tool violations, extra agents and skill drift', async t => {
  const dir = await dualFixture(t);

  // Version mismatch
  const manifestPath = path.join(dir, 'antigravity/plugin.json');
  const manifestOrig = await readFile(manifestPath, 'utf8');
  await writeFile(manifestPath, manifestOrig.replace(/"version": "[^"]+"/, '"version": "0.0.1"'));
  assert.match((await validateRoot(dir)).errors.join('\n'), /antigravity\/plugin\.json: version/);
  await writeFile(manifestPath, manifestOrig);

  // Unverified tool name and mounted skills mismatch
  const ziggyPath = path.join(dir, 'antigravity/agents/ziggy.md');
  const ziggyOrig = await readFile(ziggyPath, 'utf8');
  await writeFile(ziggyPath, ziggyOrig.replace('  - list_plugin_accounts', '  - list_plugin_accounts\n  - bogus_tool'));
  assert.match((await validateRoot(dir)).errors.join('\n'), /unverified Antigravity tool "bogus_tool"/);
  await writeFile(ziggyPath, ziggyOrig.replace('  - skills/plan\n', ''));
  assert.match((await validateRoot(dir)).errors.join('\n'), /mounted skills.*differ from skill table/);
  await writeFile(ziggyPath, ziggyOrig);

  // Second agent rejected
  const extraAgent = path.join(dir, 'antigravity/agents/worker.md');
  await writeFile(extraAgent, ziggyOrig.replace('name: ziggy', 'name: worker'));
  const secondErrors = (await validateRoot(dir)).errors.join('\n');
  assert.match(secondErrors, /Antigravity Ziggy ships one agent/);
  assert.match(secondErrors, /antigravity: Expected 1 agent; found 2/);
  await rm(extraAgent);

  // Entry-point skill table drift rejected
  const ziggySkillPath = path.join(dir, 'antigravity/skills/ziggy/SKILL.md');
  const ziggySkillOrig = await readFile(ziggySkillPath, 'utf8');
  await writeFile(ziggySkillPath, ziggySkillOrig.replace(/^\|[^\n]+\| `plan` \|\n/m, ''));
  assert.match((await validateRoot(dir)).errors.join('\n'), /antigravity\/skills\/ziggy\/SKILL\.md: skill table.*differs from operational skills/);
  await writeFile(ziggySkillPath, ziggySkillOrig);

  // PascalCase define_subagent regression rejected
  const orchPath = path.join(dir, 'antigravity/skills/orchestrate/SKILL.md');
  const orchOrig = await readFile(orchPath, 'utf8');
  await writeFile(orchPath, orchOrig.replace('enable_write_tools', 'EnableWriteTools'));
  assert.match((await validateRoot(dir)).errors.join('\n'), /snake_case define_subagent parameters/);
  await writeFile(orchPath, orchOrig);

  // Shared skill drift + syncAntigravity recovery
  const driftedSkill = path.join(dir, 'antigravity/skills', SHARED_ANTIGRAVITY_SKILLS[0], 'SKILL.md');
  await writeFile(driftedSkill, (await readFile(driftedSkill, 'utf8')) + '\nDrift line.\n');
  assert.match((await validateRoot(dir)).errors.join('\n'), /differs from skills\//);
  await syncAntigravity(dir);
  assert.deepEqual((await validateRoot(dir)).errors, []);
});

test('copyAntigravityPackage builds a deterministic ZIP accepted by agy plugin validate when installed', async t => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'zstack-agy-zip-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const stage = path.join(dir, 'stage');
  await copyAntigravityPackage(root, stage);
  const zipA = path.join(dir, 'a.zip');
  const zipB = path.join(dir, 'b.zip');
  await createZip(stage, zipA, 'ziggy');
  await createZip(stage, zipB, 'ziggy');
  assert.deepEqual(await readFile(zipA), await readFile(zipB), 'Antigravity ZIP is deterministic');

  const probe = spawnSync('agy', ['plugin', 'validate', '--strict', '--json', zipA], { encoding: 'utf8' });
  if (probe.error?.code === 'ENOENT') return;
  assert.equal(probe.status, 0, probe.stderr || probe.stdout);
  const report = JSON.parse(probe.stdout);
  assert.equal(report.name, 'ziggy');
  assert.equal(report.components.agents, 1);
  assert.equal(report.components.skills, ZSTACK_SKILLS.length);
  assert.deepEqual(report.findings, []);

  // Also validate unified zstack Antigravity bundle and game-director Antigravity ZIP when agy is installed.
  const gdStage = path.join(dir, 'gd-stage');
  await copyGameDirectorAntigravityPackage(root, gdStage);
  const gdZip = path.join(dir, 'gd.zip');
  await createZip(gdStage, gdZip, 'game-director');
  const gdProbe = spawnSync('agy', ['plugin', 'validate', '--strict', '--json', gdZip], { encoding: 'utf8' });
  assert.equal(gdProbe.status, 0, gdProbe.stderr || gdProbe.stdout);
  assert.deepEqual(JSON.parse(gdProbe.stdout).findings, []);

  const unifiedStage = path.join(dir, 'zstack-stage');
  await copyZstackAntigravityBundle(root, unifiedStage);
  const unifiedZip = path.join(dir, 'zstack.zip');
  await createZip(unifiedStage, unifiedZip, 'zstack');
  const unifiedProbe = spawnSync('agy', ['plugin', 'validate', '--strict', '--json', unifiedZip], { encoding: 'utf8' });
  assert.equal(unifiedProbe.status, 0, unifiedProbe.stderr || unifiedProbe.stdout);
  const unifiedReport = JSON.parse(unifiedProbe.stdout);
  assert.equal(unifiedReport.name, 'zstack');
  assert.equal(unifiedReport.components.agents, 2);
  assert.equal(unifiedReport.components.skills, 27);
  assert.deepEqual(unifiedReport.findings, []);
});
