---
name: orchestrate
description: Optional sub-agent and workflow delegation for zstack on GrokBuild and GrokBot - when subagents or deterministic workflows earn their cost, pin-free model inheritance, customer routing tables, lightweight delegation essentials, independent review and surfacing proofs. Load before delegating.
---

# Orchestrate

Work directly by default on small bounded slices. Subagents and workflow child agents report only to the root coordinator, never ask the user directly, never recruit deeper nested agents (GrokBuild enforces max depth 1), and never own the user's top-level backlog.

- **Zero model pins:** Omit model overrides when calling `spawn_subagent` or `host.agent` so child agents inherit the active session model cleanly unless the user explicitly asks for a different model.
- **Default `auto`:** Under `autonomy: full` (the Game Studio default), fan out reversible work and settle open choices under `## Decided for you` without pausing mid-run.

## When delegation earns its cost

Use `spawn_subagent` (at most **three** concurrent ad-hoc children) or a deterministic GrokBuild workflow (`/game-factory`, `/game-playtest`, `/game-asset-pilot`, `/game-balance`) only when separate context clearly helps:

1. **Disjoint parallel work:** Independent slices touching disjoint files (agree shared interfaces first; keep each feature and its tests together; pass `isolation: "worktree"` when writers edit concurrently, then integrate before cleanup).
2. **Bulk exploration:** Broad codebase reading whose findings compress cleanly.
3. **Independent live playtesting & visual proof:** Dedicated read-only-on-source QA (`roles/playtester.md`) inspecting live captures, 2x UI/sprite crops, and telemetry in the shared workspace so proof paths never trap in a throwaway worktree.
4. **Independent review & adversarial verification:** Meaningful or risky changes (self-checking is never independent review). Split across distinct angles (runtime/tests, UI/2x crops, telemetry/console, diff edge-cases) and pass findings through an adversarial verifier that drops unproved claims.
5. **Explicit route:** A `zstack-routing` skill row names an available custom agent.

## Native GrokBuild & GrokBot execution paths

- **GrokBuild daemon workflows (`.grok/workflows/*.js`):** Prefer `/game-factory`, `/game-playtest`, `/game-asset-pilot`, and `/game-balance` for repeatable multi-stage game pipelines—`host.agent(prompt, { label, readonly, schema })` and `Promise.all` enforce structured JSON verdicts and phase rails mechanically.
- **GrokBuild ad-hoc subagents (`spawn_subagent`):** Use `isolation: "worktree"` for concurrent code writers, `isolation: "none"` for read-only reviewers/playtesters, and `resume_from` when continuing a completed child's context.
- **Direct fallback (GrokBot / single-agent hosts):** If subagents or workflows are unavailable, execute the active role charters sequentially in strict `F1..FN` order while still running real build/playtest/verification commands—and disclose plainly when a review was not independent. Never edit routing files unasked.

## What to pass and verify

Keep delegation briefs concise and grounded in verified facts—never pass raw transcripts or full logs:

- State the exact slice, verified `file:line` anchors, active role charter (`skills/gamestudio/roles/<role>.md`), single matched engine adapter and Tier-2 playbook, allowed vs. off-limits files, read-only vs. write expectations, and the concrete command or visual proof that defines done.
- Require every child to return: findings/changes, exact commands run and outcomes, **exact proof/screenshot file paths (outside Git)**, and remaining blockers or uncertainty.
- **Wait reactively (no polling loops):** Launch disjoint parallel work in one batch, wait via `get_command_or_subagent_output` or `Promise.all`, and use fresh subagents for fix rounds and independent reviews to prevent anchoring bias.
- Verify actual diffs, test exits, and rendered image paths on disk before accepting. Retry at most once with tighter scope, then take over directly or escalate (`escalate`).
