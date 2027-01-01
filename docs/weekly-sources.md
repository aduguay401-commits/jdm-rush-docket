# Weekly Matches inventory sources

January 1, 2027 · local Docket build and private collector installed on the Tokyo host. No production routing, website scraper, Tokyo bot or Rush relay changes.

**Controlled live check, January 1.** Read [the results](weekly-live-check-2027-01-01.md) before rollout. Supplier searches worked in a limited sample. The expanded Skyline sample produced screened images for eleven of twenty cars. The [Tokyo capacity and backup checks](weekly-live-check-2027-01-01.md#tokyo-installation) passed. Keep activation off pending broader visual checks, signed-in verification on the deployment and separate approval.

## Settings

The default for a new release is ASNET only, including when WEEKLY_INVENTORY_MODE is absent. Set the desired value explicitly in Docket and the external worker before release. Changing a deployment setting may require restarting or redeploying that component. No inventory setting enables customer transport.

| WEEKLY_INVENTORY_MODE | Search | Required private connection |
| --- | --- | --- |
| asnet | Existing Tokyo One Price relay | WEEKLY_ASNET_URL and WEEKLY_ASNET_KEY |
| automatic | Try Tokyo first for every new search. Switch once on upstream search failure. | Tokyo and targeted |
| beforward | Targeted queries only | WEEKLY_TARGET_URL and WEEKLY_TARGET_KEY |
| combined | Require both live providers for strict delivery, merge and rank | Tokyo and targeted |
| catalog | Compatibility with the previous dual-source export and 72-hour guard | Tokyo, WEEKLY_STOCK_URL and WEEKLY_PHOTO_ORIGINS |

Only catalog uses the old 500-row minimum, catalog freshness check, expiry panel or scheduled stock alerts. Leave the Wednesday timer off. On-demand mode ignores the catalog even when the old settings are present. All modes preserve age, destination, estimate, consent, suppression, ownership, repeat suppression, photo and delivery checks.

## Automatic behavior

- Search the existing relay with make, model, year limit and One Price criteria. The initial pass requests one page. The second pass requests an uncached recheck of up to two pages. A valid empty result or no eligible vehicles is a successful search. Neither triggers a backup query.
- Network failures, timeouts, upstream busy or server errors, HTTP 206, 408 or 429, incomplete replies and unverifiable strict inventory results can invoke the private backup. A refusal such as a direct 401 or 403, missing configuration, invalid destination, exchange-rate problem, photo failure, human intervention or mail issue cannot invoke it. The relay may map an upstream failure to 502. Inspect the relay privately when diagnosing repeated switches.
- If either primary pass fails, discard that search's primary candidates and repeat both passes on the backup. Require a verified match before proceeding on backup. Empty, stale, ambiguous or unavailable backup results hold the affected trial or digest. No delivery is claimed and no free edition is counted. The existing lease counts an attempt and repeated failures can put a trial in review after three attempts. Never retry uncertain email transport automatically.
- The next search starts with Tokyo again. Queries in one Premium digest share a verified pair when retrieval inputs match. Each brief still ranks separately. A reply in automatic mode rechecks the provider of the selected vehicle. An unconfirmed reference remains unconfirmed. A human takeover continues to pause automated delivery.
- The backup only receives the make, model, year boundary and refresh flag. Docket verifies the reference on each private photo and permits two alternate angles from the same stock listing. See the screening rules below. The staff panel is Adam-only and reports configured mode and queue timing. It never triggers an on-demand lookup or claims the provider is healthy.
- Optional WEEKLY_SEARCH_METRICS_ENABLED=true emits aggregate server diagnostics for lookup duration, empty, failed or successful results and illustrated shortlist counts. It omits customer identifiers, search criteria, source URLs and raw errors. Use these signals to evaluate backup frequency and photo coverage. No automatic traffic is generated for monitoring.

## Photo handling

The [external worker](weekly-worker.md) normalizes pixels and strips metadata, removes the bottom eight percent of private stock images, checks both feeds for taller footer boundaries and screens for plates and lettering. It covers the plate frame and small text regions and scans the final encoding again. It allows one more correction for small disjoint labels while preserving the original total area limit. Broad signs, areas over five percent of the frame, residual text, invalid files and failed checks cause that angle to be skipped. The next angle or ranked vehicle can fill the slot. If eligible matches exist but none can be illustrated, hold the message without counting an edition. Photo rejection never switches inventory sources.

The private Premium gallery column holds the photo location, approved rectangles and a fingerprint of the resulting bytes bound to the vehicle. Only the authenticated recipient can retrieve an accepted presentation. A missing record, legacy raw URL, prior version 1 review, changed presentation or different encoder output gives a 404. Version 2 requires plate screening. Verify the web and worker builds reproduce identical bytes. No database migration is needed. A detector can miss graphics or obscure vehicle details. Review a larger sample before release.

## Colour review

Free and Premium delivery compare returning vehicles across both inventory passes. A confirmed colour disagreement prevents a match. An otherwise empty result with a conflicting returning vehicle holds the edition for review. A legitimate empty search retains the existing behaviour.

The worker checks the oriented, cropped photo before masking. It looks for a strong red, green or blue channel over more than half the samples in at least two of three central bands. This is a conservative rejection rule for simple red, green, blue and neutral paint labels. It never assigns a colour. After a conflict, selection skips that car entirely and can use the next ranked listing. The gallery repeats this check. Relighting, an interior view, or a bright background can falsely exclude a car. Many incorrect colours will not produce this signal.

Manually confirmed discrepancies belong in the server-only reviewHolds set in lib/nurture/weeklyColour.ts. Each entry is SHA-256 of the source, a colon and the trimmed lower-case supplier reference. The hold applies when an alias in the match identifies the same listing. Record the reason, verify the listing and current photos with staff, then remove the entry in a reviewed release. Keep supplier references and image URLs out of customer text, browser markup and logs.

January 1 evidence. The earlier local authenticated rehearsal used two disposable Supabase accounts. Five approved photos matched the email bytes and the second customer and anonymous browser could not access them. The follow-up used one targeted eight-car lookup, then replayed the captured data locally for both passes with a fixture FX rate. Only the disputed white-labelled Supra triggered the colour check on the eight lead images. With the hold and privacy screening, three free and four Premium photos passed and every Premium replay matched its attachment. Browser previews use sample references. The check did not exercise production delivery or establish current prices.

## Rollout and rollback

1. Review Docket and companion stock changes through 797729b. Release separately from activating delivery. Start with asnet and leave the targeted service off. Run the offline preflight with the intended settings and verify the existing Tokyo connection with a controlled two-pass search and no email. Check the JPY price, delivered amount, eligibility and embedded photo manually.
2. The approved Tokyo service is installed. Use the companion deploy/weekly-japan/README.md for maintenance. Use HTTPS with the exact path /weekly/targeted-search and a separate server key of at least 32 random characters. Never expose the scraper dashboard or proxy arbitrary addresses. Test a mapped model and an allowed keyword search. The collector reads a single scoped page and at most eight vehicle detail pages per pass. Two live eight-detail passes completed locally in 56 and 57 seconds. The temporary hosted route passed both filters. The Tokyo installation subsequently passed an overlapping live check. The [Superman preview worker](weekly-live-check-2027-01-01.md#worker-and-pilot) passed reconnection and two live passes. Verify the production service identity and reply path separately.
3. Use a single external worker for automatic mode. A late primary timeout followed by two targeted passes and photo downloads can exceed the 300-second Vercel route window. Keep the worker and customer delivery disabled during rehearsal. Before activating either, confirm host access, timeouts, lease headroom, inbound routing and takeover handling. Confirm an injected primary timeout restarts verification, an empty primary result stays empty and a failed backup cannot consume an edition. Do not interrupt the working Tokyo service to simulate failure.
4. After the backup is validated select automatic on both components. To roll back select asnet again before retiring the targeted endpoint. To stop customer delivery use the existing delivery and worker controls independently. Billing and Premium activation remain separate.

## Verification

772 Docket tests, 16 release configuration checks, isolated SQL checks, type checking, production build and lint passed. Lint reported six pre-existing warnings. Loopback Chromium covered the Adam and agent views in both catalog and on-demand modes at 390 and 1280 pixels. The companion scraper passed 79 weekly and failsafe tests. A synthetic 503 exercised the Python handler's output through the Docket shortlist with a private embedded photo. No production settings, provider accounts or customer records changed.
