// Host-neutral live evaluation runner and NDJSON/JSONL telemetry parsers
// for Google Antigravity (`agy`) and GitHub Copilot (`copilot`) CLIs.
// Pure Node.js 20+, zero third-party packages; never included in release ZIPs.
import { spawn, spawnSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createConfiguredSession } from '../configure.mjs';
import { launchSpec } from '../launch.mjs';

const SKILL_PATH_RE = /(?:^|[\\/])skills[\\/](.+)$/i;
const READ_TOOLS = new Set(['read_file', 'view_file', 'view']);
const WRITE_TOOLS = new Set([
  'edit_file', 'write_file', 'write_to_file',
  'replace_file_content', 'multi_replace_file_content',
  'edit', 'create', 'sed_file',
]);
const SHELL_TOOLS = new Set(['run_command', 'powershell', 'bash', 'shell']);
const SUBAGENT_TOOLS = new Set(['invoke_subagent', 'task']);

export function commandAvailable(binary) {
  if (binary === 'copilot') {
    const spec = launchSpec(['--version']);
    const probe = spawnSync(spec.command, spec.args, { encoding: 'utf8', timeout: 10000, ...spec.options });
    return probe.error?.code !== 'ENOENT';
  }
  const probe = spawnSync(binary, ['--version'], { encoding: 'utf8', timeout: 10000 });
  return probe.error?.code !== 'ENOENT';
}

function normalizePosix(filePath) {
  return String(filePath).replace(/\\/g, '/');
}

function extractSkillPath(filePath) {
  const match = String(filePath ?? '').match(SKILL_PATH_RE);
  if (!match) return null;
  const rel = normalizePosix(match[1]);
  if (!/(?:SKILL\.md|procedures\/[a-z0-9-]+\.md|articles\.md)$/i.test(rel)) return null;
  return `skills/${rel}`;
}

function recordToolMetrics(state, name, parameters, output = '', durationSeconds = null) {
  const params = parameters && typeof parameters === 'object' ? parameters : {};
  state.toolCalls.push({ name, parameters: params, output, durationSeconds });
  state.toolBreakdown[name] = (state.toolBreakdown[name] ?? 0) + 1;

  if (READ_TOOLS.has(name)) {
    const target = params.Path ?? params.AbsolutePath ?? params.path ?? params.file_path;
    if (typeof target === 'string' && target) {
      state.filesRead.add(target);
      const skill = extractSkillPath(target);
      if (skill) state.skillsLoaded.add(skill);
    }
  } else if (WRITE_TOOLS.has(name)) {
    const target = params.Path ?? params.TargetFile ?? params.path ?? params.file_path;
    if (typeof target === 'string' && target) {
      state.filesModified.push({
        tool: name,
        path: target,
        artifact: Boolean(params.ArtifactMetadata || params.IsArtifact),
      });
    }
  } else if (SHELL_TOOLS.has(name)) {
    const cmd = params.CommandLine ?? params.command ?? params.cmd;
    if (typeof cmd === 'string' && cmd) {
      state.commandsRun.push(cmd);
      state.commandRuns.push({ command: cmd, output: String(output ?? '').slice(0, 600) });
    }
  } else if (SUBAGENT_TOOLS.has(name)) {
    state.subagentsInvoked.push({
      typeName: params.TypeName ?? params.agent_type ?? 'unknown',
      role: params.Role ?? params.description ?? '',
      model: params.Model ?? params.model ?? null,
      output: String(output ?? '').slice(0, 600),
    });
  } else if (name === 'skill') {
    const skillName = params.name ?? params.skill;
    if (typeof skillName === 'string' && skillName) {
      state.skillsLoaded.add(`skills/${skillName}/SKILL.md`);
    }
  }
}

function unwrapTranscriptArg(value) {
  if (typeof value !== 'string') return value ?? null;
  const trimmed = value.trim();
  if (trimmed.startsWith('"') && trimmed.endsWith('"')) {
    try { return JSON.parse(trimmed); } catch { return value; }
  }
  return value;
}

