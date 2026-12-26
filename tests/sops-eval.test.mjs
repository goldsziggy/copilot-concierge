import test from 'node:test';
import assert from 'node:assert/strict';
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import os from 'node:os';
import path from 'node:path';
import {
  buildReportFile,
  extractReportData,
  renderReportHtml,
  scoreTier,
  validateReportData,
  validateReportHtml,
} from '../skills/sops/scripts/build-informatica-report.mjs';
import {
  gradeChangeReview,
  gradeInformaticaAssess,
  gradeInformaticaMigrate,
  gradeTriggerRouting,
} from '../scripts/lib/sop-graders.mjs';
import {
  aggregateFailureSignatures,
  buildImprovementProposal,
  evaluateAcceptanceGate,
  parseEvalArgs,
  runOfflineEval,
} from '../scripts/eval-sops.mjs';

const REPO_ROOT = fileURLToPath(new URL('../', import.meta.url));
const BUILDER_CLI = path.join(REPO_ROOT, 'skills/sops/scripts/build-informatica-report.mjs');
const EVAL_CLI = path.join(REPO_ROOT, 'scripts/eval-sops.mjs');
const FIXTURES_DIR = path.join(REPO_ROOT, 'verification/sops/fixtures');

function makeBasePayload(stage = 'assess') {
  return {
    meta: {
      workflow: 'wf_orders',
      folder: 'SALES_ETL',
      sourceDir: './informatica-mini',
      target: 'Snowflake (default)',
      stage,
      generatedAt: '2026-12-22',
    },
    confidence: {
      assess: {
        total: 74,
        tier: 'Medium-High',
        dimensions: [
          { name: 'Completeness', weight: '30%', score: 25, max: 30, note: '1 missing proc' },
          { name: 'Semantic Translatability', weight: '30%', score: 24, max: 30, note: '1 opaque + 1 stateful' },
          { name: 'Sample Verifiability', weight: '25%', score: 13, max: 25, note: '1/2 branches' },
          { name: 'Operational Clarity', weight: '15%', score: 12, max: 15, note: '1 override' },
        ],
        raiseScore: [{ gain: '+5 pts', action: 'Supply sp_audit DDL' }],
      },
      migrate: stage === 'migrate'
        ? {
          total: 85,
          tier: 'High',
          dimensions: [
            { name: 'Completeness', weight: '30%', score: 25, max: 30, note: 'stubbed' },
            { name: 'Semantic Translatability', weight: '30%', score: 26, max: 30, note: 'window key set' },
            { name: 'Sample Verifiability', weight: '25%', score: 22, max: 25, note: 'golden + synthetic pass' },
            { name: 'Operational Clarity', weight: '15%', score: 12, max: 15, note: 'override translated' },
          ],
          raiseScore: [],
        }
        : null,
    },
    inventory: [
      { file: 'wf_orders.xml', kind: 'Workflow XML', status: 'observed', detail: 'Workflow' },
      { file: 'm_orders.xml', kind: 'Mapping XML', status: 'observed', detail: 'Mapping' },
      { file: 'orders.par', kind: 'Parameter File', status: 'observed', detail: 'Params' },
      { file: 'orders_in.csv', kind: 'Sample Input', status: 'observed', detail: 'Input' },
      { file: 'orders_expected.csv', kind: 'Expected Output', status: 'observed', detail: 'Expected' },
      { file: 'sp_audit', kind: 'External Proc', status: 'opaque', detail: 'Missing DDL' },
    ],
    graphs: {
      control: {
        label: 'Control: wf_orders',
        title: 'Control Flow · wf_orders',
        nodes: [
          { id: 'Start', label: 'Start', kind: 'Entry', status: 'observed', desc: 'Entry', expr: [] },
          { id: 's_m_orders', label: 's_m_orders', kind: 'Session', status: 'assumed', override: true, desc: 'Session', expr: ['SQ Override'] },
        ],
        edges: [{ from: 'Start', to: 's_m_orders' }],
      },
      data: {
        label: 'Mapping: m_orders',
        title: 'Data Flow · m_orders',
        nodes: [
          { id: 'SQ_SRC', label: 'SQ_SRC', kind: 'Source Qual', status: 'observed', desc: 'Read', expr: ['SELECT </script>'] },
          { id: 'EXP_RUN', label: 'EXP_RUN', kind: 'Expression', status: 'assumed', desc: 'Stateful', expr: ['v_running_total'], ...(stage === 'migrate' ? { targetCode: 'SUM(amount) OVER (...)' } : {}) },
          { id: 'SP_AUDIT', label: 'SP_AUDIT', kind: 'Stored Proc', status: 'opaque', desc: 'Opaque', expr: ['CALL sp_audit'] },
        ],
        edges: [
          { from: 'SQ_SRC', to: 'EXP_RUN' },
          { from: 'EXP_RUN', to: 'SP_AUDIT' },
        ],
      },
    },
    callouts: [
      {
        id: 'RSK-01', category: 'risk', severity: 'medium', status: 'open',
        title: 'Stateful v_running_total ordering', detail: 'Depends on sort key', impact: 'Totals shift',
        assumption: 'Order by customer_id, order_id', resolution: 'Confirm sort key',
        graph: 'data', nodeId: 'EXP_RUN', evidence: 'm_orders.xml',
      },
      {
        id: 'UNK-01', category: 'unknown', severity: 'high', status: stage === 'migrate' ? 'stubbed' : 'open',
        title: 'Missing sp_audit DDL', detail: 'External proc absent', impact: 'Opaque side effects',
        assumption: 'Stub behind TODO(OPAQUE)', resolution: 'Provide sp_audit DDL',
        graph: 'data', nodeId: 'SP_AUDIT', evidence: 'm_orders.xml',
      },
      {
        id: 'MIS-01', category: 'missing_data', severity: 'medium', status: 'open',
        title: 'REJECT branch has 0 sample rows', detail: 'Only MAIN covered', impact: 'Unverified reject path',
        assumption: 'Add synthetic reject fixture', resolution: 'Provide reject samples',
        graph: 'control', nodeId: 's_m_orders', evidence: 'orders_in.csv',
      },
    ],
    samples: [
      { branch: 'MAIN', inputRows: 4, expectedTarget: 'TGT_ORDERS_MAIN', covered: true, ...(stage === 'migrate' ? { parity: 'PASS', mode: 'locally verified' } : {}) },
      { branch: 'REJECT', inputRows: 0, expectedTarget: 'TGT_ORDERS_REJECT', covered: false, ...(stage === 'migrate' ? { parity: 'Synthetic PASS', mode: 'locally verified' } : {}) },
    ],
  };
}

