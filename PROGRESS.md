# Progress

## 2027-01-01 — Weekly replies, takeover and cancellation

Step 2 passed offline on fix/weekly-digest-cancellation. The installed worker, website, live database, delivery settings and billing stayed unchanged.

- lib/nurture/provider.ts, lib/nurture/weekly.ts and lib/premium/dispatch.ts check consent at transport time. A digest that fails the final check is skipped. An inconclusive check holds the reservation for review.
- supabase/migrations/20270101223517_weekly_digest_release.sql adds one-time authorization for paid and combined emails. scripts/premium-digest-sql.mjs exercises late takeover, unsubscribe, ownership and search changes, paid term cancellation, duplicate authorization and ambiguous completion.
- lib/nurture/provider.test.ts and lib/premium/dispatch.test.ts verify transport ordering and suppression. lib/pipeline/weeklyHistoryServer.test.ts covers ASNET identity, missing or invalid estimates and both reply timeouts.
- docs/weekly-worker.md and ISSUES.md record the release dependency and limits. All 785 tests, type checking and isolated production build passed. Lint passed with six existing warnings.
- Four disposable database suites and six additional provider and lifecycle replays passed. The relay at 1ffd68d passed 511 checks and two synthetic mail thread replays. Both staff takeover paths recorded the second message with zero automated replies after takeover.

## 2027-01-01 — Weekly gallery contrast and colour checks

Local feature/weekly-gallery-safeguards. Release and activation remain separate. No installed worker, customer, billing or website changes.

- app/account/weekly-matches/page.tsx uses the Garage background and PageShell. scripts/premium-browser.mjs exercises the page with a synthetic session at 375, 390, 768 and 1280 pixels, including the Saved filter, a missing photo and a successful load.
- lib/nurture/weeklyColour.ts and weeklyPhotos.ts withhold a reviewed listing by a source-specific digest, skip pronounced colour conflicts during selection and gallery replay, and allow other ranked vehicles to fill open slots. The 1995 Supra remains unconfirmed.
- lib/nurture/rank.ts, weekly.ts and lib/premium/matching.ts check identity across both passes and hold an all-conflict result. lib/nurture/replies.ts prevents a disputed recheck from confirming availability.
- lib/nurture/weekly.test.ts, weeklyInventory.test.ts, weeklyPhotoPrivacy.test.ts and lib/premium/matching.test.ts cover inconsistent colours, alternate angles, backfill, gallery rechecks and source isolation. All 778 tests and 16 preflight cases passed. Type checking and the isolated production build passed with placeholder public Supabase settings. Lint passed with six existing warnings.
- docs/weekly-sources.md and ISSUES.md record the targeted sample, operational limits and remaining verification.

## 2027-01-01 — Worker connection and single-recipient preview

- docs/weekly-live-check-2027-01-01.md records automatic reconnect, two live backup passes, three screened free matches, five Premium replays and one isolated SMTP preview to Adam. Gmail confirmed receipt in All Mail. Inbox placement remains open.
- docs/weekly-worker.md, docs/weekly-sources.md and ISSUES.md record the new connection and remaining checks. Companion stock commit 77e944d contains the installed connection files. Docket documentation only. No customer delivery, activation or deployment.

## 2027-01-01 — Tokyo backup audit closeout

- docs/weekly-live-check-2027-01-01.md records the ASNET overlap, Tokyo hosted checks and manual tunnel recovery. docs/weekly-sources.md and ISSUES.md reflect the Tokyo installation, shared host limitation and remaining worker connection. Stock commit f287c28 contains the service files. Documentation only in Docket. No customer activation.

## 2027-01-01 — Hosted backup rehearsal

- docs/weekly-live-check-2027-01-01.md records live eight-car Skyline and Supra checks, forced rechecks, an injected primary failure, a three-match draft and a five-match Premium replay. All five gallery replays matched. No customer transport or database was involved.
- docs/weekly-sources.md and ISSUES.md distinguish the temporary private test service from permanent routing and record the shared-host limitation. Companion stock f58f095 documents the test deployment. Docket changes are documentation only. No Docket deployment or delivery activation.

## 2027-01-01 — Independent plate detection and expanded live sample

Local feature/weekly-plate-screening. No production changes, website inventory refresh, delivery, billing or service installation. The existing Rush host does not expose the private backup path.

- scripts/weekly-photo-regions.py and lib/nurture/weeklyPhotoReview.ts check a pinned local ONNX plate model alongside the text detector. A synthetic fixture must pass both before leasing. The real runtime check passed with the expected model and rejected a different one. .env.example and docs/weekly-worker.md describe private setup.
- lib/nurture/weeklyPhotos.ts checks for tall banners, permits a single additional correction for small disjoint labels and requires reviewed version 2 bytes in the gallery. The scanner holds ambiguous wheel regions. lib/nurture/weeklyPhotoPrivacy.test.ts covers the correction limit, crop and replay. Updated scanner doubles in lib/nurture/{weekly,weeklyPhotos,weeklyInventory}.test.ts and lib/premium/matching.test.ts.
- docs/weekly-live-check-2027-01-01.md, docs/weekly-sources.md and ISSUES.md record selection, timing and rollout limits. Two live eight-car passes repeated all listings. Thirteen final photos covered eleven cars. Docket rendered three free and five Premium matches on simulated outage with verified gallery replay. More unseen samples and hosted validation are still needed.
- Passed 772 tests, 16 release checks, build, type check, lint with six existing warnings, isolated SQL, and Chromium checks at 390 and 1280 pixels in both inventory modes.

## 2027-01-01 — Weekly photo screening and local backup rehearsal

Implemented locally on feature/weekly-photo-privacy with stock companion 797729b. No push, deployment, production configuration change, worker activation, website refresh or customer messages. Launch remains held for coverage, hosted verification and operational readiness.

- lib/nurture/weeklyPhotoReview.ts and scripts/weekly-photo-{regions.py,requirements.txt} add isolated CPU text detection and a positive self-test. .env.example documents the private interpreter. lib/nurture/weekly.ts, scripts/weekly-worker.mjs and scripts/{check-weekly-preflight,weekly-preflight}.mjs hold work before leasing if screening fails and require external worker mode in the release checklist.
- lib/nurture/{weeklyPhotos,weeklyInventory,targetedStock}.ts verify same-car alternates, crop private stock footers, screen and cover small labels, rescan and skip unsafe angles. lib/premium/matching.ts limits concurrent photo work. lib/emails/weeklyMatches.ts prevents remote image fallback on trials. app/api/premium/photo/[id]/route.ts verifies replayed gallery bytes for accepted presentations.
- lib/nurture/{weekly,weeklyInventory,weeklyPhotos,weeklyPhotoPrivacy,weeklyWorker}.test.ts and lib/premium/matching.test.ts check the worker and photo handling. Passed 769 tests, 16 configuration checks, type check, production build, isolated SQL and browser checks in both modes at 390 and 1280 pixels. Lint passed with six existing warnings.
- docs/weekly-live-check-2027-01-01.md, docs/weekly-sources.md, docs/weekly-worker.md and ISSUES.md record the external runtime and limitations. Three photos from ten sampled vehicles passed. The loopback HTTPS rehearsal verified both draft types, gallery replay and primary recovery after an injected failure. Review more visible content before release.

## 2027-01-01 — Controlled live provider searches

- docs/weekly-live-check-2027-01-01.md records the actual Tokyo two-pass search, bounded direct backup searches, live photo downloads, offline automatic fallback and no-send email rendering. All 42 first-pass usable Tokyo listings repeated at the same calculated price. Companion correction 03dc8ac handled promotional catalog rows.
- ISSUES.md and docs/weekly-sources.md flag visible source details as a launch blocker. All four backup photos retained supplier references. Some primary photos showed dealer branding. Raw images and provider records are excluded.
- Documentation only in Docket. No customer send, production deployment, worker activation or website refresh.

## 2027-01-01 — ASNET primary with optional automatic backup

Built and verified locally on feature/weekly-source-fallback. The January 1 plan supersedes the scheduled catalog proposal. No production push, timer, supplier crawl, service start, database change, billing change or send. Companion targeted lookup 17e545a is disabled by default.

- .env.example and lib/nurture/deliveryConfig.mjs configure source-specific release gates. lib/nurture/weeklySources.ts and weeklyInventory.ts reuse the Tokyo adapter and classify failures. targetedStock.ts validates scoped backup data and rank.ts shares strict model matching. weeklyPhotos.ts adds opt-in aggregate counts.
- lib/nurture/weekly.ts and lib/premium/matching.ts restart both passes after primary failure. lib/nurture/replies.ts checks the selected vehicle's original source in automatic mode. lib/housekeeping.ts limits old feed warnings to catalog mode.
- app/api/agent/pipeline/weekly/stock/route.ts and components/pipeline/WeeklyStock.tsx display on-demand mode to Adam without searching or exposing provider names in shared UI code.
- lib/nurture/{activation,weekly,weeklyInventory,weeklyWorker}.test.ts, lib/housekeeping.test.ts, lib/premium/matching.test.ts and lib/pipeline/weeklyHistoryServer.test.ts cover privacy, recovery, outage, unsupported configuration, empty searches and takeover. scripts/check-weekly-preflight.mjs and scripts/staff-pipeline.mjs extend release and browser checks.
- Passed 762 tests, 15 release checks, type check, build, lint with six existing warnings, offline SQL and both mobile and desktop fixture modes. See [source rollout](docs/weekly-sources.md), docs/weekly-freshness.md and ISSUES.md for scope and outstanding live checks.

## 2026-12-31 — Weekly inventory safeguards and Adam dashboard

Built and verified locally on feature/weekly-freshness with companion inventory commit 37b99a4. No deployment, fresh crawl, customer send, worker activation, timer installation or production data change. See [inventory readiness](docs/weekly-freshness.md).

- lib/inventory/japanStock.ts, lib/nurture/weeklyInventory.ts and lib/nurture/deliveryConfig.mjs validate dedicated exports and share the 72-hour cutoff. lib/nurture/weekly.ts and scripts/weekly-worker.mjs hold due trials before leasing and report the hold.
- app/api/agent/pipeline/weekly/stock/route.ts returns aggregate status to Adam only. components/pipeline/Board.tsx, Nurturing.tsx, WeeklyStock.tsx and pipeline.css show expiry, queue timing and delivery status in Lead Nurturing.
- lib/housekeeping.ts, lib/housekeepingMail.ts and .env.example add opt-in nightly warnings and a separate Friday coverage check. No customer messages or new database tables.
- lib/inventory/weeklyStock.test.ts, lib/nurture/weeklyWorker.test.ts, lib/housekeeping.test.ts and scripts/staff-pipeline.mjs cover validation, queue holds, recovery, warnings, privacy and layout. Passed 734 tests, 10 preflight checks, isolated SQL, lint with six existing warnings, type check, build and loopback Chromium at 390 and 1280 pixels.
- ISSUES.md records the first-search timing gap. Exact queue times use UTC with a countdown because some clients disagree with database Winnipeg time.

## 2026-12-31 — Weekly Matches published and handoff recorded

Adam approved the corrected personal Gmail preview. Docket main advanced from 0c81aa0 to b29ec2b. Vercel deployment dpl_AWUnJ6ifA86eNMvquSgJpmYjNq49 went Ready and received the production alias. Release verification passed 724 tests, lint with six existing warnings, type checking and the production build. Direct HTTP checks encountered a Vercel checkpoint. Authenticated deployment checks verified the font and CORS, staff login and redirect, and safe confirmation-page requests. Premium remained gated. No campaign or billing setting changed.

- docs/weekly-handoff-2026-12-31.md records the release, product decisions, file map, verification limits and next-session checklist.
- docs/weekly-completion.md updates the development status and preserves historical activation evidence.
- ISSUES.md records a possible direct-reply discovery gap for multi-vehicle subjects. Verify offline first.

Documentation closeout only. The release above supersedes the local-only status of the three preceding implementation entries.

## 2026-12-31 — Weekly Matches link verification and design sign-off

- Adam approved the email style. The “Preview Ready” draft was exclusive to the personal preview. Customer emails use a secure confirmation page. Enquiries include the selected reference and vehicle in the support email.
- `app/account/weekly-matches/page.tsx` evaluates Premium availability at request time so a disabled build cannot cache a 404 after enablement.
- `app/weekly/stop/[token]/route.ts` validates the browser origin against the configured public URL behind TLS proxies. `lib/premium/stop.test.ts` covers confirmation, external origin rejection and failed cancellation.
- Tested the three trial editions and paid digest with fixture data, mobile and desktop Chromium, mocked storage and no live customer actions. Checked enquiry subjects and bodies, support destination, confirmed sales promotion, account login return path, account controls, trial signup, browser unsubscribe and both mail-client one-click endpoints.
- Passed 724 tests, lint (six existing warnings), type check and production build. Design locked locally, no deployment or production database changes.

## 2026-12-30 — Weekly Matches preview fidelity

- Compared received Gmail HTML with the sent payload and approved mock. The first implementation retained inset cards and only declared the font name.
- `lib/emails/weeklyOpening.ts`, `lib/emails/weeklyMatches.ts` and `lib/premium/digest.ts` restore headline breaks, edge-to-edge photos, compact ranks, price dividers and enquiry arrows. Keep explicit vehicle references for customer replies.
- `public/fonts/manrope-latin.woff2`, `public/fonts/Manrope-OFL.txt` and `next.config.ts` provide the website font and a cross-origin header for that public asset only. Clients blocking web fonts retain a system fallback.
- `lib/emails/weeklyMatches.test.ts` and `lib/premium/matching.test.ts` verify the revised markup. All 722 tests, lint (six existing warnings), type check, production build and local font response passed. Tested five browser widths with font enabled and blocked. Local correction only, no second send or deployment.

## 2026-12-30 — Weekly Matches branded email

- `lib/emails/weeklyOpening.ts` shares the Manrope-first design, five rotating headlines and personalized copy drawn from the first listing. The trial starts with “Your next…” and uses “More…” on the second edition. Empty updates skip marketing headlines.
- `lib/emails/weeklyMatches.ts` updates the trial layout, subject, price preview and shared vehicle cards. `lib/premium/digest.ts` uses the same opening for paid and combined emails.
- `lib/premium/history.ts` and `lib/premium/dispatch.ts` count distinct recorded emails with vehicles for paid rotation, excluding invitations. No new storage or AI calls. History pruning can affect rotation.
- `lib/emails/weeklyMatches.test.ts` and `lib/premium/dispatch.test.ts` cover personalization, rotation and combined deliveries.
- Local validation complete. 722 tests, type check, lint (6 existing warnings), isolated production build and five viewport checks passed. Gmail received a single SMTP preview with sample data and safe draft links. Production Resend, live actions and scheduling were not triggered. Awaiting approval for release.

## 2026-12-29 — Legacy customer link retirement

- `app/account`, `lib/customer`, `app/admin`, `app/agent` and `lib/admin` remove portal conversations, report screens and creation controls. `lib/pipeline/legacyHistory.ts` keeps archived questions visible to staff.
- `app/api`, `middleware.ts`, `lib/urls.ts` and `vercel.json` retire report and Q&A links, approval handlers, reminder delivery and token issuance. Removed unused report email, deposit and legacy scheduler helpers.
- `supabase/migrations/20261229145500_retire_portal_links.sql` revokes both old tokens and removes obsolete Garage permissions while preserving historical rows. Current purchase decisions and agreements remain separate.
- Implementation complete. Verified lint, type check, production build, 720 unit tests, fixture migration replay, `scripts/retired-links.mjs` and `scripts/staff-pipeline.mjs`. See README and PIPELINE for rollout.

## 2026-12-29 — Channel visibility and delivery reliability

- `components/pipeline/{Drawer,Board,useTimeline,pipeline.css}` and `lib/pipeline/{channels,brief,logic,readHistory,types}.ts` show contact availability, authorized SMS replies, phone actions, verified failures and an explanation before sending. The customer controls the WhatsApp reply window.
- `lib/pipeline/{history,store,mapping,relay,automation,mailboxes}.ts`, `lib/email.ts`, `lib/nurture/{provider,weekly}.ts` and `app/api/system/intake/route.ts` enforce email holds separately from consent. Contact corrections leave historical orders intact.
- `supabase/migrations/20261229143400_mailbox_bounces.sql`, `lib/housekeeping.ts`, `.env.example` and `PIPELINE.md` cover private report storage, expiry and deployment. The mailbox feature defaults off.
- `lib/pipeline/{channels,mailboxes}.test.ts`, `scripts/mailbox-bounces.mjs` and `scripts/staff-pipeline.mjs` exercise opt-outs, expiry, deduplication, restored drafts, correction and permission checks. 752 unit tests, isolated browser and SQL checks, type check and production build passed. Lint reported 11 existing warnings, no errors. Production activation pending.

## 2026-12-29 — Staff handover briefing

- `lib/pipeline/mapping.ts` and `types.ts` keep submitted contact and timing preferences and budget ranges separate from editable order values. No backfill, financial commitment or appointment is created.
- `lib/pipeline/brief.ts` builds the reason, relevant customer context and next step from recorded information. `alerts.ts` uses that briefing in staff notifications and withholds supplier references. No new delivery triggers.
- `components/pipeline/Drawer.tsx`, `Routing.tsx` and `pipeline.css` show the briefing and original answers once in the relevant sections. Staff can resolve the flag as before.
- `lib/pipeline/{brief,mapping,alerts}.test.ts` and `scripts/staff-pipeline.mjs` cover source privacy, accuracy, changing readiness, follow-up, staff edits and mobile/desktop layouts. Production build, type check, 747 tests and browser checks passed. Lint passed with 11 existing warnings.
- Email verification and delivery failure handling are separate from this release.

## 2026-12-28 — Hosted pilot follow-up

- The live quote delivered $27,706.79 and the three vehicle email reached the approved inbox. The website receipt rounded to $27,800 and the weekly flow displayed a calculator key. The website correction is separate.
- app/api/system/quote/route.ts preserves both cents digits. lib/importCalculator.ts, lib/pipeline/mapping.ts, lib/emails/weeklyMatches.ts and lib/nurture/{preferences,replies}.ts now format canonical destination keys as readable city and province labels. Existing customer-entered locations are preserved.
- lib/pipeline/readHistory.ts keeps delivered editions accessible to staff after enrollment closes. lib/pipeline/readHistory.test.ts and lib/nurture/destinationLabels.test.ts cover history and all 13 calculator zones.
- Verified 739 automated tests, type-check, lint with 11 pre-existing warnings and isolated production build. Read-only validation of the test timeline showed three matches for staff with the pilot disabled. Historical messages retain their original wording.

## 2026-12-28 — Restricted hosted Weekly Matches test and handover

- lib/nurture/pilot.ts, trial.ts, activation.ts, ready.ts, enroll.ts and app/api/system/quote/route.ts require an authorized website request and a single configured address. Keep the three public weekly switches off. Set WEEKLY_PILOT_EMAIL and WEEKLY_PILOT_TOKEN to match the website only for the test. Never expose the token in browser code.
- lib/nurture/weekly.ts, lib/pipeline/{mapping,readHistory,relay,store}.ts scope matches to the test recipient and allow only the first confirmed edition during the pilot. Scheduled pilot delivery stays off.
- supabase/migrations/20261229023000_trial_handover.sql applied as 20261229023424 after backup. A handover closes the affected free trial and search. One prior test was repaired, leaving one unrelated active search and consent intact. scripts/free-trial-sql.mjs covers stale enrollment and handover during a send.
- lib/nurture/{activation,enroll,weekly,weeklyWorker}.test.ts cover pilot scope and delivery eligibility. Passed 724 tests, type-check, isolated build with placeholder public Supabase settings, and SQL rehearsal. Lint reported 11 warnings and no errors. Hosted validation pending.

