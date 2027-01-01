#!/usr/bin/env node
// Pure-Node (20+, zero deps) GrokBuild lifecycle hook for zstack-gamestudio.
// - PreToolUse: blocks secret/credential file reads or writes and blind text edits to binary engine assets.
// - PostToolUse: tracks gameplay/UI/visual edits vs. live playtest/capture commands per session.
// - Stop: blocks finishing once when visual/gameplay edits happened AFTER the latest live playtest capture,
//   mechanically enforcing zstack's "zero unverified post-capture visual edits" rule (Article 6, Article 9).
// Strictly fail-open on errors or non-game sessions.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SECRET_PATH_RE = /(?:^|[\\/])(?:\.ssh|\.aws|\.azure|\.gnupg|secrets?)[\\/]|(?:^|[\\/])(?:\.env(?:\.(?!example\b|sample\b|template\b)[^\\/]+)?|auth\.json|sand-secrets\.json|mcp_credentials\.json|grok-connector\.txt|bambu\.env|secrets\.env|.*\.(?:pem|key|pfx|p12))$/i;
const BINARY_ENGINE_ASSET_RE = /\.(?:uasset|umap|blend|fbx|glb|gltf|png|jpg|jpeg|webp|wav|mp3|ogg|mp4|ttf|otf|woff2|dds|ktx2|exr|psd)$/i;
const VISUAL_OR_GAMEPLAY_FILE_RE = /\.(?:ts|tsx|js|jsx|mjs|cjs|css|scss|html|glsl|vert|frag|wgsl|hlsl|gd|gdshader|tscn|tres|cs|shader|cpp|h|hpp|json)$/i;
const NON_VISUAL_PATH_RE = /(?:^|[\\/])(?:docs|tests?|__tests__|scripts|\.grok|\.github|\.agents)[\\/]|(?:^|[\\/])(?:README|CHANGELOG|AGENTS|GEMINI|CLAUDE|package(?:-lock)?\.json|tsconfig\.json)/i;
const PLAYTEST_CAPTURE_CMD_RE = /\b(?:playtest(?:-qa)?|verify-[a-z0-9-]+|capture-(?:all-)?maps|record-(?:play|v2|showcase)|headed-playtest|playwright)\b/i;

const EDIT_TOOLS = new Set([
  'edit', 'write', 'multiedit', 'search_replace', 'hashline_edit', 'strreplace', 'editnotebook',
]);
const READ_TOOLS = new Set(['read', 'read_file']);
const SHELL_TOOLS = new Set(['bash', 'shell', 'run_terminal_command', 'run_terminal_cmd']);

function normalizeEvent(payload) {
  const raw = String(payload?.hook_event_name || payload?.hookEventName || '').trim();
  if (/^pre[_]?tool[_]?use$/i.test(raw)) return 'PreToolUse';
  if (/^post[_]?tool[_]?use$/i.test(raw)) return 'PostToolUse';
  if (/^stop$/i.test(raw)) return 'Stop';
  return raw;
}

function extractTargetPath(toolInput = {}) {
  if (!toolInput || typeof toolInput !== 'object') return '';
  for (const key of ['file_path', 'path', 'target_file', 'target_notebook', 'Path', 'AbsolutePath']) {
    if (typeof toolInput[key] === 'string' && toolInput[key].trim()) return toolInput[key].trim();
  }
  return '';
}

function extractCommand(toolInput = {}) {
  if (!toolInput || typeof toolInput !== 'object') return '';
  for (const key of ['command', 'CommandLine', 'cmd']) {
    if (typeof toolInput[key] === 'string' && toolInput[key].trim()) return toolInput[key].trim();
  }
  return '';
}

function stateFilePath(payload, stateDirOverride = null) {
  const baseDir = stateDirOverride
    || process.env.GROK_PLUGIN_DATA
    || process.env.CLAUDE_PLUGIN_DATA
    || path.join(os.tmpdir(), 'zstack-grok-hook-state');
  const key = createHash('sha256')
    .update(String(payload?.sessionId || payload?.session_id || payload?.workspaceRoot || payload?.cwd || 'default'))
    .digest('hex')
    .slice(0, 16);
  return path.join(baseDir, `${key}.json`);
}

function loadState(file) {
  try {
    if (existsSync(file)) return JSON.parse(readFileSync(file, 'utf8'));
  } catch {}
  return {
    lastVisualEditAt: 0,
    lastVisualEditPath: null,
    lastCaptureAt: 0,
    lastCaptureCmd: null,
    stopBlockedForEditAt: 0,
  };
}

