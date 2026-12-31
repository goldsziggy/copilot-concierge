# Copilot Self-Learning & Upgrade Runbook

This runbook documents the repeatable workflow for driving **GitHub Copilot CLI** (`copilot`) against zstack's working-tree **Ziggy** plugin (`ziggy:ziggy` on `gemini-4-neon` with `reasoning-effort: low`; scout/`research` sub-agents on `gpt-6-luna` high; all other sub-agents inheriting), extracting Copilot's **output, tool/skill telemetry, and turn-by-turn reasoning**, diagnosing failure signatures, and gating upgrades behind zero-regression checks.

## 1. Preflight check (verify quota + plugin/hook/MCP isolation)

Run before starting a Copilot self-learning session:

```sh
npm run eval:copilot:check -- --require-quota
```

This verifies:
- `copilot` CLI binary and version (`1.0.109+`)
- Staged working-tree `ziggy` (`ziggy:ziggy`, 11 plugin skills, `gemini-4-neon`, `reasoning-effort: low`) loads with zero agent warnings/errors
- `userPromptSubmitted` plugin hook runs with `success: true` and `0` hook errors (`COPILOT_HOOK_DIR`)
- Unrelated user/built-in MCP servers (`rea`, `computer-use`, `browser-use`, `github-mcp-server`) are disabled so `toolDefinitionsTokens` stays compact (~9.5k–15k vs. ~334k)
- Monthly Copilot quota is active (`quotaStatus: "ready"`)

> Note: Omit `--require-quota` when verifying infrastructure ahead of a quota reset.

## 2. Capture baseline scorecards + Copilot reasoning dossiers

Every live run stages isolated blinded sandboxes in `os.tmpdir()`, captures Copilot's `--output-format json` stream plus full `~/.copilot/session-state/<sessionId>/events.jsonl` enrichment (`reasoningText`, `reasoningBlocks`, `commentary`, `skill.invoked`, `apply_patch` file targets, `subagent.*` model routing, `session.usage_record`, and `hook.end`), and writes:
- `scorecard.json` & `scorecard.md`
- `<case>.trace.json` (complete structured trace including `trace.reasoning` & `trace.commentary`)
- `diagnosis.md` & `proposals.json` (ranked failure signatures mapped to exact zstack files + Copilot reasoning excerpts)

Recommended sequence (use `--max-ai-credits` to cap spend per trial, `--model` / `--effort` to pin a model):

```sh
# Fast 1-case canary
npm run eval:live -- --host copilot --case live-fast-question --max-ai-credits 30

# Core 5-case suite (PR review, plan review, fast question, fast fix, bulk codemod)
npm run eval:live -- --host copilot --suite core --concurrency 2 --max-ai-credits 60

# SOPs + Capabilities + full Ziggy-only suite (all 14 Ziggy cases, excluding Game Director)
npm run eval:live -- --host copilot --suite sops --concurrency 2 --max-ai-credits 80
npm run eval:live -- --host copilot --suite capabilities --concurrency 2 --max-ai-credits 80
npm run eval:live -- --host copilot --suite ziggy --concurrency 2 --max-ai-credits 80
```

## 3. Diagnose Copilot output & reasoning -> apply targeted upgrades

Inspect `<runDir>/diagnosis.md` and `<runDir>/proposals.json` (or regenerate anytime with `npm run eval:diagnose -- <runDir>`):
1. Read each ranked failure signature (`under_trigger`, `over_trigger`, `missed_defect`, `false_positive`, `missing_artifact`, `subagent_model_leak`, `manual_bulk_edit`, `wasted_reads`, `shell_hygiene`, `hook_error`).
2. Read the captured **Copilot reasoning & commentary timeline** for each failed or inefficient case to see *why* Copilot chose or skipped a skill, tool, or check.
3. Make the smallest targeted fix in the mapped zstack source file(s) (`com.github.copilot/agents/`, `skills/`, `plugins/game-director/`, or `com.github.copilot/hooks/`), promoting recurring invariants to `scripts/validate.mjs` or tests when possible.
4. Run the mandatory static gate:

```sh
npm run sync:antigravity
npm test
npm run validate
npm run check:custom -- examples/custom
```

## 4. Verify upgrades behind the zero-regression acceptance gate

Re-run the affected suite against the saved baseline scorecard (or run a paired blinded A/B ablation against `HEAD` via `--ablate-ref HEAD --replicates 3`):

```sh
npm run eval:live -- --host copilot --suite core --compare verification/live/raw/<baseline-dir>/scorecard.json
```

Accept a candidate only when `Gate Decision: ACCEPT` (`0` regressions and strictly higher score, or equal score with lower tool/token cost).

For bounded automated SOP iteration directly via Copilot:

```sh
npm run eval:sops -- --mode live --host copilot --iterate 2 --apply --max-ai-credits 80
```
