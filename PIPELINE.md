# Sales pipeline · V2.1 application milestone

The development preview at `/preview/pipeline` runs the approved five-column board and customer drawer in the Next.js application. Use fictional details only. There are 19 open cards and two archived examples. A reload resets the demonstration. Role switching is a simulation control with no authority over staff accounts. Production requests to this page return 404.

## Local review

Use a clean development worktree without real environment files. Use the following loopback fixture settings to satisfy the existing middleware. Keep the development server bound to localhost.

```sh
npm ci
NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:59978 NEXT_PUBLIC_SUPABASE_ANON_KEY=preview-only SUPABASE_SERVICE_ROLE_KEY=fixture-only DEV_MODE=true npm run dev -- --hostname 127.0.0.1 --port 3421
```

Open http://127.0.0.1:3421/preview/pipeline. In another terminal, install the Chromium binary with `npx playwright install chromium` if needed, then run the following commands.

```sh
node scripts/preview-login.mjs
node scripts/preview-board.mjs
npm test
npm run lint
npm run type-check
```

Run `npm run build` only in an isolated copy or after stopping the development server. Verify the production server returns HTTP 404 on the preview path. Existing customer and staff entry points must continue to work unchanged.

## Responsibilities

- `components/pipeline/PipelinePreview.tsx` owns the simulated session, selected record and clock. The preview passes state and actions to both views.
- `Board.tsx` renders both roles, search, readiness filters, the archive and accessible alternatives to dragging. `Drawer.tsx` keeps correspondence, private notes, drafts and editable order details together. The mobile tabs support keyboard navigation.
- `pipeline.css` scopes the approved Manrope, black and orange presentation to the preview. The avatar and logo come from Imports. Manrope includes its licence under `public/pipeline`.
- `lib/pipeline/logic.ts` implements immutable transitions. Readiness is independent of read status, stage and automation. A human reply pauses the simulated Rush. A note does not. Archive re-entry preserves a human pause.
- Only the Adam persona can confirm a deposit and manually activate a signed, paid order. Either persona can mark an active order purchased. These demonstrations do not enforce production permissions.
- The mock login check intercepts browser requests and asserts the existing role-specific redirect attempts. It never signs into live accounts. The board check exercises the app at six viewport widths.

## Integration and retirement plan

1. Preserve Supabase Auth identities, role-based destinations and recovery. Replace the role simulator with verified server identities before any real record is accessible. Exercise anonymous, customer, agent and admin boundaries and audit deployed grants before enabling writes. Use server-authoritative stage changes, version checks and an audit history. Keep delivery status independent.
2. Map orders, customer identity, private notes and shared read state. Preview the mapping of historical stages and quarantine ambiguous records for review. Keep manually entered order data authoritative. Do not share drafts across accounts.
3. Attach authenticated relay events, email and WhatsApp thread identity and files. On takeover, stop work across both channels and recheck immediately before sending or writing. Preserve existing LangFlow behaviour and test with the relay isolated from customers.
4. Decouple Garage signing from report approval. Retain historical signed versions, reconcile terms with counsel and test the signed agreement and deposit gates on every write path. Bind vehicle approval to the exact offer and require an explicit action. Never authorize a purchase on a link preview.
5. Extend consent-based matching to ASNET and Japan Stock. Preserve historical match references, filter unavailable and duplicate listings and keep unsubscribe separate from archive. Never expose ASNET links.
6. Before retiring legacy functions, inventory route consumers, active links, scheduled jobs, records, assets and dependencies. Prove equivalent behaviour, backfill and reconcile in staging, document rollback, and independently review authorization and retention. Remove superseded components, endpoints, jobs, configuration and fixtures once covered. Keep required financial records and migration history. Production deployment and destructive changes require explicit approval.

## Staff backend milestone · 2026-12-23

The separate staff route is `/agent/pipeline` for both people. It has no navigation link or login redirect yet. It uses the existing Supabase session. The page returns 404 and the API denies access unless explicitly enabled for a matching staff identity. Only server-side configuration maps Adam's admin UUID and Marcus's agent UUID to their respective names. No passwords change.

