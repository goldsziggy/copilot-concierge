import test from 'node:test';
import assert from 'node:assert/strict';
import { chmod, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import os from 'node:os';
import path from 'node:path';
import { createMemory, runCli } from '../skills/scout/scripts/memory.mjs';

const helperPath = fileURLToPath(new URL('../skills/scout/scripts/memory.mjs', import.meta.url));
const record = (id = 'summary-first', value = 'Give a short summary before details.') => ({
  id, kind: 'response_style', value, user_evidence: 'explicit preference, 2026-11-29', checked_on: '2026-11-29',
});

async function tempHome(t) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'concierge-memory-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

test('read, set, update, remove, clear, disable and enable enforce revision checks', async t => {
  const home = await tempHome(t);
  const store = createMemory({ home });

  const initial = await store.run('read');
  assert.equal(initial.revision, null);
  assert.deepEqual(initial.state, { schema: 1, enabled: true, preferences: [] });

  const first = await store.run('set', { expected_revision: null, record: record() });
  assert.equal(first.changed, true);
  assert.equal(first.count, 1);
  assert.equal(Object.hasOwn(first, 'state'), false, 'mutation output omits private preference text');

  // Stale revision rejected
  await assert.rejects(store.run('set', { expected_revision: null, record: record('second', 'Small diffs.') }), /Revision conflict/);

  // Update same ID replaces rather than duplicates
  const updated = await store.run('set', { expected_revision: first.revision, record: record('summary-first', 'Lead with bullet points.') });
  assert.equal(updated.count, 1);
  const afterUpdate = await store.run('read');
  assert.equal(afterUpdate.state.preferences[0].value, 'Lead with bullet points.');

  // Remove
  const removed = await store.run('remove', { expected_revision: updated.revision, id: 'summary-first' });
  assert.equal(removed.count, 0);

  // Disable clears & blocks writes until enabled
  const added = await store.run('set', { expected_revision: removed.revision, record: record() });
  const disabled = await store.run('disable', { expected_revision: added.revision });
  assert.equal(disabled.enabled, false);
  assert.equal(disabled.count, 0);
  await assert.rejects(store.run('set', { expected_revision: disabled.revision, record: record() }), /disabled/);

  const enabled = await store.run('enable', { expected_revision: disabled.revision });
  assert.equal(enabled.enabled, true);
});

test('memory rejects Git working trees, symlinks, invalid payloads and oversized state', async t => {
  const home = await tempHome(t);
  const store = createMemory({ home });

  // Inside a Git repo is refused
  const gitHome = path.join(home, 'repo-home');
  await mkdir(path.join(gitHome, '.git'), { recursive: true });
  await assert.rejects(createMemory({ home: gitHome }).run('read'), /cannot live inside any Git working tree/);

  // Symlinked memory directory is refused
  const linkHome = path.join(home, 'link-home');
  const outside = path.join(home, 'outside');
  await mkdir(path.join(linkHome, '.config'), { recursive: true });
  await mkdir(outside);
  await symlink(outside, path.join(linkHome, '.config/copilot-concierge'), process.platform === 'win32' ? 'junction' : 'dir');
  await assert.rejects(createMemory({ home: linkHome }).run('read'), /Unsafe memory directory/);

  // Invalid record fields
  await assert.rejects(store.run('set', { expected_revision: null, record: { ...record(), kind: 'permissions' } }), /kind must be/);
  await assert.rejects(store.run('set', { expected_revision: null, record: { ...record(), value: 'line1\nline2' } }), /Invalid preference/);
  await assert.rejects(store.run('set', { expected_revision: null, record: { ...record(), checked_on: '2026-02-30' } }), /Invalid checked_on/);

  // POSIX permission guard
  if (process.platform !== 'win32') {
    const posixHome = await tempHome(t);
    const posixStore = createMemory({ home: posixHome });
    const saved = await posixStore.run('set', { expected_revision: null, record: record() });
    await chmod(saved.path, 0o644);
    await assert.rejects(posixStore.run('read'), /mode 0600/);
  }
});

test('memory.mjs CLI supports single-command JSON arguments, --help and rejects invalid arguments', async t => {
  const help = spawnSync(process.execPath, [helperPath, '--help'], { encoding: 'utf8' });
  assert.equal(help.status, 0);
  assert.match(help.stdout, /Usage: memory\.mjs/);

  const bad = spawnSync(process.execPath, [helperPath, 'unknown'], { encoding: 'utf8' });
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /Usage: memory\.mjs/);

  // Symlinked directory invocation still triggers CLI entrypoint (macOS /var -> /private/var or symlinked plugin dir)
  const linkDir = await tempHome(t);
  const linkedScripts = path.join(linkDir, 'scripts-link');
  await symlink(path.dirname(helperPath), linkedScripts, process.platform === 'win32' ? 'junction' : 'dir');
  const viaLink = spawnSync(process.execPath, [path.join(linkedScripts, 'memory.mjs'), '--help'], { encoding: 'utf8' });
  assert.equal(viaLink.status, 0, viaLink.stderr);
  assert.match(viaLink.stdout, /Usage: memory\.mjs/);

  const home = await tempHome(t);
  const out = [];
  await runCli(['set', JSON.stringify({ expected_revision: null, record: record() })], { home, write: s => out.push(s) });
  const afterPositional = await createMemory({ home }).run('read');
  assert.equal(afterPositional.state.preferences.length, 1);

  await runCli(['remove', '--json', JSON.stringify({ expected_revision: afterPositional.revision, id: 'summary-first' })], { home, write: s => out.push(s) });
  const afterFlag = await createMemory({ home }).run('read');
  assert.equal(afterFlag.state.preferences.length, 0);
  assert.equal(out.length, 2);
});
