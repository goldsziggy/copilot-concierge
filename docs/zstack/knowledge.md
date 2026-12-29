# zstack repository knowledge

Confirmed repository facts; source files and current instructions take precedence.

## Tech stack

- **single-agent-dual-platform-suite**: zstack ships native single-agent plugins for GitHub Copilot (root `ziggy` + companion `plugins/game-director/`) and Google Antigravity (`antigravity/` + `plugins/game-director/antigravity/`), built from Markdown agent/skill files and dependency-free Node.js 20+ scripts (no Python or third-party packages required).
  - Source: `plugin.json`, `antigravity/plugin.json`, `plugins/game-director/plugin.json` — manifest fields (checked 2026-12-27)
  - Source: `package.json` — engines and scripts (checked 2026-12-27)
- **pure-node-packaging**: `scripts/package.mjs` creates 5 deterministic release ZIPs (`dist/ziggy-<version>.zip`, `dist/ziggy-antigravity-<version>.zip`, `dist/game-director-<version>.zip`, `dist/game-director-antigravity-<version>.zip`, and unified `dist/zstack-antigravity-<version>.zip`) via `node:zlib` (`createZip` in `scripts/lib/package.mjs`) and runs on Linux, macOS and Windows CI.
  - Source: `scripts/lib/package.mjs` — `createZip`, `copyPackage`, `copyAntigravityPackage`, `copyGameDirectorPackage`, `copyGameDirectorAntigravityPackage`, `copyZstackAntigravityBundle` (checked 2026-12-28)
  - Source: `.github/workflows/ci.yml` — check matrix (checked 2026-12-27)
- **shared-skill-sync**: Nine host-neutral skills (including the `ziggy` skill-based entry point) and `assets/ziggy-logo.png` stay byte-synced from the root into `antigravity/` (and 10 operational core skills + peer entry points `game-director` and `gamestudio` + 13 game-dev skills into `plugins/game-director/`) via `scripts/sync-antigravity.mjs` (`npm run sync:antigravity`), verified by `scripts/validate.mjs`.
  - Source: `scripts/sync-antigravity.mjs` — `SHARED_ANTIGRAVITY_SKILLS`, `CORE_SKILLS`, `GAME_DIRECTOR_ENTRY_SKILLS`, `GAME_DIRECTOR_SKILLS`, `GAMESTUDIO_ROLES`, `GAMESTUDIO_REFS`, `compareSharedAntigravity` (checked 2026-12-29)
  - Source: `scripts/validate.mjs` — `validateAntigravity`, `validateGameDirector`, `validateGameStudioSkill`, `ANTIGRAVITY_VERIFIED_TOOLS` (checked 2026-12-29)

## Codebase map

