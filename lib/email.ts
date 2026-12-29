import { containsPrivate } from "./pipeline/sourcePrivacy";
import nodemailer from 'nodemailer';

const transporter = nodemailer.createTransport({
  host: 'smtp.gmail.com',
  port: 465,
  secure: true,
  auth: {
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
  },
});

export async function sendEmail({
  from,
  to,
  cc,
  subject,
  html,
  text,
  attachments,
  headers,
  listUnsubscribe,
}: {
  from: string;
  to: string;
  cc?: string | null;
  subject: string;
  html?: string;
  text?: string;
  attachments?: { filename: string; content: Buffer; contentType?: string; cid?: string; contentDisposition?: "inline" | "attachment" }[];
  headers?: Record<string, string>;
  listUnsubscribe?: {
    url: string;
    mailto?: string;
    oneClick?: boolean;
  };
}) {
  const formattedFrom = from.includes('<')
    ? from
    : `JDM Rush Imports <${from}>`;

  const messageHeaders: Record<string, string> = { ...(headers ?? {}) };
  if (listUnsubscribe) {
    const values = [`<${listUnsubscribe.url}>`];
    if (listUnsubscribe.mailto) {
      values.push(`<mailto:${listUnsubscribe.mailto}>`);
    }
    messageHeaders['List-Unsubscribe'] = values.join(', ');
    if (listUnsubscribe.oneClick) {
      messageHeaders['List-Unsubscribe-Post'] = 'List-Unsubscribe=One-Click';
    }
  }

  if (containsPrivate([formattedFrom, subject, html, text, messageHeaders,
    attachments?.map(({ filename, cid }) => [filename, cid])])) {
    throw new Error("Private content withheld");
  }

  if (process.env.MAILBOX_BOUNCES_ENABLED === "true") {
    const { checkMailbox } = await import("./pipeline/mailboxes");
    const { createServerClient } = await import("./supabase/server");
    if (await checkMailbox(createServerClient(), to)) throw new Error("Email address unavailable");
  }
  const result = await transporter.sendMail({
    from: formattedFrom,
    to,
    ...(cc ? { cc } : {}),
    subject,
    ...(html ? { html } : {}),
    ...(text ? { text } : {}),
    ...(attachments ? { attachments } : {}),
    ...(Object.keys(messageHeaders).length > 0 ? { headers: messageHeaders } : {}),
  });
  return { data: result, error: null };
}
