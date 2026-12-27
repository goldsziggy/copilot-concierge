# Concierge repository knowledge

Confirmed repository facts; source files and current instructions take precedence.

## Tech stack

- **single-agent-dual-platform-plugin**: Concierge is a native single-agent plugin for GitHub Copilot (root) and Google Antigravity (`antigravity/`) built from Markdown agent/skill files and dependency-free Node.js 20+ scripts (no Python or third-party packages required).
  - Source: `plugin.json`, `antigravity/plugin.json` — manifest fields (checked 2026-12-10)
  - Source: `package.json` — engines and scripts (checked 2026-12-10)
- **pure-node-packaging**: `scripts/package.mjs` creates deterministic release ZIPs for both Copilot (`dist/copilot-concierge-<version>.zip`) and Antigravity (`dist/concierge-antigravity-<version>.zip`) via `node:zlib` (`createZip` in `scripts/lib/package.mjs`) and runs on Linux, macOS and Windows CI.
  - Source: `scripts/lib/package.mjs` — `createZip`, `copyPackage`, `copyAntigravityPackage` (checked 2026-12-10)
  - Source: `.github/workflows/ci.yml` — check matrix (checked 2026-12-10)
- **shared-skill-sync**: Eight host-neutral skills and `assets/logo.png` stay byte-synced from the root into `antigravity/` via `scripts/sync-antigravity.mjs` (`npm run sync:antigravity`), alongside 2 host-adapted skills (`orchestrate`, `skill-builder`), verified by `scripts/validate.mjs`.
  - Source: `scripts/sync-antigravity.mjs` — `SHARED_ANTIGRAVITY_SKILLS`, `compareSharedAntigravity` (checked 2026-12-10)
  - Source: `scripts/validate.mjs` — `validateAntigravity`, `ANTIGRAVITY_VERIFIED_TOOLS` (checked 2026-12-10)

## Codebase map

- **Entry agents & skills**: `com.github.copilot/agents/concierge.agent.md` + `skills/*/SKILL.md` (Copilot); `antigravity/agents/concierge.md` + `antigravity/skills/*/SKILL.md` (Antigravity, synced via `npm run sync:antigravity`). (checked 2026-12-27)
- **Bundled runtime helpers**: `skills/scout/scripts/memory.mjs` ↔ `tests/memory.test.mjs`; `skills/scout/scripts/repomap.mjs` ↔ `tests/repomap.test.mjs`; `skills/sops/scripts/build-informatica-report.mjs` ↔ `tests/sops-eval.test.mjs`. (checked 2026-12-27)
- **Validation & packaging**: `scripts/validate.mjs` + `scripts/check-custom.mjs` + `scripts/lib/package.mjs` + `scripts/sync-antigravity.mjs` ↔ `tests/validate.test.mjs`, `tests/check-custom.test.mjs`, `tests/contracts.test.mjs`, `tests/antigravity.test.mjs`, `tests/package.test.mjs`, `tests/release-state.test.mjs`. (checked 2026-12-27)
- **Launch & config**: `scripts/launch.mjs` + `scripts/configure.mjs` + `scripts/lib/config.mjs` ↔ `tests/launcher.test.mjs`, `tests/config.test.mjs`. (checked 2026-12-27)
- **Evaluation harnesses (dev-only, excluded from ZIPs)**: `scripts/eval-live.mjs` + `scripts/lib/live-graders.mjs` + `scripts/lib/live-harness.mjs` ↔ `tests/live-harness.test.mjs`; `scripts/eval-sops.mjs` + `scripts/lib/sop-graders.mjs` ↔ `tests/sops-eval.test.mjs`. (checked 2026-12-27)
- **Skip / generated directories**: `dist/` (built release ZIPs), `verification/sops/raw/`, `verification/live/raw/` (gitignored live trial traces). (checked 2026-12-27)

## Conventions

- **source-checks-not-live-evidence**: Run `npm test` and `npm run validate` for changes, and `npm run package` for release candidates. Keep static checks separate from observed live host behavior.
  - Source: `AGENTS.md` — verification rules (checked 2026-12-10)
  - Source: `references/runtime-verification.md` — evidence boundaries (checked 2026-12-10)
- **custom-names-stay-distinct**: Customer agents and skills use names distinct from Concierge's (`concierge` and the 10 shipped skills). `scripts/check-custom.mjs` derives reserved skill names directly from `skills/` and supports both Copilot and Antigravity customization roots.
  - Source: `scripts/check-custom.mjs` — `shippedSkills`, `CONCIERGE_AGENTS`, `checkRoots` (checked 2026-12-10)

## Business rules

- **one-agent-skill-driven**: Concierge ships exactly one agent—`concierge`—and 10 skills on each platform. Copilot's `concierge.agent.md` sets `model: auto` (Copilot Fusion) and omits `tools` so MCP servers and sub-agents inherit full tools; Antigravity's `concierge.md` declares verified tools and mounts all 10 skills. Every shipped skill is reachable from `concierge`'s skill table.
  - Source: `scripts/validate.mjs` — `validateRoot`, `validateAntigravity` (checked 2026-12-10)
  - Source: `com.github.copilot/agents/concierge.agent.md`, `antigravity/agents/concierge.md` — frontmatter and skills table (checked 2026-12-10)
- **proof-backed-summary-artifact**: Substantial/verified work finishes with a clean Markdown summary artifact with proof (outside Git; user-facing Artifact on Antigravity) rather than machine-readable `CONCIERGE-RESULT` markers. Sub-agent screenshots and proofs must be verified and copied out of sub-agent sandboxes.
  - Source: `com.github.copilot/agents/concierge.agent.md`, `antigravity/agents/concierge.md`, `skills/development/SKILL.md` (checked 2026-12-10)

