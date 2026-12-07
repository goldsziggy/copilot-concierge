# Change review

Use when: the user wants a pull request or merge request reviewed, and asked for no change to it.

You own the findings. Keep them concrete and grounded: point to exact lines for defects and for unneeded code to remove or simplify.

## Steps

1. Locate the pull request or merge request and fetch its metadata and diff via connected host/MCP tools first, falling back to `gh`/`glab` or local `git diff <target>...<source>`. On large diffs, triage changed files first and read high-risk paths selectively (Article 10).
2. Read the description and any linked issue or ticket via available integrations for intent and acceptance criteria (`scout`), recording any linked issue you cannot access.
3. Review the diff against that intent and repository conventions for defects, regressions and AI-isms/unnecessary code (`review`, Article 1).
4. Verify each candidate finding against surrounding callers, types and tests; keep real edge cases and required boundary checks, and drop unsupported nits.

## Done when

- Every finding names a file and line, explains its impact or why the code is unneeded, and gives the smallest fix, removal or simplification.
- Linked issues or tickets were checked via available tools or listed as inaccessible.
- No repository file was modified and nothing was posted to the pull request or merge request.

## Reply

One-line verdict first. Then prioritized findings with file/line locations; any inaccessible linked issues; and up to three suggestions.
