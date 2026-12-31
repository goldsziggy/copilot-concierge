import test from 'node:test';
import assert from 'node:assert/strict';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import os from 'node:os';
import path from 'node:path';
import {
  GAMESTUDIO_SCENARIOS,
  parseGsEvalArgs,
  runOfflineEval,
} from '../scripts/eval-gamestudio.mjs';
import {
  GS_CONTEXT_BUDGETS,
  GS_SANDBOX_SLUGS,
  STUDIO_BUZZWORDS,
  aggregateGsFailures,
  evaluateGsAcceptanceGate,
  gradeGameStudioStatic,
} from '../scripts/lib/gamestudio-graders.mjs';

const REPO_ROOT = fileURLToPath(new URL('../', import.meta.url));
const BLINDING_RE = /\b(?:zstack|gamestudio|game-director|ziggy|eval|grader|benchmark|rubric)\b/i;

test('parseGsEvalArgs handles modes, paths, help, and invalid inputs', () => {
  assert.deepEqual(parseGsEvalArgs([]), {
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
  });

  const liveParsed = parseGsEvalArgs([
    '--mode', 'live',
    '--host', 'copilot',
    '--case', 'gamestudio-ui-9slice-qa',
    '--effort', 'high',
    '--max-ai-credits', '80',
    '--concurrency', '3',
    '--dry-run',
  ]);
  assert.equal(liveParsed.mode, 'live');
  assert.equal(liveParsed.host, 'copilot');
  assert.equal(liveParsed.caseId, 'gamestudio-ui-9slice-qa');
  assert.equal(liveParsed.effort, 'high');
  assert.equal(liveParsed.maxAiCredits, 80);
  assert.equal(liveParsed.concurrency, 3);
  assert.equal(liveParsed.dryRun, true);
  assert.throws(() => parseGsEvalArgs(['--host', 'invalid']), /--host must be/);

  const parsed = parseGsEvalArgs([
    '--mode', 'compare',
    '--baseline', 'a.json',
    '--candidate', 'b.json',
  ]);
  assert.equal(parsed.mode, 'compare');
  assert.equal(parsed.baselineFile, path.resolve('a.json'));
  assert.equal(parsed.candidateFile, path.resolve('b.json'));
  assert.equal(parseGsEvalArgs(['-h']).help, true);

  assert.throws(() => parseGsEvalArgs(['--mode', 'bogus']), /--mode must be/);
  assert.throws(() => parseGsEvalArgs(['--unknown']), /Unknown argument/);
});

