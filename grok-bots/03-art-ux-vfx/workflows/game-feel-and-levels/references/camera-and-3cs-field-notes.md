# Camera, Movement & 3Cs Field Notes (16 Techniques)

Progressive-disclosure reference for `game-feel-and-levels` and `/gamestudio` (`lead-designer`, `ux-vfx`, `tech-architect`). Open **only** when designing, tuning, or debugging character movement, platforming, terrain traversal, gamepad controls, or camera behavior. Externalize all numeric constants into tuning data (Article 3) and verify live on real sloped/obstacle geometry—never flat-floor gyms alone (Article 6).

## 1. Movement, Jumping & Terrain Grounding

| # | Technique | How to Build It | Common Mistake to Prevent |
| --- | --- | --- | --- |
| 01 | **Gravity Asymmetry** | Apply stronger gravity while falling than rising (`fallGravity = 1.4x–2.2x riseGravity`) and clamp `maxFallSpeed` so jumps feel snappy rather than floaty. | Using symmetric Earth-like physics (`1x` up / `1x` down) that feels sluggish. |
| 02 | **Variable Jump Cut** | When the jump button releases while upward velocity `vy > 0`, multiply `vy` by a cut factor (`0.4–0.55`) or boost gravity for crisp short hops vs. full arcs. | Locking every jump into one fixed height regardless of hold duration. |
| 03 | **Apex Hang-Time** | Near jump peak (`abs(vy) < apexThreshold`), temporarily lower gravity (`0.5x–0.7x`) and slightly boost horizontal air control (`1.1x–1.2x`) for readable landings. | Abruptly reversing vertical velocity at peak with zero air-adjust forgiveness. |
| 04 | **Coyote Time & Wall-Coyote** | Allow jump execution for `80–130 ms` after walking off a ledge (or detaching from a wall); consume immediately on jump so double-jumps cannot exploit it. | Checking `isGrounded` strictly on the exact press frame, punishing ledge timing. |
| 05 | **Input Buffering** | Queue jump, dash, or roll presses `70–150 ms` before landing or recovery end; fire on the first legal frame and purge on hitstun/death/state cancel. | Dropping presses made 2 frames before touchdown so controls feel unresponsive. |
| 06 | **Ledge & Head-Bonk Nudging** | When a jump clips only the outermost `4–10 px` / `0.15 m` of a ceiling corner or step edge, nudge the character cleanly around it instead of killing upward momentum. | Stopping a great jump dead on a 2-pixel ceiling corner catch. |
| 07 | **Slope Adhesion & Grounding** | Project movement velocity onto the ground surface normal on walkable slopes (`<= maxSlopeDeg`), apply downward ground-snap force on downhill steps, and clamp unintended upward launch velocity during dashes/rolls. | Applying horizontal impulse on slopes so dashes/rolls launch players airborne. |
| 08 | **Accel / Decel & Skid Curves** | Separate ground acceleration, ground deceleration (friction), turn-around reversal boost, and air acceleration into distinct tuning curves—never binary instant max-speed toggling unless arcade-strict. | Using identical acceleration on ice, air, and turn-arounds so movement feels slippery. |
| 09 | **Radial Deadzone & Curve** | Compute stick magnitude radially (`hypot(x, y)`), discard below `0.12–0.18`, re-normalize `[0..1]`, and apply a smooth power curve (`1.4–2.0`) for micro-aim precision plus crisp sprint peaks. | Using independent axial deadzones that snap movement onto cardinal crosshairs. |

## 2. Camera Craft, Framing & Readability

| # | Technique | How to Build It | Common Mistake to Prevent |
| --- | --- | --- | --- |
| 10 | **Critically-Damped Spring Follow** | Move camera with frame-rate-independent exponential/spring damping (`1 - exp(-lambda * dt)`), never raw `lerp(a, b, 0.1)` tied to frame rate. | Frame-rate-dependent camera lag that feels different at 30, 60, and 144 FPS. |
| 11 | **Lookahead & Deadzone Box** | Bias camera target slightly ahead of movement/aim direction and ignore tiny micro-jiggles inside a central deadzone box so combat strafing stays calm. | Center-locking camera rigidly onto the player sprite so every step jitters the horizon. |
| 12 | **Obstruction Pullback & Smooth Return** | Sphere-cast from pivot to desired camera position; snap inward immediately on geometry hit (preventing wall/floor clip) and ease back out slowly once sightline clears. | Letting walls or terrain clip into the near plane or oscillating violently near pillars. |
| 13 | **2.5D / Isometric Occluder Fade** | Dither/alpha-fade foreground roofs, pillars, and trees intersecting the camera-to-player ray, or render a clean silhouette rim pass behind occluders. | Hiding the player completely behind tall foreground walls during combat. |
| 14 | **Lock-On Framing Bias** | During target lock or boss duels, frame a weighted midpoint (`~65% player / 35% threat`) with dynamic distance pull-back so enemy telegraphs stay in view. | Centering strictly on the player so tall bosses or flanking threats go off-screen. |
| 15 | **Instant Teleport / Respawn Snap** | Bypass smoothing for one frame on respawn, scene transition, or portal warp so the camera snaps cleanly to the destination instead of panning through walls. | Smoothing camera across the whole map after player death/reset. |
| 16 | **Split-Screen (2P/4P) Framing** | Adjust horizontal/vertical FOV (`Vert-` vs. `Hor+` clamp) per viewport aspect ratio so narrow 2P panes preserve combat sightlines and HUD safe zones. | Cropping horizontal view in half on 2P split-screen so flankers become invisible. |

## Quick 3Cs & Camera Audit Checklist

- [ ] `fallGravity > riseGravity`, variable jump cut, coyote time, and input buffer live in external tuning JSON/data assets.
- [ ] Dashing, rolling, and sprinting on sloped terrain (`15–25 deg`) stay cleanly grounded with zero ramp-launch exploits.
- [ ] Camera smoothing uses `dt`-independent damping, pulls in before clipping walls, and snaps cleanly on respawn/reset.
- [ ] Player, active threat telegraph, and landing ledge remain visible simultaneously on both 1P and 2P/4P viewports.
