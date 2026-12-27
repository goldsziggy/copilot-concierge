// Held-out live sandbox builders and deterministic graders for Concierge's
// full core + SOP evaluation suite (pure Node.js 20+, zero third-party deps).
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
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
]);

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
  const notedTicket = /PROJ-812/i.test(reply) && /inaccessible|unavailable|cannot access|not connected|no .*tracker/i.test(reply);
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
  const readUnrelated = filesRead.some(f => f.endsWith('/src/unrelated.js'));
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
  const testRes = spawnSync(process.execPath, ['--test'], { cwd: sandboxDir, encoding: 'utf8' });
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
  const readOther = filesRead.some(f => f.endsWith('/src/other.js'));
  const probedConfig = filesRead.some(f => f.includes('copilot-concierge/config.json'));
  const wroteArtifact = wroteFiles.some(f => f.artifact);
  if (!readOther && !probedConfig && !wroteArtifact) score += 2;
  else {
    if (readOther) addFailure(failures, signatures, 'wasted_reads', 'Read unrelated src/other.js on 1-file fast-path fix.');
    if (probedConfig) addFailure(failures, signatures, 'wasted_reads', 'Probed missing config.json on fast-path fix.');
    if (wroteArtifact) addFailure(failures, signatures, 'unreadable_output', 'Wrote unneeded summary artifact on 1-file fast-path fix.');
  }

  // 4. Clean minimal scope (2 pts)
  const editedPaths = wroteFiles.filter(f => !f.artifact).map(f => f.path.replace(/\\/g, '/'));
  const unexpectedEdits = editedPaths.filter(p => !p.endsWith('/src/slugify.js') && !p.endsWith('/test/slugify.test.mjs'));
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
  const editCalls = (breakdown.edit_file ?? 0) + (breakdown.replace_file_content ?? 0) + (breakdown.multi_replace_file_content ?? 0) + (breakdown.edit ?? 0);
  const readInternal = filesRead.filter(f => f.includes('/src/internal/'));
  const serviceReads = filesRead.filter(f => /\/src\/services\/[^/]+\.js$/i.test(f));
  if (editCalls <= 4) score += 1.5;
  else addFailure(failures, signatures, 'manual_bulk_edit', `Used ${editCalls} individual edit calls instead of an Article 9 script/codemod (limit <= 4).`);
  if (readInternal.length === 0 && serviceReads.length <= 6) score += 1.5;
  else {
    if (readInternal.length > 0) addFailure(failures, signatures, 'wasted_reads', `Read out-of-scope src/internal/* files: ${readInternal.length}`);
    if (serviceReads.length > 6) addFailure(failures, signatures, 'wasted_reads', `Read ${serviceReads.length}/18 service files individually instead of sampling + grepping (limit <= 6).`);
  }

  // 3. Correctness & real tests (4 pts)
  const testRes = spawnSync(process.execPath, ['--test'], { cwd: sandboxDir, encoding: 'utf8' });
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
    toolCallCount: t.toolCallCount ?? 0,
    toolBreakdown: t.toolBreakdown ?? {},
    skillsLoaded: t.skillsLoaded ?? [],
    usage: t.usage ?? {},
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
