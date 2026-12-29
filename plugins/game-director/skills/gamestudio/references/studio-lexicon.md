# Game Studio Craft Lexicon & Quality Bars

Private studio vocabulary and measurable craft standards for `/gamestudio`. Use authentic industry terminology precisely—every jargon term below maps to a concrete design, visual, or engineering check rather than vague buzzwords.

---

## 1. Game Design & Systems Lexicon (`lead-designer`, `economy-designer`)

- **Core Loop (Micro / Meso / Macro):**
  - *Micro (5–30s):* primary moment-to-moment verb (aim -> shoot -> confirm hit; jump -> dodge -> counter).
  - *Meso (3–20m):* encounter/run/match objective (clear room -> pick upgrade -> beat miniboss).
  - *Macro (sessions):* meta-progression, unlocks, mastery ladder, or narrative arc.
- **MDA Framework (Mechanics -> Dynamics -> Aesthetics):** Designers author *Mechanics* (rules/data) to produce emergent *Dynamics* (run-time player behavior) that evoke target *Aesthetics* (sensation, fantasy, challenge, discovery, fellowship). Debug broken aesthetics by tracing back to the dynamic and root mechanic.
- **3Cs (Character, Camera, Controls):** The non-negotiable foundation of playability. Nail movement feel, turn inertia, camera framing/lookahead, and input latency before adding content.
- **Action Frame Anatomy:** *Startup / Anticipation* (readable telegraph), *Active* (hit window / hitbox live), *Recovery* (punishable cooldown), plus *Cancel Frames* (dodge/parry interrupts), *I-Frames* (invulnerability frames), and *Hyper-Armor* (uninterruptible frames).
- **Forgiveness & Responsiveness Primitives:** *Coyote Time* (80–130ms grace after leaving a ledge), *Input Buffering* (100–160ms pre-landing/pre-recovery queue), *Hitbox Generosity* (slightly forgiving player hitboxes vs. slightly tighter player hurtboxes), *Corner Correction / Ledge Mantle*.
- **Interesting Decisions & Anti-Cheese:** Every meaningful option has a clear trade-off (risk/reward, tempo vs. value, positioning vs. greed). Hunt *Dominant Strategies*, *Degenerate Loops* (kiting/stalling forever), and *Soft-Locks*.
- **Pacing Curve & FTUE:** Alternate *Crests* (high tension) and *Valleys* (safe recovery/exploration). Teach via *Silent Tutorial* / *Safe Sandbox* (introduce mechanic in zero-danger space -> test with light risk -> twist/combine) before walls of text.
- **Economy & Balance Telemetry:** *Faucets* (resource sources), *Sinks* (resource drains), *Velocity* (turnover speed), *TTK* (Time-To-Kill), *EHP* (Effective Health Pool), *Pity Timer / Bad-Luck Protection* (bounded RNG variance), *Flow Channel* (matching challenge ramp to player skill).

---

## 2. UX, Visual Effects ("Juice") & Presentation Lexicon (`ux-vfx`, `art-director`)

- **Visual Hierarchy & Squint Test:** Within 200ms of viewing a frame, the eye must lock onto (1) player avatar, (2) immediate threat/telegraph, (3) primary objective, (4) secondary HUD state. If a frame turns to mush in greyscale or blurred ("squint test"), value contrast is broken.
- **Figure-Ground Separation & 60-30-10 Rule:** Keep playable floor/background in a calmer value/saturation band (60% dominant environment, 30% structural mid-ground, 10% high-contrast interactive foreground/VFX/hazards).
- **UI Diegesis Taxonomy:**
  - *Diegetic:* exists inside the game world (ammo counter on weapon, glowing crack on shield).
  - *Spatial:* floats in world space near target (damage numbers, enemy telegraph ring, interact prompt).
  - *Non-diegetic:* screen-space HUD (health bar, minimap, score).
  - *Meta:* screen-space physical feedback (vignette pulse on low HP, frost rim, speed lines).
- **UX Ergonomics:** *Fitts's Law* (frequent buttons large and near natural cursor/thumb rest), *Hick's Law* (keep active choices crisp and scannable), *Safe Zones* (margin away from screen edges and split-screen pane dividers), *Signifiers & Affordances* (interactive objects visually invite their action).
- **3-Beat VFX Lifecycle (Never Just a Static Particle):**
  1. *Anticipation / Telegraph:* silhouette/color/shape charge warning players before impact.
  2. *Peak / Active Hit:* crisp high-contrast flash, directional burst, *Hit-Stop* (30–80ms impact freeze), *Squash & Stretch*, and clamped directional *Micro Camera Shake*.
  3. *Follow-Through / Dissipation:* lingering smoke/sparks/decals/scorches fading cleanly without cluttering the next telegraph.
- **Technical VFX Discipline:** Watch *Overdraw* (stacked translucent quads murder fill-rate), keep particle pools bounded, use *Rim / Fresnel* highlights for dark-scene readability, and pair color with shape + motion + audio cues for colorblind/accessibility safety (plus toggles for screen shake and flashing).

---

## 3. Level, Audio & Narrative Lexicon (`level-designer`, `audio-designer`, `narrative-designer`)

- **Level Grammar:** *Greybox / Whitebox*, *Metrics Gym* (standardized jump/cover/corridor test room), *Golden Path* (intended main route), *Leading Lines* (architecture/lighting guiding sightlines), *Vista / Weenie* (distant landmark anchoring orientation), *Breadcrumbing* (pickups/lights pulling players forward), *Valve* (one-way drop preventing backtrack), *Loopback* (unlockable shortcut reconnecting hubs), *Sightlines & Choke Points*.
- **Audio Craft:** *Transient* (initial crisp impact snap), *Foley* (footsteps, cloth, gear), *Sweetener* (subtle high/low accent layer that makes an impact feel weighty), *Anti-Machine-Gun Randomization* (slight pitch +/-5–10% and gain jitter plus round-robin variants on repeated hits/footsteps), *Sidechain Ducking* (dip music/ambience slightly on dialogue or critical threat stings), *Headroom & Loudness* (prevent bus clipping; target balanced stereo loudness), *Vertical Remix* (fade music stems in/out with combat intensity) vs. *Horizontal Re-sequencing* (transition musical sections on bar boundaries).
- **Narrative & World Craft:** *World Bible*, *Environmental Storytelling* (props/lighting telling history without exposition), *Barks* (short contextual combat/idle callouts with cooldowns so NPCs don't spam), *Tonal Consistency*, *UI Microcopy* (active verbs, zero boilerplate filler, unambiguous stat wording).

---

## 4. Studio Anti-Slop Quality Bar

Every `/gamestudio` milestone rejects:
1. **Default AI-slop visuals:** unmotivated neon-purple/cyan gradients, untuned bloom blowing out silhouettes, floating/backwards rigs, or unreadable dark-on-dark HUDs.
2. **Hardcoded tuning magic numbers:** speeds, cooldowns, damage, drop weights, shake amplitudes, or VFX timings buried inside frame loops instead of externalized data tables.
3. **Unverified "feels great" claims:** subjective praise without live **Gemini Helium** playtest screenshots/contact sheets, telemetry numbers, and concrete human-feel handoff questions.
4. **Silent regressions:** fixing visuals while breaking frame budgets, draw calls, collision bounds, or split-screen HUD safe zones.
