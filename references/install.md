# Install, start and remove zstack

You need GitHub Copilot CLI 1.0.93 or later (1.0.104+ for Copilot Fusion) and/or the GitHub Copilot app, or Google Antigravity (`agy` CLI / Antigravity app), signed in. zstack adds no external services or credentials; its optional pure-Node lifecycle hooks (`hooks.json`) are fail-open and stay silent on non-zstack conversations.

## Install

### From the plugin marketplace

CLI:

```sh
copilot plugin marketplace add goldsziggy/zstack
copilot plugin install ziggy@zstack
```

App: open **Customize → Plugins**, add `goldsziggy/zstack` as a marketplace, and install **ziggy**. Restart the app if a CLI installation does not appear.

Pin a specific release with `goldsziggy/zstack#v2.7.0`.

### From a local copy or release ZIP

Extract `ziggy-2.7.0.zip` or clone the repository, then register the folder:

```sh
copilot plugin marketplace add /path/to/zstack
copilot plugin install ziggy@zstack
```

Or try Ziggy for a single CLI session without installing:

```sh
copilot --plugin-dir /path/to/zstack --agent ziggy:ziggy
```

## Start

CLI, from your project folder:

```sh
copilot --agent ziggy:ziggy
```

Or select **ziggy** via `/agent` (CLI) or the agent picker (app). In the app, select **Copilot Fusion** in the model picker before sending the first message.

### Models

Ziggy's Copilot profile prefers **Copilot Fusion** (`model: auto`). Because Ziggy runs directly as the root session agent, Fusion routes it natively without needing a separate worker model pin. In the CLI, start with `--model fusion` and set effort with `copilot config fusionTier standard|high|max`.

To pin `ziggy` to a specific model, set `models.ziggy` in a configuration file and launch through the session-local launcher below (a plain plugin install does not read `models`):

```json
{ "models": { "ziggy": "gpt-6.1-sol" } }
```

## Session-local launcher

To apply custom `models.ziggy`, `extraDirectories`, or CLI flags (`--plan-approval`, `--autonomy`, `--session-config`) without installing globally:

```sh
node scripts/launch.mjs --project /path/to/project
```

`launch.mjs` copies only the runtime plugin files (`plugin.json`, `com.github.copilot/`, `skills/`), applies your resolved config, starts `copilot --plugin-dir`, and cleans up the temporary directory when Copilot exits. Inspect resolved settings without launching via:

```sh
node scripts/configure.mjs --print-only --project /path/to/project
```

Requires Node.js 20+. Unattended automation uses a [Copilot SDK client](sdk-automation.md) or headless CLI directly rather than this interactive launcher.

## Update and remove

```sh
copilot plugin update ziggy@zstack
copilot plugin uninstall ziggy@zstack
copilot plugin marketplace remove zstack
```

Start a fresh session after updating because open sessions retain previously loaded profiles.

## Google Antigravity

Ziggy also ships as a self-contained native plugin in `antigravity/` (`plugin.json` manifest name `ziggy`, one agent `ziggy`, and all 11 skills including the `ziggy` skill-based entry point).

### Install in Antigravity

From a cloned repository:

```sh
agy plugin validate --strict /path/to/zstack/antigravity
agy plugin install /path/to/zstack/antigravity
```

Or extract `ziggy-antigravity-2.7.0.zip` (or the unified `zstack-antigravity-2.7.0.zip` bundle combining Ziggy + Game Director with deduplicated core skills) from a GitHub Release and install the extracted directory:

```sh
agy plugin install /path/to/ziggy
```

You can also install from a local folder interactively via `/plugin` → **Discover** → **Install from local directory** in the Antigravity CLI, or copy the folder to `~/.gemini/config/plugins/ziggy/` (global) or `.agents/plugins/ziggy/` (workspace).

### Start in Antigravity

```sh
agy --agent ziggy
```

Or pick **ziggy** in the Antigravity App agent selector or via `/agents` in the CLI.

