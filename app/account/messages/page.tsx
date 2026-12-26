import { GarageContact } from "../_components/garage-contact";
import { AccountHeader } from "../_components/header";
import { PageShell } from "../_components/garage-ui";
import {
  getCustomerPortalContext,
  getDocketIdParam,
  getMessageThread,
  getVehicleLabel,
} from "@/lib/customer/dashboard";

export default async function MessagesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const selectedDocketId = getDocketIdParam(params);
  const context = await getCustomerPortalContext({
    nextPath: selectedDocketId ? `/account/messages?docket=${encodeURIComponent(selectedDocketId)}` : "/account/messages",
    selectedDocketId,
    requireDocket: true,
  });
  const docket = context.selectedDocket!;
  const messages = await getMessageThread(docket.id);

  return (
    <div className="min-h-screen bg-[#111111] text-white">
      <AccountHeader customerName={context.customerName} title="Message history" backHref="/account" backLabel="Back to My JDM Garage" />
      <PageShell>
        <h2 className="text-xl font-bold">{getVehicleLabel(docket)}</h2>
        <p className="my-3 text-sm text-white/75">Past website messages are read-only.</p>
        <GarageContact />
        {messages.length === 0 && <p>No website messages for this vehicle.</p>}
        <ol className="grid gap-3">
          {messages.map((message) => (
            <li key={message.id} className="min-w-0 border border-white/10 bg-black p-4">
              <div className="flex flex-wrap justify-between gap-2 text-sm">
                <strong>{message.sender}</strong>
                <time dateTime={message.timestamp} className="text-white/70">{message.time}</time>
              </div>
              <p className="mt-2 whitespace-pre-wrap [overflow-wrap:anywhere]">{message.text}</p>
            </li>
          ))}
        </ol>
      </PageShell>
    </div>
  );
}
