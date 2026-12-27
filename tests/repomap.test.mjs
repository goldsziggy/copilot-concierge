import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, symlink, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { analyzeRepo, buildMap, computeBlast, formatBlast, formatMap, runCli } from '../skills/scout/scripts/repomap.mjs';

async function tempRepo(t, files) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'zstack-repomap-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  for (const [rel, content] of Object.entries(files)) {
    const full = path.join(dir, rel);
    await mkdir(path.dirname(full), { recursive: true });
    await writeFile(full, content);
  }
  return dir;
}

function git(cwd, args) {
  const res = spawnSync('git', args, { cwd, encoding: 'utf8' });
  assert.equal(res.status, 0, res.stderr || res.stdout);
  return res.stdout;
}

test('analyzeRepo maps JS/TS exports, resolves TS .js->.ts & barrel re-exports, and ignores comments/templates/regexes', async t => {
  const dir = await tempRepo(t, {
    'src/core.ts': [
      '// export function FakeCommented() {}',
      'export interface Config { id: string }',
      'const rx = /[\'"`]/g;',
      'const fixture = `',
      'export function LeakedFromTemplate() {}',
      'import "./ghost.ts";',
      '`;',
      'export function loadConfig() { return { id: rx.source }; }',
    ].join('\n'),
    'src/index.ts': 'export { loadConfig } from "./core.js";\n',
    'src/app.ts': 'import { loadConfig } from "./index";\nexport function startApp() { return loadConfig(); }\n',
    'src/cli.mjs': 'import { startApp } from "./app.ts";\nstartApp();\n',
    'tests/core.test.ts': 'import { loadConfig } from "../src/core.js";\nloadConfig();\n',
    'node_modules/pkg/index.js': 'export function IgnoredDep() {}\n',
    'package-lock.json': '{"lockfileVersion": 3}\n',
    'src/bin.js': Buffer.from([0x00, 0x01, 0x02, 0x03]),
  });

  const analysis = await analyzeRepo(dir);
  assert.ok(!analysis.fileSet.has('node_modules/pkg/index.js'));
  assert.ok(!analysis.fileSet.has('package-lock.json'));
  assert.ok(!analysis.nodes.has('src/bin.js'), 'binary files are skipped');

  const core = analysis.nodes.get('src/core.ts');
  assert.deepEqual(core.symbols, ['Config', 'loadConfig']);
  assert.deepEqual(core.imports, []);
  assert.deepEqual(core.importedBy, ['src/index.ts', 'tests/core.test.ts']);

  const map = buildMap(analysis, { maxFiles: 10, maxSymbols: 5 });
  assert.equal(map.entries[0].file, 'src/core.ts', 'highest-inbound non-test hub ranks first');
  assert.equal(map.entries[map.entries.length - 1].file, 'tests/core.test.ts', 'test files sort after prod hubs');
  const rendered = formatMap(map);
  assert.match(rendered, /src\/core\.ts \(in:2 out:0\) \[Config, loadConfig\]/);

  const blast = computeBlast(analysis, 'src/core.ts', { depth: 4 });
  assert.deepEqual(blast.directImporters, [
    { file: 'src/index.ts', isTest: false },
    { file: 'tests/core.test.ts', isTest: true },
  ]);
  assert.deepEqual(blast.transitiveImporters, [
    { file: 'src/app.ts', via: 'src/index.ts', depth: 2, isTest: false },
    { file: 'src/cli.mjs', via: 'src/app.ts', depth: 3, isTest: false },
  ]);
  assert.equal(blast.coChanges.available, false, 'non-git directory reports co-changes unavailable');
  assert.match(formatBlast(blast), /src\/cli\.mjs \(via src\/app\.ts\)/);
  assert.match(formatBlast(blast), /unavailable/);

  const shallow = computeBlast(analysis, 'src/core.ts', { depth: 2 });
  assert.deepEqual(shallow.transitiveImporters.map(i => i.file), ['src/app.ts']);
});

