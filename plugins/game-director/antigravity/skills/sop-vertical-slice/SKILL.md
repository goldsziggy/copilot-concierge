---
name: sop-vertical-slice
description: "SOP: Build and verify a playable greybox vertical slice for a game mechanic or feature using zstack's Constitution, externalized tuning data and visual/runtime proof."
---

# SOP: Vertical slice

## Steps

1. Load `constitution`, `game-design`, `game-feel-and-levels` and the single auto-detected `engine-*` skill (plus `scout` to inspect `docs/zstack/knowledge.md` or run `repomap.mjs map` on existing repos; Article 10, Article 11).
2. Write a compact 1-page mechanic spec (core verb, win/fail/reset states, explicit state machine, externalized tuning knobs, non-goals) and load `plan` to present the minimal greybox plan—honoring `planApproval` (Article 1, Article 3, Article 7).
3. Capture a `before` screenshot or baseline check output if modifying an existing playable scene, then implement the smallest decoupled simulation + greybox scene with externalized tuning data, deterministic seeded state and explicit resource cleanup (Article 1, Article 4, Article 8).
4. Load `development` and run a **persistent Build -> Live Verify -> Critique -> Fix -> Re-Verify** loop (up to 3–5 cycles while defects shrink): run compile/tests, exercise the **real end-to-end playable loop** (not just static poses or isolated gyms), capture rendered screenshots/motion strips + HUD + FPS/draw-call/memory telemetry when runnable, and reject boxy/overlapping UI, invisible HUDs, or rough first-pass defects (Article 6, Article 9). If the user asked for full combat/polish/showcase rather than greybox-only, keep iterating until every requested goal passes live instead of handing back early.
5. On multi-file, visual, or playable slices, request an independent `review` / visual playtest critique (via `orchestrate` on **Gemini Helium** where available, passing exact `file:line` anchors, live frames, and 2x UI crops) or disclose explicitly if headless-only. **Never leave unverified post-capture visual/UI edits:** re-capture and visually re-inspect after every final visual/UI fix before handoff.
6. Update `docs/zstack/knowledge.md`'s `## Codebase map` (unless file-write restrictions forbid it) with the new scene/system/tuning-table pointers, and write the proof-backed Markdown summary artifact outside Git (using forward-slash `file:///` links and JPEG-compressed base64 HTML galleries `< 10 MB` for multi-shot visual runs).

## Done when

- Every explicit user goal for the slice is playable end-to-end in the real loop with externalized tuning data and clean restart/teardown behavior.
- Real verification checks pass with fresh final visual/motion proof (zero unverified post-capture edits, zero boxy/overlapping HUDs, zero missed automated proofs punted to human feel check) and telemetry when runnable, or honest gap disclosure when headless/engine CLI is unavailable.
- Concrete human playtest and feel questions are separated clearly under `## Playtest & feel check`.
- No engine caches, temporary screenshots or unrequested out-of-scope polish were left in Git.

## Reply

Return a concise reply linking the summary artifact, citing only Constitution Articles that changed a decision (`Title (Article N)`), surfacing **Proof** checks, telemetry and before/after frames, listing **Playtest & feel check** items with exact tuning file paths/keys, and offering up to three concrete **Next steps** (including saving a `verify-<game>` harness via `skill-builder` if none exists yet).
