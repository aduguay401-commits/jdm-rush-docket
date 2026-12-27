# Weekly Matches · Automatic housekeeping

Build spec addendum · December 26, 2026 · Planned for launch

Keep routine maintenance out of the sales dashboard. Run one scheduled nightly job. Adam receives an exception email only when intervention is needed. Do not contact customers or Marcus.

## December 27 implementation

The feature branch implements the conservative first release. It protects all dockets with recorded staff or customer activity and only processes untouched Exact Quotes. Archive and snapshot compaction happen together once the docket and all sent matches are at least 12 months old. Healthy run logs expire after 30 days. Photos exist in memory during sending. Gmail monitoring estimates message sizes with a separate warning threshold. See PIPELINE.md for activation, limits and recovery. Production remains unchanged.

## What to keep

| Data | Default behaviour |
| --- | --- |
| Branded email and listing photos | Generate for delivery. Release image buffers after sending. Do not archive duplicate HTML or photo files in Docket. |
| Weekly Match summaries | Keep the original prices, references and vehicle details for 12 months after sending. Compact older, unprotected snapshots. Preserve minimal delivery and reference records for reply routing and duplicate prevention. |
| Inactive nurturing leads | After 12 months without customer activity, archive eligible unconverted leads. Automated sends do not reset the clock. Treat permanent removal of customer data as a separate retention decision. |
| Temporary files | Discard after processing. Sweep abandoned files only in designated temporary locations after the owning job expires. |
| Routine technical logs | Expire after 30 days. Keep unresolved incident evidence and required audit records separate. |
| Consent, withdrawal, suppression and trial history | Preserve the minimum evidence needed to honour preferences, prevent repeat trials and avoid duplicate sends. |

Protect active conversations, live subscriptions, upcoming follow-ups, open enquiries, sales leads, orders, purchases, signed agreements, payment records, disputes and records on hold. Skip uncertain deliveries and ambiguous ownership. Never cascade from a lead to its history. An archived record still uses storage.

## Conversation drawer

Request detailed history only when opening a docket. Load older entries in pages. Show a compact sent summary with **View Matches**. Reconstruct the view from the original snapshot. Never substitute current pricing or photos from a different listing. Omit unavailable photos. After compaction, show the send date and a clear history-expired message. Route late enquiries to the correct docket and ask for details if the vehicle can no longer be verified.

## Safe operation

1. Start with a read-only report of counts, age ranges, protected records and estimated space reclaimable. Confirm the retention settings and review the first report before enabling removal. No recurring approval for routine runs within the approved scope.
2. Use small bounded batches and a single job lock. Recheck protection and last activity immediately before each change. Skip incomplete records. Stop on unexpected volume or missing safeguards. Retrying a batch must be safe.
3. Record aggregate results without message contents or contact details. Monitor database, file storage and Gmail capacity separately. Alert Adam on persistent failures, missed runs or approaching limits. Suppress repeated alerts until conditions change. Never delete Gmail threads automatically.
4. Verify recovery from backup and provide a single switch to disable changes while keeping monitoring active.

## Release checks

Use synthetic data to test records immediately before, at and after each cutoff. Verify a customer reply during cleanup protects the record. Test active and expired trials, multiple searches per customer, archived leads, held orders, missing photos, duplicate runs, interrupted batches and an old enquiry after compaction. Confirm opt-outs and trial limits still apply. Verify the board loads without fetching every historical campaign. Simulate storage alerts without sending real email.