- **Core plugin (`ziggy`)**: `com.github.copilot/agents/ziggy.agent.md` + `skills/*/SKILL.md` (11 skills, including `skills/ziggy/SKILL.md` entry point); `antigravity/agents/ziggy.md` + `antigravity/skills/*/SKILL.md` (synced via `npm run sync:antigravity`). (checked 2026-12-27)
- **Companion plugin (`game-director` + `/gamestudio`)**: `plugins/game-director/` (Copilot + `plugins/game-director/antigravity/`, 10 byte-synced operational core skills + peer entry points `game-director` and `gamestudio` with 9 private studio role charters under `skills/gamestudio/roles/` and 2 playbooks under `skills/gamestudio/references/` + 13 game-dev skills covering Three.js/Unity/Unreal/Godot, economy/loops, architecture, feel/levels, and 5 game SOPs including `sop-reference-study` and `sop-playtest`) ↔ `tests/game-director.test.mjs`. (checked 2026-12-29)
- **Lifecycle hooks & updater**: `antigravity/hooks/zstack-hook.mjs` (`PreInvocation` compaction re-anchor for `ziggy`, `game-director`, and `gamestudio`; `PreToolUse` `invoke_subagent` model defaults, `swarm(action: "add")` Gemini Helium pinning for `playtester`, and `manage_task` anti-polling) and `com.github.copilot/hooks/zstack-hook.mjs` (periodic skill-mode re-anchor) synced into `game-director` and unified `zstack-antigravity` bundle, plus `scripts/update-antigravity.mjs` for Windows-safe in-place plugin updates ↔ `tests/hooks.test.mjs`. (checked 2026-12-29)
- **Bundled runtime helpers**: `skills/scout/scripts/memory.mjs` ↔ `tests/memory.test.mjs`; `skills/scout/scripts/repomap.mjs` ↔ `tests/repomap.test.mjs`; `skills/sops/scripts/build-informatica-report.mjs` ↔ `tests/sops-eval.test.mjs`. (checked 2026-12-27)
- **Validation & packaging**: `scripts/validate.mjs` + `scripts/check-custom.mjs` + `scripts/lib/package.mjs` + `scripts/sync-antigravity.mjs` ↔ `tests/validate.test.mjs`, `tests/check-custom.test.mjs`, `tests/contracts.test.mjs`, `tests/antigravity.test.mjs`, `tests/package.test.mjs`, `tests/release-state.test.mjs`. (checked 2026-12-27)
- **Launch & config**: `scripts/launch.mjs` + `scripts/configure.mjs` + `scripts/lib/config.mjs` ↔ `tests/launcher.test.mjs`, `tests/config.test.mjs`. (checked 2026-12-27)
- **Evaluation harnesses (dev-only, excluded from ZIPs)**: `scripts/eval-live.mjs` + `scripts/lib/live-graders.mjs` + `scripts/lib/live-harness.mjs` ↔ `tests/live-harness.test.mjs`; `scripts/eval-sops.mjs` + `scripts/lib/sop-graders.mjs` ↔ `tests/sops-eval.test.mjs`; `scripts/eval-gamestudio.mjs` + `scripts/lib/gamestudio-graders.mjs` (`npm run eval:gamestudio`) ↔ `tests/gamestudio-eval.test.mjs`. (checked 2026-12-29)
- **Skip / generated directories**: `dist/` (built release ZIPs), `verification/sops/raw/`, `verification/live/raw/` (gitignored live trial traces). (checked 2026-12-27)

## Conventions

- **source-checks-not-live-evidence**: Run `npm test` and `npm run validate` for changes, and `npm run package` for release candidates. Keep static checks separate from observed live host behavior.
  - Source: `AGENTS.md` — verification rules (checked 2026-12-27)
  - Source: `references/runtime-verification.md` — evidence boundaries (checked 2026-12-27)
- **custom-names-stay-distinct**: Customer agents and skills use names distinct from zstack's (`ziggy`, `game-director`, `gamestudio`, and the 11 shipped core skills). `scripts/check-custom.mjs` derives reserved skill names directly from `skills/` and supports both Copilot and Antigravity customization roots.
  - Source: `scripts/check-custom.mjs` — `shippedSkills`, `ZSTACK_AGENTS`, `checkRoots` (checked 2026-12-27)

## Business rules

- **one-agent-per-plugin**: Each plugin ships exactly one agent (`ziggy` at root with 10 operational skills + `ziggy` entry-point skill; `game-director` in `plugins/game-director/` with 23 operational skills + peer `game-director` and `gamestudio` entry-point skills, where `/gamestudio` keeps its 9 specialist role charters private under `skills/gamestudio/roles/`). Copilot entry agents set `model: auto` (Copilot Fusion) and omit `tools` so MCP servers and sub-agents inherit full tools; Antigravity entry agents declare verified tools and mount every operational skill in their skill table; each skill-based entry point mirrors its workflow for hosts without custom agent pickers.
  - Source: `scripts/validate.mjs` — `validateRoot`, `validateAntigravity`, `validateGameDirector`, `validateGameStudioSkill` (checked 2026-12-29)
  - Source: `com.github.copilot/agents/ziggy.agent.md`, `antigravity/agents/ziggy.md`, `skills/ziggy/SKILL.md`, `plugins/game-director/skills/game-director/SKILL.md`, `plugins/game-director/skills/gamestudio/SKILL.md` (checked 2026-12-29)
