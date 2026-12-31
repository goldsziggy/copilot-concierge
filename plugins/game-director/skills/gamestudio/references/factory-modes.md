# Game Studio Factory Modes & Swarm Protocol

Private reference for `/gamestudio`. Open only when detailed stage gates, autopilot queuing, or swarm arbitration rules are needed.

## Mode Selection

- **Mode A (`staged`):** Greenfield pitch, new pillar, blueprints, or greybox-to-polish slice. Enter at current stage (Article 11).
- **Mode B (`playtest-loop`):** Existing playable build, playtest-and-polish sprint, HUD/VFX/audio bug-bash, or greybox iteration.
- **Mode C (`autopilot` — One-Shot Feature Factory):** Multi-feature roadmap (`sop-feature-factory`): queues `F1..FN`, builds/verifies/locks each end-to-end, advances automatically without mid-run steering.

## Mode A: Full Staged Factory (`staged`)

1. **Stage 0 — Pillars & Cut-List:** Coordinator + `lead-designer` (+ optional `art-director`/`narrative-designer`). Lock 3–5 falsifiable **Design Pillars**, player fantasy, engine, and **Cut-List / Anti-Scope** (Article 1).
2. **Stage 1 — Pre-Prod Blueprints:** Spawn relevant seats (`lead-designer`, `ux-vfx`, `level-designer`, `art-director`/`modeler-3d`/`sprite-artist-2d`, `economy-designer`, `audio-designer`, `narrative-designer`). Reconcile interfaces (`tech-architect`) and honor `planApproval: ask`.
3. **Stage 2 — Greybox Slice:** `tech-architect` + `level-designer` + `lead-designer`. Semantic geometry or headless fixed-timestep sim, seeded PRNG, externalized tuning JSON, clean `reset()`, passing tests. **Zero paid Tripo Studio/ElevenLabs spend before greybox locks 3Cs/scale; stop at Stage 2 only on greybox-slice requests, NEVER early on full playable/polish.**
4. **Stage 3 — UX/VFX, 3D/2D Art & Audio Polish:** `ux-vfx` + `art-director` + `modeler-3d`/`sprite-artist-2d` + `audio-designer` + `narrative-designer` (`tech-architect` guards budgets). Lock mocks (`"This is a video game"`), sculpted **9-slice UI** (`normal`/`hover`/`pressed`), and **1-Pilot Gates** for Tripo Studio MCP (`tripo` + Blender MCP tweaks/cleanup; Web fallback only if MCP unavailable), 2D Sprite Style Lock (uniform PPU, POT atlas `>= 2 px` extrusion), and ElevenLabs (`flow_id`, `-14` to `-16 LUFS`, fallback).
5. **Stage 4 — Persistent Helium Playtest Loop:** `playtester*` (**Gemini Helium**) runs the **real live-loop player journey** (never gym-only), inspects frames + **2x UI/sprite crops**, and files `P0`/`P1`/`P2` tickets; fix root causes one system at a time (Article 5, Article 7); re-verify (3–5 cycles while defects drop—never `"PASS WITH FOLLOW-UP"`).
6. **Stage 5 — Goal & Visual Gate:** Audit **Goal Checklist**: every goal & authorized tool proved live, **zero unverified post-capture edits**, land `workspace: "share"` edits, run final checks without masking exit codes, copy proofs (`file:///` + **JPEG base64 HTML gallery `< 10 MB`**), restore clean state (Article 4), `swarm(action: "kill")`, and publish **Studio Milestone Summary Artifact**.

## Mode B: Iterative Playtest Loop (`playtest-loop`)

1. **Baseline & Matrix (Cycle 0):** Fresh build; bounded real-loop journey + viewport matrix (~10–15 min cap, 1 pass/scenario).
2. **Helium Playtest Sweep:** `playtester*` (**Gemini Helium**, `workspace: "inherit"`) drives real inputs in the live loop (never gym-only), inspects full frames + **2x zoomed UI/sprite crops**, captures telemetry, and files `P0`/`P1`/`P2` tickets.
3. **Targeted Fix Wave:** Message/spawn ONLY ticket-owning seats (keep workers `waiting`) on disjoint files or `workspace: "share"`. Fix root causes (Article 5); externalize tuning.
4. **Persistent Re-Playtest:** Rebuild and re-verify via `@playtester` (zero unverified post-capture edits). Stop once `P0 == 0 && P1 == 0` AND all user goals pass live (3–5 cycles). If failing at Cycle 5, return `ITERATE`/`BLOCKED` with exact gaps.

## Mode C: Autonomous One-Shot Feature Factory (`autopilot`)

1. **Intake & Queue Ledger:** Parse brief + `DECISIONS.md` once (`autonomy: full`, `planApproval: auto` unless `ask`). Order `F1..FN` in `update_steps` AND `docs/zstack/knowledge.md` (`## Feature Factory Queue`, or outside-Git scratch) so compactions never lose queued features.
2. **Build-Once Regression Lever (Article 9):** Create/extend one verification + capture harness on `F1`, growing it with each feature `Fi`.
3. **Autonomous Loop (`F1..FN`):** Per `Fi`: open ONLY matching playbook (`game-*/references/`) -> build data-driven -> run Helium QA + Fix (`P0 == 0 && P1 == 0`, zero unverified post-capture edits) -> run **full regression (`F1..Fi`)** -> mark `[x] SHIPPED` -> **auto-advance to `Fi+1`** without mid-run steering (log choices under `## Decided for you`).
4. **Hard-Stop & Rollup Artifact:** Pause ONLY on real blockers (`permission`, missing paid credits with no fallback, 2-strike `repeated_failure`, Cycle-5 failure). After `FN`, publish ONE rollup **Studio Milestone Summary Artifact** with the **Feature Queue Ledger** table and combined proofs.

## Swarm Protocol & Arbitration

- **Roster & Carbon Split:** Small (`<= 8` files): in-session (or `self` on **`Gemini Neon (XHigh)`** on **Carbon**) + **1 Gemini Helium `playtester`** on live builds. Large: `swarm(action: "title")` -> `models` -> `add` (`<= 20`; 2–5/wave; hook pins `playtester*` -> **Helium** & Carbon leads -> **`Gemini Neon (XHigh)`**). Keep `waiting`; `kill` at end, never reuse names.
- **Arbitration:** *UX/VFX vs. Perf:* 200ms clarity within budgets. *Scope vs. Gate:* cut off-verb bloat. *Intuition vs. Evidence:* Helium frames, 2x crops & 1,000-seed sims win.
