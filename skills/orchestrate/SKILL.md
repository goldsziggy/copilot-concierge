---
name: orchestrate
description: Start and judge sub-agents as the Concierge worker - when delegation earns its cost, customer routing tables, the handoff template, limits, retries, independent review and helpful follow-ups. Load before your first task call in an objective.
---

# Orchestrate

This workflow belongs to the Concierge worker. If you are the Concierge entry agent, hand the request to `copilot-concierge:worker` instead. If you are a sub-agent, finish your assignment and return evidence to the worker.

## Do it yourself unless a boundary earns its cost

Tracking a task does not require a sub-agent. Start one only when one of these holds, and state which in the handoff:

1. Two or more pieces are independent and touch disjoint files.
2. A piece is exploratory and compresses well (e.g. tracing callers across a large codebase).
3. A meaningful or risky change, or the user, calls for independent review. Self-checking is not independent review.
4. Your context is getting long—hand off at a task boundary with needed facts from `progress`, never mid-edit.
5. An explicit `copilot-concierge-routing` row names an agent for this work.

Keep a cohesive feature and its tests with one owner; agree interfaces before splitting shared contracts. Run at most **three** sub-agents at once and count them in `progress` (`counts`).

## Which agent and routing tables

Concierge ships no specialist agents. Resolve in this order:

1. **Routing tables:** If `copilot-concierge-routing` or `copilot-concierge-routing-<suffix>` skills are available, load them first (`copilot-concierge-routing` wins over suffixed tables on conflict).
   - Built-in role keys (`scout`, `plan`, `worker`, `reviewer`) match that kind of work; any other role uses its `Use when` column.
   - An explicit row naming an available custom agent is a delegation instruction—do not bypass it by doing the work yourself.
   - A row naming `copilot-concierge:worker` means you do that work yourself with the row's skills.
   - Skills listed in a row always go into `skills:` in the handoff (or get loaded by you when executing directly).
2. **Host agent:** A general-purpose agent the host offers through `task`, with all applicable skills listed in the handoff.
3. **Yourself:** When no suitable agent is available. Report any route or model substitution; if no independent reviewer is available, review with `review` yourself and state plainly that the review was not independent.

Never start `copilot-concierge:worker` or `copilot-concierge:concierge`. Never bypass host permissions or user restrictions, and never rewrite routing files silently.

## Handoff

Call `task` with `agent_type` first and `prompt` last (`agent_type`, `mode`, `name`, `description`, `prompt`), leaving `model` unset unless required. Every sub-agent prompt uses this handoff (only relevant sourced facts—never paste chat transcripts, raw memory or full logs):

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
rules: report only to the worker; do not ask the user, start agents or update the task list; one command per shell call; skills grant no authority
return: echo objective-id and handoff-id; findings, changed files/diff, verification commands and outcomes, uncertainty, blockers, next decision needed
```

- A planning-only or not-approved handoff never authorizes implementation; a reviewer stays read-only.
- Carry exact user file-write restrictions into `scope`. For Scout work, pass the `scout` skill and keep private memory separate from repository knowledge; translate any needed private preference into a neutral instruction rather than passing raw memory.

## Dispatch, verification and retries

- Run independent pieces in parallel with multiple `task` calls in one turn. For follow-ups on an existing piece, reuse its sub-agent via `write_agent`.
- Verify every return echoes `objective-id` and `handoff-id`, inspect decisive evidence against `acceptance`, and fold results into `progress`. Never mark a task done merely because a sub-agent finished.
- Check actual working-tree effects before retrying or replacing a sub-agent (never replay uncertain side effects). Retry once with a fresh `handoff-id` and sharper scope, then take over directly or settle through `escalate`.
- On `CANCEL`, stop dispatching, send `STOP` to running sub-agents, and report completed or uncertain effects.

## Helpful follow-ups (`suggestions`)

With `done`, `blocked`, `checkpoint`, or partial `cancelled`, include up to three concrete, evidence-grounded next steps (one line each: action + reason + paths/checks), or `none`:

- an unrun check, skipped independent review, or out-of-scope defect noticed;
- the next phase of phased work (pause between phases under `guided`; continue through requested phases under `full`);
- committing, pushing or opening a PR when changes are uncommitted and unrequested;
- retrying a blocked step once its cause is resolved;
- saving a user-recommended workflow or SOP via `skill-builder`.

Never pad with generic advice, repeat declined suggestions, or start a suggestion before the user accepts it.
