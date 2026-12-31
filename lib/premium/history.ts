import "server-only";
import type { createServerClient } from "@/lib/supabase/server";
import type { Snapshot } from "@/lib/nurture/weeklyTypes";

type DB = ReturnType<typeof createServerClient>;

// Stable ordering matters when a presentation history spans PostgREST pages.
// Continue until an empty page even if the server enforces a lower row cap.
export async function readPages<T>(
  get: (
    start: number,
    end: number,
  ) => PromiseLike<{ error: unknown; data: T[] | null }>,
) {
  const all: T[] = [];
  for (;;) {
    const { data, error } = await get(all.length, all.length + 199);
    if (error || !data) throw Error("Incomplete match history");
    if (!data.length) return all;
    all.push(...data);
  }
}

export async function matchHistory(db: DB, customer: string, email: string) {
  const [paid, free] = await Promise.all([
    readPages<{ snapshot: Snapshot; favourite: boolean; message_id: string }>((start, end) =>
      db
        .from("premium_presentations")
        .select("snapshot,favourite,message_id,premium_searches!inner(customer_id)")
        .eq("premium_searches.customer_id", customer)
        .eq("accepted", true)
        .order("id")
        .range(start, end),
    ),
    readPages<{ message_id: string; inventory_refs: Snapshot[] | null }>((start, end) =>
      db
        .from("nurture_email_sends")
        .select("inventory_refs,message_id")
        .eq("recipient_email", email)
        .eq("status", "sent")
        .order("id")
        .range(start, end),
    ),
  ]);
  return {
    // Count emails, not individual vehicles. A combined digest has one message ID.
    issue: new Set([
      ...free.filter(row => row.inventory_refs?.length).map(row => row.message_id),
      ...paid.map(row => row.message_id),
    ]).size,
    previous: [
      ...paid.map((row) => row.snapshot),
      ...free.flatMap((row) => row.inventory_refs ?? []),
    ],
    favourites: paid.filter((row) => row.favourite).map((row) => row.snapshot),
  };
}
