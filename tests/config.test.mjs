import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, mkdir, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { AUTONOMY_MODES, DEFAULTS, extraDirectoryArguments, loadConfig, resolveConfig, validateConfig } from '../scripts/lib/config.mjs';

test('defaults and nearest-scope precedence work independently per setting', () => {
  assert.deepEqual(AUTONOMY_MODES, ['guided', 'full']);
  assert.equal(DEFAULTS.models.ziggy, 'gemini-4-neon');
  assert.equal(DEFAULTS.models.gameDirector, 'auto');
  assert.deepEqual(DEFAULTS.models.antigravity, {
    research: 'Gemini Helium (High)',
    browser: 'Gemini Helium (High)',
    reviewer: 'Gemini Helium (High)',
    playtester: 'Gemini Helium (High)',
    worker: 'inherit',
  });
  assert.deepEqual(DEFAULTS.models.copilot, {
    research: 'gpt-6-luna',
    browser: 'inherit',
    reviewer: 'inherit',
    playtester: 'inherit',
    worker: 'inherit',
  });
  const base = resolveConfig();
  assert.equal(base.value.planApproval, 'auto');
  assert.equal(base.value.autonomy, 'guided');
  assert.deepEqual(base.value.extraDirectories, []);

  const result = resolveConfig([
    { source: 'user', value: { planApproval: 'auto', autonomy: 'full', models: { ziggy: 'front-m', antigravity: { browser: 'flash' }, copilot: { reviewer: 'gpt-5-mini' } } } },
    { source: 'project', value: { planApproval: 'ask', autonomy: 'guided', models: { antigravity: { research: 'Gemini Helium (Medium)' } } } },
    { source: 'session', value: {} },
  ]);
  assert.equal(result.value.planApproval, 'ask');
  assert.equal(result.source.planApproval, 'project');
  assert.equal(result.value.autonomy, 'guided');
  assert.equal(result.source.autonomy, 'project');
  assert.equal(result.value.models.ziggy, 'front-m');
  assert.equal(result.value.models.antigravity.browser, 'flash');
  assert.equal(result.source.models.antigravity.browser, 'user');
  assert.equal(result.value.models.antigravity.research, 'Gemini Helium (Medium)');
  assert.equal(result.source.models.antigravity.research, 'project');
  assert.equal(result.value.models.antigravity.worker, 'inherit');
  assert.equal(result.value.models.copilot.reviewer, 'gpt-5-mini');
  assert.equal(result.value.models.copilot.worker, 'inherit');
});

test('invalid settings and retired/unknown keys are rejected', () => {
  const bad = [
    null, [], { unknown: true }, { bundledSops: 'off' }, { autoApproveEdits: true },
    { planApproval: true }, { planApproval: 'never' },
    { autonomy: 'Full' }, { autonomy: '' },
    { models: { frontdesk: 'auto' } }, { models: { orchestrator: 'auto' } },
    { models: { worker: 'auto' } }, { models: { concierge: 'auto' } }, { models: { ziggy: 'x\nInjected' } },
    { models: { antigravity: 'flash' } }, { models: { antigravity: { unknownRole: 'flash' } } },
    { models: { copilot: { worker: 'bad\nmodel' } } }, { models: { ziggy: 'auto   ' } },
    { extraDirectories: 'one' }, { extraDirectories: [''] }, { extraDirectories: ['a\nb'] },
  ];
  for (const input of bad) assert.throws(() => validateConfig(input), JSON.stringify(input));
});

test('loadConfig resolves user -> project -> session -> CLI flags and ignores legacy .copilot-concierge', async t => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'zstack-config-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const userConfig = path.join(dir, 'user.json');
  const sessionConfig = path.join(dir, 'session.json');
  await mkdir(path.join(dir, '.copilot-concierge'));
  await writeFile(path.join(dir, '.copilot-concierge/config.json'), JSON.stringify({ planApproval: 'ask' }));
  await writeFile(userConfig, JSON.stringify({ planApproval: 'auto', autonomy: 'guided' }));
  assert.equal((await loadConfig({ project: dir, userConfig })).value.planApproval, 'auto');

  await mkdir(path.join(dir, '.zstack'));
  await writeFile(path.join(dir, '.zstack/config.json'), JSON.stringify({ planApproval: 'ask', autonomy: 'full' }));
  await writeFile(sessionConfig, JSON.stringify({ planApproval: 'auto' }));

  const loaded = await loadConfig({ project: dir, userConfig, sessionConfig, autonomy: 'guided' });
  assert.equal(loaded.value.planApproval, 'auto');
  assert.equal(loaded.source.planApproval, `session: ${sessionConfig}`);
  assert.equal(loaded.value.autonomy, 'guided');
  assert.equal(loaded.source.autonomy, 'task: --autonomy');

  await assert.rejects(loadConfig({ project: dir, userConfig: path.join(dir, 'missing.json') }), { code: 'ENOENT' });
  await writeFile(sessionConfig, '{bad json');
  await assert.rejects(loadConfig({ project: dir, userConfig, sessionConfig }), /invalid JSON/);
});

test('extraDirectories accumulate, deduplicate and choose --plugin-dir vs --add-dir', async t => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'zstack-extra-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const pluginDir = path.join(dir, 'team-plugin');
  const plainDir = path.join(dir, 'team-rules');
  await mkdir(pluginDir);
  await mkdir(plainDir);
  await writeFile(path.join(pluginDir, 'plugin.json'), '{"name":"team"}\n');

  const resolved = resolveConfig([
    { source: 'user', base: dir, value: { extraDirectories: ['team-plugin', '~/home-slash', '~\\home-backslash'] } },
    { source: 'project', base: dir, value: { extraDirectories: ['team-rules', pluginDir] } },
  ]);
  assert.deepEqual(resolved.value.extraDirectories, [
    pluginDir,
    path.resolve(dir, path.join(os.homedir(), 'home-slash')),
    path.resolve(dir, path.join(os.homedir(), 'home-backslash')),
    plainDir,
  ]);
  assert.deepEqual(extraDirectoryArguments([pluginDir, plainDir]), ['--plugin-dir', pluginDir, '--add-dir', plainDir]);
});
