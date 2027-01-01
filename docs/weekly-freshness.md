# Weekly Matches inventory readiness

**January 1 update.** This document applies only to the legacy catalog mode. Use [on-demand inventory](weekly-sources.md) for the current plan. Leave the Wednesday timer off.

December 31, 2026 · local implementation, awaiting release and activation

The Wednesday timer is separate from delivery. Installing the inventory code does not enable the timer, campaigns, customer transport, billing or workers. Releasing Docket introduces an automatic safety check on any already enabled trial path. The optional stock warning switch defaults off.

## How it works

1. The companion inventory change 37b99a4 includes deploy/weekly-refresh.md and an opt-in Superman timer. Wednesday at 6 p.m. Winnipeg time leaves 39 hours before Friday at 9 a.m. A feed already covering Friday through 10 a.m. avoids a redundant launch. Otherwise the timer joins or launches a single dashboard crawl, then verifies the published export. Staging promotion remains separate.
2. The stock check requires a dedicated HTTPS WEEKLY_STOCK_URL ending in /weekly/inventory.json. A public catalog, redirect, partial response, malformed row, duplicate reference, missing timestamp or fewer than 500 usable listings blocks readiness. Expiry is 72 hours from the earlier of Last-Modified and the oldest listing observation. Uploading old rows again does not renew them.
3. Before leasing a due trial, the worker checks the feed. If unavailable or stale, the queue stays due and no lease, attempt or free edition is spent on that check. The next normal worker pass can resume after recovery. The inventoryHeld flag identifies a hold. The two existing strict inventory passes and all consent, suppression and human takeover checks still apply. A failure during an already leased search still follows the existing retry safeguards.
4. Adam can open Lead Nurturing for an aggregate count, age, expiry, delivery configuration and earliest active trial due time, including retry delays. The panel checks on opening, returning to the tab and every five visible minutes. Delivery configuration does not prove that a worker is running. UTC timestamps and countdowns prevent browser timezone differences from changing the displayed queue time. The recurring target remains Friday 9 a.m. Winnipeg time. The first search can be due immediately.
5. A Wednesday evening observation expires Saturday evening. A first search or retry due after expiry waits for the next usable feed. Additional crawls require a separate scheduling decision. Never extend timestamps or issue a no-results email to clear a hold.

## Release checklist

- Confirm production URL, HTTPS access and the weekly export format. Compare the Adam panel with the published count and timestamps. The agent role must receive 403. Never include raw rows, source credentials or supplier links in the panel, warnings or customer messages.
- To enable warnings independently, verify the existing housekeeping report, automation and alerts flags, CRON_SECRET, production mail routing, support SMTP and DEV_MODE=false. The flags are HOUSEKEEPING_REPORT_ENABLED, HOUSEKEEPING_AUTOMATION_ENABLED and HOUSEKEEPING_ALERTS_ENABLED. Only then set WEEKLY_STOCK_MONITOR_ENABLED=true in production. No schema change or customer delivery flag is needed.
- Housekeeping runs daily at 08:30 UTC. It reports stale or unavailable stock once per continuous incident and flags Friday coverage through 10 a.m. separately. Warnings go to Adam via existing housekeeping mail. This detects a missed publication even if Superman is offline. It does not send an immediate job-exit alert and a routine post-Saturday expiry can also create a warning. Check housekeeping_runs and the service journal for evidence.
- Before scheduling, verify no other timer owns the refresh. After approval install and enable the companion timer separately. The next planned window is January 6, 2027 at 23:00 UTC for the January 8 slot at 14:00 UTC, per the host calendar and database timezone rules checked December 31. Some local Node and browser timezone data differ by one hour. Recheck the actual queued instant before enabling customers.
- Verify the first unattended publication, the Adam-only alert route and a controlled inbox separately. Customer delivery, worker activation and Premium stay gated. If inventory fails, leave the queue on hold and inspect the last completed run. Avoid overlapping crawls and never automatically retry uncertain email delivery.
- To stop inventory warnings, turn off WEEKLY_STOCK_MONITOR_ENABLED. To suspend the timer, follow the companion runbook. These controls leave freshness enforcement in place.

## Offline evidence

Docket passed 734 unit tests, 10 release preflight checks, the isolated SQL rehearsal, production build, type check and lint with six existing warnings. Chromium ran at 390 and 1280 pixels with loopback authentication, stock and database fixtures. Tests cover Adam-only access, an expired publication, disabled delivery, future delivery, cancellation and trial progress. The inventory project passed 52 weekly and failsafe tests and systemd unit verification. No live delivery, publication or installation was exercised.
