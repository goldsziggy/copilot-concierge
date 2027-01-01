import test from 'node:test';
import assert from 'node:assert/strict';
import { access, mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import os from 'node:os';
import path from 'node:path';
import {
  copyEntry,
  copyGrokBotPackage,
  copyGrokPluginPackage,
  copyPackage,
  createZip,
  GAME_DIRECTOR_DIR,
  GROK_BOTS_DIR,
  GROK_DIR,
} from '../scripts/lib/package.mjs';
import { GROK_BOTS, GROK_MARKETPLACE_FILE, GROK_WORKFLOWS, syncGrok } from '../scripts/sync-grok.mjs';
import { validateGrok, validateRoot } from '../scripts/validate.mjs';
import { handleGrokHookEvent } from '../grok/hooks/zstack-grok-hook.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));

test('validateRoot validates grok plugin: 1 pin-free agent, 26 skills, 4 daemon workflows, and auto defaults', async () => {
  const result = await validateRoot(root);
  assert.deepEqual(result.errors, []);
  assert.ok(result.grok, 'validateRoot validates grok/');
  assert.equal(result.grok.agents, 1);
  assert.equal(result.grok.skills, 26);
  assert.equal(result.grok.workflows, GROK_WORKFLOWS.length);
  assert.equal(result.grok.bots, GROK_BOTS.length);

  const gs = await readFile(path.join(root, GROK_DIR, 'skills/gamestudio/SKILL.md'), 'utf8');
  assert.match(gs, /planApproval: auto/);
  assert.match(gs, /pilot_approval: auto/);
  assert.doesNotMatch(gs, /Gemini (?:Carbon|Neon|Helium)/i);
});

test('validateGrok detects skill drift, model pins, and recovers cleanly via syncGrok', async t => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'zstack-grok-val-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await copyPackage(root, dir);
  await copyEntry(path.join(root, GAME_DIRECTOR_DIR), path.join(dir, GAME_DIRECTOR_DIR));
  await copyEntry(path.join(root, GROK_DIR), path.join(dir, GROK_DIR));
  await copyEntry(path.join(root, GROK_BOTS_DIR), path.join(dir, GROK_BOTS_DIR));
  await copyEntry(path.join(root, GROK_MARKETPLACE_FILE), path.join(dir, GROK_MARKETPLACE_FILE));
  const manifest = JSON.parse(await readFile(path.join(dir, 'plugin.json'), 'utf8'));

  // Catch model pin added to grok agent
  const agentPath = path.join(dir, GROK_DIR, 'agents/game-director.md');
  const origAgent = await readFile(agentPath, 'utf8');
  await writeFile(agentPath, origAgent.replace('mcpInheritance: all', 'mcpInheritance: all\nmodel: claude-opus'));
  assert.match((await validateGrok(dir, manifest)).errors.join('\n'), /must not pin a model/);
  await writeFile(agentPath, origAgent);

  // Catch skill drift and recover via syncGrok
  const drifted = path.join(dir, GROK_DIR, 'skills/constitution/SKILL.md');
  await writeFile(drifted, (await readFile(drifted, 'utf8')) + '\nDrift.\n');
  assert.match((await validateGrok(dir, manifest)).errors.join('\n'), /differs from skills\/constitution\/SKILL\.md/);
  await syncGrok(dir);
  assert.deepEqual((await validateGrok(dir, manifest)).errors, []);
});