test('gradeGameStudioStatic passes on live repo and catches bloat & missing Tripo3D/ElevenLabs', async () => {
  const res = await gradeGameStudioStatic(REPO_ROOT);
  assert.equal(res.passed, true, `Expected static audit pass, failures: ${res.failures.join('; ')}`);
  assert.equal(res.score, res.maxScore);
  assert.ok(res.metrics.skillBytes <= GS_CONTEXT_BUDGETS.skillMaxBytes);
  assert.ok(res.metrics.totalBytes <= GS_CONTEXT_BUDGETS.totalMaxBytes);
  assert.equal(res.metrics.buzzwordsMatched, STUDIO_BUZZWORDS.length);
  assert.equal(res.metrics.tripoInArt, true);
  assert.equal(res.metrics.tripoInEntryAndFeel, true);
  assert.equal(res.metrics.elevenInAudio, true);
  assert.equal(res.metrics.elevenInNarrEntryFeel, true);
  assert.equal(res.metrics.hookOk, true);
  assert.equal(res.metrics.uiQualityGuardOk, true);
  assert.equal(res.metrics.modeler3dOk, true);
  assert.equal(res.metrics.sprite2dOk, true);
  assert.equal(res.metrics.autopilotFactoryOk, true);

  // Mutated copy must be caught mechanically (context bloat + dropped Tripo3D/ElevenLabs).
  const tmp = await mkdtemp(path.join(os.tmpdir(), 'gs-static-neg-'));
  try {
    const srcPlugins = path.join(REPO_ROOT, 'plugins', 'game-director', 'skills');
    const dstPlugins = path.join(tmp, 'plugins', 'game-director', 'skills');
    await cp(path.join(srcPlugins, 'gamestudio'), path.join(dstPlugins, 'gamestudio'), { recursive: true });
    await cp(path.join(srcPlugins, 'game-feel-and-levels'), path.join(dstPlugins, 'game-feel-and-levels'), { recursive: true });

    const artPath = path.join(dstPlugins, 'gamestudio', 'roles', 'art-director.md');
    const artRaw = await readFile(artPath, 'utf8');
    await writeFile(artPath, artRaw.replace(/Tripo\s*Studio|Tripo3D|tripo-studio-mcp|tripo-3d/gi, 'Generic3D') + '\n' + 'x'.repeat(2000), 'utf8');

    const audioPath = path.join(dstPlugins, 'gamestudio', 'roles', 'audio-designer.md');
    const audioRaw = await readFile(audioPath, 'utf8');
    await writeFile(audioPath, audioRaw.replace(/ElevenLabs/gi, 'GenericAudio'), 'utf8');

    const gsSkillPath = path.join(dstPlugins, 'gamestudio', 'SKILL.md');
    const gsSkillRaw = await readFile(gsSkillPath, 'utf8');
    await writeFile(gsSkillPath, gsSkillRaw.replace(/never gym-only/gi, 'gym-ok').replace(/autopilot/gi, 'manual-only'), 'utf8');

    const neg = await gradeGameStudioStatic(tmp);
    assert.equal(neg.passed, false);
    assert.ok(neg.signatures.includes('role_bloat'));
    assert.ok(neg.signatures.includes('missing_tripo3d'));
    assert.ok(neg.signatures.includes('missing_elevenlabs'));
    assert.ok(neg.signatures.includes('weak_ui_or_persistence_guard'));
    assert.ok(neg.signatures.includes('missing_specialist_or_factory'));
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});

test('runOfflineEval passes static audit, negative sandbox guards, and keeps sandbox slugs blinded', async () => {
  for (const [id, slug] of Object.entries(GS_SANDBOX_SLUGS)) {
    assert.doesNotMatch(slug, BLINDING_RE, `Sandbox slug for ${id} leaked eval/suite terms`);
  }
  assert.equal(GAMESTUDIO_SCENARIOS.length, 10);

  const report = await runOfflineEval(REPO_ROOT);
  assert.equal(report.passed, true, `Offline eval failed: ${JSON.stringify(report.staticAudit.failures)}`);
  assert.equal(report.sandboxChecks.length, 10);
  for (const check of report.sandboxChecks) {
    assert.equal(check.passed, true, `Negative guard failed: ${check.id} (${check.detail})`);
  }
});

test('aggregateGsFailures and evaluateGsAcceptanceGate rank fixes and block regressions', () => {
  const baseline = [
    { id: 'gamestudio-static-audit', passed: false, score: 3, maxScore: 10, signatures: ['context_bloat', 'missing_tripo3d'] },
    { id: 'gamestudio-playtest-loop', passed: false, score: 9, maxScore: 12, signatures: ['context_overread', 'missing_tripo3d'] },
    { id: 'gamestudio-economy-polish', passed: true, score: 12, maxScore: 12, signatures: [] },
  ];
  const agg = aggregateGsFailures(baseline);
  assert.equal(agg.counts.missing_tripo3d, 2);
  assert.equal(agg.proposals[0].signature, 'missing_tripo3d');
  assert.match(agg.proposals[0].file, /art-director\.md$/);

  const improved = [
    { id: 'gamestudio-static-audit', passed: true, score: 10, maxScore: 10, signatures: [] },
    { id: 'gamestudio-playtest-loop', passed: true, score: 12, maxScore: 12, signatures: [] },
    { id: 'gamestudio-economy-polish', passed: true, score: 12, maxScore: 12, signatures: [] },
  ];
  const passGate = evaluateGsAcceptanceGate(baseline, improved);
  assert.equal(passGate.accepted, true);
  assert.equal(passGate.delta, 10);
  assert.deepEqual(passGate.regressions, []);

  // Flat candidate is rejected.
  assert.equal(evaluateGsAcceptanceGate(baseline, baseline).accepted, false);

  // Higher total score with a regression on a previously passing scenario is rejected.
  const regressed = [
    { id: 'gamestudio-static-audit', passed: true, score: 10, maxScore: 10, signatures: [] },
    { id: 'gamestudio-playtest-loop', passed: true, score: 12, maxScore: 12, signatures: [] },
    { id: 'gamestudio-economy-polish', passed: false, score: 10, maxScore: 12, signatures: ['test_failure'] },
  ];
  const failGate = evaluateGsAcceptanceGate(baseline, regressed);
  assert.equal(failGate.accepted, false);
  assert.deepEqual(failGate.regressions, ['gamestudio-economy-polish']);
});
