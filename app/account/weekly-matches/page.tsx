import { notFound } from "next/navigation";
import { PageShell } from "@/app/account/_components/garage-ui";
import { getCustomerPortalContext } from "@/lib/customer/dashboard";
import WeeklyGarage from "./WeeklyGarage";

// Read the offer flag and customer session at request time, even on builds with Premium off.
export const dynamic = "force-dynamic";

export const metadata = {
  title: "Weekly Matches | JDM Rush Imports",
  robots: { index: false, follow: false },
};
export default async function Page() {
  if (process.env.PREMIUM_ENABLED !== "true") notFound();
  await getCustomerPortalContext({ nextPath: "/account/weekly-matches" });
  return (
    <div className="min-h-screen bg-[#111111] text-white">
      <PageShell>
        <WeeklyGarage />
      </PageShell>
    </div>
  );
}
