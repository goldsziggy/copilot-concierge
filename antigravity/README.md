# Concierge

Tell Concierge what you want done. It answers simple questions itself, briefs a background worker for everything else, keeps you informed in one conversation, and comes back with a result you can check.

## Get started

Select **concierge** in the Antigravity agent picker, switch via `/agents` in the CLI, or launch directly from the terminal:

```sh
agy --agent concierge
```

## What's included

- **Two agents:**
  - `concierge` — thin front agent (control tools only; never edits files or runs shell commands directly).
  - `concierge-worker` — background objective owner that takes a fast path for small bounded work and loads task-specific skills on demand.
- **11 skills:**
  - `concierge-front` — briefing, worker management and plain-language report relay for the front agent.
  - `sops` — repeatable workflows (`sop-*` saved skills plus bundled `change-review`, `informatica-assess` and `informatica-migrate`).
  - `constitution` — eleven numbered Articles of engineering judgment.
  - `scout` — tickets, external references, private preferences (`~/.config/copilot-concierge/memory.json`) and repository knowledge (`docs/concierge/knowledge.md`).
  - `plan`, `development`, `debugging`, `review`, `escalate`, `orchestrate`, `skill-builder`.

## Configuration and customization

- Optional configuration files (shared with the GitHub Copilot plugin): `.copilot-concierge/config.json` and `~/.config/copilot-concierge/config.json` (`planApproval`: `auto` | `ask`; `autonomy`: `guided` | `full`).
- Saved team and personal skills/SOPs live in `.agents/skills/` and `~/.gemini/config/skills/`.
- Full documentation and source: [goldsziggy/copilot-concierge](https://github.com/goldsziggy/copilot-concierge).