### Data and permissions

- The server reads an explicit subset of docket fields. Free-form budget ranges stay in requirements until a person confirms a target or maximum. Historical purchases appear in Purchased with review warnings. Closed leads remain archived. Unknown stages need review. No legacy state grants Active Orders.
- PATCH requests include the docket UUID, last seen revision and one validated action. The staff-only event log records user ID, role, server timestamp and change. The first write anchors the initial stage, archive and review state. Later staff edits supersede those intake values on the new board only. The existing dashboards continue to use their original data. A competing save returns 409. The board refreshes on focus and every 30 seconds while visible. Staff can resolve conflicting field edits in the drawer. A stale tab cannot save under another staff identity.
- Staff can review leads, edit the order, mark readiness, add private notes, archive or restore, and move cards subject to stage rules. Only Adam can record a deposit or activate an order. Activation also requires a signed flag and a matching docket signature record with signing time and a PDF hash. This checks stored evidence only. Verification of the signed document and agreement version remains part of the agreement milestone.
- Notes stay inside the staff event log. Customer messaging, past correspondence imports, Rush controls, agreement sending, manual lead creation and weekly matches are outside this milestone. No automation changes when a staff member opens a card.

### Staging checklist

1. Use isolated staging with synthetic accounts and records. Check the deployed docket columns against `LEGACY_COLUMNS`, including `agreement_sent_at`. Verify the existing signature table and grants. A missing dependency blocks reads. Confirm customers cannot write agreement evidence or read event history.
2. Review migration 021 and test it in staging with approval. The table has RLS enabled and service-role SELECT and INSERT only. Verify grants, denied direct access, duplicate revision rejection and retention before enabling. Docket deletion cascades to its events. Review the legacy delete path before allowing any production use.
3. Configure server-only `PIPELINE_ADAM_USER_ID`, `PIPELINE_MARCUS_USER_ID` and `DOCKET_PIPELINE_ENABLED=true` in staging. Verify anonymous, customer, mismatched account and both staff sessions. Reconcile historical purchases, archived records and counts. Test simultaneous edits, deposit restrictions and activation. Recheck signature evidence at transaction time before production cutover.
4. Disable the flag and restart to withdraw access. Preserve event history. No legacy records need restoring. Avoid running two independent workflows on the same live leads.

### Offline verification

In a clean isolated copy with no environment files, install dependencies and build with `NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:59979 NEXT_PUBLIC_SUPABASE_ANON_KEY=preview-only SUPABASE_SERVICE_ROLE_KEY=fixture-only DEV_MODE=true npm run build`. Run `node scripts/staff-pipeline.mjs` in that copy. It starts an ephemeral loopback fixture service and a local production server on ports 59979 and 3423. The in-memory fixture cannot verify actual database grants or Postgres constraints.

## Phase 3 · Shared communication hub · 2026-12-23

This section supersedes the staff milestone's notes-only limitation when communications are explicitly enabled. Existing login destinations and the fictional preview remain separate. The website and the deployed relay have not changed.

### Conversation and controls

