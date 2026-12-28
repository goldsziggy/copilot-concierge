# Quality control sprint

Audit build/compile speed, oversized monolithic files, warnings/dead code, or N-item content/feature rosters, execute bounded high-impact fixes, and prove before/after static and runtime metrics.

## Steps

1. Load `constitution`, `development`, `scout`, and the auto-detected engine adapter (if a game project). Measure a concrete **before** baseline without editing code: build/compile time (when runnable), oversized source-file hotspots (LOC), dependency/include blast radius via `scout`'s `repomap.mjs map` and `repomap.mjs blast <hotspot>`, compiler/linter warning count, or an N-item roster/content matrix (Article 10, Article 11).
2. Group findings into cohesive, reversible tracks ordered by impact (for example: build/dependency pruning, splitting monolithic files cleanly without renaming public or serialized symbols, eliminating dead code/warnings, or fixing failing roster items) and load `plan` to confirm scope (honoring `planApproval`; Article 1, Article 2, Article 7).
3. Capture baseline `before` visual proof outside Git whenever any track touches rendered UI, models, or gameplay visuals (Article 6).
4. Execute one cohesive track at a time (delegating disjoint file slices or read-only hotspot audits via `orchestrate` only when a separate context earns its cost): keep public APIs, save schemas, and serialized asset references intact, delete dead code as you go, and verify focused build/tests after each track without masking exit codes (Article 4, Article 5, Article 6).
5. Re-run the full build, compiler/warning checks, automated test suite, and matching `after` visual/roster sweeps to produce a direct **Before vs. After** metrics table (compile/build time, max file LOC, dependency/warning counts, roster pass rate).
6. Delegate one independent `review` pass via `orchestrate` (or explicitly disclose self-review) on multi-file structural refactors, update `docs/zstack/knowledge.md` when durable architectural facts changed, and write the proof-backed Markdown summary artifact outside Git.

## Done when

- Concrete before/after metrics prove measurable improvement across the audited bottlenecks or roster checks.
- Build, automated tests, and visual/serialization invariants pass with zero regressions and no broken public or save contracts.
- Only in-scope bottlenecks were changed (no speculative rewrites or untracked scratch files left in Git).

## Reply

Return a concise reply linking the summary artifact, presenting a compact **Before vs. After** QC metrics table, citing only decisive Constitution Articles (`Title (Article N)`), noting any independent/self-review status and gaps, and offering up to three concrete **Next steps**.
