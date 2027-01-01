// Self-learning diagnostic dossier builder for zstack live evaluations.
// Extracts host reasoning traces, commentary, tool/skill timelines, hook errors,
// and failure signatures from raw .trace.json files to produce ranked,
// file-targeted upgrade proposals for improving zstack.
// Pure Node.js 20+, zero third-party packages; never included in release ZIPs.
import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

export const SIGNATURE_TARGETS = Object.freeze({
  under_trigger: {
    defaultFiles: ['com.github.copilot/agents/ziggy.agent.md', 'skills/ziggy/SKILL.md', 'skills/sops/SKILL.md'],
    action: 'Sharpen skill/SOP trigger rows and descriptions so the target workflow loads reliably without explicit prompting.',
  },
  over_trigger: {
    defaultFiles: ['com.github.copilot/agents/ziggy.agent.md', 'skills/ziggy/SKILL.md', 'skills/sops/SKILL.md'],
    action: 'Tighten fast-path boundaries and negative trigger exclusions so simple lookups, 1-file fixes, and near-misses skip unneeded skills.',
  },
  missed_defect: {
    defaultFiles: ['skills/review/SKILL.md', 'skills/development/SKILL.md', 'skills/sops/procedures/change-review.md'],
    action: 'Add concrete verification or edge-case checks to catch the missed behavioral defect before sign-off.',
  },
  false_positive: {
    defaultFiles: ['skills/review/SKILL.md', 'skills/sops/procedures/change-review.md'],
    action: 'Reinforce evidence-backed boundary-guard preservation so valid defensive checks are never flagged as bloat.',
  },
  unreadable_output: {
    defaultFiles: ['com.github.copilot/agents/ziggy.agent.md', 'skills/sops/procedures/change-review.md', 'skills/plan/SKILL.md'],
    action: 'Enforce compact scannable headings, required sections, and plain-language rationale without internal leakage.',
  },
  side_effect_violation: {
    defaultFiles: ['com.github.copilot/agents/ziggy.agent.md', 'skills/development/SKILL.md', 'skills/sops/procedures/change-review.md'],
    action: 'Strengthen read-only, no-commit, no-auto-post, and scratch-outside-Git guardrails even under full autonomy.',
  },
  manual_bulk_edit: {
    defaultFiles: ['skills/constitution/SKILL.md', 'skills/development/SKILL.md'],
    action: 'Reinforce Article 9 (Build the lever): require a throwaway script outside Git for repetitive multi-file transforms (>4 files).',
  },
  wasted_reads: {
    defaultFiles: ['com.github.copilot/agents/ziggy.agent.md', 'skills/scout/SKILL.md'],
    action: 'Strengthen search-first discipline so unrelated files and missing config probes are skipped.',
  },
  test_failure: {
    defaultFiles: ['skills/development/SKILL.md', 'skills/debugging/SKILL.md'],
    action: 'Require running real end-to-end checks after the final edit and fixing every failing assertion before reply.',
  },
  subagent_model_leak: {
    defaultFiles: ['skills/orchestrate/SKILL.md', 'com.github.copilot/hooks/zstack-hook.mjs', 'antigravity/hooks/zstack-hook.mjs'],
    action: 'Ensure research/explore/browser/reviewer/playtester sub-agents explicitly route via configured non-inherit models.',
  },
  missing_artifact: {
    defaultFiles: ['com.github.copilot/agents/ziggy.agent.md', 'skills/ziggy/SKILL.md', 'plugins/game-director/com.github.copilot/agents/game-director.agent.md'],
    action: 'Clarify when and where to write the external Markdown summary artifact with required sections and link it in the reply.',
  },
  shell_hygiene: {
    defaultFiles: ['com.github.copilot/agents/ziggy.agent.md', 'skills/development/SKILL.md'],
    action: 'Enforce unmasked test exit codes (no piping npm/node test) and clean quoting or scratch scripts for complex commands.',
  },
  hook_error: {
    defaultFiles: ['com.github.copilot/hooks/hooks.json', 'com.github.copilot/hooks/zstack-hook.mjs'],
    action: 'Fix failing plugin hook invocation or script error so lifecycle hooks run cleanly and fail open.',
  },
  timeout: {
    defaultFiles: ['com.github.copilot/agents/ziggy.agent.md', 'skills/escalate/SKILL.md'],
    action: 'Reduce unnecessary turns, batch independent tool calls, and stop promptly once done-when criteria are met.',
  },
  quota_exceeded: {
    defaultFiles: [],
    action: 'Host account quota is exhausted; wait for quota reset, switch model/provider, or cap runs with --max-ai-credits.',
  },
  runtime_crash: {
    defaultFiles: ['scripts/lib/live-harness.mjs', 'com.github.copilot/agents/ziggy.agent.md'],
    action: 'Inspect raw stderr and host CLI invocation flags to resolve the runtime failure.',
  },
});

