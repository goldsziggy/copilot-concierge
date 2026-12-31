import test from 'node:test';
import assert from 'node:assert/strict';
import { access, mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import os from 'node:os';
import path from 'node:path';
import {
  buildAnchorMessage,
  classifySubagentRole,
  DEFAULT_ANTIGRAVITY_MODELS,
  handleAntigravityHookEvent,
  inspectTranscript,
  resolveAntigravityModels,
} from '../antigravity/hooks/zstack-hook.mjs';
import {
  COPILOT_REANCHOR_INTERVAL,
  handleCopilotHookEvent,
} from '../com.github.copilot/hooks/zstack-hook.mjs';
import { parseUpdateArgs, updateAntigravityPlugins } from '../scripts/update-antigravity.mjs';

const repoRoot = fileURLToPath(new URL('../', import.meta.url));

test('Antigravity hook stays silent on unrelated sessions, avoids false transcript matches, and anchors once per compaction', async t => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'zstack-hook-agy-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const transcript = path.join(dir, 'transcript.jsonl');

  // Tool output mentioning skills/ziggy/SKILL.md or "# Resuming from a compaction" must NOT activate zstack or count as a compaction.
  await writeFile(transcript, [
    '{"type":"USER_INPUT","content":"hello world"}',
    '{"type":"GENERIC","content":"diff --git a/skills/ziggy/SKILL.md b/skills/ziggy/SKILL.md\\n# Resuming from a compaction"}',
    '{"type":"PLANNER_RESPONSE","content":"We handle # Resuming from a compaction in hooks."}',
  ].join('\n') + '\n');
  assert.deepEqual(inspectTranscript(transcript), { persona: null, compactions: 0 });
  assert.deepEqual(handleAntigravityHookEvent({
    hookEventName: 'PreInvocation',
    invocationNum: 0,
    conversationId: 'conv-other',
    artifactDirectoryPath: dir,
    transcriptPath: transcript,
    lastUserInput: 'hello world',
  }), {});
  // Non-zstack PreToolUse must explicitly return { decision: 'allow' } (never empty {}).
  assert.deepEqual(handleAntigravityHookEvent({
    hookEventName: 'PreToolUse',
    conversationId: 'conv-other',
    artifactDirectoryPath: dir,
    transcriptPath: transcript,
    toolCall: { name: 'invoke_subagent', args: { TypeName: 'research', Role: 'Scout' } },
  }), { decision: 'allow' });

  // Reading repo source skills (not installed plugin paths) must NOT activate zstack.
  await writeFile(transcript, [
    '{"type":"USER_INPUT","content":"edit zstack repo"}',
    '{"type":"PLANNER_RESPONSE","tool_calls":[{"name":"read_file","args":{"Path":"\\"C:\\\\Users\\\\Z\\\\scratch\\\\zstack\\\\skills\\\\ziggy\\\\SKILL.md\\""}}]}',
  ].join('\n') + '\n');
  assert.equal(inspectTranscript(transcript).persona, null);

  // Auto-loading an installed plugin skill activates the matching persona without /game-director in USER_INPUT.
  await writeFile(transcript, [
    '{"type":"USER_INPUT","content":"run a balance check across all units"}',
    '{"type":"PLANNER_RESPONSE","tool_calls":[{"name":"read_file","args":{"Path":"\\"C:\\\\Users\\\\Z\\\\.gemini\\\\config\\\\plugins\\\\game-director\\\\skills\\\\sop-balance-pass\\\\SKILL.md\\""}}]}',
    '{"type":"CHECKPOINT","content":"# Resuming from a compaction\\nSummary..."}',
  ].join('\n') + '\n');
  assert.deepEqual(inspectTranscript(transcript), { persona: 'game-director', compactions: 1 });

  // Activate /game-director then switch to /ziggy -> latest user activation wins; shared core skill read from game-director plugin does NOT clobber ziggy.
  await writeFile(transcript, [
    '{"type":"USER_INPUT","content":"/game-director audit perf"}',
    '{"type":"USER_INPUT","content":"/ziggy switch to ziggy"}',
    '{"type":"PLANNER_RESPONSE","tool_calls":[{"name":"read_file","args":{"Path":"\\"C:\\\\Users\\\\Z\\\\.gemini\\\\config\\\\plugins\\\\game-director\\\\skills\\\\constitution\\\\SKILL.md\\""}}]}',
  ].join('\n') + '\n');
  assert.equal(inspectTranscript(transcript).persona, 'ziggy');

  // Mid-turn compaction (invocationNum > 0) anchors IMMEDIATELY once (0 steps late) and stays idempotent.
  await writeFile(transcript, [
    '{"type":"USER_INPUT","content":"/game-director audit perf"}',
    '{"type":"CHECKPOINT","content":"# Resuming from a compaction\\nSummary..."}',
    '{"type":"GENERIC","content":"File contains # Resuming from a compaction literal"}',
  ].join('\n') + '\n');
  const anchored = handleAntigravityHookEvent({
    hookEventName: 'PreInvocation',
    invocationNum: 14,
    conversationId: 'conv-gd',
    artifactDirectoryPath: dir,
    transcriptPath: transcript,
    lastUserInput: 'audit perf',
    cwd: dir,
  }, { homeDir: dir });
  assert.equal(anchored.injectSteps?.length, 1);
  const msg = anchored.injectSteps[0].systemMessage.systemMessage;
  assert.match(msg, /active persona=game-director/);
  assert.match(msg, /## Playtest & feel check/);
  assert.match(msg, /Gemini Helium \(High\)/);
  assert.match(msg, /already-loaded zstack skills/);
  assert.match(msg, /quality over rough/i);
  assert.match(msg, /never gym-only/i);
  assert.match(msg, /post-capture visual/i);
  assert.match(msg, /Feature Queue Ledger/i);

  // Per-role overrides appear accurately in anchor message
  const customMsg = buildAnchorMessage('ziggy', { ...DEFAULT_ANTIGRAVITY_MODELS, browser: 'flash' });
  assert.match(customMsg, /browser="flash"/);
  assert.match(customMsg, /research="Gemini Helium \(High\)"/);

  // Next invocation (mid-turn or next turn) without a new real CHECKPOINT -> silent (idempotent)
  assert.deepEqual(handleAntigravityHookEvent({
    hookEventName: 'PreInvocation',
    invocationNum: 15,
    conversationId: 'conv-gd',
    artifactDirectoryPath: dir,
    transcriptPath: transcript,
    lastUserInput: 'audit perf',
  }), {});
  assert.deepEqual(handleAntigravityHookEvent({
    hookEventName: 'PreInvocation',
    invocationNum: 0,
    conversationId: 'conv-gd',
    artifactDirectoryPath: dir,
    transcriptPath: transcript,
    lastUserInput: 'next step',
  }), {});
});

test('Antigravity PreToolUse enforces sub-agent model defaults, respects word boundaries, and stops manage_task polling loops', async t => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'zstack-hook-tools-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const transcript = path.join(dir, 'transcript.jsonl');
  await writeFile(transcript, '{"type":"USER_INPUT","content":"/ziggy run audit"}\n');

  // "Preview" must NOT be misclassified as "reviewer"; built-in specialists keep native tier.
  assert.equal(classifySubagentRole('custom', 'UI Preview Builder'), null);
  assert.equal(classifySubagentRole('custom', 'Code Reviewer'), 'reviewer');
  assert.equal(classifySubagentRole('image-generator', 'UI Mock Artist'), null);
  assert.equal(classifySubagentRole('teamwork', 'Game Rework Team'), null);

  // Default research/browser model rewrite when Model omitted or inherit on Gemini hosts
  const researchRes = handleAntigravityHookEvent({
    hookEventName: 'PreToolUse',
    conversationId: 'conv-zig',
    artifactDirectoryPath: dir,
    transcriptPath: transcript,
    modelName: 'gemini-4-neon-xhigh',
    cwd: dir,
    toolCall: { name: 'invoke_subagent', args: { TypeName: 'research', Role: 'Code Auditor', Prompt: 'audit' } },
  }, { homeDir: dir });
  assert.equal(researchRes.decision, 'allow');
  assert.deepEqual(researchRes.overwrite, { Model: DEFAULT_ANTIGRAVITY_MODELS.research });

  // Non-Gemini host session (e.g. Claude Opus 5.5) falls back to universal "flash" tier
  const claudeHostRes = handleAntigravityHookEvent({
    hookEventName: 'PreToolUse',
    conversationId: 'conv-zig',
    artifactDirectoryPath: dir,
    transcriptPath: transcript,
    modelName: 'claude-opus-5-5-high',
    cwd: dir,
    toolCall: { name: 'invoke_subagent', args: { TypeName: 'research', Role: 'Code Auditor', Prompt: 'audit' } },
  }, { homeDir: dir });
  assert.deepEqual(claudeHostRes, { decision: 'allow', overwrite: { Model: 'flash' } });

  // Built-in image-generator and teamwork keep native model (no overwrite)
  assert.deepEqual(handleAntigravityHookEvent({
    hookEventName: 'PreToolUse',
    conversationId: 'conv-zig',
    artifactDirectoryPath: dir,
    transcriptPath: transcript,
    cwd: dir,
    toolCall: { name: 'invoke_subagent', args: { TypeName: 'image-generator', Role: 'UI Mock', Prompt: 'draw' } },
  }, { homeDir: dir }), { decision: 'allow' });

  // Explicit model choice is preserved
  const explicitRes = handleAntigravityHookEvent({
    hookEventName: 'PreToolUse',
    conversationId: 'conv-zig',
    artifactDirectoryPath: dir,
    transcriptPath: transcript,
    cwd: dir,
    toolCall: { name: 'invoke_subagent', args: { TypeName: 'browser', Role: 'UI Check', Model: 'flash', Prompt: 'shot' } },
  }, { homeDir: dir });
  assert.deepEqual(explicitRes, { decision: 'allow' });

  // On Gemini Carbon hosts, built-in `worker` rewrites to `self` on Gemini Neon (XHigh) (since Antigravity's built-in
  // worker hard-inherits the parent model), custom engineering roles pin to Gemini Neon (XHigh), and playtesters stay Helium.
  const carbonWorkerRes = handleAntigravityHookEvent({
    hookEventName: 'PreToolUse',
    conversationId: 'conv-zig-carbon',
    artifactDirectoryPath: dir,
    transcriptPath: transcript,
    modelName: 'gemini-4-carbon-high',
    cwd: dir,
    toolCall: { name: 'invoke_subagent', args: { TypeName: 'worker', Role: 'Gameplay Engineer', Model: 'inherit', Prompt: 'implement combat' } },
  }, { homeDir: dir });
  assert.deepEqual(carbonWorkerRes, { decision: 'allow', overwrite: { TypeName: 'self', Model: 'Gemini Neon (XHigh)' } });

  // Even if caller already passed Model: "Gemini Neon (XHigh)" on built-in `worker`, rewrite TypeName -> `self` so it doesn't hard-inherit Carbon.
  const carbonWorkerExplicitModelRes = handleAntigravityHookEvent({
    hookEventName: 'PreToolUse',
    conversationId: 'conv-zig-carbon',
    artifactDirectoryPath: dir,
    transcriptPath: transcript,
    modelName: 'gemini-4-carbon-high',
    cwd: dir,
    toolCall: { name: 'invoke_subagent', args: { TypeName: 'worker', Role: 'F1 Engineer', Model: 'Gemini Neon (XHigh)', Prompt: 'build F1' } },
  }, { homeDir: dir });
  assert.deepEqual(carbonWorkerExplicitModelRes, { decision: 'allow', overwrite: { TypeName: 'self' } });

  const carbonCustomEngRes = handleAntigravityHookEvent({
    hookEventName: 'PreToolUse',
    conversationId: 'conv-zig-carbon',
    artifactDirectoryPath: dir,
    transcriptPath: transcript,
    modelName: 'gemini-pro-orchestrator',
    cwd: dir,
    toolCall: { name: 'invoke_subagent', args: { TypeName: 'custom', Role: 'Engine Architect', Prompt: 'refactor loop' } },
  }, { homeDir: dir });
  assert.deepEqual(carbonCustomEngRes, { decision: 'allow', overwrite: { Model: 'Gemini Neon (XHigh)' } });

  // Orchestrator (Neon) id must NOT trigger Carbon worker rewrite.
  const neonOrchRes = handleAntigravityHookEvent({
    hookEventName: 'PreToolUse',
    conversationId: 'conv-zig-neon-orch',
    artifactDirectoryPath: dir,
    transcriptPath: transcript,
    modelName: 'gemini-pro-orchestrator-neon',
    cwd: dir,
    toolCall: { name: 'invoke_subagent', args: { TypeName: 'worker', Role: 'Coder', Model: 'inherit', Prompt: 'edit' } },
  }, { homeDir: dir });
  assert.deepEqual(neonOrchRes, { decision: 'allow' });

  // Explicit model on `self` is respected untouched on Carbon hosts.
  const carbonExplicitRes = handleAntigravityHookEvent({
    hookEventName: 'PreToolUse',
    conversationId: 'conv-zig-carbon',
    artifactDirectoryPath: dir,
    transcriptPath: transcript,
    modelName: 'gemini-4-carbon-high',
    cwd: dir,
    toolCall: { name: 'invoke_subagent', args: { TypeName: 'self', Role: 'Coder', Model: 'Gemini Neon (High)', Prompt: 'edit' } },
  }, { homeDir: dir });
  assert.deepEqual(carbonExplicitRes, { decision: 'allow' });

  // Worker keeps inherit (not overwritten) on non-Carbon hosts
  const workerRes = handleAntigravityHookEvent({
    hookEventName: 'PreToolUse',
    conversationId: 'conv-zig',
    artifactDirectoryPath: dir,
    transcriptPath: transcript,
    modelName: 'gemini-4-neon-xhigh',
    cwd: dir,
    toolCall: { name: 'invoke_subagent', args: { TypeName: 'worker', Role: 'Coder', Model: 'inherit', Prompt: 'edit' } },
  }, { homeDir: dir });
  assert.deepEqual(workerRes, { decision: 'allow' });

  // Project .zstack/config.json overrides sub-agent model
  await mkdir(path.join(dir, '.zstack'), { recursive: true });
  await writeFile(path.join(dir, '.zstack', 'config.json'), JSON.stringify({
    models: { antigravity: { browser: 'Gemini Helium (Medium)' } },
  }));
  assert.equal(resolveAntigravityModels(dir, dir).browser, 'Gemini Helium (Medium)');
  const overriddenRes = handleAntigravityHookEvent({
    hookEventName: 'PreToolUse',
    conversationId: 'conv-zig',
    artifactDirectoryPath: dir,
    transcriptPath: transcript,
    cwd: dir,
    toolCall: { name: 'invoke_subagent', args: { TypeName: 'browser', Role: 'UI Check', Model: 'inherit', Prompt: 'shot' } },
  }, { homeDir: dir });
  assert.deepEqual(overriddenRes.overwrite, { Model: 'Gemini Helium (Medium)' });

  // manage_task(status) allows 2 calls, deduplicates co-installed plugin invocations with same toolCall.id,
  // and denies 3rd poll even when spaced 10 minutes apart across a slow build.
  const poll1 = {
    hookEventName: 'PreToolUse',
    conversationId: 'conv-zig',
    artifactDirectoryPath: dir,
    transcriptPath: transcript,
    toolCall: { id: 'tc-poll-1', name: 'manage_task', args: { Action: 'status', TaskId: 'task-42' } },
  };
  assert.equal(handleAntigravityHookEvent(poll1, { now: 1_000 }).decision, 'allow');
  // Duplicate call for same toolCall.id (co-installed ziggy + game-director hooks) must NOT double-count
  assert.equal(handleAntigravityHookEvent(poll1, { now: 1_005 }).decision, 'allow');
  const poll2 = { ...poll1, toolCall: { id: 'tc-poll-2', name: 'manage_task', args: { Action: 'status', TaskId: 'task-42' } } };
  assert.equal(handleAntigravityHookEvent(poll2, { now: 600_000 }).decision, 'allow');
  const poll3 = { ...poll1, toolCall: { id: 'tc-poll-3', name: 'manage_task', args: { Action: 'status', TaskId: 'task-42' } } };
  const blocked = handleAntigravityHookEvent(poll3, { now: 1_200_000 });
  assert.equal(blocked.decision, 'deny');
  assert.match(blocked.reason, /Avoid polling/);
  // Duplicate call for the already-denied toolCall.id stays denied cleanly
  assert.equal(handleAntigravityHookEvent(poll3, { now: 1_200_005 }).decision, 'deny');

  // Non-status actions (kill) remain allowed
  assert.equal(handleAntigravityHookEvent({
    ...poll1,
    toolCall: { id: 'tc-kill-1', name: 'manage_task', args: { Action: 'kill', TaskId: 'task-42' } },
  }, { now: 1_205_000 }).decision, 'allow');

  // CLI entrypoint fails open with valid JSON on empty/bad stdin
  const cli = spawnSync(process.execPath, [path.join(repoRoot, 'antigravity/hooks/zstack-hook.mjs')], {
    input: '{bad json',
    encoding: 'utf8',
  });
  assert.equal(cli.status, 0);
  assert.deepEqual(JSON.parse(cli.stdout), {});
});

