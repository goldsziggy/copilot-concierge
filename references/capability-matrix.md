# Capability matrix: Copilot CLI and the GitHub Copilot app

## Host facts this design depends on (Copilot CLI 1.0.98 and 1.0.109)

Read from the installed CLI's help text, changelog and tool descriptions on 2026-11-10. They describe the host, not Concierge's behavior on it. The right-hand column describes the current two-agent layout (the `concierge` entry agent and the `worker`), which has passed static source checks only and has not been run live.

| Fact | Source | What Concierge does with it |
| --- | --- | --- |
| `task` takes `mode` `sync` or `background`; only a background agent accepts `write_agent` | Tool schema and error text | The entry agent starts each worker in the background so follow-ups reach it. |
| A message to a running background agent steers its active turn | Changelog 1.0.92 | `USER FOLLOW-UP` and `COMPLETION CHECK` can be sent while the worker works. |
| `read_agent` takes `wait` and `timeout` (default 30, at most 180 seconds) and `since_turn`; completion notifications are automatic | Tool schema and description | The entry agent ends its turn and is woken by the notification. It does not poll. |
| A non-interactive run waits for background agents, up to `COPILOT_TASK_WAIT_TIMEOUT_SECONDS`, then warns and exits | Changelog 1.0.33, 1.0.88 and the prompt-mode code path | The non-interactive trials of earlier releases relied on this; set the variable for long tasks. |
| `--no-ask-user` removes the question tool | `copilot --help` | The optional interactive launcher adds it under `full` autonomy. |
| `--max-ai-credits` must be at least 30, and is a soft limit per response | Observed error; GitHub's command reference | The earlier trials used 30. It does not cap a whole run. |
| Copilot Fusion is the `auto` model, with `fusion` as a CLI alias since 1.0.104 and a `fusionTier` setting (`standard`, `high`, `max`) since 1.0.106 | `copilot help config` and changelog (CLI 1.0.109) | The entry agent names `model: auto`. |
| Fusion routes the session's own model, not sub-agents | GitHub's Fusion guide; SDK trial B on 0.10.0 (its orchestrator sub-agent on `auto` ran on GPT-6 Luna with `isAuto: false`) | Since 0.12.1 the worker also names `model: auto`, so it may run on a host-chosen model without Fusion routing; not checked on current hosts. `models.worker` pins one. |
| Sub-agent nesting depth defaults to 4, with a concurrency limit | Changelog 1.0.71, 1.0.66 | Concierge nests at most two levels below the entry agent: the worker, then any sub-agent it starts. Handoffs tell sub-agents not to start agents, and the worker runs at most three at once. Many parallel objectives can meet the concurrency limit. |
| Sub-agents keep their parent's tool restrictions | Changelog 1.0.67 | The worker declares no tool list, so its sub-agents are not narrowed. |
| `include-custom-instructions`, `reasoning-effort` and a single `model` are supported agent frontmatter | Changelog 1.0.86, 1.0.88, 1.0.83 | Used as written in the profiles. |
| Skills are discovered from `.github/skills`, `.agents/skills`, `~/.copilot/skills` and plugins, at session start | Changelog and the skills guide | Saved workflows are written to the first or third of these and apply from the next session. |
| In non-interactive runs, repository hooks and workspace MCP servers load only in a trusted folder; `COPILOT_ALLOW_ALL=true` also trusts the folder | `copilot help environment`, changelog 1.0.40, 1.0.49 | Prefer narrow `--allow-tool` flags, or a narrow SDK permission handler. |

## Two-agent layout (0.12.0)

Concierge now ships exactly two agents and 20 skills. `copilot-concierge:concierge` is a thin front: it answers simple questions itself and hands everything else to `copilot-concierge:worker` with a brief, using its `brief` and `relay` skills. The worker owns each objective and does the work with the skills it needs: `sops`, `constitution`, `discovery`, `scout`, `plan`, `grill-plan`, `development`, `test`, `react-frontend`, `node-backend`, `graphql`, `debugging`, `review`, `escalate`, `orchestrate`, `orchestrate-reference`, `skill-builder` and `task-evaluation`. The `orchestrator`, `scout`, `product-manager`, `reviewer` and `escalation` profiles and the old leaf `worker` are removed.

