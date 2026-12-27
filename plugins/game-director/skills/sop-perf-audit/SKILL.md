---
name: sop-perf-audit
description: "SOP: Profile a game build for frame time, draw calls, triangle budgets and GC/GPU leaks, fix the top bottleneck and prove the before/after delta."
---

# SOP: Performance audit

## Steps

1. Load `constitution`, `game-architecture`, `scout` and the single auto-detected `engine-*` skill; check project budgets in `docs/zstack/knowledge.md` (or confirm target FPS/draw-call/memory budgets with the user; Article 10, Article 11).
2. Capture a reproducible **before** baseline on a representative scene/scenario (frame time ms / FPS, draw calls, triangles, per-frame GC allocations, and GPU geometries/textures across scene reloads—plus a `before` visual frame; Article 6).
3. Identify the single highest-impact root bottleneck from observed measurements or hot-loop inspection (per-frame allocations, unbatched draw calls, un-disposed GPU buffers/textures, unnecessary per-frame ticks, heavy shaders; Article 5, Article 7).
4. Apply the smallest targeted optimization that fixes the root cause without breaking gameplay semantics or visual fidelity (Article 1, Article 2, Article 4); avoid speculative micro-optimizations outside the measured bottleneck.
5. Re-run the identical measurement scenario, automated tests and `after` visual screenshot comparison to prove the real before/after delta and confirm zero visual regressions or memory leaks across restarts (Article 6).
6. Request an independent `review` (via `orchestrate`) on risky architectural changes or disclose self-review, record verified budget findings in `docs/zstack/knowledge.md` when permitted, and write the proof-backed Markdown summary artifact outside Git.

## Done when

- Measured before/after telemetry (or static hot-loop findings with explicit runtime gap disclosure if profiling could not run) proves improvement on the top bottleneck.
- Visual parity and automated tests hold after the optimization.
- Only the measured bottleneck was changed (no speculative rewrites or cache clutter).

## Reply

Return a concise reply linking the summary artifact, showing a compact **Before vs. After** telemetry table (FPS/frame ms, draw calls, triangles, GC/GPU memory) and visual proof status, naming the root cause fixed (`Title (Article N)` where decisive), listing any remaining bottlenecks under **Next steps**.
