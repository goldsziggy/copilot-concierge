import { readdir, mkdir, readFile, writeFile, lstat, copyFile, realpath } from 'node:fs/promises';
import { constants } from 'node:fs';
import { deflateRawSync } from 'node:zlib';
import path from 'node:path';

// Files Copilot actually reads when loading a session-local plugin copy.
export const RUNTIME_FILES = [
  'plugin.json', 'com.github.copilot', 'skills',
];

// Distributable files included in Copilot release archives (no dev tests, CI or internal notes).
export const PACKAGE_FILES = [
  'plugin.json', 'package.json', '.github/plugin/marketplace.json',
  'README.md', 'LICENSE', 'NOTICE',
  'com.github.copilot', 'skills', 'assets', 'references', 'examples',
  'scripts/configure.mjs', 'scripts/launch.mjs', 'scripts/check-custom.mjs',
  'scripts/lib/config.mjs', 'scripts/lib/package.mjs',
];

export const ANTIGRAVITY_DIR = 'antigravity';
export const GROK_DIR = 'grok';
export const GROK_BOTS_DIR = 'grok-bots';
export const GAME_DIRECTOR_DIR = 'plugins/game-director';
export const GAME_DIRECTOR_PACKAGE_FILES = [
  'plugin.json', 'com.github.copilot', 'skills',
];

async function canonicalPath(file) {
  try { return await realpath(file); }
  catch (error) {
    if (error.code !== 'ENOENT') throw error;
    const parent = path.dirname(file);
    if (parent === file) throw error;
    return path.join(await canonicalPath(parent), path.basename(file));
  }
}

export async function copyEntry(source, destination) {
  const info = await lstat(source);
  if (info.isSymbolicLink()) throw new Error(`Package must not contain symbolic links: ${source}`);
  const origin = await realpath(source);
  const target = await canonicalPath(path.resolve(destination));
  if (target === origin || target.startsWith(origin + path.sep)) throw new Error('Package destination must not be inside source');
  if (info.isDirectory()) {
    await mkdir(destination, { recursive: true });
    for (const name of await readdir(source)) await copyEntry(path.join(source, name), path.join(destination, name));
  } else if (info.isFile()) {
    await mkdir(path.dirname(destination), { recursive: true });
    await copyFile(source, destination, constants.COPYFILE_EXCL);
  } else throw new Error(`Unsupported package entry: ${source}`);
}

export async function copyRuntime(source, destination) {
  for (const relative of RUNTIME_FILES) await copyEntry(path.join(source, relative), path.join(destination, relative));
}

export async function copyPackage(source, destination) {
  for (const relative of PACKAGE_FILES) await copyEntry(path.join(source, relative), path.join(destination, relative));
  // Standalone ziggy archives exclude plugins/, so keep their marketplace catalog self-contained.
  const catalogPath = path.join(destination, '.github/plugin/marketplace.json');
  const catalog = JSON.parse(await readFile(catalogPath, 'utf8'));
  if (Array.isArray(catalog.plugins) && catalog.plugins.some(entry => entry.source !== './')) {
    catalog.plugins = catalog.plugins.filter(entry => entry.source === './');
    await writeFile(catalogPath, `${JSON.stringify(catalog, null, 2)}\n`);
  }
}

export async function copyAntigravityPackage(source, destination) {
  await copyEntry(path.join(source, ANTIGRAVITY_DIR), destination);
}

export async function copyGameDirectorPackage(source, destination) {
  const pluginRoot = path.join(source, GAME_DIRECTOR_DIR);
  for (const relative of GAME_DIRECTOR_PACKAGE_FILES) {
    await copyEntry(path.join(pluginRoot, relative), path.join(destination, relative));
  }
  for (const legal of ['LICENSE', 'NOTICE']) {
    await copyEntry(path.join(source, legal), path.join(destination, legal));
  }
  const manifest = JSON.parse(await readFile(path.join(pluginRoot, 'plugin.json'), 'utf8'));
  const catalogPath = path.join(destination, '.github/plugin/marketplace.json');
  await mkdir(path.dirname(catalogPath), { recursive: true });
  await writeFile(catalogPath, `${JSON.stringify({
    name: manifest.name,
    owner: { name: 'goldsziggy' },
    metadata: { description: manifest.description },
    plugins: [{
      name: manifest.name,
      source: './',
      version: manifest.version,
      description: manifest.description,
      repository: manifest.repository,
      strict: true,
    }],
  }, null, 2)}\n`);
}

export async function copyGameDirectorAntigravityPackage(source, destination) {
  await copyEntry(path.join(source, GAME_DIRECTOR_DIR, ANTIGRAVITY_DIR), destination);
}

// Native GrokBuild plugin archive (grok/ + legal files, zero symlinks).
export async function copyGrokPluginPackage(source, destination) {
  await copyEntry(path.join(source, GROK_DIR), destination);
  for (const legal of ['LICENSE', 'NOTICE']) {
    await copyEntry(path.join(source, legal), path.join(destination, legal));
  }
}

