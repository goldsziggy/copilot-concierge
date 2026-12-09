import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import os from 'node:os';
import path from 'node:path';
import { agentId, checkRoots, CONCIERGE_ROLES, CONCIERGE_SKILLS, CONCIERGE_WORKERS, routingRows, sopProblems } from '../scripts/check-custom.mjs';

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
    '.github/agents/worker.agent.md': agent('"Collision with worker."'),
    '.github/skills/review/SKILL.md': skill('review'),
    '.github/skills/mismatch/SKILL.md': skill('other-name'),
    '.github/skills/sop-change-review/SKILL.md': `---\nname: sop-change-review\ndescription: "SOP: custom change review."\n---\n\n${validSop}`,
    '.github/skills/copilot-concierge-routing/SKILL.md': `${skill('copilot-concierge-routing')}\n| Role | Agent | Skills | Use when |\n|---|---|---|---|\n| worker | copilot-concierge:worker | development, missing-skill | |\n| payments | acme-pay | | |\n`,
  });
  const result = await checkRoots([root]);
  const errors = result.errors.join('\n');
  const warnings = result.warnings.join('\n');
  assert.match(errors, /quote the value of "description"/);
  assert.match(errors, /agent ID "worker" is a Concierge agent name/);
  assert.match(errors, /"review" is a Concierge skill name/);
  assert.match(errors, /name must match its folder/);
  assert.match(warnings, /replaces Concierge's bundled "change-review" SOP/);
  assert.match(warnings, /skill "missing-skill" was not found/);
  assert.match(warnings, /agent "acme-pay" was not found/);
  assert.match(warnings, /new role "payments" needs a "Use when"/);
  assert.deepEqual(CONCIERGE_WORKERS, ['worker']);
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

test('checkRoots supports Antigravity roots, concierge-routing, concierge-worker and YAML block-list tools', async t => {
  const root = await project(t, {
    '.agents/agents/security-reviewer.md': `---\nname: security-reviewer\ndescription: "Read-only security reviewer."\nmodel: inherit\ntools:\n  - read_file\n---\n\nCharter.\n`,
    '.agents/agents/bad-subagent.md': `---\nname: bad-subagent\ndescription: "Over-privileged subagent."\nmodel: inherit\ntools:\n  - read_file\n  - invoke_subagent\n---\n\nCharter.\n`,
    '.agents/agents/concierge-worker.md': agent('"Reserved collision."'),
    '.agents/skills/sec-rules/SKILL.md': skill('sec-rules'),
    '.agents/skills/concierge-routing/SKILL.md': `${skill('concierge-routing')}\n| Role | Agent | Skills | Use when |\n|---|---|---|---|\n| reviewer | security-reviewer | sec-rules | Security checks |\n| worker | concierge-worker | development | Default implementation |\n`,
  });
  const result = await checkRoots([root]);
  assert.match(result.errors.join('\n'), /agent ID "concierge-worker" is a Concierge agent name/);
  assert.match(result.warnings.join('\n'), /bad-subagent\.md: sub-agents should report to the worker/);
  assert.doesNotMatch(result.warnings.join('\n'), /concierge-worker.*was not found/);
  assert.doesNotMatch(result.warnings.join('\n'), /security-reviewer.*was not found/);
  assert.equal(result.routing.length, 1);
});