## Findings

- **nested-tool-inheritance**: Earlier Copilot CLI trials showed nested agents receive only tools their parent also has, so `concierge.agent.md` omits `tools` to avoid starving sub-agents.
  - Source: `references/runtime-verification.md` — host facts (checked 2026-12-10)
  - Source: `scripts/validate.mjs` — concierge tool check (checked 2026-12-10)
- **constitution-and-sops**: The eleven numbered Articles live in `skills/constitution/articles.md` alongside `skills/constitution/SKILL.md`. Bundled SOPs live in `skills/sops/procedures/` (`change-review.md`, `informatica-assess.md`, `informatica-migrate.md`) with shared report assets under `skills/sops/assets/` (`informatica-report-template.html`) and a pure-Node deterministic HTML report builder/validator/extractor at `skills/sops/scripts/build-informatica-report.mjs`. `change-review.md` uses a scannable verdict-first format with headline-led `F1..Fn` items (`high` -> `medium` -> `low, non-blocking`), indented `Why`/`Basis`/`Fix` sub-bullets, single-ID pattern grouping, plain-English rationale without bare `Article N` tags, and in-chat delivery without a duplicate summary artifact. `sopProblems`, `sopChainTargets`, `sopChainProblems`, and `frontmatter` in `scripts/check-custom.mjs` enforce SOP shape, Article citation ranges, unknown/cyclic SOP chains, and single-line quoted YAML frontmatter (rejecting block scalars `|`/`>`), while `validateMarkdownLinks` in `scripts/validate.mjs` checks both Markdown links and relative local `<img src="...">` paths.
  - Source: `skills/constitution/articles.md` — Articles 1–11 (checked 2026-12-22)
  - Source: `skills/sops/procedures/change-review.md` — scannable evidence pack format and opt-in comment posting (checked 2026-12-22)
  - Source: `scripts/check-custom.mjs`, `scripts/validate.mjs` — `frontmatter`, `sopProblems`, `sopChainTargets`, `sopChainProblems`, `validateMarkdownLinks` (checked 2026-12-22)
  - Source: `skills/sops/scripts/build-informatica-report.mjs` — `validateReportData`, `renderReportHtml`, `extractReportData`, `scoreTier` (checked 2026-12-22)
- **two-tier-sop-eval-harness**: Held-out SOP evaluation fixtures (`verification/sops/fixtures/`), pure-Node graders (`scripts/lib/sop-graders.mjs`), and the offline/live/bounded-iteration runner (`scripts/eval-sops.mjs`, `npm run eval:sops`) remain strictly outside `PACKAGE_FILES` and `RUNTIME_FILES` so release ZIPs stay lean, and keep offline static/synthetic checks strictly separate from live host trials (whose traces and scorecards write to gitignored `verification/sops/raw/<timestamp>/`).
  - Source: `scripts/eval-sops.mjs`, `scripts/lib/sop-graders.mjs` — offline/live evaluation, readability/safety graders, and acceptance gate (checked 2026-12-22)
  - Source: `scripts/lib/package.mjs` — `PACKAGE_FILES`, `RUNTIME_FILES` exclusions (checked 2026-12-22)
- **structural-guardrails-and-blinded-ablation**: `scripts/validate.mjs` enforces an 8 KiB (`SKILL_MAX_BYTES`) ceiling on every shipped `SKILL.md` and rejects PascalCase `Enable*Tools` `define_subagent` parameters under `antigravity/`; `scripts/check-custom.mjs` validates custom `verify-*` project verification skills (`verifyProblems`); `scripts/eval-live.mjs` uses blinded project-shaped `SANDBOX_SLUGS` and neutral `SANDBOX_GIT_USER`, adds a 3-case `capabilities` suite (`verify-skill`, `blast-radius`, `intent-plan`), and supports `--replicates`, `--plugin-root`, and `--ablate-ref` paired ablation.
  - Source: `scripts/validate.mjs`, `scripts/check-custom.mjs` — `SKILL_MAX_BYTES`, `verifyProblems` (checked 2026-12-26)
  - Source: `scripts/eval-live.mjs`, `scripts/lib/live-graders.mjs` — `BLINDING_FORBIDDEN_RE`, `SANDBOX_SLUGS`, `aggregateReplicates`, capability graders (checked 2026-12-26)

## Decisions

- **single-agent-1-0**: For `1.0.0`, Concierge collapsed the two-agent front/worker relay into a single root `concierge` agent with 10 skills, retiring `worker`, `concierge-worker`, `concierge-front`, and `CONCIERGE-RESULT` in favor of direct execution, lightweight generic sub-agent delegation, and proof-backed Markdown summary artifacts.
  - Source: `AGENTS.md`, `CHANGELOG.md` (checked 2026-12-10)
- **plain-markdown-knowledge-and-minimal-memory**: Repository knowledge (`docs/concierge/knowledge.md`) is plain human- and agent-editable Markdown maintained with normal file tools. Private user preferences (`~/.config/copilot-concierge/memory.json`) use the minimal cross-platform Node helper `skills/scout/scripts/memory.mjs` outside Git worktrees.
  - Source: `skills/scout/SKILL.md` — Memory and knowledge (checked 2026-12-10)
  - Source: `skills/scout/scripts/memory.mjs` — `createMemory` (checked 2026-12-10)
