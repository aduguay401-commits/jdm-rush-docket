# Weekly Matches private worker

Use this option when combined searches need more than the Vercel function limit. The script imports the same Docket scheduler in a dedicated Node process. It has no public route, listener, automatic schedule or embedded credentials. The repository defaults to Vercel.

## Offline check

Use Linux with Node 22.15 or later, util-linux flock and a private working copy of the same release as Docket. Install with npm ci --include=dev since the worker loads TypeScript in memory. Use the deployment type-check gate before running a new revision.

- `node scripts/weekly-worker.mjs` loads the server modules without connecting to Supabase or contacting providers.
- `node scripts/weekly-worker.mjs --status` is an optional read-only count of due rows. It needs the Supabase URL and service role from the host's protected environment. It does not lease, search, send or settle. Counts include rows still subject to retry, permission and eligibility checks.

## Controlled switch

1. Keep delivery disabled until the release approvals and provider checks in weekly-release.md are complete. Provision the same application, database, relay, sender, provider, consent and photo settings on the worker host using its secret manager. Never copy credentials into scripts, arguments, source or logs. Keep the worker run switch absent on Vercel.
2. Set WEEKLY_WORKER_MODE=external on the Docket deployment and the worker host. Verify authenticated cron shows disabled and drain any already running invocation. Both scheduled delivery and post-confirmation requests defer to the external queue. Confirmation still saves the durable due row. First deliveries may wait until the next poll.
3. Only after activation approval, set WEEKLY_WORKER_RUN_ENABLED=true on the dedicated host. The explicit command `node scripts/weekly-worker.mjs --run` processes a single pass and can send customer email. The command requires the ordinary delivery switches and provider checks. It refuses execution on Vercel. It does not start billing, switch flags or send SMS.
4. Schedule that command on **one** host under **one** service user. Poll every minute for prompt first deliveries. Use a persistent writable home directory on local disk. The lock at ~/.jdm-weekly-worker.lock prevents simultaneous passes and releases automatically on exit. Do not remove or rotate the lock file while running. The worker stops starting new accounts after 15 minutes and lets an in-progress account finish both inventory passes. Avoid a service timeout shorter than a full pass. Monitor available capacity and hold activation if an individual digest can exceed the 30-minute reservation lease.
5. Monitor exit status and aggregate counts. An unknown outcome requires reconciliation before any further send for that recipient. Do not automatically requeue a claimed message. If the worker stops, the Vercel cron stays disabled by design.

## Rollback

Stop scheduling new passes, drain the active process and reconcile uncertain deliveries. Remove WEEKLY_WORKER_RUN_ENABLED from the worker. Only after the worker is stopped, restore WEEKLY_WORKER_MODE=vercel on Docket if its timeout can accommodate the configured workload. Otherwise leave delivery off. Keep the billing close schedule, receipt webhooks and suppression routes independent.
