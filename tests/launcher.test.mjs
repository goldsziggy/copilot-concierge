import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { access, chmod, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createConfiguredSession, parseOptions } from '../scripts/configure.mjs';
import { launchSpec, nativeArguments } from '../scripts/launch.mjs';

const launcher = fileURLToPath(new URL('../scripts/launch.mjs', import.meta.url));
const posixOnly = { skip: process.platform === 'win32' ? 'Fake executable shim requires POSIX shebang' : false };

test('nativeArguments passes no permission flags and adds --no-ask-user only for full autonomy', () => {
  const base = autonomy => ({ pluginDirectory: '/tmp/session-x', value: { autonomy, extraDirectories: [], models: { concierge: 'auto' } } });
  const guided = nativeArguments(base('guided'));
  const full = nativeArguments(base('full'));
  assert.deepEqual(full, [...guided, '--no-ask-user']);
  for (const args of [guided, full]) {
    assert.ok(!args.some(flag => /^--(?:allow|yolo|assisted)/.test(flag)));
  }
});

test('launchSpec prefers native executables and safely wraps Windows .cmd shims', () => {
  const args = ['--plugin-dir', 'C:\\Program Files\\Concierge', '--agent', 'copilot-concierge:concierge'];
  assert.deepEqual(launchSpec(args, { platform: 'darwin' }), { command: 'copilot', args, options: {} });

  const winExe = launchSpec(args, {
    platform: 'win32',
    env: { PATH: 'C:\\bin;C:\\npm' },
    exists: p => p === 'C:\\bin\\copilot.exe' || p === 'C:\\npm\\copilot.cmd',
  });
  assert.equal(winExe.command, 'C:\\bin\\copilot.exe');
  assert.deepEqual(winExe.args, args);
  assert.deepEqual(winExe.options, {});

  const winCmd = launchSpec(args, {
    platform: 'win32',
    env: { PATH: 'C:\\npm', ComSpec: 'C:\\Windows\\System32\\cmd.exe' },
    exists: p => p === 'C:\\npm\\copilot.cmd',
  });
  assert.equal(winCmd.command, 'C:\\Windows\\System32\\cmd.exe');
  assert.deepEqual(winCmd.args.slice(0, 3), ['/d', '/s', '/c']);
  assert.match(winCmd.args[3], /^""C:\\npm\\copilot\.cmd" "--plugin-dir" "C:\\Program Files\\Concierge"/);
  assert.equal(winCmd.options.windowsVerbatimArguments, true);

  assert.throws(() => launchSpec(['--plugin-dir', 'C:\\tmp\\%TEMP%'], {
    platform: 'win32',
    env: { PATH: 'C:\\npm' },
    exists: p => p === 'C:\\npm\\copilot.cmd',
  }), /Unsupported character/);
});

test('parseOptions and createConfiguredSession create a minimal runtime copy with configured models', async t => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'concierge-session-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const userConfig = path.join(dir, 'user.json');
  const outputParent = path.join(dir, 'out');
  await writeFile(userConfig, JSON.stringify({ planApproval: 'ask', models: { worker: 'gpt-6.1-sol' } }));

  const options = parseOptions(['--user-config', userConfig, '--project', dir, '--autonomy', 'full', '--output-parent', outputParent]);
  const session = await createConfiguredSession(options);
  assert.equal(session.value.planApproval, 'ask');
  assert.equal(session.value.autonomy, 'full');
  assert.equal(session.value.models.worker, 'gpt-6.1-sol');

  const worker = await readFile(path.join(session.pluginDirectory, 'com.github.copilot/agents/worker.agent.md'), 'utf8');
  assert.match(worker, /^model: "gpt-6\.1-sol"$/m);
  await assert.rejects(access(path.join(session.pluginDirectory, 'tests')), { code: 'ENOENT' });
  assert.throws(() => parseOptions(['--unknown', '1']), /Unknown or incomplete/);
  assert.throws(() => parseOptions(['--autonomy', 'full', '--autonomy', 'guided']), /Repeated option/);
});

test('launch.mjs spawns native copilot in project cwd and cleans up its temporary session directory', posixOnly, async t => {
  const root = await realpath(await mkdtemp(path.join(os.tmpdir(), 'concierge-launcher-')));
  t.after(() => rm(root, { recursive: true, force: true }));
  const bin = path.join(root, 'bin');
  const project = path.join(root, 'project');
  const out = path.join(root, 'out');
  const log = path.join(root, 'log.json');
  const userConfig = path.join(root, 'user.json');
  await Promise.all([bin, project, out].map(d => mkdir(d)));
  await writeFile(userConfig, JSON.stringify({ autonomy: 'full', models: { concierge: 'auto', worker: 'gpt-6.1-sol' } }));

  const fakeCopilot = path.join(bin, 'copilot');
  await writeFile(fakeCopilot, `#!${process.execPath}\nconst fs = require('node:fs');\nconst idx = process.argv.indexOf('--plugin-dir');\nfs.writeFileSync(${JSON.stringify(log)}, JSON.stringify({ cwd: process.cwd(), argv: process.argv.slice(2), pluginExists: idx > -1 && fs.existsSync(process.argv[idx + 1]) }));\n`);
  await chmod(fakeCopilot, 0o755);

  const result = spawnSync(process.execPath, [launcher, '--user-config', userConfig, '--project', project, '--output-parent', out], {
    env: { ...process.env, PATH: bin }, encoding: 'utf8', timeout: 20_000,
  });
  assert.equal(result.status, 0, result.stderr);
  const recorded = JSON.parse(await readFile(log, 'utf8'));
  assert.equal(recorded.cwd, project);
  assert.equal(recorded.pluginExists, true);
  assert.ok(recorded.argv.includes('--no-ask-user'));
  const pluginDir = recorded.argv[recorded.argv.indexOf('--plugin-dir') + 1];
  await assert.rejects(access(pluginDir), { code: 'ENOENT' }, 'temporary session directory cleaned up after exit');
});
