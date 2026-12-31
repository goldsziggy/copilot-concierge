#!/usr/bin/env node
// Pure-Node (20+, zero deps) Antigravity lifecycle hook for zstack.
// - PreInvocation: silently tracks /ziggy or /game-director activation (including auto-loaded
//   installed plugin skills) and re-anchors core tenets + artifact contract once on the exact
//   next model step after any context compaction (including mid-turn compactions).
// - PreToolUse (invoke_subagent): applies configured models.antigravity defaults (Gemini Helium (High)
//   on Gemini hosts or "flash" fallback on non-Gemini hosts for non-worker roles; inherit for worker;
//   native model preserved for specialist agents like image-generator/teamwork).
// - PreToolUse (manage_task): prevents manage_task(status) polling loops on background tasks.
// Strictly fail-open: emits valid JSON on stdout ({ decision: 'allow' } for non-blocking PreToolUse)
// and stays silent on non-zstack sessions.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs';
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

export const CARBON_WORKER_MODEL = 'Gemini Neon (XHigh)';

export const MAX_CONSECUTIVE_STATUS_POLLS = 2;
export const POLL_WINDOW_MS = 3_600_000;

const COMPACTION_MARKER = '# Resuming from a compaction';
const GS_ACTIVATE_RE = /\/gamestudio\b|plugins[/\\]game-director[/\\]skills[/\\]gamestudio[/\\]SKILL\.md|skills[/\\]gamestudio[/\\]SKILL\.md/i;
const GD_ACTIVATE_RE = /\/game-director\b|plugins[/\\]game-director[/\\]skills[/\\]game-director[/\\]SKILL\.md|skills[/\\]game-director[/\\]SKILL\.md/i;
const ZIGGY_ACTIVATE_RE = /\/ziggy\b|plugins[/\\]ziggy[/\\]skills[/\\]ziggy[/\\]SKILL\.md|skills[/\\]ziggy[/\\]SKILL\.md/i;
const INSTALLED_PLUGIN_SKILL_RE = /(?:\.gemini[/\\]config|\.agents)[/\\]plugins[/\\](ziggy|game-director|zstack)[/\\]skills[/\\]([^/\\]+)[/\\]/i;
const GAME_SKILL_RE = /^(?:game-|engine-|sop-(?:playtest|vertical-slice|reference-study|balance-pass|perf-audit|feature-factory))/i;
const CARBON_HOST_RE = /\bcarbon\b|^gemini-pro-orchestrator$/i;
const NON_GEMINI_HOST_RE = /\b(?:claude|sonnet|opus|haiku|gpt|o[134])\b/i;
const MODEL_RE = /^[a-zA-Z0-9](?:[a-zA-Z0-9 ._()/-]{0,98}[a-zA-Z0-9._)])?$/;
const REVIEW_ROLE_RE = /\breview(?:er|ing)?\b/i;
const WORKER_ROLE_RE = /\b(?:worker|engineer(?:ing)?|coder|developer|implement(?:er|ation)?|architect|programmer|gameplay|modeler|sprite)\b/i;
const SWARM_PLAYTEST_NAME_RE = /^(?:playtest(?:er)?|qa)(?:[-_][a-z0-9_-]+)?$/i;
const SWARM_MONITOR_NAME_RE = /^monitor(?:[-_][a-z0-9_-]+)?$/i;
const SUBAGENT_ENUM_TIERS = new Set(['inherit', 'pro', 'flash', 'flash_lite']);
const READ_SKILL_TOOLS = new Set(['read_file', 'view_file', 'view']);

