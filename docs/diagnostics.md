# Production error diagnostics

Diagnostic release: `2026-10-23.d1-diagnostics.1`.

Every wrapped API response includes a fresh, server-generated `X-Fotojakt-Request-Id`. When the wrapper handles a thrown server error (500–599), it also includes this ID as `requestId` in the JSON body. Directly returned 5xx responses retain their existing body and carry the ID in the header. IDs are per request, never taken from incoming headers, cookies or accounts. Existing successful payloads, cookies and authorization checks are unchanged.

Unexpected failures emit one JSON application-log event, `fotojakt.request_failed`, with:

- Schema and diagnostic release, request ID, allowlisted route template and method, HTTP status, bounded duration.
- Static operation and, for D1 failures, the failing phase (`prepare`, `bind`, `first`, `all`, `run`, `raw`, `batch`, `exec`, `session` or `binding`). Request-local async context keeps parallel visitors separate.
- Allowlisted exception type/code and an optional fixed `reason` category, up to six numeric stack coordinates, and up to three allowlisted cause summaries. Use application-frame coordinates with the deployed build for this release; some coordinates belong to the Cloudflare runtime. The generic source label does not distinguish them. Original filenames, function names and exception messages are intentionally omitted.

Expected 400–499 rejections do not produce error events. A caught/recovered operation does not change the phase of later unrelated failures. Scheduled retention failures use the same schema, with route `scheduled` and operation `retention.scheduled`.

The application logger does not record URLs/query strings, bodies, headers, cookies, tokens, PINs/passwords, user IDs/names, SQL/bind values, photographs, filenames or arbitrary exception fields. Route IDs and invitation tokens are replaced with fixed templates. Values outside known code/type/method/operation sets are omitted or classified as unknown. It does not write an error table, send telemetry to another service, add a public debug endpoint or change log retention. Hosting-provider request metadata is separate from these application events.

## Investigating a failure

1. Find the `fotojakt.request_failed` event by response request ID and timestamp in the existing Sites worker logs.
2. Check diagnostic release, route, operation and database phase. Use the corresponding saved Sites source/build; the GitHub export may lag production.
3. Check exception code and cause. A code/classification is a diagnostic hint, not proof of a root cause.
4. Reproduce with synthetic data in the local test database. Do not trigger production writes, uploads, push jobs or deliberate failures for diagnostics.

## Verification

- `node --test tests/diagnostics.mjs`: redaction, unknown/hostile exceptions, bounded output, native D1 receiver/batch behavior, parallel request isolation, response compatibility and logger failures.
- `node tests/diagnostics-worker.mjs`: injected database error in an isolated built Worker; production is never fault-injected.
- `node node_modules/typescript/bin/tsc --noEmit` and the normal build/test suites.


## D1 categories and recovered maintenance

The optional `exception.reason` and individual `exception.causes[].reason` fields classify only fixed patterns within a bounded message prefix: missing table/column, binding mismatch, constraint, query limit, overload, storage reset, or lost network connection. Raw messages, table/column identifiers and bindings are never emitted. Unrecognized reasons are omitted. These categories are hints, not proof that a particular incident was transient or caused by schema drift. Older `D1_ERROR` events cannot be retroactively resolved by this change.

When explicitly optional maintenance is recovered, `reportRecoveredFailure` emits `fotojakt.maintenance_failed` with `recovered: true`, the original operation/database phase and the same redacted exception fields. It omits HTTP `status`, because the request may still succeed. This does not silently classify required moderation, permission checks or gameplay writes as optional. The logger does not retry operations or change response status, and logging failures never interrupt the request.
