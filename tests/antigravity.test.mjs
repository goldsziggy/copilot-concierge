import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import os from 'node:os';
import path from 'node:path';
import { copyAntigravityPackage, copyPackage, createZip } from '../scripts/lib/package.mjs';
import { syncAntigravity, SHARED_ANTIGRAVITY_SKILLS } from '../scripts/sync-antigravity.mjs';
import { ANTIGRAVITY_VERIFIED_TOOLS, validateRoot, yamlList } from '../scripts/validate.mjs';
import { CONCIERGE_SKILLS, frontmatter } from '../scripts/check-custom.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = async rel => (await readFile(new URL(`../${rel}`, import.meta.url), 'utf8')).replace(/\r\n/g, '\n');

const blockFields = (text, marker) => {
  const match = text.match(new RegExp(`${marker}\\n([\\s\\S]*?)\\n\`\`\``));
  assert.ok(match, `Missing template block: ${marker}`);
  return match[1].split('\n').map(line => line.match(/^([a-z][a-z -]*):/)?.[1]).filter(Boolean);
};

async function dualFixture(t) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'concierge-agy-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await copyPackage(root, dir);
  await copyAntigravityPackage(root, path.join(dir, 'antigravity'));
  return dir;
}

test('Antigravity plugin ships two agents within budgets, verified tools and shared skills', async () => {
  const result = await validateRoot(root);
  assert.deepEqual(result.errors, []);
  assert.ok(result.antigravity, 'repo root validates antigravity plugin');
  assert.equal(result.antigravity.agents, 2);
  assert.equal(result.antigravity.skills, CONCIERGE_SKILLS.length);

  const agentFiles = (await readdir(new URL('../antigravity/agents/', import.meta.url))).sort();
  assert.deepEqual(agentFiles, ['concierge-worker.md', 'concierge.md']);

  const concierge = await read('antigravity/agents/concierge.md');
  const worker = await read('antigravity/agents/concierge-worker.md');
  const cMeta = frontmatter(concierge);
  const wMeta = frontmatter(worker);
  assert.deepEqual(cMeta.problems, []);
  assert.deepEqual(wMeta.problems, []);

  assert.equal(cMeta.fields.mainAgent, 'true');
  assert.equal(cMeta.fields.subagent, 'false');
  assert.equal(cMeta.fields.inheritMcp, 'false');
  assert.equal(wMeta.fields.mainAgent, 'false');
  assert.equal(wMeta.fields.subagent, 'true');
  assert.equal(wMeta.fields.model, 'inherit');
  assert.equal(wMeta.fields.inheritMcp, 'true');

  const cTools = yamlList(cMeta.raw, 'tools');
  const wTools = yamlList(wMeta.raw, 'tools');
  for (const tool of [...cTools, ...wTools]) {
    assert.ok(ANTIGRAVITY_VERIFIED_TOOLS.includes(tool), `verified tool ${tool}`);
  }
  assert.ok(!cTools.includes('edit_file') && !cTools.includes('write_file') && !cTools.includes('run_command'));
  assert.ok(!wTools.includes('ask_question'));
  assert.ok(!wTools.includes('schedule'), 'concierge-worker omits unused schedule tool');
  assert.ok(wTools.includes('list_plugin_accounts'), 'concierge-worker can inspect plugin accounts');

  assert.ok(Buffer.byteLength(concierge) < 5000, 'antigravity concierge stays under 5 KB');
  assert.ok(Buffer.byteLength(worker) < 16000, 'antigravity concierge-worker stays under 16 KB');

  const builder = await read('antigravity/skills/skill-builder/SKILL.md');
  for (const name of CONCIERGE_SKILLS) assert.ok(builder.includes(`\`${name}\``), `antigravity skill-builder reserves ${name}`);

  const orchestrate = await read('antigravity/skills/orchestrate/SKILL.md');
  const briefFields = blockFields(concierge, 'CONCIERGE-BRIEF');
  for (const field of ['objective', 'objective-id', 'request', 'settings', 'progress']) {
    assert.ok(briefFields.includes(field), `antigravity brief has ${field}`);
  }
  assert.ok(!briefFields.includes('understanding'), 'antigravity brief omits redundant understanding field');
  for (const field of ['objective-id', 'handoff-id', 'mode', 'scope', 'skills', 'rules', 'return']) {
    assert.ok(blockFields(orchestrate, 'CONCIERGE-HANDOFF').includes(field), `antigravity handoff has ${field}`);
  }
  const reportFields = blockFields(worker, 'CONCIERGE-REPORT');
  for (const field of ['status', 'objective', 'objective-id', 'plan approval', 'autonomy', 'message', 'evidence', 'decided for the user', 'suggestions', 'tasks', 'progress']) {
    assert.ok(reportFields.includes(field), `antigravity report has ${field}`);
  }
  assert.match(orchestrate, /proof\/screenshot file paths/i, 'antigravity handoff return requires proof/screenshot paths');
  const front = await read('antigravity/skills/concierge-front/SKILL.md');
  assert.ok(front.includes('### Evidence'), 'antigravity concierge-front renders a quick Markdown evidence view');
  const progressBlock = worker.match(/```text\n(request:[\s\S]*?)\n```/)?.[1];
  assert.ok(progressBlock, 'antigravity progress template exists');
  assert.doesNotMatch(progressBlock, /[{}]/, 'antigravity progress template has no JSON braces');
});

