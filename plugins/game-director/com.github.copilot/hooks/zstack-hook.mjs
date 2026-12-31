#!/usr/bin/env node
// Pure-Node (20+, zero deps) GitHub Copilot lifecycle hook for zstack.
// When /ziggy or /game-director is used in skill-only sessions (without --agent),
// periodically refreshes core tenets and artifact schema across long multi-turn
// sessions so background compactions do not erode the workflow contract.
// Strictly fail-open and 100% silent for unrelated sessions.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const COPILOT_REANCHOR_INTERVAL = 8;

const GS_RE = /\/gamestudio\b|\brun as gamestudio\b/i;
const GD_RE = /\/game-director\b|\brun as game-director\b/i;
const ZIGGY_RE = /\/ziggy\b|\brun as ziggy\b/i;

function statePathFor(sessionKey) {
  const hash = createHash('sha256').update(String(sessionKey || 'default')).digest('hex').slice(0, 16);
  return path.join(os.tmpdir(), 'zstack-copilot-hooks', `${hash}.json`);
}

function readJsonSafe(file) {
  try {
    if (!existsSync(file)) return null;
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

export function buildCopilotAnchor(persona) {
  const isGameStudio = persona === 'gamestudio';
  const isGameDirector = persona === 'game-director';
  const sections = isGameStudio
    ? '## Studio Milestone & Verdict, ## Changes, ## Proof (checks + telemetry + before/after embeds), ## Playtest & feel check, ## Decided for you, ## Gaps & uncertainty, ## Next steps (max 3)'
    : isGameDirector
      ? '## Changes, ## Proof (checks + telemetry + before/after embeds), ## Playtest & feel check, ## Decided for you, ## Gaps & uncertainty, ## Next steps (max 3)'
      : '## Changes, ## Proof (checks + before/after embeds), ## Decided for you, ## Gaps & uncertainty, ## Next steps (max 3)';
  const lines = [
    `[zstack tenet anchor: active persona=${persona}]`,
    '- Constitution (11 Articles): 1 KISS, 2 Design as if always there, 3 Model the domain, 4 Safe to run twice, 5 Find the real cause, 6 Prove it works, 7 One system at a time, 8 Choose for the user, 9 Build the lever, 10 Guard attention, 11 Enough then stop.',
    `- Beyond the fast path, finish with a Markdown summary artifact outside Git covering: ${sections}.`,
    '- Sub-agent models (`task`): default `gpt-6-luna` (high reasoning) for research/scout; omit `model` (`inherit`) for browser/reviewer/playtester/worker unless overridden in `.zstack/config.json`. Never pipe away build/test exit codes.',
  ];
  if (isGameStudio || isGameDirector) {
    lines.push('- Quality-over-rough persistence & self-check: verify every explicit user goal live in the real game loop (never gym-only or early Stage 2 handback), iterate Critique -> Fix -> Re-Verify (3–5 cycles) with independent visual/playtest review on playable builds, never leave unverified post-capture visual edits or punt missed proofs to human feel check. On autonomous multi-feature factory runs (`autopilot` / `sop-feature-factory`), check the active Feature Queue Ledger and keep advancing `Fi -> Fi+1` with regression locks instead of stopping between features to ask the user to steer.');
  }
  return lines.join('\n');
}

export function handleCopilotHookEvent(payload, { stateDir } = {}) {
  if (!payload || typeof payload !== 'object') return {};
  const prompt = String(payload.prompt ?? payload.userPrompt ?? payload.input ?? '');
  const sessionKey = payload.sessionId ?? payload.conversationId ?? payload.cwd ?? 'default';
  const file = stateDir
    ? path.join(stateDir, `${createHash('sha256').update(String(sessionKey)).digest('hex').slice(0, 16)}.json`)
    : statePathFor(sessionKey);

  const state = readJsonSafe(file) ?? { persona: null, turns: 0 };
  if (GS_RE.test(prompt)) state.persona = 'gamestudio';
  else if (GD_RE.test(prompt)) state.persona = 'game-director';
  else if (ZIGGY_RE.test(prompt)) state.persona = 'ziggy';

  if (!state.persona) return {};

  state.turns = (state.turns ?? 0) + 1;
  try {
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, `${JSON.stringify(state)}\n`, 'utf8');
  } catch {
    // Fail open if temp dir is unwritable.
  }

  if (state.turns > 1 && state.turns % COPILOT_REANCHOR_INTERVAL === 0) {
    return { additionalContext: buildCopilotAnchor(state.persona) };
  }
  return {};
}

function isEntrypoint(url, argv1 = process.argv[1]) {
  if (!argv1) return false;
  try { return realpathSync(fileURLToPath(url)) === realpathSync(path.resolve(argv1)); }
  catch { return fileURLToPath(url) === path.resolve(argv1); }
}

if (isEntrypoint(import.meta.url)) {
  try {
    const raw = readFileSync(0, 'utf8').trim();
    const payload = raw ? JSON.parse(raw) : {};
    const result = handleCopilotHookEvent(payload);
    process.stdout.write(`${JSON.stringify(result)}\n`);
  } catch {
    process.stdout.write('{}\n');
  }
}
