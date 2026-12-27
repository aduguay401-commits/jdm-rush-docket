import { readOffer } from "@/lib/nurture/activation";
import { trialEnabled } from "@/lib/nurture/trial";
import { headers } from "next/headers";
import Link from "next/link";

import { AuthPageShell } from "@/app/account/_components/AuthPageShell";
import { ErrorBanner, SentStateCard } from "@/app/account/_components/AuthUi";
import {
  CASL_SENDER_IDENTITY,
  checkNurtureTokenLookupRateLimit,
  fetchNurtureLeadByToken,
  isLeadOptedIn,
  vehicleLabelForLead,
} from "@/lib/nurture/consent";

export const metadata = {
  robots: { index: false, follow: false },
  referrer: "same-origin" as const,
};
export const dynamic = "force-dynamic";

type OptInPageProps = {
  params: Promise<{ token: string }>;
};

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
      <dt className="text-[11px] font-bold uppercase tracking-[0.08em] text-white/50">
        {label}
      </dt>
      <dd className="text-[14px] font-semibold leading-relaxed text-white/80 sm:text-right">
        {value}
      </dd>
    </div>
  );
}

function InvalidLinkCard() {
  return (
    <ErrorBanner>
      <span>This link is not valid or has expired. </span>
      <Link
        href="https://jdmrushimports.ca"
        className="underline underline-offset-4"
      >
        Return home
      </Link>
      <span>.</span>
    </ErrorBanner>
  );
}

export default async function NurtureOptInPage({
  params,
  searchParams,
}: OptInPageProps & { searchParams: Promise<{ error?: string }> }) {
  const { token } = await params;
  const requestHeaders = await headers();
  const allowed = checkNurtureTokenLookupRateLimit(
    "nurture-opt-in-page",
    requestHeaders,
  );
  if (trialEnabled()) {
    const offer = allowed ? await readOffer(token) : null;
    const query = await searchParams;
    return (
      <AuthPageShell
        title="Weekly Japan Matches"
        subtitle="Three free searches. No card or automatic renewal."
      >
        {!offer || query.error ? (
          <ErrorBanner>
            This offer is unavailable. You may already have used your trial.
            Reply to your email for help.
          </ErrorBanner>
        ) : offer.active ? (
          <SentStateCard
            label="CONFIRMED"
            heading="Your search is active"
            body="We’ll email you the results. You can unsubscribe from any edition."
          />
        ) : (
          <section className="grid gap-5 border border-white/10 bg-black p-5">
            <h2 className="break-words text-xl font-bold text-white">
              {offer.vehicle} · {offer.destination}
            </h2>
            <p className="text-white/80">
              Get up to three matches per email. Your first search starts now.
              The next two run on Fridays, at least 72 hours apart.
            </p>
            <form
              action={`/api/nurture/opt-in/${encodeURIComponent(token)}`}
              method="post"
            >
              <button className="min-h-12 w-full bg-[#E55125] px-4 py-3 font-bold text-black hover:bg-[#F5683A] focus-visible:outline focus-visible:outline-white">
                Start my free searches
              </button>
            </form>
            <p className="text-sm text-white/70">
              One trial per customer. Unsubscribe anytime.
            </p>
            <p className="break-words text-xs text-white/70">
              {CASL_SENDER_IDENTITY}
            </p>
          </section>
        )}
      </AuthPageShell>
    );
  }
  const lead = allowed ? await fetchNurtureLeadByToken(token) : null;

  if (!lead) {
    return (
      <AuthPageShell
        title="Weekly Japan Matches"
        subtitle="Confirm your search to get matching vehicles by email."
      >
        <InvalidLinkCard />
      </AuthPageShell>
    );
  }

  const optedIn = isLeadOptedIn(lead);
  const vehicleLabel = vehicleLabelForLead(lead);

  return (
    <AuthPageShell
      title="Weekly Japan Matches"
      subtitle="Confirm your search to get matching vehicles by email."
    >
      {optedIn ? (
        <SentStateCard
          label="CONFIRMED"
          heading="You're all set"
          body="We'll email you up to 3 matching vehicles from Japan about once a week. Unsubscribe anytime."
        />
      ) : (
        <div className="flex flex-col gap-4">
          <section className="bg-black border border-white/[0.08] px-5 py-4">
            <dl className="flex flex-col gap-3">
              <DetailRow label="Vehicle" value={vehicleLabel} />
            </dl>
          </section>
          <section className="bg-black border border-white/[0.08] px-5 sm:px-6 py-6 flex flex-col gap-4">
            <dl className="flex flex-col gap-3">
              <DetailRow
                label="Sending to"
                value={lead.docket.customer_email}
              />
              <DetailRow
                label="Frequency"
                value="Up to 3 matching vehicles from Japan, about once a week."
              />
            </dl>

            <p className="text-white/40 text-[12px] leading-relaxed">
              {CASL_SENDER_IDENTITY}
            </p>
            <p className="text-white/50 text-[13px] leading-relaxed">
              Unsubscribe anytime with one click from any email.
            </p>

            <form
              action={`/api/nurture/opt-in/${encodeURIComponent(token)}`}
              method="post"
            >
              <button
                type="submit"
                className="w-full min-h-[52px] bg-[#E55125] px-4 py-4 text-[15px] font-bold text-white transition hover:brightness-110 focus:outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#E55125]"
              >
                Confirm — Send Me Matches
              </button>
            </form>
          </section>

          <p className="text-center text-[12px] leading-relaxed text-white/35">
            {"Not you? No action needed — you won't be signed up."}
          </p>
        </div>
      )}
    </AuthPageShell>
  );
}
