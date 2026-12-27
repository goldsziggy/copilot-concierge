---
name: sop-balance-pass
description: "SOP: Run a data-driven game balance and tuning pass backed by an executable simulation, parameter diff and regression checks."
---

# SOP: Balance pass

## Steps

1. Load `constitution`, `game-design`, `scout`, the single auto-detected `engine-*` skill, and `game-economy-and-loops` when tuning economies, loot or progression; inspect existing tuning tables, formulas and `docs/zstack/knowledge.md` without dumping unrelated files (Article 10, Article 11).
2. State the balance goal and failure symptoms clearly (for example target TTK range, economy sink/faucet ratio, win-rate band, or soft-lock conditions) using `plan` if scope or trade-offs are ambiguous (Article 3, Article 8).
3. Run a deterministic, seeded baseline simulation over the real gameplay formulas (building a small throwaway or reusable sim script if none exists; Article 6, Article 9) and record baseline percentiles (min, median, p95, degenerate edge cases).
4. Adjust only the externalized tuning data (or fix root formula bugs in code if data alone cannot fix the cause; Article 5), keeping every change minimal and reversible (Article 1).
5. Re-run the exact same seeded simulation plus project tests to prove the before/after metric shift and confirm no new soft-locks, negative values or dominant exploits were introduced (Article 4, Article 6).
6. Write a proof-backed Markdown summary artifact outside Git comparing baseline vs. tuned metrics and parameter diffs, without committing unless requested.

## Done when

- Baseline and tuned outputs were produced by executing the real gameplay formulas under identical seeds.
- Exact tuning parameter diff and before/after metric comparison are reported.
- Automated tests pass (or unavailable test runners are disclosed honestly) and no magic constants were hardcoded into simulation loops.

## Reply

Return a concise reply linking the summary artifact, presenting a compact **Before vs. After** simulation table and parameter diff, citing any Constitution Articles that guided a trade-off (`Title (Article N)`), listing human feel checks under **Playtest & feel check**, and offering up to three **Next steps**.
