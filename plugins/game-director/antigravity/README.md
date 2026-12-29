# Game Director (zstack)

Companion game-design and game-engineering plugin built on zstack's 11-Article Constitution, lazy single-engine auto-detection, and proof-backed Markdown summary artifacts.

## Get started

Select **game-director** in the Antigravity agent picker, invoke `/game-director` (single-agent) or `/gamestudio` (9-seat swarm software factory) in any conversation, or launch from the CLI:

```sh
agy --agent game-director
```

*(If you want both **Ziggy** and **Game Director / Game Studio** on Antigravity without duplicating the 10 shared core skills, install the unified `zstack` Antigravity bundle instead of both standalone plugins.)*

## What's included

- **One agent (`game-director`)** plus two skill-based entry points: **`game-director`** (`/game-director`, lean single-agent game engineering) and **`gamestudio`** (`/gamestudio`, swarm-first software factory coordinating 9 private studio role charters under `skills/gamestudio/roles/` with Gemini Helium playtesting).
- **25 skills:** 10 operational core skills (including the 11-Article Constitution and bundled `qc-sprint` / `change-review` SOPs), 2 entry-point skills (`game-director`, `gamestudio`), 4 game craft skills (`game-design`, `game-economy-and-loops`, `game-architecture`, `game-feel-and-levels`), 4 auto-detected engine adapters (`engine-threejs`, `engine-unity`, `engine-unreal`, `engine-godot`), and 5 game SOPs (`sop-vertical-slice`, `sop-reference-study`, `sop-balance-pass`, `sop-perf-audit`, `sop-playtest`).
- **Pure-Node lifecycle hooks (`hooks.json`):** Re-anchors core tenets after context compaction (including `/gamestudio` milestones), enforces configured `models.antigravity` defaults on `invoke_subagent` and `swarm(action: "add")` for `playtester`, and prevents background-task polling loops (fail-open; silent on non-zstack chats).

## Configuration

Optional shared configuration lives in `.zstack/config.json` and `~/.config/zstack/config.json` (`planApproval`, `autonomy`, `models.antigravity`, `models.copilot`). Full documentation: [goldsziggy/zstack](https://github.com/goldsziggy/zstack).
