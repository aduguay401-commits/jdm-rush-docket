import { isPilot } from "../nurture/pilot";
import "server-only";
import { recordBounce } from "./mailboxes";
import { weeklyEnabled } from "../nurture/preferences";
import { loadPremiumHistory } from "./weeklyHistoryServer";
import { identify, replyContext } from "../nurture/replies";
import { permission, offer, safeLead, checkinDays } from "./checkins";
import { evaluate } from "./leadRouting";
import { assess } from "./qualification";
import type { Evidence } from "./routingState";
import type { StaffRecord } from "./contract";
import { randomUUID } from "node:crypto";
import { uuid } from "@/lib/dockets/workServer";
import { createServerClient } from "@/lib/supabase/server";
import { PipelineError, type Receipt, type Traffic } from "./contract";
import { FILE_BUCKET, MAX_FILE_BYTES, MAX_FILES_PER_MESSAGE, storeAttachment } from "./files";
import { checkDestination, recordDelivery } from "./history";
import { mapRecord } from "./mapping";
import { deliveryText } from "./purchaseDispatch";
import { normalizeContact, routeInbound, type Thread } from "./routing";
import { appendEvent, load, type Loaded } from "./store";

type DB = ReturnType<typeof createServerClient>;
type Body = Record<string, unknown>;
const relay = { id: null, role: "Relay" } as const;
const held = { active: false, docketId: null, epoch: 0 };
const invalid = () => new PipelineError("Invalid relay request.", 400);
const missing = () => new PipelineError("Message unavailable.", 404);
const snapshot = ({ row, signed, events }: Loaded) => mapRecord(row, signed, events).order;

function id(value: unknown): string {
  if (typeof value !== "string" || !uuid.test(value)) throw invalid();
  return value;
}

function field(value: unknown, max = 512, empty = false): string {
  if (typeof value !== "string" || (!empty && !value.trim()) || value.length > max ||
      value.includes("\0") || (max <= 512 && /[\r\n]/.test(value))) throw invalid();
  return value;
}

export function threads(docket: Loaded) {
  const result: (Thread & { sender?: string })[] = [];
  const { row, events } = docket;
  for (const { action } of events) {
    if (action.type === "inbound" || action.type === "rush") {
      if (action.threadId) result.push({ docketId: row.id, channel: action.channel,
        contact: action.contact, threadId: action.threadId });
    } else if (action.type === "delivery" && action.status === "sent" && action.threadId) {
      const sent = events.find(e => e.action.type === "dispatch" && e.action.requestId === action.messageId)?.action;
      if (sent?.type === "dispatch") result.push({ docketId: row.id, channel: sent.channel,
        contact: sent.contact, sender: sent.sender, threadId: action.threadId });
    }
  }
  return result;
}

function gate(docket: Loaded, channel: unknown, saved?: StaffRecord) {
  const order = saved?.order ?? snapshot(docket);
  const r = order.routing;
  const revision = saved?.revision ?? docket.events.at(-1)?.revision ?? 0;
  // Only safe intake fields go into the Rush context. Never forward internal notes.
  const days = checkinDays(r?.facts.timing || order.timeline);
  const canOffer = days && safeLead(order) && process.env.PIPELINE_CHECKINS_ENABLED === "true" &&
    docket.row.marketing_unsubscribed_at === null && !docket.row.is_paused &&
    !docket.events.some(({action:a}) => a.type === "rush" && a.text.includes("reply STOP") ||
      a.type === "inbound" && (a.optOut || a.checkinConsent || /\b(stop|unsubscribe|do not contact)\b/i.test(a.text)));
  const qualification = r ? {
    ...(canOffer ? {checkinOffer:offer(days)} : {}),
    mode:r.mode, revision, source:r.source, facts:r.facts, missing:r.missing,
    brief: [order.vehicle,order.city,order.province,order.timeline,
      r.source === "exact_quote" ? docket.row.additional_notes?.match(/Exact quote computed: [^\n]{1,160}/)?.[0] :
      docket.row.budget_bracket].filter(Boolean).join(" · ").slice(0,1600),
  } : undefined;
  // A takeover followed by a resume must still cancel the previous turn.
  const epoch = docket.events.findLast(e =>
    (e.action.type === "inbound" && e.action.reopen) ||
    (e.action.type === "checkin" && e.action.status === "archive") ||
    ((e.action.type === "qualification" || e.action.type === "inbound") &&
      (e.action.signal === "human" || e.action.signal === "ready")) ||
    ["take", "resume", "dispatch", "retry", "archive", "restore"].includes(e.action.type))?.revision ?? 0;
  const suppressed = (channel === "Email" && !!order.mailbox) || r?.optedOut === true || (r?.optedOut === "email" && channel === "Email");
  return { docketId: docket.row.id, active: order.rush && !suppressed && order.archived === null, epoch,
    ...(qualification ? {qualification} : {}) };
}

