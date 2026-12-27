import "server-only";
import { createServerClient } from "@/lib/supabase/server";
import { handleRelay } from "./relay";
import { allowSmsReply, safeSms, smsClient, smsSid } from "./sms";

export type SmsTurn = {
  channel: "SMS";
  text: string;
  providerId: string;
  contact: string;
  threadId: string;
  docketId: string;
  epoch: number;
  qualification?: unknown;
  matchContext?: string;
};

// Only called after a unique inbound event was saved. A duplicate webhook
// cannot win the same pipeline_traffic_once claim a second time.
export async function smsRush(turn: SmsTurn) {
  const endpoint = process.env.SMS_RUSH_URL;
  const token = process.env.SMS_RUSH_SECRET;
  if (
    !endpoint ||
    !endpoint.startsWith("https://") ||
    !token ||
    token.length < 32 ||
    process.env.PIPELINE_SMS_RUSH_ENABLED !== "true"
  )
    return;
  const db = createServerClient();
  const open = async () => {
    if (!(await allowSmsReply(db, turn.docketId, turn.contact))) return false;
    const gate = await handleRelay({ ...turn, op: "gate" });
    return (
      "active" in gate &&
      gate.active &&
      gate.docketId === turn.docketId &&
      gate.epoch === turn.epoch
    );
  };
  if (!(await open())) return;
  const reply = await fetch(endpoint, {
    method: "POST",
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(60000),
    headers: {
      Authorization: "Bearer " + token,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(turn),
  });
  if (!reply.ok || reply.status === 204) return;
  const draft = await reply.json();
  if (
    typeof draft?.text !== "string" ||
    !safeSms(draft.text) ||
    !(await open())
  )
    return;
  const text =
    "JDM Rush Imports · Rush\n" +
    draft.text.trim() +
    "\nReply STOP to opt out.";
  const result = await smsClient().messages.create({
    from: process.env.TWILIO_PHONE_NUMBER,
    to: "+" + turn.contact,
    body: text,
  });
  if (
    !smsSid.test(result.sid) ||
    ["failed", "undelivered", "canceled"].includes(result.status)
  )
    throw Error("SMS not accepted");
  await handleRelay({
    op: "rush",
    channel: "SMS",
    providerId: result.sid,
    threadId: turn.threadId,
    contact: turn.contact,
    docketId: turn.docketId,
    text,
    at: Date.now(),
  });
}