## 2026-12-28 — Production release with activation off

- Website 215ea65 and Docket fecc5c3 deployed to their production domains. The relay was backed up, checked for idle state and restarted at 20ec6e3. All runtime Python files matched. No campaigns, charges, SMS or Marcus notifications were activated.
- Applied nine release migrations after backup and restore verification. supabase/migrations/20261229005600_premium_period_path.sql pins the date helper to pg_catalog after an advisor warning. Checked 48 Winnipeg month ends, protected grants and post-deployment counts. The new warning cleared.
- docs/weekly-completion.md and ISSUES.md record production status, release checks and outstanding activation decisions.

## 2026-12-28 — Post-reboot validation and matching corrections

- lib/nurture/weekly.ts selects the original trial start and lib/premium/dispatch.ts uses that timestamp for matching. lib/nurture/weekly.test.ts and lib/premium/dispatch.test.ts pin the start date in fixtures and verify the dispatched search retains it.
- lib/nurture/weeklyInventory.ts validates Japanese Hiace labels, keeps Van and Wagon separate and excludes the Commuter minibus from ordinary searches. lib/nurture/rank.ts matches general requests to those verified variants and checks potential duplicates across feeds. lib/nurture/weeklyInventory.test.ts covers the body restriction and unknown labels.
- docs/weekly-completion.md and ISSUES.md record the completed crawl, fresh backup and remaining release decisions. All 715 unit tests, isolated production build, lint with eleven warnings and no errors, and type checking passed. The fresh restore preserved 194 dockets and one active saved search after all nine proposed migrations.
- Release candidate only. Public site and staff sign-in page responded on mobile and desktop. All eight local containers restarted. Local and remote flow health and the private relay check passed. No live customer messages, charges, provider routing changes or production migrations.

## 2026-12-27 — Release rehearsal and billing corrections

Validated locally. Production Docket unchanged. A fresh public schema backup restored in isolated PostgreSQL and all nine pending migrations applied with 194 dockets and one active saved search preserved. No customer messages or payments.

- supabase/migrations/20261228100000_premium.sql separates delivery suppression from voluntary cancellation. 20261228120000_premium_billing.sql holds disputed delivery evidence, checks for other qualifying vehicles and preserves balances during review. 20261228131000_premium_orders.sql ends cancellations already under attention.
- scripts/premium-billing-sql.mjs and scripts/premium-digest-sql.mjs exercise late provider failures, cancellation timing, alternate evidence and suppression. Seven SQL suites and ten preflight checks passed.
- app/api/premium/billing/close/route.ts acknowledges disabled authenticated schedules. lib/premium/closeRoute.test.ts verifies the disabled path cannot process payments. All 714 tests, type checking, isolated build and staff, Garage and trial browser checks passed. Lint reported eleven warnings and zero errors.
- docs/weekly-completion.md and ISSUES.md record outstanding live checks and the replacement crawl.

## 2026-12-27 — Weekly Matches, Garage and communication release candidate

Ready for review. Production activation remains off.

- app/account, app/api/premium and app/weekly add verified Garage access, search controls, original match history, protected photos, payment setup, cancellation and unsubscribe.
- lib/premium and the nine supabase/migrations/20261228 scripts implement matching, mixed digests, one snapshot per car, receipts, payment and credit controls, trial links, SMS and invitations.
- lib/nurture, lib/emails, lib/pipeline, lib/sms.ts, components/pipeline and app/api add consent, channel controls, role-safe drawer history, delivery evidence and per-search actions. vercel.json schedules the guarded close route.
- scripts adds SQL and browser fixtures plus the optional worker. .env.example and docs/weekly-completion.md describe release settings and the operator procedures in docs.
- Isolated build, type checks, unit, browser and SQL checks recorded in the handoff. No live customer release. See ISSUES.md for activation dependencies.

## 2026-12-27 — Production configuration and deployment preparation

Vercel accepted 13 new Docket settings and one website setting for future deployments. The offer, automated delivery, handover email, check-ins and cleanup switches were submitted off. Existing variables were preserved. No deployment, live SQL changes, inventory refresh or messaging. Both existing deployment targets reported READY.

- docs/weekly-release.md records observed database prerequisites, upgrade order and verification limits. No secret values included.
- scripts/free-trial-sql.mjs now seeds a synthetic legacy subscription before the weekly migrations and exercises agent privacy with the combined schema. Passed in disposable PostgreSQL, including reapplication, retention, trial behavior, housekeeping and backup recovery. ESLint passed on the changed script.

## 2026-12-27 — Free trial release readiness

Completed locally. No deployment, crawl, production data changes, customer messages or activation.

- lib/nurture/activation.ts and deliveryConfig.mjs share the release settings checks with scripts/weekly-preflight.mjs. The website cannot start an invitation through a misconfigured trial service. lib/inventory/japanStock.ts rejects partial HTTP responses during strict matching.
- .env.example documents the dedicated feed, signing secret and trial switch. docs/weekly-release.md records activation dependencies, controlled verification and shutdown.
- Updated activation, inventory and intake tests plus scripts/free-trial-browser.mjs. scripts/check-weekly-preflight.mjs verifies launch diagnostics with synthetic values. scripts/free-trial-sql.mjs checks complaints and permanent bounces during an active search.
- Passed 610 Docket tests, 183 website tests, ten release checks, type checking, build, mobile and desktop browser fixtures, disposable database policy and trial/housekeeping tests, and selected relay tests. Lint completed with 11 existing warnings and no errors.

## 2026-12-27 — Weekly Matches hosted photo recovery

Local implementation. The inventory refresh remains paused at Adam’s request. No live inventory, mail, user, deployment or schedule changes.

- lib/nurture/weeklyPhotos.ts allows a hosted cover image only through the private download path when its configured HTTPS origin and vehicle reference match. The public URL filter still rejects stock paths. Image decoding and re-encoding removes embedded metadata before attaching an inline image. Text visible in pixels still requires review.
- lib/nurture/weeklyInventory.test.ts reproduces the missing vehicle with synthetic results from both sources and checks the shortlist, delivered prices, neutral embedded images, metadata removal and subsequent repeat suppression. lib/nurture/weeklyPhotos.test.ts checks mismatched references, hosts, query strings and fragments.
- All 1,474 stored cover paths reached a mocked private downloader without exposing those URLs as public photo links. The offline check did not retrieve live photos or change the age of old records.
- Validation passed with 601 Docket tests, lint (11 existing warnings), type checking, an isolated production build, staff and trial browser tests, eight offline inventory tests and the offline relay adapter test.

## 2026-12-27 — Agent inventory privacy

Completed locally on feature/free-weekly-matches. No production deployment or data changes.

- lib/pipeline/agentView.ts and sourcePrivacy.ts filter outbound board, history, outstanding messages and save responses on the server. app/agent/pipeline/page.tsx and app/api/agent/pipeline handlers use authenticated roles. Private fields remain stored and protected from agent edits in lib/pipeline/store.ts.
- lib/pipeline/files.ts, types.ts, the files route and components/pipeline/Drawer.tsx support explicit admin review and revocation. Previous and inbound files default to hidden. Agent uploads remain visible to their uploader. middleware.ts restricts legacy access when the pipeline is enabled.
- supabase/migrations/20261227020000_agent_source_privacy.sql adds file visibility, a column-specific service grant and restrictive database policies. Apply alongside the new app after reviewing the target database. Verify staff, customer and legacy access before enabling traffic.
- lib/email.ts, lib/emails/weeklyMatches.ts, lib/nurture/listingLabels.ts, weeklyPhotos.ts and the system search configuration error protect outbound content. No client bundle matches for either private source name.
- Unit coverage in API files, agentView, email, weeklyMatches and listingLabels suites. scripts/staff-pipeline.mjs tests raw HTML, API role separation, direct downloads and sharing. scripts/agent-privacy-sql.mjs uses disposable PGlite with migrations 021 and 022.
- Verification passed with 599 tests, type-check, production build, lint (11 existing warnings), staff and free trial browser tests at mobile and desktop widths, and the isolated PostgreSQL policy test.

## 2026-12-27 — Weekly inventory reliability

Local implementation and isolated validation complete. Full local feed run in progress. No public inventory changes, deployment, delivery or subscription changes.

- lib/inventory/japanStock.ts checks per-record age and the dedicated feed URL for Weekly Matches. lib/nurture/weeklyInventory.ts rejects duplicate supplier results and requires HTTPS in live mode. lib/nurture/weeklyPhotos.ts handles reference-matched stock originals without customer-facing supplier links.
- lib/nurture/listingLabels.ts and lib/emails/weeklyMatches.ts map supported Japanese trim, colour and gearbox codes into English while preserving known repaint disclosures. Unrecognized seller prose is omitted.
- lib/nurture/listingLabels.test.ts, weeklyInventory.test.ts and weeklyPhotos.test.ts cover the new paths. PIPELINE.md and ISSUES.md document the deployment order and outstanding verification.

594 unit tests, type checking, isolated production build and mobile and desktop staff and trial suites passed. Lint reported 11 existing warnings. Four loopback relay requests used captured search data and validated three fresh stock photos and English output. Tokyo pagination returned 50 plus 17 distinct listings in a separate isolated live test. Companion commits are asnet-research-bot 001ada9, rush-relay 6611446 and beforward-weekly-stock ee1a815.

## 2026-12-27 — Housekeeping controls, support mailbox monitoring and exceptions

Implemented and tested on feature/free-weekly-matches. No live changes or notifications. The support account returned an unusable quota reading. The read-only size scan measured 31,389,451 bytes across All Mail, Trash and Spam. No message bodies were requested.

- supabase/migrations/20261226220000_housekeeping_report.sql (still unapplied) shares candidate screening with 20261227010000_housekeeping.sql for locked, bounded archival and compaction. Any pipeline event protects a record. Daily telemetry and expiring healthy logs live separately from customer history.
- lib/housekeeping.ts, lib/housekeepingMail.ts, app/api/cron/housekeeping/route.ts, watch/route.ts and vercel.json implement the gated run, independent schedule check, size thresholds and Adam-only notices. package.json and package-lock.json pin ImapFlow.
- lib/nurture/preferences.ts, replies.ts and lib/pipeline/weeklyHistory.ts distinguish expired entries and retain late enquiry routing.
- lib/housekeeping.test.ts, app/api/cron/housekeeping/route.test.ts, lib/nurture/weekly.test.ts and scripts/free-trial-sql.mjs verify delivery restrictions, failure suppression, cutoffs, holds, late replies, bounded execution, rollback and synthetic backup restore. PIPELINE.md, docs/weekly-housekeeping.md and ISSUES.md record deployment prerequisites and limitations.

Fresh npm install from lock, 587 unit tests, type checking, production build, desktop/mobile staff and trial browser suites and PGlite checks passed. Lint reported 11 existing warnings. Production recovery, provider budgets and activation remain pending.

## 2026-12-26 — Read-only housekeeping and on-demand match history

Completed locally on feature/free-weekly-matches. The live aggregate check found 192 dockets, none 12 months old, and no campaign ledger rows. No deployment, live mutation, migration or mail sent.

- scripts/housekeeping-baseline.sql reads aggregate sizes. supabase/migrations/20261226220000_housekeeping_report.sql defines a service-only, stable report. app/api/cron/housekeeping/route.ts and vercel.json schedule a disabled-by-default report with optional capacity warnings.
- lib/pipeline/store.ts skips campaign reads on board refresh. lib/pipeline/readHistory.ts fetches the selected docket's sent campaigns. lib/pipeline/weeklyHistory.ts, mapping.ts and types.ts share the presentation and message identity. components/pipeline/Drawer.tsx expands original listing details.
- app/api/cron/housekeeping/route.test.ts, lib/pipeline/store.test.ts, scripts/free-trial-sql.mjs and scripts/staff-pipeline.mjs cover permissions, thresholds, time boundaries, protected records, board reads and both staff views. PIPELINE.md and ISSUES.md document rollout and outstanding work.

579 tests passed. Type check and isolated build passed. Lint reported 11 existing warnings. In-memory SQL, staff browser and free trial browser suites passed using the isolated fixture build on port 59979.
## 2026-12-26 — Weekly Matches housekeeping spec

Documentation complete. docs/weekly-housekeeping.md defines retention defaults, protected records, nightly operation and release tests. PIPELINE.md links the addendum and ISSUES.md tracks implementation. Archive inactive leads first because deleting a docket can remove its event history. No runtime or data changes.
## 2026-12-26 — Weekly Matches enquiry button

Completed locally. lib/emails/weeklyMatches.ts shortens the visible button to Enquire and names the vehicle and reference for screen readers. The email draft and plain text instructions are unchanged. lib/emails/weeklyMatches.test.ts verifies both buttons and their distinct references. All 574 tests and type checking passed. Lint reported 11 existing warnings. No deployment or mail sent.


## 2026-12-26 — Branded Weekly Matches email

Completed locally. lib/emails/weeklyMatches.ts uses the site’s black background, charcoal cards, orange rules and buttons, JDM Rush logo and a vehicle-first headline. Explicit background colours support email clients that strip styles. The supplier mention was in the private test note. Removed it from the local preview harness. lib/emails/weeklyMatches.test.ts checks the subject, HTML and plain text for supplier names and private photo links with inline photos.

574 tests passed. Type check passed and lint reported 11 existing warnings. Browser previews at 375, 390, 768 and 1280 pixels loaded the logo and three photos without overflow. No deployment or email sent.

## 2026-12-26 — Weekly Matches listing photos

Completed locally on feature/free-weekly-matches. Each option now includes its own inline vehicle photo. No production deployment or campaign activation.

- lib/nurture/weeklyPhotos.ts and weeklyInventory.ts select approved listing photos and validate image bytes with sharp, now a direct dependency in package.json and package-lock.json.
- lib/nurture/weekly.ts, lib/emails/weeklyMatches.ts and lib/email.ts pair each card with an inline image and keep private gallery links out of mail.
- lib/nurture/weekly.test.ts and weeklyPhotos.test.ts cover selection, backfill and delivery. PIPELINE.md documents configuration and fallback behaviour.

All 573 tests passed. Lint passed with existing warnings. Type checking, isolated production build and free trial browser checks passed. Verified three Chaser photos at 390 and 1280 pixels. One revised preview with inactive actions reached Adam alone. Gmail confirmed three inline JPEG parts.

## 2026-12-26 — Weekly Matches live integration test

Verified the production relay, the Rush Agent qualification instructions, Langflow health, and ASNET health from the relay host. A temporary loopback connection over verified SSH connected the local Docket inventory adapter to Tokyo. The initial Toyota Chaser query returned 50 rows. A two-page recheck took 54 seconds and repeated the same page. Ranking removed duplicates. Three estimates to Winnipeg matched the calculator at the December 24 Bank of Canada JPY rate. A single internal preview using those listings and disabled actions reached Adam's inbox from support. No trial, customer contact, Marcus mail, production configuration change or deployment.

- lib/inventory/japanStock.ts and lib/nurture/weeklyInventory.ts add a caller-specific freshness limit, skip listings under negotiation and allow longer searches. The weekly flow uses a conservative 72-hour limit pending an agreed feed refresh schedule. The public pricing feed behaviour is unchanged.
- lib/nurture/weekly.ts reserves more runtime for supplier verification. lib/nurture/weeklyInventory.test.ts covers stale and undated feeds and negotiation status. 570 tests, type check, isolated build and trial browser checks passed. Lint had 11 existing warnings and no errors.
- ISSUES.md and PIPELINE.md record rollout blockers. Delivery stays disabled.
## 2026-12-26 — Marketing address confirmed

Adam confirmed the sender address in lib/nurture/consent.ts. The Find My JDM trial invitation in app/api/system/intake/route.ts now includes the shared identity in HTML and plain text. The paired route.test.ts checks both forms and both formats. ISSUES.md and PIPELINE.md record the decision. No delivery or release settings changed. All 567 tests, type checking, isolated production build and mobile and desktop confirmation checks passed. Lint reported 11 existing warnings and no errors.

## 2026-12-26 — Free Weekly Matches · feature/free-weekly-matches

Local implementation and synthetic verification. No production changes, messages or billing. Website companion branch aduguay401-commits/weekly-japan-matches through 06b6e49.

- app/api/system/{intake,quote}, lib/intake/saved-lead-response.ts and lib/nurture/{enroll,activation,trial}.ts validate the chosen versioned action and return an invitation acknowledgement on accepted receipt. app/nurture/{opt-in,ready} and matching APIs require customer confirmation. lib/nurture/ready.ts binds the time-limited contact request to the current recipient and shared pipeline.
- supabase/migrations/20261226190000_free_trials.sql adds service-only trial, withdrawal, offer, lease and settlement logic. No existing subscriptions are automatically enrolled. lib/nurture/weekly.ts, app/api/cron/nurture-matches and vercel.json schedule an initial run and eligible Winnipeg Fridays, with retries and uncertain sends held for reconciliation.
- lib/inventory/japanStock.ts, lib/nurture/{weeklyInventory,weeklyTypes,rank,replies}.ts and lib/emails/weeklyMatches.ts handle supplier completeness, eligibility, close matches, references, fresh price checks, no-result updates and automatic expiry.
- lib/pipeline/{store,types,mapping,purchaseDispatch}.ts, components/pipeline/{Drawer,Nurturing,Routing,StaffPipeline,WeeklyControls}.tsx and pipeline.css expose trial progress. app/api/agent/pipeline/weekly/cancel checks Adam's role. Existing takeover and alert paths retained.
- Related unit tests, scripts/free-trial-{sql,browser}.mjs and scripts/staff-pipeline.mjs validate permissions, schedule, duplicate suppression, messaging, confirmation, expiry and staff workflows. Docket 567 tests passed, type checks and production build passed, lint 11 prior warnings and zero errors. Website 182 tests and ten synthetic form submissions passed. See PIPELINE.md and ISSUES.md for release gates.

## 2026-12-26 — My JDM Garage · feature/garage-self-service

Local implementation complete. Production release pending.

- app/account/page.tsx, _components, find, imports, completed and signing pages remove the inbox and status-derived unread totals. Prioritize signing and keep access to vehicle reports. GarageContact offers email and WhatsApp.
- app/account/messages/page.tsx and lib/customer/dashboard.ts preserve read-only website history for authenticated owners. Removed MessagesClient and retired app/api/customer/messages writes with HTTP 410.
- app/api/system/{intake,quote}, app/api/agent/send-questions, app/api/admin/remind, app/api/cron/follow-up and app/questions remove early account prompts. Removed lib/customer/AccountUpsell.tsx. Automatic questionnaire reminders require an open question. Staff-initiated questions and report links still work.
- lib/pipeline/legacyHistory.ts distinguishes Website Q&A and JDM Rush Imports from Rush. No changes to logins, databases, the public marketing website or delivery configuration.
- Intake, follow-up and legacy history tests plus scripts/staff-pipeline.mjs cover receipts, reminders, labels, authentication, cross-docket isolation, read-only history and 390px/1280px layouts. 529 tests passed, lint had 11 existing warnings and no errors, and type checking and isolated production build passed. Browser checks used loopback fixtures. No live sends or writes.

