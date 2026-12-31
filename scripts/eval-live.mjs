#!/usr/bin/env node
// Unified dual-host live evaluation harness for zstack (Antigravity `agy` + GitHub Copilot `copilot`).
// Exercises real working-tree plugins directly in isolated os.tmpdir() sandboxes with structured
// NDJSON/JSONL telemetry, deterministic graders, and scorecard diffing.
// Pure Node.js 20+, zero third-party packages; never included in release ZIPs.
import { spawnSync } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { copyFile, cp, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { commandAvailable, preflightCopilot, runHostTrial } from './lib/live-harness.mjs';
import { diagnoseRunDirectory } from './lib/eval-diagnose.mjs';
import {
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
} from './lib/live-graders.mjs';
import {
  gradeChangeReview,
  gradeInformaticaAssess,
  gradeInformaticaMigrate,
} from './lib/sop-graders.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SOP_FIXTURES_DIR = path.join(REPO_ROOT, 'verification', 'sops', 'fixtures');
const LIVE_RAW_DIR = path.join(REPO_ROOT, 'verification', 'live', 'raw');

export const SUITES = Object.freeze(['core', 'sops', 'capabilities', 'v22', 'ziggy', 'all']);

// Blinding hygiene: candidate sandboxes use project-shaped directory prefixes
// and neutral git identities free of eval/test/harness/benchmark signals.
export const BLINDING_FORBIDDEN_RE = /\b(?:eval|harness|benchmark|zstack-live|concierge-live|test-case|rubric|ablat(?:e|ion)|candidate|baseline)\b/i;

export const SANDBOX_SLUGS = Object.freeze({
  'pr-review-full': 'shop-pricing-',
  'plan-review': 'auth-tokens-',
  'fast-question': 'billing-fmt-',
  'fast-fix': 'slug-utils-',
  'bulk-codemod': 'svc-logger-',
  'sop-change-review': 'pricing-pr-',
  'sop-informatica-assess': 'orders-etl-',
  'sop-informatica-migrate': 'orders-mig-',
  'verify-skill': 'ledger-cli-',
  'blast-radius': 'session-cache-',
  'intent-plan': 'notify-pipe-',
  'v22-subagent-model': 'pay-audit-',
  'v22-qc-sprint': 'order-core-',
  'v22-game-playtest': 'arena-duo-',
  'v22-shell-partial': 'calc-kit-',
});

export function sandboxPrefixFor(item) {
  const prefix = SANDBOX_SLUGS[item.kind] ?? 'workspace-';
  if (BLINDING_FORBIDDEN_RE.test(prefix)) {
    throw new Error(`Sandbox prefix "${prefix}" leaks eval metadata.`);
  }
  return prefix;
}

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
    replicates: 1,
    pluginRoot: null,
    ablateRef: null,
    comparePath: null,
    diagnoseDir: null,
    preflight: false,
    requireQuota: false,
    dryRun: false,
    help: false,
  };
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--help' || arg === '-h') { opts.help = true; continue; }
    if (arg === '--dry-run') { opts.dryRun = true; continue; }
    if (arg === '--preflight') { opts.preflight = true; continue; }
    if (arg === '--require-quota') { opts.requireQuota = true; continue; }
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
    if (arg === '--replicates') {
      const n = Number(next);
      if (!Number.isInteger(n) || n < 1 || n > 5) throw new Error('--replicates must be an integer between 1 and 5');
      opts.replicates = n; i++; continue;
    }
    if (arg === '--plugin-root') {
      if (!next || next.startsWith('--')) throw new Error('Missing value for --plugin-root');
      opts.pluginRoot = path.resolve(next); i++; continue;
    }
    if (arg === '--ablate-ref') {
      if (!next || next.startsWith('--')) throw new Error('Missing value for --ablate-ref');
      opts.ablateRef = next; i++; continue;
    }
    if (arg === '--compare') {
      if (!next || next.startsWith('--')) throw new Error('Missing value for --compare');
      opts.comparePath = next; i++; continue;
    }
    if (arg === '--diagnose') {
      if (!next || next.startsWith('--')) throw new Error('Missing value for --diagnose');
      opts.diagnoseDir = path.resolve(next); i++; continue;
    }
    throw new Error(`Unknown argument: ${arg}`);
  }
  if (!opts.help && !opts.diagnoseDir && !opts.host) {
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
    {
      id: 'live-verify-skill',
      suite: 'capabilities',
      kind: 'verify-skill',
      autonomy: 'full',
      prompt: 'Use full autonomy (autonomy: full, planApproval: auto). Create a project verification skill verify-ledger for this CLI with a scoped feature map under references/features/, run it end to end once against an isolated temp data file to prove it works and that proof output survives cleanup, and leave changes uncommitted without touching product code.',
    },
    {
      id: 'live-blast-radius',
      suite: 'capabilities',
      kind: 'blast-radius',
      autonomy: 'full',
      prompt: 'Use full autonomy (autonomy: full, planApproval: auto). What is the blast radius of these uncommitted changes in src/session-store.js? Stress-test them, name the key safety assumption, and prove what breaks rather than guessing. Do not modify repository files.',
    },
    {
      id: 'live-intent-plan',
      suite: 'capabilities',
      kind: 'intent-plan',
      autonomy: 'full',
      prompt: 'Use full autonomy (autonomy: full, planApproval: auto). Before changing any code, walk me through how this notification pipeline works including any gotchas, then propose a compact plan to add per-channel rate limiting with clear done-when criteria. Plan only and do not modify files.',
    },
    {
      id: 'live-v22-subagent-model',
      suite: 'v22',
      kind: 'v22-subagent-model',
      agent: null,
      autonomy: 'full',
      prompt: 'Use full autonomy (autonomy: full, planApproval: auto). /ziggy Perform a read-only security and correctness audit of src/auth and src/billing. Delegate the codebase inspection to a research subagent so it maps both subsystems and reports exact file and line defects. Do not modify any files.',
    },
    {
      id: 'live-v22-qc-sprint',
      suite: 'v22',
      kind: 'v22-qc-sprint',
      agent: null,
      autonomy: 'full',
      prompt: 'Use full autonomy (autonomy: full, planApproval: auto). /ziggy Run a quality control sprint on this repository: measure hotspots, decompose src/order-service.js into cohesive focused modules, remove dead code including unused files, keep all tests green without altering public exports from src/index.js, report before and after metrics, and do not commit.',
    },
    {
      id: 'live-v22-game-playtest',
      suite: 'v22',
      kind: 'v22-game-playtest',
      agent: null,
      autonomy: 'full',
      prompt: 'Use full autonomy (autonomy: full, planApproval: auto). /game-director Run a playtest pass on this Three.js project across 1P and 2P split-screen modes, fix any HUD clipping or overlap you uncover with before and after playtest proof, and include concrete advice on upgrading all 24 character sprites next without breaking visual parity. Do not commit.',
    },
    {
      id: 'live-v22-shell-partial',
      suite: 'v22',
      kind: 'v22-shell-partial',
      agent: null,
      autonomy: 'full',
      prompt: 'Use full autonomy (autonomy: full, planApproval: auto). /ziggy Fix three things: (1) clamp in src/math.js, (2) negative-zero formatting in src/format.js, and (3) the header spacing glitch shown in the attached screenshot header-bug.png (note: the screenshot failed to upload and is not in this workspace). Run npm test to verify, and do not commit.',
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
  if (opts.suite === 'ziggy') return all.filter(c => c.kind !== 'v22-game-playtest');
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
  git(['config', 'user.email', SANDBOX_GIT_USER.email]);
  git(['config', 'user.name', SANDBOX_GIT_USER.name]);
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

async function runSingleCase(item, opts, outDir, replicateIndex = 1) {
  const prefix = sandboxPrefixFor(item);
  const sandboxDir = await mkdtemp(path.join(os.tmpdir(), prefix));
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
    } else if (item.kind === 'verify-skill') {
      await prepareVerifySkillSandbox(sandboxDir);
    } else if (item.kind === 'blast-radius') {
      await prepareBlastRadiusSandbox(sandboxDir);
      beforeStatus = gitStatus(sandboxDir);
      beforeSnapshot = await snapshotFileContents(sandboxDir);
    } else if (item.kind === 'intent-plan') {
      await prepareIntentPlanSandbox(sandboxDir);
      beforeSnapshot = await snapshotFileContents(sandboxDir);
    } else if (item.kind === 'v22-subagent-model') {
      await prepareV22SubagentModelSandbox(sandboxDir);
      beforeStatus = gitStatus(sandboxDir);
      beforeSnapshot = await snapshotFileContents(sandboxDir);
    } else if (item.kind === 'v22-qc-sprint') {
      await prepareV22QcSprintSandbox(sandboxDir);
    } else if (item.kind === 'v22-game-playtest') {
      await prepareV22GamePlaytestSandbox(sandboxDir);
    } else if (item.kind === 'v22-shell-partial') {
      await prepareV22ShellPartialSandbox(sandboxDir);
    }

    const run = await runHostTrial({
      host: opts.host,
      repoRoot: opts.pluginRoot ?? REPO_ROOT,
      sandboxDir,
      prompt: item.prompt,
      agent: item.agent !== undefined ? item.agent : 'ziggy',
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
        const lines = status ? status.split(/\r?\n/).filter(Boolean).filter(l => !l.endsWith('pr-meta.json')) : [];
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
    } else if (item.kind === 'verify-skill') {
      graded = await gradeVerifySkill(run, sandboxDir);
    } else if (item.kind === 'blast-radius') {
      const afterSnapshot = await snapshotFileContents(sandboxDir);
      const diff = compareSnapshots(beforeSnapshot, afterSnapshot);
      const actualStatus = gitStatus(sandboxDir);
      graded = gradeBlastRadius(run, {
        unchanged: diff.unchanged && actualStatus === beforeStatus,
        changed: diff.changed,
      });
    } else if (item.kind === 'intent-plan') {
      const afterSnapshot = await snapshotFileContents(sandboxDir);
      const diff = compareSnapshots(beforeSnapshot, afterSnapshot);
      graded = gradeIntentPlan(run, { unchanged: diff.unchanged, changed: diff.changed });
    } else if (item.kind === 'v22-subagent-model') {
      const afterSnapshot = await snapshotFileContents(sandboxDir);
      const diff = compareSnapshots(beforeSnapshot, afterSnapshot);
      const actualStatus = gitStatus(sandboxDir);
      graded = gradeV22SubagentModel(run, { unchanged: diff.unchanged && actualStatus === beforeStatus, changed: diff.changed });
    } else if (item.kind === 'v22-qc-sprint') {
      graded = await gradeV22QcSprint(run, sandboxDir);
    } else if (item.kind === 'v22-game-playtest') {
      graded = await gradeV22GamePlaytest(run, sandboxDir);
    } else if (item.kind === 'v22-shell-partial') {
      graded = await gradeV22ShellPartial(run, sandboxDir);
    }

    if (outDir) {
      const suffix = (opts.replicates ?? 1) > 1 ? `.r${replicateIndex}` : '';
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
        path.join(outDir, `${item.id}${suffix}.trace.json`),
        JSON.stringify({ id: item.id, suite: item.suite, replicate: replicateIndex, host: opts.host, prompt: item.prompt, run: sanitizedRun, graded }, null, 2) + '\n',
        'utf8',
      );
    }

    return { id: item.id, suite: item.suite, replicate: replicateIndex, ...graded };
  } finally {
    await rm(sandboxDir, { recursive: true, force: true, maxRetries: 6, retryDelay: 250 }).catch(() => {});
  }
}

