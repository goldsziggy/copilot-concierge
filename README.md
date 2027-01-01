# zstack

<img src="assets/ziggy-logo.png" alt="Ziggy robot mascot in navy, white and teal" width="128" align="right">

**zstack** is a personal, Constitution-driven suite of native plugins for **GitHub Copilot CLI / app** and **Google Antigravity**—led by **Ziggy** (your core engineering agent) and the opt-in **Game Director** companion plugin. It adds no service, no credentials and no permission bypass: each plugin ships **one agent** and task-specific skills loaded lazily on demand, running directly on the host's own tools and permissions.

The main branch tracks **3.0.0**. For a published build, see the [latest GitHub release](https://github.com/goldsziggy/zstack/releases/latest); main may contain changes not yet included there.

## Why choose zstack

- **One agent, zero relay tax.** No front-to-worker hops or protocol wrappers—**Ziggy** works directly on the root session (so Copilot Fusion and Antigravity's native Artifacts work out of the box), spawning generic sub-agents only when a separate context earns its cost.
- **Small work stays small.** Clear, bounded changes take a fast path in one pass with no extra skills or sub-agents. Larger work loads the needed skills on demand.
- **Proof-backed summaries you can check.** Verified project work finishes with a clean Markdown summary artifact (outside Git) stating what changed, which checks ran, concrete evidence proofs (such as matching before/after screenshots for UI changes), and what remains uncertain. Risky changes get independent review (or explicit disclosure when none is available).
- **Guided or hands-off.** Default `guided` mode asks when needed. Say `"just handle it"` (or set `autonomy: "full"`) for unattended runs with every assumption listed under **Decided for you**. Host tool permissions always apply.
- **Learns how you and your team work.** Personal preferences stay private in `~/.config/zstack/memory.json`; verified project facts live in plain Markdown at `docs/zstack/knowledge.md`; recurring rules and ordered SOPs become ordinary skills.
- **Fits your team and CI.** Add custom agents, skills, SOPs and `zstack-routing` rules in standard `.github/`, `.agents/`, `~/.copilot/`, or `~/.gemini/config/` folders, or drive the plugins unattended via the Copilot SDK or Antigravity CLI.

## Get started

### GitHub Copilot

```sh
copilot plugin marketplace add goldsziggy/zstack
copilot plugin install ziggy@zstack
copilot --agent ziggy:ziggy
```

**In the Copilot app:** open **Customize → Plugins**, add `goldsziggy/zstack`, install **ziggy** (and optionally **game-director**), choose **ziggy** in the agent picker and **Copilot Fusion** in the model picker, then send your goal.

### Google Antigravity

Clone this repository (or extract `ziggy-antigravity-3.0.0.zip` — or the unified `zstack-antigravity-3.0.0.zip` bundle combining Ziggy and Game Director with deduplicated core skills — from a release), install the plugin, and launch **ziggy**:

```sh
agy plugin install /path/to/zstack/antigravity
agy --agent ziggy
```

In the Antigravity app or CLI (`/agents`), select **ziggy** as your session agent.

### Skill-based entry points (cloud & skill-only hosts)

In environments where custom agent files cannot be selected (such as Antigravity Cloud custom skills or default-agent / skill-only hosts), load the **`ziggy`** skill (`skills/ziggy/SKILL.md`), **`game-director`** skill (`plugins/game-director/skills/game-director/SKILL.md`), or **`gamestudio`** skill (`plugins/game-director/skills/gamestudio/SKILL.md`) instead of `.agent.md` / `agents/*.md`. Each entry-point skill reproduces the workflow directly on the active session—and **`/gamestudio`** acts as the singular entry point to an autonomous 11-seat Game Studio AI factory (Lead Game Designer, UX/VFX & Juice Lead, Gemini Helium Playtester, Gameplay Architect, Level Designer, Art Director, 3D Modeler, 2D Sprite Artist, Audio Designer, Narrative Designer, Economy Designer) with Staged, Playtest, and One-Shot Autopilot modes whose role charters stay private under `skills/gamestudio/roles/`. [Install, models and launcher →](references/install.md)

## How it works

![Ziggy single-agent architecture: Ziggy handles simple questions directly, takes a fast path for small work, or loads task-specific skills and optional generic sub-agents for larger work, finishing with a proof-backed Markdown summary artifact.](assets/orchestration.svg)

zstack's core plugin ships **one agent** (`ziggy:ziggy` for GitHub Copilot; `ziggy` in `antigravity/` for Google Antigravity) and **11 skills** on each platform (9 platform-neutral skills synced byte-for-byte — including the `ziggy` skill-based entry point — plus 2 host-adapted skills, `orchestrate` and `skill-builder`):

| Skill | Used for |
| --- | --- |
| `ziggy` | Skill-based entry point for Ziggy when a custom agent file cannot be selected (cloud chats or skill-only hosts) |
| `sops` | Running named repeatable workflows (`sop-*` skills or bundled `change-review`, `qc-sprint`, `informatica-assess`, `informatica-migrate`) |
| `constitution` | Eleven numbered Articles of engineering judgment (`skills/constitution/articles.md`) |
| `scout` | Tickets, external references, private preferences (`memory.json`), `docs/zstack/knowledge.md`, and ephemeral `repomap.mjs` |
| `plan` | Short, source-grounded plans and `ask`/`auto` approval format |
| `development` | Repo discovery, minimal code changes, Git commits/PRs, lean verification and evidence proofs |
| `debugging` | Reproducing faults, testing competing hypotheses and verifying minimal fixes |
| `review` | Evidence-based review of plans and code changes |
| `escalate` | Settling blockers in fixed order and running under `full` autonomy |
| `orchestrate` | Optional generic sub-agents, customer routing tables, independent review and surfacing proofs |
| `skill-builder` | Saving recurring team/personal workflows and SOPs as reusable skills |

Skills supply procedures, never tools or permissions. [Workflow & delegation guide →](references/handoff.md)

## Control, learning and customization

- **Configuration, autonomy & sub-agent models:** Optional `.zstack/config.json` and `~/.config/zstack/config.json` configure `planApproval` (`auto` | `ask`), `autonomy` (`guided` | `full`), and per-host sub-agent models (`models.antigravity` defaulting to `Gemini Helium (High)` for non-worker roles and `inherit` for `worker`; `models.ziggy` defaulting to `gemini-4-neon` with `reasoning-effort: low` and `models.copilot` defaulting to `gpt-6-luna` for `research`/scout and `inherit` for all other roles). [Configuration, approval and autonomy →](references/configuration.md)
- **Memory, knowledge & workflows:** Plain-Markdown `docs/zstack/knowledge.md` (with optional `Codebase map`), cross-platform Node `memory.json` outside Git, ephemeral `repomap.mjs`, and saved skills/SOPs. [Memory and knowledge →](references/memory-and-knowledge.md)
- **Make it yours:** Add custom agents, skills, SOPs and `zstack-routing` charters, and check them with `npm run check:custom`. [Customizing zstack →](references/customizing.md)
- **Companion plugin (`game-director` + `/gamestudio`):** Opt-in game-design and game-engineering plugin (`plugins/game-director/`, 1 agent + 26 skills including `/game-director` single-agent mode, `/gamestudio` autonomous 11-seat AI factory mode with dedicated `modeler-3d` & `sprite-artist-2d` seats, Carbon -> `Gemini Neon (XHigh)` engineering routing, and Gemini Helium playtesting) built on zstack's 11-Article Constitution with 9 progressive-discovery craft playbooks, engine adapters (Three.js/WebGL/WebGPU, Unity, Unreal, Godot), and 6 game SOPs (`sop-vertical-slice`, `sop-feature-factory`, `sop-reference-study`, `sop-balance-pass`, `sop-perf-audit`, `sop-playtest`)—install separately (`game-director@zstack`) or via the unified `zstack-antigravity` bundle on Antigravity. [Install Game Director & Game Studio →](references/install.md#companion-plugin-game-director)
- **GrokBuild plugin & 6-bot GrokBot Game Studio roster (`grok/`, `grok-bots/`):** Native pin-free GrokBuild plugin (`zstack-gamestudio`, `.grok-plugin/marketplace.json`, 1 coordinator agent, 26 de-pinned skills with `auto` defaults, pure-Node lifecycle hooks, 4 daemon workflows) plus a fresh 6-bot GrokBot software factory roster (`Studio Director` Entry Bot + `Design & Economy`, `Gameplay Engineer`, `Art, UX & VFX`, `Audio & Voice`, `Playtester QA` with pre-authorized `SendToAgent` team orchestration and shared-workspace handoffs), packaged as `zstack-grok-plugin-3.0.0.zip` and `zstack-grokbot-3.0.0.zip` (see `grok/README.md` and `grok-bots/README.md` in the repository).
- **SDK automation:** Drive zstack unattended from a Copilot SDK client or `agy -p`. [SDK automation →](references/sdk-automation.md)

## Verification status

Static source checks, packaging checks and live model trials are kept separate. On `2.1.0`, static checks, unit tests (`npm test`, 59/59), `npm run validate` (`11` core skills + `23` Game Director skills, covering both agent profiles and skill-based entry points), `npm run eval:sops -- --mode offline` (11/11), and pure-Node 4-ZIP packaging pass. Live blinded `game-director` subagent trials verified the 3-engine suite (Unity, Unreal, Three.js), 2-repo AI-slop cleanup (`slop-threejs`, `slop-unreal-compile`), and frame-by-frame `sop-reference-study` (`9/9` tests, `99.06%–100.00%` pixel parity outside Git), building on `1.3.0`'s paired blinded A/B `repomap.mjs` trials (`-19.5%` faster overall, `0` regressions) and `1.2.0`'s 7-task / 14-run A/B gate (`+11.0` pts, `0` regressions). Standalone `2.1.0` `agy`/`copilot` CLI runs, live Unity/Unreal/Godot Editor builds, live PR/MR comment posting and live browser screenshot capture remain unverified. See [runtime verification](references/runtime-verification.md) for details.

## Working on zstack

Requires **Node.js 20+** only (zero npm dependencies, no Python):

```sh
npm run sync:antigravity
npm run sync:grok
npm test
npm run validate
npm run check:custom -- examples/custom
npm run package
```

[Install](references/install.md) · [Configuration](references/configuration.md) · [Customizing](references/customizing.md) · [Memory & knowledge](references/memory-and-knowledge.md) · [Workflow](references/handoff.md) · [SDK automation](references/sdk-automation.md) · [Releasing](references/releasing.md) · [Runtime verification](references/runtime-verification.md) · [Sample prompts](examples/requests.md)

## License

Apache License 2.0 — see [LICENSE](LICENSE) and [NOTICE](NOTICE).