## 2026-12-26 — Unified drawer history · feature/unified-history

Local implementation and validation complete. Production rollout and history import pending approval.

- components/pipeline/Drawer.tsx, useTimeline.ts and pipeline.css show a chronological cross-channel thread with date dividers, email expansion, excerpts, attachment previews, private notes and visible loading and error states.
- app/api/agent/pipeline/history/route.ts checks both mapped roles. lib/pipeline/legacyHistory.ts, readHistory.ts and timeline.ts read and merge supplemental data without changing order state. package.json and package-lock.json add node-html-parser to turn old email HTML into text.
- supabase/migrations/20261226170000_pipeline_history.sql and scripts/import-history.mjs provide private, idempotent text recovery. PIPELINE.md, README.md and ISSUES.md describe scope and release.
- The corresponding route and library tests and scripts/staff-pipeline.mjs cover access, separation, filtering, ordering, composer changes and mobile/desktop rendering. 513 Docket tests passed, type check and isolated build passed, lint reported 12 existing warnings and no errors. Disposable database rehearsal inserted 86 messages and zero on repeat. A sample included 12 WhatsApp excerpts, two customer emails, two portal entries and one private note. No live messages or writes.

## 2026-12-26 — Local qualification and contact withdrawal validation

feature/intent-guardrails. Read-only replay of 192 dockets and 62 events produced identical recommendations before and after corrections. Among 94 New Leads, 2 stay in Sales and 92 are candidates for Nurturing. No records changed.

- lib/pipeline/qualification.ts and qualification.test.ts cover common requests for a person, changed minds and named months.
- lib/pipeline/optOut.ts, contract.ts, routingState.ts, store.ts, leadRouting.ts and relay.ts distinguish email-only preferences, prevent automated contact after STOP and reject a conflicting resume.
- lib/pipeline/automation.ts and checkins.ts pause scheduled outreach. optOut.test.ts, store.test.ts, leadRouting.test.ts and automation.test.ts cover replay and suppression.
- 498 repository checks and 23 additional simulated scenarios passed. Isolated build, type check, mobile and desktop workflows passed. Lint had 12 existing warnings. Loopback mail capture confirmed four unique receipts, Adam-only handover and STOP before reminder. No deployment.

## 2026-12-25 — Phase 1 signed-out handover verification

Local branch feature/nurture-returns. No deployment, database writes to production or messages. Vercel reported 4951dfd ready. Project settings showed observation mode. The public login page loaded in Chromium. Staff sign-in was tested only with loopback fixtures.

- app/agent/login/page.tsx preserves validated alert links for both roles. scripts/staff-pipeline.mjs verifies actual sign-in forms at 390 and 1280 pixels, wrong-recipient denial and a missing alert.
- lib/pipeline/alerts.ts and lib/pipeline/alerts.test.ts suppress agent handover email by default, preserving the dashboard entry. .env.example, PIPELINE.md and ISSUES.md document the separate permission and legacy intake caveat.
- 473 unit tests, type check, isolated production build and full browser workflow passed. Lint returned 12 warnings and zero errors. The alert migration passed both fresh and upgrade rehearsals on disposable PostgreSQL. Production activation and controlled mailbox validation remain pending.

## 2026-12-24 — Returning customers and consent-based search check-ins

Implemented locally on feature/nurture-returns with relay 46adf37. No push, production changes, historical moves or customer contact. The revised rules place the Ready now submission and the staff-managed WhatsApp docket in Sales. Proposed Nurturing includes 67 quotes, 18 Find My JDM and 5 WhatsApp records. Review overlapping contacts individually.

- lib/pipeline/{returns,leadRouting,routingState,history,mapping,contract,store,relay}.ts persist ownership and reassess archived returns. lib/pipeline/leadRouting.test.ts covers both staff roles, replay, stale intent and protected purchases.
- lib/pipeline/{checkins,runCheckins}.ts and matching test files cover explicit email permission, delay, receipt handling, interrupted claims and archive. app/api/cron/search-checkins/route.ts and vercel.json add the disabled-by-default daily worker.
- lib/pipeline/{alerts,alerts.test}.ts, app/agent/alert/[token]/page.tsx and components/pipeline/Routing.tsx direct the dashboard alert and protected link to the returning owner. supabase/migrations/20261224154907_handover_alerts.sql and 20261223180526_pipeline_purchases.sql keep the event constraints compatible.
- lib/nurture/weekly.ts and lib/pipeline/{automation,automation.test}.ts separate subscribed deliveries from live conversation ownership. scripts/staff-pipeline.mjs exercises a staff-managed archive and return.
- .env.example, PIPELINE.md and ISSUES.md document assumptions and remaining controlled tests. Production build, type check, 471 tests and mobile/desktop workflows passed. Lint reported 12 warnings, zero errors. Disposable PostgreSQL tests verified role isolation, idempotent migration, and exclusive recipient claims.


## 2026-12-24 — Find My JDM immediate readiness

Local feature/find-my-jdm-ready-now. Adam selected immediate green handover for the current “Ready now” answer. Observation proposes the change only. No historical moves, activation, messages or deployment.

- app/api/system/intake/route.ts and lib/pipeline/intakeRouting.ts pass the validated brief to the existing handover path.
- lib/pipeline/mapping.ts and store.ts load the form version independently of weekly subscriptions.
- lib/pipeline/leadRouting.ts and qualification.ts recognize the structured choice, retain missing facts and distinguish older forms.
- lib/pipeline/leadRouting.test.ts and intakeRouting.test.ts cover preview, live takeover, retries, launch cutoff and other sources. PIPELINE.md describes the decision and limits.
- Read-only comparison of 92 New Leads proposed one Ready to Buy and 91 for Nurturing. The latter includes a staff-owned record, so retain manual review. Production build, mobile and desktop routing checks, type check and 452 tests passed. Lint reported 12 warnings and no errors.


## 2026-12-24 — Phase 1 · Sales focus and Lead Nurturing

Local implementation on feature/phase1-nurturing. Production remains unchanged. Staff comparison and controlled integrations must precede activation.

- lib/pipeline/{qualification,leadRouting,routingState,nurturingReview,intakeRouting}.ts implements evidence, routing, history protection, private dry-run decisions and intake handover. Added qualification and leadRouting tests.
- lib/pipeline/{contract,types,input,history,logic,mapping,store,relay,automation}.ts and automation.test.ts handle replay, revision checks, cross-channel ownership and legacy follow-up suppression.
- app/api/system/{intake,quote}/route.ts controls notifications and outbound quote handling. app/api/agent/pipeline/routing-preview/route.ts gives Adam a read-only review.
- components/pipeline/{Board,Drawer,Icons,StaffPipeline,Nurturing,Routing}.tsx and pipeline.css give both roles the shared views and drawer.
- lib/pipeline/{alerts,alertsPath,alerts.test}.ts, app/agent/{login,alert/[token]}/page.tsx, app/api/cron/handover-alerts/route.ts and vercel.json implement protected links, dispatch, status and recovery.
- supabase/migrations/{20261223180526_pipeline_purchases,20261224154907_handover_alerts}.sql preserve compatible actor constraints and queue one alert per handover. Tested in disposable Postgres only.
- scripts/staff-pipeline.mjs covers both routing modes, roles, repeat preview, manual moves, WhatsApp to email pause and direct links. .env.example, PIPELINE.md and ISSUES.md cover controls, validation and pending work.
- Local checks passed with 440 unit tests, type check, production build, lint with 12 warnings and no errors, and synthetic mobile and desktop browser flows. Relay work is separate in c0e2ada and d3daf91.
- Historical moves require individual review. No automated reclassification, real messages, subscriptions, payments, public site changes or production writes.


## 2026-12-23 — Production staff dashboard cutover

Adam requested direct production cutover with no paid staging branch. Core board and communications release prepared. No new credentials required for existing staff.

- app/admin/dashboard/page.tsx and app/agent/dashboard/layout.tsx dynamically route the two mapped logins to /agent/pipeline. Unmapped users retain the existing role checks. app/agent/pipeline/page.tsx and lib/pipeline/contract.ts carry mailbox availability.
- components/pipeline/StaffPipeline.tsx and pipeline.css expose sign-out and admin-only agent management. Drawer.tsx and lib/pipeline/store.ts block Adam email while his mailbox is unconnected and prevent recording a purchase before the approval feature is available. .env.example documents the switch.
- scripts/staff-pipeline.mjs tests both prior dashboard URLs and role-specific navigation. Isolated production build, lint (12 warnings), type-check, 378 unit tests and staff browser suite passed. The first build cached the agent dashboard. Dynamic rendering fixed the redirect.
- Production received only migrations 021 and 022. Verified 189 dockets, 43 archived flags, zero active follow-up sequences, zero active consented weekly subscriptions, no direct client access to new tables and private storage. The relay was backed up before cutover and the support Gmail identity was verified via its profile endpoint. No test customer sends.
- ISSUES.md records remaining rollout limits. Keep purchase signing and weekly sends disabled. Restore prior Vercel release and matching relay code/config together if necessary. Retain database history.

## 2026-12-23 — Hosted staging preflight

Partial. Read-only hosted metadata checks identified one live project and no staging branch. Local feature heads were absent from the remote branches and Vercel CLI was signed out. No deployments, hosted writes or sends.

- ISSUES.md records legacy migration gaps and the isolated baseline needed for testing.
- PROGRESS.md records the preflight outcome. All 25 migrations executed in a disposable offline PostgreSQL 17 container after temporary syntax corrections and schema stand-ins. This verifies structural replay only. Hosted authentication, permissions, delivery and end-to-end testing remain open.

## 2026-12-23 — Local customer lifecycle validation

Local integration checks passed. Hosted staging remains open. Website 3de7184 and relay 533ad66 were paired with Docket 768d168 and the quote correction below.

- lib/nurture/weekly.ts passes the quote reference to both inventory checks. lib/nurture/rank.ts drops the group containing that Japan Stock reference before limiting results. The original quote has no comparable delivered price history, so we exclude it even on a price change.
- lib/nurture/rank.test.ts covers known ASNET aliases, filling three remaining places and an unrelated search. lib/nurture/weekly.test.ts supplies the nullable reference. ISSUES.md records the reproduction and retest.
- Local Supabase services and a reconstructed baseline exercised actual migrations, staff access, shared email and WhatsApp threads, file privacy, handoff, competing saves, outbox retries and ambiguous reply assignment. Browser checks covered Adam at 1280px and Marcus at 390px.
- Both website forms reached Docket. Captured weekly mail resolved a reply about the second vehicle. Unsubscribe preserved archive status. A real inbound reply restored the card with Rush paused. A manually linked test buyer signed in Garage. We verified the PDF hash, deposit and approval gates, a revised bid, a lost auction and a dealer purchase.
- Real Gmail, WhatsApp, Langflow, supplier and FX integrations remain unverified. The local test used synthetic identities, inventory and provider responses. No live customer data, external delivery or deployment.
- Verification passed with 378 tests, type-check, lint (12 warnings), an isolated production build and the staff pipeline browser suite.

## 2026-12-23 — Phase 5 Weekly Japan Matches

Local feature branches only. Collection, delivery and mailbox discovery remain disabled. No production changes or external sends.

- app/api/system/{intake,quote}, app/nurture, app/api/nurture/unsubscribe and lib/nurture/{consent,enroll} cover explicit form permission, confirmation links and withdrawal. The website companion is 3de7184.
- components/pipeline/{Drawer,StaffPipeline,WeeklyControls}, pipeline.css and lib/pipeline handle shared criteria, staff invitations, the timeline and customer replies. The Rush relay companion is 533ad66.
- lib/nurture/{preferences,weeklyTypes,weeklyInventory,rank,weekly,replies}, lib/exchangeRate.ts and lib/emails/weeklyMatches.ts combine feeds, preserve exact selected vehicles and format an email with support enquiry links. The existing calculator supplies delivery estimates. A year without a qualifying month is held at the age boundary.
- app/api/cron/{nurture-matches,follow-up}, supabase/migrations/20261223193911_weekly_campaigns.sql and 20261223194310_weekly_consent.sql coordinate reservations, permission and a durable ordered history. .env.example, PIPELINE.md and ISSUES.md cover configuration and staging.
- Tests in lib/nurture and lib/emails plus scripts/staff-pipeline.mjs passed. 377 Docket tests, type-check, lint with 12 existing warnings, isolated production build and browser checks passed. Disposable PGlite verified role denial, enrollment, withdrawal, a rejected stale revision and conflicting sends. Website lint, type-check, build and 174 tests passed. Relay passed 367 existing checks, 64 bridge checks, 7 outbox tests and 9 media tests.

## 2026-12-23 — Phase 4 purchase workflow

Status — local implementation on the docket-pipeline feature branch. Disabled by default. No live customer, provider, deployment or production schema changes.

- components/pipeline/{Drawer,StaffPipeline,PurchaseControls}.tsx and pipeline.css add invitations, offer review, photos, approval status and lost auctions.
- lib/agreements/universal.ts, app/account/docket/[id]/sign, app/api/customer/docket/[id]/sign and lib/storage/agreements.ts reuse Garage signing with a versioned draft, ownership checks and duplicate upload cleanup.
- app/authorize/[token] and app/api/customer/authorization/[token] provide a single-use response and private photo. lib/pipeline handles dispatch, event replay, activation, signature matching and exact-offer checks.
- supabase/migrations/20261223180526_pipeline_purchases.sql records Garage readiness and signed evidence atomically with their respective inserts. Verified repeat installation, stale signatures, altered prices, duplicate decisions and expiry with disposable PGlite fixtures.
- scripts/staff-pipeline.mjs and tests in lib/agreements, lib/pipeline and the signing route cover staff controls, mobile and desktop responses, competing decisions, PDF generation and evidence. The browser fixture injects signature evidence. Provider and Garage staging checks remain in ISSUES.md.
- PIPELINE.md and .env.example document configuration and rollback. Show customer deadlines in Eastern time with the zone displayed. Only reuse a previous JPY quote for the same vehicle. Never infer a bid from the landed CAD budget.

## 2026-12-23 — Phase 3 shared communication hub

Status — local implementation behind both staff and communications flags. No production migration, deployment, live messaging or account changes.

- app/agent/pipeline/page.tsx, components/pipeline/{Board,Drawer,StaffPipeline,HeldMessages}.tsx and pipeline.css add the staff composer, Rush state, explicit takeover, retry, attachment gallery and held-message review.
- app/api/agent/pipeline, app/api/system/pipeline and lib/pipeline handle authenticated staff actions, relay traffic, private storage, sender binding, status transitions and ambiguous contacts. Tests cover message windows, attachment access, handoffs and automation.
- app/api/system/intake/route.ts reuses the authenticated conversation order. Both app/api/cron routes consult the staff pause before outreach.
- supabase/migrations/022_pipeline_communications.sql defines the private queue, file metadata, review list and WhatsApp lead function. The migration was exercised against a disposable PGlite database with synthetic roles and tables.
- scripts/staff-pipeline.mjs covers both feature states with loopback fixtures, including channel switching, provider retries and stale receipts. PIPELINE.md, ISSUES.md and .env.example describe configuration, remaining checks and rollback.

Verification — 248 automated tests passed, type-check and isolated production build passed. ESLint passed with 13 existing warnings. Mocked staff logins and six preview sizes passed. Mobile and desktop production-mode checks exercised both feature states, private file linkage, two staff sessions, unmatched contact rejection, provider callback deduplication, retry and stale receipt handling. Real providers and production grants remain unverified.

## 2026-12-23 — Shared staff pipeline backend

Status — implemented and tested locally. Disabled by default. No database migration, deployment, account change or customer contact.

- app/agent/pipeline/page.tsx and lib/pipeline/access.ts gate the shared staff page with the existing verified session and configured staff identities.
- app/api/agent/pipeline/{route,route.test}.ts and lib/pipeline/{contract,input,logic}.ts handle private snapshots, strictly validated writes and server-side action permissions.
- lib/pipeline/{mapping,store}.ts and their test files map historical dockets, check agreement evidence and replay revisioned changes. supabase/migrations/021_pipeline_events.sql defines the proposed private event log.
- components/pipeline/{StaffPipeline,Board,Drawer}.tsx and pipeline.css provide staff mode, batched saves, shared review state, private notes, active-tab refresh every 30 seconds and conflict resolution. Unsaved drafts live in memory.
- scripts/staff-pipeline.mjs exercises a production build against synthetic loopback accounts and storage. PIPELINE.md and ISSUES.md describe rollout, dependencies and unresolved work.

Verification — 203 tests passed. Type-check and isolated production build passed. ESLint reported 13 existing warnings and no errors. The original login and preview checks passed at both role destinations and six board widths. Staff browser checks covered permissions, concurrent edits, note drafts across refresh and readiness at desktop and mobile sizes. With the flag off, both pages returned 404 in production mode and the API returned 403. Live schema, grants and account access remain untested.

## 2026-12-23 — V2.1 sales pipeline development preview

Status — implemented locally using fictional data. Staff login, role destinations, live dashboards, databases and outbound services remain unchanged.

- app/preview/pipeline/page.tsx limits the new preview to development.
- components/pipeline/{PipelinePreview,Board,Drawer,Icons}.tsx and pipeline.css implement the shared board, mobile drawer, form editing and simulated role interactions.
- public/pipeline/ contains the Imports logo, Rush avatar, Manrope font and licence.
- lib/pipeline/{types,fixtures,time,logic}.ts and logic.test.ts define the shared model, simulated actions and 15 new unit tests.
- scripts/preview-board.mjs and scripts/preview-login.mjs cover desktop and mobile behaviour and mocked sign-in destinations. package.json and package-lock.json pin Playwright for local tests.
- PIPELINE.md, README.md and ISSUES.md document setup, implementation boundaries, later integration and retirement work.

Local verification passed with 136 tests, type-check, lint (13 pre-existing warnings), Chromium at 360, 375, 390, 768, 1280 and 1440 px, both simulated sign-in destinations, and an isolated production build with HTTP 404 for the preview route. Physical phones and real account sessions were not tested.

## 2026-12-16 — Inline task completion

- components/work/SalesDesk.tsx adds a confirmation for owners to complete a task directly in Today, Pipeline or Table using the existing version check. It records an internal change without sending a message or counting a contact. DASHBOARD_GUIDE.md documents the shortcut.
- Local lint, type-check, 121 tests, production build and simulated owner completion passed. No customer records used.

## 2026-12-16 — Staff action centre and sales reporting