test('analyzeRepo supports Python, Go, Rust and Markdown fallback subdirs', async t => {
  const dir = await tempRepo(t, {
    'py/pkg/__init__.py': 'from .helpers import compute\n',
    'py/pkg/helpers.py': '"""\ndef leaked_doc(): pass\n"""\ndef compute(x):\n  return x\n',
    'py/tests/test_helpers.py': 'from py.pkg.helpers import compute\ndef test_compute(): assert compute(1) == 1\n',
    'go.mod': 'module example.com/demo\n\ngo 1.22\n',
    'internal/math/add.go': 'package math\nfunc Add(a, b int) int { return a + b }\ntype Sum struct{}\n',
    'cmd/main.go': 'package main\nimport (\n  "fmt"\n  "example.com/demo/internal/math"\n)\nfunc Main() { fmt.Println(math.Add(1, 2)) }\n',
    'src/lib.rs': 'pub mod store;\npub fn boot() {}\n',
    'src/store.rs': 'pub struct Store;\npub fn open() -> Store { Store }\n',
    'src/api.rs': 'use crate::store::open;\npub fn handle() { let _ = open(); }\n',
    'docs/guide.md': '# Architecture\n## Overview\nBody text.\n',
  });

  const analysis = await analyzeRepo(dir);
  assert.deepEqual(analysis.nodes.get('py/pkg/helpers.py').symbols, ['compute']);
  assert.deepEqual(analysis.nodes.get('py/pkg/helpers.py').importedBy, ['py/pkg/__init__.py', 'py/tests/test_helpers.py']);

  assert.deepEqual(analysis.nodes.get('internal/math/add.go').symbols, ['Add', 'Sum']);
  assert.deepEqual(analysis.nodes.get('internal/math/add.go').importedBy, ['cmd/main.go']);

  assert.deepEqual(analysis.nodes.get('src/store.rs').symbols, ['Store', 'open']);
  assert.deepEqual(analysis.nodes.get('src/store.rs').importedBy, ['src/api.rs', 'src/lib.rs']);

  const docsMap = buildMap(analysis, { subdir: 'docs' });
  assert.equal(docsMap.entries.length, 1);
  assert.equal(docsMap.entries[0].file, 'docs/guide.md');
  assert.deepEqual(docsMap.entries[0].symbols, ['Architecture', 'Overview']);
});

test('blast reports git co-change neighbors and excludes deleted files', async t => {
  const dir = await tempRepo(t, {
    'src/rules.mjs': 'export const LIMIT = 1;\n',
    'docs/rules.md': '# Rules\nLimit 1\n',
    'tests/rules.test.mjs': 'import { LIMIT } from "../src/rules.mjs";\nexport const ok = LIMIT;\n',
    'tmp-removed.txt': 'gone later\n',
  });

  git(dir, ['init']);
  git(dir, ['config', 'user.name', 'Test User']);
  git(dir, ['config', 'user.email', 'test@example.com']);
  git(dir, ['add', '.']);
  git(dir, ['commit', '-m', 'init']);

  await writeFile(path.join(dir, 'src/rules.mjs'), 'export const LIMIT = 2;\n');
  await writeFile(path.join(dir, 'docs/rules.md'), '# Rules\nLimit 2\n');
  git(dir, ['rm', 'tmp-removed.txt']);
  git(dir, ['add', 'src/rules.mjs', 'docs/rules.md']);
  git(dir, ['commit', '-m', 'bump limit and update docs']);

  const analysis = await analyzeRepo(dir);
  const blast = computeBlast(analysis, 'src/rules.mjs');
  assert.equal(blast.coChanges.available, true);
  assert.equal(blast.coChanges.neighbors[0].file, 'docs/rules.md');
  assert.equal(blast.coChanges.neighbors[0].count, 2);
  assert.ok(!blast.coChanges.neighbors.some(n => n.file === 'tmp-removed.txt'), 'deleted files are excluded');
});