The worker starts a sub-agent only when a separate context earns its cost or a routing row names an agent, and never more than three at once. Concierge ships no specialist agents: the worker uses the agent a routing row names, otherwise a general-purpose agent the host offers through `task`, otherwise itself. When no independent reviewer is available, it reviews with the `review` skill and says the review was not independent. Whether a host offers a general-purpose agent to a plugin sub-agent has not been checked for this layout.

Each report carries a compact plain-text `progress` block (no JSON), the worker's whole memory of the objective, which the entry agent passes back verbatim on rollover or resume. Typed blockers are settled through the `escalate` skill. Plan approval, autonomy, the control messages and the `CONCIERGE-RESULT` line are unchanged.

These are instruction contracts. They pass the static source checks; no live Copilot CLI, app or SDK session has run this layout. Every observation below this section describes an earlier release with an orchestrator and specialist agents and is not evidence for the current profiles. See [migration](migration.md#from-the-011-three-tier-layout).

## Concierge 0.10.0: autonomy and SDK automation

This section records the 0.10.0 release, in which an orchestrator agent sat between the entry agent and the specialists. The autonomy rules are unchanged; the worker now does what the orchestrator did.

`autonomy` is `guided` (default) or `full`, set by the user's words, the `COPILOT_CONCIERGE_AUTONOMY` environment variable (when a permitted shell read can see it) or the configuration files. A plugin install stays guided unless explicitly configured otherwise; the host being a container or cloud service never selects `full`. `full` is designed for unattended runs: the orchestrator settles ordinary questions and records them, sends no `needs_input` or plan checkpoint, and stops only for a hard stop, `needs_approval` under `ask`, or a result. The entry agent ends its turn while the background orchestrator works, is woken by the host's completion notification, never calls `ask_user`, checks the result against the acceptance criteria once, and ends with a `CONCIERGE-RESULT` line.

Unattended runs are [Copilot SDK clients](sdk-automation.md) that load the plugin, select the `concierge` agent and leave out the SDK's `onUserInputRequest` handler, which is what enables `ask_user` there (`@github/copilot-sdk` 1.0.31 types). Three live SDK trials completed a small task; see [SDK automation](sdk-automation.md#verification).

External coding sessions are no longer supported: the 0.7.1 return protocol described below was removed after 0.10.0 and is archived in `docs/archive/external-sessions/`. Work is done by native sub-agents, and cloud automation is a Copilot SDK client.

Three bounded non-interactive trials on Copilot CLI 1.0.98 exercised `full` autonomy from a project file and from the variable through a launcher-configured copy, and a saved workflow. Three further trials covered two hard stops, which ended `blocked` without a loop or a workaround, and a `guided` run with its plan checkpoint. Questions that need a person, plan approval `ask`, the completion check and an SDK client were not run; see [runtime verification](runtime-verification.md) and [autonomy](autonomy.md).

## Historical Concierge 0.7.1 external-session returns

This protocol was removed in 0.11.0. In this section and the 0.7.0 section below, "Sol" is the 0.7 orchestrator, the role the worker now fills.

Native workers retain direct returns. External coding sessions require a collector with actual result access and a verified route to the current objective owner. If only the root can collect, it relays evidence to Sol; Sol accepts it and owns completion. Stable objective IDs, unique attempt IDs, actual session IDs and receipt state survive recovery, cancellation and owner rollover in the existing handover. Idle and successful relay are not completion.

These are source contracts. The entry agent's control tools are unchanged; the plugin does not add cross-host access, callbacks or a transport service. An unavailable return capability produces a precise blocked state. No live external-session roundtrip or two-objective relay acceptance is claimed; see [runtime verification](runtime-verification.md).

## Historical Concierge 0.7.0 scope

Concierge remains the control-only conversation and objective-routing layer. Sol is the working objective lead: it can read sources, load skills, plan, implement and verify within approved scope and Copilot permissions, while following applicable project instructions. Task tracking does not require agent creation. A cohesive feature and its tests can stay with one owner across stack layers.

Delegation is selective: independent investigation, substantial context isolation, separate implementation ownership, independent review or an explicit custom agent/model requirement. Existing routing rows remain delegation instructions; direct execution does not bypass them. Review remains proportional to risk. The Ship it role was removed in 0.7.0; Git requests use the execution owner's existing permissions.

Sol can perform focused context retrieval using the Scout skill and bundled helper. Scout remains available for substantial discovery. Both preserve the existing private-memory and repository-knowledge stores, provenance, path/revision checks and write restrictions. Skills do not expand authority. Leaf workers still do not recruit; reviewer roles remain non-implementing.

These are instruction contracts, not observed model behavior. No live 0.7.0 Copilot CLI/app comparison or cost/latency improvement is claimed. Static checks, filesystem tests, host catalog checks and live model trials have separate evidence scopes; see [runtime verification](runtime-verification.md). Existing model pins, custom routing and ten-turn objective rollover remain unchanged.

Two on-demand skills add systematic `debugging` and evidence-based `task-evaluation`, without new agents or automatic live model trials. Static tests validate their contracts and fixtures; comparisons require explicit scope and a live-trial budget.

## Historical Concierge 0.6.1 scope

Approval plans use separate Plan, Scope, Steps, Checks and optional Watch-outs sections. Concierge preserves line breaks in the supported question field or immediately before the question, with the exact Approve / Change something / Cancel choices; revisions require fresh approval. A missing question tool uses the same text and choices in the reply and waits. These are source-contract checks, not evidence of rendered host behavior; see [0.6.1 verification](runtime-verification.md#concierge-061-structured-plan-approvals--2026-10-13).

Version 0.6.1 includes the 0.6.0 learning work and replaces Scout's maintained local note with private OS-user preferences and versioned repository knowledge. In 0.6.1, Concierge and Sol remained control-only; the same Scout (including routed/escalated Scout work) retrieves and curates both stores. Explicit file-write restrictions apply separately to each destination. The bundled Node 20+ helper uses plain files and read-only Git root checks; there is no service or transcript capture.

Private preferences are outside Git at `~/.config/copilot-concierge/memory.json`. Verified facts and decisions are in a managed section of `docs/concierge/knowledge.md`; assumptions remain in the current brief. The old project note is preserved as read-only migration input and is not maintained in parallel. See [memory and knowledge](memory-and-knowledge.md).

Persistence requires Node.js 20+ and Git, existing tool/path permission, and a supported local filesystem. POSIX uses the Node filesystem helper; Windows has a bundled Windows PowerShell 5.1/.NET adapter for local fixed NTFS drives. Windows checks use file handles and SID-based ownership/access rules, not Unix mode bits. Unsupported paths, access rules or host policy stop persistence while ordinary work can continue with session-only context. See [supported storage](memory-and-knowledge.md#supported-storage).

Native Windows storage tests pass in CI on a GitHub-hosted Windows Server 2025 runner with Node 20 and 22. Windows client editions default to the `Restricted` execution policy, which blocks the adapter, so learning stays session-only there unless local scripts are already allowed. Concierge never changes that policy. No live Copilot session has exercised the new learning workflow on any platform. See [runtime verification](runtime-verification.md#concierge-060-candidate-unreleased).

## Historical Concierge 0.5.0 scope

The current entry is `copilot-concierge:concierge`; `frontdesk` is a historical name, not an invocation alias. The source adds bounded Scout project notes, an orchestrated Ship it role (removed in 0.7.0) and verification of custom profile model pins before dispatch. These are instruction contracts; current source, installation and live-trial evidence is recorded separately in [runtime verification](runtime-verification.md).

The 2026-10-11 candidate app smoke observed the sole `concierge` picker entry, a Luna root (selected in the app), Sol orchestrator and Luna Scout, normal note creation, and a follow-up that refreshed a contradicted note fact. Source checks passed 57 tests on Node 20 and 22. This does not establish all host workflows or live provider creation; see the scoped [candidate evidence](runtime-verification.md#reviewed-candidate-checks-2026-10-11).

Scout note maintenance is a narrow file-write exception during normal research, disabled by an explicit user no-write instruction. Unsafe path types, unresolved containment or denied access stop note access or maintenance. Other work keeps its assigned scope.

Windows/Linux model workflows remain unverified. Neither static checks nor a marketplace installation prove those workflows. The Ship it specialist observed in the 0.5.0 app smoke was removed in 0.7.0; commits, pushes and pull requests are now ordinary requests handled by the execution owner.

## Historical Concierge 0.4.0 status

The 0.4.0 source candidate passed 39 tests, package validation, catalog synchronization and offline host catalog discovery for `copilot-concierge`. Live app/model workflows were not replayed under the new identifiers. See [runtime verification](runtime-verification.md) for scope; the historical table below is not new live acceptance evidence.

## Historical Zilot 0.3.0 observations

What Zilot 0.3.0 does in each client, as observed on 2026-10-10 (CLI 1.0.93 and 1.0.95; app 1.1.28 with runtime 1.0.94-3). "Verified" means seen in a real session; details and limits are in [runtime verification](runtime-verification.md). GitHub Desktop is a different product and is not supported.

| Capability | Copilot CLI | GitHub Copilot app |
| --- | --- | --- |
| Install | Verified: `copilot plugin marketplace add <repo or path>` then `copilot plugin install zilot@zilot`; also direct install and session-only `--plugin-dir` | Verified: Customize → Plugins (marketplace, or a plugin installed by the CLI after an app restart). The app cannot read folders under `~/Documents` or external drives on macOS |
| Start Zilot | Verified: `copilot --agent zilot:frontdesk`, or `/agent` → frontdesk | Verified: agent picker → **frontdesk**, then choose **GPT-6 Luna** in the model picker before the first message |
| Only the front desk listed in pickers | Verified (`user-invocable: false` on internal roles) | Verified |
| Front desk on Luna 6 | Verified (profile model applied automatically) | Partial: the app applies its startup model unless GPT-6 Luna is chosen first; with it chosen, verified |
| Sol 6.1 orchestrator and Luna 6 specialists | Verified (required model policy) | Verified |
| Specialists read and change the project | Verified | Verified |
| Sol delegates instead of doing the work | Verified: Sol called only `task` and `update_todo` | Verified |
| Parallel specialists | Verified | Not observed: the app run used scout, enterprise UX, Node and reviewer one after another |
| Focused question for missing information | Verified: native question form with suggestions and free text | Verified |
| Plan approval (default) | Verified: native question, Approve / Change something / Cancel | Verified |
| Configured auto-approval | Verified (project `.zilot/config.json`) | Not separately exercised; same instructions |
| Copilot tool permissions | Host prompts, or `--allow-all` / `/allow-all` | Host prompts, or Mode → Tool permissions → Approve all |
| Root task list | Root `update_todo` succeeds but the interactive timeline does not render it; Sol's updates render under its agent; `/tasks` shows the agent tree | Verified: "Updated todo list n/m done" rows and "Updated plan" in the main conversation |
| Subagent status and results | `/tasks` tree; inline agent cards with results | Background chip (Working/Idle, Cancel) and a tab per agent with model, children and reports |
| Follow-up to the same work | Verified: same orchestrator via `write_agent` | Verified |
| Several objectives at once | Verified: concurrent orchestrators, root list keeps each objective's items | Not separately exercised; same profiles |
| Rollover of long objectives | Verified with a lowered test threshold: `<name>-2` continues from the handover without redoing work | Not separately exercised; same profiles |
| Unrelated request | Verified: new orchestrator | Not separately exercised |
| Bare ticket | Verified honest "no connector" report; connected ticket source untested | Not exercised |
| Customer agents, skills and `zilot-routing` | Verified: repository `.github/agents` and `.github/skills`, routing override, customer skill applied; `--add-dir` folders too | Skills in repositories and `~/.copilot` are documented to appear; agents and routing not exercised in the app |
| Cancel | Verified: say "stop", Esc, "esc stop agents", `/tasks` | Stop button and per-agent Cancel present; not exercised |
| Unavailable model | Verified: host refuses, Zilot reports, no substitution | Same host check; not exercised |
| Resume | Verified: `copilot --resume`; lost orchestrator replaced after checking existing work | Sessions reopen from the sidebar; not exercised |
| Explicit escalation to Sol 6.1 | Verified (`zilot:escalation` after repeated worker failure) | Same profiles; not exercised |
