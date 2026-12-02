#!/usr/bin/env node
import { mkdir, readFile, readdir, lstat, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import path from 'node:path';
import { PACKAGE_FILES } from './lib/package.mjs';
import { ARTICLE_COUNT, BUNDLED_SOPS, frontmatter, sopProblems } from './check-custom.mjs';

export function expectedCatalog(manifest) {
  if (manifest.name !== 'copilot-concierge') throw new Error('Expected plugin identity copilot-concierge.');
  if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/.test(manifest.version ?? '')) {
    throw new Error('plugin.json must declare a semantic version.');
  }
  if (typeof manifest.description !== 'string' || !manifest.description.trim() || manifest.description.length > 1024) {
    throw new Error('plugin.json must declare a nonempty description of at most 1024 characters.');
  }
  return {
    name: 'copilot-concierge',
    owner: { name: 'goldsziggy' },
    metadata: { description: 'Concierge: native agents and skills for GitHub Copilot.' },
    plugins: [{
      name: manifest.name,
      source: './',
      version: manifest.version,
      description: manifest.description,
      repository: manifest.repository,
      strict: true,
    }],
  };
}

export function validateCatalog(catalog, manifest) {
  if (!isDeepStrictEqual(catalog, expectedCatalog(manifest))) {
    throw new Error('.github/plugin/marketplace.json differs from plugin.json. Run node scripts/validate.mjs --write-catalog.');
  }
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

export async function validateRoot(root) {
  const errors = [];
  const fail = message => errors.push(message);

  const manifest = JSON.parse(await readFile(path.join(root, 'plugin.json'), 'utf8'));
  const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
  if (manifest.$schema !== 'https://agent-plugins.org/schemas/1.0.0/plugin.schema.json') fail('Unexpected plugin schema');
  if (manifest.name !== 'copilot-concierge' || pkg.name !== manifest.name || pkg.version !== manifest.version) fail('Package identity/version mismatch');
  const manifestFields = ['$schema', 'name', 'version', 'description', 'author', 'homepage', 'repository', 'license', 'keywords', 'extensions'];
  for (const key of Object.keys(manifest)) if (!manifestFields.includes(key)) fail(`Unsupported manifest key: ${key}`);

  try {
    const catalog = JSON.parse(await readFile(path.join(root, '.github/plugin/marketplace.json'), 'utf8'));
    validateCatalog(catalog, manifest);
  } catch (error) { fail(error.message); }

  const files = [];
  for (const relative of PACKAGE_FILES) {
    try { files.push(...await filesUnder(path.join(root, relative), fail)); }
    catch (error) { fail(`${relative}: ${error.message}`); }
  }

  const shippedSkills = [];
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
        if (/\]\((?:\.\.\/|\/)/.test(text)) fail(`${relative}: shipped skill must stay self-contained`);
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
        if (model !== 'auto') fail(`${relative}: shipped agents prefer Copilot Fusion (model: auto)`);
        if (name === 'concierge') {
          entryAgents++;
          if (path.basename(file) !== 'concierge.agent.md') fail(`${relative}: Concierge entry filename must be concierge.agent.md`);
          if (userInvocable !== 'true') fail(`${relative}: Concierge entry must be user-invocable`);
          if (!tools || /\b(view|rg|grep|glob|bash|powershell|apply_patch|edit|create|web_fetch)\b/.test(tools)) {
            fail(`${relative}: Concierge entry must list only control tools`);
          }
          for (const control of ['skill', 'task', 'read_agent', 'write_agent', 'ask_user', 'update_todo']) {
            if (!new RegExp(`\\b${control}\\b`).test(tools ?? '')) fail(`${relative}: Concierge entry needs ${control}`);
          }
        } else if (name === 'worker') {
          if (userInvocable !== 'false') fail(`${relative}: only Concierge may be user-invocable`);
          if (Object.hasOwn(parsed.fields, 'tools')) fail(`${relative}: worker must not restrict tools; its sub-agents inherit through it`);
        } else {
          fail(`${relative}: Concierge ships two agents, concierge and worker`);
        }
      } else if (tools && /\b(task|list_agents|read_agent|write_agent|update_todo|exit_plan_mode|ask_user)\b/.test(tools)) {
        fail(`${relative}: example agent has agent-control tools`);
      }
      if (tools?.includes('*')) fail(`${relative}: tool wildcard not allowed; omit tools instead`);
    }

    for (const match of text.replace(/```[\s\S]*?```/g, '').matchAll(/\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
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
  }

  if (agents !== 2) fail(`Expected 2 agents; found ${agents}`);
  if (entryAgents !== 1) fail(`Expected one Concierge entry agent; found ${entryAgents}`);

  // Every shipped skill must be reachable from exactly one agent's skill table.
  if (agentBodies.concierge && agentBodies.worker) {
    const front = [...new Set(tableSkills(agentBodies.concierge))];
    const back = [...new Set(tableSkills(agentBodies.worker))];
    for (const name of front) if (back.includes(name)) fail(`Skill "${name}" listed in both concierge and worker tables`);
    const listed = [...front, ...back].sort();
    const sorted = [...shippedSkills].sort();
    if (listed.join() !== sorted.join()) fail(`Agent skill tables (${listed.join(', ')}) differ from shipped skills (${sorted.join(', ')})`);
  }

  // Bundled SOPs under skills/sops/procedures/.
  const bundledDir = path.join(root, 'skills/sops/procedures');
  const presentSops = (await readdir(bundledDir)).filter(name => name.endsWith('.md')).map(name => name.slice(0, -3)).sort();
  if (presentSops.join() !== [...BUNDLED_SOPS].sort().join()) fail(`Bundled SOPs differ from BUNDLED_SOPS: ${presentSops.join(', ')}`);
  const sopsSkill = await readFile(path.join(root, 'skills/sops/SKILL.md'), 'utf8');
  for (const title of presentSops) {
    const text = await readFile(path.join(bundledDir, `${title}.md`), 'utf8');
    for (const problem of sopProblems(text)) fail(`skills/sops/procedures/${title}.md: ${problem}`);
    if (!sopsSkill.includes(`\`procedures/${title}.md\``)) fail(`skills/sops/SKILL.md: table does not list procedures/${title}.md`);
    for (const [, number] of text.matchAll(/Article (\d+)/g)) {
      if (Number(number) < 1 || Number(number) > ARTICLE_COUNT) fail(`skills/sops/procedures/${title}.md: cites unknown Article ${number}`);
    }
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

  return { errors, skills: shippedSkills.length, agents, files: files.length };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const args = process.argv.slice(2);
  const writeCatalog = args.includes('--write-catalog');
  const targetArg = args.find(arg => !arg.startsWith('--'));
  const root = path.resolve(targetArg ?? path.join(path.dirname(fileURLToPath(import.meta.url)), '..'));
  try {
    if (writeCatalog) {
      const manifest = JSON.parse(await readFile(path.join(root, 'plugin.json'), 'utf8'));
      const catalogPath = path.join(root, '.github/plugin/marketplace.json');
      await mkdir(path.dirname(catalogPath), { recursive: true });
      await writeFile(catalogPath, `${JSON.stringify(expectedCatalog(manifest), null, 2)}\n`);
      console.log(`Wrote .github/plugin/marketplace.json for Concierge ${manifest.version}.`);
    } else {
      const result = await validateRoot(root);
      if (result.errors.length) throw new Error(result.errors.join('\n'));
      console.log(`Package checks passed: ${result.skills} skills, ${result.agents} agents, ${result.files} files. These are static checks, not runtime acceptance.`);
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
