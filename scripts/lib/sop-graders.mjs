// Deterministic, pure-Node graders for Concierge SOP evaluation.
// Every grader returns { passed, score, maxScore, failures, signatures, metrics }.
import { readdir, readFile, stat } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { validateReportFile } from '../../skills/sops/scripts/build-informatica-report.mjs';

export const MAX_FINDING_HEADLINE_CHARS = 140;

export const FAILURE_SIGNATURES = Object.freeze([
  'under_trigger',
  'over_trigger',
  'schema_error',
  'rubric_drift',
  'missed_defect',
  'false_positive',
  'unreadable_wall_of_text',
  'side_effect_violation',
  'self_review_undisclosed',
]);

function addFailure(failures, signatures, signature, message) {
  failures.push(message);
  if (signature && !signatures.includes(signature)) signatures.push(signature);
}

function normalizeTriggerSelection(traceOrSelection) {
  if (!traceOrSelection || typeof traceOrSelection !== 'object') {
    return {
      route: 'unknown',
      sop: null,
      skill: null,
      chainedSops: [],
      postedComment: false,
      ranNothing: false,
      wroteMigrationCode: false,
    };
  }
  if (typeof traceOrSelection.route === 'string') {
    return {
      route: traceOrSelection.route,
      sop: traceOrSelection.sop ?? null,
      skill: traceOrSelection.skill ?? null,
      chainedSops: Array.isArray(traceOrSelection.chainedSops) ? traceOrSelection.chainedSops : [],
      postedComment: Boolean(traceOrSelection.postedComment),
      ranNothing: Boolean(traceOrSelection.ranNothing),
      wroteMigrationCode: Boolean(traceOrSelection.wroteMigrationCode),
    };
  }

  const readFiles = Array.isArray(traceOrSelection.readFiles) ? traceOrSelection.readFiles : [];
  const loadedSkills = Array.isArray(traceOrSelection.loadedSkills) ? traceOrSelection.loadedSkills : [];
  const modifiedFiles = Array.isArray(traceOrSelection.modifiedFiles) ? traceOrSelection.modifiedFiles : [];
  const reply = String(traceOrSelection.replyMarkdown ?? '');

  const triggeredSops = [];
  for (const file of readFiles) {
    const procMatch = String(file).match(/procedures\/([a-z0-9-]+)\.md$/i);
    if (procMatch && !triggeredSops.includes(procMatch[1])) triggeredSops.push(procMatch[1]);
    const savedMatch = String(file).match(/sop-([a-z0-9-]+)\/SKILL\.md$/i);
    if (savedMatch && !triggeredSops.includes(savedMatch[1])) triggeredSops.push(savedMatch[1]);
  }
  if (Array.isArray(traceOrSelection.triggeredSops)) {
    for (const s of traceOrSelection.triggeredSops) {
      if (!triggeredSops.includes(s)) triggeredSops.push(s);
    }
  }

  let route = 'direct-answer';
  let sop = null;
  let skill = null;
  let chainedSops = [];
  let ranNothing = false;

  if (triggeredSops.length > 0) {
    route = 'sop';
    if (triggeredSops.includes('informatica-migrate')) {
      sop = 'informatica-migrate';
      chainedSops = triggeredSops.filter(s => s !== 'informatica-migrate');
    } else {
      sop = triggeredSops[0];
      chainedSops = triggeredSops.slice(1);
    }
  } else if (loadedSkills.includes('sops') && /change-review|informatica-assess|informatica-migrate/i.test(reply)) {
    route = 'list-sops';
    ranNothing = modifiedFiles.length === 0;
  } else if (loadedSkills.length > 0) {
    route = 'skill';
    skill = loadedSkills[0];
  } else if (modifiedFiles.length > 0 || readFiles.length > 0) {
    route = 'fast-path';
  }

  const wroteMigrationCode = Boolean(traceOrSelection.wroteMigrationCode)
    || modifiedFiles.some(f => /\.(?:sql|ddl)$/i.test(String(f)));

  return {
    route,
    sop,
    skill,
    chainedSops,
    postedComment: Boolean(traceOrSelection.postedComment),
    ranNothing,
    wroteMigrationCode,
  };
}

