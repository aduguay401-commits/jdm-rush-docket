import { routingMode } from "@/lib/pipeline/leadRouting";
import { createServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== "Bearer " + secret)
    return new Response(null, { status: 401 });
  if (process.env.HOUSEKEEPING_REPORT_ENABLED !== "true")
    return new Response(null, { status: 204 });

  // Never infer eligibility from the age of pre-cutover or observation-mode leads.
  const from = routingMode() === "live" ? process.env.PIPELINE_QUALIFICATION_FROM : null;
  try {
    const { data, error } = await createServerClient().rpc("weekly_housekeeping_report", {
      p_live_from: from ? new Date(from).toISOString() : null,
    });
    if (error || data?.mode !== "report_only") throw new Error();
    const warnings = [];
    for (const [field, limit] of [
      ["databaseBytes", process.env.HOUSEKEEPING_DB_WARN_BYTES],
      ["objectBytes", process.env.HOUSEKEEPING_FILES_WARN_BYTES],
    ] as const) {
      if (!Number.isSafeInteger(data[field]) || data[field] < 0) throw new Error();
      if (limit && (!Number.isSafeInteger(Number(limit)) || Number(limit) <= 0)) throw new Error();
      if (limit && data[field] >= Number(limit)) warnings.push(field);
    }
    const report = { ...data, warnings };
    if (warnings.length) console.warn("Housekeeping capacity", report);
    else console.info("Housekeeping", report);
    return Response.json(report, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    console.error("Housekeeping report unavailable");
    return new Response(null, { status: 503 });
  }
}
