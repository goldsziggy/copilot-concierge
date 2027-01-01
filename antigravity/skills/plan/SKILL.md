---
name: plan
description: Produce a short, source-grounded plan with measurable acceptance, constraints, dependencies and verification. Use for any plan-only request or plan proposal, features, unclear requests, revised scope, or when plan approval is ask.
---

# Plan

Planning never authorizes implementation or external writes. Read the user's request and inspect only enough repository evidence to write a sound plan.

## Build the smallest useful plan

1. **Restate intent first:** On ambiguous, multi-file, or `planApproval: ask` requests, restate the user's goal and observable done-when criteria in 1–2 sentences in your own words before listing steps so wrong assumptions are caught before editing (fast-path requests skip `plan`).
2. Ground every step in actual files, symbols, tests and existing seams (check `docs/zstack/knowledge.md`'s `Codebase map` or run `scout`'s `repomap.mjs` on unfamiliar multi-file repos before reading full files)—never invent requirements or speculative layers.
3. Separate confirmed facts and user decisions from recommendations, assumptions and unknowns.
4. Map each acceptance criterion to an observable check and evidence proof (including capturing a `before` screenshot prior to edits and an `after` screenshot for UI/frontend changes), noting file/contract ownership when splitting work. When running an SOP under `planApproval: ask`, align `Steps` with the SOP's steps for this objective.
5. Ask via `escalate` only when different answers materially change outcome, scope, risk or verification (check repo sources first; clear requests need no interview).
6. Request independent plan review (`review`) only when asked or warranted by high-impact risk.

## Plan format

Use one plain-text layout for plan approval and working context (no Markdown tables, ~120 words, 3–5 steps where helpful, omit `Watch-outs` when empty):

```text
Plan: <concrete user-visible outcome>

Intent: <1-2 sentence goal and done-when in your own words>

Scope: <included files/behavior, non-goals, user restrictions; what changed if revised>

Steps:
1. <concrete action (owner if delegated)>
2. <concrete action>
3. <concrete action>

Checks: <observable checks mapped to acceptance criteria>

Watch-outs: <material risks, open assumptions, or consequential actions such as push/PR/delete>
```

- Settle blocking questions before requesting plan approval.
- Under `planApproval: ask`, present this plan verbatim and ask `"Approve this plan?"` with choices `"Approve"`, `"Change something"`, and `"Cancel"` (only `"Approve"` authorizes execution). On revisions or scope expansion, state what changed in `Scope`, keep unchanged decisions, and request fresh approval.
- Keep outcome, acceptance-to-check mapping and constraints clear throughout execution. Question-only and plan-only requests stop after presenting the plan.

## Sharpening unclear prompts

When the user asks to sharpen, reframe, or challenge a prompt before execution: state (1) what a domain expert would verify that wasn't asked, (2) the rawest source to start from, (3) an objective outside check proving success, and (4) which open choices a quick prototype can settle vs. user product preferences—then hand back the tighter prompt without starting implementation.
