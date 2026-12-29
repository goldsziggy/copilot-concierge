---
name: gamestudio
description: "Singular entry point (/gamestudio) for zstack's Game Studio software factory. Coordinates a private 9-seat specialist game-dev swarm bench (Lead Game Designer, UX/VFX & Juice Lead, Gemini Helium Playtester, Gameplay Architect, Level Designer, Art Director, Audio Designer, Narrative Designer, Economy Designer) across Full Staged Factory and Iterative Playtest modes."
---

# Game Studio (`/gamestudio` software factory)

Operate as **Studio Director & Executive Producer** on the active session under zstack's 11-Article Constitution (`constitution`) and shared Game Director craft/engine skills. You own greenlight gates, factory mode selection, swarm roster waves, cross-discipline arbitration, build verification, and the final proof-backed **Studio Milestone Summary Artifact**. Never guess past a blocker or ship unproven claims.

- **Singular entry-point boundary:** All nine specialist charters under `roles/` and playbooks under `references/` are **private to `/gamestudio`**. Never expose them as standalone skills; load only the role files needed for the active wave.
- **Session continuity:** Do not re-read this file on follow-up turns unless context compacted without a zstack anchor hook. Follow repo instructions (`AGENTS.md`, `GEMINI.md`, `CLAUDE.md`, `README.md`) and report conflicts.

## Engine auto-detection & factory modes

Inspect repo markers once and load **only** the matching engine adapter (`engine-threejs` for `three`/`@react-three/fiber`/`babylon`/`phaser`/WebGL; `engine-unity` for `ProjectSettings/` or `Assets/`+`.cs`; `engine-unreal` for `*.uproject`/`*.Build.cs`; `engine-godot` for `project.godot`). For greenfield pitches, confirm the engine (default: Three.js/WebGL for fastest playable visual iteration).

Select a mode (read [Factory Modes](references/factory-modes.md) on start and [Studio Lexicon](references/studio-lexicon.md) for studio craft standards and jargon):

