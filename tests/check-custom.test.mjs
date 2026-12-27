import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import os from 'node:os';
import path from 'node:path';
import { agentId, checkRoots, CONCIERGE_AGENTS, CONCIERGE_ROLES, CONCIERGE_SKILLS, frontmatter, routingRows, sopChainProblems, sopChainTargets, sopProblems } from '../scripts/check-custom.mjs';

const repoRoot = fileURLToPath(new URL('../', import.meta.url));
const agent = (description, extra = '') => `---\nname: x\ndescription: ${description}\nmodel: gpt-6-luna\n${extra}---\n\nCharter.\n`;
const skill = name => `---\nname: ${name}\ndescription: A skill for testing the checker.\n---\n\nBody.\n`;
const validSop = '# Release\n\n## Steps\n\n1. Test.\n2. Tag.\n\n## Done when\n\n- The tag exists.\n\n## Reply\n\nThe tag.\n';

async function project(t, files) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'concierge-custom-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  for (const [file, text] of Object.entries(files)) {
    await mkdir(path.dirname(path.join(root, file)), { recursive: true });
    await writeFile(path.join(root, file), text);
  }
  return root;
}

test('agentId, routingRows and sopProblems validate structure accurately', () => {
  assert.equal(agentId('/r/.github/agents', '/r/.github/agents/security/auditor.agent.md'), 'security--auditor');
  assert.deepEqual(routingRows('| Role | Agent | Skills | Use when |\n|---|---|---|---|\n| `reviewer` | `acme-review` | a, `b` | always |'), [
    { role: 'reviewer', agent: 'acme-review', skills: ['a', 'b'], when: 'always' },
  ]);
  assert.deepEqual(sopProblems(validSop), []);
  assert.deepEqual(sopProblems(validSop.replace(/\n/g, '\r\n')), []);
  assert.match(sopProblems(validSop.replace('2. Tag.', '3. Tag.')).join('\n'), /1, 2, 3 in order/);
  assert.match(sopProblems(validSop.replace('- The tag exists.', 'The tag exists.')).join('\n'), /"- " line/);
  assert.match(sopProblems(`---\nname: sop-x\nallowed-tools: bash\n---\n\n${validSop}`).join('\n'), /cannot grant tools/);
  assert.deepEqual(sopProblems(validSop.replace('1. Test.', '1. Test (Article 1, Article 11).')), []);
  assert.match(sopProblems(validSop.replace('1. Test.', '1. Test (Article 0).')).join('\n'), /cites unknown Article 0/);
  assert.match(sopProblems(validSop.replace('1. Test.', '1. Test (Article 12).')).join('\n'), /cites unknown Article 12/);

  // YAML block scalar rejection on unquoted frontmatter fields
  for (const scalar of ['|', '>', '|-', '|+', '>-', '>+', '|2', '>2-']) {
    const parsed = frontmatter(`---\nname: x\ndescription: ${scalar}\n  folded line\n---\n\nBody.\n`);
    assert.match(parsed.problems.join('\n'), /single-line quoted string/, `rejects ${scalar}`);
  }
  assert.deepEqual(frontmatter('---\nname: x\ndescription: "| quoted literal"\n---\n').problems, []);
});

