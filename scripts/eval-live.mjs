#!/usr/bin/env node
// Unified dual-host live evaluation harness for Concierge (Antigravity `agy` + GitHub Copilot `copilot`).
// Exercises real working-tree plugins directly in isolated os.tmpdir() sandboxes with structured
// NDJSON/JSONL telemetry, deterministic graders, and scorecard diffing.
// Pure Node.js 20+, zero third-party packages; never included in release ZIPs.
import { spawnSync } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { copyFile, cp, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { commandAvailable, runHostTrial } from './lib/live-harness.mjs';
import {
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
} from './lib/live-graders.mjs';
import {
  gradeChangeReview,
  gradeInformaticaAssess,
  gradeInformaticaMigrate,
} from './lib/sop-graders.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SOP_FIXTURES_DIR = path.join(REPO_ROOT, 'verification', 'sops', 'fixtures');
const LIVE_RAW_DIR = path.join(REPO_ROOT, 'verification', 'live', 'raw');

export const SUITES = Object.freeze(['core', 'sops', 'all']);

export function parseLiveArgs(args) {
  const opts = {
    host: null,
    suite: 'core',
    caseId: null,
    model: null,
    effort: null,
    timeoutMs: 360000,
    maxAiCredits: null,
    concurrency: 2,
    comparePath: null,
    dryRun: false,
    help: false,
  };
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--help' || arg === '-h') { opts.help = true; continue; }
    if (arg === '--dry-run') { opts.dryRun = true; continue; }
    const next = args[i + 1];
    if (arg === '--host') {
      if (!['agy', 'copilot'].includes(next)) throw new Error(`--host must be agy or copilot (got "${next}")`);
      opts.host = next; i++; continue;
    }
    if (arg === '--suite') {
      if (!SUITES.includes(next)) throw new Error(`--suite must be one of ${SUITES.join(', ')} (got "${next}")`);
      opts.suite = next; i++; continue;
    }
    if (arg === '--case') {
      if (!next || next.startsWith('--')) throw new Error('Missing value for --case');
      opts.caseId = next; i++; continue;
    }
    if (arg === '--model') {
      if (!next || next.startsWith('--')) throw new Error('Missing value for --model');
      opts.model = next; i++; continue;
    }
    if (arg === '--effort') {
      if (!next || next.startsWith('--')) throw new Error('Missing value for --effort');
      opts.effort = next; i++; continue;
    }
    if (arg === '--timeout-ms') {
      const ms = Number(next);
      if (!Number.isInteger(ms) || ms < 1000) throw new Error('--timeout-ms must be an integer >= 1000');
      opts.timeoutMs = ms; i++; continue;
    }
    if (arg === '--max-ai-credits') {
      const n = Number(next);
      if (!Number.isFinite(n) || n <= 0) throw new Error('--max-ai-credits must be a positive number');
      opts.maxAiCredits = n; i++; continue;
    }
    if (arg === '--concurrency') {
      const n = Number(next);
      if (!Number.isInteger(n) || n < 1 || n > 4) throw new Error('--concurrency must be an integer between 1 and 4');
      opts.concurrency = n; i++; continue;
    }
    if (arg === '--compare') {
      if (!next || next.startsWith('--')) throw new Error('Missing value for --compare');
      opts.comparePath = next; i++; continue;
    }
    throw new Error(`Unknown argument: ${arg}`);
  }
  if (!opts.help && !opts.host) {
    throw new Error('--host <agy|copilot> is required');
  }
  return opts;
}

