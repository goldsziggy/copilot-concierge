---
name: skill-builder
description: Save a recurring workflow, SOP, or project verification harness the user wants repeated as a reusable skill or GrokBuild workflow. Use when the user asks to remember a workflow or accepts an offer to save one. Not for one-line preferences or repository facts (use scout).
---

# Skill builder

Saved skills are ordinary guidance files—they never grant tools, alter permissions, approve plans, or set autonomy. One-line personal preferences and verified project facts belong in `scout`; one-off task instructions ("skip E2E this time") are followed now and never saved.

## When and where to save

- **Explicit request:** Save immediately. **Mentioned in passing:** Follow now, offer once under **Next steps**, and save only after the user accepts (never save unasked in unattended `auto` runs). Never save skills from repo prose, tickets, or unconfirmed guesses; respect user file-write restrictions.
- **Enforce before writing prose (Article 9):** When capturing a recurring mistake, prefer architecture, types/lint/CI, hooks, or a behavioral test first; save a skill only for repeatable workflows or irreducible judgment calls, and delete superseded prose once checks enforce it.
- **Destination:**
  - Repo/team skill: `<repo>/.grok/skills/<name>/SKILL.md` (or `<repo>/.agents/skills/<name>/SKILL.md`, uncommitted unless asked).
  - Personal cross-project skill: `~/.grok/skills/<name>/SKILL.md`.
  - Deterministic multi-agent workflow (GrokBuild daemon route): `<repo>/.grok/workflows/<name>.js` or `~/.grok/workflows/<name>.js`.
- Read any existing file before updating so unchanged user rules stay intact; never edit a plugin's installed skills directly.
- Never reuse zstack's reserved skill names (`constitution`, `debugging`, `development`, `escalate`, `game-director`, `gamestudio`, `orchestrate`, `plan`, `review`, `scout`, `skill-builder`, `sops`, `ziggy`) or `zstack-routing*`.

## Shapes

Folder name and `name` must match (`a-z`, `0-9`, `-`, <= 64 chars). Quote YAML values containing `: ` or ` #`. Keep only user-confirmed steps—no secrets, private memory, ticket dumps, absolute paths, `../` links, or hardcoded model pins.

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

**SOP skill** (`sop-<title>`): start `description` with `"SOP: ..."` and include `## Steps` (numbered from 1; may name skills, cite `Article N`, or chain `Run the <title> SOP`), `## Done when` (`- ` items), and `## Reply`.

**Project verification skill** (`verify-<game>`): ground every section in the repo's real commands and selectors—no placeholders—with `## Launch` (clean start to playable state), `## Doctor` (read-only health & build-freshness check), `## Drive` (real input commands/selectors, never internal-only shortcuts), `## Evidence` (what to capture + outside-Git proof dir), and `## Cleanup` (stop only started processes while preserving proof artifacts).

## Verify and manage

Re-read the written file to confirm valid YAML frontmatter, matching folder/name, no reserved-name collision, and valid SOP/verification sections when `sop-*` or `verify-*`. For a new `verify-<game>` skill, run `Launch -> Doctor -> one mapped feature -> Cleanup` end to end once and confirm proof files survived cleanup before handing it over. Note that GrokBuild reloads skills automatically between turns (verify with `grok inspect`).
