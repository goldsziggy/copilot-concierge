import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { DEFAULTS } from '../scripts/lib/config.mjs';
import { ARTICLE_COUNT, BUNDLED_SOPS, CONCIERGE_SKILLS, frontmatter, sopProblems } from '../scripts/check-custom.mjs';

// Structural source-contract checks (no live model calls, no verbatim prose regexes).
const read = async rel => (await readFile(new URL(`../${rel}`, import.meta.url), 'utf8')).replace(/\r\n/g, '\n');
const tableSkills = body => [...body.matchAll(/^\| [^|\n]+ \| ((?:`[a-z-]+`(?:, )?)+) \|$/gm)]
  .flatMap(row => [...row[1].matchAll(/`([a-z-]+)`/g)].map(match => match[1]));

const blockFields = (text, marker) => {
  const match = text.match(new RegExp(`${marker}\\n([\\s\\S]*?)\\n\`\`\``));
  assert.ok(match, `Missing template block: ${marker}`);
  return match[1].split('\n').map(line => line.match(/^([a-z][a-z -]*):/)?.[1]).filter(Boolean);
};

test('exactly two agents ship within byte budgets, tool boundaries and model defaults', async () => {
  const agentsDir = fileURLToPath(new URL('../com.github.copilot/agents/', import.meta.url));
  const files = (await readdir(agentsDir)).filter(f => f.endsWith('.agent.md')).sort();
  assert.deepEqual(files, ['concierge.agent.md', 'worker.agent.md']);

  const concierge = await read('com.github.copilot/agents/concierge.agent.md');
  const worker = await read('com.github.copilot/agents/worker.agent.md');
  const cMeta = frontmatter(concierge);
  const wMeta = frontmatter(worker);
  assert.deepEqual(cMeta.problems, []);
  assert.deepEqual(wMeta.problems, []);

  assert.equal(cMeta.fields.model, DEFAULTS.models.concierge);
  assert.equal(wMeta.fields.model, DEFAULTS.models.worker);
  assert.equal(cMeta.fields['user-invocable'], 'true');
  assert.equal(wMeta.fields['user-invocable'], 'false');
  assert.equal(wMeta.fields.tools, undefined, 'worker must not restrict tools');
  assert.deepEqual(
    cMeta.fields.tools.replace(/[[\]\s]/g, '').split(',').sort(),
    ['ask_user', 'list_agents', 'read_agent', 'skill', 'task', 'update_todo', 'write_agent'],
  );

  assert.ok(Buffer.byteLength(concierge) < 5000, 'concierge profile stays under 5 KB');
  assert.ok(Buffer.byteLength(worker) < 16000, 'worker profile stays under 16 KB');
});

test('every shipped skill is self-contained, OS/vendor-neutral and reachable from one agent table', async () => {
  const shipped = (await readdir(new URL('../skills/', import.meta.url))).sort();
  assert.deepEqual([...CONCIERGE_SKILLS], shipped);

  const front = tableSkills(await read('com.github.copilot/agents/concierge.agent.md'));
  const back = tableSkills(await read('com.github.copilot/agents/worker.agent.md'));
  assert.deepEqual(front, ['concierge-front']);
  assert.deepEqual([...front, ...back].sort(), shipped);

  for (const name of shipped) {
    const text = await read(`skills/${name}/SKILL.md`);
    const meta = frontmatter(text);
    assert.ok(meta, name);
    assert.deepEqual(meta.problems, [], name);
    assert.equal(meta.fields.name, name);
    assert.doesNotMatch(text, /\]\((?:\.\.\/|\/)/, `${name} stays self-contained`);
    assert.doesNotMatch(text, /\b(?:Windows|PowerShell|NTFS|Jira)\b/i, `${name} stays OS/vendor-neutral`);
  }

  const readme = await read('README.md');
  assert.ok(readme.includes(`${shipped.length} skills`), 'README skill count stays aligned');
  const builder = await read('skills/skill-builder/SKILL.md');
  for (const name of shipped) assert.ok(builder.includes(`\`${name}\``), `skill-builder reserves ${name}`);
});

test('brief, handoff, report and progress templates retain core structure and contain no JSON', async () => {
  const concierge = await read('com.github.copilot/agents/concierge.agent.md');
  const orchestrate = await read('skills/orchestrate/SKILL.md');
  const worker = await read('com.github.copilot/agents/worker.agent.md');

  const briefFields = blockFields(concierge, 'CONCIERGE-BRIEF');
  for (const field of ['objective', 'objective-id', 'request', 'settings', 'progress']) {
    assert.ok(briefFields.includes(field), `brief has ${field}`);
  }
  assert.ok(!briefFields.includes('understanding'), 'brief omits redundant understanding field');
  for (const field of ['objective-id', 'handoff-id', 'mode', 'scope', 'skills', 'rules', 'return']) {
    assert.ok(blockFields(orchestrate, 'CONCIERGE-HANDOFF').includes(field), `handoff has ${field}`);
  }
  const reportFields = blockFields(worker, 'CONCIERGE-REPORT');
  for (const field of ['status', 'objective', 'objective-id', 'plan approval', 'autonomy', 'message', 'evidence', 'decided for the user', 'suggestions', 'tasks', 'progress']) {
    assert.ok(reportFields.includes(field), `report has ${field}`);
  }
  assert.ok(reportFields.indexOf('message') < reportFields.indexOf('progress'), 'message precedes progress');
  assert.match(orchestrate, /proof\/screenshot file paths/i, 'handoff return requires proof/screenshot paths');
  const front = await read('skills/concierge-front/SKILL.md');
  assert.ok(front.includes('### Evidence'), 'concierge-front renders a quick Markdown evidence view');

  const progressBlock = worker.match(/```text\n(request:[\s\S]*?)\n```/)?.[1];
  assert.ok(progressBlock, 'progress template exists');
  assert.doesNotMatch(progressBlock, /[{}]/, 'progress template has no JSON braces');
  assert.doesNotMatch(worker, /COPILOT_CONCIERGE_AUTONOMY/, 'worker does not shell-probe env vars');
  assert.doesNotMatch(worker, /\bINSERT INTO todos\b/, 'worker does not mirror raw SQL todos');
});

