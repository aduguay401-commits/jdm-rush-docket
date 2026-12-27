import { after } from "next/server";
import { createServerClient } from "@/lib/supabase/server";
import { optOutScope } from "@/lib/pipeline/optOut";
import { handleRelay } from "@/lib/pipeline/relay";
import { signedSms, smsEnabled, smsPhone } from "@/lib/pipeline/sms";
import { smsRush } from "@/lib/pipeline/smsRush";

export const runtime = "nodejs";
export const maxDuration = 120;
const ack = () =>
  new Response("<Response/>", { headers: { "Content-Type": "text/xml" } });

export async function POST(request: Request) {
  const p = await signedSms(request, "/api/webhooks/twilio/sms").catch(
    () => null,
  );
  if (!p || !smsPhone.test(p.From) || p.To !== process.env.TWILIO_PHONE_NUMBER)
    return new Response(null, { status: 403 });
  const text = p.Body?.trim() || "";
  // Twilio Advanced Opt-Out handles keyword confirmations. Do not double reply.
  const kind =
    p.OptOutType === "STOP" ||
    /^(STOPALL|CANCEL|END|QUIT|REVOKE|OPTOUT)$/i.test(text) ||
    optOutScope(text) === true
      ? "stop"
      : p.OptOutType === "HELP" || /^(HELP|INFO)$/i.test(text)
        ? "help"
        : p.OptOutType === "START" || /^(START|UNSTOP)$/i.test(text)
          ? "start"
          : "question";
  if (kind !== "stop" && !smsEnabled())
    return new Response(null, { status: 503 });
  const contact = p.From.slice(1);
  try {
    const db = createServerClient();
    const { error } = await db
      .from("pipeline_sms_inbound")
      .upsert(
        { sid: p.MessageSid, phone: contact, kind },
        { onConflict: "sid", ignoreDuplicates: true },
      );
    if (error) throw error;
    if (!smsEnabled() || kind === "help" || kind === "start") return ack();
    const message = text || "[Media received. Ask for a text description.]";
    const inbound = {
      channel: "SMS" as const,
      contact,
      threadId: contact,
      providerId: p.MessageSid,
      text: message,
    };
    const result = await handleRelay({
      ...inbound,
      op: "inbound",
      control: kind !== "question",
      at: Date.now(),
    });
    if (
      kind === "question" &&
      text &&
      !Number(p.NumMedia) &&
      "active" in result &&
      result.active &&
      result.docketId &&
      "qualification" in result &&
      result.qualification?.mode === "live"
    ) {
      const turn = {
        ...inbound,
        docketId: result.docketId,
        epoch: result.epoch,
        qualification: result.qualification,
        ...("matchContext" in result && typeof result.matchContext === "string"
          ? { matchContext: result.matchContext }
          : {}),
      };
      after(async () => {
        try {
          await smsRush(turn);
        } catch {
          console.warn("SMS automation needs review.");
        }
      });
    }
    return ack();
  } catch {
    return new Response(null, { status: 503 });
  }
}
