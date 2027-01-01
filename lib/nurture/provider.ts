import "server-only";
import { sendEmail } from "@/lib/email";
import { containsPrivate } from "@/lib/pipeline/sourcePrivacy";
import { createServerClient } from "@/lib/supabase/server";

export const providerUuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const support = "support@jdmrushimports.ca";

export function providerWebhookKey() {
  const secret = process.env.WEEKLY_RESEND_WEBHOOK_SECRET;
  if (
    process.env.WEEKLY_RECEIPTS_ENABLED !== "true" ||
    !secret ||
    !/^whsec_[\w+/]{24,}={0,2}$/.test(secret)
  )
    return null;
  return Buffer.from(secret.slice(6), "base64");
}

// Run the final consent check after all asynchronous provider preparation.
export async function sendWeeklyEmail(
  mail: Parameters<typeof sendEmail>[0],
  beforeTransport?: () => Promise<boolean>,
) {
  const blocked = { error: "blocked" as const, data: { accepted: [] } };
  const mode = process.env.WEEKLY_MAIL_PROVIDER || "smtp";
  if (mode === "smtp") {
    if (beforeTransport && !(await beforeTransport())) return blocked;
    return sendEmail(mail);
  }
  if (process.env.MAILBOX_BOUNCES_ENABLED === "true") {
    const { checkMailbox } = await import("../pipeline/mailboxes");
    if (await checkMailbox(createServerClient(),mail.to)) throw Error("Email address unavailable");
  }
  const key = process.env.WEEKLY_RESEND_API_KEY;
  if (
    mode !== "resend" ||
    process.env.DEV_MODE !== "false" ||
    process.env.WEEKLY_DELIVERY_ENABLED !== "true" ||
    !key?.startsWith("re_") ||
    !providerWebhookKey()
  )
    throw Error("Weekly provider unavailable");
  const message = mail.headers?.["Message-ID"] || "";
  const local = /^<(?:premium|weekly)-(.+)@jdmrushimports\.ca>$/.exec(message);
  const unsubscribe = mail.listUnsubscribe;
  if (
    !local ||
    !providerUuid.test(local[1]) ||
    mail.from !== support ||
    mail.cc ||
    !mail.html ||
    !mail.text ||
    !/^[^\s@,;<>]+@[^\s@,;<>]+$/.test(mail.to) ||
    !unsubscribe?.oneClick ||
    !/^https:\/\/[^\s<>]+$/.test(unsubscribe.url)
  )
    throw Error("Invalid weekly envelope");
  const headers = {
    "List-Unsubscribe": "<" + unsubscribe.url + ">",
    "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
  };
  if (
    containsPrivate([
      mail.html,
      mail.text,
      mail.subject,
      headers,
      mail.attachments?.map((a) => [a.cid, a.filename]),
    ])
  )
    throw Error("Private content withheld");
  const attachments = (mail.attachments ?? []).map((a) => {
    if (
      !a.cid ||
      !mail.html?.includes("cid:" + a.cid) ||
      a.contentDisposition !== "inline" ||
      !/^image\/(jpeg|png)$/.test(a.contentType || "") ||
      !a.content.length
    )
      throw Error("Invalid weekly photo");
    return {
      content: a.content.toString("base64"),
      filename: a.filename,
      content_type: a.contentType,
      content_id: a.cid,
    };
  });
  // A duplicate local message cannot start a second API request, even when
  // the first result is uncertain. Do not retry via SMTP on any provider error.
  const db = createServerClient();
  const recipient = mail.to.trim().toLowerCase();
  const reservation = await db
    .from("weekly_provider_messages")
    .insert({ message_id: message, recipient_email: recipient })
    .select("token")
    .single();
  const token = reservation.data?.token;
  if (
    reservation.error ||
    typeof token !== "string" ||
    !providerUuid.test(token)
  )
    throw Error("Weekly reservation failed");
  if (beforeTransport && !(await beforeTransport())) return blocked;
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(15000),
    headers: {
      Authorization: "Bearer " + key,
      "Content-Type": "application/json",
      "Idempotency-Key": "weekly/" + token,
    },
    body: JSON.stringify({
      from: "JDM Rush Imports <" + support + ">",
      to: [recipient],
      reply_to: support,
      html: mail.html,
      text: mail.text,
      subject: mail.subject,
      attachments,
      headers,
      tags: [{ name: "weekly_token", value: token }],
    }),
  });
  if (!response.ok) throw Error("Weekly acceptance uncertain");
  const result = await response.json();
  if (typeof result?.id !== "string" || !providerUuid.test(result.id))
    throw Error("Weekly acceptance uncertain");
  const binding = await db.rpc("bind_weekly_provider", {
    p_token: token,
    p_provider: result.id,
    p_recipient: recipient,
    p_wire: null,
  });
  if (binding.error || binding.data !== message)
    throw Error("Weekly acceptance uncertain");
  return { error: null, data: { accepted: [recipient] } };
}
