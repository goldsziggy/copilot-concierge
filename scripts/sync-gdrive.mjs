#!/usr/bin/env node
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, realpathSync } from 'node:fs';
import { appendFile, lstat, mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const DEFAULT_REMOTE = 'gdrive-backup:concierge/Repo';
const LOCK_STALE_MS = 10 * 60 * 1000;

export const RCLONE_EXCLUDES = Object.freeze([
  '.git/**',
  'dist/**',
  'node_modules/**',
  '**/node_modules/**',
  '.generated/**',
  'verification/**/native-state/**',
  'verification/**/raw/**',
  '.DS_Store',
  '**/.DS_Store',
  '.env',
  '.env.*',
  '**/.env',
  '**/.env.*',
  '.copilot-concierge/project-notes.md',
  '.copilot-concierge/memory.json',
  '.config/copilot-concierge/memory.json',
]);

const EXCLUDED_DIRS = new Set(['.git', 'dist', 'node_modules', '.generated']);
const EXCLUDED_REL_PATHS = new Set([
  '.copilot-concierge/project-notes.md',
  '.copilot-concierge/memory.json',
  '.config/copilot-concierge/memory.json',
]);

export function isExcludedRelativePath(relPosix, isDirectory = false) {
  const parts = relPosix.split('/');
  if (parts.some(part => EXCLUDED_DIRS.has(part))) return true;
  if (parts[0] === 'verification' && parts.some(part => part === 'native-state' || part === 'raw')) return true;
  if (isDirectory) return false;
  if (EXCLUDED_REL_PATHS.has(relPosix)) return true;
  const base = parts[parts.length - 1];
  if (base === '.DS_Store' || base === '.env' || base.startsWith('.env.')) return true;
  return false;
}

export async function computeRepoFingerprint(root) {
  const files = [];
  async function walk(current) {
    const names = (await readdir(current)).sort();
    for (const name of names) {
      const full = path.join(current, name);
      const rel = path.relative(root, full).split(path.sep).join('/');
      const info = await lstat(full);
      if (info.isSymbolicLink()) continue;
      if (info.isDirectory()) {
        if (isExcludedRelativePath(rel, true)) continue;
        await walk(full);
      } else if (info.isFile()) {
        if (isExcludedRelativePath(rel, false)) continue;
        files.push({ rel, full });
      }
    }
  }
  await walk(root);
  const hash = createHash('sha256');
  for (const { rel, full } of files) {
    const fileHash = createHash('sha256').update(await readFile(full)).digest('hex');
    hash.update(`${rel}\0${fileHash}\n`);
  }
  return { fingerprint: hash.digest('hex'), fileCount: files.length };
}

export function buildRcloneSyncArgs(root, remote, { dryRun = false, transfers = 4, checkers = 8 } = {}) {
  const args = ['sync', root, remote];
  for (const pattern of RCLONE_EXCLUDES) args.push('--exclude', pattern);
  args.push('--transfers', String(transfers), '--checkers', String(checkers));
  if (dryRun) args.push('--dry-run');
  return args;
}

export function remoteNameFromTarget(remote) {
  const colon = remote.indexOf(':');
  return colon > 0 ? remote.slice(0, colon + 1) : '';
}

export function findRcloneBinary(exec = spawnSync) {
  const direct = exec('rclone', ['version'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  if (direct.status === 0) return 'rclone';
  if (process.platform === 'win32' && process.env.LOCALAPPDATA) {
    const wingetLink = path.join(process.env.LOCALAPPDATA, 'Microsoft', 'WinGet', 'Links', 'rclone.exe');
    if (existsSync(wingetLink)) {
      const probe = exec(wingetLink, ['version'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
      if (probe.status === 0) return wingetLink;
    }
  }
  return null;
}

export function hasRcloneRemote(rcloneBin, remote, exec = spawnSync) {
  const needed = remoteNameFromTarget(remote);
  if (!needed) return false;
  const listed = exec(rcloneBin, ['listremotes'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  if (listed.status !== 0) return false;
  return listed.stdout.split(/\r?\n/).map(line => line.trim()).includes(needed);
}

function getHeadSha(root, exec = spawnSync) {
  const res = exec('git', ['rev-parse', '--short', 'HEAD'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  return res.status === 0 ? res.stdout.trim() : '';
}

function statePaths(root) {
  const gitDir = path.join(root, '.git');
  return {
    gitDir,
    stateFile: path.join(gitDir, 'gdrive-sync-state.json'),
    dirtyFile: path.join(gitDir, 'gdrive-sync-dirty'),
    lockFile: path.join(gitDir, 'gdrive-sync.lock'),
    logFile: path.join(gitDir, 'gdrive-sync.log'),
  };
}

async function appendLog(logFile, message) {
  try {
    await mkdir(path.dirname(logFile), { recursive: true });
    await appendFile(logFile, `[${new Date().toISOString()}] ${message}\n`, 'utf8');
  } catch {
    // Logging must never fail a hook or sync.
  }
}

async function readJsonFile(file) {
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch {
    return null;
  }
}

async function acquireLock(lockFile) {
  await mkdir(path.dirname(lockFile), { recursive: true });
  try {
    await writeFile(lockFile, `${process.pid}\n`, { flag: 'wx', encoding: 'utf8' });
    return true;
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    try {
      const info = await stat(lockFile);
      if (Date.now() - info.mtimeMs > LOCK_STALE_MS) {
        await rm(lockFile, { force: true });
        await writeFile(lockFile, `${process.pid}\n`, { flag: 'wx', encoding: 'utf8' });
        return true;
      }
    } catch {
      return false;
    }
    return false;
  }
}

export async function syncRepoToGdrive(root, options = {}) {
  const {
    remote = process.env.CONCIERGE_GDRIVE_REMOTE || DEFAULT_REMOTE,
    dryRun = false,
    force = false,
    exec = spawnSync,
    log = true,
  } = options;
  const paths = statePaths(root);
  const { fingerprint, fileCount } = await computeRepoFingerprint(root);
  const previous = await readJsonFile(paths.stateFile);

  if (!force && !dryRun && previous?.remote === remote && previous?.fingerprint === fingerprint) {
    if (log) await appendLog(paths.logFile, `skip: no changes (${fileCount} files, remote=${remote})`);
    return { status: 'skipped', reason: 'unchanged', fileCount, fingerprint, remote };
  }

  const rcloneBin = findRcloneBinary(exec);
  if (!rcloneBin) {
    if (log) await appendLog(paths.logFile, 'skip: rclone not found on PATH');
    return { status: 'skipped', reason: 'rclone_missing', fileCount, fingerprint, remote };
  }
  if (!hasRcloneRemote(rcloneBin, remote, exec)) {
    if (log) await appendLog(paths.logFile, `skip: rclone remote ${remoteNameFromTarget(remote)} not configured`);
    return { status: 'skipped', reason: 'remote_missing', fileCount, fingerprint, remote };
  }

  const args = buildRcloneSyncArgs(root, remote, { dryRun });
  const run = exec(rcloneBin, args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  if (run.status !== 0) {
    const detail = (run.stderr || run.stdout || `exit ${run.status}`).trim();
    if (log) await appendLog(paths.logFile, `error: rclone sync failed (${detail})`);
    return { status: 'error', reason: detail, fileCount, fingerprint, remote };
  }

  const headSha = getHeadSha(root, exec);
  if (!dryRun) {
    await mkdir(paths.gitDir, { recursive: true });
    await writeFile(paths.stateFile, `${JSON.stringify({
      remote,
      fingerprint,
      fileCount,
      headSha,
      syncedAt: new Date().toISOString(),
    }, null, 2)}\n`, 'utf8');
    await rm(paths.dirtyFile, { force: true });
  }
  if (log) await appendLog(paths.logFile, `${dryRun ? 'dry-run' : 'synced'}: ${fileCount} files -> ${remote} (${headSha || 'no-git'})`);
  return { status: dryRun ? 'dry-run' : 'synced', fileCount, fingerprint, headSha, remote, output: (run.stderr || run.stdout || '').trim() };
}

export async function runLockedBackgroundSync(root, options = {}) {
  const paths = statePaths(root);
  if (!await acquireLock(paths.lockFile)) {
    await appendLog(paths.logFile, 'skip: background sync already in progress');
    return { status: 'skipped', reason: 'locked' };
  }
  try {
    let lastResult = { status: 'skipped', reason: 'clean' };
    for (let pass = 0; pass < 2; pass++) {
      const beforeMark = (await readJsonFile(paths.dirtyFile))?.markedAt ?? '';
      lastResult = await syncRepoToGdrive(root, options);
      if (lastResult.status === 'error') break;
      const afterMark = (await readJsonFile(paths.dirtyFile))?.markedAt ?? '';
      if (!afterMark || afterMark === beforeMark) {
        await rm(paths.dirtyFile, { force: true });
        break;
      }
    }
    return lastResult;
  } finally {
    await rm(paths.lockFile, { force: true });
  }
}

function spawnDetachedSync(root, scriptPath) {
  const child = spawn(process.execPath, [scriptPath, '--from-hook'], {
    cwd: root,
    detached: true,
    windowsHide: true,
    stdio: 'ignore',
  });
  child.unref();
}

export async function handleHookEvent(root, payload, options = {}) {
  const paths = statePaths(root);
  const event = payload?.hookEventName ?? '';
  const {
    remote = process.env.CONCIERGE_GDRIVE_REMOTE || DEFAULT_REMOTE,
    background = false,
    spawnSyncWorker = spawnDetachedSync,
  } = options;

  if (event === 'PostToolUse') {
    await mkdir(paths.gitDir, { recursive: true });
    await writeFile(paths.dirtyFile, `${JSON.stringify({
      markedAt: new Date().toISOString(),
      toolName: payload?.toolCall?.name ?? 'unknown',
      conversationId: payload?.conversationId ?? '',
    })}\n`, 'utf8');
    return { status: 'marked' };
  }

  if (event === 'Stop') {
    const dirty = await readJsonFile(paths.dirtyFile);
    if (!dirty) return { status: 'skipped', reason: 'clean' };

    if (background) {
      const { fingerprint, fileCount } = await computeRepoFingerprint(root);
      const previous = await readJsonFile(paths.stateFile);
      if (previous?.remote === remote && previous?.fingerprint === fingerprint) {
        await rm(paths.dirtyFile, { force: true });
        await appendLog(paths.logFile, `skip: no changes (${fileCount} files, remote=${remote})`);
        return { status: 'skipped', reason: 'unchanged', fileCount, fingerprint, remote };
      }
      spawnSyncWorker(root, fileURLToPath(import.meta.url));
      await appendLog(paths.logFile, `queued: background sync (${fileCount} files -> ${remote})`);
      return { status: 'queued', fileCount, fingerprint, remote };
    }

    const result = await syncRepoToGdrive(root, options);
    if (result.status !== 'error') {
      await rm(paths.dirtyFile, { force: true });
    }
    return result;
  }

  return { status: 'ignored', event };
}

async function readStdinText() {
  if (process.stdin.isTTY) return '';
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  return Buffer.concat(chunks).toString('utf8').trim();
}

function isEntrypoint(url, argv1 = process.argv[1]) {
  if (!argv1) return false;
  try { return realpathSync(fileURLToPath(url)) === realpathSync(path.resolve(argv1)); }
  catch { return fileURLToPath(url) === path.resolve(argv1); }
}

if (isEntrypoint(import.meta.url)) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const args = process.argv.slice(2);
  const hookMode = args.includes('--hook');
  const fromHook = args.includes('--from-hook');

  if (hookMode) {
    try {
      const raw = await readStdinText();
      const payload = raw ? JSON.parse(raw) : {};
      await handleHookEvent(root, payload, { background: true });
    } catch (error) {
      await appendLog(statePaths(root).logFile, `hook error: ${error.message}`);
    }
    process.stdout.write('{}\n');
  } else if (fromHook) {
    try {
      await runLockedBackgroundSync(root);
    } catch (error) {
      await appendLog(statePaths(root).logFile, `background error: ${error.message}`);
    }
  } else {
    let remote = process.env.CONCIERGE_GDRIVE_REMOTE || DEFAULT_REMOTE;
    let dryRun = false;
    let force = false;
    for (let i = 0; i < args.length; i++) {
      if (args[i] === '--dry-run') dryRun = true;
      else if (args[i] === '--force') force = true;
      else if (args[i] === '--remote' && args[i + 1]) remote = args[++i];
      else {
        console.error('Usage: node scripts/sync-gdrive.mjs [--dry-run] [--force] [--remote <remote:path>]');
        process.exit(1);
      }
    }
    const result = dryRun
      ? await syncRepoToGdrive(root, { remote, dryRun, force })
      : await runLockedBackgroundSync(root, { remote, dryRun, force });
    if (result.status === 'error') {
      console.error(`Drive sync failed: ${result.reason}`);
      process.exitCode = 1;
    } else if (result.status === 'skipped') {
      console.log(`Drive sync skipped (${result.reason}) for ${result.remote ?? remote}.`);
    } else {
      console.log(`Drive ${result.status}: ${result.fileCount} files -> ${result.remote}${result.headSha ? ` (${result.headSha})` : ''}.`);
    }
  }
}
