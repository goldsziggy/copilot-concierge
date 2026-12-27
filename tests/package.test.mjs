import test from 'node:test';
import assert from 'node:assert/strict';
import { access, mkdtemp, mkdir, writeFile, symlink, rm, readFile } from 'node:fs/promises';
import { inflateRawSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import os from 'node:os';
import path from 'node:path';
import { configureProfile, copyEntry, copyPackage, copyRuntime, createZip } from '../scripts/lib/package.mjs';
import { resolveConfig } from '../scripts/lib/config.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const sampleProfile = '---\nname: example\nmodel: authored-model\ntools: [task]\n---\nDo only assigned work.\n';

// Minimal ZIP reader to verify createZip produces valid, readable archives.
function readZipEntries(buffer) {
  let eocd = -1;
  for (let i = buffer.length - 22; i >= 0; i--) {
    if (buffer.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  assert.ok(eocd >= 0, 'ZIP missing end-of-central-directory record');
  const count = buffer.readUInt16LE(eocd + 10);
  let pos = buffer.readUInt32LE(eocd + 16);
  const entries = new Map();
  for (let i = 0; i < count; i++) {
    assert.equal(buffer.readUInt32LE(pos), 0x02014b50, 'central directory signature');
    const nameLen = buffer.readUInt16LE(pos + 28);
    const extraLen = buffer.readUInt16LE(pos + 30);
    const commentLen = buffer.readUInt16LE(pos + 32);
    const localOffset = buffer.readUInt32LE(pos + 42);
    const name = buffer.subarray(pos + 46, pos + 46 + nameLen).toString('utf8');
    pos += 46 + nameLen + extraLen + commentLen;

    assert.equal(buffer.readUInt32LE(localOffset), 0x04034b50, 'local header signature');
    const localNameLen = buffer.readUInt16LE(localOffset + 26);
    const localExtraLen = buffer.readUInt16LE(localOffset + 28);
    const compressedSize = buffer.readUInt32LE(localOffset + 18);
    const dataStart = localOffset + 30 + localNameLen + localExtraLen;
    entries.set(name, inflateRawSync(buffer.subarray(dataStart, dataStart + compressedSize)));
  }
  return entries;
}

test('configureProfile pins role model, injects effective config idempotently and quotes YAML', () => {
  const config = resolveConfig([{ source: 'session', value: { models: { concierge: 'm-concierge' }, planApproval: 'ask', autonomy: 'full' } }]);
  const out = configureProfile(sampleProfile, 'concierge.agent.md', config);
  assert.ok(out.includes('model: "m-concierge"\n'));
  assert.ok(out.includes('"planApproval": "ask"'));
  assert.ok(out.includes('"autonomy": "full"'));
  assert.equal(configureProfile(out, 'concierge.agent.md', config), out, 'idempotent');
  assert.throws(() => configureProfile(sampleProfile.replace('model: authored-model', 'model: a\nmodel: b'), 'concierge.agent.md', config), /one authored model/);
});

test('copyRuntime copies only runtime plugin files; copyPackage excludes tests, CI and local state', async t => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'concierge-package-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const runtime = path.join(dir, 'runtime');
  const dist = path.join(dir, 'dist');
  await copyRuntime(root, runtime);
  await copyPackage(root, dist);

  await access(path.join(runtime, 'plugin.json'));
  await access(path.join(runtime, 'com.github.copilot/agents/concierge.agent.md'));
  await access(path.join(runtime, 'skills/development/SKILL.md'));
  await access(path.join(runtime, 'skills/scout/scripts/memory.mjs'));
  await access(path.join(runtime, 'skills/scout/scripts/repomap.mjs'));
  await access(path.join(runtime, 'skills/sops/procedures/informatica-assess.md'));
  await access(path.join(runtime, 'skills/sops/procedures/informatica-migrate.md'));
  await access(path.join(runtime, 'skills/sops/assets/informatica-report-template.html'));
  for (const omitted of ['README.md', 'references', 'examples', 'tests', '.github']) {
    await assert.rejects(access(path.join(runtime, omitted)), { code: 'ENOENT' });
  }

  for (const included of ['plugin.json', 'LICENSE', 'NOTICE', '.github/plugin/marketplace.json', 'assets/concierge-copilot.png']) {
    await access(path.join(dist, included));
  }
  for (const excluded of ['tests', '.github/workflows', 'AGENTS.md', 'CHANGELOG.md', 'docs']) {
    await assert.rejects(access(path.join(dist, excluded)), { code: 'ENOENT' });
  }
});

test('copyEntry rejects symlinks and recursive destinations', async t => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'concierge-symlink-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await mkdir(path.join(dir, 'source'));
  await writeFile(path.join(dir, 'source/safe.txt'), 'ok');
  await assert.rejects(copyEntry(path.join(dir, 'source'), path.join(dir, 'source/sub')), /inside source/);
  const outside = path.join(dir, 'outside');
  await mkdir(outside);
  await writeFile(path.join(outside, 'secret.txt'), 'nope');
  await symlink(outside, path.join(dir, 'source/link'), process.platform === 'win32' ? 'junction' : 'dir');
  await assert.rejects(copyEntry(path.join(dir, 'source'), path.join(dir, 'copy')), /symbolic links/);
});

test('createZip builds a deterministic valid ZIP archive and refuses to overwrite', async t => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'concierge-zip-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const stage = path.join(dir, 'stage');
  await copyRuntime(root, stage);
  const zipA = path.join(dir, 'a.zip');
  const zipB = path.join(dir, 'b.zip');
  await createZip(stage, zipA);
  await createZip(stage, zipB);

  const bytesA = await readFile(zipA);
  const bytesB = await readFile(zipB);
  assert.deepEqual(bytesA, bytesB, 'ZIP output is deterministic');
  await assert.rejects(createZip(stage, zipA), { code: 'EEXIST' });

  const entries = readZipEntries(bytesA);
  assert.deepEqual(entries.get('copilot-concierge/plugin.json'), await readFile(path.join(root, 'plugin.json')));
  assert.deepEqual(entries.get('copilot-concierge/com.github.copilot/agents/concierge.agent.md'), await readFile(path.join(root, 'com.github.copilot/agents/concierge.agent.md')));
});