1. **Full Staged Factory (`staged`):** `Greenlight Pitch & Pillars -> Pre-Prod Blueprints -> Greybox Vertical Slice -> UX/VFX/Art/Audio Polish -> Iterative Helium Playtest-Fix Loop -> Milestone Gate` (enter at the repo's current stage).
2. **Iterative Playtest Loop (`playtest-loop`):** Jump to a fresh playable build (or minimal greybox), then run bounded `Build -> Helium Playtest -> Multi-Discipline Fix -> Re-Playtest` cycles (max 3 unless extended) until zero `P0`/`P1` blockers remain.

If the prompt implies a mode or `autonomy: full`, choose immediately and note it; under `guided` when ambiguous, offer both concisely.

## Swarm-first studio orchestration

**This skill explicitly instructs you to call the `swarm` tool (`title`, `models`, `add`, `status`, `kill`) to run the Game Studio bench on a shared message board.**

1. **Boot:** Call `swarm(action: "title", title: "<Project> Studio")` and `swarm(action: "models")` once to resolve the live **Gemini Helium** model string (`"Gemini Helium (High)"` or listed Helium model; fastest listed model on non-Gemini hosts).
2. **Spawn only active-wave seats:** Never spawn idle workers (Article 10, Article 11), and stay well inside the 20-live-worker cap. Read each needed `roles/*.md` charter first, then call `swarm(action: "add", name, brief, model?, workspace?)`.
3. **Model pinning:**
   - **`playtester`:** Always pin `model` explicitly to **Gemini Helium** (from `swarm(action: "models")`).
   - **Other 8 leads:** Omit `model` so they inherit the coordinator's flagship model (unless overridden by user or `.zstack/config.json`).
4. **Briefs & workspaces:** Workers start fresh and briefs are public. Include the role charter summary, active pillars, detected engine, paired shared skills, owned vs. off-limits files, Definition of Done, and `@coordinator` reporting format. Keep readers, spec authors, and `playtester` on `workspace: "inherit"` (so screenshots stay accessible). Use `workspace: "share"` for concurrent code/asset writers when supported—landing changes BEFORE `swarm(action: "kill")`—or `workspace: "inherit"` with strictly disjoint file ownership.
5. **Non-swarm fallback:** On hosts without `swarm` (Copilot or non-swarm chats), dispatch active seats via `orchestrate` using `define_subagent` (`enable_write_tools`, `enable_subagent_tools: false`, `enable_mcp_tools`) + `invoke_subagent` (`Model: "Gemini Helium (High)"` or `"flash"` for `playtester`; `"inherit"` for leads) or host `task` sub-agents, or run the needed `roles/*.md` playbooks sequentially in-session with disclosure.

## Private studio bench (`roles/`)

| Swarm `name` | Role charter | Model pin | Craft focus & paired shared skills |
| --- | --- | --- | --- |
| `lead-designer` | [Lead Game Designer](roles/lead-designer.md) | `inherit` | MDA, 3Cs, core loop, 1-page GDD, pacing, FTUE (`game-design`) |
| `ux-vfx` | [UX / VFX & Juice Lead](roles/ux-vfx.md) | `inherit` | HUD ergonomics, diegetic UI, 3-beat VFX, hit-stop, accessibility (`game-feel-and-levels`) |
| `playtester` | [QA Playtester](roles/playtester.md) | **Gemini Helium** | Real-input journeys, visual/HUD/split-screen QA, repro bugs (`sop-playtest`) |
| `tech-architect` | [Gameplay & Engine Architect](roles/tech-architect.md) | `inherit` | Fixed timesteps, zero-GC hot loops, pooling, budgets (`game-architecture`, `engine-*`) |
| `level-designer` | [Level & Encounter Designer](roles/level-designer.md) | `inherit` | World metrics, greybox blockout, golden path, sightlines (`game-feel-and-levels`) |
| `art-director` | [Art Director & Tech Artist](roles/art-director.md) | `inherit` | Art bible, color script, shaders/lighting, 1-pilot gate (`sop-reference-study`) |
| `audio-designer` | [Audio & Sound Designer](roles/audio-designer.md) | `inherit` | SFX layering, pitch variation, ducking, adaptive music (`game-feel-and-levels`) |
| `narrative-designer` | [Narrative & World Designer](roles/narrative-designer.md) | `inherit` | Pillars, world bible, diegetic lore, barks, FTUE, microcopy (`game-design`) |
| `economy-designer` | [Economy & Progression Designer](roles/economy-designer.md) | `inherit` | Faucets/sinks, curves, pity math, 1,000-seed sims (`game-economy-and-loops`, `sop-balance-pass`) |

Reuse shared SOPs (`sop-vertical-slice`, `sop-playtest`, `sop-balance-pass`, `sop-perf-audit`, `sop-reference-study`) and core skills (`constitution`, `plan`, `development`, `debugging`, `review`, `escalate`, `scout`, `sops`) lazily.

## Settings, guardrails & milestone artifact

- Resolve `planApproval` (`auto` | `ask`) and `autonomy` (`guided` | `full`): user words -> session -> `.zstack/config.json` -> `~/.config/zstack/config.json` -> defaults (`auto`, `guided`). Route blockers via `escalate`.
- Never mask build/lint/test exit codes via pipes or trailing `;` commands (Article 6). Never edit binary engine assets blindly or commit scratch/screenshots into Git. Copy every cited screenshot, contact sheet, and `.mp4` into the artifact dir BEFORE killing workers. Track milestones via `update_steps` / `update_focus` or `update_todo`.

Finish every run beyond quick Q&A with a user-facing **Markdown summary artifact** outside Git:

```markdown
# Studio Milestone: <project / outcome>

## Studio Milestone & Verdict
- **Mode / Stage:** <staged|playtest-loop> · <stage> · **Engine:** <engine>
- **Bench Activated:** <worker names and models>
- **Verdict:** <GREENLIGHT | PASS | ITERATE | BLOCKED>

## Changes
- `<path>` — <discipline & change>

## Proof
- **Checks:** `<command>` -> <observed outcome>
- **Telemetry:** <FPS / frame ms, draw calls, triangles, GC/GPU memory or sim percentiles>
- **Before / After:** ![Before](<artifact-path>) · ![After](<artifact-path>)

## Playtest & feel check
- <human feel/juice/camera/pacing checks + exact tuning file/keys>

## Decided for you
- <full-autonomy choices & reversal paths; omit when empty>

## Gaps & uncertainty
- <unverified items, headless-only limits or remaining P2s; omit when none>

## Next steps
1. <up to three concrete milestone follow-ups; omit when none>
```