test('validateRoot catches Antigravity manifest drift, tool violations, extra agents and skill drift', async t => {
  const dir = await dualFixture(t);

  // Version mismatch
  const manifestPath = path.join(dir, 'antigravity/plugin.json');
  const manifestOrig = await readFile(manifestPath, 'utf8');
  await writeFile(manifestPath, manifestOrig.replace(/"version": "[^"]+"/, '"version": "0.0.1"'));
  assert.match((await validateRoot(dir)).errors.join('\n'), /antigravity\/plugin\.json: version/);
  await writeFile(manifestPath, manifestOrig);

  // Unverified tool name and forbidden tool on concierge
  const conciergePath = path.join(dir, 'antigravity/agents/concierge.md');
  const conciergeOrig = await readFile(conciergePath, 'utf8');
  await writeFile(conciergePath, conciergeOrig.replace('  - manage_task', '  - manage_task\n  - edit_file\n  - bogus_tool'));
  const toolErrors = (await validateRoot(dir)).errors.join('\n');
  assert.match(toolErrors, /must not declare work tool "edit_file"/);
  assert.match(toolErrors, /unverified Antigravity tool "bogus_tool"/);
  await writeFile(conciergePath, conciergeOrig);

  // ask_question on worker and mounted skills mismatch
  const workerPath = path.join(dir, 'antigravity/agents/concierge-worker.md');
  const workerOrig = await readFile(workerPath, 'utf8');
  await writeFile(workerPath, workerOrig.replace('  - list_plugin_accounts', '  - list_plugin_accounts\n  - ask_question'));
  assert.match((await validateRoot(dir)).errors.join('\n'), /must not call ask_question/);
  await writeFile(workerPath, workerOrig.replace('  - skills/plan\n', ''));
  assert.match((await validateRoot(dir)).errors.join('\n'), /mounted skills.*differ from skill table/);
  await writeFile(workerPath, workerOrig);

  // Missing bundled SOP reference in antigravity concierge profile
  await writeFile(conciergePath, conciergeOrig.replace('`change-review`, ', ''));
  assert.match((await validateRoot(dir)).errors.join('\n'), /antigravity\/agents\/concierge\.md: missing bundled SOP "change-review"/);
  await writeFile(conciergePath, conciergeOrig);

  // Third agent
  const extraAgent = path.join(dir, 'antigravity/agents/reviewer.md');
  await writeFile(extraAgent, workerOrig.replace('name: concierge-worker', 'name: reviewer'));
  const thirdErrors = (await validateRoot(dir)).errors.join('\n');
  assert.match(thirdErrors, /Antigravity Concierge ships two agents/);
  assert.match(thirdErrors, /antigravity: Expected 2 agents; found 3/);
  await rm(extraAgent);

  // Shared skill drift + syncAntigravity recovery
  const driftedSkill = path.join(dir, 'antigravity/skills', SHARED_ANTIGRAVITY_SKILLS[0], 'SKILL.md');
  await writeFile(driftedSkill, (await readFile(driftedSkill, 'utf8')) + '\nDrift line.\n');
  assert.match((await validateRoot(dir)).errors.join('\n'), /differs from skills\//);
  await syncAntigravity(dir);
  assert.deepEqual((await validateRoot(dir)).errors, []);
});

test('copyAntigravityPackage builds a deterministic ZIP accepted by agy plugin validate when installed', async t => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'concierge-agy-zip-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const stage = path.join(dir, 'stage');
  await copyAntigravityPackage(root, stage);
  const zipA = path.join(dir, 'a.zip');
  const zipB = path.join(dir, 'b.zip');
  await createZip(stage, zipA, 'concierge');
  await createZip(stage, zipB, 'concierge');
  assert.deepEqual(await readFile(zipA), await readFile(zipB), 'Antigravity ZIP is deterministic');

  const probe = spawnSync('agy', ['plugin', 'validate', '--strict', '--json', zipA], { encoding: 'utf8' });
  if (probe.error?.code === 'ENOENT') return;
  assert.equal(probe.status, 0, probe.stderr || probe.stdout);
  const report = JSON.parse(probe.stdout);
  assert.equal(report.name, 'concierge');
  assert.equal(report.components.agents, 2);
  assert.equal(report.components.skills, CONCIERGE_SKILLS.length);
  assert.deepEqual(report.findings, []);
});