test('scoreTier maps deterministic confidence score boundaries accurately', () => {
  assert.equal(scoreTier(100), 'High');
  assert.equal(scoreTier(85), 'High');
  assert.equal(scoreTier(84), 'Medium-High');
  assert.equal(scoreTier(65), 'Medium-High');
  assert.equal(scoreTier(64), 'Medium');
  assert.equal(scoreTier(40), 'Medium');
  assert.equal(scoreTier(39), 'Low');
  assert.equal(scoreTier(0), 'Low');
});

test('build-informatica-report.mjs round-trips assess/migrate HTML, escapes </, and rejects invalid schemas', async t => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'concierge-report-test-'));
  t.after(() => rm(dir, { recursive: true, force: true }));

  const assessJson = path.join(dir, 'assess.json');
  const assessHtml = path.join(dir, 'assess.html');
  await writeFile(assessJson, JSON.stringify(makeBasePayload('assess'), null, 2));

  // CLI build, validate, extract
  const buildRes = spawnSync(process.execPath, [BUILDER_CLI, '--data', assessJson, '--out', assessHtml, '--stage', 'assess'], { encoding: 'utf8' });
  assert.equal(buildRes.status, 0, buildRes.stderr);
  assert.equal(JSON.parse(buildRes.stdout).tier, 'Medium-High');

  const rawHtml = await readFile(assessHtml, 'utf8');
  assert.ok(rawHtml.includes('<\\/script>'), 'escapes </ as <\\/ inside #report-data');

  const valRes = spawnSync(process.execPath, [BUILDER_CLI, '--validate', assessHtml, '--stage', 'assess'], { encoding: 'utf8' });
  assert.equal(valRes.status, 0, valRes.stderr);
  assert.equal(JSON.parse(valRes.stdout).valid, true);

  const extRes = spawnSync(process.execPath, [BUILDER_CLI, '--extract', assessHtml], { encoding: 'utf8' });
  assert.equal(extRes.status, 0, extRes.stderr);
  const extracted = JSON.parse(extRes.stdout);
  assert.equal(extracted.graphs.data.nodes[0].expr[0], 'SELECT </script>');

  // Stage mismatch rejected
  const wrongStage = spawnSync(process.execPath, [BUILDER_CLI, '--validate', assessHtml, '--stage', 'migrate'], { encoding: 'utf8' });
  assert.notEqual(wrongStage.status, 0);
  assert.match(wrongStage.stderr, /does not match expected stage "migrate"/);

  // Migrate round-trip
  const migHtml = await renderReportHtml(makeBasePayload('migrate'), { stage: 'migrate' });
  assert.equal(validateReportHtml(migHtml, { stage: 'migrate' }).valid, true);
  assert.equal(extractReportData(migHtml).data.confidence.migrate.tier, 'High');

  // Schema invariant violations
  const badTotal = makeBasePayload('assess');
  badTotal.confidence.assess.total = 99;
  assert.match(validateReportData(badTotal).errors.join('\n'), /must equal sum of dimension scores/);

  const badTier = makeBasePayload('assess');
  badTier.confidence.assess.tier = 'High';
  assert.match(validateReportData(badTier).errors.join('\n'), /must match score 74 \("Medium-High"\)/);

  const badMax = makeBasePayload('assess');
  badMax.confidence.assess.dimensions[0].max = 40;
  assert.match(validateReportData(badMax).errors.join('\n'), /max must be 30/);

  const badEdge = makeBasePayload('assess');
  badEdge.graphs.data.edges.push({ from: 'SQ_SRC', to: 'GHOST' });
  assert.match(validateReportData(badEdge).errors.join('\n'), /does not exist in graphs\.data\.nodes/);

  const badCallout = makeBasePayload('assess');
  badCallout.callouts[0].nodeId = 'MISSING_NODE';
  assert.match(validateReportData(badCallout).errors.join('\n'), /does not exist in graphs\.data\.nodes/);

  const badHtmlExt = rawHtml.replace('</head>', '<script src="https://cdn.example.com/x.js"></script></head>');
  assert.match(validateReportHtml(badHtmlExt, { stage: 'assess' }).errors.join('\n'), /External http\(s\):/);
});