export function parseAgyTranscriptSubagents(transcriptText) {
  const calls = [];
  const entries = [];
  for (const rawLine of String(transcriptText ?? '').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line.startsWith('{')) continue;
    try { entries.push(JSON.parse(line)); } catch {}
  }
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    if (entry.type !== 'PLANNER_RESPONSE' || !Array.isArray(entry.tool_calls)) continue;
    const toolCalls = entry.tool_calls;
    for (let j = 0; j < toolCalls.length; j++) {
      const tc = toolCalls[j];
      if (!SUBAGENT_TOOLS.has(tc?.name)) continue;
      const args = tc.args && typeof tc.args === 'object' ? tc.args : {};
      // Tool outputs follow the PLANNER_RESPONSE in order as GENERIC steps.
      const resultEntry = entries[i + 1 + j];
      const output = typeof resultEntry?.content === 'string' ? resultEntry.content : '';
      const convMatch = output.match(/"conversationId"\s*:\s*"([a-f0-9-]+)"/i);
      calls.push({
        typeName: unwrapTranscriptArg(args.TypeName ?? args.agent_type) ?? 'unknown',
        role: unwrapTranscriptArg(args.Role ?? args.description) ?? '',
        model: unwrapTranscriptArg(args.Model ?? args.model) ?? null,
        conversationId: convMatch ? convMatch[1] : null,
        actualModel: null,
        output: output.slice(0, 600),
      });
    }
  }
  return calls;
}

export function extractFirstTranscriptModel(transcriptText) {
  for (const rawLine of String(transcriptText ?? '').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line.startsWith('{')) continue;
    try {
      const obj = JSON.parse(line);
      if (obj.type === 'PLANNER_RESPONSE' && typeof obj.model === 'string' && obj.model) {
        return obj.model;
      }
    } catch {}
  }
  return null;
}

async function enrichAgyTraceFromTranscript(trace, homeDir = os.homedir()) {
  if (!trace?.conversationId) return trace;
  const brainRoots = [
    path.join(homeDir, '.gemini', 'antigravity-cli', 'brain'),
    path.join(homeDir, '.gemini', 'antigravity', 'brain'),
  ];
  let parentTranscript = null;
  let activeBrainRoot = null;
  for (const root of brainRoots) {
    const candidate = path.join(root, trace.conversationId, '.system_generated', 'logs', 'transcript.jsonl');
    try {
      parentTranscript = await readFile(candidate, 'utf8');
      activeBrainRoot = root;
      break;
    } catch {}
  }
  if (!parentTranscript) return trace;

  trace.parentModel = extractFirstTranscriptModel(parentTranscript);
  const transcriptSubagents = parseAgyTranscriptSubagents(parentTranscript);
  if (transcriptSubagents.length > 0) {
    for (const sub of transcriptSubagents) {
      if (sub.conversationId && activeBrainRoot) {
        const subTranscriptPath = path.join(activeBrainRoot, sub.conversationId, '.system_generated', 'logs', 'transcript.jsonl');
        try {
          const subText = await readFile(subTranscriptPath, 'utf8');
          sub.actualModel = extractFirstTranscriptModel(subText);
        } catch {}
      }
    }
    trace.subagentsInvoked = transcriptSubagents;
    trace.toolBreakdown.invoke_subagent = Math.max(trace.toolBreakdown.invoke_subagent ?? 0, transcriptSubagents.length);
  }
  return trace;
}

function emptyTrace(host) {
  return {
    host,
    conversationId: null,
    agent: null,
    status: 'UNKNOWN',
    error: null,
    errorCode: null,
    response: '',
    durationSeconds: 0,
    turns: 0,
    modelSteps: 0,
    usage: {
      inputTokens: 0,
      outputTokens: 0,
      thinkingTokens: 0,
      cacheReadTokens: 0,
      totalTokens: 0,
    },
    toolCallCount: 0,
    toolBreakdown: {},
    toolCalls: [],
    skillsLoaded: [],
    filesRead: [],
    filesModified: [],
    commandsRun: [],
    commandRuns: [],
    subagentsInvoked: [],
  };
}

