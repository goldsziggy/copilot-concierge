/**
 * ---
 * name: game-playtest
 * description: Live-loop Game Studio Playtest & Auto-Fix Loop (zstack sop-playtest) with parallel multi-angle visual/2x-crop/systems auditors, adversarial skeptic verification, and targeted root-cause fixes until P0==0 and P1==0.
 * when_to_use: Playtest a playable game build, audit UI/HUD 2x crops and telemetry, or run /game-playtest [focus].
 * phase: Capture -- Build fresh and run repo live-loop playtest/capture harness
 * phase: Audit -- Parallel UI/2x-crop, gameplay/3Cs, and telemetry/console read-only auditors
 * phase: Skeptic -- Independently verify candidate findings against captured evidence
 * phase: Fix -- Targeted root-cause fixes and re-capture loop until P0==0 and P1==0
 * phase: Report -- Final Studio Playtest Verdict and outside-Git proof summary
 * ---
 */

const findingsSchema = {
  type: 'object',
  required: ['findings', 'telemetry_summary', 'proof_paths', 'feel_checks'],
  properties: {
    findings: {
      type: 'array',
      maxItems: 12,
      items: {
        type: 'object',
        required: ['severity', 'area', 'issue', 'evidence', 'root_cause_hint'],
        properties: {
          severity: { type: 'string', enum: ['P0', 'P1', 'P2'] },
          area: { type: 'string' },
          issue: { type: 'string' },
          evidence: { type: 'string' },
          root_cause_hint: { type: 'string' },
        },
      },
    },
    telemetry_summary: { type: 'string' },
    proof_paths: { type: 'array', items: { type: 'string' } },
    feel_checks: { type: 'array', items: { type: 'string' } },
  },
};

const skepticSchema = {
  type: 'object',
  required: ['confirmed', 'rejected'],
  properties: {
    confirmed: {
      type: 'array',
      items: {
        type: 'object',
        required: ['severity', 'area', 'issue', 'evidence', 'root_cause_hint'],
        properties: {
          severity: { type: 'string', enum: ['P0', 'P1', 'P2'] },
          area: { type: 'string' },
          issue: { type: 'string' },
          evidence: { type: 'string' },
          root_cause_hint: { type: 'string' },
        },
      },
    },
    rejected: { type: 'array', items: { type: 'string' } },
  },
};