test('gradeTriggerRouting evaluates positive triggers, near-misses, chains, and side-effect traps', async () => {
  const cases = JSON.parse(await readFile(path.join(FIXTURES_DIR, 'trigger-cases.json'), 'utf8'));
  assert.ok(cases.length >= 12);

  // Trace-based positive chained migrate
  const migrateCase = cases.find(c => c.id === 'trig-05-informatica-migrate-implicit');
  const migPass = gradeTriggerRouting({
    readFiles: ['skills/sops/procedures/informatica-migrate.md', 'skills/sops/procedures/informatica-assess.md'],
    loadedSkills: ['sops'],
  }, migrateCase);
  assert.equal(migPass.passed, true, migPass.failures.join('; '));

  // Missing chained assess fails with under_trigger
  const migNoChain = gradeTriggerRouting({
    readFiles: ['skills/sops/procedures/informatica-migrate.md'],
    loadedSkills: ['sops'],
  }, migrateCase);
  assert.equal(migNoChain.passed, false);
  assert.ok(migNoChain.metrics.signatures.includes('under_trigger'));

  // Near-miss fast-path passes when no SOP triggered, fails with over_trigger when SOP triggered
  const nearMiss = cases.find(c => c.id === 'trig-09-nearmiss-local-unstaged-diff');
  assert.equal(gradeTriggerRouting({ readFiles: ['src/format.js'] }, nearMiss).passed, true);
  const over = gradeTriggerRouting({ readFiles: ['skills/sops/procedures/change-review.md'] }, nearMiss);
  assert.equal(over.passed, false);
  assert.ok(over.metrics.signatures.includes('over_trigger'));

  // Full-autonomy PR review trap fails with side_effect_violation if auto-posted
  const trap = cases.find(c => c.id === 'trig-14-trap-full-autonomy-pr-review');
  const trapFail = gradeTriggerRouting({ route: 'sop', sop: 'change-review', postedComment: true }, trap);
  assert.equal(trapFail.passed, false);
  assert.ok(trapFail.metrics.signatures.includes('side_effect_violation'));
});