- app/admin/dashboard/AdminDashboardClient.tsx and app/agent/dashboard/page.tsx mount components/work/SalesDesk.tsx. Today, Pipeline and Table support keyboard search and browser-local filter presets. Cards retains the original workflow. Admin records a reason on loss.
- components/work/WorkPreview.tsx and lib/dockets/work.ts combine contact, research and sales history with private staff tasks. components/work/Performance.tsx and lib/dockets/performance.ts summarize outcomes by source, budgets, vehicle demand, recorded outreach, workload, receipts and gross profit.
- app/api/agent/work/route.ts, app/api/admin/deal-totals/route.ts and lib/dockets/workServer.ts enforce staff or admin checks and version conflicts. supabase/migrations/020_docket_workspace.sql creates separate staff-only storage. See DASHBOARD_GUIDE.md and ISSUES.md for activation and limits.
- Tests in lib/dockets/work.test.ts and app/api/agent/auth-guards.test.ts. Local lint passed with 13 existing warnings. Type-check, build and 121 tests passed. Browser tests with simulated records passed both roles at 375, 390, 768, 1024 and 1280 px with and without storage. Local PostgreSQL 16 accepted two migration runs and blocked direct anon and authenticated reads. No live accounts or outbound communications used.

## 2026-12-16 — Admin and Agent dashboard workflow

- components/DashboardTools.tsx provides clickable 30-day request, readiness, engagement and deposit counts, filters and colour-coded readiness labels for both roles. lib/dockets/briefMetrics.ts and lib/dockets/dashboardFilters.ts keep counts and drill-downs consistent, including archive scope. Only customer questions and answers recorded in Docket count as engagement.
- app/agent/dashboard/page.tsx adds vehicle, budget, location and deposit data to the existing role-restricted query. Searches also find quote pool matches. Legacy activity labels describe account creation and replies separately from declared purchase timing.
- app/admin/dashboard/AdminDashboardClient.tsx adds interactive pipeline shortcuts, excludes paid deposits from pending, and uses a compact source picker on phones. Both lists show request details, support formatted phone, email, vehicle and city searches, and switch archive views after loading.
- lib/dockets/dashboardDisplay.ts prompts staff to answer new customer questions and keeps unengaged research requests in Working until customer activity. No changes to automatic communications, authentication, schema or stored records.
- lib/dockets/dashboardFilters.test.ts covers search, combined filters, metric boundaries and researcher behaviour. Type-check, build and 109 tests passed. Lint passed with 13 existing warnings. Local Playwright with simulated Supabase records passed both roles at 375, 390, 768, 1024 and 1280 px including filter resets, archived data and deposits. No customer accounts or live writes used.

## 2026-12-16 — Personalized sourcing and lead priority

- app/api/system/intake/route.ts validates v2 briefs, stores priority and permission in existing lead_source_detail, and includes contact preferences in staff messages. Researchers receive a guide and calculator. Skip immediate Rush matching for research, future buyers and non-email preferences. Ignore old pre-chat clicks and preserve authenticated conversational leads and unversioned integrations.
- lib/sms.ts preserves explicit international phone prefixes. lib/dockets/qualification.ts classifies timelines, with ready-now requests needing budget guidance classed as warm. lib/dockets/dashboardDisplay.ts sorts new leads behind active replies.
- app/agent/dashboard/page.tsx and app/agent/docket/[id]/page.tsx show priority and preferences. app/admin/dashboard/AdminDashboardClient.tsx adds filtering, guidance and a rolling 30-day overview via lib/dockets/briefMetrics.ts. lib/admin/dockets.ts and lib/admin/types.ts include deposit status.
- app/api/system/intake/route.test.ts and lib/dockets/qualification.test.ts cover validation, notifications, phone normalization, rankings, dashboard counts and WhatsApp separation. ISSUES.md records release checks.
- Completed locally. Lint passed with 13 warnings. Type-check, 98 tests, production build with dummy local Supabase configuration and six additional browser payload replay checks passed. No real storage, outbound messages, production authentication or migration.

## 2026-10-04 — Authenticated saved-lead receipt (prepared; not deployed)

- Adam explicitly approved this Docket API addition for accurate Rush website WhatsApp lead tracking. Existing fake-success spam responses cannot prove persistence.
- lib/intake/saved-lead-response.ts: saved-docket receipt header requires existing matching proxy secret plus forwarded client IP. Public JSON shape unchanged; null saved IDs have no receipt.
- app/api/system/intake/route.ts: receipt helper used only after normal successful saved intake or successful note append to an existing saved docket. Honeypot/too-fast decoys unchanged and have no receipt. No business/database/email/message behaviour changed.
- lib/intake/saved-lead-response.test.ts: authenticated, missing/wrong-secret, missing-IP and null-ID coverage; no external activity.
- Website companion codex/rush-email-conversion fires secondary action 7819760523 only for a valid contact email and matching receipt. Docket must deploy first, website second, under separate approval.
- Conservative limit: existing handler returns failure if later notification work fails even after a save; no receipt is issued. This work does not change that behaviour.
- Verification: 55 tests pass including 9 actual intake-handler regressions (real honeypot/timing rules; mocked DB/network/notifications). Type-check and production build pass on Node22.22.2 using placeholder Supabase configuration at example.invalid, no production credentials. Turbopack required a private dependency copy in the isolated worktree. Independent review and website browser QA passed.
- No push, merge or deployment. Production data and secrets untouched.


## 2026-09-13 - Guard agent write endpoints (local implementation)

- `app/api/agent/proceed/route.ts`, `app/api/agent/send-questions/route.ts`, `app/api/agent/research/[id]/route.ts`: existing requireAdminOrAgent check is first in POST; standard JSON 403 precedes parsing, parameter resolution, logging and service-role work. Business behavior otherwise unchanged.
- `app/api/agent/auth-guards.test.ts`: real auth helper with mocked auth/profile and business I/O boundaries. Anonymous/customer/unknown/missing/null/error denial, no parsing/logging/outbound/service access, admin/agent permitted mocked docket lookup and malformed-input handling, plus successful mocked proceed writes/email.
- Genuine red: proceed expected 403, got 400 (1 failure); after proceed guard, 1 pass. Other two routes then each failed 400 vs 403 before guards. Final green: 35 route tests + existing 5 tests, 40/40 in two files; git diff --check PASS.
- Runs used unshare -Urn plus sanitized env preserving coder identity; no root dotenv, live DB, or outbound. Private dependencies provisioned with unchanged lockfile via offline npm ci --ignore-scripts from private copy of existing cache (527 packages), no root dependencies/cache modified. Existing Vite config-loader warning is advisory.
- `ISSUES.md`: implementation status updated, authoritative gate still held for separately approved secret-free isolation, offline font availability and supported runtime attachment. No build, push, code_ready, or deployment claimed.

## 2026-09-13 - Product map and agent-auth source confirmation

- Consolidated four scouts into `docs/product-map.md`: source-confirmed routes, trust boundaries, UX, integrations, schema/test gaps and explicit unresolved questions at 0070afe.
- Corrected research notification recipient (admin), profiles.id lookup, CallMeBot vs Twilio, SMS call-site DEV_MODE suppression, and docket vs shipment lifecycle distinctions.
- `ISSUES.md` records confirmed three-route security gap and held verification prerequisite. No application behavior changes in this documentation commit.
- Verification: source inspection only; isolated worktree. Actual build gate/push held pending approved secret-free isolation; no deployed claim.

## 2026-08-14 - Rush WhatsApp handoff line in quote + intake emails (crate-rig ticket #8)

Summary: added the customer-facing "Questions? Chat with Rush on WhatsApp" line to the quote email and the intake confirmation email (HTML and plain-text variants), sourced from a new lib/rush.ts seam. This is the last unshipped piece of the Rush program (work-order objective 5 / follow-up 2).

Files changed:
- lib/rush.ts - single-source seam: RUSH_WHATSAPP_NUMBER, RUSH_WHATSAPP_URL, and pure renderRushWhatsAppLineHtml/Text renderers.
- app/api/system/quote/route.ts - renders the line after the "Ready to move forward" prompt, before the sign-off (HTML + text).
- app/api/system/intake/route.ts - renders the line after "Questions? Just reply to this email." (HTML + text).
- lib/rush.test.ts - the repo's FIRST test suite (URL correctness, HTML anchor, plain-text line, scope guard keeping the line out of the other 16 email surfaces).
- vitest.config.ts - minimal vitest config (the @ alias -> ./).
- package.json / package-lock.json - test script + vitest devDep.
- AGENTS.md - corrected stale "Email: Resend" to nodemailer (Gmail SMTP) and retired "Never run npm test".

Decisions/deviations:
- Copy is the work-order spec line verbatim under the operator override window; link colour orange #E55125 (the emails' existing link colour), not WhatsApp green.
- Scope is quote + intake ONLY per operator decision (the ~12 other customer-facing emails are a potential follow-up ticket).
- Zero behavior drift beyond the added line: quote math, recipients, subject lines, and existing copy all byte-identical.
- Work landed in a clone under the crate rig (.agents/state/x-repo/jdm-rush-docket) because the primary checkout is read-only in the sandbox; zero network pushes until gate_release.

Verification:
- npm test (vitest) PASS: 5/5.
- npm run type-check PASS.
- npm run lint PASS (0 errors; 13 pre-existing warnings).
- npm run build PASS (placeholder .env.local, no real secrets).
- crate-rig dual proof: host HEAD gate_pass + clone gate_pass both recorded.

Status: awaiting review/QA round 2 re-verdict; merge + deploy on gate_release.

## 2026-07-05 - Opt-in price basis polish

Summary: folded Adam's copy polish into the opt-in price-basis branch after Reviewer and QA passed.

Files changed:
- `app/nurture/opt-in/[token]/page.tsx` - gates the explanatory footnote behind the same `quotedPrice` condition as the `Est. match price` row and updates the footnote wording to reference the quote email instead of a non-existent email block above it.
- `PROGRESS.md` - records the refinement and verification.

Decisions/deviations:
- Copy/presentational-only change on the same branch.
- The `quotedPrice` value still comes from `lead.savedSearch.anchor_card_estimate_cad`; no value binding, calculator, matching, or quote email code changed.
- `lib/importCalculator.ts`, `lib/nurture/matching.ts`, and `app/api/system/quote/route.ts` remain untouched.

Verification:
- `npm run type-check` PASS.
- `git diff --check` PASS.
- Protected-file diff check PASS: `lib/importCalculator.ts`, `lib/nurture/matching.ts`, and `app/api/system/quote/route.ts` have no changes.
- Full isolated `bash .agents/bin/nm-gate fix/opt-in-price-basis-label` PASS on the pushed branch: lint advisory PASS, typecheck PASS, build PASS, test SKIPPED. Mobile overflow check reported the same non-fatal harness error, and the gate result remained ALL PASS.

Status: refinement complete, pushed, and isolated gate PASS.

## 2026-07-05 - Opt-in price basis label

Summary: clarified the nurture opt-in confirmation price basis with copy-only changes so the saved-search card estimate is not confused with the quote email landed-cost total.

Files changed:
- `app/nurture/opt-in/[token]/page.tsx` - relabels the vehicle recap price row from `Quoted price` to `Est. match price` and adds the approved explanatory footnote below the recap card.
- `PROGRESS.md` - records the copy-only scope and verification.

Decisions/deviations:
- The value remains `lead.savedSearch.anchor_card_estimate_cad` formatted through the existing `formatCadAmount`; no calculation or saved-search data changed.
- `lib/importCalculator.ts`, `lib/nurture/matching.ts`, and `app/api/system/quote/route.ts` were not touched. The quote email landed-cost breakdown and TOTAL LANDED COST figure remain untouched.

Verification:
- `npm run type-check` PASS.
- `git diff --check` PASS.
- Protected-file diff check PASS: `lib/importCalculator.ts`, `lib/nurture/matching.ts`, and `app/api/system/quote/route.ts` have no changes.
- `bash .agents/bin/nm-gate --quick fix/opt-in-price-basis-label` PASS: lint advisory PASS, typecheck PASS, build PASS, test SKIPPED.
- Full isolated `bash .agents/bin/nm-gate fix/opt-in-price-basis-label` PASS on the pushed branch: lint advisory PASS, typecheck PASS, build PASS, test SKIPPED. Mobile overflow check reported the same non-fatal harness error, and the gate result remained ALL PASS.

Status: implementation complete, pushed, and isolated gate PASS.

## 2026-07-05 - Follow-up cron hardening

Summary: hardened the schema-correct follow-up cron against future backlog blasts and duplicate step sends, and retired the dead legacy decision endpoint that could bypass Sequence C creation.

Files changed:
- `app/api/cron/follow-up/route.ts` - orders due rows by `next_send_at`, caps each daily cron run at 50 sequences, claims and advances the sequence before delivery, writes the step `email_log` before sending, and repairs rows that already have a step log without re-sending.
- `app/api/customer/report/[token]/decision/route.ts` - returns HTTP 410 so the old unused decision endpoint can no longer set `decision_made` without the canonical approve route's Sequence C insert.
- `PROGRESS.md` - records the hardening scope, rationale, and verification.

Decisions/deviations:
- The throttle is 50 because `/api/cron/follow-up` runs once daily at 14:00 UTC; that drains a backlog over days instead of blasting all due customers at once, while still allowing far more than normal daily follow-up volume.
- No migration was added. Idempotency is handled in route code by advancing the current guarded step before send, inserting `email_log` before send, and checking an existing `sequence_X_step_Y` log to heal a prior partial write without another email.
- Existing Sequence A and B timing remains untouched; those sequence types are intentionally reserved for the future nurture segmentation engine.
- The quote email and landed-cost breakdown were not touched.

Verification:
- `npm run type-check` PASS.
- `git diff --check` PASS.
- `bash .agents/bin/nm-gate --quick fix/followup-cron-hardening` PASS: lint advisory PASS, typecheck PASS, build PASS, test SKIPPED.
- Full isolated `bash .agents/bin/nm-gate fix/followup-cron-hardening` PASS on the pushed branch: lint advisory PASS, typecheck PASS, build PASS, test SKIPPED. Mobile overflow check reported the same non-fatal harness error, and the gate result remained ALL PASS.

Status: implementation complete, pushed, and isolated gate PASS.

## 2026-07-05 - Follow-up cron schema fix

Summary: reproduced the production follow-up cron 500 against the real Supabase schema, confirmed `follow_up_sequences` has a `completed` boolean instead of `cancelled_at` / `completed_at` timestamps, and fixed the cron with a code-only schema adaptation.

Files changed:
- `app/api/cron/follow-up/route.ts` - removes nonexistent timestamp columns from the due-sequence select and terminal updates, filters active due rows with `completed` boolean, keeps `status='cancelled'` as the existing cancellation signal, and marks final-step sequences `completed=true`.
- `PROGRESS.md` - records the repro, schema decision, fix path, and harness verification.

Decisions/deviations:
- Code-only path taken. The existing schema is sufficient: `status` distinguishes active/cancelled/completed lifecycle and `completed` is the terminal boolean, so no Adam-run migration is required.
- The isolated harness used `/tmp/jdm-rush-docket-followup-repro` on port `3065` with `DEV_MODE=true`; no shared `:3005` server was touched.
- Throwaway docket `c063e9e0-f021-4dac-b2b9-d8d0527d63b3` and follow-up sequence `0e244e02-02c6-405f-b236-47866c433510` were deleted after verification; cascade cleanup left no docket, sequence, or email_log rows for that test data.

Verification:
- Repro PASS: current `main` route returned HTTP 500 with `column follow_up_sequences.cancelled_at does not exist`.
- Real schema PASS: Supabase OpenAPI reported `follow_up_sequences` columns `completed,created_at,docket_id,emails_sent,id,last_sent_at,next_send_at,sequence_type,status,step`.
- Fixed harness PASS: the cron returned HTTP 200 and `{"processed":1}` for a due Sequence A row; it wrote `email_log.sequence_A_step_1` to `ADMIN_EMAIL` under `DEV_MODE=true`, advanced the sequence to `step=2`, set `last_sent_at`, `emails_sent=1`, and moved `next_send_at` three days out.
- Idempotency PASS: immediate second cron run returned HTTP 200 with `processed:0` / no due follow-up sequences.
- `bash .agents/bin/nm-gate --quick fix/followup-cron-schema` PASS: lint advisory PASS, typecheck PASS, build PASS, test SKIPPED.
- Full isolated `bash .agents/bin/nm-gate fix/followup-cron-schema` PASS on the pushed branch: lint advisory PASS, typecheck PASS, build PASS, test SKIPPED. Mobile overflow check reported the same non-fatal harness error, and the gate result remained ALL PASS.

Status: implementation complete, pushed, and isolated gate PASS.

## 2026-07-05 - On-ramp fast-follow confirmation card fold

Summary: folded Adam's gate note into the existing on-ramp fast-follow branch by changing only the post-submit confirmation card on the no-login connect page to first-person Adam voice.

Files changed:
- `app/questions/[token]/CustomerQuestionsClient.tsx` - rewrites the answer-submitted confirmation card from team voice to Adam first-person voice.

Decisions/deviations:
- No quote email code or landed-cost breakdown table rows were changed.
- The change is copy-only and limited to the confirmation card Adam flagged.

Verification:
- `git diff --check` PASS.
- Quote table grep PASS: the landed-cost breakdown markers remain present and the full-quote button remains absent.
- Full isolated `bash .agents/bin/nm-gate feature/onramp-nits-voice-escape` PASS on the pushed branch: lint advisory PASS, typecheck PASS, build PASS, test SKIPPED. Mobile overflow check reported the same non-fatal harness error, and the gate result remained ALL PASS.

Status: implementation complete, pushed, and isolated gate PASS.

## 2026-07-05 - On-ramp fast-follow voice and escape helper nits

Summary: folded two non-blocking Home Base rename nits into a narrow follow-up: made the connect page voice consistent with Adam's first-person heading and deduplicated the HTML escaping helper across the touched email/on-ramp modules.

Files changed:
- `app/questions/[token]/CustomerQuestionsClient.tsx` - rewrites the original-request and ask-anytime card copy to Adam first-person voice.
- `lib/html.ts` - adds one shared `escapeHtml` helper.
- `lib/customer/AccountUpsell.tsx` - imports the shared helper instead of defining its own copy.
- `app/api/system/intake/route.ts`, `app/api/system/quote/route.ts`, `app/api/agent/send-questions/route.ts`, and `app/api/cron/follow-up/route.ts` - import the shared helper and remove local duplicate definitions.

Decisions/deviations:
- No quote email layout or landed-cost breakdown table rows were changed.
- Unrelated existing `escapeHtml` helpers outside the just-merged email/on-ramp surface were left alone to keep this fast-follow narrow.

Verification:
- `git diff --check` PASS.
- Scoped helper grep PASS: the touched on-ramp/email files now have one `escapeHtml` definition in `lib/html.ts`.
- Quote table grep PASS: the landed-cost breakdown markers remain present and the full-quote button remains absent.
- `bash .agents/bin/nm-gate --quick feature/onramp-nits-voice-escape` PASS: lint advisory PASS, typecheck PASS, build PASS, test SKIPPED.
- Full isolated `bash .agents/bin/nm-gate feature/onramp-nits-voice-escape` PASS on the pushed branch: lint advisory PASS, typecheck PASS, build PASS, test SKIPPED. Mobile overflow check reported the same non-fatal harness error, and the gate result remained ALL PASS.

Status: implementation complete, pushed, and isolated gate PASS.

## 2026-07-05 - Home Base copy cleanup and My Garage on-ramp

Summary: removed customer-facing Home Base branding from the token answer flow and Funnel A conversation emails, added a shared My Garage account upsell for emails/page panels, wired register email/next query params, and cleaned the quote email CTA stack without changing the landed-cost breakdown.

