# Workflow, summary artifacts and delegation

Concierge ships **one native agent** (`concierge`) and **10 skills** on each platform—zero front-to-worker relay wrappers, no external transport, database or scheduler.

The authoritative instructions live directly in the agent profiles and skills—this page is a map to them rather than a duplicate copy:

| Contract | Authoritative source |
| --- | --- |
| Single-agent flow, fast path, settings, blockers & summary artifact | [concierge.agent.md](../com.github.copilot/agents/concierge.agent.md) · `antigravity/agents/concierge.md` |
| Optional generic sub-agents, routing tables & proof surfacing | [orchestrate/SKILL.md](../skills/orchestrate/SKILL.md) · `antigravity/skills/orchestrate/SKILL.md` |
| Development verification, evidence proofs & UI screenshots | [development/SKILL.md](../skills/development/SKILL.md) |
| Blocker checklist & `full` autonomy rules | [escalate/SKILL.md](../skills/escalate/SKILL.md) |
| SOP selection, execution & limits | [sops/SKILL.md](../skills/sops/SKILL.md) |
| Eleven numbered engineering Articles | [constitution/SKILL.md](../skills/constitution/SKILL.md) and [articles.md](../skills/constitution/articles.md) |

## Key invariants

- **One agent only:** `copilot-concierge:concierge` (Copilot, `model: auto`, unrestricted tools so MCP integrations and sub-agents inherit them) and `concierge` (Antigravity, `mainAgent: true`, verified tools and all 10 skills mounted).
- **Proof-backed Markdown summary artifact:** Verified project work finishes with a clean Markdown summary artifact outside Git (user-facing Artifact on Antigravity; untracked `summary.md` in a temp proof directory on Copilot) covering **Changes**, **Proof** (commands/outputs and matching `before`/`after` UI screenshots when runnable), **Decided for you** (under `full`), **Gaps & uncertainty**, and **Next steps**.
- **Optional generic sub-agents:** Concierge works directly by default and spawns generic host sub-agents (or customer-routed custom agents, at most three concurrent) only when a separate context earns its cost. Sub-agents report only to Concierge, never recruit further agents, and never trap screenshots or proof files inside a sub-agent sandbox.
- **Git is ordinary work:** Commits, pushes and pull requests run under host tool permissions when requested, never through a separate publication tier.
