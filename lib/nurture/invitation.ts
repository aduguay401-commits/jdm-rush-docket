import "server-only";

import { createHash, randomUUID } from "node:crypto";
import { LOGO_URL, SUPPORT_EMAIL } from "@/lib/emails/weeklyMatches";
import { escapeHtml } from "@/lib/html";
import { mapRecord } from "@/lib/pipeline/mapping";
import { containsPrivate } from "@/lib/pipeline/sourcePrivacy";
import { load } from "@/lib/pipeline/store";
import { createServerClient } from "@/lib/supabase/server";
import {
  getAppBaseUrl,
  getNurtureOptInUrl,
  getNurtureUnsubscribeUrl,
} from "@/lib/urls";
import { trialAvailable } from "./activation";
import { CASL_SENDER_IDENTITY } from "./consent";
import { providerWebhookKey, sendWeeklyEmail } from "./provider";
import { readyUrl } from "./ready";
import { weeklyDestination } from "./weeklyInventory";

type RecordData = Awaited<ReturnType<typeof load>>[number];
type DB = ReturnType<typeof createServerClient>;
const hash = (value: unknown) =>
  createHash("sha256").update(JSON.stringify(value)).digest("hex");
const campaign = "weekly-invitation-v1";
const intro =
  "We can search Japan for you. Get up to three matching vehicles per week for three weeks, with estimated prices delivered to your city. No card or automatic charges.";
const confirm =
  "Review your vehicle and destination before confirming your search.";
const start = "Start my free search";
const ready = "I’m ready to buy now";
const stop = "Unsubscribe";
const signature = "Adam & the JDM Rush Team";

export function renderInvitation(
  vehicle: string,
  links: { offer: string; ready: string; stop: string },
) {
  const subject = "Still looking for a " + vehicle + "?";
  const origin = new URL(getAppBaseUrl());
  if (
    !vehicle.trim() ||
    /[\p{Cc}<>]/u.test(vehicle) ||
    containsPrivate([subject, links]) ||
    Object.values(links).some((link) => {
      const url = new URL(link);
      return (
        url.protocol !== "https:" ||
        url.username ||
        url.password ||
        url.origin !== origin.origin
      );
    })
  )
    throw Error("Unsafe invitation");
  const text = [
    subject,
    intro,
    confirm,
    start + " " + links.offer,
    ready + " " + links.ready,
    signature,
    SUPPORT_EMAIL,
    CASL_SENDER_IDENTITY,
    stop + " " + links.stop,
  ].join("\n\n");
  const html = `<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(subject)}</title></head>
 <body style="background:#000;color:white;font:16px/1.6 Manrope,Arial,sans-serif;margin:0">
 <div style="max-width:520px;padding:32px 20px;margin:auto">
 <img alt="JDM Rush Imports" width="155" src="${LOGO_URL}">
 <h1 style="font-size:26px;line-height:1.2">${escapeHtml(subject)}</h1>
 <p>${intro}</p><p>${confirm}</p>
 <a style="display:block;padding:14px;background:#E55125;color:black;text-align:center;font-weight:bold;text-decoration:none" href="${escapeHtml(links.offer)}">${start}</a>
 <a style="display:inline-block;padding:15px 0;color:#ff936e" href="${escapeHtml(links.ready)}">${ready}</a>
 <p>${escapeHtml(signature)}<br><a style="color:#ff936e" href="mailto:${SUPPORT_EMAIL}">${SUPPORT_EMAIL}</a></p>
 <p style="font-size:13px;color:#ccc">${escapeHtml(CASL_SENDER_IDENTITY)}</p>
 <a style="color:white" href="${escapeHtml(links.stop)}">${stop}</a>
 </div></body></html>`;
  return { html, text, subject };
}

