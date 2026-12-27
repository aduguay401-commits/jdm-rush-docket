# Free Weekly Matches release

See [the current release handoff](weekly-completion.md) for completed deployment steps and remaining controls. The following is the original pre-deployment checklist. Do not reapply completed migrations.

## Status on December 27, 2026

The application and integration checks ran locally with simulated customers, email transport and inventory. The live campaign is off. Leave the scraper idle until the build is finished and Adam is ready for fresh inventory verification. Previous catalog data can exercise parsing but cannot prove availability.

The production settings for the next deployment were staged on December 27. Vercel accepted 13 Docket settings and one website setting. The website offer and the Docket switches for trials, weekly matching and delivery, handover email (including Marcus), check-ins and automatic housekeeping were submitted as false. The website flag and Docket public origin were read back. Most Docket settings were stored as write-only secrets and cannot be verified by a local environment pull. Verify effective behavior on deployment before enabling any traffic. The signing secret was generated directly for Vercel. The separate shared relay credential is pending independent host identity verification.

## Database upgrade order

A read-only production check found the staff pipeline, alert and history tables, existing consent and search tables, and a private staff file bucket. One existing search was active. No customer contact details were fetched. The six changes below are absent, including two prerequisites already in the main branch. Migration history alone is incomplete. Compare actual schema again before release and apply only after backup and approval.

1. `20261223193911_weekly_campaigns.sql` adds message IDs, outreach slots and permission handling.
2. `20261223194310_weekly_consent.sql` adds the intake consent function.
3. `20261226190000_free_trials.sql` adds opt-in offers, trial reservations and suppression.
4. `20261226220000_housekeeping_report.sql` adds reporting functions.
5. `20261227010000_housekeeping.sql` adds the guarded cleanup function and run history. Leave scheduling disabled.
6. `20261227020000_agent_source_privacy.sql` restricts raw agent reads and adds file review. Coordinate this step with the Docket server change to avoid interrupting agent access.

The isolated scripts/free-trial-sql.mjs rehearsal installs the six changes twice, preserves a synthetic existing active search without a new invitation, trial or message, then verifies cleanup and recovery. Run scripts/agent-privacy-sql.mjs for independent role tests. Review the real legacy search separately before activation. Do not enable the independent purchase workflow as part of this rollout.

## Before activation

1. Keep the website offer, trial, check-in and delivery switches off during deployment. Verify the deployed revision, export a backup, rehearse restoration and check the pending migrations against the target database. Include staff history, free trials, housekeeping and agent file review. Preserve existing user accounts, prior opt-outs and expired invitations.
2. Release the privacy changes across Docket, the relay, inventory publication and the website together. Review storage permissions, existing public objects, caches and legacy links. Confirm role separation in server responses and direct downloads. Keep HANDOVER_MARCUS_EMAIL_ENABLED off. Verify Adam’s alert and login link with a controlled recipient only after authorization.
3. Verify the relay host identity, restricted gateway and bot version. Configure the private HTTPS search base, dedicated verified stock feed, and comma-separated HTTPS photo origins without paths or trailing slashes. Check that the signing and relay secrets are independent and at least 32 characters. The trial scheduler requires an authenticated invocation every 15 minutes with a runtime supporting 300 seconds. Confirm these on the deployment platform.
4. In a separate shell using the proposed activation settings, run `node scripts/weekly-preflight.mjs`. This reads process settings and vercel.json only. It makes no network requests, sets no flags and prints only setting names. Run `node scripts/check-weekly-preflight.mjs` for the offline rehearsal. A pass cannot prove live credentials, scheduled execution or provider delivery.
5. Connect verified complaint and permanent bounce events to weekly_suppressions using normalized recipient addresses. Prove reliable attribution and duplicate suppression. Do not infer complaints from arbitrary inbound messages. Verify SMTP acceptance, reply discovery and the unsubscribe link before opening enrolment.
6. After the build hold ends, validate a fresh complete crawl and live search recheck. Confirm independent vehicle references, availability, delivered prices, photos and duplicate exclusion. Check licensing and visible branding separately. A failed or partial source must hold the search without consuming a trial edition.
7. With explicit release authorization, test a single controlled inbox with the queue isolated from existing recipients. Verify confirmation, the first search, the Friday schedule, Enquire context, ready-to-buy handover, unsubscribe and automatic completion after three editions. Verify the old follow-up job cannot send a second promotion. Enable the website offer last. Premium billing, SMS and bulk outreach are outside this release.

## Stop or roll back

Disable new website offers and weekly delivery first. Keep withdrawal processing available. Inspect reserved and unknown sends against provider receipts before any retry. Preserve trial history and suppressions. Do not restore unfiltered inventory, remove access policies or re-enable retired staff routes during rollback.
