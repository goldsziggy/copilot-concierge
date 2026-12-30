# Game Studio Factory Modes & Swarm Protocol

Private reference for `/gamestudio`. Open only when detailed stage gates or swarm arbitration rules are needed.

## Mode Selection

- **Mode A (`staged` — Full Staged Factory):** Greenfield pitch, new pillar, pre-prod blueprints, or greybox-to-polish production. Enter at the repo's current stage (never redo completed stages, Article 11).
- **Mode B (`playtest-loop` — Iterative Playtest Loop):** Existing playable build/prototype, playtest-and-polish sprint, HUD/VFX/audio bug-bash, or rapid greybox iteration.

## Mode A: Full Staged Factory (`staged`)

1. **Stage 0 — Greenlight Pitch & Pillars:** Coordinator + `lead-designer` (+ optional `art-director`/`narrative-designer`). Lock 3–5 falsifiable **Design Pillars**, player fantasy, engine choice, and explicit **Cut-List / Anti-Scope** (Article 1).
2. **Stage 1 — Pre-Prod Blueprints:** Spawn only relevant seats (`lead-designer` GDD/3Cs/tuning; `ux-vfx` HUD safe zones & 3-beat VFX; `level-designer` Metrics Gym & blockout; `art-director` 60-30-10 & Tripo3D pilot; `economy-designer` faucet/sink/sim targets; `audio-designer`/`narrative-designer` cue/bark sheet & ElevenLabs pilot). Reconcile interfaces (`tech-architect`) and honor `planApproval: ask`.
3. **Stage 2 — Greybox Vertical Slice (Playable First):** `tech-architect` + `level-designer` + `lead-designer` (+ `economy-designer` if core). Minimal semantic geometry or lean headless fixed-timestep sim, seeded PRNG, externalized tuning JSON, clean `reset()`, passing tests. **Zero paid Tripo3D/ElevenLabs spend before greybox locks 3Cs/scale; on explicit greybox-slice/gate requests without a live renderer, stop & ship Stage 2 before Stage 3 renderer/browser/audio/art polish, but NEVER stop early on complete playable/polish requests.**
4. **Stage 3 — Presentation, UX/VFX, Art & Audio Polish:** `ux-vfx` + `art-director` + `audio-designer` + `narrative-designer` (`tech-architect` guards budgets). Lock visual mocks (`"This is a video game"` in prompt) and wire controls onto a **sculpted 9-slice UI kit** (CC0 Kenney UI Pack/Prompts or native kit) with `normal`/`hover`/`pressed` states—never flat boxes or uncaptured `OnGUI`. Enforce **Tripo3D 1-Pilot Gate** (honor upfront auth; Studio Web fallback if `0` API credits; pause `BLOCKED` vs. dropping 3D) and **ElevenLabs 1-Pilot Gate** (shared `flow_id`, `-14` to `-16 LUFS`, procedural fallback).
5. **Stage 4 — Persistent Helium Playtest Loop:** `playtester*` (**Gemini Helium**) runs the **real live-loop player journey** (never gym-only), inspects frames + **2x UI crops** + motion strips, and files `P0`/`P1`/`P2` tickets; fix root causes one system at a time (Article 5, Article 7); re-verify (3 cycles default; extend to **5** while defects drop—never `"PASS WITH FOLLOW-UP"`, never punt missed proofs to human feel check).
6. **Stage 5 — Pre-Handback Goal & Visual Gate:** Audit a **Goal Checklist** against every explicit user request before stopping: every goal & authorized tool proved live (zero silent drops, zero boxy chrome), **zero unverified post-capture edits** (re-capture after any final visual/UI fix), land `workspace: "share"` edits, run final checks without masking exit codes, copy proofs with forward-slash `file:///` links + **JPEG base64 HTML gallery (`< 10 MB`)**, restore clean state (Article 4), `swarm(action: "kill")` finished workers, and publish **Studio Milestone Summary Artifact**.

## Mode B: Iterative Playtest Loop (`playtest-loop`)

1. **Baseline & Matrix (Cycle 0):** Confirm fresh build; lock bounded real-loop player-journey + viewport matrix (~10–15 min cap, 1 clean pass/scenario).
2. **Helium Playtest Sweep:** `playtester*` (**Gemini Helium**, `workspace: "inherit"`) runs real inputs in the live loop (not gym-only), inspects full frames + **2x zoomed UI crops**, captures telemetry, and files `P0`/`P1`/`P2` tickets.
3. **Targeted Fix Wave:** Message/spawn ONLY ticket-owning seats (keep workers `waiting` across cycles) on disjoint files or `workspace: "share"`. Fix root causes (Article 5); externalize tuning constants.
4. **Persistent Convergence Re-Playtest:** Rebuild and re-verify via `@playtester` (zero unverified post-capture edits). Stop once `P0 == 0 && P1 == 0` AND every user goal passes live; extend from 3 up to **5 cycles** while `P0`/`P1`s drop. If still failing at Cycle 5, return `ITERATE`/`BLOCKED` with exact gaps (never rubber-stamp `PASS`). List `P2`s under **Next steps**.

## Swarm Protocol & Arbitration

- **Right-Sized Roster:** On small repos (`<= 8` source files), implement in-session but **dispatch 1 Gemini Helium `playtester`** on live visual/playable builds instead of self-grading rough visuals. On large games, run `swarm(action: "title")` -> `swarm(action: "models")` -> `swarm(action: "add")` (`<= 20` live; 2–5/wave). Keep workers `waiting` across cycles; `kill` only at end, never reuse killed names (suffix e.g. `ux-vfx-2`). Use `swarm(action: "model")` on quota limits.
- **Proof Safety:** Keep `playtester*`/`qa*` on `workspace: "inherit"`, copy proofs into artifact dir BEFORE `kill`, and emit forward-slash `file:///` links + **JPEG base64 HTML gallery (`< 10 MB`)**.
- **Arbitration:** *UX/VFX vs. Perf:* 200ms clarity (Article 8) within budgets (Article 6). *Scope vs. Gate:* cut off-verb bloat (Article 1, Article 7). *Intuition vs. Evidence:* Helium frames, 2x UI crops & 1,000-seed sims win (Article 6).
