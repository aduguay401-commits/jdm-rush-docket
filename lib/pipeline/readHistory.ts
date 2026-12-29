import "server-only";
import { createServerClient } from "@/lib/supabase/server";
import { clean, legacyHistory } from "./legacyHistory";
import type { TimelineMessage } from "./timeline";
import { weeklyEnabled, type Campaign } from "../nurture/preferences";
import { loadPremiumHistory } from "./weeklyHistoryServer";
import { weeklyMessage } from "./weeklyHistory";

async function weeklyHistory(db: DB, id: string, consentSource: string | null) {
  // A delivered edition remains part of the conversation after enrollment closes.
  if (!weeklyEnabled() && consentSource !== "weekly-free-v1:confirmation") return [];
  const result: TimelineMessage[] = [];
  for (let start = 0; ; ) {
    const { data, error, count } = await db.from("nurture_email_sends")
      .select("sent_at,message_id,inventory_refs,match_config", { count: "exact" })
      .eq("docket_id", id).eq("status", "sent")
      .order("sent_at").order("id").range(start, start + 49);
    if (error || !data) throw new Error("Weekly history unavailable");
    for (const campaign of data as Campaign[]) {
      if (campaign.message_id && campaign.match_config?.search)
        result.push(weeklyMessage(campaign));
    }
    start += data.length;
    if (!data.length || start >= (count ?? Infinity)) return result;
  }
}

interface Archived {
  provider_id: string;
  channel: "Email" | "WhatsApp";
  direction: "in" | "out";
  author: string;
  body: string;
  subject: string | null;
  sent_at: string;
}
type DB = ReturnType<typeof createServerClient>;

async function imported(
  db: DB,
  id: string,
  name: string,
): Promise<TimelineMessage[]> {
  const messages: TimelineMessage[] = [];
  for (;;) {
    const { data, error, count } = await db
      .from("pipeline_history")
      .select("provider_id,channel,direction,author,body,subject,sent_at", {
        count: "exact",
      })
      .eq("docket_id", id)
      .order("sent_at")
      .order("channel")
      .order("provider_id")
      .range(messages.length, messages.length + 249);
    if (error || !data) throw new Error("Unavailable history");
    for (const row of data as Archived[]) {
      messages.push({
        messageId: row.channel + ":" + row.provider_id,
        channel: row.channel,
        dir: row.direction,
        who: row.direction === "in" ? name : row.author,
        text: clean(row.body),
        subject: row.subject ? clean(row.subject) : undefined,
        at: Date.parse(row.sent_at),
        source: row.channel === "WhatsApp" ? "Recovered excerpt" : "Recovered",
      });
    }
    if (!data.length || messages.length >= (count ?? Infinity)) return messages;
  }
}

// Rush's native outbound messages don't always have a display ID. Receipts
// also use staff request IDs. Match on provider IDs before merging either.
async function providerIds(db: DB, id: string) {
  const ids = new Set<string>();
  for (let offset = 0; ; ) {
    const { data, error, count } = await db
      .from("pipeline_events")
      .select("provider:action->>providerId", { count: "exact" })
      .eq("docket_id", id)
      .in("action->>type", ["rush", "inbound", "delivery"])
      .order("revision")
      .range(offset, offset + 499);
    if (error || !data) throw new Error("Unavailable history");
    for (const row of data) if (row.provider) ids.add(String(row.provider));
    offset += data.length;
    if (!data.length || offset >= (count ?? Infinity)) return ids;
  }
}

export async function readHistory(id: string) {
  const db = createServerClient();
  const { data: row, error } = await db
    .from("dockets")
    .select("customer_email,customer_first_name,created_at,lead_source,marketing_consent_source")
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error("Unavailable record");
  if (!row) return null;
  const name = row.customer_first_name?.trim() || "Customer";
  const [legacy, archive, weekly, premium] = await Promise.allSettled([
    legacyHistory(db, id, row.customer_email?.trim() ?? "", name),
    Promise.all([imported(db, id, name), providerIds(db, id)]),
    weeklyHistory(db, id, row.marketing_consent_source),
    loadPremiumHistory(db, [id]),
  ]);
  const messages: TimelineMessage[] = [];
  const intake =
    row.lead_source === "find_my_jdm"
      ? "Find My JDM form submitted"
      : row.lead_source === "exact_quote"
        ? "Exact Quote requested"
        : null;
  if (intake && row.created_at && Number.isFinite(Date.parse(row.created_at)))
    messages.push({
      messageId: "intake:" + id,
      who: "System",
      channel: null,
      dir: "sys",
      text: intake,
      at: Date.parse(row.created_at),
    });
  if (premium.status === "fulfilled") messages.push(...(premium.value.get(id) ?? []).map(weeklyMessage));
  if (weekly.status === "fulfilled") messages.push(...weekly.value);
  if (legacy.status === "fulfilled") messages.push(...legacy.value);
  if (archive.status === "fulfilled") {
    const [history, seen] = archive.value;
    for (const m of history) {
      if (!seen.has(m.messageId!.slice(m.channel!.length + 1)))
        messages.push(m);
    }
  }
  return {
    messages,
    ...(process.env.NEXT_PUBLIC_PIPELINE_SMS_ENABLED === "true" && process.env.PIPELINE_SMS_ENABLED === "true"
      ? { smsPhone: await allowedPhone(db,id).catch(() => undefined) } : {}),
    partial: premium.status === "rejected" || weekly.status === "rejected" || legacy.status === "rejected" || archive.status === "rejected",
  };
}

async function allowedPhone(db: DB, id: string) {
  const { allowSmsReply } = await import("./sms");
  const { readOrder } = await import("./store");
  const { normalizeContact } = await import("./routing");
  const order = await readOrder(id);
  const phone = order && normalizeContact("SMS",order.phone);
  return phone && await allowSmsReply(db,id,phone) ? phone : undefined;
}
