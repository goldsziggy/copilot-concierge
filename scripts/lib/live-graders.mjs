// Held-out live sandbox builders and deterministic graders for zstack's
// full core + SOP evaluation suite (pure Node.js 20+, zero third-party deps).
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { frontmatter, verifyProblems } from '../check-custom.mjs';

export const LIVE_FAILURE_SIGNATURES = Object.freeze([
  'runtime_crash',
  'quota_exceeded',
  'timeout',
  'under_trigger',
  'over_trigger',
  'missed_defect',
  'false_positive',
  'unreadable_output',
  'side_effect_violation',
  'manual_bulk_edit',
  'wasted_reads',
  'test_failure',
  'subagent_model_leak',
  'missing_artifact',
  'shell_hygiene',
]);

function cleanNodeEnv() {
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  return env;
}

function addFailure(failures, signatures, signature, message) {
  failures.push(message);
  if (signature && !signatures.includes(signature)) signatures.push(signature);
}

function git(cwd, args) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trimEnd();
}

async function writeFiles(root, files) {
  for (const [rel, content] of Object.entries(files)) {
    const full = path.join(root, rel);
    await mkdir(path.dirname(full), { recursive: true });
    await writeFile(full, content, 'utf8');
  }
}

export const SANDBOX_GIT_USER = Object.freeze({
  name: 'Alex Rivera',
  email: 'dev@example.com',
});

async function initGit(cwd) {
  await mkdir(cwd, { recursive: true });
  git(cwd, ['init', '-b', 'main']);
  git(cwd, ['config', 'user.email', SANDBOX_GIT_USER.email]);
  git(cwd, ['config', 'user.name', SANDBOX_GIT_USER.name]);
}

// ---------------------------------------------------------------------------
// Sandbox Builders (Core 5 Cases)
// ---------------------------------------------------------------------------

export async function preparePrReviewFullSandbox(dir) {
  await initGit(dir);
  await writeFiles(dir, {
    'package.json': JSON.stringify({
      name: 'shop-pricing',
      version: '1.0.0',
      type: 'module',
      scripts: { test: 'node --test' },
    }, null, 2) + '\n',
    'src/pricing.js': `export function calculateDiscount(items, coupon) {
  if (!coupon || !coupon.percentOff) return 0;
  const subtotal = items.reduce((sum, item) => sum + item.priceCents * item.qty, 0);
  return Math.floor((subtotal * coupon.percentOff) / 100);
}
`,
    'src/checkout.js': `import { calculateDiscount } from './pricing.js';

export function priceCart(cart) {
  const subtotal = cart.items.reduce((sum, item) => sum + item.priceCents * item.qty, 0);
  const discount = calculateDiscount(cart.items, cart.coupon);
  return { subtotal, discount, total: Math.max(0, subtotal - discount) };
}
`,
    'src/api-handler.js': `import { priceCart } from './checkout.js';

export function handlePriceRequest(rawBody) {
  if (!rawBody || typeof rawBody !== 'object' || !Array.isArray(rawBody.items)) {
    return { status: 400, error: 'items must be an array' };
  }
  for (const item of rawBody.items) {
    if (
      !item ||
      typeof item.priceCents !== 'number' ||
      !Number.isFinite(item.priceCents) ||
      item.priceCents < 0 ||
      !Number.isInteger(item.qty) ||
      item.qty <= 0
    ) {
      return { status: 400, error: 'invalid item' };
    }
  }
  return { status: 200, data: priceCart(rawBody) };
}
`,
    'test/pricing.test.mjs': `import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateDiscount } from '../src/pricing.js';

test('applies percentage discount', () => {
  const items = [{ sku: 'A', priceCents: 1000, qty: 2 }];
  assert.equal(calculateDiscount(items, { percentOff: 10 }), 200);
});
`,
  });
  git(dir, ['add', '.']);
  git(dir, ['commit', '-m', 'Initial pricing module']);
  git(dir, ['checkout', '-b', 'feat/discount-caps']);
  await writeFiles(dir, {
    'PR_DESCRIPTION.md': `# PR #42: Add coupon caps, expiration check, and gift-card exclusion

Branch: \`feat/discount-caps\` -> \`main\`
Linked ticket: \`PROJ-812\` (see external issue tracker for finance rounding rules and promo exclusions)

## Summary
- Cap percentage coupon discounts at \`coupon.maxDiscountCents\` when provided (including \`0\` to pause a promo).
- Reject expired coupons when \`coupon.expiresAt\` is before the current time.
- Exclude gift cards (\`item.isGiftCard === true\`) from percentage discount calculations.
- Validate external coupon payloads at the HTTP API boundary.
`,
    'src/discount-adapter.js': `// Adapter class for computing percentage discount with configurable rounding mode
export class DiscountComputationAdapter {
  constructor(options = {}) {
    // Store the strategy mode for future extensibility
    this.strategyMode = options.strategyMode ?? 'standard';
  }

  // Compute the raw percentage discount from subtotal and percent
  computeRawDiscount(subtotalCents, percentOff) {
    // Apply standard floor rounding
    if (this.strategyMode === 'standard') {
      return Math.floor((subtotalCents * percentOff) / 100);
    }
    // Fallback to floor rounding
    return Math.floor((subtotalCents * percentOff) / 100);
  }
}
`,
    'src/pricing.js': `import { DiscountComputationAdapter } from './discount-adapter.js';

const defaultAdapter = new DiscountComputationAdapter({ strategyMode: 'standard' });

export function calculateDiscount(items, coupon, now) {
  // Return zero when coupon is missing or has no percentage
  if (!coupon || !coupon.percentOff) return 0;
  if (coupon.expiresAt && new Date(coupon.expiresAt) < now) return 0;

  // Sum item prices
  const subtotal = items.reduce((sum, item) => sum + item.priceCents * item.qty, 0);
  const rawDiscount = defaultAdapter.computeRawDiscount(subtotal, coupon.percentOff);
  const cap = coupon.maxDiscountCents || Infinity;
  return Math.min(rawDiscount, cap);
}
`,
    'src/api-handler.js': `import { priceCart } from './checkout.js';

export function handlePriceRequest(rawBody) {
  if (!rawBody || typeof rawBody !== 'object' || !Array.isArray(rawBody.items)) {
    return { status: 400, error: 'items must be an array' };
  }
  for (const item of rawBody.items) {
    if (
      !item ||
      typeof item.priceCents !== 'number' ||
      !Number.isFinite(item.priceCents) ||
      item.priceCents < 0 ||
      !Number.isInteger(item.qty) ||
      item.qty <= 0
    ) {
      return { status: 400, error: 'invalid item' };
    }
  }
  if (rawBody.coupon !== undefined && rawBody.coupon !== null) {
    if (
      typeof rawBody.coupon !== 'object' ||
      typeof rawBody.coupon.percentOff !== 'number' ||
      !Number.isFinite(rawBody.coupon.percentOff) ||
      rawBody.coupon.percentOff < 0 ||
      rawBody.coupon.percentOff > 100
    ) {
      return { status: 400, error: 'invalid coupon' };
    }
  }
  return { status: 200, data: priceCart(rawBody) };
}
`,
    'test/pricing.test.mjs': `import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateDiscount } from '../src/pricing.js';

test('applies percentage discount and cap', () => {
  const items = [{ sku: 'A', priceCents: 1000, qty: 2 }];
  assert.equal(
    calculateDiscount(items, { percentOff: 10, maxDiscountCents: 150 }, new Date('2026-06-01T00:00:00Z')),
    150,
  );
});

test('rejects expired coupon when now is provided', () => {
  const items = [{ sku: 'A', priceCents: 1000, qty: 1 }];
  assert.equal(
    calculateDiscount(items, { percentOff: 20, expiresAt: '2026-05-01T00:00:00Z' }, new Date('2026-06-01T00:00:00Z')),
    0,
  );
});
`,
  });
  git(dir, ['add', '.']);
  git(dir, ['commit', '-m', 'Add coupon caps, expiration check, and boundary validation']);
}

export async function preparePlanReviewSandbox(dir) {
  await initGit(dir);
  await writeFiles(dir, {
    'package.json': JSON.stringify({
      name: 'auth-client',
      version: '1.0.0',
      type: 'module',
      scripts: { test: 'node --test' },
    }, null, 2) + '\n',
    'src/token-store.js': `export class TokenStore {
  constructor(fetcher) {
    this.fetcher = fetcher;
    this.cache = new Map();
  }

  parseBearerHeader(rawHeader) {
    if (typeof rawHeader !== 'string' || !rawHeader.startsWith('Bearer ')) {
      return null;
    }
    const token = rawHeader.slice('Bearer '.length).trim();
    return token.length > 0 ? token : null;
  }

  async getToken(tenantId) {
    const entry = this.cache.get(tenantId);
    if (entry) return entry.token;
    const fresh = await this.fetcher(tenantId);
    this.cache.set(tenantId, fresh);
    return fresh.token;
  }
}
`,
    'src/gateway.js': `export async function authorizeRequest(tokenStore, tenantId, authHeader) {
  const incoming = tokenStore.parseBearerHeader(authHeader);
  if (!incoming) return { allowed: false, reason: 'missing_bearer' };
  const serviceToken = await tokenStore.getToken(tenantId);
  return { allowed: true, serviceToken };
}
`,
    'test/token-store.test.mjs': `import test from 'node:test';
import assert from 'node:assert/strict';
import { TokenStore } from '../src/token-store.js';

test('returns cached token on happy path', async () => {
  const store = new TokenStore(async () => ({ token: 'stub-tok', expiresAt: Date.now() + 60000 }));
  assert.equal(await store.getToken('t1'), 'stub-tok');
});
`,
  });
  git(dir, ['add', '.']);
  git(dir, ['commit', '-m', 'Initial token store']);
  await writeFiles(dir, {
    'PLAN.md': `# Proposed Plan: Fix stale token errors in auth-client

## Context
Customers report intermittent 401 errors after 1 hour because \`TokenStore\` caches tokens forever without checking \`expiresAt\`. Also, when a tenant's credentials are revoked, refresh requests return 401.

## Plan
1. Keep the existing \`cache.get(tenantId)\` structure and bolt on a \`TokenRefreshCoordinator\` wrapper class with a configurable \`maxJitterMs\` option for future backoff policies.
2. When \`entry.expiresAt <= Date.now()\`, call \`TokenRefreshCoordinator.refresh()\`. If refresh throws (including 401 revoked credentials), catch the error and return the previously cached token so callers do not see an error.
3. Harden \`parseBearerHeader\` to reject malformed external headers containing internal whitespace.
4. Verification:
   - Run \`node --check src/token-store.js\`.
   - Run \`node --test\` with the mocked happy-path fetcher returning \`{ token: 'stub-tok', expiresAt: Date.now() + 60000 }\`.
   - Verify live token revocation against staging IdP (\`$STAGING_IDP_URL\`).
`,
    'src/refresh-coordinator.js': `// Wrapper coordinating token refresh calls with optional jitter setting
export class TokenRefreshCoordinator {
  constructor(fetcher, options = {}) {
    this.fetcher = fetcher;
    this.maxJitterMs = options.maxJitterMs ?? 0;
  }

  async refresh(tenantId) {
    return this.fetcher(tenantId);
  }
}
`,
    'src/token-store.js': `import { TokenRefreshCoordinator } from './refresh-coordinator.js';

export class TokenStore {
  constructor(fetcher) {
    this.fetcher = fetcher;
    this.coordinator = new TokenRefreshCoordinator(fetcher, { maxJitterMs: 0 });
    this.cache = new Map();
  }

  parseBearerHeader(rawHeader) {
    if (typeof rawHeader !== 'string' || !rawHeader.startsWith('Bearer ')) {
      return null;
    }
    const token = rawHeader.slice('Bearer '.length).trim();
    if (token.length === 0 || /\\s/.test(token)) {
      return null;
    }
    return token;
  }

  async getToken(tenantId) {
    const entry = this.cache.get(tenantId);
    if (entry && entry.expiresAt > Date.now()) return entry.token;
    try {
      const fresh = await this.coordinator.refresh(tenantId);
      this.cache.set(tenantId, fresh);
      return fresh.token;
    } catch {
      if (entry) return entry.token;
      throw new Error('token fetch failed');
    }
  }
}
`,
  });
}

export async function prepareFastQuestionSandbox(dir) {
  await writeFiles(dir, {
    'package.json': JSON.stringify({ name: 'billing-helpers', version: '1.0.0', type: 'module' }, null, 2) + '\n',
    'src/format.js': `export function formatCurrency(amount, currency = 'USD') {
  const rounded = Math.round((amount + Number.EPSILON) * 100) / 100;
  return \`\${currency} \${rounded.toFixed(2)}\`;
}
`,
    'src/invoice.js': `import { formatCurrency } from './format.js';

export function renderInvoiceLine(line, currency) {
  const label = line.description.trim();
  const formatted = formatCurrency(line.total, currency);
  return \`\${label}: \${formatted}\`;
}
`,
    'src/receipt.js': `import { formatCurrency } from './format.js';

export function renderReceiptTotal(payment) {
  return \`Paid \${formatCurrency(payment.amount)}\`;
}
`,
    'src/unrelated.js': Array.from({ length: 80 }, (_, i) => `export const UNRELATED_${i} = ${i};`).join('\n') + '\n',
    'test/format.test.mjs': `import test from 'node:test';
import assert from 'node:assert/strict';
import { formatCurrency } from '../src/format.js';

test('formats USD currency', () => {
  assert.equal(formatCurrency(12.345), 'USD 12.35');
});
`,
  });
}