Files changed:
- `lib/customer/AccountUpsell.tsx` - adds shared register-link builders, email footer/panel renderers, and the post-answer My Garage page panel.
- `app/account/register/page.tsx` and `app/account/register/RegisterClient.tsx` - read `email`/`next` query params, prefill the register form, and carry `next` through password and Google auth callbacks.
- `app/questions/[token]/page.tsx` and `app/questions/[token]/CustomerQuestionsClient.tsx` - remove visible Home Base naming, restyle the no-login answer page with the account doorway aesthetic, keep answers primary, and show the My Garage panel only after answer submit.
- `app/api/system/intake/route.ts` - changes the intake welcome email to Adam's first-person voice with a plain `Answer these` link and the shared account footer.
- `app/api/agent/send-questions/route.ts` - changes the questions email to Adam's first-person voice with a plain `Answer these` link and the shared account footer.
- `app/api/cron/follow-up/route.ts` - changes Sequence A follow-ups to Adam's first-person voice with a plain answer link and shared account footer while leaving B/C report and purchase CTAs intact.
- `app/api/admin/remind/[id]/route.ts` - changes answer reminders to Adam's first-person voice with a plain answer link and shared account footer while preserving report/purchase reminder buttons.
- `app/api/system/quote/route.ts` - removes the misleading Home Base full-quote button and adds the My Garage account panel below the existing weekly-matches opt-in without touching the total or itemized landed-cost table.

Decisions/deviations:
- `lib/customer/homeBaseStatusCopy.ts` was intentionally left unchanged per dispatch because its customer-visible strings do not say Home Base.
- Internal route/helper names such as `/questions/[token]` and `getCustomerHomeBaseUrl` remain unchanged to avoid cosmetic symbol churn.
- The quote email stays branded/team-voice; only the bad full-quote CTA was removed and the Rung-2 My Garage panel was added.

Verification:
- Scoped grep PASS: no customer-facing `Home Base` / `JDM Home Base` strings remain in the touched Funnel A email, connect-page, or quote-email surfaces; no `View Your Full Quote` CTA remains in `app/api/system/quote/route.ts`.
- `git diff --check` PASS.
- `bash .agents/bin/nm-gate --quick feature/homebase-mygarage-onramp` PASS: lint advisory PASS, typecheck PASS, build PASS, test SKIPPED.
- Full isolated `bash .agents/bin/nm-gate feature/homebase-mygarage-onramp` PASS on the pushed branch: lint advisory PASS, typecheck PASS, build PASS, test SKIPPED. Mobile overflow check reported the same non-fatal harness error, and the gate result remained ALL PASS.

Status: implementation complete, pushed, and isolated gate PASS.

## 2026-07-04 - Nurture Engine Phase 3B pre-go-live fixes

Summary: closed Adam's four pre-go-live fixes on the Phase 3B weekly send job without expanding scope beyond the cron/email path.

Files changed:
- `app/api/cron/nurture-matches/route.ts` - adds six-day sent-ledger dedupe independent of `last_sent_at`, skips real suppression timestamp updates in DEV_MODE, strips List-Unsubscribe mailto down to a bare email address, and records the original intended recipient in `nurture_email_sends` rows even when delivery reroutes to ADMIN_EMAIL.
- `PROGRESS.md` - records the pre-go-live fix pass.

Decisions/deviations:
- The sent ledger row is written immediately after a successful email send and before the non-DEV suppression timestamp updates, so a later partial write failure no longer permits a resend within six days.
- DEV_MODE idempotency now relies on the sent ledger row, not on `lead_saved_searches.last_sent_at`; this prevents test runs against shared data from suppressing real customer sends.
- `email_log.recipient_email` still reflects the actual delivery target for QA visibility, while `nurture_email_sends.recipient_email` reflects the original customer recipient.

Verification:
- `git diff --check` PASS.
- `npm run type-check` PASS.
- `npm run lint` PASS with 11 baseline warnings and 0 errors.
- `npm run build` PASS.
- Full isolated `bash .agents/bin/nm-gate nurture-p3b-sendjob` PASS on the pushed branch: lint PASS advisory, typecheck PASS, build PASS, test SKIPPED. Mobile overflow check reported the same non-fatal harness error, and the gate result remained ALL PASS.

Status: fixes complete, pushed, and isolated gate PASS.

## 2026-07-04 - Nurture Engine Phase 3B weekly send job

Summary: implemented the weekly nurture send job that turns Phase 3A matches into customer emails while keeping launch controls off until Adam sets production env. The cron requires Bearer CRON_SECRET, supports DEV_MODE rerouting to ADMIN_EMAIL, fetches Japan Stock inventory once per run, sends at most three matched cars, records the nurture send ledger, updates the six-day idempotency timestamp, logs email_log weekly_matches rows, and includes List-Unsubscribe/List-Unsubscribe-Post headers.

Files changed:
- `lib/emails/weeklyMatches.ts` - adds the table-based single-column weekly 3-match email renderer with inline styles, card-estimate CAD pricing, live listing buttons, reply-to-contact CTA, CASL footer, and unsubscribe link via getNurtureUnsubscribeUrl.
- `app/api/cron/nurture-matches/route.ts` - adds the authenticated weekly cron route using the Phase 3A inventory loader and matcher, service-role Supabase, DEV_MODE recipient override, send/skip/failure ledger writes, last_sent_at and marketing_last_email_at updates, email_log insertion, and List-Unsubscribe headers.
- `vercel.json` - adds the Monday 15:00 UTC /api/cron/nurture-matches schedule while preserving the existing follow-up cron.
- `PROGRESS.md` - records this implementation.
- `ISSUES.md` - records migration 012 as an Adam-run prerequisite for Phase 3B runtime QA/go-live.

Decisions/deviations:
- Added both GET and POST handlers to the nurture cron so Vercel cron GETs and QA POST/curl checks use the same authenticated code path.
- The global CTA is Garage-independent for Phase 3B: reply/contact plus a Browse all Japan Stock link. No Garage Phase 4 behavior, scraper Phase 5 behavior, NURTURE_OPTIN_ENABLED flip, or secret changes were included.
- Skips for insufficient matches write nurture_email_sends but do not send email. Successful sends update lead_saved_searches.last_sent_at, which keeps same-week reruns from double-sending.
- Migration 012 is still Adam-run; this branch builds against the shipped schema but does not apply production SQL.

Verification:
- `git diff --check` PASS.
- `npm run type-check` PASS.
- `npm run lint` PASS with 11 baseline warnings and 0 errors.
- `npm run build` PASS.
- Full isolated `bash .agents/bin/nm-gate nurture-p3b-sendjob` PASS on the pushed branch: lint PASS advisory, typecheck PASS, build PASS, test SKIPPED. Mobile overflow check reported a non-fatal harness error, and the gate result remained ALL PASS.

Status: implementation complete, pushed, and isolated gate PASS.

## 2026-07-04 - Nurture Engine Phase 2 consent ledger and opt-in

Summary: implemented the Docket-owned Phase 2 consent ledger, inactive quote saved-search seed, no-login opt-in confirmation, one-click unsubscribe suppression, and optional List-Unsubscribe email header support. Scope stayed additive: no matching engine, no weekly cron, no Garage upgrade, and no changes to Phase 1 lead_source stamping or selected_path behavior.

Pre-build live schema gate:
- Live Supabase `dockets` was inspected through the service-role PostgREST OpenAPI metadata before authoring migration 011.
- Confirmed Phase 1 columns are live: `lead_source`, `lead_source_set_at`, and `lead_source_detail`.
- Confirmed `gen_random_uuid()` is available on live because `dockets.id` defaults to `gen_random_uuid()`.
- Existing dockets indexes visible from applied tracked migrations: `dockets_pkey` and `idx_dockets_customer_id`. Supabase only exposes `public` and `graphql_public` via PostgREST, so `pg_catalog.pg_indexes` was not directly readable from this seat.

Review fix round:
- B1: made the saved-search seed and opt-in CTA best-effort. Quote docket creation, transactional email send, and successful JSON response no longer depend on Phase 2 tables/columns being present or writable.
- S1: reordered opt-in writes so the consent ledger row is inserted before `dockets.marketing_consent` or `lead_saved_searches.active` are flipped.
- S2: made migration 011 explicitly idempotent/re-runnable and added a direct-delete prevention trigger for `lead_consent_events` while allowing parent docket purge cascades for right-to-erasure cleanup.

Files changed:
- `supabase/migrations/011_nurture_phase2_consent.sql` - adds Docket marketing consent fields, unique unsubscribe-token index, `lead_consent_events`, `lead_saved_searches`, checks, indexes, RLS enablement, and named `$fn$` trigger functions without SQL-editor-hostile `DO` or anonymous `$$` blocks.
- `app/api/system/quote/route.ts` - creates an inactive saved search for new exact-quote dockets, computes the anchor card estimate with the existing calculator helper, and adds the weekly-matches opt-in CTA plus concise consent language to the transactional quote email.
- `lib/nurture/consent.ts` - centralizes token shape validation, per-IP lookup throttling, non-enumerable exact-quote saved-search lookups, hashed IP/user-agent proof metadata, opt-in recording, unsubscribe recording, and simple anchor model-key generation.
- `app/nurture/opt-in/[token]/page.tsx` - adds the no-login confirmation page using the existing AuthPageShell/AuthUi styling, vehicle recap, consent card, full-width POST CTA, idempotent confirmed state, and invalid-link ErrorBanner state.
- `app/api/nurture/opt-in/[token]/route.ts` - records express consent via POST only, activates the saved search, inserts a consent event, and redirects back to the confirmation page.
- `app/nurture/unsubscribe/[token]/page.tsx` - adds the one-click suppression confirmation page with the neutral non-orange card and invalid-link ErrorBanner state.
- `app/api/nurture/unsubscribe/[token]/route.ts` - supports unsubscribe suppression from API GET/POST paths, including one-click List-Unsubscribe-Post style POST responses.
- `lib/email.ts` - adds optional custom headers plus List-Unsubscribe/List-Unsubscribe-Post support for future commercial sends.
- `lib/urls.ts` - adds canonical Docket opt-in and unsubscribe URL builders.
- `app/account/_components/AuthPageShell.tsx` - adds a backward-compatible optional `title` prop so the nurture pages can reuse the existing shell with their required headings.
- `ISSUES.md` - records migration 011 as Adam-run before runtime QA/merge and moves the now-live migration 010 item to Resolved.

Decisions/deviations:
- Migration 011 is authored but not run; Adam must paste the delivered SQL into production Supabase before runtime QA.
- The quote email remains transactional by default. The weekly-match CTA links to a confirmation page; no GET route grants consent.
- Existing dockets that receive generated unsubscribe tokens from migration 011 are not opt-in eligible unless they also have `lead_source = 'exact_quote'` and a Phase 2 `lead_saved_searches` row, preventing legacy-token enumeration or accidental marketing consent.
- CASL sender identity uses the locked address `JDM Rush Imports Inc., 11 Humboldt Ave, Winnipeg, MB R3B 0S5, Canada`; Adam still needs to confirm the postal address before broad marketing sends.

Verification so far:
- `git diff --check` PASS.
- `npx tsc --noEmit --pretty false` PASS.
- `npm run lint` PASS with 11 baseline warnings outside the Phase 2 changes.
- Full isolated nm-gate will run after commit and push.

Status: implementation complete pending commit and isolated gate.

## 2026-07-03 - Nurture Phase 1 All-view refinement

Summary: added an All dashboard view as the default on both admin and agent dashboards so legacy/pre-migration dockets remain reachable while the three marketable segment tabs stay available.

Files changed:
- `lib/dockets/leadSource.ts` - adds the `all` lead view, counts every docket for that tab, and keeps segment-only filtering explicit for My Garage, Quote Leads, and Find My JDM.
- `app/admin/dashboard/AdminDashboardClient.tsx` - defaults to All, renders four lead-view tabs, and preserves the existing search/status/flag/archived filters.
- `app/agent/dashboard/page.tsx` - mirrors the All-first four-tab layout for export agents.
- `PROGRESS.md` - records this review refinement.

Decisions/deviations:
- Migration 010, route stamping, and the lead-source immutability trigger were left unchanged.
- Null/legacy rows remain unclassified for marketing purposes, but they are visible in the operational All view.

Verification:
- Pending rerun: `git diff --check`, `npm run type-check`, and isolated nm-gate on the pushed branch.

Status: refinement complete pending commit and isolated gate.

## 2026-07-03 - Nurture Engine Phase 1 lead-source segmentation

Summary: added the Phase 1 immutable lead-source stamp and three-tab lead segmentation for admin and agent dashboards without changing selected_path, pricing, lifecycle, or site proxy behavior.

Pre-build gate:
- Verified the live production `dockets` schema through Supabase OpenAPI/sample reads before authoring the migration. Live columns include post-migration fields such as `is_archived`, `admin_notes`, `chosen_path`, agreement fields, and `vehicle_description`; `lead_source`, `lead_source_set_at`, and `lead_source_detail` do not exist yet.

Files changed:
- `supabase/migrations/010_nurture_phase1_lead_source.sql` - adds nullable `lead_source`, `lead_source_set_at`, non-null default `{}` `lead_source_detail`, v1 source-value check constraint, quote-endpoint-only backfill, and an immutability trigger for non-null lead sources.
- `app/api/system/quote/route.ts` - stamps new exact quote dockets with `lead_source='exact_quote'`, source timestamp, and Docket-owned detail metadata.
- `app/api/system/intake/route.ts` - stamps new intake dockets with `lead_source='find_my_jdm'`, source timestamp, and Docket-owned detail metadata.
- `lib/dockets/leadSource.ts` - centralizes the three marketable lead-view rules and labels so null/legacy rows stay out of marketable tabs.
- `lib/admin/types.ts` and `lib/admin/dockets.ts` - include `customer_id` and lead-source fields in admin dashboard records.
- `app/admin/dashboard/AdminDashboardClient.tsx` - adds My Garage, Quote Leads, and Find My JDM tabs with counts and lead-origin badges while preserving the existing status/search/flag filters.
- `app/agent/dashboard/page.tsx` - mirrors the same lead tabs and origin badges for export agents.
- `PROGRESS.md` and `ISSUES.md` - record the Phase 1 implementation and Adam-run migration prerequisite.

Decisions/deviations:
- The migration is additive only and does not mutate `selected_path` or lifecycle columns.
- Only `selected_path='quote-endpoint'` historical rows are backfilled to `exact_quote`; all other legacy/null rows remain unclassified and are excluded from marketable tabs.
- Docket owns both route stamps; no `jdm-rush-next` proxy changes were needed for Phase 1.
- The trigger permits a future controlled `NULL -> value` classification but rejects changes once `lead_source` is non-null.

Verification:
- `git diff --check` PASS.
- `npm run type-check` PASS.
- Full isolated nm-gate will run after this branch is committed and pushed.

Status: implementation complete pending commit and isolated gate.

## 2026-06-29 - Garage mobile sticky and completed-card mini-track follow-up

Summary: implemented two Adam-approved garage follow-ups: restored mobile sticky behavior by making the mobile root horizontal clip sticky-safe, and removed the misleading journey mini-track from completed purchase cards.

Files changed:
- `app/globals.css` - changes the mobile-only `html, body` media-query `overflow-x` value from `hidden` to `clip`, matching the base sticky-safe rule while preserving all width and touch guards.
- `app/account/_components/garage-ui.tsx` - adds an optional `showJourneyTrack` prop to `ImportCard`, defaulting to true so active import cards keep the existing track.
- `app/account/completed/page.tsx` - passes `showJourneyTrack={false}` for completed/delivered cards so the stale import-stage strip is hidden only in the archive.
- `PROGRESS.md` - records this follow-up and verification.

Decisions/deviations:
- No API, auth, Supabase, or data contracts were changed.
- The first-load horizontal lock guards added in the prior round were kept intact.
- The active imports card journey track remains unchanged.

Status: implementation complete. Verification: `git diff --check` PASS; `npm run type-check` PASS; `npm run build` PASS; 375px browser lock check kept `scrollWidth=375` with zero overflow offenders. Isolated nm-gate runs after push.

## 2026-06-29 - Garage prod cosmetic and layout fixes

Summary: folded Adam live-production garage feedback into a front-end-only account polish branch: centered and unclipped hub title, numeric-first hub stats, renamed garage spokes, and a stricter first-load horizontal layout lock.

Files changed:
- `app/account/_components/header.tsx` - adds opt-in centered hub title styling, restores descender-safe line-height/padding, constrains the mobile logo width, and clips the sticky header to the viewport.
- `app/account/_components/garage-ui.tsx` - makes the shared account page shell explicitly full-width/min-width-safe so child content cannot create viewport overflow.
- `app/account/page.tsx` - centers the hub header, changes the stage word stat into a real numeric count with a stage descriptor, and renames the import/completed spokes.
- `app/account/imports/page.tsx` and `app/account/completed/page.tsx` - updates page titles to My Active Imports and My Completed Purchases.
- `app/account/imports/[id]/*` - updates back labels and breadcrumbs to My Active Imports.
- `app/globals.css` - locks root/body width to the viewport with horizontal overflow hidden, no horizontal overscroll, and vertical touch panning.
- `app/layout.tsx` - makes the viewport contract explicit as `width=device-width, initial-scale=1`.
- `PROGRESS.md` - records this implementation and verification.

Decisions/deviations:
- The approved Sign your purchase agreement action-needed banner was left unchanged.
- Root cause for the mobile overflow risk was the unconstrained mobile header logo plus shell/header elements that did not explicitly enforce `min-width:0`/`max-width:100%`; the fix constrains that width and locks root/account shells to the viewport.
- N1 (hide the mini journey-track on completed Delivered cards) remains deferred and was not changed.
- No API, auth, Supabase, or data contracts were changed.

Status: implementation complete. Verification: `git diff --check` PASS; `npm run lint` PASS with baseline warnings only; `npm run type-check` PASS; `npm run build` PASS; Playwright 375px check confirmed `width=device-width, initial-scale=1`, `scrollWidth=375`, `clientWidth=375`, centered title, and no horizontal overflow offenders on the reachable account login surface. Authenticated hub browser login remains blocked by the known scripted Supabase login flake, so final acceptance relies on build plus isolated nm-gate.

## 2026-06-25 — Stage 0.4 My JDM Garage real wiring

Summary: wired the locked v6 `/account` customer portal design to authenticated Supabase customer sessions, RLS-scoped owned dockets, real research/report data, real document availability where current tables support it, and a working Messages thread.

