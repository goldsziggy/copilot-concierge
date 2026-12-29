# Game Studio Craft Lexicon & AI Asset Standards

Private studio vocabulary for `/gamestudio`. Every term maps to an observable design, visual, audio, or engineering bar—never empty buzzwords.

## 1. Design, Systems & Economy (`lead-designer`, `economy-designer`)

- **Core Loop (Micro 5–30s / Meso 3–20m / Macro sessions):** Moment-to-moment verb -> encounter objective -> meta progression.
- **MDA (Mechanics -> Dynamics -> Aesthetics):** Author *Mechanics* (rules/data) to create emergent *Dynamics* (behavior) evoking target *Aesthetics* (fantasy, challenge, discovery).
- **3Cs (Character, Camera, Controls):** Movement accel/decel, turn inertia, camera lookahead/damping/occlusion, input latency—nail before content.
- **Action Frame Anatomy:** *Startup / Anticipation* (telegraph) -> *Active* (live hitbox) -> *Recovery* (punish window), plus *Cancel Frames*, *I-Frames*, and *Hyper-Armor*.
- **Responsiveness Primitives:** *Coyote Time* (`80–130ms`), *Input Buffering* (`100–160ms`), generous player *Hitboxes* vs. fair *Hurtboxes*, *Silent Tutorial / FTUE* (safe sandbox -> light risk -> twist).
- **Economy Telemetry:** *Faucets* (sources), *Sinks* (drains), *Velocity*, *TTK* (Time-To-Kill) & *EHP* (Effective HP), *Pity Timer / Bad-Luck Protection*, *Flow Channel*, hunting *Dominant Strategies*, *Degenerate Loops*, and *Soft-Locks*.

## 2. UX, VFX ("Juice") & 3D Art (`ux-vfx`, `art-director`)

- **200ms Visual Hierarchy & Squint Test:** Instant eye lock on (1) player, (2) threat/telegraph, (3) objective, (4) HUD. Blurred greyscale frames must preserve crisp *Silhouette* and *Figure-Ground Separation*.
- **60-30-10 Value Zoning:** 60% calm playable floor/world, 30% structural mid-ground, 10% high-contrast interactive foreground/hazards/VFX.
- **UI Diegesis & Ergonomics:** *Diegetic* (in-world), *Spatial* (world-anchored), *Non-Diegetic* (HUD), *Meta* (screen pulse); obey *Fitts's Law*, *Hick's Law*, and 1P/2P/4P split-screen *Safe Zones*.
- **3-Beat VFX Lifecycle:** (1) *Anticipation* telegraph -> (2) *Active Peak* (flash, *Hit-Stop* `30–80ms`, *Squash & Stretch*, clamped directional *Micro Camera Shake*) -> (3) *Follow-Through / Dissipation* (clean clear). Guard *Overdraw*, use *Fresnel / Rim* reads, and pair color with shape + motion + audio for accessibility (`reduceMotion`, high-contrast).
- **3D Craft & Tripo3D (`tripo-3d`):** Enforce *Texel Density*, *LOD* budgets (`tripo_decimate`), *Smart UV* / retopology, feet-at-origin pivots, and **1-Pilot Asset Gate**. For 3D meshes post-greybox, leverage **Tripo3D**: concept image (`t_pose` for rigs) -> user approval + explicit credit/cost confirmation -> `tripo_image_to_3d` / `tripo_multiview_to_3d` (explicit `pbr: false/true`, `v3.0` biped / `v2.5` animal rig, GLB/FBX) -> in-engine bounds/silhouette/disposal verification before batching.

## 3. Level, Audio & Narrative (`level-designer`, `audio-designer`, `narrative-designer`)

- **Level Grammar:** *Greybox / Whitebox*, *Metrics Gym*, *Golden Path*, *Leading Lines*, *Vista / Weenie* landmark, *Breadcrumbing*, *Valves* (one-way drops), *Loopbacks* (shortcuts), *Sightlines & Choke Points*.
- **Audio Craft & ElevenLabs:** Layer *Transient* + *Foley* + *Sweetener*; apply *Anti-Machine-Gun* pitch (`+/-5–10%`) & gain jitter + round-robin takes; route explicit buses (`VO`/`SFX`/`UI`/`Music`/`Ambience`) with *Sidechain Ducking* (`-4` to `-6 dB`) and headroom (`-14` to `-16 LUFS`); use *Vertical Remix* / *Horizontal Re-Sequencing* for adaptive music. Post-greybox, leverage **ElevenLabs Sound Effects (Text-to-SFX)** (3–4 round-robin takes) and **ElevenLabs Text-to-Speech / Voice Design** (consistent character/announcer voice IDs) via **1-pilot cue/voice + explicit credit/cost confirmation** before batching, with procedural WebAudio fallback when unconnected.
- **Narrative Craft:** *World Bible*, *Environmental Storytelling*, cooldown-gated *Barks*, crisp *UI Microcopy* (zero lorem/TODO filler).

## 4. Anti-Slop Studio Laws

1. Reject generic neon-purple AI palettes, blown-out bloom, floating/backwards rigs, and dark-on-dark unreadable HUDs.
2. Zero hardcoded gameplay/VFX/audio magic constants inside frame loops—always externalize tuning tables.
3. Zero paid Tripo3D or ElevenLabs runs before greybox locks or without explicit user cost/credit confirmation.
4. Zero "feels great" claims without live **Gemini Helium** playtest visual/telemetry proof and human feel handoff.
