# JDM Rush Docket

## Free Weekly Matches

The optional free trial is disabled by default. See [trial setup and tests](PIPELINE.md#free-weekly-matches) before enabling offers. Existing quotes, contact permissions and customer accounts do not start trials.

## My JDM Garage

Customers sign in at `/account` for searches, vehicle details, agreements, invoices, documents and tracking. Customers can reply directly by email, WhatsApp or supported SMS. Staff can read archived website questions and answers in the sales timeline. Old Garage message bookmarks redirect to Find My JDM.

Legacy Q&A, vehicle reports, report approvals and reminder links are retired. See [retirement and validation](PIPELINE.md#retired-customer-links).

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
