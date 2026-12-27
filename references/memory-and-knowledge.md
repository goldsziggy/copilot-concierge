# Memory, repository knowledge and saved workflows

Concierge separates personal preferences, shared repository facts, and reusable workflows into three clean places—no background service, database, or transcript archive.

| Kind | Where it lives | How it is maintained |
| --- | --- | --- |
| **Private memory** | `~/.config/copilot-concierge/memory.json` (outside Git) | Bundled pure-Node helper [memory.mjs](../skills/scout/scripts/memory.mjs) via [scout](../skills/scout/SKILL.md) |
| **Repository knowledge** | `docs/concierge/knowledge.md` | Ordinary Markdown edited with normal file tools via [scout](../skills/scout/SKILL.md) |
| **Workflows & SOPs** | `.github/skills/<name>/SKILL.md` or `~/.copilot/skills/<name>/SKILL.md` (Copilot); `.agents/skills/<name>/SKILL.md` or `~/.gemini/config/skills/<name>/SKILL.md` (Antigravity) | Saved via [skill-builder](../skills/skill-builder/SKILL.md) |

Current instructions and current repository evidence always override saved data. None of these stores can grant tools, set plan approval, set autonomy, or alter permissions.

## Private memory (`memory.json`)

Say `"Remember that I prefer short summaries before details"`, `"What do you remember about me?"`, `"Forget my preference for short answers"`, or `"Stop remembering my preferences"`.

- Stores only concise `response_style` and `workflow_style` preferences (max 20 entries, 8 KiB) with checked dates and short provenance.
- Never stores transcripts, secrets, personal identifiers, or unconfirmed inferences (Concierge asks before saving inferred patterns).
- Managed by [skills/scout/scripts/memory.mjs](../skills/scout/scripts/memory.mjs) (cross-platform Node.js 20+, works on macOS, Linux, and Windows): enforces being outside every Git working tree, rejects symlinks, uses SHA-256 optimistic concurrency (`expected_revision`) with atomic temp-file rename, and applies `0700`/`0600` permissions on POSIX.
- Never copied into repository docs, commits, sub-agent prompts, or summary artifacts.

## Repository knowledge (`docs/concierge/knowledge.md`)

Plain, human- and agent-editable Markdown organized under `Tech stack`, `Codebase map`, `Conventions`, `Business rules`, `Findings`, and `Decisions`.

- Records only verified facts with repository-relative sources, locators, and checked dates.
- `## Codebase map` holds a compact index of entry points, subsystem boundaries, source-to-test pairings, and noisy/generated directories to skip so cold sessions orient without re-scanning the repo.
- Preserves human-authored edits and structure—edit it directly anytime.
- Committed only when you explicitly ask for a commit, alongside the changes it explains.

For on-demand cold-start orientation or blast-radius checks on multi-file repositories, [scout](../skills/scout/SKILL.md) also bundles the ephemeral, zero-dependency helper [skills/scout/scripts/repomap.mjs](../skills/scout/scripts/repomap.mjs) (`map [subdir]` for a ranked file/symbol skeleton; `blast <file>` for direct/transitive local importers and git co-change neighbors)—computed fresh with no database, daemon, or repository writes.

## Remembered workflows and SOPs

Tell Concierge standing team rules (`"Remember how we review merge requests: ..."`) or ordered steps (`"Make this an SOP called release: ..."`).

- Saved via [skill-builder](../skills/skill-builder/SKILL.md) as ordinary skills in `.github/skills/` or `~/.copilot/skills/` (Copilot), or `.agents/skills/` or `~/.gemini/config/skills/` (Antigravity).
- Recommendations made in passing are followed now and offered once under **Next steps**; nothing is saved until you accept.
- The host discovers new skills on the next session; Concierge follows them directly for the rest of the current session.

## Write restrictions

Say `"Do not write any files"` (or wholly read-only work) to keep both memory and knowledge session-only. A repository-only restriction disables `docs/concierge/knowledge.md` writes without broadening private memory. If Node.js 20+ or path permission is unavailable, Concierge continues session-only and reports the gap.
