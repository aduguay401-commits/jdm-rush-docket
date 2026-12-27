import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

const limit = 4096;
const kinds = new Set(["delivered", "permanent_bounce", "complaint", "failed"]);

async function readBody(request: Request) {
  if (!request.body || Number(request.headers.get("content-length")) > limit)
    return null;
  const reader = request.body.getReader();
  const parts: Uint8Array[] = [];
  let bytes = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) return Buffer.concat(parts);
      bytes += value.length;
      if (bytes > limit) {
        await reader.cancel();
        return null;
      }
      parts.push(value);
    }
  } finally {
    reader.releaseLock();
  }
}

// Only a trusted provider adapter can attest delivery. Never use opens,
// customer replies, or SMTP acceptance as proof. Retries keep eventId and
// occurredAt but sign a new request timestamp.
export async function receipt(request: Request, secret: string) {
  const stamp = request.headers.get("x-weekly-timestamp") || "";
  const signature = request.headers.get("x-weekly-signature") || "";
  if (
    !/^\d{10}$/.test(stamp) ||
    !/^[\da-f]{64}$/i.test(signature) ||
    Math.abs(Date.now() / 1000 - Number(stamp)) > 300
  )
    return null;
  const raw = await readBody(request);
  if (!raw) return null;
  const mac = createHmac("sha256", secret)
    .update(stamp + ".")
    .update(raw)
    .digest();
  if (!timingSafeEqual(mac, Buffer.from(signature, "hex"))) return null;
  const body = JSON.parse(
    new TextDecoder("utf-8", { fatal: true }).decode(raw),
  );
  if (!body || typeof body !== "object" || Object.keys(body).length !== 5)
    return null;
  const { eventId, messageId, recipient, type, occurredAt } = body;
  if (
    typeof eventId !== "string" ||
    !/^[a-zA-Z0-9_.:/+=-]{1,200}$/.test(eventId) ||
    typeof messageId !== "string" ||
    typeof recipient !== "string" ||
    recipient.length > 320 ||
    !/^[^\s@<>]+@[^\s@<>]+$/.test(recipient.trim()) ||
    typeof type !== "string" ||
    !kinds.has(type) ||
    typeof occurredAt !== "string" ||
    !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,6})?Z$/.test(occurredAt) ||
    !Number.isFinite(Date.parse(occurredAt)) ||
    new Date(occurredAt).toISOString().slice(0, 19) !==
      occurredAt.slice(0, 19) ||
    Date.parse(occurredAt) > Date.now() + 300000
  )
    return null;
  const id =
    messageId.startsWith("<") && messageId.endsWith(">")
      ? messageId.slice(1, -1)
      : messageId;
  if (
    !/^(?:weekly|premium)-[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}@jdmrushimports\.ca$/.test(
      id,
    )
  )
    return null;
  return {
    p_event: eventId,
    p_message: "<" + id + ">",
    p_recipient: recipient.trim().toLowerCase(),
    p_kind: type,
    p_occurred: occurredAt,
  };
}
