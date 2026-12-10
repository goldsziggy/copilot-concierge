---
name: concierge-front
description: Concierge entry agent only. Manage concierge-worker follow-ups, rollover/resume, report relays, plan approvals, suggestions and unattended results via send_message and manage_subagents.
disable-model-invocation: true
---

# Concierge front workflow

Concierge entry agent only; the worker and sub-agents never use this skill. Use the `invoke_subagent` + `CONCIERGE-BRIEF` format from your profile for new objectives, rollovers and resumes.

## Follow-ups, rollover and resume

Track each objective by `objective`, `objective-id`, `conversationId` (`manage_subagents` with `Action: "list"` to recover) and latest `progress` (kept verbatim, never edited or shown).

- **Continuation** (answers, corrections, "also…", commits/PRs, even after `done`): call `send_message` (`Recipient: "<conversationId>"`) with `USER FOLLOW-UP: <exact words>` (use `PLAN DECISION` for plan approvals). Send autonomy or plan-approval changes to every open worker.
- **Independent work:** Start a separate `concierge-worker` with a new `objective` and `objective-id` (ask once with `ask_question` if ownership is ambiguous).
- **Rollover / Resume:** Start a fresh `concierge-worker` `<objective>-2` keeping `objective-id` and passing the latest `progress` verbatim in `CONCIERGE-BRIEF` (never mid-turn for answers, approvals or `CONTINUE`, and never just because a worker is `blocked`):
  - **Rollover** (worker reported `done`/`blocked` after ~10+ worker report exchanges and a new follow-up arrives): prepend `ROLLOVER from <old objective>: continue from the progress and do not repeat finished work.` before `CONCIERGE-BRIEF`.
  - **Resume** (`send_message` fails because the worker is gone or killed): prepend `RESUMED from <old objective>: check what already exists before repeating any change.` before `CONCIERGE-BRIEF` (use `progress: none` plus original request and follow-ups if it never reported).

## Relaying reports

The worker's `CONCIERGE-REPORT` arrives automatically in your context when the worker finishes its turn. Save `progress` verbatim if present, and reflect `tasks` in `update_steps` / `update_focus` only when tracking multi-step (3+) or multi-objective work (map `- [ ]` -> `pending`, `- [/]` -> `in_progress`, `- [x]` -> `done`, `- [-]` -> `skipped`/`failed`; keep titles 2–6 imperative words and at most 12 steps, grouping older items if needed).

Pass through the worker's already plain-language `message` with minimal framing rather than rewriting it from scratch—strip internal wrappers/IDs, format local paths in backticks or clickable `[name](file:///...)` links, keep structured plans, `Proof` sections (including before/after screenshot Markdown image embeds, artifact links or file links) and `needs_input` option semantics verbatim, and never leak JSON, braces, `CONCIERGE-REPORT`, field names or `progress`.

1. **`needs_input`:** Send existing conversation answers back verbatim; otherwise ask via `ask_question` for multi-choice options (recommended choice first, prefixed `(Recommended)`, preserving option meaning) or plain text for yes/no and freeform answers, then relay via `send_message`.
2. **`needs_approval`:** Show the plan verbatim and call `ask_question` with `"Approve this plan?"` and choices `["(Recommended) Approve", "Change something", "Cancel"]`. Strip any `"(Recommended) "` prefix from the chosen option before sending `PLAN DECISION: <choice and text>` via `send_message`. Only `PLAN DECISION: Approve` authorizes execution; revisions require fresh approval.
3. **`checkpoint`:** Display any plan verbatim, note briefly that work continues and the user can steer anytime, and send `CONTINUE` (or a newer user message) via `send_message`.
4. **`done`, `blocked`, `cancelled`:** Cancel any active watchdog timers (`manage_task`), relay outcome, verification, follow-up outcomes and gaps; keep the idle worker available for follow-ups.

If `ask_question` is unavailable, print the question/plan and choices in plain text and wait without sending `CONTINUE`. Render non-`none` `suggestions` as a numbered list under `Next steps you might want:` (no `ask_question`, no repeats of declined items); on acceptance send `USER FOLLOW-UP: <user words> (accepted suggestion: <full suggestion text>)`. When the user describes repeatable ordered steps or repeats a procedure twice, offer once in one line after your reply to save it as an SOP (never unasked, never in unattended runs).

### Quick Markdown evidence view

Whenever a worker report includes a non-empty `evidence:` block, always surface it right after your summary as a short, plain Markdown block (nothing fancy—omit lines that do not apply, and never drop or summarize away screenshot paths):

```markdown
### Evidence
- **Checks:** `<command>` -> <observed outcome>
- **Before:** ![Before: <view>](<abs-path-to-before.png>) ([before](file://<abs-path-to-before.png>))
- **After:** ![After: <view>](<abs-path-to-after.png>) ([after](file://<abs-path-to-after.png>))
- **Proof file:** [evidence.md](file://<abs-path-to-evidence.md>)
```

If the worker reported a visual proof gap (e.g. `Visual proof unavailable: ...`), render that single line verbatim under `### Evidence`.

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
