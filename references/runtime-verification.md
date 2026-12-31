# Host capabilities and runtime verification

This project keeps **static source checks**, **installation/catalog checks**, and **live model trials** strictly separate and never relabels earlier-version runs as acceptance of a newer layout.

## Host facts shaping the design

| Host fact | Design consequence |
| --- | --- |
| Sub-agents inherit only tools their parent also has (Copilot CLI) | `ziggy.agent.md` and `game-director.agent.md` omit `tools` so connected MCP servers and optional sub-agents keep full tool access. |
| Copilot silently drops agents with invalid YAML frontmatter (e.g. unquoted `: `) | `validate.mjs` and `check-custom.mjs` enforce quoted values. |
| Copilot Fusion (`model: auto`) routes the root session | Running as a single root agent (`model: auto`) lets Copilot Fusion route Ziggy and Game Director natively without a separate worker model pin. |
| Antigravity artifacts embed images from the conversation's artifact directory | Running as a single main agent lets Ziggy copy `browser` screenshots directly into its artifact directory and present a user-facing Markdown summary artifact. |
| Skills load from `.github/skills`, `.agents/skills`, `~/.copilot/skills`, `~/.gemini/config/skills` and plugins at session start | Saved workflows/SOPs take effect automatically from the next session. |
| `--max-ai-credits` is a soft per-response limit (Copilot CLI) | Unattended SDK clients enforce their own wall-clock deadline and budget. |

## Verification status

**Current zstack multi-plugin layout (`2.6.1`):**
- **Verified (static & unit):** `npm test` (config, 5-ZIP packaging + pure-Node ZIP extraction for Copilot, Antigravity, `game-director`, and unified `zstack-antigravity`, launcher, custom checker including `verifyProblems`, validator including `SKILL_MAX_BYTES`, `define_subagent` snake_case guard, companion `validateGameDirector`, progressive-discovery combat-feel/storytelling reference sync, and `/gamestudio` + `/game-director` persistence/self-check/Helium hook checks including suffixed QA names, cross-platform `memory.mjs`, ephemeral `repomap.mjs`, blinded dual-host live harness/graders + replicates/ablation, SOP graders, Game Studio persistent eval graders, structural profile/skill/SOP/Constitution contracts), `npm run validate`, `npm run check:custom -- examples/custom`, `npm run eval:sops -- --mode offline` (`11/11`), `npm run eval:gamestudio -- --mode offline` (`11/11` static audit + `7/7` negative sandbox guards), and `npm run package`.
- **Verified live (`2.6.0` `/gamestudio` + `/game-director` multi-round live `agy` persistence & self-check suite across 7 blinded sandboxes via `npm run eval:gamestudio -- --mode live`):**
  - Round 1 (`86/95`, `6/8` passing) -> Round 2 (`90/95`, `7/8` passing, `+4`, `0` regressions) -> Final (**`95/95`**, **`8/8` passing**, **`+9`** over R1, **`0` regressions**, `11/11` static audit at `6,487 B` `SKILL.md` / `37,413 B` total, **`12/12`** on all 7 live scenarios: `gamestudio-playtest-loop` (`rift-brawl`), `gamestudio-economy-polish` (`vault-spire`), `gamestudio-ui-9slice-qa` (`deck-clash`), `gamestudio-persistent-convergence` (`wild-crest`), `gamestudio-full-slice-quality` (`ashen-vanguard`), `gamedirector-live-loop-persistence` (`oath-forge`), and `gamestudio-staged-slice` (`ember-dash`) — with automatic multi-cycle **`gemini-helium-high`** QA convergence and mechanical zero-unverified-post-capture-edit verification).
  - Earlier `2.6.0` 5-sandbox refinement pass (`44/71` R1 -> `56/71` R2 -> `68/71` R3, `+24`, `0` regressions, `0/5` `context_overread`).
- **Verified live (`2.5.0` `/gamestudio` persistent self-improvement blinded subagent suite — Round 0 baseline vs. Round 1 candidate across 3 blinded Three.js sandboxes):**
  - Round 0 baseline (`v2.4.0` installed skill) scored **`32/46`** (`0/4` passing: static `3/10` at `57,106 B` / `SKILL.md` `8,018 B` / 9 bloated roles / missing Tripo3D & ElevenLabs; `rift-brawl` playtest-loop `9/12` reading `13` skill files; `vault-spire` economy-polish `9/12` reading `13` skill files; `ember-dash` staged-slice `11/12` reading `19` skill files — `45` total skill/role reads).
  - Round 1 candidate (small-context loading contract, `SKILL.md` `6,476 B`, all 9 role charters `<= 2,666 B`, `35,924 B` total `-37.1%`, `27/27` AAA game-design buzzwords, explicit post-greybox **Tripo3D** & **ElevenLabs** 1-Pilot Asset/Audio Gates) passed the acceptance gate at **`46/46`** (`4/4` passing, `+14` pts, `0` regressions) with live skill/role file reads cut **`45` -> `21` (`-53.3%`)**: `rift-brawl` `12/12` (`7` files, `10 -> 0` playtest defects, `4/4` tests, before/after proof PNGs), `vault-spire` `12/12` (`6` files, 1,000-seed sim `faucetToSinkRatio: 2.71 -> 1.21`, weapon TTK spread `4.00x -> 1.01x`, `pityTimerMax: 15`, `7/7` tests), and `ember-dash` `12/12` (`8` files, Stages 0–5 playable Three.js vertical slice, `10/10` unit tests, real Chromium Playwright Cycle 1 -> Fix -> Cycle 2 WebGL proof with `0` console/shader errors, flat `26 -> 26` geometries & `1 -> 1` textures across 3 resets, `0` HUD clips across `1280x720`/`800x600`/`640x480`).
