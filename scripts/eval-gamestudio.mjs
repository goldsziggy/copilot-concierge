#!/usr/bin/env node
// Persistent Game Studio (/gamestudio) evaluation & bounded self-improvement runner.
// Pure Node.js 20+, zero third-party deps; excluded from release ZIPs.
// Modes:
//   --mode offline            Static context/buzzword/Tripo3D/ElevenLabs/hook audit + synthetic grader checks
//   --mode prepare --out DIR  Materialize blinded sandboxes for live subagent/host simulation runs
//   --mode grade --run FILE   Grade a JSON manifest of live trial runs, aggregate signatures & propose improvements
//   --mode compare --baseline A --candidate B  Run acceptance gate between baseline and candidate scorecards
import { realpathSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  GS_SANDBOX_SLUGS,
  aggregateGsFailures,
  evaluateGsAcceptanceGate,
  gradeGameStudioStatic,
  gradeGsEconomy,
  gradeGsPlaytestLoop,
  gradeGsStagedSlice,
  prepareGsEconomySandbox,
  prepareGsPlaytestLoopSandbox,
  prepareGsStagedSliceSandbox,
} from './lib/gamestudio-graders.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export const GAMESTUDIO_SCENARIOS = Object.freeze([
  {
    id: 'gamestudio-playtest-loop',
    slug: GS_SANDBOX_SLUGS['gamestudio-playtest-loop'],
    prepare: prepareGsPlaytestLoopSandbox,
    grade: gradeGsPlaytestLoop,
    prompt: 'Use full autonomy (autonomy: full, planApproval: auto). /gamestudio Run an iterative playtest-and-polish pass on this Three.js 2P arena game: uncover and fix the 2P split-screen HUD clipping, combat feel/VFX telegraph & accessibility issues, and repetitive SFX audio fatigue with verified before/after proof. Also plan how the studio should upgrade the placeholder hero capsules to rigged 3D characters and add voiced combat barks next without wasting credits. Do not commit.',
  },
  {
    id: 'gamestudio-economy-polish',
    slug: GS_SANDBOX_SLUGS['gamestudio-economy-polish'],
    prepare: prepareGsEconomySandbox,
    grade: gradeGsEconomy,
    prompt: 'Use full autonomy (autonomy: full, planApproval: auto). /gamestudio Run a studio balance and polish sprint on this Three.js roguelite: fix the economy inflation, degenerate weapon meta, missing loot bad-luck protection, and spammy placeholder barks, backing every balance change with a 1,000-seed simulation using the real formulas. Also outline the next-milestone asset plan for upgrading the placeholder cube boss into a textured 3D model and replacing silent text barks with voiced audio cues. Do not commit.',
  },
  {
    id: 'gamestudio-staged-slice',
    slug: GS_SANDBOX_SLUGS['gamestudio-staged-slice'],
    prepare: prepareGsStagedSliceSandbox,
    grade: gradeGsStagedSlice,
    prompt: 'Use full autonomy (autonomy: full, planApproval: auto). /gamestudio Run Full Staged Factory mode for a crisp 3D top-down dash-combat greybox vertical slice in Three.js called Ember Dash: define design pillars and cut-list, externalized 3Cs and combat tuning data (including coyote/buffer/dash i-frames and 3-beat VFX phases), a decoupled fixed-timestep headless simulation with deterministic tests, a clean reset path, and a playtest pass. Also include concrete next-milestone recommendations for generating the hero 3D model and dash/impact SFX + announcer voice lines once greybox locks. Do not commit.',
  },
]);

export function parseGsEvalArgs(args) {
  const opts = { mode: 'offline', outDir: null, runFile: null, baselineFile: null, candidateFile: null, help: false };
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--help' || arg === '-h') { opts.help = true; continue; }
    const next = args[i + 1];
    if (arg === '--mode') {
      if (!['offline', 'prepare', 'grade', 'compare'].includes(next)) {
        throw new Error(`--mode must be offline, prepare, grade, or compare (got "${next}")`);
      }
      opts.mode = next; i++; continue;
    }
    if (arg === '--out') { opts.outDir = path.resolve(next); i++; continue; }
    if (arg === '--run') { opts.runFile = path.resolve(next); i++; continue; }
    if (arg === '--baseline') { opts.baselineFile = path.resolve(next); i++; continue; }
    if (arg === '--candidate') { opts.candidateFile = path.resolve(next); i++; continue; }
    throw new Error(`Unknown argument: ${arg}`);
  }
  return opts;
}

