import "server-only";
import { randomUUID } from "node:crypto";
import { createServerClient } from "@/lib/supabase/server";
import { sendEmail } from "@/lib/email";
import { CASL_SENDER_IDENTITY } from "@/lib/nurture/consent";
import { routingMode } from "./leadRouting";
import { mapRecord } from "./mapping";
import { nextCheckin, safeLead, type Checkin } from "./checkins";
import { appendEvent, load, type Loaded } from "./store";

const relay = {role:"Relay",id:null} as const;
const snapshot = (d:Loaded) => mapRecord(d.row,d.signed,d.events);
const enabled = () => routingMode() === "live" && process.env.PIPELINE_CHECKINS_ENABLED === "true" &&
  process.env.DEV_MODE === "false" && process.env.VERCEL_ENV !== "preview";

export async function runCheckins() {
  if (!enabled()) return {enabled:false};
  const db = createServerClient();
  const items = await load(db);
  const counts = {sent:0, archived:0, held:0};
  const unique = new Map<string,number>();
  for (const d of items) {
    const email = d.row.customer_email?.trim().toLowerCase();
    if (email) unique.set(email,(unique.get(email) ?? 0)+1);
  }
  for (const d of items) {
    const due = nextCheckin(snapshot(d).order,d.events,Date.now());
    if (!due || unique.get(due.email) !== 1 || d.row.customer_email?.trim().toLowerCase() !== due.email ||
        d.row.marketing_unsubscribed_at !== null || d.row.is_paused || d.row.deposit_paid || d.row.agreement_signed) continue;
    try {
      const base = {type:"checkin",step:due.step} as const;
      if (due.archive) {
        await appendEvent(db,d,{...base,status:"archive"},relay);
        counts.archived++;
        continue;
      }
      if (!process.env.SMTP_USER || !process.env.SMTP_PASS) throw new Error("Missing SMTP");
      const claim = await appendEvent(db,d,{...base,status:"claim"},relay);
      const [latest] = await load(db,d.row.id);
      const current = latest && snapshot(latest);
      if (!current || current.revision !== claim.revision || !enabled() || !safeLead(current.order) ||
          latest.row.marketing_unsubscribed_at !== null || latest.row.is_paused ||
          latest.row.deposit_paid || latest.row.agreement_signed ||
          current.order.email.trim().toLowerCase() !== due.email || latest.row.customer_email?.trim().toLowerCase() !== due.email)
        throw new Error("Changed after claim");
      const subject = due.step === 1 ? "How’s your vehicle search going?" : "One last check-in about your search";
      const question = due.step === 1 ? "Has your timing changed, or are you ready to look at vehicles in Japan?" :
        "Still interested in finding a vehicle? If I don’t hear back, I’ll leave it here. You can reply anytime.";
      const text = [question,"Rush · JDM Rush Imports","Reply STOP to end search check-ins.",CASL_SENDER_IDENTITY].join("\n\n");
      let status: Checkin["status"] = "unknown";
      try {
        const result = await sendEmail({from:"support@jdmrushimports.ca",to:due.email,subject,text,
          headers:{"Message-ID":"<checkin-"+randomUUID()+"@jdmrushimports.ca>"},
          html:`<div style="font:16px Arial;color:#111;max-width:520px;border-top:4px solid #e55125"><h2>JDM Rush Imports</h2><p>${question}</p><p>Rush · JDM Rush Imports</p><small>Reply STOP to end search check-ins.<br>${CASL_SENDER_IDENTITY}</small></div>`});
        if (result.data.accepted.length && !result.data.rejected.length) status = "sent";
      } catch (error) {
        if (error instanceof Error && "responseCode" in error) status = "failed";
      }
      await appendEvent(db,latest,{...base,status,text},relay);
      if (status === "sent") counts.sent++;
      else counts.held++;
    } catch { counts.held++; } // An uncertain claim is never retried.
  }
  return counts;
}
