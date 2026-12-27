import { notFound } from "next/navigation";
import { getCustomerPortalContext } from "@/lib/customer/dashboard";
import WeeklyGarage from "./WeeklyGarage";

export const metadata = {
  title: "Weekly Matches | JDM Rush Imports",
  robots: { index: false, follow: false },
};
export default async function Page() {
  if (process.env.PREMIUM_ENABLED !== "true") notFound();
  await getCustomerPortalContext({ nextPath: "/account/weekly-matches" });
  return <WeeklyGarage />;
}
