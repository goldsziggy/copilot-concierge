/**
 * ---
 * name: game-factory
 * description: Autonomous Game Studio Feature Factory (zstack sop-feature-factory) that queues F1..FN, builds each feature with matched Z craft playbooks, runs independent playtest QA + auto-fix cycles (P0==0 && P1==0), locks regressions, and auto-advances without mid-run steering.
 * when_to_use: Multi-feature game builds, autonomous game-studio autopilot sprints, or /game-factory <brief>.
 * phase: Intake -- Detect engine, decompose brief into F1..FN ledger, confirm verification lever
 * phase: Build -- Implement current feature Fi using matched Z role charter and Tier-2 playbook
 * phase: Playtest -- Independent live-loop visual/systems QA audit with strict P0/P1/P2 schema
 * phase: Fix -- Targeted root-cause fix and re-verification cycle until P0==0 and P1==0
 * phase: Milestone -- Final cumulative regression sweep and outside-Git Studio Milestone Artifact
 * ---
 */

const queueSchema = {
  type: 'object',
  required: ['engine', 'verify_command', 'playtest_command', 'features'],
  properties: {
    engine: { type: 'string', enum: ['threejs', 'phaser', 'unity', 'unreal', 'godot', 'other'] },
    verify_command: { type: 'string' },
    playtest_command: { type: 'string' },
    features: {
      type: 'array',
      minItems: 1,
      maxItems: 8,
      items: {
        type: 'object',
        required: ['id', 'title', 'roles', 'playbook', 'acceptance'],
        properties: {
          id: { type: 'string' },
          title: { type: 'string' },
          roles: { type: 'array', items: { type: 'string' } },
          playbook: { type: 'string' },
          acceptance: { type: 'array', items: { type: 'string' } },
        },
      },
    },
  },
};

const qaSchema = {
  type: 'object',
  required: ['verdict', 'p0', 'p1', 'p2', 'telemetry', 'proof_paths', 'feel_checks'],
  properties: {
    verdict: { type: 'string', enum: ['PASS', 'ITERATE', 'BLOCKED'] },
    p0: { type: 'array', items: { type: 'string' } },
    p1: { type: 'array', items: { type: 'string' } },
    p2: { type: 'array', items: { type: 'string' } },
    telemetry: { type: 'string' },
    proof_paths: { type: 'array', items: { type: 'string' } },
    feel_checks: { type: 'array', items: { type: 'string' } },
  },
};

