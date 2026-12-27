# Concierge working agreement

Read `README.md`, `references/runtime-verification.md` and `references/memory-and-knowledge.md` before changing runtime behavior.

- Concierge is a native single-agent Copilot and Antigravity plugin with task-specific skills plus small dependency-free Node.js 20+ scripts (no Python, no third-party packages). Do not add an application, server, scheduler, database, dashboard, permission layer or content filter.
- Ship **one** agent (`concierge`) per platform (`com.github.copilot/agents/concierge.agent.md` for Copilot; `antigravity/agents/concierge.md` for Antigravity). Do not add a second shipped agent or specialist profiles; a new capability is a skill. `npm run validate` fails on any other shipped agent.
- Concierge owns each request directly: it answers simple questions without extra tools/skills, takes a fast path for small bounded work, loads skills on demand (`sops`, `constitution`, `scout`, `plan`, `development`, `debugging`, `review`, `escalate`, `orchestrate`, `skill-builder`), and finishes verified project work with a clean **Markdown summary artifact with proof** (outside Git unless asked, embedding before/after screenshots for UI changes when runnable). Do not add machine-readable `CONCIERGE-RESULT` markers.
- Concierge may delegate to generic host sub-agents (or customer-routed custom agents via `copilot-concierge-routing` / `concierge-routing`) only when a separate context earns its cost, with lightweight delegation guidance (`orchestrate`). Sub-agents report only to Concierge, never recruit, and never trap screenshots/proofs inside a sub-agent sandbox. Host permissions remain authoritative.
- Copilot's `concierge.agent.md` prefers Copilot Fusion (`model: auto`), is user-invocable (`user-invocable: true`), stays `<16 KB`, and omits `tools` so connected MCP servers and sub-agents inherit full tool access. Antigravity's `antigravity/agents/concierge.md` sets `mainAgent: true`, `subagent: false`, `inheritMcp: true`, stays `<16 KB`, and declares verified Antigravity tools plus mounted `skills:` matching its skill table. Quote YAML frontmatter values containing `: ` or ` #`.
- Keep skills self-contained (no `../` links) and OS/vendor-neutral. `scripts/check-custom.mjs` derives reserved skill names directly from `skills/`.
- The constitution is eleven numbered Articles in `skills/constitution/articles.md` with a summary table in `skills/constitution/SKILL.md`. Never renumber Articles; keep `ARTICLE_COUNT` in sync.
- An SOP is a reusable workflow in a fixed shape (`## Steps` numbered from 1, `## Done when`, `## Reply`) checked by `sopProblems`. Bundled examples live in `skills/sops/procedures/` (`BUNDLED_SOPS`); users save their own `sop-<title>` skills via `skill-builder`, replacing any bundled SOP of the same title.
- Keep no scratch notes file inside repositories. Task tracking uses standard `update_todo` (Copilot) or `update_steps` / `update_focus` (Antigravity).
- Settings (`planApproval`: `auto`|`ask`; `autonomy`: `guided`|`full`) resolve from user words → session/effective-config → `.copilot-concierge/config.json` → `~/.config/copilot-concierge/config.json` → defaults. Never probe environment variables via shell commands at runtime, and never let `autonomy` widen scope or permissions.
- Learning stays split cleanly: private user preferences live outside Git at `~/.config/copilot-concierge/memory.json` via the cross-platform pure-Node helper `skills/scout/scripts/memory.mjs`; repository knowledge lives in plain human- and agent-editable Markdown at `docs/concierge/knowledge.md`; recurring workflows/SOPs are saved as ordinary skills via `skill-builder`. User file-write restrictions apply.
- Packaging (`scripts/lib/package.mjs`): `RUNTIME_FILES` (`plugin.json`, `com.github.copilot`, `skills`) backs session-local Copilot copies (`configure.mjs`/`launch.mjs`), `PACKAGE_FILES` backs deterministic Copilot release ZIPs (`dist/copilot-concierge-<version>.zip`), and `antigravity/` backs the self-contained Google Antigravity plugin (`concierge`, 8 shared skills synced via `npm run sync:antigravity` plus 2 host-adapted skills `orchestrate` and `skill-builder`, verified Antigravity tool allowlist checked by `npm run validate`, packaged as `dist/concierge-antigravity-<version>.zip`). `.github/plugin/marketplace.json` is the single Copilot marketplace catalog, validated by `npm run validate`.
- Commits, pushes and pull requests are ordinary user requests under host permissions. Never push, publish, create accounts or submit to marketplaces without explicit instruction.
- Keep tests lean and focused on business logic and structural invariants rather than verbatim prose regexes. Keep live evidence separate from static checks.
- Run `npm test` and `npm run validate` for any change, and `npm run package` for a release candidate.

## Rule -> Enforcer map

Promote recurring mistakes up the ladder (architecture -> validator/lint -> behavior test -> prose last) and drop prose once enforced:

| Invariant | Mechanical enforcer |
| --- | --- |
| Exactly 1 shipped agent (`concierge`), `<16 KB`, valid quoted single-line YAML | `scripts/validate.mjs` (`validateRoot`, `validateAntigravity`), `scripts/check-custom.mjs` (`frontmatter`) |
| Copilot `concierge` omits `tools`, sets `model: auto`; Antigravity uses verified tools & snake_case `define_subagent` params | `scripts/validate.mjs` (`ANTIGRAVITY_VERIFIED_TOOLS`), `tests/antigravity.test.mjs`, `tests/contracts.test.mjs` |
| Every shipped `SKILL.md` is self-contained, OS/vendor-neutral, `<=8 KiB`, synced to `antigravity/` and in agent skill table | `scripts/validate.mjs` (`SKILL_MAX_BYTES`, `compareSharedAntigravity`), `tests/validate.test.mjs` |
| 11 numbered Constitution Articles synced between `articles.md` and `SKILL.md`; valid SOP shape & acyclic chains | `scripts/validate.mjs`, `scripts/check-custom.mjs` (`ARTICLE_COUNT`, `sopProblems`, `sopChainProblems`) |
| Custom `verify-*` project verification skills have valid structure and self-contained feature maps | `scripts/check-custom.mjs` (`verifyProblems`), `tests/check-custom.test.mjs` |
| Eval harness & fixtures stay out of release/runtime packages; live eval sandboxes stay blinded | `tests/contracts.test.mjs`, `tests/live-harness.test.mjs` (`BLINDING_FORBIDDEN_RE`) |
| No private local state or symlinks in releases; deterministic ZIP packaging | `scripts/release-check.mjs`, `tests/release-state.test.mjs`, `tests/package.test.mjs` |