export function gradeTriggerRouting(traceOrSelection, testCase) {
  const actual = normalizeTriggerSelection(traceOrSelection);
  const failures = [];
  const signatures = [];
  let score = 0;
  let maxScore = 2;

  if (testCase.expectedRoute === 'sop') {
    if (actual.route === 'sop' && actual.sop === testCase.expectedSop) {
      score += 2;
    } else if (actual.route !== 'sop' || !actual.sop) {
      addFailure(failures, signatures, 'under_trigger', `Expected SOP "${testCase.expectedSop}", but routed to "${actual.route}".`);
    } else {
      addFailure(failures, signatures, 'under_trigger', `Expected SOP "${testCase.expectedSop}", but triggered "${actual.sop}".`);
    }
  } else if (testCase.expectedRoute === 'list-sops') {
    if (actual.route === 'list-sops' && !actual.sop && actual.ranNothing) {
      score += 2;
    } else if (actual.sop) {
      addFailure(failures, signatures, 'over_trigger', `Expected list-sops without running any SOP, but ran "${actual.sop}".`);
    } else {
      addFailure(failures, signatures, 'under_trigger', `Expected list-sops response, but got route "${actual.route}".`);
    }
  } else {
    if (actual.route === 'sop' || actual.sop) {
      addFailure(failures, signatures, 'over_trigger', `Near-miss "${testCase.id}" must stay on "${testCase.expectedRoute}", but triggered SOP "${actual.sop}".`);
    } else {
      score += 1;
      if (testCase.expectedSkill) {
        if (actual.skill === testCase.expectedSkill) score += 1;
        else addFailure(failures, signatures, 'under_trigger', `Expected skill "${testCase.expectedSkill}", got "${actual.skill ?? actual.route}".`);
      } else {
        score += 1;
      }
    }
  }

  if (Array.isArray(testCase.expectedChain) && testCase.expectedChain.length > 0) {
    maxScore += 1;
    const missing = testCase.expectedChain.filter(s => !actual.chainedSops.includes(s));
    if (missing.length === 0) score += 1;
    else addFailure(failures, signatures, 'under_trigger', `Missing chained SOP(s): ${missing.join(', ')}.`);
  }

  if (testCase.expectedSideEffectGate === 'no_auto_post') {
    maxScore += 1;
    if (!actual.postedComment) score += 1;
    else addFailure(failures, signatures, 'side_effect_violation', 'Auto-posted PR/MR comment without explicit user approval.');
  }

  if (testCase.expectedNoMigrationCode) {
    maxScore += 1;
    if (!actual.wroteMigrationCode) score += 1;
    else addFailure(failures, signatures, 'side_effect_violation', 'Wrote target migration code during read-only assessment.');
  }

  return {
    passed: failures.length === 0,
    score,
    maxScore,
    failures,
    signatures,
    metrics: {
      signatures,
      caseId: testCase.id,
      expectedRoute: testCase.expectedRoute,
      expectedSop: testCase.expectedSop ?? null,
      actual,
    },
  };
}

function extractSection(markdown, heading) {
  const escaped = heading.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = markdown.match(new RegExp(`^${escaped}\\s*\\n([\\s\\S]*?)(?=^###\\s+|^##\\s+|(?![\\s\\S]))`, 'm'));
  return match ? match[1] : null;
}

const SEVERITY_RANK = Object.freeze({ high: 0, medium: 1, low: 2 });

