import { receipt } from "@/lib/nurture/receipts";
import { createServerClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const secret = process.env.WEEKLY_RECEIPTS_SECRET;
  if (
    process.env.WEEKLY_RECEIPTS_ENABLED !== "true" ||
    !secret ||
    secret.trim().length < 32
  )
    return new Response(null, { status: 503 });
  const args = await receipt(request, secret).catch(() => null);
  if (!args) return new Response(null, { status: 401 });
  try {
    const { data, error } = await createServerClient().rpc(
      "record_weekly_receipt",
      args,
    );
    if (!error && (data === "recorded" || data === "duplicate"))
      return new Response(null, { status: 204 });
    if (!error && (data === "conflict" || data === "unmatched"))
      return new Response(null, { status: 409 });
  } catch {
    // Fail closed and allow retries of the same event. No payload logging.
  }
  return new Response(null, { status: 503 });
}
