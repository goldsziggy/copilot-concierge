# Game Studio GrokBot Roster (`grok-bots/`)

A fresh, standalone **6-bot Game Design Software Factory** powered exclusively by **`zstack`** skills—zero model pins, **`auto` defaults**, and zero legacy gateways.

## Entry Bot vs. Specialist Task Bots

You talk **only** to your **Entry Bot (`00-studio-director`)**. It decomposes briefs into an ordered Feature Queue (`F1..FN`), handles small (`<= 8`-file) tweaks directly, and hands off specialized domain work to the **5 Task Bots** on clean Git branches/PRs (with `05-playtester-qa` acting as the mandatory independent verification gatekeeper).

| Folder | Bot Name | Role Type | Covered `zstack` Studio Roles (`roles/*.md`) | Owns | Native GrokBuild Workflow | Direct MCPs |
| --- | --- | --- | --- | --- | --- | --- |
| [`00-studio-director/`](00-studio-director/BOT.md) | **Studio Director** | **ENTRY BOT** | Coordinator (all gates) | Pitch intake, Stage 0 Pillars/Cut-List, `F1..FN` Feature Queue Ledger, task handoffs, merge/rollup, Studio Milestone Artifact | `/game-factory` | GitHub |
| [`01-design-and-economy/`](01-design-and-economy/BOT.md) | **Design & Economy** | Task Bot | `lead-designer`, `level-designer`, `economy-designer`, `narrative-designer` | 1-page GDDs, state machines, level/encounter metrics, externalized tuning JSON, 1,000-seed balance sims, World Bible & barks | `/game-balance` | GitHub |
| [`02-gameplay-engineer/`](02-gameplay-engineer/BOT.md) | **Gameplay Engineer** | Task Bot | `tech-architect` | Decoupled fixed-timestep sim, zero-GC hot loops, pooling, `.dispose()`, `window.__GAME_DEBUG__`, engine code (Three.js/Phaser/Unity/Unreal/Godot), perf audits | `/game-factory` | GitHub, `godot`, `unreal-mcp` |
| [`03-art-ux-vfx/`](03-art-ux-vfx/BOT.md) | **Art, UX & VFX** | Task Bot | `art-director`, `ux-vfx`, `modeler-3d`, `sprite-artist-2d` | 60-30-10 Art Bible, sculpted 9-slice UI, 3-beat VFX/hit-stop, reference studies, post-greybox 1-pilot auto asset pipeline (Imagine 2D/3D, Tripo, Blender, OpenSCAD) | `/game-asset-pilot` | GitHub, `tripo3d`, `blender`, `openscad`, Imagine |
| [`04-audio-voice/`](04-audio-voice/BOT.md) | **Audio & Voice** | Task Bot | `audio-designer` (+ voiced barks) | Procedural WebAudio greybox synths, ElevenLabs round-robin SFX & TTS barks, bus mix/ducking, `-14` to `-16 LUFS` loudness verification | `/game-asset-pilot` | GitHub, ElevenLabs |
| [`05-playtester-qa/`](05-playtester-qa/BOT.md) | **Playtester QA** | Task Bot (Read-Only Gate) | `playtester` | Fresh live-loop playtests, full-frame + 2x UI/sprite crop audits, console/FPS/VRAM telemetry, strict `P0`/`P1`/`P2` triage (`PASS`/`ITERATE`/`BLOCKED`, zero soft-passes) | `/game-playtest` | GitHub, `rea`, Playwright |

## Factory Flow (Default `auto`, Pre-Authorized `SendToAgent`)

1. **You → `00-studio-director` (Entry Bot):** Drop any game pitch, vertical slice, feature list (`F1..FN`), playtest request, or balance goal. `Studio Director` NEVER solo-ships a playable build—even for "small" games.
2. **Phase 1 — Parallel Pre-Production (`SendToAgent` → `01-design-and-economy`, `03-art-ux-vfx`, `04-audio-voice`):** Each specialist writes a tight read-only contract (`<= 25` lines) under `/workspace/gamestudio/<game-slug>-studio/{design,art,audio}.md` (or repo `docs/`). New games started in a private Grok Build draft are exported with full git history to `/workspace/gamestudio/<game-slug>` on the shared Bot computer (or pushed to GitHub) so all 5 teammates inspect the same commits.
3. **Phase 2 & 3 — Engineering Build & Polish (`02-gameplay-engineer` → optional `03-art-ux-vfx` + `04-audio-voice`):** `Gameplay Engineer` builds/updates the decoupled fixed-timestep sim, externalized tuning data, `window.__GAME_DEBUG__`, and tests; `Art, UX & VFX` + `Audio & Voice` apply targeted visual/VFX/audio polish (honoring the post-greybox 1-Pilot Auto Gate).
4. **Phase 4 & 5 — Mandatory Independent QA Gate (`05-playtester-qa`):** Boots the shared workspace `/workspace/gamestudio/<game-slug>` (or cloned repo) on a local dev server without blocking on public web-app publishing, plays a real full round across target viewports (phone + desktop), inspects full frames + 2x UI crops, and returns strict `PASS | ITERATE | BLOCKED`. Any open `P0`/`P1` cycles back via `SendToAgent` to the owning Task Bot (`01`–`04`) for root-cause fix + re-capture (up to 5 cycles until `P0 == 0 && P1 == 0`).
5. **Rollup (`00-studio-director` → You):** Updates `docs/zstack/knowledge.md` (`## Feature Factory Queue`), advances `Fi -> Fi+1` automatically, and delivers ONE **Studio Milestone** report with team contributions, telemetry, screenshots/2x crops, and 2–4 concrete `## Playtest & feel check` tuning knobs.

## Deploying Each Fresh GrokBot

Each subfolder is 100% self-contained:
- `BOT.md` — Copy-paste bot-scoped skill charter (`Knowledge -> Skills -> Add -> New skill`); replace `<*-conversation-id>` placeholders with each bot's live Grok Bot ID (`Right-click bot -> Copy conversation ID`).
- `manifest.json` — Machine-readable roster definition (`id`, `entry`, `roles`, `skills`, `workflows`, `mcps`).
- `workflows/` — Exact scoped `zstack` skills synced by `npm run sync:grok` ready to attach in Grok Bot `Knowledge -> Skills` or copy into `/home/box/sand-data/workflows/`.

To refresh all 6 bot folders after updating any `zstack` skill:

```sh
npm run sync:grok
npm run validate
npm run package
```