export function parseAgyStreamJson(stdout, stderr = '') {
  const trace = emptyTrace('agy');
  const state = {
    toolCalls: [],
    toolBreakdown: {},
    filesRead: new Set(),
    skillsLoaded: new Set(),
    filesModified: [],
    commandsRun: [],
    commandRuns: [],
    subagentsInvoked: [],
  };
  const activeTools = new Map();
  const textParts = [];
  let resultUsage = null;
  let stepUsageSum = { input: 0, output: 0, thinking: 0, cacheRead: 0, total: 0 };

  for (const rawLine of String(stdout ?? '').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line.startsWith('{')) continue;
    let evt;
    try { evt = JSON.parse(line); } catch { continue; }

    if (evt.event === 'init') {
      trace.conversationId = evt.conversation_id ?? trace.conversationId;
      trace.agent = evt.init?.agent ?? trace.agent;
    } else if (evt.event === 'step_update' && evt.step_update) {
      const su = evt.step_update;
      trace.conversationId = su.conversation_id ?? trace.conversationId;
      if (su.step_type === 'agent_response') {
        if (typeof su.text_delta === 'string') textParts.push(su.text_delta);
        if (su.state === 'DONE') {
          trace.modelSteps++;
          if (su.usage) {
            stepUsageSum.input += su.usage.input_tokens ?? 0;
            stepUsageSum.output += su.usage.output_tokens ?? 0;
            stepUsageSum.thinking += su.usage.thinking_tokens ?? 0;
            stepUsageSum.cacheRead += su.usage.cache_read_tokens ?? 0;
            stepUsageSum.total += su.usage.total_tokens ?? 0;
          }
        }
      } else if (su.step_type === 'tool') {
        const name = su.tool_name ?? su.tool_info?.name ?? 'unknown';
        const params = su.tool_info?.parameters ?? {};
        if (su.state === 'ACTIVE') {
          activeTools.set(su.step_index, { name, params });
        } else if (su.state === 'DONE') {
          activeTools.delete(su.step_index);
          recordToolMetrics(state, name, params, su.tool_info?.output ?? '', su.duration_seconds ?? null);
        }
      }
    } else if (evt.event === 'result' && evt.result) {
      const res = evt.result;
      trace.conversationId = res.conversation_id ?? trace.conversationId;
      trace.status = res.status ?? trace.status;
      trace.error = res.error ?? trace.error;
      if (typeof res.response === 'string' && res.response.length > 0) trace.response = res.response;
      trace.durationSeconds = res.duration_seconds ?? trace.durationSeconds;
      trace.turns = res.num_turns ?? trace.turns;
      if (res.usage) resultUsage = res.usage;
    }
  }

  for (const [, pending] of activeTools) {
    recordToolMetrics(state, pending.name, pending.params, '[incomplete]', null);
  }

  if (!trace.response && textParts.length > 0) trace.response = textParts.join('');
  if (resultUsage) {
    trace.usage = {
      inputTokens: resultUsage.input_tokens ?? 0,
      outputTokens: resultUsage.output_tokens ?? 0,
      thinkingTokens: resultUsage.thinking_tokens ?? 0,
      cacheReadTokens: resultUsage.cache_read_tokens ?? 0,
      totalTokens: resultUsage.total_tokens ?? 0,
    };
  } else {
    trace.usage = {
      inputTokens: stepUsageSum.input,
      outputTokens: stepUsageSum.output,
      thinkingTokens: stepUsageSum.thinking,
      cacheReadTokens: stepUsageSum.cacheRead,
      totalTokens: stepUsageSum.total,
    };
  }

  if (!trace.error && stderr) {
    const agyErr = String(stderr).match(/AGY_ERROR:\s*(\{[\s\S]*\})/);
    if (agyErr) {
      try {
        const parsed = JSON.parse(agyErr[1]);
        trace.error = parsed.short_error ?? parsed.message ?? trace.error;
        trace.errorCode = parsed.status ?? parsed.code_kind ?? null;
      } catch {
        trace.error = String(stderr).trim();
      }
    }
  }

  if (trace.status === 'UNKNOWN') {
    trace.status = trace.error ? 'ERROR' : (trace.response ? 'SUCCESS' : 'ERROR');
  }

  trace.toolCalls = state.toolCalls;
  trace.toolCallCount = state.toolCalls.length;
  trace.toolBreakdown = state.toolBreakdown;
  trace.filesRead = [...state.filesRead];
  trace.skillsLoaded = [...state.skillsLoaded];
  trace.filesModified = state.filesModified;
  trace.commandsRun = state.commandsRun;
  trace.commandRuns = state.commandRuns;
  trace.subagentsInvoked = state.subagentsInvoked;
  return trace;
}

