import { useState } from "react";
import type { Finance, RecordRow, Workspace, Work } from "@/lib/dockets/work";
import { performanceReport } from "@/lib/dockets/performance";

const cad = new Intl.NumberFormat("en-CA", { style: "currency", currency: "CAD" });
const rate = (n: number, total: number) => (total ? ((100 * n) / total).toFixed(1) + "%" : "—");
const box = "rounded-xl border border-white/10 bg-[#161616] p-4";

export default function Performance({
  records,
  tasks,
  team,
  finance,
  now,
}: {
  records: RecordRow[];
  tasks: Map<string, Work>;
  team: Workspace;
  finance: Finance | null;
  now: number;
}) {
  const [days, setDays] = useState(30);
  const cohort = records.filter(
    (d) => !days || (Date.parse(d.created_at) >= now - days * 86400000 && Date.parse(d.created_at) <= now),
  );
  const r = performanceReport(cohort, tasks, team.staff, finance);
  const stats = [
    ["Dockets", cohort.length],
    ["Paid deposits", r.deposits],
    ["Deposit conversion", rate(r.deposits, cohort.length)],
    ["First outreach", r.responseHours === null ? "—" : r.responseHours.toFixed(1) + " h"],
    ["Paid invoices", r.paid === null ? "—" : cad.format(r.paid)],
    ["Revenue", r.deals ? cad.format(r.revenue) : "—"],
    ["Gross profit", r.deals ? cad.format(r.profit) : "—"],
    ["Average exact budget", r.averageBudget === null ? "—" : cad.format(r.averageBudget)],
  ];
  const lists: [string, [string, string | number][]][] = [
    [
      "Deposits by source",
      Array.from(r.sources, ([k, v]) => [k, `${v.deposits} / ${v.count} · ${rate(v.deposits, v.count)}`]),
    ],
    [
      "Current owners · open tasks / assigned / deposits",
      team.enabled
        ? Array.from(r.workload, ([k, v]) => [k, `${v.open} / ${v.assigned} / ${v.deposits}`])
        : [],
    ],
    ["Top vehicle requests", r.vehicles.slice(0, 10)],
    ["Budget distribution", r.budgets],
    ["Lost sales by reason", r.losses],
  ];
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-semibold">Sales performance</h2>
        <select
          aria-label="Creation period"
          className="rounded-lg border border-white/20 bg-black p-2"
          value={days}
          onChange={(e) => setDays(Number(e.target.value))}
        >
          {[30, 90, 365, 0].map((n) => (
            <option key={n} value={n}>
              {n ? "Created in last " + n + " days" : "All dates"}
            </option>
          ))}
        </select>
      </div>
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        {stats.map(([label, value]) => (
          <div key={label} className={box}>
            <p className="text-sm text-white/70">{label}</p>
            <p className="mt-1 break-words text-lg font-semibold text-orange-300">{value}</p>
          </div>
        ))}
      </div>
      <p className="text-sm text-white/70">
        Current outcomes for dockets created in this period. First outreach averages {r.responseCount}{" "}
        recorded staff contacts. Budget averages use {r.exactCount} exact amounts and exclude ranges. Paid
        invoices are separate from the {r.deals} deals with recorded revenue and direct costs. Owner counts
        reflect current assignments.
      </p>
      <div className="grid gap-3 md:grid-cols-2">
        {lists.map(([title, rows]) => (
          <section className={box} key={title}>
            <h3 className="mb-2 font-semibold">{title}</h3>
            {rows.length === 0 && <p className="text-sm text-white/65">No recorded data</p>}
            {rows.map(([label, value]) => (
              <div key={label} className="flex justify-between gap-3 border-t border-white/10 py-2 text-sm">
                <span className="[overflow-wrap:anywhere]">{label}</span>
                <strong className="shrink-0 tabular-nums">{value}</strong>
              </div>
            ))}
          </section>
        ))}
      </div>
    </section>
  );
}
