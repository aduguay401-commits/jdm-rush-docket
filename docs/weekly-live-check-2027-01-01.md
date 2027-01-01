# Weekly Matches controlled live searches

January 1, 2027 · Internal · No customer delivery

**Search and pricing checks passed for this sample. Image privacy blocks customer launch.** Existing Tokyo relay access worked. Superman ran the targeted collector directly, with no service installation. No full catalog refresh, publication, delivery worker, customer record, SMTP, billing or production configuration change was involved.

## Live observations

A synthetic Toyota Chaser search used Winnipeg and the normal eligibility cutoff. Tokyo performed one initial page and a forced two-page recheck. BeForward was limited to two vehicle details per pass. A Toyota Supra search exercised the keyword path independently.

| Provider and model | First pass | Live recheck | Results after Docket processing |
| --- | --- | --- | --- |
| ASNET Chaser | 50 rows in 40.60 s | 67 rows in 38.86 s | 42 initial listings and 56 on recheck. All 42 repeated at the same estimated delivered price. Three illustrated matches. |
| BeForward Chaser | The first page took 5.43 s. After the local correction two details took 3.09 s and 2.28 s plus pacing. | Two in 18.24 s | Both vehicle references and prices repeated. Two illustrated matches. |
| BeForward Supra | Two in 16.65 s | Two in 16.94 s | Both vehicle references and prices repeated. Two illustrated matches. |

The initial Chaser page had 88 vehicles plus three nonvehicle rows. Companion commit 03dc8ac excludes the login banner and two empty rows while retaining checks for inconsistent counts and malformed vehicle links. All 72 scraper weekly and failsafe tests passed.

The Docket shortlist used the captured supplier responses at the recorded recheck time and the December 31 Bank of Canada JPY/CAD observation of 0.008870. Chaser estimates from Tokyo were CAD 24,339, 28,946 and 22,432. The two BeForward Chaser estimates were CAD 15,489 each. These are internal calculator checks, not quotes or confirmation a seller can still supply the car. Two high-mileage cars with the same price had distinct references and different mileages.

Automatic fallback was exercised by injecting a local HTTP 503 against the captured workflow and using the two real BeForward responses. The working Tokyo service was never interrupted. This did not exercise a deployed targeted HTTPS endpoint, production capacity, the full eight-car bound or email transport.

## Privacy result and next check

Seven live images returned HTTP 200 and decoded as 640 by 480 JPEGs. Local draft rendering passed neutral filename, reference, body, source URL and metadata checks. Visual inspection found a supplier name and stock reference inside all four BeForward photos. Inspection of an actual re-encoded attachment confirmed the label remained. No ASNET watermark was apparent on its three samples, but dealer plates or signage were visible on some. The website's display overlay does not travel with an image attachment.

Keep delivery and backup activation off. Check the actual visible content on the free and paid attachments and Premium gallery. Use only images that protect supplier and dealer identities. Prefer a clean alternate and withhold a listing if no safe photo is available. Rehearse failure and recovery with customer transport disabled before enabling automatic routing. Keep human takeover and suppression controls intact. Raw supplier responses, identifiers and images are omitted from the project.

## Follow-up photo screening and outage rehearsal

January 1, 2027. Local branches only. The earlier illustrated counts above were recorded before screening and cannot predict customer coverage.

The follow-up used a single Tokyo Chaser page and two Chasers and two Supras from the bounded collector. Six Tokyo images and three images for each of four stock cars gave eighteen angles across ten cars. The final local detector accepted one Tokyo Chaser, one stock Chaser and one stock Supra. Fifteen angles were withheld. Visual inspection of the three final attachments found no visible supplier details. All three gallery replays matched the reviewed attachment bytes. Early settings mistakenly covered a wheel and missed a distant mark on another photo. The final settings withheld those examples. Low coverage and possible missed logos remain launch concerns.

A temporary loopback HTTPS server ran the actual targeted handler using captured Supra results with the supplier lookup replaced. Docket simulated a Tokyo 503 for each of two searches, ran a first request and forced recheck for each, and rendered one free and one Premium draft. The same third angle passed for both. The signed-in gallery image routine reproduced it byte for byte. Neither draft included a provider name, URL or stock reference. A recovered empty primary search made no backup calls. The authenticated gallery route was separately tested with synthetic ownership and a replaced file. There was no live login or provider send in this rehearsal.

Before customer activation, check a wider range of visible plates, logos, signs and clean photos. Inspect the final attachments and authorized gallery on the intended hosts. Measure how often a verified search can furnish enough distinct usable photos, how long a full pass takes, and whether repeated holds are manageable. Verify the private hosted path and capacity separately. Keep customer delivery disabled in the meantime.

## Expanded Nissan Skyline sample and private route check

January 1, 2027. The first page of the existing Tokyo relay returned 50 rows in 36.18 seconds. We sampled the first twelve thumbnails at gallery resolution. On Superman, the private collector made two live passes over the bounded eight-car selection using a temporary HTTPS listener restricted to loopback. The first pass took 56.21 seconds. The forced recheck took 56.71 seconds. All eight rows were identical, including prices and photo locations. The backup alone took about 113 seconds for both passes. Each pass fit the 90-second client timeout in this sample. There was no catalog refresh.

We inspected 36 photos for 20 cars. The first screening version accepted two Tokyo and eleven stock photos. Two accepted stock photos showed dealer plates. Another showed part of a dealer banner. Large masks also obscured wheels. These defects invalidate the original pass count as a privacy measure.

| Source | Cars sampled | Photos checked | Revised photos accepted | Cars with an accepted angle |
| --- | ---: | ---: | ---: | ---: |
| Tokyo | 12 | 12 | 5 | 5 |
| Targeted stock | 8 | 24 | 8 | 6 |

The revised version used a separate plate detector, recognised taller banners at the lower edge and withheld ambiguous wheel regions. A bounded second masking pass can cover newly visible small labels. Review of all thirteen final images found no readable seller names or stock references. Some angles show interiors or details and some masks cover small vehicle badges. This is a tuning sample. Test additional unseen models and angles before customer use. The earlier 18 images were a different sample and do not support a direct percentage comparison.

The local HTTPS outage rehearsal used the two captured Skyline responses and simulated primary failures. The free draft had three matches and the Premium draft had five. Every attachment matched a reviewed image. All five Premium gallery replays were byte-identical. A subsequent empty primary reply stopped fallback. Real transport, production capacity and a logged-in hosted gallery remain untested.

**Hosted check remains blocked.** The Rush Caddy configuration has no targeted search route. An unauthenticated POST with an empty object to the expected path on the existing Rush domain returned 404. No separate configured backup address was found. A live hosted check requires a provisioned private endpoint and separate key. No production service was installed, activated or reconfigured.
