/**
 * ---
 * name: game-balance
 * description: Data-driven Game Balance & Economy Pass (zstack sop-balance-pass + economy-designer) backed by 1,000-seed Monte Carlo simulation, conservation invariant checks, and before/after percentile deltas.
 * when_to_use: Tune combat TTK/EHP, drop tables, faucets/sinks, pity timers, or progression curves with /game-balance <goal>.
 * phase: Baseline -- Locate real balance formulas/tuning files and run 1,000-seed baseline sim
 * phase: Tune -- Apply data-driven tuning adjustments and enforce load-time conservation invariants
 * phase: Verify -- Re-run 1,000-seed sim and unit tests to prove before/after percentile deltas
 * ---
 */

const simSchema = {
  type: 'object',
  required: ['sim_command', 'seeds', 'metrics', 'invariants_ok', 'degenerate_modes'],
  properties: {
    sim_command: { type: 'string' },
    seeds: { type: 'integer' },
    metrics: { type: 'string' },
    invariants_ok: { type: 'boolean' },
    degenerate_modes: { type: 'array', items: { type: 'string' } },
  },
};

export default async function gameBalance(args) {
  const goal = typeof args === 'string'
    ? args
    : (args?.goal || args?.objective || args?.query || 'Audit combat/economy balance and eliminate dominant or starved outliers');
  const auditOnly = Boolean(args?.audit_only);

  // Phase 1: 1,000-Seed Baseline
  const baseline = await host.agent(
    [
      'You are the zstack Economy & Balance Designer running Phase 1 (Baseline).',
      'Open gamestudio/roles/economy-designer.md and locate the repository\'s real tuning JSON/data files and simulation scripts (e.g., sim-multiplayer-balance.mjs, simulate-encounters.mjs, vitest balance suites).',
      'Execute a deterministic >= 1,000-seed simulation importing the game\'s REAL formulas (never a guessed re-implementation). Check load-time conservation invariants (drop weights = 1.0, positive cooldowns, non-negative costs, bounded pity streaks) and hunt degenerate strategies, inflation/starvation, or boundary exploits.',
      `Balance goal: ${JSON.stringify(goal)}`,
    ].join('\n'),
    { label: 'Baseline/1000-seed-sim', schema: simSchema },
  ).wait();

  const base = baseline.structured;
  if (baseline.status !== 'completed' || !base) {
    return `Balance baseline failed: ${baseline.text || 'no simulation output'}`;
  }

  if (auditOnly || (base.invariants_ok && base.degenerate_modes.length === 0)) {
    return [
      '# Game Balance Audit: PASS',
      `- **Command:** \`${base.sim_command}\` (${base.seeds} seeds)`,
      `- **Invariants OK:** ${base.invariants_ok}`,
      `- **Baseline metrics:** ${base.metrics}`,
      `- **Degenerate modes:** ${base.degenerate_modes.length ? base.degenerate_modes.join('; ') : 'None detected'}`,
    ].join('\n');
  }

  // Phase 2: Diff-First Data-Driven Tuning
  const tuned = await host.agent(
    [
      'Apply minimal, data-driven tuning diffs to externalized JSON/data tables ONLY (one lever family at a time; zero hardcoded magic constants) to resolve these degenerate modes and meet the balance goal:',
      `Goal: ${JSON.stringify(goal)}`,
      `Baseline (${base.seeds} seeds): ${base.metrics}`,
      `Degenerate modes: ${JSON.stringify(base.degenerate_modes)}`,
      'Add or update load-time invariant assertions so invalid weights/costs fail loudly.',
    ].join('\n'),
    { label: 'Tune/data-diff' },
  ).wait();

  // Phase 3: Re-Simulate & Percentile Delta Proof
  const verify = await host.agent(
    [
      `Re-run \`${base.sim_command}\` (and the repo unit test suite) on the tuned data without masking exit codes.`,
      'Produce a concise before/after percentile table (min / median / p95 TTK, faucet/sink ratio, win rates, max dry streak), exact tuning file diffs with rationale, and 2-3 human feel questions under `## Playtest & feel check`.',
      '',
      `Baseline metrics: ${base.metrics}`,
      `Tuning summary:\n${tuned.text || ''}`,
    ].join('\n'),
    { label: 'Verify/delta-report' },
  ).wait();

  return verify.text || 'Balance pass completed.';
}