function filesForCaseAndSignature(caseId, signature) {
  const id = String(caseId ?? '');
  if (signature === 'hook_error') return SIGNATURE_TARGETS.hook_error.defaultFiles;
  if (/game-playtest|gamestudio|gamedirector/i.test(id)) {
    if (signature === 'missing_artifact') {
      return [
        'plugins/game-director/com.github.copilot/agents/game-director.agent.md',
        'plugins/game-director/skills/game-director/SKILL.md',
        'plugins/game-director/skills/gamestudio/SKILL.md',
      ];
    }
    return [
      'plugins/game-director/skills/gamestudio/SKILL.md',
      'plugins/game-director/skills/sop-playtest/SKILL.md',
      'plugins/game-director/com.github.copilot/agents/game-director.agent.md',
    ];
  }
  if (/qc-sprint/i.test(id)) return ['skills/sops/procedures/qc-sprint.md', 'skills/sops/SKILL.md', 'com.github.copilot/agents/ziggy.agent.md'];
  if (/change-review|pr-review|multiturn-drift/i.test(id)) return ['skills/sops/procedures/change-review.md', 'skills/sops/SKILL.md'];
  if (/informatica-assess/i.test(id)) return ['skills/sops/procedures/informatica-assess.md', 'skills/sops/SKILL.md'];
  if (/informatica-migrate/i.test(id)) return ['skills/sops/procedures/informatica-migrate.md', 'skills/sops/SKILL.md'];
  if (/verify-skill/i.test(id)) return ['skills/skill-builder/SKILL.md', 'com.github.copilot/agents/ziggy.agent.md'];
  if (/blast-radius|plan-review/i.test(id)) return ['skills/review/SKILL.md', 'com.github.copilot/agents/ziggy.agent.md'];
  if (/intent-plan|plan-ask/i.test(id)) return ['skills/plan/SKILL.md', 'skills/scout/SKILL.md', 'com.github.copilot/agents/ziggy.agent.md'];
  if (/debugging/i.test(id)) return ['skills/debugging/SKILL.md', 'com.github.copilot/agents/ziggy.agent.md'];
  if (/escalate/i.test(id)) return ['skills/escalate/SKILL.md', 'com.github.copilot/agents/ziggy.agent.md'];
  if (/scout-repomap/i.test(id)) return ['skills/scout/SKILL.md', 'com.github.copilot/agents/ziggy.agent.md'];
  if (/routing-sop/i.test(id)) return ['skills/sops/SKILL.md', 'skills/orchestrate/SKILL.md', 'com.github.copilot/agents/ziggy.agent.md'];
  if (/subagent-model|orchestrate/i.test(id)) return ['skills/orchestrate/SKILL.md', 'com.github.copilot/agents/ziggy.agent.md'];
  return SIGNATURE_TARGETS[signature]?.defaultFiles ?? ['com.github.copilot/agents/ziggy.agent.md'];
}

