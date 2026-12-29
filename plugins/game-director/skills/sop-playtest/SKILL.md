---
name: sop-playtest
description: "SOP: Run a headed or agentic playtest (including split-screen co-op and gameplay video capture), triage visual/HUD and systems root causes, verify fixes, and restore clean state."
---

# SOP: Headed & agentic playtest

## Steps

1. Load `constitution`, `game-feel-and-levels`, `development`, and the single auto-detected `engine-*` skill. Discover repository playtest, gamepad, and verification skills first (`headed-playtest`, `playtest-gate`, `agent-gamepad`, `verify-*`) and confirm a fresh build is running or launchable before capturing evidence (Article 6, Article 11).
2. Define a **bounded** playtest test matrix and capture budget upfront covering real player journeys (boot/title -> character/loadout -> core loop movement, combat/interaction, menus/inventory -> save/quit) plus target viewports and multiplayer layouts when applicable (1P, 2P side-by-side/stacked, 4P split-screen: HUD clipping, pane dividers, camera elevation/LOD streaming, and gamepad focus). Cap each sweep to 1 clean pass per scenario (~10–15 min max; stop capturing and write the report as soon as the matrix is covered rather than looping open-endedly—enforce the same stop gate on `/swarm` playtest coordinators).
3. Drive the live build through real user inputs (keyboard/mouse/virtual gamepad or deterministic playtest harness) without modifying gameplay code during baseline capture. For broad multi-system or split-screen audits, optionally separate concerns via `orchestrate` (within the 3-subagent cap using configured playtester/auditor models):
   - **Playtest driver:** executes the real player journey and captures timestamped screenshots, telemetry JSON, logs, and optional `.mp4` gameplay video outside Git.
   - **Visual/UI auditor:** inspects captured stills/contact sheets for HUD overlap, clipping, lighting/LOD artifacts, facing errors, and split-screen readability.
   - **Systems auditor:** traces runtime logs, telemetry anomalies, and player-reported glitches back to exact `file:line` root causes (Article 5).
4. Visually inspect captured frames (and contact sheets for `.mp4` captures) directly via multimodal file reading—never infer visual quality from logs alone (Article 6). Rank findings by severity (`P0` blocker, `P1` major, `P2` polish) with exact evidence paths and root causes.
5. If fixes are in scope (not a read-only audit), implement minimal root-cause fixes one system at a time (`development`, Article 1, Article 7), rebuild, and re-run the matching playtest scenarios to capture verifiable `after` screenshots/videos and telemetry deltas.
6. Perform strict post-run cleanup: neutralize virtual inputs/gamepads, exit play mode or stop only processes/servers you started, restore modified saves or quality presets (Article 4), copy key `before`/`after` screenshots, contact sheets, and `.mp4` links into the artifact directory outside Git, and write the proof-backed Markdown summary artifact using the standard Game Director sections (`## Changes`, `## Proof`, `## Playtest & feel check`, `## Decided for you`, `## Gaps & uncertainty`, `## Next steps`).

## Done when

- Real player inputs exercised the target flows on a verified fresh build (or exact launch/tool blockers disclosed honestly under **Gaps & uncertainty**).
- Captured screenshots, telemetry, and any `.mp4` video/contact sheets were directly inspected and copied to the artifact directory outside Git.
- Findings are ranked with exact root causes (and matching `after` proof if fixes were implemented).
- Virtual inputs, spawned processes, quality settings, and persistent saves are cleanly restored with zero stray files in Git.

## Reply

Return a concise reply linking the summary artifact, stating the playtest verdict (`PASS` / `Fix` / `BLOCKED`), summarizing top ranked findings or before/after verified fixes with telemetry and media paths, citing decisive Constitution Articles (`Title (Article N)`), listing human feel checks under **Playtest & feel check**, and offering up to three concrete **Next steps**.
