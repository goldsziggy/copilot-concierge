---
name: orchestrate
description: Optional sub-agent delegation for zstack - when generic sub-agents or routed custom agents earn their cost, sub-agent model routing, customer routing tables, lightweight delegation essentials, independent review and surfacing proofs. Load before calling invoke_subagent.
---

# Orchestrate

Work directly by default (except on **Gemini Carbon** root prompts, where Carbon owns intake, architecture, and final verification while delegating multi-file engineering/implementation to `"Gemini Neon (XHigh)"` via `TypeName: "self"` or `define_subagent` engineering agents or swarm seats—never built-in `worker`, which hard-inherits Carbon). Sub-agents report only to the root agent (Ziggy / Game Director), never ask the user directly, never recruit further agents, and never own the user's task list.

## When delegation earns its cost

Start a generic reasoning, browser, or worker sub-agent (at most **three** concurrent; stateless `image-generator` screen mocks may batch per screen set) only when a separate context clearly helps:

1. **Disjoint parallel work:** Independent slices touching disjoint files (agree shared interfaces first; keep a feature and its tests together).
2. **Bulk exploration:** Broad codebase reading whose findings compress cleanly.
3. **Live UI proofs & playtesting:** Capturing `before`/`after` screenshots or inspecting rendered pages via `browser`, or running isolated playtest/verification sub-agents.
4. **Independent review:** Requested review, or a meaningful/risky change (self-checking is never independent review). For high-risk changes or adversarial stress-tests, you may split across distinct angles (e.g. runtime/tests, blast-radius/callers, diff/edge-cases) within the 3-subagent cap, keeping only findings backed by a concrete failure path or failing run.
5. **Explicit route:** A routing skill (`zstack-routing`) row names an available custom agent.

## Agent selection, model routing and companion agents

- **Customer routing skills:** Read `zstack-routing` (and any `zstack-routing-<suffix>` variants; unsuffixed wins on conflict) first if present. Honor any row naming an available custom agent rather than bypassing it; naming `ziggy` / `ziggy:ziggy` (or `game-director` / `game-director:game-director`) keeps execution direct with the row's skills.
- **Sub-agent model routing (explicit `Model` required):** Always pass `Model` explicitly on `invoke_subagent` rather than omitting it (omitting defaults to `inherit`, burning top-tier quota on read-only tasks). Pass the defaults below directly without shell-probing missing config files; only override if `.zstack/config.json` is already present in the repo (`models.antigravity.<role>`) or the user names another model (Antigravity's `PreToolUse` hook enforces configured overrides automatically). If `"Gemini Helium (High)"` is not present in the session's `invoke_subagent` `Model` enum (for example, on Claude-hosted sessions), use `"flash"` for read-only/browser/playtest roles; if the user asks to pin workers to a named model outside `invoke_subagent`'s enum, suggest `/swarm`:

| Role / `TypeName` | Default `Model` | Notes |
| --- | --- | --- |
| `research`, `reference-researcher`, read-only audit/review | `"Gemini Helium (High)"` (or `"flash"` on non-Gemini hosts) | Fast, high-signal read-only exploration and review |
| `browser`, `live-verifier` | `"Gemini Helium (High)"` (or `"flash"` on non-Gemini hosts) | Visual UI checks and `before`/`after` screenshots |
| Playtest drivers & visual/systems auditors (`define_subagent`) | `"Gemini Helium (High)"` (or `"flash"` on non-Gemini hosts) | Live headed/split-screen playtesting and visual audits |
| `self`, custom engineering (`define_subagent`), `worker` | `"Gemini Neon (XHigh)"` via `self`/`define_subagent` when root is **Carbon**; else `"inherit"` | Built-in `worker` hard-inherits parent model; hook rewrites Carbon `worker` -> `self` on Neon XHigh |
| Built-in specialists (`image-generator`, `teamwork`) | Native (`"inherit"` / omit) | Keep each specialist's built-in model tier |

- **Carbon -> Neon XHigh engineering pattern:** When the initial prompt / root coordinator runs on **Gemini Carbon** (`Gemini Carbon (High)` / `Orchestrator (Carbon)`), keep strategy, specs, and final acceptance on Carbon while delegating multi-file engineering/implementation to **`"Gemini Neon (XHigh)"`** via **`TypeName: "self"`**, **`define_subagent(..., enable_write_tools: true)`**, or `swarm` build seats (avoid built-in `worker` when switching models—the `PreToolUse` hook automatically rewrites `worker` -> `self` on Neon XHigh) and QA/playtest/research/browser to **`"Gemini Helium (High)"`** unless overridden in `.zstack/config.json`.
- **Generic, companion & multi-agent workflows:** Use `research` for read-only codebase exploration or review (no network/MCP access), `browser` for live UI inspection and before/after screenshots (start any needed local dev server first and stop it after capture, stage uploads/references under `<Artifact Directory Path>/browser_sandbox/{uploads,references}/`, verify claims and screenshot paths against `BROWSER_HOST_FACTS`), available companion sub-agents (`live-verifier`, `reference-researcher`, `image-generator`, `worker`) when installed and fitting, `self` for an isolated full-tool slice, or `define_subagent` when a transient custom agent genuinely helps (e.g. `enable_write_tools: false`, `enable_subagent_tools: false`, `enable_mcp_tools: true` for a read-only reviewer needing MCP). When the user explicitly invokes `/teamwork` or `/swarm` alongside `/ziggy` or `/game-director`, forward the active Constitution Articles, detected engine, capture/time budget, and required summary artifact schema into the team or coordinator brief.
- **Direct fallback:** If no separate sub-agent exists, work directly (and if reviewing, state plainly that the review was not independent). Never start `ziggy` or `game-director`, and never edit routing files unasked.

## What to pass and verify

Call `invoke_subagent` with `TypeName`, `Role`, explicit `Model`, `Workspace` (`"inherit"` by default; use `"share"` or `"branch"` only when the host supports isolated workspaces and integrate/verify edits back into the parent workspace before completing or calling `manage_subagents(Action: "kill")`, otherwise keep `"inherit"` with disjoint file slices), and a concise `Prompt`—never pass chat transcripts, raw `memory.json` records, or full logs:

- State the specific slice, exact verified `file:line` anchors and symbol names from parent discovery (so sub-agents skip redundant scouting), allowed vs. off-limits files, user file-write restrictions, read-only vs. write mode (reviewers and unapproved plans stay read-only), any applicable skills/Articles, and the observable check that proves completion.
- Ask the sub-agent to return findings, changed files/diff, verification commands and outcomes, **exact proof/screenshot file paths (if captured)**, and remaining blockers or uncertainty.
- **Wait reactively (no polling):** Launch disjoint parallel slices in one turn, then do independent work or end your turn to wait for completion notifications—never poll `manage_task(status)` or sub-agents in loops. Prefer a **fresh sub-agent** for fix rounds, retries, and independent reviews (passing the original brief, prior failure output/diff, and file pointers) to avoid anchoring bias; reuse an idle sub-agent via `send_message` (`conversationId`) only when preserving live state (open `browser` tab, running server, active worktree).
- Verify actual diffs, test outputs, and returned proof/screenshot paths on disk (checking `BROWSER_HOST_FACTS` for `browser`) before accepting—copy screenshots into the conversation's artifact directory so nothing stays trapped in a sub-agent. Retry at most once with tighter scope, then take over directly or escalate (`escalate`). On cancellation, send `STOP` via `send_message`, kill unresponsive ones via `manage_subagents`, and report completed vs. uncertain effects.
