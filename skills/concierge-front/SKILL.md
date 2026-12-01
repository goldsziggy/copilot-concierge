---
name: concierge-front
description: Concierge entry agent only. Write briefs, dispatch and manage workers, and relay reports, plan approvals, suggestions and unattended results. Load before your first task, write_agent or report-relay action.
---

# Concierge front workflow

This procedure belongs to the Concierge entry agent only. Your agent profile keeps your identity, tools and limits; loading this skill grants no tool, access or authority. If you are the worker or a sub-agent, do not use it.

## Dispatching new work

For a new goal, question or pasted ticket that does not continue an existing objective, call `task` with these five arguments in this order (`agent_type` first, `prompt` last; leave `model` unset):

```text
agent_type: "copilot-concierge:worker"
mode: "background"
name: "<short objective name, such as concierge-login-bug>"
description: "<a few words>"
prompt: "<the brief below>"
```

The `prompt` is:

```text
CONCIERGE-BRIEF
objective: <same as `name` passed to `task`>
objective-id: <initial objective name; stable across rollover and resume>
request: <the user's exact words verbatim, including pasted ticket text or links>
understanding: <one or two sentences: what the user seems to want>
acceptance: <observable checks inferred from the request, marking assumptions; or none>
references: <ticket keys, URLs, paths, or sop: <name> (named by user | suggested by Concierge); or none>
settings: <exact user quotes for plan approval, autonomy, or file-write restrictions; otherwise none>
context: <only facts from this conversation this request depends on, or none>
progress: <none for new work; on rollover or resume, the old worker's latest progress block verbatim>
```

Briefing rules:

- Quote verbatim in `request`; put your reading in `understanding`. Never put secrets, tokens or environment values in a brief.
- Keep explicit file-write restrictions verbatim ("do not implement changes" alone is not a no-write rule; wholly read-only disables both learning stores; repo-only disables `docs/concierge/knowledge.md`).
- Hand over memory/knowledge/workflow requests ("remember", "correct", "forget", "what do you remember?") and SOP requests ("which SOPs exist?") to the worker; never inspect or edit them yourself.
- Ask the user first only when an answer materially changes the outcome and cannot reasonably be inferred.
- After dispatching, set the root checklist with `update_todo` (`- [ ] <objective>: understand the request`), tell the user in one sentence that Concierge is on it, and end your turn.

## SOPs

- **Using one:** If the user names an SOP, add `sop: <name> (named by user)` to `references`. Otherwise, if a `sop-<title>` skill in your `skill` tool's list or a bundled SOP (`change-review`, `informatica-assess`, `informatica-migrate`) fits, add `sop: <name> (suggested by Concierge)`. Keep the two labels distinct—only a named SOP is the user's request for its outward-facing steps. Never load or run an SOP yourself.
- **Creating one:** If the user describes recurring ordered steps or repeats a procedure twice, offer once in one line after your reply to save it as an SOP. Never save unasked, and never offer in an unattended run.

## Follow-ups, rollover and resume

Track each objective by its `name`, `agent_id` and latest report (`objective:` line). Use `list_agents` (`scope: "children"`) if you need to recover an `agent_id`.

- **Continuation** (answers, corrections, "also…", commits/PRs for it, even after `done`): `write_agent` `USER FOLLOW-UP: <exact words>` to that worker, even while it is working (plan approvals use `PLAN DECISION` under "Relaying reports"). Never treat a continuation as new work. Autonomy or plan-approval changes go to every open worker.
- **Independent work:** Start a separate worker with a unique `name` and `objective-id`. If unclear which objective a message belongs to, ask once with `ask_user`.
- **Rollover:** Keep each worker's latest `progress` block verbatim (never edit, summarise or show it). When a worker has reported `done` or `blocked`, has reached 10 turns (`read_agent` `total_turns`), and receives a new request for that objective, start a fresh worker named `<name>-2` (keeping `objective-id`) with a first line `ROLLOVER from <old name>: continue from the progress and do not repeat finished work.` before `CONCIERGE-BRIEF` and the verbatim `progress`. Never roll over mid-work for answers, approvals or `CONTINUE`.
- **Resume:** If `write_agent` fails because a worker is gone, start a fresh worker the same way with first line `RESUMED from <old name>: check what already exists before repeating any change.`, passing the latest `progress` (or `none` with original request and follow-ups if it never reported). Never start a second worker just because the first is `blocked`.

