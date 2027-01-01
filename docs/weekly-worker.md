# Weekly Matches private worker

## Before releasing the cancellation fix

The January 1 local release needs `20270101223517_weekly_digest_release.sql` after the trial handover and premium digest migrations. Keep delivery disabled, drain any existing run and reconcile outstanding reservations before an approved migration. Verify only the service role can execute `check_digest_dispatch(text,uuid)` among API roles. Deploy the matching Docket and worker builds with delivery still disabled. Confirm the intended Resend configuration explicitly before a controlled pilot. Release and customer activation require separate decisions.

The worker rechecks the reservation after preparing the Resend token, immediately before the provider request. A takeover ends the trial on its docket. A combined body is discarded and any still-eligible paid searches can be rendered again on a later run. An address unsubscribe stops all weekly delivery. Cancelling renewal alone preserves the current paid term. A rejected body consumes no trial edition and creates no accepted presentation. A transport timeout or an inconclusive authorization requires review. Never automatically resend an uncertain message.

Rehearse with `node scripts/premium-digest-sql.mjs` in an isolated checkout with PGlite available. This uses synthetic data in memory. Check that late stops block both sections, a paid-only email survives an unrelated takeover, and a repeated authorization cannot release a message already in flight. No database transaction can recall a request once handed to the provider.

The January 1 photo screening build requires a private external worker for delivery. The script imports the same Docket scheduler in a dedicated Node process. It has no public route, listener, automatic schedule or embedded credentials. The repository defaults to Vercel with delivery disabled. The local launch check now requires external mode.

## January 1 preview

Superman has a private preview installation. See [worker and pilot](weekly-live-check-2027-01-01.md#worker-and-pilot) and the companion stock runbook in deploy/weekly-japan/link at 77e944d. Only the connection socket starts automatically. The preview has no production credentials for mail or database access. Keep it separate from the controlled switch below.

## Offline check

Use Linux with Node 22.15 or later, util-linux flock and a private working copy of the same release as Docket. Install with npm ci --include=dev since the worker loads TypeScript in memory. Use the deployment type-check gate before running a new revision.

Install scripts/weekly-photo-requirements.txt in a dedicated Python 3.11 virtual environment on the worker host. Set WEEKLY_PHOTO_PYTHON to its absolute Python executable on that host only. Keep a usable font installed for the synthetic text fixture. Run from the project root. The CPU detectors read normalized pixels from stdin and return rectangles only. Screening needs no web service, supplier account, cloud inference or customer access.

For the plate check, stage the [Open Image Models YOLOv9 small 608 detector](https://github.com/ankandrew/open-image-models/releases/tag/assets) on the worker in a private read-only directory. The asset is yolo-v9-s-608-license-plates-end2end.onnx. Set WEEKLY_PLATE_MODEL to its absolute path. The file must be 28,612,350 bytes with SHA-256 `2b878b38d9aa07b6ddc3ea75c4ffcb39869bc5c218e0a14002f60ab2f7b0be9a`. The runtime verifies the exact bytes before loading with the same ONNX Runtime used for text detection. No model is downloaded at search time or included in the repository. Recheck weights and sample results before changing the pin.

With WEEKLY_WORKER_MODE=external set, run `node scripts/weekly-worker.mjs --check` and require both exit zero and the photo screening self-test success line. The check runs offline and requires both the plate and lettering detectors to find their targets on a synthetic image. An unconfigured default module check alone cannot clear this gate. For a due queue, a failed self-test holds processing before a lease and reports photoReviewHeld. A failure while screening individual photos can still cost an attempt. Review repeated holds before requeueing.

- `node scripts/weekly-worker.mjs` loads the server modules without connecting to Supabase or contacting providers.
- `node scripts/weekly-worker.mjs --status` is an optional read-only count of due rows. It needs the Supabase URL and service role from the host's protected environment. It does not lease, search, send or settle. Counts include rows still subject to retry, permission and eligibility checks.

## Controlled switch

1. Keep delivery disabled until the release approvals and provider checks in weekly-release.md are complete. Provision the same application, database, relay, sender, provider, consent and photo settings on the worker host using its secret manager. Never copy credentials into scripts, arguments, source or logs. Keep the worker run switch absent on Vercel.
2. Set WEEKLY_WORKER_MODE=external on the Docket deployment and the worker host. Verify authenticated cron shows disabled and drain any already running invocation. Both scheduled delivery and post-confirmation requests defer to the external queue. Confirmation still saves the durable due row. First deliveries may wait until the next poll.
3. Only after activation approval, set WEEKLY_WORKER_RUN_ENABLED=true on the dedicated host. The explicit command `node scripts/weekly-worker.mjs --run` processes a single pass and can send customer email. The command requires the ordinary delivery switches and provider checks. It refuses execution on Vercel. It does not start billing, switch flags or send SMS.
4. Schedule that command on **one** host under **one** service user. Poll every minute for prompt first deliveries. Use a persistent writable home directory on local disk. The lock at ~/.jdm-weekly-worker.lock prevents simultaneous passes and releases automatically on exit. Do not remove or rotate the lock file while running. The worker stops starting new accounts after 15 minutes and lets an in-progress account finish both inventory passes. Avoid a service timeout shorter than a full pass. Monitor available capacity and hold activation if an individual digest can exceed the 30-minute reservation lease.
5. Monitor exit status and aggregate counts. An unknown outcome requires reconciliation before any further send for that recipient. Do not automatically requeue a claimed message. If the worker stops, the Vercel cron stays disabled by design.

## Rollback

Stop scheduling new passes, drain the active process and reconcile uncertain deliveries. Remove WEEKLY_WORKER_RUN_ENABLED from the worker. Leave delivery off until the external worker and photo review are healthy. The Vercel runtime lacks the local detector. Keep the billing close schedule, receipt webhooks and suppression routes independent.
