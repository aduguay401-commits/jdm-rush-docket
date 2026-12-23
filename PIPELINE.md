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
