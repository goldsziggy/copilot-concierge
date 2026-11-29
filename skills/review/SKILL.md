---
name: review
description: Independently review a proposed plan, code change or technical artifact against acceptance criteria and repository conventions. Use for plan challenges, meaningful or risky changes, or requested reviews.
---

# Evidence-based review

Your agent profile controls identity, tools, model and delegation; loading this skill grants no authority. When independent review is required, a different reviewer inspects the author's work—self-checking is never independent review. Stay read-only during a review assignment; a sub-agent never recruits agents, approves work or edits parent tasks.

## Establish an independent baseline

Read the original request, ordered follow-ups, accepted decisions, constraints and acceptance criteria. Verify the actual scope under review—repository/ref, base and target or working-tree diff, relevant surrounding callers, or the proposed plan and its cited files. Treat the author's summary as evidence to verify, not as the verdict.

Keep review proportional: a small, clear change does not need ceremony, and review is not an objection quota or a new approval gate.

## Review what can fail

- **Code changes:** Prioritize wrong behavior, missing acceptance criteria, regressions, authorization or data exposure, broken compatibility, bad failure/cancellation handling, and unrequested scope. Trace callers to prove reachability; skip style points already enforced by linters.
- **Plans:** Check whether the plan solves the real problem, reuses existing seams, handles API/UI/shared-file boundaries cleanly, and names checks capable of disproving its success claim. Challenge material assumptions with concrete failure cases and smaller alternatives.

## Return actionable findings

For each material finding, report:

- **Severity:** `high` (threatens outcome, constraint or costly/irreversible choice), `medium` (meaningful rework or verification gap), or `low` (bounded improvement). Severity describes impact, not certainty or permission.
- **Location & trigger:** exact file/line or plan step, plus a concrete reachable failure scenario.
- **Evidence:** observed code/test output or an explicit unverified inference—separate supported defects from preferences or open questions.
- **Resolution:** smallest fix, plan adjustment, check or user decision.

Prioritize by impact. Record which checks actually ran (reusing valid passing checks without inventing passes or confidence scores). On a revised plan or change, focus on changed decisions and unresolved findings instead of repeating unchanged checks.

"No material findings" is a valid result: state what was covered and what remains unverified. Return findings to the worker without editing files, approving/merging on the user's behalf, or opening a fix loop yourself.
