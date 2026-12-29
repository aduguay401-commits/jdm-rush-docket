import { isPilot, pilotAddress } from "./pilot";
import "server-only";

import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from "node:crypto";

import { routingMode } from "@/lib/pipeline/leadRouting";
import { mapRecord } from "@/lib/pipeline/mapping";
import { appendEvent, load } from "@/lib/pipeline/store";
import { createServerClient } from "@/lib/supabase/server";
import { getAppBaseUrl } from "@/lib/urls";

const lifetime = 30 * 86400000;
const purpose = Buffer.from("jdm-rush:ready:v1");
const hash = (value: string) =>
  createHash("sha256").update(value).digest("hex");
const normalize = (email: string) => email.trim().toLowerCase();

function key() {
  const secret = process.env.WEEKLY_READY_SECRET?.trim();
  return (pilotAddress() || process.env.WEEKLY_TRIALS_ENABLED === "true") &&
    secret &&
    secret.length >= 32
    ? createHash("sha256").update(secret).digest()
    : null;
}

export async function readyUrl(
  docketId: string,
  email: string,
): Promise<string | null> {
  const secret = key();
  if (!secret || !docketId || !normalize(email) || (pilotAddress() && !isPilot(email))) return null;
  const nonce = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", secret, nonce);
  cipher.setAAD(purpose);
  const data = JSON.stringify({
    docketId,
    recipient: hash(normalize(email)),
    expires: Date.now() + lifetime,
  });
  const token = Buffer.concat([
    nonce,
    cipher.update(data),
    cipher.final(),
    cipher.getAuthTag(),
  ]).toString("base64url");
  return getAppBaseUrl() + "/nurture/ready/" + token;
}

// A preview or mail scanner can validate the link but never load or change an order.
function decode(token: string) {
  const secret = key();
  if (!secret || !/^[A-Za-z0-9_-]{64,512}$/.test(token)) return null;
  const bytes = Buffer.from(token, "base64url");
  if (bytes.toString("base64url") !== token) return null;
  try {
    const decipher = createDecipheriv(
      "aes-256-gcm",
      secret,
      bytes.subarray(0, 12),
    );
    decipher.setAAD(purpose);
    decipher.setAuthTag(bytes.subarray(-16));
    const body = Buffer.concat([
      decipher.update(bytes.subarray(12, -16)),
      decipher.final(),
    ]);
    const data: { docketId: string; recipient: string; expires: number } =
      JSON.parse(body.toString());
    return data.expires > Date.now() ? data : null;
  } catch {
    return null;
  }
}

export function available(token: string) {
  return Boolean(decode(token)) && routingMode() === "live";
}

export async function confirmReady(token: string) {
  const link = decode(token);
  if (!link || routingMode() !== "live") return false;
  const db = createServerClient();
  const providerId = "ready:" + hash(token);
  for (let attempt = 0; attempt < 3; attempt++) {
    const [docket] = await load(db, link.docketId);
    if (
      !docket ||
      docket.row.id !== link.docketId ||
      hash(normalize(docket.row.customer_email ?? "")) !== link.recipient
    )
      return false;
    const { order } = mapRecord(docket.row, docket.signed, docket.events);
    if (hash(normalize(order.email)) !== link.recipient) return false;
    if (
      docket.events.some(
        ({ action }) =>
          action.type === "qualification" &&
          action.origin === "confirmation" &&
          action.providerId === providerId,
      )
    )
      return true;
    if (
      order.archived ||
      order.routing?.mode !== "live" ||
      order.routing.optedOut === true
    )
      return false;
    if (order.ready && !order.rush) return true;
    try {
      // The revision insert and Adam's alert are atomic. Never wake Rush or replace a human owner.
      await appendEvent(
        db,
        docket,
        {
          type: "qualification",
          live: true,
          origin: "confirmation",
          providerId,
          signal: "ready",
          promote: true,
          fromNurturing: order.routing.workspace === "nurturing",
          facts: { intent: "I'm ready to buy now" },
          reason:
            "Customer confirmed Ready to Buy by email. Follow up directly.",
        },
        { id: null, role: "Relay" },
      );
      return true;
    } catch (error) {
      // A concurrent write wins the revision. Reload before deciding whether to append.
      if (
        attempt === 2 ||
        !(error instanceof Error && "status" in error && error.status === 409)
      )
        throw error;
    }
  }
  return false;
}
