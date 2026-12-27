import { createServerClient } from "@/lib/supabase/server";
import { premiumCustomer } from "@/lib/premium/customer";
import { parseSearch } from "@/lib/premium/criteria";
import { billingSummary } from "@/lib/premium/billing";
import { stripeEnabled } from "@/lib/premium/stripe";
import { readyUrl, confirmReady } from "@/lib/nurture/ready";
import { containsPrivate } from "@/lib/pipeline/sourcePrivacy";
import { trialAction, trialHistory } from "@/lib/premium/trialHistory";
import { readPages } from "@/lib/premium/history";
import type { Snapshot } from "@/lib/nurture/weeklyTypes";

export const dynamic = "force-dynamic";
const fail = (
  status = 409,
  error = "We couldn't update this search. Refresh and try again.",
) => Response.json({ error }, { status });
const unavailable = () =>
  fail(503, "Weekly Matches is temporarily unavailable.");
function vehicle(s: Snapshot) {
  const { year, make, model, trim, colour, km, deliveredCad, destination } = s;
  const visible = {
    year,
    make,
    model,
    trim,
    colour,
    km,
    deliveredCad,
    destination,
  };
  if (containsPrivate(visible)) throw Error("Private details");
  return visible;
}
export async function GET(req: Request) {
  try {
    const c = await premiumCustomer(req);
    if (!c) return fail(403, "Sign in with your verified Garage account.");
    const db = createServerClient();
    const [searches, billing, trial] = await Promise.all([
      db
        .from("premium_searches")
        .select("id,status,criteria,period_end,next_run_at,cancel_at_end")
        .eq("customer_id", c.id)
        .eq("recipient_email", c.email)
        .order("created_at"),
      billingSummary(c.id),
      trialHistory(c),
    ]);
    if (searches.error) return unavailable();
    const ids = searches.data.map((s) => s.id);
    const paid = ids.length
      ? await readPages<{
          id: string;
          search_id: string;
          occurred_at: string;
          reference: string;
          snapshot: Snapshot;
          favourite: boolean;
        }>((start, end) =>
          db
            .from("premium_presentations")
            .select("id,search_id,occurred_at,reference,snapshot,favourite")
            .eq("accepted", true)
            .eq("recipient_email", c.email)
            .in("search_id", ids)
            .order("occurred_at", { ascending: false })
            .order("position")
            .order("id")
            .range(start, end),
        )
      : [];
    const history = [
      ...trial.history,
      ...paid.map(({ snapshot, ...rest }) => ({
        ...rest,
        vehicle: vehicle(snapshot),
      })),
    ].sort((a, b) => Date.parse(b.occurred_at) - Date.parse(a.occurred_at));
    return Response.json(
      {
        billingEnabled: stripeEnabled(),
        billing,
        searches: searches.data,
        history,
        trials: trial.trials,
      },
      { headers: { "Cache-Control": "private,no-store" } },
    );
  } catch {
    return unavailable();
  }
}

export async function POST(req: Request) {
  try {
    const c = await premiumCustomer(req);
    if (!c) return fail(403, "Sign in with your verified Garage account.");
    const body = await req.json().catch(() => null);
    if (!body || typeof body.action !== "string") return fail(400);
    const { id, action } = body;
    if (
      (action === "ready" || action === "favourite") &&
      typeof id === "string" &&
      id.startsWith("trial-")
    ) {
      return (await trialAction(c, action, id))
        ? Response.json({ id })
        : fail(404);
    }
    if (
      action !== "create" &&
      (typeof id !== "string" || !/^[0-9a-f-]{36}$/i.test(id))
    )
      return fail(400);
    const db = createServerClient();
    if (action === "ready" || action === "favourite") {
      const { data: m } = await db
        .from("premium_presentations")
        .select("id,search_id,favourite")
        .eq("accepted", true)
        .eq("id", id)
        .eq("recipient_email", c.email)
        .maybeSingle();
      if (!m) return fail(404);
      const { data: search } = await db
        .from("premium_searches")
        .select("docket_id")
        .eq("id", m.search_id)
        .eq("customer_id", c.id)
        .eq("recipient_email", c.email)
        .maybeSingle();
      if (!search) return fail(404);
      if (action === "ready") {
        const link = await readyUrl(search.docket_id, c.email);
        if (!link || !(await confirmReady(link.split("/").at(-1)!)))
          return fail();
      } else {
        const res = await db
          .from("premium_presentations")
          .update({ favourite: !m.favourite })
          .eq("id", id)
          .eq("favourite", m.favourite)
          .select("id")
          .single();
        if (res.error) return fail();
      }
      return Response.json({ id });
    }
    if (action === "create" || action === "edit") {
      const criteria = parseSearch(body.criteria);
      if (!criteria)
        return fail(400, "Check the vehicle, destination and search limits.");
      if (action === "create") {
        const inserted = await db
          .from("premium_searches")
          .insert({ customer_id: c.id, recipient_email: c.email, criteria })
          .select("id")
          .single();
        return inserted.error
          ? fail()
          : Response.json({ id: inserted.data.id });
      }
      if (criteria.notes?.trim())
        return fail(
          400,
          "Please confirm additional requirements with us before editing a running search.",
        );
      const result = await db
        .from("premium_searches")
        .update({ criteria })
        .eq("customer_id", c.id)
        .eq("recipient_email", c.email)
        .eq("id", id)
        .neq("status", "ended")
        .select("id")
        .single();
      return result.error ? fail() : Response.json({ id });
    }
    if (action === "resume") {
      const result = await db.rpc("premium_resume", {
        p_customer: c.id,
        p_search: id,
      });
      return result.error || result.data !== true
        ? fail()
        : Response.json({ id });
    }
    if (action === "cancel") {
      const result = await db.rpc("premium_cancel", {
        p_customer: c.id,
        p_search: id,
        p_email: c.email,
      });
      return result.error || result.data !== true
        ? fail()
        : Response.json({ id });
    }
    return fail(400);
  } catch {
    return unavailable();
  }
}
