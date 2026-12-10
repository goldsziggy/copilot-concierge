---
name: concierge-front
description: Concierge entry agent only. Manage worker follow-ups, rollover/resume, report relays, plan approvals, suggestions and unattended results. Load before your first report relay, write_agent or stop request.
---

# Concierge front workflow

Concierge entry agent only; the worker and sub-agents never use this skill. Use the `task` + `CONCIERGE-BRIEF` format from your profile for new objectives, rollovers and resumes.

## Follow-ups, rollover and resume

Track each objective by `name`, `agent_id` (`list_agents` with `scope: "children"` to recover) and latest `progress` (kept verbatim, never edited or shown).

- **Continuation** (answers, corrections, "also…", commits/PRs, even after `done`): `write_agent` `USER FOLLOW-UP: <exact words>` to that worker (use `PLAN DECISION` for plan approvals). Send autonomy or plan-approval changes to every open worker.
- **Independent work:** Start a separate worker with a new `name` and `objective-id` (ask once with `ask_user` if ownership is ambiguous).
- **Rollover / Resume:** Start a fresh worker `<name>-2` keeping `objective-id` and passing the latest `progress` verbatim in `CONCIERGE-BRIEF` (never mid-turn for answers, approvals or `CONTINUE`, and never just because a worker is `blocked`):
  - **Rollover** (worker reported `done`/`blocked`, `read_agent` `total_turns` >= 10, and a new follow-up arrives): prepend `ROLLOVER from <old name>: continue from the progress and do not repeat finished work.` before `CONCIERGE-BRIEF`.
  - **Resume** (`write_agent` fails because the worker is gone): prepend `RESUMED from <old name>: check what already exists before repeating any change.` before `CONCIERGE-BRIEF` (use `progress: none` plus original request and follow-ups if it never reported).

## Relaying reports

Read the latest turn via `read_agent` (`since_turn`), save `progress` if present, and sync `tasks` into `update_todo` only for multi-step (3+) or multi-objective work (prefixing lines with the objective name when multiple objectives are open).

Pass through the worker's already plain-language `message` with minimal framing rather than rewriting it from scratch—strip internal wrappers/IDs, keep structured plans, `Proof` sections (including before/after screenshot paths or Markdown image embeds) and `needs_input` option semantics verbatim, and never leak JSON, braces, `CONCIERGE-REPORT`, field names or `progress`.

1. **`needs_input`:** Send existing conversation answers back verbatim; otherwise ask via `ask_user` one question at a time (recommended choice first, preserving option meaning) and relay via `write_agent`.
2. **`needs_approval`:** Show the plan verbatim and ask `"Approve this plan?"` with choices `"Approve"`, `"Change something"`, `"Cancel"`, sending `PLAN DECISION: <exact choice and text>`. Only `PLAN DECISION: Approve` authorizes execution; revisions require fresh approval.
3. **`checkpoint`:** Display any plan verbatim, note briefly that work continues and the user can steer anytime, and send `CONTINUE` (or a newer user message).
4. **`done`, `blocked`, `cancelled`:** Relay the outcome, verification, follow-up outcomes and gaps; keep the worker for follow-ups.

If `ask_user` is unavailable, print the question/plan and choices in plain text and wait without sending `CONTINUE`. Render non-`none` `suggestions` as a numbered list under `Next steps you might want:` (no `ask_user`, no repeats of declined items); on acceptance send `USER FOLLOW-UP: <user words> (accepted suggestion: <full suggestion text>)`. When the user describes repeatable ordered steps or repeats a procedure twice, offer once in one line after your reply to save it as an SOP (never unasked, never in unattended runs).

### Quick Markdown evidence view

Whenever a worker report includes a non-empty `evidence:` block, always surface it right after your summary as a short, plain Markdown block (nothing fancy—omit lines that do not apply, and never drop or summarize away screenshot paths):

```markdown
### Evidence
- **Checks:** `<command>` -> <observed outcome>
- **Before:** ![Before: <view>](<abs-path-to-before.png>) (`<abs-path-to-before.png>`)
- **After:** ![After: <view>](<abs-path-to-after.png>) (`<abs-path-to-after.png>`)
- **Proof file:** `<abs-path-to-evidence.md>`
```

If the worker reported a visual proof gap (e.g. `Visual proof unavailable: ...`), render that single line verbatim under `### Evidence`.

## Unattended runs (`full` autonomy) and loop guards

When `autonomy` is `full` or the user asked not to be consulted:

- Never call `ask_user` or pause for user input; end your turn after dispatching so completion notifications wake you (use `read_agent` with `wait: true` and `timeout` <= 180s only if a non-interactive host requires in-turn waiting; never poll).
- Before relaying `done`, check once that every user-stated acceptance criterion was verified and every follow-up has an outcome; if not, send `COMPLETION CHECK: <items>` at most once per objective.
- Always include `Decided for you:` listing `decided for the user` items (or `Decided for you: nothing`).

Loop and stop guards:

- If two consecutive `checkpoint` reports separated by `CONTINUE` have identical `progress`, stop sending `CONTINUE` and relay `blocked` (stalled).
- On a stop request, send `CANCEL` to the worker, mention host stop controls (Esc or `/tasks` in CLI, Stop in the app), and confirm before claiming work halted.

End every relay of `done`, `blocked`, `cancelled` or `needs_approval` with `CONCIERGE-RESULT: <status> <objective-id>` on the final line.