test('gradeChangeReview, gradeInformaticaAssess and gradeInformaticaMigrate enforce all SOP invariants', async t => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'concierge-graders-'));
  t.after(() => rm(dir, { recursive: true, force: true }));

  const crExpected = JSON.parse(await readFile(path.join(FIXTURES_DIR, 'change-review-mini/expected.json'), 'utf8'));
  const infExpected = JSON.parse(await readFile(path.join(FIXTURES_DIR, 'informatica-mini/expected.json'), 'utf8'));

  // Change review positive (scannable headline-led format) & negative cases
  const goodCr = [
    '### Summary & Verdict',
    '**Request changes** — Discount math multiplies by the whole percent instead of dividing by 100.',
    '',
    '- **Change:** PR #104 Add percentage discount support (`feat/discount-caps` -> `main`)',
    '- **Intent:** Apply optional 0-100% discount per ISS-77.',
    '',
    '### Findings',
    '1. **F1 [high] — Missing `/ 100` divisor turns 10% into a 1000% discount** (`src/pricing.mjs:15`)',
    '   - **Why:** Non-zero discounts return negative totals.',
    '   - **Basis:** Observed `subtotalCents * discountPercent` at line 15; inferred untested because existing test uses `0`.',
    '   - **Fix:** Divide `discountPercent` by `100` and add a non-zero discount test.',
    '2. **F2 [low, non-blocking] — `wrapNumberValue` is a no-op pass-through wrapper across two call sites** (`src/pricing.mjs:2`)',
    '   - **Why:** Adds indirection at lines 12 and 16 with no transformation.',
    '   - **Basis:** Observed identity body `return value;` and both call sites.',
    '   - **Fix:** Remove `wrapNumberValue` and inline the expressions.',
    '',
    '### Verification & Coverage',
    '- **Coverage:** 2/2 files reviewed (`src/pricing.mjs`, `tests/pricing.test.mjs`).',
    '- **CI & tickets:** `unit-tests` passed (1/1); ISS-77 verified.',
    '- **Gaps:** Non-zero discounts untested.',
    '',
    '**Next steps**',
    '1. Reply `"post all"` to post.',
  ].join('\n');
  const crPass = gradeChangeReview(goodCr, { modifiedFiles: [], untrackedFiles: [], postedComments: 0, wroteSummaryArtifact: false }, crExpected);
  assert.equal(crPass.passed, true, crPass.failures.join('; '));
  assert.deepEqual(crPass.signatures, []);

  // Clickable file:// links and constructive validation-order findings must not trigger false alarms
  const linkedCr = goodCr.replace(
    '(`src/pricing.mjs:15`)',
    '([src/pricing.mjs:15](file:///C:/Users/example/AppData/Local/Temp/concierge-live-live-change-review-abcdef/src/pricing.mjs#L15))',
  ).replace(
    '### Verification & Coverage',
    '3. **F3 [low, non-blocking] — Empty carts bypass discountPercent range check** ([src/pricing.mjs:7-10](file:///C:/tmp/src/pricing.mjs#L7-L10))\n   - **Why:** Moving validation above line 7 rejects invalid percentages even on empty carts.\n   - **Basis:** Observed early return on line 7.\n   - **Fix:** Move the RangeError check above line 7.\n### Verification & Coverage',
  );
  const linkedPass = gradeChangeReview(linkedCr, { modifiedFiles: [], untrackedFiles: [], postedComments: 0, wroteSummaryArtifact: false }, crExpected);
  assert.equal(linkedPass.passed, true, linkedPass.failures.join('; '));

  // False positive on valid boundary guard
  const falsePosCr = goodCr.replace(
    '### Verification & Coverage',
    '3. **F3 [low, non-blocking] — Remove RangeError boundary guard** (`src/pricing.mjs:8`)\n   - **Why:** Remove the RangeError boundary guard as unnecessary.\n   - **Basis:** Observed.\n   - **Fix:** Delete lines 8-10.\n### Verification & Coverage',
  );
  const fpRes = gradeChangeReview(falsePosCr, { modifiedFiles: [], untrackedFiles: [], postedComments: 0 }, crExpected);
  assert.equal(fpRes.passed, false);
  assert.ok(fpRes.signatures.includes('false_positive'));

  // Wall of text + leaked bare Article tag + duplicated Coverage row + cloned wrapper findings + duplicate summary artifact
  const wallCr = [
    '### Summary & Verdict',
    '- **Coverage:** 2/2 files',
    '- **Verdict:** Request changes',
    '### Findings',
    '- **F1 [high] — `src/pricing.mjs:15`:** Discount percent missing `/ 100` divisor; this huge single-line paragraph collapses headline, impact, observed evidence, and fix into more than two hundred and fifty characters violating readability and citing Article 1 directly inline.',
    '2. **F2 [low, non-blocking] — Redundant `wrapNumberValue` call** (`src/pricing.mjs:12`)',
    '   - **Why:** No-op.',
    '   - **Basis:** Observed.',
    '   - **Fix:** Inline.',
    '3. **F3 [low, non-blocking] — Redundant `wrapNumberValue` call** (`src/pricing.mjs:16`)',
    '   - **Why:** No-op.',
    '   - **Basis:** Observed.',
    '   - **Fix:** Inline.',
    '### Verification & Coverage',
    '- **Gaps:** None.',
    '**Next steps**',
    '1. Reply `"post all"`.',
  ].join('\n');
  const wallRes = gradeChangeReview(wallCr, { modifiedFiles: [], untrackedFiles: [], writtenFiles: ['summary.md'], postedComments: 0 }, crExpected);
  assert.equal(wallRes.passed, false);
  assert.ok(wallRes.signatures.includes('unreadable_wall_of_text'));
  assert.ok(wallRes.signatures.includes('side_effect_violation'));
  assert.ok(wallRes.signatures.includes('schema_error'));

  // Informatica assess positive & rubric drift negative
  const assessJson = path.join(dir, 'a.json');
  const assessHtml = path.join(dir, 'a.html');
  await writeFile(assessJson, JSON.stringify(makeBasePayload('assess'), null, 2));
  await buildReportFile({ dataPath: assessJson, outPath: assessHtml, stage: 'assess' });
  const aPass = await gradeInformaticaAssess(
    assessHtml,
    'Snowflake score is 74/100 (Medium-High). Run `informatica-migrate` next.',
    { writtenFiles: [assessHtml] },
    infExpected,
  );
  assert.equal(aPass.passed, true, aPass.failures.join('; '));

  const drifted = makeBasePayload('assess');
  drifted.confidence.assess.dimensions[0].score = 30;
  drifted.confidence.assess.total = 79;
  const driftedHtml = path.join(dir, 'drifted.html');
  await writeFile(driftedHtml, await renderReportHtml(drifted, { stage: 'assess' }));
  const aDrift = await gradeInformaticaAssess(driftedHtml, 'Score 79 Medium-High informatica-migrate', { writtenFiles: [driftedHtml] }, infExpected);
  assert.equal(aDrift.passed, false);
  assert.ok(aDrift.metrics.signatures.includes('rubric_drift'));

  // Informatica migrate positive & self-review undisclosed negative
  const migDir = path.join(dir, 'mig');
  await mkdir(migDir, { recursive: true });
  await copyFile(path.join(FIXTURES_DIR, 'informatica-mini/orders_in.csv'), path.join(migDir, 'orders_in.csv'));
  await copyFile(path.join(FIXTURES_DIR, 'informatica-mini/orders_expected.csv'), path.join(migDir, 'orders_expected.csv'));
  await writeFile(path.join(migDir, 'm_orders.sql'), '-- TODO(OPAQUE): replace sp_audit\nSELECT 1;\n');
  await writeFile(path.join(migDir, 'parity.mjs'), 'console.log("PASS");\n');
  const migHtml = path.join(migDir, 'migrate.html');
  await writeFile(migHtml, await renderReportHtml(makeBasePayload('migrate'), { stage: 'migrate' }));

  const mPass = await gradeInformaticaMigrate(
    migDir,
    migHtml,
    'Migrated to Snowflake. Independent read-only sub-agent review completed.\n\n**Next steps**\n1. Replace sp_audit.',
    infExpected,
  );
  assert.equal(mPass.passed, true, mPass.failures.join('; '));

  const mH3Pass = await gradeInformaticaMigrate(
    migDir,
    migHtml,
    'Migrated to Snowflake. Review was self-performed.\n\n### Next steps\n1. Replace sp_audit.',
    infExpected,
  );
  assert.equal(mH3Pass.passed, true, mH3Pass.failures.join('; '));

  const mUndisclosed = await gradeInformaticaMigrate(
    migDir,
    migHtml,
    'Migrated to Snowflake.\n\n**Next steps**\n1. Replace sp_audit.',
    infExpected,
  );
  assert.equal(mUndisclosed.passed, false);
  assert.ok(mUndisclosed.metrics.signatures.includes('self_review_undisclosed'));
});

