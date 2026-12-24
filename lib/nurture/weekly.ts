import "server-only";
import { randomBytes, randomUUID } from "node:crypto";
import { sendEmail } from "@/lib/email";
import { renderJapanMatches } from "@/lib/emails/weeklyMatches";
import { mapRecord } from "@/lib/pipeline/mapping";
import { load } from "@/lib/pipeline/store";
import { createServerClient } from "@/lib/supabase/server";
import { getNurtureUnsubscribeUrl } from "@/lib/urls";
import { weeklyEnabled } from "./preferences";
import { rank } from "./rank";
import { inventory } from "./weeklyInventory";
import type { Match, Search, Snapshot } from "./weeklyTypes";

type DB = ReturnType<typeof createServerClient>;
type Subscription = { id:string; docket_id:string; email:string; anchor_ref:string|null };
type Outcome = "sent" | "skipped" | "failed" | "unknown";

export async function shortlist(search: Search, prior: Match[], anchorRef?: string | null): Promise<Snapshot[]> {
  const initial = rank(search, await inventory(search), prior, anchorRef);
  if (!initial.length) return [];
  const fresh = rank(search, await inventory(search, true), prior, anchorRef);
  return fresh.filter(m => initial.some(old => old.source === m.source && old.ref === m.ref &&
    old.chassis === m.chassis && old.year === m.year)).map(m => ({
      ...m, reference: "JRM-" + randomBytes(6).toString("hex").toUpperCase(),
    }));
}

async function eligible(db: DB, sub: Subscription) {
  const [item] = await load(db,sub.docket_id);
  if (!item) return null;
  const { order, revision } = mapRecord(item.row,item.signed,item.events);
  const email = sub.email.trim().toLowerCase();
  if (!order.weekly?.subscribed || !order.weekly.search || (!order.rush && order.routing?.mode !== "live") || order.stage >= 3 ||
      order.email.trim().toLowerCase() !== email || !/^[^\s@,;<>]+@[^\s@,;<>]+$/.test(email)) return null;
  return { revision, search: order.weekly.search, email, firstName: item.row.customer_first_name || "there",
    prior: (item.row.campaigns ?? []).flatMap(c => c.inventory_refs) };
}

export async function runSubscription(db: DB, sub: Subscription): Promise<Outcome> {
  const before = await eligible(db,sub);
  if (!before) return "skipped";
  const matches = await shortlist(before.search,before.prior,sub.anchor_ref);
  if (!matches.length) return "skipped";
  const latest = await eligible(db,sub);
  if (!latest || JSON.stringify(before) !== JSON.stringify(latest)) return "skipped";
  const { data, error } = await db.from("dockets").select("marketing_unsubscribe_token")
    .eq("id",sub.docket_id).eq("marketing_consent",true).is("marketing_unsubscribed_at",null).maybeSingle();
  if (error) return "failed";
  if (!data?.marketing_unsubscribe_token) return "skipped";
  const url = getNurtureUnsubscribeUrl(data.marketing_unsubscribe_token);
  const mail = renderJapanMatches({firstName:latest.firstName,matches,unsubscribeUrl:url});
  const messageId = "<weekly-" + randomUUID() + "@jdmrushimports.ca>";
  const claim = await db.rpc("claim_outreach",{
    p_docket:sub.docket_id,p_email:latest.email,p_kind:"weekly",p_search:sub.id,
    p_revision:latest.revision,p_snapshots:matches,p_config:{search:latest.search},
    p_subject:mail.subject,p_message:messageId,
  });
  if (claim.error) return "failed";
  if (!claim.data) return "skipped";
  // Never release a claim after handing mail to SMTP. A timeout may mean delivery succeeded.
  let status: Outcome = "unknown";
  try {
    const result = await sendEmail({ ...mail, from:"support@jdmrushimports.ca", to:latest.email,
      headers:{"Message-ID":messageId},listUnsubscribe:{url:url.replace("/nurture/","/api/nurture/"),oneClick:true} });
    if (!result.error && result.data?.accepted?.length) status = "sent";
  } catch { /* An operator must reconcile uncertain delivery. */ }
  const sent_at = status === "sent" ? new Date().toISOString() : null;
  const saved = await db.from("nurture_email_sends").update({status,sent_at}).eq("id",claim.data)
    .eq("status","reserved").select("id").single();
  if (saved.error || !saved.data) return "unknown";
  if (sent_at) {
    await db.from("lead_saved_searches").update({last_sent_at:sent_at}).eq("id",sub.id);
    await db.from("dockets").update({marketing_last_email_at:sent_at}).eq("id",sub.docket_id);
  }
  return status;
}

export async function weeklyCron() {
  if (!weeklyEnabled() || process.env.WEEKLY_DELIVERY_ENABLED !== "true" || process.env.DEV_MODE !== "false")
    return Response.json({disabled:true});
  if (!process.env.NEXT_PUBLIC_APP_URL?.startsWith("https://") || !process.env.SMTP_USER ||
      !process.env.SMTP_PASS || !process.env.WEEKLY_ASNET_URL || !process.env.WEEKLY_ASNET_KEY)
    return Response.json({error:"Weekly delivery configuration missing."},{status:503});
  const db = createServerClient();
  const counts = { sent:0, skipped:0, failed:0, unknown:0 };
  const cutoff = new Date(Date.now()-167*3600000).toISOString();
  let cursor = "";
  for (;;) {
    let query = db.from("lead_saved_searches").select("id,docket_id,email,anchor_ref,dockets!inner(id)")
      .eq("active",true).eq("dockets.marketing_consent",true).is("dockets.marketing_unsubscribed_at",null)
      .or("last_sent_at.is.null,last_sent_at.lt."+cutoff).order("id").limit(100);
    if (cursor) query = query.gt("id",cursor);
    const { data,error } = await query;
    if (error) return Response.json({error:"Search queue unavailable."},{status:503});
    if (!data?.length) break;
    for (const sub of data) {
      cursor = sub.id;
      try { counts[await runSubscription(db,sub)]++; } catch { counts.failed++; }
    }
  }
  return Response.json(counts,{status: counts.unknown || counts.failed ? 503 : 200});
}