test('sopChainTargets, sopChainProblems and checkRoots flag unknown SOP chains and cycles', async t => {
  assert.deepEqual(sopChainTargets('1. Run the `informatica-assess` SOP.\n2. Run the release SOP.\n'), ['informatica-assess', 'release']);

  const validRoot = await project(t, {
    '.github/skills/sop-custom/SKILL.md': `---\nname: sop-custom\ndescription: "SOP: custom wrapper."\n---\n\n# Custom\n\n## Steps\n\n1. Run the \`informatica-assess\` SOP.\n2. Summarize.\n\n## Done when\n\n- Summary exists.\n\n## Reply\n\nSummary.\n`,
  });
  assert.deepEqual((await checkRoots([validRoot])).errors, []);

  const badRoot = await project(t, {
    '.github/skills/sop-unknown/SKILL.md': `---\nname: sop-unknown\ndescription: "SOP: calls missing."\n---\n\n# Unknown\n\n## Steps\n\n1. Run the \`does-not-exist\` SOP.\n2. Finish (Article 99).\n\n## Done when\n\n- Done.\n\n## Reply\n\nDone.\n`,
    '.github/skills/sop-self/SKILL.md': `---\nname: sop-self\ndescription: "SOP: direct cycle."\n---\n\n# Self\n\n## Steps\n\n1. Run the self SOP.\n2. Finish.\n\n## Done when\n\n- Done.\n\n## Reply\n\nDone.\n`,
    '.github/skills/sop-alpha/SKILL.md': `---\nname: sop-alpha\ndescription: "SOP: mutual cycle A."\n---\n\n# Alpha\n\n## Steps\n\n1. Run the \`beta\` SOP.\n2. Finish.\n\n## Done when\n\n- Done.\n\n## Reply\n\nDone.\n`,
    '.github/skills/sop-beta/SKILL.md': `---\nname: sop-beta\ndescription: "SOP: mutual cycle B."\n---\n\n# Beta\n\n## Steps\n\n1. Run the \`alpha\` SOP.\n2. Finish.\n\n## Done when\n\n- Done.\n\n## Reply\n\nDone.\n`,
  });
  const errors = (await checkRoots([badRoot])).errors.join('\n');
  assert.match(errors, /cites unknown Article 99/);
  assert.match(errors, /chains unknown SOP "does-not-exist"/);
  assert.match(errors, /SOP chain cycle detected \(self -> self\)/);
  assert.match(errors, /SOP chain cycle detected \((?:alpha -> beta -> alpha|beta -> alpha -> beta)\)/);

  // Mutual cycle between overridden bundled SOP and bundled informatica-migrate
  const cycleProblems = sopChainProblems(new Map([
    ['informatica-assess', { where: 'sop-informatica-assess/SKILL.md', targets: ['informatica-migrate'] }],
  ]));
  assert.match(cycleProblems.join('\n'), /SOP chain cycle detected/);
});

test('examples/custom starter passes checkRoots with zero errors and warnings', async () => {
  const result = await checkRoots([path.join(repoRoot, 'examples/custom')]);
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.warnings, []);
  assert.deepEqual(result.agents, ['team-reviewer']);
  assert.deepEqual(result.skills.sort(), ['copilot-concierge-routing', 'sop-release', 'team-review-rules']);
  assert.deepEqual(result.sops, ['sop-release']);
});

test('checkRoots catches invalid YAML, reserved name collisions, duplicates, missing routes and bundled SOP overrides', async t => {
  const root = await project(t, {
    '.github/agents/bad.agent.md': agent('Internal: unquoted colon'),
    '.github/agents/concierge.agent.md': agent('"Collision with concierge."'),
    '.github/skills/review/SKILL.md': skill('review'),
    '.github/skills/mismatch/SKILL.md': skill('other-name'),
    '.github/skills/sop-change-review/SKILL.md': `---\nname: sop-change-review\ndescription: "SOP: custom change review."\n---\n\n${validSop}`,
    '.github/skills/copilot-concierge-routing/SKILL.md': `${skill('copilot-concierge-routing')}\n| Role | Agent | Skills | Use when |\n|---|---|---|---|\n| worker | copilot-concierge:concierge | development, missing-skill | |\n| payments | acme-pay | | |\n`,
  });
  const result = await checkRoots([root]);
  const errors = result.errors.join('\n');
  const warnings = result.warnings.join('\n');
  assert.match(errors, /quote the value of "description"/);
  assert.match(errors, /agent ID "concierge" is a Concierge agent name/);
  assert.match(errors, /"review" is a Concierge skill name/);
  assert.match(errors, /name must match its folder/);
  assert.match(warnings, /replaces Concierge's bundled "change-review" SOP/);
  assert.match(warnings, /skill "missing-skill" was not found/);
  assert.match(warnings, /agent "acme-pay" was not found/);
  assert.match(warnings, /new role "payments" needs a "Use when"/);
  assert.deepEqual(CONCIERGE_AGENTS, ['concierge']);
  assert.ok(CONCIERGE_ROLES.includes('reviewer'));
  assert.ok(CONCIERGE_SKILLS.includes('development'));
});

test('plugin namespaces resolve cleanly for team plugins', async t => {
  const root = await project(t, {
    'plugin.json': JSON.stringify({ name: 'team-tools', version: '0.1.0' }),
    'com.github.copilot/agents/auditor.agent.md': agent('"Auditor."'),
    'skills/team-rules/SKILL.md': skill('team-rules'),
    'skills/copilot-concierge-routing-team/SKILL.md': `${skill('copilot-concierge-routing-team')}\n| Role | Agent | Skills | Use when |\n|---|---|---|---|\n| reviewer | team-tools:auditor | team-rules | Security reviews |\n`,
  });
  const result = await checkRoots([root]);
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.warnings, []);
  assert.deepEqual(result.agents, ['team-tools:auditor']);
});

