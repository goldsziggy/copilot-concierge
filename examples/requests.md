# Sample prompts

Start `copilot --agent copilot-concierge:concierge` or `agy --agent concierge` (or choose **concierge** in the app) and describe your goal in plain language. You never need to name a skill. The *verified* labels below refer only to historical Zilot 0.3.0 sessions, which had an earlier multi-tier layout; they are not acceptance of `1.0.0`, which has not been run live (see [runtime verification](../references/runtime-verification.md)).

## A simple question

> What can you do, and how should I phrase a request?

> What is the difference between a rebase and a merge?

Concierge answers these directly without tools or extra skills: greetings, what it is and how to use it, and general questions independent of your project.

## A goal that needs a decision

> Make the basket screen better for our customers.

Concierge inspects the project first, then asks one focused question with suggested answers, such as which problem to fix.

## A clear change with proof

> Make total([]) return 0 and keep the current behaviour for positive and negative numbers. Run the focused tests.

> Add a dark-mode toggle button to the header and show before and after screenshots.

Small, bounded changes take the fast path in one pass; larger changes load the needed skills (and ask `"Approve this plan?"` first when `planApproval` is `ask`). Concierge finishes with a clean Markdown summary artifact covering what changed, checks run, matching `before`/`after` UI screenshots (when runnable), and any remaining gaps.

## Several things at once

> Make total([]) return 0, and add an accessible clearBasketButton contract to src/ui.mjs that reuses the existing enterprise-ui tokens. Run the focused tests.

Concierge handles small pieces directly and may delegate disjoint parallel slices, bulk exploration, or independent review to generic sub-agents (at most three concurrent) when a separate context earns its cost.

## A ticket

> PROJ-4821

Concierge checks connected tools that can read your ticket system (such as a connected MCP server). If available, it fetches the ticket and derives requirements and acceptance checks; otherwise it says so and asks you to paste the ticket.

## Reviewing a PR or MR

> Review PR #42 and build an evidence pack.

Concierge runs the bundled `change-review` SOP read-only: fetches metadata, CI status, diff and linked issues, builds a small 4-section evidence pack (`Summary & Verdict`, numbered `F1`..`Fn`, `Verification & Coverage`, optional `Risk & Scope Notes`), and offers to post all or selected parts as a PR/MR comment only after you explicitly approve what to post.

## Using your team's agents

> Run an accessibility audit of src/ui.mjs. No changes.

Add an explicit `copilot-concierge-routing` (or `concierge-routing`) row for your team agent (for example `accessibility-auditor`) and its checklist skill. Concierge honors explicit rows naming an available custom agent rather than bypassing them.

## Learning the project

> Help me understand how this project is organized and which checks matter before I make a change.

Concierge gathers source evidence with `development` and `scout` and may maintain `docs/concierge/knowledge.md` for future requests. Say `"Do not write any files"` for discovery without memory or knowledge writes.

## Personal preferences

> Remember that I prefer a short summary, then details.

> What do you remember about me?

> Change my preference: give me the detailed explanation first.

> Forget my preference for short answers.

> Stop remembering my preferences.

Private preferences live outside Git at `~/.config/copilot-concierge/memory.json` and are never copied into repository docs, commits or summary artifacts.

## Knowledge that belongs with the code

> Document why we use integer cents for prices.

> Correct the checkout rule: shipping is free from 50, not 75. Check the current tests before updating the docs.

> Remove the obsolete payment finding from Concierge's knowledge.

Confirmed project facts live in plain Markdown at `docs/concierge/knowledge.md` with source paths and dates. See [memory and knowledge](../references/memory-and-knowledge.md).

## Committing and opening a pull request

> Fix the date parsing bug, commit it on a new branch and open a draft PR.

> Commit what you just changed and push it.

Concierge treats Git operations as ordinary work under host permissions. Without a request, changes stay uncommitted and the summary says so.

## Next steps

> yes, do 2

Results end with up to three concrete next steps, such as running an unrun check or committing changes. Nothing starts until you accept.

## Workflows you want repeated

> Remember how we review merge requests: check the migrations first, then run the contract tests, then read the diff for missing error handling.

> What workflows do you remember?

> Forget the review workflow.

Concierge saves confirmed workflows and `sop-*` skills to `.github/skills/` or `~/.copilot/skills/` (Copilot), or `.agents/skills/` or `~/.gemini/config/skills/` (Antigravity). See [memory and knowledge](../references/memory-and-knowledge.md#remembered-workflows-and-sops).

## Approval and autonomy preferences

> Go ahead without asking me to approve the plan.

> Ask me before you change anything.

> Fix the flaky date test and run the suite. Just handle it, don't ask me.

Explicit words take precedence over `.copilot-concierge/config.json` and `~/.config/copilot-concierge/config.json`. Under `full` autonomy, Concierge settles reversible choices, lists them under **Decided for you** in the summary artifact, and still stops for hard stops (missing credentials, unrequested destructive/external actions, or `planApproval: "ask"`). See [configuration](../references/configuration.md) and [SDK automation](../references/sdk-automation.md).