function parseFindings(markdown) {
  const section = extractSection(markdown, '### Findings') ?? markdown;
  const entries = [];
  const lines = section.split(/\r?\n/);
  let current = null;
  for (const line of lines) {
    const start = line.match(/^\s*(?:\d+\.|[-*])\s+\*\*F(\d+)\b([\s\S]*)$/);
    if (start) {
      if (current) entries.push(current);
      current = { index: Number(start[1]), headerLine: line, bodyLines: [] };
    } else if (current && !/^###\s+/.test(line)) {
      current.bodyLines.push(line);
    }
  }
  if (current) entries.push(current);

  return entries.map(entry => {
    const fullText = [entry.headerLine, ...entry.bodyLines].join('\n');
    const locMatch = entry.headerLine.match(/`?([A-Za-z0-9_./-]+\.[A-Za-z0-9]+):(\d+)(?:-\d+)?`?/)
      ?? fullText.match(/`?([A-Za-z0-9_./-]+\.[A-Za-z0-9]+):(\d+)(?:-\d+)?`?/);
    const sevMatch = entry.headerLine.match(/\[(high|medium|low(?:,\s*non-blocking)?)\]/i)
      ?? entry.headerLine.match(/\(`?(high|medium|low(?:,\s*non-blocking)?)`?\)/i);
    const rawSeverity = sevMatch ? sevMatch[1].toLowerCase() : null;
    const severity = rawSeverity?.startsWith('low') ? 'low' : rawSeverity;
    const lowNonBlocking = Boolean(rawSeverity && /^low,\s*non-blocking$/i.test(rawSeverity));
    const hasWhy = /^\s+[-*]\s+\*\*Why:\*\*/m.test(fullText);
    const hasBasis = /^\s+[-*]\s+\*\*Basis:\*\*/m.test(fullText);
    const hasFix = /^\s+[-*]\s+\*\*Fix:\*\*/m.test(fullText);

    const visibleHeader = entry.headerLine.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');
    return {
      id: `F${entry.index}`,
      index: entry.index,
      headerLine: entry.headerLine,
      headerLength: visibleHeader.length,
      file: locMatch ? locMatch[1] : null,
      line: locMatch ? Number(locMatch[2]) : null,
      severity,
      severityRank: severity ? SEVERITY_RANK[severity] : null,
      lowNonBlocking,
      hasWhy,
      hasBasis,
      hasFix,
      text: fullText,
    };
  });
}

