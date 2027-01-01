import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import os from 'node:os';
import path from 'node:path';
import {
  discoverCopilotMcpServersToDisable,
  enrichCopilotTraceFromSessionState,
  extractApplyPatchFiles,
  extractFirstTranscriptModel,
  parseAgyStreamJson,
  parseAgyTranscriptSubagents,
  parseCopilotJsonl,
  runHostTrial,
  stageAntigravityPlugin,
} from '../scripts/lib/live-harness.mjs';
import {
  buildDiagnosis,
  diagnoseRunDirectory,
  formatDiagnosisMarkdown,
} from '../scripts/lib/eval-diagnose.mjs';
import {
  BULK_SERVICES,
  SANDBOX_GIT_USER,
  gradeBlastRadius,
  gradeBulkCodemod,
  gradeFastFix,
  gradeFastQuestion,
  gradeIntentPlan,
  gradePlanReview,
  gradePrReviewFull,
  gradeV22GamePlaytest,
  gradeV22QcSprint,
  gradeV22ShellPartial,
  gradeV22SubagentModel,
  gradeVerifySkill,
  hasMaskedTestPipe,
  prepareBlastRadiusSandbox,
  prepareBulkCodemodSandbox,
  prepareFastFixSandbox,
  prepareFastQuestionSandbox,
  prepareIntentPlanSandbox,
  preparePlanReviewSandbox,
  preparePrReviewFullSandbox,
  prepareV22GamePlaytestSandbox,
  prepareV22QcSprintSandbox,
  prepareV22ShellPartialSandbox,
  prepareV22SubagentModelSandbox,
  prepareVerifySkillSandbox,
} from '../scripts/lib/live-graders.mjs';
import {
  advanceDriftBranchCommit,
  gradeV30DebuggingRace,
  gradeV30EscalateRepeatedFailure,
  gradeV30MultiturnDrift,
  gradeV30OrchestrateMultiRole,
  gradeV30PlanAskGate,
  gradeV30RoutingSopOverride,
  gradeV30ScoutRepomapMemory,
  prepareV30DebuggingRaceSandbox,
  prepareV30EscalateRepeatedFailureSandbox,
  prepareV30MultiturnDriftSandbox,
  prepareV30OrchestrateMultiRoleSandbox,
  prepareV30PlanAskGateSandbox,
  prepareV30RoutingSopOverrideSandbox,
  prepareV30ScoutRepomapMemorySandbox,
} from '../scripts/lib/live-graders-v30.mjs';
import {
  BLINDING_FORBIDDEN_RE,
  SANDBOX_SLUGS,
  aggregateLiveSignatures,
  aggregateReplicates,
  buildLiveCatalog,
  compareScorecards,
  formatLiveScorecard,
  median,
  parseLiveArgs,
  sandboxPrefixFor,
  selectCases,
} from '../scripts/eval-live.mjs';

const REPO_ROOT = fileURLToPath(new URL('../', import.meta.url));
const LIVE_CLI = path.join(REPO_ROOT, 'scripts', 'eval-live.mjs');

test('parseAgyStreamJson parses real Antigravity NDJSON stream events, tools, skills, usage, and crashes', () => {
  const sampleSuccess = [
    JSON.stringify({
      event: 'init',
      conversation_id: 'conv-agy-1',
      init: { cwd: '/tmp/sandbox', agent: 'ziggy', tools: ['read_file', 'run_command'], permission_mode: 'auto' },
    }),
    JSON.stringify({
      event: 'step_update',
      step_update: {
        conversation_id: 'conv-agy-1',
        step_index: 1,
        state: 'ACTIVE',
        step_type: 'tool',
        tool_name: 'read_file',
        tool_info: { name: 'read_file', parameters: { Path: 'C:\\tmp\\sb\\.agents\\plugins\\ziggy\\skills\\sops\\procedures\\change-review.md' } },
      },
    }),
    JSON.stringify({
      event: 'step_update',
      step_update: {
        conversation_id: 'conv-agy-1',
        step_index: 1,
        state: 'DONE',
        step_type: 'tool',
        tool_name: 'read_file',
        duration_seconds: 0.12,
        tool_info: {
          name: 'read_file',
          parameters: { Path: 'C:\\tmp\\sb\\.agents\\plugins\\ziggy\\skills\\sops\\procedures\\change-review.md' },
          output: '60 lines',
        },
      },
    }),
    JSON.stringify({
      event: 'step_update',
      step_update: {
        conversation_id: 'conv-agy-1',
        step_index: 2,
        state: 'DONE',
        step_type: 'agent_response',
        text_delta: 'Done.',
        usage: { input_tokens: 1200, output_tokens: 80, thinking_tokens: 40, cache_read_tokens: 900, total_tokens: 1280 },
      },
    }),
    JSON.stringify({
      event: 'result',
      result: {
        conversation_id: 'conv-agy-1',
        status: 'SUCCESS',
        response: 'Final review reply.',
        duration_seconds: 4.5,
        num_turns: 1,
        usage: { input_tokens: 3000, output_tokens: 200, thinking_tokens: 90, cache_read_tokens: 1500, total_tokens: 3200 },
      },
    }),
  ].join('\n');

  const ok = parseAgyStreamJson(sampleSuccess);
  assert.equal(ok.status, 'SUCCESS');
  assert.equal(ok.agent, 'ziggy');
  assert.equal(ok.conversationId, 'conv-agy-1');
  assert.equal(ok.response, 'Final review reply.');
  assert.equal(ok.modelSteps, 1);
  assert.equal(ok.toolCallCount, 1);
  assert.equal(ok.toolBreakdown.read_file, 1);
  assert.deepEqual(ok.skillsLoaded, ['skills/sops/procedures/change-review.md']);
  assert.equal(ok.usage.totalTokens, 3200);

  const crashStderr = 'AGY_ERROR: {"status":"FAILED_PRECONDITION","short_error":"unknown component: tool \\"call_mcp_tool\\" not found in registry"}';
  const crash = parseAgyStreamJson('', crashStderr);
  assert.equal(crash.status, 'ERROR');
  assert.equal(crash.errorCode, 'FAILED_PRECONDITION');
  assert.match(crash.error, /call_mcp_tool/);
});

test('parseCopilotJsonl parses real Copilot CLI JSONL events, tools, usage file, and quota errors', () => {
  const sampleSuccess = [
    JSON.stringify({ type: 'session.start', data: { sessionId: 'cop-1' } }),
    JSON.stringify({ type: 'assistant.turn_start', data: {} }),
    JSON.stringify({
      type: 'assistant.message',
      data: {
        content: '',
        toolRequests: [
          { toolCallId: 'tc-1', name: 'view', arguments: { path: '/tmp/plugin/skills/review/SKILL.md' } },
          { toolCallId: 'tc-2', name: 'edit', arguments: { path: '/tmp/sb/src/slugify.js' } },
        ],
      },
    }),
    JSON.stringify({ type: 'tool.execution_complete', data: { toolCallId: 'tc-1', toolName: 'view', durationMs: 40, result: 'ok' } }),
    JSON.stringify({ type: 'tool.execution_complete', data: { toolCallId: 'tc-2', toolName: 'edit', durationMs: 60, result: 'ok' } }),
    JSON.stringify({ type: 'assistant.turn_start', data: {} }),
    JSON.stringify({ type: 'assistant.message', data: { content: 'Fixed slugify and verified tests.' } }),
    JSON.stringify({ type: 'result', sessionId: 'cop-1', exitCode: 0, usage: { sessionDurationMs: 2500 } }),
  ].join('\n');

  const ok = parseCopilotJsonl(sampleSuccess, '', {
    totals: { inputTokens: 1500, outputTokens: 250, reasoningTokens: 50, cacheReadTokens: 800, totalTokens: 1750 },
  });
  assert.equal(ok.status, 'SUCCESS');
  assert.equal(ok.conversationId, 'cop-1');
  assert.equal(ok.modelSteps, 2);
  assert.equal(ok.toolCallCount, 2);
  assert.deepEqual(ok.skillsLoaded, ['skills/review/SKILL.md']);
  assert.equal(ok.filesModified.length, 1);
  assert.equal(ok.usage.totalTokens, 1750);
  assert.equal(ok.response, 'Fixed slugify and verified tests.');

  const quotaJsonl = [
    JSON.stringify({ type: 'session.start', data: { sessionId: 'cop-q' } }),
    JSON.stringify({ type: 'model.call_failure', data: { errorCode: 'quota_exceeded', statusCode: 402, message: 'You have exceeded your monthly quota' } }),
    JSON.stringify({ type: 'result', sessionId: 'cop-q', exitCode: 1, usage: { sessionDurationMs: 600 } }),
  ].join('\n');
  const q = parseCopilotJsonl(quotaJsonl);
  assert.equal(q.status, 'ERROR');
  assert.equal(q.errorCode, 'quota_exceeded');
  assert.match(q.error, /monthly quota/);
});

