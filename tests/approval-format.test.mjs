import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

// Native agent instructions are the implementation. These source-contract
// regressions do not simulate an LLM, tool execution or rendered Copilot UI.
const read = async file => (await readFile(new URL(`../${file}`, import.meta.url), 'utf8')).replace(/\r\n/g, '\n');
// The plan shape lives in the `plan` skill and the decision rules in the worker
// profile; the entry agent's side is the `relay` skill.
const orchestrator = `${await read('com.github.copilot/agents/worker.agent.md')}\n${await read('skills/plan/SKILL.md')}\n${await read('skills/development/SKILL.md')}`;
const concierge = await read('skills/relay/SKILL.md');
const guide = await read('references/approval-preference.md');
const approval = concierge.match(/^2\. `needs_approval`: (.+)$/m)?.[1];

test('approval plans require separated plain-text sections, actions, checks and material risks', () => {
  assert.match(orchestrator, /sections `Plan`, `Scope`, `Steps`, `Checks` and optional `Watch-outs`/);
  assert.match(orchestrator, /each section on its own line, separated by blank lines/);
  assert.match(orchestrator, /3–5 short numbered steps where appropriate/);
  assert.match(orchestrator, /about 120 words, but never omit material scope or risks/);
  assert.match(orchestrator, /concrete actions and observable checks/);
  assert.match(orchestrator, /Explicitly identify publishing, deployment, deletion or other consequential actions/);
  assert.match(orchestrator, /Never compress the plan into a paragraph/);
  assert.match(orchestrator, /Resolve blocking questions through `needs_input` before requesting approval/);
});

test('report template and user example retain section spacing and numbered steps', () => {
  for (const [name, source] of [['plan skill', orchestrator], ['guide', guide]]) {
    const plan = source.match(/```text\n(Plan:[\s\S]*?)\n```/)?.[1];
    assert.ok(plan, `${name}: plain-text plan example`);
    assert.match(plan, /^Plan: [^\n]+\n\nScope: [^\n]+\n\nSteps:\n1\. [^\n]+\n2\. [^\n]+\n3\. [^\n]+\n\nChecks: [^\n]+\n\nWatch-outs: [^\n]+/);
    assert.doesNotMatch(plan, /\|/, `${name}: no Markdown table dependency`);
  }
  assert.match(guide, /\n\nApprove this plan\?\nApprove\nChange something\nCancel\n```/);
});

test('Concierge preserves the plan in the supported question field or immediately before it', () => {
  assert.ok(approval);
  assert.match(approval, /preserve the plan's labels, numbering and line breaks, including blank lines and any revision details/);
  assert.match(approval, /Include the structured plan in the approval question when the existing `ask_user` schema supports it; otherwise show it immediately before the short question/);
  assert.match(approval, /Ask "Approve this plan\?" with choices "Approve", "Change something", "Cancel"/);
  assert.match(approval, /Do not invent schema fields or rely on Markdown tables or cards rendering/);
  assert.match(approval, /Send `PLAN DECISION: <exact choice and any text>` back to the same worker, associated with the displayed plan/);
});

test('Approve alone authorizes the displayed plan; missing or ambiguous replies do not', () => {
  assert.match(approval, /Only "Approve" authorizes that displayed plan/);
  assert.match(approval, /A missing or ambiguous answer is not approval: clarify and wait/);
  assert.match(orchestrator, /Only `PLAN DECISION: Approve` approves the displayed plan/);
  assert.match(orchestrator, /A missing or ambiguous answer is not approval/);
});

test('Change something keeps work unapproved and a revision requires fresh approval', () => {
  assert.match(approval, /"Change something" requests revision without authorizing work/);
  assert.match(approval, /relay any requested changes verbatim, using `needs_input` to resolve missing details/);
  assert.match(approval, /Revisions require a new approval; an earlier approval does not carry over/);
  assert.match(orchestrator, /A revised plan must identify what changed/);
  assert.match(orchestrator, /return as a new `needs_approval` when approval is required/);
  assert.match(orchestrator, /`PLAN DECISION: Change something` leaves it unapproved/);
  assert.match(orchestrator, /an earlier approval does not authorize a revision/);
});

test('Cancel is relayed through PLAN DECISION and stops the objective', () => {
  assert.match(approval, /"Cancel" cancels that objective without authorizing work/);
  assert.match(orchestrator, /`PLAN DECISION: Cancel` cancels the objective/);
  assert.match(orchestrator, /`CANCEL`: stop direct work and dispatching, send `STOP` to running sub-agents, and report `cancelled`/);
});

test('without ask_user the same multiline plan, exact question and choices wait for a reply', () => {
  const fallback = concierge.match(/If `ask_user` is unavailable, (.+)/)?.[1];
  assert.ok(fallback);
  assert.match(fallback, /same structured plan with its labels, numbering and line breaks/);
  assert.match(fallback, /"Approve this plan\?" and the same choices "Approve", "Change something", "Cancel"/);
  assert.match(fallback, /end the turn and wait/);
  assert.match(fallback, /Apply the same decision rules to the user's answer/);
  assert.match(fallback, /never assume approval or send `CONTINUE` while waiting/);
});

test('formatting keeps the auto preference, shows plans for steering, and lists pushes and pull requests as watch-outs', () => {
  assert.match(orchestrator, /With `auto`, report a `checkpoint` that shows the plan and source, and continue on `CONTINUE`/);
  const checkpoint = concierge.match(/^3\. `checkpoint`: (.+)$/m)?.[1];
  assert.ok(checkpoint);
  assert.match(checkpoint, /if the checkpoint carries a plan, show the structured plan as written/);
  assert.match(checkpoint, /so the user can steer/);
  assert.match(orchestrator, /List pushes and pull requests in a plan's `Watch-outs`/);
  assert.doesNotMatch(concierge, /publication consent/);
});
