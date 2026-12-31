import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import os from 'node:os';
import path from 'node:path';
import { copyPackage } from '../scripts/lib/package.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));

async function convertMarkdown(directory, eol) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) await convertMarkdown(file, eol);
    else if (entry.name.endsWith('.md')) {
      const text = (await readFile(file, 'utf8')).replace(/\r\n/g, '\n');
      await writeFile(file, text.replace(/\n/g, eol));
    }
  }
}

async function fixture(t, eol = '\n') {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'zstack-validate-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  await copyPackage(root, directory);
  if (eol !== '\n') await convertMarkdown(directory, eol);
  return directory;
}

const runValidate = directory => spawnSync(process.execPath, [path.join(root, 'scripts/validate.mjs'), directory], { encoding: 'utf8' });

for (const [label, eol] of [['LF', '\n'], ['CRLF', '\r\n']]) {
  test(`validate.mjs passes on ${label} packaged source`, async t => {
    const dir = await fixture(t, eol);
    const result = runValidate(dir);
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /Package checks passed: 11 skills, 1 agents/);
  });
}

test('validate.mjs rejects agent boundary violations, mismatched catalog, broken SOPs and malformed Articles', async t => {
  const dir = await fixture(t);

  // Bad catalog version
  const catalogFile = path.join(dir, '.github/plugin/marketplace.json');
  const catalogOrig = await readFile(catalogFile, 'utf8');
  await writeFile(catalogFile, catalogOrig.replace(/"version": "[^"]+"/, '"version": "0.0.1"'));
  assert.match(runValidate(dir).stderr, /marketplace\.json differs/);
  await writeFile(catalogFile, catalogOrig);

  // Narrowed ziggy tools
  const ziggyFile = path.join(dir, 'com.github.copilot/agents/ziggy.agent.md');
  const ziggyOrig = await readFile(ziggyFile, 'utf8');
  await writeFile(ziggyFile, ziggyOrig.replace('user-invocable: true', 'user-invocable: true\ntools: [view]'));
  assert.match(runValidate(dir).stderr, /ziggy must not restrict tools/);
  await writeFile(ziggyFile, ziggyOrig);

  // Second shipped agent
  const extraAgent = path.join(dir, 'com.github.copilot/agents/reviewer.agent.md');
  await writeFile(extraAgent, ziggyOrig.replace('name: ziggy', 'name: reviewer'));
  const second = runValidate(dir).stderr;
  assert.match(second, /Ziggy ships one agent/);
  assert.match(second, /Expected 1 agent; found 2/);
  await rm(extraAgent);

  // Missing row in ziggy skill-based entry point
  const ziggySkillFile = path.join(dir, 'skills/ziggy/SKILL.md');
  const ziggySkillOrig = await readFile(ziggySkillFile, 'utf8');
  await writeFile(ziggySkillFile, ziggySkillOrig.replace(/^\|[^\n]+\| `review` \|\n/m, ''));
  assert.match(runValidate(dir).stderr, /skills\/ziggy\/SKILL\.md: skill table.*differs from operational skills/);
  await writeFile(ziggySkillFile, ziggySkillOrig);

  // Malformed bundled SOP & unknown Article citation
  const sopFile = path.join(dir, 'skills/sops/procedures/change-review.md');
  const sopOrig = await readFile(sopFile, 'utf8');
  await writeFile(sopFile, sopOrig.replace('## Done when', '## Finished'));
  assert.match(runValidate(dir).stderr, /add a "## Done when" section/);
  await writeFile(sopFile, sopOrig.replace('Article 1', 'Article 12'));
  assert.match(runValidate(dir).stderr, /cites unknown Article 12/);
  await writeFile(sopFile, sopOrig.replace('1. Locate', '1. Run the `nonexistent` SOP and locate'));
  assert.match(runValidate(dir).stderr, /chains unknown SOP "nonexistent"/);
  await writeFile(sopFile, sopOrig);

  // Mutual cycle between bundled SOPs
  const assessSopFile = path.join(dir, 'skills/sops/procedures/informatica-assess.md');
  const assessOrig = await readFile(assessSopFile, 'utf8');
  await writeFile(assessSopFile, assessOrig.replace('1. Inventory', '1. Run the `informatica-migrate` SOP and inventory'));
  assert.match(runValidate(dir).stderr, /SOP chain cycle detected/);
  await writeFile(assessSopFile, assessOrig);

  // Missing Article in collapsed articles.md
  const articlesFile = path.join(dir, 'skills/constitution/articles.md');
  const articlesOrig = await readFile(articlesFile, 'utf8');
  await writeFile(articlesFile, articlesOrig.replace(/## Article 11:[\s\S]*$/, ''));
  assert.match(runValidate(dir).stderr, /Expected 11 Articles in skills\/constitution\/articles\.md; found 10/);
  await writeFile(articlesFile, articlesOrig);

  // OS-specific skill leak & per-skill byte ceiling
  const devFile = path.join(dir, 'skills/development/SKILL.md');
  const devOrig = await readFile(devFile, 'utf8');
  await writeFile(devFile, devOrig + '\nUse PowerShell here.\n');
  assert.match(runValidate(dir).stderr, /must stay OS\/vendor-neutral/);
  await writeFile(devFile, devOrig + '\n' + 'x'.repeat(9000) + '\n');
  assert.match(runValidate(dir).stderr, /shipped skill exceeds 8192 bytes/);
  await writeFile(devFile, devOrig);

  // Broken Markdown section anchor and broken local HTML <img src="...">
  const readmeFile = path.join(dir, 'README.md');
  const readmeOrig = await readFile(readmeFile, 'utf8');
  await writeFile(readmeFile, readmeOrig.replace('references/install.md', 'references/install.md#nonexistent-section'));
  assert.match(runValidate(dir).stderr, /missing Markdown anchor #nonexistent-section/);
  await writeFile(readmeFile, readmeOrig.replace('assets/ziggy-logo.png', 'assets/missing-logo.png'));
  assert.match(runValidate(dir).stderr, /missing local image assets\/missing-logo\.png/);
  await writeFile(readmeFile, readmeOrig + '\n<img src="https://example.com/ok.png" alt="ext">\n');
  assert.equal(runValidate(dir).status, 0);
  await writeFile(readmeFile, readmeOrig);

  // Broken Copilot hook variable (${pluginDir}) or bash-style var in PowerShell
  const hooksFile = path.join(dir, 'com.github.copilot/hooks/hooks.json');
  const hooksOrig = await readFile(hooksFile, 'utf8');
  await writeFile(hooksFile, hooksOrig.replaceAll('COPILOT_HOOK_DIR', 'pluginDir').replace('$env:pluginDir', '${pluginDir}'));
  assert.match(runValidate(dir).stderr, /uses unsupported \$\{pluginDir\}/);
  await writeFile(hooksFile, hooksOrig.replace('$env:COPILOT_HOOK_DIR', '${COPILOT_HOOK_DIR}'));
  assert.match(runValidate(dir).stderr, /powershell command must use \$env:COPILOT_HOOK_DIR/);
  await writeFile(hooksFile, hooksOrig);
});
