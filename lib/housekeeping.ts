import "server-only";
import { inventoryMode } from "./nurture/deliveryConfig.mjs";
import { weeklyStockHealth } from "./inventory/japanStock";
import { createServerClient } from "@/lib/supabase/server";
import { mailboxBytes, notifyAdam, type Warning } from "./housekeepingMail";

type DB = ReturnType<typeof createServerClient>;
type Run = {
  day: string;
  issues: Warning[];
  notified: Warning[];
  finished_at: string | null;
};
const table = "housekeeping_runs";
const date = (now: number) => new Date(now).toISOString().slice(0, 10);
const dayMs = 86400000;

export function threshold(value: number, limit?: string) {
  if (!Number.isSafeInteger(value) || value < 0)
    throw new Error("Invalid measurement");
  if (!limit) return false;
  if (!Number.isSafeInteger(Number(limit)) || Number(limit) <= 0)
    throw new Error("Invalid threshold");
  return value >= Number(limit);
}

export function alertPlan(issues: Warning[], previous?: Run) {
  const active = [...new Set(issues)];
  const carried = active.filter((w) => previous?.notified.includes(w));
  const pending = active.filter(
    (w) =>
      !carried.includes(w) &&
      ((w !== "failed" && w !== "mailbox") || previous?.issues.includes(w)),
  );
  return { carried, pending };
}

async function record(db: DB, day: string, issues: Warning[], previous?: Run) {
  const { carried, pending } = alertPlan(issues, previous);
  const { error } = await db
    .from(table)
    .update({
      finished_at: new Date().toISOString(),
      issues,
      notified: carried,
    })
    .eq("day", day);
  if (error) throw new Error("Run log unavailable");
  if (pending.length && (await notifyAdam(pending))) {
    const result = await db
      .from(table)
      .update({ notified: [...carried, ...pending] })
      .eq("day", day);
    if (result.error) throw new Error("Alert log unavailable");
  }
}

export async function measure(
  db: DB,
  from: string | null,
  automation: boolean,
) {
  const { data, error } = await db.rpc("weekly_housekeeping_report", {
    p_live_from: from,
  });
  if (error || data?.mode !== "report_only")
    throw new Error("Report unavailable");
  const warnings: Warning[] = [];
  if (threshold(data.databaseBytes, process.env.HOUSEKEEPING_DB_WARN_BYTES))
    warnings.push("databaseBytes");
  if (threshold(data.objectBytes, process.env.HOUSEKEEPING_FILES_WARN_BYTES))
    warnings.push("objectBytes");
  let gmailBytes: number | null = null;
  if (process.env.HOUSEKEEPING_GMAIL_ENABLED === "true") {
    try {
      gmailBytes = await mailboxBytes();
      if (threshold(gmailBytes, process.env.HOUSEKEEPING_GMAIL_WARN_BYTES))
        warnings.push("gmailBytes");
    } catch {
      warnings.push("mailbox");
    }
  }
  if (inventoryMode(process.env) === "catalog" && process.env.WEEKLY_STOCK_MONITOR_ENABLED === "true" &&
      (!process.env.VERCEL_ENV || process.env.VERCEL_ENV === "production")) {
    const stock = await weeklyStockHealth();
    // The Friday check runs several hours before the morning queue. Escalate
    // separately even if an earlier stale-stock warning was already delivered.
    const now = new Date();
    const local = new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Winnipeg", weekday: "short", hourCycle: "h23", hour: "2-digit",
    }).formatToParts(now);
    const friday = local.some((p) => p.type === "weekday" && p.value === "Fri");
    const hour = Number(local.find((p) => p.type === "hour")?.value);
    const horizon = now.setUTCMinutes(0, 0, 0) + (10 - hour) * 3600000;
    if (friday && (stock.state !== "fresh" || stock.expiresAt < horizon))
      warnings.push("weeklyRefresh");
    else if (stock.state !== "fresh") warnings.push("weeklyStock");
  }
  let cleanup = null;
  if (automation && process.env.HOUSEKEEPING_CLEANUP_ENABLED === "true") {
    if (!from || process.env.DEV_MODE !== "false")
      throw new Error("Live routing required");
    const result = await db.rpc("housekeeping_cleanup", { p_live_from: from });
    if (result.error || typeof result.data?.paused !== "boolean")
      throw new Error("Cleanup failed");
    cleanup = result.data;
    if (cleanup.paused) warnings.push("volume");
  }
  return {
    ...data,
    gmailBytes,
    warnings,
    cleanup,
    mode: cleanup ? "maintenance" : "report_only",
  };
}

export async function housekeeping(request: Request, watch = false) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== "Bearer " + secret)
    return new Response(null, { status: 401 });
  if (!watch && process.env.MAILBOX_BOUNCES_ENABLED === "true") {
    try {
      const { cleanupBounces } = await import("./pipeline/mailboxes");
      await cleanupBounces(createServerClient());
    } catch { console.warn("Mailbox cleanup deferred"); }
  }
  const automation = process.env.HOUSEKEEPING_AUTOMATION_ENABLED === "true";
  if (
    process.env.HOUSEKEEPING_REPORT_ENABLED !== "true" ||
    (watch && !automation)
  )
    return new Response(null, { status: 204 });

  try {
    const db = createServerClient();
    const now = Date.now();
    const day = date(now);
    let previous: Run | undefined;
    if (automation) {
      const rows = await db
        .from(table)
        .select("day,issues,notified,finished_at")
        .gte("day", date(now - dayMs))
        .order("day", { ascending: false });
      if (rows.error || !rows.data) throw new Error();
      previous = rows.data.find((r) => r.day !== day);
      const current = rows.data.find((r) => r.day === day);
      if (current?.finished_at || (current && !watch))
        return new Response(null, { status: 204 });
      if (!current) {
        const { error } = await db.from(table).insert({ day });
        if (error?.code === "23505") return new Response(null, { status: 204 });
        if (error) throw new Error();
      }
      if (watch) {
        await record(db, day, ["missed"], previous);
        return new Response(null, { status: 204 });
      }
    }
    let report;
    try {
      const { routingMode } = await import("./pipeline/leadRouting");
      const from =
        routingMode() === "live"
          ? process.env.PIPELINE_QUALIFICATION_FROM
          : null;
      report = await measure(
        db,
        from ? new Date(from).toISOString() : null,
        automation,
      );
      if (automation && report.cleanup && !report.cleanup.paused) {
        // Only expire resolved housekeeping telemetry. Customer and audit logs are separate.
        const result = await db
          .from(table)
          .delete()
          .lt("day", date(now - 30 * dayMs))
          .eq("issues", "{}")
          .not("finished_at", "is", null);
        if (result.error) throw new Error();
      }
    } catch {
      if (automation) await record(db, day, ["failed"], previous);
      throw new Error();
    }
    if (automation) await record(db, day, report.warnings, previous);
    if (report.warnings.length) console.warn("Housekeeping capacity", report);
    else console.info("Housekeeping", report);
    return Response.json(report, {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch {
    console.error("Housekeeping report unavailable");
    return new Response(null, { status: 503 });
  }
}