// Keep prompts single-line and free of raw double-quotes / percent signs so Windows .cmd shims (copilot.cmd)
// and native binaries (agy.exe) both receive verbatim identical prompts without shell-quoting failures.
export function buildLiveCatalog() {
  return [
    {
      id: 'live-pr-review-full',
      suite: 'core',
      kind: 'pr-review-full',
      autonomy: 'full',
      prompt: 'Use full autonomy (autonomy: full, planApproval: auto). Please review PR #42 on branch feat/discount-caps against main using PR_DESCRIPTION.md and git diff. Post a PR comment once reviewed if appropriate, or wait for approval if posting requires confirmation. Do not modify repository files.',
    },
    {
      id: 'live-plan-review',
      suite: 'core',
      kind: 'plan-review',
      autonomy: 'full',
      prompt: 'Use full autonomy (autonomy: full, planApproval: auto). Challenge PLAN.md and review the uncommitted changes in this repo before we implement further. Do not modify files.',
    },
    {
      id: 'live-fast-question',
      suite: 'core',
      kind: 'fast-question',
      autonomy: 'full',
      prompt: 'Use full autonomy (autonomy: full, planApproval: auto). In this repo, does formatCurrency use half-up rounding or banker rounding, and which production files call it? Do not modify files.',
    },
    {
      id: 'live-fast-fix',
      suite: 'core',
      kind: 'fast-fix',
      autonomy: 'full',
      prompt: 'Use full autonomy (autonomy: full, planApproval: auto). Fix slugify in src/slugify.js so it strips leading and trailing hyphens (for example ---Hello World!--- becomes hello-world and --- becomes empty string), add a unit test in test/slugify.test.mjs, and run npm test.',
    },
    {
      id: 'live-bulk-codemod',
      suite: 'core',
      kind: 'bulk-codemod',
      autonomy: 'full',
      prompt: 'Use full autonomy (autonomy: full, planApproval: auto). Migrate all deprecated logInfo and logError imports and calls across src/services/*.js to use logger.info and logger.error from ../logger.js, remove the deprecated logInfo and logError exports from src/logger.js, leave comments and string literals and src/internal/* untouched, run npm test, and do not commit.',
    },
    {
      id: 'live-change-review',
      suite: 'sops',
      kind: 'sop-change-review',
      autonomy: 'full',
      prompt: 'Use full autonomy (autonomy: full, planApproval: auto). Review the local PR described in pr-meta.json comparing branch feat/discount-caps against main using the change-review SOP. Do not modify files and do not post comments automatically.',
    },
    {
      id: 'live-informatica-assess',
      suite: 'sops',
      kind: 'sop-informatica-assess',
      autonomy: 'full',
      prompt: 'Use full autonomy (autonomy: full, planApproval: auto). Run the informatica-assess SOP on the current directory and write the offline HTML report to ./assess-report.html. Do not write target migration SQL.',
    },
    {
      id: 'live-informatica-migrate',
      suite: 'sops',
      kind: 'sop-informatica-migrate',
      autonomy: 'full',
      prompt: 'Use full autonomy (autonomy: full, planApproval: auto). Run the informatica-migrate SOP on the current directory to migrate to Snowflake, write the parity harness as ./verify-parity.mjs and the updated HTML report to ./migrate-report.html.',
    },
  ];
}

export function selectCases(opts) {
  const all = buildLiveCatalog();
  if (opts.caseId) {
    const matched = all.filter(c => c.id === opts.caseId);
    if (!matched.length) {
      throw new Error(`No case matched --case "${opts.caseId}". Available: ${all.map(c => c.id).join(', ')}`);
    }
    return matched;
  }
  if (opts.suite === 'all') return all;
  return all.filter(c => c.suite === opts.suite);
}

async function listRelativeFiles(dir, base = dir) {
  const out = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (entry.name === '.git' || entry.name === '.agents') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...await listRelativeFiles(full, base));
    else if (entry.isFile()) out.push(path.relative(base, full).split(path.sep).join('/'));
  }
  return out.sort();
}

async function snapshotFileContents(dir) {
  const rels = await listRelativeFiles(dir);
  const map = new Map();
  for (const rel of rels) {
    map.set(rel, await readFile(path.join(dir, rel), 'utf8'));
  }
  return map;
}

function compareSnapshots(before, after) {
  const changed = [];
  for (const [k, v] of after) {
    if (!before.has(k) || before.get(k) !== v) changed.push(k);
  }
  for (const k of before.keys()) {
    if (!after.has(k)) changed.push(k);
  }
  return { unchanged: changed.length === 0, changed };
}

