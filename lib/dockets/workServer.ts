import "server-only";
import { createServerClient } from "@/lib/supabase/server";

export const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
export const deny = () => Response.json({ success: false, error: "Unauthorized" }, { status: 403 });
export const fail = (error: string, status = 400) => Response.json({ success: false, error }, { status });
type DB = ReturnType<typeof createServerClient>;

// PostgREST limits every response. Never silently turn truncated work lists into counts.
export async function rows<T>(db: DB, table: string, columns: string, id?: string) {
  const result: T[] = [];
  for (;;) {
    let query = db.from(table).select(columns, { count: "exact" });
    if (id) query = query.eq("docket_id", id);
    if (table === "docket_invoices") query = query.eq("status", "paid");
    const { data, error, count } = await query
      .order(id ? "revision" : table === "docket_invoices" ? "id" : "docket_id")
      .range(result.length, result.length + 499);
    if (error || !data) return null;
    result.push(...(data as unknown as T[]));
    if (!data.length || result.length >= (count ?? result.length)) return result;
  }
}

export async function append(
  db: DB,
  table: "docket_work_log" | "docket_deal_totals",
  id: string,
  revision: number,
  values: Record<string, unknown>,
) {
  if (typeof id !== "string" || !uuid.test(id) || !Number.isSafeInteger(revision) || revision < 0)
    return fail("Invalid docket or revision.");
  const { data, error } = await db
    .from(table)
    .select("revision")
    .eq("docket_id", id)
    .order("revision", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) return fail("Staff storage is unavailable.", 503);
  const conflict = () =>
    fail("Another team member updated this record. Close and refresh before editing.", 409);
  if ((data?.revision ?? 0) !== revision) return conflict();
  // A competing insert at the same revision fails the primary key, even on two servers.
  const write = await db.from(table).insert({ ...values, docket_id: id, revision: revision + 1 });
  if (write.error?.code === "23505") return conflict();
  if (write.error) return fail("No changes saved. Check the docket and try again.", 500);
  return Response.json({ success: true });
}