- **Shared configuration & private memory:** Reads `.zstack/config.json`, `~/.config/zstack/config.json`, and `~/.config/zstack/memory.json` (via the bundled pure-Node `memory.mjs` helper), so settings and personal preferences carry across GitHub Copilot and Antigravity.
- **Saved workflows & SOPs:** Saved via `skill-builder` into `<repo>/.agents/skills/<name>/SKILL.md` (team) or `~/.gemini/config/skills/<name>/SKILL.md` (personal).

### Update and remove in Antigravity

```sh
agy plugin list
agy plugin disable ziggy
agy plugin uninstall ziggy
```

Re-run `agy plugin install /path/to/zstack/antigravity` after pulling repository updates, then start a fresh conversation.

> **Windows in-place update note:** On Windows, `agy plugin install` may report `Access is denied` while renaming an active plugin directory if the Antigravity desktop app or daemon is running. Close Antigravity first, or run `node scripts/update-antigravity.mjs` (or `--unified` for the combined `zstack` bundle) to sync updated plugin files cleanly in place.
>
> **Migrating from legacy Concierge:** Remove stale Concierge skill copies from `~/.agents/skills/` (such as `brief`, `relay`, `discovery`, `constitution`, `development`, `orchestrate`) so they do not duplicate or shadow zstack skills; `npm run check:custom` flags retired Concierge folders automatically.

## Companion plugin: Game Director

`plugins/game-director/` ships an opt-in companion plugin for game design, economy/engagement loops, architecture, feel/levels, 3D modeling/rigging, 2D sprites/atlases, and engine guardrails across **Three.js / WebGL / WebGPU**, **Unity**, **Unreal Engine**, and **Godot**. It inherits zstack's 11-Article Constitution and 10 operational core skills byte-for-byte (**26 skills total**, including both the single-agent `game-director` entry point and the autonomous `/gamestudio` Game Studio AI factory entry point with 11 private role charters under `skills/gamestudio/roles/`) without adding game-dev skills to core `ziggy`.

### Copilot CLI / app

```sh
copilot plugin marketplace add goldsziggy/zstack
copilot plugin install game-director@zstack
copilot --agent game-director:game-director
```

### Google Antigravity

```sh
agy plugin validate --strict /path/to/zstack/plugins/game-director/antigravity
agy plugin install /path/to/zstack/plugins/game-director/antigravity
agy --agent game-director
```

Deterministic release archives (`game-director-2.7.0.zip`, `game-director-antigravity-2.7.0.zip`, and unified `zstack-antigravity-2.7.0.zip`) are packaged alongside zstack releases.

## Skill-based entry points (cloud & skill-only hosts)

When running in an environment that supports custom skills but does not expose a custom agent picker (for example, Antigravity Cloud custom skills or default-agent sessions), install the skills directly and invoke the entry-point skill by name instead of selecting an agent file:

- **Ziggy (11 skills):** `skills/ziggy` (entry point) plus the 10 operational skills (`sops`, `constitution`, `scout`, `plan`, `development`, `debugging`, `review`, `escalate`, `orchestrate`, `skill-builder` — use `antigravity/skills/` on Antigravity for host-adapted `orchestrate` and `skill-builder`).
- **Game Director & Game Studio (26 skills):** `plugins/game-director/skills/game-director` (single-agent entry point) and `plugins/game-director/skills/gamestudio` (autonomous Game Studio AI factory entry point with 11 private specialist charters under `roles/` and 2 playbooks under `references/`), plus the 10 operational core skills and 14 game-dev skills (or `plugins/game-director/antigravity/skills/` on Antigravity).
- **Full zstack (27 unique skills):** install the unified `zstack-antigravity` bundle (zero core-skill shadowing) or the entry-point skills (`ziggy`, `game-director`, and `gamestudio`) alongside the 10 operational core skills and 14 game-dev skills. Invoke `/ziggy`, `/game-director`, or `/gamestudio` (or ask the host to `"run as ziggy"` / `"run as game-director"` / `"run as gamestudio"`) to activate that workflow on the active session.
