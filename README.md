# JDM Rush Docket

## Free Weekly Matches

The optional free trial is disabled by default. See [trial setup and tests](PIPELINE.md#free-weekly-matches) before enabling offers. Existing quotes, contact permissions and customer accounts do not start trials.

## My JDM Garage

Customers sign in at `/account` for searches, vehicle reports, agreements, invoices, documents and tracking. Email and WhatsApp handle general inquiries. The authenticated `/account/messages?docket=…` route preserves past website questions and answers for existing links. It has no composer. Stale posts to `/api/customer/messages` return HTTP 410 without writing. Existing token-based questions and report actions remain available.

Intake and quote receipts omit account prompts and questionnaires. Staff can explicitly request answers. Reminder links require a pending question and a matching status. For the isolated browser checks in PIPELINE.md, `scripts/staff-pipeline.mjs` also tests the Garage on mobile and desktop.

See the [sales pipeline development preview](PIPELINE.md) for local setup, browser checks and the rollout plan.

This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.

The shared pipeline drawer loads older customer correspondence on demand. See PIPELINE.md for staff access, the display-only history table and the recovery workflow.
