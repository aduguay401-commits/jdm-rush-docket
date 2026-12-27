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
  getDocketHref,
  type CustomerDocket,
} from "@/lib/customer/dashboard";

type HubAction = {
  href: string;
  title: string;
  body: string;
  priority: number;
};

function isCompletedDocket(docket: CustomerDocket) {
  const status = docket.status?.toLowerCase() ?? "";
  return status === "delivered" || status === "completed" || status === "archived";
}

async function buildHubActions(dockets: CustomerDocket[]): Promise<HubAction[]> {
  const agreementSentEntries = await Promise.all(
    dockets.map(async (docket) => [docket.id, await getAgreementSentAt(docket.id)] as const)
  );
  const agreementSentAt = new Map(agreementSentEntries);
  const actions: HubAction[] = [];

  for (const docket of dockets) {
    if (docket.status === "report_sent") {
      actions.push({
        href: docket.report_url_token ? `/report/${encodeURIComponent(docket.report_url_token)}` : getDocketHref("/account/find", docket.id),
        title: "Review your vehicle report",
        body: "Your JDM Rush sourcing report is ready.",
        priority: 2,
      });
    }

    if (!docket.agreement_signed && agreementSentAt.get(docket.id)) {
      actions.push({
        href: `/account/docket/${encodeURIComponent(docket.id)}/sign`,
        title: "Sign your purchase agreement",
        body: "Your legal agreement is ready for review and signature.",
        priority: 1,
      });
    }
  }

  return actions.sort((a, b) => a.priority - b.priority);
}

export default async function MyGarageHome() {
  const context = await getCustomerPortalContext({ nextPath: "/account" });
  const completed = context.dockets.filter(isCompletedDocket);
  const active = context.dockets.filter((docket) => !isCompletedDocket(docket));
  const actions = await buildHubActions(active);

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-clip bg-[#111111] text-white">
      <AccountHeader customerName={context.customerName} title="My JDM Garage" centerTitle />

      <PageShell>
        <div className="grid gap-4">
          {actions[0] && <ActionBanner href={actions[0].href} title={actions[0].title} body={actions[0].body} />}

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
              sub="Your searches, sourcing updates, candidate cars, and research reports."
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
