// Host-neutral live evaluation runner and NDJSON/JSONL telemetry parsers
// for Google Antigravity (`agy`) and GitHub Copilot (`copilot`) CLIs.
// Pure Node.js 20+, zero third-party packages; never included in release ZIPs.
import { spawn, spawnSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createConfiguredSession } from '../configure.mjs';
import { launchSpec } from '../launch.mjs';
import { loadConfig } from './config.mjs';
import { configureProfiles, copyGameDirectorPackage } from './package.mjs';

const SKILL_PATH_RE = /(?:^|[\\/])skills[\\/](.+)$/i;
const READ_TOOLS = new Set(['read_file', 'view_file', 'view']);
const WRITE_TOOLS = new Set([
  'edit_file', 'write_file', 'write_to_file',
  'replace_file_content', 'multi_replace_file_content',
  'edit', 'create', 'sed_file', 'apply_patch',
]);
const SHELL_TOOLS = new Set(['run_command', 'powershell', 'bash', 'shell']);
const SUBAGENT_TOOLS = new Set(['invoke_subagent', 'task']);
const BUILTIN_ISOLATED_MCPS = Object.freeze(['computer-use', 'browser-use']);

export function commandAvailable(binary) {
  if (binary === 'copilot') {
    const spec = launchSpec(['--version']);
    const probe = spawnSync(spec.command, spec.args, { encoding: 'utf8', timeout: 10000, ...spec.options });
    return probe.error?.code !== 'ENOENT';
  }
  const probe = spawnSync(binary, ['--version'], { encoding: 'utf8', timeout: 10000 });
  return probe.error?.code !== 'ENOENT';
}

export function copilotVersion() {
  const spec = launchSpec(['--version']);
  const probe = spawnSync(spec.command, spec.args, { encoding: 'utf8', timeout: 10000, ...spec.options });
  if (probe.error || probe.status !== 0) return null;
  const line = String(probe.stdout ?? '').split(/\r?\n/)[0]?.trim() ?? '';
  return line || null;
}

function stripExtendedPrefix(filePath) {
  return String(filePath ?? '').replace(/^\\\\\?\\/, '');
}

function normalizePosix(filePath) {
  return stripExtendedPrefix(filePath).replace(/\\/g, '/');
}

function extractSkillPath(filePath) {
  const match = stripExtendedPrefix(filePath).match(SKILL_PATH_RE);
  if (!match) return null;
  const rel = normalizePosix(match[1]);
  if (!/(?:SKILL\.md|procedures\/[a-z0-9-]+\.md|articles\.md|roles\/[a-z0-9-]+\.md|references\/[a-z0-9-]+\.md)$/i.test(rel)) return null;
  return `skills/${rel}`;
}

export function extractApplyPatchFiles(patchInput) {
  const raw = typeof patchInput === 'string'
    ? patchInput
    : (patchInput?.raw ?? patchInput?.patch ?? patchInput?.input ?? '');
  if (typeof raw !== 'string' || !raw) return [];
  const files = [];
  for (const match of raw.matchAll(/^\*\*\*\s+(?:Update|Add|Delete)\s+File:\s*(.+?)\s*$/gm)) {
    const p = match[1].trim();
    if (p && !files.includes(p)) files.push(p);
  }
  return files;
}

