# Host capabilities and runtime verification

This project keeps **static source checks**, **installation/catalog checks**, and **live model trials** strictly separate and never relabels earlier-version runs as acceptance of a newer layout.

## Host facts shaping the design

| Host fact | Design consequence |
| --- | --- |
| Sub-agents inherit only tools their parent also has (Copilot CLI) | `concierge.agent.md` omits `tools` so connected MCP servers and optional sub-agents keep full tool access. |
| Copilot silently drops agents with invalid YAML frontmatter (e.g. unquoted `: `) | `validate.mjs` and `check-custom.mjs` enforce quoted values. |
| Copilot Fusion (`model: auto`) routes the root session | Running as a single root agent (`model: auto`) lets Copilot Fusion route Concierge natively without a separate worker model pin. |
| Antigravity artifacts embed images from the conversation's artifact directory | Running as a single main agent lets Concierge copy `browser` screenshots directly into its artifact directory and present a user-facing Markdown summary artifact. |
| Skills load from `.github/skills`, `.agents/skills`, `~/.copilot/skills`, `~/.gemini/config/skills` and plugins at session start | Saved workflows/SOPs take effect automatically from the next session. |
| `--max-ai-credits` is a soft per-response limit (Copilot CLI) | Unattended SDK clients enforce their own wall-clock deadline and budget. |

## Verification status

**Current single-agent layout (`1.0.0`):**
- **Verified (static & unit):** `npm test` (config, packaging + pure-Node ZIP extraction for Copilot and Antigravity, launcher, custom checker, validator, cross-platform `memory.mjs`, structural profile/skill/SOP/Constitution contracts), `npm run validate`, `npm run package` on Ubuntu, macOS and Windows (Node 20 and 22), and `agy plugin validate --strict` on both `antigravity/` and its packaged ZIP.
- **Not yet run live:** The `1.0.0` single-agent layout (on Copilot or Antigravity), Markdown summary artifacts with before/after UI screenshots, plain-Markdown knowledge maintenance, SOP execution (`change-review`, `informatica-assess`, `informatica-migrate`), and generic sub-agent delegation have **not** been exercised in a live Copilot or Antigravity model session.

## Historical live trials (earlier multi-tier releases)

These runs tested earlier releases (`0.10.0`–`0.11.1`, which used a separate entry agent, orchestrator and specialists) and are recorded for context, not as live acceptance of `1.0.0`:

- **0.11.1 vs 0.7.1 comparison (Copilot CLI 1.0.109, Copilot SDK, narrow allowlist, 2 runs each):**
  - Small task (1-line fix + test): `0.7.1` solved 2/2 (17–22 calls, 385k–511k input tokens, 2m21s–2m54s); `0.11.1` solved 2/2 (11 calls, 188k–189k input tokens, 1m20s–1m22s).
  - Medium task (4-file feature, tests, docs, independent review): `0.7.1` solved 1/2 (34 calls, 794k tokens, 5m17s); `0.11.1` solved 2/2 (21–27 calls, 416k–564k tokens, 3m22s–4m58s).
- **0.10.0 SDK & non-interactive trials (CLI 1.0.98 & 1.0.109):** verified `full` autonomy end-to-end, hard stops on missing ticket/credential, a guided plan checkpoint, saved workflow reuse in a later session, and `Decided for you:` reporting.
- **Historical Zilot 0.3.0 (2026-10-10, CLI 1.0.93–1.0.95 & app 1.1.28):** verified interactive plugin installation, single picker entry, follow-ups, custom routing and cancellation. Historical tag `v0.3.1` preserves the Zilot release unchanged; detailed earlier logs remain in Git history and `CHANGELOG.md`.

## Known limits

- Guardrails against runaway work are instruction contracts, not hard host enforcement.
- Live sessions on Copilot and Antigravity (including live PR/MR comment posting and browser screenshot capture) remain unverified for `1.0.0`.
- External coding sessions were retired after `0.10.0` (preserved at tag `v0.10.0`).
