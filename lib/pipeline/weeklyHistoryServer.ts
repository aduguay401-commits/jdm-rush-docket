import "server-only";
import type { createServerClient } from "@/lib/supabase/server";
import type { Campaign } from "@/lib/nurture/preferences";
import type { Search, Snapshot } from "@/lib/nurture/weeklyTypes";

type DB = ReturnType<typeof createServerClient>;
interface Sub {
  id: string;
  docket_id: string;
  customer_id: string;
  recipient_email: string;
}
interface Dispatch {
  customer_id: string;
  message_id: string;
  recipient_email: string;
  finished_at: string;
  sections: { id: string; search: Search; items: Snapshot[] }[];
}

export function premiumCampaigns(
  subs: Sub[],
  sends: Dispatch[],
  favourites: Set<string>,
) {
  const byId = new Map(subs.map((sub) => [sub.id, sub]));
  const grouped = new Map<string, Campaign[]>();
  for (const send of sends) {
    for (const section of send.sections) {
      const sub = byId.get(section.id);
      if (
        !sub ||
        sub.customer_id !== send.customer_id ||
        sub.recipient_email !== send.recipient_email
      )
        continue;
      const history = grouped.get(sub.docket_id) ?? [];
      history.push({
        message_id: send.message_id,
        sent_at: send.finished_at,
        inventory_refs: section.items.map((item) => ({
          ...item,
          favourite: favourites.has(item.reference),
        })),
        match_config: { search: section.search },
      });
      grouped.set(sub.docket_id, history);
    }
  }
  return grouped;
}

async function pages<T>(
  query: (
    start: number,
  ) => PromiseLike<{ error: unknown; data: unknown[] | null }>,
) {
  const result: T[] = [];
  for (;;) {
    const { data, error } = await query(result.length);
    if (error || !data) throw new Error("Weekly history unavailable");
    result.push(...(data as T[]));
    if (data.length < 100) return result;
  }
}

// Scope before querying dispatches. A digest can cover several dockets, and the
// caller gets only the section that was accepted for this search and mailbox.
export async function loadPremiumHistory(
  db: DB,
  ids: string[],
  email?: string,
) {
  if (process.env.PREMIUM_ENABLED !== "true" || !ids.length)
    return new Map<string, Campaign[]>();
  const subscriptions = await pages<Sub>((start) =>
    db
      .from("premium_searches")
      .select("id,docket_id,customer_id,recipient_email")
      .in("docket_id", ids)
      .order("id")
      .range(start, start + 99),
  );
  const subs = email
    ? subscriptions.filter((sub) => sub.recipient_email === email)
    : subscriptions;
  if (!subs.length) return new Map<string, Campaign[]>();
  const customers = [...new Set(subs.map((sub) => sub.customer_id))];
  const [sent, saved] = await Promise.all([
    pages<Dispatch>((start) =>
      db
        .from("premium_dispatch_history")
        .select("customer_id,recipient_email,finished_at,message_id,sections")
        .eq("status", "accepted")
        .in("customer_id", customers)
        .order("finished_at")
        .order("message_id")
        .range(start, start + 99),
    ),
    pages<{ reference: string }>((start) =>
      db
        .from("premium_presentations")
        .select("reference")
        .eq("accepted", true)
        .eq("favourite", true)
        .in(
          "search_id",
          subs.map((sub) => sub.id),
        )
        .order("reference")
        .range(start, start + 99),
    ),
  ]);
  return premiumCampaigns(subs, sent, new Set(saved.map((s) => s.reference)));
}
