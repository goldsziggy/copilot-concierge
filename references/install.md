# Install, start and remove Concierge

You need GitHub Copilot CLI 1.0.93 or later (1.0.104+ for Copilot Fusion) and/or the GitHub Copilot app, signed in. Concierge adds no services, hooks or credentials.

## Install

### From the plugin marketplace

CLI:

```sh
copilot plugin marketplace add goldsziggy/copilot-concierge
copilot plugin install copilot-concierge@copilot-concierge
```

App: open **Customize → Plugins**, add `goldsziggy/copilot-concierge` as a marketplace, and install **copilot-concierge**. Restart the app if a CLI installation does not appear.

Pin a specific release with `goldsziggy/copilot-concierge#v0.13.0`.

### From a local copy or release ZIP

Extract `copilot-concierge-0.13.0.zip` or clone the repository, then register the folder:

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

Both shipped profiles prefer **Copilot Fusion** (`model: auto`). In the CLI, start with `--model fusion` and set effort with `copilot config fusionTier standard|high|max`.

In an earlier live trial (0.10.0), a sub-agent on `auto` was not Fusion-routed—it ran on a single host-chosen model. To pin the worker to an explicit model, set `models.worker` in a configuration file and launch through the session-local launcher below:

```json
{ "models": { "worker": "gpt-6.1-sol" } }
```

A plain plugin install does not read `models`.

## Session-local launcher

To apply custom `models`, `extraDirectories`, or CLI flags (`--plan-approval`, `--autonomy`, `--session-config`) without installing globally:

```sh
node scripts/launch.mjs --project /path/to/project
```

`launch.mjs` copies only the runtime plugin files (`plugin.json`, `com.github.copilot/`, `skills/`), applies your resolved config, starts `copilot --plugin-dir`, and cleans up the temporary directory when Copilot exits. Inspect resolved settings without launching via:

```sh
node scripts/configure.mjs --print-only --project /path/to/project
```

Requires Node.js 20+. Unattended automation uses a [Copilot SDK client](sdk-automation.md) directly rather than this interactive launcher.

## Update and remove

```sh
copilot plugin update copilot-concierge@copilot-concierge
copilot plugin uninstall copilot-concierge@copilot-concierge
copilot plugin marketplace remove copilot-concierge
```

Start a fresh session after updating because open sessions retain previously loaded profiles.
