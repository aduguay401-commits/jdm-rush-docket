import { RUSH_WHATSAPP_URL } from "@/lib/rush";

export function GarageContact() {
  const linkStyle = "inline-flex min-h-11 items-center justify-center border border-white/20 px-4 text-sm font-bold hover:border-[#E55125] focus-visible:outline-[#E55125]";

  return (
    <section className="flex flex-wrap items-center gap-3 border-t border-white/10 py-4">
      <p className="mr-auto text-sm text-white/75">Need help? Reply to your latest email or contact us here.</p>
      <a className={linkStyle} href="mailto:support@jdmrushimports.ca">Email us</a>
      <a className={linkStyle} href={RUSH_WHATSAPP_URL} rel="noreferrer">WhatsApp</a>
    </section>
  );
}
