import Link from "next/link";

const DEFAULT_CUSTOMER_NAME = "Customer";
export function AccountHeader({
  customerName = DEFAULT_CUSTOMER_NAME,
  title = "My JDM Garage",
  centerTitle = false,
  backHref,
  backLabel = "Back",
  breadcrumbs = [],
}: {
  customerName?: string;
  title?: string;
  centerTitle?: boolean;
  backHref?: string;
  backLabel?: string;
  breadcrumbs?: { href: string; label: string }[];
}) {
  const safeName = customerName.trim() || DEFAULT_CUSTOMER_NAME;
  const titleWrapperClassName = centerTitle ? "min-w-0 flex-1 text-center" : "min-w-0 flex-1";
  const titleClassName = centerTitle
    ? "mx-auto pb-0.5 text-[26px] font-black leading-[1.15] tracking-tight text-[#E55125] sm:text-[34px]"
    : "truncate pb-0.5 text-[26px] font-black leading-[1.15] tracking-tight text-[#E55125] sm:text-[34px]";

  return (
    <header className="sticky top-0 z-50 w-full max-w-full overflow-x-clip bg-black border-b border-white/[0.08]">
      <div className="mx-auto w-full max-w-[1200px] px-4 sm:px-6 lg:px-8">
        <div className="flex h-16 min-w-0 items-center justify-between gap-3">
          <a href="https://jdmrushimports.ca" aria-label="JDM Rush Imports home" className="min-w-0 shrink">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="https://scfezjqjbzqbtfsveedl.supabase.co/storage/v1/object/public/docket-files/Assets/JDMRUSH_Imports_RGB_Colour-white_png.png"
              alt="JDM Rush Imports"
              className="block h-8 w-auto max-w-[38vw] sm:max-w-none"
            />
          </a>

          <div className="flex shrink-0 items-center gap-3 sm:gap-4">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 bg-[#E55125]/20 border border-[#E55125]/40 flex items-center justify-center shrink-0">
                <span className="text-[#E55125] text-[13px] font-bold uppercase">
                  {safeName.charAt(0)}
                </span>
              </div>
              <span className="hidden sm:block text-white/70 text-[13px] font-medium">
                {safeName}
              </span>
            </div>

            <div className="hidden sm:block w-px h-4 bg-white/[0.12]" />

            <form action="/api/customer/auth/logout" method="post">
              <button
                type="submit"
                className="text-white/50 hover:text-white text-[13px] font-medium transition-colors duration-200"
              >
                Sign Out
              </button>
            </form>
          </div>
        </div>

        <div className="flex min-h-[72px] min-w-0 items-center gap-3 border-t border-white/[0.04] py-4">
          {backHref && (
            <Link
              href={backHref}
              aria-label={backLabel}
              className="flex h-11 w-11 shrink-0 items-center justify-center border border-white/[0.10] bg-white/[0.03] text-white/55 transition hover:border-white/20 hover:text-white"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M15 18l-6-6 6-6" />
              </svg>
            </Link>
          )}

          <div className={titleWrapperClassName}>
            {breadcrumbs.length > 0 && (
              <nav className="mb-1 hidden items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-white/25 sm:flex" aria-label="Breadcrumb">
                {breadcrumbs.map((item, index) => (
                  <span key={`${item.href}-${item.label}`} className="inline-flex items-center gap-2">
                    {index > 0 && <span aria-hidden className="text-white/15">/</span>}
                    <Link href={item.href} className="transition hover:text-white/55">
                      {item.label}
                    </Link>
                  </span>
                ))}
              </nav>
            )}
            <h1 className={titleClassName}>
              {title}
            </h1>
          </div>
        </div>
      </div>
    </header>
  );
}
