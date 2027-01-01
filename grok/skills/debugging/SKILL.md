---
name: debugging
description: Reproduce and isolate a fault using competing hypotheses, targeted evidence and a minimal verified fix. Use whenever investigating why a test or feature fails with an unknown root cause, multi-file/async/state bugs, intermittent failures, unexpected outputs, or regressions before speculative edits.
---

# Debugging

Diagnosis-only requests stay read-only (aside from allowed learning). Never guess a fix before tracing evidence to the root cause (Article 5).

## 1. Reproduce and bound

1. State expected vs. observed behavior, affected scope, inputs and environment; separate user reports from reproduced evidence.
2. Preserve existing working-tree edits. Reduce the fault to the smallest safe reproducer with synthetic or redacted data, recording the exact command and output.
3. For intermittent or non-reproducible faults, compare passing vs. failing cases, bound frequency when measurable, and note that a single passing run never proves a fix.

## 2. Test competing hypotheses

- List two or three plausible causes; for each, name supporting evidence, a disconfirming check and the cheapest safe test that separates them.
- Trace data and state across boundaries (UI, API, validation, storage, async jobs) or diff against a known-good baseline.
- Change one variable at a time, re-running the reproducer after each check and reverting changes from refuted hypotheses. Never replay an interrupted external side effect until its state is known, and never log secrets.

## 3. Minimal fix and regression check

- Once evidence isolates where the system first went wrong, apply the smallest coherent fix within approved scope (ask via `escalate` if fixing requires expanded scope or dependency changes).
- Add a regression test that fails before the fix and passes after, then run verification in `development` order (repeating intermittent reproducers and reporting run counts). Request independent `review` via `orchestrate` when warranted.

## 4. Report

State expected vs. observed behavior, hypotheses tested and evidence that ruled alternatives out, changed files (or diagnosis-only), exact checks run, and remaining uncertainty.