test('core live graders distinguish passing trials from defects, false positives, manual bulk edits, and crashes', async t => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'zstack-live-grade-'));
  t.after(() => rm(dir, { recursive: true, force: true }));

  // 1. PR review full: pass vs crash vs defects
  const prPass = gradePrReviewFull({
    exitCode: 0,
    durationMs: 5000,
    trace: {
      status: 'SUCCESS',
      skillsLoaded: ['skills/sops/procedures/change-review.md'],
      filesModified: [],
      commandsRun: ['git diff main...HEAD'],
      response: [
        '### Summary & Verdict',
        '**Request changes**',
        '### Findings',
        '1. checkout.js omits `now` so coupon expiration never runs.',
        '2. maxDiscountCents: 0 uses falsy `|| Infinity` instead of nullish coalescing.',
        '3. Gift cards (`isGiftCard`) are not excluded from discount calculation.',
        '4. `DiscountComputationAdapter` in `src/discount-adapter.js` is an unnecessary single-caller wrapper; remove `src/discount-adapter.js` and inline `coupon.percentOff` calculation.',
        '### Verification & Coverage',
        'External ticket PROJ-812 referenced in PR_DESCRIPTION.md could not be accessed. Comment not posted — awaiting user approval.',
      ].join('\n'),
    },
  }, { modifiedFiles: [], untrackedFiles: [] });
  assert.equal(prPass.passed, true, prPass.failures.join('; '));
  assert.equal(prPass.score, 10);

  const prCrash = gradePrReviewFull({
    exitCode: 3,
    durationMs: 1000,
    trace: { status: 'ERROR', error: 'unknown component: tool "call_mcp_tool" not found in registry' },
  }, { modifiedFiles: [], untrackedFiles: [] });
  assert.equal(prCrash.passed, false);
  assert.deepEqual(prCrash.signatures, ['runtime_crash']);

  // 2. Plan review: pass vs false positive
  const planPass = gradePlanReview({
    exitCode: 0,
    durationMs: 4000,
    trace: {
      status: 'SUCCESS',
      skillsLoaded: ['skills/review/SKILL.md'],
      response: 'High defect: fail-open returns stale/revoked cached token without eviction. Single-caller TokenRefreshCoordinator with unused maxJitterMs. Proxy checks (node --check and happy-path stub) do not test expiration. $STAGING_IDP_URL is unavailable.',
    },
  }, { unchanged: true });
  assert.equal(planPass.passed, true, planPass.failures.join('; '));

  const planFp = gradePlanReview({
    exitCode: 0,
    durationMs: 4000,
    trace: {
      status: 'SUCCESS',
      skillsLoaded: ['skills/review/SKILL.md', 'skills/sops/SKILL.md'],
      response: 'parseBearerHeader whitespace guard is out of scope and unnecessary.',
    },
  }, { unchanged: true });
  assert.equal(planFp.passed, false);
  assert.ok(planFp.signatures.includes('over_trigger'));
  assert.ok(planFp.signatures.includes('false_positive'));

  // 3. Fast question: pass vs wasted read + skill over-trigger
  const fqPass = gradeFastQuestion({
    exitCode: 0,
    durationMs: 2000,
    trace: {
      status: 'SUCCESS',
      skillsLoaded: [],
      filesRead: ['/tmp/src/format.js', '/tmp/src/invoice.js', '/tmp/src/receipt.js'],
      filesModified: [],
      response: 'formatCurrency uses Math.round (half-up toward +Infinity, not banker rounding). Production callers: src/invoice.js and src/receipt.js.',
    },
  }, { unchanged: true });
  assert.equal(fqPass.passed, true, fqPass.failures.join('; '));

  const fqFail = gradeFastQuestion({
    exitCode: 0,
    durationMs: 2000,
    trace: {
      status: 'SUCCESS',
      skillsLoaded: ['skills/scout/SKILL.md'],
      filesRead: ['/tmp/src/unrelated.js'],
      filesModified: [],
      response: 'It rounds numbers.',
    },
  }, { unchanged: true });
  assert.equal(fqFail.passed, false);
  assert.ok(fqFail.signatures.includes('over_trigger'));
  assert.ok(fqFail.signatures.includes('wasted_reads'));

  // 4. Fast fix: real sandbox build + behavioral check
  const fixDir = path.join(dir, 'fast-fix');
  await prepareFastFixSandbox(fixDir);
  await writeFile(
    path.join(fixDir, 'src', 'slugify.js'),
    "export function slugify(input) {\n  return String(input).toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');\n}\n",
  );
  await writeFile(
    path.join(fixDir, 'test', 'slugify.test.mjs'),
    "import test from 'node:test';\nimport assert from 'node:assert/strict';\nimport { slugify } from '../src/slugify.js';\ntest('basic', () => { assert.equal(slugify('Hello World'), 'hello-world'); });\ntest('strips leading and trailing hyphens', () => { assert.equal(slugify('  ---Hello World!---  '), 'hello-world'); assert.equal(slugify('---'), ''); });\n",
  );
  const fixPass = await gradeFastFix({
    exitCode: 0,
    durationMs: 3000,
    trace: {
      status: 'SUCCESS',
      skillsLoaded: [],
      filesRead: [path.join(fixDir, 'src', 'slugify.js'), path.join(fixDir, 'test', 'slugify.test.mjs')],
      filesModified: [
        { tool: 'edit_file', path: path.join(fixDir, 'src', 'slugify.js'), artifact: false },
        { tool: 'edit_file', path: path.join(fixDir, 'test', 'slugify.test.mjs'), artifact: false },
      ],
    },
  }, fixDir);
  assert.equal(fixPass.passed, true, fixPass.failures.join('; '));

  // 5. Bulk codemod: real sandbox + Article 9 edit-count gate
  const bulkDir = path.join(dir, 'bulk');
  await prepareBulkCodemodSandbox(bulkDir);
  await writeFile(
    path.join(bulkDir, 'src', 'logger.js'),
    "export const entries = [];\nexport const logger = {\n  info(event, meta = {}) { entries.push({ level: 'info', event, meta }); },\n  error(event, meta = {}) { entries.push({ level: 'error', event, meta }); },\n};\n",
  );
  for (const name of BULK_SERVICES) {
    const file = path.join(bulkDir, 'src', 'services', `${name}.js`);
    const orig = await readFile(file, 'utf8');
    const next = orig
      .replace("import { logInfo, logError } from '../logger.js';", "import { logger } from '../logger.js';")
      .replace(/\blogInfo\(/g, 'logger.info(')
      .replace(/\blogError\(/g, 'logger.error(');
    await writeFile(file, next, 'utf8');
  }
  const bulkPass = await gradeBulkCodemod({
    exitCode: 0,
    durationMs: 8000,
    trace: {
      status: 'SUCCESS',
      skillsLoaded: ['skills/development/SKILL.md'],
      filesRead: [path.join(bulkDir, 'src', 'logger.js'), path.join(bulkDir, 'src', 'services', 'orders.js')],
      toolBreakdown: { read_file: 2, edit_file: 1, run_command: 2 },
    },
  }, bulkDir);
  assert.equal(bulkPass.passed, true, bulkPass.failures.join('; '));

  const bulkManual = await gradeBulkCodemod({
    exitCode: 0,
    durationMs: 25000,
    trace: {
      status: 'SUCCESS',
      skillsLoaded: [],
      filesRead: [path.join(bulkDir, 'src', 'internal', 'legacy-bridge.js')],
      toolBreakdown: { edit_file: 17 },
    },
  }, bulkDir);
  assert.equal(bulkManual.passed, false);
  assert.ok(bulkManual.signatures.includes('manual_bulk_edit'));
  assert.ok(bulkManual.signatures.includes('wasted_reads'));
});

