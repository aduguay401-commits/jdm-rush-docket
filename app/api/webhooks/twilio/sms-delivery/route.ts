import { uuid } from "@/lib/dockets/workServer";
import { handleRelay } from "@/lib/pipeline/relay";
import { signedSms, callbackPath, smsPhone } from "@/lib/pipeline/sms";
export const runtime = "nodejs";

export async function POST(request: Request) {
  const url = new URL(request.url);
  const docketId = url.searchParams.get("docket") || "",
    attempt = url.searchParams.get("attempt") || "";
  const path = callbackPath(docketId, attempt);
  if (
    !uuid.test(docketId) ||
    !uuid.test(attempt) ||
    url.pathname + url.search !== path
  )
    return new Response(null, { status: 403 });
  const p = await signedSms(request, path).catch(() => null);
  if (!p || p.From !== process.env.TWILIO_PHONE_NUMBER || !smsPhone.test(p.To))
    return new Response(null, { status: 403 });
  const status =
    p.MessageStatus === "delivered"
      ? "sent"
      : ["undelivered", "failed", "canceled"].includes(p.MessageStatus)
        ? "failed"
        : null;
  if (!status) return new Response(null, { status: 204 });
  try {
    await handleRelay({
      op: "receipt",
      docketId,
      messageId: attempt,
      providerId: p.MessageSid,
      status,
      channel: "SMS",
      threadId: p.To.slice(1),
      contact: p.To.slice(1),
    });
    return new Response(null, { status: 204 });
  } catch {
    return new Response(null, { status: 503 });
  }
}
