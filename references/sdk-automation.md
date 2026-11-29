# Automating Concierge with the Copilot SDK

Unattended automation (a cloud agent or job runner) is a [GitHub Copilot SDK](https://github.com/github/copilot-sdk) client that loads this plugin and selects `copilot-concierge:concierge`. Concierge adds no service, daemon or task runner of its own.

## Session setup

| Concern | Client configuration |
| --- | --- |
| Plugin | Install `copilot-concierge@copilot-concierge` for the service account or pass a checkout in `pluginDirectories`. |
| Working directory | Set `workingDirectory` to the assigned checkout so project config, knowledge and `.github/skills/` load from it. |
| Agent | Select `copilot-concierge:concierge` (`agent` option or `session.rpc.agent.select`). |
| Model | Use `auto` (Copilot Fusion on CLI 1.0.104+; avoid the `fusion` alias in SDK `createSession`). Note that a sub-agent on `auto` was not Fusion-routed in earlier 0.10.0 trials. |
| Questions | Omit `onUserInputRequest` so `ask_user` is disabled. |
| Permissions | Approve only required tool calls in `onPermissionRequest`; Concierge never requests a permission bypass. |

## Choosing autonomy and plan approval

State both directly in the prompt—your words outrank configuration files and need no extra tool calls:

> Use full autonomy: decide ordinary questions yourself and don't ask me. Proceed without plan approval. Fix the failing basket test and run `npm test`. Do not commit.

Alternatively, configure `{"autonomy": "full", "planApproval": "auto"}` in the checkout's `.copilot-concierge/config.json` (see [configuration](configuration.md)). `full` never overrides `planApproval: "ask"`.

## Waiting for the result

Listen to root `assistant.message` events (`!event.agentId`) and watch for the final nonblank line `CONCIERGE-RESULT: <done|blocked|cancelled|needs_approval> <objective-id>` (or `CONCIERGE-RESULT: done answered` for direct answers in unattended runs), paired with your own wall-clock deadline:

```typescript
const RESULT = /^CONCIERGE-RESULT: (done|blocked|cancelled|needs_approval) (\S+)$/;
const result = new Promise<string>(resolve => {
  session.on("assistant.message", event => {
    if (event.agentId) return;
    const last = event.data.content.trim().split("\n").at(-1) ?? "";
    const match = RESULT.exec(last.trim());
    if (match) resolve(match[1]);
  });
});
await session.send({ prompt: task });
const status = await Promise.race([result, deadline]);
```

- `done` indicates verified completion (with any assumptions listed under `Decided for you:`).
- `blocked`, `cancelled` and `needs_approval` require human/client follow-up; send `"Approve"`, `"Change something: ..."` or `"Cancel"` as a follow-up message to the same session.
- To abort, call `session.abort()` and disconnect; inspect the checkout before retrying because cancellation does not roll back edits.
- Copilot's `--max-ai-credits` is a soft per-response limit, so enforce a wall-clock timeout and account budget in the client.

## Running an SOP

Name an SOP alongside autonomy in the prompt (for example `"Run the release SOP for version 2.4.0. Full autonomy: do not ask me anything."`). See [skills/sops/SKILL.md](../skills/sops/SKILL.md).

## Verification note

Three live SDK trials ran release `0.10.0` (earlier three-tier layout) on `@github/copilot-sdk` 1.0.31 / CLI 1.0.98–1.0.109 and completed small tasks cleanly with `CONCIERGE-RESULT: done`. The current two-agent layout has passed static checks only; see [runtime verification](runtime-verification.md).
