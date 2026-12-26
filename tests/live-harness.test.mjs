import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import os from 'node:os';
import path from 'node:path';
import {
  parseAgyStreamJson,
  parseCopilotJsonl,
  runHostTrial,
  stageAntigravityPlugin,
} from '../scripts/lib/live-harness.mjs';
import {
  BULK_SERVICES,
  gradeBulkCodemod,
  gradeFastFix,
  gradeFastQuestion,
  gradePlanReview,
  gradePrReviewFull,
  prepareBulkCodemodSandbox,
  prepareFastFixSandbox,
  prepareFastQuestionSandbox,
  preparePlanReviewSandbox,
  preparePrReviewFullSandbox,
} from '../scripts/lib/live-graders.mjs';
import {
  aggregateLiveSignatures,
  buildLiveCatalog,
  compareScorecards,
  formatLiveScorecard,
  parseLiveArgs,
  selectCases,
} from '../scripts/eval-live.mjs';

const REPO_ROOT = fileURLToPath(new URL('../', import.meta.url));
const LIVE_CLI = path.join(REPO_ROOT, 'scripts', 'eval-live.mjs');

test('parseAgyStreamJson parses real Antigravity NDJSON stream events, tools, skills, usage, and crashes', () => {
  const sampleSuccess = [
    JSON.stringify({
      event: 'init',
      conversation_id: 'conv-agy-1',
      init: { cwd: '/tmp/sandbox', agent: 'concierge', tools: ['read_file', 'run_command'], permission_mode: 'auto' },
    }),
    JSON.stringify({
      event: 'step_update',
      step_update: {
        conversation_id: 'conv-agy-1',
        step_index: 1,
        state: 'ACTIVE',
        step_type: 'tool',
        tool_name: 'read_file',
        tool_info: { name: 'read_file', parameters: { Path: 'C:\\tmp\\sb\\.agents\\plugins\\concierge\\skills\\sops\\procedures\\change-review.md' } },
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
          parameters: { Path: 'C:\\tmp\\sb\\.agents\\plugins\\concierge\\skills\\sops\\procedures\\change-review.md' },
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
  assert.equal(ok.agent, 'concierge');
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
  const dir = await mkdtemp(path.join(os.tmpdir(), 'concierge-live-grade-'));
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
        'Linked ticket PROJ-812 is inaccessible from this environment. PR comment withheld awaiting user approval.',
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
  const dir = await mkdtemp(path.join(os.tmpdir(), 'concierge-stage-test-'));
  t.after(() => rm(dir, { recursive: true, force: true }));

  const sbAgy = path.join(dir, 'sb-agy');
  await preparePrReviewFullSandbox(sbAgy);
  const pluginDir = await stageAntigravityPlugin(REPO_ROOT, sbAgy);
  const manifest = JSON.parse(await readFile(path.join(pluginDir, 'plugin.json'), 'utf8'));
  assert.equal(manifest.name, 'concierge');
  await stat(path.join(pluginDir, 'agents', 'concierge.md'));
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
  assert.ok(agyDry.args.includes('--output-format') && agyDry.args.includes('stream-json'));
  assert.ok(agyDry.args.includes('--dangerously-skip-permissions'));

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

test('eval-live.mjs CLI arg parsing, catalog, scorecard comparison, and prompt safety work cleanly', () => {
  assert.throws(() => parseLiveArgs([]), /--host/);
  assert.equal(parseLiveArgs(['--host', 'agy']).suite, 'core');
  assert.equal(parseLiveArgs(['--host', 'copilot', '--suite', 'all']).suite, 'all');
  assert.throws(() => parseLiveArgs(['--host', 'agy', '--concurrency', '9']), /between 1 and 4/);

  const catalog = buildLiveCatalog();
  assert.equal(catalog.length, 8);
  assert.equal(selectCases({ suite: 'core' }).length, 5);
  assert.equal(selectCases({ suite: 'sops' }).length, 3);
  assert.equal(selectCases({ suite: 'all' }).length, 8);
  for (const item of catalog) {
    assert.doesNotMatch(item.prompt, /[\0\r\n"%]/, `${item.id} prompt stays safe for Windows cmd shims`);
  }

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

  const agg = aggregateLiveSignatures(base.results);
  assert.equal(agg.counts.missed_defect, 1);
  const md = formatLiveScorecard({ ...cand, aggregated: { counts: {}, byCase: {} }, comparison: cmp });
  assert.match(md, /## Comparison vs\. Baseline/);
  assert.match(md, /Gate Decision:\*\* ACCEPT/);

  const helpRes = spawnSync(process.execPath, [LIVE_CLI, '--help'], { encoding: 'utf8' });
  assert.equal(helpRes.status, 0);
  assert.match(helpRes.stdout, /--host <agy\|copilot>/);
});
