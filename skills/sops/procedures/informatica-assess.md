# Informatica assess

Use when: the user wants to analyze an Informatica XML directory, map its control flow and business logic, call out risks, unknowns and missing data, and generate an interactive HTML assessment with a migration confidence score.

You own the assessment report. Keep every rule, gap and score grounded in the XML, parameter files and provided samples; never guess silently over missing logic or external scripts.

## Steps

1. Inventory the directory (`scout`): classify every file into Informatica XML exports (folders, workflows, worklets, sessions, mappings, mapplets, reusable transforms, sources and targets), provided sample inputs and expected outputs (format, delimiters, encoding, headers, row counts and inferred schemas), supporting artifacts (parameter files `.par`/`.prm`, SQL, scripts and DDL), and missing or opaque dependencies (unresolved `SHORTCUT` references, external stored procedures, custom/Java transforms, unprovided pre/post-session scripts and missing parameter files).
2. Map control flow and session overrides: trace Workflow → Worklets → Sessions, Command, Decision, Assignment and Event tasks, link conditions, failure/retry/abort transitions, parameter precedence, and every session-level override (Source Qualifier SQL overrides, Lookup SQL overrides, pre/post-SQL, target load modes such as truncate/reload vs. update-else-insert, and reject-row handling).
3. Map data lineage and business logic: for each mapping and mapplet, trace source-to-target column lineage and extract every transformation rule—including top-to-bottom expression port order and stateful cross-row variable ports (`v_*`), lookup caching and multiple-match policies (`Use First Value`, `Use Last Value`, `Use Any Value`, `Report Error`), Aggregator, Sorter, Rank, Joiner, Normalizer, Sequence Generator, Transaction Control, Router groups (including `DEFAULT`), Filter, Update Strategy (`DD_INSERT`/`DD_UPDATE`/`DD_DELETE`/`DD_REJECT`), null vs. empty-string semantics, type/date/decimal coercions, and `ERROR`/`ABORT` rules. Tag every rule `observed`, `assumed`, or `opaque`.
4. Cross-check provided samples against the logic map: pair sample input and expected output files to XML sources and targets and measure branch coverage—which router groups, lookup hits/misses, multi-match keys, update strategies, NULL/boundary cases and error paths have sample rows vs. zero coverage.
5. Call out AI-identified risks, unknowns and missing data: build a structured `callouts` register separating `risk` (semantic or scale traps such as stateful variable-port ordering, lookup tie-breaks, silent session overrides, truncation or target dialect differences), `unknown` (opaque or ambiguous logic such as missing stored-procedure bodies, shell scripts or unverified sort assumptions), and `missing_data` (unprovided parameter files, missing shortcuts/mapplets or zero-row sample branches). Link each callout to its graph node, cite exact file/XML evidence, assign severity (`high`, `medium`, `low`), state the fallback assumption to use without blocking, and state what resolves it with estimated confidence gain.
6. Compute the rubric-based migration confidence score: default the target platform to Snowflake unless the user specified another target. Score `0–100` transparently across four weighted dimensions—Completeness (30%), Semantic Translatability (30%), Sample Verifiability (25%), and Operational Clarity (15%)—and list concrete actions that would raise the score (Article 6).
7. Generate the offline interactive HTML report: copy `assets/informatica-report-template.html` (sibling to `procedures/` in the `sops` skill directory) to the assessment output path and replace its `#report-data` JSON payload (`meta.stage: "assess"`) with the inventory, control-flow state machine, data-flow transformation graph (nodes and edges; omit `x`/`y` to use the built-in topological auto-layout), `callouts` (`risk`, `unknown`, `missing_data`), rubric-based confidence score, sample coverage matrix, and assumptions register. Change no migration target code.

## Done when

- Every XML, sample input/output, parameter and supporting file in the directory is inventoried, and every missing or opaque dependency is listed.
- Control flow, session overrides, column-level business logic and sample branch coverage are mapped with `observed`, `assumed` or `opaque` tags.
- AI-identified risks, unknowns and missing data are categorized, linked to graph nodes, backed by file/XML evidence, and paired with fallback assumptions and resolution steps.
- A self-contained offline HTML report built from `assets/informatica-report-template.html` exists with valid `#report-data` JSON, rendering the state machine, transformation graph, AI callouts and rubric-based confidence score.
- No target migration code was written.

## Reply

One-line verdict stating the assumed target (Snowflake unless specified), overall confidence score (`0–100` and tier), and the path to the generated HTML report. Then the 4-dimension confidence breakdown; the top AI-identified risks, unknowns and missing data; the sample coverage summary; concrete actions to raise the score; and an offer to run the `informatica-migrate` SOP.
