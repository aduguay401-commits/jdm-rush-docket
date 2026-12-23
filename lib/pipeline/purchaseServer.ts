import "server-only";
import { createServerClient } from "@/lib/supabase/server";
import { PipelineError } from "./contract";
import { filesFor, FILE_BUCKET } from "./files";
import { address } from "./history";
import { mapRecord } from "./mapping";
import { purchasesEnabled } from "./purchaseFlags";
import { decisionAllowed } from "./purchaseRules";
import { appendEvent, load } from "./store";

async function lookup(token: string) {
  if (!purchasesEnabled() || !/^[a-f0-9]{64}$/.test(token)) return null;
  const db = createServerClient();
  const { data, error } = await db.from("pipeline_events").select("docket_id")
    .eq("action->>approvalKey", token).eq("action->>type", "dispatch").maybeSingle();
  if (error) throw new PipelineError("Approval unavailable.", 503);
  if (!data) return null;
  const [docket] = await load(db, data.docket_id);
  if (!docket) return null;
  const { events, row, signed } = docket;
  const action = events.find(e => e.action.type === "dispatch" && e.action.approvalKey === token)?.action;
  if (action?.type !== "dispatch" || !action.offer) return null;
  const { order } = mapRecord(row, signed, events);
  const status = order.msgs.find(m => m.messageId === action.requestId)?.deliveryStatus;
  if (!order.approval || !decisionAllowed(order, action.requestId, Date.now()) ||
      address(order, action.channel) !== action.contact ||
      !status || !["sending","sent","unknown"].includes(status)) return null;
  return { db, docket, approval: order.approval, offer: action.offer };
}

export async function publicOffer(token: string) {
  return (await lookup(token))?.approval ?? null;
}

export async function decide(token: string, id: string, decision: "authorized" | "declined") {
  const found = await lookup(token);
  if (!found || found.approval.id !== id) throw new PipelineError("Approval no longer available.", 409);
  await appendEvent(found.db, found.docket, { type: "decision", decision, approvalId: id,
    offer: found.offer }, { role: "CustomerLink", id: null });
}

export async function offerPhoto(token: string) {
  const found = await lookup(token);
  if (!found?.offer.photoId) return null;
  const id = found.docket.row.id;
  const [file] = await filesFor(id, [found.offer.photoId]);
  if (!file || !["image/jpeg","image/png"].includes(file.mime)) return null;
  const { data, error } = await found.db.storage.from(FILE_BUCKET).download(id + "/" + file.id);
  if (error || !data) return null;
  return new Response(data, { headers: { "Content-Type": file.mime,
    "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
}
