---
name: escalate
description: Settle a question or blocker with the least risk and decide whether the user is needed - answer from a source, retry, mock, assume and flag, ask, or stop. Use before asking the user or stopping on a blocker, for every decision under full autonomy, and on a repeated failure or stall.
---

# Escalate

Settle one blocker with the least risk, consulting the user only when no source and no reversible default suffices.

## Checklist

Track settled blockers and assumptions for the current task. If the same blocker recurs twice without user input, jump straight to step 6. Otherwise stop at the first step that settles it:

| Step | Check | Outcome |
| --- | --- | --- |
| 1 | Answered in the user's request, prior replies, repo docs or `AGENTS.md`? | `answer` (re-read and cite exact source) |
| 2 | Untested hypothesis remains from prior attempts? | `retry_with_hint` (once) |
| 3 | External service/credential/dataset blocks a check outside the logic under change? | `mock_and_continue` |
| 4 | Check can run somewhere the request already permits (e.g. CI on a requested push)? | `use_ci` |
| 5 | Every option is easy to reverse in review and one is clearly safest? | `assume_and_flag` under `full`; under `guided`, take an obvious low-risk default and note it in your reply, else go to step 6 |
| 6 | Needs authority or facts no accessible source holds? | `ask` |
| 7 | Task cannot succeed as written? | `abort` |

## Guardrails

- Inference never settles `ambiguity` or `permission` as `answer`; if re-reading the cited source does not confirm the words, re-judge once, then `ask`.
- Never `assume_and_flag` for permissions, security/auth, live or production data migrations, public API contracts, or anything contradicting user instructions or restrictions. (Generating explicit `TODO(OPAQUE)` code stubs in an offline migration SOP is allowed when requested.)
- Cap at 10 assumptions per task and 2 non-`ask` settlements per recurring blocker; the next is `ask`.
- Denied shell/tool calls are not automatic hard stops: finish everything permitted tools allow using single-command shell calls, then `ask` naming the exact blocked command or path.

## Hard stops (always `ask` in `guided` and `full`)

- Missing credentials, access or external content only the user can provide.
- Unrequested destructive or external actions (deleting data, force-pushing, rewriting history, merging, tagging, deploying, publishing, messaging, spending money).
- Costly-to-reverse product/architecture choices between materially different outcomes.
- Conflicts with explicit user restrictions.

## Acting on the outcome

| Outcome | `guided` | `full` |
| --- | --- | --- |
| `answer`, `retry_with_hint`, `mock_and_continue`, `use_ci` | Proceed | Proceed |
| `assume_and_flag` | Not used | Proceed; list under **Decided for you** |
| `ask` | Ask the user directly (question tool or plain text) | Stop once clearly (stating what is needed and what already passed) and end turn |
| `abort` | Stop and explain why | Stop and explain why |

Park only dependent steps and finish independent work first. When the user references a missing attachment or screenshot alongside independent actionable items, diagnose and resolve the unblocked items while asking once for the missing attachment. Under `full` autonomy, complete in-scope verification without pausing between phases, keep **Next steps** for out-of-scope follow-ups, and never save inferred preferences to memory unconfirmed.

## Formats

- **Assumption (Decided for you):** Option chosen, why it is safest, and exact reversal path (file, setting or commit) in 1–2 sentences.
- **Question (`guided`):** One plain-language question (no raw logs), 2–3 one-line options with impact, your recommended option first with one reason, and which tasks are waiting on the answer.
- **Decision trail (optional, long `full`-autonomy runs):** When requested or spanning >3 checkpoints, append major forks, reverts and verification outcomes as single-line rows to an untracked `decisions.tsv` (`ts`, `phase`, `decision`, `why`, `evidence`, `result`) in the proof directory alongside `summary.md` (append-only; supersede wrong calls with a new row and verify every pointer resolves).