async function inspect(db: DB, record: RecordData) {
  const {
    order: o,
    revision,
    review,
  } = mapRecord(record.row, record.signed, record.events);
  const id = record.row.id;
  const blocked = (reason: string) => ({
    eligible: false as const,
    id,
    revision,
    reason,
  });
  const route = o.routing;
  if (route?.source !== "exact_quote") return blocked("other_source");
  if (
    route.mode !== "live" ||
    route.workspace !== "nurturing" ||
    route.proposed !== "nurturing" ||
    route.signal !== "none" ||
    route.owner ||
    route.returnTo ||
    route.promotedAt ||
    review ||
    !o.rush ||
    o.ready ||
    o.archived ||
    o.stage !== 0 ||
    o.deposit ||
    o.approval ||
    o.agreement !== "Not sent"
  )
    return blocked("protected");
  if (
    route.optedOut ||
    o.weekly?.subscribed ||
    o.weekly?.trial ||
    record.row.marketing_unsubscribed_at
  )
    return blocked("suppressed_or_existing");
  const email = o.email.trim().toLowerCase();
  const search = o.weekly?.search;
  if (
    !/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(email) ||
    !search ||
    !search.make?.trim() ||
    !search.model?.trim() ||
    containsPrivate([search.make, search.model]) ||
    !weeklyDestination(search.destination)
  )
    return blocked("unverified_contact_or_search");
  const params = { p_docket: id, p_email: email, p_revision: revision };
  const { data, error } = await db.rpc("weekly_invitation_screen", params);
  if (error || !data) throw Error("Invitation screening unavailable");
  if (data.reason !== "eligible")
    return blocked(
      [
        "protected_or_changed",
        "ambiguous_identity",
        "suppressed_or_existing",
        "permission_unverified",
        "already_contacted",
      ].includes(data.reason)
        ? data.reason
        : "unverified",
    );
  if (
    data.basis !== "express_permission" ||
    !Number.isFinite(Date.parse(data.granted)) ||
    Date.parse(data.granted) > Date.now() ||
    !/^[0-9a-f]{64}$/.test(data.evidence) ||
    !data.proof ||
    !data.person
  )
    return blocked("permission_unverified");
  const fingerprint = hash([
    campaign,
    params,
    search,
    data,
    getAppBaseUrl(),
    LOGO_URL,
    start,
    ready,
    stop,
    intro,
    confirm,
    signature,
    CASL_SENDER_IDENTITY,
  ]);
  return {
    eligible: true as const,
    id,
    revision,
    basis: data.basis as string,
    granted: data.granted as string,
    fingerprint,
    params,
    proof: data,
    search,
  };
}

export function manifestDigest(fingerprints: string[]) {
  return hash([campaign, [...fingerprints].sort()]);
}

// No addresses, evidence, invitation URLs or actionable tokens in the manifest.
export async function invitationAudience() {
  const db = createServerClient();
  const rows = [];
  const approved: string[] = [];
  for (const record of await load(db, undefined, false)) {
    const item = await inspect(db, record);
    if (!item.eligible) {
      rows.push(item);
      continue;
    }
    const { id, revision, fingerprint, basis, granted } = item;
    rows.push({
      id,
      revision,
      fingerprint,
      basis,
      granted,
      eligible: true,
      reason: "eligible",
    });
    approved.push(fingerprint);
  }
  return {
    campaign,
    rows,
    eligible: approved.length,
    total: rows.length,
    release: manifestDigest(approved),
  };
}

// No scheduler or public endpoint. A release must name the exact reviewed cohort.
// Re-read one record per attempt. Never requeue an ambiguous provider result.
export async function inviteOne(id: string, approved: string[]) {
  const release = manifestDigest(approved);
  const enabled = () =>
    process.env.WEEKLY_INVITATION_ENABLED === "true" &&
    process.env.WEEKLY_INVITATION_RELEASE === release &&
    process.env.DEV_MODE === "false" &&
    process.env.WEEKLY_MAIL_PROVIDER === "resend" &&
    !!process.env.WEEKLY_RESEND_API_KEY?.startsWith("re_") &&
    !!providerWebhookKey() &&
    trialAvailable();
  if (!enabled()) return "disabled";
  const db = createServerClient();
  const [record] = await load(db, id, false);
  if (!record) return "excluded";
  const check = await inspect(db, record);
  if (!check.eligible || !approved.includes(check.fingerprint))
    return "excluded";
  const email = check.params.p_email;
  const ready = await readyUrl(id, email);
  if (!ready) return "excluded";
  const vehicle = check.search.make + " " + check.search.model;
  const message = "<weekly-" + randomUUID() + "@jdmrushimports.ca>";
  const { data, error } = await db.rpc("claim_weekly_invitation", {
    ...check.params,
    p_proof: check.proof,
    p_search: check.search,
    p_subject: "Still looking for a " + vehicle + "?",
    p_message: message,
    p_release: release,
  });
  if (error) return "review";
  if (!data) return "excluded";
  if (!enabled() || !data.offer || !data.stop) return "review";
  const unsubscribe = getNurtureUnsubscribeUrl(data.stop);
  const mail = renderInvitation(vehicle, {
    ready,
    offer: getNurtureOptInUrl(data.offer),
    stop: unsubscribe,
  });
  let status = "unknown";
  try {
    const result = await sendWeeklyEmail({
      ...mail,
      from: SUPPORT_EMAIL,
      to: email,
      headers: { "Message-ID": message },
      listUnsubscribe: {
        url: unsubscribe.replace("/nurture/", "/api/nurture/"),
        oneClick: true,
      },
    });
    if (!result.error && result.data?.accepted?.length === 1) status = "sent";
  } catch {
    /* The durable reservation blocks a duplicate. */
  }
  const saved = await db
    .from("nurture_email_sends")
    .update({
      status,
      sent_at: status === "sent" ? new Date().toISOString() : null,
    })
    .eq("message_id", message)
    .eq("status", "reserved")
    .select("id")
    .single();
  return saved.error || !saved.data || status !== "sent" ? "review" : "sent";
}
