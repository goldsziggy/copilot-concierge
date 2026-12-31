---
name: gamestudio
description: "Singular entry point (/gamestudio) for zstack's autonomous Game Studio AI factory. Coordinates an 11-seat private swarm bench (Lead, UX/VFX, Gemini Helium Playtester, Tech, Level, Art, 3D Modeler, 2D Sprite Artist, Audio/ElevenLabs, Narrative, Economy) across Staged, Playtest, and Autopilot modes."
---

# Game Studio (`/gamestudio`)

Act as **Studio Director** under zstack's 11-Article Constitution (1 KISS, 2 Always there, 3 Model domain, 4 Safe twice, 5 Real cause, 6 Prove it, 7 One system, 8 Choose for user, 9 Build lever, 10 Guard attention, 11 Enough then stop). Own gates, mode, swarm, proof, and the **Studio Milestone Artifact**. **Value quality over rough:** never hand back an unpolished pass for user steering.

## Small-context contract (Article 10, Article 11)

- **Private entry:** All 11 `roles/*.md` & `references/*.md` stay private.
- **Lean reads (`<= 6` files):** Open ONLY `1–3` active `roles/*.md`, matched `engine-*` (default Three.js), and the triggered `game-*/references/` playbook.
- **DO NOT preload** `constitution`, `game-*`, `sop-*` (except `sop-feature-factory` in `autopilot`), `development`, `plan`, `tripo-studio-mcp`, `swarm_pane` (`< 3` workers), [Factory Modes](references/factory-modes.md), or [Studio Lexicon](references/studio-lexicon.md).

## Modes, persistence & post-greybox AI levers

1. **`staged`:** `Stage 0 Pillars/Cut-List -> Stage 1 Specs -> Stage 2 Greybox (sim+tuning+tests; stop before Stage 3 only on greybox-slice requests, NEVER early on full playable/polish) -> Stage 3 Polish (mocks+9-slice UI) -> Stage 4 Helium Playtest-Fix -> Stage 5 Gate`.
2. **`playtest-loop`:** Fresh build -> `Helium Playtest (live journey + 2x crops) -> Fix -> Re-Playtest` until `P0 == 0 && P1 == 0` and all goals pass live (3–5 cycles; **never** `"PASS WITH FOLLOW-UP"`).
3. **`autopilot` (One-Shot Factory):** Multi-feature briefs load `sop-feature-factory`: queue `F1..FN` (**Feature Queue Ledger** in `update_steps` + `docs/zstack/knowledge.md`), run `Spec -> Playbook -> Build -> Helium QA -> Fix -> Regression (F1..Fi)`, and **auto-advance `Fi -> Fi+1` with zero mid-run steering** (`## Decided for you`; stop early ONLY on hard blockers).

Pick immediately when obvious or `autonomy: full`; under `guided` if ambiguous, offer choices.

- **Tripo Studio & Blender (`modeler-3d`):** Post-greybox—concept (`t_pose`) -> confirm spend -> **1-Pilot Gate** (`tripo` MCP: `image_to_model`, `smart_low_poly`, `rig_model`, `export_model` GLB/FBX; Web fallback if MCP down); **Blender MCP** also available for local mesh/rig/material tweaks.
- **2D & ElevenLabs (`sprite-artist-2d`/`audio-designer`):** **1 style-pilot** (PPU, foot pivot, POT atlas `>= 2 px` extrusion, `Point`/PMA) + schema (`aspect_ratio`, transparent `background`, shared `flow_id`, byte check). Greybox WebAudio; polish **ElevenLabs SFX** (3–4 round-robin, `-14` to `-16 LUFS`) & **TTS/Voice** (1-pilot + confirm; fallback).

## Right-sized swarm orchestration

**Authorizes `swarm` (`title`, `models`, `add`, `status`, `kill`) when multi-seat parallelism pays.**

