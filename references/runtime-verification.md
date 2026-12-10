# Host capabilities and runtime verification

This project keeps **static source checks**, **installation/catalog checks**, and **live model trials** strictly separate and never relabels earlier-version runs as acceptance of a newer layout.

## Host facts shaping the design (Copilot CLI 1.0.98–1.0.109)

| Host fact | Design consequence |
| --- | --- |
| Only background `task` agents accept `write_agent`; sending a message steers an active turn | Entry agent starts each worker in `background` mode so follow-ups and `CANCEL` reach it. |
| `read_agent` supports `wait`, `timeout` (≤180s) and `since_turn`; completion notifies automatically | Entry agent ends its turn after dispatch rather than polling. |
| Sub-agents inherit only tools their parent also has | `worker.agent.md` omits `tools` so sub-agents keep full tool access; `concierge.agent.md` stays control-only plus `skill`. |
| Copilot silently drops agents with invalid YAML frontmatter (e.g. unquoted `: `) | `validate.mjs` and `check-custom.mjs` enforce quoted values. |
| Copilot Fusion (`model: auto`) routes the root session; in 0.10.0 trial B a sub-agent on `auto` was not Fusion-routed | Both profiles declare `model: auto`; `models.worker` via the launcher pins an explicit model when needed. |
| Skills load from `.github/skills`, `.agents/skills`, `~/.copilot/skills` and plugins at session start | Saved workflows/SOPs take effect automatically from the next session. |
| `--max-ai-credits` is a soft per-response limit | Unattended SDK clients enforce their own wall-clock deadline and budget. |

## Verification status

**Current two-agent layout (`0.15.2`):**
- **Verified (static & unit):** `npm test` (config, packaging + pure-Node ZIP extraction for Copilot and Antigravity, launcher, custom checker, validator, cross-platform `memory.mjs`, structural profile/skill/SOP/Constitution contracts), `npm run validate`, `npm run package` on Ubuntu, macOS and Windows (Node 20 and 22), and `agy plugin validate --strict` on both `antigravity/` and its packaged ZIP.
- **Not yet run live:** The two-agent layout (on Copilot or Antigravity), consolidated skills, plain-Markdown knowledge maintenance, direct answers from Concierge, `progress` rollover/resume, SOP execution, and sub-agents started directly by the worker have **not** been exercised in a live Copilot or Antigravity model session.

## Historical live trials (earlier three-tier releases)

These runs tested earlier releases (`0.10.0`–`0.11.1`, which used a separate entry agent, orchestrator and specialists) and are recorded for context, not as live acceptance of `0.15.2`:

- **0.11.1 vs 0.7.1 comparison (Copilot CLI 1.0.109, Copilot SDK, narrow allowlist, 2 runs each):**
  - Small task (1-line fix + test): `0.7.1` solved 2/2 (17–22 calls, 385k–511k input tokens, 2m21s–2m54s); `0.11.1` solved 2/2 (11 calls, 188k–189k input tokens, 1m20s–1m22s).
  - Medium task (4-file feature, tests, docs, independent review): `0.7.1` solved 1/2 (34 calls, 794k tokens, 5m17s); `0.11.1` solved 2/2 (21–27 calls, 416k–564k tokens, 3m22s–4m58s).
- **0.10.0 SDK & non-interactive trials (CLI 1.0.98 & 1.0.109):** verified `full` autonomy end-to-end, hard stops (`blocked` on missing ticket/credential), a guided plan checkpoint, saved workflow reuse in a later session, `CONCIERGE-RESULT` output, and `Decided for you:` reporting.
- **Historical Zilot 0.3.0 (2026-10-10, CLI 1.0.93–1.0.95 & app 1.1.28):** verified interactive plugin installation, single picker entry (`user-invocable: false`), follow-ups, rollover, custom routing and cancellation. Historical tag `v0.3.1` preserves the Zilot release unchanged; detailed earlier logs remain in Git history and `CHANGELOG.md`.

## Known limits

- Guardrails against runaway work are instruction contracts, not hard host enforcement.
- Interactive Windows/Linux sessions and live PR/MR creation remain unverified.
- External coding sessions were retired after `0.10.0` (preserved at tag `v0.10.0`).
