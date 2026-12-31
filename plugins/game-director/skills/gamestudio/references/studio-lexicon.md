# Game Studio Craft Lexicon & AI Asset Standards

Private studio vocabulary for `/gamestudio`. Every term maps to an observable bar—never empty buzzwords.

## 1. Design, Systems & Economy (`lead-designer`, `economy-designer`)

- **Core Loop (Micro 5–30s / Meso 3–20m / Macro):** Moment-to-moment verb -> encounter objective -> meta progression.
- **MDA (Mechanics -> Dynamics -> Aesthetics):** Author *Mechanics* (rules/data) to create emergent *Dynamics* evoking target *Aesthetics*.
- **3Cs (Character, Camera, Controls):** Accel/decel, turn inertia, camera lookahead/damping/occlusion, input latency—nail before content.
- **Action Frame Anatomy:** *Startup* (telegraph) -> *Active* (hitbox) -> *Recovery* (punish), plus *Cancel Frames*, *I-Frames*, and *Hyper-Armor*.
- **Responsiveness Primitives:** *Coyote Time* (`80–130ms`), *Input Buffering* (`100–160ms`), generous player *Hitboxes* vs. fair *Hurtboxes*, *Silent Tutorial / FTUE*.
- **Economy Telemetry:** *Faucets*, *Sinks*, *Velocity*, *TTK* & *EHP*, *Pity Timer / Bad-Luck Protection*, *Flow Channel*, hunting *Dominant Strategies*, *Degenerate Loops*, and *Soft-Locks*.

## 2. UX, VFX ("Juice") & 3D Art (`ux-vfx`, `art-director`)

- **200ms Visual Hierarchy & Squint Test:** Instant eye lock on (1) player, (2) threat/telegraph, (3) objective, (4) HUD. Blurred greyscale frames must preserve crisp *Silhouette* and *Figure-Ground Separation*.
- **60-30-10 Value Zoning:** 60% calm playable floor, 30% structural mid-ground, 10% high-contrast foreground/hazards/VFX.
- **UI Diegesis, Sculpted 9-Slice Kits & Ergonomics:** *Diegetic*, *Spatial*, *Non-Diegetic*, *Meta*; obey *Fitts's Law*, *Hick's Law*, and split-screen *Safe Zones*. Build game menus on a sculpted **9-Slice UI Framework** (e.g., CC0 Kenney UI Pack & Prompts) with `normal`/`hover`/`pressed` states verified via **2x Control-Zoom QA**—never flat rectangles or pinched football buttons.
- **3-Beat VFX Lifecycle:** (1) *Anticipation* telegraph -> (2) *Active Peak* (flash, *Hit-Stop* `30–80ms`, *Squash & Stretch*, clamped *Micro Camera Shake*) -> (3) *Follow-Through / Dissipation*. Guard *Overdraw*, use *Fresnel / Rim* reads, pair color with shape + motion + audio (`reduceMotion`, high-contrast).
- **3D Craft & Tripo3D (`tripo-3d`):** Enforce *Texel Density*, *LOD* budgets (`tripo_decimate`), *Smart UV*, feet-at-origin pivots, and **1-Pilot Asset Gate**. Post-greybox: concept (`t_pose` for rigs) -> spend confirm (or honor explicit auth) -> `tripo_image_to_3d` / `tripo_multiview_to_3d` (explicit `pbr`, `v3.0`/`v2.5` rig, GLB/FBX) -> in-engine bounds/disposal check before batching. Use Studio Web fallback if API has `0` credits and authorized.

## 3. Level, Audio & Narrative (`level-designer`, `audio-designer`, `narrative-designer`)

- **Level Grammar:** *Greybox*, *Metrics Gym*, *Golden Path*, *Leading Lines*, *Vista / Weenie* landmark, *Breadcrumbing*, *Valves*, *Loopbacks*, *Sightlines & Choke Points*.
- **Audio Craft & ElevenLabs:** Layer *Whoosh* + *Contact Transient* (hit only) + *Foley/Low Accent*; *Anti-Machine-Gun* pitch (`+/-5–10%`) & gain jitter + round-robin; buses (`VO`/`SFX`/`UI`/`Music`/`Ambience`) with *Sidechain Ducking* (`-4` to `-6 dB`) & `-14` to `-16 LUFS`; *Vertical Remix* / *Horizontal Re-Sequencing*. Post-greybox: **ElevenLabs SFX** & **TTS/Voice** via 1-pilot + spend confirm on one `flow_id` (procedural fallback).
- **Narrative Craft (10 Laws):** *In Medias Res*, *But/Therefore*, *Chekhov*, *Hitchcock Suspense*, *Iceberg 20/80*, *Escalating Stakes*, *Rule of Three*, *Pixar 2+2*, *Conservation*, *Peak-End* (`game-design` `references/storytelling-laws.md`), *World Bible*, *Environmental Storytelling*, cooldown *Barks*, crisp *Microcopy* (zero lorem/TODO).

## 4. Anti-Slop Studio Laws

1. Reject generic neon-purple AI palettes, blown-out bloom, flat boxy dev containers, pinched 9-slice buttons/pills, floating/backwards rigs, and dark-on-dark HUDs.
2. Zero hardcoded gameplay/VFX/audio magic constants in frame loops—externalize tuning tables.
3. Zero paid Tripo3D/ElevenLabs runs before greybox locks or without user authorization (honor explicit upfront auth while verifying 1 pilot asset before batching).
4. Zero "feels great" claims or soft `"PASS WITH FOLLOW-UP"` verdicts—require live **Gemini Helium** full-frame + **2x UI control-crop** proof, remote-safe base64 galleries for multi-shot runs, and human feel handoff.
