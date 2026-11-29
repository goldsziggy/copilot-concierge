---
name: node-backend
description: "Implement, plan or review Node.js service and runtime behavior, including I/O, cancellation, errors, authorization and focused tests. Use for backend work in an existing Node.js repository or a specifically assigned native adapter."
---

# Node.js backend

Your agent profile controls identity, tools, model and delegation; loading this skill grants no authority. Work within the repository's runtime version, module format, package manager and service conventions.

## Ground the work

Trace the real entry point through validation, authorization, business logic and persistence or external I/O. Follow existing error, logging, timeout and cancellation patterns.

## Implement at the existing seam

- **Trust boundaries:** validate untrusted inputs at entry, enforce authorization in the responsible service (validation is not authorization), use parameterized data access and pass command arguments without shell interpolation. Keep secrets out of logs and errors.
- **Async and lifecycle:** await owned work, preserve error causes, propagate deadlines/cancellation where supported and release owned streams, timers and processes. Cancellation is not rollback—inspect uncertain effects before retrying non-idempotent work.
- **Concurrency and retries:** preserve transaction and idempotency guarantees; bound retries to known transient failures and safe operations without adding a generic retry layer.
- **Native plugin adapters:** bind only the demonstrated host gap; never build a model loop, scheduler, task database or semantic approval service.

## Verify what changed

Pick only the checks that match the boundary you changed:

- **Input/auth:** invalid, missing and boundary inputs; allowed and denied access at the responsible layer.
- **State/I/O:** before/after state, failure cleanup/rollback, duplicate or concurrent requests, timeout/error mapping with stubs at the external boundary (never live mutations).
- **Cancellation/processes:** abort reaches owned work, cleanup completes, late callbacks do not report success.
- **Paths/commands:** untrusted paths and URLs contained; no shell interpolation.

Run existing type, lint and focused regression tests; report checks needing unavailable services instead of fabricating a pass.
