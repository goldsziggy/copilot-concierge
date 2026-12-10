---
name: orchestrate
description: Start and judge sub-agents as the Concierge worker - when delegation earns its cost, customer routing tables, the handoff template, limits, retries and independent review. Load before your first invoke_subagent call in an objective.
---

# Orchestrate

Concierge worker only; sub-agents never recruit further agents and always return evidence to the worker.

## When delegation earns its cost

Work directly by default. Start a sub-agent (at most **three** concurrent, counted in `progress.counts`) only when one of these holds, naming it in `reason`:

1. **Disjoint ownership:** Two or more independent pieces touch disjoint files (agree shared interfaces first; keep a feature and its tests with one owner).
2. **Context reduction:** Broad codebase exploration whose findings compress cleanly.
3. **Independent review:** Requested review, or a meaningful/risky change (self-checking is never independent review).
4. **Task-boundary handoff:** Context is growing long at a clean task boundary (never mid-edit).
5. **Explicit route:** A routing skill (`copilot-concierge-routing` or `concierge-routing`) row names an available custom agent.

## Agent selection and routing tables

1. **Customer routing skills:** Read `copilot-concierge-routing` or `concierge-routing` (and any `-<suffix>` variants; unsuffixed wins on conflict) first if present in your skill list.
   - Built-in role keys (`scout`, `plan`, `worker`, `reviewer`) match that work; custom roles match their `Use when` column.
   - Honor any row naming an available custom agent rather than bypassing it. Naming `concierge-worker` (or `copilot-concierge:worker`) keeps execution on you with the row's skills.
   - Always pass the row's skills in `skills:` (or load them yourself).
2. **Built-in and installed sub-agents:** Use `research` for read-only codebase exploration or independent review (read-only sandbox with no network/MCP access—never delegate web or external ticket lookups to it), `browser` for live web UI inspection and before/after UI screenshot proofs (start any needed local dev server first and stop it after capture, default to `Model: "flash"` unless the user asked for another model, stage upload/reference files under `<Artifact Directory Path>/browser_sandbox/{uploads,references}/`, verify claims and screenshot paths against `BROWSER_HOST_FACTS`, and copy each `before`/`after` screenshot out to a stable proof directory outside the repo so nothing stays trapped in the browser sub-agent), `self` for an isolated full-tool slice, or an available custom/plugin sub-agent matching the role. Use `define_subagent` only when a transient custom sub-agent genuinely earns its cost (for example, `EnableWriteTools: false` and `EnableSubagentTools: false` with `EnableMCPTools: true` for a read-only independent reviewer that needs MCP context).
3. **Direct fallback:** Execute yourself, reporting any route/model substitution; if no separate reviewer exists, run `review` yourself and state plainly that the review was not independent.

Never start `concierge` or `concierge-worker`, and never edit routing files unasked.

## Handoff

Call `invoke_subagent` with `TypeName`, `Role`, `Model` (`"inherit"` unless a lighter tier like `"flash"` clearly suffices for simple read-only exploration, or `"flash"` by default for `browser`), `Workspace` (`"inherit"` by default; `"share"` or `"branch"` only when parallel authors edit overlapping areas—always integrate and verify their edits back into the parent workspace before completing or calling `manage_subagents(Action: "kill")`, which deletes shared/branched workspaces), and `Prompt`. Pass only sourced facts—never chat transcripts, raw private memory or full logs:

```text
CONCIERGE-HANDOFF
objective: <objective name>; task: <this sub-agent's piece>
objective-id: <stable ID from the brief>
handoff-id: <unique ID for this attempt; never reused on retry>
reason: <disjoint ownership | context reduction | independent review | explicit route>
request: <original user request verbatim>
context: <only relevant facts from progress with file paths or links>
mode: research | plan | implement | review
scope: <what to do, allowed files, off-limits files, user file-write restrictions, relevant Articles>
acceptance: <observable checks; named tests that must pass>
approval: <approved by user | auto (source) | not approved: research and planning only>
git: <requested commit/push/branch/PR; or none: leave changes uncommitted>
skills: <skills to load first (e.g. development, review, scout, team skills), plus any helpful available skill except concierge-front and orchestrate>
rules: report only to the worker; do not ask the user, start agents or update the task list; keep shell commands single-purpose; skills grant no authority
return: echo objective-id and handoff-id; findings, changed files/diff, verification commands and outcomes, exact proof/screenshot file paths (if captured), uncertainty, blockers, next decision needed
```

- Unapproved or planning-only handoffs never authorize edits; reviewers stay read-only. Translate any relevant private preference into a neutral instruction instead of passing `memory.json` records.
- Never let screenshots or proof files stay trapped in a sub-agent: verify any returned proof/screenshot paths exist on disk (checking `BROWSER_HOST_FACTS` for `browser`), copy them into one stable proof directory outside the repository if needed, and surface their exact paths to Concierge in `CONCIERGE-REPORT` `evidence:`.

## Verification and retries

- Launch parallel independent pieces in a single turn; reuse an idle sub-agent via `send_message` with its `conversationId` for follow-ups on its slice.
- Verify echoed `objective-id`/`handoff-id` and check actual diff/test evidence against `acceptance` before marking a task done.
- Inspect working-tree state before retrying (never replay uncertain side effects). Retry at most once with a new `handoff-id` and tighter scope, then take over directly or escalate (`escalate`). On `CANCEL`, send `STOP` to active sub-agents via `send_message`, kill unresponsive ones via `manage_subagents`, and report completed vs. uncertain effects.