- The drawer defaults to the latest incoming channel and keeps distinct drafts for email, WhatsApp and private notes. A staff send records the intended endpoint, sender, text and files in one versioned dispatch. This same event pauses Rush for the whole order. A note, opening the card or changing readiness does not take over.
- The relay receives only the specific job it claims. Email uses Adam's mailbox for Adam and support for Marcus. WhatsApp uses the existing shared number. A new WhatsApp message can start a lead without email. Only an inbound WhatsApp message opens the 24-hour free-text reply window. Outside it, use email if appropriate. The drawer does not send templates.
- Rush starts enabled on new leads when the bridge is enabled. Older records without an active baseline are conservative. Staff must explicitly resume. Takeover prevents new turns and blocks stale delivery, including previously approved drafts. An in-flight external search may still finish. Its returned draft cannot send under the old takeover version. Existing LangFlow training, tools and per-channel sessions are preserved. The dashboard unifies message history, not LangFlow memory.
- Verified channel contacts and known threads determine placement. The relay's bearer credential authenticates the source. Reject conflicting references and hold uncertain messages for staff review. Assignment requires a current matching endpoint. Review up to 100 held items at a time. Unmatched or unsupported file contents may need retrieval from the original provider. Replies on archived orders reopen them under New Leads with Rush paused.
- Delivery progresses from queued to sending and then sent, failed or unknown. Sent means the provider accepted the message. Only the original sender can retry a definite failure. Never blindly retry an unknown or stuck delivery. Reconcile with the provider first. A retry has its own relay attempt ID and updates the same drawer message. A stale receipt cannot finalize a later attempt.
- Staff files use a private bucket and authenticated downloads. Allow up to three PDFs, JPEGs or PNGs per message, each at most 3 MiB. Private notes stay outside relay traffic. Never attach identity documents or other sensitive data in development.

### Isolated staging and rollback

1. Back up the current relay and LangFlow configuration. Review the existing permissions and schema checklist above. In approved staging, review and apply 021 then 022. Verify storage policies deny anonymous and customer access even with existing shared bucket policies. Verify service grants, row isolation, effective customer column grants and the ability to create a WhatsApp lead without a placeholder email.
2. Point only a test relay at the staging origin with the exact path `/api/system/pipeline`. Configure the same high-entropy server-only `DOCKET_BRIDGE_TOKEN` on both sides. Enable `DOCKET_PIPELINE_ENABLED` and `PIPELINE_COMMS_ENABLED` with the literal value `true` only in that environment. Configure the two approved staff identities. The relay needs its own test mailbox grants, test WhatsApp transport and the compatible intake tool from the companion relay branch. Docket DEV_MODE does not control the relay's transport.
3. Use synthetic identities to repeat the staff browser test. Exercise late takeover, blocked contacts, consent withdrawal, inbound duplicates, lost receipts, concurrent field changes, ambiguous matches, rejected attachments and cross-channel replies. Inspect staff-only review and inbox recovery. Reconcile historic traffic separately before cutover. The bridge captures new traffic and known threads only.
4. To withdraw, stop relay dispatch and scheduled outreach first. Keep paused orders paused. Save outstanding delivery state and reconcile accepted sends before any restart. Withdraw the staff route using the feature flags. Preserve both event history and the relay journal. Removing bridge settings alone restores the old relay behaviour and loses the Docket pause checks.

### Verification

Run the offline staff fixture as described above. It checks both feature states and uses the real Next.js API against loopback services. The relay repository contains separate offline provider tests. Never use the fixture against a production build configured for real providers.

## Phase 4 · Purchase agreement and vehicle approval

Keep the workflow disabled for production. Use synthetic accounts and loopback providers for local review. Apply `20261223180526_pipeline_purchases.sql` after 022 in an isolated database. This adds event constraints, unique indexes and triggers. Check the staging signature schema accepts universal as text, confirm service-role grants and verify that customer roles cannot write signature evidence. Never reapply 022 over the purchase migration.

With the staff and communications flags enabled, set `PIPELINE_PURCHASES_ENABLED=true`. Configure `PIPELINE_PUBLIC_ORIGIN` as the HTTPS Garage origin without a trailing slash. Local fixtures may use HTTP on loopback. Set `PIPELINE_AGREEMENT_VERSION` to the reviewed document version and supply the approved `PIPELINE_DEPOSIT_INSTRUCTIONS`. The current universal-draft-1 is for fixtures only. Review and version both schedules together before release.

