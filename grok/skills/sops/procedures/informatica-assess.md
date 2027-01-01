# Informatica assess

Use when: the user wants to analyze an Informatica XML directory, map its control flow and business logic, surface risks, unknowns and missing data, and generate an offline interactive HTML assessment report.

You own the assessment report. Ground every rule, gap and score in the XML, parameter files and provided samples; never guess silently over missing logic or external scripts.

## Steps

1. Inventory the directory: classify Informatica XML exports (workflows, worklets, sessions, mappings, mapplets, transforms, sources/targets), sample inputs and expected outputs, parameter/SQL/script files, and missing or opaque externals (`SHORTCUT` targets, stored procedures, Java/custom transforms, shell commands). On multi-megabyte XML files, extract object graphs with a small Node script instead of reading raw XML into context (Articles 9 and 10).
2. Map control flow and session overrides: trace workflow/worklet task links, conditions, failure/abort paths, parameter precedence, and session-level overrides (Source Qualifier and Lookup SQL overrides, pre/post-SQL, target load modes, reject handling).
3. Map column lineage and business logic: for each mapping and mapplet, extract port-by-port transformation rules—top-to-bottom variable-port order (`v_*`), lookup caching and multi-match tie-breakers, router/filter/update-strategy rules, aggregations, joins, null vs. empty-string handling, type coercions, and `ERROR`/`ABORT` paths. Tag each node `observed`, `assumed`, or `opaque`.
4. Measure sample branch coverage: match provided sample inputs and expected outputs to XML sources and targets and record which branches, lookup hit/miss/multi-match cases, update strategies and reject paths have sample rows vs. zero coverage.
5. Build the `callouts` register: classify every finding as `risk` (semantic or ordering trap), `unknown` (opaque external or ambiguous behavior), or `missing_data` (absent parameter/shortcut or zero-row sample branch). Link each callout to its `graph` and `nodeId`, cite XML/file evidence, assign `severity` (`high`, `medium`, `low`), and state both its fallback `assumption` and the `resolution` that clears it.
6. Score readiness deterministically (`0–100`, defaulting target to Snowflake unless specified; Article 6):
   - Completeness (`30`): `30` minus `5` per missing external proc/script/mapplet/shortcut and `2` per missing parameter (min `0`).
   - Semantic Translatability (`30`): `30` minus `4` per opaque/custom transform and `2` per stateful or tie-break transform instance (min `0`; record SQL dialect/null nuances in `callouts` without extra deductions).
   - Sample Verifiability (`25`): `round(25 * covered_branches / total_branches)` counting one branch per router output group or distinct target branch (`0` when no golden samples exist).
   - Operational Clarity (`15`): `15` minus `3` per session or command task with overrides or load/reject rules not yet verified at runtime against the target or golden samples (min `0`; deduct at most once per session/task).
   - Score-to-tier thresholds: `85–100: High`, `65–84: Medium-High`, `40–64: Medium`, `0–39: Low`.
7. Generate the offline HTML report (Article 9): write the `#report-data` JSON payload directly without reading `scripts/build-informatica-report.mjs` or the HTML template, using exact keys `{ meta: { workflow, target, stage: "assess" }, confidence: { assess: { total, tier, dimensions: [{ name, score, max }] }, migrate: null }, inventory: [{ file, status }], graphs: { <key>: { nodes: [{ id, label, status }], edges: [{ from, to }] } }, callouts: [{ id, category, severity, status, graph, nodeId, evidence, assumption, resolution }], samples: [{ branch, covered, inputRows }] }` (4 dimensions with `max` `[30, 30, 25, 15]` summing to `total`, one `graphs.<key>` per workflow and per mapping, `status` in `observed|assumed|opaque`, `category` in `risk|unknown|missing_data`, `severity` in `high|medium|low`, callout `status` in `open|stubbed|mitigated`), then run `scripts/build-informatica-report.mjs --data <json-file> --out <html-file> --stage assess` (sibling to `procedures/` in `sops`). The builder validates the payload, injects it into `assets/informatica-report-template.html`, and escapes `</` as `<\/` automatically without loading the template into context. Write the HTML report to the user-specified path or an untracked artifact/temp directory outside Git by default. Write no target migration code.

## Done when

- Every XML, sample, parameter and supporting file is inventoried and every missing or opaque dependency is listed.
- Control flow, session overrides, mapping lineage/rules and sample branch coverage are mapped with `observed`, `assumed` or `opaque` tags.
- `callouts` (`risk`, `unknown`, `missing_data`) are linked to graph nodes with XML/file evidence, fallback assumptions and resolution actions.
- A self-contained offline HTML report exists with valid `#report-data` JSON (`confidence.migrate: null`) and no target migration code written.

## Reply

One-line verdict with target platform (Snowflake unless specified), deterministic confidence score (`0–100` and tier), and HTML report path. Then the 4-dimension breakdown; top risks, unknowns and missing data; sample coverage summary; actions that raise the score; and an offer to run `informatica-migrate`.