test('Copilot userPromptSubmitted hook stays silent on unrelated prompts (including bare mentions) and re-anchors periodically when active', async t => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'zstack-hook-cop-'));
  t.after(() => rm(dir, { recursive: true, force: true }));

  assert.deepEqual(handleCopilotHookEvent({ sessionId: 's-other', prompt: 'compare game-director docs' }, { stateDir: dir }), {});

  for (let i = 1; i < COPILOT_REANCHOR_INTERVAL; i++) {
    const res = handleCopilotHookEvent({
      sessionId: 's-zig',
      prompt: i === 1 ? '/ziggy audit this repo' : `turn ${i}`,
    }, { stateDir: dir });
    assert.deepEqual(res, {});
  }
  const anchored = handleCopilotHookEvent({ sessionId: 's-zig', prompt: 'turn 8' }, { stateDir: dir });
  assert.match(anchored.additionalContext, /active persona=ziggy/);
  assert.match(anchored.additionalContext, /Constitution/);

  for (let i = 1; i < COPILOT_REANCHOR_INTERVAL; i++) {
    assert.deepEqual(handleCopilotHookEvent({
      sessionId: 's-gs',
      prompt: i === 1 ? '/gamestudio build a roguelite vertical slice' : `turn ${i}`,
    }, { stateDir: dir }), {});
  }
  const gsAnchored = handleCopilotHookEvent({ sessionId: 's-gs', prompt: 'turn 8' }, { stateDir: dir });
  assert.match(gsAnchored.additionalContext, /active persona=gamestudio/);
  assert.match(gsAnchored.additionalContext, /## Studio Milestone & Verdict/);
  assert.match(gsAnchored.additionalContext, /Feature Queue Ledger/i);
});

