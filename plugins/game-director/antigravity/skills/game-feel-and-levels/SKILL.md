---
name: game-feel-and-levels
description: "Greybox prototyping, player controls, camera and game feel, level blockouts and playtest sign-off under zstack's Constitution. Load when building controllers, cameras, feedback juice or level layouts."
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
- **Camera discipline:** Smooth damped follow/lookahead, collision/occlusion clamping so the camera never clips inside geometry, consistent framing at target aspect ratios, and safe instant snap on teleport/respawn.

## Level blockout & spatial checks

- Define explicit **world scale metrics** in `docs/zstack/knowledge.md` (player height/radius, max jump height/distance, corridor/doorway width, sightline range) so every obstacle matches character physics (Article 3).
- Verify spatial invariants automatically where cheap (Article 6): valid spawn clearance, reachability from start to objective, no out-of-bounds holes or soft-lock pits, clean collision layers, and reset/retry recovery (Article 4).

## Machine proof vs. human playtest sign-off (Article 6, Article 10)

Never claim a mechanic "feels great" or "is fun" from code or screenshots alone:

- **Prove automatically:** Build compiles, zero runtime/shader errors, deterministic scenario passes, frame/draw-call budget holds, and before/after rendered screenshots match the intended layout and visual cues.
- **Hand off explicitly under `## Playtest & feel check`:** List 2–4 concrete, testable questions for the human designer (for example: *"Does jump apex height feel snappy at `jumpVelocity = 9.5`?"*, *"Is camera damping comfortable during rapid turns?"*, *"Are hazard telegraphs readable before impact?"*) along with the exact tuning file/keys to tweak.
