#!/usr/bin/env node
// Checks customer agents, skills, SOPs and routing tables for Copilot and
// Antigravity before the host loads them. Invalid YAML causes silent drops.
import { readdirSync, realpathSync } from 'node:fs';
import { readFile, readdir, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import os from 'node:os';
import path from 'node:path';

export const ZSTACK_ROLES = Object.freeze(['scout', 'plan', 'worker', 'reviewer']);
export const BUNDLED_SOPS = Object.freeze(['change-review', 'informatica-assess', 'informatica-migrate', 'qc-sprint']);
export const LEGACY_CONCIERGE_SKILLS = Object.freeze(['brief', 'concierge-front', 'discovery', 'grill-plan', 'orchestrate-reference', 'relay', 'task-evaluation']);
export const BUNDLED_SOP_CHAINS = Object.freeze({
  'informatica-migrate': Object.freeze(['informatica-assess']),
});
export const ARTICLE_COUNT = 11;

export function shippedSkills(skillsDir = new URL('../skills/', import.meta.url)) {
  return Object.freeze(
    readdirSync(skillsDir, { withFileTypes: true })
      .filter(entry => entry.isDirectory())
      .map(entry => entry.name)
      .sort(),
  );
}

export const ZSTACK_SKILLS = shippedSkills();
export const ZSTACK_AGENTS = Object.freeze(['ziggy']);
const ZSTACK_PLUGINS = new Set(['zstack', 'ziggy', 'game-director']);
const BUILTIN_PREFIX = 'ziggy:';
const SUBAGENT_CONTROL_TOOLS = new Set([
  'task', 'write_agent', 'ask_user', 'update_todo',
  'invoke_subagent', 'send_message', 'manage_subagents', 'ask_question', 'update_steps',
]);

async function locations(root) {
  const plugin = await exists(path.join(root, 'plugin.json'));
  const manifest = plugin ? JSON.parse(await readFile(path.join(root, 'plugin.json'), 'utf8')) : undefined;
  const pluginName = manifest?.name;
  if (plugin && (typeof pluginName !== 'string' || !/^[a-z0-9]+(?:[.-][a-z0-9]+)*$/.test(pluginName))) {
    throw new Error(`${root}: plugin.json must declare a valid plugin name to resolve agent namespaces`);
  }
  const isAntigravityPlugin = Boolean(plugin && /antigravity\.google/i.test(manifest.$schema ?? ''));
  const resolvedRoot = path.resolve(root);
  const home = resolvedRoot === path.join(os.homedir(), '.copilot')
    || resolvedRoot === path.join(os.homedir(), '.gemini', 'config')
    || resolvedRoot === path.join(os.homedir(), '.agents');
  return {
    pluginName,
    isAntigravityPlugin,
    agents: ['.github/agents', ...(plugin ? [] : ['.agents/agents', '.claude/agents']), ...(home || plugin ? ['agents'] : []), ...(plugin ? ['com.github.copilot/agents'] : [])],
    skills: ['.github/skills', ...(plugin ? [] : ['.agents/skills', '.claude/skills']), ...(home || plugin ? ['skills'] : [])],
  };
}

async function exists(file) { try { await stat(file); return true; } catch { return false; } }

async function walk(dir) {
  const out = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...await walk(full));
    else out.push(full);
  }
  return out;
}

