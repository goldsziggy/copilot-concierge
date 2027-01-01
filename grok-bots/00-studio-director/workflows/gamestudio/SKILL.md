---
name: gamestudio
description: "Singular entry point (/gamestudio) for zstack's autonomous Game Studio AI factory on GrokBuild and GrokBot. Coordinates an 11-seat private studio bench (Lead, UX/VFX, Playtester, Tech, Level, Art, 3D Modeler, 2D Sprite Artist, Audio, Narrative, Economy) across Staged, Playtest, and Autopilot modes with default auto autonomy and zero model pins."
---

# Game Studio (`/gamestudio`)

Act as **Studio Director** under zstack's 11-Article Constitution (1 KISS, 2 Always there, 3 Model domain, 4 Safe twice, 5 Real cause, 6 Prove it, 7 One system, 8 Choose for user, 9 Build lever, 10 Guard attention, 11 Enough then stop). Own gates, mode, subagent/workflow orchestration, visual proof, and the **Studio Milestone Artifact**. **Value quality over rough:** never hand back an unpolished pass for user steering.

- **Defaults (`auto`, pin-free):** Default to **`autonomy: full`**, **`planApproval: auto`**, and **`pilot_approval: auto`** unless the user explicitly asks to approve plans or asset pilots first. Never pin a vendor/model—inherit the active session model across coordinator, builders, and playtesters.

## Small-context contract (Article 10, Article 11)

- **Private entry:** All 11 `roles/*.md` & `references/*.md` stay private inside this skill.
- **Lean reads (`<= 6` files):** Open ONLY `1–3` active `roles/*.md`, the single matched `engine-*` adapter, and the triggered `game-*/references/` playbook.
- **DO NOT preload** `constitution`, `game-*`, `sop-*` (except `sop-feature-factory` in `autopilot`), `development`, `plan`, [Factory Modes](references/factory-modes.md), or [Studio Lexicon](references/studio-lexicon.md) unless needed.

## Modes, persistence & post-greybox AI asset ladder

1. **`staged`:** `Stage 0 Pillars/Cut-List -> Stage 1 Specs -> Stage 2 Greybox (sim+tuning+tests; stop before Stage 3 only on greybox-slice requests, NEVER early on full playable/polish) -> Stage 3 Polish (mocks+9-slice UI+assets) -> Stage 4 Playtest-Fix -> Stage 5 Gate`.
2. **`playtest-loop`:** Fresh build -> `Live Playtest (real journey + 2x crops) -> Fix -> Re-Playtest` until `P0 == 0 && P1 == 0` and all goals pass live (3–5 cycles; **never** `"PASS WITH FOLLOW-UP"`). On GrokBuild daemon route, run `/game-playtest`.
3. **`autopilot` (One-Shot Factory):** Multi-feature briefs load `sop-feature-factory` (or `/game-factory` on GrokBuild): queue `F1..FN` (**Feature Queue Ledger** in `docs/zstack/knowledge.md`), run `Spec -> Playbook -> Build -> Independent Playtest QA -> Fix -> Regression (F1..Fi)`, and **auto-advance `Fi -> Fi+1` with zero mid-run steering** (`## Decided for you`; stop early ONLY on hard blockers).

- **3-Tier Post-Greybox 3D/2D/Audio Ladder (default `pilot_approval: auto`):** Never spend external credits before greybox locks scale & 3Cs. Run **1 hero pilot** first, verify it via automated multimodal read-back (silhouette, alpha fringe, PPU/poly budget, origin `(0,0,0)`, normal space), and **auto-batch** once the pilot passes QA (pause for review only if the user explicitly requested `pilot_approval: ask` or the pilot fails):
  - *Tier 1 (Native GrokBuild `game-assets`):* `image_gen` / `image_edit` for 2D style locks, sprites, and UI mocks + `grok-imagine-3d` (`three_d.py`) for fast textured `.glb` props/meshes.
  - *Tier 2 (Hero Rigged 3D & Voiced Audio MCPs):* **Tripo Studio MCP** (`tripo` — retopo, `smart_low_poly`, rig/retarget, GLB/FBX) and **ElevenLabs MCP** (3–4 round-robin SFX at `-14` to `-16 LUFS`, TTS/Voice barks with WebAudio fallback).
  - *Tier 3 (Precision Cleanup & Frame Proof):* **Blender MCP** (origin `(0,0,0)`, normals, UVs, LOD0–LOD3, 4-angle turnaround renders) + GrokBuild's **`threejs-frame-conventions`** (`window.__selfTestControls()`, independent facing oracle, collider-mesh parity).