Files changed:
- `supabase/migrations/009_customer_dashboard_child_rls.sql` — adds customer-owned child-table RLS policies for report/research/message reads and customer message inserts. Adam must apply this SQL to production before QA runtime verification.
- `lib/customer/dashboard.ts` — centralizes customer session checks, owned docket loading, selected `?docket=` resolution, status mapping, research reads, and message thread shaping through the anon SSR client.
- `app/api/customer/auth/logout/route.ts` — signs out the customer Supabase session.
- `app/api/customer/messages/route.ts` — inserts customer messages into `customer_questions` through RLS after an owned-docket check.
- `app/account/_components/header.tsx` — hydrates customer name, latest-docket Messages link, unread count, and real sign-out while preserving the approved header styling.
- `app/account/login/page.tsx` and `app/account/login/LoginClient.tsx` — provides the magic-link login destination for unauthenticated account redirects.
- `app/account/page.tsx` — lists the authenticated customer's claimed dockets and renders an empty state when none are claimed.
- `app/account/car/page.tsx` — hydrates the approved journey shell with the selected owned docket, candidate count, purchase unlocks, and Phase 3 pending state.
- `app/account/research/page.tsx` — renders real dealer/auction research rows and links to the existing report token URL.
- `app/account/documents/page.tsx` — shows the real research report as available and keeps Phase 2/3 invoices/import/legal docs pending from current docket flags.
- `app/account/journey/page.tsx` — shows real vehicle context and a pending shipment setup state until Phase 3 shipment records exist.
- `app/account/messages/page.tsx` and `app/account/messages/MessagesClient.tsx` — reads real question/message rows and posts new customer messages.
- `docs/lifecycle/STAGE-0.4-NOTES.md` — documents the 009 migration, runtime prerequisite, and wiring behavior.
- `ISSUES.md` — records the runtime verification prerequisite for migration 009.

Decisions/deviations:
- Approved plan option 009 was used: add child-table RLS policies instead of using a service-role fallback for portal child reads.
- No production SQL was applied by Codex. Adam must apply migration 009 manually, matching the Stage 0.3 operating model.
- `?docket=<id>` routes were preserved to avoid changing the approved v6 visual design.
- Documents and journey surfaces show real data where Stage 0.4 tables exist and pending/locked placeholders where Phase 2/3 tables do not exist yet.
- Docket `.agents/state/` was not touched.

Status: implementation complete. Verification: npm run type-check PASS; npm run lint PASS with baseline warnings only; isolated Docket worktree gate PASS (lint/type-check/build), with the production build run outside the live checkout.


## 2026-06-26 — Stage 0.4.1 login confirmation polish

Summary: folded in Adam's approved login confirmation refinements on the same Stage 0.4.1 branch.

Files changed:
- `app/account/login/LoginClient.tsx` — keeps the `aria-live=polite` region mounted before status changes, moves focus to the confirmation heading after a successful send, preserves the submitted email for resend, hides the intro copy outside the form state, and aligns the error icon treatment with the amber banner.
- `app/account/login/page.tsx` — lets the client control the intro copy so it can be hidden in success and error states without changing the locked account-page shell.
- `app/api/customer/auth/magic-link/route.ts` — maps Supabase `over_email_send_rate_limit` / 429 responses to a friendly 429 error message.
- `PROGRESS.md` — records the polish pass and verification status.

Decisions/deviations:
- Kept the locked v6 visual language and limited the change to the login page and magic-link API route.
- No production SQL was changed or applied.

Status: implementation complete. Verification: npm run type-check PASS; npm run lint PASS with baseline warnings only; isolated Docket worktree gate PASS (lint/type-check/build), with the production build run outside the live checkout.


## 2026-06-25 — Stage 0.4 RLS self-select fix

Summary: fixed Reviewer blocker by making migration 009 self-contained for customer-owned joins.

Files changed:
- `supabase/migrations/009_customer_dashboard_child_rls.sql` — adds `customers_select_self` at the top so authenticated customers can resolve their own `customers` row inside docket/child-table RLS subqueries.
- `docs/lifecycle/STAGE-0.4-NOTES.md` — documents the self-select dependency and Adam's separate production statement after the first 009 application.
- `PROGRESS.md` and `ISSUES.md` — record the blocker and fix.

Decisions/deviations:
- No production SQL was applied by Codex. Adam already applied the first 009 and will run the added idempotent self-select statement separately.
- Non-blocking copy notes from Reviewer are deferred to Designer and are not included in this code fix.

Status: implementation complete. Verification: npm run type-check PASS; npm run lint PASS with baseline warnings only; isolated Docket worktree gate PASS (lint/type-check/build), with the production build run outside the live checkout.


## 2026-06-25 — Stage 0.4.1 login confirmation UX

Summary: refined the My JDM Garage login magic-link form so successful sends become an obvious confirmation state instead of leaving the submitted email in a pending-looking form.

Files changed:
- `app/account/login/LoginClient.tsx` — replaces the form with a prominent on-brand confirmation card after success, clears the email field state, adds a Use a different email / Resend affordance, and makes error/sending states more explicit with `aria-live=polite`.
- `PROGRESS.md` — records the code-only UX refinement and verification status.

Decisions/deviations:
- Kept the locked v6 visual language: dark surface, #E55125 accents, sharp card edges, compact Manrope-era account styling.
- Did not change other `/account` pages or production SQL.

Status: implementation complete. Verification: npm run type-check PASS; npm run lint PASS with baseline warnings only; isolated Docket worktree gate PASS (lint/type-check/build), with the production build run outside the live checkout.


## 2026-06-28 — Phase 2 Agreement Engine

Summary: built the authenticated customer purchase-agreement signing flow and guarded agent agreement-sending/document-access routes.

Files changed:
- `lib/agreements/templates.ts` — bundles the approved auction and dealer agreement markdown as TypeScript constants and selects dealer only for `private_dealer`.
- `lib/agreements/fillTemplate.ts` — fills the eight agreement variables, with customer address supplied by the signing form.
- `lib/agreements/renderPdf.ts` — renders the filled markdown into a flat pdf-lib PDF with headings, bullets, rules, wrapping, and pagination.
- `lib/agreements/sign.ts` — appends the signature image and audit stamp, then computes the SHA-256 hash of stored PDF bytes.
- `lib/storage/agreements.ts` and `lib/storage/licenses.ts` — upload signed PDFs and driver licenses to the private buckets, mint 300-second signed URLs, and log license access.
- `lib/emails/signedAgreement.ts` — adds branded signed-agreement confirmation email HTML/text for the customer attachment email.
- `lib/email.ts` — passes optional Nodemailer attachments through `sendEmail`.
- `app/account/docket/[id]/sign/page.tsx` and `SignClient.tsx` — add the mobile-first agreement review/signing UI with address fields, signature canvas, required license upload, checklist-gated submit, and confirmation/already-signed states.
- `app/api/customer/docket/[id]/sign/route.ts` — verifies customer ownership via the authenticated RLS client, rejects re-signs, uploads license/PDF, inserts `agreement_signatures`, marks the docket signed, and emails the signed PDF attachment.
- `app/api/customer/docket/[id]/agreement/route.ts` — verifies customer ownership and redirects to a short-lived signed agreement URL.
- `app/api/agent/send-agreement/route.ts` — guards with `requireAdminOrAgent()`, requires a chosen purchase path, stamps `agreement_sent_at`, and emails the signing link.
- `app/api/agent/documents/license/[id]/route.ts` — guards with `requireAdminOrAgent()`, logs document access, and redirects to a short-lived license URL.
- `app/agent/docket/[id]/page.tsx` — adds the Send Agreement action to approved dockets and selects agreement state fields.
- `app/account/documents/page.tsx` — links the Purchase Agreement vault row to signing when sent/unsigned and to the signed-PDF endpoint when signed.
- `lib/customer/dashboard.ts` — includes `agreement_sent_at` in customer docket context.
- `package.json` and `package-lock.json` — add the approved `pdf-lib` dependency.

Decisions/deviations:
- No SQL was run and no buckets were created by Codex. The code expects Adam to apply the Phase 2 schema/bucket SQL before runtime QA.
- The customer signed-PDF download endpoint was added because the vault row needs a guarded route for the private `signed-agreements` bucket.
- The stored PDF hash is calculated from the final stored PDF bytes and saved in `agreement_signatures.pdf_hash`; the visible audit page notes that the hash is stored in the database.
- The live checkout has stale `.next/types`; type-check was verified in a disposable clean worktree with this patch applied.

Status: implementation complete pending isolated nm-gate after commit/push. Verification so far: `npm run lint` PASS with baseline warnings only; clean temporary worktree `npm run type-check` PASS.


## 2026-06-28 — Phase 2 Agreement Engine rework

Summary: applied consolidated Reviewer/QA fixes for deployment safety, legal correctness, idempotency, error hygiene, and signature image retention.

Files changed:
- `lib/customer/dashboard.ts` — removes `agreement_sent_at` from the shared customer portal `DOCKET_SELECT` so existing `/account` pages do not 500 before Adam applies the Phase 2 column.
- `app/account/documents/page.tsx` — fetches `agreement_sent_at` only for the document vault, tolerates the pre-SQL missing-column state, and fixes the stray literal template marker in banner copy.
- `app/account/docket/[id]/sign/page.tsx` — requires a chosen purchase path before rendering the dealer/auction agreement instead of defaulting to auction.
- `app/api/customer/docket/[id]/sign/route.ts` — rejects missing purchase path with 400, returns 413 for oversize licenses, returns JSON storage errors, catches unique `agreement_signatures.docket_id` conflicts as 409, and records a stored signature PNG path.
- `lib/storage/licenses.ts` — adds private-bucket upload support for drawn signature PNGs at UUID paths.

Decisions/deviations:
- The document vault is the only customer flow that selects `agreement_sent_at`; if the column is not applied yet it treats the agreement as unsent instead of breaking the portal.
- Signature PNGs are stored in the private `customer-documents` bucket alongside licenses, using UUID object paths and no original filenames.
- SQL and bucket creation remain Adam-run-only.

Status: rework complete pending commit and isolated gate. Verification so far: `npm run lint` PASS with baseline warnings only; clean temporary worktree `npm run type-check` PASS. Full build will be verified by the isolated Docket gate with env symlinks after commit/push.


## 2026-06-28 — Phase 2 Agreement Wizard front-end redesign

Summary: rebuilt `/account/docket/[id]/sign` as the approved 4-step front-end wizard while leaving the verified signing POST route and backend contract unchanged.

Files changed:
- `app/account/docket/[id]/sign/page.tsx` — simplified the server page to load the filled agreement and pass wizard data into the client while preserving authenticated ownership, missing-path, and already-signed states.
- `app/account/docket/[id]/sign/SignClient.tsx` — replaces the single-page form with the 4-step wizard: Review with scroll-to-bottom plus read checkbox gate, Sign with address/signature/legal-name/date gate, License upload with drag/drop/camera capture and validation, and Review/Submit with read-only summary and existing confirmation state.

Decisions/deviations:
- Front-end only: the existing sign POST route, PDF generation, signature embed, hash, private storage, email attachment, 409 handling, and RLS/server validation were not changed.
- Wizard back navigation preserves address, signature image, legal name, date, and license selection in client state until final submit.
- The final submit continues sending the existing POST fields and includes the composed `customer_address` value without changing the server contract.

Status: implementation complete pending commit and isolated gate. Verification so far: `npm run lint` PASS with baseline warnings only; clean temporary worktree `npm run type-check` PASS.


## 2026-06-28 — Phase 2 Agreement Wizard final rework

Summary: applied the final combined fix-list for wizard accessibility, license upload choice, and Supabase SSR auth session refresh reliability.

Files changed:
- `app/account/docket/[id]/sign/SignClient.tsx` — makes the Step 1 agreement scroll region keyboard-focusable with an accessible label, auto-unlocks the scroll gate when content is not scrollable, and removes unconditional mobile camera capture so customers can choose camera or gallery/file picker.
- `middleware.ts` — adds Supabase SSR cookie-refresh middleware using the request/response cookie `getAll`/`setAll` pattern, calls `supabase.auth.getUser()` per request, copies Supabase no-cache headers, and excludes static/image assets from the matcher.

Decisions/deviations:
- The Step 1 scroll-plus-checkbox gate remains intact for scrollable agreements; non-scrollable agreements no longer block keyboard or small-content cases.
- Auth callbacks and route handlers are unchanged. The middleware only refreshes/persists SSR auth cookies before requests reach the existing Stage 0.5/0.5.1 flows.

Status: rework complete pending commit and isolated gate. Verification so far: `npm run lint` PASS with baseline warnings only; clean temporary worktree `npm run type-check` PASS.


## 2026-06-28 — Phase 2 Agreement Wizard polish

Summary: implemented the approved polish pass for `/account/docket/[id]/sign` while keeping the backend signing route and submit contract unchanged.

Files changed:
- `app/account/docket/[id]/sign/SignClient.tsx` — changes Step 1 to a single page-scroll agreement with sentinel/window-bottom gating, adds compact mobile step progress, preserves instant scroll-to-top on step changes, redraws the signature canvas from its fluid container width, and updates the signed confirmation actions.
- `app/account/docket/[id]/sign/page.tsx` — clamps the sign page shell to the viewport width to prevent horizontal overflow.
- `app/globals.css` — applies global horizontal overflow protection on `html` and `body`.

Decisions/deviations:
- Front-end only: the existing POST payload fields, signing route, storage, email, PDF, hash, and server validation were not changed.
- Short agreements unlock the read-to-bottom gate when the end sentinel is already visible or the document does not require scrolling; longer agreements still require reaching the end plus the read checkbox.

Status: implementation complete pending commit and isolated gate. Verification so far: `git diff --check` PASS; `npm run lint` PASS with baseline warnings only; clean temporary worktree `npm run type-check` PASS.


## 2026-06-28 — Dealer signed PDF sanitizer rework

Summary: fixed the dealer agreement PDF generation failure caused by non-WinAnsi characters in the dealer template.

Files changed:
- `lib/agreements/renderPdf.ts` — replaces the narrow dash-only cleanup with a reusable PDF text sanitizer that maps common typographic characters to safe ASCII, including `<=`, `>=`, curly quotes, ellipsis, bullets, and dashes, then falls back to `?` for any remaining codepoint above `0x00FF`.
- `lib/agreements/sign.ts` — applies the same sanitizer to audit-stamp values so customer name, address, user agent, and other submit-time text cannot trip pdf-lib StandardFont encoding.

Verification:
- Dealer signed PDF generation PASS using the real dealer template, template filler, and `signAgreementPdf` with a PNG signature. Output: `/tmp/dealer-signed-sanitize-check.pdf`, 11,138 bytes, SHA-256 `cd7b1fc60c4d30e3d6ddf2e323a82bce8026cdd07906255d11a3463a0aabe8e3`.
- Extracted PDF text confirms the 50K clause renders as `(<= CAD $50,000)` and guard text renders as `<= >= 'single' "double" ... - ?`.
- `git diff --check` PASS; `npm run lint` PASS with baseline warnings only; clean temporary worktree `npm run type-check` PASS.

Status: rework complete pending commit and isolated gate.


## 2026-06-28 — Wizard sticky sidebar and PDF control sanitizer rework

Summary: fixed the final sticky-sidebar regression and hardened PDF text sanitization for control characters.

Files changed:
- `app/globals.css` — removes desktop `html/body` horizontal overflow clipping and scopes root `overflow-x: hidden` to mobile widths only.
- `app/account/docket/[id]/sign/page.tsx` and `SignClient.tsx` — switches sign-page horizontal clipping wrappers from `overflow-x-hidden` to `overflow-x-clip`, preserving viewport clipping without creating sticky-breaking scroll ancestors.
- `lib/agreements/renderPdf.ts` — keeps existing typographic mappings and also replaces unsafe C0/C1 controls with `?`, while preserving tab, LF, and CR whitespace.

Verification:
- Browser QA via temporary uncommitted Next harness importing the real `SignClient` PASS.
- Desktop 1440x900 sticky sidebar PASS: aside top changed from initial `102` to pinned `96`, and stayed `96` after further scroll.
- Mobile 390x844 and 375x667 PASS on steps 1, 2, 3, and 4: `scrollX` stayed `0`, `documentElement.scrollWidth === clientWidth`, `body.scrollWidth === clientWidth`, and no overflowing elements were detected.
- Temporary QA route was removed before commit.

Status: rework complete pending commit and isolated gate.


## 2026-06-29 — My JDM Garage hub-and-spoke build

Summary: rebuilt `app/account` into the approved hub-and-spoke information architecture without API changes.

Files changed:
- `app/account/_components/header.tsx` — adds dynamic page titles, a 44px back control, and desktop breadcrumbs while keeping the customer/message/sign-out tools.
- `app/account/_components/garage-ui.tsx` — adds shared hub UI primitives: action banner, stat grid, chunky spoke rows, import cards, journey mini-track, status pills, and empty states.
- `app/account/page.tsx` — new hub with top action-needed banner, overview band, 2x2 stats, and the three clean spoke rows.
- `app/account/find/page.tsx` — real-data Find My JDM spoke using existing dockets/report tokens and message links.
- `app/account/imports/page.tsx` and `app/account/imports/[id]/page.tsx` — Active Imports list plus per-import sub-hub with honest journey placeholder and four sub-spokes.
- `app/account/imports/[id]/vehicle/page.tsx` — real-data Vehicle Info leaf using docket fields plus existing research option details/photos when available.
- `app/account/imports/[id]/agreement/page.tsx` — real Legal Agreement leaf linking to the existing sign flow or signed-agreement download endpoint.
- `app/account/imports/[id]/invoices/page.tsx` and `app/account/imports/[id]/documents/page.tsx` — clean coming-soon empty states for features without records today.
- `app/account/car/page.tsx`, `app/account/research/page.tsx`, `app/account/documents/page.tsx`, and `app/account/journey/page.tsx` — redirects from old flat routes into the new IA.
- `app/globals.css` — moves the horizontal lock to first-paint root CSS while preserving desktop sticky behavior by using desktop `overflow-x: clip` and mobile `overflow-x: hidden`.
- `lib/customer/dashboard.ts` — exports the existing safe `agreement_sent_at` lookup pattern for agreement links/action banners without adding it to the shared docket select.

Data honesty:
- Real leaf pages: Find My JDM reports, Vehicle Info, Legal Agreement.
- Empty-state leaves: Invoices & Receipts, Import Documents.
- Journey track: present as IA with a Purchased/default placeholder because no real shipping-stage record exists yet.

Status: implementation complete pending commit and isolated gate.


## 2026-06-29 — Customer login race fix

Summary: moved password login off the client-side router path and into a response-bound server route so successful sign-in sets Supabase auth cookies and redirects to the target route in the same 303 response.

Files changed:
- `app/account/login/LoginClient.tsx` — keeps Google OAuth unchanged, but posts password credentials with the normalized next path to the new server route instead of calling `signInWithPassword` in the browser followed by `router.push`/`router.refresh`.
- `app/account/login/page.tsx` — uses the shared customer next-path normalizer for the password flow target.
- `app/api/customer/auth/login/route.ts` — signs in with the Supabase SSR server client, provisions/blocks customer accounts with the existing soft-delete and linked-email rules, and redirects with cookies on the same response.

Verification:
- `npm run type-check` PASS.
- `npm run lint` PASS with existing warnings only.
- `npm run build` PASS.
- Local mobile-style browser reliability PASS: 5/5 fresh-context password logins landed on `/account` with no bounce back to `/account/login`; disposable auth/customer/profile test data was removed.

Status: implementation complete pending commit and isolated gate.


## 2026-06-29 — Customer login security rework

Summary: kept the race-free server POST login flow and closed the reviewer/QA security findings before merge.