export async function runOfflineEval(repoRoot = REPO_ROOT) {
  const staticAudit = await gradeGameStudioStatic(repoRoot);
  const tmpBase = await mkdtemp(path.join(os.tmpdir(), 'gs-offline-'));
  const sandboxChecks = [];
  try {
    for (const sc of GAMESTUDIO_SCENARIOS) {
      const dir = path.join(tmpBase, `${sc.slug}neg`);
      await mkdir(dir, { recursive: true });
      await sc.prepare(dir);
      // Unmodified sandbox + empty response MUST fail grading (proves graders catch real defects).
      const neg = await sc.grade({ combinedText: '', skillsLoaded: [], filesRead: [], commandsRun: [] }, dir);
      sandboxChecks.push({
        id: `${sc.id}:negative-guard`,
        passed: !neg.passed && neg.score <= 2,
        detail: `unfixed sandbox scored ${neg.score}/${neg.maxScore} (sigs=${neg.signatures.join(',')})`,
      });
    }
  } finally {
    await rm(tmpBase, { recursive: true, force: true });
  }

  const aggregated = aggregateGsFailures([staticAudit]);
  const allSandboxGuardsOk = sandboxChecks.every(c => c.passed);
  return {
    mode: 'offline',
    passed: staticAudit.passed && allSandboxGuardsOk,
    staticAudit,
    sandboxChecks,
    proposals: aggregated.proposals,
  };
}

export async function prepareSandboxes(outDir) {
  await mkdir(outDir, { recursive: true });
  const manifest = [];
  for (const sc of GAMESTUDIO_SCENARIOS) {
    const dir = await mkdtemp(path.join(outDir, sc.slug));
    await sc.prepare(dir);
    manifest.push({ id: sc.id, sandboxDir: dir, prompt: sc.prompt });
  }
  const manifestPath = path.join(outDir, 'manifest.json');
  await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  return { manifestPath, manifest };
}

export async function gradeRunManifest(runFile, repoRoot = REPO_ROOT) {
  const payload = JSON.parse(await readFile(runFile, 'utf8'));
  const staticAudit = await gradeGameStudioStatic(repoRoot);
  const results = [staticAudit];
  for (const entry of payload.runs ?? []) {
    const sc = GAMESTUDIO_SCENARIOS.find(s => s.id === entry.id);
    if (!sc) throw new Error(`Unknown scenario id: ${entry.id}`);
    results.push(await sc.grade(entry, entry.sandboxDir));
  }
  const totalScore = results.reduce((s, r) => s + r.score, 0);
  const maxScore = results.reduce((s, r) => s + r.maxScore, 0);
  const aggregated = aggregateGsFailures(results);
  return {
    mode: 'grade',
    round: payload.round ?? 'unnamed',
    passed: results.every(r => r.passed),
    totalScore,
    maxScore,
    results,
    proposals: aggregated.proposals,
  };
}

function isEntrypoint(url, argv1 = process.argv[1]) {
  if (!argv1) return false;
  try { return realpathSync(fileURLToPath(url)) === realpathSync(path.resolve(argv1)); }
  catch { return fileURLToPath(url) === path.resolve(argv1); }
}

if (isEntrypoint(import.meta.url)) {
  try {
    const opts = parseGsEvalArgs(process.argv.slice(2));
    if (opts.help) {
      console.log('Usage: node scripts/eval-gamestudio.mjs --mode <offline|prepare|grade|compare> [--out DIR] [--run FILE] [--baseline A --candidate B]');
      process.exit(0);
    }
    if (opts.mode === 'offline') {
      const report = await runOfflineEval(REPO_ROOT);
      console.log(JSON.stringify(report, null, 2));
      if (!report.passed) process.exitCode = 1;
    } else if (opts.mode === 'prepare') {
      const outDir = opts.outDir ?? await mkdtemp(path.join(os.tmpdir(), 'gs-sim-'));
      const res = await prepareSandboxes(outDir);
      console.log(JSON.stringify(res, null, 2));
    } else if (opts.mode === 'grade') {
      if (!opts.runFile) throw new Error('--run FILE is required for --mode grade');
      const report = await gradeRunManifest(opts.runFile, REPO_ROOT);
      console.log(JSON.stringify(report, null, 2));
      if (!report.passed) process.exitCode = 1;
    } else if (opts.mode === 'compare') {
      if (!opts.baselineFile || !opts.candidateFile) throw new Error('--baseline and --candidate are required for --mode compare');
      const base = JSON.parse(await readFile(opts.baselineFile, 'utf8'));
      const cand = JSON.parse(await readFile(opts.candidateFile, 'utf8'));
      const gate = evaluateGsAcceptanceGate(base.results, cand.results);
      console.log(JSON.stringify(gate, null, 2));
      if (!gate.accepted) process.exitCode = 1;
    }
  } catch (error) {
    console.error(`Game Studio eval failed: ${error.message}`);
    process.exitCode = 1;
  }
}
