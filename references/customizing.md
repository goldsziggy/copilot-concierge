# Customizing zstack

Add your team's agents, skills, SOPs and routing rules in the standard locations Copilot or Antigravity already discovers—no edits to zstack required.

| File | Purpose | Copilot locations | Antigravity locations |
| --- | --- | --- | --- |
| `<name>.agent.md` / `<name>.md` | Specialist sub-agent charter, model and tools | `.github/agents/`, `~/.copilot/agents/`, or a team plugin | `.agents/agents/`, `~/.gemini/config/agents/`, or a team plugin |
| `<name>/SKILL.md` | Reusable conventions or checklist | `.github/skills/`, `~/.copilot/skills/`, or a team plugin | `.agents/skills/`, `~/.gemini/config/skills/`, or a team plugin |
| `sop-<title>/SKILL.md` | Ordered repeatable workflow run by name | `.github/skills/`, `~/.copilot/skills/` | `.agents/skills/`, `~/.gemini/config/skills/` |
| `zstack-routing/SKILL.md` | Maps work roles to your agents and skills | `.github/skills/`, `~/.copilot/skills/`, or a team plugin | `.agents/skills/`, `~/.gemini/config/skills/`, or a team plugin |

Complete working starter files live in [examples/custom/.github](../examples/custom/.github/skills/zstack-routing/SKILL.md).

## Quick start

Copy the starter files into your repository (Copilot example):

```sh
mkdir -p .github/agents .github/skills
cp /path/to/zstack/examples/custom/.github/agents/team-reviewer.agent.md .github/agents/
cp -R /path/to/zstack/examples/custom/.github/skills/team-review-rules .github/skills/
cp -R /path/to/zstack/examples/custom/.github/skills/zstack-routing .github/skills/
```

Validate them before starting a session (hosts silently drop agents whose YAML frontmatter is invalid):

```sh
node /path/to/zstack/scripts/check-custom.mjs .
```

Then start a fresh session (`copilot --agent ziggy:ziggy` or `agy --agent ziggy`).

## Custom agents

- Set `user-invocable: false` (Copilot) or `mainAgent: false` / `subagent: true` (Antigravity) so internal specialists stay out of the human agent picker.
- Quote any frontmatter value containing `: ` or ` #`.
- Keep sub-agents focused: omit agent-control tools (`task`, `write_agent`, `ask_user`, `update_todo`, `invoke_subagent`, `send_message`, `manage_subagents`, `ask_question`, `update_steps`) so sub-agents report only to the root agent.
- Do not reuse zstack's agent ID (`ziggy`).

## Custom skills and SOPs

- Folder name and `name` field must match (`a-z`, `0-9`, `-`, max 64 chars).
- Keep skills self-contained (no `../` links) and never reuse zstack's 11 shipped core skill names (including `ziggy`, checked automatically by [check-custom.mjs](../scripts/check-custom.mjs)) or `game-director`.
- **SOPs** are skills named `sop-<title>` whose description starts with `SOP:` and whose body has `## Steps` (numbered from 1), `## Done when` (`- ` items), and `## Reply`. See [examples/custom/.github/skills/sop-release/SKILL.md](../examples/custom/.github/skills/sop-release/SKILL.md) and [skills/sops/SKILL.md](../skills/sops/SKILL.md). A saved `sop-change-review` replaces zstack's bundled `change-review` example.
- **Project verification skills** are skills named `verify-<app>` with `## Launch`, `## Doctor`, `## Drive`, `## Evidence`, and `## Cleanup` sections (plus an optional scoped `references/features/` map), checked by [check-custom.mjs](../scripts/check-custom.mjs) (`verifyProblems`).
- Steps in SOPs and custom skills can cite zstack's eleven numbered Articles by number (for example `Article 1` or `Article 5`; see [skills/constitution/SKILL.md](../skills/constitution/SKILL.md)).

## Routing charters

Create `.github/skills/zstack-routing/SKILL.md` (or `.agents/skills/zstack-routing/SKILL.md`, plus `zstack-routing-<suffix>` variants; unsuffixed wins on conflict) with a Markdown table:

```markdown
| Role | Agent | Skills | Use when |
| --- | --- | --- | --- |
| reviewer | team-reviewer | team-review-rules | Reviews of plans and code changes |
| worker | ziggy:ziggy | development, team-review-rules | Implementation and self-checks |
```

- Recognized role keys are `scout`, `plan`, `worker`, and `reviewer`; any other role name adds a custom specialist matched by its **Use when** column.
- Use the exact discovered agent ID (`team-reviewer`, `subdir--name`, or `plugin-name:agent-name`). Naming `ziggy:ziggy` (Copilot) or `ziggy` (Antigravity) keeps execution directly on Ziggy while loading the row's skills.
- An explicit row naming an available custom agent is a delegation instruction Ziggy honors rather than bypassing. Routes never grant tools or bypass host permissions.
