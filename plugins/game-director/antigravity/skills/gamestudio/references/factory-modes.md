# Game Studio Factory Modes & Swarm Protocol

Private reference for `/gamestudio`. Never expose as a standalone skill.

## Choosing the factory mode

| Signal | Mode | Typical active waves |
| --- | --- | --- |
| New game pitch, major new feature pillar, pre-prod specs, vertical slice from scratch, or full studio production run | **Mode A: Full Staged Factory (`staged`)** | Stages 0 -> 5 (enter at current project stage) |
| Existing playable repo/prototype, "make it feel better", playtest & polish sprint, bug-bash, or rapid greybox-to-polish iteration | **Mode B: Iterative Playtest Loop (`playtest-loop`)** | Baseline -> 1..3 bounded Build / Helium-Playtest / Fix cycles |

Under `guided`, ask once only if the request is genuinely ambiguous between `staged` and `playtest-loop`. Under `full`, choose automatically and record under **Decided for you**.

---

## Mode A: Full Staged Factory Pipeline (`staged`)

Each stage ends with a concrete gate artifact or verified check before opening the next (Article 7). Enter at whichever stage matches the repository's current state rather than redoing completed stages (Article 11).

### Stage 0 — Greenlight Pitch & Studio Pillars
- **Active seats:** Coordinator + `lead-designer` (plus `art-director` and/or `narrative-designer` when tone/visual identity is central).
- **Outputs:** 3–5 razor-sharp **Design Pillars**, core player fantasy, target platform/engine decision, and an explicit **Cut List / Anti-Scope** (what this milestone deliberately excludes, Article 1).
- **Gate:** Every downstream decision must trace back to a Pillar; reject features that contradict a Pillar.

### Stage 1 — Pre-Production Blueprints (Parallel Spec Wave)
- **Active seats (only those relevant to the slice):**
  - `lead-designer`: 1-page feature GDD, 3Cs spec, core loop, state machine & initial tuning table.
  - `ux-vfx`: HUD layout & safe zones, diegetic signifiers, 3-beat VFX palette & accessibility spec.
  - `level-designer`: world scale metrics (`metrics gym` table), greybox blockout layout, sightlines & encounter beats.
  - `art-director`: compact Art Bible, 60-30-10 color script, value hierarchy & lighting mood.
  - `economy-designer`: faucet/sink flow, progression/loot curves & headless simulation targets.
  - `audio-designer`: SFX cue sheet (UI, foley, telegraphs, impacts) & adaptive music state map.
  - `narrative-designer`: world/tone sheet, FTUE onboarding beats, bark triggers & UI microcopy rules.
- **Coordinator synthesis:** Reconcile cross-discipline conflicts on the board, lock shared data schemas & tuning file paths (`tech-architect` reviews interfaces), and honor `planApproval: ask` before implementation begins.

### Stage 2 — Greybox Vertical Slice (Playable First)
- **Active seats:** `tech-architect` + `level-designer` + `lead-designer` (tuning data) + `economy-designer` (when systems/balance math is core).
- **Standard:** Follow `sop-vertical-slice` and the single matched `engine-*` skill. Primitive semantic geometry, deterministic fixed-timestep loop, externalized tuning data (zero magic numbers in frame loops), clean reset/restart (Article 4), and passing automated build/unit/simulation checks.
- **Gate:** Playable greybox compiles cleanly with zero runtime/shader errors and deterministic sim checks green.

### Stage 3 — Presentation, UX/VFX, Art & Audio Pass
- **Active seats:** `ux-vfx` + `art-director` + `audio-designer` + `narrative-designer` (with `tech-architect` enforcing frame/draw-call/GC budgets).
- **Standard:** Enforce the **1-Pilot Asset Gate** (`art-director`) before batching models/sprites/materials; wire 3-beat VFX + clamped/toggleable juice (`ux-vfx`); layer randomized SFX & headroom-safe bus mixing (`audio-designer`); keep copy crisp and diegetic (`narrative-designer`).
- **Gate:** Visually coherent, playable build within frame-time and draw-call budgets.

### Stage 4 — Iterative Helium Playtest & Polish Loop
- **Active seats:** `playtester` (**pinned to Gemini Helium**) + owning fix seats on demand.
- **Standard:** Execute bounded real-input player journeys per `sop-playtest` and `roles/playtester.md`. Visually inspect every frame/contact sheet, log `P0`/`P1`/`P2` tickets to owning seats, fix root causes one system at a time (Article 5, Article 7), rebuild, and re-playtest with before/after visual proof.
- **Stop cap:** Maximum 3 playtest-fix cycles per milestone unless the user explicitly asks to continue.

