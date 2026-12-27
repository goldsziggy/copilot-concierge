# Unattended automation (Copilot SDK & Antigravity CLI)

Unattended automation (a cloud agent or job runner) drives the Concierge plugin directly through the [GitHub Copilot SDK](https://github.com/github/copilot-sdk) or headless CLI (`copilot -p` / `agy -p --agent concierge`). Concierge adds no service, daemon or task runner of its own.

## Copilot SDK session setup

| Concern | Client configuration |
| --- | --- |
| Plugin | Install `copilot-concierge@copilot-concierge` for the service account or pass a checkout in `pluginDirectories`. |
| Working directory | Set `workingDirectory` to the assigned checkout so project config, knowledge and `.github/skills/` load from it. |
| Agent | Select `copilot-concierge:concierge` (`agent` option or `session.rpc.agent.select`). |
| Model | Use `auto` (Copilot Fusion on CLI 1.0.104+; avoid the `fusion` alias in SDK `createSession`). Because Concierge runs directly as the root agent in `1.0.0`, Fusion routes execution natively. |
| Questions | Omit `onUserInputRequest` so `ask_user` is disabled. |
| Permissions | Approve only required tool calls in `onPermissionRequest`; Concierge never requests a permission bypass. |

## Choosing autonomy and plan approval

State both directly in the prompt—your words outrank configuration files and skip unnecessary config reads:

> Use full autonomy: decide ordinary questions yourself and don't ask me. Proceed without plan approval. Fix the failing basket test and run `npm test`. Do not commit.

Alternatively, configure `{"autonomy": "full", "planApproval": "auto"}` in the checkout's `.copilot-concierge/config.json` (see [configuration](configuration.md)). `full` never overrides `planApproval: "ask"`.

## Running and inspecting the result

Because Concierge executes directly in a single session without background front-to-worker relays, wait for the turn to complete with your own wall-clock deadline and inspect the final response and generated Markdown summary artifact (containing **Changes**, **Proof**, **Decided for you**, and **Gaps & uncertainty**):

```typescript
const response = await Promise.race([
  session.sendAndWait({ prompt: task }),
  deadline,
]);
```

- On Antigravity CLI, run headless with `agy -p --agent concierge --print-timeout 10m "<prompt>"`.
- For long multi-phase unattended runs, you can also ask Concierge to maintain an untracked `decisions.tsv` (`ts`, `phase`, `decision`, `why`, `evidence`, `result`) in the proof directory alongside `summary.md` for quick post-run auditing.
- To abort an SDK run, call `session.abort()` and disconnect; inspect the checkout before retrying because cancellation does not roll back edits.
- Copilot's `--max-ai-credits` is a soft per-response limit, so enforce a wall-clock timeout and account budget in the client.

## Running an SOP

Name an SOP alongside autonomy in the prompt (for example `"Run the release SOP for version 2.4.0. Full autonomy: do not ask me anything."`). See [skills/sops/SKILL.md](../skills/sops/SKILL.md).

## Verification note

Historical live Copilot SDK trials ran release `0.10.0` (earlier three-tier layout) on `@github/copilot-sdk` 1.0.31 / CLI 1.0.98–1.0.109. On `1.1.2`, headless Antigravity CLI (`agy -p`) passed the `npm run eval:live` suite, while live GitHub Copilot CLI/SDK runs remain unverified; see [runtime verification](runtime-verification.md).