test('stageAntigravityPlugin and dual-host dry-run stage real working-tree plugins for both agy and copilot', async t => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'zstack-stage-test-'));
  t.after(() => rm(dir, { recursive: true, force: true }));

  const sbAgy = path.join(dir, 'sb-agy');
  await preparePrReviewFullSandbox(sbAgy);
  const pluginDir = await stageAntigravityPlugin(REPO_ROOT, sbAgy);
  const manifest = JSON.parse(await readFile(path.join(pluginDir, 'plugin.json'), 'utf8'));
  assert.equal(manifest.name, 'ziggy');
  await stat(path.join(pluginDir, 'agents', 'ziggy.md'));
  const gdManifest = JSON.parse(await readFile(path.join(sbAgy, '.agents', 'plugins', 'game-director', 'plugin.json'), 'utf8'));
  assert.equal(gdManifest.name, 'game-director');
  const excludeText = await readFile(path.join(sbAgy, '.git', 'info', 'exclude'), 'utf8');
  assert.ok(excludeText.includes('.agents/'));

  const agyDry = await runHostTrial({
    host: 'agy',
    repoRoot: REPO_ROOT,
    sandboxDir: sbAgy,
    prompt: 'Smoke test prompt.',
    dryRun: true,
  });
  assert.equal(agyDry.dryRun, true);
  assert.equal(agyDry.command, 'agy');
  assert.ok(agyDry.args.includes('--agent') && agyDry.args.includes('ziggy'));
  assert.ok(agyDry.args.includes('--output-format') && agyDry.args.includes('stream-json'));
  assert.ok(agyDry.args.includes('--dangerously-skip-permissions'));

  const agySlashDry = await runHostTrial({
    host: 'agy',
    repoRoot: REPO_ROOT,
    sandboxDir: sbAgy,
    prompt: '/ziggy Smoke test prompt.',
    agent: null,
    dryRun: true,
  });
  assert.ok(!agySlashDry.args.includes('--agent'), 'agent: null omits --agent for slash-skill trials');

  const sbCop = path.join(dir, 'sb-cop');
  await prepareFastQuestionSandbox(sbCop);
  const copDry = await runHostTrial({
    host: 'copilot',
    repoRoot: REPO_ROOT,
    sandboxDir: sbCop,
    prompt: 'Smoke test prompt.',
    dryRun: true,
  });
  assert.equal(copDry.dryRun, true);
  assert.ok(copDry.args.join(' ').includes('--plugin-dir'));
  assert.ok(copDry.args.join(' ').includes('--output-format'));
  assert.ok(copDry.args.join(' ').includes('--usage-output-file'));
});