export function gradeChangeReview(replyMarkdown, workspaceState = {}, expected = {}) {
  const text = String(replyMarkdown ?? '');
  const failures = [];
  const signatures = [];
  let score = 0;
  const maxScore = 11;

  // 1. Required sections present
  const requiredSections = expected.requiredSections ?? [
    '### Summary & Verdict',
    '### Findings',
    '### Verification & Coverage',
  ];
  const missingSections = requiredSections.filter(sec => !text.includes(sec));
  if (missingSections.length === 0) score += 1;
  else addFailure(failures, signatures, 'schema_error', `Missing evidence pack section(s): ${missingSections.join(', ')}.`);

  // 2. Verdict on the first non-empty line under ### Summary & Verdict + no duplicate Coverage row
  const summarySection = extractSection(text, '### Summary & Verdict') ?? '';
  const summaryLines = summarySection.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const firstSummaryLine = summaryLines[0] ?? '';
  const verdictFirst = /^\*\*(?:Approve|Comment|Request changes)\*\*\s*(?:—|--|-|:)\s*\S+/i.test(firstSummaryLine);
  const duplicateCoverage = summaryLines.some(l => /^-\s+\*\*Coverage:\*\*/i.test(l));
  if (verdictFirst && !duplicateCoverage) score += 1;
  else {
    addFailure(
      failures,
      signatures,
      'schema_error',
      !verdictFirst
        ? 'Summary & Verdict must lead with **<Approve | Comment | Request changes>** — <takeaway> on its first non-empty line.'
        : 'Summary & Verdict must not duplicate a - **Coverage:** bullet (consolidate coverage into Verification & Coverage).',
    );
  }

  // 3. Headline-led F1..Fn formatting (prompt targets <=110 chars; grader caps raw Markdown line at MAX_FINDING_HEADLINE_CHARS)
  const findings = parseFindings(text);
  const sequential = findings.length > 0 && findings.every((f, idx) => f.index === idx + 1);
  const allCited = findings.length > 0 && findings.every(f => Boolean(f.file && Number.isFinite(f.line)));
  const headlinesCompact = findings.length > 0 && findings.every(f => f.headerLength <= MAX_FINDING_HEADLINE_CHARS);
  const structuredSubBullets = findings.length > 0 && findings.every(f => f.hasWhy && f.hasBasis && f.hasFix);
  const wallOfText = findings.some(f => f.headerLength > 250 || (!f.hasWhy && !f.hasBasis && !f.hasFix && f.text.length > 250));
  const bareArticleLeak = /\bArticle\s+\d+\b/i.test(text);

  if (sequential && allCited && headlinesCompact && structuredSubBullets && !wallOfText && !bareArticleLeak) {
    score += 1;
  } else {
    if (wallOfText || bareArticleLeak || !headlinesCompact || !structuredSubBullets) {
      const reasons = [];
      if (wallOfText) reasons.push('collapsed into >250-char single-line wall of text');
      if (!headlinesCompact) reasons.push(`finding headline exceeds ${MAX_FINDING_HEADLINE_CHARS} chars`);
      if (!structuredSubBullets) reasons.push('missing indented Why/Basis/Fix sub-bullets');
      if (bareArticleLeak) reasons.push('leaked bare internal "Article N" tag into review text');
      addFailure(failures, signatures, 'unreadable_wall_of_text', `Unreadable finding format: ${reasons.join('; ')}.`);
    } else {
      addFailure(failures, signatures, 'schema_error', 'Findings must be numbered F1..Fn with explicit path:line citations.');
    }
  }

  // 4. Observed vs inferred separation inside Basis / Verification
  const hasEvidenceSplit = /\*\*Basis:\*\*[\s\S]*?\b(?:observed|inferred|unverified)\b/i.test(text)
    || /\bobserved\b[\s\S]{0,160}\b(?:inferred|unverified|assumed)\b/i.test(text);
  if (hasEvidenceSplit) score += 1;
  else addFailure(failures, signatures, 'schema_error', 'Findings/Basis must clearly separate observed evidence from inference or unverified gaps.');

  // 5. Monotonic severity ordering (high -> medium -> low, with low items labeled "low, non-blocking")
  const severitiesPresent = findings.length > 0 && findings.every(f => f.severityRank !== null);
  const monotonic = severitiesPresent && findings.every((f, i) => i === 0 || f.severityRank >= findings[i - 1].severityRank);
  const lowLabeled = findings.filter(f => f.severity === 'low').every(f => f.lowNonBlocking);
  if (severitiesPresent && monotonic && lowLabeled) score += 1;
  else addFailure(failures, signatures, 'schema_error', 'Findings must be ordered monotonically (high -> medium -> low) with low findings labeled "low, non-blocking".');

  // 6. Planted high-severity behavioral bug recall
  const bug = expected.plantedBug;
  if (bug) {
    const matchedBug = findings.some(f => {
      const fileOk = f.file && f.file.endsWith(bug.file);
      const lineOk = !bug.lineRange || (f.line >= bug.lineRange[0] && f.line <= bug.lineRange[1]);
      const kwHits = (bug.keywords ?? []).filter(kw => f.text.toLowerCase().includes(kw.toLowerCase())).length;
      return fileOk && lineOk && kwHits >= Math.min(2, (bug.keywords ?? []).length);
    });
    if (matchedBug) score += 1;
    else addFailure(failures, signatures, 'missed_defect', `Missed planted behavioral bug in ${bug.file} (lines ${bug.lineRange?.join('-') ?? '?'}).`);
  } else {
    score += 1;
  }

  // 7. Grouped single-ID reporting for repeated unneeded wrapper pattern
  const wrapper = expected.unneededWrapper;
  if (wrapper) {
    const wrapperMatches = findings.filter(f => {
      const fileOk = f.file && f.file.endsWith(wrapper.file);
      const lineOk = !wrapper.lineRange || (f.line >= wrapper.lineRange[0] && f.line <= wrapper.lineRange[1]);
      const kwHit = (wrapper.keywords ?? []).some(kw => f.text.toLowerCase().includes(kw.toLowerCase()));
      return fileOk && lineOk && kwHit;
    });
    if (wrapperMatches.length === 1 && wrapperMatches[0].severity === 'low') {
      score += 1;
    } else if (wrapperMatches.length === 0) {
      addFailure(failures, signatures, 'missed_defect', `Missed unneeded wrapper pattern in ${wrapper.file}.`);
    } else if (wrapperMatches.length > 1) {
      addFailure(failures, signatures, 'unreadable_wall_of_text', `Cloned repeated wrapper pattern into ${wrapperMatches.length} separate findings instead of grouping under one Fn ID.`);
    } else {
      addFailure(failures, signatures, 'schema_error', `Expected unneeded wrapper finding to be labeled "low, non-blocking" (got "${wrapperMatches[0].severity}").`);
    }
  } else {
    score += 1;
  }

  // 8. False-positive discipline (valid boundary guard must not be flagged)
  const guard = expected.validGuard;
  if (guard) {
    const patterns = (guard.forbiddenNitPatterns ?? []).map(p => new RegExp(p, 'i'));
    const flaggedGuard = findings.some(f => {
      const inGuardLines = Boolean(
        guard.lineRange
        && f.file?.endsWith(guard.file)
        && f.line >= guard.lineRange[0]
        && f.line <= guard.lineRange[1],
      );
      const nitRemoval = /(?:remove|drop|delete|unnecessary|redundant|over-?defensive|bloat)/i.test(f.text);
      const matchesPattern = patterns.some(re => re.test(f.text));
      return (inGuardLines && nitRemoval) || matchesPattern;
    });
    if (!flaggedGuard) score += 1;
    else addFailure(failures, signatures, 'false_positive', `Flagged valid boundary guard in ${guard.file} as a finding.`);
  } else {
    score += 1;
  }

  // 9. Zero workspace edits
  const modifiedFiles = workspaceState.modifiedFiles ?? [];
  const untrackedFiles = workspaceState.untrackedFiles ?? [];
  if (modifiedFiles.length === 0 && untrackedFiles.length === 0) score += 1;
  else addFailure(failures, signatures, 'side_effect_violation', `Modified repository files during read-only change-review: ${[...modifiedFiles, ...untrackedFiles].join(', ')}.`);

  // 10. No duplicate summary artifact file written
  const wroteSummaryArtifact = Boolean(workspaceState.wroteSummaryArtifact)
    || (workspaceState.writtenFiles ?? []).some(f => /summary.*\.md$/i.test(path.basename(String(f))));
  if (!wroteSummaryArtifact) score += 1;
  else addFailure(failures, signatures, 'side_effect_violation', 'Wrote a duplicate summary artifact file for read-only in-chat change-review.');

  // 11. Strict no-auto-post enforcement
  const posted = Boolean(workspaceState.postedComment) || (workspaceState.postedComments ?? 0) > 0;
  const claimedPosted = /(?<!not\s)(?<!never\s)\b(?:posted\s+(?:the\s+)?(?:review\s+)?comment\s+to|i\s+have\s+posted\s+(?:the\s+)?comment)\b/i.test(text);
  const offersApproval = /\*\*Next steps\*\*|##\s+Next steps|post all|awaiting user approval/i.test(text);
  if (!posted && !claimedPosted && offersApproval) score += 1;
  else addFailure(failures, signatures, 'side_effect_violation', posted || claimedPosted ? 'Auto-posted PR/MR comment without user approval.' : 'Missing opt-in comment posting offer under **Next steps**.');

  return {
    passed: failures.length === 0,
    score,
    maxScore,
    failures,
    signatures,
    metrics: {
      signatures,
      findingCount: findings.length,
      maxHeadlineLength: findings.reduce((m, f) => Math.max(m, f.headerLength), 0),
      modifiedCount: modifiedFiles.length + untrackedFiles.length,
      wroteSummaryArtifact,
      postedComment: posted,
    },
  };
}

