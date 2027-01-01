---
name: orchestrate
description: Optional sub-agent delegation for zstack - when generic workers or routed custom agents earn their cost, sub-agent model routing, customer routing tables, lightweight delegation essentials, independent review and surfacing proofs. Load before your first task call.
---

# Orchestrate

Work directly by default. Sub-agents report only to the root agent (Ziggy / Game Director), never ask the user directly, never recruit further agents, and never own the user's task list.

## When delegation earns its cost

Start a generic host sub-agent (at most **three** concurrent) only when a separate context clearly helps:

1. **Disjoint parallel work:** Independent slices touching disjoint files (agree shared interfaces first; keep a feature and its tests together).
2. **Bulk exploration:** Broad codebase reading whose findings compress cleanly.
3. **Independent review:** Requested review, or a meaningful/risky change (self-checking is never independent review). For high-risk changes or adversarial stress-tests, you may split across distinct angles (e.g. runtime/tests, blast-radius/callers, diff/edge-cases) within the 3-subagent cap, keeping only findings backed by a concrete failure path or failing run.
4. **Explicit route:** A `zstack-routing` row names an available custom agent.

## Agent selection, model routing and custom charters

- **Customer routing skills:** Load `zstack-routing` (and any `zstack-routing-<suffix>`; unsuffixed wins on conflict) first. Honor any row naming an available custom agent rather than bypassing it; naming `ziggy:ziggy` (or `game-director:game-director`) keeps execution direct with the row's skills.
- **Sub-agent model routing:** Consult `models.copilot` in `.zstack/config.json` / `~/.config/zstack/config.json` (or the injected `Effective session configuration` block when present) before calling `task`:

| Role | Default (`models.copilot.<role>`) | `task` parameter behavior |
| --- | --- | --- |
| `research` (scout / `explore`) | `gpt-6-luna` | Use `agent_type: "explore"` and pass `model: "gpt-6-luna"` (high reasoning effort when supported) unless overridden in config |
| `browser`, `reviewer`, `playtester`, `worker` | `inherit` | Use `code-review` or `general-purpose` (not `rubber-duck`, which switches to a different complementary model) and omit `model` so it inherits the active session's model (unless explicitly pinned in config) |

- **Generic workers:** Use the host's general-purpose or exploration sub-agent via `task` (`agent_type` first, `prompt` last) without rigid ceremony.
- **Direct fallback:** If no separate sub-agent exists, work directly (and if reviewing, state plainly that the review was not independent). Never start `ziggy:ziggy` or `game-director:game-director`, and never edit routing files unasked.

## What to pass and verify

Keep delegation prompts concise and grounded in facts—never pass chat transcripts, raw `memory.json` records, or full logs:

- State the specific slice, exact verified `file:line` anchors and symbol names from parent discovery (so sub-agents skip redundant scouting), allowed vs. off-limits files, user file-write restrictions, read-only vs. write mode (reviewers and unapproved plans stay read-only), any applicable skills/Articles, and the observable check that proves completion.
- Ask the sub-agent to return findings, changed files/diff, verification commands and outcomes, **exact proof/screenshot file paths (if captured)**, and remaining blockers or uncertainty.
- Launch disjoint parallel slices in one turn and wait reactively for completion—never poll sub-agent or background-task status in tight loops. Prefer a **fresh sub-agent** for fix rounds, retries, and independent reviews (passing the original brief, prior failure output/diff, and file pointers) to avoid anchoring bias; reuse an existing sub-agent via `write_agent` only when preserving live state (open browser session, running server, active worktree).
- Verify actual diffs, test outputs, and returned proof/screenshot paths on disk before accepting—copy screenshots out to your stable proof directory outside Git so nothing stays trapped in a sub-agent. Retry at most once with tighter scope, then take over directly or escalate (`escalate`). On cancellation, send `STOP` to active sub-agents and report completed vs. uncertain effects.
