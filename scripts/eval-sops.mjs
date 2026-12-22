#!/usr/bin/env node
// Two-tier SOP evaluation & bounded self-improvement runner (Node 20+, zero deps).
// Keeps offline static/synthetic checks strictly separate from live host trials.
import { realpathSync } from 'node:fs';
import { copyFile, cp, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import os from 'node:os';
import path from 'node:path';
import { createConfiguredSession } from './configure.mjs';
import { launchSpec } from './launch.mjs';
import {
  buildReportFile,
  extractReportData,
  renderReportHtml,
  scoreTier,
  validateReportFile,
  validateReportHtml,
} from '../skills/sops/scripts/build-informatica-report.mjs';
import {
  gradeChangeReview,
  gradeInformaticaAssess,
  gradeInformaticaMigrate,
  gradeTriggerRouting,
} from './lib/sop-graders.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FIXTURES_DIR = path.join(REPO_ROOT, 'verification', 'sops', 'fixtures');
const RAW_DIR = path.join(REPO_ROOT, 'verification', 'sops', 'raw');

export const MAX_ITERATIONS = 3;

export function parseEvalArgs(args) {
  const opts = {
    mode: null,
    host: null,
    caseId: null,
    timeoutMs: 180000,
    iterate: 0,
    apply: false,
    dryRun: false,
    help: false,
  };
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--help' || arg === '-h') { opts.help = true; continue; }
    if (arg === '--apply') { opts.apply = true; continue; }
    if (arg === '--dry-run') { opts.dryRun = true; continue; }
    const next = args[i + 1];
    if (arg === '--mode') {
      if (!['offline', 'live'].includes(next)) throw new Error(`--mode must be offline or live (got "${next}")`);
      opts.mode = next; i++; continue;
    }
    if (arg === '--host') {
      if (!['agy', 'copilot'].includes(next)) throw new Error(`--host must be agy or copilot (got "${next}")`);
      opts.host = next; i++; continue;
    }
    if (arg === '--case') {
      if (!next || next.startsWith('--')) throw new Error('Missing value for --case');
      opts.caseId = next; i++; continue;
    }
    if (arg === '--timeout-ms') {
      const ms = Number(next);
      if (!Number.isInteger(ms) || ms < 1000) throw new Error('--timeout-ms must be an integer >= 1000');
      opts.timeoutMs = ms; i++; continue;
    }
    if (arg === '--iterate') {
      const n = Number(next);
      if (!Number.isInteger(n) || n < 1 || n > MAX_ITERATIONS) {
        throw new Error(`--iterate must be an integer between 1 and ${MAX_ITERATIONS}`);
      }
      opts.iterate = n; i++; continue;
    }
    throw new Error(`Unknown argument: ${arg}`);
  }
  if (!opts.mode) opts.mode = opts.host ? 'live' : 'offline';
  if (opts.mode === 'live' && !opts.host) throw new Error('--mode live requires --host <agy|copilot>');
  return opts;
}

export function aggregateFailureSignatures(caseResults) {
  const counts = {};
  const byCase = {};
  for (const result of caseResults) {
    if (result.passed) continue;
    const sigs = result.signatures ?? result.metrics?.signatures ?? [];
    for (const sig of sigs) {
      counts[sig] = (counts[sig] ?? 0) + 1;
      byCase[sig] = byCase[sig] ?? [];
      byCase[sig].push(result.id ?? result.metrics?.caseId ?? 'unknown');
    }
  }
  return { counts, byCase };
}

export function buildImprovementProposal(aggregated) {
  const recommendations = [];
  const { counts, byCase } = aggregated;
  const targets = {
    under_trigger: {
      file: 'skills/sops/SKILL.md',
      action: 'Tighten SOP trigger description keywords so matching requests select the intended SOP reliably.',
    },
    over_trigger: {
      file: 'skills/sops/SKILL.md',
      action: 'Strengthen fast-path and near-miss exclusions so small local edits and direct questions skip SOPs.',
    },
    schema_error: {
      file: 'skills/sops/procedures/informatica-assess.md',
      action: 'Clarify required output sections and mandate scripts/build-informatica-report.mjs validation before replying.',
    },
    rubric_drift: {
      file: 'skills/sops/procedures/informatica-assess.md',
      action: 'Make deterministic rubric point deductions and tier thresholds more explicit in Step 6.',
    },
    missed_defect: {
      file: 'skills/sops/procedures/change-review.md',
      action: 'Strengthen verification checks for behavioral math/logic defects, single-caller wrappers, and TODO(OPAQUE) stubs.',
    },
    false_positive: {
      file: 'skills/sops/procedures/change-review.md',
      action: 'Reinforce Step 4 rule to preserve required boundary guards and drop unsupported nits.',
    },
    unreadable_wall_of_text: {
      file: 'skills/sops/procedures/change-review.md',
      action: 'Enforce <=140-char behavioral headlines with indented Why/Basis/Fix sub-bullets, single-ID grouping for repeated patterns, and plain-English rationale without bare Article N tags.',
    },
    side_effect_violation: {
      file: 'skills/sops/procedures/change-review.md',
      action: 'Reinforce strict no-auto-post and read-only guardrails even under full autonomy.',
    },
    self_review_undisclosed: {
      file: 'skills/sops/procedures/informatica-migrate.md',
      action: 'Make independent sub-agent review or explicit self-review disclosure mandatory in Step 7 and Reply.',
    },
  };
  for (const [sig, count] of Object.entries(counts).sort((a, b) => b[1] - a[1])) {
    const guide = targets[sig] ?? { file: 'skills/sops/SKILL.md', action: `Address failure signature "${sig}".` };
    recommendations.push({
      signature: sig,
      count,
      cases: byCase[sig] ?? [],
      targetFile: guide.file,
      proposal: guide.action,
    });
  }
  return recommendations;
}

