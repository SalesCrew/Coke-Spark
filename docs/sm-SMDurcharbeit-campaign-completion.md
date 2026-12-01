# SM Durcharbeit: campaign completion, 2026-12-01

The November–December incident came from a monthly status projection, not deleted answers. Publishing already creates one target per campaign membership and calendar month. Previously `completed` considered only submissions attached to the selected monthly target.

## Current rule and boundaries

- Completion is derived from the first currently valid submitted questionnaire for the **same campaign membership**, with exact campaign, original market, target, visit, author and owner-membership joins. No matching by name, employee, date overlap or a different campaign.
- Source period must be no later than the selected period, and submission must precede the end of that month in Europe/Vienna. A later completion never backdates an earlier month's display.
- Draft, cancelled, invalidated, deleted, noncurrent, missing-timestamp or inconsistent records cannot prove completion. A reviewed withdrawal automatically falls back to another valid proof; without one the market is open again.
- This is a read projection, not a stored latch. Existing historical completions become visible immediately without migration or data backfill. No database rows, constraints or triggers need modification. Rollback is a code rollback, with no inverse data migration.
- `completed` and `campaignCompletion` describe campaign coverage as of the selected month. The proof retains its original target, visit, submission, author and timestamp.
- `completedThisMonth`, latest submission/visit, draft, monthly `completedAt`, visit count, answers, photos and actual/travel time remain month-local. Prior-month IDs are **never** installed into another target's cached latest or follow-up basis.
- Optional further visits remain possible. The UI sends the month-local completion flag for follow-up confirmation; prior-month completion starts the unchanged fresh monthly questionnaire. Existing drafts still resume normally. Same-month answer/photo reuse and version pinning are unchanged.
- Completion does not confer access to another author's receipt. Ownership, pause/archive/expiry, current-month availability, role checks and planning edits keep their existing rules.

## Consumers

The central target projection feeds SM Home, the employee market list and preview, admin campaign targets and monthly reports. Coverage counts one required membership per selected campaign/month, regardless of how many physical visits occurred. Report/Excel wording explicitly identifies this as campaign coverage; **do not sum coverage across months**. Physical visits, answers, original uploads and time remain solely in their original monthly report, never copied into another one. Excel keeps monthly receipt fields and adds separate campaign proof fields.

Questionnaire updates, monthly answer carry-over, campaign planning, legacy dated Einsätze, GM flows and SIMPL status changes are outside this change.

## Verification

`backend/tests/SMDurcharbeit-completion-fixture.ts` reproduces November → December through actual authenticated routes using synthetic markets, questionnaires, visits, photo storage and a disposable database. It imports no production application entry point, dotenv or cloud connection.

Focused integration coverage includes: exact market identity and same-name isolation; a different campaign; valid original photos; prior/closed-month drafts; invalidation and cancellation; repeatable read-only projections with complete before/after graph equality; owner changes and receipt authorization; admin/employee counts; empty optional new-month visits; retries and native parallel starts; same-month follow-ups; withdrawal fallback; and no time/photo/answer duplication in reports.

Native PostgreSQL is provisioned in a private marked temporary directory and accepted only through `SMDURCHARBEIT_SYNTHETIC_PG_SOCKET_DIR`. Existing native concurrency, transition, pause, roster edit, report and maximum 5,000-market roster suites also cover unchanged execution and planning rules. Frontend tests cover navigation/progress, prior-month completion, existing draft priority, receipt ownership and serialized Excel exports. Both production builds compile locally without production environment files.

Browser verification uses a separate source copy on 3037 and the disposable fixture on 4037: SM list and Home retain completed coverage, a fresh optional visit opens with empty answers, its saved draft resumes, and admin December coverage shows completion while physical visits/minutes remain zero. Synthetic auth/bootstrap routes exist only in the temporary preview, never in the released frontend.

Baseline note: the older all-in-one monthly integration suite has two unrelated failures on both unchanged master and this branch at the current date (dated profile count and paused-draft cancellation setup). These were reproduced independently against a clean archived master and are not changed here. A native owner-edit run had one transient HTTP socket reset; the isolated rerun is recorded separately in the release evidence.

## Production evidence and authorization

The user explicitly authorized narrow read-only production discovery and any necessary careful correction of this incident, while excluding general production tests and other changes. Actual discovery found two active campaigns spanning November and December. The initial preview proved 352 additional December markets from original same-campaign November submissions, including both reported Seiersberg markets. No inconsistent evidence was found. All original IDs and per-market before/proof/after records are retained in a **private project-context release artifact**, separate from source and test fixtures. Counts are a point-in-time snapshot; normal visits/reviews may change the live projection.

No production business-data write or migration is needed. Deployment identifiers and the final narrow read-only verification belong in the private release record.
