---
name: plan
description: Produce a short, source-grounded plan with measurable acceptance, constraints, dependencies and verification. Use for features, unclear requests, revised scope or when plan approval is ask.
---

# Plan

Your agent profile controls identity, model, tools, reporting and delegation; loading this skill grants no authority. Planning does not authorize implementation or external writes. Read the brief and inspect only the evidence needed to write a sound plan.

## Build the smallest useful plan

1. Ground the plan in actual files, symbols, tests and existing seams—never invent requirements or add a new service/framework to justify a role.
2. Keep confirmed facts/decisions distinct from recommendations, assumptions and unknowns. Preserve the original request and any follow-ups.
3. Map each acceptance criterion to an observable check. Note true file/contract dependencies and ownership when splitting work.
4. Ask only when different answers materially change outcome, scope, risk or verification (check accessible sources first; a clear request needs no discovery interview).
5. Recommend an independent plan review (`review`) only when requested or justified by a consequential risk.

## Plan format

Use one compact plain-text format for `needs_approval`, `auto` checkpoints, and working context—no Markdown tables or cards. Put each section on its own line separated by blank lines, use 3–5 numbered steps where helpful, and aim for ~120 words without dropping material scope or risks. Omit `Watch-outs` when there are none:

```text
Plan: <concrete user-visible outcome>

Scope: <included files/behavior, non-goals, user restrictions; what changed if revised>

Steps:
1. <concrete action (owner if delegated)>
2. <concrete action>
3. <concrete action>

Checks: <observable checks mapped to acceptance criteria>

Watch-outs: <material risks, open assumptions, or consequential actions such as push/PR/delete>
```

- Resolve blocking questions via `escalate` (`needs_input` under `guided`, or settled/`blocked` under `full`) before asking for plan approval.
- On a revision (`PLAN DECISION: Change something` or scope amendment), state what changed in `Scope`, retain settled decisions and unchanged criteria, and return for fresh approval when `planApproval` is `ask`.
- Carry the current outcome, acceptance-to-check mapping and constraints into `progress.outcome` so rollover and resume do not lose them.
- Planning completion is never implementation completion; question-only and planning-only requests stop after presenting the plan.