function saveState(file, state) {
  try {
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, `${JSON.stringify(state)}\n`, 'utf8');
  } catch {
    // Fail open when state directory is not writable.
  }
}

export function isGameProject(workspaceRoot) {
  if (!workspaceRoot || typeof workspaceRoot !== 'string') return false;
  try {
    if (existsSync(path.join(workspaceRoot, 'project.godot'))) return true;
    if (existsSync(path.join(workspaceRoot, 'ProjectSettings')) && existsSync(path.join(workspaceRoot, 'Assets'))) return true;
    const pkgFile = path.join(workspaceRoot, 'package.json');
    if (existsSync(pkgFile)) {
      const pkgText = readFileSync(pkgFile, 'utf8');
      if (/"(?:three|@react-three\/fiber|babylonjs|@babylonjs\/core|phaser|pixi\.js|kaboom|kaplay|playtest-qa)"/i.test(pkgText)) {
        return true;
      }
    }
  } catch {}
  return false;
}

export function handleGrokHookEvent(payload, { now = Date.now(), stateDir = null } = {}) {
  if (!payload || typeof payload !== 'object') return null;
  const event = normalizeEvent(payload);
  const toolName = String(payload.toolName || payload.tool_name || '').trim().toLowerCase();
  const toolInput = payload.toolInput || payload.tool_input || {};
  const workspaceRoot = payload.workspaceRoot || payload.cwd || '';

  if (event === 'PreToolUse') {
    const targetPath = extractTargetPath(toolInput);
    if ((READ_TOOLS.has(toolName) || EDIT_TOOLS.has(toolName)) && targetPath && SECRET_PATH_RE.test(targetPath)) {
      return {
        decision: 'deny',
        reason: `Blocked by zstack-gamestudio hook: refusing to read or modify credential/secret path (${path.basename(targetPath)}).`,
      };
    }
    if (EDIT_TOOLS.has(toolName) && targetPath && BINARY_ENGINE_ASSET_RE.test(targetPath)) {
      return {
        decision: 'deny',
        reason: `Blocked by zstack-gamestudio hook: never text-edit binary game asset "${path.basename(targetPath)}" directly; use Blender/Tripo/engine CLI or asset pipeline scripts.`,
      };
    }
    return { decision: 'allow' };
  }

  if (event === 'PostToolUse') {
    if (!isGameProject(workspaceRoot)) return null;
    const file = stateFilePath(payload, stateDir);
    const state = loadState(file);

    if (EDIT_TOOLS.has(toolName)) {
      const targetPath = extractTargetPath(toolInput);
      if (targetPath && VISUAL_OR_GAMEPLAY_FILE_RE.test(targetPath) && !NON_VISUAL_PATH_RE.test(targetPath)) {
        state.lastVisualEditAt = now;
        state.lastVisualEditPath = targetPath;
        saveState(file, state);
      }
    } else if (SHELL_TOOLS.has(toolName)) {
      const cmd = extractCommand(toolInput);
      const exitCode = payload.toolResult?.exit_code ?? payload.tool_result?.exit_code ?? 0;
      if (cmd && PLAYTEST_CAPTURE_CMD_RE.test(cmd) && Number(exitCode) === 0) {
        state.lastCaptureAt = now;
        state.lastCaptureCmd = cmd;
        saveState(file, state);
      }
    }
    return null;
  }

  if (event === 'Stop') {
    if (!isGameProject(workspaceRoot)) return null;
    const file = stateFilePath(payload, stateDir);
    const state = loadState(file);
    // Only enforce when a live playtest/capture ran earlier in this session and gameplay/visual code
    // was subsequently modified without re-running capture (prevents unverified post-capture visual edits
    // while keeping read-only/fast-path questions friction-free).
    if (
      state.lastCaptureAt > 0
      && state.lastVisualEditAt > state.lastCaptureAt
      && state.stopBlockedForEditAt < state.lastVisualEditAt
    ) {
      state.stopBlockedForEditAt = state.lastVisualEditAt;
      saveState(file, state);
      return {
        decision: 'block',
        reason: `Unverified post-capture edit detected (${path.basename(state.lastVisualEditPath || 'source')} changed after "${state.lastCaptureCmd || 'playtest capture'}"). Re-run the live playtest/capture harness and inspect updated frames before finishing (Article 6).`,
      };
    }
    return null;
  }

  return null;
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
    process.exit(0);
  }
  try {
    const result = handleGrokHookEvent(payload);
    if (result) process.stdout.write(`${JSON.stringify(result)}\n`);
  } catch {
    // Strictly fail open.
  }
}
