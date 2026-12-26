# Informatica migrate

Use when: the user wants to migrate an Informatica XML directory to a target platform (Snowflake by default) with sample parity verification and an updated interactive HTML explorer report.

You own the migrated target code, sample parity harness and updated HTML report. Do not hard-stop on low confidence, missing externals or incomplete samples: log explicit assumptions, isolate missing external code behind `TODO(OPAQUE)` stubs, verify against provided samples, and report remaining gaps plainly (Article 6).

## Steps

1. Run or reuse assessment: reuse an existing assessment HTML report when `scripts/build-informatica-report.mjs --validate <report.html> --stage assess` passes and every inventoried XML, parameter, and sample file has `mtime <= report.mtime`, extracting `#report-data` via `--extract <report.html>` (Article 9) without loading the HTML template. Otherwise, Run the `informatica-assess` SOP steps 1–6 in memory (skip writing a separate `assess` HTML file unless requested) to compute the logic map, `callouts`, and `confidence.assess` for Step 6.
2. Plan target constructs: target the requested platform, defaulting to Snowflake (set-based SQL/CTEs, `QUALIFY`, window functions, `MERGE`, Tasks/Streams, and SQL Scripting/Snowpark only where procedural or cross-row state requires it—Articles 1 and 3). Plan a `TODO(OPAQUE)` stub for each missing external dependency without pausing on `assumed` or `opaque` items.
3. Build a concise, dependency-free pure-Node parity harness (Articles 7 and 9; when offline, verify CSV transforms directly in JS without probing SQL engines): automate row-count, schema/nullability and value-by-value diff checks against golden sample inputs and expected outputs, declaring normalization rules (ordering, timestamps, surrogate keys, float tolerance, `''` vs. `NULL`). Add synthetic fixtures for zero-row branches without altering golden samples.
4. Implement target code (batching the target SQL file and parity harness writes together when independent): translate workflows, session overrides, parameters, mappings and load/reject semantics directly with comments tracing each CTE, task or file to its Informatica object (Article 4; no need to preload extra skills unless hitting a blocker). Keep small single-mapping migrations compact—prefer one cohesive target SQL file per mapping/workflow with inline `TODO(OPAQUE)` stubs rather than splitting into many boilerplate files (Articles 1 and 3)—and keep stateful variable-port order deterministic without fabricating unverified business rules.
5. Verify parity and reconcile: run the migrated code and parity harness on the live target when connected, or run local SQL/script parity plus static target-syntax checks when offline, stating execution mode (**target-executed**, **locally verified**, or **static only**—Article 6). Fix translation defects until sample parity passes.
6. Update the HTML report (Article 9): enrich `#report-data` JSON (`meta.stage: "migrate"`) with `targetFile` and `targetCode` per node, per-branch `parity` and `mode`, updated `callouts` statuses (`open`, `stubbed`, `mitigated`), any `cutover` items, and recomputed `confidence.migrate` using the `informatica-assess` rubric and tier thresholds (`85–100: High`, `65–84: Medium-High`, `40–64: Medium`, `0–39: Low`). Render and validate with `scripts/build-informatica-report.mjs --data <json-file> --out <html-file> --stage migrate` (sibling to `procedures/` in `sops`), writing to the user-specified path or an untracked artifact/temp directory outside Git by default.
7. Review and prepare cutover notes: check migrated code against the logic map and `callouts` for missed session overrides, lookup multi-match tie-breakers, `''` vs. `NULL`, truncation, window sort keys and scale traps (Article 5). Use an independent read-only sub-agent (`orchestrate`, `review`) on multi-mapping or high-risk migrations; on small single-mapping runs, review directly and explicitly disclose in the reply and summary artifact that review was self-performed. Summarize `TODO(OPAQUE)` replacements, parameter wiring and cutover checks.

## Done when

- Every in-scope workflow, session and mapping has traceable target code or an explicit `TODO(OPAQUE)` stub.
- The parity harness ran against all golden samples (plus synthetic fixtures for uncovered branches) with pass/diff outcomes and execution mode recorded.
- The HTML report `#report-data` includes `confidence.migrate`, target code mappings, parity outcomes and updated callout statuses.
- Review findings, assumptions, open `TODO(OPAQUE)` stubs and cutover steps are reported.

## Reply

One-line outcome with target platform, sample parity result and execution mode, and `assess → migrate` confidence score. Then paths to the target code, parity harness and updated HTML report; per-output parity summary; open risks, unknowns, missing data and `TODO(OPAQUE)` stubs requiring human action before cutover; review mode (independent sub-agent or explicit self-review disclosure); and **Next steps** (up to three concrete follow-ups).