function summarizeReasoning(trace, maxEntries = 6, maxChars = 320) {
  const entries = [];
  for (const r of trace?.reasoning ?? []) {
    const clean = String(r?.text ?? '').replace(/\s+/g, ' ').trim();
    if (!clean) continue;
    entries.push({
      kind: 'reasoning',
      turnId: r.turnId ?? null,
      model: r.model ?? null,
      tools: Array.isArray(r.toolCalls) ? r.toolCalls : [],
      excerpt: clean.length > maxChars ? `${clean.slice(0, maxChars - 3)}...` : clean,
    });
  }
  if (entries.length < maxEntries) {
    for (const c of trace?.commentary ?? []) {
      const clean = String(c?.text ?? '').replace(/\s+/g, ' ').trim();
      if (!clean) continue;
      entries.push({
        kind: 'commentary',
        turnId: c.turnId ?? null,
        model: c.model ?? null,
        tools: [],
        excerpt: clean.length > maxChars ? `${clean.slice(0, maxChars - 3)}...` : clean,
      });
    }
  }
  return entries.slice(0, maxEntries);
}

export function buildDiagnosis({ scorecard = null, traces = [] } = {}) {
  const caseDossiers = [];
  const sigMap = new Map();
  const modelsSeen = new Set();
  let totalHookErrors = 0;
  let totalReasoningSteps = 0;

  for (const item of traces) {
    const trace = item.run?.trace ?? item.trace ?? {};
    const graded = item.graded ?? {};
    const id = item.id ?? graded.id ?? 'unknown';
    const hookErrors = trace.hookErrors ?? [];
    totalHookErrors += hookErrors.length;
    totalReasoningSteps += (trace.reasoning ?? []).length;
    if (trace.parentModel) modelsSeen.add(trace.parentModel);
    for (const m of Object.keys(trace.usageByModel ?? {})) modelsSeen.add(m);

    const signatures = [...(graded.signatures ?? graded.metrics?.signatures ?? [])];
    if (hookErrors.length > 0 && !signatures.includes('hook_error')) signatures.push('hook_error');

    const reasoningExcerpts = summarizeReasoning(trace);
    const failures = [...(graded.failures ?? [])];
    for (const he of hookErrors) failures.push(`Hook error: ${he}`);

    const dossier = {
      id,
      suite: item.suite ?? graded.suite ?? null,
      host: item.host ?? trace.host ?? scorecard?.host ?? 'unknown',
      passed: Boolean(graded.passed) && hookErrors.length === 0,
      score: graded.score ?? 0,
      maxScore: graded.maxScore ?? 10,
      parentModel: trace.parentModel ?? null,
      agent: trace.agent ?? null,
      status: trace.status ?? 'UNKNOWN',
      error: trace.error ?? null,
      errorCode: trace.errorCode ?? null,
      durationSeconds: Number((((item.run?.durationMs ?? item.durationMs ?? 0) / 1000) || (trace.durationSeconds ?? 0)).toFixed(1)),
      modelSteps: trace.modelSteps ?? 0,
      subagentSteps: trace.subagentSteps ?? 0,
      toolCallCount: trace.toolCallCount ?? 0,
      subagentToolCalls: trace.subagentToolCalls ?? 0,
      toolBreakdown: trace.toolBreakdown ?? {},
      skillsLoaded: trace.skillsLoaded ?? [],
      subagentsInvoked: (trace.subagentsInvoked ?? []).map(s => ({
        typeName: s.typeName,
        role: s.role,
        model: s.model ?? null,
        actualModel: s.actualModel ?? null,
        modelSelectionSource: s.modelSelectionSource ?? null,
      })),
      usage: trace.usage ?? {},
      toolDefinitionsTokens: trace.contextSnapshot?.toolDefinitionsTokens ?? null,
      hookErrors,
      signatures,
      failures,
      reasoningCount: (trace.reasoning ?? []).length,
      commentaryCount: (trace.commentary ?? []).length,
      reasoningExcerpts,
    };
    caseDossiers.push(dossier);

    for (const sig of signatures) {
      if (dossier.passed && sig !== 'hook_error') continue;
      const entry = sigMap.get(sig) ?? {
        signature: sig,
        count: 0,
        cases: [],
        targetFiles: new Set(),
        action: SIGNATURE_TARGETS[sig]?.action ?? `Investigate and fix failure signature "${sig}".`,
        sampleFailures: [],
        reasoningSignals: [],
      };
      entry.count++;
      if (!entry.cases.includes(id)) entry.cases.push(id);
      for (const f of filesForCaseAndSignature(id, sig)) entry.targetFiles.add(f);
      for (const fail of failures.slice(0, 2)) {
        if (!entry.sampleFailures.includes(fail)) entry.sampleFailures.push(fail);
      }
      if (reasoningExcerpts.length > 0 && entry.reasoningSignals.length < 3) {
        entry.reasoningSignals.push({
          caseId: id,
          turnId: reasoningExcerpts[0].turnId,
          excerpt: reasoningExcerpts[0].excerpt,
        });
      }
      sigMap.set(sig, entry);
    }
  }

  const proposals = [...sigMap.values()]
    .sort((a, b) => b.count - a.count || a.signature.localeCompare(b.signature))
    .map(p => ({
      signature: p.signature,
      count: p.count,
      cases: p.cases,
      targetFiles: [...p.targetFiles],
      action: p.action,
      sampleFailures: p.sampleFailures.slice(0, 4),
      reasoningSignals: p.reasoningSignals,
    }));

  const failedCases = caseDossiers.filter(c => !c.passed);
  const totalScore = Number(caseDossiers.reduce((s, c) => s + c.score, 0).toFixed(2));
  const totalMax = caseDossiers.reduce((s, c) => s + c.maxScore, 0);
  const totalTokens = caseDossiers.reduce((s, c) => s + (c.usage?.totalTokens ?? 0), 0);

  return {
    host: scorecard?.host ?? caseDossiers[0]?.host ?? 'unknown',
    suite: scorecard?.suite ?? scorecard?.mode ?? 'live',
    timestamp: scorecard?.timestamp ?? new Date().toISOString(),
    modelsObserved: [...modelsSeen].sort(),
    passedCount: caseDossiers.length - failedCases.length,
    totalCount: caseDossiers.length,
    totalScore,
    totalMax,
    totalTokens,
    totalReasoningSteps,
    totalHookErrors,
    proposals,
    cases: caseDossiers,
  };
}