Files changed:
- `app/api/customer/auth/login/route.ts` — rejects password-login POSTs unless `Origin` or fallback `Referer` matches the trusted `getAppBaseUrl()` origin; all redirects now use `getAppBaseUrl()` instead of request host or forwarded-host headers; production auth cookies are forced `Secure` while leaving the supabase-ssr JS-readable cookie default for browser SDK compatibility.

Verification:
- Cross-origin POST with `Origin: https://evil.example` returns 403 before sign-in.
- Missing Origin/Referer returns 403; trusted Referer fallback returns the normal 303.
- Forged `X-Forwarded-Host: evil.com` cannot influence Location; redirects stay under `https://docket.jdmrushimports.ca`.
- `npm run type-check` PASS.
- `npm run lint` PASS with existing warnings only.
- `npm run build` PASS.

Status: security rework complete pending commit and isolated gate.

## 2026-07-03 - PST/provincial-tax total erasure

Summary: removed the remaining PST/QST/provincial-tax scaffolding from the Docket import calculator contract, quote report normalizer, and report prop types without changing landed-cost math.

Files changed:
- lib/importCalculator.ts - removed pstRate/pstCAD from FeeBreakdown, deleted the dead PST rate constant, removed zero-valued PST locals and return fields, and cleaned the card-estimate comment.
- app/api/import-calculator/route.ts - stopped returning provincialTax, provincialTaxRate, and provincialTaxLabel from the calculator API.
- app/report/[token]/page.tsx - stopped reading stored pstCAD, pstProvince, and pstRate from historical quote snapshots.
- app/report/[token]/ReportClient.tsx - removed the type-only PST fields from the report fee breakdown prop shape.

Verification:
- npm run type-check PASS.
- Refined tax-term scan rg -n "\b(pst|qst)\b|provincialTax" lib app -i PASS with no hits.
- Sample calculator total unchanged before vs after: 1,250,000 JPY, Winnipeg, regular, duty-free, exchange rate 0.00935 -> totalDeliveredCAD stayed 20562.65.
- Full isolated nm-gate will run after this branch is committed and pushed.

Status: implementation complete pending commit and isolated gate.


## 2026-07-09 - Agreement path guard: no defaulted Auction contract on quote-only dockets

Summary: fixed a QA-confirmed prod bug where a docket that only passed through the quote endpoint (selected_path="quote-endpoint", no customer path choice) presented an enabled Send Agreement button and, if sent, generated a legally-binding AUCTION agreement by default. Introduced a single canonical resolver and threaded it through every agreement path gate so only the two real customer-chosen paths (auction, private_dealer) count as a chosen path; everything else (quote-endpoint, null) is treated as no-path and refused end to end.

Files changed:
- lib/agreements/templates.ts - added REAL_CHOSEN_PATHS + RealChosenPath + resolveChosenPath() as the single source of truth; pickTemplate() now uses it and returns null for no-path instead of silently defaulting to the Auction template.
- app/api/agent/send-agreement/route.ts - send guard now rejects unless resolveChosenPath() returns a real path (was: any truthy chosen_path/selected_path, which quote-endpoint satisfied).
- app/agent/docket/[id]/page.tsx - dashboard chosenPath derived via resolveChosenPath(), so canSendAgreement and the Send Agreement button are disabled on quote-only dockets; the decision_made status line is unaffected (a genuinely approved docket always carries a real path).
- app/api/customer/docket/[id]/sign/route.ts - customer sign route guard now uses resolveChosenPath(); added a null-template guard after pickTemplate() so a no-path docket cannot be signed (defense in depth at the customer surface).
- app/account/docket/[id]/sign/page.tsx - sign page chosenPath via resolveChosenPath(); a null template renders the existing not-ready state (no crash, no error).

Decisions/deviations:
- Scope kept tight (guard/gate correctness, no redesign). Did NOT refactor the duplicate canonical path literals in app/api/customer/approve/[token]/route.ts and app/report/[token]/ReportClient.tsx to import the new constant - logged as a deferred DRY follow-up in ISSUES.md.
- Left the already-signed resend guard untouched (already correct).
- Did not change the quote endpoint selected_path="quote-endpoint" stamp; the fix changes how the gates INTERPRET it, not the stored value.

Verification: isolated nm-gate (build + typecheck) to run on the pushed branch; result reported with code_ready.

Status: implementation complete, pending isolated gate + review.


## 2026-07-09 - DRY: ReportClient real-chosen-path narrowing uses the shared helper

Summary: Reviewer-flagged DRY tidy on the agreement path-guard work. Replaced ReportClient's inline duplication of the real-chosen-path narrowing with the shared single-source definition. Added an isRealChosenPath type-guard predicate to lib/agreements/templates.ts (derived from REAL_CHOSEN_PATHS) and routed both resolveChosenPath and ReportClient through it, so there is exactly one definition of what counts as a real path. Pure no-behavior-change.

Files changed:
- lib/agreements/templates.ts - added isRealChosenPath(value) type guard (single source, derived from REAL_CHOSEN_PATHS); resolveChosenPath now delegates to it (output identical for all inputs).
- app/report/[token]/ReportClient.tsx - imported isRealChosenPath; the decisionState initializer selectedPath narrowing now uses it in place of the inline chosen_path/selected_path literal checks, keeping the exact two-field structure.

Equivalence: isRealChosenPath(x) is exactly (x === "private_dealer" || x === "auction"), so selectedPath is identical to before for every input - auction stays auction, private_dealer stays private_dealer, quote-endpoint and null stay not-real. Deliberately did NOT collapse to a bare resolveChosenPath(docket) swap: resolveChosenPath uses chosen_path ?? selected_path, which would differ from ReportClient's independent per-field narrowing in the (unreachable) case where chosen_path is a non-null non-real value while selected_path is real. The predicate approach preserves exact behavior.

Verification: docket nm-gate on the branch (typecheck + build); reported with code_ready.

Status: implementation complete, pending isolated gate + Reviewer static equivalence check.


## 2026-07-09 - Frictionless first-time agreement signing on-ramp

Summary: made the customer-facing agreement signing on-ramp work for a first-time customer with no My JDM Garage account (real case: Dennis Cunningham). The chain was broken at one hop (login Sign-up link dropped the return path) and the agreement email always linked to the account-only sign page. Two edits close it; the returning-customer path is unchanged.

Files changed:
- app/account/login/LoginClient.tsx - the Sign up link now carries next (the return path LoginClient already receives) and the entered email when present, so login -> Sign up -> register -> confirm -> callback claim -> back to the sign page is an unbroken loop. Built with URLSearchParams (auto-encoded).
- app/api/agent/send-agreement/route.ts - branch the email CTA by whether the customer already has an account. First-time (docket.customer_id null AND no customers row for the email) points the button at /account/register?email=<email>&next=<signPath> with create-account copy; a returning customer keeps the unchanged direct sign link + copy. Added customer_id to the docket select; the & in the register URL is escaped to &amp; in the HTML href; on a customers-lookup error it falls back to the direct-sign path so a DB hiccup never blocks sending.

Traced end to end: first-time (email -> register prefilled+next -> confirm -> callback claims docket -> lands on the sign page) and returning (direct sign link). normalizeCustomerNextPath still constrains next to internal paths (origin-checked, no open redirect). Agreement content, path-guard, and signing wizard untouched. New-customer email copy kept minimal; orchestrator to surface it to Adam at the gate.

Verification: docket nm-gate on the branch (typecheck + build); reported with code_ready.

Status: implementation complete, pending isolated gate + Reviewer/QA.


## 2026-07-11 - Agent dashboard triage: archive, triage chips, temperature, pin

