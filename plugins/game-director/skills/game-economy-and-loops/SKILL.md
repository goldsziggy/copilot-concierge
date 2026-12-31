---
name: game-economy-and-loops
description: "Game economy systems and player-engagement psychology under zstack's Constitution - faucets/sinks, progression curves, RNG/pity math, micro/meso/macro loops, variable rewards and flow state. Load when designing economies, loot, progression or retention loops."
---

# Game economy and player loops

Build deeply engaging ("one more run") games through solid progression math, crisp loop cadence, compelling reward anticipation and player agency (Article 3, Article 6, Article 8, Article 9).

## Economy architecture (stock-and-flow math)

Model every currency, resource, item tier and unlock as an explicit system rather than ad-hoc rewards (Article 3):

- **Faucets (sources), Sinks, Converters & Caps:** List every way a resource enters (match rewards, drops, quests), leaves (upgrades, crafting, repairs, rerolls, prestige resets), converts between tiers, or hits a hard/soft cap.
- **Guard against the two classic failures:**
  - *Hyperinflation:* Late-game faucets outpace sinks, making rewards feel meaningless.
  - *Resource starvation / soft-lock:* Sinks or repair/entry costs drain a struggling player below the minimum needed to recover (Article 4).
- **Progression & power curves:** Define explicit curve formulas (linear, polynomial, logarithmic or diminishing returns) in externalized data tables so power creep and enemy scaling stay bounded across hours 1, 10 and 50.
- **RNG & drop math:** Prefer bag-shuffle, pseudo-random distribution (PRD) or explicit **pity / bad-luck protection** over raw independent rolls for rare drops and critical events so outlier dry streaks stay bounded (Article 8).
- **Prove the economy by simulation (Article 6, Article 9):** Write a deterministic, seeded script stepping the real formulas across player cohorts (new, average, skilled, unlucky p5) over 100+ sessions/runs; assert zero soft-locks, bounded currency accumulation, and target unlock pacing before wiring UI.

## Player engagement & flow psychology

Design for **high engagement and retention** (mastery, synergy discovery, reward pacing, crisp feedback and agency):

- **Three nested loop cadences:**
  1. *Micro loop (5–30s):* Core verb -> immediate tactile/audio-visual feedback -> tactical micro-decision.
  2. *Meso loop (3–15m):* Run, match, room or encounter -> crisp risk/reward escalation -> clear completion or retry payoff.
  3. *Macro loop (multi-session):* Build variety, new synergies, skill mastery milestones, streaks/events and meta-unlocks that expand decision space and keep players returning.
- **Flow channel (challenge vs. skill):** Ramp complexity one mechanic at a time (Article 7), give clear failure attribution (*"I know why I lost and what to try differently next run"*), and provide clean pacing valleys between intensity spikes.
- **Self-Determination Theory (SDT) pillars:**
  - *Autonomy:* Meaningful build, route, risk-vs-reward or loadout choices—avoid illusory choices where one option strictly dominates.
  - *Competence:* Readable skill expression, telegraphing and milestones that celebrate progress and mastery.
  - *Relatedness (when social):* Co-op synergies, leaderboards, guilds or ghost/replay comparisons that drive social engagement.
- **Variable rewards & anticipation:** Build excitement through unexpected build synergies, rare modifier combinations, near-miss tension, timed hooks and crisp loot reveals backed by reproducible, testable probability tables.

> **Progressive discovery:** Load [Progression, Loot Psychology & Silent FTUE Field Notes](references/progression-and-ftue-field-notes.md) ONLY when designing silent onboarding/FTUE, synergy drafts, loot/pity math, push-your-luck mechanics, or meta-progression loops.