### Stage 5 — Studio Milestone Gate & Handoff
- Land all `workspace: "share"` changes into the coordinator working copy, run final build/test checks without masking exit codes, copy all cited screenshots/contact sheets/videos into the conversation artifact directory outside Git, restore clean runtime/save state (Article 4), `swarm(action: "kill")` finished workers, and write the **Studio Milestone Summary Artifact**.

---

## Mode B: Iterative Playtest-Driven Factory Loop (`playtest-loop`)

Built for fast "build -> play -> feel -> fix" iteration when you want a playable prototype polished quickly:

1. **Baseline & Matrix (Cycle 0):** Confirm a fresh build is runnable (or have `tech-architect` + `lead-designer` build a minimal playable greybox slice first). Define a bounded playtest scenario matrix covering real player journeys, target viewports (including split-screen when relevant), and a ~10–15 min per-pass capture cap.
2. **Helium Playtest Sweep:** Spawn `playtester` pinned to **Gemini Helium** (`workspace: "inherit"`). Execute 1 clean pass per scenario, inspect every screenshot/contact sheet directly via multimodal reading, capture telemetry, and post ranked `P0`/`P1`/`P2` studio tickets tagged with the owning specialist (`@ux-vfx`, `@lead-designer`, `@tech-architect`, `@level-designer`, `@audio-designer`, `@economy-designer`).
3. **Targeted Fix Wave:** Spawn ONLY the seats that own active `P0`/`P1` tickets (plus high-leverage `P2` game-feel wins when cheap). Assign strictly disjoint file slices (or `workspace: "share"` merged cleanly before verify). Fix root causes (Article 5)—never paper over symptoms with fragile guards.
4. **Regression Re-Playtest:** Rebuild and send a fresh sweep task to `@playtester` (or spawn a fresh `playtester` to avoid anchoring bias) verifying exact before/after frames and telemetry deltas.
5. **Exit Condition:** Stop as soon as `P0 == 0 && P1 == 0`, or after **3 cycles** (whichever comes first). Surface remaining `P2` polish items under **Next steps** and human subjective feel questions under **Playtest & feel check**.

---

## Swarm Board Operating Protocol

### 1. Boot & Model Resolution
```text
1. swarm(action: "title", title: "<Game / Milestone> Studio")
2. swarm(action: "models")  -> locate exact Gemini Helium model string (prefer "Gemini Helium (High)")
3. swarm(action: "add", name: "<seat>", brief: "...", [model], [workspace])
```
- Always pin `playtester` to the resolved **Gemini Helium** model string.
- Leave `model` omitted on all 8 creative/design/engineering seats so they inherit the coordinator's flagship model (unless overridden by user or `.zstack/config.json`).
- If a worker hits quota/capacity, use `swarm(action: "model", ...)` to switch models rather than killing and restarting its conversation.

### 2. Wave & Workspace Hygiene
- **Never exceed 20 live workers** (full bench is 9; typically 2–5 live per wave). Kill finished stage workers AFTER landing their workspace edits and copying their proof artifacts out.
- **Disjoint ownership or `share`:** Before spawning parallel writers, declare exact file ownership in every brief so two seats never collide on the same scene, prefab, or script. If using `workspace: "share"`, merge/land and test inside the coordinator workspace before `kill`.
- **Single source of truth for proofs:** `playtester` runs in `workspace: "inherit"` and saves captures to an outside-Git temp/artifact path. Coordinator verifies every image/video path exists on disk and copies final embeds into the conversation artifact directory.

### 3. Cross-Discipline Arbitration Rules
When bench specialists disagree on the board:
- **UX/VFX vs. Performance (`ux-vfx` / `art-director` vs. `tech-architect`):** Keep the visual read/telegraph clarity (Article 8) while switching implementation technique (e.g., instanced particles, baked LUT/rim shader, pooled bursts) to stay inside frame/draw-call budgets (Article 6).
- **Scope Creep vs. Ship Gate (`lead-designer` / `narrative-designer` vs. Milestone):** Cut or defer any mechanic that does not strengthen the core 30-second verb (Article 1, Article 7).
- **Design Intuition vs. Data (`lead-designer` vs. `economy-designer` / `playtester`):** Observed Helium playtest frames and 1,000-seed simulation percentiles beat intuition every time (Article 6).
