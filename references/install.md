# Install, start and remove Concierge

You need GitHub Copilot CLI 1.0.93 or later (1.0.104+ for Copilot Fusion) and/or the GitHub Copilot app, or Google Antigravity (`agy` CLI / Antigravity app), signed in. Concierge adds no services, hooks or credentials.

## Install

### From the plugin marketplace

CLI:

```sh
copilot plugin marketplace add goldsziggy/copilot-concierge
copilot plugin install copilot-concierge@copilot-concierge
```

App: open **Customize → Plugins**, add `goldsziggy/copilot-concierge` as a marketplace, and install **copilot-concierge**. Restart the app if a CLI installation does not appear.

Pin a specific release with `goldsziggy/copilot-concierge#v1.0.0`.

### From a local copy or release ZIP

Extract `copilot-concierge-1.0.0.zip` or clone the repository, then register the folder:

```sh
copilot plugin marketplace add /path/to/copilot-concierge
copilot plugin install copilot-concierge@copilot-concierge
```

Or try Concierge for a single CLI session without installing:

```sh
copilot --plugin-dir /path/to/copilot-concierge --agent copilot-concierge:concierge
```

## Start

CLI, from your project folder:

```sh
copilot --agent copilot-concierge:concierge
```

Or select **concierge** via `/agent` (CLI) or the agent picker (app). In the app, select **Copilot Fusion** in the model picker before sending the first message.

### Models

Concierge's Copilot profile prefers **Copilot Fusion** (`model: auto`). Because Concierge runs directly as the root session agent, Fusion routes it natively without needing a separate worker model pin. In the CLI, start with `--model fusion` and set effort with `copilot config fusionTier standard|high|max`.

To pin `concierge` to a specific model, set `models.concierge` in a configuration file and launch through the session-local launcher below (a plain plugin install does not read `models`):

```json
{ "models": { "concierge": "gpt-6.1-sol" } }
```

## Session-local launcher

To apply custom `models.concierge`, `extraDirectories`, or CLI flags (`--plan-approval`, `--autonomy`, `--session-config`) without installing globally:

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
copilot plugin update copilot-concierge@copilot-concierge
copilot plugin uninstall copilot-concierge@copilot-concierge
copilot plugin marketplace remove copilot-concierge
```

Start a fresh session after updating because open sessions retain previously loaded profiles.

## Google Antigravity

Concierge also ships as a self-contained native plugin in `antigravity/` (`plugin.json` manifest name `concierge`, one agent `concierge`, and all 10 skills).

### Install in Antigravity

From a cloned repository:

```sh
agy plugin validate --strict /path/to/copilot-concierge/antigravity
agy plugin install /path/to/copilot-concierge/antigravity
```

Or extract `concierge-antigravity-1.0.0.zip` from a GitHub Release and install the extracted `concierge/` directory:

```sh
agy plugin install /path/to/concierge
```

You can also install from a local folder interactively via `/plugin` → **Discover** → **Install from local directory** in the Antigravity CLI, or copy the folder to `~/.gemini/config/plugins/concierge/` (global) or `.agents/plugins/concierge/` (workspace).

### Start in Antigravity

```sh
agy --agent concierge
```

Or pick **concierge** in the Antigravity App agent selector or via `/agents` in the CLI.

- **Shared configuration & private memory:** Reads `.copilot-concierge/config.json`, `~/.config/copilot-concierge/config.json`, and `~/.config/copilot-concierge/memory.json` (via the bundled pure-Node `memory.mjs` helper), so settings and personal preferences carry across GitHub Copilot and Antigravity.
- **Saved workflows & SOPs:** Saved via `skill-builder` into `<repo>/.agents/skills/<name>/SKILL.md` (team) or `~/.gemini/config/skills/<name>/SKILL.md` (personal).

### Update and remove in Antigravity

```sh
agy plugin list
agy plugin disable concierge
agy plugin uninstall concierge
```

Re-run `agy plugin install /path/to/copilot-concierge/antigravity` after pulling repository updates, then start a fresh conversation.
