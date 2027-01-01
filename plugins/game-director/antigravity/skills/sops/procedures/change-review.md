# Change review

Use when: the user wants a pull request or merge request reviewed with a crisp, scannable evidence pack, and optionally wants approved parts posted as a comment.

You own the findings and evidence pack. Write like a senior engineer reviewing a teammate's PR: lead with the verdict, give each finding a short behavioral headline and indented `Why`/`Basis`/`Fix` bullets, explain engineering rationale in plain language without leaking bare internal `(Article N)` citations into the review or posted comments, separate observed facts from inference, and never modify repository files or post anything until the user explicitly approves what to post.

## Steps

1. Locate the pull request or merge request and fetch its metadata (including `head` SHA), CI/check status and diff via connected host/MCP tools first, falling back to `gh`/`glab` or local `git diff <target>...<source>`. On large diffs, triage changed files first and read high-risk paths selectively (Article 10).
2. Read the description and any linked issue or ticket via available integrations for intent and acceptance criteria (load `scout` only if fetching an external tracker or memory), recording any linked issue you cannot access.
3. Review the diff against that intent and repository conventions for behavioral defects, regressions and unneeded wrappers or AI-isms (`review`, Article 1).
4. Verify each candidate finding against surrounding callers, types and tests; keep real edge cases and required boundary guards, drop unsupported nits, and group repeated occurrences of the same root pattern across multiple lines or files under one `Fn` finding rather than cloning duplicate bullets (Article 6).
5. Assemble a crisp, scannable in-chat evidence pack using the modular format below so the user can approve all or any subset: lead `### Summary & Verdict` with the verdict on line 1 (no duplicated coverage bullet), order `### Findings` monotonically from `high` to `medium` to `low, non-blocking` with short behavioral headlines (`<=110` characters including `path:line`) and indented `Why`/`Basis`/`Fix` sub-bullets (avoid single-line walls of text; allow an optional `<=5`-line code snippet only when clearer than prose; express rationale in plain English with no bare internal `Article N` tags), keep `### Verification & Coverage` to three compact bullets, omit `### Risk & Scope Notes` when empty, and exclude raw logs, full diffs and private memory.
6. Post approved parts only after explicit user approval: on the initial review pass, mark this step `n/a: awaiting user approval` and never post automatically (even when this SOP is named or under `full` autonomy). When the user approves all or part in a follow-up (e.g. `"post all"` or `"post Summary, F1, and Verification"`), first verify the PR/MR `head` SHA has not drifted since Step 1 (if it moved, pause and report the drift before posting), check prior PR/MR comments on re-reviews to update or explicitly supersede an earlier review comment rather than stacking duplicates (Article 4), post only the approved items in natural teammate-facing Markdown (one top-level comment by default; inline comments only if explicitly requested and supported) via connected host/MCP tools first or `gh`/`glab` under host permissions, and return the comment link plus what was included vs. omitted.

## Evidence pack format

```markdown
### Summary & Verdict
**<Approve | Comment | Request changes>** — <one-sentence plain-English takeaway>

- **Change:** <PR/MR ref & title> (`<source>` -> `<target>`)
- **Intent:** <one-line intent from description or linked issue>

### Findings
1. **F1 [<high|medium> | low, non-blocking] — <short <=10-word plain-English behavioral headline>** (`<path>:<line>`)
   - **Why:** <concrete runtime, user, or maintenance impact — or why unneeded>
   - **Basis:** <observed code/caller/test evidence vs. explicit inference>
   - **Fix:** <smallest change or removal; optional <=5-line snippet when clearer than prose>
(or `No material findings.`)

### Verification & Coverage
- **Coverage:** <files reviewed vs. triaged, plus inspected callers, tests or read-only checks>
- **CI & tickets:** <fetched CI status and verified/inaccessible linked issues; omit empty sub-items>
- **Gaps:** <what was not run or could not be verified; on initial PR/MR passes explicitly note `Comment not posted — awaiting user approval`>

### Risk & Scope Notes
- <material risk or out-of-scope note; omit section if empty>
```

## Done when

- `### Summary & Verdict` leads with the verdict on line 1 followed only by `Change` and `Intent` (with file coverage consolidated in `### Verification & Coverage`).
- `### Findings` is ordered monotonically (`high` -> `medium` -> `low, non-blocking`) with `F1`..`Fn` short behavioral headlines (`<path>:<line>`), indented `Why`/`Basis`/`Fix` sub-bullets, repeated patterns grouped under one `Fn` ID, observed evidence separated from inference, and plain-English rationale free of bare internal `Article N` tags (or `No material findings.`).
- `### Verification & Coverage` concisely covers file coverage, CI/linked-issue status, and unverified gaps, omitting `### Risk & Scope Notes` when empty.
- No repository file was modified, no duplicate summary artifact file was written, and nothing was posted to the pull request or merge request without explicit user approval of the exact items to post.

## Reply

Present the scannable evidence pack directly in chat without writing a separate summary artifact file (`### Summary & Verdict` first, then `### Findings`, `### Verification & Coverage`, and `### Risk & Scope Notes` if any). For an initial PR/MR review, explicitly state in chat that no comment was posted and posting is awaiting user approval (e.g. `Comment not posted — awaiting user approval`), then offer under **Next steps** to post all or selected parts as a comment (e.g. `"post all"` or `"post Summary, F1, and Verification"`), plus up to two other concrete follow-ups.
