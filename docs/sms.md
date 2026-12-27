# Two-way SMS

All switches default off. Apply `20261228130000_pipeline_sms.sql` after the staff pipeline. The migration adds the SMS source, a restricted inbound SID ledger and a per-docket reply permission check. Do not switch on a live number during local tests.

## Controlled rollout

1. Confirm a dedicated Twilio SMS number, destination permissions and provider-managed STOP, START and HELP confirmations. Configure `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_PHONE_NUMBER` (E.164) and the canonical HTTPS `NEXT_PUBLIC_APP_URL`. The inbound form POST URL ends in `/api/webhooks/twilio/sms`. Twilio's signature covers the configured public URL. Do not rewrite it.
2. Use the live pipeline qualification configuration, `DOCKET_PIPELINE_ENABLED=true`, `PIPELINE_COMMS_ENABLED=true`, `DEV_MODE=false` and `PIPELINE_SMS_ENABLED=true` only for an authorized controlled test. The existing relay must poll the dispatch queue. Build the staff app with `NEXT_PUBLIC_PIPELINE_SMS_ENABLED=true` for the SMS composer. Staff sends include the sender name and opt-out instructions. SMS accepts plain text up to 1,200 characters. MMS files are not imported.
3. Test an inbound question, duplicate SID, ambiguous contact, staff takeover, HELP, STOP and a signed delivery callback with a controlled number. Unmatched contacts stay on hold. Provider-managed HELP does not initiate a Rush turn. A withdrawal blocks future replies across the number. START never restores local permission automatically. Review independently before restoring access. Keep the suppression webhook available during rollback.
4. Enable `PIPELINE_SMS_RUSH_ENABLED=true` only with a verified HTTPS `SMS_RUSH_URL` and dedicated `SMS_RUSH_SECRET` of at least 32 characters. The endpoint receives a bearer-authenticated turn and may return a JSON text draft. Docket checks ownership, latest inbound, epoch, permission and source filtering before dispatch. The draft provider must never send directly. A failed automated handoff requires review. Do not resend automatically.
5. Enable `PIPELINE_SMS_FORMS_ENABLED=true` last, after reconciling website version, consent text and trusted proxy secret. Only an explicit `sms_opt_in=true` with `sms_version=sms-2026-12-28` on the authenticated intake or quote proxy records request-only permission. A telephone number alone does not qualify. SMS does not grant marketing or weekly subscription consent.

## Verification

Run `npm test -- lib/pipeline/sms.test.ts` and `node scripts/pipeline-sms.mjs` in the isolated PGlite harness. These checks use synthetic signatures, numbers, callbacks, model replies and database rows. They do not establish live carrier delivery. The conservative default reply window is 24 hours from a matching inbound message or explicit request consent. Review this default before activation.

Staff SMS stays in the pending delivery state until a terminal signed callback at `/api/webhooks/twilio/sms-delivery` for the exact docket and attempt. A request timeout has unknown status. Check Twilio records before retrying. Rush messages appear on provider acceptance. The older questions endpoint now sends email only. Its historical status endpoint remains separate.
