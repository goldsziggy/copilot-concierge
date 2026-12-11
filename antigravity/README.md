# Concierge

Tell Concierge what you want done. One native agent answers simple questions directly, takes a fast path for small changes, loads task-specific skills on demand for larger work, and finishes with a proof-backed Markdown summary artifact.

## Get started

Select **concierge** in the Antigravity agent picker, switch via `/agents` in the CLI, or launch directly from the terminal:

```sh
agy --agent concierge
```

## What's included

- **One agent:**
  - `concierge` — single native agent with full verified tools, fast path for small bounded work, on-demand skills, optional generic sub-agents (`research`, `browser`, `self`, `define_subagent`), and user-facing Markdown summary artifacts with proof (including before/after UI screenshots).
- **10 skills:**
  - `sops` — repeatable workflows (`sop-*` saved skills plus bundled `change-review`, `informatica-assess` and `informatica-migrate`).
  - `constitution` — eleven numbered Articles of engineering judgment.
  - `scout` — tickets, external references, private preferences (`~/.config/copilot-concierge/memory.json`) and repository knowledge (`docs/concierge/knowledge.md`).
  - `plan`, `development`, `debugging`, `review`, `escalate`, `orchestrate`, `skill-builder`.

## Configuration and customization

- Optional configuration files (shared with the GitHub Copilot plugin): `.copilot-concierge/config.json` and `~/.config/copilot-concierge/config.json` (`planApproval`: `auto` | `ask`; `autonomy`: `guided` | `full`).
- Saved team and personal skills/SOPs live in `.agents/skills/` and `~/.gemini/config/skills/`.
- Full documentation and source: [goldsziggy/copilot-concierge](https://github.com/goldsziggy/copilot-concierge).
