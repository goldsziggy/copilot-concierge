#!/usr/bin/env node
// Minimal cross-platform storage helper for private user preferences at
// ~/.config/copilot-concierge/memory.json (outside every Git working tree).
import fs from 'node:fs/promises';
import { constants, realpathSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createHash, randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const MEMORY_LIMIT = 8192;
const ACTIONS = ['read', 'set', 'remove', 'clear', 'disable', 'enable'];
const fail = message => { throw new Error(message); };
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const revision = bytes => (bytes === null ? null : hash(bytes));
const jsonBytes = value => Buffer.from(JSON.stringify(value, null, 2) + '\n');

function object(value, keys) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail('Expected a JSON object.');
  for (const key of Object.keys(value)) if (!keys.includes(key)) fail(`Unexpected field: ${key}`);
  for (const key of keys) if (!Object.hasOwn(value, key)) fail(`Missing field: ${key}`);
}

function singleLine(value, name, max) {
  if (typeof value !== 'string' || !value.isWellFormed() || !value.trim() || value.length > max || /[\r\n\x00-\x1f\x7f]/u.test(value)) {
    fail(`Invalid ${name}.`);
  }
}

function recordId(value) {
  if (typeof value !== 'string' || !/^[a-z][a-z0-9-]{0,47}$/.test(value)) fail('Invalid record id.');
}

function checkDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(Date.parse(value)) || new Date(value).toISOString().slice(0, 10) !== value) {
    fail('Invalid checked_on date.');
  }
}

function checkRevision(value) {
  if (value !== null && (typeof value !== 'string' || !/^[a-f0-9]{64}$/.test(value))) {
    fail('expected_revision must be null or a SHA-256 hex digest.');
  }
}

function validateRecord(record) {
  object(record, ['id', 'kind', 'value', 'user_evidence', 'checked_on']);
  recordId(record.id);
  if (!['response_style', 'workflow_style'].includes(record.kind)) fail('kind must be response_style or workflow_style.');
  singleLine(record.value, 'preference', 240);
  singleLine(record.user_evidence, 'user_evidence', 300);
  checkDate(record.checked_on);
}

function validateState(state) {
  object(state, ['schema', 'enabled', 'preferences']);
  if (state.schema !== 1 || typeof state.enabled !== 'boolean' || !Array.isArray(state.preferences) || state.preferences.length > 20) {
    fail('Invalid memory state.');
  }
  if (!state.enabled && state.preferences.length) fail('Disabled memory must be empty.');
  state.preferences.forEach(validateRecord);
  if (new Set(state.preferences.map(item => item.id)).size !== state.preferences.length) fail('Duplicate preference ids.');
  if (jsonBytes(state).length > MEMORY_LIMIT) fail('Memory exceeds 8 KiB.');
  return state;
}

async function lstatOrNull(file) {
  try { return await fs.lstat(file); }
  catch (error) { if (error.code === 'ENOENT') return null; throw error; }
}

async function assertOutsideGit(file) {
  let current = path.dirname(file);
  while (true) {
    if (await lstatOrNull(path.join(current, '.git'))) fail('Private memory cannot live inside any Git working tree.');
    const parent = path.dirname(current);
    if (parent === current) break;
    current = parent;
  }
}

async function ensureSafeDir(homeDir, targetDir, { create = false } = {}) {
  const posix = process.platform !== 'win32';
  const rel = path.relative(homeDir, targetDir);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) fail('Memory directory is outside home.');
  let current = homeDir;
  for (const part of ['', ...rel.split(path.sep).filter(Boolean)]) {
    if (part) current = path.join(current, part);
    let stat = await lstatOrNull(current);
    if (!stat && create && part) {
      await fs.mkdir(current, { mode: 0o700 });
      stat = await lstatOrNull(current);
    }
    if (!stat) return false;
    if (!stat.isDirectory() || stat.isSymbolicLink()) fail(`Unsafe memory directory: ${current}`);
    if (posix && (stat.uid !== process.getuid() || (stat.mode & 0o022) !== 0)) {
      fail('Private memory directories must be owned by this user and not writable by group or others.');
    }
  }
  return true;
}

async function readMemoryFile(homeDir, file) {
  if (!await ensureSafeDir(homeDir, path.dirname(file))) return null;
  const stat = await lstatOrNull(file);
  if (!stat) return null;
  if (!stat.isFile() || stat.isSymbolicLink()) fail('Private memory must be a regular file, not a link.');
  if (process.platform !== 'win32' && (stat.uid !== process.getuid() || (stat.mode & 0o077) !== 0)) {
    fail('Private memory must be owned by this user with mode 0600 or stricter.');
  }
  if (stat.size > MEMORY_LIMIT) fail(`Private memory exceeds ${MEMORY_LIMIT} bytes; leave it unchanged.`);
  const bytes = await fs.readFile(file);
  if (bytes.length > MEMORY_LIMIT) fail(`Private memory exceeds ${MEMORY_LIMIT} bytes; leave it unchanged.`);
  return bytes;
}

