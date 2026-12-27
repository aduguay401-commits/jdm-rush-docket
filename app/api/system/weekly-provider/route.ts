import { createHmac, timingSafeEqual } from "node:crypto";
import { providerUuid, providerWebhookKey } from "@/lib/nurture/provider";
import { createServerClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
const status = (status: number) => new Response(null, { status });

// Svix signs the exact bytes. Verify before parsing JSON or opening the DB.
async function verify(request: Request, key: Buffer) {
  const id = request.headers.get("svix-id") || "";
  const stamp = request.headers.get("svix-timestamp") || "";
  const signatures = request.headers.get("svix-signature") || "";
  if (
    !/^[\w-]{1,180}$/.test(id) ||
    !/^\d{10}$/.test(stamp) ||
    Math.abs(Date.now() / 1000 - Number(stamp)) > 300 ||
    !signatures ||
    !request.body ||
    Number(request.headers.get("content-length")) > 65536
  )
    return null;
  const stream = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await stream.read();
      if (done) break;
      if ((size += value.length) > 65536) {
        await stream.cancel();
        return null;
      }
      chunks.push(value);
    }
  } finally {
    stream.releaseLock();
  }
  const raw = Buffer.concat(chunks);
  const mac = createHmac("sha256", key)
    .update(id + "." + stamp + ".")
    .update(raw)
    .digest("base64");
  if (
    !signatures
      .split(" ")
      .some(
        (sig) =>
          /^v1,[A-Za-z0-9+/]{43}=$/.test(sig) &&
          timingSafeEqual(Buffer.from(sig.slice(3)), Buffer.from(mac)),
      )
  )
    return null;
  return {
    id,
    event: JSON.parse(new TextDecoder("utf8", { fatal: true }).decode(raw)),
  };
}

export async function POST(request: Request) {
  const key = providerWebhookKey();
  if (!key) return status(503);
  const signed = await verify(request, key).catch(() => null);
  if (!signed) return status(401);
  const event = signed.event,
    data = event?.data;
  const kind =
    event?.type === "email.delivered"
      ? "delivered"
      : event?.type === "email.complained"
        ? "complaint"
        : event?.type === "email.failed"
          ? "failed"
          : event?.type === "email.bounced"
            ? data?.bounce?.type === "Permanent"
              ? "permanent_bounce"
              : "failed"
            : null;
  if (!kind) return status(204);
  const token = data?.tags?.weekly_token;
  if (token === undefined) return status(204); // unrelated account traffic
  if (
    typeof token !== "string" ||
    !providerUuid.test(token) ||
    typeof data.email_id !== "string" ||
    !providerUuid.test(data.email_id) ||
    !Array.isArray(data.to) ||
    data.to.length !== 1 ||
    typeof data.to[0] !== "string" ||
    !/^\S+@\S+$/.test(data.to[0]) ||
    typeof event.created_at !== "string" ||
    !Number.isFinite(Date.parse(event.created_at)) ||
    (data.message_id != null && typeof data.message_id !== "string")
  )
    return status(400);
  try {
    const db = createServerClient();
    const recipient = data.to[0].trim().toLowerCase();
    const binding = await db.rpc("bind_weekly_provider", {
      p_token: token,
      p_provider: data.email_id,
      p_recipient: recipient,
      p_wire: data.message_id ?? null,
    });
    if (binding.error) return status(503);
    if (!binding.data) return status(409);
    const result = await db.rpc("record_weekly_receipt", {
      p_event: "resend:" + signed.id,
      p_message: binding.data,
      p_recipient: recipient,
      p_kind: kind,
      p_occurred: event.created_at,
    });
    if (result.error) return status(503);
    return status(["recorded", "duplicate"].includes(result.data) ? 204 : 409);
  } catch {
    return status(503);
  }
}
