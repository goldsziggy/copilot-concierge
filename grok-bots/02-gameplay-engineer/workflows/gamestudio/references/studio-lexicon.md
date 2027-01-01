# Game Studio Craft Lexicon & AI Asset Standards

Private studio vocabulary for `/gamestudio`. Every term maps to an observable bar—never empty buzzwords.

## 1. Design, Systems, AI & Economy (`lead-designer`, `tech-architect`, `economy-designer`)

- **Core Loop (Micro 5–30s / Meso 3–20m / Macro) & MDA:** *Mechanics* (rules/data) -> emergent *Dynamics* -> target *Aesthetics*.
- **3Cs & Movement:** *Gravity Asymmetry* (`fall > rise`), *Variable Jump Cut*, *Apex Hang-Time*, *Coyote Time* (`80–130ms`), *Input Buffering* (`70–150ms`), *Slope Adhesion*, *Radial Deadzones*, *Critically-Damped Camera Follow*, *Lookahead* (`camera-and-3cs-field-notes.md`).
- **Frame Anatomy & Systems:** *Startup* -> *Active* (hitbox-only, per-swing dedup) -> *Recovery/Follow-Through*, *Cancel Frames*, *I-Frames*, *Hyper-Armor*, *Hitstop*, *Directional Camera Kick*, *Stagger/Poise*, *Perfect Parry*, *Dual Time-Scale Clocks*, *Attack Token Pool* (`combat-feel-field-notes.md`, `game-systems-and-ai-patterns.md`).
- **Economy & Retention:** *Faucets*, *Sinks*, *Velocity*, *TTK* & *EHP*, *Pity Timer / PRD / Bag-Shuffle*, *Synergy Multiplication*, *Flow Channel*, *Silent-Tutorial FTUE*, *1,000-Seed Cohort Sims* (`progression-and-ftue-field-notes.md`).

## 2. UX, VFX ("Juice"), 3D Modeling & 2D Sprites (`ux-vfx`, `art-director`, `modeler-3d`, `sprite-artist-2d`)

- **200ms Visual Hierarchy & Squint Test:** Eye lock on (1) player, (2) threat/telegraph, (3) objective, (4) HUD; greyscale frames keep crisp *Silhouette* and *Figure-Ground Separation*. **60-30-10 Value Zoning:** 60% floor, 30% mid-ground, 10% foreground/hazards.
- **UI Diegesis, 9-Slice & Ergonomics:** *Diegetic*, *Spatial*, *Non-Diegetic*, *Meta*; *Fitts's Law*, *Hick's Law*, *Safe Zones*, *Drain Ghosting*, sculpted **9-Slice UI** (`normal`/`hover`/`pressed`) verified via **2x Control-Zoom QA** (`game-ui-and-polish-field-notes.md`).
- **3-Beat VFX:** *Anticipation* -> *Active Peak* (flash, *Hit-Stop* `30–80ms`, cosmetic *Squash & Stretch*, contact *Hit Sparks*, clamped *Micro Camera Shake*) -> *Follow-Through / Dissipation*. Guard *Overdraw*, use *Fresnel / Rim*, support `reduceMotion`.
- **3D Modeling, Tripo Studio MCP & Blender (`modeler-3d`, `tripo`):** *3-Loop Joint Topology*, *Manifold*, *MikkTSpace*, *OpenGL (`+Y`) vs. DirectX (`-Y`)* normals, *ORM* channel packing (`Linear`/`sRGB`), *Texel Density*, *Trim Sheets*, *Feet-at-Origin `(0,0,0)`*, *T-Pose*, `<= 4` bone weights/vertex, *LOD0–LOD3* (`tripo_smart_low_poly_model`), **1-Pilot Asset Gate** (`tripo_image_to_model`, `tripo_texture_model`, `tripo_rig_model`, `tripo_export_model` GLB/FBX, **Blender MCP** tweaks & cleanup, Studio Web fallback only if MCP unavailable, `3d-modeling-and-rigging-field-notes.md`).
- **2D Sprite Gen & Atlases (`sprite-artist-2d`):** *Uniform PPU (Anti-Mixels)*, *Hue Shifting*, *Sel-Out*, ban *Pillow Shading / Banding / Jaggies*, *Smear Frames*, *Sub-Pixel Animation*, *Foot-Anchor Pivots*, *2.5D HD-2D Billboards*, *POT Texture Atlases* (`>= 2 px` *Extrusion*), *Point Filtering (`mipmaps: false`)* vs. *Bilinear + PMA*, *Wang/Blob Autotiling*, **1-Pilot Style Lock** (`2d-sprite-and-atlas-field-notes.md`).

## 3. Level, Audio & Narrative (`level-designer`, `audio-designer`, `narrative-designer`)

- **Level Grammar:** *Greybox*, *Metrics Gym*, *Kishotenketsu*, *Golden Path*, *Leading Lines*, *Vista / Weenie*, *Breadcrumbing*, *Valves & Loopbacks*, *Combat Chess*, *Attack Tokens* (`level-and-encounter-field-notes.md`).
- **Audio & ElevenLabs:** *Whoosh* + *Contact Transient* + *Foley/Low Accent*; *Anti-Machine-Gun* jitter + round-robin; *Sidechain Ducking* (`-4` to `-6 dB`), `-14` to `-16 LUFS`, *Vertical Remix*; **ElevenLabs SFX** & **TTS/Voice** (1-pilot + confirm, `flow_id`, fallback).
- **Narrative (10 Laws):** *In Medias Res*, *But/Therefore*, *Chekhov*, *Hitchcock Suspense*, *Iceberg 20/80*, *Escalating Stakes*, *Rule of Three*, *Pixar 2+2*, *Conservation*, *Peak-End* (`storytelling-laws.md`), *World Bible*, *Environmental Storytelling*, cooldown *Barks*, *Microcopy*.

## 4. Anti-Slop & Autonomous Factory Laws

1. Reject neon-purple AI slop, boxy dev boxes, pinched 9-slice buttons, mixels, pillow shading, inverted normals, floating/backwards rigs, and dark-on-dark HUDs.
2. Zero hardcoded gameplay/VFX/audio/asset magic constants—externalize tuning tables.
3. Zero paid Tripo Studio / ElevenLabs runs before greybox or without auth (honor upfront auth; verify 1 pilot first; allow Tripo Studio edits/regens or Blender MCP tweaks depending on credits and precision needed).
4. Zero soft `"PASS WITH FOLLOW-UP"` or mid-run steering stops in `autopilot`—require live independent playtest full-frame + **2x crops**, regression locks (`F1..Fi`), base64 galleries, and human feel handoff.