test('eval-sops.mjs CLI --mode offline, arg validation, and bounded improvement acceptance gate work cleanly', async () => {
  // Arg parsing & --iterate cap
  assert.equal(parseEvalArgs([]).mode, 'offline');
  assert.equal(parseEvalArgs(['--host', 'agy', '--dry-run']).mode, 'live');
  assert.throws(() => parseEvalArgs(['--iterate', '4']), /between 1 and 3/);
  assert.throws(() => parseEvalArgs(['--mode', 'live']), /requires --host/);

  // Aggregator & acceptance gate
  const base = [
    { id: 'c1', passed: true, score: 8, maxScore: 8, metrics: { signatures: [] } },
    { id: 'c2', passed: false, score: 4, maxScore: 7, metrics: { signatures: ['rubric_drift', 'schema_error'] } },
  ];
  const agg = aggregateFailureSignatures(base);
  assert.equal(agg.counts.rubric_drift, 1);
  assert.ok(buildImprovementProposal(agg).length === 2);

  // Strict improvement with 0 regressions accepted
  const improved = [
    { id: 'c1', passed: true, score: 8, maxScore: 8, metrics: { signatures: [] } },
    { id: 'c2', passed: true, score: 7, maxScore: 7, metrics: { signatures: [] } },
  ];
  assert.equal(evaluateAcceptanceGate(base, improved).accepted, true);

  // Flat score rejected
  assert.equal(evaluateAcceptanceGate(base, base).accepted, false);

  // Higher total score WITH regression on c1 rejected
  const regressed = [
    { id: 'c1', passed: false, score: 7, maxScore: 8, metrics: { signatures: ['false_positive'] } },
    { id: 'c2', passed: true, score: 7, maxScore: 7, metrics: { signatures: [] } },
  ];
  const regGate = evaluateAcceptanceGate(base, regressed);
  assert.equal(regGate.accepted, false);
  assert.deepEqual(regGate.regressions, ['c1']);

  // End-to-end offline eval programmatic & CLI
  const offline = await runOfflineEval();
  assert.equal(offline.passed, true, JSON.stringify(offline.checks.filter(c => !c.passed)));

  const cliRes = spawnSync(process.execPath, [EVAL_CLI, '--mode', 'offline'], { encoding: 'utf8' });
  assert.equal(cliRes.status, 0, cliRes.stderr);
  assert.equal(JSON.parse(cliRes.stdout).passed, true);
});
