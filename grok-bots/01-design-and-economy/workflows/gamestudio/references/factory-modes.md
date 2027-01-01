# Game Studio Factory Modes & Workflow Protocol (GrokBuild / GrokBot)

Private reference for `/gamestudio`. Open only when detailed stage gates, autopilot queuing, or workflow arbitration rules are needed.

## Defaults
- **Autonomy:** `full` (`planApproval: auto`, `pilot_approval: auto`) unless the user explicitly requests `guided` or `ask`.
- **Model selection:** Zero model or vendor pins. Inherit the active session model across coordinator, workers, and playtesters.

## Mode Selection

- **Mode A (`staged`):** Greenfield pitch, new pillar, blueprints, or greybox-to-polish slice. Enter at current stage (Article 11).
- **Mode B (`playtest-loop` / `/game-playtest`):** Existing playable build, playtest-and-polish sprint, HUD/VFX/audio bug-bash, or greybox iteration.
- **Mode C (`autopilot` / `/game-factory`):** Multi-feature roadmap (`sop-feature-factory`): queues `F1..FN`, builds/verifies/locks each end-to-end, advances automatically without mid-run steering.

## Mode A: Full Staged Factory (`staged`)

1. **Stage 0 — Pillars & Cut-List:** Coordinator + `lead-designer` (+ optional `art-director`/`narrative-designer`). Lock 3–5 falsifiable **Design Pillars**, player fantasy, engine, and **Cut-List / Anti-Scope** (Article 1).
2. **Stage 1 — Pre-Prod Blueprints:** Run relevant seats (`lead-designer`, `ux-vfx`, `level-designer`, `art-director`/`modeler-3d`/`sprite-artist-2d`, `economy-designer`, `audio-designer`, `narrative-designer`). Reconcile interfaces (`tech-architect`).
3. **Stage 2 — Greybox Slice:** `tech-architect` + `level-designer` + `lead-designer`. Semantic geometry or headless fixed-timestep sim, seeded PRNG, externalized tuning JSON, clean `reset()`, passing tests. **Zero external 3D/2D/audio spend before greybox locks 3Cs/scale; stop at Stage 2 only on greybox-slice requests, NEVER early on full playable/polish.**
4. **Stage 3 — UX/VFX, 3D/2D Art & Audio Polish (`/game-asset-pilot`):** `ux-vfx` + `art-director` + `modeler-3d`/`sprite-artist-2d` + `audio-designer` + `narrative-designer` (`tech-architect` guards budgets). Lock mocks (`"This is a video game"`), sculpted **9-slice UI** (`normal`/`hover`/`pressed`), and **1-Pilot Auto Gate**: build 1 pilot via Tier 1 (GrokBuild `game-assets` `image_gen` / `grok-imagine-3d`) or Tier 2 (Tripo Studio / ElevenLabs MCP), polish via Tier 3 (Blender MCP + `threejs-frame-conventions`), verify read-back QA, then auto-batch (or pause if `pilot_approval: ask`).
5. **Stage 4 — Persistent Playtest Loop (`/game-playtest`):** Independent `playtester` runs the **real live-loop player journey** (never gym-only), inspects frames + **2x UI/sprite crops**, and files `P0`/`P1`/`P2` tickets; fix root causes one system at a time (Article 5, Article 7); re-capture and re-verify (3–5 cycles while defects drop—never `"PASS WITH FOLLOW-UP"`).
6. **Stage 5 — Goal & Visual Gate:** Audit **Goal Checklist**: every goal & authorized tool proved live, **zero unverified post-capture edits**, integrate isolated worktree edits, run final checks without masking exit codes, copy proofs outside Git (`file:///` + **JPEG base64 HTML gallery `< 10 MB`**), restore clean state (Article 4), and publish **Studio Milestone Summary Artifact**.

## Mode B: Iterative Playtest Loop (`playtest-loop` / `/game-playtest`)

1. **Baseline & Matrix (Cycle 0):** Fresh build; bounded real-loop journey + viewport matrix (~10–15 min cap, 1 pass/scenario).
2. **Independent Playtest Sweep:** `playtester` (shared workspace, `readonly` on project source) drives real inputs in the live loop, inspects full frames + **2x zoomed UI/sprite crops**, captures telemetry, and files `P0`/`P1`/`P2` tickets (adversarially verified against actual evidence).
3. **Targeted Fix Wave:** Dispatch ONLY ticket-owning seats on disjoint files or isolated worktrees. Fix root causes (Article 5); externalize tuning.
4. **Persistent Re-Playtest:** Rebuild and re-verify (zero unverified post-capture edits). Stop once `P0 == 0 && P1 == 0` AND all user goals pass live (3–5 cycles). If failing at Cycle 5, return `ITERATE`/`BLOCKED` with exact gaps.

## Mode C: Autonomous One-Shot Feature Factory (`autopilot` / `/game-factory`)

1. **Intake & Queue Ledger:** Parse brief + `DECISIONS.md` once (`autonomy: full`, `planApproval: auto`, `pilot_approval: auto`). Order `F1..FN` in `docs/zstack/knowledge.md` (`## Feature Factory Queue`, or outside-Git scratch) so progress persists cleanly across sessions.
2. **Build-Once Regression Lever (Article 9):** Reuse or create one deterministic verification + capture command on `F1`, extending it with each feature `Fi`.
3. **Autonomous Loop (`F1..FN`):** Per `Fi`: open ONLY matching playbook (`game-*/references/`) -> build data-driven -> run independent Playtest QA + Fix (`P0 == 0 && P1 == 0`, zero unverified post-capture edits) -> run **full regression (`F1..Fi`)** -> mark `[x] SHIPPED` -> **auto-advance to `Fi+1`** without mid-run steering (log reversible choices under `## Decided for you`).
4. **Hard-Stop & Rollup Artifact:** Pause ONLY on genuine blockers (`permission`, missing credentials with no fallback, 2-strike `repeated_failure`, Cycle-5 non-convergence). After `FN`, publish ONE rollup **Studio Milestone Summary Artifact** with the **Feature Queue Ledger** table and combined proofs.

## Arbitration
- *UX/VFX vs. Perf:* 200ms clarity within frame/draw-call budgets.
- *Scope vs. Gate:* cut off-verb bloat before cutting polish.
- *Intuition vs. Evidence:* real live frames, 2x crops, `__selfTestControls()`, and 1,000-seed sims win.
