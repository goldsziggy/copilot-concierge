import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { DEFAULTS } from '../scripts/lib/config.mjs';
import { PACKAGE_FILES, RUNTIME_FILES } from '../scripts/lib/package.mjs';
import { ARTICLE_COUNT, BUNDLED_SOPS, ZSTACK_SKILLS, frontmatter, sopProblems } from '../scripts/check-custom.mjs';

// Structural source-contract checks (no live model calls, no verbatim prose regexes).
const read = async rel => (await readFile(new URL(`../${rel}`, import.meta.url), 'utf8')).replace(/\r\n/g, '\n');
const tableSkills = body => [...body.matchAll(/^\| [^|\n]+ \| ((?:`[a-z-]+`(?:, )?)+) \|$/gm)]
  .flatMap(row => [...row[1].matchAll(/`([a-z-]+)`/g)].map(match => match[1]));

test('single ziggy agent ships within byte budget, unrestricted tools and model default', async () => {
  const agentsDir = fileURLToPath(new URL('../com.github.copilot/agents/', import.meta.url));
  const files = (await readdir(agentsDir)).filter(f => f.endsWith('.agent.md')).sort();
  assert.deepEqual(files, ['ziggy.agent.md']);

  const ziggy = await read('com.github.copilot/agents/ziggy.agent.md');
  const meta = frontmatter(ziggy);
  assert.deepEqual(meta.problems, []);
  assert.equal(meta.fields.model, DEFAULTS.models.ziggy);
  assert.equal(meta.fields['user-invocable'], 'true');
  assert.equal(meta.fields.tools, undefined, 'ziggy must not restrict tools so sub-agents inherit them');
  assert.ok(Buffer.byteLength(ziggy) < 16000, 'ziggy profile stays under 16 KB');
});

test('every shipped skill is self-contained, OS/vendor-neutral and reachable from ziggy', async () => {
  const shipped = (await readdir(new URL('../skills/', import.meta.url))).sort();
  assert.deepEqual([...ZSTACK_SKILLS], shipped);
  assert.equal(shipped.length, 11);

  const operational = shipped.filter(name => name !== 'ziggy');
  const listed = tableSkills(await read('com.github.copilot/agents/ziggy.agent.md'));
  assert.deepEqual([...new Set(listed)].sort(), operational);

  const ziggySkill = await read('skills/ziggy/SKILL.md');
  assert.deepEqual([...new Set(tableSkills(ziggySkill))].sort(), operational);
  assert.ok(Buffer.byteLength(ziggySkill) <= 8192, 'ziggy entry-point skill stays within 8 KiB');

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

test('ziggy finishes with a proof-backed Markdown summary artifact and omits retired relay protocols', async () => {
  const ziggy = await read('com.github.copilot/agents/ziggy.agent.md');
  const ziggySkill = await read('skills/ziggy/SKILL.md');
  const orchestrate = await read('skills/orchestrate/SKILL.md');

  for (const body of [ziggy, ziggySkill]) {
    for (const section of ['## Changes', '## Proof', '## Next steps']) {
      assert.ok(body.includes(section), `summary artifact template includes ${section}`);
    }
    assert.doesNotMatch(body, /CONCIERGE-RESULT|CONCIERGE-BRIEF|CONCIERGE-REPORT/, 'retired relay markers are gone');
    assert.doesNotMatch(body, /COPILOT_CONCIERGE_AUTONOMY|ZSTACK_AUTONOMY/, 'ziggy does not shell-probe env vars');
    assert.doesNotMatch(body, /\bINSERT INTO todos\b/, 'ziggy does not mirror raw SQL todos');
  }
  assert.match(orchestrate, /proof\/screenshot file paths/i, 'orchestrate surfaces proof/screenshot paths from sub-agents');
});

test('constitution articles, bundled SOPs and development evidence proofs stay consistent', async () => {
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
  const sopDomainSignals = {
    'change-review': /PR\/MR|change review/i,
    'qc-sprint': /qc-sprint|quality control/i,
    'informatica-assess': /Informatica/i,
    'informatica-migrate': /Informatica/i,
  };
  assert.deepEqual(Object.keys(sopDomainSignals).sort(), [...BUNDLED_SOPS].sort(), 'update sopDomainSignals and agent sops rows when BUNDLED_SOPS changes');
  for (const agentPath of ['com.github.copilot/agents/ziggy.agent.md', 'antigravity/agents/ziggy.md', 'skills/ziggy/SKILL.md']) {
    const row = (await read(agentPath)).match(/^\| ([^|\n]+) \| `sops` \|$/m)?.[1];
    assert.ok(row, `${agentPath} lists sops trigger row`);
    for (const [sop, pattern] of Object.entries(sopDomainSignals)) {
      assert.match(row, pattern, `${agentPath} sops trigger row covers bundled SOP ${sop}`);
    }
  }
  const changeReview = await read('skills/sops/procedures/change-review.md');
  for (const heading of ['### Summary & Verdict', '### Findings', '### Verification & Coverage']) {
    assert.ok(changeReview.includes(heading), `change-review evidence pack includes ${heading}`);
  }
  assert.match(changeReview, /awaiting user approval/i, 'change-review gates comment posting on explicit approval');
  assert.match(changeReview, /low, non-blocking/, 'change-review labels low findings non-blocking');
  assert.match(changeReview, /- \*\*Why:\*\*/, 'change-review uses scannable Why/Basis/Fix sub-bullets');
  assert.match(changeReview, /without writing a separate summary artifact/i, 'change-review stays in-chat without duplicate summary artifact');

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
  assert.ok(assess.includes('scripts/build-informatica-report.mjs'), 'informatica-assess uses deterministic report builder');
  assert.ok(migrate.includes('scripts/build-informatica-report.mjs'), 'informatica-migrate uses deterministic report builder');
  assert.ok(migrate.includes('informatica-assess'), 'informatica-migrate chains informatica-assess');
  assert.ok(migrate.includes('**Next steps**'), 'informatica-migrate reply uses Next steps');
  assert.match(migrate, /self-performed/i, 'informatica-migrate requires independent review or self-review disclosure');

  // Eval harness and fixtures stay out of packaged release ZIPs and runtime copies.
  for (const list of [PACKAGE_FILES, RUNTIME_FILES]) {
    assert.ok(!list.some(entry => (
      entry.startsWith('verification')
      || entry.includes('eval-sops')
      || entry.includes('sop-graders')
      || entry.includes('eval-live')
      || entry.includes('live-harness')
      || entry.includes('live-graders')
      || entry.includes('eval-gamestudio')
      || entry.includes('gamestudio-graders')
      || entry.includes('eval-diagnose')
    )));
  }
});