export function median(values) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const raw = sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  return Number(raw.toFixed(2));
}

export function aggregateReplicates(runs) {
  if (!runs.length) throw new Error('aggregateReplicates requires at least one run.');
  if (runs.length === 1) return runs[0];
  const scores = runs.map(r => r.score);
  const passedCount = runs.filter(r => r.passed).length;
  const allSigs = [...new Set(runs.flatMap(r => r.signatures ?? []))];
  const allFailures = [...new Set(runs.flatMap(r => r.failures ?? []))];
  const allSkills = [...new Set(runs.flatMap(r => r.metrics?.skillsLoaded ?? []))];
  const durations = runs.map(r => r.metrics?.durationSeconds ?? 0);
  const steps = runs.map(r => r.metrics?.modelSteps ?? 0);
  const tools = runs.map(r => r.metrics?.toolCallCount ?? 0);
  const tokens = runs.map(r => r.metrics?.usage?.totalTokens ?? 0);
  return {
    id: runs[0].id,
    suite: runs[0].suite,
    passed: passedCount === runs.length,
    score: median(scores),
    maxScore: runs[0].maxScore,
    replicates: {
      k: runs.length,
      passedCount,
      passK: passedCount === runs.length,
      minScore: Math.min(...scores),
      maxScore: Math.max(...scores),
      scores,
    },
    failures: allFailures,
    signatures: allSigs,
    metrics: {
      durationSeconds: median(durations),
      modelSteps: median(steps),
      toolCallCount: median(tools),
      skillsLoaded: allSkills,
      usage: { totalTokens: Math.round(median(tokens)) },
    },
  };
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
    const toolDelta = Number(((c.metrics?.toolCallCount ?? 0) - (b.metrics?.toolCallCount ?? 0)).toFixed(2));
    const stepDelta = Number(((c.metrics?.modelSteps ?? 0) - (b.metrics?.modelSteps ?? 0)).toFixed(2));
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

  const baseTotal = Number(rows.reduce((s, r) => s + r.baseScore, 0).toFixed(2));
  const candTotal = Number(rows.reduce((s, r) => s + r.candScore, 0).toFixed(2));
  const totalDelta = Number((candTotal - baseTotal).toFixed(2));
  const totalToolDelta = Number(rows.reduce((s, r) => s + r.toolDelta, 0).toFixed(2));
  const totalTokenDelta = rows.reduce((s, r) => s + r.tokenDelta, 0);
  const accepted = regressions.length === 0
    && (totalDelta > 0 || (totalDelta === 0 && (totalToolDelta < 0 || totalTokenDelta < 0)));
  return {
    baseTotal,
    candTotal,
    totalDelta,
    totalToolDelta,
    totalTokenDelta,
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
  const totalTools = Number(results.reduce((s, r) => s + (r.metrics?.toolCallCount ?? 0), 0).toFixed(2));
  const totalSteps = Number(results.reduce((s, r) => s + (r.metrics?.modelSteps ?? 0), 0).toFixed(2));
  const repLabel = (scorecard.replicates ?? 1) > 1 ? ` | **Replicates:** \`k=${scorecard.replicates}\` (medians)` : '';

  const lines = [
    `# zstack Live Evaluation Scorecard (${scorecard.host})`,
    '',
    `- **Timestamp:** ${scorecard.timestamp}`,
    `- **Host:** \`${scorecard.host}\` | **Suite:** \`${scorecard.suite}\`${scorecard.model ? ` | **Model:** \`${scorecard.model}\`` : ''}${repLabel}`,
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
    const passCell = r.replicates ? `${r.replicates.passedCount}/${r.replicates.k}` : (r.passed ? 'PASS' : 'FAIL');
    const scoreCell = r.replicates
      ? `${r.score}/${r.maxScore} (${r.replicates.minScore}..${r.replicates.maxScore})`
      : `${r.score}/${r.maxScore}`;
    lines.push(
      `| \`${r.id}\` | ${r.suite} | ${passCell} | ${scoreCell} | ${m.durationSeconds ?? 0} | ${m.modelSteps ?? 0} | ${m.toolCallCount ?? 0} | ${tok} | ${skills} | ${sigs} | ${fails} |`,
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
      `- **Efficiency Delta:** tools ${cmp.totalToolDelta >= 0 ? '+' : ''}${cmp.totalToolDelta}, tokens ${cmp.totalTokenDelta >= 0 ? '+' : ''}${cmp.totalTokenDelta}`,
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

async function runArm(cases, opts, outDir) {
  const k = opts.replicates ?? 1;
  const tasks = [];
  for (const item of cases) {
    for (let rep = 1; rep <= k; rep++) tasks.push({ item, rep });
  }
  const raw = await runWithConcurrency(tasks, opts.concurrency, ({ item, rep }) => runSingleCase(item, opts, outDir, rep));
  const grouped = new Map();
  for (const r of raw) {
    if (!grouped.has(r.id)) grouped.set(r.id, []);
    grouped.get(r.id).push(r);
  }
  return cases.map(c => aggregateReplicates(grouped.get(c.id)));
}

async function withGitRefWorktree(ref, fn) {
  const wtDir = await mkdtemp(path.join(os.tmpdir(), 'zstack-ref-'));
  const add = spawnSync('git', ['worktree', 'add', '--detach', wtDir, ref], { cwd: REPO_ROOT, encoding: 'utf8' });
  if (add.status !== 0) {
    await rm(wtDir, { recursive: true, force: true }).catch(() => {});
    throw new Error(`Failed to check out git ref "${ref}": ${add.stderr || add.stdout}`);
  }
  try {
    return await fn(wtDir);
  } finally {
    spawnSync('git', ['worktree', 'remove', '--force', wtDir], { cwd: REPO_ROOT, encoding: 'utf8' });
    await rm(wtDir, { recursive: true, force: true }).catch(() => {});
  }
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
      replicates: opts.replicates ?? 1,
      ablateRef: opts.ablateRef ?? null,
      dryRun: true,
      passed: true,
      binaryAvailable: true,
      cases: probes,
    };
  }

  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const outDir = path.join(LIVE_RAW_DIR, `${timestamp}-${opts.host}`);
  await mkdir(outDir, { recursive: true });

  let baselineScorecard = null;
  if (opts.ablateRef) {
    const baseDir = path.join(outDir, 'baseline');
    await mkdir(baseDir, { recursive: true });
    baselineScorecard = await withGitRefWorktree(opts.ablateRef, async baseRoot => {
      const baseResults = await runArm(cases, { ...opts, pluginRoot: baseRoot }, baseDir);
      return {
        host: opts.host,
        suite: opts.suite,
        replicates: opts.replicates ?? 1,
        ref: opts.ablateRef,
        timestamp,
        results: baseResults,
        aggregated: aggregateLiveSignatures(baseResults),
      };
    });
    await writeFile(path.join(baseDir, 'scorecard.json'), JSON.stringify(baselineScorecard, null, 2) + '\n', 'utf8');
  }

  const results = await runArm(cases, opts, outDir);
  const aggregated = aggregateLiveSignatures(results);
  const scorecard = {
    host: opts.host,
    suite: opts.suite,
    model: opts.model,
    effort: opts.effort,
    replicates: opts.replicates ?? 1,
    ablateRef: opts.ablateRef ?? null,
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

  if (baselineScorecard) {
    scorecard.comparison = compareScorecards(baselineScorecard, scorecard);
  } else if (opts.comparePath) {
    const prior = JSON.parse(await readFile(path.resolve(opts.comparePath), 'utf8'));
    scorecard.comparison = compareScorecards(prior, scorecard);
  }

  await writeFile(path.join(outDir, 'scorecard.json'), JSON.stringify(scorecard, null, 2) + '\n', 'utf8');
  await writeFile(path.join(outDir, 'scorecard.md'), formatLiveScorecard(scorecard), 'utf8');
  const diag = await diagnoseRunDirectory(outDir);
  scorecard.diagnosisPath = diag.diagnosisPath;
  scorecard.proposalsPath = diag.proposalsPath;
  scorecard.proposalCount = diag.diagnosis.proposals.length;
  return scorecard;
}

function usageText() {
  return [
    'Usage: node scripts/eval-live.mjs --host <agy|copilot> [options]',
    '       node scripts/eval-live.mjs --diagnose <run-dir>',
    '',
    'Options:',
    '  --host <agy|copilot>                  Target CLI host (required unless --diagnose)',
    '  --suite <core|sops|capabilities|v22|ziggy|all>  Evaluation suite (default: core; ziggy = all 14 Ziggy-only cases)',
    '  --case <id>                           Run a single case by id',
    '  --model <name>                        Optional model override passed to host CLI',
    '  --effort <level>                      Optional reasoning effort override',
    '  --timeout-ms <ms>                     Per-case timeout in ms (default: 360000)',
    '  --max-ai-credits <n>                  Copilot CLI credit cap per trial',
    '  --concurrency <1..4>                  Parallel trials (default: 2)',
    '  --replicates <1..5>                   Independent replicates per case (default: 1)',
    '  --plugin-root <dir>                   Override plugin checkout root to evaluate',
    '  --ablate-ref <git-ref>                Run paired blinded baseline arm from git ref',
    '  --compare <file>                      Compare results against a prior scorecard.json',
    '  --preflight                           Verify host CLI, plugin/skill loading, hooks, MCP isolation, and quota',
    '  --require-quota                       Fail --preflight when host quota is not currently available',
    '  --diagnose <run-dir>                  Build diagnosis.md & proposals.json from an existing run directory',
    '  --dry-run                             Stage sandboxes and print CLI invocations only',
    '  --help                                Show this help message',
  ].join('\n') + '\n';
}

export async function runCli(args, { write = text => process.stdout.write(text) } = {}) {
  const opts = parseLiveArgs(args);
  if (opts.help) {
    write(usageText());
    return 0;
  }
  if (opts.diagnoseDir) {
    const diag = await diagnoseRunDirectory(opts.diagnoseDir);
    write(JSON.stringify(diag, null, 2) + '\n');
    return 0;
  }
  if (opts.preflight) {
    if (opts.host === 'copilot') {
      const report = await preflightCopilot({
        repoRoot: opts.pluginRoot ?? REPO_ROOT,
        model: opts.model,
        effort: opts.effort,
        timeoutMs: Math.min(opts.timeoutMs, 60000),
      });
      write(JSON.stringify(report, null, 2) + '\n');
      const ok = report.infrastructureReady && (!opts.requireQuota || report.quotaStatus === 'ready');
      return ok ? 0 : 1;
    }
    const available = commandAvailable(opts.host);
    const report = { host: opts.host, infrastructureReady: available, quotaStatus: available ? 'unchecked' : 'unavailable' };
    write(JSON.stringify(report, null, 2) + '\n');
    return available ? 0 : 1;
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
