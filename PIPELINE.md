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
