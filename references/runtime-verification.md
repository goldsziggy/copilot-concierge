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

**Current zstack multi-plugin layout (`2.0.0`):**
- **Verified (static & unit):** `npm test` (59/59: config, 4-ZIP packaging + pure-Node ZIP extraction for Copilot, Antigravity, and `game-director`, launcher, custom checker including `verifyProblems`, validator including `SKILL_MAX_BYTES`, `define_subagent` snake_case guard, and companion `validateGameDirector`, cross-platform `memory.mjs`, ephemeral `repomap.mjs` covering JS/TS/Python/Go/Rust + Unity C#/Unreal C++/Godot GDScript/shaders + `tsconfig`/`jsconfig` `paths`/`baseUrl`/`extends` + `package.json` `#imports` + git co-change neighbors, blinded dual-host live harness/graders + replicates/ablation, SOP graders, structural profile/skill/SOP/Constitution contracts), `npm run validate`, `npm run check:custom -- examples/custom`, `npm run eval:sops -- --mode offline` (`11/11`), and `npm run package`.
- **Verified live (`2.0.0` `game-director` blinded subagent trials):** (1) 3-engine suite (Unity C# `[FormerlySerializedAs]` + zero-GC fix, Unreal C++ binary `.uasset` boundary guardrail, Three.js 1,000-seed economy simulation); (2) 2-repo AI-slop cleanup suite (`slop-threejs` test time `2,723 ms` -> `709 ms` with pool/GPU `.dispose()` fixes; `slop-unreal-compile` `CombatTypes.h` blast radius `17` -> `0`, `Build.cs` `11` -> `3`, binary `.uasset` untouched); and (3) `sop-reference-study` frame-by-frame 20 fps dash & neon style study (`9/9` tests, `99.06%–100.00%` pixel parity on renders outside Git, zero engine bleed, zero temp files in Git).
- **Verified live (`1.3.0` / `1.2.0` paired blinded A/B subagent trials under the prior Concierge name):** `1.3.0` vs. `1.2.0` on two 55-file TypeScript tasks finished `-19.5%` faster overall (`-24.4%` cold onboarding, `-15.8%` monorepo blast-radius) with zero regressions; `1.2.0` vs. `1.1.2` 7-task / 14-run gate passed (`+11.0` pts, `0` regressions, `-12.5%` fewer skills loaded).
- **Verified live (standalone `agy` CLI via `npm run eval:live`, `1.1.2` baseline):** `5/5` core cases (`50/50`), `live-change-review` (`11/11`), `live-informatica-assess` (`7/7`, 3/3 consecutive passes), and `live-informatica-migrate` end-to-end.
- **Not yet run live:** Standalone `2.0.0` `agy` CLI (`--replicates 3 --ablate-ref`), live GitHub Copilot CLI runs on `1.x`/`2.x`, live Unity/Unreal/Godot Editor builds, live PR/MR comment posting, browser before/after UI screenshot capture, plain-Markdown knowledge maintenance, and multi-subagent delegation.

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
