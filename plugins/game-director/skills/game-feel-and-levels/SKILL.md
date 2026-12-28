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

- **Responsiveness:** Input buffering (queue jump/attack slightly before landing/recovery), coyote time (brief grace window after leaving a ledge), distinct acceleration vs. deceleration curves, and clean deadzone/sensitivity curves.
- **Readable feedback ("juice"):** Clear telegraph before attacks/hazards, brief hit-stop or recoil on impact, micro camera shake (clamped & toggleable for accessibility), diegetic cues and crisp state-change indicators.
- **Camera discipline:** Smooth damped follow/lookahead, collision/occlusion clamping so the camera never clips inside geometry, consistent framing at target aspect ratios (including 2P/4P split-screen viewports), and safe instant snap on teleport/respawn.

## Level blockout & spatial checks

- Define explicit **world scale metrics** in `docs/zstack/knowledge.md` (player height/radius, max jump height/distance, corridor/doorway width, sightline range) so every obstacle matches character physics (Article 3).
- Verify spatial invariants automatically where cheap (Article 6): valid spawn clearance, reachability from start to objective, no out-of-bounds holes or soft-lock pits, clean collision layers, and reset/retry recovery (Article 4).

## Visual asset parity & trailer capture hygiene

- **Upstream reference first (Article 5, Article 10):** Before overhauling existing 3D models, sprites, outfits or shaders, inspect the repository's design decisions (`DECISIONS.md`) and upstream source asset/reference material first so fixes preserve intended shading, normals and proportions instead of drifting further away.
- **Pilot before batch generation (Article 1, Article 8):** When generating or replacing sets of sprites, outfits or 3D assets (via AI generators or external tools), produce and visually inspect **1 pilot asset + contact sheet** before running a full batch of dozens of assets. After batch updates, run an automated full-roster orientation, scale and bounds sweep (catching backwards rigs, floating blocks or clipped silhouettes).
- **Re-runnable trailer & showcase video pipelines (Article 4, Article 9):** Script multi-beat capture and assembly so trailers regenerate cleanly after art updates; generate a beat contact-sheet PNG to inspect every cut, verify codec/frame rate and stereo audio loudness, and copy final `.mp4` and poster frames outside Git into the artifact directory.

## Machine proof vs. human playtest sign-off (Article 6, Article 10)

Never claim a mechanic "feels great" or "is fun" from code or screenshots alone:

- **Prove automatically:** Build compiles, zero runtime/shader errors, deterministic scenario passes, frame/draw-call budget holds, and before/after rendered screenshots or gameplay videos match the intended layout and visual cues.
- **Hand off explicitly under `## Playtest & feel check`:** List 2–4 concrete, testable questions for the human designer (for example: *"Does jump apex height feel snappy at `jumpVelocity = 9.5`?"*, *"Is camera damping comfortable during rapid turns?"*, *"Are hazard telegraphs readable before impact?"*) along with the exact tuning file/keys to tweak.
