# Progression, Loot Psychology & Silent FTUE Field Notes (15 Techniques)

Progressive-disclosure reference for `game-economy-and-loops` and `/gamestudio` (`economy-designer`, `lead-designer`, `narrative-designer`). Open **only** when designing onboarding/FTUE, upgrade trees, roguelite drafts, loot tables, currency economies, or meta-progression retention loops. Prove every claim with a deterministic **1,000-seed cohort simulation** importing the real formulas (Article 6, Article 9).

## 1. Silent Onboarding (FTUE) & First 60-Second Hook

| # | Technique | How to Build It | Common Mistake to Prevent |
| --- | --- | --- | --- |
| 01 | **First 60-Second Hook** | Drop the player into their signature core verb (movement, strike, build, cast) within seconds of pressing Start; defer menus, lore screens, and complex upgrade trees until after the first thrilling win. | Blocking gameplay behind 5 modal text boxes, account screens, or a 3-minute monologue. |
| 02 | **Safe-Room Rule of Three** | Introduce each core mechanic via a safe obstacle -> repeatable test -> risk/reward twist without stopping gameplay; reserve button prompts strictly for non-obvious controls (`1–3` words). | Explaining 10 controls in one giant overlay before the player moves one step. |
| 03 | **Clear Failure Attribution** | On defeat, highlight the exact decisive cause (*hit by telegraphed slam*, *out of mana*, *flanked*) and one actionable counter/upgrade beside an instant `< 1.5 s` Retry button. | Showing a bare `"Game Over"` box that leaves players blaming random unfairness. |

## 2. Economy Equilibrium, RNG & Synergy Design

| # | Technique | How to Build It | Common Mistake to Prevent |
| --- | --- | --- | --- |
| 04 | **Faucet / Sink Equilibrium** | Map every resource entry (**Faucet**), exit (**Sink**), converter, and hard/soft cap in external data; pair endgame wealth with meaningful late-game sinks (rerolls, prestige crafts, high-risk wagers). | Late-game gold exploding to millions with nothing worthwhile left to buy. |
| 05 | **Soft-Lock Floor Protection** | Guarantee a zero-cost recovery path (free starter gear, salvage refund, repeatable safe bounty) so a struggling player can never spend themselves into an unwinnable bankruptcy state. | Charging mandatory repair/entry fees that permanently strand broke players. |
| 06 | **PRD, Bag-Shuffle & Pity Caps** | Replace raw independent RNG on rare drops, crits, and deck/room shuffles with **Pseudo-Random Distribution (PRD)**, **Bag-Shuffle**, or an explicit **Hard Pity Timer** bounding worst-case dry streaks. | Pure independent `5%` drops producing brutal 60-run dry streaks that cause rage-quits. |
| 07 | **Synergy Multiplication** | Design upgrades/relics that *transform or combine mechanics* (`dash leaves burning trail` + `burning foes explode on crit`) rather than dull linear `+5% damage` stat sticks. | Flooding draft pools with 40 interchangeable flat percentage boosts that never change play style. |
| 08 | **Anti-Dominant Choice Triads** | Offer `3` distinct options per draft/upgrade (e.g., Offense / Defense / Utility or distinct archetypes) and verify via simulation that no single pick strictly dominates TTK or win rate (`<= 1.35x` band). | One accidentally broken weapon/perk making every other unlock dead weight. |
| 09 | **Push-Your-Luck Escalation** | Offer optional risk/reward stakes (cursed shrines, double-or-nothing extraction waves, combo streak multipliers) where greedy players trade safety for big payoffs. | Flat mandatory grind with zero player-controlled risk escalation. |

## 3. Reward Cadence, Flow & Multi-Cohort Proof

| # | Technique | How to Build It | Common Mistake to Prevent |
| --- | --- | --- | --- |
| 10 | **Juicy Reward Reveal Cadence** | Stage chest/loot reveals in 4 micro-beats: **anticipation glow -> rarity telegraph (color + shape + pitch) -> burst reveal -> crisp before/after stat diff** (fast-skippable on repeats). | Dumping loot silently into an inventory log without fanfare or instant equip compare. |
| 11 | **Verb-Expanding Meta-Unlocks** | Favor meta-progression unlocks that open **new builds, weapons, routes, and synergies** over infinite flat HP/ATK multipliers that trivialize early game and gatekeep skill. | Requiring 10 hours of mandatory stat grinding before skilled players can beat Act 1. |
| 12 | **Micro / Meso / Macro Alignment** | Tie **Micro** (`5–30 s` combat verb) -> **Meso** (`3–15 m` room/run draft payoff) -> **Macro** (multi-run mastery unlocks) so every defeated run still yields tangible forward discovery. | Disconnected meta-currencies that feel unrelated to moment-to-moment gameplay. |
| 13 | **Transparent Fair Relief** | Keep difficulty curves honest; if using subtle dynamic relief (slightly kinder health-orb spawn at critical HP or guaranteed shop heal after a streak), clamp bounds tightly and never fudge displayed dice/odds. | Secretly rigging hit chances or enemy HP in ways players notice as cheap manipulation. |
| 14 | **Respect Player Time** | Clamp late-game XP/cost curves against exponential grind walls, save cleanly between rooms/checkpoints, and allow quick respec/experimentation so players test bold builds freely. | Punishing build experimentation with irreversible lockouts or multi-hour farm walls. |
| 15 | **1,000-Seed Cohort Simulation** | Run a deterministic seeded script over `1,000+` runs across **4 cohorts** (new, average, skilled, unlucky `p5`) using the **real game formulas**, asserting zero soft-locks, bounded faucet/sink ratio, balanced TTK, and bounded max dry streaks. | Balancing numbers by intuition or testing only a single lucky playthrough. |

## Quick Progression & FTUE Audit Checklist

- [ ] Core verb playable within seconds; onboarding uses safe-room Rule of Three instead of modal walls.
- [ ] Drop weights normalize to `1.0`, hard pity caps dry streaks, and zero soft-lock bankruptcy states exist.
- [ ] Upgrades/weapons create real synergies with zero strictly-dominant picks (verified by 1,000-seed sim).
- [ ] Death recap shows clear failure attribution beside an instant `< 1.5 s` Retry path.