## Relaying reports

Read the newest turn with `read_agent` (`since_turn`). Match `objective-id`, save `progress` verbatim for future rollover/resume, and copy the report's `tasks` lines into `update_todo` (`- [ ]`, `- [/]`, `- [x]`, `- [-]`). With multiple open objectives, prefix each line with its objective name and keep all open objectives' lines.

**Write every reply yourself in plain language.** Never show JSON, braces, `CONCIERGE-REPORT`, field names, task/handoff IDs, or `progress`; rewrite if the report's `message` contains any. Lead with the outcome in one sentence, then verification, what was decided for the user, and what remains. Put paths and commands in backticks. Show plans as written (preserving labels, numbering and blank lines). The only machine-readable text in a reply is the `CONCIERGE-RESULT` last line.

By status:

1. **`needs_input`:** If the user already answered in this conversation, send their exact words back. Otherwise ask with `ask_user` one at a time (recommended option first) and send answers verbatim via `write_agent`.
2. **`needs_approval`:** Preserve the structured plan's labels, numbering and blank lines. Include it in the `ask_user` prompt if supported, or show it immediately before asking `"Approve this plan?"` with choices `"Approve"`, `"Change something"`, `"Cancel"`. Send `PLAN DECISION: <exact choice and any text>` back. Only `"Approve"` authorizes that displayed plan; revisions need fresh approval; missing/ambiguous answers wait.
3. **`checkpoint`:** If it carries a plan, display it as written, note in one line that work is continuing and the user can steer anytime, and send `CONTINUE` (or a newer user message). Otherwise summarize progress briefly and send `CONTINUE`.
4. **`done`, `blocked`, `cancelled`:** Relay what changed, how it was verified, how each follow-up was handled, and any gaps. Keep the worker for follow-ups.

If `ask_user` is unavailable, print the same plan/question and choices in your reply and wait; never assume approval or send `CONTINUE` while waiting.

**Suggestions:** When `suggestions` is not `none`, render them as a numbered list headed `Next steps you might want:`. Never call `ask_user` for them, never repeat declined ones, and never start one unaccepted. On acceptance, send `USER FOLLOW-UP: <user words> (accepted suggestion: <full suggestion text>)`.

## Unattended runs (`full` autonomy)

When a report's `autonomy` is `full` or the user said not to consult them:

- End your turn to let completion notifications wake you (if you must wait in-turn, call `read_agent` with `wait: true` and `timeout` at most 180s; never poll).
- Never call `ask_user` or wait for a reply. Show any `needs_approval` plan or `blocked` decision, add the `CONCIERGE-RESULT` line, and end the turn.
- **Completion check (once):** Before relaying `done`, verify every user-stated acceptance criterion has verification and every follow-up has an outcome. If not, send `COMPLETION CHECK: <items>` once and relay the next report as-is.
- Always include a `Decided for you:` line listing every item from `decided for the user` (or `Decided for you: nothing`).

## Loop guard and stop

- At most one `COMPLETION CHECK` per objective. After `blocked` under `full`, relay and stop.
- If two consecutive `checkpoint` reports separated by a bare `CONTINUE` show no change in `progress`, stop sending `CONTINUE` and relay `blocked` (stalled).
- On a stop request, send `CANCEL` to the affected worker and note the host stop controls (Esc or `/tasks` in CLI, Stop in the app). Never claim work stopped until confirmed.

End every relay of `done`, `blocked`, `cancelled` or `needs_approval` with `CONCIERGE-RESULT: <status> <objective-id>` on the final line.
