# Universum + Kühler: protected common management entry

## Accepted scope

Kilian selected the existing-detail-drawer variant and requested the actual end-to-end implementation with protection of historical submissions and other application areas. This authorizes implementation and isolated verification, not applying a production migration or changing real market records.

## Safety boundary

A direct FK rewrite would change the grouping key used by latest/once-per-market bonus calculations and could break cooler-unit ownership, campaign occurrences and draft resumes. Therefore this feature creates a reversible **management relationship** between one original Universum and one original Kühler record. It never rewrites their IDs, metadata or operational references.

Only the admin Märkte view groups the records. Existing GM work lists, campaign assignments, imports, IPP, bonus calculations, photo storage, answer exports, timekeeping and SM records continue using the original records and IDs. No broad canonical-ID substitution is introduced. A grouped profile lets an admin explicitly edit the original Universum or Kühler dataset through the existing revision-protected editor. Kühler creation/editing uses the actual original cooler-owner ID.

The management Excel export expands a grouped row back to its original dataset rows, retaining the existing identifier/import contract. Historical visit display reads both original IDs without changing, deduplicating or allocating the underlying submissions. Linking and unlinking can therefore be checked against byte-for-byte business-data snapshots and unchanged calculations.

## Invariants to verify

- Linking/unlinking writes only `market_management_links`, never a business record, question, answer, photo, tag, comment, physical unit, assignment, time entry, total or frozen snapshot.
- Submitted sessions retain market IDs, unit IDs, authors, timestamps, section/question snapshots and all attachment references.
- Active drafts keep their original IDs and normal save/resume/submit paths.
- Universum imports remain Flex-based and keep their conflicting-identity protections. No address-based automatic merge or silent identifier ownership transfer.
- Exactly one active link per member. No cycles, chains, self-links or multi-market unions. Only complementary original types are eligible.
- Read current market revisions under stable-order locks; stale previews reject without writing and preserve UI choices. An operation ID makes commit retries idempotent.
- Linking does not cancel, reassign, combine or complete campaign slots. Active overlapping plans are shown and remain independently actionable.
- A link can be ended with a revision guard, restoring the separate directory rows. The audit record cannot be erased/reopened/rewritten. FK RESTRICT protects related markets from destructive cascades; an active link protects member classification/soft deletion across all writers.
- All writes require an authenticated administrator. Existing customer page permissions govern read access. Direct anon/authenticated Data API access is revoked and RLS enabled.

## Release boundary

Migration created through Supabase CLI: `backend/supabase/migrations/20261130105728_gm_market_management_links.sql`. It is additive, creates no fixture/backfill and has not been applied to production. Existing production values and configuration are not used for development or verification.

## Consequences checked across the application

| Area | Behavior and protection |
| --- | --- |
| Admin Märkte | A single management row, original per-page controls and chosen right drawer. Either original name can be selected as the display name. General location/classification fields, IPP and frequency remain sourced from the Universum dataset; cooler identity/devices come from the original cooler dataset. Both original names and identities are available in the default-collapsed “Verknüpfte Einträge” disclosure at the bottom of the detail body, below the normal market/device information; unlink and its confirmation are inside this disclosure. Search and source filters find either member. |
| Editing | Two explicit original-member buttons. Each save uses that member's own ID and optimistic revision. Projected common rows are rejected by the page's save handler. Unsubmitted form changes are preserved when cancelling comparison; confirmation explicitly says that linking uses saved records and does not save pending edits. |
| History and photos | Read-only union of the two member IDs, paginated by timestamp and session ID. No date/author deduplication. Stored questionnaire names, answer/photo counts and original market IDs remain attached to each session. Single-market history also uses this server-backed read, including after unlinking; the previous local-storage fallback is only used when the new backend feature is unavailable. Legacy submitted sessions with no submission timestamp remain visible using a clearly labelled visit-start fallback; the missing timestamp stays null. A changed/ended link invalidates further pagination rather than mixing contexts. Photo objects/storage paths and tags are never written by this feature. |
| GM work lists and campaigns | `/markets`, assigned markets, target counts, repetitions, responsibilities and original operational IDs are unchanged. Linking does not resolve duplicate campaign obligations or migrate completion. Existing overlapping plans and open drafts are disclosed. |
| Drafts and answer reuse | Original session, market, section, unit, token and answer references are unchanged. Existing RED-month/quarter/module rules are unchanged; no global carryover or deduplication rule is introduced. |
| Bonuses and statistics | No canonical market-ID substitution. Latest/once-per-market grouping, source rules, personal targets, overrides, historical receipts and closed snapshots are preserved. Link/unlink tests re-evaluate a non-zero bonus result with the actual calculation module. No statistics SQL or configuration is changed. |
| Excel and imports | The management XLSX expands the common entry back into both original records. It does not invent a raw `both` row, move Coke/Flex ownership, or give the Universum record a second owner's number. Existing Flex-based Universum and physical-cooler import identity rules remain intact. |
| SM | Separate SM tables, identities, campaigns and submissions are untouched. |
| Deletion, classification and relocation | While linked, both members' type/address/postcode/city and soft-deletion state are guarded in the database, including writes outside this UI. Unlink first to change those fields. Ordinary authorized edits still work. Even an ended link retains its audit evidence and prevents hard-deleting either referenced original market; soft-deletion after unlink remains possible. |
| Concurrent edits and recovery | Complete saved-record fingerprint, stable ordered row locks, active-member unique indexes and idempotent operation UUID. Stale notes, types, locations or deletion invalidate commit with 409 before any link is written. UI retains name choice and offers a fresh comparison. Undo has its own revision check and retains audit evidence. |
| Access and rollout | Existing `/admin/markets` authentication and page-permission middleware still run first. Only full administrators can link/end; customer access cannot invoke these mutations. New table has RLS and no public/anon/authenticated grants. Without the additive migration, the list endpoint disables the feature and no link is created. |

