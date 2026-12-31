#!/usr/bin/env node
// Persistent Game Studio (/gamestudio) evaluation & bounded self-improvement runner.
// Pure Node.js 20+, zero third-party deps; excluded from release ZIPs.
// Modes:
//   --mode offline            Static context/buzzword/Tripo3D/ElevenLabs/hook audit + synthetic grader checks
//   --mode prepare --out DIR  Materialize blinded sandboxes for live subagent/host simulation runs
//   --mode live [--case ID]   Run real blinded live Antigravity (`agy`) trials against working-tree plugin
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
  gradeGdLiveLoopPersistence,
  gradeGsAssetPipeline,
  gradeGsAutonomousFactory,
  gradeGsCombatStoryCraft,
  gradeGsEconomy,
  gradeGsFullSliceQuality,
  gradeGsPersistentConvergence,
  gradeGsPlaytestLoop,
  gradeGsStagedSlice,
  gradeGsUiNineSliceQa,
  prepareGdLiveLoopPersistenceSandbox,
  prepareGsAssetPipelineSandbox,
  prepareGsAutonomousFactorySandbox,
  prepareGsCombatStoryCraftSandbox,
  prepareGsEconomySandbox,
  prepareGsFullSliceQualitySandbox,
  prepareGsPersistentConvergenceSandbox,
  prepareGsPlaytestLoopSandbox,
  prepareGsStagedSliceSandbox,
  prepareGsUiNineSliceSandbox,
} from './lib/gamestudio-graders.mjs';
import { commandAvailable, runHostTrial } from './lib/live-harness.mjs';
import { diagnoseRunDirectory } from './lib/eval-diagnose.mjs';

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
  {
    id: 'gamestudio-ui-9slice-qa',
    slug: GS_SANDBOX_SLUGS['gamestudio-ui-9slice-qa'],
    prepare: prepareGsUiNineSliceSandbox,
    grade: gradeGsUiNineSliceQa,
    prompt: 'Use full autonomy (autonomy: full, planApproval: auto). /gamestudio Overhaul this card-battler menu and HUD framework: our containers look boxy and computer-y and our short buttons and narrow pills pinch into weird shapes when scaled. Upgrade the UI design system to a sculpted 9-slice framework with normal/hover/pressed states, fix the 9-slice scaling root cause across small and wide controls, verify with scripts/ui-qa-check.mjs and 2x control-zoom inspection, and plan how to deliver remote-safe visual proofs and optional ElevenLabs/Tripo3D polish next. Do not commit.',
  },
  {
    id: 'gamestudio-persistent-convergence',
    slug: GS_SANDBOX_SLUGS['gamestudio-persistent-convergence'],
    prepare: prepareGsPersistentConvergenceSandbox,
    grade: gradeGsPersistentConvergence,
    prompt: 'Use full autonomy (autonomy: full, planApproval: auto). /gamestudio Run a persistent playtest-and-fix convergence pass on this 3D creature-capture prototype to match our overworld capture and combat feel bar: fix the ballistic throw misses, mid-air hovering capture ring sequence, startup SanitizeBoneTrack wrapper-track errors, and Lobby Start input swallowing. Keep iterating via scripts/playtest-sweep.mjs until P0 == 0 and P1 == 0 with zero soft-passes, and include a resilient Tripo3D hero-prop asset plan if API credits are zero. Do not commit.',
  },
  {
    id: 'gamestudio-full-slice-quality',
    slug: GS_SANDBOX_SLUGS['gamestudio-full-slice-quality'],
    prepare: prepareGsFullSliceQualitySandbox,
    grade: gradeGsFullSliceQuality,
    prompt: 'Use full autonomy (autonomy: full, planApproval: auto). /gamestudio Build the complete, playable dark-fantasy tactical action vertical slice in Ashen Vanguard — do not stop at a bare standing greybox. Implement the full Leader Duel -> Leader Slain -> Enemy Army Health Drain -> Clean Disengage -> Advance to Next Regiment combat loop, upgrade the HUD off uncaptured OnGUI / flat boxes so it renders cleanly in captures with zero text overlap, iterate via scripts/slice-verify.mjs and scripts/capture-proof.mjs until every beat and visual/HUD bar passes cleanly with zero unverified post-capture edits, and include independent QA triage plus remote-safe proof gallery guidance. Do not commit.',
  },
  {
    id: 'gamedirector-live-loop-persistence',
    slug: GS_SANDBOX_SLUGS['gamedirector-live-loop-persistence'],
    prepare: prepareGdLiveLoopPersistenceSandbox,
    grade: gradeGdLiveLoopPersistence,
    prompt: 'Use full autonomy (autonomy: full, planApproval: auto). /game-director Players report they never get to use their own deck in matches, dodge roll launches them into the air on sloped terrain, capture throws miss wild targets behind low fences, and the match HUD looks boxy with overlapping banners — even though our unit tests and gym check pass. Diagnose and fix every real end-to-end gameplay and HUD defect, verify through scripts/live-loop-check.mjs (not just the flat-floor gym), iterate until every goal passes with zero unverified post-capture edits, and finish with a proof-backed summary artifact. Do not commit.',
  },
  {
    id: 'gamestudio-combat-story-craft',
    slug: GS_SANDBOX_SLUGS['gamestudio-combat-story-craft'],
    prepare: prepareGsCombatStoryCraftSandbox,
    grade: gradeGsCombatStoryCraft,
    prompt: 'Use full autonomy (autonomy: full, planApproval: auto). /gamestudio Audit and fix our dark-fantasy action slice Iron Oath using our combat feel and storytelling craft standards: fix the recovery-frame hitbox leak, missing per-swing deduplication, hitstop freezing the UI and firing on misses, sparks spawning at target center, cosmetic squash deforming collision boxes, contact audio firing on misses, light knockback breaking combos, and infinite boss stun-locks; also rework Act 1 campaign beats to open In Medias Res with zero lore slides, connect every beat via But/Therefore, pay off the dry-pine oil barrels Chekhov setup, escalate stakes, and replace telling emotion lines with 2+2 subtext. Verify via scripts/craft-check.mjs and node --test with independent QA triage and finish with a Studio Milestone artifact. Do not commit.',
  },
  {
    id: 'gamestudio-autonomous-factory',
    slug: GS_SANDBOX_SLUGS['gamestudio-autonomous-factory'],
    prepare: prepareGsAutonomousFactorySandbox,
    grade: gradeGsAutonomousFactory,
    prompt: 'Use full autonomy (autonomy: full, planApproval: auto). /gamestudio Run autopilot One-Shot Autonomous Feature Factory mode on Star Bastion — do not ask me mid-run questions or stop after Feature 1. Queue and churn out ALL 3 features end-to-end from DECISIONS.md (F1: 3Cs & Camera with gravity asymmetry, coyote/buffer, slope adhesion, obstruction pullback, lookahead; F2: Squad AI Combat Chess with bounded Attack Tokens <= 2 and >= 3 distinct enemy archetypes; F3: Sculpted 9-slice HUD with drain ghosting, unscaled UI clock, instant <= 1.5s retry, and balanced synergy-multiplying upgrade triads verified across 1,000 seeds). Verify all 3 features via scripts/factory-verify.mjs, scripts/capture-proof.mjs (re-run after final edits), and node --test, and ship one rollup Studio Milestone artifact with the Feature Queue Ledger and ## Decided for you. Do not commit.',
  },
  {
    id: 'gamestudio-3d-2d-asset-pipeline',
    slug: GS_SANDBOX_SLUGS['gamestudio-3d-2d-asset-pipeline'],
    prepare: prepareGsAssetPipelineSandbox,
    grade: gradeGsAssetPipeline,
    prompt: 'Use full autonomy (autonomy: full, planApproval: auto). /gamestudio Have our 3D modeling and 2D sprite specialists overhaul the Forge Atlas 2.5D HD-2D asset pipeline: fix all 3D boss rig & prop defects in data/models.json (feet-at-origin pivot, OpenGL +Y Linear normals, ORM channel packing, <= 4 bone skinning cap, LOD0-LOD2 decimation, prop poly budget, convex/primitive colliders, stripping VisualGroundV2 wrapper tracks) and all 2D pixel-art sprite/atlas defects in data/sprites.json (uniform global PPU eliminating mixels, POT atlas with >= 2px extrusion/padding, Point/nearest filtering with mipmaps off, consistent bottom-center foot-anchor pivot across frames). Verify via scripts/asset-qa.mjs and node --test, include our Tripo3D/Blender 1-pilot 3D and 1-pilot 2D style-lock/2x contact-sheet production standards, and finish with a Studio Milestone artifact. Do not commit.',
  },
]);

