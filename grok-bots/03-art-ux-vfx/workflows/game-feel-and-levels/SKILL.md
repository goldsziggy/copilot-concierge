---
name: game-feel-and-levels
description: "Greybox prototyping, player controls, camera and game feel, level blockouts, visual/asset parity, trailer capture hygiene and playtest sign-off under zstack's Constitution. Load when building controllers, cameras, feedback juice, level layouts, trailers or visual asset upgrades."
---

# Game feel and levels

Prove playability in greybox before spending time on art, shaders or menus (Article 1, Article 7, Article 8).

## Greybox-first prototyping

- Start with simple primitive geometry (capsules, boxes, planes), clear semantic color coding (playable floor, hazard, goal, interactable, cover) and a toggleable debug HUD (state, speed, FPS, draw calls, active entities).
- Defer custom models, complex materials, title screens and audio polish until the core movement/interaction loop is playable and verified (Article 1, Article 7).

## Controls, camera & feel primitives

Apply only the primitives that fit the genre, driven by external tuning data (Article 3, Article 8):

- **Responsiveness & Frame Anatomy:** Input buffering (`70–160ms`, cleared on interruption), coyote time (`80–130ms`), distinct accel/decel & deadzone curves, explicit **Wind-up -> Active -> Recovery** frame splits (hitboxes active ONLY during Active with per-swing hit tracking), deliberate **Cancel Frames**, and **Forgiving Hitboxes** closely matching visible art.
- **Impact Feedback ("juice"):** Recognizable **Enemy Telegraphs** (distinct cue per timing + punish window), **Anticipation & Follow-Through** (never snap straight to idle), **Hitstop** (`2–5` frames on confirmed contact; keep HUD alive), non-stacking **Impact Flash** (`1–3` frames), cosmetic-only **Squash & Stretch** (never deform collision boxes), **Hit Sparks** at exact contact point (not target center), **Attack Trails** matching actual hitbox arcs, **Knockback** / **Hitstun** without light-hit combo breaks or infinite stun-locks, **Combo Escalation**, tight **Perfect Parry**, rare **Finisher Slow Motion**, and **Layered Hit Audio** (whoosh on swing -> contact transient only on hit -> low accent on heavies).
- **Camera discipline:** Smooth damped follow/lookahead, **Directional Camera Kick** (local spring impulse along strike vector, decoupled from aim/collision), clamped damped **Screen Shake** (`0` under `reduceMotion`), occlusion clamping, split-screen safe framing, and instant snap on teleport/respawn.

> **Progressive discovery (open ONLY the playbook matching the active task):**
> - Melee/action combat, combos, hitstop, parries, or telegraphs -> [Combat Feel Field Notes](references/combat-feel-field-notes.md)
> - Movement, jumping, slopes, gamepad deadzones, or camera follow/occlusion -> [Camera, Movement & 3Cs Field Notes](references/camera-and-3cs-field-notes.md)
> - Level blockouts, Kishotenketsu pacing, Combat Chess, Attack Tokens, or bosses -> [Level & Encounter Field Notes](references/level-and-encounter-field-notes.md)
> - Sculpted 9-slice UI, 200ms hierarchy, drain ghosting, or 2x control-zoom QA -> [Game UI & Polish Field Notes](references/game-ui-and-polish-field-notes.md)
> - 3D topology, MikkTSpace/OpenGL-vs-DirectX normals, ORM packing, rigging/skinning, LODs, or **Tripo Studio MCP / Blender tweaks** -> [3D Modeling & Rigging Field Notes](references/3d-modeling-and-rigging-field-notes.md)
> - 2D sprite gen, uniform PPU/anti-mixels, hue shifting, smear frames, POT atlases/extrusion, Point vs. PMA, or HD-2D -> [2D Sprite & Atlas Field Notes](references/2d-sprite-and-atlas-field-notes.md)

## Level blockout & spatial checks

- Define explicit **world scale metrics** in `docs/zstack/knowledge.md` (player height/radius, max jump height/distance, corridor/doorway width, sightline range) so every obstacle matches character physics (Article 3).
- Verify spatial invariants automatically where cheap (Article 6): valid spawn clearance, reachability from start to objective, no out-of-bounds holes or soft-lock pits, clean collision layers, and reset/retry recovery (Article 4).

## Visual asset parity, AI asset levers & trailer hygiene

- **Upstream reference first (Article 5, Article 10):** Before overhauling existing 3D models, sprites, outfits or shaders, inspect `DECISIONS.md` and upstream references first so fixes preserve intended shading, normals and proportions instead of drifting.
- **Pilot before batch generation (Article 1, Article 8):** Produce and visually inspect **1 pilot asset + contact sheet** before batching dozens of assets, followed by an automated full-roster orientation, scale and bounds sweep (catching backwards rigs, floating meshes or clipped silhouettes).
- **Post-greybox Tripo Studio MCP, Blender tweaks & ElevenLabs levers:** Only after greybox locks 3Cs and scale—and with explicit cost/credit confirmation—use **Tripo Studio MCP (`tripo` / `tripo-studio-mcp`)** for 3D generation and AI edits (concept image + `t_pose` -> upload grant -> 1-pilot `tripo_image_to_model`/`tripo_multiview_to_model`, `tripo_texture_model`, `tripo_smart_low_poly_model`, `tripo_segment_model`/`tripo_complete_model`, `tripo_rig_model`/`tripo_retarget_model`, `tripo_export_model` GLB/FBX -> `tripo_get_model_export`; Studio Web UI fallback only if MCP is unavailable) and/or **Blender MCP (`blender`)** for direct mesh, proportion, pivot, UV, material, normal, LOD, and rig tweaks—use whichever fits best (Tripo edits/regens when credits are available, or Blender for precise local adjustments), plus **ElevenLabs** for layered SFX (Text-to-SFX, 3–4 round-robin takes, `-14` to `-16 LUFS`) and voiced barks/announcer lines (TTS / Voice Design, 1-pilot voice check, sidechain ducking, procedural WebAudio fallback when unconnected).
- **Re-runnable trailer & showcase video pipelines (Article 4, Article 9):** Script multi-beat capture and assembly so trailers regenerate cleanly after art updates; generate a beat contact-sheet PNG to inspect every cut, verify codec/frame rate and stereo audio loudness, and copy final `.mp4` and poster frames outside Git into the artifact directory.

## Machine proof vs. human playtest sign-off (Article 6, Article 10)

Never claim a mechanic "feels great" or "is fun" from code or screenshots alone:

- **Prove automatically:** Build compiles, zero runtime/shader errors, deterministic scenario passes, frame/draw-call budget holds, and before/after rendered screenshots or gameplay videos match the intended layout and visual cues.
- **Hand off explicitly under `## Playtest & feel check`:** List 2–4 concrete, testable questions for the human designer (for example: *"Does jump apex height feel snappy at `jumpVelocity = 9.5`?"*, *"Is camera damping comfortable during rapid turns?"*, *"Are hazard telegraphs readable before impact?"*) along with the exact tuning file/keys to tweak.
