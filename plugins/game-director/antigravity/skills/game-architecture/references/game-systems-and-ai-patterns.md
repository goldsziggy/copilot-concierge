# Game Systems, Enemy AI & Autonomous QA Engineering Patterns (15 Patterns)

Progressive-disclosure reference for `game-architecture` and `/gamestudio` (`tech-architect`, `playtester`). Open **only** when architecting enemy AI/squads, time scales, physics/collision grids, save systems, deterministic replays, or automated playtest hooks. Keep simulation decoupled, deterministic, and zero-GC in hot loops (Article 3, Article 4, Article 5, Article 6).

## 1. Enemy AI, State Machines & Time Architecture

| # | Pattern | How to Build It | Common Mistake to Prevent |
| --- | --- | --- | --- |
| 01 | **Pure Decoupled Sim Core** | Keep rules, movement math, combat state, AI decisions, and economy transitions in pure modules with zero renderer/DOM/audio imports so full suites run headless in milliseconds. | Mixing gameplay damage/state logic directly inside render callbacks or UI button handlers. |
| 02 | **Hierarchical State Machine (HFSM)** | Encode entity and match lifecycles (`Boot -> Ready -> Playing -> Paused -> GameOver`, `Idle -> Windup -> Active -> Recovery -> Stagger`) as explicit states with `enter`/`update`/`exit` hooks and legal transition tables. | Maintaining 14 fragile booleans (`isRolling && !isStunned && !isCharging`) that create impossible stuck states. |
| 03 | **Utility AI / Behavior Trees** | Score enemy actions dynamically via normalized utility curves (distance, cooldown, ally proximity, health, line-of-sight) with hysteresis inertia so enemies feel tactical without frantic flip-flopping. | Hardcoding brittle `if/else` chains that freeze or jitter rapidly at distance thresholds. |
| 04 | **Squad Attack Token Pool** | Manage a central `AttackTokenPool` per encounter (`maxMeleeTokens`, `maxRangedTokens`, release cooldown); enemies request a token before entering wind-up while others orbit, flank, or telegraph posture. | Independent enemy ticks all triggering attacks simultaneously on frame 1. |
| 05 | **Dual Time-Scale Clocks** | Maintain distinct `worldDt` (affected by pause, hitstop, finisher slow-mo) and `unscaledUiDt` (always live) so hitstop and slow-motion never freeze menus, HUD feedback, or buffered input capture. | Scaling global `dt` to `0` during hitstop/pause and locking up UI animations and inputs. |
| 06 | **Fixed-Step + Render Interpolation** | Accumulate clamped frame delta (`min(rawDt, 0.05)`), step sim at fixed `FIXED_DT` (`1/60s`), and interpolate visual transforms by `alpha = accumulator / FIXED_DT` for silky smooth display at any Hz. | Stepping physics with raw variable `dt` so tab-switches tunnel entities through walls. |

## 2. Performance, Persistence & Automated Factory Verification

| # | Pattern | How to Build It | Common Mistake to Prevent |
| --- | --- | --- | --- |
| 07 | **Spatial Hash / Uniform Grid** | Partition entities, projectiles, and hurtboxes into a flat cell grid (`cellSize ~ 2x avg radius`) for `O(1)` neighbor queries instead of `O(N^2)` pairwise loops once entity counts exceed ~30. | Running nested `for-each` collision/sightline checks across 200 units every frame. |
| 08 | **Pre-Warmed Pools & High-Water** | Pre-allocate fixed pools for projectiles, hit sparks, floating damage popups, and audio voices; track active vs. high-water marks in debug telemetry and recycle via clean `reset()` without per-frame `new`. | Allocating objects/vectors/arrays every hit until GC spikes cause visible frame stutters. |
| 09 | **Versioned Save & Atomic Migration** | Stamp every save blob with `schemaVersion`, run deterministic sequential migrations (`v1 -> v2 -> v3`), validate bounds on load, and write atomically with backup fallback on corrupt data. | Breaking player saves on every feature update or crashing on a missing JSON key. |
| 10 | **Deterministic Input Replay** | Drive all randomness through an explicit seeded PRNG (`mulberry32`/PCG) and log `{ tick, inputMask }` streams so any playtest bug or boss fight replays identically in headless regression tests. | Scattering `Math.random()` / `Date.now()` so flaky physics/combat bugs can never be reproduced. |
| 11 | **Scoped Event Bus & Teardown** | Return explicit `unsubscribe()` handles from every event listener and register GPU geometries, materials, textures, audio nodes, and timers in a disposable registry verified across repeated `reset()` reloads. | Leaking listeners or WebGL buffers on every retry until frame times degrade or double-fire. |
| 12 | **Asset Registry & Safe Fallbacks** | Load 3D meshes, sprite atlases, and audio cues through one manifest registry returning visible semantic fallback placeholders (and logging a clear `P1` warning) instead of throwing fatal unhandled rejections. | Crashing the whole game boot if one optional prop or SFX asset is missing. |
| 13 | **Shader & Pipeline Pre-Warming** | Pre-compile materials/shaders and warm particle/audio pools during scene init (behind a short boot transition) so the very first combat hit or spell never drops 4 frames to shader compilation. | First-attack hitching in live gameplay and recorded trailers. |
| 14 | **Automated Playtest Hook Surface** | Expose a lean read/jump debug surface (`__GAME_DEBUG__` or headless CLI scenario runner) supporting deterministic seed set, state/beat jump, telemetry snapshot (FPS, draw calls, tris, pool leaks), and HUD bounds export. | Requiring manual 10-minute grinding to test and capture a Stage 3 boss or endgame HUD. |
| 15 | **Continuous Regression Harness** | Extend one reusable verification command (`verify-<game>` / `scripts/*-check.mjs`) after every shipped feature so earlier features stay mechanically locked against regressions during multi-feature factory runs. | Writing throwaway one-off checks and breaking Feature 1 while implementing Feature 3. |

## Quick Game Systems & AI Audit Checklist

- [ ] Headless sim has zero renderer imports, fixed clamped `dt`, seeded PRNG, and idempotent `reset(seed)`.
- [ ] Dual time-scale clocks keep HUD/input alive during hitstop/slow-mo; Attack Token Pool prevents mob dogpiling.
- [ ] Hot loops allocate zero garbage; pools, listeners, and GPU assets dispose symmetrically across reloads.
- [ ] Save schema is versioned with fallback, and automated playtest/regression hooks cover every shipped feature.