test('Antigravity hook tracks /gamestudio across shared game skills, anchors studio milestones, and pins swarm playtester to Helium', async t => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'zstack-hook-gs-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const transcript = path.join(dir, 'transcript.jsonl');

  // Auto-loading gamestudio then reading shared game-design / sop-playtest keeps persona=gamestudio (never clobbered back to game-director).
  await writeFile(transcript, [
    '{"type":"USER_INPUT","content":"/gamestudio build and playtest a dungeon slice"}',
    '{"type":"PLANNER_RESPONSE","tool_calls":[{"name":"read_file","args":{"Path":"\\"C:\\\\Users\\\\Z\\\\.gemini\\\\config\\\\plugins\\\\zstack\\\\skills\\\\sop-playtest\\\\SKILL.md\\""}}]}',
    '{"type":"CHECKPOINT","content":"# Resuming from a compaction\\nSummary..."}',
  ].join('\n') + '\n');
  assert.deepEqual(inspectTranscript(transcript), { persona: 'gamestudio', compactions: 1 });

  const anchored = handleAntigravityHookEvent({
    hookEventName: 'PreInvocation',
    invocationNum: 5,
    conversationId: 'conv-gs',
    artifactDirectoryPath: dir,
    transcriptPath: transcript,
    lastUserInput: 'continue slice',
    cwd: dir,
  }, { homeDir: dir });
  assert.equal(anchored.injectSteps?.length, 1);
  const msg = anchored.injectSteps[0].systemMessage.systemMessage;
  assert.match(msg, /active persona=gamestudio/);
  assert.match(msg, /## Studio Milestone & Verdict/);
  assert.match(msg, /pin `playtester`\*\/`qa`\* seats to "Gemini Helium \(High\)"/);
  assert.match(msg, /2x UI control-crop/);
  assert.match(msg, /base64 HTML gallery/);
  assert.match(msg, /quality over rough/i);
  assert.match(msg, /never gym-only/i);
  assert.match(msg, /post-capture visual/i);
  assert.match(msg, /Feature Queue Ledger/i);

  // swarm(action: "add") for playtester & suffixed QA names without model -> overwritten with Gemini Helium (High) on Gemini hosts.
  for (const qaName of ['playtester', 'playtester-tcg', 'playtester-buttons', 'qa-helium', 'qa_r2']) {
    const swarmPlaytest = handleAntigravityHookEvent({
      hookEventName: 'PreToolUse',
      conversationId: 'conv-gs',
      artifactDirectoryPath: dir,
      transcriptPath: transcript,
      modelName: 'gemini-4-neon-xhigh',
      cwd: dir,
      toolCall: { name: 'swarm', args: { action: 'add', name: qaName, brief: 'Run matrix' } },
    }, { homeDir: dir });
    assert.deepEqual(swarmPlaytest, { decision: 'allow', overwrite: { model: 'Gemini Helium (High)' } }, `Expected Helium pin for ${qaName}`);
  }

  // Creative/tech leads (including suffixed wave names) on swarm keep model omitted (inherit coordinator flagship).
  for (const leadName of ['ux-vfx', 'ux-vfx-buttons', 'art-lead', 'tech-lead']) {
    const swarmLead = handleAntigravityHookEvent({
      hookEventName: 'PreToolUse',
      conversationId: 'conv-gs',
      artifactDirectoryPath: dir,
      transcriptPath: transcript,
      modelName: 'gemini-4-neon-xhigh',
      cwd: dir,
      toolCall: { name: 'swarm', args: { action: 'add', name: leadName, brief: 'Polish' } },
    }, { homeDir: dir });
    assert.deepEqual(swarmLead, { decision: 'allow' }, `Expected inherit for ${leadName}`);
  }

  // On Gemini Carbon hosts, swarm engineering/creative leads auto-pin to Gemini Neon (XHigh),
  // playtester* stays Gemini Helium (High), and monitor is untouched.
  for (const leadName of ['tech-architect', 'modeler-3d', 'sprite-artist-2d', 'ux-vfx']) {
    const carbonSwarmLead = handleAntigravityHookEvent({
      hookEventName: 'PreToolUse',
      conversationId: 'conv-gs-carbon',
      artifactDirectoryPath: dir,
      transcriptPath: transcript,
      modelName: 'gemini-4-carbon-high',
      cwd: dir,
      toolCall: { name: 'swarm', args: { action: 'add', name: leadName, brief: 'Implement' } },
    }, { homeDir: dir });
    assert.deepEqual(carbonSwarmLead, { decision: 'allow', overwrite: { model: 'Gemini Neon (XHigh)' } }, `Expected Neon XHigh on Carbon for ${leadName}`);
  }
  const carbonSwarmPlaytest = handleAntigravityHookEvent({
    hookEventName: 'PreToolUse',
    conversationId: 'conv-gs-carbon',
    artifactDirectoryPath: dir,
    transcriptPath: transcript,
    modelName: 'gemini-4-carbon-high',
    cwd: dir,
    toolCall: { name: 'swarm', args: { action: 'add', name: 'playtester-1', brief: 'Sweep' } },
  }, { homeDir: dir });
  assert.deepEqual(carbonSwarmPlaytest, { decision: 'allow', overwrite: { model: 'Gemini Helium (High)' } });
  const carbonSwarmMonitor = handleAntigravityHookEvent({
    hookEventName: 'PreToolUse',
    conversationId: 'conv-gs-carbon',
    artifactDirectoryPath: dir,
    transcriptPath: transcript,
    modelName: 'gemini-4-carbon-high',
    cwd: dir,
    toolCall: { name: 'swarm', args: { action: 'add', name: 'monitor', brief: 'Watch stall' } },
  }, { homeDir: dir });
  assert.deepEqual(carbonSwarmMonitor, { decision: 'allow' });

  // Explicit swarm playtester model is respected untouched.
  const swarmExplicit = handleAntigravityHookEvent({
    hookEventName: 'PreToolUse',
    conversationId: 'conv-gs',
    artifactDirectoryPath: dir,
    transcriptPath: transcript,
    modelName: 'gemini-4-neon-xhigh',
    cwd: dir,
    toolCall: { name: 'swarm', args: { action: 'add', name: 'playtester', model: 'Gemini Helium (Medium)', brief: 'Run' } },
  }, { homeDir: dir });
  assert.deepEqual(swarmExplicit, { decision: 'allow' });

  // On non-Gemini hosts without explicit config override, do NOT inject invoke_subagent shorthand "flash" into swarm(add).
  const swarmNonGemini = handleAntigravityHookEvent({
    hookEventName: 'PreToolUse',
    conversationId: 'conv-gs',
    artifactDirectoryPath: dir,
    transcriptPath: transcript,
    modelName: 'claude-opus-5-5-high',
    cwd: dir,
    toolCall: { name: 'swarm', args: { action: 'add', name: 'playtester', brief: 'Run' } },
  }, { homeDir: dir });
  assert.deepEqual(swarmNonGemini, { decision: 'allow' });
});