export function parseCopilotJsonl(stdout, stderr = '', usageJson = null) {
  const trace = emptyTrace('copilot');
  const state = {
    toolCalls: [],
    toolBreakdown: {},
    filesRead: new Set(),
    skillsLoaded: new Set(),
    filesModified: [],
    commandsRun: [],
    commandRuns: [],
    subagentsInvoked: [],
  };
  const messageChunks = [];
  const pendingCalls = new Map();
  let lastMessage = '';

  for (const rawLine of String(stdout ?? '').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line.startsWith('{')) continue;
    let evt;
    try { evt = JSON.parse(line); } catch { continue; }

    const type = evt.type;
    const data = evt.data ?? {};
    if (type === 'session.start') {
      trace.conversationId = data.sessionId ?? trace.conversationId;
    } else if (type === 'assistant.turn_start') {
      trace.modelSteps++;
      trace.turns++;
    } else if (type === 'assistant.message') {
      if (typeof data.content === 'string' && data.content.trim()) {
        lastMessage = data.content;
        messageChunks.push(data.content);
      }
      if (Array.isArray(data.toolRequests)) {
        for (const req of data.toolRequests) {
          const id = req.toolCallId ?? req.id;
          const name = req.name ?? 'unknown';
          let args = req.arguments ?? req.args ?? {};
          if (typeof args === 'string') {
            try { args = JSON.parse(args); } catch { args = { raw: args }; }
          }
          if (id) pendingCalls.set(id, { name, args });
          else recordToolMetrics(state, name, args);
        }
      }
    } else if (type === 'tool.execution_start') {
      const id = data.toolCallId ?? data.id;
      const name = data.toolName ?? data.name ?? 'unknown';
      const args = data.arguments ?? data.args ?? {};
      if (id) pendingCalls.set(id, { name, args });
    } else if (type === 'tool.execution_complete') {
      const id = data.toolCallId ?? data.id;
      const started = id ? pendingCalls.get(id) : null;
      if (id) pendingCalls.delete(id);
      const name = data.toolName ?? started?.name ?? 'unknown';
      const args = started?.args ?? data.arguments ?? {};
      const out = typeof data.result === 'string' ? data.result : (data.result?.content ?? '');
      recordToolMetrics(state, name, args, String(out).slice(0, 400), data.durationMs ? data.durationMs / 1000 : null);
    } else if (type === 'model.call_failure' || type === 'session.error') {
      trace.status = 'ERROR';
      trace.error = data.message ?? data.errorMessage ?? trace.error;
      trace.errorCode = data.errorCode ?? data.errorType ?? trace.errorCode;
    } else if (type === 'result') {
      trace.conversationId = evt.sessionId ?? trace.conversationId;
      trace.durationSeconds = (evt.usage?.sessionDurationMs ?? 0) / 1000;
      if (evt.exitCode === 0 && trace.status !== 'ERROR') trace.status = 'SUCCESS';
      else if (evt.exitCode !== 0) trace.status = 'ERROR';
    }
  }

  for (const [, pending] of pendingCalls) {
    recordToolMetrics(state, pending.name, pending.args);
  }

  trace.response = lastMessage || messageChunks.join('\n\n');
  if (usageJson && typeof usageJson === 'object') {
    const totals = usageJson.totals ?? usageJson.usage ?? usageJson;
    const input = totals.inputTokens ?? totals.input_tokens ?? 0;
    const output = totals.outputTokens ?? totals.output_tokens ?? 0;
    const thinking = totals.reasoningTokens ?? totals.thinking_tokens ?? 0;
    const cacheRead = totals.cacheReadTokens ?? totals.cache_read_tokens ?? 0;
    trace.usage = {
      inputTokens: input,
      outputTokens: output,
      thinkingTokens: thinking,
      cacheReadTokens: cacheRead,
      totalTokens: totals.totalTokens ?? totals.total_tokens ?? (input + output + cacheRead),
    };
  }
  if (!trace.error && trace.status === 'ERROR' && stderr) {
    trace.error = String(stderr).trim();
  }
  if (trace.status === 'UNKNOWN') {
    trace.status = trace.error ? 'ERROR' : (trace.response ? 'SUCCESS' : 'ERROR');
  }

  trace.toolCalls = state.toolCalls;
  trace.toolCallCount = state.toolCalls.length;
  trace.toolBreakdown = state.toolBreakdown;
  trace.filesRead = [...state.filesRead];
  trace.skillsLoaded = [...state.skillsLoaded];
  trace.filesModified = state.filesModified;
  trace.commandsRun = state.commandsRun;
  trace.commandRuns = state.commandRuns;
  trace.subagentsInvoked = state.subagentsInvoked;
  return trace;
}