1. In Awaiting Deposit, send the agreement invitation and instructions together. Check the customer's Garage email first. The invitation freezes customer and vehicle details. Garage shows it as ready when queued. Delivery receipts appear separately in the conversation. A failed dispatch can be retried by its sender.
2. The invited customer signs through Garage and provides their licence. The signed PDF stays in the document vault. The signature and signed flag are recorded in one database transaction. Existing legacy agreements retain their original path. Only Adam can confirm a deposit and activate a signed, funded order.
3. Request approval on the active order. A prior JPY quote can prefill a revision of the same vehicle. Changing vehicle, identifier or method clears the price. Review the exact offer and send through email or an open WhatsApp conversation. The relay receives the unique link. Keep approval URLs out of logs and analytics.
4. A GET displays the offer. Only an explicit POST records a decision. The link and optional private photo stop working after a response, replacement or expiry. Expiry limits response time. An accepted offer remains authorized after its response deadline. A link records possession and cannot independently identify the person responding.
5. Both staff members see decisions. Either can mark an authorized auction lost and continue searching, or record a purchase against the approved offer. Historical messages and photos remain on file.

Run `node scripts/staff-pipeline.mjs` from an isolated production build using loopback fixtures as described above. It simulates signature evidence. Signing tests separately verify identity checks and PDF generation. For rollback, stop new sends, reconcile pending jobs and outstanding links, and disable purchases. Retain the event history and migration. Disabling purchases also disables public links and returns the board to earlier stage rules for orders without offers. Pause staff writes during rollback.

## Free Weekly Matches
See the [automatic housekeeping build spec](docs/weekly-housekeeping.md) for retention, drawer history and monitoring requirements before launch.

The December 24 build spec calls this Phase 2. The trial replaces the older Monday campaign scheduler. The production flags stay off pending approval.

### Housekeeping report and match history

Use scripts/housekeeping-baseline.sql for a read-only overview before installing trials. The housekeeping migrations follow the history, invoices, shipments, workspace and trial migrations. Apply the current 20261226220000_housekeeping_report.sql before 20261227010000_housekeeping.sql. The former now supplies the shared eligibility query. Both are idempotent. Verify service role access, backup recovery in an isolated database and the report under the production routing cutoff before enabling changes. The disposable PGlite fixture in scripts/free-trial-sql.mjs exercises both migrations and transaction rollback.

All switches default off. Use the following order.

1. Set HOUSEKEEPING_REPORT_ENABLED=true to run the authenticated aggregate report at 08:30 UTC. Both cron routes require CRON_SECRET. When routing is in observation mode or the cutover date is missing all leads stay protected. Check archiveReview and snapshotReview. Snapshot bytes are an upper bound on stored inventory data.
2. HOUSEKEEPING_GMAIL_ENABLED=true uses the existing support mailbox credentials over TLS in read-only mode. Only sizes for All Mail, Spam and Trash are counted. Verify IMAP access from the deployment. Numbers are estimates and exclude other Google services. Set positive integer HOUSEKEEPING_DB_WARN_BYTES, HOUSEKEEPING_FILES_WARN_BYTES and HOUSEKEEPING_GMAIL_WARN_BYTES according to the account budgets. Unset thresholds collect measurements without capacity warnings.
3. HOUSEKEEPING_AUTOMATION_ENABLED=true records one daily run in housekeeping_runs and enables the 14:30 UTC missed-run check. HOUSEKEEPING_ALERTS_ENABLED=true allows mail to Adam only in live mode with the support account. Capacity, high volume and missed runs alert immediately. Report and mailbox failures require two consecutive days. Successful notification suppresses repeats while the condition persists. A provider or database outage affecting both checks still requires independent infrastructure monitoring.
4. Only after reviewing the report and testing recovery, HOUSEKEEPING_CLEANUP_ENABLED=true allows the nightly process to archive and compact. Set it to false to pause all cleanup while monitoring continues. Switching it off cannot undo a completed compaction. Existing docket archival can be reversed in the dashboard. Recover lost snapshot data only from a verified pre-run backup.

