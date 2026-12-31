# JDM Rush Imports | Docket and Weekly Matches handoff

**31 December 2026 · Winnipeg | Release b29ec2b is live. Adam approved the visual design.**

## Start here

The session ended after the Docket release. Adam requested documentation and a fresh GPT-6.3 Astra session in the same Orca workspace. The next session should first acknowledge the handoff and wait for Adam. No outstanding deployment, autonomous job or customer send is part of this handoff.

The best next engineering task is to verify direct replies to the new multi-vehicle subject when a provider rewrites Message-ID. Then establish the actual delivery and enrollment state and close the outstanding controlled checks before recommending wider activation. Do not infer a working campaign from a successful deploy or an inbox preview.

## Workspace map

| Component | Location on Superman | What to check |
| --- | --- | --- |
| Current Orca workspace | /mnt/data/projects/jdm-rush-next | Main website checkout has unrelated local commits and work-order edits. Preserve them. Read AGENTS.md. |
| Website docs | /mnt/data/projects/.codex-worktrees/weekly-handoff-web | DEVELOPMENT_ROADMAP.md, PROGRESS.md, ISSUES.md and docs/handoffs. Base b790906 on origin/main at handoff. |
| Docket docs | /mnt/data/projects/.codex-worktrees/weekly-handoff-docket | This file, PROGRESS.md, ISSUES.md and docs/weekly-completion.md. Both docs branches are docs/weekly-handoff-20261231 in separate repositories. |
| Docket release | /mnt/data/projects/.codex-worktrees/weekly-brand | feature/weekly-brand at b29ec2b, also on origin/main. Contains the released application. |
| Older linked worktrees | ~/orca/workspaces/jdm-rush-docket/docket-pipeline and ~/orca/workspaces/jdm-rush-next/weekly-japan-matches | Existing Vercel links. Docket checkout was at 0c81aa0. Never deploy an older checkout over the new release. Website uses Docket APIs. |
| Rush relay | /mnt/data/projects/rush-relay | Local fix/weekly-public-enquiries at 871a68e. Check actual remote revision before drawing conclusions. Preserve Langflow configuration and training. |
| Earlier evidence | /mnt/data/projects/jdm-rush-spec-dec24 | Build spec, Weekly-Matches-Hosted-Pilot.md, Weekly-Matches-Repeat.md, Weekly-Matches-Alert-Validation.md. Earlier plans and counts are historical. |
| Approved visual references | /mnt/data/projects/Weekly-Matches-Comparison | comparison.png, Manrope390.png and Fallback390.png. Use the corrected version. Avoid test mailto destinations from mockups. |

Use the explicit Orca CLI at ~/.orca/cli/bin/orca. The system orca executable is a different application. Read each repo’s own instructions and check git status, worktrees, origin/main and current production aliases. Create clean isolated worktrees for code. Use npm and avoid a production build in a live dev checkout. Account sessions, credentials, private URLs and production environment files stay out of the repo and prompts.

## Deployment record

- GitHub aduguay401-commits/jdm-rush-docket main advanced from 0c81aa0 to b29ec2be7c23d801bf5feaecfc576050507f6cde. The three commits are cf9e76a for shared weekly emails, 99b24d6 for visual fidelity and font hosting, and b29ec2b for customer account and unsubscribe routes.
- Vercel production dpl_AWUnJ6ifA86eNMvquSgJpmYjNq49 was Ready and docket.jdmrushimports.ca resolved to that deployment. Previous deployment dpl_EXEgSP2d1W27KA1fe1tQu5v5ztcA. A rollback would restore the older template and route behavior. Verify current aliases and secure approval before production changes.
- No migration, website deployment, relay rollout, flag change, mailing, paid activation or SMS change was performed as part of the December 31 release. The deployment did not run a customer campaign. Do not repeat earlier migrations. Check migration history before any later schema work.
- Plain command-line requests encountered Vercel’s 429 checkpoint. Authorized Vercel checks confirmed the exact WOFF2 file and CORS, staff login, admin redirect, invalid Ready link handling and the paid stop page via GET. No valid customer tokens were exercised in production. Ordinary public client access still merits a browser check. Staff use /agent/login for both roles. The gated /account/weekly-matches returned 404 with Premium off. Activation is separate.
- The CLI could list protected weekly environment variable names but could not read their secret values. Do not interpret empty exports as disabled flags. Confirm enrollment visibility, trial and delivery gates, provider, scheduler and current suppressions using approved read-only evidence. Never print secrets.

## What Adam approved

- Shared admin and export agent Kanban with a chronological communication drawer, private notes, intake and evolving order details. New unseen cards use orange, ready leads green. Preserve existing staff logins, manual status changes and human takeover. Retired customer Q&A and report links remain retired. Subscription management has its own customer login.
- Keep quote-only traffic out of Sales unless qualified. Separate nurturing from the sales board. Readiness, budget, vehicle specificity and buying questions inform qualification. Rush can help research and price options. Manual takeover stops Rush on that docket, including automatic order updates. Preserve destination, province-specific eligibility checks and existing Langflow logic. Staff follow-up goes to Adam only. No messages to Marcus.
- Weekly Matches requires explicit signup and confirmation. Three free searches, up to three vehicles each. No automatic paid conversion. Premium is designed for multiple independent searches at CAD 7.99 per qualifying search each month, up to five options per week. No charge without qualifying results. Review receipt qualification, credits, cancellations, rare searches and taxes before any paid launch. Do not enable live payments.
- Keep inventory providers and technical source details private from customers and export agents, including photos, URLs, filenames, reply context and logs shown in the UI. Only authorized staff may inspect internal sourcing. No inventory scrape or supplier access is needed for this handoff.