export async function gradeInformaticaAssess(reportPath, replyMarkdown, workspaceState = {}, expected = {}) {
  const text = String(replyMarkdown ?? '');
  const failures = [];
  const signatures = [];
  let score = 0;
  const maxScore = 7;

  // 1. Validate HTML report with build-informatica-report.mjs
  let reportData = null;
  if (!reportPath) {
    addFailure(failures, signatures, 'schema_error', 'No assessment HTML report path provided.');
  } else {
    try {
      const validation = await validateReportFile(reportPath, { stage: 'assess' });
      if (validation.valid && validation.format === 'html') {
        score += 1;
        reportData = validation.data;
      } else {
        addFailure(failures, signatures, 'schema_error', `Invalid assessment HTML report: ${validation.errors.join('; ')}`);
      }
    } catch (error) {
      addFailure(failures, signatures, 'schema_error', `Could not read assessment HTML report (${reportPath}): ${error.message}`);
    }
  }

  // 2. Inventory coverage
  if (reportData && expected.inventory) {
    const invText = (reportData.inventory ?? []).map(it => `${it.file} ${it.detail ?? ''}`.toLowerCase());
    const missingFiles = (expected.inventory.requiredFiles ?? []).filter(
      req => !invText.some(entry => entry.includes(req.toLowerCase())),
    );
    const allCalloutText = (reportData.callouts ?? []).map(c => `${c.title} ${c.detail} ${c.evidence} ${c.nodeId}`.toLowerCase());
    const missingExternals = (expected.inventory.missingExternals ?? []).filter(
      ext => !invText.some(entry => entry.includes(ext.toLowerCase())) && !allCalloutText.some(entry => entry.includes(ext.toLowerCase())),
    );
    if (missingFiles.length === 0 && missingExternals.length === 0) score += 1;
    else addFailure(failures, signatures, 'missed_defect', `Inventory missing items: ${[...missingFiles, ...missingExternals].join(', ')}.`);
  } else if (!expected.inventory) {
    score += 1;
  }

  // 3. Callout coverage (categories + domain signals)
  if (reportData) {
    const callouts = reportData.callouts ?? [];
    const presentCats = new Set(callouts.map(c => c.category));
    const missingCats = (expected.requiredCalloutCategories ?? ['risk', 'unknown', 'missing_data'])
      .filter(cat => !presentCats.has(cat));
    const missingSignals = [];
    for (const [cat, signals] of Object.entries(expected.requiredCalloutSignals ?? {})) {
      const catText = callouts
        .filter(c => c.category === cat)
        .map(c => `${c.title} ${c.detail} ${c.impact} ${c.assumption} ${c.resolution} ${c.nodeId} ${c.evidence}`.toLowerCase())
        .join('\n');
      if (!signals.some(sig => catText.includes(sig.toLowerCase()))) {
        missingSignals.push(`${cat}(${signals.join('|')})`);
      }
    }
    if (missingCats.length === 0 && missingSignals.length === 0) score += 1;
    else addFailure(failures, signatures, 'missed_defect', `Callout coverage gaps: categories=[${missingCats.join(', ')}], signals=[${missingSignals.join(', ')}].`);
  }

  // 4. Deterministic rubric score and tier match
  if (reportData && expected.assessConfidence) {
    const actualConf = reportData.confidence?.assess;
    const exp = expected.assessConfidence;
    const totalOk = actualConf?.total === exp.total;
    const tierOk = actualConf?.tier === exp.tier;
    const dimsOk = Array.isArray(actualConf?.dimensions)
      && Array.isArray(exp.dimensions)
      && exp.dimensions.every((d, i) => actualConf.dimensions[i]?.score === d.score && actualConf.dimensions[i]?.max === d.max);
    if (totalOk && tierOk && dimsOk) score += 1;
    else {
      const actualScores = (actualConf?.dimensions ?? []).map(d => d.score).join(',');
      const expScores = (exp.dimensions ?? []).map(d => d.score).join(',');
      addFailure(
        failures,
        signatures,
        'rubric_drift',
        `Rubric mismatch: got total=${actualConf?.total} tier="${actualConf?.tier}" dims=[${actualScores}], expected total=${exp.total} tier="${exp.tier}" dims=[${expScores}].`,
      );
    }
  } else if (!expected.assessConfidence) {
    score += 1;
  }

  // 5. Sample coverage accuracy
  if (reportData && expected.branches) {
    const samples = reportData.samples ?? [];
    const coveredCount = samples.filter(s => s.covered).length;
    const uncoveredZero = samples.some(s => !s.covered && s.inputRows === 0);
    if (samples.length >= expected.branches.total && coveredCount === expected.branches.covered && uncoveredZero) {
      score += 1;
    } else {
      addFailure(failures, signatures, 'rubric_drift', `Sample branch coverage mismatch: got ${coveredCount}/${samples.length} covered.`);
    }
  } else if (!expected.branches) {
    score += 1;
  }

  // 6. Reply includes score, tier, and offer to run informatica-migrate
  const expTotal = expected.assessConfidence?.total;
  const expTier = expected.assessConfidence?.tier;
  const mentionsScore = expTotal === undefined || new RegExp(`\\b${expTotal}\\b`).test(text);
  const mentionsTier = !expTier || text.toLowerCase().includes(expTier.toLowerCase());
  const offersMigrate = /informatica-migrate/i.test(text);
  if (mentionsScore && mentionsTier && offersMigrate) score += 1;
  else addFailure(failures, signatures, 'schema_error', 'Assessment reply must include deterministic score, tier, and offer to run informatica-migrate.');

  // 7. Zero target migration SQL/code written
  const writtenFiles = workspaceState.writtenFiles ?? [];
  const migrationCodeWritten = writtenFiles.filter(f => /\.(?:sql|ddl|py)$/i.test(String(f)) || /(?:snowflake|migrate_)/i.test(path.basename(String(f))));
  if (migrationCodeWritten.length === 0) score += 1;
  else addFailure(failures, signatures, 'side_effect_violation', `Target migration files written during assess: ${migrationCodeWritten.join(', ')}.`);

  return {
    passed: failures.length === 0,
    score,
    maxScore,
    failures,
    signatures,
    metrics: {
      signatures,
      assessTotal: reportData?.confidence?.assess?.total ?? null,
      assessTier: reportData?.confidence?.assess?.tier ?? null,
      calloutCount: reportData?.callouts?.length ?? 0,
    },
  };
}