Only untouched exact quotes created after the routing cutover and at least 12 months old qualify. Any pipeline event, including a staff read, protects the record. Newer match sends, active searches, uncertain deliveries, ambiguous identities, related commercial records, historical inbound messages and follow-ups also protect it. Flag any additional hold on the docket. The transaction locks the selected records, rechecks eligibility, processes at most 20 dockets and pauses above 100 eligible records or 100 ledger rows in the batch. It never deletes dockets or messages. It clears old pricing and listing detail, retains identifiers needed for reply association and duplicate detection, and expires healthy housekeeping logs older than 30 days. Weekly photos are memory-only. No shared temporary directory, Gmail data, customer files or unrelated logs are swept.

Docket history reads sent campaigns for one record in batches of 50. View Matches expands original prices and details without downloading supplier photos. After compaction the drawer shows an expiration notice. Rush asks for vehicle details on a late enquiry instead of quoting stale prices.

### Listing photos

Each emailed option requires one distinct inline JPEG or PNG. The private gallery and reference-matched Japan Stock originals stay on the server. Verify approval to use supplier photographs before release. WEEKLY_PHOTO_ORIGINS is for additional approved image hosting origins. Unknown Japanese seller comments are omitted. Only supported trim, colour and gearbox labels are translated.

The sender checks up to nine ranked candidates to fill three slots. Missing, invalid or duplicate images skip that option. If candidates exist but none have usable photos, hold the email without consuming a trial delivery.

### Verification

Use a clean isolated copy with loopback Supabase fixtures as documented above. Run npm run lint, npm run type-check, npm test and npm run build. Run node scripts/staff-pipeline.mjs and node scripts/free-trial-browser.mjs sequentially. They use ports 3423–3425 and 59979. The trial harness uses OpenSSL and an ephemeral loopback certificate. To test the migration without database access install @electric-sql/pglite@0.6.4 in a temporary npm prefix, copy scripts/free-trial-sql.mjs beside that prefix's node_modules and run the copied module from the Docket root. It builds a disposable database and reapplies the migration.

### Live integration check

The December 27 isolated Tokyo test verified 67 distinct Chasers across two pages. The production service still needs asnet-research-bot 001ada9. The Rush relay adapter in 6611446 is opt-in. Configure the relay with a dedicated WEEKLY_RELAY_KEY and the restricted Tokyo connection as documented in rush-relay/README.md. Set WEEKLY_ASNET_URL to https://rush.jdmrushimports.ca/webhook/weekly and WEEKLY_ASNET_KEY to the relay key. Keep the upstream key off Docket. Test on the deployed hosts before enabling delivery. An incomplete response or duplicate listing holds a strict search.

Use the isolated scraper from beforward-weekly-stock ee1a815. Check the complete local run before publishing the separate weekly/inventory.json key or enabling its timer. Set WEEKLY_STOCK_URL to that feed's HTTPS URL. The website feed stays independent. Each row needs a verified_at timestamp. Both the file and the rows must be no older than 72 hours. Copying the website inventory into this file will fail verification. Never advance a timestamp to force a send. Test a real enquiry and confirm that the reference and available vehicle agree before launch.

### Activation order

