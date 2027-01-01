# Quality control sprint

Audit build/compile speed, oversized monolithic files, warnings/dead code, or N-item content/feature rosters, execute bounded high-impact fixes, and prove before/after static and runtime metrics.

## Steps

1. Load the single auto-detected engine adapter only if a game project (skip loading `constitution` or `development`—this SOP already embeds their required rules; load `scout` `repomap.mjs` only on multi-directory / large repos >15 source files where direct file counts do not immediately expose hotspots). Measure a concrete **before** baseline without editing code: build/compile time (when runnable), oversized source-file hotspots (LOC), dependency/include blast radius, compiler/linter warning count, or an N-item roster/content matrix (Article 10, Article 11).
2. Group findings into cohesive, reversible tracks ordered by impact (for example: build/dependency pruning, splitting monolithic files cleanly without renaming public or serialized symbols, eliminating dead code/warnings, or fixing failing roster items). Load `plan` only when `planApproval` is `ask` or scope is open/contested; under `auto` with clear user scope, track the ordered tracks directly in your checklist (Article 1, Article 2, Article 7, Article 10).
3. Capture baseline `before` visual proof outside Git whenever any track touches rendered UI, models, or gameplay visuals (Article 6).
4. Execute one cohesive track at a time—or combine dead-code removal and cohesive decomposition into a single edit-and-verify pass on small repos (<= 5 source files) rather than splitting into redundant edit/test cycles (delegating disjoint file slices or read-only hotspot audits via `orchestrate` only when a separate context earns its cost): keep public APIs, save schemas, and serialized asset references intact, delete dead code as you go, batch checklist updates with substantive calls, and run each focused verification gate once per completed track without masking exit codes or repeating back-to-back re-runs (Article 4, Article 5, Article 6).
5. Re-run the full build, compiler/warning checks, automated test suite, and matching `after` visual/roster sweeps to produce a direct **Before vs. After** metrics table (compile/build time, max file LOC, dependency/warning counts, roster pass rate).
6. On multi-file structural refactors, delegate one independent read-only review pass via `orchestrate` using the configured reviewer model (skip loading `review` in the parent when delegating; or explicitly disclose self-review on small bounded sprints), update `docs/zstack/knowledge.md` when durable architectural facts changed, and write the proof-backed Markdown summary artifact outside Git.

## Done when

- Concrete before/after metrics prove measurable improvement across the audited bottlenecks or roster checks.
- Build, automated tests, and visual/serialization invariants pass with zero regressions and no broken public or save contracts.
- Only in-scope bottlenecks were changed (no speculative rewrites or untracked scratch files left in Git).

## Reply

Return a concise reply linking the summary artifact, presenting a compact **Before vs. After** QC metrics table with explicit units on values (e.g. `172 lines -> 52 lines`, `3 files -> 6 files`, test pass count/runtime), citing only decisive Constitution Articles (`Title (Article N)`), noting any independent/self-review status and gaps, and offering up to three concrete **Next steps**.