test('updateAntigravityPlugins validates CLI flags and syncs separate and unified bundles in place', async t => {
  assert.throws(() => parseUpdateArgs(['--plugins-dir']), /Missing directory path/);
  assert.throws(() => parseUpdateArgs(['--plugins-dir', '--unified']), /Missing directory path/);
  assert.throws(() => parseUpdateArgs(['--bogus']), /Unknown option/);

  const dir = await mkdtemp(path.join(os.tmpdir(), 'zstack-upd-agy-'));
  t.after(() => rm(dir, { recursive: true, force: true }));

  await mkdir(path.join(dir, 'ziggy'), { recursive: true });
  await writeFile(path.join(dir, 'ziggy', 'stale.txt'), 'remove me');

  const sep = await updateAntigravityPlugins({ root: repoRoot, pluginsDir: dir, mode: 'separate' });
  assert.equal(sep.updated.length, 2);
  assert.deepEqual(sep.warnings, []);
  await assert.rejects(access(path.join(dir, 'ziggy', 'stale.txt')), { code: 'ENOENT' });
  await access(path.join(dir, 'ziggy', 'hooks.json'));
  await access(path.join(dir, 'game-director', 'skills', 'sop-playtest', 'SKILL.md'));
  await access(path.join(dir, 'game-director', 'skills', 'gamestudio', 'SKILL.md'));

  const uni = await updateAntigravityPlugins({ root: repoRoot, pluginsDir: dir, mode: 'unified' });
  assert.equal(uni.updated.length, 1);
  assert.deepEqual(uni.warnings, []);
  await access(path.join(dir, 'zstack', 'agents', 'ziggy.md'));
  await access(path.join(dir, 'zstack', 'agents', 'game-director.md'));
  await access(path.join(dir, 'zstack', 'skills', 'ziggy', 'SKILL.md'));
  await access(path.join(dir, 'zstack', 'skills', 'game-director', 'SKILL.md'));
  await access(path.join(dir, 'zstack', 'skills', 'gamestudio', 'SKILL.md'));
  await access(path.join(dir, 'zstack', 'hooks.json'));
});
