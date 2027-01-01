# zstack Game Studio for GrokBuild & GrokBot

Native GrokBuild plugin and fresh GrokBot skill pack powered exclusively by **zstack** skills—standalone native execution with zero model pins and **`auto` defaults** (`autonomy: full`, `planApproval: auto`, `pilot_approval: auto`).

## What ships inside `grok/`

- **Single coordinator agent:** `agents/game-director.md` (`zstack-gamestudio:game-director`, zero model pin, `mcpInheritance: all`).
- **26 skills:** 10 core operational skills (`constitution`, `debugging`, `development`, `escalate`, `orchestrate`, `plan`, `review`, `scout`, `skill-builder`, `sops`) + 16 Game Director / Game Studio skills (`game-director`, `gamestudio` with 11 private `roles/*.md` & 2 `references/*.md`, 4 engine adapters, 4 game craft skills with 9 progressive-discovery playbooks, and 6 game SOPs).
- **4 deterministic GrokBuild daemon workflows (`workflows/*.js`):**
  - `/game-factory` — Autonomous `F1..FN` feature factory (`sop-feature-factory`).
  - `/game-playtest` — Live-loop playtest + 2x crop visual audit + adversarial skeptic + auto-fix (`sop-playtest`).
  - `/game-asset-pilot` — Post-greybox 3-tier asset ladder (`game-assets`/`grok-imagine-3d` → Tripo/ElevenLabs → Blender + `threejs-frame-conventions`) with `auto` 1-pilot read-back gate.
  - `/game-balance` — 1,000-seed Monte Carlo balance sweep (`sop-balance-pass`).
- **Pure-Node lifecycle hooks (`hooks/hooks.json` + `hooks/zstack-grok-hook.mjs`):**
  - `PreToolUse` secret-file & binary-asset guard.
  - `PostToolUse` edit-vs-capture tracker.
  - `Stop` post-capture visual verification enforcer (blocks finishing when visual/gameplay code changed after the latest live capture).

## Install in GrokBuild

```sh
grok plugin marketplace add /path/to/zstack
grok plugin install zstack-gamestudio --trust
```

Copy `grok/workflows/*.js` to `~/.grok/workflows/` (or run `npm run sync:grok -- --install-workflows`) so `/game-factory`, `/game-playtest`, `/game-asset-pilot`, and `/game-balance` appear globally in `/workflow list`.

## Fresh Dedicated GrokBot

See [GAME-STUDIO-BOT.md](GAME-STUDIO-BOT.md) for the clean, standalone dedicated Game Studio GrokBot charter and `/home/box/sand-data/workflows/` setup using `dist/zstack-grokbot-<version>.zip`.
