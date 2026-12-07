# Concierge repository knowledge

Confirmed repository facts; source files and current instructions take precedence.

## Tech stack

- **native-copilot-plugin**: Concierge is a native Copilot plugin of Markdown agent profiles, skills and dependency-free Node.js 20+ scripts (no Python or third-party packages required).
  - Source: `plugin.json` — manifest fields (checked 2026-11-29)
  - Source: `package.json` — engines and scripts (checked 2026-11-29)
- **pure-node-packaging**: `scripts/package.mjs` creates deterministic release ZIPs for both Copilot (`dist/copilot-concierge-<version>.zip`) and Antigravity (`dist/concierge-antigravity-<version>.zip`) via `node:zlib` (`createZip` in `scripts/lib/package.mjs`) and runs on both Linux and Windows CI.
  - Source: `scripts/lib/package.mjs` — `createZip`, `copyPackage`, `copyAntigravityPackage` (checked 2026-12-06)
  - Source: `.github/workflows/ci.yml` — check matrix (checked 2026-12-06)
- **dual-platform-antigravity-plugin**: `antigravity/` ships a self-contained Google Antigravity plugin (`plugin.json` manifest `name: "concierge"`, agents `concierge` and `concierge-worker`, 11 skills). Eight host-neutral skills and `assets/logo.png` stay byte-synced from the root via `scripts/sync-antigravity.mjs` (`npm run sync:antigravity`) and verified by `scripts/validate.mjs`.
  - Source: `antigravity/plugin.json` — manifest schema and identity (checked 2026-12-06)
  - Source: `scripts/sync-antigravity.mjs` — `SHARED_ANTIGRAVITY_SKILLS`, `compareSharedAntigravity` (checked 2026-12-06)
  - Source: `scripts/validate.mjs` — `validateAntigravity`, `ANTIGRAVITY_VERIFIED_TOOLS` (checked 2026-12-06)

## Conventions

- **source-checks-not-live-evidence**: Run `npm test` and `npm run validate` for changes, and `npm run package` for release candidates. Keep static checks separate from observed live host behavior.
  - Source: `AGENTS.md` — verification rules (checked 2026-11-29)
  - Source: `references/runtime-verification.md` — evidence boundaries (checked 2026-11-29)
- **custom-names-stay-distinct**: Customer agents and skills use names distinct from Concierge's. `scripts/check-custom.mjs` derives reserved skill names directly from `skills/` and rejects collisions.
  - Source: `scripts/check-custom.mjs` — `shippedSkills` and `checkRoots` (checked 2026-11-29)

## Business rules

- **two-agents-skill-driven**: Concierge ships exactly two agents—`concierge` (user-invocable, control-only plus `skill`) and `worker` (non-user-invocable, unrestricted tools)—both preferring `model: auto` (Copilot Fusion). Every shipped skill is reachable from exactly one agent's skill table.
  - Source: `scripts/validate.mjs` — `validateRoot` (checked 2026-11-29)
  - Source: `com.github.copilot/agents/concierge.agent.md` — frontmatter and skills table (checked 2026-11-29)
  - Source: `com.github.copilot/agents/worker.agent.md` — frontmatter and skills table (checked 2026-11-29)

## Findings

- **nested-tool-inheritance**: Earlier Copilot CLI trials showed nested agents receive only tools their parent also has, so `worker.agent.md` omits `tools` to avoid starving sub-agents.
  - Source: `references/runtime-verification.md` — host facts (checked 2026-11-29)
  - Source: `scripts/validate.mjs` — worker tool check (checked 2026-11-29)
- **constitution-and-sops**: The eleven numbered Articles live in `skills/constitution/articles.md` alongside `skills/constitution/SKILL.md`. Bundled SOPs live in `skills/sops/procedures/` (`change-review.md`, `informatica-assess.md`, `informatica-migrate.md`) with shared report assets under `skills/sops/assets/` (`informatica-report-template.html`), and share `sopProblems` shape validation with saved `sop-*` skills.
  - Source: `skills/constitution/articles.md` — Articles 1–11 (checked 2026-11-29)
  - Source: `scripts/check-custom.mjs` — `sopProblems` and `BUNDLED_SOPS` (checked 2026-11-30)

## Decisions

- **plain-markdown-knowledge-and-minimal-memory**: Repository knowledge (`docs/concierge/knowledge.md`) is plain human- and agent-editable Markdown maintained with normal file tools. Private user preferences (`~/.config/copilot-concierge/memory.json`) use the minimal cross-platform Node helper `skills/scout/scripts/memory.mjs` outside Git worktrees.
  - Source: `skills/scout/SKILL.md` — Memory and knowledge (checked 2026-11-29)
  - Source: `skills/scout/scripts/memory.mjs` — `createMemory` (checked 2026-11-29)
  - User decision: simplify Scout persistence by removing the PowerShell/C# Windows adapter and managed JSON-comment state machine.