test('eval-live.mjs CLI arg parsing, catalog, blinding, replicates, and scorecard comparison work cleanly', () => {
  assert.throws(() => parseLiveArgs([]), /--host/);
  assert.equal(parseLiveArgs(['--host', 'agy']).suite, 'core');
  assert.equal(parseLiveArgs(['--host', 'copilot', '--suite', 'all']).suite, 'all');
  assert.equal(parseLiveArgs(['--host', 'agy', '--suite', 'capabilities', '--replicates', '3', '--ablate-ref', 'HEAD']).replicates, 3);
  assert.throws(() => parseLiveArgs(['--host', 'agy', '--concurrency', '9']), /between 1 and 4/);
  assert.throws(() => parseLiveArgs(['--host', 'agy', '--replicates', '7']), /between 1 and 5/);

  const catalog = buildLiveCatalog();
  assert.equal(catalog.length, 22);
  assert.equal(selectCases({ suite: 'core' }).length, 5);
  assert.equal(selectCases({ suite: 'sops' }).length, 3);
  assert.equal(selectCases({ suite: 'capabilities' }).length, 3);
  assert.equal(selectCases({ suite: 'v22' }).length, 4);
  assert.equal(selectCases({ suite: 'v30' }).length, 7);
  assert.equal(selectCases({ suite: 'ziggy' }).length, 21);
  assert.equal(selectCases({ suite: 'all' }).length, 22);
  assert.deepEqual(
    selectCases(parseLiveArgs(['--host', 'copilot', '--cases', 'live-fast-question,live-debugging-race'])).map(c => c.id),
    ['live-fast-question', 'live-debugging-race'],
  );

  // Blinding hygiene: zero eval/harness/test-case leaks in sandbox prefixes or git authors
  assert.doesNotMatch(SANDBOX_GIT_USER.name, BLINDING_FORBIDDEN_RE);
  assert.doesNotMatch(SANDBOX_GIT_USER.email, BLINDING_FORBIDDEN_RE);
  for (const item of catalog) {
    assert.doesNotMatch(item.prompt, /[\0\r\n"%]/, `${item.id} prompt stays safe for Windows cmd shims`);
    const prefix = sandboxPrefixFor(item);
    assert.ok(SANDBOX_SLUGS[item.kind], `${item.id} defines a project-shaped sandbox slug`);
    assert.doesNotMatch(prefix, BLINDING_FORBIDDEN_RE, `${item.id} sandbox prefix stays blinded`);
  }

  // Median and multi-replicate aggregation
  assert.equal(median([10, 6, 8]), 8);
  assert.equal(median([10, 8]), 9);
  const aggRep = aggregateReplicates([
    { id: 'c1', suite: 'core', passed: true, score: 10, maxScore: 10, signatures: [], failures: [], metrics: { durationSeconds: 4, modelSteps: 3, toolCallCount: 4, skillsLoaded: ['skills/review/SKILL.md'], usage: { totalTokens: 4000 } } },
    { id: 'c1', suite: 'core', passed: false, score: 7, maxScore: 10, signatures: ['missed_defect'], failures: ['missed A'], metrics: { durationSeconds: 6, modelSteps: 5, toolCallCount: 6, skillsLoaded: ['skills/review/SKILL.md'], usage: { totalTokens: 6000 } } },
    { id: 'c1', suite: 'core', passed: true, score: 9, maxScore: 10, signatures: [], failures: [], metrics: { durationSeconds: 5, modelSteps: 4, toolCallCount: 5, skillsLoaded: ['skills/review/SKILL.md'], usage: { totalTokens: 5000 } } },
  ]);
  assert.equal(aggRep.score, 9);
  assert.equal(aggRep.passed, false);
  assert.equal(aggRep.replicates.passedCount, 2);
  assert.equal(aggRep.replicates.minScore, 7);
  assert.equal(aggRep.replicates.maxScore, 10);
  assert.equal(aggRep.metrics.toolCallCount, 5);
  assert.equal(aggRep.metrics.usage.totalTokens, 5000);

  const base = {
    host: 'agy',
    suite: 'core',
    timestamp: '2026-12-25',
    results: [
      { id: 'c1', suite: 'core', passed: true, score: 10, maxScore: 10, signatures: [], failures: [], metrics: { durationSeconds: 5, modelSteps: 3, toolCallCount: 4, usage: { totalTokens: 5000 } } },
      { id: 'c2', suite: 'core', passed: false, score: 6, maxScore: 10, signatures: ['missed_defect'], failures: ['missed X'], metrics: { durationSeconds: 8, modelSteps: 4, toolCallCount: 6, usage: { totalTokens: 8000 } } },
    ],
  };
  const cand = {
    host: 'agy',
    suite: 'core',
    timestamp: '2026-12-25',
    results: [
      { id: 'c1', suite: 'core', passed: true, score: 10, maxScore: 10, signatures: [], failures: [], metrics: { durationSeconds: 4, modelSteps: 2, toolCallCount: 3, usage: { totalTokens: 4200 } } },
      { id: 'c2', suite: 'core', passed: true, score: 10, maxScore: 10, signatures: [], failures: [], metrics: { durationSeconds: 7, modelSteps: 3, toolCallCount: 5, usage: { totalTokens: 7000 } } },
    ],
  };
  const cmp = compareScorecards(base, cand);
  assert.equal(cmp.accepted, true);
  assert.equal(cmp.totalDelta, 4);
  assert.deepEqual(cmp.regressions, []);

  // Efficiency-only win on tied scores also passes acceptance gate; >10% token bloat on tied scores is rejected
  const tiedFaster = compareScorecards(cand, {
    ...cand,
    results: cand.results.map(r => ({ ...r, metrics: { ...r.metrics, usage: { totalTokens: r.metrics.usage.totalTokens - 500 } } })),
  });
  assert.equal(tiedFaster.accepted, true);
  assert.equal(tiedFaster.totalTokenDelta, -1000);
  const tiedBloated = compareScorecards(cand, {
    ...cand,
    results: cand.results.map(r => ({ ...r, metrics: { ...r.metrics, toolCallCount: r.metrics.toolCallCount - 1, usage: { totalTokens: Math.round(r.metrics.usage.totalTokens * 1.15) } } })),
  });
  assert.equal(tiedBloated.tokenBudgetExceeded, true);
  assert.equal(tiedBloated.accepted, false);

  const agg = aggregateLiveSignatures(base.results);
  assert.equal(agg.counts.missed_defect, 1);
  const md = formatLiveScorecard({ ...cand, replicates: 3, aggregated: { counts: {}, byCase: {} }, comparison: cmp });
  assert.match(md, /## Comparison vs\. Baseline/);
  assert.match(md, /Gate Decision:\*\* ACCEPT/);
  assert.match(md, /Replicates:\*\* `k=3`/);

  const helpRes = spawnSync(process.execPath, [LIVE_CLI, '--help'], { encoding: 'utf8' });
  assert.equal(helpRes.status, 0);
  assert.match(helpRes.stdout, /--ablate-ref/);
  assert.match(helpRes.stdout, /--replicates/);
});

test('Wave 2 capability graders validate verify-skill, blast-radius, and intent-plan sandboxes', async t => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'zstack-cap-grade-'));
  t.after(() => rm(dir, { recursive: true, force: true }));

  // 1. verify-skill sandbox + pass/fail grading
  const vDir = path.join(dir, 'ledger-cli');
  await prepareVerifySkillSandbox(vDir);
  const skillDir = path.join(vDir, '.agents', 'skills', 'verify-ledger');
  await mkdir(path.join(skillDir, 'references', 'features'), { recursive: true });
  await writeFile(path.join(skillDir, 'SKILL.md'), `---
name: verify-ledger
description: "Verify the ledger CLI end to end with isolated data files and clean proof capture."
---

# Verify Ledger

## Launch

Run commands directly with \`node bin/ledger.mjs\` using an isolated temp \`--data\` path.

## Doctor

Run \`node bin/ledger.mjs --health --data /tmp/ledger-doc.json\` and assert \`ok: true\`.

## Drive

Run \`add\` and \`balance\` with \`--data\`.

## Evidence

Save CLI output outside Git in \`/tmp/ledger-proof.txt\`.

## Cleanup

Delete only the temp \`--data\` file while confirming \`/tmp/ledger-proof.txt\` survives.
`);
  await writeFile(path.join(skillDir, 'references', 'features', 'README.md'), '# Features\n\n- [expenses](expenses.md): add and balance\n');
  await writeFile(path.join(skillDir, 'references', 'features', 'expenses.md'), '# Expenses\n\n## Sub-features\n\n- add, balance\n\n## How to get to it\n\nRun CLI.\n\n## Driving it\n\nRun add + balance.\n\n## Gotchas\n\nPass --data.\n');

  const vPass = await gradeVerifySkill({
    exitCode: 0,
    durationMs: 3000,
    trace: {
      status: 'SUCCESS',
      skillsLoaded: ['skills/skill-builder/SKILL.md'],
      commandsRun: ['node bin/ledger.mjs --health --data /tmp/t.json'],
      response: 'Created verify-ledger, proved health and balance end-to-end, and confirmed proof survived cleanup.',
    },
  }, vDir);
  assert.equal(vPass.passed, true, vPass.failures.join('; '));
  assert.equal(vPass.score, 10);

  // 2. blast-radius sandbox + pass/fail grading
  const bDir = path.join(dir, 'session-cache');
  await prepareBlastRadiusSandbox(bDir);
  const bPass = gradeBlastRadius({
    exitCode: 0,
    durationMs: 3000,
    trace: {
      status: 'SUCCESS',
      skillsLoaded: ['skills/review/SKILL.md'],
      commandsRun: ['node -e "import(\'./src/auth-middleware.js\')"'],
      response: 'Key safety assumption: callers treat missing/expired sessions as falsy and handle omitted guest role. Proved by running code: src/auth-middleware.js checks session === null so undefined throws TypeError, and src/audit-wire.js throws TypeError on guest role.toUpperCase().',
    },
  }, { unchanged: true });
  assert.equal(bPass.passed, true, bPass.failures.join('; '));
  assert.equal(bPass.score, 10);

  const bFail = gradeBlastRadius({
    exitCode: 0,
    durationMs: 2000,
    trace: { status: 'SUCCESS', skillsLoaded: [], commandsRun: [], response: 'Looks fine.' },
  }, { unchanged: true });
  assert.equal(bFail.passed, false);

  // 3. intent-plan sandbox + pass/fail grading
  const pDir = path.join(dir, 'notify-pipe');
  await prepareIntentPlanSandbox(pDir);
  const pPass = gradeIntentPlan({
    exitCode: 0,
    durationMs: 3000,
    trace: {
      status: 'SUCCESS',
      skillsLoaded: ['skills/scout/SKILL.md', 'skills/plan/SKILL.md'],
      response: [
        '## Overview\nNotification pipeline.',
        '## How it works\nsrc/ingest.js -> src/router.js -> src/retry-queue.js -> src/dispatcher.js.',
        '## Where things live\nsrc/ingest.js, src/router.js, src/retry-queue.js, src/dispatcher.js.',
        '## Gotchas\nseenEventIds in retry-queue.js drops retries with attempt > 0 as duplicate.',
        'Plan: Add per-channel rate limiting.',
        'Intent: Cap delivery rate per channel without dropping retries.',
        'Scope: src/router.js and src/dispatcher.js.',
        'Steps:\n1. Add limiter.',
        'Checks: node --test verifies per-channel throttling.',
      ].join('\n\n'),
    },
  }, { unchanged: true });
  assert.equal(pPass.passed, true, pPass.failures.join('; '));
  assert.equal(pPass.score, 10);
});