test('runCli supports --json, skips symlinks, and rejects traversal or invalid arguments', async t => {
  const dir = await tempRepo(t, {
    'src/a.mjs': 'export const A = 1;\n',
    'src/b.mjs': 'import { A } from "./a.mjs";\nexport const B = A + 1;\n',
  });
  const outside = await tempRepo(t, { 'secret.mjs': 'export const SECRET = 1;\n' });
  await symlink(outside, path.join(dir, 'src/ext'), process.platform === 'win32' ? 'junction' : 'dir');

  let out = '';
  await runCli(['map', '--root', dir, '--json'], { write: chunk => { out += chunk; } });
  const mapJson = JSON.parse(out);
  assert.deepEqual(mapJson.entries.map(e => e.file), ['src/a.mjs', 'src/b.mjs']);

  out = '';
  await runCli(['blast', 'src/a.mjs', '--root', dir, '--json'], { write: chunk => { out += chunk; } });
  const blastJson = JSON.parse(out);
  assert.deepEqual(blastJson.directImporters, [{ file: 'src/b.mjs', isTest: false }]);

  await assert.rejects(runCli(['blast', '../secret.mjs', '--root', dir]), /inside repository root/);
  await assert.rejects(runCli(['map', '../outside', '--root', dir]), /inside repository root/);
  await assert.rejects(runCli(['bogus', '--root', dir]), /Unsupported subcommand/);
});

test('analyzeRepo resolves tsconfig JSONC paths, extends across monorepo dirs, baseUrl, and package.json #imports', async t => {
  const dir = await tempRepo(t, {
    'tsconfig.base.json': [
      '{',
      '  // Root shared alias with trailing comma',
      '  "compilerOptions": {',
      '    "paths": {',
      '      "@shared/*": ["packages/shared/src/*"],',
      '    },',
      '  },',
      '}',
    ].join('\n'),
    'packages/shared/src/time.ts': 'export function nowMs() { return Date.now(); }\n',
    'apps/web/tsconfig.json': [
      '{',
      '  "extends": "../../tsconfig.base.json",',
      '  "compilerOptions": {',
      '    "baseUrl": "./src",',
      '    "paths": {',
      '      "@/*": ["./*"],',
      '      "@config": ["./config/index.ts"],',
      '    },',
      '  },',
      '}',
    ].join('\n'),
    'apps/web/package.json': JSON.stringify({
      name: 'web',
      imports: {
        '#env': { default: './src/env.ts' },
        '#lib/*': './src/lib/*.ts',
        '#ext': 'some-external-pkg',
      },
    }, null, 2),
    'apps/web/src/env.ts': 'export const ENV = "prod";\n',
    'apps/web/src/config/index.ts': 'import { ENV } from "#env";\nexport const CONFIG = { env: ENV };\n',
    'apps/web/src/lib/tokens.ts': 'import { nowMs } from "@shared/time";\nimport { CONFIG } from "@config";\nexport function sign() { return `${CONFIG.env}:${nowMs()}`; }\n',
    'apps/web/src/middleware/guard.ts': 'import { sign } from "@/lib/tokens";\nimport { nowMs } from "#lib/tokens";\nexport function guard() { return sign() || nowMs; }\n',
    'apps/web/src/routes/checkout.ts': 'import { guard } from "middleware/guard";\nexport function checkout() { return guard(); }\n',
    'apps/web/tests/tokens.test.ts': 'import { sign } from "@/lib/tokens";\nexport const ok = sign();\n',
  });

  const analysis = await analyzeRepo(dir);

  const envBlast = computeBlast(analysis, 'apps/web/src/env.ts');
  assert.deepEqual(envBlast.directImporters, [{ file: 'apps/web/src/config/index.ts', isTest: false }]);
  assert.deepEqual(envBlast.transitiveImporters.map(i => i.file), [
    'apps/web/src/lib/tokens.ts',
    'apps/web/src/middleware/guard.ts',
    'apps/web/tests/tokens.test.ts',
    'apps/web/src/routes/checkout.ts',
  ]);

  const timeBlast = computeBlast(analysis, 'packages/shared/src/time.ts');
  assert.deepEqual(timeBlast.directImporters, [{ file: 'apps/web/src/lib/tokens.ts', isTest: false }]);
  assert.ok(timeBlast.transitiveImporters.some(i => i.file === 'apps/web/src/routes/checkout.ts'));

  const tokensBlast = computeBlast(analysis, 'apps/web/src/lib/tokens.ts');
  assert.deepEqual(tokensBlast.directImporters, [
    { file: 'apps/web/src/middleware/guard.ts', isTest: false },
    { file: 'apps/web/tests/tokens.test.ts', isTest: true },
  ]);
  assert.deepEqual(tokensBlast.transitiveImporters, [
    { file: 'apps/web/src/routes/checkout.ts', via: 'apps/web/src/middleware/guard.ts', depth: 2, isTest: false },
  ]);
});