export function frontmatter(text) {
  const match = text.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
  if (!match) return null;
  const fields = {};
  const problems = [];
  for (const line of match[1].split(/\r?\n/)) {
    const field = line.match(/^([A-Za-z][\w-]*):\s?(.*)$/);
    if (!field) continue;
    const [, key, value] = field;
    if (Object.hasOwn(fields, key)) problems.push(`duplicate frontmatter field "${key}"`);
    fields[key] = value.replace(/^(["'])(.*)\1$/, '$2');
    const trimmed = value.trim();
    if (trimmed && !/^["'[]/.test(trimmed)) {
      if (/^[|>](?:[+-]?\d?|\d[+-]?)(?:\s*(?:#.*)?)?$/.test(trimmed)) {
        problems.push(`avoid YAML block scalar (${trimmed.split(/\s/)[0]}) for "${key}"; use a single-line quoted string`);
      } else if (/: | #/.test(value)) {
        problems.push(`quote the value of "${key}"; Copilot drops files whose frontmatter is not valid YAML`);
      }
    }
  }
  return { fields, problems, raw: match[1] };
}

export function yamlList(rawFrontmatter, key) {
  const lines = rawFrontmatter.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const match = lines[i].match(new RegExp(`^${key}:\\s*(.*)$`));
    if (!match) continue;
    const inline = match[1].trim();
    if (inline.startsWith('[') && inline.endsWith(']')) {
      return inline.slice(1, -1).split(',').map(s => s.trim().replace(/^(["'])(.*)\1$/, '$2')).filter(Boolean);
    }
    const items = [];
    for (let j = i + 1; j < lines.length; j++) {
      const item = lines[j].match(/^\s+-\s+(.*)$/);
      if (!item) break;
      items.push(item[1].trim().replace(/^(["'])(.*)\1$/, '$2'));
    }
    return items;
  }
  return null;
}

export function agentId(agentsDir, file) {
  return path.relative(agentsDir, file).replace(/\.agent\.md$|\.md$/, '').split(path.sep).join('--');
}

export function sopProblems(text) {
  const problems = [];
  const body = text.replace(/\r\n/g, '\n').replace(/^---\n[\s\S]*?\n---\n/, '');
  const section = title => body.match(new RegExp(`^## ${title}\\n([\\s\\S]*?)(?=^## |(?![\\s\\S]))`, 'm'))?.[1].trim();
  const steps = section('Steps');
  if (steps === undefined) problems.push('add a "## Steps" section');
  else {
    const numbers = [...steps.matchAll(/^(\d+)\. \S/gm)].map(match => Number(match[1]));
    if (numbers.length < 2) problems.push('"## Steps" needs at least two numbered steps');
    else if (numbers.some((number, index) => number !== index + 1)) problems.push('number the steps 1, 2, 3 in order');
  }
  const done = section('Done when');
  if (done === undefined) problems.push('add a "## Done when" section');
  else if (!/^- \S/m.test(done)) problems.push('"## Done when" needs at least one "- " line');
  const reply = section('Reply');
  if (reply === undefined) problems.push('add a "## Reply" section');
  else if (!reply) problems.push('"## Reply" must say what the result message contains');
  if (/^allowed-tools:/m.test(text)) problems.push('remove allowed-tools; an SOP cannot grant tools');
  for (const [, number] of body.matchAll(/Article (\d+)/g)) {
    if (Number(number) < 1 || Number(number) > ARTICLE_COUNT) {
      problems.push(`cites unknown Article ${number}`);
    }
  }
  return problems;
}

export const VERIFY_SECTIONS = Object.freeze(['Launch', 'Doctor', 'Drive', 'Evidence', 'Cleanup']);

export function verifyProblems(text) {
  const problems = [];
  const body = text.replace(/\r\n/g, '\n').replace(/^---\n[\s\S]*?\n---\n/, '');
  const section = title => body.match(new RegExp(`^## ${title}\\n([\\s\\S]*?)(?=^## |(?![\\s\\S]))`, 'm'))?.[1].trim();
  for (const heading of VERIFY_SECTIONS) {
    const content = section(heading);
    if (content === undefined) problems.push(`add a "## ${heading}" section`);
    else if (!content) problems.push(`"## ${heading}" must contain concrete instructions`);
  }
  if (/^allowed-tools:/m.test(text)) problems.push('remove allowed-tools; a verification skill cannot grant tools');
  if (/\]\((?:\.\.\/|\/)/.test(body)) problems.push('keep verification skill links self-contained (no "../" or leading "/")');
  for (const [, number] of body.matchAll(/Article (\d+)/g)) {
    if (Number(number) < 1 || Number(number) > ARTICLE_COUNT) {
      problems.push(`cites unknown Article ${number}`);
    }
  }
  return problems;
}

export function sopChainTargets(text) {
  const body = text
    .replace(/\r\n/g, '\n')
    .replace(/^---\n[\s\S]*?\n---\n/, '')
    .replace(/```[\s\S]*?```/g, '');
  const targets = [];
  for (const match of body.matchAll(/\bRun the `?([A-Za-z0-9_-]+)`? SOP\b/g)) {
    const title = match[1];
    if (!targets.includes(title)) targets.push(title);
  }
  return targets;
}

export function sopChainProblems(sopEntries, {
  knownTitles = new Set([...BUNDLED_SOPS, ...sopEntries.keys()]),
  bundledChains = BUNDLED_SOP_CHAINS,
} = {}) {
  const errors = [];
  for (const [title, { where, targets }] of sopEntries) {
    for (const target of targets) {
      if (!knownTitles.has(target)) {
        errors.push(`${where}: SOP "${title}" chains unknown SOP "${target}"`);
      }
    }
  }

  const adj = new Map();
  for (const [title, targets] of Object.entries(bundledChains ?? {})) {
    adj.set(title, [...targets]);
  }
  for (const [title, { targets }] of sopEntries) {
    adj.set(title, [...targets]);
  }

  const state = new Map(); // 0/undefined=unvisited, 1=visiting, 2=done
  const stack = [];
  const reportedCycles = new Set();

  function visit(node) {
    state.set(node, 1);
    stack.push(node);
    for (const next of adj.get(node) ?? []) {
      if (!adj.has(next) && !knownTitles.has(next)) continue;
      const nextState = state.get(next);
      if (nextState === 1) {
        const idx = stack.indexOf(next);
        const loop = stack.slice(idx);
        const minNode = [...loop].sort()[0];
        const minIdx = loop.indexOf(minNode);
        const canonical = [...loop.slice(minIdx), ...loop.slice(0, minIdx)].join(' -> ');
        if (!reportedCycles.has(canonical)) {
          reportedCycles.add(canonical);
          const owner = loop.find(item => sopEntries.has(item));
          const where = owner ? sopEntries.get(owner).where : next;
          errors.push(`${where}: SOP chain cycle detected (${[...loop, next].join(' -> ')})`);
        }
      } else if (!nextState) {
        visit(next);
      }
    }
    stack.pop();
    state.set(node, 2);
  }

  for (const title of sopEntries.keys()) {
    if (!state.get(title)) visit(title);
  }
  return errors;
}

export function routingRows(text) {
  const rows = [];
  for (const line of text.split(/\r?\n/)) {
    if (!/^\s*\|/.test(line) || /^\s*\|\s*-/.test(line)) continue;
    const cells = line.trim().replace(/^\||\|$/g, '').split('|').map(cell => cell.trim().replace(/^`|`$/g, ''));
    if (cells[0].toLowerCase() === 'role') continue;
    const [role, agent, skills = '', when = ''] = cells;
    rows.push({ role, agent, skills: skills.split(',').map(s => s.trim().replace(/^`|`$/g, '')).filter(Boolean), when });
  }
  return rows;
}

export async function checkRoots(roots) {
  const errors = [];
  const warnings = [];
  const agents = new Map();
  const skills = new Map();
  const routing = [];
  const sops = [];
  const verifiers = [];
  const sopEntries = new Map();
  for (const root of roots) {
    const rootLocations = await locations(root);
    for (const dir of rootLocations.agents) {
      const agentsDir = path.join(root, dir);
      if (!await exists(agentsDir)) continue;
      for (const file of (await walk(agentsDir)).filter(f => f.endsWith('.md'))) {
        const parsed = frontmatter(await readFile(file, 'utf8'));
        const where = path.relative(process.cwd(), file) || file;
        if (!parsed) { errors.push(`${where}: missing frontmatter`); continue; }
        for (const problem of parsed.problems) errors.push(`${where}: ${problem}`);
        if (!parsed.fields.description) errors.push(`${where}: add a description; Ziggy chooses agents by it`);
        if (!parsed.fields.model) warnings.push(`${where}: no preferred model; the host may choose one`);
        else if (parsed.fields.model.startsWith('[')) warnings.push(`${where}: a model list falls back silently when the first model is unavailable`);
        const tools = yamlList(parsed.raw, 'tools') ?? [];
        if (tools.some(tool => SUBAGENT_CONTROL_TOOLS.has(tool))) {
          warnings.push(`${where}: sub-agents should report to the root agent, not dispatch agents, ask the user or own the task list`);
        }
        const localId = agentId(agentsDir, file);
        const id = rootLocations.pluginName && !rootLocations.isAntigravityPlugin && dir !== '.github/agents'
          ? `${rootLocations.pluginName}:${localId}`
          : localId;
        if (!ZSTACK_PLUGINS.has(rootLocations.pluginName) && ZSTACK_AGENTS.includes(id)) {
          errors.push(`${where}: agent ID "${id}" is a zstack agent name; choose a distinct team name`);
        }
        if (agents.has(id)) warnings.push(`${where}: duplicate agent ID "${id}" (also ${agents.get(id)}); host loads only one`);
        else agents.set(id, where);
      }
    }
    for (const dir of rootLocations.skills) {
      const skillsDir = path.join(root, dir);
      if (!await exists(skillsDir)) continue;
      for (const entry of await readdir(skillsDir, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue;
        const file = path.join(skillsDir, entry.name, 'SKILL.md');
        if (!await exists(file)) continue;
        const text = await readFile(file, 'utf8');
        const parsed = frontmatter(text);
        const where = path.relative(process.cwd(), file) || file;
        if (!parsed) { errors.push(`${where}: missing frontmatter`); continue; }
        for (const problem of parsed.problems) errors.push(`${where}: ${problem}`);
        if (parsed.fields.name !== entry.name) errors.push(`${where}: name must match its folder (${entry.name})`);
        if (!parsed.fields.description) errors.push(`${where}: add a description`);
        if (!ZSTACK_PLUGINS.has(rootLocations.pluginName) && ZSTACK_SKILLS.includes(entry.name)) {
          errors.push(`${where}: "${entry.name}" is a zstack skill name; rename it so it does not shadow zstack`);
        } else if (!ZSTACK_PLUGINS.has(rootLocations.pluginName) && LEGACY_CONCIERGE_SKILLS.includes(entry.name)) {
          warnings.push(`${where}: "${entry.name}" is a retired legacy Concierge skill; remove it to avoid stale prompt clutter`);
        }
        if (skills.has(entry.name)) warnings.push(`${where}: duplicate skill "${entry.name}" (also ${skills.get(entry.name)}); host loads only one`);
        else skills.set(entry.name, where);
        if (/^zstack-routing(-|$)/.test(entry.name)) routing.push({ where, rows: routingRows(text) });
        if (entry.name.startsWith('sop-')) {
          sops.push(entry.name);
          for (const problem of sopProblems(text)) errors.push(`${where}: SOP: ${problem}`);
          if (!/^SOP:/.test(parsed.fields.description ?? '')) warnings.push(`${where}: start the description with "SOP:" so it is listed and matched as one`);
          const title = entry.name.slice('sop-'.length);
          if (!sopEntries.has(title)) sopEntries.set(title, { where, targets: sopChainTargets(text) });
          if (!ZSTACK_PLUGINS.has(rootLocations.pluginName) && BUNDLED_SOPS.includes(title)) {
            warnings.push(`${where}: replaces zstack's bundled "${title}" SOP wherever this skill loads`);
          }
        }
        if (entry.name.startsWith('verify-')) {
          verifiers.push(entry.name);
          for (const problem of verifyProblems(text)) errors.push(`${where}: Verification skill: ${problem}`);
          const featuresDir = path.join(skillsDir, entry.name, 'references', 'features');
          if (await exists(featuresDir) && !await exists(path.join(featuresDir, 'README.md'))) {
            warnings.push(`${where}: references/features/ should include a README.md feature-map index`);
          }
        }
      }
    }
  }
  for (const problem of sopChainProblems(sopEntries)) errors.push(problem);
  const knownAgent = id => agents.has(id)
    || id === 'ziggy'
    || id === `${BUILTIN_PREFIX}ziggy`
    || id === 'game-director'
    || id === 'game-director:game-director';
  for (const { where, rows } of routing) {
    if (!rows.length) warnings.push(`${where}: no routing rows found; use a table with Role | Agent | Skills | Use when`);
    for (const row of rows) {
      if (!row.role || !row.agent) { errors.push(`${where}: each row needs a role and an agent`); continue; }
      if (!knownAgent(row.agent)) warnings.push(`${where}: agent "${row.agent}" was not found in these folders; it must come from a plugin or another location the host loads`);
      if (!ZSTACK_ROLES.includes(row.role) && !row.when) warnings.push(`${where}: new role "${row.role}" needs a "Use when" description`);
      for (const skill of row.skills) {
        if (!skills.has(skill) && !ZSTACK_SKILLS.includes(skill)) warnings.push(`${where}: skill "${skill}" was not found in these folders`);
      }
    }
  }
  return { errors, warnings, agents: [...agents.keys()], skills: [...skills.keys()], routing: routing.map(r => r.where), sops, verifiers };
}

function isEntrypoint(url, argv1 = process.argv[1]) {
  if (!argv1) return false;
  try { return realpathSync(fileURLToPath(url)) === realpathSync(path.resolve(argv1)); }
  catch { return fileURLToPath(url) === path.resolve(argv1); }
}

if (isEntrypoint(import.meta.url)) {
  const roots = process.argv.slice(2).length
    ? process.argv.slice(2).map(r => path.resolve(r))
    : [process.cwd(), path.join(os.homedir(), '.copilot'), path.join(os.homedir(), '.gemini', 'config'), path.join(os.homedir(), '.agents')];
  const result = await checkRoots(roots);
  console.log(`Agents: ${result.agents.sort().join(', ') || 'none'}`);
  console.log(`Skills: ${result.skills.sort().join(', ') || 'none'}`);
  console.log(`Routing tables: ${result.routing.sort().join(', ') || 'none'}`);
  console.log(`SOPs: ${result.sops.sort().join(', ') || 'none'}`);
  if (result.verifiers.length) console.log(`Verifiers: ${result.verifiers.sort().join(', ')}`);
  for (const warning of result.warnings) console.log(`warning: ${warning}`);
  for (const error of result.errors) console.error(`error: ${error}`);
  if (result.errors.length) process.exitCode = 1;
  else console.log(result.warnings.length ? 'No errors; review the warnings.' : 'No problems found.');
}