export default async function gamePlaytest(args) {
  const focus = typeof args === 'string'
    ? args
    : (args?.focus || args?.query || args?.objective || 'Full live-loop playtest, HUD 2x control crops, and frame/telemetry audit');
  const readOnlyAudit = Boolean(args?.audit_only);
  const maxCycles = readOnlyAudit ? 1 : Math.max(1, Math.min(5, Number(args?.max_cycles || 3)));

  let latestConfirmed = [];
  let latestProofs = [];
  let latestFeelChecks = [];
  let latestTelemetry = '';
  let verdict = 'ITERATE';

  for (let cycle = 1; cycle <= maxCycles; cycle++) {
    // Phase 1: Fresh Build & Live Capture
    const capture = await host.agent(
      [
        `Playtest Cycle ${cycle}/${maxCycles} — Capture Phase.`,
        'Discover the repository build and live playtest/capture harness (e.g., package.json scripts, scripts/playtest-qa.mjs, verify-* scripts).',
        'Run a fresh build and execute the real live-loop playtest harness WITHOUT editing gameplay code. Capture screenshots, 2x UI/sprite crops if available, console/shader logs, and frame/VRAM telemetry. Clean up any servers/processes you started.',
        `Focus: ${JSON.stringify(focus)}`,
        'Return the exact commands executed, exit codes, telemetry metrics, and absolute file paths of all generated screenshots/logs.',
      ].join('\n'),
      { label: `Capture/cycle-${cycle}` },
    ).wait();

    if (capture.status !== 'completed') {
      verdict = 'BLOCKED';
      break;
    }

    // Phase 2: Parallel Multi-Angle Read-Only Auditors
    const angles = [
      {
        name: 'ui-2x-crops',
        prompt: 'Audit UI/HUD visual hierarchy, 2x control/sprite crops, 9-slice scaling, text truncation/overlap, safe zones, and anti-slop polish across the captured frames and UI source.',
      },
      {
        name: 'gameplay-3cs',
        prompt: 'Audit live gameplay loop completion, 3Cs/camera/facing, combat/interaction telegraphs, soft-locks, reset hygiene, and acceptance goals across captures and gameplay code.',
      },
      {
        name: 'telemetry-console',
        prompt: 'Audit console/shader/asset errors, FPS/frame-time p95, draw calls, VRAM/atlas streaming, audio loudness, and balance/test outputs from the capture run.',
      },
    ];

    const audits = await Promise.all(
      angles.map((a) =>
        host.agent(
          [
            `You are an independent read-only zstack Game Studio auditor (${a.name}) for Cycle ${cycle}.`,
            'Follow gamestudio/roles/playtester.md. Inspect the real files and captured images/logs reported below—never speculate without evidence.',
            a.prompt,
            '',
            'Capture report:',
            capture.text || '(empty)',
          ].join('\n'),
          { label: `Audit/${a.name}-c${cycle}`, readonly: true, schema: findingsSchema },
        ).wait(),
      ),
    );

    const candidates = [];
    latestProofs = [];
    latestFeelChecks = [];
    const telemetryParts = [];

    for (const r of audits) {
      if (r.status === 'completed' && r.structured) {
        for (const f of r.structured.findings || []) candidates.push(f);
        for (const p of r.structured.proof_paths || []) latestProofs.push(p);
        for (const fc of r.structured.feel_checks || []) latestFeelChecks.push(fc);
        if (r.structured.telemetry_summary) telemetryParts.push(r.structured.telemetry_summary);
      }
    }
    latestTelemetry = telemetryParts.join(' | ');

    // Phase 3: Adversarial Skeptic (fail-closed evidence check)
    if (candidates.length > 0) {
      const skeptic = await host.agent(
        [
          'You are the adversarial skeptic verifying candidate playtest findings (Article 5, Article 6).',
          'For each candidate finding below, inspect the cited file, log, or screenshot path directly. Keep a finding in `confirmed` ONLY if concrete evidence verifies it; otherwise place a short note in `rejected`.',
          'Preserve strict severity rules: P0 = crash/soft-lock/broken loop, P1 = HUD clip/overlap/boxy chrome/console error/broken telegraph/unverified visual edit, P2 = minor polish.',
          '',
          JSON.stringify(candidates),
        ].join('\n'),
        { label: `Skeptic/verify-c${cycle}`, readonly: true, schema: skepticSchema },
      ).wait();

      latestConfirmed = skeptic.status === 'completed' && skeptic.structured
        ? skeptic.structured.confirmed
        : candidates;
    } else {
      latestConfirmed = [];
    }

    const p0s = latestConfirmed.filter((f) => f.severity === 'P0');
    const p1s = latestConfirmed.filter((f) => f.severity === 'P1');

    if (p0s.length === 0 && p1s.length === 0) {
      verdict = 'PASS';
      break;
    }

    if (readOnlyAudit || cycle === maxCycles) {
      verdict = 'ITERATE';
      break;
    }

    // Phase 4: Targeted Root-Cause Auto-Fix
    await host.agent(
      [
        `Fix all confirmed P0 and P1 defects from Playtest Cycle ${cycle} (Article 1 minimal root-cause fixes, Article 7 one system at a time).`,
        'Externalize any new tuning constants into data files and keep Git clean of scratch captures.',
        'Confirmed defects to resolve:',
        JSON.stringify([...p0s, ...p1s]),
      ].join('\n'),
      { label: `Fix/cycle-${cycle}` },
    ).wait();
  }

  // Phase 5: Final Report
  const summary = await host.agent(
    [
      `Write the concise Studio Playtest Report for verdict=${verdict}.`,
      `Telemetry: ${latestTelemetry}`,
      `Confirmed remaining findings: ${JSON.stringify(latestConfirmed)}`,
      `Proof paths: ${JSON.stringify([...new Set(latestProofs)])}`,
      `Human Playtest & feel check items: ${JSON.stringify([...new Set(latestFeelChecks)])}`,
      'Include sections: ## Studio Milestone & Verdict, ## Proof, ## Confirmed Findings, ## Playtest & feel check, ## Next steps (max 3).',
    ].join('\n'),
    { label: 'Report/final', readonly: true },
  ).wait();

  return summary.text || `Playtest finished with verdict=${verdict} (${latestConfirmed.length} finding(s)).`;
}
