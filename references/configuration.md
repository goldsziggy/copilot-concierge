# Configuration, approval and autonomy

zstack agents (**Ziggy** and **Game Director**) read two optional JSON files on both GitHub Copilot and Google Antigravity (nothing creates them automatically):

- Project: `.zstack/config.json`
- User: `~/.config/zstack/config.json`

Supported keys:

```json
{
  "planApproval": "auto",
  "autonomy": "guided",
  "models": {
    "ziggy": "gemini-4-neon",
    "gameDirector": "auto",
    "antigravity": {
      "research": "Gemini Helium (High)",
      "browser": "Gemini Helium (High)",
      "reviewer": "Gemini Helium (High)",
      "playtester": "Gemini Helium (High)",
      "worker": "inherit"
    },
    "copilot": {
      "research": "gpt-6-luna",
      "browser": "inherit",
      "reviewer": "inherit",
      "playtester": "inherit",
      "worker": "inherit"
    }
  },
  "extraDirectories": []
}
```

- `planApproval` (`auto` default, or `ask`) and `autonomy` (`guided` default, or `full`) are read directly by zstack agents in plain plugin installs (skipped when user words already set both values or on read-only fast-path questions) and by [configure.mjs](../scripts/configure.mjs) / [launch.mjs](../scripts/launch.mjs).
- `models.antigravity` (`research`, `browser`, `reviewer`, `playtester`, `worker`) is applied automatically by Antigravity `orchestrate` and the plugin's `PreToolUse` `invoke_subagent` hook (defaulting to `Gemini Helium (High)` for non-worker roles and `inherit` for `worker`).
- `models.copilot` (`research`, `browser`, `reviewer`, `playtester`, `worker`) is read by Copilot `orchestrate` and injected by [configure.mjs](../scripts/configure.mjs) / [launch.mjs](../scripts/launch.mjs) (defaulting to `gpt-6-luna` for `research`/scout and `inherit` for `browser`, `reviewer`, `playtester`, and `worker`). `models.ziggy` (default `gemini-4-neon`, `reasoning-effort: low`), `models.gameDirector`, and `extraDirectories` are applied by the [session-local Copilot launcher](install.md#session-local-launcher).

Precedence (highest wins):

1. Your explicit words in the current request or session ("go ahead without asking", "ask me first", "just handle it, don't ask me", "check with me first").
2. Active session preference or effective session configuration injected by `scripts/configure.mjs` / `scripts/launch.mjs`.
3. Project `.zstack/config.json`.
4. User `~/.config/zstack/config.json`.
5. Defaults (`planApproval: "auto"`, `autonomy: "guided"`).

Neither setting alters host tool permissions (`--allow-all`, `--allow-tool`, or the host app's permission mode).

## Plan approval

- **`auto` (default):** For work beyond the fast path, Ziggy states the compact plan briefly and proceeds directly.
- **`ask`:** Ziggy presents the compact plan verbatim and asks `"Approve this plan?"` with choices `"Approve"`, `"Change something"`, and `"Cancel"`. Only `"Approve"` authorizes execution; `"Change something"` triggers a revised plan requiring fresh approval.

Plans use one compact plain-text shape (defined in [plan](../skills/plan/SKILL.md)):

```text
Plan: <concrete outcome>

Scope: <included files/behavior, non-goals, restrictions>

Steps:
1. <action>
2. <action>
3. <action>

Checks: <observable checks and evidence proofs>

Watch-outs: <material risks or consequential actions>
```

## Autonomy and blockers

- **`guided` (default):** Ziggy asks focused questions directly when only you can answer.
- **`full`:** Built for unattended runs. Ziggy never asks mid-run; it settles reversible choices via [escalate](../skills/escalate/SKILL.md), lists every assumption under **Decided for you** (in the summary artifact and reply) so you can reverse it later, and stops only when done, cancelled, awaiting `ask` approval, or at a hard stop.

Every blocker (`question`, `permission`, `repeated_failure`, `missing_dependency`, `ambiguity`, `stall`) is settled in fixed order: re-read sources → retry untested hypothesis once → mock outside boundary → use allowed CI → assume safest reversible option (`full` only) → ask/stop → abort.

**Hard stops** (always stop/ask in either autonomy mode): missing credentials or unreachable external content, unrequested destructive or external actions (force-push, history rewrite, delete, deploy, publish), costly-to-reverse choices, and conflicts with explicit user restrictions.