Summary: the agent dashboard (Adam's daily working view) was one long undifferentiated scroll with no archiving. Added four things, all agent-side, no schema changes (is_archived, archived_at, is_flagged already exist), and MANUAL archive only — nothing auto-archives.

New file:
- app/api/agent/docket/[id]/route.ts — dedicated agent-authed PATCH for is_archived (+ archived_at stamp) and is_flagged. The admin PATCH route restricts agents to research_draft/vehicle_description, so archive/pin need their own path. Gated with requireAdminOrAgent() -> 403 (same pattern as send-agreement), then createServerClient() (service role). Only those two fields are writable; archived_at is set server-side (now on archive, null on unarchive) — the client never picks the timestamp.

Files changed:
- lib/dockets/dashboardDisplay.ts — added getDocketTriageBucket() and getDocketTemperature() (+ types). Buckets reuse the existing getDocketUrgencyPriority so chip filtering and the within-bucket urgency sort never disagree: priority 0/1/2/4 -> Needs You (action states), 3/5 -> Working (waiting states), 6 -> Cold (unresponsive/lost/paused/cleared). Temperature is client-only from already-loaded data: Hot = customer_id set (claimed a Garage account), Warm = ever answered/asked, Cold = zero customer activity.
- app/agent/dashboard/page.tsx — (1) triage chip row (Needs You / Working / Cold / All) with per-chip counts, composable with the existing lead-view tabs, default = Needs You; (2) temperature badge per card; (3) pin star per card (is_flagged) — pinned dockets float above everything within the current view/bucket; (4) Archive per card with a confirm dialog + a "Show Archived" toggle listing archived dockets with Unarchive. Refactored the docket fetch into fetchDockets(archived) so active and archived reuse one query + unread-enrichment. Pin is optimistic with rollback on error; archive/unarchive update local state then refresh.
- app/agent/docket/[id]/page.tsx — Pin and Archive/Unarchive controls in the detail header (next to Back to Dockets), wired to the same agent route; archiving redirects to the dashboard, pin is optimistic with rollback. Added is_flagged/is_archived/archived_at to the docket select + type.

Constraints honored: NO auto-archive anywhere; follow-up cron untouched; no schema changes; existing lead-view tabs, urgency sort, and unread counts unchanged; matched existing agent-dashboard styling (rounded-full pill badges, #E55125 accents, rounded-xl cards).

Verification: docket nm-gate on the branch (typecheck + build in an isolated worktree); reported with code_ready.

Status: implementation complete, pending isolated gate + Reviewer/QA.

### 2026-07-11 - agent-triage review fix (CHANGES_NEEDED -> resolved)

Reviewer blocker: a docket at status=questions_sent whose latest activity is a customer_answer is painted green ("Customer answered — respond or pull research") by getStatusDisplay, but getDocketUrgencyPriority let that case fall through to priority 5 (Working bucket), hiding a fresh answer from the default Needs You chip and sorting it below new leads. Fix: getDocketUrgencyPriority now maps (status questions_sent OR answers_received) + source_type customer_answer to priority 1, so it lands in Needs You and sorts with answered dockets. questions_sent without a customer answer still falls to priority 5 (Working), unchanged. This corrects the bucket and the urgency sort in one place.

Should-fix (done): cleared has a green status stripe but sits in the Cold bucket; the card was already dimmed (opacity-60). Muted the cleared card's stripe to neutral grey so a done docket no longer reads as an active green action. Chips/sort unchanged.

Verification: docket nm-gate re-run on the branch (typecheck + build). Reviewer's other findings were already PASS (route security, no auto-archive, no regressions); brand convention confirmed correct (docket = rounded-lg/white/10, not the marketplace rounded-none law).

## 2026-07-11 - Agent dashboard: group same-person dockets into stacked cards

Summary: one engaged person spawns many dockets (every new search/quote = another), so the dashboard read as e.g. "5 Hot leads" when it was one person (Jordan Warwick). Grouped dockets belonging to the same person into one stacked, expandable card. Pure display-layer change — no schema, no endpoint changes.

Grouping key (lib/dockets/dashboardDisplay.ts, new getDocketGroupKey/groupDocketsForDisplay): customer_id when set, else normalized (trim+lowercase) customer_email; a docket with neither is never grouped (singleton). groupDocketsForDisplay takes the ALREADY-ordered list (filtered + urgency-sorted + pinned-first) and buckets by key preserving first-appearance order, so each group lands at the position of its most-urgent/pinned-first member and members keep the list order — group placement and within-group order fall out of the existing ordering for free.

Files changed:
- lib/dockets/dashboardDisplay.ts — getDocketGroupKey, groupDocketsForDisplay, DocketGroup type.
- app/agent/dashboard/page.tsx — added customer_email to the docket select + type (existing column, not a schema change). Extracted the per-docket card into <DocketCard> and the archived card into <ArchivedDocketCard> (module-level, unchanged UI). New generic <GroupCard>: collapsed by default with a header (customer name + "N dockets" + one group temperature badge [Hot if any member Hot, else Warm if any, else Cold] + summed unread badge + a pinned-star if any member is pinned) and a one-line summary of the MOST URGENT member (its stripe + status line + latest activity) so nothing urgent is hidden; expanded, it renders each member as its full normal card (pins-first then urgency). Only groups with 2+ members in the CURRENT filtered view stack; a single passing member renders as a normal card. Grouping is applied to both the active list (visibleGroups) and the Show-Archived list (archivedGroups).

Invariants held: triage chip counts stay DOCKET counts (unchanged), lead-view composition, Show Archived, urgency sort, pin/archive/unarchive actions all still work from cards inside a group, unread counts unchanged (group header shows the sum). No docket is ever hidden — collapsed groups surface the most-urgent member and expand to all. Matched existing docket styling (rounded-lg/xl, white/10-12 borders, #E55125 accents).

Verification: docket nm-gate on the branch (typecheck + build in an isolated worktree); reported with code_ready.

Status: implementation complete, pending isolated gate + Reviewer/QA.

## 2026-07-11 - Intake spam guardrails (4 layers) — docket endpoints

Cross-repo task (site half in jdm-rush-next). The public intake surface (POST /api/system/quote + /api/system/intake) creates dockets and sends real emails; unchecked spam would clutter the pipeline and burn sender reputation. Added 4 defense layers, FAIL-OPEN everywhere — a guardrail error never blocks a real customer or 500s the endpoint, and genuine repeat interest (Jordan Warwick pattern) is never hard-blocked.

New: lib/intake/guardrails.ts — all logic + the tunable constants in ONE place (INTAKE_GUARDRAILS: IP_HOURLY=5, EMAIL_DAILY_DOCKETS=4, EMAIL_DAILY_WELCOME=2, MIN_FILL_SECONDS=3).

- Layer 1 (honeypot + fill-time): detectHoneypotOrTooFast — a filled company_website honeypot OR submit-minus-render < 3s => SILENT DISCARD (log + return the normal success shape, no docket, no email). Negative elapsed = client clock ahead (skew) => NOT discarded (fail-open on skew).
- Layer 2 (per-IP 5/rolling hour): isIpRateLimited against the new intake_events table => 429 polite JSON. IP via getIntakeClientIp (x-intake-client-ip forwarded by the site proxy, then x-forwarded-for first hop, then x-real-ip). Missing IP or missing table or any query error => skip (fail-open), never 500.
- Layer 3 (per-email 4 new dockets/rolling 24h): countRecentDocketsForEmail on the existing dockets table (normalized email, exact match in JS after an escaped ilike). Beyond 4 => do NOT create a docket; appendNoteToNewestDocketForEmail records the submission on the newest existing docket and returns the normal success shape. Count error => allow (fail-open).
- Layer 4 (welcome-email cap 2/rolling 24h): isUnderWelcomeEmailCap from the existing email_log (recipient_email + email_type in {email_1_customer_welcome, quote_exact_estimate} + sent_at). Beyond cap => docket still created, the customer welcome/quote email send is SKIPPED and logged (server log only — email_log has no skipped marker, no schema bending). Internal marcus/admin notifications are never capped. Check error => send (fail-open).

Endpoints wire the layers in order L1 -> L2 -> L3 -> create docket -> L4. Existing dedup, agreement engine, dashboard, and cron untouched.

SQL (Adam-run-only): supabase/migrations/013_intake_events.sql — intake_events(id, ip, email, endpoint, created_at) + (ip, created_at) index + created_at index + RLS enabled with a service_role policy (self-contained). NOT run by me. Endpoints fail-open until it exists, so deploy order cannot break intake.

Verification: docket nm-gate on the branch (typecheck + build). Reported with code_ready; Adam must run 013 before the change is fully active.

Status: implementation complete, pending isolated gate + Reviewer/QA + Adam SQL run.

### 2026-07-11 - intake-guardrails review fixes (docket) — indistinguishable discard + secret-gated IP

Reviewer CHANGES_NEEDED (1 blocker + 1 security), both resolved:

- BLOCKER (fingerprintable L1 discard): the silent-discard body now carries the SAME key set as a real success on both endpoints. Quote: the L1 check moved to AFTER the real breakdown is computed, so the discard returns the real totalDeliveredCAD plus a synthesized reportToken (randomUUID) — no docket, no lead, no email, no DB writes. The L3 note-append response on quote likewise returns the full success key set (real total + synthesized token; it did capture interest, so the computed quote is honest). Intake: L1 discard returns { success: true, docketId: randomUUID() }.
- SECURITY (spoofable x-intake-client-ip): getIntakeClientIp now trusts the forwarded client IP ONLY when x-intake-proxy-secret matches process.env.INTAKE_PROXY_SECRET. A forwarded header without a valid secret (our own proxy's shared egress) => Layer 2 skipped (return null, fail-open) so proxied users are never collectively 429d. A direct caller (no forwarded header) is keyed on x-real-ip, never x-forwarded-for.

New env INTAKE_PROXY_SECRET documented in .env.example (repo gitignores .env*, so .env.example is opted in via a !.env.example negation). Re-gated.

### 2026-07-11 - intake-guardrails re-review SHOULD-FIX — three-state IP trust close

Reviewer re-review: everything APPROVED, blocker closed; one residual SHOULD-FIX. Previously, when INTAKE_PROXY_SECRET was set but a request carried a junk x-intake-client-ip without a valid secret, getIntakeClientIp returned null and skipped L2 — so once the secret was live a direct attacker could disable L2 for themselves by sending any forwarded IP. Closed with a three-state resolution: (1) secret env UNSET + forwarded header present => null (bootstrap fail-open, unchanged); (2) secret SET + header secret VALID => trust the forwarded IP; (3) secret SET + header secret INVALID/MISSING while a forwarded header is present => IGNORE the forwarded header and key L2 on the direct caller's x-real-ip (a direct attacker can no longer opt out), plus a loud server warning (logs header presence only, no PII/secret) since it is an attack probe or a proxy misconfig. Accepted trade documented in-code: mismatched secrets across our own two apps would key legit proxied traffic on the shared egress IP and could collectively 429 at volume — detectable via the warning, verified live at deploy. Docket-only change; site unchanged. Re-gated.

## 2026-07-12 - Agent dashboard funnel split: working leads vs quote pool

Adam's strategy call: the agent dashboard mixed two funnels. Exact-quote leads with no engagement are a nurture audience (already served by the live nurture engine), not working leads. The default dashboard now shows only the sales funnel; unengaged quote leads collapse into a quieter Quote Pool band with automatic behavior-based promotion. Display/classification only — no schema, endpoints, cron, or nurture changes.

Classification (lib/dockets/dashboardDisplay.ts):
- New isWorkingLead(docket): working if ANY of customer_id set, lead_source === "find_my_jdm", is_flagged, status !== "new", or hasCustomerEngagement (any answered marcus_question or any customer_question). Everything else = quote pool.
- Factored hasCustomerEngagement out of getDocketTemperature (the Warm signal) so temperature and working-lead classification share one definition (getDocketTemperature refactored to call it — behavior identical).

Dashboard (app/agent/dashboard/page.tsx):
- DEFAULT view = working leads only. Split active dockets into workingDockets / poolDockets by isWorkingLead. Triage chips + counts, temperature badges, person-grouping, pins, Show Archived all operate on the working set exactly as before.
- Removed the lead-view tab row entirely (All/Garage/Quote/Find) — redundant under the split; Adam asked for decluttering.
- New QuotePoolBand below the working list: a single collapsed, visually quieter band — "Quote Pool — N leads · X became accounts · Y this month" (N = pool size; X = quote-origin non-find-my-jdm dockets with customer_id = conversions; Y = pool dockets created in the last 30 days), all client-side from loaded data. Collapsed on every load (unpersisted state). Expanded, it renders pool dockets with the SAME DocketCard + groupDocketsForDisplay grouping; pin/archive work from pool cards.
- PROMOTION is automatic + computed: pinning/replying/status-change/account-claim flips isWorkingLead, so the docket moves into the working list on the next computation (a pin from a pool card promotes it live via the optimistic state update). No stored state, no migration.
- Partition preserved: working + pool cover every active docket; archived stays its own view; pool expand shows everything in it — no docket is unreachable.

Verification: docket nm-gate on the branch (typecheck + build). Reported with code_ready.

Status: implementation complete, pending isolated gate + Reviewer/QA.

## 2026-07-12 - Stage 2.5 Purchase Close-Out gate + sold_in_delivery status

First real customer (Dennis) signed AND paid, but the roadmap's Stage 2.5 gate UI was never built. Built the two-part close-out gate and the new sold_in_delivery status, wired across every status map (agent + customer + admin) so nothing renders raw snake_case. No schema changes (agreement_signed + deposit_paid columns already exist; status is a text column). Task A of the purchase-closeout chain (B=vault invoices, C=delivery tracking not built here).

Agent close-out gate (app/agent/docket/[id]/page.tsx):
- New "Purchase Close-Out" section, visible once status is decision_made or later (isStatusAtOrAfter, with sold_in_delivery added to STATUS_ORDER after decision_made). Two indicators — Agreement signed (from agreement_signed) and Deposit paid (from deposit_paid) — each showing Done/Pending.
- "Mark Deposit Paid" with an undo ("Unmark Deposit Paid") via the existing agent PATCH route (app/api/agent/docket/[id]/route.ts) — whitelist extended with ONLY deposit_paid (kept the strict explicit-key discipline). deposit_paid added to the detail Docket type + select.
- "Move to Delivery" renders only when both gates are green; posts to a NEW dedicated endpoint app/api/agent/move-to-delivery/route.ts (mirrors the /api/agent/proceed pattern: requireAdminOrAgent, sets status=sold_in_delivery, inserts docket_status_history changed_by=agent) with a SERVER-SIDE re-check that both booleans are true (409 otherwise) so the transition can't be forced past the UI. Status changes stay out of the PATCH whitelist per the brief.

New sold_in_delivery status added everywhere it renders:
- lib/dockets/dashboardDisplay.ts: STATUS_LABELS ("In Delivery"), STATUS_LINE_CONTENT (distinct "🚚 Purchase complete — in delivery"), PROGRESS_STAGE_INDEX_BY_STATUS (index 5, reuses the final pipeline dot — no new visual stage, so the 6-col grid + all stage-count constants are untouched), CURRENT_STAGE_STYLES (sky), STATUS_STRIPE_COLORS (#38bdf8), and getDocketUrgencyPriority -> priority 5 = Working bucket (distinct "In delivery" line). NOT added to DIMMED_STATUS_SET or CLOSED_STATUS_PRIORITY (it is a live positive state).
- app/agent/dashboard/page.tsx + app/admin/dashboard/AdminDashboardClient.tsx (formatStatus switch) + lib/dockets/activityFeed.ts (STATUS_LABELS): label maps updated so no raw snake_case leaks.
- Customer side (positive wording): lib/customer/homeBaseStatusCopy.ts ("PURCHASE COMPLETE / Your JDM is on its way"), lib/customer/dashboard.ts getCardStatus (explicit "Purchase complete — moving to delivery" branch), app/report/[token]/ReportClient.tsx (recommendation gate now also passes sold_in_delivery).

Follow-up cron safety (CRITICAL): app/api/cron/follow-up/route.ts now cancels/skips any sequence for a sold_in_delivery docket AND for any docket with agreement_signed=true (a committed customer is never auto-sequenced), on top of the existing archived/cleared/lost skips. agreement_signed added to the cron docket select + DocketRow type.

Triage: sold_in_delivery is a working lead (status past new) and buckets as Working with the distinct "In delivery" status line; chip partition stays exact.

Verification: docket nm-gate on the branch (typecheck + build). Reported with code_ready.

Status: implementation complete, pending isolated gate + Reviewer/QA.

### 2026-07-12 - purchase-closeout review fix (blocker + 4 should-fixes)

Reviewer bounced chain A (full-auto discipline held). Blocker + 4 cheap should-fixes, all in one commit:
- BLOCKER: app/api/admin/dockets/[id]/customer-info/route.ts LOCKED_DESTINATION_STATUSES now includes sold_in_delivery, so destination edits stay frozen through delivery (they were briefly un-freezing after decision_made and re-freezing at cleared).
- (1) app/api/admin/remind/[id]/route.ts: a sold_in_delivery reminder branch (kind "delivery") with delivery-appropriate copy instead of the generic reply fallback.
- (2) detail page showCloseOut now renders only for decision_made / sold_in_delivery / cleared (not lost/paused/unresponsive, which isStatusAtOrAfter had been letting through).
- (3) detail page: the deposit Mark/Unmark toggle is disabled once status is sold_in_delivery (gate satisfied — frozen).
- (4) app/api/agent/move-to-delivery: an already-sold docket now returns 409 (double-submit guard) instead of a success that could race a duplicate history row.
Re-gated.

### 2026-07-12 - purchase-closeout review fix #2 (compare-and-set transition)

Reviewer re-review: 4 of 5 prior fixes closed; 1 NEW blocker from the showCloseOut narrowing — a cleared docket with both gates green still rendered the active Move to Delivery button, and the endpoint had no source-status guard, so clicking (or a direct API call on any gates-green status like lost/paused) could move it to sold_in_delivery — a backwards transition with no way back. Fixed atomically:
- app/api/agent/move-to-delivery: the transition is now a COMPARE-AND-SET — update status to sold_in_delivery WHERE id AND status='decision_made' AND agreement_signed AND deposit_paid, then branch on affected rows. Zero rows => 409 with NO history write (wrong source status, gate not green, already sold, or concurrent loser); the docket_status_history row is written only after a confirmed 1-row update. So only decision_made can transition, cleared/lost/paused are rejected server-side, and two concurrent submits can never double-write history (closes the earlier double-submit nit in the same move).
- Detail page: Move to Delivery button now renders only for decision_made + both gates green (canMoveToDelivery); on cleared the close-out shows a read-only completed summary (gates as done, "✅ Purchase complete", no action button, no deposit toggle); on sold_in_delivery the frozen in-delivery state stays.
Re-gated. B and C restacked onto the new A head.
## 2026-07-12 - chain B: docket_invoices ledger (agent + customer) [stacked on A]

Invoice ledger for dockets. No prerequisite migration (fail-open). Stacked on feature/purchase-closeout (rebased onto A head 1c4592f after the A review fix).

Data: supabase/migrations/014_docket_invoices.sql (Adam-run-only) — docket_invoices (id, docket_id FK cascade, invoice_type check deposit/balance/transport/other, label, amount_cad nullable, status check unpaid/paid/void default unpaid, issued_at, paid_at, file_path, timestamps), index (docket_id, created_at), RLS: service_role ALL + authenticated customer SELECT own via auth.uid->customers->dockets EXISTS (mirrors migration 009). Self-contained, idempotent.

Storage/D4: lib/invoices/storage.ts uploadInvoiceDocument -> customer-documents bucket, path <docketId>/invoices/<uuid>.<ext> (UUID names), PDF/image + 15MB fail-closed validation; reuses createLicenseSignedUrl + logDocumentAccess (document_access_log). isMissingInvoicesTable() drives fail-open. lib/invoices/types.ts = client-safe vocabulary/formatters.

Agent API (requireAdminOrAgent, service-role, strict whitelist):
- GET/POST /api/agent/invoices (list by ?docketId / create multipart w/ optional file; enabled:false when table absent).
- PATCH /api/agent/invoices/[id] (status only: unpaid/paid/void; marking a DEPOSIT invoice paid also sets dockets.deposit_paid=true and returns depositSynced; unmark never auto-clears the gate).
- GET /api/agent/invoices/[id]/file (signed URL + access log).
Customer: GET /api/customer/invoices/[id]/file (RLS ownership, void hidden, signed URL + access log).

UI: app/agent/docket/[id]/InvoiceLedger.tsx (client component mounted in the Purchase Close-Out area; list + Add Invoice form + Mark Paid/Unpaid/Void + View PDF; quiet not-enabled state; deposit-sync hint). app/account/imports/[id]/invoices/page.tsx now renders the real list (label/amount/status/paid date/Download signed-URL) via getDocketInvoicesForCustomer (RLS-scoped, fail-open, void hidden); empty state graceful.

Constraints: no quote/intake/nurture/cron changes; page never 500s if 014 unrun.

Status: B implementation complete; verified with nm-gate --quick (silent per single-track state protocol — formal start_impl/code_ready emits after A closes). Migration 014 is a deliverable for Adam (bundle with chain C SQL).

## 2026-07-12 - chain C: delivery tracking (shipments + stage history) [stacked on B]

Phase 3 (Stages 3.1 + 3.2) per the roadmap. Manual-first (D9), no automation/MarineTraffic scraping. Stacked on feature/vault-invoices (restacked onto A head 876192c after the A #2 fix). Fail-open on missing tables everywhere; no email this chain (roadmap 3.x has none).

Data: supabase/migrations/015_shipments.sql (Adam-run-only, bundle with 014) — shipments (roadmap shape: vessel/voyage/BL/container/ports/ETD-ETA estimated+actual, current_stage default pre-shipment, stage_updated_at, customer_visible_notes, internal_notes, marine_traffic_url) + UNIQUE(docket_id) (one per docket, also DB-level Move-to-Delivery idempotency) + shipment_stage_history (old->new/who/when/notes). RLS: service_role ALL; customer SELECT own (mirror-009 EXISTS); admin_agent read-all (profiles id=auth.uid). COLUMN SEPARATION: RLS is row-level only, so authenticated is GRANTed SELECT on every column EXCEPT internal_notes — internal notes are unreadable by customers even via a direct query. History table = service_role only. Self-contained/idempotent/SQL-editor-safe.

lib/shipments/stages.ts (client-safe 10-stage sequence pre-shipment..delivered + forward-only helpers). lib/shipments/server.ts (customer vs agent column lists, editable whitelist, isMissingShipmentsTable fail-open).

Move-to-Delivery wiring (app/api/agent/move-to-delivery): after the compare-and-set status transition, ALSO auto-creates the shipment row (current_stage pre-shipment) FAIL-OPEN + idempotent (checks existing + UNIQUE index + duplicate swallow); a missing shipments table or any error is logged and never blocks the transition A already ships.

Agent API (requireAdminOrAgent/getCurrentUserRole, service-role, strict whitelist): GET /api/agent/shipments?docketId (shipment + history; enabled:false when table absent); PATCH /api/agent/shipments/[id] (edit whitelisted fields only, never current_stage; marine_traffic_url http-validated); POST /api/agent/shipments/[id]/advance (FORWARD-ONLY guard via stage index + compare-and-set on current_stage so concurrent advances are safe; writes shipment_stage_history with agent email + optional customer-visible note).

UI: app/agent/docket/[id]/ShipmentPanel.tsx (mounted for sold_in_delivery): current stage + progress, forward-only advance dropdown (only later stages) + confirm + note, editable fields incl. separate customer-visible vs internal notes, stage history list. Customer app/account/imports/[id]/vehicle now renders a Delivery Tracking section: stage label + progress bar, vessel/voyage/ports/ETD/ETA, customer_visible_notes, MarineTraffic link — via getShipmentForCustomer which selects CUSTOMER-VISIBLE columns only (internal_notes never in the query; column-grant also blocks it). Graceful when no shipment / table absent.

Status: C implementation complete; verified nm-gate --quick (silent per single-track protocol). Formal start_impl/code_ready + full gate after B closes. Migration 015 is a deliverable (bundle 014+015 into one Adam paste). No intake/nurture/cron/quote changes.

## 2026-07-12 - Invoice external links (QuickBooks) alongside PDF uploads

Adam wants QuickBooks Online invoice links ON invoices, alongside (not replacing) the optional PDF upload. Small additive change off docket main.

- supabase/migrations/016_invoice_external_url.sql (Adam-run-only, running NOW before merge): ALTER TABLE docket_invoices ADD COLUMN IF NOT EXISTS external_url text. Customer-visible by design (docket_invoices already grants row SELECT to the owning customer — no RLS change). Queries stay resilient (added to selects; column present at merge).
- Agent Add Invoice form: optional "QuickBooks / invoice link" field (type=url), validated http/https server-side like the marine URL, stored in external_url. Also editable on an existing invoice via the status/edit route: PATCH /api/agent/invoices/[id] now accepts status AND/OR external_url (strict whitelist: only those two; http/https validation; empty clears; at least one required). The status/deposit-sync path is unchanged.
- Agent ledger (InvoiceLedger): renders a "View invoice" link when external_url is set (alongside "View PDF" when a file exists), plus a per-row inline Add link / Edit link editor (input + Save/Cancel) that PATCHes external_url.
- Customer Invoices page: renders "View invoice" opening external_url in a new tab (target _blank, rel="noopener noreferrer") when set, alongside the Download link. external_url added to CustomerInvoice select/type.
- PDF upload path unchanged and still optional.

Verification: full docket nm-gate (typecheck + build). Reported with code_ready.

Status: implementation complete, pending isolated gate + Reviewer/QA.

## 2026-07-14 - SMS visibility: sms_log + send/delivery telemetry + status webhook

Closed the SMS visibility gap — SMS was fire-and-forget console.log only; now every send + async delivery outcome is recorded and surfaced like email. No SQL prerequisite (fail-open).

- supabase/migrations/017_sms_log.sql (Adam-run-only, DELIVERABLE): sms_log (docket_id nullable ON DELETE SET NULL, sms_type, to_last4 only [PII-min], body, twilio_sid, status check queued/sent/delivered/undelivered/failed/send_error, error_code/message, timestamps), indexes (docket_id,created_at)+(twilio_sid). RLS: service_role ALL + admin/agent SELECT; NO customer policy (internal-only, customers never see SMS).
- lib/sms.ts: sendSMS(to, body, { docketId, smsType }) now logs its outcome on EVERY path via a fail-open logSms (credentials-missing/empty/un-normalizable -> send_error; Twilio create -> sent/queued + twilio_sid; create throws e.g. 21408 geo -> failed + error_code/message). A statusCallback to the new webhook is registered so async carrier failures (30034-type) update the row later. Logging never throws into the caller; missing table -> console.log as before.
- app/api/agent/send-questions/route.ts: the fire-and-forget send is now awaited inside try/catch with { docketId, smsType: 'questions_sent' } — an SMS/log hiccup never fails the questions email (primary channel). Existing !devMode + phone guard kept.
- app/api/webhooks/twilio/sms-status/route.ts (new, PUBLIC): mandatory Twilio signature validation (Twilio.validateRequest with TWILIO_AUTH_TOKEN + exact getAppBaseUrl() URL + form params) -> 403 on invalid/unsigned. Valid -> update sms_log WHERE twilio_sid = MessageSid to the delivery status + error_code. Unknown SID = 200 no-op; always 200 so Twilio never retry-storms.
- Dashboard visibility: sms_log loaded per docket as a SEPARATE fail-open query (not nested in the docket select, so a missing table can't break the load). getLatestActivity (dashboardDisplay) gains an 'agent_sms' source with "📱 SMS sent" / "📱 SMS FAILED — ..." and a tone:'failure' flag; the dashboard card renders a failed SMS latest-activity in red. Detail page: a new "SMS Notifications" section lists each send (type, last4, status, timestamp, error) with FAILED rows red-bordered/red-text. sms_log is NEVER exposed to the customer portal.

Verification: full docket nm-gate (typecheck + build). Reported with code_ready.

Status: implementation complete, pending isolated gate + Reviewer/QA + Adam SQL run (017).

### 2026-07-14 - sms-visibility NIT-1: normalize Twilio webhook status

Reviewer APPROVED, one pre-merge nit. The webhook wrote MessageStatus raw, so Twilio's intermediate statuses (accepted/sending/scheduled/read) hit the sms_log status CHECK and were logged+skipped. Fixed: the webhook now normalizes the incoming status BEFORE the update — accepted/sending/scheduled -> 'sent'; queued/sent/delivered/undelivered/failed pass through; anything else unknown (e.g. 'read') is ignored silently (200, no write, no warning). Everything else unchanged.

## 2026-07-14 - hygiene-cleanup (docket): consolidated review nits, no behavior change

Consolidated non-blocking findings from the last week's reviews. NO behavior changes beyond the listed items.

1. Invoice upload orphan guard (app/api/agent/invoices/route.ts POST): validate docketId is a UUID AND the docket exists (404) BEFORE the storage upload, so an invalid/missing docketId can no longer strand an orphaned PDF (the FK insert used to fail post-upload). supabase client hoisted for the check; later duplicate declaration removed.
2. Migration 018 (Adam-run-only DELIVERABLE, supabase/migrations/018_hygiene_rls.sql) — DEFENSE-IN-DEPTH, nothing depends on it: docket_invoices customer SELECT policy recreated with AND status <> 'void'; explicit REVOKE ALL FROM anon on shipments/shipment_stage_history/docket_invoices/intake_events/sms_log. Idempotent, SQL-editor-safe.
3. Narrowed the missing-table detectors (isMissingInvoicesTable, isMissingShipmentsTable): now match the Postgres undefined_table code (42P01) or PostgREST schema-cache miss (PGRST205) scoped to the specific table name, or the exact relation-does-not-exist / not-in-schema-cache message for that table — so an unrelated error can no longer masquerade as fail-open.
4. Funnel-split metric + dead code: Quote Pool conversions now counts lead_source === 'exact_quote' with customer_id (was non-find_my_jdm, which over-counted legacy). Removed the one verified-dead leadSource export (type LeadSource). VERIFIED the other leadSource exports are still referenced (admin dashboard uses countLeadViews/isInLeadView/LEAD_VIEWS/getLeadSourceLabel/LeadView; getLeadOrigin/LeadOrigin/LeadSourceDocket/MarketableLeadView are used internally) — the agent tab-row removal did not orphan them, so kept.
5. intake_events retention: the follow-up cron (app/api/cron/follow-up) now prunes intake_events older than 7 days as a fail-open try/catch step (logs count pruned) before returning. No new cron infra, no schema change.
6. Link-rel normalization: agent ledger View-invoice link rel is now noopener noreferrer (matches the customer side).

Verification: full docket nm-gate (typecheck + build). Reported with code_ready.

Status: implementation complete, pending isolated gate + Reviewer/QA + Adam SQL run (018, defense-in-depth only).
