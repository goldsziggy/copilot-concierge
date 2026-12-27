# Concierge

<img src="assets/concierge-copilot.png" alt="Concierge robot receptionist in navy, white and teal" width="128" align="right">

Tell Concierge what you want done. One native agent answers simple questions directly, takes a fast path for small changes, loads task-specific skills on demand for larger work, and finishes with a proof-backed Markdown summary you can review.

Concierge ships as native plugins for **GitHub Copilot CLI / app** (repository root) and **Google Antigravity** (`antigravity/`) from this repository. It adds no service, no credentials and no permission bypass: each platform ships **one agent** and **10 skills** running directly on the host's own tools and permissions.

The main branch tracks **1.3.0**. For a published build, see the [latest GitHub release](https://github.com/goldsziggy/copilot-concierge/releases/latest); main may contain changes not yet included there.

## Why choose Concierge

- **One agent, zero relay tax.** No front-to-worker hops or protocol wrappers—Concierge works directly on the root session (so Copilot Fusion and Antigravity's native Artifacts work out of the box), spawning generic sub-agents only when a separate context earns its cost.
- **Small work stays small.** Clear, bounded changes take a fast path in one pass with no extra skills or sub-agents. Larger work loads the needed skills on demand.
- **Proof-backed summaries you can check.** Verified project work finishes with a clean Markdown summary artifact (outside Git) stating what changed, which checks ran, concrete evidence proofs (such as matching before/after screenshots for UI changes), and what remains uncertain. Risky changes get independent review (or explicit disclosure when none is available).
- **Guided or hands-off.** Default `guided` mode asks when needed. Say `"just handle it"` (or set `autonomy: "full"`) for unattended runs with every assumption listed under **Decided for you**. Host tool permissions always apply.
- **Learns how you and your team work.** Personal preferences stay private in `~/.config/copilot-concierge/memory.json`; verified project facts live in plain Markdown at `docs/concierge/knowledge.md`; recurring rules and ordered SOPs become ordinary skills.
- **Fits your team and CI.** Add custom agents, skills, SOPs and routing rules in standard `.github/`, `.agents/`, `~/.copilot/`, or `~/.gemini/config/` folders, or drive the plugin unattended via the Copilot SDK or Antigravity CLI.

## Get started

### GitHub Copilot

```sh
copilot plugin marketplace add goldsziggy/copilot-concierge
copilot plugin install copilot-concierge@copilot-concierge
copilot --agent copilot-concierge:concierge
```

**In the Copilot app:** open **Customize → Plugins**, add `goldsziggy/copilot-concierge`, install **copilot-concierge**, choose **concierge** in the agent picker and **Copilot Fusion** in the model picker, then send your goal.

### Google Antigravity

Clone this repository (or extract `concierge-antigravity-1.3.0.zip` from a release), install the `antigravity/` plugin, and launch **concierge**:

```sh
agy plugin install /path/to/copilot-concierge/antigravity
agy --agent concierge
```

In the Antigravity app or CLI (`/agents`), select **concierge** as your session agent. [Install, models and launcher →](references/install.md)

## How it works

![Concierge single-agent architecture: Concierge handles simple questions directly, takes a fast path for small work, or loads task-specific skills and optional generic sub-agents for larger work, finishing with a proof-backed Markdown summary artifact.](assets/orchestration.svg)

Concierge ships **one agent** (`copilot-concierge:concierge` for GitHub Copilot; `concierge` in `antigravity/` for Google Antigravity) and **10 skills** on each platform (8 platform-neutral skills synced byte-for-byte plus 2 host-adapted skills, `orchestrate` and `skill-builder`):

| Skill | Used for |
| --- | --- |
| `sops` | Running named repeatable workflows (`sop-*` skills or bundled `change-review`, `informatica-assess`, `informatica-migrate`) |
| `constitution` | Eleven numbered Articles of engineering judgment (`skills/constitution/articles.md`) |
| `scout` | Tickets, external references, private preferences (`memory.json`), `docs/concierge/knowledge.md`, and ephemeral `repomap.mjs` |
| `plan` | Short, source-grounded plans and `ask`/`auto` approval format |
| `development` | Repo discovery, minimal code changes, Git commits/PRs, lean verification and evidence proofs |
| `debugging` | Reproducing faults, testing competing hypotheses and verifying minimal fixes |
| `review` | Evidence-based review of plans and code changes |
| `escalate` | Settling blockers in fixed order and running under `full` autonomy |
| `orchestrate` | Optional generic sub-agents, customer routing tables, independent review and surfacing proofs |
| `skill-builder` | Saving recurring team/personal workflows and SOPs as reusable skills |

Skills supply procedures, never tools or permissions. [Workflow & delegation guide →](references/handoff.md)

## Control, learning and customization

- **Configuration & autonomy:** Optional `.copilot-concierge/config.json` and `~/.config/copilot-concierge/config.json` configure `planApproval` (`auto` | `ask`) and `autonomy` (`guided` | `full`). [Configuration, approval and autonomy →](references/configuration.md)
- **Memory, knowledge & workflows:** Plain-Markdown `docs/concierge/knowledge.md` (with optional `Codebase map`), cross-platform Node `memory.json` outside Git, ephemeral `repomap.mjs`, and saved skills/SOPs. [Memory and knowledge →](references/memory-and-knowledge.md)
- **Make it yours:** Add custom agents, skills, SOPs and `copilot-concierge-routing` / `concierge-routing` charters, and check them with `npm run check:custom`. [Customizing Concierge →](references/customizing.md)
- **SDK automation:** Drive the plugin unattended from a Copilot SDK client or `agy -p`. [SDK automation →](references/sdk-automation.md)

## Verification status

Static source checks, packaging checks and live model trials are kept separate. On `1.3.0`, static checks, unit tests (`npm test`, 55/55), `npm run validate`, `npm run eval:sops -- --mode offline` (11/11), and pure-Node packaging pass; paired blinded live A/B subagent trials (`1.3.0` vs. `1.2.0` on two 55-file TypeScript repos) finished `-19.5%` faster overall (`-24.4%` cold onboarding, `-15.8%` monorepo blast-radius) with zero regressions, building on `1.2.0`'s 7-task / 14-run A/B gate (`+11.0` pts, `0` regressions). Earlier `1.1.2` standalone `agy` CLI trials passed `5/5` core cases (`50/50`) and the bundled SOP suites; live GitHub Copilot CLI trials, standalone `1.3.0` `agy` CLI runs, live PR/MR comment posting and live browser screenshot capture remain unverified. See [runtime verification](references/runtime-verification.md) for details.

## Working on Concierge

Requires **Node.js 20+** only (zero npm dependencies, no Python):

```sh
npm run sync:antigravity
npm test
npm run validate
npm run check:custom -- examples/custom
npm run package
```

[Install](references/install.md) · [Configuration](references/configuration.md) · [Customizing](references/customizing.md) · [Memory & knowledge](references/memory-and-knowledge.md) · [Workflow](references/handoff.md) · [SDK automation](references/sdk-automation.md) · [Releasing](references/releasing.md) · [Runtime verification](references/runtime-verification.md) · [Sample prompts](examples/requests.md)

## License

Copyright 2026 goldsziggy. Licensed under [Apache-2.0](LICENSE). See [NOTICE](NOTICE).