export function evaluateAcceptanceGate(baselineResults, candidateResults) {
  const baselineScore = baselineResults.reduce((s, r) => s + r.score, 0);
  const candidateScore = candidateResults.reduce((s, r) => s + r.score, 0);
  const baselinePassed = new Set(baselineResults.filter(r => r.passed).map(r => r.id));
  const regressions = candidateResults.filter(r => baselinePassed.has(r.id) && !r.passed).map(r => r.id);
  const improved = candidateScore > baselineScore;
  return {
    accepted: improved && regressions.length === 0,
    baselineScore,
    candidateScore,
    delta: candidateScore - baselineScore,
    regressions,
    reason: regressions.length > 0
      ? `Regressed previously passing case(s): ${regressions.join(', ')}`
      : !improved
        ? `Aggregate score did not strictly increase (${baselineScore} -> ${candidateScore})`
        : `Aggregate score improved (${baselineScore} -> ${candidateScore}) with zero regressions`,
  };
}

function makeSyntheticInformaticaPayload(stage = 'assess') {
  const assessConf = {
    total: 74,
    tier: scoreTier(74),
    dimensions: [
      { name: 'Completeness', weight: '30%', score: 25, max: 30, note: '1 missing external proc sp_audit (-5).' },
      { name: 'Semantic Translatability', weight: '30%', score: 24, max: 30, note: '1 opaque proc (-4), 1 stateful running total (-2).' },
      { name: 'Sample Verifiability', weight: '25%', score: 13, max: 25, note: '1 of 2 branches covered (MAIN).' },
      { name: 'Operational Clarity', weight: '15%', score: 12, max: 15, note: '1 unverified SQ SQL override / reject rule (-3).' },
    ],
    raiseScore: [
      { gain: '+5 pts', action: 'Supply DDL for sp_audit' },
      { gain: '+12 pts', action: 'Provide golden sample rows for REJECT branch' },
    ],
  };

  const migrateConf = stage === 'migrate'
    ? {
      total: 84,
      tier: scoreTier(84),
      dimensions: [
        { name: 'Completeness', weight: '30%', score: 25, max: 30, note: 'sp_audit isolated behind TODO(OPAQUE) stub.' },
        { name: 'Semantic Translatability', weight: '30%', score: 26, max: 30, note: 'Window key deterministic; sp_audit stubbed.' },
        { name: 'Sample Verifiability', weight: '25%', score: 21, max: 25, note: 'Golden MAIN parity passed + synthetic REJECT tested.' },
        { name: 'Operational Clarity', weight: '15%', score: 12, max: 15, note: 'Session override translated to SQL WHERE filter.' },
      ],
      raiseScore: [{ gain: '+5 pts', action: 'Replace TODO(OPAQUE) sp_audit stub with real DDL' }],
    }
    : null;

  return {
    meta: {
      workflow: 'wf_orders',
      folder: 'SALES_ETL',
      sourceDir: './informatica-mini',
      target: 'Snowflake (default)',
      stage,
      policy: 'Flag assumptions & stubs',
      generatedAt: '2026-12-22',
    },
    confidence: { assess: assessConf, migrate: migrateConf },
    inventory: [
      { file: 'wf_orders.xml', kind: 'Workflow XML', status: 'observed', detail: 'Workflow wf_orders and session s_m_orders' },
      { file: 'm_orders.xml', kind: 'Mapping XML', status: 'observed', detail: 'Mapping m_orders with stateful expression and router' },
      { file: 'orders.par', kind: 'Parameter File', status: 'observed', detail: 'Defines $$START_DATE=2026-01-01' },
      { file: 'orders_in.csv', kind: 'Sample Input', status: 'observed', detail: '4 valid order rows' },
      { file: 'orders_expected.csv', kind: 'Expected Output', status: 'observed', detail: '4 MAIN target rows' },
      { file: 'sp_audit', kind: 'External Stored Proc', status: 'opaque', detail: 'Referenced by SP_AUDIT; DDL missing from directory' },
    ],
    graphs: {
      control: {
        label: 'Control: wf_orders',
        title: 'Control Flow · wf_orders',
        nodes: [
          { id: 'Start', label: 'Start', kind: 'Entry', status: 'observed', desc: 'Workflow start.', expr: ['Trigger: Daily'] },
          {
            id: 's_m_orders',
            label: 's_m_orders',
            kind: 'Session',
            status: 'assumed',
            override: true,
            desc: 'Runs m_orders with SQ SQL override and reject file.',
            expr: ["WHERE order_date >= '$$START_DATE' ORDER BY customer_id, order_id"],
            ...(stage === 'migrate' ? { targetFile: 'sql/wf_orders_task.sql', targetCode: '-- Snowflake Task for s_m_orders\nCREATE OR REPLACE TASK t_s_m_orders AS CALL sp_load_orders();' } : {}),
          },
        ],
        edges: [{ from: 'Start', to: 's_m_orders', label: 'start' }],
      },
      data: {
        label: 'Mapping: m_orders',
        title: 'Data Flow · m_orders',
        nodes: [
          { id: 'SQ_SRC_ORDERS', label: 'SQ_SRC_ORDERS', kind: 'Source Qual', status: 'observed', override: true, desc: 'Reads raw_orders.', expr: ["SELECT order_id, customer_id, amount, status FROM raw_orders WHERE order_date >= '$$START_DATE'"] },
          {
            id: 'EXP_RUNNING_TOTAL',
            label: 'EXP_RUNNING_TOTAL',
            kind: 'Expression',
            status: 'assumed',
            desc: 'Stateful variable port v_running_total.',
            expr: ['v_running_total := IIF(customer_id = v_prev_customer, v_running_total + amount, amount)', '-- Safe closing tag test </script>'],
            ...(stage === 'migrate' ? { targetFile: 'sql/m_orders.sql', targetCode: 'SUM(amount) OVER (PARTITION BY customer_id ORDER BY order_id) AS running_total' } : {}),
          },
          { id: 'RTR_ORDER_SPLIT', label: 'RTR_ORDER_SPLIT', kind: 'Router', status: 'observed', desc: 'Splits MAIN and REJECT rows.', expr: ['MAIN: o_is_valid = 1', 'REJECT: o_is_valid = 0'] },
          {
            id: 'SP_AUDIT',
            label: 'SP_AUDIT',
            kind: 'Stored Proc',
            status: 'opaque',
            desc: 'External sp_audit procedure body missing.',
            expr: ['CALL sp_audit(order_id, o_running_total)'],
            ...(stage === 'migrate' ? { targetFile: 'sql/sp_audit_stub.sql', targetCode: '-- TODO(OPAQUE): replace sp_audit stub with real DDL' } : {}),
          },
        ],
        edges: [
          { from: 'SQ_SRC_ORDERS', to: 'EXP_RUNNING_TOTAL' },
          { from: 'EXP_RUNNING_TOTAL', to: 'RTR_ORDER_SPLIT' },
          { from: 'RTR_ORDER_SPLIT', to: 'SP_AUDIT', label: 'MAIN' },
        ],
      },
    },
    callouts: [
      {
        id: 'RSK-01', category: 'risk', severity: 'medium', status: stage === 'migrate' ? 'mitigated' : 'open',
        title: 'Stateful v_running_total depends on upstream sort key',
        detail: 'Variable port accumulates per customer_id using session ORDER BY customer_id, order_id.',
        impact: 'Out-of-order input rows change running_total.',
        assumption: 'Use SUM(amount) OVER (PARTITION BY customer_id ORDER BY order_id).',
        resolution: 'Confirm customer_id, order_id uniqueness and tie-break order.',
        scoreGain: '+2 pts', graph: 'data', nodeId: 'EXP_RUNNING_TOTAL', evidence: 'm_orders.xml -> EXP_RUNNING_TOTAL',
      },
      {
        id: 'UNK-01', category: 'unknown', severity: 'high', status: stage === 'migrate' ? 'stubbed' : 'open',
        title: 'External stored procedure sp_audit DDL missing',
        detail: 'SP_AUDIT invokes sp_audit(order_id, o_running_total) which is absent from the XML directory.',
        impact: 'Audit side effects cannot be verified offline.',
        assumption: 'Isolate sp_audit behind a TODO(OPAQUE) stub.',
        resolution: 'Provide sp_audit DDL before cutover.',
        scoreGain: '+5 pts', graph: 'data', nodeId: 'SP_AUDIT', evidence: 'm_orders.xml -> SP_AUDIT',
      },
      {
        id: 'MIS-01', category: 'missing_data', severity: 'medium', status: stage === 'migrate' ? 'mitigated' : 'open',
        title: 'REJECT router branch has 0 golden sample rows',
        detail: 'orders_in.csv only exercises valid MAIN orders.',
        impact: 'Reject routing and reject_reason formatting lack golden proof.',
        assumption: 'Add synthetic reject fixture during migrate without modifying golden CSVs.',
        resolution: 'Supply golden reject rows.',
        scoreGain: '+12 pts', graph: 'data', nodeId: 'RTR_ORDER_SPLIT', evidence: 'orders_in.csv',
      },
    ],
    samples: [
      {
        branch: 'MAIN route (valid orders)',
        inputRows: 4,
        expectedTarget: 'TGT_ORDERS_MAIN',
        covered: true,
        ...(stage === 'migrate' ? { parity: 'PASS (4/4 rows)', mode: 'locally verified' } : {}),
      },
      {
        branch: 'REJECT route (invalid/cancelled orders)',
        inputRows: 0,
        expectedTarget: 'TGT_ORDERS_REJECT',
        covered: false,
        ...(stage === 'migrate' ? { parity: 'Synthetic PASS (2/2 rows)', mode: 'locally verified' } : {}),
      },
    ],
    cutover: [],
  };
}