function recordToolMetrics(state, name, parameters, output = '', durationSeconds = null, toolCallId = null) {
  const isRawString = typeof parameters === 'string';
  const params = parameters && typeof parameters === 'object' ? parameters : (isRawString ? { raw: parameters } : {});
  state.toolCalls.push({ name, parameters: params, output, durationSeconds, ...(toolCallId ? { toolCallId } : {}) });
  state.toolBreakdown[name] = (state.toolBreakdown[name] ?? 0) + 1;

  if (READ_TOOLS.has(name)) {
    const target = params.Path ?? params.AbsolutePath ?? params.path ?? params.file_path;
    if (typeof target === 'string' && target) {
      const cleaned = stripExtendedPrefix(target);
      state.filesRead.add(cleaned);
      const skill = extractSkillPath(cleaned);
      if (skill) state.skillsLoaded.add(skill);
    }
  } else if (WRITE_TOOLS.has(name)) {
    if (name === 'apply_patch') {
      const patched = extractApplyPatchFiles(isRawString ? parameters : params);
      for (const target of patched) {
        state.filesModified.push({ tool: name, path: stripExtendedPrefix(target), artifact: false });
      }
    } else {
      const target = params.Path ?? params.TargetFile ?? params.path ?? params.file_path;
      if (typeof target === 'string' && target) {
        state.filesModified.push({
          tool: name,
          path: stripExtendedPrefix(target),
          artifact: Boolean(params.ArtifactMetadata || params.IsArtifact),
        });
      }
    }
  } else if (SHELL_TOOLS.has(name)) {
    const cmd = params.CommandLine ?? params.command ?? params.cmd;
    if (typeof cmd === 'string' && cmd) {
      state.commandsRun.push(cmd);
      state.commandRuns.push({ command: cmd, output: String(output ?? '').slice(0, 600) });
    }
  } else if (SUBAGENT_TOOLS.has(name)) {
    state.subagentsInvoked.push({
      toolCallId: toolCallId ?? null,
      typeName: params.TypeName ?? params.agent_type ?? 'unknown',
      role: params.Role ?? params.name ?? params.description ?? '',
      model: params.Model ?? params.model ?? null,
      actualModel: null,
      modelSelectionSource: null,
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
    parentModel: null,
    reasoningEffort: null,
    status: 'UNKNOWN',
    error: null,
    errorCode: null,
    response: '',
    reasoning: [],
    commentary: [],
    durationSeconds: 0,
    turns: 0,
    modelSteps: 0,
    subagentSteps: 0,
    subagentToolCalls: 0,
    turnResponses: [],
    usage: {
      inputTokens: 0,
      outputTokens: 0,
      thinkingTokens: 0,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      totalTokens: 0,
      aiCredits: 0,
      premiumRequests: 0,
    },
    usageByModel: {},
    contextSnapshot: null,
    registeredAgents: [],
    registeredSkills: [],
    mcpServers: [],
    hooks: [],
    hookErrors: [],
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

function extractReasoningText(data) {
  const parts = [];
  if (typeof data?.reasoningText === 'string' && data.reasoningText.trim()) {
    parts.push(data.reasoningText.trim());
  }
  if (typeof data?.reasoning === 'string' && data.reasoning.trim()) {
    const r = data.reasoning.trim();
    if (!parts.includes(r)) parts.push(r);
  }
  if (Array.isArray(data?.reasoningBlocks)) {
    for (const block of data.reasoningBlocks) {
      const text = typeof block === 'string'
        ? block.trim()
        : String(block?.text ?? block?.summary ?? block?.content ?? '').trim();
      if (text && !parts.includes(text)) parts.push(text);
    }
  }
  return parts.join('\n\n');
}

function normalizeUsageFromJson(usageJson) {
  if (!usageJson || typeof usageJson !== 'object') return null;
  const totals = usageJson.totals ?? usageJson.usage ?? usageJson;
  let input = totals.inputTokens ?? totals.input_tokens ?? 0;
  let output = totals.outputTokens ?? totals.output_tokens ?? 0;
  let thinking = totals.reasoningTokens ?? totals.thinking_tokens ?? 0;
  let cacheRead = totals.cacheReadTokens ?? totals.cache_read_tokens ?? 0;
  let cacheWrite = totals.cacheWriteTokens ?? totals.cache_write_tokens ?? 0;
  let total = totals.totalTokens ?? totals.total_tokens ?? 0;
  const aiCredits = totals.aiCredits ?? totals.ai_credits ?? usageJson.totalAiCredits ?? 0;
  const premiumRequests = totals.premiumRequests ?? totals.premium_requests ?? usageJson.totalPremiumRequests ?? 0;

  // Copilot CLI --usage-output-file can nest tokens under models / agents objects.
  if (total === 0 && input === 0 && output === 0 && usageJson.models && typeof usageJson.models === 'object') {
    for (const m of Object.values(usageJson.models)) {
      if (!m || typeof m !== 'object') continue;
      input += m.inputTokens ?? m.input_tokens ?? 0;
      output += m.outputTokens ?? m.output_tokens ?? 0;
      thinking += m.reasoningTokens ?? m.thinking_tokens ?? 0;
      cacheRead += m.cacheReadTokens ?? m.cache_read_tokens ?? 0;
      cacheWrite += m.cacheWriteTokens ?? m.cache_write_tokens ?? 0;
    }
  }
  if (total === 0 && (input || output || cacheRead || thinking)) {
    total = input + output + cacheRead;
  }
  if (total === 0 && input === 0 && output === 0 && aiCredits === 0 && premiumRequests === 0) return null;
  return {
    inputTokens: input,
    outputTokens: output,
    thinkingTokens: thinking,
    cacheReadTokens: cacheRead,
    cacheWriteTokens: cacheWrite,
    totalTokens: total,
    aiCredits,
    premiumRequests,
  };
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
  const subagentByCallId = new Map();
  const subagentById = new Map();
  const recordUsage = {
    inputTokens: 0,
    outputTokens: 0,
    thinkingTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    totalTokens: 0,
    aiCredits: 0,
    premiumRequests: 0,
  };
  let lastMessage = '';
  let lastFinalMessage = '';

  for (const rawLine of String(stdout ?? '').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line.startsWith('{')) continue;
    let evt;
    try { evt = JSON.parse(line); } catch { continue; }

    const type = evt.type;
    const data = evt.data ?? {};
    const isSubagentEvent = Boolean(evt.agentId);
    if (type === 'session.start') {
      trace.conversationId = data.sessionId ?? trace.conversationId;
      if (!isSubagentEvent) {
        if (typeof data.selectedModel === 'string' && data.selectedModel && !trace.parentModel) {
          trace.parentModel = data.selectedModel;
        }
        if (typeof data.reasoningEffort === 'string' && data.reasoningEffort && !trace.reasoningEffort) {
          trace.reasoningEffort = data.reasoningEffort;
        }
      }
    } else if (type === 'subagent.selected') {
      if (!isSubagentEvent) {
        trace.agent = data.agentName ?? data.agentDisplayName ?? trace.agent;
      }
    } else if (type === 'session.model_change') {
      if (!isSubagentEvent) {
        if (typeof data.newModel === 'string' && data.newModel) trace.parentModel = data.newModel;
        if (typeof data.reasoningEffort === 'string' && data.reasoningEffort) trace.reasoningEffort = data.reasoningEffort;
      }
    } else if (type === 'session.skills_loaded' && Array.isArray(data.skills)) {
      trace.registeredSkills = data.skills
        .filter(s => s && s.enabled !== false)
        .map(s => ({ name: s.name, commandName: s.commandName ?? s.name, source: s.source ?? 'unknown' }));
    } else if (type === 'session.custom_agents_updated') {
      if (Array.isArray(data.agents)) {
        trace.registeredAgents = data.agents.map(a => ({
          id: a.id ?? a.name,
          name: a.name,
          model: a.model ?? null,
          source: a.source ?? null,
        }));
      }
      if (Array.isArray(data.errors) && data.errors.length > 0) {
        trace.hookErrors.push(...data.errors.map(e => `agent_error: ${String(e)}`));
      }
    } else if (type === 'session.mcp_servers_loaded' && Array.isArray(data.servers)) {
      trace.mcpServers = data.servers.map(s => ({ name: s.name, status: s.status ?? 'unknown', source: s.source ?? null }));
    } else if (type === 'hook.end') {
      const hookEntry = {
        hookType: data.hookType ?? 'unknown',
        success: Boolean(data.success),
        source: data.source ?? null,
        error: data.error?.message ? String(data.error.message).slice(0, 500) : null,
      };
      trace.hooks.push(hookEntry);
      if (!hookEntry.success) {
        trace.hookErrors.push(`${hookEntry.hookType}${hookEntry.source ? ` (${hookEntry.source})` : ''}: ${hookEntry.error || 'failed'}`);
      }
    } else if (type === 'skill.invoked') {
      const fromPath = extractSkillPath(data.path);
      if (fromPath) state.skillsLoaded.add(fromPath);
      else if (typeof data.name === 'string' && data.name) state.skillsLoaded.add(`skills/${data.name}/SKILL.md`);
    } else if (type === 'assistant.turn_start') {
      if (isSubagentEvent) {
        trace.subagentSteps++;
      } else {
        trace.modelSteps++;
        trace.turns++;
      }
    } else if (type === 'assistant.message') {
      if (!isSubagentEvent && typeof data.model === 'string' && data.model && !trace.parentModel) {
        trace.parentModel = data.model;
      }
      const requestedTools = [];
      if (Array.isArray(data.toolRequests)) {
        for (const req of data.toolRequests) {
          const id = req.toolCallId ?? req.id;
          const name = req.name ?? 'unknown';
          requestedTools.push(name);
          if (isSubagentEvent) continue;
          let args = req.arguments ?? req.args ?? {};
          if (typeof args === 'string' && name !== 'apply_patch') {
            try { args = JSON.parse(args); } catch { args = { raw: args }; }
          }
          if (id) pendingCalls.set(id, { name, args });
          else recordToolMetrics(state, name, args);
        }
      }
      const reasoning = extractReasoningText(data);
      if (reasoning) {
        trace.reasoning.push({
          turnId: data.turnId ?? String(trace.turns),
          model: data.model ?? trace.parentModel ?? null,
          phase: data.phase ?? null,
          ...(isSubagentEvent ? { agentId: evt.agentId } : {}),
          text: reasoning,
          toolCalls: requestedTools,
        });
      }
      if (!isSubagentEvent && typeof data.content === 'string' && data.content.trim()) {
        if (data.phase === 'commentary') {
          trace.commentary.push({
            turnId: data.turnId ?? String(trace.turns),
            model: data.model ?? trace.parentModel ?? null,
            text: data.content.trim(),
          });
        } else {
          lastFinalMessage = data.content;
        }
        lastMessage = data.content;
        messageChunks.push(data.content);
      }
    } else if (type === 'tool.execution_start') {
      if (isSubagentEvent) continue;
      const id = data.toolCallId ?? data.id;
      const name = data.toolName ?? data.name ?? 'unknown';
      const args = data.arguments ?? data.args ?? {};
      if (id) pendingCalls.set(id, { name, args });
    } else if (type === 'tool.execution_complete') {
      if (isSubagentEvent) {
        trace.subagentToolCalls++;
        continue;
      }
      const id = data.toolCallId ?? data.id;
      const started = id ? pendingCalls.get(id) : null;
      if (id) pendingCalls.delete(id);
      const name = data.toolName ?? started?.name ?? 'unknown';
      const args = started?.args ?? data.arguments ?? {};
      const out = typeof data.result === 'string' ? data.result : (data.result?.content ?? '');
      recordToolMetrics(state, name, args, String(out).slice(0, 400), data.durationMs ? data.durationMs / 1000 : null, id);
      const telemetrySkill = data.toolTelemetry?.restrictedProperties?.skillName;
      if (typeof telemetrySkill === 'string' && telemetrySkill) {
        state.skillsLoaded.add(`skills/${telemetrySkill}/SKILL.md`);
      }
    } else if (type === 'subagent.started') {
      const entry = {
        toolCallId: data.toolCallId ?? null,
        agentId: evt.agentId ?? null,
        typeName: data.agentType ?? data.agentName ?? 'unknown',
        role: data.agentDisplayName ?? data.agentDescription ?? '',
        model: data.taskModelSource && data.taskModelSource !== 'unset' ? (data.model ?? null) : null,
        actualModel: data.model ?? null,
        modelSelectionSource: data.modelSelectionSource ?? null,
        totalToolCalls: null,
        totalTokens: null,
        durationMs: null,
        failed: false,
        output: '',
      };
      if (entry.toolCallId) subagentByCallId.set(entry.toolCallId, entry);
      if (entry.agentId) subagentById.set(entry.agentId, entry);
    } else if (type === 'subagent.configured') {
      const entry = evt.agentId ? subagentById.get(evt.agentId) : null;
      if (entry && data.model) entry.actualModel = data.model;
    } else if (type === 'subagent.completed' || type === 'subagent.failed') {
      const entry = (data.toolCallId && subagentByCallId.get(data.toolCallId))
        ?? (evt.agentId && subagentById.get(evt.agentId))
        ?? {
          toolCallId: data.toolCallId ?? null,
          agentId: evt.agentId ?? null,
          typeName: data.agentType ?? data.agentName ?? 'unknown',
          role: data.agentDisplayName ?? '',
          model: null,
          actualModel: null,
          modelSelectionSource: null,
          output: '',
        };
      entry.actualModel = data.firstDispatchedModel ?? data.model ?? entry.actualModel;
      entry.modelSelectionSource = data.modelSelectionSource ?? entry.modelSelectionSource;
      entry.totalToolCalls = data.totalToolCalls ?? entry.totalToolCalls;
      entry.totalTokens = data.totalTokens ?? entry.totalTokens;
      entry.durationMs = data.durationMs ?? entry.durationMs;
      entry.failed = type === 'subagent.failed';
      if (entry.toolCallId) subagentByCallId.set(entry.toolCallId, entry);
      if (entry.agentId) subagentById.set(entry.agentId, entry);
    } else if (type === 'session.usage_record' && data.usage) {
      const u = data.usage;
      const inp = u.inputTokens ?? 0;
      const out = u.outputTokens ?? 0;
      const thk = u.reasoningTokens ?? 0;
      const cr = u.cacheReadTokens ?? 0;
      const cw = u.cacheWriteTokens ?? 0;
      const cost = u.cost ?? 0;
      recordUsage.inputTokens += inp;
      recordUsage.outputTokens += out;
      recordUsage.thinkingTokens += thk;
      recordUsage.cacheReadTokens += cr;
      recordUsage.cacheWriteTokens += cw;
      recordUsage.totalTokens += inp + out;
      recordUsage.premiumRequests += cost;
      const modelKey = u.model ?? 'unknown';
      const bucket = trace.usageByModel[modelKey] ?? { calls: 0, inputTokens: 0, outputTokens: 0, reasoningTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 };
      bucket.calls++;
      bucket.inputTokens += inp;
      bucket.outputTokens += out;
      bucket.reasoningTokens += thk;
      bucket.cacheReadTokens += cr;
      bucket.cacheWriteTokens += cw;
      trace.usageByModel[modelKey] = bucket;
    } else if (type === 'session.shutdown') {
      trace.contextSnapshot = {
        currentTokens: data.currentTokens ?? 0,
        systemTokens: data.systemTokens ?? 0,
        conversationTokens: data.conversationTokens ?? 0,
        toolDefinitionsTokens: data.toolDefinitionsTokens ?? 0,
        totalPremiumRequests: data.totalPremiumRequests ?? 0,
        totalNanoAiu: data.totalNanoAiu ?? 0,
      };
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

  for (const [id, pending] of pendingCalls) {
    recordToolMetrics(state, pending.name, pending.args, '', null, id);
  }

  // Merge rich subagent lifecycle telemetry into task tool records.
  const mergedCallIds = new Set();
  for (const sub of state.subagentsInvoked) {
    const rich = sub.toolCallId ? subagentByCallId.get(sub.toolCallId) : null;
    if (rich) {
      mergedCallIds.add(sub.toolCallId);
      sub.typeName = rich.typeName || sub.typeName;
      sub.role = rich.role || sub.role;
      sub.actualModel = rich.actualModel ?? sub.actualModel;
      sub.modelSelectionSource = rich.modelSelectionSource ?? sub.modelSelectionSource;
      sub.totalToolCalls = rich.totalToolCalls ?? null;
      sub.totalTokens = rich.totalTokens ?? null;
      sub.durationMs = rich.durationMs ?? null;
      sub.failed = Boolean(rich.failed);
    }
  }
  for (const rich of subagentByCallId.values()) {
    if (!mergedCallIds.has(rich.toolCallId)) state.subagentsInvoked.push(rich);
  }

  trace.response = lastFinalMessage || lastMessage || messageChunks.join('\n\n');
  const fromUsageFile = normalizeUsageFromJson(usageJson);
  if (fromUsageFile) {
    trace.usage = fromUsageFile;
  } else if (recordUsage.totalTokens > 0 || recordUsage.inputTokens > 0 || recordUsage.outputTokens > 0) {
    trace.usage = recordUsage;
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

export async function enrichCopilotTraceFromSessionState(trace, copilotHome = process.env.COPILOT_HOME || path.join(os.homedir(), '.copilot')) {
  if (!trace?.conversationId) return trace;
  const eventsPath = path.join(copilotHome, 'session-state', trace.conversationId, 'events.jsonl');
  let rawEvents;
  try { rawEvents = await readFile(eventsPath, 'utf8'); } catch { return trace; }
  const full = parseCopilotJsonl(rawEvents);

  if (!trace.agent && full.agent) trace.agent = full.agent;
  if (!trace.parentModel && full.parentModel) trace.parentModel = full.parentModel;
  if (!trace.reasoningEffort && full.reasoningEffort) trace.reasoningEffort = full.reasoningEffort;
  if (full.reasoning.length > trace.reasoning.length) trace.reasoning = full.reasoning;
  if (full.commentary.length > trace.commentary.length) trace.commentary = full.commentary;
  if (full.hooks.length > trace.hooks.length) trace.hooks = full.hooks;
  if (full.hookErrors.length > 0) {
    trace.hookErrors = [...new Set([...trace.hookErrors, ...full.hookErrors])];
  }
  if (full.contextSnapshot && !trace.contextSnapshot) trace.contextSnapshot = full.contextSnapshot;
  if (full.skillsLoaded.length > 0) {
    trace.skillsLoaded = [...new Set([...trace.skillsLoaded, ...full.skillsLoaded])];
  }
  if (full.subagentsInvoked.length > 0) {
    if (trace.subagentsInvoked.length === 0) {
      trace.subagentsInvoked = full.subagentsInvoked;
    } else {
      const byCall = new Map(full.subagentsInvoked.filter(s => s.toolCallId).map(s => [s.toolCallId, s]));
      for (const sub of trace.subagentsInvoked) {
        const rich = sub.toolCallId ? byCall.get(sub.toolCallId) : null;
        if (rich) {
          sub.actualModel = rich.actualModel ?? sub.actualModel;
          sub.modelSelectionSource = rich.modelSelectionSource ?? sub.modelSelectionSource;
          sub.totalToolCalls = rich.totalToolCalls ?? sub.totalToolCalls;
          sub.totalTokens = rich.totalTokens ?? sub.totalTokens;
          sub.durationMs = rich.durationMs ?? sub.durationMs;
        }
      }
    }
  }
  if (full.subagentSteps > (trace.subagentSteps ?? 0)) trace.subagentSteps = full.subagentSteps;
  if (full.subagentToolCalls > (trace.subagentToolCalls ?? 0)) trace.subagentToolCalls = full.subagentToolCalls;
  if ((trace.usage?.totalTokens ?? 0) === 0 && (full.usage?.totalTokens ?? 0) > 0) {
    trace.usage = full.usage;
  }
  if (Object.keys(trace.usageByModel ?? {}).length === 0 && Object.keys(full.usageByModel ?? {}).length > 0) {
    trace.usageByModel = full.usageByModel;
  }
  return trace;
}

export async function discoverCopilotMcpServersToDisable(copilotHome = process.env.COPILOT_HOME || path.join(os.homedir(), '.copilot'), keepMcps = []) {
  const keep = new Set(keepMcps);
  const disable = new Set();
  for (const name of BUILTIN_ISOLATED_MCPS) {
    if (!keep.has(name)) disable.add(name);
  }
  try {
    const raw = await readFile(path.join(copilotHome, 'mcp-config.json'), 'utf8');
    const parsed = JSON.parse(raw);
    const servers = parsed?.mcpServers ?? parsed?.servers ?? {};
    for (const name of Object.keys(servers)) {
      if (!keep.has(name)) disable.add(name);
    }
  } catch {}
  return [...disable].sort();
}

export async function createConfiguredGameDirectorSession(options, repoRoot) {
  const config = await loadConfig(options);
  const parent = path.resolve(options.outputParent);
  await mkdir(parent, { recursive: true });
  const destination = await mkdtemp(path.join(parent, 'gd-session-'));
  try {
    await copyGameDirectorPackage(repoRoot, destination);
    await configureProfiles(destination, config);
    return { pluginDirectory: destination, ...config };
  } catch (error) {
    await rm(destination, { recursive: true, force: true });
    throw error;
  }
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

function mergeFollowUpTrace(base, next) {
  base.turns += next.turns;
  base.modelSteps += next.modelSteps;
  base.subagentSteps = (base.subagentSteps ?? 0) + (next.subagentSteps ?? 0);
  base.subagentToolCalls = (base.subagentToolCalls ?? 0) + (next.subagentToolCalls ?? 0);
  base.durationSeconds = Number(((base.durationSeconds ?? 0) + (next.durationSeconds ?? 0)).toFixed(3));
  if (next.status === 'ERROR' || next.status === 'TIMEOUT') {
    base.status = next.status;
    base.error = next.error ?? base.error;
    base.errorCode = next.errorCode ?? base.errorCode;
  }
  base.response = next.response || base.response;
  base.turnResponses.push(next.response ?? '');
  base.reasoning.push(...(next.reasoning ?? []));
  base.commentary.push(...(next.commentary ?? []));
  base.hooks.push(...(next.hooks ?? []));
  base.hookErrors = [...new Set([...(base.hookErrors ?? []), ...(next.hookErrors ?? [])])];
  base.toolCalls.push(...(next.toolCalls ?? []));
  base.toolCallCount = base.toolCalls.length;
  for (const [k, v] of Object.entries(next.toolBreakdown ?? {})) {
    base.toolBreakdown[k] = (base.toolBreakdown[k] ?? 0) + v;
  }
  base.filesRead = [...new Set([...(base.filesRead ?? []), ...(next.filesRead ?? [])])];
  base.skillsLoaded = [...new Set([...(base.skillsLoaded ?? []), ...(next.skillsLoaded ?? [])])];
  base.filesModified.push(...(next.filesModified ?? []));
  base.commandsRun.push(...(next.commandsRun ?? []));
  base.commandRuns.push(...(next.commandRuns ?? []));
  base.subagentsInvoked.push(...(next.subagentsInvoked ?? []));
  if (next.contextSnapshot) base.contextSnapshot = next.contextSnapshot;
  for (const key of ['inputTokens', 'outputTokens', 'thinkingTokens', 'cacheReadTokens', 'cacheWriteTokens', 'totalTokens', 'aiCredits', 'premiumRequests']) {
    base.usage[key] = (base.usage[key] ?? 0) + (next.usage?.[key] ?? 0);
  }
  for (const [m, bucket] of Object.entries(next.usageByModel ?? {})) {
    const cur = base.usageByModel[m] ?? { calls: 0, inputTokens: 0, outputTokens: 0, reasoningTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 };
    cur.calls += bucket.calls ?? 0;
    cur.inputTokens += bucket.inputTokens ?? 0;
    cur.outputTokens += bucket.outputTokens ?? 0;
    cur.reasoningTokens += bucket.reasoningTokens ?? 0;
    cur.cacheReadTokens += bucket.cacheReadTokens ?? 0;
    cur.cacheWriteTokens += bucket.cacheWriteTokens ?? 0;
    base.usageByModel[m] = cur;
  }
}

export async function runHostTrial({
  host,
  repoRoot,
  sandboxDir,
  prompt,
  agent = 'ziggy',
  autonomy = 'full',
  planApproval = 'auto',
  followUpTurns = [],
  model = null,
  effort = null,
  timeoutMs = 180000,
  maxAiCredits = null,
  keepMcps = [],
  dryRun = false,
}) {
  if (!['agy', 'copilot'].includes(host)) throw new Error(`Unsupported host "${host}"`);
  let sessionTmp = null;
  try {
    if (host === 'copilot') {
      sessionTmp = await mkdtemp(path.join(os.tmpdir(), 'copilot-session-'));
      const wantsGameDirector = agent === 'game-director' || /\/(?:game-director|gamestudio)\b/i.test(String(prompt ?? ''));
      const hasGameDirector = wantsGameDirector && await exists(path.join(repoRoot, 'plugins', 'game-director', 'plugin.json'));
      const configured = hasGameDirector
        ? await createConfiguredGameDirectorSession({
          project: sandboxDir,
          planApproval,
          autonomy,
          outputParent: sessionTmp,
        }, repoRoot)
        : await createConfiguredSession({
          project: sandboxDir,
          planApproval,
          autonomy,
          outputParent: sessionTmp,
        }, repoRoot);
      const usagePath = path.join(sessionTmp, 'usage.json');
      const copilotAgent = hasGameDirector ? 'game-director:game-director' : 'ziggy:ziggy';
      const disabledMcps = await discoverCopilotMcpServersToDisable(undefined, keepMcps);
      const buildCopilotArgs = (turnPrompt, turnUsagePath, resumeSessionId = null) => [
        '--no-auto-update',
        ...(resumeSessionId ? ['--resume', resumeSessionId] : ['--trust-folder']),
        '--plugin-dir', configured.pluginDirectory,
        ...(agent !== null ? ['--agent', copilotAgent] : []),
        '--output-format', 'json',
        '--usage-output-file', turnUsagePath,
        '--allow-all-tools',
        '--disable-builtin-mcps',
        ...disabledMcps.flatMap(name => ['--disable-mcp-server', name]),
        ...(autonomy === 'full' ? ['--no-ask-user'] : []),
        ...(model ? ['--model', model] : []),
        ...(effort ? ['--reasoning-effort', effort] : []),
        ...(maxAiCredits ? ['--max-ai-credits', String(maxAiCredits)] : []),
        '-p', turnPrompt,
      ];
      const args = buildCopilotArgs(prompt, usagePath, null);
      const spec = launchSpec(args);
      if (dryRun) {
        return {
          dryRun: true,
          host,
          command: spec.command,
          args: spec.args,
          sandboxDir,
          plugin: hasGameDirector ? 'game-director' : 'ziggy',
          pluginDirectory: configured.pluginDirectory,
          disabledMcps,
          usagePath,
          followUpCount: followUpTurns.length,
        };
      }
      const res = await spawnAsync(spec.command, spec.args, { cwd: sandboxDir, timeoutMs, options: spec.options });
      let usageJson = null;
      try { usageJson = JSON.parse(await readFile(usagePath, 'utf8')); } catch {}
      const trace = parseCopilotJsonl(res.stdout, res.stderr, usageJson);
      await enrichCopilotTraceFromSessionState(trace);
      if (res.timedOut) {
        trace.status = 'TIMEOUT';
        trace.error = trace.error ?? `Timed out after ${timeoutMs}ms`;
      }
      trace.turnResponses = [trace.response ?? ''];
      const turns = [{
        turn: 1,
        prompt,
        exitCode: res.exitCode,
        timedOut: res.timedOut,
        durationMs: res.durationMs,
        response: trace.response ?? '',
        commandsRun: [...trace.commandsRun],
        skillsLoaded: [...trace.skillsLoaded],
      }];
      let totalDurationMs = res.durationMs;
      let finalExitCode = res.exitCode;
      let anyTimedOut = res.timedOut;
      let combinedStderr = res.stderr;

      if (followUpTurns.length > 0 && trace.status === 'SUCCESS' && trace.conversationId) {
        for (let idx = 0; idx < followUpTurns.length; idx++) {
          const step = followUpTurns[idx];
          if (typeof step.beforeTurn === 'function') {
            await step.beforeTurn(sandboxDir, { trace, turns });
          }
          const turnUsagePath = path.join(sessionTmp, `usage-turn-${idx + 2}.json`);
          const nextSpec = launchSpec(buildCopilotArgs(step.prompt, turnUsagePath, trace.conversationId));
          const nextRes = await spawnAsync(nextSpec.command, nextSpec.args, { cwd: sandboxDir, timeoutMs, options: nextSpec.options });
          let nextUsageJson = null;
          try { nextUsageJson = JSON.parse(await readFile(turnUsagePath, 'utf8')); } catch {}
          const nextTrace = parseCopilotJsonl(nextRes.stdout, nextRes.stderr, nextUsageJson);
          if (nextRes.timedOut) {
            nextTrace.status = 'TIMEOUT';
            nextTrace.error = nextTrace.error ?? `Timed out after ${timeoutMs}ms`;
          }
          totalDurationMs += nextRes.durationMs;
          if (nextRes.exitCode !== 0) finalExitCode = nextRes.exitCode;
          if (nextRes.timedOut) anyTimedOut = true;
          if (nextRes.stderr) combinedStderr = [combinedStderr, nextRes.stderr].filter(Boolean).join('\n');
          turns.push({
            turn: idx + 2,
            prompt: step.prompt,
            exitCode: nextRes.exitCode,
            timedOut: nextRes.timedOut,
            durationMs: nextRes.durationMs,
            response: nextTrace.response ?? '',
            commandsRun: [...nextTrace.commandsRun],
            skillsLoaded: [...nextTrace.skillsLoaded],
          });
          mergeFollowUpTrace(trace, nextTrace);
          if (nextTrace.status !== 'SUCCESS') break;
        }
        // Re-enrich once from full session-state events.jsonl to capture final hooks/context across all turns
        await enrichCopilotTraceFromSessionState(trace);
      }

      return {
        host,
        command: spec.command,
        args: spec.args,
        exitCode: finalExitCode,
        timedOut: anyTimedOut,
        durationMs: totalDurationMs,
        stdout: trace.response || res.stdout,
        stderr: combinedStderr,
        rawStdout: res.stdout,
        turns,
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

export async function preflightCopilot({
  repoRoot,
  model = null,
  effort = null,
  timeoutMs = 45000,
} = {}) {
  const version = copilotVersion();
  if (!version) {
    return {
      host: 'copilot',
      version: null,
      infrastructureReady: false,
      quotaStatus: 'unavailable',
      checks: [{ name: 'binary', passed: false, detail: 'copilot CLI not found on PATH' }],
    };
  }

  const probeDir = await mkdtemp(path.join(os.tmpdir(), 'workspace-preflight-'));
  const checks = [{ name: 'binary', passed: true, detail: version }];
  let quotaStatus = 'unknown';
  let resolvedModel = null;
  let modelWarning = null;
  try {
    const targets = [
      {
        name: 'ziggy-plugin',
        agent: 'ziggy',
        expectedAgentId: 'ziggy:ziggy',
        minPluginSkills: 11,
        prompt: '/ziggy Reply with OK only. Do not use any tools.',
      },
    ];

    for (const target of targets) {
      const run = await runHostTrial({
        host: 'copilot',
        repoRoot,
        sandboxDir: probeDir,
        prompt: target.prompt,
        agent: target.agent,
        autonomy: 'full',
        model,
        effort,
        timeoutMs,
      });
      const t = run.trace ?? {};
      const pluginSkills = (t.registeredSkills ?? []).filter(s => s.source === 'plugin');
      const agentLoaded = (t.registeredAgents ?? []).some(a => a.id === target.expectedAgentId || a.name === target.expectedAgentId)
        || t.agent === target.expectedAgentId;
      const hookOk = (t.hooks ?? []).some(h => h.hookType === 'userPromptSubmitted' && h.success) && (t.hookErrors ?? []).length === 0;
      const toolTokens = t.contextSnapshot?.toolDefinitionsTokens ?? null;
      const mcpIsolated = toolTokens === null || toolTokens < 60000;
      const enabledMcpCount = (t.mcpServers ?? []).filter(s => s.status !== 'disabled').length;

      if (!resolvedModel && t.parentModel) resolvedModel = t.parentModel;
      if (!modelWarning && run.stderr && /Warning:.*model/i.test(run.stderr)) {
        modelWarning = run.stderr.trim();
      }
      if (t.status === 'SUCCESS') quotaStatus = 'ready';
      else if (t.errorCode === 'quota_exceeded' || /quota_exceeded|exceeded your monthly quota/i.test(t.error ?? '')) {
        if (quotaStatus !== 'ready') quotaStatus = 'quota_exceeded';
      } else if (t.status === 'ERROR' && quotaStatus === 'unknown') {
        quotaStatus = `error: ${t.error || 'unknown'}`;
      }

      checks.push({
        name: target.name,
        passed: agentLoaded && pluginSkills.length >= target.minPluginSkills && hookOk && mcpIsolated && enabledMcpCount === 0,
        agentLoaded,
        pluginSkillCount: pluginSkills.length,
        minPluginSkills: target.minPluginSkills,
        hookOk,
        hookErrors: t.hookErrors ?? [],
        toolDefinitionsTokens: toolTokens,
        enabledMcpCount,
        parentModel: t.parentModel ?? null,
        reasoningEffort: t.reasoningEffort ?? null,
        reasoningCaptured: (t.reasoning ?? []).length,
        traceStatus: t.status,
        errorCode: t.errorCode ?? null,
      });
    }
  } finally {
    await rm(probeDir, { recursive: true, force: true, maxRetries: 6, retryDelay: 250 }).catch(() => {});
  }

  const infrastructureReady = checks.every(c => c.passed);
  return {
    host: 'copilot',
    version,
    infrastructureReady,
    quotaStatus,
    resolvedModel,
    modelWarning,
    checks,
  };
}
