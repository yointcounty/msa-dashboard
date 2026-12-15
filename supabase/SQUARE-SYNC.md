# MSA Square credit synchronization

The production Supabase job `msa-square-credit-sync` runs once daily at 11:00 UTC (6:00 AM Miami standard time, 7:00 AM during daylight saving time). It runs without a browser, using encrypted Square OAuth credentials in Supabase Vault. The portal checks its saved credit summary every minute while visible; these screen checks do not contact Square. Existing design, profiles, progress and media are unchanged.

## Coverage and limitations

- Recognized paid private-session items grant their explicit catalog quantities (one, two or four credits). Dollar amounts are never converted to credits.
- Purchases are deduplicated by Square order ID, including invoice/payment overlap. Existing paid orders and installment deposits are opening-history anchors, not fresh grants. Cathy/Oliver's existing 15-credit installment agreement is preserved.
- Supported one-time private appointments reserve one funded credit; completion does not charge it a second time. Seller/customer cancellation and declined bookings use zero credits. A previously counted cancellation restores its credit. Unknown services, group memberships, multi-service bookings and unfunded appointments are not guessed.
- Square's public Bookings API excludes recurring appointments. Existing recurring holds are retained, not treated as missing/canceled/completed. Recurring schedule changes still need coach review. This is NOT full recurring-appointment automation.
- The six previously reconciled families are explicitly mapped. New customer/skater associations require a verified mapping. Zane's existing unverified balance is preserved and automatic adjustments remain disabled until a confirmed opening balance is recorded and mapped.
- A head-coach manual balance change pauses automated writes for that skater rather than overwriting the correction. Re-anchoring requires reconciling source appointments and the corrected opening balance; do not just reset the version counter.
- Refunds and nonstandard packages need review. No tuition is automatically removed for an optional fee refund. A cancellation policy is independent of invoice refunds.

## Operations

Credentials, account mappings, booking sources, opening order IDs and run history are private. Families can read only their own credit summary/status; only the head coach can read the review queue. No client can invoke the server connection/job/ledger RPCs.

The `msa-square-sync` function authenticates the internal scheduler using a random Vault-held secret and rejects other callers. OAuth callbacks validate an expiring single-use state and PKCE verifier. Access/refresh tokens never go to the browser or repository. Refresh tokens rotate automatically when the access token has under seven days remaining. Revocation or prolonged outages can still require reconnecting.

Successful runs update `session_credit_sync_status`; unchanged balances do not generate redundant history revisions. The interface warns when the last check is over 36 hours old. Detailed failures are retained in `private.msa_square_sync_runs`. No browser sign-in automation is used. The connection is read-only and cannot create customer charges.

## Session dates shown in the portal

`session_credit_activity` is a display-only record of verified credit usage and reservations. The card shows latest usage in the current Miami calendar month, and confirmed reservations from now through the same date three calendar months ahead. Lists are scrollable. Canceled records never appear in either list.

Existing reviewed dates are backfilled from the saved reconciliation notes, without changing balances. Coach-confirmed recurring dates show a confirmation date and remain snapshots until reviewed again; they are not automatically marked used merely because a weekly date passed. New supported Square records update with the daily reconciliation. No unpurchased or indefinite weekly occurrences are invented. Missing history is labeled as unrecorded, not treated as proof of zero usage.

Run the calculation tests from the repository root:

    node supabase/functions/msa-square-sync/square-credit-core.test.cjs

The Edge Functions are deployed separately from Next.js. The checked-in SQL files document the hosted migrations; do not rerun bootstrap SQL blindly against a populated database. Deploy functions using the authenticated Supabase management tool or CLI; never commit credentials.

Square limitation: https://developer.squareup.com/docs/cli/command-reference

