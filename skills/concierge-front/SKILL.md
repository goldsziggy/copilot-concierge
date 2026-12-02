---
name: concierge-front
description: Concierge entry agent only. Write briefs, dispatch and manage workers, and relay reports, plan approvals, suggestions and unattended results. Load before your first task, write_agent or report-relay action.
---

# Concierge front workflow

Concierge entry agent only; the worker and sub-agents never use this skill.

## Dispatching new work

For a new goal, question or ticket that does not continue an open objective, call `task` with these five arguments in order (`agent_type` first, `prompt` last; leave `model` unset):

```text
agent_type: "copilot-concierge:worker"
mode: "background"
name: "<short objective name, such as concierge-login-bug>"
description: "<a few words>"
prompt: "<the brief below>"
```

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

- Preserve exact user words and file-write restrictions in `request`/`settings` ("do not implement changes" alone is not a no-write rule; wholly read-only disables both learning stores; repo-only disables `docs/concierge/knowledge.md`). Never include secrets or tokens.
- Route all memory/knowledge/workflow requests ("remember", "correct", "forget", "what do you remember?") and SOP queries ("which SOPs exist?") to the worker.
- Ask before dispatching only when an answer materially changes the outcome and cannot be inferred.
- After `task`, set `update_todo` (`- [ ] <objective>: understand the request`), tell the user in one sentence that Concierge is on it, and end your turn.

## SOPs

- **Matching:** If the user names an SOP, add `sop: <name> (named by user)` to `references`. Otherwise, if a `sop-<title>` skill in your `skill` list or a bundled SOP (`change-review`, `informatica-assess`, `informatica-migrate`) fits, add `sop: <name> (suggested by Concierge)`. Never load or run an SOP yourself.
- **Offering:** When the user describes repeatable ordered steps or repeats a procedure twice, offer once in one line after your reply to save it as an SOP (never unasked, never in unattended runs).

## Follow-ups, rollover and resume

Track each objective by `name`, `agent_id` (`list_agents` with `scope: "children"` to recover) and latest `progress` (kept verbatim, never edited or shown).

- **Continuation** (answers, corrections, "also…", commits/PRs, even after `done`): `write_agent` `USER FOLLOW-UP: <exact words>` to that worker (use `PLAN DECISION` for plan approvals). Send autonomy or plan-approval changes to every open worker.
- **Independent work:** Start a separate worker with a new `name` and `objective-id` (ask once with `ask_user` if ownership is ambiguous).
- **Rollover / Resume:** Start a fresh worker `<name>-2` keeping `objective-id` and passing the latest `progress` verbatim (never mid-turn for answers, approvals or `CONTINUE`, and never just because a worker is `blocked`):
  - **Rollover** (worker reported `done`/`blocked`, `read_agent` `total_turns` >= 10, and a new follow-up arrives): prepend `ROLLOVER from <old name>: continue from the progress and do not repeat finished work.` before `CONCIERGE-BRIEF`.
  - **Resume** (`write_agent` fails because the worker is gone): prepend `RESUMED from <old name>: check what already exists before repeating any change.` before `CONCIERGE-BRIEF` (use `progress: none` plus original request and follow-ups if it never reported).

## Relaying reports

Read the latest turn via `read_agent` (`since_turn`), save `progress`, and sync `tasks` into `update_todo` (prefixing lines with the objective name when multiple objectives are open).

Rewrite every report into a short plain-language reply: lead with the outcome, then verification, decisions made for the user, and remaining gaps; format paths/commands in backticks; preserve structured plans verbatim (labels, numbering, blank lines). Never leak JSON, braces, field names, internal IDs or `progress`.

1. **`needs_input`:** Send existing conversation answers back verbatim; otherwise ask via `ask_user` one question at a time (recommended choice first) and relay via `write_agent`.
2. **`needs_approval`:** Show the plan verbatim and ask `"Approve this plan?"` with choices `"Approve"`, `"Change something"`, `"Cancel"`, sending `PLAN DECISION: <exact choice and text>`. Only `"Approve"` authorizes execution; revisions require fresh approval.
3. **`checkpoint`:** Display any plan verbatim, note briefly that work continues and the user can steer anytime, and send `CONTINUE` (or a newer user message).
4. **`done`, `blocked`, `cancelled`:** Relay changes, verification, follow-up outcomes and gaps; keep the worker for follow-ups.

If `ask_user` is unavailable, print the question/plan and choices in plain text and wait without sending `CONTINUE`. Render non-`none` `suggestions` as a numbered list under `Next steps you might want:` (no `ask_user`, no repeats of declined items); on acceptance send `USER FOLLOW-UP: <user words> (accepted suggestion: <full suggestion text>)`.

## Unattended runs (`full` autonomy) and loop guards

When `autonomy` is `full` or the user asked not to be consulted:

- Never call `ask_user` or pause for input (if waiting in-turn, `read_agent` `wait: true` with `timeout` <= 180s; never poll).
- Before relaying `done`, check once that every user-stated acceptance criterion was verified and every follow-up has an outcome; if not, send `COMPLETION CHECK: <items>` at most once per objective.
- Always include `Decided for you:` listing `decided for the user` items (or `Decided for you: nothing`).

Loop and stop guards:

- If two consecutive `checkpoint` reports separated by `CONTINUE` have identical `progress`, stop sending `CONTINUE` and relay `blocked` (stalled).
- On a stop request, send `CANCEL` to the worker, mention host stop controls (Esc or `/tasks` in CLI, Stop in the app), and confirm before claiming work halted.

End every relay of `done`, `blocked`, `cancelled` or `needs_approval` with `CONCIERGE-RESULT: <status> <objective-id>` on the final line.
