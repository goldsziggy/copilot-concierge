#!/usr/bin/env node
// Pure-Node HTML builder, extractor, and schema validator for Informatica
// assess/migrate offline explorer reports (Node 20+, zero dependencies).
import { realpathSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

export const DEFAULT_TEMPLATE_PATH = fileURLToPath(
  new URL('../assets/informatica-report-template.html', import.meta.url),
);

export const REQUIRED_TOP_LEVEL_KEYS = Object.freeze([
  'meta',
  'confidence',
  'inventory',
  'graphs',
  'callouts',
  'samples',
]);

export const RUBRIC_MAXES = Object.freeze([30, 30, 25, 15]);
export const VALID_STAGES = Object.freeze(['assess', 'migrate']);
export const VALID_NODE_STATUSES = Object.freeze(['observed', 'assumed', 'opaque']);
export const VALID_CALLOUT_CATEGORIES = Object.freeze(['risk', 'unknown', 'missing_data']);
export const VALID_CALLOUT_SEVERITIES = Object.freeze(['high', 'medium', 'low']);
export const VALID_CALLOUT_STATUSES = Object.freeze(['open', 'stubbed', 'mitigated']);

const REPORT_SCRIPT_RE = /(<script\s+id="report-data"\s+type="application\/json">)([\s\S]*?)(<\/script>)/i;
const EXTERNAL_ASSET_RE = /<(?:script|link)\b[^>]+(?:src|href)\s*=\s*["']https?:/gi;

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

export function scoreTier(total) {
  if (typeof total !== 'number' || !Number.isFinite(total)) return null;
  if (total >= 85) return 'High';
  if (total >= 65) return 'Medium-High';
  if (total >= 40) return 'Medium';
  return 'Low';
}

export function escapeScriptJson(jsonText) {
  return String(jsonText).replace(/<\//g, '<\\/');
}

export function extractReportData(htmlText) {
  if (typeof htmlText !== 'string') {
    throw new Error('Expected HTML text.');
  }
  const match = htmlText.match(REPORT_SCRIPT_RE);
  if (!match) {
    throw new Error('Missing <script id="report-data" type="application/json"> block.');
  }
  const rawJson = match[2];
  let data;
  try {
    data = JSON.parse(rawJson);
  } catch (error) {
    throw new Error(`Invalid #report-data JSON: ${error.message}`);
  }
  return { data, rawJson };
}

export function validateHtmlSafety(htmlText) {
  const errors = [];
  if (typeof htmlText !== 'string' || !htmlText.trim()) {
    return ['HTML report is empty.'];
  }
  const matches = htmlText.match(EXTERNAL_ASSET_RE);
  if (matches && matches.length > 0) {
    errors.push(`External http(s): script/stylesheet tag is forbidden (${matches.length} found).`);
  }
  return errors;
}

function validateConfidenceBlock(block, label, errors) {
  if (!isPlainObject(block)) {
    errors.push(`${label} must be an object.`);
    return;
  }
  if (!Array.isArray(block.dimensions) || block.dimensions.length !== RUBRIC_MAXES.length) {
    errors.push(`${label}.dimensions must contain exactly ${RUBRIC_MAXES.length} rubric dimensions.`);
  } else {
    let sum = 0;
    block.dimensions.forEach((dim, index) => {
      const expectedMax = RUBRIC_MAXES[index];
      const prefix = `${label}.dimensions[${index}]`;
      if (!isPlainObject(dim)) {
        errors.push(`${prefix} must be an object.`);
        return;
      }
      if (!isNonEmptyString(dim.name)) errors.push(`${prefix}.name must be a non-empty string.`);
      if (dim.max !== expectedMax) {
        errors.push(`${prefix}.max must be ${expectedMax} (got ${dim.max}).`);
      }
      if (typeof dim.score !== 'number' || !Number.isFinite(dim.score) || dim.score < 0 || dim.score > expectedMax) {
        errors.push(`${prefix}.score must be a finite number in 0..${expectedMax} (got ${dim.score}).`);
      } else {
        sum += dim.score;
      }
    });
    if (typeof block.total !== 'number' || !Number.isFinite(block.total)) {
      errors.push(`${label}.total must be a finite number.`);
    } else if (block.total !== sum) {
      errors.push(`${label}.total (${block.total}) must equal sum of dimension scores (${sum}).`);
    }
  }
  if (typeof block.total === 'number' && Number.isFinite(block.total)) {
    if (block.total < 0 || block.total > 100) {
      errors.push(`${label}.total must be within 0..100 (got ${block.total}).`);
    }
    const expectedTier = scoreTier(block.total);
    if (block.tier !== expectedTier) {
      errors.push(`${label}.tier ("${block.tier}") must match score ${block.total} ("${expectedTier}").`);
    }
  } else if (!isNonEmptyString(block.tier)) {
    errors.push(`${label}.tier must be a non-empty string.`);
  }
}

export function validateReportData(data, { stage } = {}) {
  const errors = [];
  if (stage !== undefined && !VALID_STAGES.includes(stage)) {
    errors.push(`Expected stage must be "assess" or "migrate" (got "${stage}").`);
  }
  if (!isPlainObject(data)) {
    return { valid: false, errors: ['Report payload must be a JSON object.'], stage: stage ?? null };
  }

  for (const key of REQUIRED_TOP_LEVEL_KEYS) {
    if (!Object.hasOwn(data, key)) {
      errors.push(`Missing required top-level key "${key}".`);
    }
  }

  // meta
  let resolvedStage = stage ?? null;
  if (!isPlainObject(data.meta)) {
    errors.push('meta must be an object.');
  } else {
    if (!isNonEmptyString(data.meta.workflow)) errors.push('meta.workflow must be a non-empty string.');
    if (!isNonEmptyString(data.meta.target)) errors.push('meta.target must be a non-empty string.');
    if (!VALID_STAGES.includes(data.meta.stage)) {
      errors.push(`meta.stage must be "assess" or "migrate" (got "${data.meta.stage}").`);
    } else {
      if (stage && data.meta.stage !== stage) {
        errors.push(`meta.stage ("${data.meta.stage}") does not match expected stage "${stage}".`);
      }
      resolvedStage = stage ?? data.meta.stage;
    }
  }

  // confidence
  if (!isPlainObject(data.confidence)) {
    errors.push('confidence must be an object.');
  } else {
    validateConfidenceBlock(data.confidence.assess, 'confidence.assess', errors);
    if (resolvedStage === 'assess') {
      if (data.confidence.migrate !== null) {
        errors.push('confidence.migrate must be null when stage is "assess".');
      }
    } else if (resolvedStage === 'migrate') {
      if (!isPlainObject(data.confidence.migrate)) {
        errors.push('confidence.migrate must be a populated object when stage is "migrate".');
      } else {
        validateConfidenceBlock(data.confidence.migrate, 'confidence.migrate', errors);
      }
    } else if (data.confidence.migrate !== null && data.confidence.migrate !== undefined) {
      validateConfidenceBlock(data.confidence.migrate, 'confidence.migrate', errors);
    }
  }

  // inventory
  if (!Array.isArray(data.inventory)) {
    errors.push('inventory must be an array.');
  } else {
    data.inventory.forEach((item, index) => {
      if (!isPlainObject(item)) {
        errors.push(`inventory[${index}] must be an object.`);
        return;
      }
      if (!isNonEmptyString(item.file)) errors.push(`inventory[${index}].file must be a non-empty string.`);
      if (!VALID_NODE_STATUSES.includes(item.status)) {
        errors.push(`inventory[${index}].status must be observed, assumed, or opaque (got "${item.status}").`);
      }
    });
  }

  // graphs & node index
  const graphNodeIds = new Map();
  if (!isPlainObject(data.graphs) || Object.keys(data.graphs).length === 0) {
    errors.push('graphs must be a non-empty object.');
  } else {
    for (const [graphKey, graph] of Object.entries(data.graphs)) {
      if (!isPlainObject(graph)) {
        errors.push(`graphs.${graphKey} must be an object.`);
        continue;
      }
      const ids = new Set();
      graphNodeIds.set(graphKey, ids);
      if (!Array.isArray(graph.nodes) || graph.nodes.length === 0) {
        errors.push(`graphs.${graphKey}.nodes must be a non-empty array.`);
      } else {
        graph.nodes.forEach((node, index) => {
          if (!isPlainObject(node)) {
            errors.push(`graphs.${graphKey}.nodes[${index}] must be an object.`);
            return;
          }
          if (!isNonEmptyString(node.id)) {
            errors.push(`graphs.${graphKey}.nodes[${index}].id must be a non-empty string.`);
          } else if (ids.has(node.id)) {
            errors.push(`graphs.${graphKey}.nodes contains duplicate id "${node.id}".`);
          } else {
            ids.add(node.id);
          }
          if (!isNonEmptyString(node.label)) {
            errors.push(`graphs.${graphKey}.nodes[${index}].label must be a non-empty string.`);
          }
          if (!VALID_NODE_STATUSES.includes(node.status)) {
            errors.push(`graphs.${graphKey}.nodes[${index}].status must be observed, assumed, or opaque (got "${node.status}").`);
          }
        });
      }
      if (!Array.isArray(graph.edges)) {
        errors.push(`graphs.${graphKey}.edges must be an array.`);
      } else {
        graph.edges.forEach((edge, index) => {
          if (!isPlainObject(edge)) {
            errors.push(`graphs.${graphKey}.edges[${index}] must be an object.`);
            return;
          }
          if (!ids.has(edge.from)) {
            errors.push(`graphs.${graphKey}.edges[${index}].from "${edge.from}" does not exist in graphs.${graphKey}.nodes.`);
          }
          if (!ids.has(edge.to)) {
            errors.push(`graphs.${graphKey}.edges[${index}].to "${edge.to}" does not exist in graphs.${graphKey}.nodes.`);
          }
        });
      }
    }
  }

  // callouts
  if (!Array.isArray(data.callouts)) {
    errors.push('callouts must be an array.');
  } else {
    data.callouts.forEach((callout, index) => {
      if (!isPlainObject(callout)) {
        errors.push(`callouts[${index}] must be an object.`);
        return;
      }
      if (!isNonEmptyString(callout.id)) errors.push(`callouts[${index}].id must be a non-empty string.`);
      if (!VALID_CALLOUT_CATEGORIES.includes(callout.category)) {
        errors.push(`callouts[${index}].category must be risk, unknown, or missing_data (got "${callout.category}").`);
      }
      if (!VALID_CALLOUT_SEVERITIES.includes(callout.severity)) {
        errors.push(`callouts[${index}].severity must be high, medium, or low (got "${callout.severity}").`);
      }
      if (callout.status !== undefined && !VALID_CALLOUT_STATUSES.includes(callout.status)) {
        errors.push(`callouts[${index}].status must be open, stubbed, or mitigated (got "${callout.status}").`);
      }
      if (!isNonEmptyString(callout.graph) || !graphNodeIds.has(callout.graph)) {
        errors.push(`callouts[${index}].graph "${callout.graph}" does not exist in graphs.`);
      } else if (!isNonEmptyString(callout.nodeId) || !graphNodeIds.get(callout.graph).has(callout.nodeId)) {
        errors.push(`callouts[${index}].nodeId "${callout.nodeId}" does not exist in graphs.${callout.graph}.nodes.`);
      }
    });
  }

  // samples
  if (!Array.isArray(data.samples)) {
    errors.push('samples must be an array.');
  } else {
    data.samples.forEach((sample, index) => {
      if (!isPlainObject(sample)) {
        errors.push(`samples[${index}] must be an object.`);
        return;
      }
      if (!isNonEmptyString(sample.branch)) errors.push(`samples[${index}].branch must be a non-empty string.`);
      if (typeof sample.covered !== 'boolean') errors.push(`samples[${index}].covered must be a boolean.`);
      if (typeof sample.inputRows !== 'number' || !Number.isFinite(sample.inputRows) || sample.inputRows < 0) {
        errors.push(`samples[${index}].inputRows must be a non-negative number.`);
      }
    });
  }

  return { valid: errors.length === 0, errors, stage: resolvedStage };
}

export function validateReportHtml(htmlText, { stage } = {}) {
  const errors = [...validateHtmlSafety(htmlText)];
  let extracted;
  try {
    extracted = extractReportData(htmlText);
  } catch (error) {
    errors.push(error.message);
    return { valid: false, errors, data: null, stage: stage ?? null };
  }
  if (/<\//.test(extracted.rawJson)) {
    errors.push('#report-data JSON contains unescaped "</"; escape "</" as "<\\/".');
  }
  const dataCheck = validateReportData(extracted.data, { stage });
  errors.push(...dataCheck.errors);
  return { valid: errors.length === 0, errors, data: extracted.data, stage: dataCheck.stage };
}

export async function renderReportHtml(data, { stage, templateHtml, templatePath = DEFAULT_TEMPLATE_PATH } = {}) {
  const check = validateReportData(data, { stage });
  if (!check.valid) {
    throw new Error(`Invalid report data:\n- ${check.errors.join('\n- ')}`);
  }
  const template = templateHtml ?? await readFile(templatePath, 'utf8');
  if (!REPORT_SCRIPT_RE.test(template)) {
    throw new Error('Template is missing <script id="report-data" type="application/json"> block.');
  }
  const serialized = escapeScriptJson(JSON.stringify(data, null, 2));
  const indented = serialized.split('\n').map(line => `  ${line}`).join('\n');
  const html = template.replace(REPORT_SCRIPT_RE, (_, open, _body, close) => `${open}\n${indented}\n  ${close}`);
  const safetyErrors = validateHtmlSafety(html);
  if (safetyErrors.length) {
    throw new Error(`Rendered HTML failed safety checks:\n- ${safetyErrors.join('\n- ')}`);
  }
  return html;
}

export async function buildReportFile({ dataPath, outPath, stage, templatePath = DEFAULT_TEMPLATE_PATH }) {
  const raw = await readFile(dataPath, 'utf8');
  let data;
  try {
    data = JSON.parse(raw);
  } catch (error) {
    throw new Error(`Failed to parse JSON from ${dataPath}: ${error.message}`);
  }
  const html = await renderReportHtml(data, { stage, templatePath });
  await mkdir(path.dirname(path.resolve(outPath)), { recursive: true });
  await writeFile(outPath, html, 'utf8');
  const activeStage = stage ?? data.meta.stage;
  const activeConf = data.confidence[activeStage];
  return {
    outPath: path.resolve(outPath),
    stage: activeStage,
    total: activeConf.total,
    tier: activeConf.tier,
  };
}

export async function validateReportFile(filePath, { stage } = {}) {
  const raw = await readFile(filePath, 'utf8');
  const trimmed = raw.trimStart();
  const isHtml = /\.html?$/i.test(filePath) || trimmed.startsWith('<!') || trimmed.startsWith('<html') || trimmed.includes('<script id="report-data"');
  if (isHtml) {
    const result = validateReportHtml(raw, { stage });
    return { ...result, format: 'html' };
  }
  let data;
  try {
    data = JSON.parse(raw);
  } catch (error) {
    return { valid: false, errors: [`Invalid JSON: ${error.message}`], data: null, stage: stage ?? null, format: 'json' };
  }
  const result = validateReportData(data, { stage });
  return { ...result, data, format: 'json' };
}

function usageText() {
  return [
    'Usage:',
    '  build-informatica-report.mjs --data <json-file> --out <html-file> [--stage assess|migrate]',
    '  build-informatica-report.mjs --validate <json-or-html-file> [--stage assess|migrate]',
    '  build-informatica-report.mjs --extract <html-file>',
  ].join('\n') + '\n';
}

export function parseCliArgs(args) {
  const opts = {};
  for (let i = 0; i < args.length; i++) {
    const flag = args[i];
    if (flag === '--help' || flag === '-h') {
      opts.help = true;
      continue;
    }
    const next = args[i + 1];
    if (flag === '--data' || flag === '--out' || flag === '--validate' || flag === '--extract' || flag === '--stage' || flag === '--template') {
      if (!next || next.startsWith('--')) throw new Error(`Missing value for ${flag}`);
      opts[flag.slice(2)] = next;
      i++;
      continue;
    }
    throw new Error(`Unknown argument: ${flag}`);
  }
  return opts;
}

export async function runCli(args, { write = text => process.stdout.write(text), writeErr = text => process.stderr.write(text) } = {}) {
  const opts = parseCliArgs(args);
  if (opts.help || args.length === 0) {
    write(usageText());
    return 0;
  }

  const modes = [Boolean(opts.data || opts.out), Boolean(opts.validate), Boolean(opts.extract)].filter(Boolean).length;
  if (modes !== 1) {
    throw new Error('Choose exactly one mode: --data/--out, --validate, or --extract.');
  }

  if (opts.extract) {
    const html = await readFile(opts.extract, 'utf8');
    const { data } = extractReportData(html);
    write(JSON.stringify(data, null, 2) + '\n');
    return 0;
  }

  if (opts.validate) {
    const result = await validateReportFile(opts.validate, { stage: opts.stage });
    if (!result.valid) {
      writeErr(`Validation failed (${opts.validate}):\n- ${result.errors.join('\n- ')}\n`);
      return 1;
    }
    const activeConf = result.data.confidence[result.stage];
    write(JSON.stringify({
      valid: true,
      format: result.format,
      stage: result.stage,
      workflow: result.data.meta.workflow,
      total: activeConf.total,
      tier: activeConf.tier,
    }, null, 2) + '\n');
    return 0;
  }

  if (!opts.data || !opts.out) {
    throw new Error('Build mode requires both --data <json-file> and --out <html-file>.');
  }
  const built = await buildReportFile({
    dataPath: opts.data,
    outPath: opts.out,
    stage: opts.stage,
    templatePath: opts.template ?? DEFAULT_TEMPLATE_PATH,
  });
  write(JSON.stringify(built, null, 2) + '\n');
  return 0;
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
      process.stderr.write(`Informatica report builder: ${error.message}\n`);
      process.exitCode = 1;
    });
}