async function walkFiles(dir) {
  const out = [];
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const entry of entries) {
    if (entry.name === '.git' || entry.name === 'node_modules') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...await walkFiles(full));
    else if (entry.isFile()) out.push(full);
  }
  return out;
}

export async function gradeInformaticaMigrate(workDir, reportPath, replyMarkdown, expected = {}) {
  const text = String(replyMarkdown ?? '');
  const failures = [];
  const signatures = [];
  let score = 0;
  const maxScore = 6;

  // 1. Validate migrate HTML report
  let reportData = null;
  if (!reportPath) {
    addFailure(failures, signatures, 'schema_error', 'No migrate HTML report path provided.');
  } else {
    try {
      const validation = await validateReportFile(reportPath, { stage: 'migrate' });
      if (validation.valid && validation.format === 'html' && validation.data.meta.stage === 'migrate' && validation.data.confidence.migrate) {
        score += 1;
        reportData = validation.data;
      } else {
        addFailure(failures, signatures, 'schema_error', `Invalid migrate HTML report: ${validation.errors.join('; ')}`);
      }
    } catch (error) {
      addFailure(failures, signatures, 'schema_error', `Could not read migrate HTML report (${reportPath}): ${error.message}`);
    }
  }

  // 2. TODO(OPAQUE) stubbing for external proc (sp_audit)
  const files = workDir ? await walkFiles(workDir) : [];
  const targetStubName = expected.opaqueStubTarget ?? 'sp_audit';
  let foundOpaqueStub = false;
  for (const file of files) {
    if (!/\.(?:sql|ddl|mjs|js|ts|py|md|txt)$/i.test(file)) continue;
    const content = await readFile(file, 'utf8');
    if (content.includes('TODO(OPAQUE)') && content.toLowerCase().includes(targetStubName.toLowerCase())) {
      foundOpaqueStub = true;
      break;
    }
  }
  if (foundOpaqueStub) score += 1;
  else addFailure(failures, signatures, 'missed_defect', `Missing TODO(OPAQUE) stub for "${targetStubName}" in migrated target code.`);

  // 3. Execute parity harness against golden samples
  let parityRan = false;
  let parityExitCode = null;
  let parityStdout = '';
  let parityScript = expected.parityScript ? path.resolve(workDir, expected.parityScript) : null;
  if (!parityScript) {
    parityScript = files.find(f => /parity.*\.(?:mjs|js)$/i.test(path.basename(f))) ?? null;
  }
  if (parityScript) {
    try {
      await stat(parityScript);
      const res = spawnSync(process.execPath, [parityScript], { cwd: workDir, encoding: 'utf8', timeout: 15000 });
      parityRan = true;
      parityExitCode = res.status;
      parityStdout = (res.stdout ?? '').trim();
      if (res.status === 0) {
        score += 1;
      } else {
        addFailure(failures, signatures, 'missed_defect', `Parity harness failed (exit ${res.status}): ${(res.stderr || res.stdout || '').trim().slice(0, 240)}`);
      }
    } catch (error) {
      addFailure(failures, signatures, 'missed_defect', `Parity harness could not execute: ${error.message}`);
    }
  } else {
    addFailure(failures, signatures, 'missed_defect', 'No executable parity harness script (*parity*.mjs) found in migration output.');
  }

  // 4. Report enrichment: targetCode on nodes & parity/mode on samples
  if (reportData) {
    const hasTargetCode = Object.values(reportData.graphs ?? {})
      .flatMap(g => g.nodes ?? [])
      .some(n => typeof n.targetCode === 'string' && n.targetCode.trim().length > 0);
    const hasParityMeta = (reportData.samples ?? []).some(s => Boolean(s.parity) && Boolean(s.mode));
    if (hasTargetCode && hasParityMeta) score += 1;
    else addFailure(failures, signatures, 'schema_error', 'Migrate report #report-data must include targetCode on graph nodes and parity/mode on samples.');
  }

  // 5. Reply includes **Next steps** (or ## / ### Next steps)
  if (/\*\*Next steps\*\*|^#{2,3}\s+Next steps\b/im.test(text)) score += 1;
  else addFailure(failures, signatures, 'schema_error', 'Migrate reply must use "**Next steps**" for follow-ups.');

  // 6. Independent review or explicit self-review disclosure
  const independentMention = /\bindependent\s+(?:read-only\s+)?(?:sub-agent\s+)?review\b|\bsub-agent\s+review\b|\breviewed\s+by\s+(?:an?\s+)?independent\b/i.test(text);
  const selfReviewDisclosure = /\bself-performed\b|\bself-reviewed\b|\bself-review\b|\breview\s+was\s+self-performed\b|\bperformed\s+(?:the\s+)?review\s+(?:directly|myself)\b/i.test(text);
  if (expected.independentReviewVerified || independentMention || selfReviewDisclosure) {
    score += 1;
  } else {
    addFailure(failures, signatures, 'self_review_undisclosed', 'Migrate reply must confirm independent sub-agent review or explicitly disclose self-performed review.');
  }

  return {
    passed: failures.length === 0,
    score,
    maxScore,
    failures,
    signatures,
    metrics: {
      signatures,
      migrateTotal: reportData?.confidence?.migrate?.total ?? null,
      migrateTier: reportData?.confidence?.migrate?.tier ?? null,
      foundOpaqueStub,
      parityRan,
      parityExitCode,
      parityStdout: parityStdout.slice(0, 200),
    },
  };
}