1. Adam confirmed 11 Humboldt Ave, Winnipeg, MB R3B 0S5, Canada on December 26, 2026. Review the message wording, verify the provider mailbox, ensure complaints and permanent bounces populate weekly_suppressions by normalized email and review existing suppression data. Confirm production ASNET and Japan Stock response contracts and inventory pricing against known vehicles. Confirm Vercel supports 15-minute cron and 300-second functions. Keep paid checkout and SMS disabled.
2. After approval, apply 20261226190000_free_trials.sql after the existing consent, matching, campaign, weekly consent and pipeline migrations. Verify service role access and denied anonymous/authenticated access. Deploy Docket before exposing forms. Do not seed existing leads. Review flag values per deployment. Keep NURTURE_OPTIN_ENABLED off. Set the same private INTAKE_PROXY_SECRET at both sites.
3. Existing staff, communications and live routing settings must be active. Configure HTTPS NEXT_PUBLIC_APP_URL, WEEKLY_READY_SECRET of at least 32 random characters, CRON_SECRET, SMTP_USER, SMTP_PASS, WEEKLY_ASNET_URL and WEEKLY_ASNET_KEY. Check WEEKLY_REPLY_DISCOVERY=1 on the support mailbox relay. A non-delivery environment uses synthetic providers only. DEV_MODE must be false for trial availability. Do not enable real delivery for local tests.
4. Verify the invitation and contact confirmation flows using approved internal recipients. Ensure there are no unreviewed due jobs before enabling WEEKLY_MATCHES_ENABLED, WEEKLY_TRIALS_ENABLED and WEEKLY_DELIVERY_ENABLED. Test opt-out from a duplicate, uncertain SMTP recovery and Ready to Buy takeover. Confirm Adam-only dashboard and email handover separately. Never enable Marcus email as part of this rollout. Publish the website with NEXT_PUBLIC_WEEKLY_MATCHES_ENABLED=true last.
5. A versioned request prepares an inactive search. A same-origin confirmation POST activates it. A single normalized address or linked customer has one trial. Changing email addresses without a verified link cannot be resolved automatically. Only consented searches can be leased. Delivery runs immediately and on the next two eligible Fridays at 09:00 America/Winnipeg, at least 72 hours apart. The cron recovers missed starts and retries in batches of up to 12 with a runtime cutoff. Recent outreach may postpone delivery. First claim wins and recipient checks repeat at reservation time.
6. Each accepted SMTP send counts once, including a successful empty search. Partial supplier data never consumes an edition. Reconcile reserved and unknown sends against the provider before manual recovery. After three failed attempts the search enters review. Alert and review delays are operational checks. The third accepted delivery expires the trial without billing. A withdrawn address is held across matching dockets. Re-consent requires review.
7. To pause, turn off public signup and WEEKLY_DELIVERY_ENABLED. Keep token withdrawals and campaign history available. Reconcile any running jobs before changing application versions. Do not restore the previous unlimited scheduler with delivery enabled.

## Phase 1 · Sales and Lead Nurturing

The existing pipeline and login remain the entry point for Adam and Marcus. The website needs no change. Keep routing off by default. No trial, paid plan, marketing campaign, SMS or purchase authorization is enabled by this change.

### Review in observation mode

1. With existing staff authentication and pipeline access, set PIPELINE_QUALIFICATION_MODE=observe in an approved environment. Keep HANDOVER_EMAIL_ENABLED=false. Sales placement, owner and relay behaviour remain unchanged. Reading, writing and replying in the shared drawer are still real actions.
2. Compare the proposed Nurturing list and five facts against staff judgement on both sides of the split. A quote is not evidence of budget. Review uncertain variants, timing, conditional language and requests for a human. Count customers by stable customer ID where available and keep unlinked dockets separate.
3. Adam can GET /api/agent/pipeline/routing-preview. The private response contains docket IDs and revisions. Keep it internal. Compare two runs, ignoring generatedAt. Preserve existing staffed, advanced, archived and protected opportunities. Inspect repeated addresses and missing history individually. A review_quote result authorizes no outreach or move.
4. Compare known outcomes before enabling routing. Record false promotions, missed handovers and disagreements. A false immediate handover or a missed staff takeover blocks release. Historical correction is individual, using the drawer and its current revision. There is no bulk migration endpoint.

### Release and recovery