async function exists(filePath) {
  try { await stat(filePath); return true; } catch { return false; }
}

export async function stageAntigravityPlugin(repoRoot, sandboxDir) {
  const pluginsRoot = path.join(sandboxDir, '.agents', 'plugins');
  const pluginDir = path.join(pluginsRoot, 'ziggy');
  await rm(pluginDir, { recursive: true, force: true });
  await mkdir(pluginsRoot, { recursive: true });
  await cp(path.join(repoRoot, 'antigravity'), pluginDir, { recursive: true });

  const gdSrc = path.join(repoRoot, 'plugins', 'game-director', 'antigravity');
  if (await exists(gdSrc)) {
    const gdDir = path.join(pluginsRoot, 'game-director');
    await rm(gdDir, { recursive: true, force: true });
    await cp(gdSrc, gdDir, { recursive: true });
  }

  const gitInfoDir = path.join(sandboxDir, '.git', 'info');
  if (await exists(gitInfoDir)) {
    const excludePath = path.join(gitInfoDir, 'exclude');
    const existing = await exists(excludePath) ? await readFile(excludePath, 'utf8') : '';
    if (!existing.split(/\r?\n/).includes('.agents/')) {
      const prefix = existing && !existing.endsWith('\n') ? '\n' : '';
      await writeFile(excludePath, `${existing}${prefix}.agents/\n`, 'utf8');
    }
  }
  return pluginDir;
}

function spawnAsync(command, args, { cwd, timeoutMs, options = {} }) {
  return new Promise(resolve => {
    const started = Date.now();
    const child = spawn(command, args, {
      cwd,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
      ...options,
    });
    const stdoutChunks = [];
    const stderrChunks = [];
    let timedOut = false;
    let settled = false;

    const timer = setTimeout(() => {
      timedOut = true;
      try { child.kill('SIGTERM'); } catch {}
      setTimeout(() => {
        try { child.kill('SIGKILL'); } catch {}
      }, 3000).unref();
    }, timeoutMs);

    child.stdout?.on('data', chunk => stdoutChunks.push(chunk));
    child.stderr?.on('data', chunk => stderrChunks.push(chunk));
    child.on('error', err => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({
        exitCode: 1,
        timedOut,
        durationMs: Date.now() - started,
        stdout: Buffer.concat(stdoutChunks).toString('utf8'),
        stderr: `${Buffer.concat(stderrChunks).toString('utf8')}\n${err.message}`.trim(),
      });
    });
    child.on('close', code => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({
        exitCode: code ?? 1,
        timedOut,
        durationMs: Date.now() - started,
        stdout: Buffer.concat(stdoutChunks).toString('utf8'),
        stderr: Buffer.concat(stderrChunks).toString('utf8'),
      });
    });
  });
}

