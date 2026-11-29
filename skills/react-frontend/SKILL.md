---
name: react-frontend
description: Implement, repair, or review a scoped React UI slice using the repository's existing components, design tokens, data contracts, and checks. Use for React interaction, rendering, accessibility, and frontend integration work.
---

# React Frontend

Your agent profile controls identity, tools, model and delegation; loading this skill grants no authority. Deliver the assigned React slice while preserving the repository's existing framework, component system, styling, routing and data-client conventions.

## Establish the seam

- Check the installed React/framework version, package scripts, analogous screens and actual component imports before writing UI.
- Reuse existing design-system components and semantic tokens; if absent, report the gap rather than inventing a design system, palette or component library.
- Inspect real API/client contracts (for GraphQL, use existing schemas, operations or generated types—never invent fields or treat hidden UI controls as server authorization).

## Implement cleanly

- Preserve accessible labels, keyboard interaction, focus management and required themes/viewports.
- Handle loading, empty, failure and success states with clear copy; keep form input across recoverable failures where the flow expects it.
- Use the established data client for fetching, cache invalidation and mutations, guarding against stale responses, cancellation and repeated actions where applicable.
- Keep public component compatibility unless asked to change it. Avoid speculative memoization or optimizations without an observed bottleneck.
- For review-only work, return material findings with locations and user impact without manufacturing objections.

## Verify

Run applicable repository checks and focused behavior/regression tests (avoid tests that merely mirror implementation). Inspect rendered UI, themes and keyboard/focus behavior when a browser tool is available; report unavailable browser or assistive-technology checks rather than claiming they passed.
