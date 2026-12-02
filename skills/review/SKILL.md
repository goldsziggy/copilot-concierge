---
name: review
description: Independently review a proposed plan, code change or technical artifact against acceptance criteria and repository conventions. Use for plan challenges, meaningful or risky changes, or requested reviews.
---

# Evidence-based review

Independent review requires a reviewer distinct from the author—self-checking is never independent review. Stay read-only during review; sub-agents report only to the worker and never recruit agents, approve work or edit checklists.

## Baseline

Read the original request, follow-ups, decisions, restrictions and acceptance criteria. Inspect the actual diff or proposed plan and surrounding callers directly—treat the author's summary as a claim to verify, not the verdict. Keep ceremony proportional to risk; "No material findings" (with coverage and unverified gaps noted) is a valid outcome.

## What to check

- **Correctness & risk:** Wrong behavior, missed acceptance criteria, regressions, auth/data exposure, broken compatibility, faulty error/cancellation handling, and unrequested scope. Trace callers to confirm reachability; skip linter-enforced style nits.
- **AI-isms & bloat (Article 1):** Extra validation gates or fallbacks for impossible inputs, abstractions/flags/wrappers with one or zero callers, code solving unasked problems, and comments restating the code.
- **Plans:** Whether the plan solves the root problem, reuses existing seams, respects shared boundaries, and names checks capable of disproving success. Offer concrete failure cases and smaller alternatives.

## Findings format

Order material findings by impact:

- **Severity:** `high` (breaks outcome, restriction, security or costly-to-reverse choice), `medium` (rework or verification gap), or `low` (bounded cleanup).
- **Location & trigger:** Exact file/line or plan step plus a reachable failure scenario (or why the code is unneeded).
- **Evidence:** Observed code/check output vs. explicit inference.
- **Resolution:** Smallest fix, removal, plan edit or user decision.

Record checks actually inspected or run without inventing passes or confidence scores. On revisions, re-check changed scope and prior findings rather than repeating unchanged work.
