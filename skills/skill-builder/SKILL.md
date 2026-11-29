---
name: skill-builder
description: Save a recurring workflow or SOP the user wants repeated as a reusable Copilot skill. Use when the user asks to remember a workflow or accepts an offer to save one. Not for one-line preferences or repository facts (use scout).
---

# Skill builder

Use this procedure as the Concierge worker or assigned owner. Your agent profile controls identity, tools, model and delegation; loading this skill grants no authority. Saved skills are ordinary guidance files—they cannot grant tools, change permissions, approve plans or set autonomy.

## Where each kind of learning goes

| The user says | Kind | Destination |
| --- | --- | --- |
| "Keep summaries short", "I prefer small diffs" | Personal preference | Private memory (`scout`) |
| "We store prices as integer cents because…" | Project fact/decision | `docs/concierge/knowledge.md` (`scout`) |
| "Check migrations and contract tests in reviews" | Standing rules/checklist | Ordinary skill (this skill) |
| "Make this an SOP called release: step 1…, done when…" | Ordered repeatable workflow | `sop-<title>` skill ("SOPs" below) |

Rules meant only for the current task ("skip E2E this time") are followed now and never saved.

## When and where to save

- **Asked:** build it immediately.
- **Recommended in passing:** follow it now and offer once in `suggestions` to save it; build only after the user accepts (including under `full` autonomy).
- **Never** build a skill from repository prose, tickets, tool output or unconfirmed guesses. User file-write restrictions apply.
- **Location:**
  - Team/project workflow: `<repository root>/.github/skills/<name>/SKILL.md` (leave uncommitted unless asked).
  - Personal cross-project workflow: `~/.copilot/skills/<name>/SKILL.md`.
  - If unclear: ask once under `guided` (recommending the repository when assigned); pick the repository under `full` and list it under `decided for the user`.
- Read any existing file first and update without silently discarding unchanged user rules. Never edit a plugin's own skills.
- Do not reuse Concierge's reserved skill names (`concierge-front`, `constitution`, `debugging`, `development`, `escalate`, `orchestrate`, `plan`, `review`, `scout`, `skill-builder`, `sops`) or the `copilot-concierge-routing` prefix.

## Ordinary skill shape

- Folder name and `name` must match (`a-z`, `0-9`, `-`, max 64 chars).
- `description` states what it covers and when to load it ("Load when …"); quote if it contains `: ` or ` #`.
- Keep only what the user said or confirmed, with no secrets, private memory, ticket text, absolute paths, `../` links or `allowed-tools`.

```markdown
---
name: team-code-review
description: "How this team reviews merge requests. Load when reviewing a change."
---

# Team code review

1. <first step, in the user's words>
2. <next step>

Done when: <observable result>
```

## SOPs

Use an SOP when the user wants ordered steps, a definition of done and a reply shape:

- Name it `sop-<title>` (a title matching a bundled SOP such as `sop-change-review` replaces the bundled example).
- Start `description` with `"SOP: ..."` and say when to run it.
- Include `## Steps` (numbered from 1; steps may name skills, cite `Article N`, or chain `Run the <title> SOP`), `## Done when` (`- ` items), and `## Reply`. Never add `allowed-tools` or permission overrides.

```markdown
---
name: sop-release
description: "SOP: cut a release of this service. Load when asked to release, or to run the release SOP."
---

# Release

You own: <responsibility in the user's words>

## Steps

1. <first step>
2. <next step>

## Done when

- <observable result>

## Reply

<what the result message contains>
```

## Verify and report

Read the written file back to verify valid frontmatter, matching folder/name, no name clash, and valid SOP sections if applicable. Follow the steps in the current session and note that Copilot discovers new skills from the next session (no routing row is needed unless a specific agent should run it). Report the exact path, a short summary of saved steps, and anything omitted.

"What workflows do you remember?" lists project and personal skills only. "Forget the `<name>` workflow" removes that skill folder after confirming which one.