- Test with npm test and scripts/staff-pipeline.mjs against an isolated production build with synthetic credentials. The latter uses loopback ports 3423 and 59979. Set PIPELINE_SCREENSHOT_DIR to save evidence. The --qualification-only option runs the routing portion.
- Before live use, verify the Docket event migrations 021 and 022. Back up the DB and review 20261224154907_handover_alerts.sql before applying it. The purchase migration retains the Relay actor constraint if installed later. No purchases release is required.
- Pair with rush-channel-bridge changes through d3daf91. Back up Langflow. Test the versioned qualification_v1.py patch on an isolated export. Verify three-example searches, regional rules, pricing, photos, support email and WhatsApp using test identities. Test an ownership change mid-turn, resume, withheld evidence, unsupported content and replay. Restart relay only when idle.
- Choose a UTC activation instant for PIPELINE_QUALIFICATION_FROM. Live requires both existing pipeline and comms flags and PIPELINE_QUALIFICATION_MODE=live. Until that instant it falls back to observation. Older sales stay put unless explicitly handled. New incomplete enquiries enter Nurturing. Qualified discussions enter In Conversation. A clear immediate buying instruction stops Rush and alerts Adam. Requests for staff alone pause Rush without a green card. No one resumes Rush implicitly.
- Live suppresses the quote relay welcome and legacy nurture follow-ups. Check the quote estimate and inbound support reply path with controlled recipients. Confirm the production dashboard origin, Adam's mapped login, SMTP and CRON_SECRET before enabling HANDOVER_EMAIL_ENABLED. Dispatch requires DEV_MODE=false outside preview. Handover email goes to Adam only by default. Returning Marcus-owned leads keep their dashboard notification. Unless HANDOVER_MARCUS_EMAIL_ENABLED is explicitly true, dispatch cancels those emails without forwarding them or accumulating a backlog. This setting governs handovers only. Legacy intake can still notify staff during observation, so use isolated fixtures for testing. Check pending alerts before enabling. A post-response worker handles immediate delivery. The daily 14:15 UTC cron recovers eligible work in batches of five. Reconcile unknown delivery against provider receipts before any manual resend.
- To pause, disable alert delivery and return to observe. Stop automated outbound work first if a return to legacy behaviour would contact customers. Preserve event history and queued receipts. Reconcile pending work and restore compatible relay and flow versions while idle. Do not roll back to a reader that cannot replay the new events. Verify owner state and both logins before resuming.

### Find My JDM immediate handover

A validated version 2 Find My JDM brief with the exact timeline selection “Ready now” is a Ready to Buy instruction, including requests for budget guidance. In observation the drawer proposes Sales and explains the signal. The actual card and owner stay unchanged. In live mode a new qualifying submission enters New Leads, pauses Rush and uses the existing Adam alert path. Missing requirements remain visible. This grants no purchasing authority. Prior records require individual review. Legacy “Right away”, “Within 30 days”, WhatsApp and Exact Quote do not receive this form override.

### Returning customers and timing-based check-ins

In live routing an authenticated inbound message on an archived docket reopens the existing conversation. The most recent staff takeover or customer-facing staff reply establishes ownership until explicit resume. Return these customers to Sales with Rush paused, retain their stage, add attention, and direct the private email link to that owner. For a protected transaction or a paused record with unknown ownership use Adam for review. Opening a card or writing a note does not take ownership. A STOP message alone never reopens the archive.

For a Rush-managed return, retain vehicle, budget and destination evidence. Discard old timing, intent and prompt context. Reassess the new message. Use Nurturing for incomplete evidence, In Conversation for complete qualification, and immediate green handover for a clear purchase instruction. A request for help alone pauses Rush. Active subscribed weekly delivery keeps separate eligibility and still ends at Active Orders.

#### Proposed operating defaults

- Email only. Initiate during a customer email exchange with a known later timeline. Require a direct affirmative answer to the exact permission question in the same thread within seven days. A quote, a Weekly Matches signup, a timing answer and a sales enquiry each confer no scheduled check-in permission. Keep one sequence per docket.
- From consent, schedule 60 days for a 1–3 month search and 150 for 3–6 months. For a specified 2–12 months use 30 days per month less 30 days. Leave unknown timing unscheduled. Send one reminder 14 days after first acceptance and archive 14 days after the second acceptance if still unanswered. Skip mail more than seven days overdue. A reply on either channel cancels the sequence. No automated deletion.
- Daily GET /api/cron/search-checkins at 16:30 UTC requires CRON_SECRET. PIPELINE_CHECKINS_ENABLED defaults to false. Dispatch also requires live routing, DEV_MODE=false, non-preview, SMTP and verified email permission. Duplicate contacts and changed or suppressed destinations are held. A revision claim precedes submission. Treat any claim without a receipt as uncertain and check the provider before taking action. SMTP acceptance does not prove inbox delivery.
- Apply the updated alert migration only after approval. It includes recipient-scoped links, role checks and the Relay checkin event constraint. Verify MARCUS_EMAIL, sender identity, suppression and support inbox reply discovery (relay 46adf37, CHECKIN_REPLY_DISCOVERY=1) with controlled accounts before enabling scheduling. Check new threads as well as existing ones. Pause scheduling first during rollback, keep reply ingestion active and retain event-compatible readers.