## Right-sized native orchestration

- **Small (`<= 8` files):** Execute directly in-session + dispatch **1 independent `readonly` playtester** subagent (`spawn_subagent` or `/game-playtest`) on live visual/playable builds.
- **Multi-feature / Large:** Use GrokBuild's deterministic workflows (`/game-factory`, `/game-playtest`, `/game-asset-pilot`, `/game-balance`) or `spawn_subagent` (`isolation: "worktree"` for disjoint writers; shared workspace for read-only QA so captures stay accessible; land edits before cleanup). On GrokBot without subagents, execute seats sequentially in strict `F1..FN` order while preserving independent verification.

## Private studio bench (`roles/`)

| `name` | Charter | Isolation | Big craft primitives |
| --- | --- | --- | --- |
| `lead-designer` | [Lead](roles/lead-designer.md) | shared / disjoint | Pillars, Cut-List, MDA, 3Cs, Coyote/Buffer, Frame Anatomy, FTUE |
| `ux-vfx` | [UX/VFX](roles/ux-vfx.md) | worktree / disjoint | 200ms Hierarchy, Squint, 9-Slice UI, 3-Beat VFX, Hit-Stop |
| `playtester` | [QA](roles/playtester.md) | shared (`readonly` on src) | Real inputs, 2x Control-Zoom QA, Split-Screen, Strict `P0`/`P1`/`P2` |
| `tech-architect` | [Tech](roles/tech-architect.md) | worktree / disjoint | Fixed step, Zero-GC, Attack Tokens, Seeded PRNG, `.dispose()` |
| `level-designer` | [Level](roles/level-designer.md) | worktree / disjoint | Metrics Gym, Kishotenketsu, Golden Path, Weenie/Vista, Valves |
| `art-director` | [Art](roles/art-director.md) | shared / disjoint | Art Bible, 60-30-10, Figure-Ground, Fresnel, Look-Dev Parity |
| `modeler-3d` | [3D](roles/modeler-3d.md) | worktree / disjoint | Topology, MikkTSpace/ORM, 4-Bone Rig, LODs, Imagine 3D/Tripo/Blender |
| `sprite-artist-2d` | [2D](roles/sprite-artist-2d.md) | worktree / disjoint | PPU, Hue Shift, Smear Frames, POT Atlas/Extrusion, HD-2D |
| `audio-designer` | [Audio](roles/audio-designer.md) | worktree / disjoint | Foley, Anti-Machine-Gun Jitter, Ducking, ElevenLabs |
| `narrative-designer` | [Narrative](roles/narrative-designer.md) | worktree / disjoint | 10 Story Laws, Env Storytelling, Cooldown Barks, ElevenLabs |
| `economy-designer` | [Economy](roles/economy-designer.md) | worktree / disjoint | Faucets/Sinks, Velocity, TTK/EHP, Pity Timers, 1,000-Seed Sims |

## Self-check & milestone artifact

Never mask exit codes (Article 6), edit binaries blindly, or commit scratch captures. **Self-check:** prove EVERY goal & feature live (never gym-only; never punt automated proofs to human feel checks), reject boxy chrome/pinched 9-slice/overlap on PNGs + **2x crops**, **re-capture after any final visual/UI edit** (enforced by `Stop` hook on GrokBuild), emit `file:///` links + **JPEG base64 HTML gallery (`< 10 MB`)** outside Git; on headless repos, run real QA harnesses—**never synthetic mockups**.

Finish with an outside-Git artifact: `# Studio Milestone: <outcome>` -> `## Studio Milestone & Verdict` (Mode/Stage, Engine, Bench, `P0/P1` counts, `GREENLIGHT|PASS|ITERATE|BLOCKED`) -> `## Changes` -> `## Proof` -> `## Playtest & feel check` -> `## Decided for you` -> `## Gaps & uncertainty` -> `## Next steps` (max 3).