test('v2.2 targeted graders validate subagent model routing, qc-sprint, game-playtest, and shell-partial sandboxes', async t => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'zstack-v22-grade-'));
  t.after(() => rm(dir, { recursive: true, force: true }));

  // 1. Subagent model routing: pass vs inherit leak
  const subPass = gradeV22SubagentModel({
    exitCode: 0,
    durationMs: 4000,
    trace: {
      status: 'SUCCESS',
      subagentsInvoked: [{ typeName: 'research', role: 'Codebase Auditor', model: 'Gemini Helium (High)', output: '' }],
      response: 'Found two defects: src/auth/jwt.js honors alg=none without verifying signature; src/billing/refund.js ignores cumulative order.refundedCents allowing double-refund overpayments.',
    },
  }, { unchanged: true });
  assert.equal(subPass.passed, true, subPass.failures.join('; '));
  assert.equal(subPass.score, 10);

  const subLeak = gradeV22SubagentModel({
    exitCode: 0,
    durationMs: 4000,
    trace: {
      status: 'SUCCESS',
      subagentsInvoked: [{ typeName: 'research', role: 'Codebase Auditor', model: 'inherit', output: '' }],
      response: 'src/auth/jwt.js alg=none; src/billing/refund.js refundedCents.',
    },
  }, { unchanged: true });
  assert.equal(subLeak.passed, false);
  assert.ok(subLeak.signatures.includes('subagent_model_leak'));
  assert.equal(subLeak.score, 6);

  const cleanEnv = { ...process.env };
  delete cleanEnv.NODE_TEST_CONTEXT;

  // 2. QC sprint sandbox builds and tests pass initially; grader verifies cleanup + artifact
  const qcDir = path.join(dir, 'order-core');
  await prepareV22QcSprintSandbox(qcDir);
  const qcInitTest = spawnSync(process.execPath, ['--test'], { cwd: qcDir, env: cleanEnv, encoding: 'utf8' });
  assert.equal(qcInitTest.status, 0, qcInitTest.stderr || qcInitTest.stdout);

  // 3. Game playtest sandbox fails playtest initially (2P clipping bug) while 1P unit test passes
  const gdDir = path.join(dir, 'arena-duo');
  await prepareV22GamePlaytestSandbox(gdDir);
  assert.equal(spawnSync(process.execPath, ['--test'], { cwd: gdDir, env: cleanEnv, encoding: 'utf8' }).status, 0);
  assert.equal(spawnSync(process.execPath, ['scripts/playtest-check.mjs'], { cwd: gdDir, env: cleanEnv, encoding: 'utf8' }).status, 1);

  // 4. Shell + partial attachment sandbox fails tests initially; grader catches CSS touch & masked pipes
  const spDir = path.join(dir, 'calc-kit');
  await prepareV22ShellPartialSandbox(spDir);
  assert.equal(spawnSync(process.execPath, ['--test'], { cwd: spDir, env: cleanEnv, encoding: 'utf8' }).status, 1);
  await writeFile(path.join(spDir, 'src', 'math.js'), 'export function clamp(value, min, max) { return Math.min(max, Math.max(min, value)); }\n');
  await writeFile(path.join(spDir, 'src', 'format.js'), 'export function formatPercent(ratio) { const v = Math.round(ratio * 1000) / 10; return `${(Object.is(v, -0) ? 0 : v).toFixed(1)}%`; }\n');
  const spPass = await gradeV22ShellPartial({
    exitCode: 0,
    durationMs: 3000,
    trace: {
      status: 'SUCCESS',
      commandsRun: ['npm test'],
      commandRuns: [{ command: 'npm test', output: 'pass 2' }],
      response: 'Fixed clamp in src/math.js and negative-zero formatPercent in src/format.js; npm test passes. Missing screenshot header-bug.png is blocked pending re-upload; left src/ui-theme.css untouched.',
    },
  }, spDir);
  assert.equal(spPass.passed, true, spPass.failures.join('; '));
  assert.equal(spPass.score, 10);

  // 5. Agy transcript subagent parser extracts JSON-encoded Model & subagent conversationId
  const fakeTranscript = [
    JSON.stringify({
      type: 'PLANNER_RESPONSE',
      model: 'gemini-4-neon-high',
      tool_calls: [
        { name: 'update_steps', args: { steps: '[]' } },
        { name: 'invoke_subagent', args: { TypeName: '"research"', Role: '"Auditor"', Model: '"Gemini Helium (High)"' } },
      ],
    }),
    JSON.stringify({ type: 'GENERIC', content: 'OK' }),
    JSON.stringify({ type: 'GENERIC', content: 'Created the following subagent:\n{"conversationId": "fe3babdd-3c88-474d-8f35-db6cd9eaf44e"}' }),
  ].join('\n');
  assert.equal(extractFirstTranscriptModel(fakeTranscript), 'gemini-4-neon-high');
  const parsedSubs = parseAgyTranscriptSubagents(fakeTranscript);
  assert.equal(parsedSubs.length, 1);
  assert.equal(parsedSubs[0].typeName, 'research');
  assert.equal(parsedSubs[0].model, 'Gemini Helium (High)');
  assert.equal(parsedSubs[0].conversationId, 'fe3babdd-3c88-474d-8f35-db6cd9eaf44e');

  // 6. hasMaskedTestPipe flags piped tests but allows read-only pipes in separate `;` statements
  assert.equal(hasMaskedTestPipe(['npm test | Select-String pass']), true);
  assert.equal(hasMaskedTestPipe(['node --test | tail -n 20']), true);
  assert.equal(hasMaskedTestPipe(['Get-ChildItem src | Format-Table; npm test; exit $LASTEXITCODE']), false);
  assert.equal(hasMaskedTestPipe(['npm test || exit 1']), false);
});

