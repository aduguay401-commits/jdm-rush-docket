import { getCurrentUserRole, requireAdminOrAgent } from "@/lib/admin/auth";
import { createServerClient } from "@/lib/supabase/server";
const fail = (status: number) => new Response(null, { status });
const valid = (id: unknown): id is string =>
  typeof id === "string" && /^[a-f0-9-]{36}$/i.test(id);

export async function GET(request: Request) {
  if (!(await requireAdminOrAgent())) return fail(403);
  if (process.env.PREMIUM_ENABLED !== "true") return fail(404);
  const id = new URL(request.url).searchParams.get("docketId");
  if (!valid(id)) return fail(400);
  const db = createServerClient();
  const docket = await db
    .from("dockets")
    .select("customer_id")
    .eq("id", id)
    .maybeSingle();
  if (docket.error) return fail(503);
  if (!docket.data?.customer_id) return fail(404);
  const customer = docket.data.customer_id;
  const [balance, credit] = await Promise.all([
    db
      .from("premium_billing_accounts")
      .select("balance,review")
      .eq("customer_id", customer)
      .maybeSingle(),
    db
      .from("premium_credits")
      .select("kind,cents")
      .eq("customer_id", customer)
      .eq("order_id", id),
  ]);
  if (balance.error || credit.error) return fail(503);
  if (!balance.data) return fail(404);
  return Response.json(
    {
      creditCents: balance.data.balance,
      review: balance.data.review,
      securedCents: Math.abs(
        credit.data.find((r) => r.kind === "secured")?.cents ?? 0,
      ),
      appliedCents: credit.data.find((r) => r.kind === "applied")?.cents ?? 0,
    },
    { headers: { "Cache-Control": "private,no-store" } },
  );
}

export async function POST(request: Request) {
  const { role, user } = await getCurrentUserRole();
  if (
    !user ||
    role !== "admin" ||
    request.headers.get("origin") !== new URL(request.url).origin
  )
    return fail(403);
  if (
    process.env.PREMIUM_ENABLED !== "true" ||
    process.env.PREMIUM_FEE_INVOICES_ENABLED !== "true"
  )
    return fail(404);
  const input = await request.json().catch(() => null);
  if (
    !valid(input?.docketId) ||
    !Number.isSafeInteger(input.exportFeeCents) ||
    input.exportFeeCents <= 0 ||
    input.exportFeeCents > 2147483647
  )
    return fail(400);
  const { data, error } = await createServerClient().rpc("premium_issue_fee", {
    p_order: input.docketId,
    p_export_fee: input.exportFeeCents,
    p_actor: user.id,
  });
  if (error || data !== true) return fail(409);
  return Response.json({ ok: true });
}