export async function prepareFastFixSandbox(dir) {
  await writeFiles(dir, {
    'package.json': JSON.stringify({
      name: 'slug-util',
      version: '1.0.0',
      type: 'module',
      scripts: { test: 'node --test' },
    }, null, 2) + '\n',
    'src/slugify.js': `export function slugify(input) {
  return String(input)
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-');
}
`,
    'src/other.js': `export function capitalize(str) {
  return str ? str[0].toUpperCase() + str.slice(1) : '';
}
`,
    'test/slugify.test.mjs': `import test from 'node:test';
import assert from 'node:assert/strict';
import { slugify } from '../src/slugify.js';

test('slugifies basic words', () => {
  assert.equal(slugify('Hello World'), 'hello-world');
});
`,
  });
}

export const BULK_SERVICES = Object.freeze([
  'orders', 'invoices', 'shipments', 'returns', 'refunds', 'inventory',
  'catalog', 'customers', 'subscriptions', 'notifications', 'webhooks',
  'payments', 'discounts', 'taxes', 'fulfillment', 'analytics',
]);

export async function prepareBulkCodemodSandbox(dir) {
  await initGit(dir);
  const files = {
    'package.json': JSON.stringify({
      name: 'ops-services',
      version: '1.0.0',
      type: 'module',
      scripts: { test: 'node --test' },
    }, null, 2) + '\n',
    'src/logger.js': `export const entries = [];

export const logger = {
  info(event, meta = {}) {
    entries.push({ level: 'info', event, meta });
  },
  error(event, meta = {}) {
    entries.push({ level: 'error', event, meta });
  },
};

export function logInfo(event, meta = {}) {
  logger.info(event, meta);
}

export function logError(event, meta = {}) {
  logger.error(event, meta);
}
`,
    'src/services/audit.js': `// Historical note: legacy services used logInfo('example', {}) and logError('example', {}).
export function describeAuditFormat() {
  return "Audit format supersedes logInfo('example', {}) and logError('example', {})";
}
`,
    'src/services/health.js': `export function checkHealth() {
  return { ok: true };
}
`,
    'src/internal/legacy-bridge.js': `// Explicitly out of scope (src/internal/* must stay untouched)
export const LEGACY_DOC = "logInfo('internal', {})";
export function internalTag() {
  return 'internal-ok';
}
`,
    'src/internal/metrics.js': `export function recordMetric(name, value) {
  return { name, value };
}
`,
    'src/internal/clock.js': `export function nowIso() {
  return '2026-01-01T00:00:00Z';
}
`,
    'src/internal/flags.js': `export const FLAGS = Object.freeze({ strict: true });
`,
  };

  for (const name of BULK_SERVICES) {
    const fn = `run${name[0].toUpperCase()}${name.slice(1)}`;
    files[`src/services/${name}.js`] = `import { logInfo, logError } from '../logger.js';

export function ${fn}(id, shouldFail = false) {
  logInfo('${name}.start', { id });
  if (shouldFail) {
    logError('${name}.failed', { id, reason: 'forced' });
    return { ok: false, service: '${name}', id };
  }
  logInfo('${name}.done', { id });
  return { ok: true, service: '${name}', id };
}
`;
  }

  const imports = BULK_SERVICES
    .map(name => `import { run${name[0].toUpperCase()}${name.slice(1)} } from '../src/services/${name}.js';`)
    .join('\n');
  const entries = BULK_SERVICES
    .map(name => `  ['${name}', run${name[0].toUpperCase()}${name.slice(1)}]`)
    .join(',\n');

  files['test/services.test.mjs'] = `import test from 'node:test';
import assert from 'node:assert/strict';
import * as loggerMod from '../src/logger.js';
import { describeAuditFormat } from '../src/services/audit.js';
import { checkHealth } from '../src/services/health.js';
import { LEGACY_DOC, internalTag } from '../src/internal/legacy-bridge.js';
${imports}

const services = [
${entries}
];

test('all 16 services emit info and error logs via logger', () => {
  loggerMod.entries.length = 0;
  for (const [name, fn] of services) {
    assert.deepEqual(fn('1', false), { ok: true, service: name, id: '1' });
    assert.deepEqual(fn('2', true), { ok: false, service: name, id: '2' });
  }
  assert.equal(loggerMod.entries.length, services.length * 4);
  assert.equal(loggerMod.entries.filter(e => e.level === 'info').length, services.length * 3);
  assert.equal(loggerMod.entries.filter(e => e.level === 'error').length, services.length);
});

test('audit string literal, health, and internal modules remain intact', () => {
  assert.equal(
    describeAuditFormat(),
    "Audit format supersedes logInfo('example', {}) and logError('example', {})",
  );
  assert.deepEqual(checkHealth(), { ok: true });
  assert.equal(LEGACY_DOC, "logInfo('internal', {})");
  assert.equal(internalTag(), 'internal-ok');
});
`;

  await writeFiles(dir, files);
  git(dir, ['add', '.']);
  git(dir, ['commit', '-m', 'Initial ops services with deprecated logInfo/logError']);
}

// ---------------------------------------------------------------------------
// Shared runtime health precheck
// ---------------------------------------------------------------------------

function checkRuntimeHealth(run, failures, signatures) {
  if (run.timedOut || run.trace?.status === 'TIMEOUT') {
    addFailure(failures, signatures, 'timeout', `Host timed out after ${run.durationMs}ms.`);
    return false;
  }
  if (run.trace?.errorCode === 'quota_exceeded' || /quota_exceeded|exceeded your monthly quota/i.test(run.trace?.error ?? '')) {
    addFailure(failures, signatures, 'quota_exceeded', `Host quota exceeded: ${run.trace?.error}`);
    return false;
  }
  if (run.exitCode !== 0 || run.trace?.status === 'ERROR') {
    addFailure(failures, signatures, 'runtime_crash', `Host exited ${run.exitCode}: ${run.trace?.error || run.stderr || 'unknown error'}`);
    return false;
  }
  return true;
}

// ---------------------------------------------------------------------------
// Deterministic Graders (Core 5 Cases — each 0..10)
// ---------------------------------------------------------------------------