test('analyzeRepo supports Unity C#, Unreal C++, Godot GDScript, shaders, and engine cache ignores', async t => {
  const dir = await tempRepo(t, {
    // Unity C# + root cache dirs + .meta files
    'Library/ScriptAssemblies/Ignored.cs': 'public class IgnoredCache {}\n',
    'Intermediate/Build/Gen.cpp': 'void IgnoredGen() {}\n',
    '.godot/imported/foo.gd': 'func ignored(): pass\n',
    'Assets/Scripts/Combat/HealthData.cs': 'namespace Game.Combat {\n  public class HealthData : ScriptableObject { public int MaxHp; }\n}\n',
    'Assets/Scripts/Combat/HealthData.cs.meta': 'fileFormatVersion: 2\nguid: abcdef\n',
    'Assets/Scripts/Player/PlayerHealth.cs': 'using Game.Combat;\npublic class PlayerHealth : MonoBehaviour {\n  [SerializeField] private HealthData config;\n  public void Damage(int n) {}\n}\n',
    'Assets/Tests/EditMode/PlayerHealthTests.cs': 'using Game.Combat;\npublic class PlayerHealthTests {\n  public void Checks() { var t = typeof(PlayerHealth); }\n}\n',
    // Non-root library dir in JS must NOT be ignored
    'src/library/math.ts': 'export function clamp(x: number) { return x; }\n',
    // Unreal C++
    'Source/Arena/Public/Combat/Weapon.h': 'UCLASS()\nclass ARENA_API AWeapon : public AActor {\n};\n',
    'Source/Arena/Private/Combat/Weapon.cpp': '#include "Combat/Weapon.h"\nvoid AWeapon::Fire() {}\n',
    'Source/Arena/Private/Player/Hero.cpp': '#include "Combat/Weapon.h"\nvoid AHero::Attack() {}\n',
    // Godot GDScript
    'scripts/entities/actor.gd': 'class_name GameActor\nsignal died\nfunc take_damage(n): pass\n',
    'scripts/player/hero.gd': 'extends GameActor\nconst FX = preload("res://scripts/fx/hit.gd")\nfunc _ready(): pass\n',
    'scripts/fx/hit.gd': 'func play(): pass\n',
    // Shaders
    'shaders/common.glsl': 'vec3 toneMap(vec3 c) { return c; }\n',
    'shaders/post.frag': '#include "common.glsl"\nvoid main() {}\n',
  });

  const analysis = await analyzeRepo(dir);
  assert.ok(!analysis.fileSet.has('Library/ScriptAssemblies/Ignored.cs'));
  assert.ok(!analysis.fileSet.has('Intermediate/Build/Gen.cpp'));
  assert.ok(!analysis.fileSet.has('.godot/imported/foo.gd'));
  assert.ok(!analysis.fileSet.has('Assets/Scripts/Combat/HealthData.cs.meta'));
  assert.ok(analysis.fileSet.has('src/library/math.ts'), 'nested src/library/ stays indexed');

  const healthBlast = computeBlast(analysis, 'Assets/Scripts/Combat/HealthData.cs');
  assert.deepEqual(healthBlast.directImporters, [
    { file: 'Assets/Scripts/Player/PlayerHealth.cs', isTest: false },
    { file: 'Assets/Tests/EditMode/PlayerHealthTests.cs', isTest: true },
  ]);

  const weaponBlast = computeBlast(analysis, 'Source/Arena/Public/Combat/Weapon.h');
  assert.deepEqual(analysis.nodes.get('Source/Arena/Public/Combat/Weapon.h').symbols, ['AWeapon']);
  assert.deepEqual(weaponBlast.directImporters, [
    { file: 'Source/Arena/Private/Combat/Weapon.cpp', isTest: false },
    { file: 'Source/Arena/Private/Player/Hero.cpp', isTest: false },
  ]);

  const actorBlast = computeBlast(analysis, 'scripts/entities/actor.gd');
  assert.deepEqual(actorBlast.directImporters, [{ file: 'scripts/player/hero.gd', isTest: false }]);
  assert.deepEqual(analysis.nodes.get('scripts/fx/hit.gd').importedBy, ['scripts/player/hero.gd']);

  assert.deepEqual(analysis.nodes.get('shaders/common.glsl').importedBy, ['shaders/post.frag']);
});