test('constitution articles and bundled SOPs stay consistent', async () => {
  const articles = await read('skills/constitution/articles.md');
  const constitution = await read('skills/constitution/SKILL.md');
  const headings = [...articles.matchAll(/^## Article (\d+): (.+)$/gm)];
  assert.equal(headings.length, ARTICLE_COUNT);
  headings.forEach(([, num, title], index) => {
    assert.equal(Number(num), index + 1);
    assert.ok(constitution.includes(`| ${index + 1} | ${title} |`));
  });

  const sopsDir = new URL('../skills/sops/procedures/', import.meta.url);
  const files = (await readdir(sopsDir)).filter(f => f.endsWith('.md')).sort();
  assert.deepEqual(files, BUNDLED_SOPS.map(name => `${name}.md`).sort());
  for (const file of files) {
    const text = await read(`skills/sops/procedures/${file}`);
    assert.deepEqual(sopProblems(text), [], file);
    for (const [, num] of text.matchAll(/Article (\d+)/g)) {
      assert.ok(Number(num) >= 1 && Number(num) <= ARTICLE_COUNT);
    }
  }
  const changeReview = await read('skills/sops/procedures/change-review.md');
  for (const heading of ['### Summary & Verdict', '### Findings', '### Verification & Coverage']) {
    assert.ok(changeReview.includes(heading), `change-review evidence pack includes ${heading}`);
  }
  assert.match(changeReview, /awaiting user approval/i, 'change-review gates comment posting on explicit approval');

  const development = await read('skills/development/SKILL.md');
  assert.ok(development.includes('## Evidence proofs'), 'development skill defines evidence proofs');
  assert.match(development, /before.*after.*screenshots/i, 'development proofs require before/after UI screenshots');
  assert.match(development, /outside the repository/i, 'development keeps proof images out of Git');
});

test('informatica report template is offline, JSON-driven, delegated and wired to SOPs', async () => {
  const html = await read('skills/sops/assets/informatica-report-template.html');
  assert.doesNotMatch(html, /<(?:script|link)\b[^>]+(?:src|href)=["']https?:/i, 'template must work offline with zero external CDNs');
  assert.doesNotMatch(html, /\bonclick\s*=/i, 'template uses delegated data-* handlers rather than inline onclick attributes');
  assert.doesNotMatch(html, /\bAI (?:Callouts|Risks)\b/i, 'template avoids self-referential AI UI labels');
  assert.ok(Buffer.byteLength(html) < 48000, 'template stays lean without bloated demo data');

  const dataMatch = html.match(/<script id="report-data" type="application\/json">\n([\s\S]*?)\n\s*<\/script>/);
  assert.ok(dataMatch, 'template embeds #report-data JSON payload');
  const payload = JSON.parse(dataMatch[1]);
  assert.ok(payload.meta?.workflow && payload.meta?.target);
  assert.ok(payload.confidence?.assess);
  assert.equal(payload.confidence.migrate, null, 'assess starter keeps migrate confidence null');
  assert.ok(Array.isArray(payload.graphs?.control?.nodes) && payload.graphs.control.nodes.length > 0);
  assert.ok(Array.isArray(payload.graphs?.data?.nodes) && payload.graphs.data.nodes.length > 0);
  assert.ok(Array.isArray(payload.samples) && payload.samples.length > 0);

  const calloutCategories = new Set((payload.callouts ?? []).map(item => item.category));
  for (const required of ['risk', 'unknown', 'missing_data']) {
    assert.ok(calloutCategories.has(required), `template sample callouts include ${required}`);
  }

  const scripts = [...html.matchAll(/<script(?![^>]*type="application\/json")[^>]*>([\s\S]*?)<\/script>/g)];
  assert.equal(scripts.length, 1, 'template contains one inline script');
  assert.doesNotThrow(() => new Function(scripts[0][1]), 'inline template JavaScript parses cleanly');

  const assess = await read('skills/sops/procedures/informatica-assess.md');
  const migrate = await read('skills/sops/procedures/informatica-migrate.md');
  assert.ok(assess.includes('assets/informatica-report-template.html'), 'informatica-assess references template asset');
  assert.ok(migrate.includes('informatica-assess'), 'informatica-migrate chains informatica-assess');
});
