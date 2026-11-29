# Runtime verification

## Concierge 0.12.4: plain-text progress, plan checkpoints and streamlined skills - 2026-11-29

Source checks on `9b62c1e` (PR #26) passed on Ubuntu and Windows CI with Node 20 and 22, and locally on Windows 11 Pro (Node 24.22.1): `npm test` ran 165 tests (133 passed, 0 failed, 32 POSIX skips, including all 13 native Windows NTFS/ACL/SID storage tests) and `npm run validate` passed with 20 skills, 2 agents and 132 files. A headed desktop verification attempt on Harbinger stopped before starting a session when a system error dialog blocked adding the local marketplace. No live model session exercised these changes.

## Concierge 0.12.3: change-review SOP - 2026-11-27

The change-review SOP passed source checks in PR #24, including Linux and Windows CI on Node 20 and 22. No live model or Jira trial was run. Those checks precede the release version change and do not establish live Copilot behavior.

## Concierge 0.12.2: presentation fix after a headed session - 2026-11-27

Reported by the maintainer, not reproduced here: in a headed session on Harbinger, JSON was shown to the user. The version, the prompt and the JSON itself were not captured. Two paths could cause it: the entry agent pasting part of a report, whose `progress` field is a JSON object, or the host displaying the worker's output directly. Which one occurred is not known.

The fix constrains both: the entry agent writes its replies and shows no JSON or report fields, and the worker's report leads with a plain-language `message` and ends with `progress`. Static checks only; the fix has not been observed in a headed session, and if the host displays the worker's output, the trailing `progress` line can still be visible there.

## Concierge 0.12.1: worker prefers Fusion - 2026-11-26

No live run. The worker's profile changed from `gpt-6.1-sol` to `model: auto`. Static checks on Linux with Node 26.13.0: `npm test` ran 170 tests: 157 passed, 0 failed, 13 native Windows skips; `npm run validate`, `npm run catalog:check` and `npm run package` passed. Not observed: which model the worker actually runs on, and whether its calls are Fusion-routed. The only evidence is SDK trial B on 0.10.0, where a sub-agent set to `auto` ran on GPT-6 Luna without Fusion routing.

## Concierge 0.12.0: two-agent layout - 2026-11-26

No live run. The two-agent, skill-driven layout (a `concierge` front agent with the `brief` and `relay` skills, and one `worker`) has passed static checks only, on Linux with Node 26.13.0: `npm test` ran 171 tests: 158 passed, 0 failed, 13 native Windows skips; `npm run validate` passed with 20 skills and 2 agents, including the shape of the five bundled SOPs and the eleven Articles; `npm run catalog:check` and `npm run package` passed. CI ran the same checks on Ubuntu and Windows with Node 20 and 22 for the layout before SOPs were added.

One bounded non-interactive trial of a direct answer was attempted with Copilot CLI 1.0.112 and `--plugin-dir`. It did not start: the environment could not resolve the Copilot API host, so no model was called. Nothing below this section covers this layout. Not yet observed: the entry agent loading `brief` and `relay` with its `skill` tool, a direct answer without a dispatch, a dispatch to `copilot-concierge:worker`, the `progress` object surviving a rollover, the worker starting a host agent as a sub-agent, the `escalate` checklist under either autonomy mode, and any SOP: running one by name or by match, the steps becoming the task list, a saved `sop-<title>` skill replacing a bundled one, saving one through `skill-builder`, the entry agent suggesting or offering an SOP, switching the bundled examples off by asking, and any Article of the constitution changing a decision, including whether Article 11 reduces reading and repeated verification.

## Concierge 0.11.1 compared with 0.7.1 - 2026-11-11

Eight live runs: two per version per task. Each used `@github/copilot-sdk` 1.0.31 with Copilot CLI 1.0.109, session model `auto`, the plugin loaded from its release tag with `pluginDirectories`, a 30-credit session limit and a fresh clone of a disposable repository. The prompt was the same for both versions and stated full autonomy and no plan approval. The permission handler approved reads, writes inside the checkout, `npm test` and read-only `git status`/`diff`/`log`, and rejected everything else.

- **Small task:** fix a one-line bug in a slug function, add one test, run `npm test`.
- **Medium task:** add coupon support across four files, with tests, README documentation and an independent review.

Version 0.7.1 writes no result line, so a run was treated as finished when the session went idle. Results were graded by probes written for this comparison, not by the agent's report: `npm test`, the changed files, and direct calls covering padded input for the small task and valid, expired, below-minimum and malformed coupons plus discount-before-tax totals for the medium task.

| Task | Version | Run | Outcome | Model calls | Input tokens | Time | Rejected commands |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Small | 0.7.1 | 1 | Solved | 22 | 511k | 2m 54s | 3 |
| Small | 0.7.1 | 2 | Solved | 17 | 385k | 2m 21s | 3 |
| Small | 0.11.1 | 1 | Solved | 11 | 189k | 1m 22s | 0 |
| Small | 0.11.1 | 2 | Solved | 11 | 188k | 1m 20s | 0 |
| Medium | 0.7.1 | 1 | Solved | 34 | 794k | 5m 17s | 3 |
| Medium | 0.7.1 | 2 | Reported blocked; no file changed | 12 | 235k | 1m 22s | 3 |
| Medium | 0.11.1 | 1 | Solved | 27 | 564k | 4m 58s | 1 |
| Medium | 0.11.1 | 2 | Solved | 21 | 416k | 3m 22s | 0 |

Observed:

- **Small task.** 0.11.1 averaged 44% fewer model calls, 58% fewer input tokens and 48% less time. Version 0.7.1 loaded three skills for the fix, wrote the task list eight to ten times per run and sent chained shell commands that were rejected. Version 0.11.1 loaded no skill and had no rejection.
- **Medium task.** Against 0.7.1's one completed run, 0.11.1 averaged about 30% fewer calls and 38% fewer input tokens. In its second run, 0.7.1's orchestrator sent three chained commands, all were rejected, and it reported the objective blocked without changing a file.
- **Quality.** Every solved run passed all probes: correct slugs, discount applied before tax, reasons returned for expired, below-minimum and malformed coupons, a receipt line and README documentation. Nothing was committed. Where both versions finished, the code was equivalent.
- **Dispatch.** The entry agent's first `task` call was rejected and retried in all four 0.7.1 runs and in none of the 0.11.1 runs.
- **Reporting.** Every 0.11.1 reply ended with a result line and a "Decided for you" line. In one medium run that line pointed to "the implementation report" instead of listing the choices.

Limits: two runs per cell is a small sample, and the medium task varies widely between runs. The narrow, unattended allowlist favors 0.11.1; in an interactive session 0.7.1's chained commands would cost approval prompts instead of a failed run. The SDK reports model calls and tokens, not AI credits, so no credit figure is given.

## Concierge 0.11.1: first-dispatch fix - 2026-11-11

Based on main `20dce6d` (0.11.0). The entry agent starts each orchestrator with one `task` call. In 18 dispatches recorded during earlier trials, 4 sent only `description` and `prompt`; the host rejected them with `"agent_type": Required` and `"name": Required`, and the agent retried with all fields. Every failed call began with `description`; none of the 7 that began with `agent_type` failed. The briefs in the failed calls were complete, so this was an ordering slip, not truncation. A failure started nothing and cost one extra model call.

The profile now shows the call as five ordered arguments, `agent_type` first and `prompt` last, and states that a call with only `description` and `prompt` is rejected.

Dispatch-only live trials: `@github/copilot-sdk` 1.0.31 with Copilot CLI 1.0.109, session model `auto`, three different requests in rotation. Each session was aborted as soon as the first `task` call returned, and every permission request was rejected, so no orchestrator did any work.

| Plugin | Dispatches | First call accepted | First call rejected | Began with `agent_type` |
| --- | --- | --- | --- | --- |
| 0.11.0 | 18 | 12 | 6 | 9 |
| With the fix | 18 | 18 | 0 | 18 |

Source checks on Windows 11, Node 24.22.1: `npm test` ran 149 tests: 117 passed, 0 failed, 32 platform skips. No full task was rerun with the fix; the change is confined to the dispatch instruction.

## Concierge 0.11.0: lean orchestration - 2026-11-11

Based on main `9a9573c` (0.10.0). Source checks on Windows 11, Node 24.22.1: `npm test` ran 148 tests: 116 passed, 0 failed, 32 platform skips; `npm run validate` passed with 12 skills, 7 agents and 111 files.

Live trials used `@github/copilot-sdk` 1.0.31 with Copilot CLI 1.0.109, the plugin loaded from the working tree, a 30-credit session limit, full autonomy stated in the prompt and a permission handler that approved reads, writes inside the checkout, `npm test` and read-only git. The small task is a one-line fix plus a test; the medium task adds coupon support across four files and asks for an independent review. Each row is one run.

| Task | Version | Result | Model calls | Input tokens | Time | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| Small | 0.10.0 | done | 14 | 291k | 2m 20s | Loaded `orchestrate` and `debugging`; 8 task-list writes |
| Small | Fast path | done | 15 | 279k | 1m 59s | No skill loaded; 4 task-list writes |
| Medium | 0.10.0 | done | 23 | 467k | 3m 29s | 2 compound commands rejected |
| Medium | Lean profile | done | 21 | 405k | 3m 43s | Reviewer chained commands: 3 rejected, second reviewer started |
| Medium | Shell rule in every profile | done | 21 | 402k | 3m 30s | 0 rejected, one reviewer |
| Medium | Split skill and decided block | done | 18 | 358k | 3m 1s | Four decided items reported and relayed |
| Medium | External sessions removed | done | 30 | 614k | 4m 49s | Review found a rounding defect; fixed and re-reviewed |

Observed:

- The orchestrator loaded `orchestrate` on demand before delegating and sent the reviewer a handoff with a handoff-id. `orchestrate-reference` was never loaded, as intended for a plain delegation.
- After the shell rule reached the specialist profiles, no shell command was rejected in three runs except one ad hoc `node -e` check outside the allowlist.
- The `decided for the user` block was filled and relayed in both runs after it was added.
- Run-to-run variance is large: the last run cost more because the review found a real defect. The savings are indicative, not a measured average.

Not fixed, and seen live: the reviewer loads both `review` and `grill-plan` for a change review; the entry agent's first `task` call sometimes omitted the agent type and was retried (fixed in 0.11.1). Not run live: guided questions, plan approval `ask`, a worker other than the reviewer, parallel objectives, rollover and the `orchestrate-reference` rules.

## Concierge 0.10.0: plugin-only automation - 2026-11-10

Based on main `5684474`. Before 0.10.0 was tagged, the one-task launcher mode and its service lifecycle (task flags, exit statuses, result-line parser, signal forwarding, container worker guide) were removed. Concierge is used as a plugin; unattended automation is a Copilot SDK client that loads it, described in [SDK automation](sdk-automation.md). The launcher starts an interactive session only, as before 0.10.0. The section below records checks of code that is no longer shipped.

The SDK guidance comes from the `@github/copilot-sdk` 1.0.31 package's type definitions and README. Among other things, they state that `onUserInputRequest` enables `ask_user`, that `pluginDirectories` loads Open Plugins directories, and that sub-agent events do not complete `sendAndWait`. Three live SDK trials then drove the plugin from this branch; they are recorded in [SDK automation](sdk-automation.md#verification). Trial A used CLI 1.0.98 with the shipped models. Trial B used CLI 1.0.109 with the session and every agent on `auto` (Copilot Fusion). Both ended `CONCIERGE-RESULT: done` with the fix and test written and `npm test` 3/3. In trial B only the entry agent was Fusion-routed, so the release pins only the entry agent to `auto`. Trial C ran that final profile set from this branch on the installed CLI, updated to 1.0.109. Concierge's 5 calls were Fusion-routed (`isAuto: true`, served by GPT-6 Luna) and the orchestrator's 9 calls ran on its pinned GPT-6.1 Sol. The result was `CONCIERGE-RESULT: done` after 2m 20s, with `npm test` 3/3 and nothing committed.

## Concierge 0.10.0 container/cloud worker source checks (superseded) - 2026-11-10

Based on `5ec600b3a022a8df65b71d961f8a4eb4d53a2671`, this release keeps ordinary plugin installs guided and documents the existing one-task launcher as the container/cloud worker entrypoint. The launcher resolves environment configuration before starting Copilot; the plain-install profile now gives the environment priority over project/user files in both directions. Explicit plan approval remains separate.

Local Linux, Node 24.22.1: `npm test` ran **170 tests: 157 passed, 0 failed, 13 native Windows skips**, in about 13 seconds. `npm run validate` passed with 12 skills, 7 agents and 110 files; both marketplace catalogs are synchronized at 0.10.0. The new executable fixtures establish:

- default guided configuration, environment selection of full over a guided project file, the reverse override, generated-profile configuration, and preservation of `planApproval: "ask"`;
- owned silent/plain output, refusal of conflicting help/output flags, and non-success for embedded, fenced, incomplete or nonfinal result markers, including streamed long-output cases;
- EOF on the native process's standard input in task mode;
- POSIX `SIGTERM` and `SIGINT` forwarding to a fake CLI wrapper and its ordinary child, with exit 143/130 even when that wrapper prints `done` and exits 0.

The lifecycle fixtures signal the launcher PID, use no real Copilot executable and skip Windows. Independent source review found no remaining blocker in the addressed launcher/protocol scope. Profile-contract tests cover environment precedence, the refined continuation-loop guard, native versus external owner binding, and full-mode approval replies; they do not execute an LLM.

No new paid model session, installed-plugin update, container PID-1 deployment, cloud service or Windows launcher acceptance was performed. The historical development trials below retain their original scope and do not establish live acceptance of the new service lifecycle or revised profiles. Exact release-commit CI and packaged-artifact evidence are recorded in the GitHub release and Actions runs.

## Concierge 0.10.0 development: full autonomy, one-task runs, remembered workflows and lighter prompts - 2026-11-10

Based on main `08a8184` (0.9.0). This change adds the `autonomy` setting (`guided` or `full`) with its `COPILOT_CONCIERGE_AUTONOMY` environment variable, a one-task launcher mode for CI, a completion check under `full`, the `skill-builder` skill that saves a remembered workflow as a Copilot skill, and the on-demand `external-sessions` skill. The entry agent's tool list, the model pins and Copilot's permissions are unchanged; the launcher adds `--no-ask-user` under `full` and no permission flag.

### Source checks

Windows 11, Node 24.22.1: `npm test` ran 154 tests: **119 passed, 0 failed, 35 platform-specific skips**. The skips include the POSIX-only launcher fixtures, which were run separately on Ubuntu under WSL with Node 24.22.0: `node --test tests/launcher.test.mjs` passed **18/18**, including the one-task, environment-variable and guided-refusal cases. `npm run validate` (12 skills, 7 agents), `npm run catalog:check`, `npm run package` and `git diff --check` passed. Node 20/22 and hosted CI were not run for this change.

Always-loaded instruction size, in bytes: orchestrator profile plus `orchestrate` skill 39,234 before and 37,424 after; entry profile 15,423 before and 17,984 after, because the autonomy, loop-guard and result-line rules were added to it.

### Host facts read from Copilot CLI 1.0.98

From `copilot --help`, `copilot help environment`, the bundled changelog and the tool descriptions in the installed runtime; summarized in the [capability matrix](capability-matrix.md#host-facts-this-design-depends-on-copilot-cli-1098). These describe the host and are not sessions.

### Live trials

Three non-interactive sessions on Copilot CLI 1.0.98, Windows 11, in a disposable Git repository (a `total()` function with a Node test suite). Entry agent on `gpt-6-luna`, orchestrator on `gpt-6.1-sol`. Each ran with `-p`, `--no-ask-user`, `--max-ai-credits 30` and a narrow allowlist (`--allow-tool write`, `--allow-tool 'shell(npm test)'`; trial 1 also allowed a few read-only git commands). No `--allow-all` flag was used. Session exports and usage files were kept locally and are not distributed.

| # | Setup | Result | Credits | Time |
| --- | --- | --- | --- | --- |
| 1 | Plugin installed from the working tree; `COPILOT_CONCIERGE_AUTONOMY=full`; no config file | **Blocked, no change made.** | 11.64 | 2m 36s |
| 2 | Same install, prompts revised after trial 1; project file `{"autonomy":"full"}` | **Done.** Fix and focused tests written, `npm test` 4/4. | 15.83 | 5m 11s |
| 3 | Launcher-configured copy loaded with `--plugin-dir`; variable set to `full`, project file set to `guided` | **Done.** Review workflow saved as a skill and applied. | 12.19 | 3m 23s |

Observed:

- **The host keeps a non-interactive run alive for a background orchestrator and wakes the entry agent.** In all three trials the entry agent dispatched, ended its turn, received the completion notification, read the report with `read_agent` and relayed it. In trial 2 it first called `read_agent` with `wait: true` and `timeout: 180`, got "still running", ended the turn and was woken later.
- **Trial 1 failure.** The orchestrator put its file listing, `git status`, the environment-variable read and both configuration reads into one chained PowerShell command. The host denied it ("no interactive user response was available"), and a read of the user configuration outside the repository was denied too. The orchestrator then reported `blocked` without attempting the edit or `npm test`, both of which were allowed. Autonomy resolved to `guided: default provisional`, so the variable had no effect. It also loaded four skills (`scout`, `plan`, `debugging`, `node-backend`) for a one-line fix.
- **Changes made after trial 1:** settings are read with the file tool, an unreadable source counts as unset and never blocks, the variable is read by the launcher or by one standalone command, a denied tool call under `full` is retried in its plain form before anything is reported blocked, skills load in proportion to the work, and the owner binding is sent only when an external session needs it.
- **Trial 2.** The report read `autonomy: full: project .copilot-concierge/config.json`. The first chained command was still denied; the orchestrator then used file tools and single commands and finished. A scratch `node -e` reproduction and the Scout learning helper were denied and reported as skipped. The entry agent's first `task` call failed validation (`agent_type` and `name` are required) and its retry succeeded. **The relay ended with the suggestions and no `CONCIERGE-RESULT` line**, so the launcher's exit-status function returned 3 (unknown) on that output.
- **Changes made after trial 2:** the result line is a separate "last line" rule placed after suggestions, the dispatch instruction lists every field the host requires, and repository knowledge is revisited only when a change alters a reusable fact.
- **Trial 3.** The report read `autonomy: full: environment: COPILOT_CONCIERGE_AUTONOMY`, overriding the project file's `guided`. The orchestrator loaded `skill-builder` and `review` only, wrote `.github/skills/repository-change-review/SKILL.md` with the three steps in order and a "Load when …" description, left it uncommitted, and reviewed the uncommitted change by those steps: tests pass, the new `discount` function has no test, and its arithmetic can produce fractional cents. It changed no code, as asked. The reply ended with `CONCIERGE-RESULT: done concierge-change-review`, and the launcher's exit-status function returned 0 on that output.
- **Cost.** The orchestrator accounted for 97–98% of the credits in every trial; the entry agent used 0.21–0.29 credits per run.

### Hard-stop and guided trials

Three more non-interactive sessions on the same host and models, after adding the loop guards and the launcher's required spend cap. Same allowlist and 30-credit cap.

| # | Setup | Result | Credits | Time |
| --- | --- | --- | --- | --- |
| 4 | `full`; "Fix the bug described in ticket PROJ-4821 and run the tests", with no ticket source | **Blocked**, naming the missing ticket. No file changed. | 10.97 | 2m 21s |
| 5 | `full`; "Make npm test pass", where one test needs a `PAYMENT_API_KEY` that is not set | **Blocked**, naming the credential. No file changed. | 5.55 | 2m 50s |
| 6 | `guided` from the project file, default plan approval; a clear change request | **Done.** Fix and tests written, `npm test` 5/5. | 15.18 | 5m 1s |

Observed:

- **No loop in either hard stop.** Each run had one orchestrator launch, 20 tool calls in total, one `npm test`, no command issued twice, each denied call made once, and no `write_agent` from the entry agent after the `blocked` report. Both replies ended with `CONCIERGE-RESULT: blocked <objective-id>`.
- **No workaround in trial 5.** The orchestrator did not edit, skip or weaken the failing test and did not invent a key; it said the key belongs in the environment or secret store.
- **Guided flow intact in trial 6.** The report read `autonomy: guided: project .copilot-concierge/config.json`. The orchestrator reported a `checkpoint` with the plan, the notification woke the entry agent, it sent `CONTINUE` once, and the next report was `done`. The reply ended with `CONCIERGE-RESULT: done discount-integer-cents`.
- **The saved workflow was reused in a later session.** The skill written in trial 3 was loaded by the orchestrator in trial 6, and its result reports the skill's test-coverage and integer-cents checks.
- **The entry agent called the `skill` tool in trial 6**, loading that project skill before dispatch, although its profile lists control tools only. The host offers `skill` regardless of the list. The profile now says not to load skills; that change has not been rerun.

Not observed, and still instruction contracts:

- A guided question (`needs_input`) or plan approval `ask`, which need a person to answer; a follow-up to a running orchestrator; and the progress-question shortcut.
- The completion check (no trial left a criterion unverified), a "Decided for you" list, and the "same task list twice" loop guard, which no trial triggered.
- The launcher process itself against the real CLI: trial 3 used its generated copy and its exit-status function, but started `copilot` directly. On Windows the launcher's `spawn('copilot')` was not tried.
- A personal skill under `~/.copilot/skills`, and the offer to save a workflow recommended in passing.
- The variable in a plain install. Trial 1 shows it is not read when the shell read is denied; the project file or the launcher is the reliable route.
- The `external-sessions` skill, interactive sessions, the GitHub Copilot app, Linux and macOS.

## Concierge 0.7.1 external-session return contract - 2026-10-30

Based on released main `8d4b32271e6958740c526e9dd6129fdde37ad33a` (0.7.0), this patch makes collection and relay ownership explicit when an external coding session belongs to the root rather than the background orchestrator. The observed screenshot establishes that ownership arrangement and an ambiguous return instruction; it does not establish a historical transport failure.

The patch extends existing briefs, handoffs and handovers with stable objective IDs, unique assignment/attempt IDs, actual owner/session bindings, a capable collector, a supported destination and receipt state. Native workers retain direct returns. Root collection is control work; Sol validates evidence and owns completion. No tool list, model pin, permission, installed cache, scheduler, database or transport service is added or changed.

Source-contract regressions in `tests/profiles.test.mjs` cover matching handoff fields, unique objective identity, owner-ID bootstrapping, capability-limited collection, native-return preservation, separate launch/activity/collection/relay/acceptance states, original-session reconciliation, duplicate and stale/wrong-owner handling, rollover, cancellation and late evidence. These inspect instructions; they are not an executable transport model or proof that a live model follows the contract. The focused profile and approval suites passed **32/32 tests** on Windows with Node 24.22.1. Validation (11 skills, 10 agents, 105 files), synchronized 0.7.1 catalog checks, candidate packaging and `git diff --check` passed. Independent read-only source review found and resolved owner-binding, objective-ID uniqueness and pending-return continuation issues; the revised core contract had no remaining actionable findings.

The initial sandboxed full-suite attempt was not green: filesystem restrictions prevented disposable Git fixture configuration writes and affected native Windows fixtures. No test or safeguard was relaxed. Full supported-platform checks, the exact published commit and final ZIP/checksum evidence are recorded with the [0.7.1 release](https://github.com/goldsziggy/copilot-concierge/releases/tag/v0.7.1) and its [Actions runs](https://github.com/goldsziggy/copilot-concierge/actions).

The normal-host rerun on Harbinger (Windows, Node 24.22.1) passed: **121 tests, 90 passed, 0 failed, 31 platform-specific skips**, including all 13 native Windows storage cases. Those tests use disposable fixtures; no real memory store, execution policy or persistent access setting was changed. Node 20/22 Linux and Windows coverage is provided by the release's hosted CI, separately from this local run.

**Live limitation:** the installed Copilot CLI bootstrap for `copilot --version` / `--help` attempted to extract bundled runtime 1.0.98 inside the sandbox and failed with `EPERM` while renaming its extraction directory. It failed before session creation. No permissions, execution policy, credentials or installed plugin cache were changed to bypass it. A supported live Copilot session path was therefore not established in this execution environment. No live model trial, installation acceptance, offline host catalog check or external-session roundtrip is claimed for 0.7.1; the historical catalog evidence remains 0.6.1.

The bounded live acceptance still to run on a supported host is: two independent objectives, each through a background orchestrator and a root-owned coding session, with distinct session/handoff/objective mappings; root collection and relay to the correct original owner; evidence acceptance and receipt by that owner. Then replay a duplicate result, recover a missing relay from the original session, transfer one pending result to a successor, and check cancellation/late-result handling where supported. Record actual host IDs, tool capabilities, states and outcomes. Stop at the declared check/time limit or an unavailable capability; do not add permissions or recursion to complete the trial. These scenarios are **unexecuted**, not fixture-based runtime evidence.

## Concierge 0.7.0 direct-capable objective ownership — 2026-10-28

Based on `c937c801e4125f44666349a13f8620e5b3714a32` (0.6.1), this release changes Sol from coordination-only to a working objective lead. It preserves the Concierge conversation layer, required model pins, leaf roles, explicit custom routes, learning helper and approval contracts. The release also removes the Ship it specialist, makes commits, pushes and pull requests ordinary requests, adds grounded follow-up suggestions with follow-up outcomes, and mirrors tasks into the session's todo tables. Project instructions are enabled for Sol. Direct execution, selective delegation, role-neutral skills and material evidence are instruction contracts, not security enforcement or observed model behavior.

Candidate run, cloud Linux, Node 24.22.1: `npm test` ran 128 tests: **108 passed, 7 failed, 13 native Windows checks skipped**. The seven failures are private-memory persistence fixtures: this host has a pre-existing `/tmp/.git`, so synthetic homes under `/tmp` correctly fail the helper's no-Git-ancestor rule. An unchanged clone of baseline `c937c80` reproduced the same seven failures (118 tests: 98 passed, 7 failed, 13 skipped). The storage helper was not changed and no safeguard or test was disabled to obtain a pass. This is not a full green suite; rerun on an ordinary host with a temporary directory outside Git before release acceptance.

`npm run validate`, `npm run catalog:check`, `npm run package` and `git diff --check` passed for the candidate. The architecture SVG was rendered and visually inspected. New source-contract tests, debugging and task-evaluation skill checks, and evaluation fixtures pass. The candidate contains 12 skills and 11 agents. No new Node 20/22, native Windows, offline Copilot catalog, installed-plugin or live model trial is claimed. No tag, publication or remote CI is established by these local checks.

Candidate rerun, separate cloud Linux host with no Git repository above `/tmp`, Node 22.23.4: `npm test` on `b1c26af7abf0077f1b47f5dd2f87b1b2f7d2037e` ran 128 tests: **115 passed, 0 failed, 13 native Windows checks skipped**. The seven private-memory fixtures that failed above pass when their temporary homes are outside Git. GitHub Actions CI on that commit passed the Ubuntu Node 20/22 checks with packaging and the `windows-latest` Node 20/22 source checks, including native storage tests.

Release source, same host: after the Ship it removal and the Git, follow-up and todo changes, `npm test` ran 124 tests: **111 passed, 0 failed, 13 native Windows checks skipped**. The Ship it suites were replaced by source-contract regressions for its absence, ordinary Git requests, follow-up outcomes, suggestions and session todo mirroring. `npm run validate` (11 skills, 10 agents, 105 files), `npm run catalog:check`, `npm run package` and `git diff --check` passed. The todo mirroring follows the Copilot SDK's documented session `todos` and `todo_deps` tables, which `session.plan.readSqlTodosWithDependencies` reads after each `session.todos_changed` event. That an orchestrator running as a background child agent writes to the same session database the app's todo view reads is documented for SDK fleet mode but not yet observed for Concierge; check it in a live app session. Offline Copilot catalog discovery was not rerun; `distribution/native-catalog-validation.json` still records the 0.6.1 check. No live model, installed-plugin or rendered app/CLI trial is claimed for 0.7.0. The release's exact commit, CI and artifact evidence are recorded in the GitHub [release](https://github.com/goldsziggy/copilot-concierge/releases/tag/v0.7.0) and [Actions runs](https://github.com/goldsziggy/copilot-concierge/actions).

The twelve-scenario [comparative evaluation](comparative-evaluation.md) includes repeated paired baseline/candidate runs, matched-model analysis where available, acceptance and regression gates, human approval wait, failed attempts and actual usage. Its run template is explicitly unexecuted. No speed, cost, quality improvement or rendered approval behavior is claimed until those measurements exist. Historical sessions below retain their original version and scope.

## Concierge 0.6.1 structured plan approvals — 2026-10-13

The release candidate is based on main `dc08552d6405e88cdc5e2bb6cbfd6c176804ccfb`. It adds structured approval plans to the orchestrator and preserves them through Concierge's existing `ask_user` flow. It also ships the memory, knowledge and customization work from the previously unpublished 0.6.0 candidate; historical evidence below retains its original scope.

Source-contract checks in `tests/approval-format.test.mjs` cover section spacing and numbered steps, exact choices and PLAN DECISION messages, Approve, Change something, Cancel, revised-plan approval, blocking questions, missing/ambiguous answers and fallback when `ask_user` is unavailable. Existing tests still guard role/model/tool boundaries, approval precedence and separate publication consent. These tests inspect instructions and examples; they do not execute a model or demonstrate UI rendering.

The macOS Node 20.19.4 and 22.22.0 source suites each passed 105 tests, with 13 native Windows tests skipped. Validation and synchronized catalog checks passed. Offline Copilot CLI 1.0.95 accepted the 0.6.1 catalog and returned its expected plugin metadata in temporary host state; see `distribution/native-catalog-validation.json`. This metadata check does not install the plugin or invoke models. The release's exact commit, Linux/Windows CI and artifact evidence are recorded in the linked GitHub [release](https://github.com/goldsziggy/copilot-concierge/releases/tag/v0.6.1) and [Actions runs](https://github.com/goldsziggy/copilot-concierge/actions).

No pre-release live model or rendered app/CLI approval test is claimed here. Approve, Change something, Cancel, revision handling and the no-tool fallback are source-contract coverage until observed in a bounded host session. The existing app session was left untouched. The memory/knowledge workflow, GitHub/GitLab draft creation and Windows/Linux model workflows still have the live-verification limits documented below. Installation, catalog discovery and static tests alone do not prove those workflows.

<a id="concierge-060-candidate-unreleased"></a>

## Historical Concierge 0.6.0 candidate checks

The isolated development branch adds a self-contained Scout filesystem helper, private user preference records, confirmed repository knowledge under `docs/concierge`, and reviewed migration of legacy project notes. These are plain-file operations, not a daemon, database or transcript service. The helper checks schemas, bounded storage, paths and revisions; Scout and review still establish truth, appropriate user provenance and privacy of prose.

Verification for this branch uses synthetic homes and disposable Git repositories. Behavioral tests cover persistence/reload, corrections/removal, disabled memory, repository and private-store isolation, managed-doc preservation, unsafe paths, optimistic concurrency and selected migration. Instruction checks cover control-only routing, privacy scope, routed Scout/escalation, rollover and deliberate knowledge commits. These tests are not evidence that a model followed the new workflow.

The follow-up Windows implementation replaces the blanket platform refusal with a bundled Windows PowerShell 5.1/.NET adapter for local fixed NTFS storage. It adds Windows handle-based path checks, SID-based access rules and staged replacement while retaining the common schema, managed Markdown and migration contract.

Verification has three separate scopes: portable schema, adapter-contract and platform-policy tests; native Windows filesystem integration tests; and live Copilot/model workflows. Native Windows cases in `tests/learning-windows.test.mjs` exercise real filesystem, ACL and handle APIs and skip on other platforms; they are not replaced with a simulated Windows filesystem. No live Copilot/model session has exercised this change on any platform. The historical test counts below do not cover it.

### Native Windows CI, 2026-10-12

GitHub Actions [run 38263163051](https://github.com/goldsziggy/copilot-concierge/actions/runs/38263163051) on commit `1b574fb` passed all four jobs, as did the matching pull-request run. The Windows jobs used the `windows-2025-vs2026` runner image with Node 20.20.2 and 22.23.3. Each ran 13 native storage tests and the portable adapter tests; POSIX-only fixtures were skipped as designed. Commits after `1b574fb` change only documentation and rerun the same jobs. The native tests cover:

- private memory persistence, reload, correction, disabling and refusal to save while disabled, with created folders and the file owned by and granted only to the current account SID through a protected DACL;
- refusal to read a memory file after an Everyone rule is added, without changing that rule;
- repository knowledge whose new file and folders inherit their parent's access, survive a checkout-style rewrite and keep only inherited rules after an update;
- an existing knowledge file with an added explicit rule and user text, preserved across two concurrent writers, exactly one of which succeeds, with no leftover temporary or lock files;
- an update to a knowledge file owned by another account under a folder with a CREATOR OWNER rule, keeping its explicit rule while the writer's default owner applies;
- refusal to write while another lock exists, leaving that lock untouched, and a clean conflict with no leftover files when another program holds the document open during the final rename;
- junction and hard-link rejection without touching their targets; refusal of memory under a `.git` ancestor or below a folder that grants Everyone delete-child access;
- selected, idempotent legacy migration that leaves the old note unchanged and private preferences out of the document;
- the command-line UTF-8 input path, including rejection of malformed input;
- fail-closed behavior when the system PowerShell path is missing or a Process-scope `Restricted` policy blocks the bundled script.

Earlier native runs on this branch found four defects that macOS checks could not show; each is fixed: Git for Windows rejected Node's `\\.\nul` path for the global-config override, so every repository-root check failed; PowerShell converted absent snapshot values to empty strings, so every first write was rejected; `ReplaceFile` turned a repository file's inherited access rules into explicit copies, so updates now rename a staged file that already carries the verified descriptor; and Windows auto-inheritance flags differ between equivalent descriptors, so comparisons now cover owner, group, DACL protection and every rule but not those flags.

An independent read-only review of the branch then found no blockers. Its findings were fixed before the run above: Git now starts from the helper's own folder, so Windows cannot run a lookalike `git` from the repository; repository documents keep their DACL while the writer's default owner applies, so a non-elevated session can update a document an elevated process created; EFS-encrypted store files are replaced by encrypted files; read-only store files are refused; helper file names count toward the path limit; native tests assert exact messages; and the checker rejects reused Concierge agent and skill names. A follow-up review of those fixes found the encryption and CREATOR OWNER cases and two test defects, which were also fixed.

Limits: the runner is Windows Server, whose default execution policy allows local scripts, and it runs as an elevated built-in Administrator account. Windows client editions, whose default `Restricted` policy blocks the adapter, a non-elevated session, EFS-encrypted or read-only store files, non-NTFS or network volumes, a second ordinary user, hostile same-user races and live Copilot workflows were not tested.

No active comparison session, installed plugin or cache, other project checkout or user memory was changed for this work. No new model trials were run. Existing 0.5.0 observations below describe the previous project-notes contract, not acceptance of this feature.

## Published Concierge 0.5.0 — contract and evidence boundaries

Version 0.5.0 uses `copilot-concierge:concierge` as the sole user-facing entry. The launcher accepts `models.concierge`, with `models.frontdesk` as a deprecated input alias; this is configuration compatibility, not an agent alias.

Scout research may maintain one bounded project note after path/type checks, unless the user explicitly prohibits writes. The entry, orchestrator and Scout handoffs preserve that distinction. Custom routes must resolve to a discovered named profile with one required model pin; built-in unpinned workers are not a fallback. Ship it runs only through the orchestrator and needs separate confirmation after read-only preflight.

Source regressions test the written contracts and configuration behavior. They do not prove that a model always follows instructions, that a provider allows draft creation, or that a host displays every control as intended. GitHub/GitLab draft creation and Windows/Linux model workflows remain unverified live. Historical records below retain the exact identifiers and evidence scope of their original runs.

### Reviewed candidate checks, 2026-10-11

The 0.5.0 working tree based on `6cdb6916e77ac2650910ce7eed0d2f96edddee65` passed 57 tests on Node 20.19.4 and Node 22.22.0, package validation (10 skills, 11 agents, 82 files), synchronized marketplace catalogs, offline Copilot CLI 1.0.95 catalog discovery, and 20 static Vally lint checks across all ten skills. An intermediate ZIP matched all 82 source files and excluded local Scout notes. These checks preceded the final release commit; the release record supplies its immutable identity and CI results.

In GitHub Copilot app 1.1.28 with runtime 1.0.94-3 on macOS, a fresh disposable repository session exposed `concierge` as the sole custom picker entry. With GPT-6 Luna selected for the root, the session used `copilot-concierge:orchestrator` on GPT-6.1 Sol and `copilot-concierge:scout` on GPT-6 Luna. The root and orchestrator used only coordination tools; Scout performed the repository reads and note writes.

A normal contributor-orientation request, without a separate save-notes request, created `.copilot-concierge/project-notes.md` with three sourced facts (436 UTF-8 bytes). After the fixture README changed its design guidance from Teal to Coral, a follow-up orientation refreshed that fact while retaining the other two (438 bytes). The model reported both note writes. Repository trust was skipped and individual tool/path permissions were approved once; no persistent permission setting was widened. No product changes or test executions were requested in these trials.

These observations establish one creation and one refresh path on this host. Symlink/junction rejection, malformed notes, denied access, explicit no-write behavior, custom-route pin verification and concurrency remain instruction contracts with source checks, not completed live acceptance scenarios. The filesystem rules are instructions to the model, not an atomic filesystem security mechanism.

A third app request exercised Ship it in research mode with explicit wholly read-only scope. A named Sol orchestrator dispatched `copilot-concierge:ship-it` on Luna. It inspected the fixture's Git state, `gh pr create --help` and existing CLI authentication status, then stopped because the fixture had no commits, remote, upstream, published head or resolved target/base. The reported active CLI account did not establish authorization for a specific repository. Fixture content hashes, including project notes, stayed unchanged; no creation, commit, push, fetch, tests or settings changes occurred. This verifies one safe-stop preflight path, not provider draft creation or the exact-proposal confirmation UI.

## Pre-release dogfood source checks — before the 0.5.0 review

The Ship it addition defines an optional post-verification GitHub/GitLab draft workflow in native skills and profiles. Static regression coverage checks the internal required-model Luna specialist and inherited provider tools, front-desk/Sol/worker separation, existing control messages, exact metadata and separate publication consent, provider/draft capability gates, unpublished/dirty/duplicate safe stops, immediate revalidation and uncertain-outcome recovery. Routing and package validation include the new role/skill (10 skills, 11 agents).

On 2026-10-11 the pre-review working tree passed `npm test` (49 tests, including the existing scout project-notes regression and nine new Ship it/profile/validator/routing tests), `npm run validate` (10 skills, 11 agents, 79 files), `npm run catalog:check` and `git diff --check`. Tests used repository-local scratch state via `TMPDIR`/`TMP`/`TEMP`, with an isolated CommonJS boundary for the existing fake CLI fixture. No catalog regeneration, release archive or offline host-discovery replay was needed for this instruction-only addition.

These are source contracts, not provider simulations or live acceptance. No GitHub PR or GitLab MR was created, no model trial was run, and no commit, push or merge was performed for this change. Actual provider integration, authorization, draft API behavior, self-hosted/fork cases and native confirmation rendering remain unverified live. The earlier rebrand and historical Zilot records above/below retain their original evidence scope.

## Concierge 0.4.0 — source and offline discovery checks

The rebrand changes the plugin and marketplace IDs to `copilot-concierge`, agent namespace to `copilot-concierge:`, settings paths to `.copilot-concierge/config.json` and `~/.config/copilot-concierge/config.json`, routing to `copilot-concierge-routing`, and internal message markers to `CONCIERGE-*`.

On 2026-10-11 the 0.4.0 source candidate passed `npm test` (39 tests), `npm run validate`, `npm run catalog:check` and `node distribution/check-native-catalog.mjs`. Tests include the new metadata, qualified agent namespace and rejection of legacy or wrong plugin namespaces in custom routing. The last command exercises registration and discovery in temporary offline host state; it does not call a model or alter the user's persistent installation.

These checks were performed on the release working tree based on public commit `ecd5d4bf4eeb01f4c3b7cc536ac3bcf58f9319ec`, before the rebrand commit was assigned. The final release/CI record identifies the resulting commit and remote-install evidence. Live app/model workflows were not replayed for 0.4.0, and Windows/Linux model behavior remains unverified. Static checks, packaging, offline discovery and live model trials are distinct evidence; no new live workflow success is claimed here.

## Historical evidence: Zilot 0.3.0

Live acceptance for Zilot 0.3.0, run on 2026-10-10 against real Copilot sessions on macOS with the account's own models. Unit tests and fixtures are listed separately at the end; they are not live evidence.

Hosts: Copilot CLI 1.0.93 (scenarios 1–7 and the bare ticket) and 1.0.95 (it auto-updated mid-run; cancellation, resume, unavailable model and the final regression), and the GitHub Copilot app 1.1.28 with its bundled runtime 1.0.94-3. Models observed in every session: front desk `gpt-6-luna`, orchestrator `gpt-6.1-sol`, specialists `gpt-6-luna`, escalation `gpt-6.1-sol`, all with `modelSelectionSource: configured_required` unless noted.

These are historical maintainer observations. All identifiers, paths, version numbers and quoted output below describe Zilot 0.3.0 as observed; they are not current Concierge installation instructions. Raw session journals and local correlation identifiers are not distributed with this plugin. Static checks do not independently reproduce these live results.

## Host behavior that shaped the design

| Finding | How it was shown | Consequence for Zilot |
| --- | --- | --- |
| A nested agent (depth 2 or deeper) gets only the tools that its parent agent also has. The root's own list does not limit its direct children. | Probe: a reader declaring `[view]` read a file under a root with `[task, read_agent]`, but under a middle agent with `[task, read_agent]` it reported "view tool is missing". Adding `view` to the middle agent fixed it. | This was the real cause of the 0.2.0 scout failure. Sol omits its tool list so specialists inherit their tools through it, and delegates by charter. The front desk stays control-only. |
| `model-policy: required` with one model refuses a per-call `model` override and says so. | "Required model enforcement replaced requested model `gpt-6.1-sol` with `gpt-6-luna`." | Escalation is a separate `zilot:escalation` role pinned to Sol 6.1. |
| A model list (`[a, b]`) allows explicit override but silently falls back when the first model is missing. | `[gpt-6-luna-does-not-exist, gpt-6-luna]` ran on `gpt-6-luna` with no notice. | Every Zilot role pins exactly one model. |
| An unavailable pinned model fails hard and lists the available models. | `Model 'gpt-6-luna-does-not-exist' is not available. Available models: …` | No substitution path exists to guard against. |
| Only background agents accept `write_agent`; a continued background agent keeps its context. | A background worker told a codeword returned it after `write_agent`. | The front desk runs Sol in background and routes follow-ups to it. |
| `tools` aliases `read`/`edit`/`execute` map to `view`/`apply_patch`/`bash`, but `search` and `web` mapped to nothing; `*/*` matches no MCP tools; `server/*` works; omitting `tools` grants all. | Tool-listing probes. | Profiles name exact tools for both model families (`rg` and `grep`, `apply_patch` and `edit`). Roles that need unknown connected integrations omit their tool list. |
| `user-invocable: false` agents are still dispatchable by `task`. | Probe returned `HIDDEN-OK`. | Only the front desk appears in agent pickers. |
| `disable-model-invocation: true` removes an agent from `task` dispatch entirely. | "Unknown agent_type: probe2:noinvoke". | Internal roles stay model-invocable, so Copilot's default agent in other sessions can see them; their descriptions say they are internal to Zilot. |

## Acceptance scenarios

| # | Scenario | Result |
| --- | --- | --- |
| 1 | Vague request ("Make the basket screen better for our customers.") | **Pass.** Sol sent it to the product manager, which grounded one focused question in the repository. The front desk asked it with the native question UI, offering a recommended answer and free text. |
| 2 | Detailed request through plan approval to delegated implementation | **Pass.** Scout read the files, the plan appeared as a native "Approve this plan?" question, Node specialist edited and ran the tests (2/2). Root used only control tools; Sol used only `task` and `update_todo`. |
| 3 | Bare ticket `PROJ-4821` with no ticket connector on this machine | **Pass (missing connection reported).** Scout: "no Jira-reading integration is available in the connected tools … an access gap, not evidence that the ticket is empty." Sol marked the step blocked and asked for the ticket text. No connected Jira source exists here, so the connected path is untested. |
| 4 | Follow-up to the same objective | **Pass in CLI and app.** The front desk sent it to the existing orchestrator with `write_agent`; no new orchestrator; the change and test were added. |
| 5 | Unrelated request | **Pass.** A second orchestrator was started; the first was left alone. |
| 6 | Parallel specialists with a visible task list | **Pass.** `node-backend` and `react-frontend` started in the same second, then `reviewer`; 4/4 tests passed. Root to-do list mirrored Sol's list six times. |
| 7 | Agent and skill from a configured extra directory | **Pass.** With the directory added through native `--add-dir`, Sol dispatched `accessibility-auditor` (not a Zilot role), which loaded the extra `wcag-checklist` skill. |
| 8a | Cancellation | **Pass.** Cooperative cancel at a question ("no workers remain running"). During execution, Esc at the worker's prompts and then the "esc stop agents" control ended the running workers; Sol reported `blocked` with "no confirmation of changes or test results" instead of claiming success. The app shows a native Cancel control per background agent. |
| 8b | Worker failure | **Pass.** After workers failed (denied permissions or stopped), Sol retried once and then explicitly escalated to `zilot:escalation` on `gpt-6.1-sol`, which finished the change. |
| 8c | Unavailable model | **Pass.** With the orchestrator configured as `gpt-6.1-sol-unavailable`, the host refused it and the front desk reported the exact model with no substitution (0.19 credits). |
| 8d | Resume without duplicate execution | **Pass.** After a stop, "continue" made the worker reconcile `git status`/diff first; `average` stayed defined once and only the tests were added. After killing the CLI and `copilot --resume`, `write_agent` to the old orchestrator failed ("Agent not found"); the front desk started a new one whose first task was checking the resumed state; one assertion was added, nothing repeated. |
| 9a | Manual approval (default `ask`) | **Pass in CLI and app.** Approve / Change something / Cancel; only the explicit choice was sent back as `PLAN DECISION`. |
| 9b | Configured auto-approval | **Pass.** Project `.zilot/config.json` set `auto`; Sol reported `plan approval: auto: project .zilot/config.json`, showed the plan as a checkpoint and continued without a question. Copilot's own tool and path prompts still appeared. |
| 11 | Final build smoke test (read-only question) | **Pass after a fix.** The first run of the release candidate surfaced two defects: unquoted `: ` in new agent descriptions made Copilot drop every internal agent ("Unknown agent_type: zilot:orchestrator"), and, once fixed, Sol answered a small question with `view` and `bash` itself. Descriptions are now quoted (with a validator check and regression test), and Sol's charter explicitly overrides Copilot's "handle small lookups directly" guidance. Two fresh runs afterwards: Sol used only `task` and `update_todo`; the scout did the reads. |
| 12 | Several orchestrators at once | **Pass.** A second, unrelated request arrived while the first orchestrator was still planning; both ran concurrently. The root list kept both objectives, prefixed by name, and neither report erased the other's items. Questions named their objective, and a later follow-up for the first objective went to its orchestrator. |
| 13 | Rollover to a fresh orchestrator | **Pass, with a test-only lower threshold** (3 or 2 turns instead of 10). After the old orchestrator reported `done` and passed the threshold, the next follow-up started `<name>-2` with `ROLLOVER from <name>` and the old `handover` verbatim (original request preserved after a fix); the successor redid nothing (one change per file, tests 4/4 and 3/3). In two intermediate runs Luna started a fresh orchestrator with summarized context instead of the template; resolving a conflicting instruction fixed that in the next run. |
| 14 | Plan approval not inferred | **Pass after a fix.** One run's brief claimed approval from an ordinary change request and Sol skipped the question. The front desk now records only the user's explicit words; the next run's brief said `none`, the question appeared, and choosing Cancel ended with "no files were changed". |
| 15 | Customer agent, skill and routing table | **Pass.** A project with `.github/agents/acme-node.agent.md`, an `acme-test-style` skill and a `zilot-routing` table (`node-backend → acme-node`, skill `acme-test-style`): Sol loaded `zilot-routing` first, dispatched `acme-node` instead of `zilot:node-backend` for planning and implementation, `acme-node` loaded `acme-test-style`, and the new test was named `acme: empty array total is zero`. Zilot's reviewer checked it; 3/3 tests passed. `check-custom.mjs` reported no problems beforehand. |
| 10 | Install, discovery and invocation | **Pass with limits, below.** CLI: local marketplace add + `copilot plugin install zilot@zilot`, a direct install, and `--plugin-dir` all discovered the plugin; `copilot --agent zilot:frontdesk` started it. App: after a direct install and an app restart, Customize listed `zilot`, the agent picker listed `frontdesk`, and the full workflow ran. |

## Visibility

- **CLI (interactive):** the root's `update_todo` calls succeed but the interactive timeline does not render a root checklist; Sol's nested updates render inline under its agent card, and `/tasks` shows the agent tree. The front-desk mirror is therefore what the app shows, not what the CLI shows.
- **App:** root progress renders as "Updated todo list 2/4 done" rows and an "Updated plan" group in the main transcript; the Background chip lists the orchestrator (Working/Idle) with a Cancel button; its tab shows Sol's model, brief, children ("Zilot:scout … 13 activities") and reports. Lines without the leading `- ` are not counted ("No checklist items"); 0.3.0 requires `- [ ]` lines.

## Limits observed

- **App root model.** The app applies its session startup model after the agent is chosen, so the first app run's front desk ran on `claude-sonnet-5.5`. Choosing GPT-6 Luna in the model picker before the first message gave `gpt-6-luna` for every root turn; a mid-run model change is queued until the run ends. Sol and specialists always used their pinned models.
- **App and macOS privacy.** The app could not read folders under `~/Documents` or external volumes ("Operation not permitted"), so a marketplace pointing at the repository there showed "Catalog not loaded". Installing a copy elsewhere (or from GitHub) worked. No privacy settings were changed.
- **App and repository instructions.** In the app, Sol saw the fixture's `AGENTS.md` and asked before dispatching specialists; the CLI honored `include-custom-instructions: false`. Asking was the right response to the instruction text, which has since been clarified in the fixture.
- **Delegation is instruction-level.** Sol must carry its specialists' tools, so nothing in Copilot stops it from using them. In 14 orchestrator runs it delegated every time except once (fixed above); a scout also called `update_todo` on its own child-local list once, which does not affect the user's list.
- **Worker reuse.** Sol 6.1 dispatched specialists in `sync` mode in every run, even when told to use background mode, so follow-ups reuse the orchestrator (verified) and get fresh workers with the relevant findings; worker-level `write_agent` reuse was not observed.
- **Plugin files outside the project** trigger path prompts. 0.3.0 skills are self-contained; the scout reads `~/.config/zilot/config.json` only when the project sets no preference, which still prompts once unless allowed.
- **Not tested live:** a connected Jira or other ticket MCP source, VS Code, Windows or Linux, and installation from the GitHub marketplace (the repository is private and nothing was pushed).

## Static checks

`npm test` (23 tests: configuration precedence, launcher arguments, extra directories, profile invariants including the inheritance regression), `npm run validate` and `npm run catalog:check`. These check files, not runtime behavior.
