# Concierge

<img src="assets/concierge-copilot.png" alt="Concierge robot receptionist in navy, white and teal" width="128" align="right">

Tell Concierge what you want done. It answers simple questions itself, briefs a worker for everything else, keeps you informed in one conversation, and comes back with a result you can check.

Concierge ships as native plugins for **GitHub Copilot CLI / app** (repository root) and **Google Antigravity** (`antigravity/`) from this repository. It adds no service, no credentials and no permission bypass: each platform ships two agent profiles and 11 skills running on the host's own agents, tools and permissions.

The main branch tracks **0.15.1**. For a published build, see the [latest GitHub release](https://github.com/goldsziggy/copilot-concierge/releases/latest); main may contain changes not yet included there.

## Why choose Concierge

- **One conversation, not a crowd.** Concierge answers simple questions directly and hands project work to its worker, relaying plans and verified results in plain language.
- **Small work stays small.** Clear, bounded changes take a fast path in one pass with no extra skills or sub-agents. Larger work gets a plan, the needed skills, and sub-agents only when a separate context earns its cost.
- **Results you can check.** Every result states what changed, which checks ran, concrete evidence proofs (such as before/after screenshots for frontend changes), and what remains uncertain. Risky changes get independent review (or explicit disclosure when none is available). Hard stops report `blocked` instead of guessing.
- **Guided or hands-off.** Default `guided` mode asks when needed and pauses between phases. Say `"just handle it"` (or set `autonomy: "full"`) for unattended runs with every assumption listed under **Decided for you**. Copilot's own tool permissions always apply.
- **Learns how you and your team work.** Personal preferences stay private in `~/.config/copilot-concierge/memory.json`; verified project facts live in plain Markdown at `docs/concierge/knowledge.md`; recurring rules and ordered SOPs become ordinary Copilot skills.
- **Fits your team and CI.** Add custom agents, skills, SOPs and routing rules in standard `.github/` or `~/.copilot/` folders, or drive the same plugin unattended via the Copilot SDK.

## Get started

### GitHub Copilot

```sh
copilot plugin marketplace add goldsziggy/copilot-concierge
copilot plugin install copilot-concierge@copilot-concierge
copilot --agent copilot-concierge:concierge
```

**In the Copilot app:** open **Customize → Plugins**, add `goldsziggy/copilot-concierge`, install **copilot-concierge**, choose **concierge** in the agent picker and **Copilot Fusion** in the model picker, then send your goal.

### Google Antigravity

Clone this repository (or extract `concierge-antigravity-0.15.1.zip` from a release), install the `antigravity/` plugin, and launch **concierge**:

```sh
agy plugin install /path/to/copilot-concierge/antigravity
agy --agent concierge
```

In the Antigravity app or CLI (`/agents`), select **concierge** as your session agent. [Install, models and launcher →](references/install.md)

## How it works

![Concierge two-agent architecture: Concierge handles simple questions directly and briefs the worker for project work, which takes a fast path for small work or loads skills and optional sub-agents for larger work.](assets/orchestration.svg)

Concierge ships **two agents** and **11 skills** on each platform (`copilot-concierge:concierge` / `copilot-concierge:worker` for GitHub Copilot; `concierge` / `concierge-worker` in `antigravity/` for Google Antigravity, sharing 8 platform-neutral skills byte-for-byte plus 3 host-adapted skills):

- **Concierge** (`copilot-concierge:concierge` or `concierge`) is the front agent you talk to. It answers simple questions directly and uses its `concierge-front` skill to brief the worker and relay reports in plain language, ending terminal relays with `CONCIERGE-RESULT: <done|blocked|cancelled|needs_approval> <objective-id>`.
- **The worker** (`copilot-concierge:worker` or `concierge-worker`) owns each objective directly, taking the fast path for small work and loading skills on demand for everything else:

| Skill | Used for |
| --- | --- |
| `sops` | Running named repeatable workflows (`sop-*` skills or bundled `change-review`, `informatica-assess`, `informatica-migrate`) |
| `constitution` | Eleven numbered Articles of engineering judgment (`skills/constitution/articles.md`) |
| `scout` | Tickets, external references, private preferences (`memory.json`) and `docs/concierge/knowledge.md` |
| `plan` | Short, source-grounded plans and `ask`/`auto` approval format |
| `development` | Repo discovery, minimal code changes, Git commits/PRs, lean verification and evidence proofs |
| `debugging` | Reproducing faults, testing competing hypotheses and verifying minimal fixes |
| `review` | Evidence-based review of plans and code changes |
| `escalate` | Settling blockers in fixed order and running under `full` autonomy |
| `orchestrate` | Sub-agent handoffs, customer routing charters and follow-up suggestions |
| `skill-builder` | Saving recurring team/personal workflows and SOPs as Copilot skills |

Skills supply procedures, never tools or permissions. [Handoff contract →](references/handoff.md)

## Control, learning and customization

- **Configuration & autonomy:** Optional `.copilot-concierge/config.json` and `~/.config/copilot-concierge/config.json` configure `planApproval` (`auto` | `ask`) and `autonomy` (`guided` | `full`). [Configuration, approval and autonomy →](references/configuration.md)
- **Memory, knowledge & workflows:** Plain-Markdown `docs/concierge/knowledge.md`, cross-platform Node `memory.json` outside Git, and saved skills/SOPs. [Memory and knowledge →](references/memory-and-knowledge.md)
- **Make it yours:** Add custom agents, skills, SOPs and `copilot-concierge-routing` charters, and check them with `npm run check:custom`. [Customizing Concierge →](references/customizing.md)
- **SDK automation:** Drive the same plugin unattended from a Copilot SDK client. [SDK automation →](references/sdk-automation.md)

## Verification status

Static source checks, packaging checks and live model trials are kept separate. The current two-agent layout (`0.15.1`) has passed static checks and unit tests on Linux, macOS and Windows (Node 20 and 22) only—it has not yet been run against live models. Earlier live trials on releases `0.10.0`–`0.11.1` (three-tier layout) are summarized in [runtime verification](references/runtime-verification.md).

## Working on Concierge

Requires **Node.js 20+** only (zero npm dependencies, no Python):

```sh
npm run sync:antigravity
npm test
npm run validate
npm run check:custom -- examples/custom
npm run package
```

[Install](references/install.md) · [Configuration](references/configuration.md) · [Customizing](references/customizing.md) · [Memory & knowledge](references/memory-and-knowledge.md) · [Handoff](references/handoff.md) · [SDK automation](references/sdk-automation.md) · [Releasing](references/releasing.md) · [Runtime verification](references/runtime-verification.md) · [Sample prompts](examples/requests.md)

## License

Copyright 2026 goldsziggy. Licensed under [Apache-2.0](LICENSE). See [NOTICE](NOTICE).