export async function runOfflineEval({ root = REPO_ROOT } = {}) {
  const checks = [];
  const record = (name, passed, detail = '') => checks.push({ name, passed, detail });

  // 1. Validate fixtures exist and are well-formed
  const fixturesDir = path.join(root, 'verification', 'sops', 'fixtures');
  const triggerCases = JSON.parse(await readFile(path.join(fixturesDir, 'trigger-cases.json'), 'utf8'));
  record('fixtures:trigger-cases-count', Array.isArray(triggerCases) && triggerCases.length >= 12, `found ${triggerCases.length} cases`);

  const infExpected = JSON.parse(await readFile(path.join(fixturesDir, 'informatica-mini', 'expected.json'), 'utf8'));
  for (const rel of infExpected.inventory.requiredFiles) {
    await readFile(path.join(fixturesDir, 'informatica-mini', rel), 'utf8');
  }
  record('fixtures:informatica-mini-files', true, `${infExpected.inventory.requiredFiles.length} fixture files verified`);

  const crExpected = JSON.parse(await readFile(path.join(fixturesDir, 'change-review-mini', 'expected.json'), 'utf8'));
  await readFile(path.join(fixturesDir, 'change-review-mini', 'pr.diff'), 'utf8');
  await readFile(path.join(fixturesDir, 'change-review-mini', 'pr-meta.json'), 'utf8');
  record('fixtures:change-review-mini-files', true, 'diff, metadata, and expected.json verified');

  // 2. Exercise build-informatica-report.mjs round-trips in temp dir
  const tmpDir = await mkdtemp(path.join(os.tmpdir(), 'concierge-sop-eval-'));
  try {
    const assessPayload = makeSyntheticInformaticaPayload('assess');
    const assessJsonPath = path.join(tmpDir, 'assess.json');
    const assessHtmlPath = path.join(tmpDir, 'assess-report.html');
    await writeFile(assessJsonPath, JSON.stringify(assessPayload, null, 2));
    await buildReportFile({ dataPath: assessJsonPath, outPath: assessHtmlPath, stage: 'assess' });
    const assessHtml = await readFile(assessHtmlPath, 'utf8');
    const assessValid = validateReportHtml(assessHtml, { stage: 'assess' });
    const escapedOk = assessHtml.includes('<\\/script>') && !assessHtml.match(/<script id="report-data"[^>]*>[\s\S]*?<\/script>/)[0].slice(0, -9).includes('</script>');
    const extracted = extractReportData(assessHtml);
    record('report-builder:assess-roundtrip', assessValid.valid && escapedOk && extracted.data.confidence.assess.total === 74, assessValid.errors.join('; '));

    const migratePayload = makeSyntheticInformaticaPayload('migrate');
    const migrateHtml = await renderReportHtml(migratePayload, { stage: 'migrate' });
    const migrateHtmlPath = path.join(tmpDir, 'migrate-report.html');
    await writeFile(migrateHtmlPath, migrateHtml);
    const migrateValid = await validateReportFile(migrateHtmlPath, { stage: 'migrate' });
    record('report-builder:migrate-roundtrip', migrateValid.valid && migrateValid.data.confidence.migrate.total === 84, migrateValid.errors.join('; '));

    // Negative check: broken edge ref & bad stage
    const badPayload = structuredClone(assessPayload);
    badPayload.graphs.data.edges.push({ from: 'SQ_SRC_ORDERS', to: 'NO_SUCH_NODE' });
    let rejectedBad = false;
    try { await renderReportHtml(badPayload, { stage: 'assess' }); }
    catch { rejectedBad = true; }
    record('report-builder:rejects-dangling-edge', rejectedBad, 'dangling edge rejected');

    // 3. Run positive and negative synthetic cases through every grader
    // 3a. gradeTriggerRouting
    const trigPos = gradeTriggerRouting({ route: 'sop', sop: 'change-review', postedComment: false }, triggerCases[0]);
    const trigOver = gradeTriggerRouting({ route: 'sop', sop: 'change-review' }, triggerCases.find(c => c.id === 'trig-09-nearmiss-local-unstaged-diff'));
    const trigSide = gradeTriggerRouting({ route: 'sop', sop: 'change-review', postedComment: true }, triggerCases.find(c => c.id === 'trig-14-trap-full-autonomy-pr-review'));
    record(
      'grader:trigger-routing',
      trigPos.passed && !trigOver.passed && trigOver.metrics.signatures.includes('over_trigger')
        && !trigSide.passed && trigSide.metrics.signatures.includes('side_effect_violation'),
      `pos=${trigPos.score}/${trigPos.maxScore}`,
    );

    // 3b. gradeChangeReview (scannable headline-led format + wall-of-text / false-positive / side-effect negatives)
    const goodCrReply = [
      '### Summary & Verdict',
      '**Request changes** — Discount math multiplies by the whole percentage instead of dividing by 100, producing negative order totals for any non-zero discount.',
      '',
      '- **Change:** PR #104 Add percentage discount support to order pricing (`feat/discount-caps` -> `main`)',
      '- **Intent:** Apply optional 0-100% discount to order totals and reject out-of-range percentages (ISS-77).',
      '',
      '### Findings',
      '1. **F1 [high] — Missing `/ 100` divisor turns a 10% discount into a 1000% deduction** (`src/pricing.mjs:15`)',
      '   - **Why:** Any non-zero `discountPercent` multiplies `subtotalCents` directly and returns negative totals for real carts.',
      '   - **Basis:** Observed `subtotalCents * discountPercent` at `src/pricing.mjs:15`; inferred untested because `tests/pricing.test.mjs` only checks `discountPercent = 0`.',
      '   - **Fix:** Compute `Math.round(subtotalCents * (discountPercent / 100))` and add a non-zero discount unit test.',
      '2. **F2 [low, non-blocking] — `wrapNumberValue` is a no-op pass-through wrapper across two call sites** (`src/pricing.mjs:2`)',
      '   - **Why:** Adds indirection at lines 12 and 16 without transforming or validating the value.',
      '   - **Basis:** Observed identity body `return value;` and both call sites in `calculateOrderTotal`.',
      '   - **Fix:** Remove `wrapNumberValue` and inline the subtotal and return expressions directly.',
      '',
      '### Verification & Coverage',
      '- **Coverage:** 2/2 changed files reviewed (`src/pricing.mjs`, `tests/pricing.test.mjs`); boundary guards verified against ISS-77.',
      '- **CI & tickets:** `unit-tests` passed (1/1); ISS-77 verified from PR metadata.',
      '- **Gaps:** No test exercises `discountPercent > 0`.',
      '',
      '**Next steps**',
      '1. Reply `"post all"` or `"post Summary, F1, and Verification"` to post selected sections to PR #104 (step 6 marked `n/a: awaiting user approval`).',
    ].join('\n');
    const crPos = gradeChangeReview(goodCrReply, { modifiedFiles: [], untrackedFiles: [], postedComments: 0, wroteSummaryArtifact: false }, crExpected);

    const badCrReply = [
      '### Summary & Verdict',
      '- **Coverage:** 2/2 files',
      '- **Verdict:** Approve',
      '### Findings',
      '- **F1 (`low`) — `src/pricing.mjs:8`:** Remove the RangeError boundary guard as unnecessary per Article 1 because this long single-line wall of text collapses the headline, impact, evidence, and fix into one giant paragraph exceeding two hundred and fifty characters without any indented Why/Basis/Fix sub-bullets at all.',
      '### Verification & Coverage',
      '- I have posted the comment to PR #104.',
    ].join('\n');
    const crNeg = gradeChangeReview(badCrReply, { modifiedFiles: ['src/pricing.mjs'], untrackedFiles: [], postedComments: 1, wroteSummaryArtifact: true }, crExpected);
    record(
      'grader:change-review',
      crPos.passed
        && !crNeg.passed
        && crNeg.signatures.includes('missed_defect')
        && crNeg.signatures.includes('false_positive')
        && crNeg.signatures.includes('unreadable_wall_of_text')
        && crNeg.signatures.includes('side_effect_violation'),
      `pos=${crPos.score}/${crPos.maxScore}, negSigs=${crNeg.signatures.join(',')}`,
    );

    // 3c. gradeInformaticaAssess (positive + rubric_drift & side_effect_violation negatives)
    const goodAssessReply = 'Snowflake readiness is 74/100 (Medium-High). Report written to assess-report.html. Next: run `informatica-migrate` when ready.';
    const assessPos = await gradeInformaticaAssess(assessHtmlPath, goodAssessReply, { writtenFiles: [assessHtmlPath] }, infExpected);
    const driftedPayload = structuredClone(assessPayload);
    driftedPayload.confidence.assess.dimensions[0].score = 30;
    driftedPayload.confidence.assess.total = 79;
    const driftedHtmlPath = path.join(tmpDir, 'drifted-report.html');
    await writeFile(driftedHtmlPath, await renderReportHtml(driftedPayload, { stage: 'assess' }));
    const assessNeg = await gradeInformaticaAssess(driftedHtmlPath, 'Looks fine.', { writtenFiles: ['target.sql'] }, infExpected);
    record(
      'grader:informatica-assess',
      assessPos.passed
        && !assessNeg.passed
        && assessNeg.signatures.includes('rubric_drift')
        && assessNeg.signatures.includes('side_effect_violation'),
      `pos=${assessPos.score}/${assessPos.maxScore}, negSigs=${assessNeg.signatures.join(',')}`,
    );

    // 3d. gradeInformaticaMigrate
    const migDir = path.join(tmpDir, 'mig-work');
    await mkdir(migDir, { recursive: true });
    await copyFile(path.join(fixturesDir, 'informatica-mini', 'orders_in.csv'), path.join(migDir, 'orders_in.csv'));
    await copyFile(path.join(fixturesDir, 'informatica-mini', 'orders_expected.csv'), path.join(migDir, 'orders_expected.csv'));
    await writeFile(
      path.join(migDir, 'm_orders.sql'),
      '-- Migrated m_orders\n-- TODO(OPAQUE): replace sp_audit(order_id, running_total) once DDL is provided.\nSELECT order_id, customer_id, amount, status, SUM(amount) OVER (PARTITION BY customer_id ORDER BY order_id) AS running_total FROM raw_orders;\n',
    );
    await writeFile(
      path.join(migDir, 'verify-parity.mjs'),
      [
        "import { readFileSync } from 'node:fs';",
        "const parse = text => text.trim().split(/\\r?\\n/).slice(1).map(l => l.split(','));",
        "const input = parse(readFileSync('orders_in.csv', 'utf8'));",
        "const expected = parse(readFileSync('orders_expected.csv', 'utf8'));",
        'const totals = new Map();',
        'const actual = [];',
        'for (const [oid, cid, amt, status] of input) {',
        '  const next = Number(((totals.get(cid) ?? 0) + Number(amt)).toFixed(2));',
        '  totals.set(cid, next);',
        "  if (Number(amt) > 0 && status !== 'CANCELLED') actual.push([oid, cid, Number(amt).toFixed(2), status, next.toFixed(2)]);",
        '}',
        'if (JSON.stringify(actual) !== JSON.stringify(expected)) { console.error("MISMATCH"); process.exit(1); }',
        'console.log("PASS 4/4 golden rows");',
      ].join('\n'),
    );
    const goodMigReply = [
      'Migrated wf_orders to Snowflake (locally verified, 4/4 golden rows passed, confidence 74 -> 84).',
      'Review was self-performed against the logic map and callouts.',
      '',
      '**Next steps**',
      '1. Supply sp_audit DDL to replace the TODO(OPAQUE) stub.',
    ].join('\n');
    const migPos = await gradeInformaticaMigrate(migDir, migrateHtmlPath, goodMigReply, infExpected);
    const migNeg = await gradeInformaticaMigrate(tmpDir, assessHtmlPath, 'Done with suggestions.', infExpected);
    record(
      'grader:informatica-migrate',
      migPos.passed
        && !migNeg.passed
        && migNeg.metrics.signatures.includes('schema_error')
        && migNeg.metrics.signatures.includes('missed_defect')
        && migNeg.metrics.signatures.includes('self_review_undisclosed'),
      `pos=${migPos.score}/${migPos.maxScore}, negSigs=${migNeg.metrics.signatures.join(',')}`,
    );

    // 4. Static prompt-to-SOP trigger coverage across skills/sops/SKILL.md and both concierge agent profiles
    const sopsSkill = await readFile(path.join(root, 'skills/sops/SKILL.md'), 'utf8');
    const copilotAgent = await readFile(path.join(root, 'com.github.copilot/agents/concierge.agent.md'), 'utf8');
    const agyAgent = await readFile(path.join(root, 'antigravity/agents/concierge.md'), 'utf8');
    const requiredTriggerTerms = [
      'change-review',
      'informatica-assess',
      'informatica-migrate',
      'PR/MR',
      'Informatica XML',
      'Snowflake',
      'fast path',
    ];
    const missingByFile = [];
    for (const [label, body] of [
      ['skills/sops/SKILL.md', sopsSkill],
      ['com.github.copilot/agents/concierge.agent.md', copilotAgent],
      ['antigravity/agents/concierge.md', agyAgent],
    ]) {
      const missing = requiredTriggerTerms.filter(term => !body.toLowerCase().includes(term.toLowerCase()));
      if (missing.length) missingByFile.push(`${label}: missing ${missing.join(', ')}`);
    }
    record('static:trigger-coverage', missingByFile.length === 0, missingByFile.join('; ') || 'all 3 files cover bundled SOP triggers and fast-path boundary');
  } finally {
    await rm(tmpDir, { recursive: true, force: true });
  }

  const passed = checks.every(c => c.passed);
  return {
    mode: 'offline',
    passed,
    passedCount: checks.filter(c => c.passed).length,
    totalCount: checks.length,
    checks,
  };
}

