# Change review

Use when: the user wants a pull request or merge request reviewed with a small evidence pack, and optionally wants approved parts posted as a comment.

You own the findings and evidence pack. Keep them concrete, brief and grounded: point to exact lines for defects and unneeded code, separate verified evidence from gaps, and never modify repository files or post anything until the user approves what to post.

## Steps

1. Locate the pull request or merge request and fetch its metadata, CI/check status and diff via connected host/MCP tools first, falling back to `gh`/`glab` or local `git diff <target>...<source>`. On large diffs, triage changed files first and read high-risk paths selectively (Article 10).
2. Read the description and any linked issue or ticket via available integrations for intent and acceptance criteria (`scout`), recording any linked issue you cannot access.
3. Review the diff against that intent and repository conventions for defects, regressions and AI-isms/unnecessary code (`review`, Article 1).
4. Verify each candidate finding against surrounding callers, types and tests; keep real edge cases and required boundary checks, and drop unsupported nits (Article 6).
5. Assemble a small, modular in-chat evidence pack using the four labeled sections below so the user can approve all or any subset (omit **Risk & Scope Notes** when empty; keep it concise with no raw logs, full diffs or private memory).
6. Post approved parts only after explicit user approval: on the initial review pass, mark this step `n/a: awaiting user approval` and never post automatically (even when this SOP is named or under `full` autonomy). When the user approves all or part in a follow-up, check for prior review comments on re-reviews (Article 4), post only the approved items in plain Markdown (one top-level comment by default; inline comments only if explicitly requested and supported) via connected host/MCP tools first or `gh`/`glab` under host permissions, and return the comment link plus what was included vs. omitted.

## Evidence pack format

```markdown
### Summary & Verdict
- **Change:** <PR/MR ref & title> (<source> -> <target>)
- **Intent:** <one-line intent from description/linked issue>
- **Verdict:** <Approve | Comment | Request changes> — <one-line summary>
- **Coverage:** <files reviewed vs. triaged>

### Findings
- **F1 (`high|medium|low`) — `<path>:<line>`:** <impact or why unneeded>. *Evidence:* <observed vs. inferred>. *Fix:* <smallest change or removal>.
(or `No material findings.`)

### Verification & Coverage
- **CI checks:** <fetched check status, or unavailable>
- **Inspected:** <callers, tests or read-only checks verified>
- **Linked issues:** <verified IDs or inaccessible links>
- **Unverified gaps:** <what was not run or could not be checked>

### Risk & Scope Notes
- <material risk or out-of-scope note; omit section if empty>
```

## Done when

- The evidence pack states verdict, review coverage, CI/caller/test evidence, linked-issue status and unverified gaps.
- Every numbered finding (`F1`, `F2`, ...) names a file and line, separates observed evidence from inference, explains impact or why the code is unneeded, and gives the smallest fix, removal or simplification.
- No repository file was modified, and nothing was posted to the pull request or merge request without explicit user approval of the exact items to post.

## Reply

Present the small evidence pack directly (Summary & Verdict first, then numbered Findings `F1`..`Fn` or `No material findings`, Verification & Coverage, and Risk & Scope Notes if any). For a PR/MR, offer under **Next steps** to post all or selected parts as a comment (e.g. `"post all"` or `"post Summary, F1, and Verification"`), plus up to two other concrete next steps.