function unwrapTranscriptArg(value) {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (trimmed.startsWith('"') && trimmed.endsWith('"')) {
    try { return String(JSON.parse(trimmed)); } catch { return value; }
  }
  return value;
}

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
    lastSeenCompactions: 0,
    lastTranscriptPath: null,
    lastTranscriptSize: -1,
    lastTranscriptMtimeMs: -1,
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
  for (const [persona, re] of [
    ['gamestudio', GS_ACTIVATE_RE],
    ['game-director', GD_ACTIVATE_RE],
    ['ziggy', ZIGGY_ACTIVATE_RE],
  ]) {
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
      // Count real Antigravity compaction checkpoints only (ignore file reads / replies quoting the marker).
      if ((obj.type === 'CHECKPOINT' || obj.type === 'SYSTEM_MESSAGE') && content.trimStart().startsWith(COMPACTION_MARKER)) {
        compactions++;
      }
      // Explicit user turns always take precedence chronologically.
      if (obj.type === 'USER_INPUT' || obj.role === 'user') {
        const found = detectPersonaInText(content);
        if (found) persona = found;
      } else if (obj.type === 'PLANNER_RESPONSE' && Array.isArray(obj.tool_calls)) {
        // Also activate when Antigravity auto-loads an installed zstack/game-director plugin skill
        // (strictly scoped to installed plugin paths, never repo source trees).
        for (const tc of obj.tool_calls) {
          if (!READ_SKILL_TOOLS.has(tc?.name)) continue;
          const args = tc.args && typeof tc.args === 'object' ? tc.args : {};
          const p = unwrapTranscriptArg(args.Path ?? args.path ?? args.AbsolutePath ?? args.file_path);
          const match = INSTALLED_PLUGIN_SKILL_RE.exec(p);
          if (!match) continue;
          const pluginDir = match[1].toLowerCase();
          const skillName = match[2].toLowerCase();
          if (skillName === 'gamestudio') {
            persona = 'gamestudio';
          } else if (GAME_SKILL_RE.test(skillName)) {
            if (persona !== 'gamestudio') persona = 'game-director';
          } else if (!persona) {
            persona = pluginDir === 'ziggy' ? 'ziggy' : (skillName === 'game-director' ? 'game-director' : 'ziggy');
          }
        }
      }
    }
    return { persona, compactions };
  } catch {
    return { persona: null, compactions: 0 };
  }
}

function inspectTranscriptCached(transcriptPath, state) {
  if (typeof transcriptPath !== 'string' || !transcriptPath) {
    return { persona: state.persona, compactions: state.lastSeenCompactions ?? 0, changed: false };
  }
  let st;
  try { st = statSync(transcriptPath); }
  catch { return { persona: state.persona, compactions: state.lastSeenCompactions ?? 0, changed: false }; }

  if (
    state.lastTranscriptPath === transcriptPath
    && state.lastTranscriptSize === st.size
    && state.lastTranscriptMtimeMs === st.mtimeMs
  ) {
    return { persona: state.persona, compactions: state.lastSeenCompactions ?? 0, changed: false };
  }

  const inspected = inspectTranscript(transcriptPath);
  state.lastTranscriptPath = transcriptPath;
  state.lastTranscriptSize = st.size;
  state.lastTranscriptMtimeMs = st.mtimeMs;
  state.lastSeenCompactions = inspected.compactions;
  return { ...inspected, changed: true };
}

export function resolveAntigravityModels(cwd, homeDir = os.homedir(), hostModelName = '') {
  const models = { ...DEFAULT_ANTIGRAVITY_MODELS };
  const overridden = new Set();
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
        overridden.add(role);
      }
    }
  }
  // On Gemini Carbon hosts (director/planning prompt), route engineering/worker seats to Gemini Neon (XHigh)
  // unless the user explicitly pinned models.antigravity.worker in config.
  if (CARBON_HOST_RE.test(String(hostModelName ?? '')) && !overridden.has('worker')) {
    models.worker = CARBON_WORKER_MODEL;
  }
  // On non-Gemini host sessions (e.g., Claude Opus 5.5), invoke_subagent's enum only exposes
  // universal tiers (inherit/pro/flash/flash_lite), so default Gemini names fall back to "flash".
  if (NON_GEMINI_HOST_RE.test(String(hostModelName ?? ''))) {
    for (const role of Object.keys(models)) {
      if (role !== 'worker' && !overridden.has(role) && /gemini/i.test(models[role])) {
        models[role] = 'flash';
      }
    }
  }
  return models;
}

