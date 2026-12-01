# Informatica migrate

Use when: the user wants to migrate an Informatica XML directory to a target platform (Snowflake by default) with sample-based parity verification and an updated interactive HTML explorer report.

You own the migrated target implementation, sample parity verification and updated HTML report. Do not hard-stop on low confidence, missing external dependencies or incomplete samples: record explicit assumptions, isolate missing external logic behind visible `TODO(OPAQUE)` stubs, verify against the provided samples, and report every remaining gap plainly (Article 6).

## Steps

1. Run or reuse the assessment: Run the `informatica-assess` SOP on the directory if an up-to-date assessment HTML report does not already exist; otherwise read and reuse its `#report-data` JSON payload and record the existing report path.
2. Plan the target migration (`plan`): target the platform the user requested, defaulting to Snowflake (set-based SQL/CTEs, `QUALIFY`, window functions, `MERGE`, Tasks/Streams, and SQL Scripting or Snowpark only when procedural or cross-row stateful logic requires it—Article 1). Map every workflow state, session override, parameter, transformation and target load mode to a concrete target construct (Article 3). Do not pause on `assumed` or `opaque` items: log an explicit assumption for each and plan a clearly tagged `TODO(OPAQUE)` stub where external code is missing.
3. Build the parity harness first (Article 7, Article 9): using the provided sample inputs and expected outputs from the assessment, create an automated comparison harness checking row counts (read, inserted, updated, deleted, rejected), schema/types/precision/nullability and value-by-value diffs. Declare any normalization or tolerance rules explicitly (row ordering, run timestamps, generated surrogate keys, float precision, empty string vs. `NULL`), and add synthetic edge-case fixtures for zero-row sample branches flagged under `missing_data` without modifying the golden samples.
4. Implement the migration (`development`): build target control flow and data transformations incrementally with traceability comments linking each generated file, CTE, query or task back to its Informatica workflow, session, mapping and transformation name. Preserve session overrides, parameter injection, load semantics (truncate/reload vs. `MERGE`/update-else-insert), reject capture, idempotency (Article 4) and stateful variable-port evaluation order. Isolate opaque externals behind explicit `TODO(OPAQUE)` stubs rather than silently fabricating unverified business logic.
5. Run parity verification and reconcile: execute the migrated pipeline against the provided sample inputs and run the parity harness against the expected outputs. Execute directly on the target platform when a live connection is available; when offline or unconnected, run static target-syntax validation plus local executable SQL/script parity checks where possible, and state the execution mode plainly (**target-executed**, **locally verified**, or **static only**—Article 6). Fix real translation defects until sample parity passes and document any remaining stub-driven or deliberate semantic diffs.
6. Update the HTML report and recompute confidence: enrich `#report-data` in the HTML report built from `assets/informatica-report-template.html` (`meta.stage: "migrate"`) with target file/code mappings per node, per-output parity results and execution mode, updated `callouts` statuses (`open`, `stubbed`, `mitigated`) plus any newly discovered risks, unknowns or missing data, and the recomputed `pre → post` confidence score.
7. Review and prepare cutover notes (`review`): review the migrated code against the assessment logic map and `callouts` register for silent semantic drift—missed session overrides, lookup multiple-match tie-breakers, empty string vs. `NULL`, decimal/date truncation, stateful sort ordering and performance anti-patterns (Article 5). Produce a concise cutover checklist listing parameters to wire, `TODO(OPAQUE)` stubs to replace before production, parallel-run reconciliation criteria and rollback notes.

## Done when

- An assessment report exists and every in-scope workflow, session and mapping has target code (or a clearly tagged `TODO(OPAQUE)` stub) traceable back to its Informatica object.
- The parity harness ran against all provided sample inputs and expected outputs (plus synthetic fixtures for uncovered branches), with every pass, diff and execution mode recorded.
- The HTML report is updated with target traceability, parity results, updated risk/unknown/missing-data callout statuses and a `pre → post` confidence score.
- Review findings, recorded assumptions, open stubs and a cutover checklist are reported.

## Reply

One-line outcome naming the target platform (Snowflake unless specified), sample parity result and execution mode, and the `pre → post` confidence score. Then paths to the generated target code, parity harness and updated HTML report; a per-output parity summary; remaining AI-flagged risks, unknowns, missing data and `TODO(OPAQUE)` stubs requiring human action before cutover; and up to three next-step suggestions.
