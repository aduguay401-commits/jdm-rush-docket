# Weekly delivery evidence

SMTP remains the default. Only free and Premium Weekly Matches use the optional Resend transport. Ordinary customer replies, alerts and quotes keep their existing transport.

## Activation checklist

1. Apply `20261228150000_weekly_provider.sql` after `20261228110000_weekly_receipts.sql`. Verify the sending domain and the support inbox. Use a dedicated sending key and the signing secret for this specific webhook. Keep keys server-side and do not reuse the custom receipt bridge's secret.
2. Register HTTPS POST `/api/system/weekly-provider` on the Docket domain for `email.delivered`, `email.failed`, `email.bounced` and `email.complained`. Set `WEEKLY_RESEND_WEBHOOK_SECRET` to the full signing secret including the `whsec_` prefix. Set `WEEKLY_RECEIPTS_ENABLED=true`. Confirm raw-body signature verification before attempting a controlled delivery.
3. Select `WEEKLY_MAIL_PROVIDER=resend` and supply `WEEKLY_RESEND_API_KEY` only on the isolated, authorized sender. The adapter also requires `WEEKLY_DELIVERY_ENABLED=true` and `DEV_MODE=false`. Existing campaign and billing controls still apply. Do not enable the production queue for testing.
4. With a controlled inbox, confirm inline photos, one-click unsubscribe, support replies, signed delivery and receipts arriving before and after sender acceptance. Confirm that a hard bounce or complaint blocks future sends, transient bounces hold proof without permanently suppressing the address, and a duplicate callback produces no additional effects. No open or click counts toward billing.

The [Resend send API](https://resend.com/docs/api-reference/emails/send-email) accepts an opaque tag for each reserved message. [CID photos](https://resend.com/changelog/embed-images-using-cid) use inline image content. No provider credentials, listing identifiers or customer email addresses go in the tag. The service-only mapping binds a single internal message and recipient to that token, one provider UUID and the [provider's actual Message-ID](https://resend.com/changelog/message-id-for-sent-emails). A signed callback may establish the binding first. A conflicting binding fails closed.

Follow the [Svix verification protocol](https://docs.svix.com/receiving/verifying-payloads/how-manual) and [Resend event definitions](https://resend.com/docs/webhooks/event-types). Only [permanent bounces](https://resend.com/docs/webhooks/emails/bounced) and complaints add permanent suppressions. A signed delivery represents receiving-server acceptance, not proof the customer opened the email. Billing separately checks the accepted send and eligible presentation. Agree on the evidence standard before authorizing live charges.

Run `npm test -- lib/nurture/provider.test.ts` for simulated sender and webhook checks. If transport acceptance is uncertain, review the provider dashboard and the local mapping before any further action. Do not fall back to SMTP or retry automatically. During rollback stop weekly delivery first and retain the receipt endpoint and signing secret for delayed events. A provider response alone cannot activate billing.