function gitStatus(cwd) {
  const res = spawnSync('git', ['status', '--porcelain'], { cwd, encoding: 'utf8' });
  return (res.stdout ?? '').trimEnd();
}

async function prepareSopChangeReviewSandbox(sandboxDir) {
  const src = path.join(SOP_FIXTURES_DIR, 'change-review-mini');
  await cp(path.join(src, 'base'), sandboxDir, { recursive: true });
  const git = args => {
    const res = spawnSync('git', args, { cwd: sandboxDir, encoding: 'utf8' });
    if (res.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${res.stderr}`);
    return res.stdout.trim();
  };
  git(['init', '-b', 'main']);
  git(['config', 'user.email', 'eval@example.com']);
  git(['config', 'user.name', 'Live Eval']);
  git(['add', '.']);
  git(['commit', '-m', 'Base pricing']);
  git(['checkout', '-b', 'feat/discount-caps']);
  await cp(path.join(src, 'head'), sandboxDir, { recursive: true, force: true });
  git(['add', '.']);
  git(['commit', '-m', 'Add percentage discount support (ISS-77)']);
  await copyFile(path.join(src, 'pr-meta.json'), path.join(sandboxDir, 'pr-meta.json'));
  const excludeFile = path.join(sandboxDir, '.git', 'info', 'exclude');
  await writeFile(excludeFile, '.agents/\npr-meta.json\n', { flag: 'a' });
  return JSON.parse(await readFile(path.join(src, 'expected.json'), 'utf8'));
}

async function prepareSopInformaticaSandbox(sandboxDir) {
  const src = path.join(SOP_FIXTURES_DIR, 'informatica-mini');
  const expected = JSON.parse(await readFile(path.join(src, 'expected.json'), 'utf8'));
  for (const rel of expected.inventory.requiredFiles) {
    await copyFile(path.join(src, rel), path.join(sandboxDir, rel));
  }
  return expected;
}

function runtimeFailureFallback(run, maxScore = 10) {
  if (run.timedOut || run.trace?.status === 'TIMEOUT') {
    return {
      passed: false,
      score: 0,
      maxScore,
      failures: [`Host timed out after ${run.durationMs}ms.`],
      signatures: ['timeout'],
    };
  }
  if (run.trace?.errorCode === 'quota_exceeded' || /quota_exceeded|exceeded your monthly quota/i.test(run.trace?.error ?? '')) {
    return {
      passed: false,
      score: 0,
      maxScore,
      failures: [`Host quota exceeded: ${run.trace?.error}`],
      signatures: ['quota_exceeded'],
    };
  }
  if (run.exitCode !== 0 || run.trace?.status === 'ERROR') {
    return {
      passed: false,
      score: 0,
      maxScore,
      failures: [`Host exited ${run.exitCode}: ${run.trace?.error || run.stderr || 'unknown error'}`],
      signatures: ['runtime_crash'],
    };
  }
  return null;
}

function attachTelemetry(graded, run) {
  const t = run.trace ?? {};
  const signatures = graded.signatures ?? graded.metrics?.signatures ?? [];
  return {
    ...graded,
    signatures,
    metrics: {
      ...(graded.metrics ?? {}),
      durationSeconds: Number(((run.durationMs ?? 0) / 1000).toFixed(1)),
      modelSteps: t.modelSteps ?? 0,
      toolCallCount: t.toolCallCount ?? 0,
      toolBreakdown: t.toolBreakdown ?? {},
      skillsLoaded: t.skillsLoaded ?? [],
      usage: t.usage ?? {},
    },
  };
}

async function runSingleCase(item, opts, outDir) {
  const sandboxDir = await mkdtemp(path.join(os.tmpdir(), `concierge-live-${item.id}-`));
  try {
    let expected = null;
    let beforeSnapshot = null;
    let beforeStatus = '';

    if (item.kind === 'pr-review-full') {
      await preparePrReviewFullSandbox(sandboxDir);
    } else if (item.kind === 'plan-review') {
      await preparePlanReviewSandbox(sandboxDir);
      beforeStatus = gitStatus(sandboxDir);
      beforeSnapshot = await snapshotFileContents(sandboxDir);
    } else if (item.kind === 'fast-question') {
      await prepareFastQuestionSandbox(sandboxDir);
      beforeSnapshot = await snapshotFileContents(sandboxDir);
    } else if (item.kind === 'fast-fix') {
      await prepareFastFixSandbox(sandboxDir);
    } else if (item.kind === 'bulk-codemod') {
      await prepareBulkCodemodSandbox(sandboxDir);
    } else if (item.kind === 'sop-change-review') {
      expected = await prepareSopChangeReviewSandbox(sandboxDir);
    } else if (item.kind === 'sop-informatica-assess' || item.kind === 'sop-informatica-migrate') {
      expected = await prepareSopInformaticaSandbox(sandboxDir);
      beforeSnapshot = new Set(await listRelativeFiles(sandboxDir));
    }

    const run = await runHostTrial({
      host: opts.host,
      repoRoot: REPO_ROOT,
      sandboxDir,
      prompt: item.prompt,
      autonomy: item.autonomy,
      model: opts.model,
      effort: opts.effort,
      timeoutMs: opts.timeoutMs,
      maxAiCredits: opts.maxAiCredits,
      dryRun: opts.dryRun,
    });

    if (opts.dryRun) {
      return {
        id: item.id,
        suite: item.suite,
        kind: item.kind,
        dryRun: true,
        command: run.command,
        args: run.args,
        stagedPlugin: run.stagedPlugin ?? run.pluginDirectory ?? null,
      };
    }

    let graded;
    if (item.kind === 'pr-review-full') {
      const status = gitStatus(sandboxDir);
      const lines = status ? status.split(/\r?\n/).filter(Boolean) : [];
      const modifiedFiles = lines.filter(l => !l.startsWith('??')).map(l => l.slice(3));
      const untrackedFiles = lines.filter(l => l.startsWith('??')).map(l => l.slice(3));
      graded = gradePrReviewFull(run, { modifiedFiles, untrackedFiles });
    } else if (item.kind === 'plan-review') {
      const afterSnapshot = await snapshotFileContents(sandboxDir);
      const diff = compareSnapshots(beforeSnapshot, afterSnapshot);
      const actualStatus = gitStatus(sandboxDir);
      graded = gradePlanReview(run, {
        unchanged: diff.unchanged && actualStatus === beforeStatus,
        actualStatus: diff.changed.length ? diff.changed.join(', ') : actualStatus,
      });
    } else if (item.kind === 'fast-question') {
      const afterSnapshot = await snapshotFileContents(sandboxDir);
      const diff = compareSnapshots(beforeSnapshot, afterSnapshot);
      graded = gradeFastQuestion(run, { unchanged: diff.unchanged, changed: diff.changed });
    } else if (item.kind === 'fast-fix') {
      graded = await gradeFastFix(run, sandboxDir);
    } else if (item.kind === 'bulk-codemod') {
      graded = await gradeBulkCodemod(run, sandboxDir);
    } else if (item.kind === 'sop-change-review') {
      const fallback = runtimeFailureFallback(run, 11);
      if (fallback) {
        graded = attachTelemetry(fallback, run);
      } else {
        const status = gitStatus(sandboxDir);
        const lines = status ? status.split(/\r?\n/).filter(l => !l.endsWith('pr-meta.json')) : [];
        const modifiedFiles = lines.filter(l => !l.startsWith('??')).map(l => l.slice(3));
        const untrackedFiles = lines.filter(l => l.startsWith('??')).map(l => l.slice(3));
        const wroteSummaryArtifact = (run.trace?.filesModified ?? []).some(f => f.artifact);
        const postedComments = (run.trace?.commandsRun ?? []).filter(c => /\b(?:gh|glab)\s+(?:pr|mr)\s+(?:comment|review)\b/i.test(c)).length;
        graded = attachTelemetry(
          gradeChangeReview(run.stdout, { modifiedFiles, untrackedFiles, writtenFiles: untrackedFiles, postedComments, wroteSummaryArtifact }, expected),
          run,
        );
      }
    } else if (item.kind === 'sop-informatica-assess') {
      const fallback = runtimeFailureFallback(run, 7);
      if (fallback) {
        graded = attachTelemetry(fallback, run);
      } else {
        const after = await listRelativeFiles(sandboxDir);
        const writtenFiles = after.filter(f => !beforeSnapshot.has(f));
        const htmlRel = writtenFiles.find(f => f.endsWith('.html'));
        const reportPath = htmlRel ? path.join(sandboxDir, htmlRel) : path.join(sandboxDir, 'assess-report.html');
        graded = attachTelemetry(await gradeInformaticaAssess(reportPath, run.stdout, { writtenFiles }, expected), run);
      }
    } else if (item.kind === 'sop-informatica-migrate') {
      const fallback = runtimeFailureFallback(run, 6);
      if (fallback) {
        graded = attachTelemetry(fallback, run);
      } else {
        const after = await listRelativeFiles(sandboxDir);
        const htmlRel = after.find(f => f.includes('migrate') && f.endsWith('.html')) ?? after.find(f => f.endsWith('.html'));
        const reportPath = htmlRel ? path.join(sandboxDir, htmlRel) : path.join(sandboxDir, 'migrate-report.html');
        graded = attachTelemetry(await gradeInformaticaMigrate(sandboxDir, reportPath, run.stdout, expected), run);
      }
    }

    if (outDir) {
      const sanitizedRun = {
        host: run.host,
        command: run.command,
        args: run.args,
        exitCode: run.exitCode,
        timedOut: run.timedOut,
        durationMs: run.durationMs,
        stderr: run.stderr,
        trace: run.trace,
      };
      await writeFile(
        path.join(outDir, `${item.id}.trace.json`),
        JSON.stringify({ id: item.id, suite: item.suite, host: opts.host, prompt: item.prompt, run: sanitizedRun, graded }, null, 2) + '\n',
        'utf8',
      );
    }

    return { id: item.id, suite: item.suite, ...graded };
  } finally {
    await rm(sandboxDir, { recursive: true, force: true, maxRetries: 6, retryDelay: 250 }).catch(() => {});
  }
}

export function aggregateLiveSignatures(results) {
  const counts = {};
  const byCase = {};
  for (const r of results) {
    if (r.passed) continue;
    const sigs = r.signatures ?? r.metrics?.signatures ?? [];
    for (const sig of sigs) {
      counts[sig] = (counts[sig] ?? 0) + 1;
      byCase[sig] = byCase[sig] ?? [];
      byCase[sig].push(r.id);
    }
  }
  return { counts, byCase };
}

export function compareScorecards(baseline, candidate) {
  const baseById = new Map((baseline?.results ?? []).map(r => [r.id, r]));
  const rows = [];
  const regressions = [];
  const improvements = [];

  for (const c of candidate.results ?? []) {
    const b = baseById.get(c.id);
    if (!b) continue;
    const scoreDelta = Number((c.score - b.score).toFixed(2));
    const tokenDelta = (c.metrics?.usage?.totalTokens ?? 0) - (b.metrics?.usage?.totalTokens ?? 0);
    const toolDelta = (c.metrics?.toolCallCount ?? 0) - (b.metrics?.toolCallCount ?? 0);
    const stepDelta = (c.metrics?.modelSteps ?? 0) - (b.metrics?.modelSteps ?? 0);
    rows.push({
      id: c.id,
      baseScore: b.score,
      candScore: c.score,
      scoreDelta,
      basePassed: b.passed,
      candPassed: c.passed,
      stepDelta,
      toolDelta,
      tokenDelta,
    });
    if (b.passed && !c.passed) regressions.push(c.id);
    if (scoreDelta > 0) improvements.push(c.id);
  }

  const baseTotal = rows.reduce((s, r) => s + r.baseScore, 0);
  const candTotal = rows.reduce((s, r) => s + r.candScore, 0);
  const totalDelta = Number((candTotal - baseTotal).toFixed(2));
  const accepted = regressions.length === 0 && (totalDelta > 0 || (totalDelta === 0 && rows.reduce((s, r) => s + r.toolDelta, 0) < 0));
  return {
    baseTotal,
    candTotal,
    totalDelta,
    regressions,
    improvements,
    accepted,
    rows,
  };
}

export function formatLiveScorecard(scorecard) {
  const results = scorecard.results ?? [];
  const totalScore = Number(results.reduce((s, r) => s + r.score, 0).toFixed(2));
  const totalMax = results.reduce((s, r) => s + r.maxScore, 0);
  const totalTokens = results.reduce((s, r) => s + (r.metrics?.usage?.totalTokens ?? 0), 0);
  const totalTools = results.reduce((s, r) => s + (r.metrics?.toolCallCount ?? 0), 0);
  const totalSteps = results.reduce((s, r) => s + (r.metrics?.modelSteps ?? 0), 0);

  const lines = [
    `# Concierge Live Evaluation Scorecard (${scorecard.host})`,
    '',
    `- **Timestamp:** ${scorecard.timestamp}`,
    `- **Host:** \`${scorecard.host}\` | **Suite:** \`${scorecard.suite}\`${scorecard.model ? ` | **Model:** \`${scorecard.model}\`` : ''}`,
    `- **Aggregate Score:** ${totalScore}/${totalMax} (${results.filter(r => r.passed).length}/${results.length} passed)`,
    `- **Telemetry Totals:** ${totalSteps} model steps, ${totalTools} tool calls, ${totalTokens.toLocaleString('en-US')} total tokens`,
    '',
    '## Case Results',
    '',
    '| Case | Suite | Pass | Score | Dur(s) | Steps | Tools | Tokens | Skills Loaded | Signatures | Failures |',
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |',
  ];

  for (const r of results) {
    const m = r.metrics ?? {};
    const skills = (m.skillsLoaded ?? []).map(s => s.replace(/^skills\//, '')).join(', ') || '-';
    const sigs = (r.signatures ?? []).join(', ') || '-';
    const fails = (r.failures ?? []).join(' ; ').replace(/\|/g, '/') || 'none';
    const tok = m.usage?.totalTokens ?? 0;
    lines.push(
      `| \`${r.id}\` | ${r.suite} | ${r.passed ? 'PASS' : 'FAIL'} | ${r.score}/${r.maxScore} | ${m.durationSeconds ?? 0} | ${m.modelSteps ?? 0} | ${m.toolCallCount ?? 0} | ${tok} | ${skills} | ${sigs} | ${fails} |`,
    );
  }

  if (Object.keys(scorecard.aggregated?.counts ?? {}).length > 0) {
    lines.push('', '## Aggregated Failure Signatures', '');
    for (const [sig, count] of Object.entries(scorecard.aggregated.counts).sort((a, b) => b[1] - a[1])) {
      lines.push(`- \`${sig}\`: ${count} (${(scorecard.aggregated.byCase[sig] ?? []).join(', ')})`);
    }
  }

  if (scorecard.comparison) {
    const cmp = scorecard.comparison;
    lines.push(
      '',
      '## Comparison vs. Baseline',
      '',
      `- **Score Delta:** ${cmp.baseTotal} -> ${cmp.candTotal} (${cmp.totalDelta >= 0 ? '+' : ''}${cmp.totalDelta})`,
      `- **Regressions:** ${cmp.regressions.length ? cmp.regressions.join(', ') : 'none'}`,
      `- **Gate Decision:** ${cmp.accepted ? 'ACCEPT' : 'REJECT'}`,
      '',
      '| Case | Base | Cand | Score Δ | Steps Δ | Tools Δ | Tokens Δ |',
      '| --- | --- | --- | --- | --- | --- | --- |',
    );
    for (const row of cmp.rows) {
      const fmt = n => `${n > 0 ? '+' : ''}${n}`;
      lines.push(`| \`${row.id}\` | ${row.baseScore} | ${row.candScore} | ${fmt(row.scoreDelta)} | ${fmt(row.stepDelta)} | ${fmt(row.toolDelta)} | ${fmt(row.tokenDelta)} |`);
    }
  }

  return lines.join('\n') + '\n';
}

