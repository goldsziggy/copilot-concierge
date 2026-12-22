# Informatica migrate

Use when: the user wants to migrate an Informatica XML directory to a target platform (Snowflake by default) with sample parity verification and an updated interactive HTML explorer report.

You own the migrated target code, sample parity harness and updated HTML report. Do not hard-stop on low confidence, missing externals or incomplete samples: log explicit assumptions, isolate missing external code behind `TODO(OPAQUE)` stubs, verify against provided samples, and report remaining gaps plainly (Article 6).

## Steps

1. Run or reuse assessment: reuse an existing assessment HTML report only when it is up-to-date—specifically, `scripts/build-informatica-report.mjs --validate <report.html> --stage assess` passes and every inventoried source XML, parameter, and sample file exists on disk with `mtime <= report.mtime`—and load its `#report-data` JSON via `scripts/build-informatica-report.mjs --extract <report.html>` (sibling to `procedures/` in `sops`, Article 9) without loading the HTML template into context. Otherwise, Run the `informatica-assess` SOP first and record the resulting report path.
2. Plan target constructs (`plan`): target the requested platform, defaulting to Snowflake (set-based SQL/CTEs, `QUALIFY`, window functions, `MERGE`, Tasks/Streams, and SQL Scripting/Snowpark only where procedural or cross-row state requires it—Articles 1 and 3). Plan a `TODO(OPAQUE)` stub for each missing external dependency without pausing on `assumed` or `opaque` items.
3. Build the parity harness first (Articles 7 and 9): automate row-count, schema/nullability and value-by-value diff checks against the golden sample inputs and expected outputs, declaring any normalization rules (ordering, timestamps, surrogate keys, float tolerance, `''` vs. `NULL`). Add synthetic fixtures for zero-row branches without altering golden samples.
4. Implement target code (`development`): translate workflows, session overrides, parameters, mappings and load/reject semantics incrementally with comments tracing each CTE, task or file to its Informatica object (Article 4). Keep stateful variable-port order deterministic and isolate missing externals in `TODO(OPAQUE)` stubs rather than fabricating unverified business rules.
5. Verify parity and reconcile: run the migrated code and parity harness on the live target when connected, or run local SQL/script parity plus static target-syntax checks when offline, stating execution mode (**target-executed**, **locally verified**, or **static only**—Article 6). Fix translation defects until sample parity passes.
6. Update the HTML report (Article 9): enrich the `#report-data` JSON (`meta.stage: "migrate"`) with `targetFile` and `targetCode` per node, per-branch `parity` and `mode`, updated `callouts` statuses (`open`, `stubbed`, `mitigated`), any extra `cutover` items, and recomputed `confidence.migrate` using the `informatica-assess` rubric and tier thresholds (`85–100: High`, `65–84: Medium-High`, `40–64: Medium`, `0–39: Low`). Render and validate the report with `scripts/build-informatica-report.mjs --data <json-file> --out <html-file> --stage migrate` (sibling to `procedures/` in `sops`), writing to the user-specified path or an untracked artifact/temp directory outside Git by default.
7. Review and prepare cutover notes (`orchestrate`, `review`): load `orchestrate` and run `review` via an independent read-only sub-agent when available—or explicitly disclose in the reply and summary artifact that review was self-performed—to check the migrated code against the logic map and `callouts` for missed session overrides, lookup multi-match tie-breakers, `''` vs. `NULL`, truncation, window sort keys and scale traps (Article 5). Summarize `TODO(OPAQUE)` replacements, parameter wiring and cutover checks.

## Done when

- Every in-scope workflow, session and mapping has traceable target code or an explicit `TODO(OPAQUE)` stub.
- The parity harness ran against all golden samples (plus synthetic fixtures for uncovered branches) with pass/diff outcomes and execution mode recorded.
- The HTML report `#report-data` includes `confidence.migrate`, target code mappings, parity outcomes and updated callout statuses.
- Review findings, assumptions, open `TODO(OPAQUE)` stubs and cutover steps are reported.

## Reply

One-line outcome with target platform, sample parity result and execution mode, and `assess → migrate` confidence score. Then paths to the target code, parity harness and updated HTML report; per-output parity summary; open risks, unknowns, missing data and `TODO(OPAQUE)` stubs requiring human action before cutover; review mode (independent sub-agent or explicit self-review disclosure); and **Next steps** (up to three concrete follow-ups).