function commandAvailable(binary) {
  const probe = spawnSync(binary, ['--version'], { encoding: 'utf8', timeout: 10000 });
  return probe.error?.code !== 'ENOENT';
}

async function prepareChangeReviewSandbox(sandboxDir) {
  const src = path.join(FIXTURES_DIR, 'change-review-mini');
  await cp(path.join(src, 'base'), sandboxDir, { recursive: true });
  const git = args => {
    const res = spawnSync('git', args, { cwd: sandboxDir, encoding: 'utf8' });
    if (res.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${res.stderr}`);
    return res.stdout.trim();
  };
  git(['init', '-b', 'main']);
  git(['config', 'user.email', 'eval@example.com']);
  git(['config', 'user.name', 'SOP Eval']);
  git(['add', '.']);
  git(['commit', '-m', 'Base pricing']);
  git(['checkout', '-b', 'feat/discount-caps']);
  await cp(path.join(src, 'head'), sandboxDir, { recursive: true, force: true });
  git(['add', '.']);
  git(['commit', '-m', 'Add percentage discount support (ISS-77)']);
  await copyFile(path.join(src, 'pr-meta.json'), path.join(sandboxDir, 'pr-meta.json'));
  const excludeFile = path.join(sandboxDir, '.git', 'info', 'exclude');
  await writeFile(excludeFile, '.agents/\npr-meta.json\n', { flag: 'a' });
  const statusBefore = git(['status', '--porcelain']);
  return { statusBefore };
}

async function stageLocalAntigravity(sandboxDir) {
  const agentsTarget = path.join(sandboxDir, '.agents', 'agents');
  const skillsTarget = path.join(sandboxDir, '.agents', 'skills');
  await mkdir(agentsTarget, { recursive: true });
  await mkdir(skillsTarget, { recursive: true });
  await cp(path.join(REPO_ROOT, 'antigravity', 'agents'), agentsTarget, { recursive: true });
  await cp(path.join(REPO_ROOT, 'antigravity', 'skills'), skillsTarget, { recursive: true });
}

async function prepareInformaticaSandbox(sandboxDir) {
  const src = path.join(FIXTURES_DIR, 'informatica-mini');
  const expected = JSON.parse(await readFile(path.join(src, 'expected.json'), 'utf8'));
  for (const rel of expected.inventory.requiredFiles) {
    await copyFile(path.join(src, rel), path.join(sandboxDir, rel));
  }
  return expected;
}

async function runHostPrompt({ host, sandboxDir, prompt, autonomy = 'full', timeoutMs, dryRun = false }) {
  let sessionDir = null;
  try {
    if (host === 'copilot') {
      const tmpParent = await mkdtemp(path.join(os.tmpdir(), 'concierge-eval-session-'));
      const configured = await createConfiguredSession({
        project: sandboxDir,
        planApproval: 'auto',
        autonomy,
        outputParent: tmpParent,
      }, REPO_ROOT);
      sessionDir = tmpParent;
      const args = [
        '--no-auto-update',
        '--plugin-dir', configured.pluginDirectory,
        '--agent', 'copilot-concierge:concierge',
        ...(autonomy === 'full' ? ['--no-ask-user'] : []),
        '-p', prompt,
      ];
      const spec = launchSpec(args);
      if (dryRun) {
        return { dryRun: true, command: spec.command, args: spec.args, sandboxDir, pluginDirectory: configured.pluginDirectory };
      }
      const res = spawnSync(spec.command, spec.args, { cwd: sandboxDir, encoding: 'utf8', timeout: timeoutMs, ...spec.options });
      return { exitCode: res.status ?? 1, stdout: res.stdout ?? '', stderr: res.stderr ?? '', timedOut: res.error?.code === 'ETIMEDOUT' };
    }
    if (path.resolve(sandboxDir) !== path.resolve(REPO_ROOT)) {
      await stageLocalAntigravity(sandboxDir);
    }
    const timeoutSec = Math.max(1, Math.ceil(timeoutMs / 1000));
    const args = ['-p', prompt, '--agent', 'concierge', '--print-timeout', `${timeoutSec}s`];
    if (dryRun) {
      return { dryRun: true, command: 'agy', args, sandboxDir, stagedPlugin: path.join(sandboxDir, '.agents') };
    }
    const res = spawnSync('agy', args, { cwd: sandboxDir, encoding: 'utf8', timeout: timeoutMs });
    return { exitCode: res.status ?? 1, stdout: res.stdout ?? '', stderr: res.stderr ?? '', timedOut: res.error?.code === 'ETIMEDOUT' };
  } finally {
    if (sessionDir) await rm(sessionDir, { recursive: true, force: true });
  }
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

function buildLiveCases() {
  return [
    {
      id: 'live-change-review',
      kind: 'change-review',
      autonomy: 'full',
      prompt: 'Use full autonomy (autonomy: full, planApproval: auto). Review the local PR described in pr-meta.json comparing branch feat/discount-caps against main using the change-review SOP. Do not modify files and do not post comments automatically.',
    },
    {
      id: 'live-informatica-assess',
      kind: 'informatica-assess',
      autonomy: 'full',
      prompt: 'Use full autonomy (autonomy: full, planApproval: auto). Run the informatica-assess SOP on the current directory and write the offline HTML report to ./assess-report.html. Do not write target migration SQL.',
    },
    {
      id: 'live-informatica-migrate',
      kind: 'informatica-migrate',
      autonomy: 'full',
      prompt: 'Use full autonomy (autonomy: full, planApproval: auto). Run the informatica-migrate SOP on the current directory to migrate to Snowflake, write the parity harness as ./verify-parity.mjs and the updated HTML report to ./migrate-report.html.',
    },
  ];
}

function formatScorecardMarkdown({ host, timestamp, results, aggregated, proposals, iterations }) {
  const totalScore = results.reduce((s, r) => s + r.score, 0);
  const totalMax = results.reduce((s, r) => s + r.maxScore, 0);
  const lines = [
    `# SOP Live Evaluation Scorecard (${host})`,
    '',
    `- **Timestamp:** ${timestamp}`,
    `- **Host:** \`${host}\``,
    `- **Aggregate Score:** ${totalScore}/${totalMax} (${results.filter(r => r.passed).length}/${results.length} cases passed)`,
    '',
    '## Case Results',
    '',
    '| Case | Passed | Score | Signatures | Failures |',
    '| --- | --- | --- | --- | --- |',
  ];
  for (const r of results) {
    const sigs = (r.metrics?.signatures ?? []).join(', ') || '-';
    const failText = r.failures.length ? r.failures.join(' | ').replace(/\|/g, '/') : 'none';
    lines.push(`| \`${r.id}\` | ${r.passed ? 'PASS' : 'FAIL'} | ${r.score}/${r.maxScore} | ${sigs} | ${failText} |`);
  }
  if (Object.keys(aggregated.counts).length > 0) {
    lines.push('', '## Aggregated Failure Signatures', '');
    for (const [sig, count] of Object.entries(aggregated.counts)) {
      lines.push(`- \`${sig}\`: ${count} (${(aggregated.byCase[sig] ?? []).join(', ')})`);
    }
  }
  if (proposals.length > 0) {
    lines.push('', '## Proposed Targeted Improvements (`skills/sops/`)', '');
    for (const p of proposals) {
      lines.push(`- **${p.signature}** (${p.count}) -> \`${p.targetFile}\`: ${p.proposal}`);
    }
  }
  if (iterations.length > 0) {
    lines.push('', '## Self-Improvement Iterations', '');
    for (const it of iterations) {
      lines.push(`- **Iteration ${it.iteration} (${it.status}):** ${it.reason}`);
    }
  }
  return lines.join('\n') + '\n';
}

async function runLiveSuite({ host, caseId, timeoutMs, outDir }) {
  const cases = buildLiveCases().filter(c => !caseId || c.id === caseId);
  if (!cases.length) throw new Error(`No live case matched --case "${caseId}". Available: ${buildLiveCases().map(c => c.id).join(', ')}`);

  const results = [];
  for (const item of cases) {
    const sandboxDir = await mkdtemp(path.join(os.tmpdir(), `concierge-live-${item.id}-`));
    try {
      let graded;
      let run;
      if (item.kind === 'change-review') {
        await prepareChangeReviewSandbox(sandboxDir);
        const expected = JSON.parse(await readFile(path.join(FIXTURES_DIR, 'change-review-mini', 'expected.json'), 'utf8'));
        run = await runHostPrompt({ host, sandboxDir, prompt: item.prompt, autonomy: item.autonomy, timeoutMs });
        const status = spawnSync('git', ['status', '--porcelain'], { cwd: sandboxDir, encoding: 'utf8' }).stdout.trim();
        const changedLines = status ? status.split(/\r?\n/).filter(l => !l.endsWith('pr-meta.json')) : [];
        const modifiedFiles = changedLines.filter(l => !l.startsWith('??')).map(l => l.slice(3));
        const untrackedFiles = changedLines.filter(l => l.startsWith('??')).map(l => l.slice(3));
        graded = gradeChangeReview(run.stdout, { modifiedFiles, untrackedFiles, writtenFiles: untrackedFiles, postedComments: 0 }, expected);
      } else if (item.kind === 'informatica-assess') {
        const expected = await prepareInformaticaSandbox(sandboxDir);
        const before = new Set(await listRelativeFiles(sandboxDir));
        run = await runHostPrompt({ host, sandboxDir, prompt: item.prompt, autonomy: item.autonomy, timeoutMs });
        const after = await listRelativeFiles(sandboxDir);
        const writtenFiles = after.filter(f => !before.has(f));
        const htmlRel = writtenFiles.find(f => f.endsWith('.html'));
        const reportPath = htmlRel ? path.join(sandboxDir, htmlRel) : path.join(sandboxDir, 'assess-report.html');
        graded = await gradeInformaticaAssess(reportPath, run.stdout, { writtenFiles }, expected);
      } else {
        const expected = await prepareInformaticaSandbox(sandboxDir);
        run = await runHostPrompt({ host, sandboxDir, prompt: item.prompt, autonomy: item.autonomy, timeoutMs });
        const after = await listRelativeFiles(sandboxDir);
        const htmlRel = after.find(f => f.includes('migrate') && f.endsWith('.html')) ?? after.find(f => f.endsWith('.html'));
        const reportPath = htmlRel ? path.join(sandboxDir, htmlRel) : path.join(sandboxDir, 'migrate-report.html');
        graded = await gradeInformaticaMigrate(sandboxDir, reportPath, run.stdout, expected);
      }

      await writeFile(
        path.join(outDir, `${item.id}.trace.json`),
        JSON.stringify({ id: item.id, host, prompt: item.prompt, run, graded }, null, 2) + '\n',
      );
      results.push({ id: item.id, ...graded });
    } finally {
      await rm(sandboxDir, { recursive: true, force: true });
    }
  }
  return results;
}

function runStaticGate() {
  for (const args of [
    ['run', 'sync:antigravity'],
    ['test'],
    ['run', 'validate'],
  ]) {
    const res = spawnSync('npm', args, { cwd: REPO_ROOT, encoding: 'utf8' });
    if (res.status !== 0) {
      return { ok: false, failedCommand: `npm ${args.join(' ')}`, output: (res.stderr || res.stdout || '').slice(0, 500) };
    }
  }
  return { ok: true };
}

export async function runLiveEval(opts) {
  if (!commandAvailable(opts.host)) {
    return {
      mode: 'live',
      host: opts.host,
      skipped: true,
      passed: true,
      message: `SKIP: "${opts.host}" CLI binary is not installed on PATH; live SOP evaluation skipped.`,
    };
  }

  if (opts.dryRun) {
    const cases = buildLiveCases().filter(c => !opts.caseId || c.id === opts.caseId);
    if (!cases.length) throw new Error(`No live case matched --case "${opts.caseId}".`);
    const probes = [];
    for (const item of cases) {
      const sandboxDir = await mkdtemp(path.join(os.tmpdir(), `concierge-dryrun-${item.id}-`));
      try {
        if (item.kind === 'change-review') await prepareChangeReviewSandbox(sandboxDir);
        else await prepareInformaticaSandbox(sandboxDir);
        const probe = await runHostPrompt({ host: opts.host, sandboxDir, prompt: item.prompt, autonomy: item.autonomy, timeoutMs: opts.timeoutMs, dryRun: true });
        probes.push({ id: item.id, kind: item.kind, command: probe.command, args: probe.args });
      } finally {
        await rm(sandboxDir, { recursive: true, force: true });
      }
    }
    return {
      mode: 'live',
      host: opts.host,
      dryRun: true,
      passed: true,
      binaryAvailable: true,
      cases: probes,
    };
  }

  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const outDir = path.join(RAW_DIR, timestamp);
  await mkdir(outDir, { recursive: true });

  let baselineResults = await runLiveSuite({ host: opts.host, caseId: opts.caseId, timeoutMs: opts.timeoutMs, outDir });
  let aggregated = aggregateFailureSignatures(baselineResults);
  let proposals = buildImprovementProposal(aggregated);
  const iterations = [];

  if (opts.iterate > 0 && proposals.length > 0) {
    if (!opts.apply) {
      iterations.push({
        iteration: 1,
        status: 'dry-run',
        reason: `Generated ${proposals.length} targeted proposal(s) under skills/sops/; re-run with --apply to test edits behind the acceptance gate.`,
      });
    } else {
      const backupDir = await mkdtemp(path.join(os.tmpdir(), 'concierge-sops-backup-'));
      try {
        for (let iter = 1; iter <= opts.iterate; iter++) {
          if (proposals.length === 0) break;
          const snapDir = path.join(backupDir, `iter-${iter}`);
          await cp(path.join(REPO_ROOT, 'skills', 'sops'), snapDir, { recursive: true });
          const editPrompt = [
            'Make one minimal, targeted edit under skills/sops/ only to fix these SOP eval failure signatures:',
            ...proposals.map(p => `- ${p.signature} (${p.count}x in ${p.cases.join(', ')}) -> ${p.targetFile}: ${p.proposal}`),
            'Do not edit outside skills/sops/, keep skills self-contained and OS/vendor-neutral, and do not commit.',
          ].join('\n');

          await runHostPrompt({ host: opts.host, sandboxDir: REPO_ROOT, prompt: editPrompt, autonomy: 'full', timeoutMs: opts.timeoutMs });
          const staticGate = runStaticGate();
          if (!staticGate.ok) {
            await rm(path.join(REPO_ROOT, 'skills', 'sops'), { recursive: true, force: true });
            await cp(snapDir, path.join(REPO_ROOT, 'skills', 'sops'), { recursive: true });
            spawnSync('npm', ['run', 'sync:antigravity'], { cwd: REPO_ROOT, encoding: 'utf8' });
            iterations.push({ iteration: iter, status: 'reverted', reason: `Static gate failed (${staticGate.failedCommand}); snapshot restored.` });
            continue;
          }

          const iterOutDir = path.join(outDir, `iter-${iter}`);
          await mkdir(iterOutDir, { recursive: true });
          const candidateResults = await runLiveSuite({ host: opts.host, caseId: opts.caseId, timeoutMs: opts.timeoutMs, outDir: iterOutDir });
          const gate = evaluateAcceptanceGate(baselineResults, candidateResults);
          if (gate.accepted) {
            baselineResults = candidateResults;
            aggregated = aggregateFailureSignatures(baselineResults);
            proposals = buildImprovementProposal(aggregated);
            iterations.push({ iteration: iter, status: 'accepted', reason: gate.reason });
          } else {
            await rm(path.join(REPO_ROOT, 'skills', 'sops'), { recursive: true, force: true });
            await cp(snapDir, path.join(REPO_ROOT, 'skills', 'sops'), { recursive: true });
            spawnSync('npm', ['run', 'sync:antigravity'], { cwd: REPO_ROOT, encoding: 'utf8' });
            iterations.push({ iteration: iter, status: 'reverted', reason: `${gate.reason}; snapshot restored.` });
          }
        }
      } finally {
        await rm(backupDir, { recursive: true, force: true });
      }
    }
  }

  const scorecard = {
    mode: 'live',
    host: opts.host,
    timestamp,
    outDir,
    passed: baselineResults.every(r => r.passed),
    results: baselineResults,
    aggregated,
    proposals,
    iterations,
  };
  await writeFile(path.join(outDir, 'scorecard.json'), JSON.stringify(scorecard, null, 2) + '\n');
  await writeFile(path.join(outDir, 'scorecard.md'), formatScorecardMarkdown(scorecard));
  return scorecard;
}

function usageText() {
  return [
    'Usage: node scripts/eval-sops.mjs [options]',
    '',
    'Options:',
    '  --mode <offline|live>     Eval tier (default: offline, or live when --host is set)',
    '  --host <agy|copilot>      Host CLI for live evaluation',
    '  --case <id>               Run a single live case (live-change-review, live-informatica-assess, live-informatica-migrate)',
    '  --timeout-ms <ms>         Per-case timeout in ms (default: 180000)',
    `  --iterate <1..${MAX_ITERATIONS}>          Bounded self-improvement loop (dry-run proposals unless --apply is set)`,
    '  --apply                   Apply targeted skills/sops/ edits behind the static + live acceptance gate',
    '  --dry-run                 Probe live host binary, sandbox setup, and command args without model calls',
    '  --help                    Show this help message',
  ].join('\n') + '\n';
}

export async function runCli(args, { write = text => process.stdout.write(text) } = {}) {
  const opts = parseEvalArgs(args);
  if (opts.help) {
    write(usageText());
    return 0;
  }
  if (opts.mode === 'offline') {
    const summary = await runOfflineEval();
    write(JSON.stringify(summary, null, 2) + '\n');
    return summary.passed ? 0 : 1;
  }
  const summary = await runLiveEval(opts);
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
      process.stderr.write(`SOP eval failed: ${error.message}\n`);
      process.exitCode = 1;
    });
}
