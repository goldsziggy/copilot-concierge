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
  const directory = await mkdtemp(path.join(os.tmpdir(), 'concierge-validate-'));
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
    assert.match(result.stdout, /Package checks passed: 11 skills, 2 agents/);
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

  // Narrowed worker tools
  const workerFile = path.join(dir, 'com.github.copilot/agents/worker.agent.md');
  const workerOrig = await readFile(workerFile, 'utf8');
  await writeFile(workerFile, workerOrig.replace('user-invocable: false', 'user-invocable: false\ntools: [view]'));
  assert.match(runValidate(dir).stderr, /worker must not restrict tools/);
  await writeFile(workerFile, workerOrig);

  // Third shipped agent
  const extraAgent = path.join(dir, 'com.github.copilot/agents/reviewer.agent.md');
  await writeFile(extraAgent, workerOrig.replace('name: worker', 'name: reviewer'));
  const third = runValidate(dir).stderr;
  assert.match(third, /Concierge ships two agents/);
  assert.match(third, /Expected 2 agents; found 3/);
  await rm(extraAgent);

  // Malformed bundled SOP & unknown Article citation
  const sopFile = path.join(dir, 'skills/sops/procedures/change-review.md');
  const sopOrig = await readFile(sopFile, 'utf8');
  await writeFile(sopFile, sopOrig.replace('## Done when', '## Finished'));
  assert.match(runValidate(dir).stderr, /add a "## Done when" section/);
  await writeFile(sopFile, sopOrig.replace('Article 1', 'Article 12'));
  assert.match(runValidate(dir).stderr, /cites unknown Article 12/);
  await writeFile(sopFile, sopOrig);

  // Missing Article in collapsed articles.md
  const articlesFile = path.join(dir, 'skills/constitution/articles.md');
  const articlesOrig = await readFile(articlesFile, 'utf8');
  await writeFile(articlesFile, articlesOrig.replace(/## Article 11:[\s\S]*$/, ''));
  assert.match(runValidate(dir).stderr, /Expected 11 Articles in skills\/constitution\/articles\.md; found 10/);
  await writeFile(articlesFile, articlesOrig);

  // Missing bundled SOP in Copilot concierge profile and OS-specific skill leak
  const conciergeFile = path.join(dir, 'com.github.copilot/agents/concierge.agent.md');
  const conciergeOrig = await readFile(conciergeFile, 'utf8');
  await writeFile(conciergeFile, conciergeOrig.replace('`change-review`, ', ''));
  assert.match(runValidate(dir).stderr, /com\.github\.copilot\/agents\/concierge\.agent\.md: missing bundled SOP "change-review"/);
  await writeFile(conciergeFile, conciergeOrig);
  const frontFile = path.join(dir, 'skills/concierge-front/SKILL.md');
  const frontOrig = await readFile(frontFile, 'utf8');
  await writeFile(frontFile, frontOrig + '\nUse PowerShell here.\n');
  assert.match(runValidate(dir).stderr, /must stay OS\/vendor-neutral/);
  await writeFile(frontFile, frontOrig);

  // Broken Markdown section anchor
  const readmeFile = path.join(dir, 'README.md');
  const readmeOrig = await readFile(readmeFile, 'utf8');
  await writeFile(readmeFile, readmeOrig.replace('references/install.md', 'references/install.md#nonexistent-section'));
  assert.match(runValidate(dir).stderr, /missing Markdown anchor #nonexistent-section/);
  await writeFile(readmeFile, readmeOrig);
});
