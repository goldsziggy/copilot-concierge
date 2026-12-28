#!/usr/bin/env node
// Pure-Node (20+, zero deps) Antigravity lifecycle hook for zstack.
// - PreInvocation (invocationNum === 0): silently tracks /ziggy or /game-director activation
//   and re-anchors core tenets + artifact contract once after any context compaction.
// - PreToolUse (invoke_subagent): applies configured models.antigravity defaults (Gemini Helium (High)
//   for non-worker roles; inherit for worker) when Model is omitted or left as inherit.
// - PreToolUse (manage_task): prevents tight manage_task(status) polling loops on background tasks.
// Strictly fail-open: emits valid JSON on stdout ({ decision: 'allow' } for non-blocking PreToolUse)
// and stays silent on non-zstack sessions.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const DEFAULT_ANTIGRAVITY_MODELS = Object.freeze({
  research: 'Gemini Helium (High)',
  browser: 'Gemini Helium (High)',
  reviewer: 'Gemini Helium (High)',
  playtester: 'Gemini Helium (High)',
  worker: 'inherit',
});

export const MAX_CONSECUTIVE_STATUS_POLLS = 2;
export const POLL_WINDOW_MS = 3_600_000;

const COMPACTION_MARKER = '# Resuming from a compaction';
const GD_ACTIVATE_RE = /\/game-director\b|plugins[/\\]game-director[/\\]skills[/\\]game-director[/\\]SKILL\.md|skills[/\\]game-director[/\\]SKILL\.md/i;
const ZIGGY_ACTIVATE_RE = /\/ziggy\b|plugins[/\\]ziggy[/\\]skills[/\\]ziggy[/\\]SKILL\.md|skills[/\\]ziggy[/\\]SKILL\.md/i;
const MODEL_RE = /^[a-zA-Z0-9](?:[a-zA-Z0-9 ._()/-]{0,98}[a-zA-Z0-9._)])?$/;
const REVIEW_ROLE_RE = /\breview(?:er|ing)?\b/i;

