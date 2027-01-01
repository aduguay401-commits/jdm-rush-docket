# Issues

## 2027-01-01 — Cancellation after a Weekly Matches reservation

Fixed locally. A paid or combined email could proceed after an unsubscribe, and a combined email could include a trial cancelled by staff takeover. The [dispatch check](docs/weekly-worker.md#before-releasing-the-cancellation-fix) now rejects a stale reservation before transport. Keep delivery disabled until the database change and matching worker are released together and verified. A stop arriving after the final check cannot recall a message already in flight.

## 2027-01-01 — Weekly colour discrepancy and gallery contrast

The local page now shows the matches heading, price disclaimer and Saved control on the standard dark Garage background. The 1995 Supra at 60,890 km appeared red while the supplier returned White. The local [colour checks](docs/weekly-sources.md#colour-review) hold its reference across photos and aliases. Confirm the actual exterior and correct photo association before removing the hold. No production records were modified.

This eight-car sample cannot establish the accuracy of colour detection. Include interiors, reflections, multi-tone cars, dark paint and coloured backgrounds in further review. Recheck the signed-in gallery with the deployed application and the matching worker release before activation.

## 2027-01-01 — Visible source details in Weekly Matches photos

Locally mitigated, launch still held. The original scanner also missed two dealer plates in a 36-photo Skyline sample. Version 2 added independent plate checks and footer detection. After visual review, 13 photos across 11 of 20 cars passed. Some small badges are masked and some fallback angles show the interior. This sample was used to tune the detector. Review additional vehicle types, non-text logos and lost matches before activation. A failed detector self-test blocks leases. An individual shortage can still consume a retry attempt. Require an authorized gallery check on the target hosts.

Original finding. All four backup photos displayed supplier references and some Tokyo photos displayed seller branding. The common lib/nurture/weeklyPhotos.ts download path re-encodes pixels for free mail, paid mail and app/api/premium/photo/[id]/route.ts. A neutral filename cannot protect visible text. See [live checks](docs/weekly-live-check-2027-01-01.md). Keep customer sends off until all three paths can use a safe image or hold the listing.

## 2027-01-01 — Controlled backup validation before activation

The [Tokyo installation](docs/weekly-live-check-2027-01-01.md#tokyo-installation) replaced the temporary Rush service after a successful capacity check. A Tokyo outage can disable both inventory paths. The [preview worker](docs/weekly-live-check-2027-01-01.md#worker-and-pilot) reconnected on the next request. Gmail received the three-car pilot in All Mail without the Inbox label. Confirm inbox placement and signed-in gallery access before customer activation.

## 2026-12-31 — First-search timing between weekly exports

Resolved for on-demand modes in the January 1 local build. This historical scheduling issue applies only if the legacy catalog mode is explicitly selected.

A single Wednesday 6 p.m. observation expires Saturday at 6 p.m. Winnipeg time. After expiry a first search may wait several days. The local guard preserves attempts while held. Before promising an immediate first search all week, decide whether to accept the delay or authorize additional refreshes. No extra runs scheduled. Verify the unattended run and warnings separately before customer activation. See [inventory readiness](docs/weekly-freshness.md).

## 2026-12-31 — Verify direct replies to revised multi-vehicle subjects

Open, unconfirmed. Compare lib/emails/weeklyMatches.ts at b29ec2b with the Rush relay at 871a68e and its actual deployed revision. If a provider replaces the parent ID and a plain reply lacks a reference, the older subject fallback may miss it. Test positive and unrelated replies offline and preserve recipient checks. Enquire drafts retain explicit references. See [the handoff](docs/weekly-handoff-2026-12-31.md).

## 2026-12-28 — Deployed, activation pending

Production approval and inventory verification are complete. The new billing date helper's mutable search path warning was resolved. Local Node and production PostgreSQL differ on the expected UTC offset in February 2028. PostgreSQL preserves Winnipeg wall time through all 48 month-end tests. Check the application and database timezone versions together before enabling billing. Earlier production preparation entries are historical. See docs/weekly-completion.md for outstanding activation decisions.

## 2026-12-28 — Search eligibility and overlap

Resolved in the release candidate. Use the actual trial start for chronological tie breaks. Generic Toyota Hiace searches accept positively identified Van and Wagon labels. Keep body-specific searches strict. Unknown labels still hold the batch. Pending production approvals remain in docs/weekly-completion.md.

## 2026-12-27 — Delivery and inventory follow-up

Resolved in the release candidate. Late loss of the last qualifying receipt now puts the account under review. A scheduled cancellation ends when its payment goes under review. Keep held credit frozen for reconciliation. A blocked address no longer implies voluntary forfeiture.

Resolved December 28. The replacement scanned all 505 catalog pages, published 1,211 verified listings and passed a three-option combined recheck. The start time remains the freshness reference.

## 2026-12-27 — Release gates

The earlier six-migration and host verification blockers are resolved. See docs/weekly-completion.md for the nine pending migrations and staged verification. Await verified email delivery and complaint callbacks, controlled SMS routing, live merchant confirmation, final terms, outreach scope, photo permission and production approval. Existing number has a callback. Preserve it until the routing decision. Keep notifications to Marcus disabled.

## 2026-12-27 — Production preparation follow-up

The earlier missing configuration list is superseded by docs/weekly-release.md. Private Vercel settings cannot be read back with the local CLI. Confirm behavior after the authorized deployment. The shared gateway credential is intentionally not staged until relay host identity is verified. The live schema still needs the six documented changes. Preserve the existing active search and verify bounce and complaint ingestion separately. No deployment or activation in this step.

## 2026-12-27 — Free trial activation remains off

Missing settings and partial responses are now handled locally. The production environment name inventory lacks weekly configuration on both applications. Verified provider event ingestion, protected delivery infrastructure, a fresh catalog after the scraper hold, and controlled inbox confirmation remain open. See docs/weekly-release.md. A successful database suppression test only proves behavior after a verified event has been recorded.

## 2026-12-27 — Weekly photo path collision

Resolved locally. The same reference check that kept private identifiers out of emails also blocked hosted inventory photos needed to construct those emails. The verified downloader now handles those paths privately. Full crawl and fresh live supply checks are deferred until the build is finished at Adam’s request. Do not treat the saved catalog as fresh.

## 2026-12-27 — Inventory privacy release checks

Pending production authorization. Confirm the existing profiles, grants, storage policies and active database views before applying 20261227020000_agent_source_privacy.sql. Release the server and migration together with the pipeline enabled. Check both staff roles and customer access. Coordinate the website, crawler, relay and replacement of old public feed snapshots and caches. Restrict any old public objects separately.

Files may contain information in pixels, document text or metadata. Adam must inspect before sharing. Revoking access prevents future downloads and cannot retrieve existing copies. Text filtering detects recognized references and cannot guarantee removal of indirect clues or arbitrary obfuscation.
## 2026-12-26 · Weekly Matches housekeeping

December 27 update. Cleanup, exception alerts and mailbox size checks are implemented on the feature branch. A read-only support mailbox scan measured about 31.4 MB. Shared Google quota is unavailable through this connection. Thresholds require actual account budgets. Before live activation, verify production backup restoration, deployed IMAP connectivity, the production report and the trial and housekeeping migrations. No live changes. The app stores no temporary Weekly Matches photos on disk. Only its new healthy housekeeping telemetry has an automated 30-day expiry.

## 2026-12-26 · Live Weekly Matches findings

December 27 update. Tokyo pagination passed in an isolated live test. The deployed bot is unchanged. Three newly scraped listings and images passed a Docket integration test. The clean full catalog validation job started locally under jdm-weekly-stock-validation.service. Check completion and row count before publication. Production relay SSH host identity verification remains outstanding. Release requires deploying the gateway and bot, activating the dedicated verified feed, and testing availability, reply discovery and the existing consent and release gates. Keep all delivery flags off.

## 2026-12-26 · Trial release checks

Weekly campaigns and check-ins remain off. Adam confirmed the mailing address on December 26. Verify the deployment schedule and runtime support, current account/duplicate suppression records, complaint and bounce ingestion, provider health, supplier completeness, SMTP acceptance and reply discovery before customer release. Langflow verification and the first Adam-only inbox test were completed during the subsequent integration check. Keep Marcus handover emails disabled. Halifax needs manual pricing and has no automated trial action. Anonymous identity deduplication uses normalized email. Linking a customer account also limits repeat trials when the customer ID is already known. Reconcile prior aliases manually. Review retention of minimal eligibility and suppression records before erasure requests. Subscription payments and SMS remain future work.

## 2026-12-26 · Garage transition

Local change ready for review. Deploy the Docket release after approval. No migration or customer outreach is required. Keep legacy question and report tokens valid. Existing open Garage message tabs must use email or WhatsApp for new replies. Existing active and completed totals retain the previous docket grouping, including archived records in the completed group.

## 2026-12-26 · History recovery

Production migration, application deployment and reviewed import pending. Repeated addresses, ambiguous or missing numbers, unlinked mailbox threads and historical attachments remain outside automatic recovery. Do not infer customer intent or merge histories based only on an address. The old WhatsApp queue is partial. Keep SMS sending separate from the historical SMS log.

## 2026-12-26 · Pre-activation review

Local fixes address the tested false readiness, missed staff requests and opt-out gaps. Confirm rollout with compatible relay and controlled mailbox testing before live routing. Docket withdrawal is scoped to the matching record. Shared identities, marketing preference reconciliation and re-consent need review. Staff should check the 27 cards with overlapping email records before any migration. Real historical inbound context was available for only one New Leads card.

## Phase 1 release checks · 2026-12-25
- Resolved locally on December 25. Both staff roles now resume a recipient-specific alert after login. Handover dispatch has a separate default-off agent permission. Keep agent emails disabled. Legacy observation intake still has its own notification path. Use synthetic accounts on loopback only.
- The alert migration passed clean installation, reapplication and upgrade from 4951dfd with purchase constraints on disposable PostgreSQL. Reapply the revised SQL explicitly if the previous version was installed. Confirm actual deployment configuration after release.
- Observation went live with 4951dfd. Local follow-up recognizes version 2 Ready now submissions. Local replay now protects the historic staff-managed opportunity. Repeat the review after any deployment before processing historical cards.

- Staff comparison remains pending. The aggregate New Leads snapshot had 67 Exact Quotes among 92 cards and 56 distinct quote email addresses. Counts do not establish qualification, consent or unique customers. Review the private dry run before moving any historical record.
- Qualification recognizes conservative English patterns. Compare real phrasing and any Langflow-only proposals against staff judgement. Verify the versioned flow on a copy, then verify both channels, alert delivery and signed-out return with controlled accounts. No production flow, migration or setting changed.
- Weekly subscription lifecycle, customer confirmation links, quote retry deduplication, SMS and billing require later work. Independent weekly eligibility during takeover is implemented locally for live routing only. No trial, charge or marketing permission follows from Phase 1.

- Before activating email, verify the sender postal address, Marcus mailbox and suppression propagation. Test alerts, STOP, consent, mail threading and an interruption after SMTP submission with controlled accounts. Confirm the 14-day final grace period and timing defaults. Shared addresses require manual review. No live migration or automated contact was included.

## Direct production cutover · 2026-12-23

- Adam chose production instead of a paid staging branch. Core staff and relay release supersedes the staging hold below for 021 and 022 only. Verify the live bridge with a read-only gate request before activating relay traffic.
- Keep PIPELINE_ADAM_EMAIL_DISABLED=true until the relay has a verified grant for Adam. Do not share mailbox credentials in chat. Historical messages are not imported. Existing non-new dockets begin with Rush paused. There were no active follow-up sequences at preflight.
- Purchase approval and weekly delivery are independent of this release. The combined agreement is a draft. No active consented weekly subscribers were present during preflight. Confirm provider configuration and content before enabling customer delivery.

## Hosted staging baseline · 2026-12-23

- Blocked pending an isolated Supabase target and authenticated preview configuration. The only visible project is used by the main Docket app. No branch was listed. Confirm test-only Langflow, Gmail and WhatsApp destinations before enabling delivery.
- The hosted migration ledger contains only docket_workspace. A clean PostgreSQL 17 replay fails at 004 (missing research_draft), 005 (quoted policy names), 010 (bare literals and invalid function delimiter) and the purchase migration (missing agreement_signatures). Migration 006 also differs from the hosted profiles table, which keys id directly to auth.users and has email instead of user_id.
- Use a verified schema-only baseline without customer data. Check staff profile mapping, legacy docket columns, one signature per docket, auth triggers, private storage, policies and grants before applying 021, 022 and the three timestamped pipeline migrations. Do not replay 001–020 over an existing database.

## Weekly Japan Matches staging · 2026-12-23

- Keep delivery off pending a synthetic provider test, migration review, verified support mailbox permissions, approved photo origins and confirmation of sender details. Existing Monday sends stop when this release is installed without enabling its replacement.
- Validate real ASNET labels and source freshness. Unrecognized models, unsupported destinations such as Halifax, uncertain duplicates, unsupported mileage inputs and vehicles on the age boundary can yield fewer or no matches. Review free-text restrictions manually. Photos require a customer-safe public host.
- Review the proposed minimum price drop of both 5% and CAD 500 for repeats, 24-hour follow-up spacing and the hold on human-led dockets. Confirm unsubscribe scope for multiple dockets sharing one email. Load-test the sequential cron against supplier latency, host execution limits and full history volume before rollout. A timeout after reservation requires manual delivery reconciliation.

## Purchase release checks · 2026-12-23

- Keep purchases disabled. Obtain review of the combined agreement, especially which schedule governs deposits, refunds and cancellations. Remove draft labels and bump the version together. Confirm the deposit instructions and acceptable evidence for link responses.
- Validate Garage registration, account binding, real signing, licence upload, vault download and duplicate submission on isolated Supabase staging. Confirm signature schema, role grants, storage policies, retention and historical records before migration. Review expired or incorrect invitations manually. No automatic replacement of signed agreements.
- Check email and WhatsApp delivery with approved test recipients, including forwarded and expired links. Exclude authorization URLs from telemetry. Verify handling of replies that quote a link. Retire remaining legacy report and proposal entry points only after staging and cutover review.

## Communications staging · 2026-12-23

- Disabled pending approval. Test migration 022, bucket policies, mailbox grants, webhook routing, cross-channel handoff and the companion relay on isolated staging. No production schema or live providers were used. Review historical active vs paused orders before enabling. Review storage retention for orphaned uploads and held messages.
- Check large history performance before rollout. Contact matching currently reconstructs the pipeline, including event history. Reconcile ambiguous contacts and historical mailbox threads separately. Test messages with hidden WhatsApp numbers and multiple open orders. Confirm external owner commands and tools comply with takeover before switching traffic.
- In-flight provider operations cannot be recalled. Review unknown deliveries against provider records. Inbound media forwarding is best effort. Review the original message when an upload fails. Legacy scheduled follow-ups can advance before their last delivery check. Reconcile skipped sequence entries during staging.

## Sales pipeline integration — 2026-12-23

- Staff backend remains disabled. Before enabling it, validate the agreement schema, migration 021 grants, history retention on docket deletion and concurrent edits in an isolated staging database. Reconcile legacy records and audit signature provenance. See PIPELINE.md.
- Staff drafts and unresolved conflicts are in memory only. Before adding dashboard navigation, guard in-app route changes against losing drafts. The current isolated page has no internal navigation links.
- Before connecting real data, verify effective customer column grants, agent deposit permissions and generic status handlers against the designated Adam-only activation rule. Current migration 008 is record-scoped and the existing agent docket endpoint permits a deposit update. Production permissions were not inspected.
- Replace report-based method selection before retiring legacy report entry points. Preserve historical agreement versions, completed purchases and customer-facing links.
- Complete a real-device review of the mobile keyboard and swipe behaviour. See PIPELINE.md for remaining integration and retirement gates.

## Staff workspace activation — 2026-12-16

- Owner-run Supabase migration 020 enables team scheduling, manual contact logs and admin deal totals. See DASHBOARD_GUIDE.md. No live migration was applied during development.
- Calls and WhatsApp use staff-entered summaries. No external message sync or automatic outreach was enabled. External calls and email outside Docket are absent from metrics unless logged.

## Pending release — 2026-12-16

- Deploy Docket qualification before the Imports form. Verify the first genuine saved brief, preferred contact, staff notification and receipt after launch. Old unversioned integrations retain their prior contract.
- The rolling summary counts Docket questions and answers within each archive view. Review external conversations separately after 30 days. Staff handle preferred channels manually. No marketing enrolment or SMS verification added.

## Pending release — 2026-10-04

- codex/rush-saved-lead-receipt: authenticated response header for website conversion attribution, approved by Adam. Requires final verification and deployment approval. Deploy before website companion codex/rush-email-conversion.
- Verify matching existing proxy authentication in production and genuine saved-lead attribution. Saved intakes whose notifications fail remain undercounted under the existing handler.


## Open

### 2026-09-13 - Three agent write APIs lack role guards; safe verification held

Independent source confirmation: proceed, send-questions and research/[id] POST handlers write via service role without staff authorization at baseline 0070afe. Local feature implementation now adds existing requireAdminOrAgent as the first handler operation and 35 real-helper regression tests (full suite 40/40, genuine red-before-green). Pending authoritative gate, review/QA and human merge approval; not deployed or considered closed. Product/context questions are consolidated in `docs/product-map.md`.

Authoritative gate is held: its default dotenv symlinks load root secrets. Namespace dummy-fixture masking/loopback proof passed, but real-gate isolation is not yet authorized; offline Google Fonts and supported worktree runtime attachment remain verification prerequisites. No production testing or deployment claimed.

### 2026-07-04 - Migration 012 must be applied before Nurture Phase 3B runtime QA/go-live

Nurture Engine Phase 3B writes to `nurture_email_sends`, which is created by `supabase/migrations/012_nurture_phase3_matching.sql`. Adam is applying this migration in production Supabase. Runtime QA of /api/cron/nurture-matches and final launch should wait until migration 012 is live.

### 2026-06-28 — Phase 2 agreement schema and buckets must be applied before runtime QA

The Phase 2 agreement engine code depends on Adam-run SQL for `agreement_signatures`, `document_access_log`, `dockets.agreement_sent_at`, and the private `customer-documents` / `signed-agreements` storage buckets. Codex did not run SQL or create buckets per dispatch. Runtime QA should wait until Adam applies the provided SQL.


### 2026-06-25 — Reviewer blocker: customers self-select policy missing

Reviewer found that `public.customers` RLS had no authenticated self-select policy, causing 008/009 ownership subqueries to return zero rows. Fixed in migration 009 with an idempotent `customers_select_self` policy at the top. Adam must run the added statement separately because the first 009 was already applied to production.


### 2026-06-25 — Migration 009 must be applied before runtime QA

Stage 0.4 customer portal child-table reads and message inserts depend on `supabase/migrations/009_customer_dashboard_child_rls.sql`. Codex wrote the migration but did not apply SQL to production. Adam must apply 009 before QA performs runtime verification of `/account/research`, `/account/messages`, and customer message posting.

## Resolved

- 2026-12-23 — Weekly matches repeated the vehicle from the originating quote. After excluding its group, three simultaneous local runs sent one captured email containing two distinct alternatives. The original reference was absent.
### 2026-07-09 - Agreement engine could send a defaulted Auction contract on quote-only dockets

QA-confirmed on prod: a docket with only selected_path="quote-endpoint" (no customer path choice) showed an enabled Send Agreement button and, if sent, generated a legally-binding Auction agreement by default (pickTemplate defaulted everything non-private_dealer to Auction; the send/sign guards only checked for a truthy path). Fixed on fix/agreement-path-guard via a canonical resolveChosenPath() threaded through all five agreement path gates; quote-endpoint/null now resolve to no-path and are refused at the dashboard button, the send API, the customer sign API, and the sign page. Pending isolated gate + review + merge.

### 2026-07-09 - ReportClient real-chosen-path narrowing now uses the shared helper

The decision-state narrowing in app/report/[token]/ReportClient.tsx duplicated the real-chosen-path check inline. It now imports isRealChosenPath from lib/agreements/templates.ts (the single source of truth, derived from REAL_CHOSEN_PATHS), and resolveChosenPath was routed through the same predicate - so there is exactly one definition of what counts as a real path. Pure no-behavior-change (identical result for auction/private_dealer/quote-endpoint/null). The approve-route payload validation still inlines its own literal check by design (a request-boundary 400 guard, not the shared narrowing); left as-is intentionally.

### 2026-07-04 - Migration 011 applied for Nurture Phase 2

Checkpoint and Phase 3A runtime state confirm migration 011 is live: Docket marketing consent fields, `lead_consent_events`, and `lead_saved_searches` are available, and Phase 2 shipped successfully.


### 2026-07-04 - Migration 010 applied for Nurture Phase 1

Checkpoint/schema gate confirms production now has `dockets.lead_source`, `lead_source_set_at`, and `lead_source_detail`, and Phase 1 shipped on main. The earlier Adam-run prerequisite is no longer open.


### 2026-06-28 — Phase 2 pre-SQL portal safety rework

Reviewer/QA found that selecting `agreement_sent_at` in shared customer portal context made existing /account pages 500 before Adam applied the Phase 2 column. Fixed by removing it from the shared select and fetching it only in the document vault with a missing-column fallback.

### 2026-07-11 - Agent dashboard had no archiving and no triage

The agent dashboard (app/agent/dashboard/page.tsx) — where Adam actually works — listed every non-archived docket in one undifferentiated urgency-sorted scroll, with no way to archive stale quote leads (admin had archiving; the agent side did not) and no fast way to see "what needs me now". Fixed on feature/agent-triage: a dedicated agent-authed PATCH route (app/api/agent/docket/[id]/route.ts) for is_archived/is_flagged, manual archive only (no auto-archive; cron untouched), a Show-archived view with Unarchive, triage chips (Needs You / Working / Cold, default Needs You) derived from the existing urgency priority, a per-card buy-signal temperature badge (Hot/Warm/Cold), and a pin toggle (is_flagged) that floats dockets to the top of the current view. No schema changes (all columns already existed). Pending isolated gate + Reviewer/QA + merge.

### 2026-07-11 - One person's many dockets read as many hot leads

Every new search/quote spawns a new docket, so an engaged buyer (real case: Jordan Warwick, 5 active Hot-badged dockets) inflated the agent dashboard into what looked like 5 hot leads. Fixed on feature/docket-grouping (display-only, no schema/endpoint changes): dockets from the same person (customer_id, else normalized email) now stack into one expandable card with a single group temperature badge, docket count, summed unread, and a most-urgent-member summary on the collapsed header; expand shows each member as its full normal card with pin/archive intact. Groups form only among dockets passing the current filters; a single passing member stays a normal card. Pending isolated gate + Reviewer/QA + merge.

### 2026-07-11 - Public intake endpoints had no spam defense

/api/system/quote and /api/system/intake created dockets and sent real emails with no honeypot, rate limit, or per-address caps — a spam flood would clutter the pipeline and, worse, burn sender reputation so real customer mail lands in spam. The long-standing TODO in quote/route.ts ("add CAPTCHA + per-IP rate limiting to all public form endpoints") is now addressed. Fixed on feature/intake-guardrails with a 4-layer fail-open stack (L1 honeypot+fill-time silent discard, L2 per-IP 5/hr via new intake_events table, L3 per-email 4 dockets/24h with note-append, L4 welcome-email 2/24h cap) in lib/intake/guardrails.ts, wired into both endpoints. Genuine repeat interest is never hard-blocked; every layer degrades to today's behavior on any error. Requires Adam to run supabase/migrations/013_intake_events.sql (Layer 2 fails open until then). Pending gate + Reviewer/QA + SQL run + merge.

### 2026-07-12 - Agent dashboard mixed the quote-nurture funnel with the sales funnel

The agent dashboard listed unengaged exact-quote leads (a nurture audience the nurture engine already handles) alongside real working leads, inflating the sales view. Fixed on feature/funnel-split (display/classification only): new isWorkingLead helper (account holder OR find_my_jdm OR any engagement OR pinned OR status past "new"); default dashboard shows working leads only with triage/grouping/pins scoped to them; unengaged quote leads collapse into a quiet Quote Pool band (N leads · X conversions · Y this month, collapsed by default) that expands to the same grouped cards. Promotion is automatic/computed — any engagement signal moves a pool docket into the working list on next load; pin/archive still work from pool cards. Lead-view tabs removed (decluttering). No schema/endpoint/cron/nurture changes. Pending gate + Reviewer/QA + merge.

### 2026-07-12 - Stage 2.5 Purchase Close-Out gate was never built

The lifecycle roadmap's Stage 2.5 (two-part signed+paid gate + Move to Delivery) had no UI, even though the first real customer already signed and paid. Built on feature/purchase-closeout (no schema — columns exist): a Purchase Close-Out section on the agent docket page showing agreement_signed + deposit_paid, a Mark/Unmark Deposit Paid action via the agent PATCH route (whitelist += deposit_paid only), and a Move to Delivery action (visible only when both green) that sets a new sold_in_delivery status via a dedicated endpoint with a server-side gate re-check and status-history write. sold_in_delivery added to every status label/line/progress/stripe/urgency map across agent, admin, activity feed, and customer surfaces (positive customer wording, never snake_case), buckets as Working with an "In delivery" line, and is hard-excluded from the follow-up cron (plus any agreement_signed docket). Pending gate + Reviewer/QA + merge.