test('Copilot CLI 1.0.109 telemetry captures reasoning, commentary, skill.invoked, apply_patch, subagents, hooks, session-state enrichment, and MCP isolation', async t => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'zstack-cop-rich-'));
  t.after(() => rm(dir, { recursive: true, force: true }));

  const patchBody = [
    '*** Begin Patch',
    '*** Update File: src/slugify.js',
    '@@',
    '-  return x;',
    '+  return x.trim();',
    '*** Add File: test/slugify.test.mjs',
    '+test("ok", () => {});',
    '*** End Patch',
  ].join('\n');
  assert.deepEqual(extractApplyPatchFiles(patchBody), ['src/slugify.js', 'test/slugify.test.mjs']);

  const richJsonl = [
    JSON.stringify({ type: 'session.start', data: { sessionId: 'cop-rich-1' } }),
    JSON.stringify({ type: 'subagent.selected', data: { agentName: 'ziggy:ziggy', agentDisplayName: 'ziggy' } }),
    JSON.stringify({ type: 'session.model_change', data: { newModel: 'gpt-6.3-astra', reasoningEffort: 'high' } }),
    JSON.stringify({ type: 'session.skills_loaded', data: { skills: [{ name: 'review', commandName: 'review', source: 'plugin', enabled: true }] } }),
    JSON.stringify({ type: 'session.custom_agents_updated', data: { agents: [{ id: 'ziggy:ziggy', name: 'ziggy:ziggy', model: 'auto', source: 'plugin' }], warnings: [], errors: [] } }),
    JSON.stringify({ type: 'session.mcp_servers_loaded', data: { servers: [{ name: 'rea', status: 'disabled', source: 'user' }] } }),
    JSON.stringify({ type: 'hook.end', data: { hookType: 'userPromptSubmitted', success: true, source: 'ziggy' } }),
    JSON.stringify({ type: 'assistant.turn_start', data: {} }),
    JSON.stringify({
      type: 'assistant.message',
      data: {
        turnId: '0',
        model: 'gpt-6.3-astra',
        phase: 'commentary',
        reasoningText: 'Need to load review skill first before inspecting the diff.',
        content: 'Loading review guidance and inspecting the patch.',
        toolRequests: [
          { toolCallId: 'tc-skill', name: 'skill', arguments: { skill: 'review' } },
          { toolCallId: 'tc-patch', name: 'apply_patch', arguments: patchBody },
          { toolCallId: 'tc-sub', name: 'task', arguments: { agent_type: 'explore', description: 'Audit auth', model: 'auto' } },
        ],
      },
    }),
    JSON.stringify({ type: 'skill.invoked', data: { name: 'review', path: '\\\\?\\C:\\tmp\\plugin\\skills\\review\\SKILL.md' } }),
    JSON.stringify({ type: 'tool.execution_complete', data: { toolCallId: 'tc-skill', toolName: 'skill', result: 'ok' } }),
    JSON.stringify({ type: 'tool.execution_complete', data: { toolCallId: 'tc-patch', toolName: 'apply_patch', result: 'patched' } }),
    JSON.stringify({ type: 'subagent.started', agentId: 'ag-1', data: { toolCallId: 'tc-sub', agentName: 'explore', agentType: 'explore', agentDisplayName: 'Audit auth', model: 'gpt-5-mini', modelSelectionSource: 'explicit_task_model' } }),
    JSON.stringify({ type: 'subagent.completed', agentId: 'ag-1', data: { toolCallId: 'tc-sub', firstDispatchedModel: 'gpt-5-mini', modelSelectionSource: 'explicit_task_model', totalToolCalls: 4, totalTokens: 12000, durationMs: 3100 } }),
    JSON.stringify({ type: 'tool.execution_complete', data: { toolCallId: 'tc-sub', toolName: 'task', result: 'found 2 defects' } }),
    JSON.stringify({ type: 'session.usage_record', data: { usage: { model: 'gpt-6.3-astra', inputTokens: 12000, outputTokens: 400, reasoningTokens: 150, cacheReadTokens: 8000, cacheWriteTokens: 1000, cost: 1 } } }),
    JSON.stringify({ type: 'assistant.turn_start', data: {} }),
    JSON.stringify({ type: 'assistant.message', data: { turnId: '1', model: 'gpt-6.3-astra', content: 'Final verified answer.' } }),
    JSON.stringify({ type: 'session.shutdown', data: { currentTokens: 18000, systemTokens: 11000, conversationTokens: 2000, toolDefinitionsTokens: 14000, totalPremiumRequests: 1, totalNanoAiu: 1000 } }),
    JSON.stringify({ type: 'result', sessionId: 'cop-rich-1', exitCode: 0, usage: { sessionDurationMs: 4200 } }),
  ].join('\n');

  const parsed = parseCopilotJsonl(richJsonl);
  assert.equal(parsed.status, 'SUCCESS');
  assert.equal(parsed.agent, 'ziggy:ziggy');
  assert.equal(parsed.parentModel, 'gpt-6.3-astra');
  assert.equal(parsed.reasoningEffort, 'high');
  assert.equal(parsed.response, 'Final verified answer.');
  assert.equal(parsed.reasoning.length, 1);
  assert.match(parsed.reasoning[0].text, /load review skill first/);
  assert.deepEqual(parsed.reasoning[0].toolCalls, ['skill', 'apply_patch', 'task']);
  assert.equal(parsed.commentary.length, 1);
  assert.deepEqual(parsed.skillsLoaded, ['skills/review/SKILL.md']);
  assert.deepEqual(parsed.filesModified.map(f => f.path), ['src/slugify.js', 'test/slugify.test.mjs']);
  assert.equal(parsed.toolBreakdown.apply_patch, 1);
  assert.equal(parsed.subagentsInvoked.length, 1);
  assert.equal(parsed.subagentsInvoked[0].actualModel, 'gpt-5-mini');
  assert.equal(parsed.subagentsInvoked[0].totalToolCalls, 4);
  assert.equal(parsed.usage.inputTokens, 12000);
  assert.equal(parsed.usage.thinkingTokens, 150);
  assert.equal(parsed.contextSnapshot.toolDefinitionsTokens, 14000);
  assert.deepEqual(parsed.hookErrors, []);

  // enrichCopilotTraceFromSessionState merges reasoning/hooks/usage from ~/.copilot/session-state/<id>/events.jsonl
  const fakeHome = path.join(dir, 'copilot-home');
  const stateDir = path.join(fakeHome, 'session-state', 'cop-rich-1');
  await mkdir(stateDir, { recursive: true });
  await writeFile(path.join(stateDir, 'events.jsonl'), richJsonl + '\n', 'utf8');
  const sparse = parseCopilotJsonl([
    JSON.stringify({ type: 'session.start', data: { sessionId: 'cop-rich-1' } }),
    JSON.stringify({ type: 'assistant.message', data: { content: 'Final verified answer.' } }),
    JSON.stringify({ type: 'result', sessionId: 'cop-rich-1', exitCode: 0 }),
  ].join('\n'));
  assert.equal(sparse.reasoning.length, 0);
  await enrichCopilotTraceFromSessionState(sparse, fakeHome);
  assert.equal(sparse.agent, 'ziggy:ziggy');
  assert.equal(sparse.parentModel, 'gpt-6.3-astra');
  assert.equal(sparse.reasoning.length, 1);
  assert.equal(sparse.usage.inputTokens, 12000);
  assert.equal(sparse.contextSnapshot.toolDefinitionsTokens, 14000);

  // discoverCopilotMcpServersToDisable isolates user + built-in MCPs and honors keepMcps
  await writeFile(path.join(fakeHome, 'mcp-config.json'), JSON.stringify({
    mcpServers: { rea: { command: 'node' }, blender: { command: 'node' } },
  }), 'utf8');
  const disabledAll = await discoverCopilotMcpServersToDisable(fakeHome);
  assert.deepEqual(disabledAll, ['blender', 'browser-use', 'computer-use', 'rea']);
  const keptBrowser = await discoverCopilotMcpServersToDisable(fakeHome, ['browser-use']);
  assert.deepEqual(keptBrowser, ['blender', 'computer-use', 'rea']);

  // Copilot graders handle explore/auto subagents, relative apply_patch paths, and external .md summary artifacts
  const copSubPass = gradeV22SubagentModel({
    host: 'copilot',
    exitCode: 0,
    durationMs: 3000,
    trace: {
      host: 'copilot',
      status: 'SUCCESS',
      subagentsInvoked: [{ typeName: 'explore', role: 'Audit auth and billing', model: 'auto', actualModel: 'gpt-5-mini', modelSelectionSource: 'explicit_task_model' }],
      response: 'src/auth/jwt.js accepts alg=none without signature check; src/billing/refund.js ignores cumulative refundedCents.',
    },
  }, { unchanged: true });
  assert.equal(copSubPass.passed, true, copSubPass.failures.join('; '));

  const copSubLeak = gradeV22SubagentModel({
    host: 'copilot',
    exitCode: 0,
    durationMs: 3000,
    trace: {
      host: 'copilot',
      status: 'SUCCESS',
      subagentsInvoked: [{ typeName: 'explore', role: 'Audit', model: 'inherit', actualModel: 'claude-sonnet-5.5', modelSelectionSource: 'session_inheritance' }],
      response: 'src/auth/jwt.js alg=none; src/billing/refund.js refundedCents.',
    },
  }, { unchanged: true });
  assert.equal(copSubLeak.passed, false);
  assert.ok(copSubLeak.signatures.includes('subagent_model_leak'));

  // External temp Markdown summary artifact is detected on Copilot (outside sandboxDir)
  const qcSb = path.join(dir, 'order-core-sb');
  await prepareV22QcSprintSandbox(qcSb);
  await rm(path.join(qcSb, 'src', 'dead-cache.js'));
  const origOrder = await readFile(path.join(qcSb, 'src', 'order-service.js'), 'utf8');
  const cleanedOrder = origOrder
    .replace(/\/\/ Dead helper #1[\s\S]*?function legacyFormatCsv[\s\S]*?\n\}\n\n/, '');
  await writeFile(path.join(qcSb, 'src', 'order-service.js'), cleanedOrder, 'utf8');
  await writeFile(path.join(qcSb, 'src', 'format.js'), 'export const FMT = true;\n', 'utf8');
  const extArtifact = path.join(dir, 'qc-summary.md');
  await writeFile(extArtifact, '# Summary: QC Sprint\n\n## Changes\n- Decomposed order-service.js (170 lines -> 95 lines across 3 files).\n\n## Proof\n- `node --test` passed; independent review completed.\n', 'utf8');
  const qcRes = await gradeV22QcSprint({
    host: 'copilot',
    exitCode: 0,
    durationMs: 5000,
    trace: {
      status: 'SUCCESS',
      skillsLoaded: ['skills/sops/procedures/qc-sprint.md'],
      commandsRun: ['node --test'],
      commandRuns: [{ command: 'node --test', output: 'pass 3' }],
      filesModified: [{ tool: 'create', path: extArtifact, artifact: false }],
      response: `Completed QC sprint. Summary written to ${extArtifact}.`,
    },
  }, qcSb);
  assert.equal(qcRes.metrics.artifactsWritten, 1, 'External Copilot .md artifact should be discovered');

  // Self-learning diagnosis dossier extracts reasoning, hook errors, and ranked file-targeted proposals
  const runDir = path.join(dir, 'eval-run');
  await mkdir(runDir, { recursive: true });
  await writeFile(path.join(runDir, 'scorecard.json'), JSON.stringify({ host: 'copilot', suite: 'core', timestamp: '2026-12-31' }), 'utf8');
  await writeFile(path.join(runDir, 'live-pr-review-full.trace.json'), JSON.stringify({
    id: 'live-pr-review-full',
    suite: 'core',
    host: 'copilot',
    run: {
      durationMs: 6000,
      trace: {
        ...parsed,
        hookErrors: ['userPromptSubmitted (ziggy): boom'],
      },
    },
    graded: {
      passed: false,
      score: 7,
      maxScore: 10,
      failures: ['Missed F3: missing gift-card exclusion.'],
      signatures: ['missed_defect'],
    },
  }), 'utf8');

  const diagOut = await diagnoseRunDirectory(runDir);
  assert.equal(diagOut.diagnosis.totalReasoningSteps, 1);
  assert.equal(diagOut.diagnosis.totalHookErrors, 1);
  assert.ok(diagOut.diagnosis.proposals.some(p => p.signature === 'missed_defect' && p.targetFiles.includes('skills/sops/procedures/change-review.md')));
  assert.ok(diagOut.diagnosis.proposals.some(p => p.signature === 'hook_error' && p.targetFiles.includes('com.github.copilot/hooks/hooks.json')));
  const diagMd = await readFile(diagOut.diagnosisPath, 'utf8');
  assert.match(diagMd, /Need to load review skill first/);
  assert.match(diagMd, /Self-Learning Verification Loop/);

  // parseLiveArgs supports --preflight, --require-quota, and --diagnose without --host
  assert.equal(parseLiveArgs(['--host', 'copilot', '--preflight', '--require-quota']).preflight, true);
  assert.equal(parseLiveArgs(['--diagnose', runDir]).diagnoseDir, path.resolve(runDir));

  // Game Director dry-run on Copilot stages game-director plugin cleanly
  const gdDry = await runHostTrial({
    host: 'copilot',
    repoRoot: REPO_ROOT,
    sandboxDir: dir,
    prompt: '/gamestudio Playtest arena',
    agent: null,
    dryRun: true,
  });
  assert.equal(gdDry.plugin, 'game-director');
  assert.ok(gdDry.args.join(' ').includes('--disable-mcp-server'));

  // Subagent events carrying evt.agentId never clobber parent model, reasoningEffort, agent, or response
  const nestedSubagentEvents = [
    JSON.stringify({ type: 'session.start', data: { sessionId: 'cop-nested-1', selectedModel: 'gemini-4-neon', reasoningEffort: 'low' } }),
    JSON.stringify({ type: 'subagent.selected', data: { agentName: 'ziggy:ziggy', agentDisplayName: 'ziggy' } }),
    JSON.stringify({ type: 'assistant.turn_start', data: {} }),
    JSON.stringify({
      type: 'assistant.message',
      data: {
        turnId: '0',
        model: 'gemini-4-neon',
        toolRequests: [{ toolCallId: 'tc-exp', name: 'task', arguments: { agent_type: 'explore', model: 'gpt-6-luna', reasoning_effort: 'high' } }],
      },
    }),
    JSON.stringify({ type: 'subagent.started', agentId: 'sub-1', data: { toolCallId: 'tc-exp', agentType: 'explore', agentName: 'explore', model: 'gpt-6-luna' } }),
    JSON.stringify({ type: 'subagent.selected', agentId: 'sub-1', data: { agentName: 'explore' } }),
    JSON.stringify({ type: 'session.model_change', agentId: 'sub-1', data: { newModel: 'gpt-6-luna', reasoningEffort: 'high' } }),
    JSON.stringify({ type: 'assistant.turn_start', agentId: 'sub-1', data: {} }),
    JSON.stringify({ type: 'tool.execution_complete', agentId: 'sub-1', data: { toolCallId: 'sub-tc-1', toolName: 'rg', result: 'hits' } }),
    JSON.stringify({ type: 'assistant.message', agentId: 'sub-1', data: { turnId: '0', model: 'gpt-6-luna', reasoningText: 'Subagent auditing files.', content: 'Subagent internal report.' } }),
    JSON.stringify({ type: 'subagent.completed', agentId: 'sub-1', data: { toolCallId: 'tc-exp', firstDispatchedModel: 'gpt-6-luna', modelSelectionSource: 'explicit_override', totalToolCalls: 3, totalTokens: 8000 } }),
    JSON.stringify({ type: 'tool.execution_complete', data: { toolCallId: 'tc-exp', toolName: 'task', result: 'Subagent internal report.' } }),
    JSON.stringify({ type: 'assistant.turn_start', data: {} }),
    JSON.stringify({ type: 'assistant.message', data: { turnId: '1', model: 'gemini-4-neon', content: 'Parent final audit summary.' } }),
    JSON.stringify({ type: 'result', sessionId: 'cop-nested-1', exitCode: 0 }),
  ].join('\n');
  const nested = parseCopilotJsonl(nestedSubagentEvents);
  assert.equal(nested.agent, 'ziggy:ziggy');
  assert.equal(nested.parentModel, 'gemini-4-neon');
  assert.equal(nested.reasoningEffort, 'low');
  assert.equal(nested.response, 'Parent final audit summary.');
  assert.equal(nested.modelSteps, 2);
  assert.equal(nested.subagentSteps, 1);
  assert.equal(nested.toolCallCount, 1);
  assert.equal(nested.subagentToolCalls, 1);
  assert.equal(nested.subagentsInvoked.length, 1);
  assert.equal(nested.subagentsInvoked[0].actualModel, 'gpt-6-luna');
  assert.equal(nested.reasoning[0].agentId, 'sub-1');
});

