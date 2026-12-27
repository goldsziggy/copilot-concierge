---
name: sop-vertical-slice
description: "SOP: Build and verify a playable greybox vertical slice for a game mechanic or feature using zstack's Constitution, externalized tuning data and visual/runtime proof."
---

# SOP: Vertical slice

## Steps

1. Load `constitution`, `game-design`, `game-feel-and-levels` and the single auto-detected `engine-*` skill (plus `scout` to inspect `docs/zstack/knowledge.md` or run `repomap.mjs map` on existing repos; Article 10, Article 11).
2. Write a compact 1-page mechanic spec (core verb, win/fail/reset states, explicit state machine, externalized tuning knobs, non-goals) and load `plan` to present the minimal greybox plan—honoring `planApproval` (Article 1, Article 3, Article 7).
3. Capture a `before` screenshot or baseline check output if modifying an existing playable scene, then implement the smallest decoupled simulation + greybox scene with externalized tuning data, deterministic seeded state and explicit resource cleanup (Article 1, Article 4, Article 8).
4. Load `development` and run the real proof loop (build/compile, automated simulation or engine tests, deterministic debug/playtest scenario, `after` rendered screenshots and FPS/draw-call/memory telemetry when runnable; Article 6, Article 9).
5. On multi-file or risky changes, request an independent `review` (via `orchestrate`, passing exact `file:line` anchors and applicable Articles) or disclose explicitly if self-reviewed; fix material defects before handoff.
6. Update `docs/zstack/knowledge.md`'s `## Codebase map` (unless file-write restrictions forbid it) with the new scene/system/tuning-table pointers, and write the proof-backed Markdown summary artifact outside Git.

## Done when

- Core loop is playable in greybox with externalized tuning data and clean restart/teardown behavior.
- Real verification checks pass (with before/after screenshots and telemetry when runnable, or honest gap disclosure when headless/engine CLI is unavailable).
- Concrete human playtest and feel questions are separated clearly under `## Playtest & feel check`.
- No engine caches, temporary screenshots or unrequested out-of-scope polish (menus/art/meta-systems) were left in Git.

## Reply

Return a concise reply linking the summary artifact, citing only Constitution Articles that changed a decision (`Title (Article N)`), surfacing **Proof** checks, telemetry and before/after frames, listing **Playtest & feel check** items with exact tuning file paths/keys, and offering up to three concrete **Next steps** (including saving a `verify-<game>` harness via `skill-builder` if none exists yet).