test('zstack-grok-hook enforces secret guard, binary asset guard, and post-capture Stop verification', async t => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'zstack-grok-hook-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const gameDir = path.join(dir, 'sample-game');
  const stateDir = path.join(dir, 'state');
  await mkdir(gameDir, { recursive: true });
  await writeFile(path.join(gameDir, 'package.json'), JSON.stringify({ dependencies: { phaser: '^3.88.0' } }));

  // PreToolUse denies secret reads and binary engine asset text edits
  const secretDeny = handleGrokHookEvent({
    hook_event_name: 'PreToolUse',
    toolName: 'Read',
    toolInput: { file_path: '/repo/.env.production' },
    workspaceRoot: gameDir,
  }, { stateDir });
  assert.equal(secretDeny.decision, 'deny');

  const binDeny = handleGrokHookEvent({
    hook_event_name: 'PreToolUse',
    toolName: 'Edit',
    toolInput: { path: 'Content/Hero.uasset' },
    workspaceRoot: gameDir,
  }, { stateDir });
  assert.equal(binDeny.decision, 'deny');

  const srcAllow = handleGrokHookEvent({
    hook_event_name: 'PreToolUse',
    toolName: 'Edit',
    toolInput: { path: 'src/hud.ts' },
    workspaceRoot: gameDir,
  }, { stateDir });
  assert.equal(srcAllow.decision, 'allow');

  // Stop allows when no capture happened yet, blocks after post-capture visual edit, allows after fresh capture
  const sessionId = 'sess-1';
  assert.equal(handleGrokHookEvent({ hook_event_name: 'Stop', sessionId, workspaceRoot: gameDir }, { now: 1000, stateDir }), null);

  // Capture succeeds at t=2000
  handleGrokHookEvent({
    hook_event_name: 'PostToolUse',
    sessionId,
    workspaceRoot: gameDir,
    toolName: 'Bash',
    toolInput: { command: 'node scripts/playtest-qa.mjs' },
    toolResult: { exit_code: 0 },
  }, { now: 2000, stateDir });
  assert.equal(handleGrokHookEvent({ hook_event_name: 'Stop', sessionId, workspaceRoot: gameDir }, { now: 2500, stateDir }), null);

  // Gameplay/UI edit after capture at t=3000 -> Stop blocks once
  handleGrokHookEvent({
    hook_event_name: 'PostToolUse',
    sessionId,
    workspaceRoot: gameDir,
    toolName: 'Edit',
    toolInput: { path: 'src/ui/hud.ts' },
  }, { now: 3000, stateDir });
  const stopBlock = handleGrokHookEvent({ hook_event_name: 'Stop', sessionId, workspaceRoot: gameDir }, { now: 3500, stateDir });
  assert.equal(stopBlock?.decision, 'block');
  assert.match(stopBlock?.reason || '', /Unverified post-capture edit/);

  // Re-capture at t=4000 clears the block cleanly
  handleGrokHookEvent({
    hook_event_name: 'PostToolUse',
    sessionId,
    workspaceRoot: gameDir,
    toolName: 'Bash',
    toolInput: { command: 'node scripts/playtest-qa.mjs' },
    toolResult: { exit_code: 0 },
  }, { now: 4000, stateDir });
  assert.equal(handleGrokHookEvent({ hook_event_name: 'Stop', sessionId, workspaceRoot: gameDir }, { now: 4500, stateDir }), null);
});

test('copyGrokPluginPackage and copyGrokBotPackage produce clean deterministic ZIPs', async t => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'zstack-grok-pkg-'));
  t.after(() => rm(dir, { recursive: true, force: true }));

  const pluginStage = path.join(dir, 'plugin');
  await copyGrokPluginPackage(root, pluginStage);
  await access(path.join(pluginStage, 'plugin.json'));
  await access(path.join(pluginStage, 'agents/game-director.md'));
  await access(path.join(pluginStage, 'hooks/hooks.json'));
  await access(path.join(pluginStage, 'workflows/game-factory.js'));
  await access(path.join(pluginStage, 'skills/gamestudio/roles/playtester.md'));

  const botStage = path.join(dir, 'bot');
  await copyGrokBotPackage(root, botStage);
  await access(path.join(botStage, 'README.md'));
  for (const botId of GROK_BOTS) {
    await access(path.join(botStage, botId, 'BOT.md'));
    await access(path.join(botStage, botId, 'manifest.json'));
    await access(path.join(botStage, botId, 'workflows/constitution/articles.md'));
  }
  await access(path.join(botStage, '00-studio-director/workflows/sop-feature-factory/SKILL.md'));
  await access(path.join(botStage, '05-playtester-qa/workflows/sop-playtest/SKILL.md'));

  const zipA = path.join(dir, 'bot-a.zip');
  const zipB = path.join(dir, 'bot-b.zip');
  await createZip(botStage, zipA, 'grok-bots');
  await createZip(botStage, zipB, 'grok-bots');
  assert.deepEqual(await readFile(zipA), await readFile(zipB), 'GrokBot ZIP is deterministic');
});