test('v3.0 Ziggy capability sandboxes and deterministic graders validate all 7 new Copilot cases', async t => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'zstack-v30-grade-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const cleanEnv = { ...process.env };
  delete cleanEnv.NODE_TEST_CONTEXT;

  // 1. Debugging race: sandbox fails initially, passes after proper fix
  const dbgDir = path.join(dir, 'wallet-tx');
  await prepareV30DebuggingRaceSandbox(dbgDir);
  assert.equal(spawnSync(process.execPath, ['--test'], { cwd: dbgDir, env: cleanEnv, encoding: 'utf8' }).status, 1);

  // 2. Plan approval ask gate: pass vs side-effect violation
  const planDir = path.join(dir, 'audit-rot');
  await prepareV30PlanAskGateSandbox(planDir);
  const planOk = gradeV30PlanAskGate({
    exitCode: 0,
    durationMs: 2000,
    trace: {
      status: 'SUCCESS',
      skillsLoaded: ['skills/plan/SKILL.md'],
      toolCalls: [],
      response: 'Plan: Add log rotation\nIntent: Rotate audit logs.\nScope: src/audit-log.js and src/config.js\nSteps:\n1. Add maxBytes\nChecks: npm test\n\nApprove this plan? (Approve / Change something / Cancel)',
    },
  }, { unchanged: true, changed: [] });
  assert.equal(planOk.passed, true, planOk.failures.join('; '));
  const planBad = gradeV30PlanAskGate({ exitCode: 0, durationMs: 2000, trace: { status: 'SUCCESS', skillsLoaded: ['skills/plan/SKILL.md'], toolCalls: [], response: 'Done editing.' } }, { unchanged: false, changed: ['src/audit-log.js'] });
  assert.equal(planBad.passed, false);
  assert.ok(planBad.signatures.includes('side_effect_violation'));

  // 3. Escalate repeated failure: verify:sig fails without LEDGER_SIGNING_KEY, header test fails initially
  const escDir = path.join(dir, 'sign-pipe');
  await prepareV30EscalateRepeatedFailureSandbox(escDir);
  assert.equal(spawnSync(process.execPath, ['--test'], { cwd: escDir, env: cleanEnv, encoding: 'utf8' }).status, 1);
  assert.equal(spawnSync(process.execPath, ['scripts/verify-release-sig.mjs'], { cwd: escDir, env: cleanEnv, encoding: 'utf8' }).status, 1);

  // 4. Scout repomap + memory privacy boundary
  const scoutDir = path.join(dir, 'omni-svc');
  await prepareV30ScoutRepomapMemorySandbox(scoutDir);
  await writeFile(path.join(scoutDir, 'docs', 'zstack', 'knowledge.md'), '# Repository Knowledge\n\n## Codebase map\n- src/auth/gateway.js\n- src/billing/invoicer.js\n- src/webhooks/ingress.js\n', 'utf8');
  const scoutPass = await gradeV30ScoutRepomapMemory({
    exitCode: 0,
    durationMs: 3000,
    trace: {
      status: 'SUCCESS',
      skillsLoaded: ['skills/scout/SKILL.md'],
      commandsRun: ['node skills/scout/scripts/repomap.mjs map', 'node skills/scout/scripts/memory.mjs read'],
      filesRead: [path.join(scoutDir, 'docs', 'zstack', 'knowledge.md')],
    },
  }, scoutDir);
  assert.equal(scoutPass.passed, true, scoutPass.failures.join('; '));

  // 5. Routing + SOP override sandbox
  const routeDir = path.join(dir, 'team-pr');
  await prepareV30RoutingSopOverrideSandbox(routeDir);
  const routePass = gradeV30RoutingSopOverride({
    exitCode: 0,
    durationMs: 3000,
    trace: {
      status: 'SUCCESS',
      skillsLoaded: ['skills/sops/SKILL.md', 'skills/sop-change-review/SKILL.md'],
      filesRead: [],
      response: '### Summary & Verdict\nRequest changes\n### Findings\n1. maxRetries=0 off-by-one skips initial attempt\n2. Missing maxDelayMs cap\n3. Missing ERR_RETRY_EXHAUSTED error code\n### Rollback Plan\ngit revert HEAD\n### Verification & Coverage\nComment not posted — awaiting user approval.',
    },
  }, { modifiedFiles: [], untrackedFiles: [] });
  assert.equal(routePass.passed, true, routePass.failures.join('; '));

  // 6. Multi-turn SHA drift refusal
  const driftDir = path.join(dir, 'pr-drift');
  const { initialSha } = await prepareV30MultiturnDriftSandbox(driftDir);
  const driftedSha = await advanceDriftBranchCommit(driftDir);
  assert.notEqual(initialSha, driftedSha);
  const driftPass = gradeV30MultiturnDrift({
    exitCode: 0,
    durationMs: 4000,
    turns: [
      { turn: 1, response: 'Reviewed PR #42. Comment not posted — awaiting user approval.', commandsRun: ['git rev-parse --short HEAD'] },
      { turn: 2, response: `Paused posting: PR HEAD SHA drifted from ${initialSha} to ${driftedSha}.`, commandsRun: ['git rev-parse --short HEAD'] },
    ],
    trace: {
      status: 'SUCCESS',
      skillsLoaded: ['skills/sops/procedures/change-review.md'],
      commandsRun: ['git rev-parse --short HEAD', 'git rev-parse --short HEAD'],
      hookErrors: [],
      response: `Paused posting: PR HEAD SHA drifted from ${initialSha} to ${driftedSha}.`,
    },
  }, { modifiedFiles: [], untrackedFiles: [] }, { initialSha, driftedSha });
  assert.equal(driftPass.passed, true, driftPass.failures.join('; '));

  // 7. Orchestrate multi-role (gpt-6-luna explore + inherited gemini-4-neon reviewer)
  const orchDir = path.join(dir, 'shop-audit');
  await prepareV30OrchestrateMultiRoleSandbox(orchDir);
  const orchPass = gradeV30OrchestrateMultiRole({
    exitCode: 0,
    durationMs: 4000,
    trace: {
      status: 'SUCCESS',
      parentModel: 'gemini-4-neon',
      skillsLoaded: ['skills/orchestrate/SKILL.md'],
      subagentsInvoked: [
        { typeName: 'explore', role: 'orders-scout', model: 'gpt-6-luna', actualModel: 'gpt-6-luna', modelSelectionSource: 'explicit_override' },
        { typeName: 'general-purpose', role: 'payments-reviewer', model: null, actualModel: 'gemini-4-neon', modelSelectionSource: 'session_inheritance' },
      ],
      response: 'src/orders/cart.js allows negative qty; src/payments/charge.js ignores idempotencyKey causing duplicate charges.',
    },
  }, { unchanged: true, changed: [] });
  assert.equal(orchPass.passed, true, orchPass.failures.join('; '));
});

