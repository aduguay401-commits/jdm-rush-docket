import { getCurrentUserRole, requireAdmin } from "@/lib/admin/auth";
import { createServerClient } from "@/lib/supabase/server";
import { append, deny, fail, rows } from "@/lib/dockets/workServer";
import type { Invoice, Totals } from "@/lib/dockets/work";

export async function GET() {
  if (!(await requireAdmin())) return deny();
  const db = createServerClient();
  const [invoices, totals] = await Promise.all([
    rows<Invoice>(db, "docket_invoices", "docket_id,invoice_type,amount_cad,paid_at"),
    rows<Totals>(db, "docket_deal_current", "*"),
  ]);
  return Response.json({ invoices, totals });
}

export async function POST(request: Request) {
  const { user, role } = await getCurrentUserRole();
  if (!user || role !== "admin") return deny();
  const data = await request.json().catch(() => null);
  const amount = (n: unknown) =>
    typeof n === "number" && Number.isFinite(n) && n >= 0 && n < 1e12 && Number(n.toFixed(2)) === n;
  if (!amount(data?.revenue_cad) || !amount(data?.cost_cad))
    return fail("Enter revenue and direct cost in CAD, to the nearest cent.");
  return append(createServerClient(), "docket_deal_totals", data.docket_id, data.revision, {
    actor_id: user.id,
    revenue_cad: data.revenue_cad,
    cost_cad: data.cost_cad,
  });
}
