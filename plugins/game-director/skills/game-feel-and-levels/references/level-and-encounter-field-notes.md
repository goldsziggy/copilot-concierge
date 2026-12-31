# Level Design, Encounter Pacing & Boss Field Notes (15 Techniques)

Progressive-disclosure reference for `game-feel-and-levels` and `/gamestudio` (`level-designer`, `lead-designer`, `playtester`). Open **only** when blocking out levels, designing arenas, pacing encounters/waves, or building boss fights. Anchor every space to world scale metrics (Article 3) and prove reachability and zero soft-locks automatically (Article 4, Article 6).

## 1. Spatial Grammar, Navigation & Pacing

| # | Technique | How to Build It | Common Mistake to Prevent |
| --- | --- | --- | --- |
| 01 | **Metrics Gym First** | Author one test room encoding exact player height/radius, jump reach/apex, dash length, climb height, corridor width, and camera clearance; derive every level obstacle from those numbers. | Eye-balling gap widths so jumps barely miss or ceilings clip the camera. |
| 02 | **Kishotenketsu 4-Beat Arc** | Structure every stage/zone in 4 beats: **(1) Intro** mechanic safely -> **(2) Develop** with timing/hazard -> **(3) Twist** combining a second mechanic -> **(4) Climax** mastery payoff. | Dumping every hazard together in room 1 or repeating identical rooms 5 times. |
| 03 | **Golden Path Contrast** | Separate walkable routes from background via 60-30-10 value contrast, lighting temperature, floor wear, or trim color so players spot the forward path within 200 ms. | Uniform grey-on-grey corridors requiring glowing UI waypoint arrows everywhere. |
| 04 | **Weenie / Vista Landmarks** | Place a tall, distinct silhouette landmark (tower, gate, beacon, boss citadel) visible from spawn and major junctions to anchor spatial orientation across the whole map. | Flat symmetrical corridors where players lose track of where they came from. |
| 05 | **Leading Lines & Gateways** | Angle roads, beams, banners, rivers, and archways toward objectives; narrow thresholds slightly before opening into a dramatic vista or combat arena ("compress -> release"). | Putting objectives off-axis behind visually noisy blind corners. |
| 06 | **Diegetic Breadcrumbing** | Guide optional exploration and flow with pickups, torchlight trails, broken carts, or enemy patrol paths instead of intrusive HUD arrows. | Painting bright unnatural guide paint across every surface indiscriminately. |
| 07 | **Safe-Vantage Previews** | Let players see an arena, patrolling threat, or trap mechanism from an elevated overlook or grate before dropping in (*Hitchcock Suspense*) so they form a tactical plan. | Dropping players blind into instant off-screen ambushes with zero counterplay. |
| 08 | **Valves & Loopbacks** | Use one-way ledges/doors (**Valves**) to commit progress and save memory, paired with unlockable gates/ladders (**Loopbacks**) rewarding mastery with shortcuts back to hubs. | Forcing long empty backtracks across already-cleared corridors on retry. |

## 2. Combat Chess, Arenas & Boss Design

| # | Technique | How to Build It | Common Mistake to Prevent |
| --- | --- | --- | --- |
| 09 | **Combat Chess Archetypes** | Combine complementary enemy roles—**Chaser** (forces movement), **Ranged/Artillery** (denies space), **Shield/Bruiser** (breaks button-mashing), **Flanker/Disruptor** (punishes tunnel vision)—so encounters create tactical dilemmas. | Spawning 8 copies of the exact same melee enemy with slightly higher HP. |
| 10 | **Attack Token / Slot Cap** | Issue a bounded pool of simultaneous melee/ranged attack tokens (`1–3` active attackers by difficulty) while non-token enemies circle, taunt, or reposition cleanly. | Letting 10 enemies swing on the exact same frame for unavoidable instant death. |
| 11 | **Arena Loops & Cover Metrics** | Design combat arenas with circular/figure-8 movement loops, waist-high destructible/readable cover, and clear flank lines—never cramped dead-end closets. | Trapping the player and camera in tight corners against large enemies. |
| 12 | **Boss Phase Escalation** | Build bosses around 3–5 distinct telegraphed moves with honest recovery punish openings; shift tempo or arena hazards at phase thresholds (`60%` / `30%` HP) rather than inflating raw HP bars. | Turning bosses into tanky damage sponges with unreadable instant attacks. |
| 13 | **Tension & Recovery Valleys** | Alternate high-intensity combat crests with short quiet traversal/reward/story valleys (`15–45 s`) so adrenaline resets and peaks feel earned. | Non-stop maximum-noise wave spam until player fatigue flattens excitement. |
| 14 | **Chekhov Interactive Props** | Place readable environmental affordances (explosive barrels, oil slicks, high-ground choke points, collapsible bridges) that both player and enemies can exploit. | Filling arenas with purely decorative props that look explosive/usable but do nothing. |
| 15 | **Spatial Soft-Lock Guards** | Automate structural assertions: valid spawn clearance, nav/reachability from start to goal, out-of-bounds containment, checkpoint safety (never save mid-pitfall), and clean reset. | Shipping a jump/key/door bug that soft-locks progression halfway through a level. |

## Quick Level & Encounter Audit Checklist

- [ ] World scale metrics are documented and match actual player jump/dash/collision bounds.
- [ ] Every arena has circular navigation flow, clear sightlines, and bounded simultaneous Attack Tokens.
- [ ] Enemy rosters pair at least 2 complementary Combat Chess roles with distinct silhouette/color reads.
- [ ] Automated reachability, spawn clearance, OOB containment, and clean checkpoint reset pass.
