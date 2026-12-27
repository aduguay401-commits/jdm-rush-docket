# Historical Weekly Matches invitation

The one-time invitation has no scheduler, public endpoint, or automatic release. Leave WEEKLY_INVITATION_ENABLED unset. No customer list is included.

## Before a dry run

Apply the invitation migration after the trial, premium and weekly receipt schemas. Reconcile the historical routing migration first. An authorized reviewer must independently verify identity, current mailbox ownership, the absence of other trial identities, absence of protected or active customer relationships and express permission specifically covering this invitation. Never use a quote, old marketing flag or request-only selection as that permission.

A privileged curator records each verified grant in weekly_invitation_permission. Use a stable person UUID across email aliases, the exact normalized recipient, reviewer UUID, UTC grant, verification and expiry times, and SHA-256 of the retained evidence. Keep the source proof in restricted storage. The scope is one_weekly_invitation and the basis is express_permission. Record withdrawals immediately in revoked_at and apply the standard suppression workflow. The digest cannot establish validity of the original evidence on its own.

## Review

Call invitationAudience() from a trusted server context with live routing and weekly search mapping available. It makes reads only. It reports docket IDs, revisions, reason codes, counts, eligible fingerprints, permission dates and basis. Keep the manifest private. Missing routing, uncertain evidence, other dockets for the address, existing saved searches, protected contacts and failed delivery evidence all exclude. A zero count is valid. Unknown storage failures must halt review.

Use renderInvitation(vehicle, links) for a preview with dummy same-origin HTTPS links. Present the reviewed copy, destination, counts and campaign scope to Adam. No onward delivery without explicit campaign release. Archive the approved manifest and exact reviewed build privately. Any change requires a fresh review.

## Separate dispatch

Only after approval, set WEEKLY_INVITATION_RELEASE to that manifest's release digest and enable WEEKLY_INVITATION_ENABLED for the isolated operator process. It also requires the production trial gates, verified Resend receipts and non-development mode. Supply inviteOne with one approved docket ID and the entire list of eligible fingerprints from the approved manifest. Do not expose the service to client input. The function recomputes eligibility and skips revisions or proof changes. A locked claim rechecks withdrawal, prior contact and delivery exclusions immediately before preparing a single inactive search. The opt-in URL shows the intended vehicle and destination before confirmation. Approval of the invitation does not subscribe anyone.

Clear both invitation settings after use. A reserved or unknown send is a manual reconciliation case. Never clear a claim to retry. The provider handoff cannot be recalled and no service can guarantee cancellation after that handoff. Preserve the privacy-protected deduplication records under the applicable retention policy.

## Isolated verification

Run the Vitest file lib/nurture/invitation.test.ts with mocked mail and storage. Run scripts/weekly-audience-sql.mjs from the repository root with the same isolated PGlite installation as the other SQL fixtures. It uses an in-memory database, no network and no customer records.