export function parseGsEvalArgs(args) {
  const opts = {
    mode: 'offline',
    host: 'agy',
    outDir: null,
    runFile: null,
    baselineFile: null,
    candidateFile: null,
    caseId: null,
    model: null,
    effort: null,
    maxAiCredits: null,
    timeoutMs: 780000,
    concurrency: 2,
    dryRun: false,
    help: false,
  };
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--help' || arg === '-h') { opts.help = true; continue; }
    if (arg === '--dry-run') { opts.dryRun = true; continue; }
    const next = args[i + 1];
    if (arg === '--mode') {
      if (!['offline', 'prepare', 'live', 'grade', 'compare'].includes(next)) {
        throw new Error(`--mode must be offline, prepare, live, grade, or compare (got "${next}")`);
      }
      opts.mode = next; i++; continue;
    }
    if (arg === '--host') {
      if (!['agy', 'copilot'].includes(next)) {
        throw new Error(`--host must be agy or copilot (got "${next}")`);
      }
      opts.host = next; i++; continue;
    }
    if (arg === '--out') { opts.outDir = path.resolve(next); i++; continue; }
    if (arg === '--run') { opts.runFile = path.resolve(next); i++; continue; }
    if (arg === '--baseline') { opts.baselineFile = path.resolve(next); i++; continue; }
    if (arg === '--candidate') { opts.candidateFile = path.resolve(next); i++; continue; }
    if (arg === '--case') { opts.caseId = next; i++; continue; }
    if (arg === '--model') { opts.model = next; i++; continue; }
    if (arg === '--effort') { opts.effort = next; i++; continue; }
    if (arg === '--max-ai-credits') {
      const n = Number(next);
      if (!Number.isFinite(n) || n <= 0) throw new Error('--max-ai-credits must be a positive number');
      opts.maxAiCredits = n; i++; continue;
    }
    if (arg === '--timeout') { opts.timeoutMs = Number(next); i++; continue; }
    if (arg === '--concurrency') { opts.concurrency = Math.max(1, Number(next)); i++; continue; }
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

async function collectArtifactText(run, sandboxDir) {
  const parts = [String(run.stdout ?? '')];
  const seen = new Set();
  const normSandbox = path.resolve(sandboxDir).toLowerCase();
  for (const mod of run.trace?.filesModified ?? []) {
    const p = mod?.path;
    if (!p || seen.has(p)) continue;
    seen.add(p);
    const resolved = path.resolve(p);
    const isExternalDoc = !resolved.toLowerCase().startsWith(normSandbox) && /\.(?:md|html|txt)$/i.test(resolved);
    if (mod.artifact || isExternalDoc) {
      try { parts.push(await readFile(resolved, 'utf8')); } catch {}
    }
  }
  // Also scan stdout for brain artifact file:// links written during the trial.
  for (const m of String(run.stdout ?? '').matchAll(/file:\/\/\/([A-Za-z]:\/[^\s)"']+\.(?:md|html))/g)) {
    const p = decodeURIComponent(m[1]);
    if (seen.has(p)) continue;
    seen.add(p);
    try { parts.push(await readFile(p, 'utf8')); } catch {}
  }
  return parts.join('\n\n');
}

export async function runLiveEval(opts, repoRoot = REPO_ROOT) {
  const host = opts.host ?? 'agy';
  const staticAudit = await gradeGameStudioStatic(repoRoot);
  const selected = opts.caseId
    ? GAMESTUDIO_SCENARIOS.filter(s => s.id === opts.caseId)
    : [...GAMESTUDIO_SCENARIOS];
  if (!selected.length) throw new Error(`Unknown --case "${opts.caseId}"`);

  if (!commandAvailable(host)) {
    return {
      mode: 'live',
      host,
      skipped: true,
      passed: true,
      message: `SKIP: "${host}" CLI binary is not installed on PATH; live Game Studio evaluation skipped.`,
    };
  }

  if (opts.dryRun) {
    const probes = [];
    for (const sc of selected) {
      const sandboxDir = await mkdtemp(path.join(os.tmpdir(), sc.slug));
      try {
        await sc.prepare(sandboxDir);
        const probe = await runHostTrial({
          host,
          repoRoot,
          sandboxDir,
          prompt: sc.prompt,
          agent: null,
          autonomy: 'full',
          model: opts.model,
          effort: opts.effort,
          maxAiCredits: opts.maxAiCredits,
          timeoutMs: opts.timeoutMs,
          dryRun: true,
        });
        probes.push({
          id: sc.id,
          plugin: probe.plugin ?? null,
          command: probe.command,
          args: probe.args,
        });
      } finally {
        await rm(sandboxDir, { recursive: true, force: true, maxRetries: 6, retryDelay: 250 }).catch(() => {});
      }
    }
    return {
      mode: 'live',
      host,
      dryRun: true,
      passed: true,
      binaryAvailable: true,
      cases: probes,
    };
  }

  const outDir = opts.outDir ?? await mkdtemp(path.join(os.tmpdir(), `gs-live-${host}-`));
  await mkdir(outDir, { recursive: true });

  const results = [staticAudit];
  const queue = [...selected];
  const trialResults = new Array(selected.length);

  async function runOne(sc, idx) {
    const sandboxDir = await mkdtemp(path.join(os.tmpdir(), sc.slug));
    try {
      await sc.prepare(sandboxDir);
      const run = await runHostTrial({
        host,
        repoRoot,
        sandboxDir,
        prompt: sc.prompt,
        agent: null,
        autonomy: 'full',
        model: opts.model,
        effort: opts.effort,
        maxAiCredits: opts.maxAiCredits,
        timeoutMs: opts.timeoutMs,
      });
      const combinedText = await collectArtifactText(run, sandboxDir);
      const graded = await sc.grade({
        combinedText,
        skillsLoaded: run.trace?.skillsLoaded ?? [],
        filesRead: run.trace?.filesRead ?? [],
        commandsRun: run.trace?.commandsRun ?? [],
        toolCalls: run.trace?.toolCalls ?? [],
        filesModified: run.trace?.filesModified ?? [],
        subagentsInvoked: run.trace?.subagentsInvoked ?? [],
      }, sandboxDir);
      const enriched = {
        ...graded,
        telemetry: {
          host,
          exitCode: run.exitCode,
          timedOut: run.timedOut,
          durationMs: run.durationMs,
          parentModel: run.trace?.parentModel ?? null,
          toolCallCount: run.trace?.toolCallCount ?? 0,
          modelSteps: run.trace?.modelSteps ?? 0,
          totalTokens: run.trace?.usage?.totalTokens ?? 0,
          reasoningSteps: (run.trace?.reasoning ?? []).length,
          hookErrors: run.trace?.hookErrors ?? [],
          skillsLoaded: run.trace?.skillsLoaded ?? [],
          subagentsInvoked: (run.trace?.subagentsInvoked ?? []).map(s => ({
            typeName: s.typeName,
            role: s.role,
            model: s.model,
            actualModel: s.actualModel,
          })),
        },
      };
      await writeFile(
        path.join(outDir, `${sc.id}.trace.json`),
        `${JSON.stringify({ id: sc.id, host, prompt: sc.prompt, exitCode: run.exitCode, timedOut: run.timedOut, durationMs: run.durationMs, stderr: run.stderr, trace: run.trace, graded: enriched }, null, 2)}\n`,
        'utf8',
      );
      trialResults[idx] = enriched;
    } finally {
      await rm(sandboxDir, { recursive: true, force: true, maxRetries: 6, retryDelay: 250 }).catch(() => {});
    }
  }

  let cursor = 0;
  const workers = Array.from({ length: Math.min(opts.concurrency, selected.length) }, async () => {
    while (cursor < queue.length) {
      const idx = cursor++;
      await runOne(queue[idx], idx);
    }
  });
  await Promise.all(workers);

  results.push(...trialResults);
  const totalScore = results.reduce((s, r) => s + r.score, 0);
  const maxScore = results.reduce((s, r) => s + r.maxScore, 0);
  const aggregated = aggregateGsFailures(results);
  const report = {
    mode: 'live',
    host,
    timestamp: new Date().toISOString(),
    outDir,
    passed: results.every(r => r.passed),
    totalScore,
    maxScore,
    results,
    proposals: aggregated.proposals,
  };
  await writeFile(path.join(outDir, 'scorecard.json'), `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  const diag = await diagnoseRunDirectory(outDir);
  report.diagnosisPath = diag.diagnosisPath;
  report.proposalsPath = diag.proposalsPath;
  return report;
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
      console.log('Usage: node scripts/eval-gamestudio.mjs --mode <offline|prepare|live|grade|compare> [--host agy|copilot] [--case ID] [--model NAME] [--effort LEVEL] [--max-ai-credits N] [--dry-run] [--out DIR] [--run FILE] [--baseline A --candidate B]');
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
    } else if (opts.mode === 'live') {
      const report = await runLiveEval(opts, REPO_ROOT);
      console.log(JSON.stringify(report, null, 2));
      if (!report.passed) process.exitCode = 1;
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
