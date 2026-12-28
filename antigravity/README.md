# Ziggy (zstack)

Tell Ziggy what you want done. One native agent answers simple questions directly, takes a fast path for small changes, loads task-specific skills on demand for larger work, and finishes with a proof-backed Markdown summary artifact.

## Get started

Select **ziggy** in the Antigravity agent picker, switch via `/agents` in the CLI, or launch directly from the terminal:

```sh
agy --agent ziggy
```

## What's included

- **One agent:**
  - `ziggy` — zstack's core native agent with full verified tools, fast path for small bounded work, on-demand skills, optional generic sub-agents (`research`, `browser`, `self`, `define_subagent`), and user-facing Markdown summary artifacts with proof (including before/after UI screenshots).
- **11 skills:**
  - `ziggy` — skill-based entry point when a custom agent file cannot be selected (cloud chats or skill-only hosts).
  - `sops` — repeatable workflows (`sop-*` saved skills plus bundled `change-review`, `qc-sprint`, `informatica-assess` and `informatica-migrate`).
  - `constitution` — eleven numbered Articles of engineering judgment.
  - `scout` — tickets, external references, private preferences (`~/.config/zstack/memory.json`) and repository knowledge (`docs/zstack/knowledge.md`).
  - `plan`, `development`, `debugging`, `review`, `escalate`, `orchestrate`, `skill-builder`.

## Configuration and customization

- **Pure-Node lifecycle hooks (`hooks.json`):** Fail-open hooks re-anchor core tenets after context compaction, enforce `models.antigravity` sub-agent defaults, and prevent background-task status polling loops (silent on non-zstack sessions).
- Optional configuration files (shared with the GitHub Copilot plugin): `.zstack/config.json` and `~/.config/zstack/config.json` (`planApproval`, `autonomy`, `models.antigravity`, `models.copilot`).
- Saved team and personal skills/SOPs live in `.agents/skills/` and `~/.gemini/config/skills/`.
- Full documentation and source: [goldsziggy/zstack](https://github.com/goldsziggy/zstack).