// Fresh dedicated GrokBot roster pack: 6 self-contained bot folders (1 Entry Bot + 5 Task Bots),
// each with its own BOT.md charter, manifest.json, and scoped zstack skills under workflows/.
export async function copyGrokBotPackage(source, destination) {
  await copyEntry(path.join(source, GROK_BOTS_DIR), destination);
  for (const legal of ['LICENSE', 'NOTICE']) {
    await copyEntry(path.join(source, legal), path.join(destination, legal));
  }
}

// Unified Antigravity plugin bundling Ziggy + Game Director with deduplicated core skills
// so installing both does not shadow shared core skills.
export async function copyZstackAntigravityBundle(source, destination) {
  const ziggyRoot = path.join(source, ANTIGRAVITY_DIR);
  const gdRoot = path.join(source, GAME_DIRECTOR_DIR, ANTIGRAVITY_DIR);
  const ziggyManifest = JSON.parse(await readFile(path.join(ziggyRoot, 'plugin.json'), 'utf8'));

  await mkdir(destination, { recursive: true });
  await copyEntry(path.join(ziggyRoot, 'assets'), path.join(destination, 'assets'));
  await copyEntry(path.join(ziggyRoot, 'agents', 'ziggy.md'), path.join(destination, 'agents', 'ziggy.md'));
  await copyEntry(path.join(gdRoot, 'agents', 'game-director.md'), path.join(destination, 'agents', 'game-director.md'));

  // Copy core skills once (including ziggy entry point), then add unique game-director skills.
  await copyEntry(path.join(ziggyRoot, 'skills'), path.join(destination, 'skills'));
  const existingSkills = new Set(await readdir(path.join(destination, 'skills')));
  for (const skill of (await readdir(path.join(gdRoot, 'skills'))).sort()) {
    if (existingSkills.has(skill)) continue;
    await copyEntry(path.join(gdRoot, 'skills', skill), path.join(destination, 'skills', skill));
  }

  // Copy unified hooks once when present; fail loudly if hooks.json exists without hooks/.
  let hasHooksJson = false;
  try {
    await lstat(path.join(ziggyRoot, 'hooks.json'));
    hasHooksJson = true;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  if (hasHooksJson) {
    await copyEntry(path.join(ziggyRoot, 'hooks.json'), path.join(destination, 'hooks.json'));
    await copyEntry(path.join(ziggyRoot, 'hooks'), path.join(destination, 'hooks'));
  }

  const combinedManifest = {
    $schema: ziggyManifest.$schema,
    name: 'zstack',
    displayName: 'zstack (Ziggy + Game Director + Game Studio)',
    version: ziggyManifest.version,
    description: 'Unified zstack suite for Antigravity: Ziggy core engineering, Game Director single-agent game-dev, and /gamestudio swarm software factory with deduplicated Constitution, core skills, game SOPs, and compaction guardrails.',
    logo: ziggyManifest.logo,
    suggestedPrompts: [
      'Review my uncommitted changes for bugs and unnecessary complexity',
      'Design and build a greybox vertical slice for a new mechanic with visual proof',
      '/gamestudio Build and Helium-playtest a playable vertical slice with UX/VFX polish',
    ],
    author: ziggyManifest.author,
    homepage: ziggyManifest.homepage,
    repository: ziggyManifest.repository,
    license: ziggyManifest.license,
    keywords: ['zstack', 'ziggy', 'game-director', 'gamestudio', 'gamedev', 'planning', 'code-review'],
  };
  await writeFile(path.join(destination, 'plugin.json'), `${JSON.stringify(combinedManifest, null, 2)}\n`);
  await writeFile(path.join(destination, 'README.md'), [
    '# zstack (Unified Antigravity Bundle)',
    '',
    'Combines **Ziggy** (`/ziggy`), **Game Director** (`/game-director`), and **Game Studio** (`/gamestudio`) in one Antigravity plugin with deduplicated core skills (zero skill shadowing) and shared compaction/sub-agent guardrails.',
    '',
    '## Get started',
    '',
    '- Invoke `/ziggy` or select **ziggy** for general engineering, reviews, debugging, and QC sprints.',
    '- Invoke `/game-director` or select **game-director** for single-agent Three.js, Unity, Unreal, and Godot design, playtesting, and vertical slices.',
    '- Invoke `/gamestudio` to launch the private 9-seat Game Studio swarm software factory (with Gemini Helium playtesting, Full Staged Factory mode, and Iterative Playtest mode).',
    '',
    'Full documentation: [goldsziggy/zstack](https://github.com/goldsziggy/zstack).',
    '',
  ].join('\n'));
}

export function configureProfile(content, filename, config) {
  const begin = '<!-- zstack:effective-config:start -->';
  const end = '<!-- zstack:effective-config:end -->';
  if (content.includes(begin)) {
    const at = content.indexOf(begin);
    if (content.indexOf(begin, at + begin.length) !== -1 || content.slice(at + begin.length).trimEnd().endsWith(end) === false) {
      throw new Error(`${filename}: malformed generated configuration block`);
    }
    content = content.slice(0, at).trimEnd() + '\n';
  }
  const role = filename === 'game-director.agent.md' ? 'gameDirector' : 'ziggy';
  const header = content.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
  if (!header) throw new Error(`${filename}: missing profile frontmatter`);
  if ((header[1].match(/^model:.*$/gm) ?? []).length !== 1) throw new Error(`${filename}: expected one authored model`);
  const rewritten = header[0].replace(/^model:.*$/m, `model: ${JSON.stringify(config.value.models[role])}`) + content.slice(header[0].length);
  const policy = {
    planApproval: config.value.planApproval,
    planApprovalSource: config.source.planApproval,
    autonomy: config.value.autonomy,
    autonomySource: config.source.autonomy,
    roleModel: config.value.models[role],
    roleModelSource: config.source.models[role],
    subagentModels: config.value.models.copilot,
  };
  return `${rewritten.trimEnd()}\n\n${begin}\n## Effective session configuration\n\n${JSON.stringify(policy, null, 2)}\n\nThis launch resolved the plan-approval, autonomy, and model preferences from the user, project and session files and any task flag. The user's own words in this conversation still take precedence. Automatic plan approval never changes Copilot's tool permissions, and neither does full autonomy. The configured model is preferred. If unavailable, use a supported host fallback and report the actual model when known; never bypass host permissions.\n${end}\n`;
}

export async function configureProfiles(destination, config) {
  const agents = path.join(destination, 'com.github.copilot/agents');
  for (const filename of await readdir(agents)) {
    if (!filename.endsWith('.agent.md')) continue;
    const file = path.join(agents, filename);
    await writeFile(file, configureProfile(await readFile(file, 'utf8'), filename, config));
  }
  await writeFile(path.join(destination, 'effective-config.json'), JSON.stringify(config, null, 2) + '\n');
}

// IEEE 802.3 CRC-32 for portable pure-Node ZIP archives (works on Node 20+).
const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, index) => {
  let value = index;
  for (let bit = 0; bit < 8; bit++) value = (value & 1) ? (0xedb88320 ^ (value >>> 1)) : (value >>> 1);
  return value >>> 0;
});

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

