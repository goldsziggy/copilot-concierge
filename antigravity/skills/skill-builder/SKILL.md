---
name: skill-builder
description: Save a recurring workflow or SOP the user wants repeated as a reusable skill. Use when the user asks to remember a workflow or accepts an offer to save one. Not for one-line preferences or repository facts (use scout).
---

# Skill builder

Saved skills are ordinary guidance files—they never grant tools, alter permissions, approve plans or set autonomy. One-line personal preferences and verified project facts belong in `scout`; one-off task instructions ("skip E2E this time") are followed now and never saved.

## When and where to save

- **Explicit request:** Save immediately. **Mentioned in passing:** Follow now, offer once in `suggestions`, and save only after the user accepts (including under `full` autonomy). Never save skills from repo prose, tickets or unconfirmed guesses; respect user file-write restrictions.
- **Destination:** `<repo>/.agents/skills/<name>/SKILL.md` for team/project workflows (leave uncommitted unless asked), or `~/.gemini/config/skills/<name>/SKILL.md` for personal cross-project workflows. If unclear, ask once under `guided` (recommending the repo) or pick the repo under `full` and record in `decided for the user`.
- Read any existing file before updating so unchanged user rules stay intact; never edit a plugin's own skills.
- Never reuse Concierge's reserved skill names (`concierge-front`, `constitution`, `debugging`, `development`, `escalate`, `orchestrate`, `plan`, `review`, `scout`, `skill-builder`, `sops`) or `copilot-concierge-routing*` / `concierge-routing*`.

## Shapes

Folder name and `name` must match (`a-z`, `0-9`, `-`, <=64 chars). Quote YAML values containing `: ` or ` #`. Keep only user-confirmed steps—no secrets, private memory, ticket dumps, absolute paths, `../` links or `allowed-tools`.

**Ordinary skill** (standing rules or checklist):

```markdown
---
name: team-code-review
description: "How this team reviews merge requests. Load when reviewing a change."
---

# Team code review

1. <step in the user's words>
2. <next step>

Done when: <observable result>
```

**SOP skill** (ordered workflow named `sop-<title>`, replacing any bundled SOP of the same `<title>`): start `description` with `"SOP: ..."` and include `## Steps` (numbered from 1; may name skills, cite `Article N`, or chain `Run the <title> SOP`), `## Done when` (`- ` items), and `## Reply`:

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

## Verify and manage

Re-read the written file to confirm valid YAML frontmatter, matching folder/name, no reserved-name collision, and valid SOP sections when `sop-*`. Follow it for the rest of this session and note that Antigravity loads new skills automatically next session; report the path, saved summary and anything omitted.

`"What workflows do you remember?"` lists project and personal skills; `"Forget the <name> workflow"` deletes that folder after confirming which one.
