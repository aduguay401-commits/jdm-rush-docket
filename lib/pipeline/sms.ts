import "server-only";
import Twilio from "twilio";
import type { createServerClient } from "@/lib/supabase/server";
import { getAppBaseUrl } from "@/lib/urls";
import { containsPrivate, withheld } from "./sourcePrivacy";

type DB = ReturnType<typeof createServerClient>;
export const smsPhone = /^\+[1-9]\d{6,14}$/;
export const smsSid = /^(?:SM|MM)[a-fA-F0-9]{32}$/;
export function smsEnabled() {
  return (
    process.env.PIPELINE_SMS_ENABLED === "true" &&
    process.env.PIPELINE_COMMS_ENABLED === "true" &&
    process.env.DOCKET_PIPELINE_ENABLED === "true" &&
    process.env.DEV_MODE === "false" &&
    !!process.env.TWILIO_ACCOUNT_SID &&
    !!process.env.TWILIO_AUTH_TOKEN &&
    smsPhone.test(process.env.TWILIO_PHONE_NUMBER || "") &&
    getAppBaseUrl().startsWith("https://")
  );
}
export function smsClient() {
  return Twilio(
    process.env.TWILIO_ACCOUNT_SID!,
    process.env.TWILIO_AUTH_TOKEN!,
    { timeout: 10000, autoRetry: false },
  );
}

// Signatures are verified against configured public URLs, never forwarded Host.
export async function signedSms(request: Request, path: string) {
  const token = process.env.TWILIO_AUTH_TOKEN;
  const signature = request.headers.get("x-twilio-signature");
  if (
    !token ||
    !signature ||
    !request.headers
      .get("content-type")
      ?.startsWith("application/x-www-form-urlencoded") ||
    Number(request.headers.get("content-length")) > 32768
  )
    return null;
  const raw = await request.text();
  if (raw.length > 32768) return null;
  const params: Record<string, string> = {};
  for (const [key, value] of new URLSearchParams(raw)) {
    if (key in params || !/^[a-zA-Z0-9_]+$/.test(key)) return null;
    params[key] = value;
  }
  if (
    !Twilio.validateRequest(token, signature, getAppBaseUrl() + path, params) ||
    !process.env.TWILIO_ACCOUNT_SID ||
    params.AccountSid !== process.env.TWILIO_ACCOUNT_SID ||
    !smsSid.test(params.MessageSid)
  )
    return null;
  return params;
}

export async function allowSmsReply(db: DB, docketId: string, phone: string) {
  if (!smsEnabled()) return false;
  const { data, error } = await db.rpc("allow_sms_reply", {
    p_docket: docketId,
    p_phone: phone,
  });
  return !error && data === true;
}

export function callbackPath(docketId: string, attemptId: string) {
  return (
    "/api/webhooks/twilio/sms-delivery?docket=" +
    docketId +
    "&attempt=" +
    attemptId
  );
}
export function safeSms(text: string) {
  return (
    !!text.trim() &&
    text.length <= 1200 &&
    !containsPrivate(text) &&
    !text.includes(withheld)
  );
}

// The outbox has already claimed this unique attempt. Never resend on timeout.
export async function submitSms(
  db: DB,
  job: {
    docketId: string;
    attemptId: string;
    contact: string;
    text: string;
    who: string;
  },
) {
  if (
    !safeSms(job.text) ||
    !(await allowSmsReply(db, job.docketId, job.contact))
  )
    return "failed";
  try {
    const result = await smsClient().messages.create({
      from: process.env.TWILIO_PHONE_NUMBER,
      to: "+" + job.contact,
      body:
        "JDM Rush Imports · " +
        job.who +
        "\n" +
        job.text +
        "\nReply STOP to opt out.",
      statusCallback:
        getAppBaseUrl() + callbackPath(job.docketId, job.attemptId),
    });
    if (["failed", "undelivered", "canceled"].includes(result.status))
      return "failed";
    // Intermediate acceptance is not confirmation. Await the signed callback.
    return null;
  } catch {
    return "unknown";
  }
}
