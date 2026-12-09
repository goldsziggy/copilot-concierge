# Handoff contract

Concierge's two agents communicate through plain-text briefs, handoffs and reports carried by Copilot's native agent tools (`task`, `write_agent`, `read_agent`). There is no external transport, database or scheduler.

The authoritative templates and rules live directly in the agent profiles and skills—this page is a map to them rather than a duplicate copy:

| Contract | Authoritative source |
| --- | --- |
| Entry agent routing, direct answers & `CONCIERGE-BRIEF` | [concierge.agent.md](../com.github.copilot/agents/concierge.agent.md) |
| Follow-ups, rollover, resume & relaying reports | [concierge-front/SKILL.md](../skills/concierge-front/SKILL.md) |
| Worker fast path, settings, blockers, `CONCIERGE-REPORT`, `progress` & control messages | [worker.agent.md](../com.github.copilot/agents/worker.agent.md) |
| Sub-agent delegation (`CONCIERGE-HANDOFF`), routing tables & suggestions | [orchestrate/SKILL.md](../skills/orchestrate/SKILL.md) |
| Blocker checklist & `full` autonomy rules | [escalate/SKILL.md](../skills/escalate/SKILL.md) |
| SOP selection, execution & limits | [sops/SKILL.md](../skills/sops/SKILL.md) |
| Eleven numbered engineering Articles | [constitution/SKILL.md](../skills/constitution/SKILL.md) and [articles.md](../skills/constitution/articles.md) |

## Key invariants

- **Two agents only:** `copilot-concierge:concierge` (user-invocable, control tools + `skill` only) and `copilot-concierge:worker` (background objective owner, unrestricted tools so sub-agents inherit connected integrations).
- **Plain language only for the user:** Reports contain zero JSON. The worker writes `message` for the user first and appends its plain-text `progress` block last; Concierge writes its own plain-language reply and never exposes `CONCIERGE-REPORT`, field names, or `progress`.
- **Single objective memory:** The worker keeps no scratch notes file—its state across follow-ups, rollover (at ≥10 turns after `done`/`blocked`), and resume is the verbatim `progress` block.
- **Control messages:** `USER FOLLOW-UP`, `PLAN DECISION` (`Approve` / `Change something` / `Cancel`), `CONTINUE`, `COMPLETION CHECK` (at most once under `full` autonomy), and `CANCEL`.
- **Machine-readable result line:** Every relayed `done`, `blocked`, `cancelled` or `needs_approval` ends with `CONCIERGE-RESULT: <status> <objective-id>` (or `CONCIERGE-RESULT: done answered` for direct answers in unattended runs).
- **Git is ordinary work:** Commits, pushes and pull requests run under Copilot's own tool permissions when requested, never through a separate publication tier.