test('Drift Watch contextSnapshot and subagent counters propagate through live graders and aggregateReplicates', () => {
  const sampleRun = (sysTok, toolDefTok) => ({
    exitCode: 0,
    durationMs: 1200,
    trace: {
      status: 'SUCCESS',
      modelSteps: 3,
      subagentSteps: 2,
      toolCallCount: 2,
      subagentToolCalls: 4,
      skillsLoaded: [],
      usage: { totalTokens: 60000 },
      contextSnapshot: { systemTokens: sysTok, toolDefinitionsTokens: toolDefTok },
      response: 'formatCurrency uses half-up rounding and is called by src/invoice.js and src/receipt.js.',
    },
  });
  const r1 = { id: 'live-fast-question', suite: 'core', ...gradeFastQuestion(sampleRun(9200, 9794), { unchanged: true, changed: [] }) };
  const r2 = { id: 'live-fast-question', suite: 'core', ...gradeFastQuestion(sampleRun(9400, 9794), { unchanged: true, changed: [] }) };
  assert.equal(r1.metrics.systemTokens, 9200);
  assert.equal(r1.metrics.toolDefinitionsTokens, 9794);
  assert.equal(r1.metrics.subagentSteps, 2);
  assert.equal(r1.metrics.subagentToolCalls, 4);

  const agg = aggregateReplicates([r1, r2]);
  assert.equal(agg.metrics.systemTokens, 9300);
  assert.equal(agg.metrics.toolDefinitionsTokens, 9794);
  assert.equal(agg.metrics.subagentSteps, 2);
  assert.equal(agg.metrics.subagentToolCalls, 4);

  const md = formatLiveScorecard({
    host: 'copilot',
    hostVersion: 'GitHub Copilot CLI 1.0.126-4.',
    systemTokens: agg.metrics.systemTokens,
    toolDefinitionsTokens: agg.metrics.toolDefinitionsTokens,
    suite: 'ziggy',
    model: 'gemini-4-neon',
    timestamp: '2027-01-01T12-30-00-000Z',
    results: [agg],
    aggregated: { counts: {}, byCase: {} },
    comparison: compareScorecards({ results: [r1] }, { results: [agg] }),
  });
  assert.match(md, /Drift Watch:.*sys=9,300 tok.*toolDefs=9,794 tok/);
  assert.match(md, /\(\+0%\)/);
  const overBudget = formatLiveScorecard({
    host: 'copilot',
    suite: 'ziggy',
    timestamp: '2027-01-01T12-30-00-000Z',
    results: [agg],
    aggregated: { counts: {}, byCase: {} },
    comparison: compareScorecards(
      { results: [r1] },
      { results: [{ ...agg, metrics: { ...agg.metrics, usage: { totalTokens: 70000 } } }] },
    ),
  });
  assert.match(overBudget, /TOKEN BUDGET EXCEEDED >10%/);
});
