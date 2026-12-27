# Free Weekly Matches release

## Status on December 27, 2026

The application and integration checks ran locally with simulated customers, email transport and inventory. The live campaign is off. Leave the scraper idle until the build is finished and Adam is ready for fresh inventory verification. Previous catalog data can exercise parsing but cannot prove availability.

A read-only list of production setting names showed existing mail, scheduler and pipeline credentials. Docket did not list NEXT_PUBLIC_APP_URL, HANDOVER_EMAIL_ENABLED or any WEEKLY_ variables. The website did not list NEXT_PUBLIC_WEEKLY_MATCHES_ENABLED. This inventory of names does not establish that existing credentials work. Never print or paste secret values into logs.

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