function readJsonSafe(file) {
  try {
    if (!file || !existsSync(file)) return null;
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

function stateFilePath(payload) {
  if (typeof payload?.artifactDirectoryPath === 'string' && payload.artifactDirectoryPath.trim()) {
    return path.join(payload.artifactDirectoryPath, 'scratch', '.zstack-hook-state.json');
  }
  const key = createHash('sha256')
    .update(String(payload?.conversationId || payload?.transcriptPath || 'default'))
    .digest('hex')
    .slice(0, 16);
  return path.join(os.tmpdir(), 'zstack-hook-state', `${key}.json`);
}

function loadState(file, conversationId) {
  const data = readJsonSafe(file);
  if (data && data.conversationId === conversationId) return data;
  return {
    conversationId: conversationId ?? '',
    persona: null,
    lastAnchoredCompactions: 0,
    statusPolls: {},
  };
}

function saveState(file, state) {
  try {
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, `${JSON.stringify(state)}\n`, 'utf8');
  } catch {
    // Fail open if scratch directory is not writable.
  }
}

export function detectPersonaInText(text) {
  if (typeof text !== 'string' || !text) return null;
  let lastPersona = null;
  let lastIdx = -1;
  for (const [persona, re] of [['game-director', GD_ACTIVATE_RE], ['ziggy', ZIGGY_ACTIVATE_RE]]) {
    const g = new RegExp(re.source, 'gi');
    let match;
    while ((match = g.exec(text)) !== null) {
      if (match.index >= lastIdx) {
        lastIdx = match.index;
        lastPersona = persona;
      }
    }
  }
  return lastPersona;
}

export function inspectTranscript(transcriptPath) {
  if (typeof transcriptPath !== 'string' || !transcriptPath || !existsSync(transcriptPath)) {
    return { persona: null, compactions: 0 };
  }
  try {
    const raw = readFileSync(transcriptPath, 'utf8');
    let compactions = 0;
    let persona = null;
    for (const line of raw.split(/\r?\n/)) {
      if (!line.trim()) continue;
      let obj;
      try { obj = JSON.parse(line); }
      catch { continue; }
      const content = typeof obj.content === 'string' ? obj.content : '';
      if (content.includes(COMPACTION_MARKER)) compactions++;
      // Only activate zstack from explicit user turns (avoids false positives from reading files/diffs mentioning zstack).
      if (obj.type === 'USER_INPUT' || obj.role === 'user') {
        const found = detectPersonaInText(content);
        if (found) persona = found;
      }
    }
    return { persona, compactions };
  } catch {
    return { persona: null, compactions: 0 };
  }
}

export function resolveAntigravityModels(cwd, homeDir = os.homedir()) {
  const models = { ...DEFAULT_ANTIGRAVITY_MODELS };
  const candidates = [
    path.join(homeDir, '.config', 'zstack', 'config.json'),
    ...(cwd ? [path.join(cwd, '.zstack', 'config.json')] : []),
  ];
  for (const file of candidates) {
    const cfg = readJsonSafe(file);
    const agy = cfg?.models?.antigravity;
    if (!agy || typeof agy !== 'object' || Array.isArray(agy)) continue;
    for (const role of Object.keys(DEFAULT_ANTIGRAVITY_MODELS)) {
      const candidate = agy[role];
      if (typeof candidate === 'string' && MODEL_RE.test(candidate)) {
        models[role] = candidate;
      }
    }
  }
  return models;
}

export function classifySubagentRole(typeName = '', role = '') {
  const t = String(typeName).toLowerCase();
  const r = String(role).toLowerCase();
  if (t === 'worker' || t === 'self') return 'worker';
  if (t === 'browser' || t === 'live-verifier') return 'browser';
  if (t.includes('playtest') || r.includes('playtest')) return 'playtester';
  if (REVIEW_ROLE_RE.test(r) || REVIEW_ROLE_RE.test(t)) return 'reviewer';
  if (t === 'research' || t === 'reference-researcher' || t.includes('auditor')) return 'research';
  return null;
}

export function buildAnchorMessage(persona, models) {
  const isGameDirector = persona === 'game-director';
  const sections = isGameDirector
    ? '## Changes, ## Proof (checks + telemetry + before/after embeds copied to artifact dir), ## Playtest & feel check, ## Decided for you, ## Gaps & uncertainty, ## Next steps (max 3)'
    : '## Changes, ## Proof (checks + before/after embeds copied to artifact dir), ## Decided for you, ## Gaps & uncertainty, ## Next steps (max 3)';

  const modelSummary = (
    models.research === models.browser
    && models.research === models.reviewer
    && models.research === models.playtester
  )
    ? `research/browser/reviewer/playtester -> "${models.research}", worker/self -> "${models.worker}"`
    : `research="${models.research}", browser="${models.browser}", reviewer="${models.reviewer}", playtester="${models.playtester}", worker="${models.worker}"`;

  return [
    `[zstack post-compaction anchor: active persona=${persona}]`,
    'Core tenets remain active after compaction (do not re-read the entry-point SKILL.md unless needed):',
    '- Constitution (11 Articles): 1 KISS, 2 Design as if always there, 3 Model the domain, 4 Safe to run twice, 5 Find the real cause, 6 Prove it works, 7 One system at a time, 8 Choose for the user, 9 Build the lever, 10 Guard attention, 11 Enough then stop. Cite only decisive Articles (`Title (Article N)`).',
    `- Summary artifact (beyond fast path): write a user-facing Markdown artifact outside Git containing: ${sections}.`,
    `- Sub-agent models (invoke_subagent): pass explicit Model — ${modelSummary}.`,
    '- Shell & async discipline: never mask build/lint/test exit codes via pipes or trailing `;` commands; write scratch files outside Git instead of quoted/multiline `-e`/`-c` inline scripts; wait reactively on background tasks (do not poll manage_task status).',
  ].join('\n');
}

export function handleAntigravityHookEvent(payload, { now = Date.now(), homeDir = os.homedir() } = {}) {
  if (!payload || typeof payload !== 'object') return {};
  const event = payload.hookEventName;
  const conversationId = String(payload.conversationId ?? '');
  const statePath = stateFilePath(payload);
  const state = loadState(statePath, conversationId);

  let stateDirty = false;
  const inputPersona = detectPersonaInText(payload.lastUserInput);
  if (inputPersona && inputPersona !== state.persona) {
    state.persona = inputPersona;
    stateDirty = true;
  }

  if (event === 'PreInvocation') {
    if (Number(payload.invocationNum ?? 0) !== 0) return {};
    const inspected = inspectTranscript(payload.transcriptPath);
    if (!inputPersona && inspected.persona && inspected.persona !== state.persona) {
      state.persona = inspected.persona;
      stateDirty = true;
    }
    if (!state.persona) return {};

    const needsAnchor = inspected.compactions > (state.lastAnchoredCompactions ?? 0);
    if (needsAnchor) {
      state.lastAnchoredCompactions = inspected.compactions;
      saveState(statePath, state);
      const models = resolveAntigravityModels(payload.cwd, homeDir);
      return {
        injectSteps: [
          {
            systemMessage: {
              systemMessage: buildAnchorMessage(state.persona, models),
            },
          },
        ],
      };
    }
    if (stateDirty) saveState(statePath, state);
    return {};
  }

  if (event === 'PreToolUse') {
    const toolName = payload.toolCall?.name;
    const args = payload.toolCall?.args ?? {};

    if (!state.persona) {
      const inspected = inspectTranscript(payload.transcriptPath);
      if (inspected.persona) {
        state.persona = inspected.persona;
        stateDirty = true;
      }
    }
    if (stateDirty) saveState(statePath, state);
    if (!state.persona) return { decision: 'allow' };

    if (toolName === 'invoke_subagent') {
      const role = classifySubagentRole(args.TypeName, args.Role);
      if (!role || role === 'worker') return { decision: 'allow' };
      const currentModel = typeof args.Model === 'string' ? args.Model.trim() : '';
      if (!currentModel || currentModel === 'inherit') {
        const models = resolveAntigravityModels(payload.cwd, homeDir);
        const targetModel = models[role];
        if (targetModel && targetModel !== 'inherit') {
          return {
            decision: 'allow',
            overwrite: { Model: targetModel },
          };
        }
      }
      return { decision: 'allow' };
    }

    if (toolName === 'manage_task') {
      const action = String(args.Action ?? '').toLowerCase();
      if (action !== 'status') return { decision: 'allow' };
      const taskId = String(args.TaskId ?? '__any__');
      const callKey = payload.toolCall?.id
        ? `id:${payload.toolCall.id}`
        : (payload.stepIdx !== undefined && payload.stepIdx !== null ? `step:${payload.stepIdx}` : null);
      const polls = state.statusPolls ?? {};
      const entry = polls[taskId];
      const fresh = entry && (now - entry.lastAt) <= POLL_WINDOW_MS;
      // Deduplicate same tool call when both ziggy and game-director plugins run this hook sequentially.
      const isDuplicateInvocation = Boolean(callKey && entry && entry.lastCallKey === callKey);
      const count = isDuplicateInvocation ? entry.count : (fresh ? entry.count + 1 : 1);
      if (!isDuplicateInvocation) {
        polls[taskId] = { count, lastAt: now, lastCallKey: callKey };
        state.statusPolls = polls;
        saveState(statePath, state);
      }
      if (count > MAX_CONSECUTIVE_STATUS_POLLS) {
        return {
          decision: 'deny',
          reason: 'Avoid polling background tasks with manage_task(status). Do independent work or end your turn; Antigravity notifies you automatically when the task finishes.',
        };
      }
      return { decision: 'allow' };
    }

    return { decision: 'allow' };
  }

  return {};
}

function isEntrypoint(url, argv1 = process.argv[1]) {
  if (!argv1) return false;
  try { return realpathSync(fileURLToPath(url)) === realpathSync(path.resolve(argv1)); }
  catch { return fileURLToPath(url) === path.resolve(argv1); }
}

if (isEntrypoint(import.meta.url)) {
  let payload = {};
  try {
    const raw = readFileSync(0, 'utf8').trim();
    payload = raw ? JSON.parse(raw) : {};
  } catch {
    process.stdout.write('{}\n');
    process.exit(0);
  }
  try {
    const result = handleAntigravityHookEvent(payload);
    process.stdout.write(`${JSON.stringify(result)}\n`);
  } catch {
    const fallback = payload?.hookEventName === 'PreToolUse' ? { decision: 'allow' } : {};
    process.stdout.write(`${JSON.stringify(fallback)}\n`);
  }
}