- **proof-backed-summary-artifact**: Substantial/verified work finishes with a clean Markdown summary artifact with proof (outside Git; user-facing Artifact on Antigravity) rather than machine-readable result markers. Sub-agent screenshots and proofs must be verified and copied out of sub-agent sandboxes.
  - Source: `com.github.copilot/agents/ziggy.agent.md`, `antigravity/agents/ziggy.md`, `skills/development/SKILL.md` (checked 2026-12-27)

## Findings

- **nested-tool-inheritance**: Earlier Copilot CLI trials showed nested agents receive only tools their parent also has, so Copilot entry agents omit `tools` to avoid starving sub-agents.
  - Source: `references/runtime-verification.md` — host facts (checked 2026-12-27)
  - Source: `scripts/validate.mjs` — ziggy/game-director tool checks (checked 2026-12-27)
- **constitution-and-sops**: The eleven numbered Articles live in `skills/constitution/articles.md` alongside `skills/constitution/SKILL.md`. Bundled SOPs live in `skills/sops/procedures/` (`change-review.md`, `qc-sprint.md`, `informatica-assess.md`, `informatica-migrate.md`) with shared report assets under `skills/sops/assets/` (`informatica-report-template.html`) and a pure-Node deterministic HTML report builder/validator/extractor at `skills/sops/scripts/build-informatica-report.mjs`. `sopProblems`, `sopChainTargets`, `sopChainProblems`, and `frontmatter` in `scripts/check-custom.mjs` enforce SOP shape, Article citation ranges, unknown/cyclic SOP chains, and single-line quoted YAML frontmatter, while `validateMarkdownLinks` in `scripts/validate.mjs` checks both Markdown links and relative local `<img src="...">` paths.
  - Source: `skills/constitution/articles.md`, `scripts/check-custom.mjs`, `scripts/validate.mjs` (checked 2026-12-27)
- **two-tier-sop-eval-harness**: Held-out SOP evaluation fixtures (`verification/sops/fixtures/`), pure-Node graders (`scripts/lib/sop-graders.mjs`), and the offline/live/bounded-iteration runner (`scripts/eval-sops.mjs`, `npm run eval:sops`) remain strictly outside `PACKAGE_FILES` and `RUNTIME_FILES` so release ZIPs stay lean.
  - Source: `scripts/eval-sops.mjs`, `scripts/lib/package.mjs` (checked 2026-12-27)
- **structural-guardrails-and-blinded-ablation**: `scripts/validate.mjs` enforces an 8 KiB (`SKILL_MAX_BYTES`) ceiling on every shipped `SKILL.md` and rejects PascalCase `Enable*Tools` `define_subagent` parameters under `antigravity/`; `scripts/check-custom.mjs` validates custom `verify-*` project verification skills (`verifyProblems`); `scripts/eval-live.mjs` uses blinded project-shaped `SANDBOX_SLUGS` and neutral `SANDBOX_GIT_USER`.
  - Source: `scripts/validate.mjs`, `scripts/check-custom.mjs`, `scripts/eval-live.mjs` (checked 2026-12-27)

## Decisions

- **zstack-2-0-rebrand**: For `2.0.0`, the suite rebranded from Concierge (`1.x`) to **zstack** (`goldsziggy/zstack`) with **Ziggy** (`ziggy`) as the core agent, **Game Director** (`game-director`) as the opt-in companion game-dev plugin, and clean-break paths (`.zstack/config.json`, `~/.config/zstack/config.json`, `~/.config/zstack/memory.json`, `docs/zstack/knowledge.md`, `zstack-routing`).
  - Source: `AGENTS.md`, `CHANGELOG.md`, `package.json`, `plugin.json` (checked 2026-12-27)
- **plain-markdown-knowledge-and-minimal-memory**: Repository knowledge (`docs/zstack/knowledge.md`) is plain human- and agent-editable Markdown maintained with normal file tools. Private user preferences (`~/.config/zstack/memory.json`) use the minimal cross-platform Node helper `skills/scout/scripts/memory.mjs` outside Git worktrees.
  - Source: `skills/scout/SKILL.md`, `skills/scout/scripts/memory.mjs` (checked 2026-12-27)
