# Configuration, approval and autonomy

Concierge reads two optional JSON files (nothing creates them automatically):

- Project: `.copilot-concierge/config.json`
- User: `~/.config/copilot-concierge/config.json`

Supported keys:

```json
{
  "planApproval": "auto",
  "autonomy": "guided",
  "models": {
    "concierge": "auto",
    "worker": "auto"
  },
  "extraDirectories": []
}
```

- `planApproval` (`auto` default, or `ask`) and `autonomy` (`guided` default, or `full`) are read by the worker directly in plain plugin installs and by [configure.mjs](../scripts/configure.mjs) / [launch.mjs](../scripts/launch.mjs).
- `models` (`concierge`, `worker`) and `extraDirectories` are applied only by the [session-local launcher](install.md#session-local-launcher).

Precedence (highest wins):

1. Your explicit words in the current request or session ("go ahead without asking", "ask me first", "just handle it, don't ask me", "check with me first").
2. Effective session configuration injected by `scripts/configure.mjs` / `scripts/launch.mjs`.
3. Project `.copilot-concierge/config.json`.
4. User `~/.config/copilot-concierge/config.json`.
5. Defaults (`planApproval: "auto"`, `autonomy: "guided"`).

Neither setting alters Copilot's own tool permissions (`--allow-all`, `--allow-tool`, or the app's permission mode).

## Plan approval

- **`auto` (default):** For work beyond the fast path, the worker shows the compact plan in a `checkpoint` and continues automatically (under `full` autonomy it includes the plan in its next report without pausing).
- **`ask`:** The worker stops at `needs_approval` and Concierge asks `"Approve this plan?"` with choices `"Approve"`, `"Change something"`, and `"Cancel"`. Only `"Approve"` authorizes execution; `"Change something"` triggers a revised plan requiring fresh approval.

Plans use one compact plain-text shape (defined in [plan](../skills/plan/SKILL.md)):

```text
Plan: <concrete outcome>

Scope: <included files/behavior, non-goals, restrictions>

Steps:
1. <action>
2. <action>
3. <action>

Checks: <observable checks>

Watch-outs: <material risks or consequential actions>
```

## Autonomy and blockers

- **`guided` (default):** Concierge asks focused questions when only you can answer and pauses between phases.
- **`full`:** Built for unattended runs. The worker never emits `needs_input`; it settles ordinary choices via [escalate](../skills/escalate/SKILL.md), records every assumption under **Decided for you** so you can reverse it later, and stops only for `done`, `cancelled`, `needs_approval` (when `planApproval: "ask"`), or a hard stop (`blocked`).

Every blocker (`question`, `permission`, `repeated_failure`, `missing_dependency`, `ambiguity`, `stall`) is settled in fixed order: re-read sources → retry untested hypothesis once → mock outside boundary → use allowed CI → assume safest reversible option (`full` only) → ask/block → abort.

**Hard stops** (always stop/ask in either autonomy mode): missing credentials or unreachable external content, unrequested destructive or external actions (force-push, history rewrite, delete, deploy, publish), costly-to-reverse choices, and conflicts with explicit user restrictions.
