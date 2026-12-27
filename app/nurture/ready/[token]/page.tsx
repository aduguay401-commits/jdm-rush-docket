import { AuthPageShell } from "@/app/account/_components/AuthPageShell";
import { available } from "@/lib/nurture/ready";
import { Confirm } from "./Confirm";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Ready to buy? | JDM Rush Imports",
  robots: { index: false, follow: false },
  referrer: "no-referrer" as const,
};

export default async function ReadyPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!available(token)) {
    return (
      <AuthPageShell title="This link is unavailable" subtitle="Contact us directly when you’re ready to buy.">
        <a className="block text-center text-white underline" href="mailto:support@jdmrushimports.ca">support@jdmrushimports.ca</a>
      </AuthPageShell>
    );
  }
  return <Confirm token={token} />;
}