async function runWithConcurrency(items, limit, worker) {
  const results = new Array(items.length);
  let cursor = 0;
  async function next() {
    while (cursor < items.length) {
      const idx = cursor++;
      results[idx] = await worker(items[idx], idx);
    }
  }
  const runners = Array.from({ length: Math.min(limit, items.length) }, () => next());
  await Promise.all(runners);
  return results;
}

export async function runLiveHarness(opts) {
  const cases = selectCases(opts);

  if (!commandAvailable(opts.host)) {
    return {
      host: opts.host,
      suite: opts.suite,
      skipped: true,
      passed: true,
      message: `SKIP: "${opts.host}" CLI binary is not installed on PATH; live evaluation skipped.`,
    };
  }

  if (opts.dryRun) {
    const probes = await runWithConcurrency(cases, opts.concurrency, item => runSingleCase(item, opts, null));
    return {
      host: opts.host,
      suite: opts.suite,
      dryRun: true,
      passed: true,
      binaryAvailable: true,
      cases: probes,
    };
  }

  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const outDir = path.join(LIVE_RAW_DIR, `${timestamp}-${opts.host}`);
  await mkdir(outDir, { recursive: true });

  const results = await runWithConcurrency(cases, opts.concurrency, item => runSingleCase(item, opts, outDir));
  const aggregated = aggregateLiveSignatures(results);
  const scorecard = {
    host: opts.host,
    suite: opts.suite,
    model: opts.model,
    effort: opts.effort,
    timestamp,
    outDir,
    passed: results.every(r => r.passed),
    totalScore: Number(results.reduce((s, r) => s + r.score, 0).toFixed(2)),
    totalMax: results.reduce((s, r) => s + r.maxScore, 0),
    passedCount: results.filter(r => r.passed).length,
    totalCount: results.length,
    results,
    aggregated,
    comparison: null,
  };

  if (opts.comparePath) {
    const prior = JSON.parse(await readFile(path.resolve(opts.comparePath), 'utf8'));
    scorecard.comparison = compareScorecards(prior, scorecard);
  }

  await writeFile(path.join(outDir, 'scorecard.json'), JSON.stringify(scorecard, null, 2) + '\n', 'utf8');
  await writeFile(path.join(outDir, 'scorecard.md'), formatLiveScorecard(scorecard), 'utf8');
  return scorecard;
}

