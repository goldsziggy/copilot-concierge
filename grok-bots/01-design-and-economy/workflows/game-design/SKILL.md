---
name: game-design
description: "Game design discipline under zstack's Constitution - 1-page feature GDDs, core loops, data-driven tuning tables and executable balance simulations. Load before designing mechanics, progression, combat or economy systems."
---

# Game design

Design the smallest playable loop that tests the fun (Article 1, Article 8) and prove the numbers before building polish (Article 6, Article 9).

## 1-page mechanic spec (before coding)

For any new gameplay system or major mechanic, align on a compact 1-page spec (fits inside `plan` or a short doc—no 20-page speculative GDDs, Article 10):

- **Core verb & loop:** What the player does every 5–30 seconds, the immediate feedback, and the risk/reward tension.
- **Win, fail & reset states:** Exact trigger conditions and clean restart path (Article 4).
- **Domain model:** States, transitions, entities and invariants modeled explicitly as data/state machines rather than ad-hoc flags (Article 3).
- **Tuning knobs:** Every gameplay number that affects feel or balance (speeds, cooldowns, costs, damage, drop weights, timers) listed with initial values and safe ranges.
- **Out of scope:** Menus, cosmetics, meta-progression or secondary mechanics deferred until this loop proves fun (Article 7).

## Data-driven tuning boundary

- Keep gameplay tuning numbers in external, versioned data files (JSON/YAML tables, Unity `ScriptableObject`, Unreal `UDataAsset`, Godot `.tres` `Resource`)—never hardcode magic numbers inside frame-loop code (Article 2, Article 3).
- Separate **derived formulas** (code) from **tuning constants** (data), and validate data invariants (positive cooldowns, normalized drop weights, non-negative costs) at load time or in tests.
- When a new mechanic collides with existing state, reshape the shared state/data model cleanly instead of bolting on special-case `if` branches (Article 2).

## Executable balance & economy proof (Article 6, Article 9)

Never eyeball combat TTK, economy sinks/faucets, RNG drop tables or progression curves:

1. Write a small, deterministic, seeded simulation script (Node.js/engine headless test) that steps the real formulas—not a re-implemented approximation—over 1,000+ iterations or scripted encounters.
2. Check concrete failure modes: dominant degenerate strategies, unwinnable soft-locks, runaway inflation/starvation, zero-damage floors, or negative-cooldown exploits.
3. Report key percentiles (min / median / p95 TTK, resource curve, win rate) and exact parameter diffs before editing UI or art.

## Narrative, campaign & pacing laws (when story/quests/trailers apply)

- **Momentum & structure:** Open **In Medias Res** (start late, leave early); link every quest/chapter/trailer beat with **But** (complication) or **Therefore** (consequence)—never *"and then"* lists; teach and pay off in **Rule of Three** (incident -> pattern -> twist/payoff); escalate **Status, Time, Resources, or Identity** each act.
- **Subtext & restraint:** Prefer **Hitchcock Suspense** (foreshadow threats ahead of time) over cheap surprise; apply the **Iceberg Law** (leave 80% unsaid), **Pixar's 2 + 2 Rule** (show concrete detail, never name feelings), **Chekhov's Gun** (pay off planted setups), **Conservation of Detail** (cut non-tension filler), and the **Peak-End Law** (nail the sharpest turn and final beat).

> **Progressive discovery:** Load [10 Laws of Storytelling](references/storytelling-laws.md) ONLY when designing campaigns, quests, cutscenes, dialogue, environmental storytelling, or game trailers.

## Constitution checkpoints

- **Article 1 (KISS):** Cut any mechanic that does not serve the core verb.
- **Article 3 (Model the domain):** Represent phases, buffs, cooldowns and resources as explicit structures/tables.
- **Article 6 (Prove it works):** Back balance claims with a runnable simulation or playable test, never intuition alone.
- **Article 7 (One system at a time):** Finish and verify one loop before opening the next.
- **Article 8 (Choose for the user):** Prioritize player clarity, fairness and responsiveness over implementation convenience.