## Email behavior and code

1. lib/emails/weeklyOpening.ts supplies five rotating openings, singular and mixed-search wording and a factual introduction based on the first listing. No extra model call. Empty updates avoid sales claims. Trial edition controls the free rotation. lib/premium/history.ts and dispatch.ts count distinct sent messages with matches, including combined messages once. Retention may change the sequence.
2. lib/emails/weeklyMatches.ts and lib/premium/digest.ts share the dark brand layout, orange accents, full-width photos, ranks, delivered estimates, references and Enquire controls. Manrope is served from public/fonts with a system fallback. Preserve fallback testing across mail clients.
3. Enquire opens a draft to support@jdmrushimports.ca with a JRM reference and the vehicle in both subject and body. The customer must send it. Direct Reply is a separate pathway. Keep receipt and reply mappings, same-recipient checks and human ownership intact. Never claim availability when a recheck fails.
4. I’m ready to buy now opens /nurture/ready/[token]. The initial GET must be harmless. Yes, contact me posts to /api/nurture/ready/[token]. A valid confirmation promotes the lead, pauses Rush and supports Adam’s handover alert. It is not a purchase commitment. Preview Ready occurred only in the self-addressed preview. No draft subject is used for the customer CTA.
5. Free unsubscribe uses /nurture/unsubscribe/[token] and the one-click mail header uses /api/nurture/unsubscribe/[token]. A free unsubscribe page GET changes consent. Never open a real unsubscribe URL to test. Paid stop uses /weekly/stop/[token] with a confirmation POST or provider one-click request. Account and upgrade go to /account/weekly-matches with a login return path when enabled. Runtime gating fixes a cached disabled page. Public-origin validation fixes confirmation through the proxy.
6. Keep transactional support communication separate from marketing delivery. Review lib/nurture/provider.ts, lib/nurture/weekly.ts, lib/premium/dispatch.ts and docs/weekly-provider.md. Preserve one sender, idempotency, receipt handling and suppression. Avoid re-sending uncertain deliveries.

## Evidence and limits

- The earlier restricted hosted Exact Quote repeat completed signup, first edition, three photos, an Enquire reply, recheck, confirmation, cancellation and a post-takeover customer reply on the same docket. The later alert test verified Adam’s mailbox and login link. Signed-in alert redirection and immediate alert delivery under routine traffic remain follow-up checks. The earlier test predates the new subject.
- Adam located and approved the corrected Gmail preview in his personal inbox. SMTP previews used sample listings, embedded images, a test-only embedded font and self-addressed drafts. Production uses a hosted font. These previews did not demonstrate Resend receipts or active subscription behavior. Do not reuse prior permission to send additional tests.
- Final Docket verification passed 724 tests across 62 files, type checking, lint with six existing warnings, and an isolated production build. Five viewport sizes were checked with font loaded and blocked. Mobile and desktop fixture checks covered all three free editions and a paid digest, references, support, Ready confirmation through a simulated pipeline write, account login return, signup, account controls and both unsubscribe paths. One-click handlers also passed with mocked storage. These were not live billing or customer tests.
- For local validation use npm test, npm run lint, npm run type-check and npm run build. For scripts/free-trial-browser.mjs build against its loopback Supabase and app settings first. Next.js public values can be compiled in. scripts/premium-browser.mjs exercises the Garage in memory. Never point local browser fixtures at production. The temporary session scripts are not dependencies.

## Next work, in order

1. Reproduce the reply edge offline. The new free subject for two or three results starts with “Which of these … would you bring home?” while the relay fallback in relay/emailchan.py near WEEKLY_REPLY_DISCOVERY recognizes the previous free titles. A reply with a rewritten parent ID, no JRM reference and stripped quoted text may be missed. Other discovery paths can still work. This is an unconfirmed risk. Check the deployed relay, scripts/test_bridge.py, recipient-scoped Docket resolution and provider ID mapping. Add positive and unrelated-message negative tests. Cover original and rewritten IDs, direct reply, Enquire, single, empty, premium and post-takeover cases. Never weaken matching or reopen Rush for a staff-owned lead.
2. Review docs/weekly-completion.md, weekly-provider.md, weekly-worker.md and weekly-housekeeping.md. Determine which worker actually runs and whether it has the current code. Do not start a second worker. Check domain verification, webhook events, provider acceptance, delayed or duplicate receipts, hard bounces, complaints and suppressions. Confirm the customer and agent views omit source details.
3. Plan an authorized controlled run across all three weeks including no-result and cancellation paths. Confirm the normal unprivileged browser experience, same-docket replies, staff login return, notification timing and the account gate. Report evidence and exceptions before widening enrollment. Historical invitations, SMS, paid billing and purchase credits each have separate readiness checks. See docs/weekly-invitations.md and docs/sms.md.
4. Adam prefers concise progress, one decision at a time and autonomous routine validation. Preserve the locked design. Ask only for a real decision or access gap. The last authorization covered publishing the already released design. This handoff conveys no new permission to deploy, contact people, enable campaigns, charge cards or mutate live data.