export default async function gameFactory(args) {
  const brief = typeof args === 'string'
    ? args
    : (args?.brief || args?.objective || args?.query || '');
  if (!brief || !String(brief).trim()) {
    return 'No game brief provided. Run `/game-factory <feature brief>` with one or more target features.';
  }

  const maxCycles = Math.max(1, Math.min(5, Number(args?.max_cycles || 3)));

  // Phase 1: Intake & Feature Queue Decomposition
  const intake = await host.agent(
    [
      'You are the zstack Game Studio Coordinator running Phase 1 (Intake & Queue) under autonomy: full, planApproval: auto.',
      'Inspect the repository root (package.json, scripts/, project.godot, Assets/, *.uproject, docs/zstack/knowledge.md) using read tools.',
      'Detect the game engine, identify the real build/test command (verify_command) and live playtest/capture command (playtest_command, or empty string if headless-only).',
      'Decompose the user brief below into an ordered dependency queue F1..FN (max 8 features). Assign ONLY 1-2 zstack studio roles from (lead-designer, tech-architect, ux-vfx, level-designer, art-director, modeler-3d, sprite-artist-2d, audio-designer, narrative-designer, economy-designer) and 1 Tier-2 playbook per feature.',
      'Also record the initial `## Feature Factory Queue` ledger table in `docs/zstack/knowledge.md` (creating it if absent) without touching gameplay code yet.',
      '',
      'User brief:',
      JSON.stringify(brief),
    ].join('\n'),
    { label: 'Intake/queue-planner', schema: queueSchema },
  ).wait();

  const plan = intake.structured;
  if (intake.status !== 'completed' || !plan || !Array.isArray(plan.features) || !plan.features.length) {
    return `Game Factory intake failed: ${intake.text || 'no structured feature queue produced'}`;
  }

  const ledger = [];
  const allProofs = [];
  const allFeelChecks = [];

  // Phase 2-4: Autonomous Per-Feature Production Loop (F1..FN)
  for (const feature of plan.features) {
    const buildPrompt = [
      `You are implementing Feature ${feature.id}: ${feature.title} for a ${plan.engine} game under zstack's 11-Article Constitution (autonomy: full, auto-advance).`,
      `Active studio role(s): ${feature.roles.join(', ')}. Open ONLY the matching zstack role charter(s) in gamestudio/roles/, the single engine adapter (${plan.engine}), and the matched Tier-2 playbook (${feature.playbook}).`,
      plan.engine === 'threejs' ? 'Also apply threejs-frame-conventions (one source of truth for spatial frames, collider-mesh agreement, self-test).' : '',
      'Acceptance criteria:',
      ...feature.acceptance.map((a) => `- ${a}`),
      `After implementation, run the real verification command (${plan.verify_command}) without masking exit codes, externalize tuning constants into data files, and leave zero scratch files in Git.`,
      'Summarize changed files, exact command results, and any reversible decisions made.',
    ].filter(Boolean).join('\n');

    const buildRes = await host.agent(buildPrompt, { label: `Build/${feature.id}` }).wait();
    if (buildRes.status !== 'completed') {
      ledger.push({ id: feature.id, title: feature.title, verdict: 'BLOCKED', cycles: 0, note: 'Build step did not complete' });
      break;
    }

    let finalQa = null;
    let cyclesUsed = 0;

    for (let cycle = 1; cycle <= maxCycles; cycle++) {
      cyclesUsed = cycle;
      const captureInstruction = plan.playtest_command
        ? `Run the fresh live playtest/capture command (${plan.playtest_command}) and inspect the real output frames, 2x UI/sprite crops, console logs, and telemetry.`
        : `Run the real verification/simulation command (${plan.verify_command}) and inspect outputs directly (disclose headless-only honestly).`;

      const qaRes = await host.agent(
        [
          `You are the independent zstack Game Studio Playtester auditing Feature ${feature.id}: ${feature.title} (Cycle ${cycle}/${maxCycles}).`,
          'Follow zstack gamestudio/roles/playtester.md strictly. Do NOT edit project source.',
          captureInstruction,
          'Check every acceptance line:',
          ...feature.acceptance.map((a) => `- ${a}`),
          'Classify every real defect with concrete file:line or screenshot/crop evidence into p0 (blocker), p1 (major: boxy chrome, HUD overlap, invisible HUD, broken telegraph/reset, console/shader error, missed goal), or p2 (minor polish).',
          'Return verdict="PASS" ONLY when p0 is empty AND p1 is empty AND every acceptance goal is verified live; otherwise return "ITERATE" (or "BLOCKED" on missing environment/dependency). Never soft-pass.',
        ].join('\n'),
        { label: `Playtest/${feature.id}-c${cycle}`, schema: qaSchema },
      ).wait();

      const qa = qaRes.structured;
      if (qaRes.status !== 'completed' || !qa) {
        finalQa = { verdict: 'BLOCKED', p0: ['Playtest QA failed to return structured verdict'], p1: [], p2: [], telemetry: '', proof_paths: [], feel_checks: [] };
        break;
      }

      // Deterministic fail-closed verdict check (Article 6, Article 9).
      const computedVerdict = qa.verdict === 'BLOCKED'
        ? 'BLOCKED'
        : (qa.p0.length === 0 && qa.p1.length === 0 && qa.verdict === 'PASS' ? 'PASS' : 'ITERATE');
      finalQa = { ...qa, verdict: computedVerdict };
      for (const p of qa.proof_paths || []) allProofs.push(p);
      for (const f of qa.feel_checks || []) allFeelChecks.push(f);

      if (computedVerdict === 'PASS' || computedVerdict === 'BLOCKED') break;
      if (cycle === maxCycles) break;

      await host.agent(
        [
          `Fix ALL P0 and P1 defects found in Playtest Cycle ${cycle} for Feature ${feature.id}: ${feature.title} (Article 5 root-cause fix, Article 7 one system at a time).`,
          'P0 defects:',
          ...(qa.p0.length ? qa.p0.map((x) => `- ${x}`) : ['- none']),
          'P1 defects:',
          ...(qa.p1.length ? qa.p1.map((x) => `- ${x}`) : ['- none']),
          `Re-run ${plan.verify_command} after fixing so the next playtest cycle runs on a clean green build.`,
        ].join('\n'),
        { label: `Fix/${feature.id}-c${cycle}` },
      ).wait();
    }

    ledger.push({
      id: feature.id,
      title: feature.title,
      verdict: finalQa?.verdict || 'BLOCKED',
      cycles: cyclesUsed,
      p0: finalQa?.p0?.length ?? 1,
      p1: finalQa?.p1?.length ?? 0,
      telemetry: finalQa?.telemetry || '',
    });

    if (finalQa?.verdict !== 'PASS') break;
  }

  // Phase 5: Final Cumulative Regression & Studio Milestone Artifact
  const allPassed = ledger.length === plan.features.length && ledger.every((row) => row.verdict === 'PASS');
  const overallVerdict = allPassed ? 'PASS' : (ledger.some((r) => r.verdict === 'BLOCKED') ? 'BLOCKED' : 'ITERATE');

  const milestone = await host.agent(
    [
      'You are completing Phase 5 (Milestone) for the zstack Game Studio Factory.',
      `1. Update \`docs/zstack/knowledge.md\` \`## Feature Factory Queue\` with final statuses from this ledger: ${JSON.stringify(ledger)}.`,
      `2. Run one final cumulative verification sweep (${plan.verify_command}${plan.playtest_command ? ' and ' + plan.playtest_command : ''}) ensuring zero stray files or lingering background servers remain.`,
      `3. Produce the final Studio Milestone report with: ## Studio Milestone & Verdict (${overallVerdict}, engine=${plan.engine}), Feature Queue Ledger table, ## Changes, ## Proof (commands, telemetry, proof paths: ${JSON.stringify([...new Set(allProofs)])}), ## Playtest & feel check (${JSON.stringify([...new Set(allFeelChecks)])}), ## Decided for you, ## Gaps & uncertainty, and ## Next steps (max 3).`,
    ].join('\n'),
    { label: 'Milestone/rollup' },
  ).wait();

  return milestone.text || `Game Factory finished (${overallVerdict}). Ledger: ${JSON.stringify(ledger)}`;
}