async function writeMemoryFile(homeDir, file, expectedRev, bytes) {
  if (bytes.length > MEMORY_LIMIT) fail(`Private memory exceeds ${MEMORY_LIMIT} bytes.`);
  await ensureSafeDir(homeDir, path.dirname(file), { create: true });
  await assertOutsideGit(file);
  const current = await readMemoryFile(homeDir, file);
  if (revision(current) !== expectedRev) fail('Revision conflict; read current state before retrying.');
  const temp = path.join(path.dirname(file), `.memory-${randomUUID()}.tmp`);
  const handle = await fs.open(temp, constants.O_CREAT | constants.O_EXCL | constants.O_WRONLY, 0o600);
  try {
    await handle.writeFile(bytes);
    await handle.sync();
  } catch (error) {
    await handle.close().catch(() => {});
    await fs.unlink(temp).catch(() => {});
    throw error;
  }
  await handle.close();
  try {
    await fs.rename(temp, file);
  } catch (error) {
    await fs.unlink(temp).catch(() => {});
    throw error;
  }
}

export function createMemory({ home } = {}) {
  return {
    async run(action, payload) {
      if (!ACTIONS.includes(action)) fail(`Unsupported action: ${action}`);
      if (action === 'read' && payload !== undefined) fail('read takes no payload.');
      const homeDir = await fs.realpath(path.resolve(home ?? os.userInfo().homedir));
      const file = path.join(homeDir, '.config', 'copilot-concierge', 'memory.json');
      await assertOutsideGit(file);

      const original = await readMemoryFile(homeDir, file);
      const rev = revision(original);
      let state;
      if (original === null) {
        state = { schema: 1, enabled: true, preferences: [] };
      } else {
        try { state = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(original)); }
        catch { fail('Malformed private memory JSON; preserve it for review.'); }
        validateState(state);
      }
      if (action === 'read') return { path: file, revision: rev, state };

      const keys = action === 'set' ? ['expected_revision', 'record']
        : action === 'remove' ? ['expected_revision', 'id']
        : ['expected_revision'];
      object(payload, keys);
      checkRevision(payload.expected_revision);
      if (payload.expected_revision !== rev) fail('Revision conflict; read current state before retrying.');

      if (action === 'set') {
        if (!state.enabled) fail('Remembering is disabled; explicit enable is required.');
        validateRecord(payload.record);
        state.preferences = state.preferences.filter(item => item.id !== payload.record.id).concat(payload.record);
      } else if (action === 'remove') {
        recordId(payload.id);
        state.preferences = state.preferences.filter(item => item.id !== payload.id);
      } else if (action === 'clear' || action === 'disable') {
        state.preferences = [];
      }
      if (action === 'disable') state.enabled = false;
      if (action === 'enable') state.enabled = true;
      validateState(state);

      const bytes = jsonBytes(state);
      await writeMemoryFile(homeDir, file, rev, bytes);
      return {
        path: file,
        revision: hash(bytes),
        changed: !original?.equals(bytes),
        enabled: state.enabled,
        count: state.preferences.length,
      };
    },
  };
}

export async function runCli(args, { home, write = text => process.stdout.write(text) } = {}) {
  if (args.length === 1 && ['--help', '-h'].includes(args[0])) {
    write('Usage: memory.mjs <read|set|remove|clear|disable|enable> [json]\nMutations accept a JSON argument (or stdin) with expected_revision (SHA-256 or null).\n');
    return;
  }
  const [action, ...rest] = args;
  if (!ACTIONS.includes(action)) fail('Usage: memory.mjs <read|set|remove|clear|disable|enable> [json]');
  let raw;
  if (action === 'read') {
    if (rest.length) fail('Usage: memory.mjs read');
  } else if (rest.length === 1 && !rest[0].startsWith('--')) {
    raw = Buffer.from(rest[0], 'utf8');
  } else if (rest.length === 2 && rest[0] === '--json') {
    raw = Buffer.from(rest[1], 'utf8');
  } else if (rest.length === 0) {
    const chunks = [];
    let length = 0;
    for await (const chunk of process.stdin) {
      length += chunk.length;
      if (length > MEMORY_LIMIT) fail('Input exceeds 8 KiB.');
      chunks.push(chunk);
    }
    raw = Buffer.concat(chunks, length);
  } else {
    fail('Usage: memory.mjs <read|set|remove|clear|disable|enable> [json]');
  }
  let payload;
  if (action !== 'read') {
    if (raw.length > MEMORY_LIMIT) fail('Input exceeds 8 KiB.');
    try { payload = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(raw)); }
    catch { fail('Mutation requires a JSON object via argument or stdin.'); }
  }
  const result = await createMemory({ home }).run(action, payload);
  write(JSON.stringify(result, null, 2) + '\n');
}

function isEntrypoint(url, argv1 = process.argv[1]) {
  if (!argv1) return false;
  try { return realpathSync(fileURLToPath(url)) === realpathSync(path.resolve(argv1)); }
  catch { return fileURLToPath(url) === path.resolve(argv1); }
}

if (isEntrypoint(import.meta.url)) {
  runCli(process.argv.slice(2)).catch(error => { process.stderr.write(`Memory: ${error.message}\n`); process.exitCode = 1; });
}
