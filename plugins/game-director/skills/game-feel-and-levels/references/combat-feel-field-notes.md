# Combat Feel Field Notes (20 Techniques)

Progressive-disclosure reference for `game-feel-and-levels` and `/gamestudio` (`lead-designer`, `ux-vfx`, `audio-designer`). Open **only** when designing, implementing, or auditing action/melee/ranged combat feel, combos, parries, or enemy telegraphs. Externalize every numeric parameter into data-driven tuning files (Article 3) and prove every claim live (Article 6).

## 1. Frame Anatomy, Timing & Responsiveness

| # | Technique | How to Build It | Common Mistake to Prevent |
| --- | --- | --- | --- |
| 01 | **Anticipation** | Establish a readable wind-up pose pulling weapon/body back before swinging; scale duration by attack weight (short for jabs, longer for heavy/charged strikes). | Making *every* attack slow just to communicate weight. |
| 02 | **Active Frames** | Split every move explicitly into **Wind-up -> Active -> Recovery** (e.g., 7f / 4f / 9f at 60 fps). Enable hitbox **only** during Active and track per-swing hit targets to block unintended multi-hits. | Leaving hitboxes active during recovery frames. |
| 03 | **Follow-Through** | Carry weapon and body momentum past the contact point, then settle through a short recovery pose with a deliberate cancel point. | Snapping straight back to idle on impact (kills perceived mass). |
| 04 | **Combat Input Buffer** | Record an attack/dodge press shortly before readiness (`70–150 ms`), fire once at the first legal window, and discard stale buffered inputs on interruption/hitstun. | Keeping the buffer window so long that unwanted late moves fire. |
| 05 | **Cancel Window** | Whitelist exact legal transitions (e.g., confirmed light slash -> dodge during recovery) within a bounded timing window so attacks retain commitment outside it. | Allowing unrestricted every-frame cancels that erase timing risk. |
| 06 | **Forgiving Hitboxes** | Anchor attack volumes tightly to visible weapon art, add a subtle contact margin where near-misses feel unfair, and enforce consistent, predictable target hurtboxes. | Giving weapons invisible phantom reach opponents cannot read. |

## 2. Impact Feedback, Deformation & VFX

| # | Technique | How to Build It | Common Mistake to Prevent |
| --- | --- | --- | --- |
| 07 | **Hitstop** | Trigger `2–5` frozen frames (`~33–83 ms` at 60 fps) on **confirmed contact** (not swing start); freeze attacker + target while keeping UI/HUD alive; scale duration with blow weight. | Pausing so long that light combos feel sluggish or unresponsive. |
| 08 | **Impact Flash** | Flash the hit target with a high-contrast tint/rim for `1–3` frames strictly after damage resolves; restore palette cleanly without infinite stacking; support reduced-effects mode. | Full-screen bright flashes on ordinary hits. |
| 09 | **Squash & Stretch** | Compress the **cosmetic** mesh/sprite along the impact vector, preserve volume on the perpendicular axis, and spring smoothly back to neutral. | Deforming the physics/collision box along with the visual rig. |
| 10 | **Hit Sparks** | Spawn a short, fast-fading particle burst at the **exact resolved contact point**, fanning outward along the strike vector; reserve denser bursts for heavy/crit hits. | Spawning sparks at the target's center pivot instead of contact. |
| 11 | **Attack Trails** | Sample weapon blade positions across the active arc, tapering width and alpha toward the tail so sparse animation frames still read smoothly; match trail geometry to the real hitbox arc. | Drawing a massive cosmetic arc over a tiny actual hitbox. |

## 3. Camera, Physics & Control Consequences

| # | Technique | How to Build It | Common Mistake to Prevent |
| --- | --- | --- | --- |
| 12 | **Screen Shake** | Fire a short, damped camera shake impulse scaled to strong/crit impacts (`~80–120 ms` decay); expose a reduced-motion / shake-strength setting (`0` under `reduceMotion`). | Shaking the screen on every light hit until combat blurs. |
| 13 | **Directional Camera Kick** | Nudge the camera locally along the normalized strike impact vector and spring smoothly back without overshoot, completely decoupled from aiming and collision. | Kicking far enough to lose visual tracking of the enemy. |
| 14 | **Knockback** | Push hit targets along the attack vector, resolving cleanly against walls/obstacles; reserve strong displacement for heavy strikes and finishers. | Knocking enemies out of combo range on every light jab. |
| 15 | **Hitstun & Stagger** | Interrupt enemy actions on meaningful hits with a distinct recoil/stagger state and animation; add recovery protection or stagger resistance/poise on tougher foes. | Allowing infinite light-hit stun-locks on every enemy. |

## 4. Audio, Escalation, Defense & Climax

| # | Technique | How to Build It | Common Mistake to Prevent |
| --- | --- | --- | --- |
| 16 | **Layered Hit Audio** | Split into 3 distinct layers: (a) **Whoosh** on swing start, (b) **Contact transient** *only* when the strike lands, (c) **Low thud / material accent** scaled for heavy/crit hits (with pitch/gain jitter). | Playing impact transients on misses or piling on muddy bass. |
| 17 | **Combo Escalation** | Author distinct Hit 1 -> Hit 2 -> Finisher motion, spark density, knockback, and audio payoff with a clean timeout reset to Hit 1. | Making Hit 1 feel flimsy just to exaggerate the finisher. |
| 18 | **Enemy Telegraphs** | Give each enemy attack a recognizable pose, audio cue, or marker visible long enough for the target difficulty, followed by a consistent punish opening after commitment. | Reusing identical cues for attacks with different timings. |
| 19 | **Perfect Parry** | Evaluate timed defense strictly against the incoming contact frame; reward precision with a sharp flash, crisp hitstop, directional deflect, and bounded counter window. | Making the perfect-parry window so wide it blurs with normal blocking. |
| 20 | **Finisher Slow Motion** | Reserve brief time dilation (`0.15x–0.35x`) strictly for decisive kills or boss finishers; ease smoothly back to `1.0x` while keeping HUD and essential input timing legible. | Triggering slow-mo on every routine kill until it loses impact. |

## Quick Combat-Feel Audit Checklist

- [ ] Hitboxes activate strictly during **Active** frames and track hit targets per swing.
- [ ] **Hitstop**, **Impact Flash**, **Hit Sparks** (at contact point), and **Contact Audio** fire only on confirmed hits.
- [ ] **Squash & Stretch** and **Directional Camera Kick** stay purely cosmetic (never altering hitboxes/aim).
- [ ] Light hits keep targets in combo range; heavies deliver **Knockback** / **Stagger** without infinite stun-locks.
- [ ] `reduceMotion` / reduced-effects settings clamp **Screen Shake** and **Impact Flash** cleanly.
