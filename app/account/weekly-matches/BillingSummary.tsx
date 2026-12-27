import {
  PRICE_CENTS,
  formatCents,
  formatDate,
  humanize,
  searchTitle,
  type PremiumData,
} from "./premium";
import { bodyText, card, sectionTitle } from "./styles";

export function BillingSummary({ data }: { data: PremiumData }) {
  const { billing, searches } = data;
  const billable = searches.filter(
    (search) => search.status === "active" || search.status === "attention",
  ).length;
  const titles = new Map(
    searches.map((search) => [search.id, searchTitle(search.criteria)]),
  );

  const facts = [
    { label: "Monthly maximum", value: formatCents(billable * PRICE_CENTS) },
    { label: "Credit balance", value: formatCents(billing.creditCents) },
    { label: "Payment method", value: billing.ready ? "Saved" : "Not added" },
  ];

  return (
    <section aria-labelledby="weekly-billing">
      <h2 id="weekly-billing" className={sectionTitle}>
        Billing
      </h2>
      <div className={`${card} mt-4`}>
        <dl className="grid gap-4 p-5 sm:grid-cols-3 sm:p-6">
          {facts.map((fact) => (
            <div
              key={fact.label}
              className="flex items-baseline justify-between gap-4 sm:block"
            >
              <dt className="text-[13px] text-white/60">{fact.label}</dt>
              <dd className="text-[16px] font-black text-white sm:mt-1">
                {fact.value}
              </dd>
            </div>
          ))}
        </dl>
        <p
          className={`${bodyText} border-t border-white/[0.08] px-5 py-4 sm:px-6`}
        >
          {formatCents(PRICE_CENTS)} per search, per month, plus applicable tax.
          You only pay for a search when it finds a match.
        </p>

        {billing.statements.length > 0 && (
          <details className="border-t border-white/[0.08]">
            <summary className="flex min-h-12 cursor-pointer items-center px-5 text-[13px] font-bold text-white/80 hover:text-white sm:px-6">
              Statements ({billing.statements.length})
            </summary>
            <ul className="px-5 pb-2 sm:px-6">
              {billing.statements.map((statement) => (
                <li
                  key={`${statement.searchId}:${statement.periodStart}`}
                  className="flex items-start justify-between gap-4 border-t border-white/[0.08] py-4"
                >
                  <div className="min-w-0">
                    <p className="break-words text-[14px] font-bold text-white">
                      {titles.get(statement.searchId) || "Vehicle search"}
                    </p>
                    <p className={bodyText}>
                      {[
                        formatDate(statement.periodStart),
                        formatDate(statement.periodEnd),
                      ]
                        .filter(Boolean)
                        .join(" to ")}
                    </p>
                    {statement.amountCents === 0 && (
                      <p className={bodyText}>
                        No charge. No qualifying match was confirmed for this
                        period.
                      </p>
                    )}
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="text-[14px] font-black text-white">
                      {formatCents(statement.amountCents)}
                    </p>
                    <p className={bodyText}>{humanize(statement.status)}</p>
                  </div>
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
    </section>
  );
}
