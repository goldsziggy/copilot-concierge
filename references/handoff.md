# Workflow, summary artifacts and delegation

zstack ships **one native agent per plugin** (**Ziggy** with **11 skills** — 10 operational skills plus the `ziggy` skill-based entry point — at root; **Game Director** with **23 skills** — 22 operational skills plus the `game-director` skill-based entry point — in `plugins/game-director/`)—zero front-to-worker relay wrappers, no external transport, database or scheduler.

The authoritative instructions live directly in the agent profiles and skills—this page is a map to them rather than a duplicate copy:

| Contract | Authoritative source |
| --- | --- |
| Single-agent flow, fast path, settings, blockers & summary artifact | [ziggy.agent.md](../com.github.copilot/agents/ziggy.agent.md) · `antigravity/agents/ziggy.md` · [skills/ziggy/SKILL.md](../skills/ziggy/SKILL.md) |
| Game-dev flow, 4-engine auto-detection & playtest sign-off | `plugins/game-director/com.github.copilot/agents/game-director.agent.md` · `plugins/game-director/antigravity/agents/game-director.md` · `plugins/game-director/skills/game-director/SKILL.md` |
| Optional generic sub-agents, routing tables & proof surfacing | [orchestrate/SKILL.md](../skills/orchestrate/SKILL.md) · `antigravity/skills/orchestrate/SKILL.md` |
| Development verification, evidence proofs & UI screenshots | [development/SKILL.md](../skills/development/SKILL.md) |
| Blocker checklist & `full` autonomy rules | [escalate/SKILL.md](../skills/escalate/SKILL.md) |
| SOP selection, execution & limits | [sops/SKILL.md](../skills/sops/SKILL.md) |
| Eleven numbered engineering Articles | [constitution/SKILL.md](../skills/constitution/SKILL.md) and [articles.md](../skills/constitution/articles.md) |

## Key invariants

- **One agent per plugin (plus a skill-based entry point):** `ziggy:ziggy` (Copilot, `model: auto`, unrestricted tools so MCP integrations and sub-agents inherit them), `ziggy` (Antigravity, `mainAgent: true`, verified tools and all 10 operational skills mounted), and `skills/ziggy/SKILL.md` (for cloud and skill-only hosts without a custom agent picker), mirrored by the opt-in `game-director` companion plugin (`plugins/game-director/skills/game-director/SKILL.md`).
- **Proof-backed Markdown summary artifact:** Verified project work finishes with a clean Markdown summary artifact outside Git (user-facing Artifact on Antigravity; untracked `summary.md` in a temp proof directory on Copilot) covering **Changes**, **Proof** (commands/outputs and matching `before`/`after` UI screenshots when runnable), **Decided for you** (under `full`), **Gaps & uncertainty**, and **Next steps**.
- **Optional generic sub-agents:** Ziggy works directly by default and spawns generic host sub-agents (or customer-routed custom agents, at most three concurrent) only when a separate context earns its cost. Sub-agents report only to the root agent, never recruit further agents, and never trap screenshots or proof files inside a sub-agent sandbox.
- **Git is ordinary work:** Commits, pushes and pull requests run under host tool permissions when requested, never through a separate publication tier.
