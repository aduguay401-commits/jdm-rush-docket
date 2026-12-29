import "server-only";

import { sendEmail } from "@/lib/email";
import { createServerClient } from "@/lib/supabase/server";
import { attentionBrief } from "./brief";
import { mentionsSource } from "./sourcePrivacy";
import { routingMode } from "./leadRouting";
import { alertPath } from "./alertsPath";
import { readOrder } from "./store";
import type { Order } from "./types";

type DB = ReturnType<typeof createServerClient>;
export type AlertStatus = "pending" | "sending" | "sent" | "failed" | "unknown" | "cancelled";
type Claim = { alert_id: string; lead_id: string; attempt: number; reason: string | null; recipient?: "Adam" | "Marcus"; returning_customer?: boolean };
const table = "pipeline_handover_alerts";
const adam = "adam@jdmrushimports.ca";
const support = "support@jdmrushimports.ca";

export async function alertTarget(token: string, role: "Adam" | "Marcus"): Promise<string | null> {
  if (!alertPath(token)) return null;
  const { data, error } = await createServerClient().from(table).select("docket_id,recipient").eq("id", token).maybeSingle();
  if (error) throw new Error("Alert lookup failed");
  if ((data?.recipient ?? "Adam") !== role) return "denied";
  return data?.docket_id ?? null;
}

export async function alertStatuses(): Promise<Map<string, AlertStatus>> {
  const db = createServerClient();
  const result = new Map<string, AlertStatus>();
  for (let offset = 0; ; ) {
    const { data, error, count } = await db.from(table).select("docket_id,status", { count: "exact" })
      .order("docket_id").order("revision").range(offset, offset + 499);
    if (!data || error) throw new Error("Cannot read alert status");
    for (const item of data) result.set(item.docket_id, item.status);
    offset += data.length;
    if (!data.length || offset >= (count ?? Infinity)) return result;
  }
}

const clean = (s?: string | null) => s && !mentionsSource(s) ? s.replace(/\s+/g, " ").trim().slice(0, 240) : "";
const escape = (s: string) => s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

function message(job: Claim, order: Order) {
  const path = alertPath(job.alert_id);
  if (!path) throw new Error("Invalid alert ID");
  const url = "https://docket.jdmrushimports.ca" + path;
  const to = job.recipient === "Marcus" ? process.env.MARCUS_EMAIL?.trim() : adam;
  if (!to || !/^[^\s,;<>@]+@[^\s,;<>@]+\.[^\s,;<>@]+$/.test(to)) throw new Error("Invalid staff mailbox");
  const subject = (job.returning_customer ? "Returning customer — " : "Ready to Buy — ") + (clean(order.vehicle) || "Customer handover");
  const brief = attentionBrief(order);
  const lines = [
    [clean(order.name), clean(order.city), clean(order.province)].filter(Boolean).join(" · "),
    clean(order.max) && "Maximum landed budget (CAD) " + clean(order.max),
    clean(brief.why) || (job.returning_customer ? "A customer you managed has written again." : clean(job.reason) || "The customer is ready to purchase."),
    ...brief.details.map(clean),
    brief.next ? "Next step · " + brief.next : "Rush has stepped aside. Please follow up directly.",
  ].filter(Boolean);
  const signature = "Adam & the JDM Rush Team / " + support;
  return {
    from: support, to, subject,
    text: [subject, ...lines, "Open sales dashboard", url, signature].join("\n\n"),
    html: `<div style="font:16px Arial,sans-serif;color:#111"><h2>${escape(subject)}</h2>${lines.map(line =>
      `<p>${escape(line)}</p>`).join("")}<a style="display:inline-block;background:#e55125;color:#0a0a0a;padding:14px;font-weight:bold" href="${url}">Open sales dashboard</a><p>${escape(signature)}</p></div>`,
  };
}

async function deliver(job: Claim): Promise<Exclude<AlertStatus, "pending" | "sending">> {
  // Suppress disabled recipients permanently so later activation cannot send a backlog.
  if (job.recipient === "Marcus" && process.env.HANDOVER_MARCUS_EMAIL_ENABLED !== "true")
    return "cancelled";
  let mail;
  try {
    const order = await readOrder(job.lead_id);
    if (!order || order.rush || order.archived !== null ||
        (job.returning_customer ? order.routing?.returnTo !== job.recipient : !order.ready)) return "cancelled";
    mail = message(job, order);
  } catch {
    return "failed"; // No SMTP submission took place.
  }
  try {
    await sendEmail(mail);
    return "sent";
  } catch (error) {
    // Retry only explicit negative SMTP replies. A lost acknowledgement can follow acceptance.
    const response = error instanceof Error && "responseCode" in error ? Number(error.responseCode) : 0;
    return response >= 400 && response < 600 ? "failed" : "unknown";
  }
}

async function settle(db: DB, job: Claim, status: AlertStatus) {
  const now = Date.now();
  const { data, error } = await db.from(table).update({
    status, updated_at: new Date(now).toISOString(),
    available_at: new Date(now + job.attempt * 60_000).toISOString(),
  }).eq("id", job.alert_id).eq("attempts", job.attempt).eq("status", "sending").select("id").single();
  if (!data || error) throw new Error("Delivery requires reconciliation");
}

export async function dispatchAlerts() {
  if (process.env.HANDOVER_EMAIL_ENABLED !== "true" ||
      routingMode() !== "live" ||
      process.env.DEV_MODE !== "false" || process.env.VERCEL_ENV === "preview")
    return { enabled: false };
  if (!process.env.SMTP_USER || !process.env.SMTP_PASS) throw new Error("Missing SMTP configuration");
  const db = createServerClient();
  const counts = { sent: 0, failed: 0, unknown: 0, cancelled: 0 };
  for (let i = 0; i < 5; i++) {
    const { data, error } = await db.rpc("pipeline_claim_handover");
    if (error) throw new Error("Alert queue unavailable");
    const job: Claim | undefined = data?.[0];
    if (!job) break;
    const status = await deliver(job);
    await settle(db, job, status);
    counts[status]++;
  }
  return { enabled: true, ...counts };
}
