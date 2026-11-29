import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import os from 'node:os';
import path from 'node:path';
import { copyPackage } from '../scripts/lib/package.mjs';
import { assertNoTrackedLocalState } from '../scripts/release-check.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const localState = [
  ['.copilot-concierge/project-notes.md', 'Synthetic legacy note\n'],
  ['.copilot-concierge/memory.json', '{"synthetic":true}\n'],
  ['.config/copilot-concierge/memory.json', '{"synthetic":true}\n'],
];

async function gitFixture(t) {
  const temporary = await mkdtemp(path.join(os.tmpdir(), 'concierge-release-state-'));
  t.after(() => rm(temporary, { recursive: true, force: true }));
  const directory = path.join(temporary, 'repo');
  await mkdir(directory);
  const emptyConfig = path.join(temporary, 'empty-config');
  await writeFile(emptyConfig, '');
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')));
  env.GIT_CONFIG_GLOBAL = emptyConfig;
  env.GIT_CONFIG_NOSYSTEM = '1';
  const git = (...args) => execFileSync('git', ['-c', 'core.fsmonitor=false', ...args], {
    cwd: directory, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
  });
  git('init', '--quiet');
  return { directory, env, git };
}

async function writeEntry(dir, rel, content) {
  await mkdir(path.dirname(path.join(dir, rel)), { recursive: true });
  await writeFile(path.join(dir, rel), content);
}

test('.gitignore excludes private local state while allowing config and repository knowledge', async t => {
  const { directory, git } = await gitFixture(t);
  await writeFile(path.join(directory, '.gitignore'), await readFile(path.join(root, '.gitignore')));
  for (const [rel, content] of localState) await writeEntry(directory, rel, content);
  const allowed = ['.copilot-concierge/config.json', 'docs/concierge/knowledge.md'];
  for (const rel of allowed) await writeEntry(directory, rel, '# ok\n');

  git('add', '--all');
  const tracked = git('ls-files', '-z').split('\0').filter(Boolean);
  for (const [rel] of localState) assert.ok(!tracked.includes(rel), `${rel} must be ignored`);
  for (const rel of allowed) assert.ok(tracked.includes(rel), `${rel} must remain trackable`);
  assert.doesNotThrow(() => assertNoTrackedLocalState(directory));
});

test('release-check.mjs rejects force-tracked private local state without leaking file contents', async t => {
  const { directory, env, git } = await gitFixture(t);
  await copyPackage(root, directory);
  await writeEntry(directory, 'scripts/release-check.mjs', await readFile(path.join(root, 'scripts/release-check.mjs'), 'utf8'));
  const [rel, sentinel] = localState[1];
  await writeEntry(directory, rel, sentinel);
  git('add', '--force', '--', rel);
  const { version } = JSON.parse(await readFile(path.join(directory, 'plugin.json'), 'utf8'));
  const result = spawnSync(process.execPath, [path.join(directory, 'scripts/release-check.mjs'), '--tag', `v${version}`], {
    cwd: directory, env, encoding: 'utf8',
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Private local state must not be tracked for release/);
  assert.ok(result.stderr.includes(rel));
  assert.ok(!result.stderr.includes(sentinel.trim()));
});
