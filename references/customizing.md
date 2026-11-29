# Customizing Concierge

Add your team's agents, skills, SOPs and routing rules in the standard locations Copilot already discovers—no edits to Concierge required.

| File | Purpose | Locations |
| --- | --- | --- |
| `<name>.agent.md` | Specialist sub-agent charter, model and tools | `.github/agents/`, `~/.copilot/agents/`, or a team plugin |
| `<name>/SKILL.md` | Reusable conventions or checklist | `.github/skills/`, `~/.copilot/skills/`, or a team plugin |
| `sop-<title>/SKILL.md` | Ordered repeatable workflow run by name | `.github/skills/`, `~/.copilot/skills/` |
| `copilot-concierge-routing/SKILL.md` | Maps work roles to your agents and skills | `.github/skills/`, `~/.copilot/skills/`, or a team plugin |

Complete working starter files live in [examples/custom/.github](../examples/custom/.github/skills/copilot-concierge-routing/SKILL.md).

## Quick start

Copy the starter files into your repository:

```sh
mkdir -p .github/agents .github/skills
cp /path/to/copilot-concierge/examples/custom/.github/agents/team-reviewer.agent.md .github/agents/
cp -R /path/to/copilot-concierge/examples/custom/.github/skills/team-review-rules .github/skills/
cp -R /path/to/copilot-concierge/examples/custom/.github/skills/copilot-concierge-routing .github/skills/
```

Validate them before starting a Copilot session (Copilot silently drops agents whose YAML frontmatter is invalid):

```sh
node /path/to/copilot-concierge/scripts/check-custom.mjs .
```

Then start a fresh session (`copilot --agent copilot-concierge:concierge`).

## Custom agents

- Set `user-invocable: false` so internal specialists stay out of the human agent picker, and leave `disable-model-invocation` unset or `false`.
- Quote any frontmatter value containing `: ` or ` #`.
- Keep sub-agents focused: omit agent-control tools (`task`, `write_agent`, `ask_user`, `update_todo`) so sub-agents report only to the worker.
- Use an explicit `model` on sub-agents rather than `auto` if you want deterministic model selection (Copilot Fusion does not route sub-agents).
- Do not reuse Concierge's agent IDs (`concierge`, `worker`).

## Custom skills and SOPs

- Folder name and `name` field must match (`a-z`, `0-9`, `-`, max 64 chars).
- Keep skills self-contained (no `../` links) and never reuse Concierge's shipped skill names (checked automatically by [check-custom.mjs](../scripts/check-custom.mjs)).
- **SOPs** are skills named `sop-<title>` whose description starts with `SOP:` and whose body has `## Steps` (numbered from 1), `## Done when` (`- ` items), and `## Reply`. See [examples/custom/.github/skills/sop-release/SKILL.md](../examples/custom/.github/skills/sop-release/SKILL.md) and [skills/sops/SKILL.md](../skills/sops/SKILL.md). A saved `sop-change-review` replaces Concierge's bundled `change-review` example.
- Steps in SOPs and custom skills can cite Concierge's eleven numbered Articles by number (for example `Article 1` or `Article 5`; see [skills/constitution/SKILL.md](../skills/constitution/SKILL.md)).

## Routing charters

Create `.github/skills/copilot-concierge-routing/SKILL.md` (or `copilot-concierge-routing-<suffix>` for personal/team plugins; unsuffixed wins on conflict) with a Markdown table:

```markdown
| Role | Agent | Skills | Use when |
| --- | --- | --- | --- |
| reviewer | team-reviewer | team-review-rules | Reviews of plans and code changes |
| worker | copilot-concierge:worker | development, team-review-rules | Implementation and self-checks |
```

- Recognized role keys are `scout`, `plan`, `worker`, and `reviewer`; any other role name adds a custom specialist matched by its **Use when** column.
- Use the exact discovered agent ID (`team-reviewer`, `subdir--name`, or `plugin-name:agent-name`). Naming `copilot-concierge:worker` keeps execution on the worker while loading the row's skills.
- An explicit row naming an available custom agent is a delegation instruction the worker honors rather than bypassing. Routes never grant tools or bypass Copilot's permissions.
