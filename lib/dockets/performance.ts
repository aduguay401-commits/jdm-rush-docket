import { firstTouch, type Finance, type RecordRow, type Staff, type Work } from "./work";
import { getLeadSourceLabel } from "./leadSource";

export function performanceReport(
  records: RecordRow[],
  tasks: Map<string, Work>,
  team: Staff[],
  finance: Finance | null,
) {
  const sources = new Map<string, { count: number; deposits: number }>();
  const vehicles = new Map<string, number>();
  const losses = new Map<string, number>();
  const budgets = new Map<string, number>();
  const workload = new Map<string, { open: number; deposits: number; assigned: number }>();
  const response: number[] = [];
  const amounts: number[] = [];
  const count = (target: Map<string, number>, label: string) =>
    target.set(label, (target.get(label) ?? 0) + 1);
  const ids = new Set(records.map((d) => d.id));
  for (const d of records) {
    const work = tasks.get(d.id);
    const source = getLeadSourceLabel(d.lead_source);
    const s = sources.get(source) ?? { count: 0, deposits: 0 };
    s.count++;
    if (d.deposit_paid) s.deposits++;
    sources.set(source, s);
    const staff = team.find((t) => t.id === work?.owner_id)?.email ?? "Unassigned";
    const load = workload.get(staff) ?? { open: 0, deposits: 0, assigned: 0 };
    load.assigned++;
    if (work && work.state !== "Done" && !["cleared", "lost"].includes(d.status ?? "")) load.open++;
    if (d.deposit_paid) load.deposits++;
    workload.set(staff, load);
    const touch = firstTouch(d, work);
    if (touch !== null) response.push((touch - Date.parse(d.created_at)) / 3600000);
    if (d.status === "lost") count(losses, d.lost_reason?.trim() || "Reason missing");
    const model = [d.vehicle_make, d.vehicle_model].filter(Boolean).join(" ") || d.vehicle_description;
    if (model?.trim()) count(vehicles, model.trim().toUpperCase());
    const budget = d.budget_bracket?.trim();
    if (budget) {
      count(budgets, budget);
      // Ranges and open-ended bands do not imply an exact buyer budget.
      if (/^\$?[\d,]+(\.\d{1,2})?( CAD)?$/i.test(budget)) {
        const amount = Number(budget.replace(/[$,]| CAD/gi, ""));
        if (amount > 0) amounts.push(amount);
      }
    }
  }
  const average = (values: number[]) =>
    values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
  const ranked = (m: Map<string, number>) => Array.from(m.entries()).sort((a, b) => b[1] - a[1]);
  const totals = finance?.totals?.filter((t) => ids.has(t.docket_id)) ?? [];
  const paid = finance?.invoices?.filter((t) => ids.has(t.docket_id) && t.amount_cad != null);
  return {
    sources,
    workload,
    vehicles: ranked(vehicles),
    budgets: ranked(budgets),
    losses: ranked(losses),
    averageBudget: average(amounts),
    exactCount: amounts.length,
    responseHours: average(response),
    responseCount: response.length,
    deposits: records.filter((d) => d.deposit_paid).length,
    deals: totals.length,
    revenue: totals.reduce((sum, t) => sum + Number(t.revenue_cad), 0),
    profit: totals.reduce((sum, t) => sum + Number(t.revenue_cad) - Number(t.cost_cad), 0),
    paid: paid?.reduce((sum, t) => sum + Number(t.amount_cad), 0) ?? null,
  };
}