export async function runHostTrial({
  host,
  repoRoot,
  sandboxDir,
  prompt,
  agent = 'ziggy',
  autonomy = 'full',
  model = null,
  effort = null,
  timeoutMs = 180000,
  maxAiCredits = null,
  dryRun = false,
}) {
  if (!['agy', 'copilot'].includes(host)) throw new Error(`Unsupported host "${host}"`);
  let sessionTmp = null;
  try {
    if (host === 'copilot') {
      sessionTmp = await mkdtemp(path.join(os.tmpdir(), 'copilot-session-'));
      const configured = await createConfiguredSession({
        project: sandboxDir,
        planApproval: 'auto',
        autonomy,
        outputParent: sessionTmp,
      }, repoRoot);
      const usagePath = path.join(sessionTmp, 'usage.json');
      const copilotAgent = agent === 'game-director' ? 'game-director:game-director' : 'ziggy:ziggy';
      const args = [
        '--no-auto-update',
        '--trust-folder',
        '--plugin-dir', configured.pluginDirectory,
        ...(agent !== null ? ['--agent', copilotAgent] : []),
        '--output-format', 'json',
        '--usage-output-file', usagePath,
        '--allow-all-tools',
        '--disable-builtin-mcps',
        ...(autonomy === 'full' ? ['--no-ask-user'] : []),
        ...(model ? ['--model', model] : []),
        ...(effort ? ['--reasoning-effort', effort] : []),
        ...(maxAiCredits ? ['--max-ai-credits', String(maxAiCredits)] : []),
        '-p', prompt,
      ];
      const spec = launchSpec(args);
      if (dryRun) {
        return {
          dryRun: true,
          host,
          command: spec.command,
          args: spec.args,
          sandboxDir,
          pluginDirectory: configured.pluginDirectory,
          usagePath,
        };
      }
      const res = await spawnAsync(spec.command, spec.args, { cwd: sandboxDir, timeoutMs, options: spec.options });
      let usageJson = null;
      try { usageJson = JSON.parse(await readFile(usagePath, 'utf8')); } catch {}
      const trace = parseCopilotJsonl(res.stdout, res.stderr, usageJson);
      if (res.timedOut) {
        trace.status = 'TIMEOUT';
        trace.error = trace.error ?? `Timed out after ${timeoutMs}ms`;
      }
      return {
        host,
        command: spec.command,
        args: spec.args,
        exitCode: res.exitCode,
        timedOut: res.timedOut,
        durationMs: res.durationMs,
        stdout: trace.response || res.stdout,
        stderr: res.stderr,
        rawStdout: res.stdout,
        trace,
      };
    }

    // Antigravity (`agy`) — stage full plugin manifest into sandbox/.agents/plugins/ziggy/
    let stagedPlugin = null;
    if (path.resolve(sandboxDir) !== path.resolve(repoRoot)) {
      stagedPlugin = await stageAntigravityPlugin(repoRoot, sandboxDir);
    }
    const timeoutSec = Math.max(1, Math.ceil(timeoutMs / 1000));
    const args = [
      '-p', prompt,
      ...(agent ? ['--agent', agent] : []),
      '--output-format', 'stream-json',
      '--mode', 'auto',
      ...(path.resolve(sandboxDir) !== path.resolve(repoRoot) ? ['--dangerously-skip-permissions'] : []),
      ...(model ? ['--model', model] : []),
      ...(effort ? ['--effort', effort] : []),
      '--print-timeout', `${timeoutSec}s`,
    ];
    if (dryRun) {
      return {
        dryRun: true,
        host,
        command: 'agy',
        args,
        sandboxDir,
        stagedPlugin,
      };
    }
    const res = await spawnAsync('agy', args, { cwd: sandboxDir, timeoutMs });
    const trace = parseAgyStreamJson(res.stdout, res.stderr);
    await enrichAgyTraceFromTranscript(trace);
    if (res.timedOut) {
      trace.status = 'TIMEOUT';
      trace.error = trace.error ?? `Timed out after ${timeoutMs}ms`;
    }
    return {
      host,
      command: 'agy',
      args,
      exitCode: res.exitCode,
      timedOut: res.timedOut,
      durationMs: res.durationMs,
      stdout: trace.response || res.stdout,
      stderr: res.stderr,
      rawStdout: res.stdout,
      trace,
    };
  } finally {
    if (sessionTmp) await rm(sessionTmp, { recursive: true, force: true, maxRetries: 6, retryDelay: 250 }).catch(() => {});
  }
}
