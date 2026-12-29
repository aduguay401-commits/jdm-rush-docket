import { GarageContact } from "../_components/garage-contact";
import { AccountHeader } from "@/app/account/_components/header";
import { EmptyState, PageShell } from "@/app/account/_components/garage-ui";
import {
  formatShortDate,
  getCustomerPortalContext,
  getVehicleLabel,
  type CustomerDocket,
} from "@/lib/customer/dashboard";

function SearchCard({ docket }: { docket: CustomerDocket }) {
  const vehicle = getVehicleLabel(docket);

  return (
    <article className="border border-white/[0.08] bg-black p-5">
      <p className="text-sm text-white/75">{formatShortDate(docket.created_at) ?? "Search"}</p>
      <h2 className="mt-2 break-words text-[18px] font-black leading-tight text-white">{vehicle}</h2>
    </article>
  );
}

export default async function FindMyJdmPage() {
  const context = await getCustomerPortalContext({ nextPath: "/account/find" });

  return (
    <div className="min-h-screen bg-[#111111] text-white">
      <AccountHeader
        customerName={context.customerName}
        title="Find My JDM"
        backHref="/account"
        backLabel="Back to My JDM Garage"
        breadcrumbs={[{ href: "/account", label: "Garage" }]}
      />

      <PageShell>
        <div className="grid gap-4">
          {context.dockets.length > 0 ? (
            context.dockets.map((docket) => <SearchCard key={docket.id} docket={docket} />)
          ) : (
            <EmptyState title="No searches yet" body="Your vehicle searches will appear here once they are linked to your account." />
          )}
          <GarageContact />
        </div>
      </PageShell>
    </div>
  );
}
