---
name: skill-builder
description: Save a recurring workflow or SOP the user wants repeated as a reusable skill. Use when the user asks to remember a workflow or accepts an offer to save one. Not for one-line preferences or repository facts (use scout).
---

# Skill builder

Saved skills are ordinary guidance files—they never grant tools, alter permissions, approve plans or set autonomy. One-line personal preferences and verified project facts belong in `scout`; one-off task instructions ("skip E2E this time") are followed now and never saved.

## When and where to save

- **Explicit request:** Save immediately. **Mentioned in passing:** Follow now, offer once under **Next steps**, and save only after the user accepts (including under `full` autonomy). Never save skills from repo prose, tickets or unconfirmed guesses; respect user file-write restrictions.
- **Enforce before writing prose (Article 9):** When capturing a recurring mistake, prefer architecture, types/lint/CI (with error messages naming the fix), or a behavioral test first; save a skill only for repeatable workflows or irreducible judgment calls, and delete prose rules once checks enforce them.
- **Destination:** `<repo>/.agents/skills/<name>/SKILL.md` for team/project workflows (leave uncommitted unless asked), or `~/.gemini/config/skills/<name>/SKILL.md` for personal cross-project workflows. If unclear, ask once under `guided` (recommending the repo) or pick the repo under `full` and record under **Decided for you**.
- Read any existing file before updating so unchanged user rules stay intact; never edit a plugin's own skills.
- Never reuse zstack's reserved skill names (`constitution`, `debugging`, `development`, `escalate`, `game-director`, `gamestudio`, `orchestrate`, `plan`, `review`, `scout`, `skill-builder`, `sops`, `ziggy`) or `zstack-routing*`.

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

**Project verification skill** (repeatable real-app proof named `verify-<app>`): ground every section in the repo's real concrete commands/subcommands and selectors—never write generic angle-bracket placeholders such as `<command>` or `<app>`—with `## Launch` (clean start to usable state, not just port-open), `## Doctor` (one read-only health and build-freshness check), `## Drive` (real user-path commands/ARIA/`data-*` selectors, never internal setters), `## Evidence` (what to capture and its outside-Git proof dir), and `## Cleanup` (stop only started instances while preserving proof artifacts). For multi-feature apps, pair it with a scoped `references/features/` map (`README.md` sweep order using standard Markdown links to each relative `.md` file—not bare backticked filenames—plus one short file per feature with `Sub-features`, `How to get to it`, `Driving it`, and `Gotchas`) so agents open only the changed area.

## Verify and manage

Batch checklist updates with file creation and verification rather than spending standalone turns on checklist toggles, and confirm valid YAML frontmatter, matching folder/name, no reserved-name collision, and valid SOP/verification sections when writing (re-read only when updating an existing file or after a validation error). For a new `verify-<app>` skill, run `Launch -> Doctor -> one mapped feature -> Cleanup` end to end in a single verification pass and confirm proof files survived cleanup before handing it over. Follow it for the rest of this session and note that Antigravity loads new skills automatically next session; report the path, saved summary and anything omitted.

`"What workflows do you remember?"` lists project and personal skills; `"Forget the <name> workflow"` deletes that folder after confirming which one. When asked to audit or prune saved workflows, flag stale rules, prose now enforced by checks, and mis-triggering descriptions, and wait for approval before editing or deleting user skills.
