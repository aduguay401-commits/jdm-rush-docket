import "server-only";
import { createServerClient } from "@/lib/supabase/server";
import { readyUrl, confirmReady } from "@/lib/nurture/ready";
import { load } from "@/lib/pipeline/store";
import { mapRecord } from "@/lib/pipeline/mapping";
import { containsPrivate } from "@/lib/pipeline/sourcePrivacy";
import type { Snapshot } from "@/lib/nurture/weeklyTypes";

type Customer = { id: string; email: string };
type Trial = {
  id: string;
  docket: string;
  status: string;
  edition: number;
  history: Array<{
    id: string;
    reference: string;
    occurred_at: string;
    snapshot: Snapshot;
    favourite: boolean;
  }>;
};
const validId =
  /^trial-[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}-JRM-[A-F0-9]{12}$/;
async function verified(c: Customer, toggle?: string) {
  const db = createServerClient();
  const { data, error } = await db.rpc("trial_garage", {
    p_customer: c.id,
    p_email: c.email,
    p_toggle: toggle ?? null,
  });
  if (error) throw Error("Trial history unavailable");
  return data as Trial | null;
}

export async function trialHistory(customer: Customer) {
  const t = await verified(customer);
  if (!t) return { trials: [], history: [] };
  const [d] = await load(createServerClient(), t.docket);
  if (
    !d ||
    d.row.customer_id !== customer.id ||
    d.row.customer_email?.trim().toLowerCase() !== customer.email
  )
    return { trials: [], history: [] };
  const criteria = mapRecord(d.row, d.signed, d.events).order.weekly?.search;
  const trials =
    criteria && !containsPrivate(criteria)
      ? [{ id: t.id, status: t.status, criteria, edition: t.edition }]
      : [];
  const history = t.history.flatMap(
    ({ snapshot, id, reference, occurred_at, favourite }) => {
      const { year, make, model, trim, colour, km, deliveredCad, destination } =
        snapshot;
      const vehicle = {
        year,
        make,
        model,
        trim,
        colour,
        km,
        deliveredCad,
        destination,
      };
      if (
        !validId.test(id) ||
        !id.endsWith(reference) ||
        !Number.isFinite(deliveredCad) ||
        containsPrivate(vehicle)
      )
        return [];
      return [
        { id, search_id: t.id, reference, occurred_at, favourite, vehicle },
      ];
    },
  );
  return { trials, history };
}
export async function trialAction(
  customer: Customer,
  action: "ready" | "favourite",
  id: string,
): Promise<boolean> {
  if (!validId.test(id)) return false;
  const t = await verified(customer, action === "favourite" ? id : undefined);
  if (!t?.history.some((item) => item.id === id)) return false;
  if (action === "favourite") return true;
  const link = await readyUrl(t.docket, customer.email);
  return !!link && confirmReady(link.split("/").at(-1)!);
}
