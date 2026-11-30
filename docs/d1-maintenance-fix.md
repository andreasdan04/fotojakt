# D1 maintenance resilience (2026-10-23)

Based on production source v119 (`c306795a653ef12ad4005b2c74ac40bb57f0069e`).

## Confirmed behavior and scope

The 2026-10-22 23:28:47.866 UTC `/api/hunt` GET failed during `hunt.word_descriptions`, phase `all`, with D1_ERROR. The previous diagnostic format does not establish whether the underlying cause was a missing schema item, quota/limit, temporary D1 failure or another database problem. No schema migration or production-data edit is justified by that event alone.

The code did establish an avoidable coupling: optional word-description enrichment ran before the response and any failure aborted the entire hunt view. The fix lets this optional GET enrichment fail without replacing or resetting existing hunt data. It logs a correlated `fotojakt.maintenance_failed` event, not a false HTTP500 event. Existing descriptions remain available. Explicit start/update paths and scheduled work retain their original error behavior.

Required report settlement is deliberately **not** skipped: its failure still blocks the response so stale moderation or points cannot be presented as successfully settled. The previous `hunt.reports` D1 failure therefore remains an unresolved underlying incident. New safe error categories distinguish known schema, binding, constraint, query-limit, overload, reset and connection-loss messages without recording raw errors, SQL, IDs or values.

No broad D1 write retry was added. Cloudflare already retries eligible read-only queries; a generic D1_ERROR does not prove a transient or safely replayable write. Reference: https://developers.cloudflare.com/d1/best-practices/retry-queries/

## Verification

- `node --test tests/diagnostics.mjs tests/optional-hunt-maintenance.mjs`
- `node node_modules/typescript/bin/tsc --noEmit`
- Normal production build, then isolated Miniflare suites `tests/diagnostics-worker.mjs`, `tests/word-descriptions.mjs`, `tests/photo-reports.mjs`, `tests/system.mjs`.

All data and injected errors used by these tests are synthetic. No production push tick, uploads, member changes or deliberate database failures are used. Local passing tests do not prove the historical D1 fault has stopped in production.