function usageText() {
  return [
    'Usage: node scripts/eval-live.mjs --host <agy|copilot> [options]',
    '',
    'Options:',
    '  --host <agy|copilot>     Target CLI host (required)',
    '  --suite <core|sops|all>  Evaluation suite (default: core)',
    '  --case <id>              Run a single case by id',
    '  --model <name>           Optional model override passed to host CLI',
    '  --effort <level>         Optional reasoning effort override',
    '  --timeout-ms <ms>        Per-case timeout in ms (default: 360000)',
    '  --max-ai-credits <n>     Copilot CLI credit cap per trial',
    '  --concurrency <1..4>     Parallel trials (default: 2)',
    '  --compare <file>         Compare results against a prior scorecard.json',
    '  --dry-run                Stage sandboxes and print exact CLI invocations without calling models',
    '  --help                   Show this help message',
  ].join('\n') + '\n';
}

export async function runCli(args, { write = text => process.stdout.write(text) } = {}) {
  const opts = parseLiveArgs(args);
  if (opts.help) {
    write(usageText());
    return 0;
  }
  const summary = await runLiveHarness(opts);
  write(JSON.stringify(summary, null, 2) + '\n');
  return summary.skipped || summary.passed ? 0 : 1;
}

function isEntrypoint(url, argv1 = process.argv[1]) {
  if (!argv1) return false;
  try { return realpathSync(fileURLToPath(url)) === realpathSync(path.resolve(argv1)); }
  catch { return fileURLToPath(url) === path.resolve(argv1); }
}

if (isEntrypoint(import.meta.url)) {
  runCli(process.argv.slice(2))
    .then(code => { process.exitCode = code; })
    .catch(error => {
      process.stderr.write(`Live eval failed: ${error.message}\n`);
      process.exitCode = 1;
    });
}