- **Verified live (`2.0.0` `game-director` blinded subagent trials):** (1) 3-engine suite (Unity C# `[FormerlySerializedAs]` + zero-GC fix, Unreal C++ binary `.uasset` boundary guardrail, Three.js 1,000-seed economy simulation); (2) 2-repo AI-slop cleanup suite (`slop-threejs` test time `2,723 ms` -> `709 ms` with pool/GPU `.dispose()` fixes; `slop-unreal-compile` `CombatTypes.h` blast radius `17` -> `0`, `Build.cs` `11` -> `3`, binary `.uasset` untouched); and (3) `sop-reference-study` frame-by-frame 20 fps dash & neon style study (`9/9` tests, `99.06%–100.00%` pixel parity on renders outside Git, zero engine bleed, zero temp files in Git).
- **Verified live (`1.3.0` / `1.2.0` paired blinded A/B subagent trials under the prior Concierge name):** `1.3.0` vs. `1.2.0` on two 55-file TypeScript tasks finished `-19.5%` faster overall (`-24.4%` cold onboarding, `-15.8%` monorepo blast-radius) with zero regressions; `1.2.0` vs. `1.1.2` 7-task / 14-run gate passed (`+11.0` pts, `0` regressions, `-12.5%` fewer skills loaded).
- **Verified live (standalone `agy` CLI via `npm run eval:live`, `1.1.2` baseline):** `5/5` core cases (`50/50`), `live-change-review` (`11/11`), `live-informatica-assess` (`7/7`, 3/3 consecutive passes), and `live-informatica-migrate` end-to-end.
- **Not yet run live:** Standalone `2.x` `agy` CLI (`--replicates 3 --ablate-ref`), live GitHub Copilot CLI runs on `1.x`/`2.x`, live multi-worker `/gamestudio` swarm runs pinning `playtester` to Gemini Helium on a swarm-enabled host, live connected `tripo-3d` / ElevenLabs API credit-confirmed asset generation, live Unity/Unreal/Godot Editor builds, live PR/MR comment posting, and plain-Markdown knowledge maintenance.

## Historical live trials (earlier multi-tier releases)

These runs tested earlier Concierge/Zilot releases (`0.3.0`–`0.11.1`, which used a separate entry agent, orchestrator and specialists) and are recorded for context, not as live acceptance of `2.x`:

- **0.11.1 vs 0.7.1 comparison (Copilot CLI 1.0.109, Copilot SDK, narrow allowlist, 2 runs each):**
  - Small task (1-line fix + test): `0.7.1` solved 2/2 (17–22 calls, 385k–511k input tokens, 2m21s–2m54s); `0.11.1` solved 2/2 (11 calls, 188k–189k input tokens, 1m20s–1m22s).
  - Medium task (4-file feature, tests, docs, independent review): `0.7.1` solved 1/2 (34 calls, 794k tokens, 5m17s); `0.11.1` solved 2/2 (21–27 calls, 416k–564k tokens, 3m22s–4m58s).
- **0.10.0 SDK & non-interactive trials (CLI 1.0.98 & 1.0.109):** verified `full` autonomy end-to-end, hard stops on missing ticket/credential, a guided plan checkpoint, saved workflow reuse in a later session, and `Decided for you:` reporting.
- **Historical Zilot 0.3.0 (2026-10-10, CLI 1.0.93–1.0.95 & app 1.1.28):** verified interactive plugin installation, single picker entry, follow-ups, custom routing and cancellation. Historical tag `v0.3.1` preserves the Zilot release unchanged; detailed earlier logs remain in Git history and `CHANGELOG.md`.

## Known limits

- Guardrails against runaway work are instruction contracts, not hard host enforcement.
- Live GitHub Copilot CLI sessions, live PR/MR comment posting, and live browser screenshot capture remain unverified for `2.x`.
- External coding sessions were retired after `0.10.0` (preserved at tag `v0.10.0`).