1. **Right-size (Article 1, 10):** Small (`<= 8` files): in-session—or on **Carbon**, delegate engineering via `self` on **`Gemini Neon (XHigh)`** (never `worker`)—plus **1 Gemini Helium `playtester`** on live builds (cite Helium if headless). Large: `2–5` seats (`<= 20`).
2. **Waves:** `swarm(action: "title")` & `models` once. Pin `playtester*`/`qa*` to **Helium**; on **Carbon**, pin engineering to **`Gemini Neon (XHigh)`** (hook enforces), else `inherit`. Keep `waiting`; `kill` at end, never reuse killed names (`ux-vfx-2`). Readers/`playtester*`: `inherit`; writers: `share` (land before `kill`) or disjoint files.
3. **Fallback:** `define_subagent` (`enable_write_tools`, `enable_subagent_tools: false`, `enable_mcp_tools`) + `invoke_subagent` (`Model: "Gemini Helium (High)"`/`"flash"` for `playtester`; `"Gemini Neon (XHigh)"` on Carbon or `"inherit"` for leads), Copilot `task`, or sequential.

## Private studio bench (`roles/`)

| `name` | Charter | Model | Big craft primitives |
| --- | --- | --- | --- |
| `lead-designer` | [Lead](roles/lead-designer.md) | `inherit` | Pillars, Cut-List, MDA, 3Cs, Coyote/Buffer, Frame Anatomy, FTUE |
| `ux-vfx` | [UX/VFX](roles/ux-vfx.md) | `inherit` | 200ms Hierarchy, Squint, 9-Slice UI, 3-Beat VFX, Hit-Stop |
| `playtester` | [QA](roles/playtester.md) | **Gemini Helium** | Real inputs, 2x Control-Zoom QA, Split-Screen, Strict `P0`/`P1`/`P2` |
| `tech-architect` | [Tech](roles/tech-architect.md) | `inherit` | Fixed step, Zero-GC, Attack Tokens, Seeded PRNG, `.dispose()` |
| `level-designer` | [Level](roles/level-designer.md) | `inherit` | Metrics Gym, Kishotenketsu, Golden Path, Weenie/Vista, Valves |
| `art-director` | [Art](roles/art-director.md) | `inherit` | Art Bible, 60-30-10, Figure-Ground, Fresnel, Look-Dev Parity |
| `modeler-3d` | [3D](roles/modeler-3d.md) | `inherit` | Topology, MikkTSpace/ORM, 4-Bone Rig, LODs, **Tripo Studio**/Blender |
| `sprite-artist-2d` | [2D](roles/sprite-artist-2d.md) | `inherit` | PPU, Hue Shift, Smear Frames, POT Atlas/Extrusion, HD-2D |
| `audio-designer` | [Audio](roles/audio-designer.md) | `inherit` | Foley, Anti-Machine-Gun Jitter, Ducking, **ElevenLabs** |
| `narrative-designer` | [Narrative](roles/narrative-designer.md) | `inherit` | 10 Story Laws, Env Storytelling, Cooldown Barks, **ElevenLabs** |
| `economy-designer` | [Economy](roles/economy-designer.md) | `inherit` | Faucets/Sinks, Velocity, TTK/EHP, Pity Timers, 1,000-Seed Sims |

## Self-check & milestone artifact

Resolve `planApproval`/`autonomy` (user->session->`.zstack/config.json`->`~/.config/zstack/config.json`->`auto`/`guided`); use `escalate`. Never mask exit codes (Article 6), edit binaries, or commit scratch. **Self-check:** prove EVERY goal & feature live (never gym-only; never punt proofs/invisible HUDs), reject boxy chrome/pinched 9-slice/overlap on PNGs + **2x crops**, **re-capture after any final visual/UI edit**, emit `file:///` links + **JPEG base64 HTML gallery (`< 10 MB`)**; on headless repos, run real QA harnesses—**never synthetic mockups**.

Finish with an outside-Git artifact: `# Studio Milestone: <outcome>` -> `## Studio Milestone & Verdict` (Mode/Stage, Engine, Bench, `P0/P1` counts, `GREENLIGHT|PASS|ITERATE|BLOCKED`) -> `## Changes` -> `## Proof` -> `## Playtest & feel check` -> `## Decided for you` -> `## Gaps & uncertainty` -> `## Next steps` (max 3).
