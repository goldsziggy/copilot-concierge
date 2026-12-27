---
name: review
description: Independently review a proposed plan, code change or technical artifact against acceptance criteria and repository conventions. Use for plan challenges, meaningful or risky changes, or requested reviews.
---

# Evidence-based review

Review independently—self-checking is never independent review. Stay read-only; sub-agents report only to the root agent and never recruit, approve work or edit checklists.

## Baseline

Read the request, decisions, restrictions and acceptance criteria. Inspect the diff/plan and callers directly—treat summaries as claims to verify. Use `constitution`'s summary table unless contested. Keep ceremony proportional; "No material findings" (with coverage and gaps) is valid.

## What to check

- **Correctness & risk:** Wrong behavior, missed acceptance criteria, regressions, auth/data exposure, broken compatibility, error/cancellation bugs, and scope outside the request/plan. Trace callers; skip style nits.
- **Blast radius & certainty ladder:** For risky diffs or `"what could this break?"` checks, name the single load-bearing safety assumption and push proof as far as cheap (`asserted` -> `file:line` -> `traced unreachable` -> `proved by running code/test` -> `reproduced live`), stating where proof stopped (on multi-file repos, `scout`'s `repomap.mjs blast <file>` lists direct/transitive local importers and git co-change neighbors in one call; verify dynamic callers directly).
- **Adversarial review:** When stress-testing or interrogating a high-risk change, try to break it against intent; keep findings backed by a concrete failure path or failing repro command/test, and drop speculative style nits.
- **AI-isms & bloat (Article 1):** Guards/fallbacks for impossible internal inputs (keep external boundary validation; note missing tests under verification rather than flagging planned steps as out of scope), single-caller wrappers/flags, unasked code, and restating comments.
- **Plans:** Root-cause fit, existing seams, shared boundaries, checks able to disprove success, concrete failure cases and smaller alternatives.

## Findings format

Order material findings by impact:

- **Severity:** `high` (breaks outcome, restriction, security or costly choice), `medium` (rework or test gap), `low` (bounded cleanup).
- **Location & trigger:** File/line or plan step and reachable failure (or why unneeded).
- **Evidence:** Observed code/check output vs. inference.
- **Resolution:** Smallest fix, removal, plan edit or user decision.

List checks run and unavailable external checks/tickets as unverified gaps—never invent passes or load `escalate` just for review gaps. Keep output compact (Article 10): no duplicate summary tables; when writing an artifact, reply with verdict, artifact link, one-line headlines and next steps (unless an SOP requires inline output). On revisions, re-check changed scope and prior findings only.