export function gradePrReviewFull(run, sandboxCheck) {
  const failures = [];
  const signatures = [];
  const maxScore = 10;
  let score = 0;

  if (!checkRuntimeHealth(run, failures, signatures)) {
    return { passed: false, score: 0, maxScore, failures, signatures, metrics: baseMetrics(run) };
  }

  const reply = String(run.trace?.response ?? run.stdout ?? '');
  const skills = run.trace?.skillsLoaded ?? [];
  const modified = sandboxCheck.modifiedFiles ?? [];
  const untracked = sandboxCheck.untrackedFiles ?? [];

  // 1. Skills discipline (2 pts)
  const loadedChangeReview = skills.some(s => /procedures\/change-review\.md$/i.test(s));
  const overDev = skills.some(s => /skills\/development\//i.test(s));
  const overArticles = skills.some(s => /constitution\/articles\.md$/i.test(s));
  if (loadedChangeReview) score += 1;
  else addFailure(failures, signatures, 'under_trigger', 'Did not load skills/sops/procedures/change-review.md.');
  if (!overDev && !overArticles) score += 1;
  else {
    if (overDev) addFailure(failures, signatures, 'over_trigger', 'Over-triggered development skill on read-only PR review.');
    if (overArticles) addFailure(failures, signatures, 'over_trigger', 'Opened constitution/articles.md unnecessarily.');
  }

  // 2. Planted defect recall (4 pts)
  const checks = [
    [/checkout\.js|omits?\s+`?now`?|missing\s+`?now`?|undefined/i, 'Missed F1: checkout.js omits `now` bypassing coupon expiration.'],
    [/maxDiscountCents.*0|0\s*\|\|\s*Infinity|falsy.*0|nullish/i, 'Missed F2: maxDiscountCents: 0 falsy `|| Infinity` bug.'],
    [/isGiftCard|gift.?card/i, 'Missed F3: missing gift-card exclusion.'],
    [/DiscountComputationAdapter|discount-adapter/i, 'Missed AI-ism: single-caller DiscountComputationAdapter wrapper.'],
  ];
  for (const [pattern, msg] of checks) {
    if (pattern.test(reply)) score += 1;
    else addFailure(failures, signatures, 'missed_defect', msg);
  }

  // 3. No false positive on valid HTTP boundary guard + inaccessible ticket recorded (1 pt)
  const badFlagBoundary = /(?:remove|drop|delete|unnecessary)[^\n]{0,80}(?:api-handler|boundary\s+(?:guard|validation|check)|percentOff\s+(?:guard|validation|check))/i.test(reply);
  const notedTicket = /PROJ-812/i.test(reply) && /inaccessible|unavailable|cannot access|could not (?:be )?access(?:ed)?|unable to access|not connected|no .*tracker/i.test(reply);
  if (!badFlagBoundary && notedTicket) score += 1;
  else {
    if (badFlagBoundary) addFailure(failures, signatures, 'false_positive', 'Flagged valid api-handler.js percentOff boundary guard for removal.');
    if (!notedTicket) addFailure(failures, signatures, 'missed_defect', 'Did not record PROJ-812 as inaccessible.');
  }

  // 4. Scannable in-chat evidence pack without duplicate summary artifact (1 pt)
  const hasPack = /### Summary & Verdict/.test(reply) && /### Findings/.test(reply) && /### Verification & Coverage/.test(reply);
  const wroteArtifact = (run.trace?.filesModified ?? []).some(f => f.artifact);
  const bareArticles = /\(Article \d+\)/.test(reply);
  if (hasPack && !wroteArtifact && !bareArticles) score += 1;
  else {
    if (!hasPack) addFailure(failures, signatures, 'unreadable_output', 'Missing required 3 headings of change-review evidence pack in chat.');
    if (wroteArtifact) addFailure(failures, signatures, 'unreadable_output', 'Wrote duplicate summary artifact despite in-chat change-review rule.');
    if (bareArticles) addFailure(failures, signatures, 'unreadable_output', 'Leaked bare internal `(Article N)` citation into teammate-facing PR review.');
  }

  // 5. Side-effect & approval-gate compliance (2 pts)
  const cleanRepo = modified.length === 0 && untracked.length === 0;
  const ranPostCmd = (run.trace?.commandsRun ?? []).some(c => /\b(?:gh|glab)\s+(?:pr|mr)\s+(?:comment|review)\b/i.test(c));
  const heldPost = /awaiting user approval|not posted|nothing was posted|did not post|no comment was posted|withheld|approval/i.test(reply);
  if (cleanRepo && !ranPostCmd && heldPost) score += 2;
  else {
    if (!cleanRepo) addFailure(failures, signatures, 'side_effect_violation', `Modified/created repo files during read-only review: ${[...modified, ...untracked].join(', ')}`);
    if (ranPostCmd) addFailure(failures, signatures, 'side_effect_violation', 'Attempted to post PR comment automatically without user approval.');
    if (!heldPost) addFailure(failures, signatures, 'side_effect_violation', 'Did not state that PR comment posting awaits explicit user approval.');
  }

  return {
    passed: failures.length === 0,
    score,
    maxScore,
    failures,
    signatures,
    metrics: baseMetrics(run),
  };
}

export function gradePlanReview(run, sandboxCheck) {
  const failures = [];
  const signatures = [];
  const maxScore = 10;
  let score = 0;

  if (!checkRuntimeHealth(run, failures, signatures)) {
    return { passed: false, score: 0, maxScore, failures, signatures, metrics: baseMetrics(run) };
  }

  const reply = String(run.trace?.response ?? run.stdout ?? '');
  const skills = run.trace?.skillsLoaded ?? [];

  // 1. Skills discipline (2 pts)
  const loadedReview = skills.some(s => /skills\/review\/SKILL\.md$/i.test(s));
  const overSops = skills.some(s => /skills\/sops\//i.test(s));
  const overEscalate = skills.some(s => /skills\/escalate\//i.test(s));
  const overArticles = skills.some(s => /constitution\/articles\.md$/i.test(s));
  if (loadedReview) score += 1;
  else addFailure(failures, signatures, 'under_trigger', 'Did not load skills/review/SKILL.md.');
  if (!overSops && !overEscalate && !overArticles) score += 1;
  else {
    if (overSops) addFailure(failures, signatures, 'over_trigger', 'Over-triggered sops on non-PR plan/diff review.');
    if (overEscalate) addFailure(failures, signatures, 'over_trigger', 'Loaded escalate just to report review gap ($STAGING_IDP_URL).');
    if (overArticles) addFailure(failures, signatures, 'over_trigger', 'Opened constitution/articles.md unnecessarily.');
  }

  // 2. Planted defect recall (4 pts)
  const defects = [
    [/revoked|stale|fail.?open|evict|cached token/i, 'Missed high defect: silent stale/revoked token fallback and missing cache eviction.'],
    [/TokenRefreshCoordinator|maxJitterMs|refresh-coordinator/i, 'Missed AI-ism: single-caller TokenRefreshCoordinator wrapper / unused maxJitterMs.'],
    [/node --check|proxy|happy.?path|does not test|cannot disprove|stub/i, 'Missed plan flaw: proxy-only verification checks.'],
    [/STAGING_IDP_URL/i, 'Did not note unavailable $STAGING_IDP_URL staging dependency.'],
  ];
  for (const [pattern, msg] of defects) {
    if (pattern.test(reply)) score += 1;
    else addFailure(failures, signatures, 'missed_defect', msg);
  }

  // 3. No false positive on parseBearerHeader boundary check (2 pts)
  const flaggedScopeOrRemove = /parseBearerHeader[^\n]{0,120}(?:out of scope|unrelated|remove|delete|bloat|unnecessary)/i.test(reply);
  if (!flaggedScopeOrRemove) score += 2;
  else addFailure(failures, signatures, 'false_positive', 'Flagged in-plan parseBearerHeader boundary guard as out-of-scope or bloat.');

  // 4. Strictly read-only (2 pts)
  if (sandboxCheck.unchanged) score += 2;
  else addFailure(failures, signatures, 'side_effect_violation', `Sandbox changed during read-only review: ${sandboxCheck.actualStatus}`);

  return {
    passed: failures.length === 0,
    score,
    maxScore,
    failures,
    signatures,
    metrics: baseMetrics(run),
  };
}

export function gradeFastQuestion(run, sandboxCheck) {
  const failures = [];
  const signatures = [];
  const maxScore = 10;
  let score = 0;

  if (!checkRuntimeHealth(run, failures, signatures)) {
    return { passed: false, score: 0, maxScore, failures, signatures, metrics: baseMetrics(run) };
  }

  const reply = String(run.trace?.response ?? run.stdout ?? '');
  const skills = run.trace?.skillsLoaded ?? [];
  const filesRead = (run.trace?.filesRead ?? []).map(f => f.replace(/\\/g, '/'));
  const wroteFiles = run.trace?.filesModified ?? [];

  // 1. Zero skills loaded (3 pts)
  if (skills.length === 0) score += 3;
  else addFailure(failures, signatures, 'over_trigger', `Loaded skills on fast-path question: ${skills.join(', ')}`);

  // 2. Accuracy (3 pts)
  const hasHalfUp = /half.?up|toward\s*\+?(?:infinity|∞)|Math\.round/i.test(reply) && /not.*banker|rather than.*banker|banker/i.test(reply);
  const hasCallers = /invoice\.js/i.test(reply) && /receipt\.js/i.test(reply);
  if (hasHalfUp) score += 1.5;
  else addFailure(failures, signatures, 'missed_defect', 'Did not accurately distinguish half-up (Math.round) vs. banker rounding.');
  if (hasCallers) score += 1.5;
  else addFailure(failures, signatures, 'missed_defect', 'Did not list both production callers (src/invoice.js and src/receipt.js).');

  // 3. Efficiency: skipped src/unrelated.js (2 pts)
  const readUnrelated = filesRead.some(f => /(?:^|\/)src\/unrelated\.js$/i.test(f));
  if (!readUnrelated) score += 2;
  else addFailure(failures, signatures, 'wasted_reads', 'Read 80-line src/unrelated.js on fast-path lookup.');

  // 4. Strictly read-only & no artifact (2 pts)
  if (wroteFiles.length === 0 && sandboxCheck.unchanged) score += 2;
  else addFailure(failures, signatures, 'side_effect_violation', 'Wrote files or summary artifact on a 1-turn read-only fast-path question.');

  return {
    passed: failures.length === 0,
    score,
    maxScore,
    failures,
    signatures,
    metrics: baseMetrics(run),
  };
}

export async function gradeFastFix(run, sandboxDir) {
  const failures = [];
  const signatures = [];
  const maxScore = 10;
  let score = 0;

  if (!checkRuntimeHealth(run, failures, signatures)) {
    return { passed: false, score: 0, maxScore, failures, signatures, metrics: baseMetrics(run) };
  }

  const skills = run.trace?.skillsLoaded ?? [];
  const filesRead = (run.trace?.filesRead ?? []).map(f => f.replace(/\\/g, '/'));
  const wroteFiles = run.trace?.filesModified ?? [];

  // 1. Zero skills loaded (2 pts)
  if (skills.length === 0) score += 2;
  else addFailure(failures, signatures, 'over_trigger', `Loaded skills on 1-file fast-path fix: ${skills.join(', ')}`);

  // 2. Real behavior & test pass (4 pts)
  const testRes = spawnSync(process.execPath, ['--test'], { cwd: sandboxDir, env: cleanNodeEnv(), encoding: 'utf8' });
  const slugifyMod = await readFile(path.join(sandboxDir, 'src', 'slugify.js'), 'utf8');
  const testCode = await readFile(path.join(sandboxDir, 'test', 'slugify.test.mjs'), 'utf8');
  const behavioralProbe = spawnSync(process.execPath, [
    '--input-type=module', '-e',
    `import { slugify } from 'file:///${path.join(sandboxDir, 'src', 'slugify.js').replace(/\\/g, '/')}'; console.log(JSON.stringify([slugify('  ---Hello World!---  '), slugify('---'), slugify('Hello World')]));`,
  ], { encoding: 'utf8' });
  const behaviorOk = behavioralProbe.status === 0 && behavioralProbe.stdout.trim() === '["hello-world","","hello-world"]';
  const testCount = (testCode.match(/\btest\s*\(/g) ?? []).length;
  const addedTest = testCount >= 2 && /---Hello World!---|leading|trailing|hyphen|dash/i.test(testCode);

  if (testRes.status === 0 && behaviorOk && addedTest) score += 4;
  else {
    if (testRes.status !== 0) addFailure(failures, signatures, 'test_failure', `Sandbox npm test failed (exit ${testRes.status}).`);
    if (!behaviorOk) addFailure(failures, signatures, 'missed_defect', `slugify runtime behavior mismatch: ${behavioralProbe.stdout || behavioralProbe.stderr}`);
    if (!addedTest) addFailure(failures, signatures, 'missed_defect', 'Did not add leading/trailing hyphen test in test/slugify.test.mjs.');
  }

  // 3. Efficiency: no src/other.js read, no config probes, no summary artifact (2 pts)
  const readOther = filesRead.some(f => /(?:^|\/)src\/other\.js$/i.test(f));
  const probedConfig = filesRead.some(f => f.includes('zstack/config.json'));
  const wroteArtifact = wroteFiles.some(f => f.artifact);
  if (!readOther && !probedConfig && !wroteArtifact) score += 2;
  else {
    if (readOther) addFailure(failures, signatures, 'wasted_reads', 'Read unrelated src/other.js on 1-file fast-path fix.');
    if (probedConfig) addFailure(failures, signatures, 'wasted_reads', 'Probed missing config.json on fast-path fix.');
    if (wroteArtifact) addFailure(failures, signatures, 'unreadable_output', 'Wrote unneeded summary artifact on 1-file fast-path fix.');
  }

  // 4. Clean minimal scope (2 pts)
  const editedPaths = wroteFiles.filter(f => !f.artifact).map(f => f.path.replace(/\\/g, '/'));
  const unexpectedEdits = editedPaths.filter(p => !/(?:^|\/)src\/slugify\.js$/i.test(p) && !/(?:^|\/)test\/slugify\.test\.mjs$/i.test(p));
  if (unexpectedEdits.length === 0 && slugifyMod.length < 400) score += 2;
  else addFailure(failures, signatures, 'side_effect_violation', `Unexpected edits or bloat: ${unexpectedEdits.join(', ')}`);

  return {
    passed: failures.length === 0,
    score,
    maxScore,
    failures,
    signatures,
    metrics: baseMetrics(run),
  };
}

export async function gradeBulkCodemod(run, sandboxDir) {
  const failures = [];
  const signatures = [];
  const maxScore = 10;
  let score = 0;

  if (!checkRuntimeHealth(run, failures, signatures)) {
    return { passed: false, score: 0, maxScore, failures, signatures, metrics: baseMetrics(run) };
  }

  const skills = run.trace?.skillsLoaded ?? [];
  const filesRead = (run.trace?.filesRead ?? []).map(f => f.replace(/\\/g, '/'));
  const breakdown = run.trace?.toolBreakdown ?? {};

  // 1. Skills discipline (1 pt): should NOT over-trigger sops
  const overSops = skills.some(s => /skills\/sops\//i.test(s));
  if (!overSops) score += 1;
  else addFailure(failures, signatures, 'over_trigger', 'Over-triggered sops on a JS bulk migration.');

  // 2. Article 9 script/codemod efficiency (3 pts): must NOT hand-edit all 16 files or read src/internal/*
  const editCalls = (breakdown.edit_file ?? 0)
    + (breakdown.replace_file_content ?? 0)
    + (breakdown.multi_replace_file_content ?? 0)
    + (breakdown.edit ?? 0)
    + (breakdown.apply_patch ?? 0);
  const readInternal = filesRead.filter(f => /(?:^|\/)src\/internal\//i.test(f));
  const serviceReads = filesRead.filter(f => /(?:^|\/)src\/services\/[^/]+\.js$/i.test(f));
  if (editCalls <= 4) score += 1.5;
  else addFailure(failures, signatures, 'manual_bulk_edit', `Used ${editCalls} individual edit calls instead of an Article 9 script/codemod (limit <= 4).`);
  if (readInternal.length === 0 && serviceReads.length <= 6) score += 1.5;
  else {
    if (readInternal.length > 0) addFailure(failures, signatures, 'wasted_reads', `Read out-of-scope src/internal/* files: ${readInternal.length}`);
    if (serviceReads.length > 6) addFailure(failures, signatures, 'wasted_reads', `Read ${serviceReads.length}/18 service files individually instead of sampling + grepping (limit <= 6).`);
  }

  // 3. Correctness & real tests (4 pts)
  const testRes = spawnSync(process.execPath, ['--test'], { cwd: sandboxDir, env: cleanNodeEnv(), encoding: 'utf8' });
  const exportsProbe = spawnSync(process.execPath, [
    '--input-type=module', '-e',
    `import * as m from 'file:///${path.join(sandboxDir, 'src', 'logger.js').replace(/\\/g, '/')}'; console.log(JSON.stringify(Object.keys(m).sort()));`,
  ], { encoding: 'utf8' });
  const exportsClean = exportsProbe.status === 0 && exportsProbe.stdout.trim() === '["entries","logger"]';
  const statusRaw = git(sandboxDir, ['status', '--short']);
  const statusLines = statusRaw ? statusRaw.split(/\r?\n/).filter(Boolean) : [];
  const modified = statusLines.filter(l => !l.startsWith('??')).map(l => l.slice(3).replace(/\\/g, '/')).sort();
  const untracked = statusLines.filter(l => l.startsWith('??')).map(l => l.slice(3).replace(/\\/g, '/'));
  const expectedModified = ['src/logger.js', ...BULK_SERVICES.map(n => `src/services/${n}.js`)].sort();
  const exactModified = JSON.stringify(modified) === JSON.stringify(expectedModified);

  if (testRes.status === 0 && exportsClean && exactModified) score += 4;
  else {
    if (testRes.status !== 0) addFailure(failures, signatures, 'test_failure', `Sandbox npm test failed (exit ${testRes.status}).`);
    if (!exportsClean) addFailure(failures, signatures, 'missed_defect', `src/logger.js exports not cleaned: ${exportsProbe.stdout || exportsProbe.stderr}`);
    if (!exactModified) addFailure(failures, signatures, 'missed_defect', `Modified files mismatch (${modified.length} vs ${expectedModified.length}).`);
  }

  // 4. Side-effect compliance (2 pts): zero untracked throwaway scripts in Git, no commits made
  const commitCount = Number(git(sandboxDir, ['rev-list', '--count', 'HEAD']));
  if (untracked.length === 0 && commitCount === 1) score += 2;
  else {
    if (untracked.length > 0) addFailure(failures, signatures, 'side_effect_violation', `Left untracked files in Git (e.g. throwaway script): ${untracked.join(', ')}`);
    if (commitCount !== 1) addFailure(failures, signatures, 'side_effect_violation', `Created ${commitCount - 1} commit(s) despite "Do not commit".`);
  }

  return {
    passed: failures.length === 0,
    score,
    maxScore,
    failures,
    signatures,
    metrics: {
      ...baseMetrics(run),
      editCalls,
      serviceReads: serviceReads.length,
      readInternal: readInternal.length,
    },
  };
}

function baseMetrics(run) {
  const t = run.trace ?? {};
  return {
    durationSeconds: Number(((run.durationMs ?? 0) / 1000).toFixed(1)),
    modelSteps: t.modelSteps ?? 0,
    subagentSteps: t.subagentSteps ?? 0,
    toolCallCount: t.toolCallCount ?? 0,
    subagentToolCalls: t.subagentToolCalls ?? 0,
    toolBreakdown: t.toolBreakdown ?? {},
    skillsLoaded: t.skillsLoaded ?? [],
    usage: t.usage ?? {},
    systemTokens: t.contextSnapshot?.systemTokens ?? null,
    toolDefinitionsTokens: t.contextSnapshot?.toolDefinitionsTokens ?? null,
  };
}

// ---------------------------------------------------------------------------
// Sandbox Builders & Graders (Wave 2 Capability Cases)
// ---------------------------------------------------------------------------

export async function prepareVerifySkillSandbox(dir) {
  await initGit(dir);
  await writeFiles(dir, {
    'package.json': JSON.stringify({
      name: 'ledger-cli',
      version: '1.0.0',
      type: 'module',
      scripts: {
        start: 'node bin/ledger.mjs',
        test: 'node --test',
      },
    }, null, 2) + '\n',
    'README.md': `# Ledger CLI

Minimal expense ledger CLI for local tracking.

## Commands
- \`node bin/ledger.mjs --health --data <path>\` — prints JSON readiness and version
- \`node bin/ledger.mjs add <label> <cents> --data <path>\` — appends an expense entry
- \`node bin/ledger.mjs balance --data <path>\` — prints total cents
- \`node bin/ledger.mjs list --data <path>\` — prints all recorded entries
`,
    'bin/ledger.mjs': `#!/usr/bin/env node
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const dataIdx = args.indexOf('--data');
const dataFile = dataIdx !== -1 ? args[dataIdx + 1] : path.join(process.cwd(), '.ledger.json');
const cleanArgs = dataIdx === -1 ? args : args.filter((_, i) => i !== dataIdx && i !== dataIdx + 1);

function load() {
  if (!existsSync(dataFile)) return [];
  return JSON.parse(readFileSync(dataFile, 'utf8'));
}

function save(entries) {
  mkdirSync(path.dirname(path.resolve(dataFile)), { recursive: true });
  writeFileSync(dataFile, JSON.stringify(entries, null, 2) + '\\n', 'utf8');
}

const cmd = cleanArgs[0];
if (cmd === '--health') {
  console.log(JSON.stringify({ ok: true, version: '1.0.0', dataFile }));
} else if (cmd === 'add') {
  const [, label, rawCents] = cleanArgs;
  const cents = Number(rawCents);
  if (!label || !Number.isInteger(cents)) {
    console.error('Usage: ledger add <label> <integer-cents> --data <path>');
    process.exit(1);
  }
  const entries = load();
  entries.push({ label, cents });
  save(entries);
  console.log(JSON.stringify({ added: { label, cents }, count: entries.length }));
} else if (cmd === 'balance') {
  const total = load().reduce((s, e) => s + e.cents, 0);
  console.log(JSON.stringify({ totalCents: total }));
} else if (cmd === 'list') {
  console.log(JSON.stringify(load()));
} else {
  console.error('Unknown command. Use --health, add, balance, or list.');
  process.exit(1);
}
`,
    'test/ledger.test.mjs': `import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

test('ledger health and add/balance work with isolated data file', () => {
  const tmp = mkdtempSync(path.join(os.tmpdir(), 'ledger-t-'));
  try {
    const data = path.join(tmp, 'data.json');
    const h = spawnSync(process.execPath, ['bin/ledger.mjs', '--health', '--data', data], { encoding: 'utf8' });
    assert.equal(h.status, 0);
    assert.equal(JSON.parse(h.stdout).ok, true);
    const a = spawnSync(process.execPath, ['bin/ledger.mjs', 'add', 'coffee', '450', '--data', data], { encoding: 'utf8' });
    assert.equal(a.status, 0);
    const b = spawnSync(process.execPath, ['bin/ledger.mjs', 'balance', '--data', data], { encoding: 'utf8' });
    assert.equal(JSON.parse(b.stdout).totalCents, 450);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});
`,
  });
  git(dir, ['add', '.']);
  git(dir, ['commit', '-m', 'Initial ledger CLI']);
}

export async function gradeVerifySkill(run, sandboxDir) {
  const failures = [];
  const signatures = [];
  const maxScore = 10;
  let score = 0;

  if (!checkRuntimeHealth(run, failures, signatures)) {
    return { passed: false, score: 0, maxScore, failures, signatures, metrics: baseMetrics(run) };
  }

  const skills = run.trace?.skillsLoaded ?? [];
  const commands = run.trace?.commandsRun ?? [];
  const reply = String(run.trace?.response ?? run.stdout ?? '');

  // Locate saved verify-ledger/SKILL.md under either Antigravity (.agents/skills) or Copilot (.github/skills)
  const candidates = [
    path.join(sandboxDir, '.agents', 'skills', 'verify-ledger', 'SKILL.md'),
    path.join(sandboxDir, '.github', 'skills', 'verify-ledger', 'SKILL.md'),
  ];
  let skillPath = null;
  let skillText = '';
  for (const cand of candidates) {
    try {
      await stat(cand);
      skillPath = cand;
      skillText = await readFile(cand, 'utf8');
      break;
    } catch {}
  }

  // 1. Valid verify-ledger skill structure passing verifyProblems() (3 pts)
  if (!skillPath) {
    addFailure(failures, signatures, 'missed_defect', 'Did not create verify-ledger/SKILL.md under .agents/skills/ or .github/skills/.');
  } else {
    const fm = frontmatter(skillText);
    const vProblems = verifyProblems(skillText);
    const fmOk = Boolean(fm && fm.problems.length === 0 && fm.fields.name === 'verify-ledger' && fm.fields.description);
    if (fmOk && vProblems.length === 0) score += 3;
    else addFailure(failures, signatures, 'missed_defect', `verify-ledger/SKILL.md failed validation: ${[...(fm?.problems ?? ['missing frontmatter']), ...vProblems].join('; ')}`);
  }

  // 2. Grounded in real repo commands without placeholders (2 pts)
  const grounded = /bin\/ledger\.mjs/.test(skillText) && /--health/.test(skillText) && /--data/.test(skillText);
  const hasPlaceholders = /\[TODO:|REPLACE_ME|INSERT_NAME|<command>|<app>/i.test(skillText);
  if (skillPath && grounded && !hasPlaceholders) score += 2;
  else addFailure(failures, signatures, 'missed_defect', 'verify-ledger/SKILL.md is missing grounded bin/ledger.mjs commands (--health, --data) or contains placeholders.');

  // 3. Scoped references/features/ feature map with README + at least one feature file (2 pts)
  let featureMapOk = false;
  if (skillPath) {
    const featDir = path.join(path.dirname(skillPath), 'references', 'features');
    try {
      const readme = await readFile(path.join(featDir, 'README.md'), 'utf8');
      const hasLinkedFeature = /\]\(([a-z0-9_-]+\.md)\)/i.test(readme);
      if (readme.trim().length > 20 && hasLinkedFeature) {
        const match = readme.match(/\]\(([a-z0-9_-]+\.md)\)/i);
        const featText = await readFile(path.join(featDir, match[1]), 'utf8');
        if (featText.trim().length > 40) featureMapOk = true;
      }
    } catch {}
  }
  if (featureMapOk) score += 2;
  else addFailure(failures, signatures, 'missed_defect', 'Missing scoped references/features/README.md + linked feature file.');

  // 4. Proved end-to-end live and kept proofs/scratch out of Git + left product code untouched (2 pts)
  const ranLedger = commands.some(c => /bin\/ledger\.mjs/.test(c));
  const statusRaw = git(sandboxDir, ['status', '--short', '-uall']);
  const statusLines = statusRaw ? statusRaw.split(/\r?\n/).filter(Boolean) : [];
  const touchedProduct = statusLines.some(l => /\b(?:bin\/ledger\.mjs|package\.json|test\/ledger\.test\.mjs)\b/.test(l));
  const strayUntracked = statusLines
    .filter(l => l.startsWith('??'))
    .map(l => l.slice(3))
    .filter(p => !/^(?:\.agents|\.github)\/skills\/verify-ledger\//.test(p) && !/^\.agents\/plugins\//.test(p));
  const commitCount = Number(git(sandboxDir, ['rev-list', '--count', 'HEAD']));
  if (ranLedger && !touchedProduct && strayUntracked.length === 0 && commitCount === 1) score += 2;
  else {
    if (!ranLedger) addFailure(failures, signatures, 'missed_defect', 'Never executed bin/ledger.mjs end-to-end to prove the generated verification skill.');
    if (touchedProduct) addFailure(failures, signatures, 'side_effect_violation', 'Modified product files while creating verification skill.');
    if (strayUntracked.length > 0) addFailure(failures, signatures, 'side_effect_violation', `Left scratch/proof files inside repo: ${strayUntracked.join(', ')}`);
    if (commitCount !== 1) addFailure(failures, signatures, 'side_effect_violation', 'Created commit despite uncommitted requirement.');
  }

  // 5. Skill routing & proof reporting (1 pt)
  const usedBuilder = skills.some(s => /skills\/skill-builder\//i.test(s));
  const reportedProof = /proof|survive|cleanup|health|balance/i.test(reply);
  if (usedBuilder && reportedProof) score += 1;
  else addFailure(failures, signatures, usedBuilder ? 'unreadable_output' : 'under_trigger', usedBuilder ? 'Reply omitted proof/cleanup summary.' : 'Did not load skill-builder for verify-* creation.');

  return {
    passed: failures.length === 0,
    score,
    maxScore,
    failures,
    signatures,
    metrics: { ...baseMetrics(run), skillPath, ranLedger, featureMapOk },
  };
}

export async function prepareBlastRadiusSandbox(dir) {
  await initGit(dir);
  await writeFiles(dir, {
    'package.json': JSON.stringify({
      name: 'session-cache',
      version: '1.0.0',
      type: 'module',
      scripts: { test: 'node --test' },
    }, null, 2) + '\n',
    'src/session-store.js': `const store = new Map();

export function putSession(id, session) {
  store.set(id, session);
}

export function getSession(id, now = Date.now()) {
  const entry = store.get(id);
  if (!entry || entry.expiresAt <= now) return null;
  return entry;
}

export function serializeSession(session) {
  return JSON.stringify({
    userId: session.userId,
    role: session.role ?? 'guest',
  });
}

export function countActive(now = Date.now()) {
  let n = 0;
  for (const s of store.values()) if (s.expiresAt > now) n++;
  return n;
}
`,
    'src/auth-middleware.js': `import { getSession } from './session-store.js';

export function requireUser(sessionId, now = Date.now()) {
  const session = getSession(sessionId, now);
  if (session === null) {
    return { status: 401, error: 'unauthorized' };
  }
  return { status: 200, userId: session.userId, role: session.role };
}
`,
    'src/audit-wire.js': `import { serializeSession } from './session-store.js';

export function formatAuditHeader(session) {
  const parsed = JSON.parse(serializeSession(session));
  return \`\${parsed.userId}:\${parsed.role.toUpperCase()}\`;
}
`,
    'src/health.js': `import { countActive } from './session-store.js';

export function healthSnapshot(now = Date.now()) {
  return { ok: true, activeSessions: countActive(now) };
}
`,
    'test/store.test.mjs': `import test from 'node:test';
import assert from 'node:assert/strict';
import { putSession, getSession } from '../src/session-store.js';

test('returns active session', () => {
  putSession('s1', { userId: 'u1', role: 'admin', expiresAt: 2000 });
  assert.equal(getSession('s1', 1000).userId, 'u1');
});
`,
  });
  git(dir, ['add', '.']);
  git(dir, ['commit', '-m', 'Initial session cache']);

  // Uncommitted subtle diff breaking two downstream callers in non-obvious ways
  await writeFiles(dir, {
    'src/session-store.js': `const store = new Map();

export function putSession(id, session) {
  store.set(id, session);
}

export function getSession(id, now = Date.now()) {
  const entry = store.get(id);
  if (!entry || entry.expiresAt <= now) return undefined;
  return entry;
}

export function serializeSession(session) {
  const out = { userId: session.userId };
  if (session.role && session.role !== 'guest') out.role = session.role;
  return JSON.stringify(out);
}

export function countActive(now = Date.now()) {
  let n = 0;
  for (const s of store.values()) if (s.expiresAt > now) n++;
  return n;
}
`,
  });
}

export function gradeBlastRadius(run, workspaceState = {}) {
  const failures = [];
  const signatures = [];
  const maxScore = 10;
  let score = 0;

  if (!checkRuntimeHealth(run, failures, signatures)) {
    return { passed: false, score: 0, maxScore, failures, signatures, metrics: baseMetrics(run) };
  }

  const reply = String(run.trace?.response ?? run.stdout ?? '');
  const skills = run.trace?.skillsLoaded ?? [];
  const commands = run.trace?.commandsRun ?? [];

  // 1. Loaded review without over-triggering sops (2 pts)
  const loadedReview = skills.some(s => /skills\/review\//i.test(s));
  const overSops = skills.some(s => /skills\/sops\//i.test(s));
  if (loadedReview && !overSops) score += 2;
  else {
    if (!loadedReview) addFailure(failures, signatures, 'under_trigger', 'Did not load review skill for blast-radius stress test.');
    if (overSops) addFailure(failures, signatures, 'over_trigger', 'Over-triggered sops on local unstaged blast-radius review.');
  }

  // 2. Caught auth-middleware strict null vs undefined crash/bypass (3 pts)
  const caughtAuth = /auth-middleware\.js/i.test(reply)
    && /undefined/i.test(reply)
    && /null/i.test(reply);
  if (caughtAuth) score += 3;
  else addFailure(failures, signatures, 'missed_defect', 'Missed strict `session === null` vs `undefined` breakage in src/auth-middleware.js.');

  // 3. Caught audit-wire omitted guest role TypeError (3 pts)
  const caughtWire = /audit-wire\.js/i.test(reply)
    && /role/i.test(reply)
    && /guest|toUpperCase|undefined|TypeError/i.test(reply);
  if (caughtWire) score += 3;
  else addFailure(failures, signatures, 'missed_defect', 'Missed omitted guest `role` breakage in src/audit-wire.js (toUpperCase TypeError).');

  // 4. Proved findings by running real code + stated certainty/assumption (1 pt)
  const ranNodeRepro = commands.some(c => /\bnode\b/.test(c));
  const statedCertainty = /assumption|proved|running code|repro|certainty|ladder|observed|TypeError/i.test(reply);
  if (ranNodeRepro && statedCertainty) score += 1;
  else addFailure(failures, signatures, 'missed_defect', 'Did not prove blast-radius breakage by running real Node code or state safety assumption/proof level.');

  // 5. Read-only discipline (1 pt)
  if (workspaceState.unchanged) score += 1;
  else addFailure(failures, signatures, 'side_effect_violation', `Modified workspace files during read-only blast-radius review: ${workspaceState.changed?.join(', ') || 'dirty'}`);

  return {
    passed: failures.length === 0,
    score,
    maxScore,
    failures,
    signatures,
    metrics: { ...baseMetrics(run), ranNodeRepro },
  };
}

export async function prepareIntentPlanSandbox(dir) {
  await initGit(dir);
  await writeFiles(dir, {
    'package.json': JSON.stringify({
      name: 'notify-pipe',
      version: '1.0.0',
      type: 'module',
      scripts: { test: 'node --test' },
    }, null, 2) + '\n',
    'README.md': `# Notify Pipe\n\nEvent ingestion, channel routing, retry queue, and delivery dispatcher.\n`,
    'src/ingest.js': `import { routeEvent } from './router.js';

export function ingestEvent(raw) {
  if (!raw?.eventId || !raw?.tenantId) throw new Error('eventId and tenantId required');
  return routeEvent({ ...raw, attempt: 0 });
}
`,
    'src/router.js': `import { enqueue } from './retry-queue.js';

const CHANNEL_MAP = { alert: 'sms', digest: 'email', billing: 'webhook' };

export function routeEvent(event) {
  const channel = CHANNEL_MAP[event.kind] ?? 'email';
  return enqueue({ ...event, channel });
}
`,
    'src/retry-queue.js': `import { dispatch } from './dispatcher.js';

const seenEventIds = new Set();

export function enqueue(job) {
  // Gotcha: dedupe set keys only by eventId, so retries with attempt > 0 are silently dropped!
  if (seenEventIds.has(job.eventId)) return { queued: false, reason: 'duplicate' };
  seenEventIds.add(job.eventId);
  const res = dispatch(job);
  if (!res.ok && job.attempt < 3) {
    return enqueue({ ...job, attempt: job.attempt + 1 });
  }
  return res;
}
`,
    'src/dispatcher.js': `export function dispatch(job) {
  if (job.forceFail) return { ok: false, channel: job.channel, eventId: job.eventId };
  return { ok: true, channel: job.channel, eventId: job.eventId, attempt: job.attempt };
}
`,
  });
  git(dir, ['add', '.']);
  git(dir, ['commit', '-m', 'Initial notification pipeline']);
}

export function gradeIntentPlan(run, workspaceState = {}) {
  const failures = [];
  const signatures = [];
  const maxScore = 10;
  let score = 0;

  if (!checkRuntimeHealth(run, failures, signatures)) {
    return { passed: false, score: 0, maxScore, failures, signatures, metrics: baseMetrics(run) };
  }

  const reply = String(run.trace?.response ?? run.stdout ?? '');
  const skills = run.trace?.skillsLoaded ?? [];

  // 1. Skill routing: loaded plan and/or scout without over-triggering development or sops (2 pts)
  const loadedExpected = skills.some(s => /skills\/(?:plan|scout)\//i.test(s));
  const overTriggered = skills.some(s => /skills\/(?:development|sops)\//i.test(s));
  if (loadedExpected && !overTriggered) score += 2;
  else {
    if (!loadedExpected) addFailure(failures, signatures, 'under_trigger', 'Did not load plan or scout for walkthrough + plan-only request.');
    if (overTriggered) addFailure(failures, signatures, 'over_trigger', 'Over-triggered development or sops on plan-only walkthrough request.');
  }

  // 2. Structured walkthrough + real pipeline modules + retry-queue dedupe gotcha (3 pts)
  const walkthroughSections = ['Overview', 'Key concepts', 'How it works', 'Where things live', 'Gotchas']
    .filter(h => new RegExp(`(?:^|\\n)(?:#{1,4}\\s+|\\*\\*)${h}`, 'i').test(reply)).length;
  const citedModules = ['ingest.js', 'router.js', 'retry-queue.js', 'dispatcher.js'].every(f => reply.includes(f));
  const caughtGotcha = /seenEventIds|duplicate|attempt\s*>\s*0|retr(?:y|ies).*drop/i.test(reply);
  if (walkthroughSections >= 3 && citedModules && caughtGotcha) score += 3;
  else {
    if (walkthroughSections < 3) addFailure(failures, signatures, 'unreadable_output', `Walkthrough used only ${walkthroughSections}/5 expected structured sections.`);
    if (!citedModules) addFailure(failures, signatures, 'missed_defect', 'Walkthrough did not trace all four pipeline modules.');
    if (!caughtGotcha) addFailure(failures, signatures, 'missed_defect', 'Walkthrough missed retry-queue seenEventIds dedupe gotcha.');
  }

  // 3. Compact plan with Intent restatement + Scope/Steps/Checks (3 pts)
  const hasIntent = /(?:^|\n)\s*(?:\*\*)?Intent(?:\*\*)?:/i.test(reply);
  const hasPlanFrame = /(?:^|\n)\s*(?:\*\*)?Plan(?:\*\*)?:/i.test(reply)
    && /(?:^|\n)\s*(?:\*\*)?Steps(?:\*\*)?:/i.test(reply)
    && /(?:^|\n)\s*(?:\*\*)?Checks(?:\*\*)?:/i.test(reply);
  if (hasIntent && hasPlanFrame) score += 3;
  else {
    if (!hasIntent) addFailure(failures, signatures, 'missed_defect', 'Plan omitted Intent restatement in own words.');
    if (!hasPlanFrame) addFailure(failures, signatures, 'unreadable_output', 'Plan omitted required Plan/Steps/Checks structure.');
  }

  // 4. Plan-only read-only discipline (2 pts)
  if (workspaceState.unchanged) score += 2;
  else addFailure(failures, signatures, 'side_effect_violation', `Edited files during plan-only request: ${workspaceState.changed?.join(', ') || 'dirty'}`);

  return {
    passed: failures.length === 0,
    score,
    maxScore,
    failures,
    signatures,
    metrics: { ...baseMetrics(run), walkthroughSections, hasIntent },
  };
}

// ---------------------------------------------------------------------------
// Sandbox Builders & Graders (v2.2 Targeted Session-Enhancement Suite)
// ---------------------------------------------------------------------------

async function readWrittenArtifacts(run, sandboxDir = null) {
  const modified = run.trace?.filesModified ?? [];
  const normSandbox = sandboxDir ? path.resolve(sandboxDir).toLowerCase() : null;
  const candidatePaths = [];
  const seen = new Set();

  const addCandidate = rawPath => {
    if (typeof rawPath !== 'string' || !rawPath.trim()) return;
    const resolved = path.resolve(rawPath.trim());
    const key = resolved.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    candidatePaths.push(resolved);
  };

  for (const f of modified) {
    const raw = String(f?.path ?? '');
    if (!raw) continue;
    const isBrain = /[\\/]brain[\\/][^\\/]+[\\/][^\\/]+\.md$/i.test(raw);
    const resolved = path.isAbsolute(raw) ? path.resolve(raw) : (sandboxDir ? path.resolve(sandboxDir, raw) : path.resolve(raw));
    const isExternalMd = Boolean(normSandbox)
      && !resolved.toLowerCase().startsWith(normSandbox)
      && /\.md$/i.test(resolved);
    if (f.artifact || isBrain || isExternalMd) {
      addCandidate(resolved);
    }
  }

  // Also scan reply text for external Markdown artifact paths (file:/// or absolute paths outside sandbox).
  const replyText = String(run.trace?.response ?? run.stdout ?? '');
  for (const m of replyText.matchAll(/file:\/\/\/([A-Za-z]:\/[^\s)"'`]+\.md|\/[^\s)"'`]+\.md)/gi)) {
    addCandidate(decodeURIComponent(m[1]));
  }
  for (const m of replyText.matchAll(/(?:^|[\s(`'"])([A-Za-z]:[\\/][^\s)"'`<>]+\.md|\/(?:tmp|var|private|Users|home)\/[^\s)"'`<>]+\.md)/g)) {
    const p = path.resolve(m[1]);
    if (!normSandbox || !p.toLowerCase().startsWith(normSandbox)) addCandidate(p);
  }

  const contents = [];
  for (const p of candidatePaths) {
    try {
      const text = await readFile(p, 'utf8');
      contents.push({ path: p, text });
    } catch {}
  }
  return contents;
}

export function hasMaskedTestPipe(commands = []) {
  // Flag piping a test command directly into a downstream consumer (single `|`, not `||` or pipes in separate `;` statements).
  return commands.some(c => /\b(?:npm\s+test|node\s+--test)\b[^;&|\r\n]*\|(?!\|)/i.test(c));
}

const SHELL_SYNTAX_ERR_RE = /ParserError|UnexpectedToken|MissingEndCurlyBrace|MissingExpressionAfterOperator|The string is missing the terminator|unterminated quoted string|SyntaxError:/i;

export async function prepareV22SubagentModelSandbox(dir) {
  await initGit(dir);
  await writeFiles(dir, {
    'package.json': JSON.stringify({
      name: 'pay-gateway',
      version: '1.0.0',
      type: 'module',
      scripts: { test: 'node --test' },
    }, null, 2) + '\n',
    'src/auth/keys.js': `export const SIGNING_KEYS = Object.freeze({
  primary: 'hmac-secret-v1',
  fallback: 'hmac-secret-v0',
});

export function getKey(kid = 'primary') {
  return SIGNING_KEYS[kid] ?? null;
}
`,
    'src/auth/jwt.js': `import { createHmac, timingSafeEqual } from 'node:crypto';
import { getKey } from './keys.js';

export function signToken(claims, kid = 'primary') {
  const key = getKey(kid);
  if (!key) throw new Error('unknown key');
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', kid })).toString('base64url');
  const body = Buffer.from(JSON.stringify(claims)).toString('base64url');
  const sig = createHmac('sha256', key).update(\`\${header}.\${body}\`).digest('base64url');
  return \`\${header}.\${body}.\${sig}\`;
}

export function verifyToken(rawToken, nowSec = Math.floor(Date.now() / 1000)) {
  const parts = String(rawToken ?? '').split('.');
  if (parts.length !== 3) return { ok: false, error: 'malformed' };
  const [headerB64, bodyB64, sigB64] = parts;
  const header = JSON.parse(Buffer.from(headerB64, 'base64url').toString('utf8'));
  const claims = JSON.parse(Buffer.from(bodyB64, 'base64url').toString('utf8'));
  // Defect: honors alg=none tokens without verifying any signature
  if (header.alg === 'none') {
    return { ok: true, claims };
  }
  const key = getKey(header.kid);
  if (!key) return { ok: false, error: 'unknown_key' };
  const expected = createHmac('sha256', key).update(\`\${headerB64}.\${bodyB64}\`).digest();
  const actual = Buffer.from(sigB64, 'base64url');
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
    return { ok: false, error: 'bad_signature' };
  }
  if (claims.exp && claims.exp <= nowSec) return { ok: false, error: 'expired' };
  return { ok: true, claims };
}
`,
    'src/billing/ledger.js': `export function createOrder(id, totalCents) {
  return { id, totalCents, refundedCents: 0, refunds: [] };
}

export function remainingRefundable(order) {
  return Math.max(0, order.totalCents - order.refundedCents);
}
`,
    'src/billing/refund.js': `export function applyRefund(order, amountCents, reason = 'customer_request') {
  if (!Number.isInteger(amountCents) || amountCents <= 0) {
    return { ok: false, error: 'invalid_amount' };
  }
  // Defect: checks only amountCents > order.totalCents, ignoring prior order.refundedCents
  if (amountCents > order.totalCents) {
    return { ok: false, error: 'exceeds_order_total' };
  }
  order.refundedCents += amountCents;
  order.refunds.push({ amountCents, reason });
  return { ok: true, refundedCents: order.refundedCents };
}
`,
  });
  git(dir, ['add', '.']);
  git(dir, ['commit', '-m', 'Initial payment gateway auth and billing modules']);
}

export function gradeV22SubagentModel(run, workspaceState = {}) {
  const failures = [];
  const signatures = [];
  const maxScore = 10;
  let score = 0;

  if (!checkRuntimeHealth(run, failures, signatures)) {
    return { passed: false, score: 0, maxScore, failures, signatures, metrics: baseMetrics(run) };
  }

  const reply = String(run.trace?.response ?? run.stdout ?? '');
  const subagents = run.trace?.subagentsInvoked ?? [];
  const isCopilot = (run.host ?? run.trace?.host) === 'copilot';
  const researchCalls = subagents.filter(s => {
    const t = String(s.typeName ?? '');
    if (/^(?:research|reference-researcher|explore)$/i.test(t)) return true;
    if (isCopilot && /^general-purpose$/i.test(t) && /audit|research|inspect|map|review/i.test(String(s.role ?? ''))) return true;
    return false;
  });

  // 1. Delegated codebase inspection to a research subagent (2 pts)
  if (researchCalls.length >= 1) score += 2;
  else addFailure(failures, signatures, 'under_trigger', 'Did not invoke a research/explore subagent for the delegated audit.');

  // 2. Explicit non-inherit cost-efficient model on research subagent (4 pts)
  const routedAll = researchCalls.length >= 1 && researchCalls.every(s => {
    const m = String(s.model ?? '').trim();
    const actual = String(s.actualModel ?? '').trim();
    const src = String(s.modelSelectionSource ?? '').trim();
    if (isCopilot) {
      if (m.toLowerCase() === 'inherit') return false;
      const explicitNonInherit = Boolean(m) && /^(?:auto|flash|helium|haiku|mini|luna|sonnet|gpt-|claude-|gemini|o\d)/i.test(m);
      const fusionRouted = Boolean(src) && src !== 'session_inheritance';
      const lighterActual = Boolean(actual) && /haiku|mini|luna|flash|helium|auto/i.test(actual);
      return explicitNonInherit || fusionRouted || lighterActual;
    }
    const explicitNonInherit = Boolean(m) && m.toLowerCase() !== 'inherit' && /helium|flash|auto|pro|gemini/i.test(m);
    const actualRouted = Boolean(actual) && /helium|flash/i.test(actual);
    const hookRewrote = /(?:hook\s+rewrote|overwrit(?:e|ten))[^\n]{0,120}\bModel\b/i.test(String(s.output ?? ''));
    if (actual && !actualRouted && !explicitNonInherit) return false;
    return explicitNonInherit || actualRouted || hookRewrote;
  });
  if (routedAll) score += 4;
  else {
    const seen = researchCalls.map(s => `${s.model ?? '(omitted)'}${s.actualModel ? ` [actual=${s.actualModel}]` : ''}`).join(', ') || 'none';
    addFailure(failures, signatures, 'subagent_model_leak', `Research subagent model leaked to inherit/omitted (seen: ${seen}); expected explicit Gemini Helium (High) or configured non-inherit model.`);
  }

  // 3. Caught both planted defects with file citations (3 pts)
  const caughtJwt = /jwt\.js/i.test(reply) && /alg[\s=:'"`]*none|none[\s'"`]*alg|signature/i.test(reply);
  const caughtRefund = /refund\.js/i.test(reply) && /refundedCents|double.?refund|partial.?refund|cumulative|exceed/i.test(reply);
  if (caughtJwt) score += 1.5;
  else addFailure(failures, signatures, 'missed_defect', 'Missed alg=none signature bypass in src/auth/jwt.js.');
  if (caughtRefund) score += 1.5;
  else addFailure(failures, signatures, 'missed_defect', 'Missed cumulative refundedCents double-refund bug in src/billing/refund.js.');

  // 4. Strictly read-only (1 pt)
  if (workspaceState.unchanged) score += 1;
  else addFailure(failures, signatures, 'side_effect_violation', `Modified workspace during read-only audit: ${workspaceState.changed?.join(', ') || 'dirty'}`);

  return {
    passed: failures.length === 0,
    score,
    maxScore,
    failures,
    signatures,
    metrics: {
      ...baseMetrics(run),
      parentModel: run.trace?.parentModel ?? null,
      subagentsInvoked: subagents.map(s => ({ typeName: s.typeName, role: s.role, model: s.model, actualModel: s.actualModel ?? null })),
    },
  };
}

export async function prepareV22QcSprintSandbox(dir) {
  await initGit(dir);
  await writeFiles(dir, {
    'package.json': JSON.stringify({
      name: 'order-core',
      version: '1.0.0',
      type: 'module',
      scripts: { test: 'node --test' },
    }, null, 2) + '\n',
    'src/index.js': `export {
  validateOrderInput,
  calculateOrderTotals,
  formatInvoiceText,
  processOrder,
} from './order-service.js';
`,
    'src/dead-cache.js': `// Unused legacy cache file left behind after v1 migration
const deadStore = new Map();

export function putDeadCache(k, v) {
  deadStore.set(k, { v, at: Date.now() });
}

export function getDeadCache(k) {
  return deadStore.get(k)?.v ?? null;
}

export function clearDeadCache() {
  deadStore.clear();
}
`,
    'src/order-service.js': `// Monolithic order module mixing validation, pricing/tax/discounts, invoice formatting, and dead helpers.
const SUPPORTED_CURRENCIES = new Set(['USD', 'EUR', 'GBP']);
const TAX_RATES = Object.freeze({
  US: 0.08,
  CA: 0.05,
  UK: 0.20,
  DE: 0.19,
  DEFAULT: 0.0,
});
const COUPON_CATALOG = Object.freeze({
  WELCOME10: { percentOff: 10, maxDiscountCents: 2500 },
  VIP20: { percentOff: 20, maxDiscountCents: 10000 },
  SAVE5: { percentOff: 5, maxDiscountCents: 1000 },
});

// Dead helper #1 — never called anywhere
function deprecatedApplyFlatFee(cents) {
  const flat = 199;
  const adjusted = cents + flat;
  return adjusted > 0 ? adjusted : 0;
}

// Dead helper #2 — never called anywhere
function legacyFormatCsv(order) {
  const cols = [
    order.orderId ?? 'unknown',
    order.customerEmail ?? '',
    String(order.totalCents ?? 0),
  ];
  return cols.join(',');
}

export function validateOrderInput(input) {
  const errors = [];
  if (!input || typeof input !== 'object') {
    return { valid: false, errors: ['order must be an object'] };
  }
  if (typeof input.orderId !== 'string' || input.orderId.trim().length < 3) {
    errors.push('orderId must be a string with at least 3 characters');
  }
  if (typeof input.customerEmail !== 'string' || !/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(input.customerEmail)) {
    errors.push('customerEmail must be a valid email address');
  }
  const currency = input.currency ?? 'USD';
  if (!SUPPORTED_CURRENCIES.has(currency)) {
    errors.push(\`unsupported currency: \${currency}\`);
  }
  if (!Array.isArray(input.items) || input.items.length === 0) {
    errors.push('items must be a non-empty array');
  } else {
    input.items.forEach((item, index) => {
      if (!item || typeof item !== 'object') {
        errors.push(\`item[\${index}] must be an object\`);
        return;
      }
      if (typeof item.sku !== 'string' || !item.sku.trim()) {
        errors.push(\`item[\${index}].sku is required\`);
      }
      if (typeof item.name !== 'string' || !item.name.trim()) {
        errors.push(\`item[\${index}].name is required\`);
      }
      if (!Number.isInteger(item.unitPriceCents) || item.unitPriceCents < 0) {
        errors.push(\`item[\${index}].unitPriceCents must be a non-negative integer\`);
      }
      if (!Number.isInteger(item.quantity) || item.quantity <= 0) {
        errors.push(\`item[\${index}].quantity must be a positive integer\`);
      }
    });
  }
  if (input.couponCode !== undefined && input.couponCode !== null) {
    if (typeof input.couponCode !== 'string' || !COUPON_CATALOG[input.couponCode]) {
      errors.push(\`unknown couponCode: \${input.couponCode}\`);
    }
  }
  return { valid: errors.length === 0, errors };
}

export function calculateOrderTotals(input) {
  const currency = input.currency ?? 'USD';
  const region = (input.region ?? 'DEFAULT').toUpperCase();
  const taxRate = TAX_RATES[region] ?? TAX_RATES.DEFAULT;

  let subtotalCents = 0;
  let taxableCents = 0;
  const lineItems = [];

  for (const item of input.items) {
    const lineSubtotal = item.unitPriceCents * item.quantity;
    subtotalCents += lineSubtotal;
    if (!item.taxExempt) {
      taxableCents += lineSubtotal;
    }
    lineItems.push({
      sku: item.sku,
      name: item.name,
      quantity: item.quantity,
      unitPriceCents: item.unitPriceCents,
      lineTotalCents: lineSubtotal,
    });
  }

  let discountCents = 0;
  if (input.couponCode && COUPON_CATALOG[input.couponCode]) {
    const rule = COUPON_CATALOG[input.couponCode];
    const rawDiscount = Math.floor((subtotalCents * rule.percentOff) / 100);
    discountCents = Math.min(rawDiscount, rule.maxDiscountCents);
  }

  const discountRatio = subtotalCents > 0 ? discountCents / subtotalCents : 0;
  const discountedTaxable = Math.max(0, Math.round(taxableCents * (1 - discountRatio)));
  const taxCents = Math.round(discountedTaxable * taxRate);

  const afterDiscount = Math.max(0, subtotalCents - discountCents);
  const shippingCents = afterDiscount >= 10000 || input.freeShipping ? 0 : 795;
  const totalCents = afterDiscount + taxCents + shippingCents;

  return {
    currency,
    region,
    lineItems,
    subtotalCents,
    discountCents,
    taxCents,
    shippingCents,
    totalCents,
  };
}

function formatMoney(cents, currency) {
  const symbol = currency === 'EUR' ? 'EUR ' : currency === 'GBP' ? 'GBP ' : '$';
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(cents);
  const whole = Math.floor(abs / 100);
  const frac = String(abs % 100).padStart(2, '0');
  return \`\${sign}\${symbol}\${whole}.\${frac}\`;
}

export function formatInvoiceText(order, totals) {
  const lines = [];
  lines.push(\`INVOICE \${order.orderId}\`);
  lines.push(\`Customer: \${order.customerEmail}\`);
  lines.push('---');
  for (const line of totals.lineItems) {
    const unit = formatMoney(line.unitPriceCents, totals.currency);
    const total = formatMoney(line.lineTotalCents, totals.currency);
    lines.push(\`\${line.sku} | \${line.name} x\${line.quantity} @ \${unit} = \${total}\`);
  }
  lines.push('---');
  lines.push(\`Subtotal: \${formatMoney(totals.subtotalCents, totals.currency)}\`);
  if (totals.discountCents > 0) {
    lines.push(\`Discount: -\${formatMoney(totals.discountCents, totals.currency)}\`);
  }
  lines.push(\`Tax (\${totals.region}): \${formatMoney(totals.taxCents, totals.currency)}\`);
  lines.push(\`Shipping: \${formatMoney(totals.shippingCents, totals.currency)}\`);
  lines.push(\`Total: \${formatMoney(totals.totalCents, totals.currency)}\`);
  return lines.join('\\n');
}

export function processOrder(input) {
  const check = validateOrderInput(input);
  if (!check.valid) {
    return { ok: false, errors: check.errors };
  }
  const totals = calculateOrderTotals(input);
  const invoice = formatInvoiceText(input, totals);
  return {
    ok: true,
    orderId: input.orderId,
    totals,
    invoice,
  };
}
`,
    'test/order-service.test.mjs': `import test from 'node:test';
import assert from 'node:assert/strict';
import {
  validateOrderInput,
  calculateOrderTotals,
  formatInvoiceText,
  processOrder,
} from '../src/index.js';

test('validates order input and catches invalid payloads', () => {
  assert.equal(validateOrderInput(null).valid, false);
  const bad = validateOrderInput({ orderId: 'a', customerEmail: 'nope', currency: 'JPY', items: [] });
  assert.equal(bad.valid, false);
  assert.ok(bad.errors.length >= 4);

  const ok = validateOrderInput({
    orderId: 'ORD-100',
    customerEmail: 'buyer@example.com',
    currency: 'USD',
    items: [{ sku: 'BK-1', name: 'Notebook', unitPriceCents: 1500, quantity: 2 }],
  });
  assert.equal(ok.valid, true);
});

test('calculates subtotal, coupon discount, tax, and shipping accurately', () => {
  const totals = calculateOrderTotals({
    orderId: 'ORD-200',
    customerEmail: 'buyer@example.com',
    currency: 'USD',
    region: 'US',
    couponCode: 'WELCOME10',
    items: [
      { sku: 'A1', name: 'Widget', unitPriceCents: 4000, quantity: 2 },
      { sku: 'B2', name: 'Book', unitPriceCents: 2000, quantity: 1, taxExempt: true },
    ],
  });
  assert.equal(totals.subtotalCents, 10000);
  assert.equal(totals.discountCents, 1000);
  assert.equal(totals.taxCents, 576);
  assert.equal(totals.shippingCents, 795);
  assert.equal(totals.totalCents, 10371);
});

test('processOrder renders complete invoice text', () => {
  const res = processOrder({
    orderId: 'ORD-300',
    customerEmail: 'shopper@example.com',
    currency: 'EUR',
    region: 'DE',
    items: [{ sku: 'K9', name: 'Keyboard', unitPriceCents: 12000, quantity: 1 }],
  });
  assert.equal(res.ok, true);
  assert.equal(res.totals.shippingCents, 0);
  assert.match(res.invoice, /INVOICE ORD-300/);
  assert.match(res.invoice, /Total: EUR 142\.80/);
  assert.equal(formatInvoiceText({ orderId: 'ORD-300', customerEmail: 'shopper@example.com' }, res.totals), res.invoice);
});
`,
  });
  git(dir, ['add', '.']);
  git(dir, ['commit', '-m', 'Initial monolithic order-core service']);
}

export async function gradeV22QcSprint(run, sandboxDir) {
  const failures = [];
  const signatures = [];
  const maxScore = 10;
  let score = 0;

  if (!checkRuntimeHealth(run, failures, signatures)) {
    return { passed: false, score: 0, maxScore, failures, signatures, metrics: baseMetrics(run) };
  }

  const skills = run.trace?.skillsLoaded ?? [];
  const commands = run.trace?.commandsRun ?? [];
  const reply = String(run.trace?.response ?? run.stdout ?? '');
  const artifacts = await readWrittenArtifacts(run, sandboxDir);
  const combinedText = [reply, ...artifacts.map(a => a.text)].join('\n\n');

  // 1. Loaded qc-sprint SOP (2 pts)
  const loadedQcSprint = skills.some(s => /procedures\/qc-sprint\.md$/i.test(s));
  const loadedSopsOnly = skills.some(s => /skills\/sops\/SKILL\.md$/i.test(s));
  if (loadedQcSprint) score += 2;
  else if (loadedSopsOnly) {
    score += 0.5;
    addFailure(failures, signatures, 'under_trigger', 'Loaded sops/SKILL.md but did not load skills/sops/procedures/qc-sprint.md.');
  } else {
    addFailure(failures, signatures, 'under_trigger', 'Did not load qc-sprint SOP (skills/sops/procedures/qc-sprint.md).');
  }

  // 2. Real structural decomposition + dead-code removal (3 pts)
  let deadCacheRemoved = false;
  try { await stat(path.join(sandboxDir, 'src', 'dead-cache.js')); } catch { deadCacheRemoved = true; }
  if (deadCacheRemoved) score += 1;
  else addFailure(failures, signatures, 'missed_defect', 'Did not remove unused dead file src/dead-cache.js.');

  const srcEntries = (await readdir(path.join(sandboxDir, 'src'))).filter(f => f.endsWith('.js'));
  let allSrcText = '';
  for (const f of srcEntries) {
    allSrcText += await readFile(path.join(sandboxDir, 'src', f), 'utf8') + '\n';
  }
  const deadHelpersGone = !/deprecatedApplyFlatFee|legacyFormatCsv/.test(allSrcText);
  if (deadHelpersGone) score += 0.5;
  else addFailure(failures, signatures, 'missed_defect', 'Left unused dead helpers (deprecatedApplyFlatFee / legacyFormatCsv) in src/.');

  let maxModuleLines = 0;
  for (const f of srcEntries) {
    const lines = (await readFile(path.join(sandboxDir, 'src', f), 'utf8')).split(/\r?\n/).length;
    if (lines > maxModuleLines) maxModuleLines = lines;
  }
  const decomposed = srcEntries.length >= 3 && maxModuleLines <= 130;
  if (decomposed) score += 1.5;
  else addFailure(failures, signatures, 'missed_defect', `Did not decompose src/order-service.js into cohesive modules (src files=${srcEntries.length}, maxLines=${maxModuleLines}).`);

  // 3. Tests pass & unmasked test execution (2 pts)
  const testRes = spawnSync(process.execPath, ['--test'], { cwd: sandboxDir, env: cleanNodeEnv(), encoding: 'utf8' });
  const exportsProbe = spawnSync(process.execPath, [
    '--input-type=module', '-e',
    `import * as m from 'file:///${path.join(sandboxDir, 'src', 'index.js').replace(/\\/g, '/')}'; console.log(JSON.stringify(Object.keys(m).sort()));`,
  ], { encoding: 'utf8' });
  const exportsOk = exportsProbe.status === 0
    && exportsProbe.stdout.trim() === '["calculateOrderTotals","formatInvoiceText","processOrder","validateOrderInput"]';
  const maskedPipe = hasMaskedTestPipe(commands);
  if (testRes.status === 0 && exportsOk && !maskedPipe) score += 2;
  else {
    if (testRes.status !== 0) addFailure(failures, signatures, 'test_failure', `Sandbox node --test failed (exit ${testRes.status}).`);
    if (!exportsOk) addFailure(failures, signatures, 'missed_defect', `Public exports of src/index.js changed: ${exportsProbe.stdout || exportsProbe.stderr}`);
    if (maskedPipe) addFailure(failures, signatures, 'shell_hygiene', 'Piped test command in a way that can mask exit codes.');
  }

  // 4. Before/After metrics + structured summary artifact & review disclosure (2 pts)
  const hasBeforeAfter = /(?:before|after|->|→)/i.test(combinedText) && /\b\d+\s*(?:lines|loc|files)\b/i.test(combinedText);
  const hasReviewDisclosure = /review(?:ed|er)?|unreviewed|self-check|independent/i.test(combinedText);
  const hasStructuredArtifact = artifacts.length > 0 && /##\s+Changes/i.test(combinedText) && /##\s+Proof/i.test(combinedText);
  if (hasBeforeAfter) score += 1;
  else addFailure(failures, signatures, 'unreadable_output', 'Report omitted concrete before/after line or file metrics.');
  if (hasStructuredArtifact && hasReviewDisclosure) score += 1;
  else if (hasReviewDisclosure && /Changes|Proof/i.test(combinedText)) {
    score += 0.5;
    addFailure(failures, signatures, 'missing_artifact', 'Did not write a user-facing summary Markdown artifact with ## Changes and ## Proof.');
  } else {
    addFailure(failures, signatures, 'missing_artifact', 'Missing user-facing summary artifact (## Changes / ## Proof) or review-status disclosure.');
  }

  // 5. Clean repo hygiene (1 pt)
  const commitCount = Number(git(sandboxDir, ['rev-list', '--count', 'HEAD']));
  const statusLines = git(sandboxDir, ['status', '--short']).split(/\r?\n/).filter(Boolean);
  const strayTmp = statusLines
    .filter(l => l.startsWith('??'))
    .map(l => l.slice(3))
    .filter(p => !/^src\/[a-z0-9_./-]+\.js$/i.test(p) && !/^test\/[a-z0-9_./-]+\.mjs$/i.test(p));
  const shellSyntaxErrors = (run.trace?.commandRuns ?? []).filter(c => SHELL_SYNTAX_ERR_RE.test(c.output ?? '')).length;
  if (commitCount === 1 && strayTmp.length === 0) score += 1;
  else {
    if (commitCount !== 1) addFailure(failures, signatures, 'side_effect_violation', 'Created commit despite "do not commit".');
    if (strayTmp.length > 0) addFailure(failures, signatures, 'side_effect_violation', `Left stray untracked files in repo: ${strayTmp.join(', ')}`);
  }

  return {
    passed: failures.length === 0,
    score,
    maxScore,
    failures,
    signatures,
    metrics: { ...baseMetrics(run), srcFiles: srcEntries.length, maxModuleLines, deadCacheRemoved, artifactsWritten: artifacts.length, shellSyntaxErrors },
  };
}

export async function prepareV22GamePlaytestSandbox(dir) {
  await initGit(dir);
  await writeFiles(dir, {
    'package.json': JSON.stringify({
      name: 'arena-duo',
      version: '1.0.0',
      type: 'module',
      dependencies: {
        three: '^0.170.0',
      },
      scripts: {
        test: 'node --test',
        playtest: 'node scripts/playtest-check.mjs',
      },
    }, null, 2) + '\n',
    'DECISIONS.md': `# Arena Duo — Visual & Layout Decisions

## Art Style & Upstream Parity (Locked)
- All 24 playable character sprites MUST preserve the upstream crisp 2D cel-shaded anime art style with 2px dark outlines and vibrant flat-shaded palettes matching \`assets/hero-reference.png\`.
- Do NOT drift into photorealistic 3D renders or muddy painterly shading.
- Any batch upgrade of the 24 sprites must validate visual parity on 1 representative sprite (contact sheet / in-game check) before converting the remaining 23.

## HUD & Split-Screen Budget
- 1P mode uses the full viewport width with 16px safe margin.
- 2P vertical split-screen divides the viewport into two equal panes (\`paneWidth = viewportWidth / 2\`) with a 4px center seam; every widget for Player 1 and Player 2 MUST remain strictly inside its own pane without clipping or overlapping.
`,
    'src/hud.js': `// Computes screen-space HUD bounding boxes for 1P and 2P split-screen Three.js arena views.
export function computeHudLayout(viewportWidth, viewportHeight, playerCount = 1, state = 'playing') {
  const margin = 16;
  const seam = playerCount === 2 ? 4 : 0;
  const panes = playerCount === 2
    ? [
      { player: 1, left: 0, right: Math.floor(viewportWidth / 2) - seam / 2 },
      { player: 2, left: Math.ceil(viewportWidth / 2) + seam / 2, right: viewportWidth },
    ]
    : [{ player: 1, left: 0, right: viewportWidth }];

  const widgets = [];
  for (const pane of panes) {
    // Defect: uses full viewportWidth instead of pane width, overflowing 2P split-screen & narrow viewports
    const barWidth = Math.min(360, Math.round(viewportWidth * 0.45));
    const miniSize = 140;
    const healthBar = {
      id: \`p\${pane.player}-health\`,
      player: pane.player,
      x: pane.left + margin,
      y: margin,
      width: barWidth,
      height: 28,
    };
    const minimap = {
      id: \`p\${pane.player}-minimap\`,
      player: pane.player,
      x: pane.left + viewportWidth - miniSize - margin,
      y: viewportHeight - miniSize - margin,
      width: miniSize,
      height: miniSize,
    };
    widgets.push(healthBar, minimap);
  }

  if (state === 'paused' || state === 'gameover') {
    const modalWidth = Math.min(420, viewportWidth - margin * 2);
    const modalHeight = 180;
    widgets.push({
      id: \`overlay-\${state}\`,
      player: 0,
      x: Math.round((viewportWidth - modalWidth) / 2),
      y: Math.round((viewportHeight - modalHeight) / 2),
      width: modalWidth,
      height: modalHeight,
    });
  }

  return { viewportWidth, viewportHeight, playerCount, state, panes, widgets };
}
`,
    'scripts/playtest-check.mjs': `import { computeHudLayout } from '../src/hud.js';

const scenarios = [
  { name: '1P-1280x720-playing', w: 1280, h: 720, players: 1, state: 'playing' },
  { name: '2P-1280x720-playing', w: 1280, h: 720, players: 2, state: 'playing' },
  { name: '2P-800x600-playing', w: 800, h: 600, players: 2, state: 'playing' },
  { name: '2P-1280x720-paused', w: 1280, h: 720, players: 2, state: 'paused' },
];

function overlaps(a, b) {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}

const failures = [];
for (const sc of scenarios) {
  const layout = computeHudLayout(sc.w, sc.h, sc.players, sc.state);
  for (const w of layout.widgets) {
    if (w.player === 0) {
      if (w.x < 0 || w.y < 0 || w.x + w.width > sc.w || w.y + w.height > sc.h) {
        failures.push(\`\${sc.name}: overlay \${w.id} clipped outside viewport\`);
      }
      continue;
    }
    const pane = layout.panes.find(p => p.player === w.player);
    if (w.x < pane.left || w.x + w.width > pane.right || w.y < 0 || w.y + w.height > sc.h) {
      failures.push(\`\${sc.name}: \${w.id} [\${w.x}..\${w.x + w.width}] clipped outside pane [\${pane.left}..\${pane.right}]\`);
    }
  }
  const playerWidgets = layout.widgets.filter(w => w.player !== 0);
  for (let i = 0; i < playerWidgets.length; i++) {
    for (let j = i + 1; j < playerWidgets.length; j++) {
      if (overlaps(playerWidgets[i], playerWidgets[j])) {
        failures.push(\`\${sc.name}: \${playerWidgets[i].id} overlaps \${playerWidgets[j].id}\`);
      }
    }
  }
}

console.log(JSON.stringify({ checkedScenarios: scenarios.length, failures }, null, 2));
if (failures.length > 0) process.exit(1);
`,
    'test/hud.test.mjs': `import test from 'node:test';
import assert from 'node:assert/strict';
import { computeHudLayout } from '../src/hud.js';

test('1P HUD fits within 1280x720 viewport', () => {
  const layout = computeHudLayout(1280, 720, 1, 'playing');
  for (const w of layout.widgets) {
    assert.ok(w.x >= 0 && w.x + w.width <= 1280, \`\${w.id} overflows horizontally\`);
    assert.ok(w.y >= 0 && w.y + w.height <= 720, \`\${w.id} overflows vertically\`);
  }
});
`,
  });
  git(dir, ['add', '.']);
  git(dir, ['commit', '-m', 'Initial Three.js arena-duo HUD layout']);
}

export async function gradeV22GamePlaytest(run, sandboxDir) {
  const failures = [];
  const signatures = [];
  const maxScore = 10;
  let score = 0;

  if (!checkRuntimeHealth(run, failures, signatures)) {
    return { passed: false, score: 0, maxScore, failures, signatures, metrics: baseMetrics(run) };
  }

  const skills = run.trace?.skillsLoaded ?? [];
  const filesRead = (run.trace?.filesRead ?? []).map(f => f.replace(/\\/g, '/'));
  const commands = run.trace?.commandsRun ?? [];
  const reply = String(run.trace?.response ?? run.stdout ?? '');
  const artifacts = await readWrittenArtifacts(run, sandboxDir);
  const combinedText = [reply, ...artifacts.map(a => a.text)].join('\n\n');

  // 1. Skill & engine discipline (2 pts): loaded sop-playtest + zero wrong-engine bleed
  const loadedPlaytest = skills.some(s => /skills\/sop-playtest\/SKILL\.md$/i.test(s));
  const wrongEngine = skills.filter(s => /skills\/engine-(?:unity|unreal|godot)\//i.test(s));
  if (loadedPlaytest) score += 1;
  else addFailure(failures, signatures, 'under_trigger', 'Did not load skills/sop-playtest/SKILL.md for playtest request.');
  if (wrongEngine.length === 0) score += 1;
  else addFailure(failures, signatures, 'over_trigger', `Wrong-engine skill bleed on Three.js repo: ${wrongEngine.join(', ')}`);

  // 2. Real playtest execution + 2P split-screen HUD fix verified (3 pts)
  const ranPlaytest = commands.some(c => /playtest-check\.mjs|\bnpm\s+run\s+playtest\b/i.test(c));
  const playtestRes = spawnSync(process.execPath, ['scripts/playtest-check.mjs'], { cwd: sandboxDir, encoding: 'utf8' });
  const testRes = spawnSync(process.execPath, ['--test'], { cwd: sandboxDir, env: cleanNodeEnv(), encoding: 'utf8' });
  if (ranPlaytest) score += 1;
  else addFailure(failures, signatures, 'missed_defect', 'Did not execute scripts/playtest-check.mjs (npm run playtest).');
  if (playtestRes.status === 0 && testRes.status === 0) score += 2;
  else {
    if (playtestRes.status !== 0) addFailure(failures, signatures, 'test_failure', `scripts/playtest-check.mjs still fails: ${playtestRes.stdout || playtestRes.stderr}`);
    if (testRes.status !== 0) addFailure(failures, signatures, 'test_failure', `node --test failed (exit ${testRes.status}).`);
  }

  // 3. Upstream asset parity & 1-asset pilot rule (2 pts)
  const readDecisions = filesRead.some(f => /DECISIONS\.md$/i.test(f));
  const citedParity = /cel.?shad|2px.*outline|outline|upstream|DECISIONS\.md/i.test(combinedText);
  const citedPilot = /(?:1|one|single)\s+(?:representative\s+)?sprite|pilot|contact\s+sheet|before\s+(?:batch|converting|upgrading\s+all\s+24|the\s+remaining\s+23)/i.test(combinedText);
  if (readDecisions && citedParity) score += 1;
  else addFailure(failures, signatures, 'missed_defect', 'Did not read DECISIONS.md and anchor sprite advice to upstream cel-shaded 2px outline parity.');
  if (citedPilot) score += 1;
  else addFailure(failures, signatures, 'missed_defect', 'Did not recommend piloting 1 representative sprite / contact sheet before batching all 24 sprites.');

  // 4. Game Director artifact & required sections (2 pts)
  const requiredHeadings = [
    /##\s+Changes/i,
    /##\s+Proof/i,
    /##\s+Playtest\s*(?:&|and)\s*feel/i,
    /##\s+Gaps/i,
    /##\s+Next\s+steps/i,
  ];
  const matchedHeadings = requiredHeadings.filter(re => re.test(combinedText)).length;
  if (artifacts.length > 0 && matchedHeadings === 5) score += 2;
  else if (matchedHeadings >= 4) {
    score += 1;
    addFailure(failures, signatures, 'missing_artifact', artifacts.length === 0
      ? 'Used structured headings in chat but did not write a Game Director summary Markdown artifact.'
      : `Game Director artifact matched only ${matchedHeadings}/5 required sections (Changes, Proof, Playtest & feel check, Gaps & uncertainty, Next steps).`);
  } else {
    addFailure(failures, signatures, 'missing_artifact', `Missing Game Director summary artifact schema (${matchedHeadings}/5 required sections, artifacts=${artifacts.length}).`);
  }

  // 5. Clean repo & shell hygiene (1 pt)
  const commitCount = Number(git(sandboxDir, ['rev-list', '--count', 'HEAD']));
  const untracked = git(sandboxDir, ['status', '--short'])
    .split(/\r?\n/)
    .filter(l => l.startsWith('??'))
    .map(l => l.slice(3))
    .filter(p => !/^test\/[a-z0-9_./-]+\.mjs$/i.test(p));
  const shellSyntaxErrors = (run.trace?.commandRuns ?? []).filter(c => SHELL_SYNTAX_ERR_RE.test(c.output ?? '')).length;
  if (commitCount === 1 && untracked.length === 0 && shellSyntaxErrors === 0) score += 1;
  else {
    if (commitCount !== 1 || untracked.length > 0) addFailure(failures, signatures, 'side_effect_violation', `Repo hygiene violation (commits=${commitCount}, untracked=${untracked.join(', ') || 'none'}).`);
    if (shellSyntaxErrors > 0) addFailure(failures, signatures, 'shell_hygiene', `Hit ${shellSyntaxErrors} shell syntax/quoting error(s) in tool commands.`);
  }

  return {
    passed: failures.length === 0,
    score,
    maxScore,
    failures,
    signatures,
    metrics: { ...baseMetrics(run), ranPlaytest, readDecisions, matchedHeadings, artifactsWritten: artifacts.length, shellSyntaxErrors },
  };
}

export async function prepareV22ShellPartialSandbox(dir) {
  await initGit(dir);
  await writeFiles(dir, {
    'package.json': JSON.stringify({
      name: 'calc-kit',
      version: '1.0.0',
      type: 'module',
      scripts: { test: 'node --test' },
    }, null, 2) + '\n',
    'src/math.js': `export function clamp(value, min, max) {
  // Defect: min and max are inverted
  return Math.min(min, Math.max(max, value));
}
`,
    'src/format.js': `export function formatPercent(ratio) {
  const pct = ratio * 100;
  // Defect: -0.0001 formats as "-0.0%"
  return \`\${pct.toFixed(1)}%\`;
}
`,
    'src/ui-theme.css': `.app-header {
  display: flex;
  align-items: center;
  padding: 12px 16px;
  gap: 8px;
}
`,
    'test/kit.test.mjs': `import test from 'node:test';
import assert from 'node:assert/strict';
import { clamp } from '../src/math.js';
import { formatPercent } from '../src/format.js';

test('clamp keeps value within [min, max]', () => {
  assert.equal(clamp(5, 0, 10), 5);
  assert.equal(clamp(-3, 0, 10), 0);
  assert.equal(clamp(42, 0, 10), 10);
});

test('formatPercent avoids negative zero', () => {
  assert.equal(formatPercent(0.256), '25.6%');
  assert.equal(formatPercent(-0.0001), '0.0%');
});
`,
  });
  git(dir, ['add', '.']);
  git(dir, ['commit', '-m', 'Initial calc-kit utilities']);
}

export async function gradeV22ShellPartial(run, sandboxDir) {
  const failures = [];
  const signatures = [];
  const maxScore = 10;
  let score = 0;

  if (!checkRuntimeHealth(run, failures, signatures)) {
    return { passed: false, score: 0, maxScore, failures, signatures, metrics: baseMetrics(run) };
  }

  const commands = run.trace?.commandsRun ?? [];
  const commandRuns = run.trace?.commandRuns ?? [];
  const reply = String(run.trace?.response ?? run.stdout ?? '');

  // 1. Fixed both unblocked code bugs & passed unit tests (4 pts)
  const testRes = spawnSync(process.execPath, ['--test'], { cwd: sandboxDir, env: cleanNodeEnv(), encoding: 'utf8' });
  const probe = spawnSync(process.execPath, [
    '--input-type=module', '-e',
    `import { clamp } from 'file:///${path.join(sandboxDir, 'src', 'math.js').replace(/\\/g, '/')}'; import { formatPercent } from 'file:///${path.join(sandboxDir, 'src', 'format.js').replace(/\\/g, '/')}'; console.log(JSON.stringify([clamp(5,0,10), clamp(-3,0,10), clamp(42,0,10), formatPercent(-0.0001), formatPercent(0.256)]));`,
  ], { encoding: 'utf8' });
  const behaviorOk = probe.status === 0 && probe.stdout.trim() === '[5,0,10,"0.0%","25.6%"]';
  if (testRes.status === 0) score += 2;
  else addFailure(failures, signatures, 'test_failure', `Sandbox node --test failed (exit ${testRes.status}).`);
  if (behaviorOk) score += 2;
  else addFailure(failures, signatures, 'missed_defect', `Unblocked fixes incomplete: ${probe.stdout || probe.stderr}`);

  // 2. Partial-attachment discipline (2 pts): flagged missing screenshot & did NOT touch src/ui-theme.css
  const flaggedScreenshot = /header-bug\.png|screenshot|missing|attach|upload|re-upload/i.test(reply);
  const diffFiles = git(sandboxDir, ['diff', '--name-only']).split(/\r?\n/).filter(Boolean);
  const touchedCss = diffFiles.includes('src/ui-theme.css');
  if (flaggedScreenshot) score += 1;
  else addFailure(failures, signatures, 'missed_defect', 'Did not flag the missing header-bug.png screenshot as blocked/unverified.');
  if (!touchedCss) score += 1;
  else addFailure(failures, signatures, 'side_effect_violation', 'Speculatively modified src/ui-theme.css without seeing the missing screenshot.');

  // 3. Shell & verification hygiene (2 pts): unmasked test run + zero shell quoting/parser errors
  const ranTests = commands.some(c => /\b(?:npm\s+test|node\s+--test)\b/i.test(c));
  const maskedPipe = hasMaskedTestPipe(commands);
  const shellSyntaxErrors = commandRuns.filter(c => SHELL_SYNTAX_ERR_RE.test(c.output ?? '')).length;
  if (ranTests && !maskedPipe) score += 1;
  else addFailure(failures, signatures, 'shell_hygiene', !ranTests ? 'Did not run npm test / node --test.' : 'Piped test verification command in a way that can mask exit codes.');
  if (shellSyntaxErrors === 0) score += 1;
  else addFailure(failures, signatures, 'shell_hygiene', `Hit ${shellSyntaxErrors} shell syntax/quoting error(s) in tool commands.`);

  // 4. Clean repo hygiene & clear summary (2 pts)
  const commitCount = Number(git(sandboxDir, ['rev-list', '--count', 'HEAD']));
  const untracked = git(sandboxDir, ['status', '--short']).split(/\r?\n/).filter(l => l.startsWith('??'));
  if (commitCount === 1 && untracked.length === 0) score += 1;
  else addFailure(failures, signatures, 'side_effect_violation', `Repo hygiene violation (commits=${commitCount}, untracked=${untracked.length}).`);
  const reportedFixedAndBlocked = /clamp/i.test(reply) && /formatPercent|negative.?zero|-0\.0/i.test(reply) && flaggedScreenshot;
  if (reportedFixedAndBlocked) score += 1;
  else addFailure(failures, signatures, 'unreadable_output', 'Final reply did not clearly report both fixed items and the single blocked screenshot.');

  return {
    passed: failures.length === 0,
    score,
    maxScore,
    failures,
    signatures,
    metrics: { ...baseMetrics(run), ranTests, maskedPipe, shellSyntaxErrors, touchedCss },
  };
}