This is a common **management view**, not a global operational/data merge. Different populated Coke identities and overlapping plans are explicitly shown rather than silently reconciled. Address similarity alone never links records.

## Verification (30 November 2026)

All execution used independent worktrees and disposable synthetic databases; no production environment was loaded and no production business query, mutation, migration or deployment was performed.

- 75 backend tests and 4 directory/export tests passed (79 total).
- Backend TypeScript build passed.
- Frontend TypeScript check passed. The optimized frontend build passed using an offline local font fixture. The ordinary build hit an existing Next Google font-loader URL parsing error; no application font/source changes were made to work around it.
- Backend regression command: `node --import ./node_modules/tsx/dist/loader.mjs --test tests/market-import-regressions.isolated.test.ts tests/gm-market-links.integration.test.ts tests/gm-market-classification.integration.test.ts src/market-identity.shared.test.ts src/gm-market-snapshot.shared.test.ts src/kuehler-reassignment.test.ts src/kuehler-repeat-visits.test.ts src/praemien-partial-sources.test.ts src/praemien-answer-persistence.test.ts`.
- Frontend projection/export regression command: `node --import ./backend/node_modules/tsx/dist/loader.mjs --test tests/market-management-links.test.ts`.
- Migration SQL actually executed in disposable PGlite PostgreSQL, with real foreign keys, active-member unique indexes, triggers, RLS and grants. Every public business table is compared before/after commit, retry and undo, including seeded questions, answers, comments, photos, tags, units, draft sessions, assignments, time entries/events, supplemental identity filters, a separate SM market, bonus settings/frozen results and historical receipts. Only the link/audit table may differ.
- Actual browser → authenticated API → disposable database: candidate selection, live counts, confirmation, commit, both original editors, physical-unit owner display, undo, duplicate-number entry point, cancellation preserving the failed form draft, paginated history, and saved data after reload. Two browser tabs verified an actual competing admin edit: old commit rejected, choice retained, refreshed commit preserved the competing name. Drawer inspected at 1280×720 and 390×700 with viewport restored afterward.
- Real browser XLSX downloaded and parsed: the 3-row common directory exported 4 distinct original market IDs, one original owner of the fixture Coke number, one owner of its Flex number, and the competing admin's newer original name.

PGlite has one database connection. Stable row-lock ordering and concurrent membership exclusion are implemented and reviewed, but this does not claim a multi-connection PostgreSQL load/stress test. The two-tab test covers optimistic concurrency with actual persisted competing edits. No production verification is claimed.

## Local preview

- Frontend: `http://127.0.0.1:3037/admin/maerkte` from `/tmp/spark-market-links-preview`.
- Backend: `tests/gm-market-links-preview.ts` on 4037, using the actual market routers and the disposable migration fixture. It never launches the normal application entry point or scheduled jobs.
- The preview-only root auth bootstrap, local font, root redirect, outbound-request restriction/CSP and ancillary endpoint stubs live in the temporary preview copy/server; they are absent from production application routes/configuration. Restarting the fixture server resets all synthetic data.

To release later: review/apply only the named additive migration with explicit authorization, deploy the backend before the frontend, and perform no automated production-data verification. No real markets have been selected for linking by the agent.