export function classifySubagentRole(typeName = '', role = '') {
  const t = String(typeName).toLowerCase();
  const r = String(role).toLowerCase();
  // Specialist built-ins keep their own native model tier.
  if (t === 'image-generator' || t === 'teamwork') return null;
  if (t === 'worker' || t === 'self') return 'worker';
  if (t === 'browser' || t === 'live-verifier') return 'browser';
  if (t.includes('playtest') || r.includes('playtest') || t === 'qa') return 'playtester';
  if (REVIEW_ROLE_RE.test(r) || REVIEW_ROLE_RE.test(t)) return 'reviewer';
  if (t === 'research' || t === 'reference-researcher' || t.includes('auditor')) return 'research';
  if (WORKER_ROLE_RE.test(r) || WORKER_ROLE_RE.test(t)) return 'worker';
  return null;
}

export function buildAnchorMessage(persona, models) {
  const isGameStudio = persona === 'gamestudio';
  const isGameDirector = persona === 'game-director';
  const sections = isGameStudio
    ? '## Studio Milestone & Verdict, ## Changes, ## Proof (checks + telemetry + before/after embeds copied to artifact dir), ## Playtest & feel check, ## Decided for you, ## Gaps & uncertainty, ## Next steps (max 3)'
    : isGameDirector
      ? '## Changes, ## Proof (checks + telemetry + before/after embeds copied to artifact dir), ## Playtest & feel check, ## Decided for you, ## Gaps & uncertainty, ## Next steps (max 3)'
      : '## Changes, ## Proof (checks + before/after embeds copied to artifact dir), ## Decided for you, ## Gaps & uncertainty, ## Next steps (max 3)';

  const modelSummary = (
    models.research === models.browser
    && models.research === models.reviewer
    && models.research === models.playtester
  )
    ? `research/browser/reviewer/playtester -> "${models.research}", worker/self -> "${models.worker}"`
    : `research="${models.research}", browser="${models.browser}", reviewer="${models.reviewer}", playtester="${models.playtester}", worker="${models.worker}"`;

  const lines = [
    `[zstack post-compaction anchor: active persona=${persona}]`,
    'Core tenets remain active after compaction (do not re-read the entry-point SKILL.md or already-loaded zstack skills like development, orchestrate, or game-feel-and-levels unless a specific procedure detail was lost):',
    '- Constitution (11 Articles): 1 KISS, 2 Design as if always there, 3 Model the domain, 4 Safe to run twice, 5 Find the real cause, 6 Prove it works, 7 One system at a time, 8 Choose for the user, 9 Build the lever, 10 Guard attention, 11 Enough then stop. Cite only decisive Articles (`Title (Article N)`).',
    `- Summary artifact (beyond fast path): write a user-facing Markdown artifact outside Git containing: ${sections}.`,
    `- Sub-agent models (invoke_subagent): pass explicit Model — ${modelSummary}.`,
  ];
  if (isGameStudio) {
    const leadTier = models.worker !== 'inherit' ? `route engineering/lead seats to "${models.worker}"` : 'leave leads on inherit';
    lines.push(`- Game Studio persistence & self-check (/gamestudio): value quality over rough—verify EVERY explicit user goal live in the real game loop (never gym-only, never stop early at Stage 2 on full-slice requests, never punt missed proofs/invisible HUDs to human feel check), pin \`playtester\`*/\`qa\`* seats to "${models.playtester}" (dispatch 1 Helium playtester on any live visual/playable build; ${leadTier}), keep workers \`waiting\` across cycles (never reuse killed names), require 2x UI control-crop & sprite-crop inspection, zero unverified post-capture visual edits, and zero open P0/P1s before PASS (up to 5 cycles), honor upfront tool auth (pause BLOCKED vs. silently dropping requested 3D/2D/audio), and copy proofs (+ forward-slash \`file:///\` links & JPEG-compressed base64 HTML gallery < 10 MB) into the artifact dir before \`swarm(action: "kill")\`. On autonomous multi-feature factory runs (\`autopilot\` / \`sop-feature-factory\`), check the active Feature Queue Ledger and keep advancing \`Fi -> Fi+1\` with per-feature regression locks instead of stopping after Feature 1 to ask the user to steer.`);
  } else if (isGameDirector) {
    lines.push(`- Game Director persistence & self-check (/game-director): value quality over rough—run Build -> Live Verify -> Critique -> Fix -> Re-Verify (up to 3–5 cycles) until every explicit user goal passes in the real game loop (never gym-only); dispatch independent "${models.playtester}" visual/playtest critique on live visual/playable builds, reject boxy/overlapping HUDs, zero unverified post-capture visual edits, never punt missed automated proofs to human feel check, and emit forward-slash \`file:///\` links + JPEG-compressed base64 HTML galleries (< 10 MB) for multi-shot visual proofs. On autonomous multi-feature factory runs (\`sop-feature-factory\`), check the Feature Queue Ledger and keep advancing \`Fi -> Fi+1\` with regression locks rather than stopping between features to ask the user to steer.`);
  }
  lines.push('- Shell & async discipline: never mask build/lint/test exit codes via pipes or trailing `;` commands; write scratch files outside Git instead of quoted/multiline `-e`/`-c` inline scripts; wait reactively on background tasks (do not poll manage_task status).');
  return lines.join('\n');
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
    const inspected = inspectTranscriptCached(payload.transcriptPath, state);
    if (inspected.changed) stateDirty = true;
    if (!inputPersona && inspected.persona && inspected.persona !== state.persona) {
      state.persona = inspected.persona;
      stateDirty = true;
    }
    if (!state.persona) {
      if (stateDirty && inspected.changed) saveState(statePath, state);
      return {};
    }

    const needsAnchor = inspected.compactions > (state.lastAnchoredCompactions ?? 0);
    if (needsAnchor) {
      state.lastAnchoredCompactions = inspected.compactions;
      saveState(statePath, state);
      const models = resolveAntigravityModels(payload.cwd, homeDir, payload.modelName);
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

    const inspected = inspectTranscriptCached(payload.transcriptPath, state);
    if (inspected.changed) stateDirty = true;
    if (!inputPersona && inspected.persona && inspected.persona !== state.persona) {
      state.persona = inspected.persona;
      stateDirty = true;
    }
    if (stateDirty) saveState(statePath, state);
    if (!state.persona) return { decision: 'allow' };

    if (toolName === 'invoke_subagent') {
      const role = classifySubagentRole(args.TypeName, args.Role);
      if (!role) return { decision: 'allow' };
      const currentType = String(args.TypeName ?? '').trim();
      const currentModel = typeof args.Model === 'string' ? args.Model.trim() : '';
      const models = resolveAntigravityModels(payload.cwd, homeDir, payload.modelName);
      const targetModel = models[role];
      // Built-in `worker` hard-inherits the parent model in Antigravity even when `Model` is set;
      // route it through `self` whenever a concrete worker model (e.g., Carbon -> Gemini Neon (XHigh)) is active.
      if (role === 'worker' && currentType.toLowerCase() === 'worker') {
        const desiredModel = (!currentModel || currentModel === 'inherit') ? targetModel : currentModel;
        if (desiredModel && desiredModel !== 'inherit') {
          const overwrite = { TypeName: 'self' };
          if (desiredModel !== currentModel) overwrite.Model = desiredModel;
          return { decision: 'allow', overwrite };
        }
      }
      if ((!currentModel || currentModel === 'inherit') && targetModel && targetModel !== 'inherit') {
        return {
          decision: 'allow',
          overwrite: { Model: targetModel },
        };
      }
      return { decision: 'allow' };
    }

    if (toolName === 'swarm') {
      const action = String(args.action ?? '').toLowerCase();
      const workerName = String(args.name ?? '').trim();
      const currentModel = typeof args.model === 'string' ? args.model.trim() : '';
      if (action === 'add' && !currentModel && workerName && !SWARM_MONITOR_NAME_RE.test(workerName)) {
        const models = resolveAntigravityModels(payload.cwd, homeDir, payload.modelName);
        const targetModel = SWARM_PLAYTEST_NAME_RE.test(workerName)
          ? models.playtester
          : (models.worker && models.worker !== 'inherit' ? models.worker : null);
        // Only inject concrete model names (e.g., "Gemini Helium (High)", "Gemini Neon (XHigh)") into swarm(add),
        // never invoke_subagent tier shorthands ("flash"/"inherit").
        if (targetModel && !SUBAGENT_ENUM_TIERS.has(targetModel.toLowerCase())) {
          return {
            decision: 'allow',
            overwrite: { model: targetModel },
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