test('checkRoots supports Antigravity roots, concierge-routing and YAML block-list tools', async t => {
  const root = await project(t, {
    '.agents/agents/security-reviewer.md': `---\nname: security-reviewer\ndescription: "Read-only security reviewer."\nmodel: inherit\ntools:\n  - read_file\n---\n\nCharter.\n`,
    '.agents/agents/bad-subagent.md': `---\nname: bad-subagent\ndescription: "Over-privileged subagent."\nmodel: inherit\ntools:\n  - read_file\n  - invoke_subagent\n---\n\nCharter.\n`,
    '.agents/agents/concierge.md': agent('"Reserved collision."'),
    '.agents/skills/sec-rules/SKILL.md': skill('sec-rules'),
    '.agents/skills/concierge-routing/SKILL.md': `${skill('concierge-routing')}\n| Role | Agent | Skills | Use when |\n|---|---|---|---|\n| reviewer | security-reviewer | sec-rules | Security checks |\n| worker | concierge | development | Default implementation |\n`,
  });
  const result = await checkRoots([root]);
  assert.match(result.errors.join('\n'), /agent ID "concierge" is a Concierge agent name/);
  assert.match(result.warnings.join('\n'), /bad-subagent\.md: sub-agents should report to Concierge/);
  assert.doesNotMatch(result.warnings.join('\n'), /concierge.*was not found/);
  assert.doesNotMatch(result.warnings.join('\n'), /security-reviewer.*was not found/);
  assert.equal(result.routing.length, 1);
});

test('verifyProblems and checkRoots validate verify-* project verification skills', async t => {
  const validVerify = `---\nname: verify-shop\ndescription: "Drive the shop app locally and capture proofs."\n---\n\n# Verify Shop\n\n## Launch\n\nRun \`npm start\`.\n\n## Doctor\n\nCheck \`/health\`.\n\n## Drive\n\nDrive checkout flow.\n\n## Evidence\n\nSave proofs outside Git.\n\n## Cleanup\n\nStop started server and confirm proofs survive.\n`;
  const badVerify = `---\nname: verify-broken\ndescription: "Broken verifier."\nallowed-tools: bash\n---\n\n# Broken\n\n## Launch\n\nSee [x](../outside.md).\n`;
  const root = await project(t, {
    '.github/skills/verify-shop/SKILL.md': validVerify,
    '.github/skills/verify-shop/references/features/README.md': '# Features\n',
    '.github/skills/verify-broken/SKILL.md': badVerify,
    '.github/skills/verify-broken/references/features/cart.md': '# Cart\n',
  });
  const result = await checkRoots([root]);
  assert.deepEqual(result.verifiers.sort(), ['verify-broken', 'verify-shop']);
  const errs = result.errors.join('\n');
  assert.match(errs, /verify-broken[/\\]SKILL\.md: Verification skill: add a "## Doctor" section/);
  assert.match(errs, /remove allowed-tools/);
  assert.match(errs, /keep verification skill links self-contained/);
  assert.doesNotMatch(errs, /verify-shop/);
  assert.match(result.warnings.join('\n'), /verify-broken[/\\]SKILL\.md: references\/features\/ should include a README\.md/);
});
