---
name: graphql
description: "Implement, plan or review GraphQL schema, operation and resolver changes, including client compatibility, authorization and data loading. Use when repository evidence connects the requested behavior to GraphQL, even when the user describes only a business outcome."
---

# GraphQL contracts

Your agent profile controls identity, tools, model and delegation; loading this skill grants no authority. Follow the repository's existing code-first or schema-first approach, client library, error conventions and code generation; never add GraphQL where the project does not use it.

## Establish the contract

Find the authoritative schema, generator path, operations/fragments, resolver ownership and deployed consumers. Identify affected clients before editing.

## Implement cleanly

- **Compatibility:** check input/output nullability, list vs. item nullability, defaults, enum/union evolution, pagination and deprecation against deployed consumers (a schema diff alone is not compatibility proof).
- **Authorization:** trace object, field and tenant checks through the business layer—a hidden UI control or unrequested field is never an authorization boundary.
- **Data loading:** reuse existing batching/loaders scoped to the request and auth context; measure backend query counts where nested fields risk N+1 calls.
- **Generated artifacts:** run the project's generator and inspect its diff rather than hand-editing generated types.

## Verify what changed

Exercise affected operations against the real schema and fixtures:

- **Schema/input:** run schema compatibility and operation validation checks.
- **Nulls/errors:** test real failure paths (a non-null field error can null out its parent).
- **Authorization:** test allowed and denied callers across object/tenant boundaries without weakening access.
- **Loading & mutations:** check batching/N+1 counts, cursor ordering and retry safety where relevant.
