# Game Director (zstack)

Companion game-design and game-engineering plugin built on zstack's 11-Article Constitution, lazy single-engine auto-detection, and proof-backed Markdown summary artifacts.

## Get started

Select **game-director** in the Antigravity agent picker, invoke `/game-director` (single-agent) or `/gamestudio` (11-seat autonomous AI game factory) in any conversation, or launch from the CLI:

```sh
agy --agent game-director
```

*(If you want both **Ziggy** and **Game Director / Game Studio** on Antigravity without duplicating the 10 shared core skills, install the unified `zstack` Antigravity bundle instead of both standalone plugins.)*

## What's included

- **One agent (`game-director`)** plus two skill-based entry points: **`game-director`** (`/game-director`, lean single-agent game engineering) and **`gamestudio`** (`/gamestudio`, autonomous swarm-first game factory coordinating 11 private studio role charters under `skills/gamestudio/roles/`—including dedicated `modeler-3d` and `sprite-artist-2d` specialists—with Gemini Helium playtesting and one-shot `autopilot` multi-feature queuing).
- **26 skills:** 10 operational core skills (including the 11-Article Constitution and bundled `qc-sprint` / `change-review` SOPs), 2 entry-point skills (`game-director`, `gamestudio`), 4 game craft skills (`game-design`, `game-economy-and-loops`, `game-architecture`, `game-feel-and-levels` with 9 lazy-loaded Tier-2 progressive-discovery field-notes playbooks), 4 auto-detected engine adapters (`engine-threejs`, `engine-unity`, `engine-unreal`, `engine-godot`), and 6 game SOPs (`sop-vertical-slice`, `sop-feature-factory`, `sop-reference-study`, `sop-balance-pass`, `sop-perf-audit`, `sop-playtest`).
- **Pure-Node lifecycle hooks (`hooks.json`):** Re-anchors core tenets and autonomous Feature Queue Ledger continuity after context compaction, enforces configured `models.antigravity` defaults (auto-routing Carbon root prompts' engineering `worker`/`self`/swarm seats to `Gemini Neon (XHigh)` and `playtester*`/`qa*` seats to `Gemini Helium (High)`), and prevents background-task polling loops (fail-open; silent on non-zstack chats).

## Configuration

Optional shared configuration lives in `.zstack/config.json` and `~/.config/zstack/config.json` (`planApproval`, `autonomy`, `models.antigravity`, `models.copilot`). Full documentation: [goldsziggy/zstack](https://github.com/goldsziggy/zstack).
