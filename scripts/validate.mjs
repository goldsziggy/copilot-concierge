#!/usr/bin/env node
import { realpathSync } from 'node:fs';
import { access, mkdir, readFile, readdir, lstat, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import path from 'node:path';
import { ANTIGRAVITY_DIR, GAME_DIRECTOR_DIR, GROK_BOTS_DIR, GROK_DIR, PACKAGE_FILES } from './lib/package.mjs';
import { DEFAULTS } from './lib/config.mjs';
import { ARTICLE_COUNT, BUNDLED_SOPS, frontmatter, sopChainProblems, sopChainTargets, sopProblems, yamlList } from './check-custom.mjs';
import {
  compareSharedAntigravity,
  CORE_SKILLS,
  GAME_DIRECTOR_ENTRY_SKILLS,
  GAME_DIRECTOR_SKILLS,
  GAMESTUDIO_REFS,
  GAMESTUDIO_ROLES,
} from './sync-antigravity.mjs';
import { compareSharedGrok, GROK_BOTS, GROK_MARKETPLACE_FILE, GROK_WORKFLOWS } from './sync-grok.mjs';

export { yamlList };

// Verified built-in Antigravity agent tools accepted by `agy` executor resolution.
// Do NOT list MCP bridge pseudo-tools (`call_mcp_tool`, `list_resources`, `read_resource`)
// statically under `tools:`: `inheritMcp: true` injects them dynamically, whereas listing them
// statically crashes `agy --agent concierge` at executor construction (exit code 3).
export const ANTIGRAVITY_VERIFIED_TOOLS = Object.freeze([
  'read_file', 'edit_file', 'write_file', 'run_command', 'manage_task',
  'search_web', 'ask_question', 'invoke_subagent', 'define_subagent',
  'send_message', 'manage_subagents', 'update_focus', 'update_steps',
  'schedule', 'list_plugin_accounts',
]);

export const SKILL_MAX_BYTES = 8192;

const ANTIGRAVITY_MANIFEST_KEYS = [
  '$schema', 'name', 'displayName', 'description', 'version', 'disabled',
  'logo', 'suggestedPrompts', 'skills', 'author', 'homepage', 'repository',
  'license', 'keywords', 'extensions',
];

export function expectedCatalog(manifest, companions = []) {
  if (manifest.name !== 'ziggy') throw new Error('Expected plugin identity ziggy.');
  if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/.test(manifest.version ?? '')) {
    throw new Error('plugin.json must declare a semantic version.');
  }
  if (typeof manifest.description !== 'string' || !manifest.description.trim() || manifest.description.length > 1024) {
    throw new Error('plugin.json must declare a nonempty description of at most 1024 characters.');
  }
  const plugins = [{
    name: manifest.name,
    source: './',
    version: manifest.version,
    description: manifest.description,
    repository: manifest.repository,
    strict: true,
  }];
  for (const companion of companions) {
    plugins.push({
      name: companion.manifest.name,
      source: companion.source,
      version: companion.manifest.version,
      description: companion.manifest.description,
      repository: companion.manifest.repository,
      strict: true,
    });
  }
  return {
    name: 'zstack',
    owner: { name: 'goldsziggy' },
    metadata: { description: 'zstack: Ziggy and companion plugins for GitHub Copilot.' },
    plugins,
  };
}

export function validateCatalog(catalog, manifest, companions = []) {
  if (!isDeepStrictEqual(catalog, expectedCatalog(manifest, companions))) {
    throw new Error('.github/plugin/marketplace.json differs from plugin.json. Run node scripts/validate.mjs --write-catalog.');
  }
}

async function exists(file) { try { await access(file); return true; } catch { return false; } }

async function loadCompanionManifests(root) {
  const companions = [];
  const gdManifestPath = path.join(root, GAME_DIRECTOR_DIR, 'plugin.json');
  if (await exists(gdManifestPath)) {
    const manifest = JSON.parse(await readFile(gdManifestPath, 'utf8'));
    companions.push({ source: `./${GAME_DIRECTOR_DIR}`, manifest });
  }
  return companions;
}

async function filesUnder(file, fail) {
  const info = await lstat(file);
  if (info.isSymbolicLink()) { fail(`Symbolic link is not distributable: ${file}`); return []; }
  if (info.isDirectory()) return (await Promise.all((await readdir(file)).map(name => filesUnder(path.join(file, name), fail)))).flat();
  return [file];
}

const tableSkills = body => [...body.matchAll(/^\| [^|\n]+ \| ((?:`[a-z-]+`(?:, )?)+) \|$/gm)]
  .flatMap(row => [...row[1].matchAll(/`([a-z-]+)`/g)].map(match => match[1]));