// A model may point to evidence, never manufacture it or directly authorize a sale.
async function qualify(db: DB, body: Body) {
  const [docket] = await load(db,id(body.docketId));
  if (!docket) return held;
  const current = gate(docket,body.channel);
  if (!current.active || current.qualification?.mode !== "live" ||
      body.epoch !== current.epoch || body.revision !== current.qualification.revision) return held;
  const last = docket.events.findLast(e => e.action.type === "inbound")?.action;
  if (last?.type !== "inbound" || last.providerId !== body.providerId || last.channel !== body.channel ||
      last.contact !== normalizeContact(last.channel,field(body.contact)) || last.threadId !== body.threadId)
    return held;
  const facts = body.facts;
  if (!facts || typeof facts !== "object" || Array.isArray(facts) ||
      !["none","unclear","human","ready"].includes(String(body.signal))) throw invalid();
  const turn = last.text.split(/^\s*(?:>|On .+ wrote:|From:|-----Original Message-----)/im,1)[0];
  const order = snapshot(docket);
  const verified: Evidence = {};
  const existing = current.qualification.facts;
  for (const [k,value] of Object.entries(facts)) {
    if (!["vehicle","destination","budget","timing","intent"].includes(k)) throw invalid();
    const key = k as keyof Evidence;
    const excerpt = field(value,400);
    if (!turn.includes(excerpt)) throw invalid();
    // Never override direct extraction or cherry-pick monetary and intent statements.
    if (last.assessment?.facts[key] || existing[key] === excerpt || !["vehicle","destination"].includes(key) ||
        /\b(?:not|instead|no|unsure|maybe)\b|n't|\?/i.test(turn)) continue;
    if (!assess(order,{[key]:excerpt},Date.now()).missing.includes(key)) verified[key] = excerpt;
  }
  const requested = body.signal === "human" || body.signal === "ready";
  if (body.signal !== "none" && !turn.includes(field(body.reason,240))) throw invalid();
  // A verified explicit purchase request already stopped automation on inbound.
  // A semantic-only signal needs a staff review. It must never mark the buyer hot.
  if (!requested && !Object.keys(verified).length) return current;
  const result = evaluate(order,{facts:verified,signal:requested?"human":"none",
    reason:requested?"Review the customer’s latest message before continuing.":""},Date.now());
  const saved = await appendEvent(db,docket,{type:"qualification",live:true,origin:"conversation",
    providerId:last.providerId,...result},relay);
  const next = gate(docket,body.channel,saved);
  return requested ? {...next,epoch:saved.revision} : next;
}

async function traffic(db: DB, body: Body) {
  const { op, channel } = body;
  if ((channel !== "Email" && channel !== "WhatsApp" && !(channel === "SMS" && process.env.PIPELINE_SMS_ENABLED === "true")) ||
      (op !== "gate" && op !== "inbound" && op !== "rush")) throw invalid();
  const raw = field(body.contact);
  const contact = normalizeContact(channel, raw);
  const threadId = field(body.threadId, 512, true);
  const docketId = body.docketId === undefined ? undefined : id(body.docketId);
  const action: Traffic | null = op === "gate" ? null : {
    type: op, channel, contact: contact ?? raw, threadId,
    providerId: field(body.providerId), text: field(body.text, 32000, true), at: Number(body.at),
  };
  if (action && (!Number.isSafeInteger(action.at) || action.at <= 0 || action.at > Date.now() + 60000))
    throw invalid();

  const all = await load(db);
  const contacts = all.map(d => {
    const order = snapshot(d);
    return { docketId: d.row.id, email: order.email, phone: order.phone };
  });
  const known = all.flatMap(threads);
  const enquiry = action?.type === "inbound" && (weeklyEnabled() || isPilot(contact) || process.env.PREMIUM_ENABLED === "true") ? {
    text: action.text, subject: typeof body.subject === "string" ? body.subject.slice(0,512) : undefined,
    replyTo: typeof body.replyTo === "string" ? body.replyTo.slice(0,512) : undefined,
  } : null;
  if (enquiry?.replyTo && contact && channel === "Email" && process.env.WEEKLY_MAIL_PROVIDER === "resend") {
    const wire=await db.from("weekly_provider_messages").select("message_id").eq("recipient_email",contact)
      .eq("wire_message_id",enquiry.replyTo).maybeSingle();
    if(wire.error)throw new PipelineError("Reply history unavailable.",503);
    if(wire.data)enquiry.replyTo=wire.data.message_id;
  }
  if (enquiry && contact && process.env.PREMIUM_ENABLED === "true") {
    const ids = contacts.filter(c => normalizeContact(channel, channel === "Email" ? c.email : c.phone) === contact)
      .map(c => c.docketId);
    const history = await loadPremiumHistory(db, ids, channel === "Email" ? contact : undefined);
    for (const {row} of all) {
      const sections = history.get(row.id);
      if (sections) row.campaigns = [...(row.campaigns ?? []), ...sections];
    }
  }
  // References may disambiguate two searches only after contact and thread validation.
  const related = enquiry && (/^<(weekly|premium)-/.test(enquiry.replyTo ?? "") ||
      /JRM-/i.test(enquiry.subject + " " + enquiry.text)) ? all.filter(d => {
    const candidate = identify(d.row.campaigns ?? [],enquiry);
    return candidate !== null && typeof candidate === "object";
  }) : [];
  const suggested = related.length === 1 ? related[0].row.id : undefined;
  const match = related.length > 1 || (suggested && docketId && suggested !== docketId) ? null :
    routeInbound(contacts, known, { contact: raw, channel, threadId, docketId: suggested ?? docketId });
  let docket = all.find(d => d.row.id === match);
  if (action && all.some(d => d.events.some(({ action: a }) =>
    (a.type === "inbound" || a.type === "rush") && a.channel === channel && a.providerId === action.providerId)))
    return held; // Already recorded. Never initiate a second automated reply.
  if (!docket && action?.type === "inbound" && !docketId && (channel === "WhatsApp" || (channel === "SMS" && !body.control)) && contact &&
      !contacts.some(c => normalizeContact(channel, c.phone) === contact) &&
      !known.some(t => t.channel === channel && (t.threadId === threadId || t.contact === contact))) {
    const { data, error } = await db.rpc(channel === "SMS" ? "pipeline_sms_lead" : "pipeline_whatsapp_lead", { phone_digits: contact });
    if (error) throw error;
    if (data) [docket] = await load(db, id(data));
  }
  if (!docket) {
    if (action) {
      const { error } = await db.from("pipeline_holds").insert({
        channel, provider_id: action.providerId, payload: { ...action, docketId },
      });
      if (error && error.code !== "23505") throw error;
    }
    return held;
  }
  if (!action) {
    const current = gate(docket,body.channel);
    if (channel === "SMS" && body.providerId) {
      const latest = docket.events.findLast(e => e.action.type === "inbound")?.action;
      if (latest?.type !== "inbound" || latest.channel !== channel || latest.providerId !== body.providerId) return held;
    }
    return current;
  }
  const before = gate(docket,body.channel);
  if (enquiry) {
    const context = await replyContext(docket.row.campaigns ?? [], enquiry, before.active,
      channel !== "SMS" && op === "inbound" && body.allowStockWait === true);
    if (context) action.matchContext = context;
  }
  if (action.type === "rush" && !before.active) {
    const prior = docket.events.findLast(e => e.action.type === "inbound" || e.action.type === "rush")?.action;
    if (prior?.type === "inbound" && prior.channel === action.channel && prior.threadId === action.threadId &&
      ((prior.signal === "ready" && action.text === "I've shared your details with Adam. He'll follow up with you directly.") ||
       (prior.signal === "human" && action.text === "I've asked our team to follow up with you directly.")))
      action.receipt = true;
  }
  const saved = await appendEvent(db, docket, action, relay);
  const next = gate(docket,body.channel,saved);
  if (action.type === "inbound" && snapshot(docket).archived && !saved.order.archived && next.qualification?.mode === "live")
    next.epoch = saved.revision;
  if (action.type === "inbound" && next.qualification &&
      (action.channel !== "Email" || !threadId || /\b(stop|unsubscribe|do not contact)\b/i.test(action.text) ||
        permission(snapshot(docket),docket.events,action))) delete next.qualification.checkinOffer;
  const signal = saved.order.routing?.signal;
  const restoredRush = !before.active && !!snapshot(docket).archived && !saved.order.archived &&
    !saved.order.routing?.returnTo && next.epoch === saved.revision;
  if (saved.order.routing?.optedOut !== true && action.type === "inbound" && (before.active || restoredRush) && !next.active && next.qualification?.mode === "live" &&
      (signal === "ready" || signal === "human"))
    return {...next,epoch:saved.revision,handoverReceipt:signal};
  return next.active && action.matchContext ? { ...next, matchContext: action.matchContext } : next;
}

async function claim(db: DB) {
  const { data, error } = await db.from("pipeline_pending").select("docket_id,message_id")
    .order("created_at").limit(1).maybeSingle();
  if (error) throw error;
  if (!data) return { job: null };
  const [docket] = await load(db, id(data.docket_id));
  if (!docket) return { job: null };
  const messageId = id(data.message_id);
  const original = docket.events.find(e => e.action.type === "dispatch" && e.action.requestId === messageId);
  if (!original || original.action.type !== "dispatch" || original.actor_role === "Relay" || original.actor_role === "CustomerLink") throw missing();
  const { channel, contact, sender, files } = original.action;
  let text: string;
  const order = snapshot(docket);
  const message = order.msgs.find(m => m.messageId === messageId);
  if (message?.deliveryStatus !== "queued") return { job: null };
  try {
    checkDestination(order, channel, contact);
    if (order.archived !== null || (channel === "SMS" && order.routing?.optedOut === true)) throw invalid();
    text = await deliveryText(docket.row.id, order, original.action);
  } catch (e) {
    if (!(e instanceof PipelineError)) throw e;
    await appendEvent(db, docket, { type: "delivery", messageId, status: "failed" }, relay);
    return { job: null };
  }
  // The unique revision is the claim. A losing worker must never receive the job.
  // The relay caches outcomes by wire ID. Each explicit retry needs a fresh ID
  // while the timeline keeps the same message and the provider callback stays idempotent.
  const attemptId = randomUUID();
  await appendEvent(db, docket, { type: "delivery", messageId, attemptId, status: "sending" }, relay);
  if (channel === "SMS") {
    // Never expose an SMS job to the email/WhatsApp worker. A signed callback
    // settles this claimed attempt, even if Twilio outlives the worker request.
    const { submitSms } = await import("./sms");
    const status = await submitSms(db, {
      docketId: docket.row.id, attemptId, contact, text, who: original.actor_role,
    });
    if (status) await delivery(db, { op: "receipt", docketId: docket.row.id, messageId: attemptId, status });
    return { job: null };
  }
  const thread = threads(docket).findLast(t => t.channel === channel && t.contact === contact &&
    (t.sender === sender || (!t.sender && original.actor_role === "Marcus")));
  return { job: { docketId: docket.row.id, messageId: attemptId, channel, contact, sender, who: original.actor_role,
    text, files: original.action.offer ? [] : files, threadId: thread?.threadId ?? null } };
}

async function delivery(db: DB, body: Body) {
  const docketId = id(body.docketId);
  const attemptId = id(body.messageId);
  const [docket] = await load(db, docketId);
  if (!docket) throw missing();
  const attempt = docket.events.find(e =>
    e.action.type === "delivery" && e.action.attemptId === attemptId && e.action.status === "sending")?.action;
  if (attempt?.type !== "delivery") throw missing();
  const messageId = attempt.messageId;
  if (body.channel === "SMS") {
    const outgoing = docket.events.find(e => e.action.type === "dispatch" && e.action.requestId === messageId)?.action;
    if (outgoing?.type !== "dispatch" || outgoing.channel !== "SMS" || outgoing.contact !== body.contact) throw missing();
  }
  const latest = docket.events.findLast(e =>
    e.action.type === "delivery" && e.action.messageId === messageId)?.action;
  if (latest?.type !== "delivery" || latest.attemptId !== attemptId) {
    if (body.op === "receipt") return { ok: true };
    throw missing();
  }
  const order = snapshot(docket);
  const message = order.msgs.find(m => m.messageId === messageId && m.dir === "out");
  if (!message) throw missing();
  if (body.op === "file") {
    // Offer photos are available to the customer only on the active approval page.
    if (docket.events.some(e => e.action.type === "dispatch" && e.action.requestId === messageId && e.action.offer))
      throw missing();
    const fileId = id(body.id);
    const file = message.files?.find(f => f.id === fileId);
    if (message.deliveryStatus !== "sending" || !file || file.size > MAX_FILE_BYTES) throw missing();
    const { data, error } = await db.storage.from(FILE_BUCKET).download(docketId + "/" + fileId);
    if (error || !data || data.size !== file.size) throw missing();
    return { base64: Buffer.from(await data.arrayBuffer()).toString("base64") };
  }
  const status = body.status;
  if (status !== "sent" && status !== "failed" && status !== "unknown") throw invalid();
  if (message.deliveryStatus === status) return { ok: true };
  if (body.channel === "SMS" && ["sent","failed"].includes(message.deliveryStatus ?? "")) return { ok:true };
  if (message.deliveryStatus !== "sending" && !(body.channel === "SMS" && message.deliveryStatus === "unknown" && body.providerId))
    throw new PipelineError("Unexpected receipt.", 409);
  const receipt: Receipt = { type: "delivery", messageId, attemptId, status };
  if (body.providerId) receipt.providerId = field(body.providerId);
  if (body.threadId) receipt.threadId = field(body.threadId);
  recordDelivery(order, receipt);
  await appendEvent(db, docket, receipt, relay);
  return { ok: true };
}

// Bind media to a previously verified provider event. A payload cannot choose a docket.
async function receiveFile(db: DB, body: Body) {
  const { index, channel } = body;
  if (typeof index !== "number" || !Number.isInteger(index) || index < 0 || index >= MAX_FILES_PER_MESSAGE ||
      (channel !== "Email" && channel !== "WhatsApp")) throw invalid();
  const providerId = field(body.providerId);
  const base64 = field(body.base64, 4 * Math.ceil(MAX_FILE_BYTES / 3));
  const bytes = Buffer.from(base64, "base64");
  if (!bytes.length || bytes.toString("base64") !== base64) throw invalid();
  const { data, error } = await db.from("pipeline_events").select("docket_id")
    .eq("action->>type", "inbound").eq("action->>channel", channel)
    .eq("action->>providerId", providerId).maybeSingle();
  if (error) throw error;
  if (!data) throw missing();
  const docketId = id(data.docket_id);
  let file;
  for (let attempt = 0; attempt < 3; attempt++) {
    const [docket] = await load(db, docketId);
    if (!docket) throw missing();
    if (docket.events.some(({ action: a }) => a.type === "attachment" &&
      a.providerId === providerId && a.channel === channel && a.index === index)) return { ok: true };
    file ??= await storeAttachment(docketId, field(body.name, 150), field(body.mime), bytes);
    try {
      await appendEvent(db, docket, { type: "attachment", channel, providerId, index, file }, relay);
      return { ok: true };
    } catch (err) {
      if (!(err instanceof PipelineError) || err.status !== 409) throw err;
    }
  }
  throw new PipelineError("Retry attachment.", 409);
}

export async function handleRelay(body: Body) {
  const db = createServerClient();
  if (body.op === "mailboxBounce") return recordBounce(db,body);
  if (body.op === "qualify") return qualify(db,body);
  if (body.op === "attachment") return receiveFile(db, body);
  if (body.op === "claim") return claim(db);
  if (body.op === "receipt" || body.op === "file") return delivery(db, body);
  // Re-read after a concurrent staff edit so a paused order still receives inbound mail.
  for (let attempt = 0; ; attempt++) {
    try { return await traffic(db, body); }
    catch (error) {
      if (!(error instanceof PipelineError) || error.status !== 409 || attempt >= 2) throw error;
    }
  }
}
