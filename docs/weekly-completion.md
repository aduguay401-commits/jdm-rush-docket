# Weekly Matches release handoff · December 27, 2026

## Current position

The free trial foundation and private inventory connection were deployed with campaign controls off. The previous six migrations and host verification are complete. A fresh stock collection is running. The user service jdm-weekly-validation waits for completion, then tests combined results without emailing anyone. Check its result before enabling delivery. Partial stock, unknown results or a stale export cannot establish a successful match.

This change set is pre-release. No new production migration, campaign, charge, staff notification or SMS switch was applied. No customer list or credentials travel with the code.

## Release sequence

1. Review the [free release checklist](weekly-release.md) and preserve the active search, current consent records, suppressions, reply mappings and staff logins. Back up and verify the current database again before any production changes. Reconcile migration history first. Apply only missing scripts. The nine new 20261228 SQL files run in timestamp order, from premium through weekly_invitation. Do not blindly apply older unrelated migrations.
2. Deploy Docket with the example switches disabled. Verify signed-out rejection, both staff roles, source redaction, existing email and WhatsApp intake, a human takeover, and account isolation. A verified account is required for personal Garage data. The quote and trial paths remain accessible without a Garage account. Keep purchase credit invoicing off until purchase agreement and deposit controls have passed their own release review.
3. Deploy relay revision 20ec6e3 during an idle window. The optional WEEKLY_ENQUIRY_RECHECK_ENABLED setting gives inbound email and WhatsApp enquiries a longer stock check. SMS and normal ownership checks retain their short deadline. Unknown availability must stay unconfirmed. Never restart Rush on a docket taken over by staff.
4. Verify a controlled inbox with the [provider checklist](weekly-provider.md) and [worker procedure](weekly-worker.md). Test delivery, delayed receipts, duplicate callbacks, bounces, complaints and unsubscribe. Select one worker. Dry runs do not send. No automatic retry of an uncertain delivery. Check the customer view and agent responses for supplier information, including links and images.
5. Enable the free offer only after confirming the schedule, consent wording and photo permissions. Check a complete three-week cycle on controlled data. Verify section-specific Enquire and Ready to Buy routing. Review the [historical invitation process](weekly-invitations.md) separately. It requires independently verified evidence and a specific release manifest. No automatic invitations.
6. For [SMS](sms.md), website revision 215ea65 adds a separate optional consent request. Verify the current number's existing callback owner before routing anything. Test inbound and outbound on one controlled number, including STOP, takeover and delivery failures. Leave Marcus notifications off.
7. Use isolated payment data and a separate signing secret for each environment. Register /api/premium/billing/webhook for the events handled by lib/premium/billing.ts. Rehearse checkout, verified setup, close, disputes, refunds and late receipts. Sandbox credentials are refused on production. Live requests require production, explicit live mode, explicit approval, the designated Canadian merchant with charges and payouts enabled, and explicit tax mode none. Other tax modes block billing until implemented and approved. The live path has only mock coverage. No merchant credentials were copied.
8. Get sign-off on merchant identity, saved-card terms, CAD 7.99 per qualifying search per month, cancellation, tax treatment, credit and exception handling before enabling any paid offer. Confirm the proposed Friday schedule, overlap priority, rare-car pauses, agreement and photo permissions. Independently confirm controlled delivery evidence first. Do not enable the paid email CTA until the account and checkout are ready.

## Verification and limits

The isolated database rehearsal restored the earlier backup, applied the six foundation migrations and nine new migrations, and exercised a synthetic account. Seven isolated SQL suites cover consent, receipts, invitations, SMS, mixed digests, privacy and billing. The digest test compares reconstructed history with the original ordered sections while keeping private gallery handles separate. Sandbox requests exercised two separate monthly payments and an idempotent replay. They do not verify the live merchant. Browser fixtures exercise the staff drawer, Garage and trial at 390 and 1280 pixels. These checks do not prove live provider routing.

Retain payment, consent, favourite, purchase and uncertain-delivery evidence. Existing housekeeping controls remain separate. Paid dispatches store the vehicle snapshot once. No blanket deletion of historical paid records was added.

## Stop and reconcile

Disable new offers, invitations and outbound queues independently. Drain the active worker and stop billing closes before rollback. Preserve signed receipt, suppression and payment reconciliation access. If provider access is suspended, reconcile outstanding events against the provider before resuming. Keep linked search IDs, snapshots, approvals and ledger entries. Restore the compatible application version without replaying messages, payments or automation.