async function collectFiles(root, current = root) {
  const entries = [];
  for (const name of (await readdir(current)).sort()) {
    const full = path.join(current, name);
    const info = await lstat(full);
    if (info.isSymbolicLink()) throw new Error(`Refusing symbolic link: ${full}`);
    if (info.isDirectory()) entries.push(...await collectFiles(root, full));
    else if (info.isFile()) entries.push(full);
  }
  return entries;
}

// Deterministic portable ZIP writer (no Python or external packages).
export async function createZip(sourceDir, targetZip, prefix = 'ziggy') {
  const source = await realpath(sourceDir);
  const target = await canonicalPath(path.resolve(targetZip));
  if (target === source || target.startsWith(source + path.sep)) throw new Error('Archive must not be inside staging tree');
  const files = await collectFiles(source);
  const parts = [];
  const central = [];
  let offset = 0;
  const dosTime = 0x0000;
  const dosDate = ((2026 - 1980) << 9) | (10 << 5) | 8; // 2026-10-08
  const unixFileAttrs = (0o100644 << 16) >>> 0;

  for (const file of files) {
    const rel = path.relative(source, file).split(path.sep).join('/');
    const name = Buffer.from(`${prefix}/${rel}`, 'utf8');
    const data = await readFile(file);
    const compressed = deflateRawSync(data);
    const checksum = crc32(data);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6); // UTF-8 filename
    local.writeUInt16LE(8, 8);      // DEFLATE
    local.writeUInt16LE(dosTime, 10);
    local.writeUInt16LE(dosDate, 12);
    local.writeUInt32LE(checksum, 14);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);
    parts.push(local, name, compressed);

    const dir = Buffer.alloc(46);
    dir.writeUInt32LE(0x02014b50, 0);
    dir.writeUInt16LE((3 << 8) | 20, 4); // UNIX + 2.0
    dir.writeUInt16LE(20, 6);
    dir.writeUInt16LE(0x0800, 8);
    dir.writeUInt16LE(8, 10);
    dir.writeUInt16LE(dosTime, 12);
    dir.writeUInt16LE(dosDate, 14);
    dir.writeUInt32LE(checksum, 16);
    dir.writeUInt32LE(compressed.length, 20);
    dir.writeUInt32LE(data.length, 24);
    dir.writeUInt16LE(name.length, 28);
    dir.writeUInt16LE(0, 30);
    dir.writeUInt16LE(0, 32);
    dir.writeUInt16LE(0, 34);
    dir.writeUInt16LE(0, 36);
    dir.writeUInt32LE(unixFileAttrs, 38);
    dir.writeUInt32LE(offset, 42);
    central.push(dir, name);

    offset += local.length + name.length + compressed.length;
  }

  const centralBuffer = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(0, 4);
  end.writeUInt16LE(0, 6);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(centralBuffer.length, 12);
  end.writeUInt32LE(offset, 16);
  end.writeUInt16LE(0, 20);

  // Refuse to overwrite an existing archive accidentally.
  await writeFile(target, Buffer.concat([...parts, centralBuffer, end]), { flag: 'wx' });
}
