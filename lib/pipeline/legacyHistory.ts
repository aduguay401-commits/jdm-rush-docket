import "server-only";

import { parse } from "node-html-parser";

import type { createServerClient } from "@/lib/supabase/server";
import type { TimelineMessage } from "./timeline";

type DB = ReturnType<typeof createServerClient>;
type Row = { id: string; docket_id: string };
type Email = Row & {
  sent_at: string;
  email_type: string;
  recipient_email: string | null;
  subject: string | null;
  body_snapshot: string | null;
};
type Question = Row & {
  created_at: string;
  question_text: string;
  answered_at: string | null;
  answer_text: string | null;
};
type Sms = Row & {
  created_at: string;
  sms_type: string;
  status: string;
  twilio_sid: string | null;
  body: string | null;
};

// Notifications to staff share email_log with customer mail. In particular,
// email_4_report_ready and customer_followup_question_sent are internal.
const customerMail = new Set([
  "email_1_customer_welcome",
  "email_2_questions_sent",
  "email_3_answers_received",
  "email_5_customer_approval_next_steps",
  "email_6_agreement_sent",
  "email_6_signed_agreement",
  "quote_exact_estimate",
  "manual_reminder",
]);

async function rows<T extends Row>(
  db: DB,
  docketId: string,
  table: string,
  fields: string,
) {
  const result = new Map<string, T>();
  for (let offset = 0; ; ) {
    const { data, error, count } = await db
      .from(table)
      .select("id,docket_id," + fields, { count: "exact" })
      .eq("docket_id", docketId)
      .order("id")
      .range(offset, offset + 199);
    // SMS telemetry is optional on installations predating migration 017.
    if (
      table === "sms_log" &&
      (error?.code === "42P01" || error?.code === "PGRST205")
    )
      break;
    if (error || !data) throw new Error("Unable to read communication history");
    for (const row of data as unknown as T[]) {
      if (row.id && row.docket_id === docketId) result.set(row.id, row);
    }
    offset += data.length;
    if (!data.length || offset >= (count ?? Infinity)) break;
  }
  return [...result.values()];
}

function snapshotText(body: string) {
  if (!/<[a-z!]/i.test(body)) return body;
  const doc = parse(body);
  for (const node of doc.querySelectorAll(
    "head,style,script,template,noscript,svg,[hidden]",
  ))
    node.remove();
  for (const node of doc.querySelectorAll("[style]")) {
    if (
      /display\s*:\s*none|visibility\s*:\s*hidden/i.test(
        node.getAttribute("style") ?? "",
      )
    )
      node.remove();
  }
  return doc.structuredText;
}

export function clean(text: string) {
  // Keep public inventory references but never reproduce bearer URLs or tracking parameters.
  return text
    .replace(/https?:\/\/[^\s<>]+/gi, (value) =>
      /^https?:\/\/(?:www\.)?jdmrushimports\.ca\/browse-inventory\/[a-z0-9-]+\/?$/i.test(
        value,
      )
        ? value
        : "[link omitted]",
    )
    .replace(
      /\/(?:report|questions|account|approve|agreement|nurture|api|customer)\/[^\s<>]+/gi,
      "[link omitted]",
    )
    .replace(
      /\b[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}\b/gi,
      "[private reference]",
    )
    .trim();
}

export async function legacyHistory(
  db: DB,
  docketId: string,
  email: string,
  name: string,
): Promise<TimelineMessage[]> {
  const fields = "created_at,question_text,answered_at,answer_text";
  const [mail, staffQuestions, customerQuestions, sms] = await Promise.all([
    rows<Email>(
      db,
      docketId,
      "email_log",
      "sent_at,email_type,recipient_email,subject,body_snapshot",
    ),
    rows<Question>(db, docketId, "marcus_questions", fields),
    rows<Question>(db, docketId, "customer_questions", fields),
    rows<Sms>(
      db,
      docketId,
      "sms_log",
      "created_at,sms_type,status,twilio_sid,body",
    ),
  ]);
  const recipient = email.trim().toLowerCase();
  const customer = name.trim() || "Customer";
  const messages: TimelineMessage[] = [];
  for (const row of mail) {
    if (!recipient || row.recipient_email?.trim().toLowerCase() !== recipient)
      continue;
    if (
      !customerMail.has(row.email_type) &&
      !/^sequence_[ABC]_step_[123]$/.test(row.email_type)
    )
      continue;
    const subject = clean(row.subject ?? "");
    const text = clean(snapshotText(row.body_snapshot ?? ""));
    if (/\bdev[ _]mode\b/i.test(subject + " " + text)) continue;
    messages.push({
      messageId: "legacy:email:" + row.id,
      at: Date.parse(row.sent_at),
      channel: "Email",
      dir: "out",
      source: "Email log",
      who: "JDM Rush Imports",
      subject,
      text: text || "Email body unavailable.",
    });
  }

  // Portal questions are saved independently of the invitation email. Preserve
  // the actual author and timestamp of each side without claiming an email send.
  function portal(row: Question, fromCustomer: boolean) {
    const id = "legacy:" + (fromCustomer ? "customer:" : "staff:") + row.id;
    messages.push({
      messageId: id,
      at: Date.parse(row.created_at),
      channel: null,
      source: "Customer portal · archived",
      dir: fromCustomer ? "in" : "out",
      who: fromCustomer ? customer : "JDM Rush Imports",
      text: clean(row.question_text),
    });
    if (row.answer_text && row.answered_at)
      messages.push({
        messageId: id + ":answer",
        at: Date.parse(row.answered_at),
        channel: null,
        source: "Customer portal · archived",
        dir: fromCustomer ? "out" : "in",
        who: fromCustomer ? "JDM Rush Imports" : customer,
        text: clean(row.answer_text),
      });
  }
  for (const row of staffQuestions) portal(row, false);
  for (const row of customerQuestions) portal(row, true);
  for (const row of sms) {
    if (
      row.sms_type !== "questions_sent" ||
      !row.twilio_sid ||
      !row.body ||
      !["sent", "delivered"].includes(row.status)
    )
      continue;
    messages.push({
      messageId: "legacy:sms:" + row.id,
      at: Date.parse(row.created_at),
      channel: "SMS",
      dir: "out",
      who: "JDM Rush Imports",
      source: "SMS log",
      text: clean(row.body),
    });
  }
  return messages
    .filter((m) => m.text && Number.isFinite(m.at))
    .sort((a, b) => a.at - b.at);
}
