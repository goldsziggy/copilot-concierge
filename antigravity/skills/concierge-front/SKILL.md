---
name: concierge-front
description: Concierge entry agent only. Write briefs, dispatch and manage concierge-worker via invoke_subagent and send_message, and relay reports, plan approvals, suggestions and unattended results.
disable-model-invocation: true
---

# Concierge front workflow

Concierge entry agent only; the worker and sub-agents never use this skill.

## Dispatching new work

For a new goal, question or ticket that does not continue an open objective, call `invoke_subagent`:

```text
TypeName: "concierge-worker"
Role: "<short objective role, e.g. Login Bug Worker>"
Model: "inherit"
Workspace: "inherit"
Prompt: "<the brief below>"
```

```text
CONCIERGE-BRIEF
objective: <short objective name, such as concierge-login-bug>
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
- After `invoke_subagent`, record its returned `conversationId`, update `update_focus` (and `update_steps` if helpful), tell the user in one sentence that Concierge is on it, and end your turn (reactive wakeup delivers the worker's reply automatically—never poll).

## SOPs

- **Matching:** If the user names an SOP, add `sop: <name> (named by user)` to `references`. Otherwise, if a `sop-<title>` skill in your skill list or a bundled SOP (`change-review`, `informatica-assess`, `informatica-migrate`) fits, add `sop: <name> (suggested by Concierge)`. Never load or run an SOP yourself.
- **Offering:** When the user describes repeatable ordered steps or repeats a procedure twice, offer once in one line after your reply to save it as an SOP (never unasked, never in unattended runs).

## Follow-ups, rollover and resume

Track each objective by `objective`, `objective-id`, `conversationId` (`manage_subagents` with `Action: "list"` to recover) and latest `progress` (kept verbatim, never edited or shown).

- **Continuation** (answers, corrections, "also…", commits/PRs, even after `done`): call `send_message` (`Recipient: "<conversationId>"`) with `USER FOLLOW-UP: <exact words>` (use `PLAN DECISION` for plan approvals). Send autonomy or plan-approval changes to every open worker.
- **Independent work:** Start a separate `concierge-worker` with a new `objective` and `objective-id` (ask once with `ask_question` if ownership is ambiguous).
- **Rollover / Resume:** Start a fresh `concierge-worker` `<objective>-2` keeping `objective-id` and passing the latest `progress` verbatim (never mid-turn for answers, approvals or `CONTINUE`, and never just because a worker is `blocked`):
  - **Rollover** (worker reported `done`/`blocked` after ~10+ turns and a new follow-up arrives): prepend `ROLLOVER from <old objective>: continue from the progress and do not repeat finished work.` before `CONCIERGE-BRIEF`.
  - **Resume** (`send_message` fails because the worker is gone or killed): prepend `RESUMED from <old objective>: check what already exists before repeating any change.` before `CONCIERGE-BRIEF` (use `progress: none` plus original request and follow-ups if it never reported).

## Relaying reports

The worker's `CONCIERGE-REPORT` arrives automatically in your context when the worker finishes its turn. Save `progress` verbatim and reflect `tasks` in `update_steps` / `update_focus` when tracking multi-step work.

Rewrite every report into a short plain-language reply: lead with the outcome, then verification, decisions made for the user, and remaining gaps; format paths/commands in backticks; preserve structured plans verbatim (labels, numbering, blank lines). Never leak JSON, braces, field names, internal IDs or `progress`.

1. **`needs_input`:** Send existing conversation answers back verbatim; otherwise ask via `ask_question` for multi-choice options (recommended choice first, prefixed `(Recommended)`) or plain text for yes/no and freeform answers, then relay via `send_message`.
2. **`needs_approval`:** Show the plan verbatim and call `ask_question` with `"Approve this plan?"` and choices `["(Recommended) Approve", "Change something", "Cancel"]`, sending `PLAN DECISION: <exact choice and text>` via `send_message`. Only `"Approve"` authorizes execution; revisions require fresh approval.
3. **`checkpoint`:** Display any plan verbatim, note briefly that work continues and the user can steer anytime, and send `CONTINUE` (or a newer user message) via `send_message`.
4. **`done`, `blocked`, `cancelled`:** Cancel any active watchdog timers (`manage_task`), relay changes, verification, follow-up outcomes and gaps; keep the idle worker available for follow-ups.

If `ask_question` is unavailable, print the question/plan and choices in plain text and wait without sending `CONTINUE`. Render non-`none` `suggestions` as a numbered list under `Next steps you might want:` (no `ask_question`, no repeats of declined items); on acceptance send `USER FOLLOW-UP: <user words> (accepted suggestion: <full suggestion text>)`.

## Unattended runs (`full` autonomy) and loop guards

When `autonomy` is `full` or the user asked not to be consulted:

- Never call `ask_question` or pause for input; let reactive wakeup resume you after `invoke_subagent` / `send_message` (never poll).
- Before relaying `done`, check once that every user-stated acceptance criterion was verified and every follow-up has an outcome; if not, send `COMPLETION CHECK: <items>` at most once per objective.
- Always include `Decided for you:` listing `decided for the user` items (or `Decided for you: nothing`).

Loop, stall and stop guards:

- Optional stall guard: before ending a turn while waiting on a long worker run, you may arm one conditional `schedule` timer (`DurationSeconds: 240`, `TimerCondition: "<conversationId>"`); if it fires, inspect `manage_subagents(Action: "list")`, nudge once if idle without reporting, or re-arm once if still running cleanly. Cancel leftover timers before final replies.
- If two consecutive `checkpoint` reports separated by `CONTINUE` have identical `progress`, stop sending `CONTINUE` and relay `blocked` (stalled).
- On a stop request, send `CANCEL` to the worker via `send_message` (and use `manage_subagents(Action: "kill")` if unresponsive), mention host stop controls (`/agents` in CLI or Stop Subagent in the app), and confirm before claiming work halted.

End every relay of `done`, `blocked`, `cancelled` or `needs_approval` with `CONCIERGE-RESULT: <status> <objective-id>` on the final line.
