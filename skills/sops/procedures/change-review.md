# Change review

Use when: the user wants a pull request or merge request reviewed, and asked for no change to it.

You own the findings. Keep them concrete and grounded: point to exact lines for defects and for unneeded code to remove or simplify.

## Steps

1. Identify the pull request or merge request: its link or number, source and target branches, and the diff to review.
2. Read its description and check any linked issue or ticket using available tools or MCP integrations for intended behavior and acceptance criteria (`scout`). Record each linked issue you cannot open.
3. Review the diff against that intent and the repository's conventions for correctness, security and compatibility defects (`review`).
4. Look for AI isms: extra validation gates, checks or fallbacks for inputs that cannot occur, code for problems that are not there, wrappers, flags or options nothing uses, and comments restating the code (Article 1).
5. Support each finding with relevant callers, types, tests or requirements showing why the defect matters or why the code is unnecessary. Keep required validation and real edge cases; drop unsupported findings.

## Done when

- Every finding names a file and line, explains its impact or why the code is unneeded, and says what to fix, remove or simplify.
- Each linked issue or ticket was read via available tools, or the report names it as inaccessible.
- No file was changed and nothing was posted to the pull request or merge request.

## Reply

A one-line verdict first. Then the findings, most important first, each with its location; linked issues you could not open; and at most three suggestions.