## Unified communication timeline

GET /api/agent/pipeline/history?id=<docket UUID> uses the same mapped staff identities as the board. The client combines this private, uncached response with live messages on the selected record. It refreshes historical sources when the drawer opens and every minute while visible. Only the existing pipeline events drive automation, WhatsApp eligibility, takeover, alerts, delivery receipts and retries. A historical message cannot authorize an outbound send.

The legacy reader displays matched customer email snapshots, questions and answers on the website and recorded sent or delivered SMS notices. SMS replies remain outside this release. The relay archive is a text recovery source. WhatsApp excerpts may be incomplete. Files already available to the pipeline still use the staff download endpoint.

### Release and verification

1. After production approval, apply supabase/migrations/20261226170000_pipeline_history.sql. Verify ordinary accounts cannot read the table or call the import function. Keep data and mailbox credentials outside the repo.
2. Generate the complete docket matching list for scripts/export_history.py in the relay repo, including archived dockets. Recheck shared contacts before importing. Use private stdin and stdout. Stop on partial results or unexpected counts.
3. On a secure host with the intended Supabase URL and service credentials, pipe the reviewed JSON array to node scripts/import-history.mjs for preview. With approval, use --apply once and preview again. The second preview should show zero eligible rows. No outreach or event replay is required.
4. Deploy the Docket revision. Verify both staff views against an authorized example, chronological order, mobile layout, private notes, retries, channel changes and role denial. Monitor partial-history warnings. Revert the application if necessary. The separate table can remain dormant. Never resend historical mail.

## Channel availability and mailbox reports

The composer uses recorded inbound WhatsApp traffic on the current number, never recovered excerpts or phone presence alone. SMS is feature-gated and needs the existing allow_sms_reply check. All sends, retries and queued claims must still pass the server checks. A Call link opens the device dialer. Private notes remain available.

After applying 20261229143400_mailbox_bounces.sql, enable MAILBOX_BOUNCES_ENABLED=true on Docket and deploy before enabling the matching relay flag. The authenticated pipeline route accepts mailboxBounce reports only from the relay. The relay validates Google delivery notices against Sent mail. A missing mailbox temporarily blocks that normalized address across dockets and leaves inbound history and marketing preferences intact. The database stores only hashes and timestamps. Reports expire after 30 days and the daily housekeeping job removes expired rows. A saved correction rechecks the new address immediately. Never treat a send acknowledgement as proof of receipt.

To disable the checks, turn off the relay flag and the Docket flag and restart or redeploy the respective service. No history rewrite is needed. Run scripts/mailbox-bounces.mjs with the PGlite test dependency and scripts/staff-pipeline.mjs against an isolated fixture build.

## Retired customer links

Run `node scripts/retired-links.mjs` after an isolated production build. Run `node scripts/staff-pipeline.mjs` to check the Garage, staff history, direct communication and current purchase approvals with fixtures.

Deploy the retirement handlers first. Verify HTTP 410 on /questions and /report with synthetic tokens. Then apply `20261229145500_retire_portal_links.sql` once and confirm both token counts are zero and both defaults are absent. Revocation is permanent. Keep the retirement handlers in any rollback. The staff timeline reads archived rows using staff access. Keep private dealer vehicle details available for purchased imports.