function headingAnchors(markdown) {
  const counts = new Map();
  const slugs = new Set();
  for (const [, raw] of markdown.replace(/```[\s\S]*?```/g, '').matchAll(/^#{1,6}\s+(.+?)\s*$/gm)) {
    const base = raw.toLowerCase().replace(/[`*_~[\]()]/g, '').replace(/[^\p{L}\p{N}\s-]/gu, '').trim().replace(/\s+/g, '-');
    const seen = counts.get(base) ?? 0;
    counts.set(base, seen + 1);
    slugs.add(seen === 0 ? base : `${base}-${seen}`);
  }
  return slugs;
}

async function validateAntigravityHooks(agyRoot, label, fail) {
  const hooksFile = path.join(agyRoot, 'hooks.json');
  if (!await exists(hooksFile)) return;
  let parsed;
  try { parsed = JSON.parse(await readFile(hooksFile, 'utf8')); }
  catch (error) { fail(`${label}/hooks.json: invalid JSON (${error.message})`); return; }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    fail(`${label}/hooks.json: expected a JSON object`);
    return;
  }
  const validEvents = new Set(['SessionStart', 'PreToolUse', 'PostToolUse', 'PreInvocation', 'PostInvocation', 'Stop']);
  for (const [hookName, spec] of Object.entries(parsed)) {
    if (!spec || typeof spec !== 'object' || Array.isArray(spec)) {
      fail(`${label}/hooks.json: hook "${hookName}" must be an object`);
      continue;
    }
    for (const [key, handlers] of Object.entries(spec)) {
      if (key === 'enabled') continue;
      if (!validEvents.has(key) || !Array.isArray(handlers)) {
        fail(`${label}/hooks.json: hook "${hookName}" has invalid event "${key}"`);
      }
    }
  }
  const hookScript = path.join(agyRoot, 'hooks', 'zstack-hook.mjs');
  if (!await exists(hookScript)) fail(`${label}/hooks/zstack-hook.mjs: missing hook script`);
}

async function validateCopilotHooks(pluginRoot, label, fail) {
  const hooksFile = path.join(pluginRoot, 'com.github.copilot', 'hooks', 'hooks.json');
  if (!await exists(hooksFile)) return;
  let parsed;
  try { parsed = JSON.parse(await readFile(hooksFile, 'utf8')); }
  catch (error) { fail(`${label}/com.github.copilot/hooks/hooks.json: invalid JSON (${error.message})`); return; }
  if (parsed?.version !== 1 || !parsed.hooks || typeof parsed.hooks !== 'object' || Array.isArray(parsed.hooks)) {
    fail(`${label}/com.github.copilot/hooks/hooks.json: expected version 1 hooks object`);
    return;
  }
  for (const [event, handlers] of Object.entries(parsed.hooks)) {
    if (!Array.isArray(handlers) || handlers.length === 0) {
      fail(`${label}/com.github.copilot/hooks/hooks.json: event "${event}" must be a non-empty array`);
      continue;
    }
    for (const handler of handlers) {
      if (handler?.type !== 'command' || typeof handler.bash !== 'string' || typeof handler.powershell !== 'string') {
        fail(`${label}/com.github.copilot/hooks/hooks.json: event "${event}" command handlers must specify both "bash" and "powershell"`);
        continue;
      }
      if (/\$\{pluginDir\}/.test(handler.bash) || /\$\{pluginDir\}/.test(handler.powershell)) {
        fail(`${label}/com.github.copilot/hooks/hooks.json: event "${event}" uses unsupported \${pluginDir}; use COPILOT_HOOK_DIR or COPILOT_PLUGIN_ROOT`);
      }
      if (/\$\{(?:COPILOT_HOOK_DIR|COPILOT_PLUGIN_ROOT)\}/.test(handler.powershell)) {
        fail(`${label}/com.github.copilot/hooks/hooks.json: event "${event}" powershell command must use $env:COPILOT_HOOK_DIR or $env:COPILOT_PLUGIN_ROOT`);
      }
    }
  }
  const hookScript = path.join(pluginRoot, 'com.github.copilot', 'hooks', 'zstack-hook.mjs');
  if (!await exists(hookScript)) fail(`${label}/com.github.copilot/hooks/zstack-hook.mjs: missing hook script`);
}

async function validateMarkdownLinks(file, text, relative, fail) {
  const stripped = text.replace(/```[\s\S]*?```/g, '');
  for (const match of stripped.matchAll(/\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
    const rawLink = match[1].replace(/^<|>$/g, '');
    const [target, anchor] = rawLink.split('#');
    if (/^[a-z]+:|^\//i.test(rawLink)) continue;
    const resolved = target ? path.resolve(path.dirname(file), decodeURIComponent(target)) : file;
    try { await lstat(resolved); }
    catch { fail(`${relative}: missing local link ${target}`); continue; }
    if (anchor && resolved.endsWith('.md')) {
      const linkedText = (await readFile(resolved, 'utf8')).replace(/\r\n/g, '\n');
      if (!headingAnchors(linkedText).has(decodeURIComponent(anchor).toLowerCase())) {
        fail(`${relative}: missing Markdown anchor #${anchor} in ${target || path.basename(file)}`);
      }
    }
  }
  for (const match of stripped.matchAll(/<img\b[^>]*\bsrc\s*=\s*(?:"([^"]+)"|'([^']+)')/gi)) {
    const rawSrc = (match[1] ?? match[2] ?? '').trim();
    if (!rawSrc || /^[a-z][a-z0-9+.-]*:|^\//i.test(rawSrc)) continue;
    const [target] = rawSrc.split(/[?#]/);
    if (!target) continue;
    const resolved = path.resolve(path.dirname(file), decodeURIComponent(target));
    try { await lstat(resolved); }
    catch { fail(`${relative}: missing local image ${target}`); }
  }
}

export async function validateAntigravity(root, copilotManifest, copilotSkills) {
  const errors = [];
  const fail = message => errors.push(message);
  const agyRoot = path.join(root, ANTIGRAVITY_DIR);

  let manifest;
  try {
    manifest = JSON.parse(await readFile(path.join(agyRoot, 'plugin.json'), 'utf8'));
  } catch (error) {
    fail(`antigravity/plugin.json: ${error.message}`);
    return { errors, skills: 0, agents: 0, files: 0 };
  }

  if (manifest.$schema !== 'https://antigravity.google/schemas/v1/plugin.json') fail('antigravity/plugin.json: unexpected $schema');
  for (const key of Object.keys(manifest)) {
    if (!ANTIGRAVITY_MANIFEST_KEYS.includes(key)) fail(`antigravity/plugin.json: unsupported manifest key: ${key}`);
  }
  if (manifest.name !== 'ziggy' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(manifest.name)) {
    fail('antigravity/plugin.json: expected name "ziggy"');
  }
  if (/^(?:antigravity|gemini|claude|cursor)/i.test(manifest.name) || /^(?:antigravity|gemini|claude|cursor)/i.test(manifest.displayName ?? '')) {
    fail('antigravity/plugin.json: name/displayName must not lead with host brand names');
  }
  if (typeof manifest.displayName !== 'string' || !manifest.displayName.trim()) fail('antigravity/plugin.json: missing displayName');
  if (manifest.version !== copilotManifest.version) {
    fail(`antigravity/plugin.json: version ${manifest.version} differs from plugin.json ${copilotManifest.version}`);
  }
  if (typeof manifest.description !== 'string' || !manifest.description.trim() || manifest.description.length > 1024) {
    fail('antigravity/plugin.json: invalid description');
  }
  if (typeof manifest.logo !== 'string' || !/\.(?:png|svg|jpe?g|webp)$/i.test(manifest.logo) || /^(?:https?:|\/)/.test(manifest.logo) || manifest.logo.includes('..')) {
    fail('antigravity/plugin.json: logo must be a relative local image path');
  } else if (!await exists(path.join(agyRoot, manifest.logo))) {
    fail(`antigravity/plugin.json: missing logo file ${manifest.logo}`);
  }
  if (!Array.isArray(manifest.suggestedPrompts) || manifest.suggestedPrompts.length < 1 || manifest.suggestedPrompts.length > 3 || manifest.suggestedPrompts.some(p => typeof p !== 'string' || !p.trim())) {
    fail('antigravity/plugin.json: suggestedPrompts must contain 1 to 3 non-empty prompts');
  }

  const files = await filesUnder(agyRoot, fail);
  const shippedSkills = [];
  const skillBodies = {};
  const agentBodies = {};
  let agents = 0;

  for (const file of files) {
    if (!file.endsWith('.md')) continue;
    const text = (await readFile(file, 'utf8')).replace(/\r\n/g, '\n');
    const relative = path.relative(root, file);
    const agyRel = path.relative(agyRoot, file).split(path.sep).join('/');
    if (/\[TODO:|INSERT_(?:NAME|DESCRIPTION)|REPLACE_ME/.test(text)) fail(`${relative}: unfinished scaffold`);
    if (/\bEnable(?:Write|Subagent|MCP)Tools\b/.test(text)) {
      fail(`${relative}: use snake_case define_subagent parameters (enable_write_tools, enable_subagent_tools, enable_mcp_tools) instead of PascalCase`);
    }

    if (path.basename(file) === 'SKILL.md' && agyRel.startsWith('skills/')) {
      const parsed = frontmatter(text);
      if (!parsed) { fail(`${relative}: Missing frontmatter`); continue; }
      for (const problem of parsed.problems) fail(`${relative}: ${problem}`);
      const { name, description } = parsed.fields;
      if (!name || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name) || name.length > 64) fail(`${relative}: invalid skill name`);
      if (name !== path.basename(path.dirname(file))) fail(`${relative}: directory/name mismatch`);
      if (!description || description.length < 20 || description.length > 1024) fail(`${relative}: invalid description length`);
      if (/\]\((?:\.\.\/|\/)/.test(text)) fail(`${relative}: shipped skill must stay self-contained`);
      if (/\b(?:Windows|PowerShell|NTFS|Jira)\b/i.test(text)) fail(`${relative}: shipped skill must stay OS/vendor-neutral`);
      const skillBytes = Buffer.byteLength(text);
      if (skillBytes > SKILL_MAX_BYTES) fail(`${relative}: shipped skill exceeds ${SKILL_MAX_BYTES} bytes (${skillBytes} B); trim prose or move detail to references/`);
      shippedSkills.push(name);
      skillBodies[name] = text;
    }

    if (agyRel.startsWith('agents/') && agyRel.endsWith('.md')) {
      agents++;
      const parsed = frontmatter(text);
      if (!parsed) { fail(`${relative}: Missing frontmatter`); continue; }
      for (const problem of parsed.problems) fail(`${relative}: ${problem}`);
      const { name, description, mainAgent, subagent, model, inheritMcp } = parsed.fields;
      const tools = yamlList(parsed.raw, 'tools');
      const mountedSkills = yamlList(parsed.raw, 'skills') ?? [];
      if (!name) fail(`${relative}: Missing name`);
      if (!description) fail(`${relative}: Missing description`);
      if (!tools || !tools.length) fail(`${relative}: explicit verified tools list required for Antigravity agents`);
      else {
        for (const tool of tools) {
          if (!ANTIGRAVITY_VERIFIED_TOOLS.includes(tool)) fail(`${relative}: unverified Antigravity tool "${tool}"`);
        }
      }
      for (const skillRef of mountedSkills) {
        if (!await exists(path.join(agyRoot, skillRef, 'SKILL.md'))) {
          fail(`${relative}: mounted skill "${skillRef}" not found under antigravity/`);
        }
      }
      const mountedNames = [...new Set(mountedSkills.map(ref => ref.replace(/^skills\//, '')))].sort();
      const listedNames = [...new Set(tableSkills(text))].sort();
      if (mountedNames.join() !== listedNames.join()) {
        fail(`${relative}: mounted skills (${mountedNames.join(', ')}) differ from skill table (${listedNames.join(', ')})`);
      }
      agentBodies[name] = text;

      if (name === 'ziggy') {
        if (path.basename(file) !== 'ziggy.md') fail(`${relative}: Ziggy agent filename must be ziggy.md`);
        if (mainAgent !== 'true' || subagent !== 'false') fail(`${relative}: Ziggy agent must set mainAgent: true and subagent: false`);
        if (inheritMcp !== 'true') fail(`${relative}: Ziggy agent must set inheritMcp: true`);
        for (const required of ['read_file', 'edit_file', 'write_file', 'run_command', 'ask_question', 'invoke_subagent', 'send_message', 'update_steps']) {
          if (!tools?.includes(required)) fail(`${relative}: Ziggy agent needs ${required}`);
        }
        if (Buffer.byteLength(text) >= 16000) fail(`${relative}: Ziggy agent must stay under 16 KB`);
      } else {
        fail(`${relative}: Antigravity Ziggy ships one agent, ziggy`);
      }
    }

    await validateMarkdownLinks(file, text, relative, fail);
  }

  if (agents !== 1) fail(`antigravity: Expected 1 agent; found ${agents}`);
  const operationalSkills = shippedSkills.filter(name => name !== 'ziggy').sort();
  if (agentBodies.ziggy) {
    const listed = [...new Set(tableSkills(agentBodies.ziggy))].sort();
    if (listed.join() !== operationalSkills.join()) fail(`antigravity: Agent skill table (${listed.join(', ')}) differs from operational skills (${operationalSkills.join(', ')})`);
  }
  if (!skillBodies.ziggy) {
    fail('antigravity: Missing skill-based entry point antigravity/skills/ziggy/SKILL.md');
  } else {
    const entryListed = [...new Set(tableSkills(skillBodies.ziggy))].sort();
    if (entryListed.join() !== operationalSkills.join()) {
      fail(`antigravity/skills/ziggy/SKILL.md: skill table (${entryListed.join(', ')}) differs from operational skills (${operationalSkills.join(', ')})`);
    }
  }
  if (copilotSkills && [...shippedSkills].sort().join() !== [...copilotSkills].sort().join()) {
    fail(`antigravity: shipped skills (${[...shippedSkills].sort().join(', ')}) differ from Copilot skills (${[...copilotSkills].sort().join(', ')})`);
  }

  await validateAntigravityHooks(agyRoot, ANTIGRAVITY_DIR, fail);
  for (const problem of await compareSharedAntigravity(root)) fail(problem);
  return { errors, skills: shippedSkills.length, agents, files: files.length };
}

async function validateGameStudioSkill(skillDir, skillBody, label, fail, { requireSwarmAndHelium = true } = {}) {
  if (!skillBody) {
    fail(`${label}: Missing skill-based entry point ${label}/SKILL.md`);
    return;
  }
  if (requireSwarmAndHelium) {
    if (!/swarm\(action:\s*["']/.test(skillBody)) {
      fail(`${label}/SKILL.md: must explicitly instruct swarm tool usage`);
    }
    if (!/playtester/i.test(skillBody) || !/Gemini Helium/i.test(skillBody)) {
      fail(`${label}/SKILL.md: must pin playtester to Gemini Helium`);
    }
  } else if (!/playtester/i.test(skillBody)) {
    fail(`${label}/SKILL.md: must include playtester seat`);
  }

  for (const [subDirName, expectedNames] of [['roles', GAMESTUDIO_ROLES], ['references', GAMESTUDIO_REFS]]) {
    const subDir = path.join(skillDir, subDirName);
    let entries;
    try {
      entries = await filesUnder(subDir, fail);
    } catch (error) {
      fail(`${label}/${subDirName}: ${error.message}`);
      continue;
    }
    const relFiles = entries
      .map(file => path.relative(subDir, file).split(path.sep).join('/'))
      .sort();
    for (const rel of relFiles) {
      if (path.basename(rel) === 'SKILL.md') {
        fail(`${label}/${subDirName}/${rel}: private gamestudio files must never use SKILL.md (keeps roles private to /gamestudio)`);
      }
    }
    const expectedFiles = [...expectedNames].map(name => `${name}.md`).sort();
    if (relFiles.join() !== expectedFiles.join()) {
      fail(`${label}/${subDirName}: files (${relFiles.join(', ')}) differ from expected (${expectedFiles.join(', ')})`);
    }
    for (const name of expectedNames) {
      const linkTarget = `${subDirName}/${name}.md`;
      if (!skillBody.includes(`(${linkTarget})`)) {
        fail(`${label}/SKILL.md: missing relative link to ${linkTarget}`);
      }
      const full = path.join(subDir, `${name}.md`);
      if (await exists(full)) {
        const text = (await readFile(full, 'utf8')).replace(/\r\n/g, '\n');
        if (/\]\((?:\.\.\/|\/)/.test(text)) fail(`${label}/${linkTarget}: must stay self-contained`);
        if (/\b(?:Windows|PowerShell|NTFS|Jira)\b/i.test(text)) fail(`${label}/${linkTarget}: must stay OS/vendor-neutral`);
      }
    }
  }
}

export async function validateGameDirector(root, copilotManifest, copilotSkills) {
  const errors = [];
  const fail = message => errors.push(message);
  const gdRoot = path.join(root, GAME_DIRECTOR_DIR);
  const manifestFields = ['$schema', 'name', 'version', 'description', 'author', 'homepage', 'repository', 'license', 'keywords', 'extensions'];

  let manifest;
  try {
    manifest = JSON.parse(await readFile(path.join(gdRoot, 'plugin.json'), 'utf8'));
  } catch (error) {
    fail(`${GAME_DIRECTOR_DIR}/plugin.json: ${error.message}`);
    return { errors, skills: 0, agents: 0, antigravity: null };
  }

  if (manifest.$schema !== 'https://agent-plugins.org/schemas/1.0.0/plugin.schema.json') fail(`${GAME_DIRECTOR_DIR}/plugin.json: unexpected $schema`);
  if (manifest.name !== 'game-director') fail(`${GAME_DIRECTOR_DIR}/plugin.json: expected name "game-director"`);
  if (manifest.version !== copilotManifest.version) {
    fail(`${GAME_DIRECTOR_DIR}/plugin.json: version ${manifest.version} differs from plugin.json ${copilotManifest.version}`);
  }
  if (typeof manifest.description !== 'string' || !manifest.description.trim() || manifest.description.length > 1024) {
    fail(`${GAME_DIRECTOR_DIR}/plugin.json: invalid description`);
  }
  for (const key of Object.keys(manifest)) {
    if (!manifestFields.includes(key)) fail(`${GAME_DIRECTOR_DIR}/plugin.json: unsupported manifest key: ${key}`);
  }

  const entrySkillSet = new Set(GAME_DIRECTOR_ENTRY_SKILLS);
  const expectedSkills = [...new Set([...CORE_SKILLS, ...GAME_DIRECTOR_SKILLS])].sort();
  const operationalSkills = expectedSkills.filter(name => !entrySkillSet.has(name));
  const copilotFiles = [
    ...(await filesUnder(path.join(gdRoot, 'com.github.copilot'), fail).catch(err => { fail(`${GAME_DIRECTOR_DIR}/com.github.copilot: ${err.message}`); return []; })),
    ...(await filesUnder(path.join(gdRoot, 'skills'), fail).catch(err => { fail(`${GAME_DIRECTOR_DIR}/skills: ${err.message}`); return []; })),
  ];

  const shippedSkills = [];
  const copilotSkillBodies = {};
  let agentBody = null;
  let agents = 0;

  for (const file of copilotFiles) {
    if (!file.endsWith('.md')) continue;
    const text = (await readFile(file, 'utf8')).replace(/\r\n/g, '\n');
    const relative = path.relative(root, file);
    if (/\[TODO:|INSERT_(?:NAME|DESCRIPTION)|REPLACE_ME/.test(text)) fail(`${relative}: unfinished scaffold`);

    if (path.basename(file) === 'SKILL.md') {
      const parsed = frontmatter(text);
      if (!parsed) { fail(`${relative}: Missing frontmatter`); continue; }
      for (const problem of parsed.problems) fail(`${relative}: ${problem}`);
      const { name, description } = parsed.fields;
      if (!name || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name) || name.length > 64) fail(`${relative}: invalid skill name`);
      if (name !== path.basename(path.dirname(file))) fail(`${relative}: directory/name mismatch`);
      if (!description || description.length < 20 || description.length > 1024) fail(`${relative}: invalid description length`);
      if (/\]\((?:\.\.\/|\/)/.test(text)) fail(`${relative}: shipped skill must stay self-contained`);
      if (/\b(?:Windows|PowerShell|NTFS|Jira)\b/i.test(text)) fail(`${relative}: shipped skill must stay OS/vendor-neutral`);
      const skillBytes = Buffer.byteLength(text);
      if (skillBytes > SKILL_MAX_BYTES) fail(`${relative}: shipped skill exceeds ${SKILL_MAX_BYTES} bytes (${skillBytes} B); trim prose or move detail to references/`);
      if (name.startsWith('sop-')) {
        if (!/^SOP:\s*\S/.test(description ?? '')) fail(`${relative}: SOP skill description must start with "SOP:"`);
        for (const problem of sopProblems(text)) fail(`${relative}: ${problem}`);
      }
      shippedSkills.push(name);
      copilotSkillBodies[name] = text;
    }

    if (file.endsWith('.agent.md')) {
      agents++;
      const parsed = frontmatter(text);
      if (!parsed) { fail(`${relative}: Missing frontmatter`); continue; }
      for (const problem of parsed.problems) fail(`${relative}: ${problem}`);
      const { name, description, model, tools } = parsed.fields;
      const userInvocable = parsed.fields['user-invocable'];
      if (!name || !description || !model) fail(`${relative}: Missing required frontmatter fields`);
      if (model !== 'auto') fail(`${relative}: shipped agents prefer Copilot Fusion (model: auto)`);
      if (name === 'game-director') {
        agentBody = text;
        if (path.basename(file) !== 'game-director.agent.md') fail(`${relative}: agent filename must be game-director.agent.md`);
        if (userInvocable !== 'true') fail(`${relative}: game-director must be user-invocable`);
        if (Object.hasOwn(parsed.fields, 'tools')) fail(`${relative}: game-director must not restrict tools; connected MCP servers and sub-agents inherit through it`);
        if (Buffer.byteLength(text) >= 16000) fail(`${relative}: game-director agent must stay under 16 KB`);
      } else {
        fail(`${relative}: game-director plugin ships one agent, game-director`);
      }
      if (tools?.includes('*')) fail(`${relative}: tool wildcard not allowed; omit tools instead`);
    }

    await validateMarkdownLinks(file, text, relative, fail);
  }

  if (agents !== 1) fail(`${GAME_DIRECTOR_DIR}: Expected 1 agent; found ${agents}`);
  if ([...shippedSkills].sort().join() !== expectedSkills.join()) {
    fail(`${GAME_DIRECTOR_DIR}: shipped skills (${[...shippedSkills].sort().join(', ')}) differ from expected (${expectedSkills.join(', ')})`);
  }
  if (agentBody) {
    const listed = [...new Set(tableSkills(agentBody))].sort();
    if (listed.join() !== operationalSkills.join()) {
      fail(`${GAME_DIRECTOR_DIR}: Agent skill table (${listed.join(', ')}) differs from operational skills (${operationalSkills.join(', ')})`);
    }
  }
  if (!copilotSkillBodies['game-director']) {
    fail(`${GAME_DIRECTOR_DIR}: Missing skill-based entry point ${GAME_DIRECTOR_DIR}/skills/game-director/SKILL.md`);
  } else {
    const entryListed = [...new Set(tableSkills(copilotSkillBodies['game-director']))].sort();
    if (entryListed.join() !== operationalSkills.join()) {
      fail(`${GAME_DIRECTOR_DIR}/skills/game-director/SKILL.md: skill table (${entryListed.join(', ')}) differs from operational skills (${operationalSkills.join(', ')})`);
    }
  }
  await validateGameStudioSkill(
    path.join(gdRoot, 'skills', 'gamestudio'),
    copilotSkillBodies.gamestudio,
    `${GAME_DIRECTOR_DIR}/skills/gamestudio`,
    fail,
  );

  // Validate Antigravity companion under plugins/game-director/antigravity/
  const agyRoot = path.join(gdRoot, ANTIGRAVITY_DIR);
  let agyManifest;
  try {
    agyManifest = JSON.parse(await readFile(path.join(agyRoot, 'plugin.json'), 'utf8'));
  } catch (error) {
    fail(`${GAME_DIRECTOR_DIR}/antigravity/plugin.json: ${error.message}`);
    return { errors, skills: shippedSkills.length, agents, antigravity: null };
  }
  if (agyManifest.$schema !== 'https://antigravity.google/schemas/v1/plugin.json') fail(`${GAME_DIRECTOR_DIR}/antigravity/plugin.json: unexpected $schema`);
  for (const key of Object.keys(agyManifest)) {
    if (!ANTIGRAVITY_MANIFEST_KEYS.includes(key)) fail(`${GAME_DIRECTOR_DIR}/antigravity/plugin.json: unsupported manifest key: ${key}`);
  }
  if (agyManifest.name !== 'game-director') fail(`${GAME_DIRECTOR_DIR}/antigravity/plugin.json: expected name "game-director"`);
  if (agyManifest.version !== copilotManifest.version) {
    fail(`${GAME_DIRECTOR_DIR}/antigravity/plugin.json: version ${agyManifest.version} differs from plugin.json ${copilotManifest.version}`);
  }
  if (!agyManifest.logo || !await exists(path.join(agyRoot, agyManifest.logo))) {
    fail(`${GAME_DIRECTOR_DIR}/antigravity/plugin.json: missing logo file ${agyManifest.logo}`);
  }
  if (!Array.isArray(agyManifest.suggestedPrompts) || agyManifest.suggestedPrompts.length < 1 || agyManifest.suggestedPrompts.length > 3) {
    fail(`${GAME_DIRECTOR_DIR}/antigravity/plugin.json: suggestedPrompts must contain 1 to 3 non-empty prompts`);
  }

  const agyFiles = await filesUnder(agyRoot, fail);
  const agySkills = [];
  const agySkillBodies = {};
  let agyAgents = 0;
  let agyAgentBody = null;

  for (const file of agyFiles) {
    if (!file.endsWith('.md')) continue;
    const text = (await readFile(file, 'utf8')).replace(/\r\n/g, '\n');
    const relative = path.relative(root, file);
    const agyRel = path.relative(agyRoot, file).split(path.sep).join('/');
    if (/\[TODO:|INSERT_(?:NAME|DESCRIPTION)|REPLACE_ME/.test(text)) fail(`${relative}: unfinished scaffold`);
    if (/\bEnable(?:Write|Subagent|MCP)Tools\b/.test(text)) {
      fail(`${relative}: use snake_case define_subagent parameters (enable_write_tools, enable_subagent_tools, enable_mcp_tools) instead of PascalCase`);
    }

    if (path.basename(file) === 'SKILL.md' && agyRel.startsWith('skills/')) {
      const parsed = frontmatter(text);
      if (!parsed) { fail(`${relative}: Missing frontmatter`); continue; }
      for (const problem of parsed.problems) fail(`${relative}: ${problem}`);
      const { name, description } = parsed.fields;
      if (!name || name !== path.basename(path.dirname(file))) fail(`${relative}: directory/name mismatch`);
      if (!description || description.length < 20 || description.length > 1024) fail(`${relative}: invalid description length`);
      if (/\]\((?:\.\.\/|\/)/.test(text)) fail(`${relative}: shipped skill must stay self-contained`);
      if (/\b(?:Windows|PowerShell|NTFS|Jira)\b/i.test(text)) fail(`${relative}: shipped skill must stay OS/vendor-neutral`);
      const skillBytes = Buffer.byteLength(text);
      if (skillBytes > SKILL_MAX_BYTES) fail(`${relative}: shipped skill exceeds ${SKILL_MAX_BYTES} bytes (${skillBytes} B)`);
      agySkills.push(name);
      agySkillBodies[name] = text;
    }

    if (agyRel.startsWith('agents/') && agyRel.endsWith('.md')) {
      agyAgents++;
      const parsed = frontmatter(text);
      if (!parsed) { fail(`${relative}: Missing frontmatter`); continue; }
      for (const problem of parsed.problems) fail(`${relative}: ${problem}`);
      const { name, description, mainAgent, subagent, inheritMcp } = parsed.fields;
      const tools = yamlList(parsed.raw, 'tools');
      const mountedSkills = yamlList(parsed.raw, 'skills') ?? [];
      if (!name || !description) fail(`${relative}: Missing required frontmatter fields`);
      if (!tools?.length) fail(`${relative}: explicit verified tools list required`);
      else {
        for (const tool of tools) {
          if (!ANTIGRAVITY_VERIFIED_TOOLS.includes(tool)) fail(`${relative}: unverified Antigravity tool "${tool}"`);
        }
      }
      for (const skillRef of mountedSkills) {
        if (!await exists(path.join(agyRoot, skillRef, 'SKILL.md'))) {
          fail(`${relative}: mounted skill "${skillRef}" not found under ${GAME_DIRECTOR_DIR}/antigravity/`);
        }
      }
      const mountedNames = [...new Set(mountedSkills.map(ref => ref.replace(/^skills\//, '')))].sort();
      const listedNames = [...new Set(tableSkills(text))].sort();
      if (mountedNames.join() !== listedNames.join()) {
        fail(`${relative}: mounted skills (${mountedNames.join(', ')}) differ from skill table (${listedNames.join(', ')})`);
      }
      if (name === 'game-director') {
        agyAgentBody = text;
        if (path.basename(file) !== 'game-director.md') fail(`${relative}: agent filename must be game-director.md`);
        if (mainAgent !== 'true' || subagent !== 'false') fail(`${relative}: game-director must set mainAgent: true and subagent: false`);
        if (inheritMcp !== 'true') fail(`${relative}: game-director must set inheritMcp: true`);
        if (Buffer.byteLength(text) >= 16000) fail(`${relative}: game-director agent must stay under 16 KB`);
      } else {
        fail(`${relative}: Antigravity game-director ships one agent, game-director`);
      }
    }

    await validateMarkdownLinks(file, text, relative, fail);
  }

  if (agyAgents !== 1) fail(`${GAME_DIRECTOR_DIR}/antigravity: Expected 1 agent; found ${agyAgents}`);
  if ([...agySkills].sort().join() !== expectedSkills.join()) {
    fail(`${GAME_DIRECTOR_DIR}/antigravity: shipped skills (${[...agySkills].sort().join(', ')}) differ from expected (${expectedSkills.join(', ')})`);
  }
  if (agyAgentBody) {
    const listed = [...new Set(tableSkills(agyAgentBody))].sort();
    if (listed.join() !== operationalSkills.join()) {
      fail(`${GAME_DIRECTOR_DIR}/antigravity: Agent skill table (${listed.join(', ')}) differs from operational skills (${operationalSkills.join(', ')})`);
    }
  }
  if (!agySkillBodies['game-director']) {
    fail(`${GAME_DIRECTOR_DIR}/antigravity: Missing skill-based entry point ${GAME_DIRECTOR_DIR}/antigravity/skills/game-director/SKILL.md`);
  } else {
    const entryListed = [...new Set(tableSkills(agySkillBodies['game-director']))].sort();
    if (entryListed.join() !== operationalSkills.join()) {
      fail(`${GAME_DIRECTOR_DIR}/antigravity/skills/game-director/SKILL.md: skill table (${entryListed.join(', ')}) differs from operational skills (${operationalSkills.join(', ')})`);
    }
  }
  await validateGameStudioSkill(
    path.join(agyRoot, 'skills', 'gamestudio'),
    agySkillBodies.gamestudio,
    `${GAME_DIRECTOR_DIR}/antigravity/skills/gamestudio`,
    fail,
  );

  await validateCopilotHooks(gdRoot, GAME_DIRECTOR_DIR, fail);
  await validateAntigravityHooks(agyRoot, `${GAME_DIRECTOR_DIR}/${ANTIGRAVITY_DIR}`, fail);
  return {
    errors,
    skills: shippedSkills.length,
    agents,
    antigravity: { skills: agySkills.length, agents: agyAgents, files: agyFiles.length },
  };
}

const GROK_FORBIDDEN_RE = /\b(?:Gemini\s+(?:Carbon|Neon|Helium)|Carbon\s*->\s*Neon|Helium-QA|Helium\s+(?:QA|Playtest|frames)|harbinger-dev|DevControl|Harbinger\s+Ops)\b/i;

function validateGrokWorkflowSource(text, expectedName, relative, fail) {
  const normalized = text.replace(/\r\n/g, '\n');
  if (!normalized.startsWith('/**\n')) {
    fail(`${relative}: daemon workflow must start on line 1 with /**`);
    return;
  }
  const end = normalized.indexOf('\n */\n');
  if (end < 0) {
    fail(`${relative}: daemon workflow missing closing */ frontmatter comment`);
    return;
  }
  const commentLines = normalized.slice(4, end).split('\n').map(line => {
    if (!line.startsWith(' *')) fail(`${relative}: frontmatter line must start with " *"`);
    return line.replace(/^ \*\s?/, '');
  });
  const delimIdx = commentLines.reduce((acc, line, i) => (line.trim() === '---' ? [...acc, i] : acc), []);
  if (delimIdx.length < 2) {
    fail(`${relative}: daemon workflow frontmatter must wrap keys between --- lines`);
    return;
  }
  const kvLines = commentLines.slice(delimIdx[0] + 1, delimIdx[1]);
  let wfName = null;
  let hasDesc = false;
  const phases = new Set();
  for (const line of kvLines) {
    if (!line.trim()) continue;
    const match = line.match(/^([a-z_]+):\s*(.+)$/);
    if (!match) { fail(`${relative}: invalid frontmatter line "${line}"`); continue; }
    const [, key, value] = match;
    if (!['name', 'description', 'when_to_use', 'phase'].includes(key)) {
      fail(`${relative}: unsupported workflow frontmatter key "${key}"`);
    }
    if (value.includes('*/')) fail(`${relative}: frontmatter value must not contain */`);
    if (key === 'name') wfName = value.trim();
    if (key === 'description') hasDesc = value.trim().length > 0 && Buffer.byteLength(value.trim()) <= 1024;
    if (key === 'phase') {
      const title = value.split('--')[0].trim();
      if (phases.has(title)) fail(`${relative}: duplicate phase title "${title}"`);
      phases.add(title);
    }
  }
  if (wfName !== expectedName) fail(`${relative}: frontmatter name "${wfName}" must match filename "${expectedName}"`);
  if (!hasDesc) fail(`${relative}: valid description required (<= 1024 bytes)`);
  if (!/export\s+default\s+async\s+function\b/.test(normalized)) {
    fail(`${relative}: daemon workflow must export a default async function`);
  }
}

export async function validateGrok(root, copilotManifest) {
  const errors = [];
  const fail = message => errors.push(message);
  const grokRoot = path.join(root, GROK_DIR);

  let manifest;
  try {
    manifest = JSON.parse(await readFile(path.join(grokRoot, 'plugin.json'), 'utf8'));
  } catch (error) {
    fail(`${GROK_DIR}/plugin.json: ${error.message}`);
    return { errors, skills: 0, agents: 0, workflows: 0 };
  }
  if (manifest.name !== 'zstack-gamestudio') fail(`${GROK_DIR}/plugin.json: expected name "zstack-gamestudio"`);
  if (manifest.version !== copilotManifest.version) {
    fail(`${GROK_DIR}/plugin.json: version ${manifest.version} differs from plugin.json ${copilotManifest.version}`);
  }

  try {
    const market = JSON.parse(await readFile(path.join(root, GROK_MARKETPLACE_FILE), 'utf8'));
    const entry = Array.isArray(market.plugins) ? market.plugins.find(p => p.name === 'zstack-gamestudio') : null;
    if (!entry) fail(`${GROK_MARKETPLACE_FILE}: missing zstack-gamestudio plugin entry`);
    else {
      if (entry.version !== copilotManifest.version) fail(`${GROK_MARKETPLACE_FILE}: version ${entry.version} differs from ${copilotManifest.version}`);
      if (entry.source?.path !== './grok') fail(`${GROK_MARKETPLACE_FILE}: source.path must be "./grok"`);
    }
  } catch (error) {
    fail(`${GROK_MARKETPLACE_FILE}: ${error.message}`);
  }

  for (const problem of await compareSharedGrok(root)) fail(problem);

  let allFiles = [];
  try { allFiles = await filesUnder(grokRoot, fail); }
  catch (error) { fail(`${GROK_DIR}: ${error.message}`); return { errors, skills: 0, agents: 0, workflows: 0 }; }

  const entrySkillSet = new Set(GAME_DIRECTOR_ENTRY_SKILLS);
  const expectedSkills = [...new Set([...CORE_SKILLS, ...GAME_DIRECTOR_SKILLS])].sort();
  const operationalSkills = expectedSkills.filter(name => !entrySkillSet.has(name));

  const shippedSkills = [];
  const skillBodies = {};
  let agents = 0;
  let agentBody = null;
  let workflows = 0;

  for (const file of allFiles) {
    const relative = path.relative(root, file).split(path.sep).join('/');
    const grokRel = path.relative(grokRoot, file).split(path.sep).join('/');

    if (file.endsWith('.md')) {
      const text = (await readFile(file, 'utf8')).replace(/\r\n/g, '\n');
      if (/\[TODO:|INSERT_(?:NAME|DESCRIPTION)|REPLACE_ME/.test(text)) fail(`${relative}: unfinished scaffold`);
      if (GROK_FORBIDDEN_RE.test(text)) fail(`${relative}: must remain pin-free and free of deprecated external gateways`);

      if (path.basename(file) === 'SKILL.md' && grokRel.startsWith('skills/')) {
        const parsed = frontmatter(text);
        if (!parsed) { fail(`${relative}: Missing frontmatter`); continue; }
        for (const problem of parsed.problems) fail(`${relative}: ${problem}`);
        const { name, description } = parsed.fields;
        if (!name || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name) || name.length > 64) fail(`${relative}: invalid skill name`);
        if (name !== path.basename(path.dirname(file))) fail(`${relative}: directory/name mismatch`);
        if (!description || description.length < 20 || description.length > 1024) fail(`${relative}: invalid description length`);
        if (/\]\((?:\.\.\/|\/)/.test(text)) fail(`${relative}: shipped skill must stay self-contained`);
        if (/\b(?:Windows|PowerShell|NTFS|Jira)\b/i.test(text)) fail(`${relative}: shipped skill must stay OS/vendor-neutral`);
        const skillBytes = Buffer.byteLength(text);
        if (skillBytes > SKILL_MAX_BYTES) fail(`${relative}: shipped skill exceeds ${SKILL_MAX_BYTES} bytes (${skillBytes} B)`);
        if (name.startsWith('sop-')) {
          for (const problem of sopProblems(text)) fail(`${relative}: ${problem}`);
        }
        shippedSkills.push(name);
        skillBodies[name] = text;
      }

      if (grokRel.startsWith('agents/') && grokRel.endsWith('.md')) {
        agents++;
        const parsed = frontmatter(text);
        if (!parsed) { fail(`${relative}: Missing frontmatter`); continue; }
        for (const problem of parsed.problems) fail(`${relative}: ${problem}`);
        const { name, description } = parsed.fields;
        if (!name || !description) fail(`${relative}: Missing required frontmatter fields`);
        if (Object.hasOwn(parsed.fields, 'model')) fail(`${relative}: Grok agent must not pin a model`);
        if (name === 'game-director') {
          agentBody = text;
          if (path.basename(file) !== 'game-director.md') fail(`${relative}: agent filename must be game-director.md`);
          if (Buffer.byteLength(text) >= 16000) fail(`${relative}: agent must stay under 16 KB`);
        } else {
          fail(`${relative}: Grok plugin ships one agent, game-director`);
        }
      }

      await validateMarkdownLinks(file, text, relative, fail);
    }

    if (grokRel.startsWith('workflows/') && grokRel.endsWith('.js')) {
      workflows++;
      const text = (await readFile(file, 'utf8')).replace(/\r\n/g, '\n');
      if (GROK_FORBIDDEN_RE.test(text)) fail(`${relative}: workflow must remain pin-free and free of deprecated external gateways`);
      validateGrokWorkflowSource(text, path.basename(file, '.js'), relative, fail);
    }
  }

  if (agents !== 1) fail(`${GROK_DIR}: Expected 1 agent; found ${agents}`);
  if ([...shippedSkills].sort().join() !== expectedSkills.join()) {
    fail(`${GROK_DIR}: shipped skills (${[...shippedSkills].sort().join(', ')}) differ from expected (${expectedSkills.join(', ')})`);
  }
  if (agentBody) {
    const listed = [...new Set(tableSkills(agentBody))].sort();
    if (listed.join() !== operationalSkills.join()) {
      fail(`${GROK_DIR}/agents/game-director.md: skill table (${listed.join(', ')}) differs from operational skills (${operationalSkills.join(', ')})`);
    }
  }
  await validateGameStudioSkill(
    path.join(grokRoot, 'skills', 'gamestudio'),
    skillBodies.gamestudio,
    `${GROK_DIR}/skills/gamestudio`,
    fail,
    { requireSwarmAndHelium: false },
  );

  // Verify expected daemon workflows exist.
  for (const wf of GROK_WORKFLOWS) {
    if (!await exists(path.join(grokRoot, 'workflows', `${wf}.js`))) {
      fail(`${GROK_DIR}/workflows/${wf}.js: missing expected GrokBuild workflow`);
    }
  }

  // Validate GrokBuild hooks.json & pure-Node hook script.
  const hooksJsonPath = path.join(grokRoot, 'hooks', 'hooks.json');
  try {
    const parsedHooks = JSON.parse(await readFile(hooksJsonPath, 'utf8'));
    if (!parsedHooks?.hooks || typeof parsedHooks.hooks !== 'object') {
      fail(`${GROK_DIR}/hooks/hooks.json: missing top-level "hooks" object`);
    } else {
      for (const ev of ['PreToolUse', 'PostToolUse', 'Stop']) {
        if (!Array.isArray(parsedHooks.hooks[ev]) || !parsedHooks.hooks[ev].length) {
          fail(`${GROK_DIR}/hooks/hooks.json: missing "${ev}" hook array`);
        }
      }
    }
  } catch (error) {
    fail(`${GROK_DIR}/hooks/hooks.json: ${error.message}`);
  }
  const hookScriptPath = path.join(grokRoot, 'hooks', 'zstack-grok-hook.mjs');
  if (!await exists(hookScriptPath)) {
    fail(`${GROK_DIR}/hooks/zstack-grok-hook.mjs: missing hook script`);
  }

  let bots = 0;
  const botsRoot = path.join(root, GROK_BOTS_DIR);
  if (await exists(botsRoot)) {
    let entryCount = 0;
    const coveredRoles = new Set();
    const botFiles = await filesUnder(botsRoot, fail);
    for (const file of botFiles) {
      if (!file.endsWith('.md')) continue;
      const rel = path.relative(root, file).split(path.sep).join('/');
      const text = (await readFile(file, 'utf8')).replace(/\r\n/g, '\n');
      if (GROK_FORBIDDEN_RE.test(text)) fail(`${rel}: must remain pin-free and free of deprecated external gateways`);
    }
    for (const botId of GROK_BOTS) {
      const botDir = path.join(botsRoot, botId);
      const botDoc = path.join(botDir, 'BOT.md');
      const botManifestPath = path.join(botDir, 'manifest.json');
      if (!await exists(botDoc)) { fail(`${GROK_BOTS_DIR}/${botId}/BOT.md: missing`); continue; }
      let bm;
      try { bm = JSON.parse(await readFile(botManifestPath, 'utf8')); }
      catch (error) { fail(`${GROK_BOTS_DIR}/${botId}/manifest.json: ${error.message}`); continue; }
      bots++;
      if (bm.id !== botId) fail(`${GROK_BOTS_DIR}/${botId}/manifest.json: id "${bm.id}" must match directory "${botId}"`);
      if (bm.entry === true) {
        entryCount++;
        if (botId !== '00-studio-director') fail(`${GROK_BOTS_DIR}/${botId}: only 00-studio-director may be entry: true`);
      } else if (bm.reportsTo !== '00-studio-director') {
        fail(`${GROK_BOTS_DIR}/${botId}/manifest.json: task bots must set reportsTo: "00-studio-director"`);
      }
      if (botId === '05-playtester-qa' && bm.readOnlySource !== true) {
        fail(`${GROK_BOTS_DIR}/${botId}/manifest.json: playtester bot must set readOnlySource: true`);
      }
      for (const role of bm.zstackRoles || []) {
        if (role !== 'coordinator') coveredRoles.add(role);
      }
      if (!Array.isArray(bm.skills) || !bm.skills.length) {
        fail(`${GROK_BOTS_DIR}/${botId}/manifest.json: must list scoped zstack skills`);
      }
    }
    if (entryCount !== 1) fail(`${GROK_BOTS_DIR}: expected exactly 1 entry bot; found ${entryCount}`);
    const missingRoles = GAMESTUDIO_ROLES.filter(r => !coveredRoles.has(r));
    if (missingRoles.length) {
      fail(`${GROK_BOTS_DIR}: task bot roster missing zstack role(s): ${missingRoles.join(', ')}`);
    }
  }

  return { errors, skills: shippedSkills.length, agents, workflows, bots };
}

export async function validateRoot(root) {
  const errors = [];
  const fail = message => errors.push(message);

  const manifest = JSON.parse(await readFile(path.join(root, 'plugin.json'), 'utf8'));
  const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
  if (manifest.$schema !== 'https://agent-plugins.org/schemas/1.0.0/plugin.schema.json') fail('Unexpected plugin schema');
  if (manifest.name !== 'ziggy' || pkg.name !== 'zstack' || pkg.version !== manifest.version) fail('Package identity/version mismatch');
  const manifestFields = ['$schema', 'name', 'version', 'description', 'author', 'homepage', 'repository', 'license', 'keywords', 'extensions'];
  for (const key of Object.keys(manifest)) if (!manifestFields.includes(key)) fail(`Unsupported manifest key: ${key}`);

  const companions = await loadCompanionManifests(root);
  try {
    const catalog = JSON.parse(await readFile(path.join(root, '.github/plugin/marketplace.json'), 'utf8'));
    validateCatalog(catalog, manifest, companions);
  } catch (error) { fail(error.message); }

  const files = [];
  for (const relative of PACKAGE_FILES) {
    try { files.push(...await filesUnder(path.join(root, relative), fail)); }
    catch (error) { fail(`${relative}: ${error.message}`); }
  }

  const shippedSkills = [];
  const skillBodies = {};
  const agentBodies = {};
  let agents = 0;
  let entryAgents = 0;

  for (const file of files) {
    if (!file.endsWith('.md')) continue;
    const text = (await readFile(file, 'utf8')).replace(/\r\n/g, '\n');
    const relative = path.relative(root, file);
    if (/\[TODO:|INSERT_(?:NAME|DESCRIPTION)|REPLACE_ME/.test(text)) fail(`${relative}: unfinished scaffold`);
    const shipped = !relative.startsWith('examples' + path.sep);

    if (path.basename(file) === 'SKILL.md') {
      const parsed = frontmatter(text);
      if (!parsed) { fail(`${relative}: Missing frontmatter`); continue; }
      for (const problem of parsed.problems) fail(`${relative}: ${problem}`);
      const { name, description } = parsed.fields;
      if (!name || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name) || name.length > 64) fail(`${relative}: invalid skill name`);
      if (name !== path.basename(path.dirname(file))) fail(`${relative}: directory/name mismatch`);
      if (!description || description.length < 20 || description.length > 1024) fail(`${relative}: invalid description length`);
      if (shipped) {
        shippedSkills.push(name);
        skillBodies[name] = text;
        if (/\]\((?:\.\.\/|\/)/.test(text)) fail(`${relative}: shipped skill must stay self-contained`);
        if (/\b(?:Windows|PowerShell|NTFS|Jira)\b/i.test(text)) fail(`${relative}: shipped skill must stay OS/vendor-neutral`);
        const skillBytes = Buffer.byteLength(text);
        if (skillBytes > SKILL_MAX_BYTES) fail(`${relative}: shipped skill exceeds ${SKILL_MAX_BYTES} bytes (${skillBytes} B); trim prose or move detail to references/`);
      }
    }

    if (file.endsWith('.agent.md')) {
      if (shipped) agents++;
      const parsed = frontmatter(text);
      if (!parsed) { fail(`${relative}: Missing frontmatter`); continue; }
      for (const problem of parsed.problems) fail(`${relative}: ${problem}`);
      const { name, description, model, tools } = parsed.fields;
      const userInvocable = parsed.fields['user-invocable'];
      if (!name) fail(`${relative}: Missing name`);
      if (!description) fail(`${relative}: Missing description`);
      if (!model) fail(`${relative}: model required`);
      if (shipped) {
        agentBodies[name] = text;
        if (name === 'ziggy') {
          if (model !== DEFAULTS.models.ziggy) fail(`${relative}: ziggy agent must default to model: ${DEFAULTS.models.ziggy}`);
          entryAgents++;
          if (path.basename(file) !== 'ziggy.agent.md') fail(`${relative}: Ziggy agent filename must be ziggy.agent.md`);
          if (userInvocable !== 'true') fail(`${relative}: Ziggy agent must be user-invocable`);
          if (Object.hasOwn(parsed.fields, 'tools')) fail(`${relative}: ziggy must not restrict tools; its sub-agents inherit through it`);
          if (Buffer.byteLength(text) >= 16000) fail(`${relative}: Ziggy agent must stay under 16 KB`);
        } else {
          fail(`${relative}: Ziggy ships one agent, ziggy`);
        }
      } else if (tools && /\b(task|list_agents|read_agent|write_agent|update_todo|exit_plan_mode|ask_user)\b/.test(tools)) {
        fail(`${relative}: example agent has agent-control tools`);
      }
      if (tools?.includes('*')) fail(`${relative}: tool wildcard not allowed; omit tools instead`);
    }

    await validateMarkdownLinks(file, text, relative, fail);
  }

  if (agents !== 1) fail(`Expected 1 agent; found ${agents}`);
  if (entryAgents !== 1) fail(`Expected one Ziggy agent; found ${entryAgents}`);

  // Every operational shipped skill must be reachable from both ziggy.agent.md and skills/ziggy/SKILL.md.
  const operationalSkills = shippedSkills.filter(name => name !== 'ziggy').sort();
  if (agentBodies.ziggy) {
    const listed = [...new Set(tableSkills(agentBodies.ziggy))].sort();
    if (listed.join() !== operationalSkills.join()) fail(`Agent skill table (${listed.join(', ')}) differs from operational skills (${operationalSkills.join(', ')})`);
  }
  if (!skillBodies.ziggy) {
    fail('Missing skill-based entry point skills/ziggy/SKILL.md');
  } else {
    const entryListed = [...new Set(tableSkills(skillBodies.ziggy))].sort();
    if (entryListed.join() !== operationalSkills.join()) {
      fail(`skills/ziggy/SKILL.md: skill table (${entryListed.join(', ')}) differs from operational skills (${operationalSkills.join(', ')})`);
    }
  }

  // Bundled SOPs under skills/sops/procedures/.
  const bundledDir = path.join(root, 'skills/sops/procedures');
  const presentSops = (await readdir(bundledDir)).filter(name => name.endsWith('.md')).map(name => name.slice(0, -3)).sort();
  if (presentSops.join() !== [...BUNDLED_SOPS].sort().join()) fail(`Bundled SOPs differ from BUNDLED_SOPS: ${presentSops.join(', ')}`);
  const sopsSkill = await readFile(path.join(root, 'skills/sops/SKILL.md'), 'utf8');
  const bundledSopEntries = new Map();
  for (const title of presentSops) {
    const where = `skills/sops/procedures/${title}.md`;
    const text = await readFile(path.join(bundledDir, `${title}.md`), 'utf8');
    for (const problem of sopProblems(text)) fail(`${where}: ${problem}`);
    if (!sopsSkill.includes(`\`procedures/${title}.md\``)) fail(`skills/sops/SKILL.md: table does not list procedures/${title}.md`);
    bundledSopEntries.set(title, { where, targets: sopChainTargets(text) });
  }
  for (const problem of sopChainProblems(bundledSopEntries, { knownTitles: new Set(presentSops), bundledChains: {} })) {
    fail(problem);
  }

  // Constitution Articles live in one skills/constitution/articles.md file.
  const articlesText = (await readFile(path.join(root, 'skills/constitution/articles.md'), 'utf8')).replace(/\r\n/g, '\n');
  const constitution = (await readFile(path.join(root, 'skills/constitution/SKILL.md'), 'utf8')).replace(/\r\n/g, '\n');
  const sections = [...articlesText.matchAll(/^## Article (\d+): (.+)\n\n(.+)\n\n### Applies when\n\n.+\n\n### Do\n\n(?:- .+\n)+\n### Check\n\n.+/gm)];
  if (sections.length !== ARTICLE_COUNT) {
    fail(`Expected ${ARTICLE_COUNT} Articles in skills/constitution/articles.md; found ${sections.length}`);
  } else {
    sections.forEach(([, num, title, rule], index) => {
      const expected = index + 1;
      if (Number(num) !== expected) fail(`skills/constitution/articles.md: expected Article ${expected}, found Article ${num}`);
      if (!constitution.includes(`| ${expected} | ${title} | ${rule} |`)) {
        fail(`skills/constitution/SKILL.md: table row for Article ${expected} does not match articles.md`);
      }
    });
  }

  await validateCopilotHooks(root, '.', fail);
  let antigravity = null;
  if (await exists(path.join(root, ANTIGRAVITY_DIR))) {
    antigravity = await validateAntigravity(root, manifest, shippedSkills);
    errors.push(...antigravity.errors);
  }

  let gameDirector = null;
  if (await exists(path.join(root, GAME_DIRECTOR_DIR))) {
    gameDirector = await validateGameDirector(root, manifest, shippedSkills);
    errors.push(...gameDirector.errors);
  }

  let grok = null;
  if (await exists(path.join(root, GROK_DIR))) {
    grok = await validateGrok(root, manifest);
    errors.push(...grok.errors);
  }

  return { errors, skills: shippedSkills.length, agents, files: files.length, antigravity, gameDirector, grok };
}

function isEntrypoint(url, argv1 = process.argv[1]) {
  if (!argv1) return false;
  try { return realpathSync(fileURLToPath(url)) === realpathSync(path.resolve(argv1)); }
  catch { return fileURLToPath(url) === path.resolve(argv1); }
}

if (isEntrypoint(import.meta.url)) {
  const args = process.argv.slice(2);
  const writeCatalog = args.includes('--write-catalog');
  const targetArg = args.find(arg => !arg.startsWith('--'));
  const root = path.resolve(targetArg ?? path.join(path.dirname(fileURLToPath(import.meta.url)), '..'));
  try {
    if (writeCatalog) {
      const manifest = JSON.parse(await readFile(path.join(root, 'plugin.json'), 'utf8'));
      const companions = await loadCompanionManifests(root);
      const catalogPath = path.join(root, '.github/plugin/marketplace.json');
      await mkdir(path.dirname(catalogPath), { recursive: true });
      await writeFile(catalogPath, `${JSON.stringify(expectedCatalog(manifest, companions), null, 2)}\n`);
      console.log(`Wrote .github/plugin/marketplace.json for zstack ${manifest.version} (${1 + companions.length} plugin(s)).`);
    } else {
      const result = await validateRoot(root);
      if (result.errors.length) throw new Error(result.errors.join('\n'));
      const agySummary = result.antigravity
        ? ` (+ Antigravity: ${result.antigravity.skills} skills, ${result.antigravity.agents} agents, ${result.antigravity.files} files)`
        : '';
      const gdSummary = result.gameDirector
        ? ` (+ Game Director: ${result.gameDirector.skills} skills, ${result.gameDirector.agents} agent)`
        : '';
      const grokSummary = result.grok
        ? ` (+ Grok: ${result.grok.skills} skills, ${result.grok.agents} agent, ${result.grok.workflows} workflows${result.grok.bots ? `, ${result.grok.bots} bots` : ''})`
        : '';
      console.log(`Package checks passed: ${result.skills} skills, ${result.agents} agents, ${result.files} files${agySummary}${gdSummary}${grokSummary}. These are static checks, not runtime acceptance.`);
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
