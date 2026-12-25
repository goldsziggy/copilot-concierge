import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { access, mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildRcloneSyncArgs,
  computeRepoFingerprint,
  DEFAULT_REMOTE,
  handleHookEvent,
  isExcludedRelativePath,
  runLockedBackgroundSync,
  syncRepoToGdrive,
} from '../scripts/sync-gdrive.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));

function fakeExec({ hasRclone = true, remotes = ['gdrive-backup:'], syncStatus = 0, syncStderr = '' } = {}) {
  const calls = [];
  const exec = (cmd, args) => {
    calls.push({ cmd, args });
    if (args[0] === 'version') return { status: hasRclone ? 0 : 1, stdout: hasRclone ? 'rclone v1.76.1\n' : '', stderr: '' };
    if (args[0] === 'listremotes') return { status: 0, stdout: `${remotes.join('\n')}\n`, stderr: '' };
    if (args[0] === 'sync') return { status: syncStatus, stdout: '', stderr: syncStderr };
    if (cmd === 'git') return { status: 0, stdout: 'abc1234\n', stderr: '' };
    return { status: 1, stdout: '', stderr: 'unexpected command' };
  };
  return { exec, calls };
}

test('isExcludedRelativePath and computeRepoFingerprint exclude ignored paths and detect edits', async t => {
  assert.equal(isExcludedRelativePath('.git', true), true);
  assert.equal(isExcludedRelativePath('dist', true), true);
  assert.equal(isExcludedRelativePath('node_modules/pkg/index.js', false), true);
  assert.equal(isExcludedRelativePath('.env.local', false), true);
  assert.equal(isExcludedRelativePath('.copilot-concierge/memory.json', false), true);
  assert.equal(isExcludedRelativePath('skills/development/SKILL.md', false), false);

  const dir = await mkdtemp(path.join(os.tmpdir(), 'concierge-gdrive-fp-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await mkdir(path.join(dir, '.git'), { recursive: true });
  await mkdir(path.join(dir, 'dist'), { recursive: true });
  await mkdir(path.join(dir, 'src'), { recursive: true });
  await writeFile(path.join(dir, '.git/HEAD'), 'ref: refs/heads/main\n');
  await writeFile(path.join(dir, 'dist/ignored.zip'), 'zip');
  await writeFile(path.join(dir, '.env.local'), 'SECRET=1\n');
  await writeFile(path.join(dir, 'src/a.txt'), 'hello\n');

  const first = await computeRepoFingerprint(dir);
  assert.equal(first.fileCount, 1);

  // Ignored file changes do not change the fingerprint.
  await writeFile(path.join(dir, 'dist/ignored.zip'), 'zip-2');
  const afterIgnored = await computeRepoFingerprint(dir);
  assert.equal(afterIgnored.fingerprint, first.fingerprint);

  // Synced file changes update the fingerprint.
  await writeFile(path.join(dir, 'src/a.txt'), 'hello world\n');
  const afterEdit = await computeRepoFingerprint(dir);
  assert.notEqual(afterEdit.fingerprint, first.fingerprint);
});

test('handleHookEvent marks dirty on PostToolUse, syncs on Stop when changed, and skips when clean or unchanged', async t => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'concierge-gdrive-hook-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await mkdir(path.join(dir, '.git'), { recursive: true });
  await writeFile(path.join(dir, 'README.md'), '# Test\n');

  // Stop without prior PostToolUse is a no-op.
  const idle = fakeExec();
  const idleRes = await handleHookEvent(dir, { hookEventName: 'Stop' }, { exec: idle.exec });
  assert.equal(idleRes.status, 'skipped');
  assert.equal(idleRes.reason, 'clean');
  assert.equal(idle.calls.length, 0);

  // PostToolUse marks dirty, then Stop runs rclone sync and records state.
  const mark = await handleHookEvent(dir, { hookEventName: 'PostToolUse', toolCall: { name: 'edit_file' } });
  assert.equal(mark.status, 'marked');
  const firstSync = fakeExec();
  const stopRes = await handleHookEvent(dir, { hookEventName: 'Stop' }, { exec: firstSync.exec });
  assert.equal(stopRes.status, 'synced');
  assert.equal(stopRes.remote, DEFAULT_REMOTE);
  assert.ok(firstSync.calls.some(c => c.args[0] === 'sync'));
  await assert.rejects(access(path.join(dir, '.git/gdrive-sync-dirty')), { code: 'ENOENT' });

  // A read-only run_command marks dirty, but Stop skips rclone when content is unchanged.
  await handleHookEvent(dir, { hookEventName: 'PostToolUse', toolCall: { name: 'run_command' } });
  const unchanged = fakeExec();
  const skipRes = await handleHookEvent(dir, { hookEventName: 'Stop' }, { exec: unchanged.exec });
  assert.equal(skipRes.status, 'skipped');
  assert.equal(skipRes.reason, 'unchanged');
  assert.equal(unchanged.calls.some(c => c.args[0] === 'sync'), false);

  // An rclone failure keeps the dirty marker so the next turn retries.
  await writeFile(path.join(dir, 'README.md'), '# Updated\n');
  await handleHookEvent(dir, { hookEventName: 'PostToolUse', toolCall: { name: 'edit_file' } });
  const failing = fakeExec({ syncStatus: 1, syncStderr: 'network offline' });
  const failRes = await handleHookEvent(dir, { hookEventName: 'Stop' }, { exec: failing.exec });
  assert.equal(failRes.status, 'error');
  await access(path.join(dir, '.git/gdrive-sync-dirty'));

  // Background Stop mode queues a detached worker without blocking when content changed.
  const spawned = [];
  const bgRes = await handleHookEvent(dir, { hookEventName: 'Stop' }, {
    background: true,
    spawnSyncWorker: (r, script) => spawned.push({ r, script }),
  });
  assert.equal(bgRes.status, 'queued');
  assert.equal(spawned.length, 1);

  // Locked background sync skips when lockfile is held and runs cleanly once released.
  const lockFile = path.join(dir, '.git/gdrive-sync.lock');
  await writeFile(lockFile, '99999\n');
  const locked = await runLockedBackgroundSync(dir, { exec: fakeExec().exec });
  assert.equal(locked.status, 'skipped');
  assert.equal(locked.reason, 'locked');
  await rm(lockFile);
  const unlocked = await runLockedBackgroundSync(dir, { exec: fakeExec().exec });
  assert.equal(unlocked.status, 'synced');
  await assert.rejects(access(lockFile), { code: 'ENOENT' });
});

test('syncRepoToGdrive fails open cleanly when rclone or remote is missing and builds expected args', async t => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'concierge-gdrive-missing-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await mkdir(path.join(dir, '.git'), { recursive: true });
  await writeFile(path.join(dir, 'file.txt'), 'ok\n');

  const noRclone = fakeExec({ hasRclone: false });
  const res1 = await syncRepoToGdrive(dir, { exec: noRclone.exec });
  assert.equal(res1.status, 'skipped');
  assert.equal(res1.reason, 'rclone_missing');

  const noRemote = fakeExec({ remotes: ['other:'] });
  const res2 = await syncRepoToGdrive(dir, { exec: noRemote.exec });
  assert.equal(res2.status, 'skipped');
  assert.equal(res2.reason, 'remote_missing');

  const args = buildRcloneSyncArgs(dir, DEFAULT_REMOTE, { dryRun: true });
  assert.equal(args[0], 'sync');
  assert.equal(args[2], DEFAULT_REMOTE);
  assert.ok(args.includes('--dry-run'));
  assert.ok(args.includes('.git/**'));
});

test('.agents/hooks.json configures PostToolUse and Stop hooks and --hook emits valid JSON', async () => {
  const hooks = JSON.parse(await readFile(path.join(root, '.agents/hooks.json'), 'utf8'));
  const entry = hooks['concierge-gdrive-sync'];
  assert.ok(entry, 'concierge-gdrive-sync hook entry exists');
  assert.equal(entry.PostToolUse[0].matcher, 'edit_file|write_file|run_command');
  assert.equal(entry.PostToolUse[0].hooks[0].command, 'node ../scripts/sync-gdrive.mjs --hook');
  assert.equal(entry.Stop[0].command, 'node ../scripts/sync-gdrive.mjs --hook');

  const proc = spawnSync(process.execPath, ['../scripts/sync-gdrive.mjs', '--hook'], {
    cwd: path.join(root, '.agents'),
    input: JSON.stringify({ hookEventName: 'SessionStart' }),
    encoding: 'utf8',
  });
  assert.equal(proc.status, 0, proc.stderr);
  assert.deepEqual(JSON.parse(proc.stdout), {});
});
