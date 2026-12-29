# Game Studio Factory Modes & Swarm Protocol

Private reference for `/gamestudio`. Open only when detailed stage gates or swarm arbitration rules are needed.

## Mode Selection

- **Mode A (`staged` — Full Staged Factory):** Greenfield pitch, new feature pillar, pre-prod blueprints, or full greybox-to-polish production. Enter at the repo's current maturity stage (never redo completed stages, Article 11).
- **Mode B (`playtest-loop` — Iterative Playtest Loop):** Existing playable build/prototype, playtest-and-polish sprint, HUD/VFX/audio bug-bash, or rapid greybox iteration.

## Mode A: Full Staged Factory (`staged`)

1. **Stage 0 — Greenlight Pitch & Pillars:** Coordinator + `lead-designer` (+ optional `art-director`/`narrative-designer`). Lock 3–5 falsifiable **Design Pillars**, core player fantasy, engine choice, and explicit **Cut-List / Anti-Scope** (Article 1).
2. **Stage 1 — Pre-Prod Blueprints (Parallel Spec Wave):** Spawn only relevant seats (`lead-designer` 1-page GDD/3Cs/tuning table; `ux-vfx` HUD safe zones & 3-beat VFX; `level-designer` Metrics Gym & blockout; `art-director` 60-30-10 Color Script & Tripo3D pilot spec; `economy-designer` faucet/sink/sim targets; `audio-designer` & `narrative-designer` cue/bark sheet & ElevenLabs pilot plan). Reconcile shared interfaces (`tech-architect`) and honor `planApproval: ask`.
3. **Stage 2 — Greybox Vertical Slice (Playable First):** `tech-architect` + `level-designer` + `lead-designer` (+ `economy-designer` if balance is core). Primitive semantic geometry, fixed-timestep headless sim, seeded PRNG, externalized tuning JSON/data assets, clean `reset()`, passing build/tests. **Zero paid Tripo3D/ElevenLabs spend before greybox proves 3Cs and scale.**
4. **Stage 3 — Presentation, UX/VFX, Art & Audio Polish:** `ux-vfx` + `art-director` + `audio-designer` + `narrative-designer` (`tech-architect` enforces frame/draw-call/GC budgets). Enforce **Tripo3D 1-Pilot Asset Gate** (concept/`t_pose` -> confirm credits -> pilot GLB/FBX + bounds/disposal check before batching) and **ElevenLabs 1-Pilot Audio/VO Gate** (confirm credits -> 1 voice + 3–4 round-robin SFX, `-14` to `-16 LUFS`, sidechain ducking, procedural fallback).
5. **Stage 4 — Iterative Helium Playtest & Polish Loop:** `playtester` (**Gemini Helium**) runs bounded real-input sweeps, inspects frames multimodally, files `P0`/`P1`/`P2` tickets to owning seats; fix root causes one system at a time (Article 5, Article 7); re-verify (max 3 cycles).
6. **Stage 5 — Milestone Gate & Handoff:** Land `workspace: "share"` edits, run final checks without masking exit codes, copy cited screenshots/videos into artifact dir outside Git, restore clean state (Article 4), `swarm(action: "kill")` finished workers, publish **Studio Milestone Summary Artifact**.

## Mode B: Iterative Playtest Loop (`playtest-loop`)

1. **Baseline & Matrix (Cycle 0):** Confirm fresh build (or minimal greybox); lock bounded player-journey + viewport matrix (~10–15 min capture cap, 1 clean pass per scenario).
2. **Helium Playtest Sweep:** `playtester` (pinned to **Gemini Helium**, `workspace: "inherit"`) runs real inputs, inspects screenshots/contact sheets directly, captures telemetry, and files `P0`/`P1`/`P2` tickets tagged to owning seats (`@ux-vfx`, `@lead-designer`, `@tech-architect`, `@audio-designer`, `@economy-designer`, etc.).
3. **Targeted Fix Wave:** Spawn ONLY ticket-owning seats on disjoint file slices (or merged `workspace: "share"`). Fix root causes (Article 5); externalize hardcoded magic constants into tuning data.
4. **Regression Re-Playtest:** Rebuild and verify before/after deltas via `@playtester`. Stop as soon as `P0 == 0 && P1 == 0` or **3 cycles** complete; list remaining `P2`s under **Next steps**.

## Swarm Protocol & Arbitration

- **Boot:** `swarm(action: "title")` -> `swarm(action: "models")` (resolve Gemini Helium string) -> `swarm(action: "add")` active wave only (stay <= 20 live workers; typically 2–5 per wave). Use `swarm(action: "model")` on quota limits instead of kill+re-add.
- **Proof Safety:** Keep `playtester` on `workspace: "inherit"` and copy every cited image/video into the conversation artifact dir BEFORE `swarm(action: "kill")`.
- **Arbitration:**
  - *UX/VFX vs. Perf:* Keep 200ms telegraph clarity (Article 8) using instanced/pooled VFX or baked rim shaders within draw-call budgets (Article 6).
  - *Scope vs. Gate:* Cut anything that does not strengthen the 30-second core verb (Article 1, Article 7).
  - *Intuition vs. Evidence:* Helium playtest frames and 1,000-seed sim percentiles beat intuition (Article 6).
