import { GarageContact } from "./_components/garage-contact";
import {
  ActionBanner,
  EmptyState,
  PageShell,
  SpokeRow,
  StatGrid,
} from "@/app/account/_components/garage-ui";
import { AccountHeader } from "@/app/account/_components/header";
import {
  getAgreementSentAt,
  getCustomerPortalContext,
  type CustomerDocket,
} from "@/lib/customer/dashboard";

function isCompletedDocket(docket: CustomerDocket) {
  const status = docket.status?.toLowerCase() ?? "";
  return status === "delivered" || status === "completed" || status === "archived";
}

export default async function MyGarageHome() {
  const context = await getCustomerPortalContext({ nextPath: "/account" });
  const completed = context.dockets.filter(isCompletedDocket);
  const active = context.dockets.filter((docket) => !isCompletedDocket(docket));
  const unsigned = active.filter(docket => !docket.agreement_signed);
  const sent = await Promise.all(unsigned.map(docket => getAgreementSentAt(docket.id)));
  const agreement = unsigned.find((_, index) => sent[index]);

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-clip bg-[#111111] text-white">
      <AccountHeader customerName={context.customerName} title="My JDM Garage" centerTitle />

      <PageShell>
        <div className="grid gap-4">
          {agreement && (
            <ActionBanner
              href={`/account/docket/${encodeURIComponent(agreement.id)}/sign`}
              title="Sign your purchase agreement"
              body="Your legal agreement is ready for review and signature."
            />
          )}

          <section className="border border-white/[0.08] bg-black p-5 sm:p-6">
            <p className="text-[11px] font-black uppercase tracking-[0.12em] text-[#E55125]">Welcome back</p>
            <h2 className="mt-2 text-[28px] font-black leading-none tracking-tight text-white sm:text-[36px]">
              Hi {context.customerName}
            </h2>
            <div className="mt-5">
              <StatGrid
                stats={[
                  { label: "My Active Imports", value: active.length, tone: "accent" },
                  { label: "My Completed Purchases", value: completed.length },
                ]}
              />
            </div>
          </section>

          <section className="grid gap-3">
            {process.env.PREMIUM_ENABLED === "true" && (
              <SpokeRow href="/account/weekly-matches" icon="search" title="Weekly Matches" sub="Vehicle searches, favourites and purchase credit." />
            )}
            <SpokeRow
              href="/account/find"
              icon="search"
              title="Find My JDM"
              sub="Review your vehicle search history."
              count={context.dockets.length}
            />
            <SpokeRow
              href="/account/imports"
              icon="ship"
              title="My Active Imports"
              sub="Open each in-flight import for vehicle info, documents, agreement, and next steps."
              count={active.length}
            />
            <SpokeRow
              href="/account/completed"
              icon="check"
              title="My Completed Purchases"
              sub="Delivered cars and ownership archive."
              count={completed.length}
            />
          </section>

          <GarageContact />

          {context.dockets.length === 0 && (
            <EmptyState
              title="No vehicles yet"
              body="Sign in with the email you used for your inquiry to see your vehicles."
            />
          )}
        </div>
      </PageShell>
    </div>
  );
}