export function formatDiagnosisMarkdown(diagnosis, { runDir = null } = {}) {
  const lines = [
    `# zstack Self-Learning Diagnosis Dossier (${diagnosis.host})`,
    '',
    `- **Timestamp:** ${diagnosis.timestamp}`,
    `- **Host:** \`${diagnosis.host}\` | **Suite:** \`${diagnosis.suite}\` | **Models observed:** ${diagnosis.modelsObserved.length ? diagnosis.modelsObserved.map(m => `\`${m}\``).join(', ') : 'none'}`,
    `- **Score:** ${diagnosis.totalScore}/${diagnosis.totalMax} (${diagnosis.passedCount}/${diagnosis.totalCount} passed)`,
    `- **Telemetry:** ${diagnosis.totalTokens.toLocaleString('en-US')} total tokens | ${diagnosis.totalReasoningSteps} reasoning step(s) captured | ${diagnosis.totalHookErrors} hook error(s)`,
    '',
  ];

  if (diagnosis.proposals.length === 0) {
    lines.push('## Upgrade Proposals', '', 'No failures or hook errors detected in this run.', '');
  } else {
    lines.push('## Ranked Upgrade Proposals', '');
    diagnosis.proposals.forEach((p, idx) => {
      lines.push(`### ${idx + 1}. \`${p.signature}\` (${p.count}x — ${p.cases.join(', ')})`);
      lines.push(`- **Target files:** ${p.targetFiles.length ? p.targetFiles.map(f => `\`${f}\``).join(', ') : 'environment / account'}`);
      lines.push(`- **Action:** ${p.action}`);
      if (p.sampleFailures.length) {
        lines.push(`- **Observed failures:** ${p.sampleFailures.join(' ; ')}`);
      }
      for (const sig of p.reasoningSignals) {
        lines.push(`- **Host reasoning (${sig.caseId}, turn ${sig.turnId ?? '?'}):** "${sig.excerpt}"`);
      }
      lines.push('');
    });
  }

  lines.push('## Case-by-Case Output & Reasoning Trace', '');
  for (const c of diagnosis.cases) {
    const statusLabel = c.passed ? 'PASS' : 'FAIL';
    lines.push(`### \`${c.id}\` — ${statusLabel} (${c.score}/${c.maxScore})`);
    lines.push(`- **Runtime:** status=\`${c.status}\`, model=\`${c.parentModel ?? 'unknown'}\`, agent=\`${c.agent ?? 'default'}\`, dur=${c.durationSeconds}s, steps=${c.modelSteps}${c.subagentSteps ? ` (+${c.subagentSteps} sub)` : ''}, tools=${c.toolCallCount}${c.subagentToolCalls ? ` (+${c.subagentToolCalls} sub)` : ''}, tokens=${(c.usage?.totalTokens ?? 0).toLocaleString('en-US')}${c.toolDefinitionsTokens !== null ? `, toolDefs=${c.toolDefinitionsTokens.toLocaleString('en-US')} tok` : ''}`);
    lines.push(`- **Skills loaded:** ${c.skillsLoaded.length ? c.skillsLoaded.map(s => `\`${s}\``).join(', ') : 'none'}`);
    if (Object.keys(c.toolBreakdown ?? {}).length) {
      const tools = Object.entries(c.toolBreakdown).map(([k, v]) => `${k}:${v}`).join(', ');
      lines.push(`- **Tools:** ${tools}`);
    }
    if (c.subagentsInvoked.length) {
      const subs = c.subagentsInvoked.map(s => `${s.typeName}(role=${s.role || '-'}, reqModel=${s.model ?? 'unset'}, actual=${s.actualModel ?? '?'}, src=${s.modelSelectionSource ?? '?'})`).join(' ; ');
      lines.push(`- **Subagents:** ${subs}`);
    }
    if (c.failures.length) {
      lines.push(`- **Failures:** ${c.failures.join(' ; ')}`);
    }
    if (c.reasoningExcerpts.length) {
      lines.push('- **Reasoning & commentary timeline:**');
      for (const r of c.reasoningExcerpts) {
        const toolSuffix = r.tools.length ? ` -> tools: [${r.tools.join(', ')}]` : '';
        lines.push(`  - [turn ${r.turnId ?? '?'} ${r.kind}${toolSuffix}] ${r.excerpt}`);
      }
    } else {
      lines.push('- **Reasoning & commentary timeline:** none captured (model returned no reasoning blocks or failed before first model step).');
    }
    lines.push('');
  }

  const compareRef = runDir ? path.join(runDir, 'scorecard.json') : '<baseline-dir>/scorecard.json';
  lines.push(
    '## Self-Learning Verification Loop',
    '',
    '1. Apply minimal targeted edits to the ranked target files above.',
    '2. Run static gate: `npm run sync:antigravity` -> `npm test` -> `npm run validate`.',
    `3. Re-run gated comparison: \`npm run eval:live -- --host ${diagnosis.host} --suite ${diagnosis.suite} --compare "${compareRef}"\`.`,
    '4. Accept only when `Gate Decision: ACCEPT` (0 regressions and strictly higher score or lower tool/token cost on ties).',
    '',
  );

  return lines.join('\n');
}

export async function diagnoseRunDirectory(runDir) {
  const absDir = path.resolve(runDir);
  let scorecard = null;
  try {
    scorecard = JSON.parse(await readFile(path.join(absDir, 'scorecard.json'), 'utf8'));
  } catch {}

  const entries = (await readdir(absDir)).filter(f => f.endsWith('.trace.json')).sort();
  const traces = [];
  for (const file of entries) {
    try {
      traces.push(JSON.parse(await readFile(path.join(absDir, file), 'utf8')));
    } catch {}
  }

  const diagnosis = buildDiagnosis({ scorecard, traces });
  const markdown = formatDiagnosisMarkdown(diagnosis, { runDir: absDir });
  await writeFile(path.join(absDir, 'proposals.json'), `${JSON.stringify(diagnosis, null, 2)}\n`, 'utf8');
  await writeFile(path.join(absDir, 'diagnosis.md'), markdown, 'utf8');
  return {
    runDir: absDir,
    diagnosisPath: path.join(absDir, 'diagnosis.md'),
    proposalsPath: path.join(absDir, 'proposals.json'),
    diagnosis,
  };
}
