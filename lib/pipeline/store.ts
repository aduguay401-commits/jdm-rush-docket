import { pilotAddress } from "../nurture/pilot";
import "server-only";
import { mailboxIndex } from "./mailboxes";
import { visibleFiles } from "./agentView";
import { containsPrivate, withheld } from "./sourcePrivacy";
import { optOutScope } from "./optOut";
import { routingMode, evaluate, previousQuestion } from "./leadRouting";
import { permission } from "./checkins";
import { returning } from "./returns";
import { extractEvidence } from "./qualification";
import { trialEnabled } from "../nurture/trial";
import { weeklyEnabled, type Campaign } from "../nurture/preferences";
import { createServerClient } from "@/lib/supabase/server";
import { PipelineError, type PipelineEvent, type StaffRecord } from "./contract";
import { checkDestination, commsEnabled, sender } from "./history";
import { filesFor } from "./files";
import { deliveryText, purchaseDispatch } from "./purchaseDispatch";
import { applyAction } from "./logic";
import { LEGACY_COLUMNS, mapRecord, type LegacyRow } from "./mapping";
import type { Action, Role, WeeklyTrial } from "./types";

type DB = ReturnType<typeof createServerClient>;
type Row = LegacyRow;
type StoredEvent = PipelineEvent & { docket_id: string };
type Signature = { agreement_type?: string; metadata?: { invitation_id?: string; version?: string }; docket_id: string; signed_at: string | null; pdf_hash: string | null };

const EVENT_COLUMNS = "docket_id,revision,actor_role,action,created_at,baseline";

const unavailable = () => new PipelineError("Pipeline storage is unavailable.", 503);
const conflict = () =>
  new PipelineError("Another team member updated this record. Refresh before editing.", 409);

// PostgREST caps each response, so read until the exact count is reached.
async function all<T>(
  db: DB,
  table: string,
  columns: string,
  order: string[],
  filter?: [column: string, value: string],
): Promise<T[]> {
  const result: T[] = [];
  for (;;) {
    let query = db.from(table).select(columns, { count: "exact" });
    if (filter) query = query.eq(filter[0], filter[1]);
    for (const column of order) query = query.order(column);
    const { data, error, count } = await query.range(result.length, result.length + 499);
    if (error || !data) throw unavailable();
    result.push(...(data as unknown as T[]));
    if (!data.length || result.length >= (count ?? Infinity)) return result;
  }
}

// Offset pages can repeat a row when another write lands between them.
const unique = <T>(items: T[], key: (item: T) => string) => [
  ...new Map(items.map((item) => [key(item), item])).values(),
];

export async function load(db: DB, id?: string, includeCampaigns = true) {
  const by = (column: string): [string, string] | undefined => (id ? [column, id] : undefined);
  const weekly = weeklyEnabled() || !!pilotAddress();
  const routing = routingMode();
  const columns = LEGACY_COLUMNS + (routing ? ",lead_source,selected_path,customer_id,is_paused" : "")
    + (weekly ? ",marketing_consent" : "")
    + (weekly || (routing === "live" && process.env.PIPELINE_CHECKINS_ENABLED === "true") ? ",marketing_unsubscribed_at" : "")
    + (routing || weekly ? ",lead_source_detail" : "");
  const [rows, events, signatures, campaigns, trials, checkMailbox] = await Promise.all([
    all<Row>(db, "dockets", columns, ["id"], by("id")),
    all<StoredEvent>(db, "pipeline_events", EVENT_COLUMNS, ["docket_id", "revision"], by("docket_id")),
    all<Signature>(
      db,
      "agreement_signatures",
      "docket_id,signed_at,pdf_hash,agreement_type,metadata",
      ["docket_id", "signed_at"],
      by("docket_id"),
    ),
    weekly && includeCampaigns ? all<Campaign & {docket_id:string;status:string}>(db,"nurture_email_sends",
      "docket_id,status,sent_at,message_id,inventory_refs,match_config",["id"],by("docket_id")) : [],
    trialEnabled()
      ? all<WeeklyTrial & { docket_id: string }>(db, "weekly_trials",
        "docket_id,state,delivered,due_at,retry_at", ["docket_id"], by("docket_id"))
      : [],
    mailboxIndex(db),
  ]);
  if (checkMailbox) for (const row of rows) row.checkMailbox = checkMailbox;
  const byDocket = new Map(trials.map(({ docket_id, ...trial }) => [docket_id, trial]));
  const sent = new Map<string,Campaign[]>();
  for (const c of campaigns) {
    if (c.status !== "sent" || !c.message_id || !c.match_config.search) continue;
    const list = sent.get(c.docket_id) ?? [];
    list.push(c);
    sent.set(c.docket_id,list);
  }
  if (weekly) for (const row of rows) {
    const transmission = row.lead_source_detail?.transmission;
    if (transmission && transmission !== "Either") row.weekly_transmission = transmission;
    row.weekly_mileage = row.lead_source_detail?.desired_mileage;
    row.trial = byDocket.get(row.id) ?? null;
    row.campaigns = sent.get(row.id) ?? [];
  }
  const invitations = new Map(events.flatMap(e => e.action.type === "dispatch" && e.action.invitation
    ? [[e.docket_id, e.action.invitation] as const] : []));
  const evidenced = new Set(
    signatures.filter((s) => {
      const invite = invitations.get(s.docket_id);
      if (invite && (s.agreement_type !== "universal" || s.metadata?.invitation_id !== invite.id ||
          s.metadata?.version !== invite.version)) return false;
      return s.signed_at && Number.isFinite(Date.parse(s.signed_at)) &&
        s.pdf_hash && /^[a-f0-9]{64}$/i.test(s.pdf_hash);
    }).map((s) => s.docket_id),
  );
  const history = new Map<string, PipelineEvent[]>();
  for (const { docket_id, ...event } of unique(events, (e) => `${e.docket_id}:${e.revision}`)) {
    const list = history.get(docket_id);
    if (list) list.push(event);
    else history.set(docket_id, [event]);
  }
  return unique(rows, (row) => row.id).map((row) => ({
    row,
    signed: row.agreement_signed === true && evidenced.has(row.id),
    events: history.get(row.id) ?? [],
  }));
}

export async function readPipeline(): Promise<StaffRecord[]> {
  // Campaigns are display-only here. Relay matching still needs the full ledger.
  const dockets = await load(createServerClient(), undefined, false);
  if (!routingMode()) return dockets.map(({ row, signed, events }) => mapRecord(row, signed, events));
  const db = createServerClient();
  const [logs, alerts] = await Promise.all([
    all<{docket_id:string}>(db, "email_log", "docket_id", ["id"], ["email_type","quote_exact_estimate"])
      .catch(() => []),
    routingMode() === "live"
      ? import("./alerts").then(m => m.alertStatuses()).catch(() => null) : null,
  ]);
  const sent = new Set(logs.map(l => l.docket_id));
  return dockets.map(({row,signed,events}) => {
    const record = mapRecord({...row,quoteSent:sent.has(row.id)},signed,events);
    if (record.order.routing && (record.order.ready || record.order.routing.returnTo) && routingMode() === "live")
      record.order.routing.alert = alerts ? alerts.get(row.id) : "unavailable";
    return record;
  });
}

// The caller verifies the actor's identity and the action's shape.
export async function writePipeline(
  docketId: string,
  revision: number,
  action: Action,
  actor: { role: Role; id: string },
): Promise<StaffRecord> {
  const db = createServerClient();
  const [docket] = await load(db, docketId);
  if (!docket) throw new PipelineError("Docket not found.", 404);
  const { row, signed, events } = docket;
  const latest = events.at(-1)?.revision ?? 0;
  if (revision !== latest) throw conflict();

  const { order } = mapRecord(row, signed, events);
  if (actor.role !== "Adam" && action.type === "edit") {
    for (const field of Object.keys(action.fields) as (keyof typeof action.fields)[]) {
      if (containsPrivate(order[field]) || JSON.stringify(action.fields[field])?.includes(withheld))
        throw new PipelineError("Ask Adam to update this private field.", 403);
    }
  }
  if (action.type === "move" && action.stage === 4 && !order.purchases)
    throw new PipelineError("Purchase approval is unavailable.", 403);
  if (action.type === "resume" && order.routing?.optedOut === true)
    throw new PipelineError("Rush cannot resume after a contact opt-out.", 409);
  if (action.type === "resume" && order.routing?.mode === "live" &&
      (order.ready || (order.routing.signal === "human" && order.attn)))
    throw new PipelineError("Clear readiness and resolve the handover before resuming Rush.", 409);
  if (action.type === "route" && (routingMode() !== "live" ||
      order.routing?.workspace === action.workspace || row.deposit_paid || row.agreement_signed ||
      order.deposit || order.agreement !== "Not sent"))
    throw new PipelineError("This workspace change is unavailable.", 403);
  const result = applyAction(order, action, actor.role, Date.now());
  // applyAction returns the same order when it rejects or has nothing to change.
  if (result.order === order) {
    throw new PipelineError(result.status || "Nothing to change.", 400);
  }

  let persisted: PipelineEvent["action"] = action;
  let retryDispatch: Extract<PipelineEvent["action"], { type: "dispatch" }> | undefined;
  if (action.type === "lost" && !order.purchases) throw new PipelineError("Purchases unavailable.", 403);
  if (action.type === "weekly" && pilotAddress()) throw new PipelineError("Pilot invitations are restricted to the website.", 403);
  if (action.type === "weekly" && action.invite) {
    if (trialEnabled() && (order.weekly?.trial || order.routing?.optedOut || row.marketing_unsubscribed_at))
      throw new PipelineError("Weekly invitation unavailable for this contact.",409);
    const contact = checkDestination(order, "Email");
    if (row.customer_email && row.customer_email.trim().toLowerCase() !== contact)
      throw new PipelineError("Verify the email against the original lead first.", 400);
    persisted = { type: "dispatch", channel: "Email", contact, weekly: action.search,
      requestId: action.requestId, sender: sender(actor.role,"Email"), files: [],
      text: trialEnabled() ? "As requested, here is your Weekly Japan Matches invitation." : "As requested, confirm Weekly Japan Matches to receive up to three vehicles by email each week. You can unsubscribe anytime." };
  } else if (action.type === "invite" || action.type === "offer") {
    persisted = await purchaseDispatch(docketId, row.customer_email, order, action, actor.role);
  } else if (action.type === "send" && action.channel !== "Note") {
    if (!commsEnabled() || !action.requestId) throw new PipelineError("Messaging unavailable.", 403);
    persisted = {
      type: "dispatch", requestId: action.requestId, channel: action.channel,
      contact: checkDestination(order, action.channel),
      sender: sender(actor.role, action.channel), text: action.text.trim(),
      files: await filesFor(docketId, action.fileIds ?? []),
    };
  } else if (action.type === "retry") {
    const original = events.find(e => e.action.type === "dispatch" && e.action.requestId === action.messageId);
    if (!original || original.action.type !== "dispatch") throw new PipelineError("Message missing.", 404);
    checkDestination(order, original.action.channel, original.action.contact);
    retryDispatch = original.action;
  }
  const outgoing = retryDispatch ?? persisted;
  if (outgoing?.type === "dispatch") {
    if (outgoing.channel === "SMS") {
      const { allowSmsReply } = await import("./sms");
      if (outgoing.files.length || order.routing?.optedOut === true ||
          !await allowSmsReply(db, docketId, outgoing.contact))
        throw new PipelineError("Text replies require an active customer SMS conversation.", 403);
    }
    if (containsPrivate(outgoing) || JSON.stringify(outgoing).includes(withheld))
      throw new PipelineError("Remove private listing details before sending.", 400);
    if (actor.role !== "Adam" && outgoing.files.length) {
      const ids = outgoing.files.map(file => file.id);
      const allowed = await visibleFiles(ids);
      if (ids.some(id => !allowed.has(id))) throw new PipelineError("Attachment unavailable.", 403);
    }
  }
  if (retryDispatch) await deliveryText(docketId, order, retryDispatch);
  if (persisted.type === "dispatch" && persisted.channel === "Email" &&
      actor.role === "Adam" && process.env.PIPELINE_ADAM_EMAIL_DISABLED === "true")
    throw new PipelineError("Connect Adam’s Gmail before sending email.", 403);
  const saved = await appendEvent(db, docket, persisted, actor);
  // Keep the drawer consistent with list reads. A status lookup failure
  // after a committed action must never invite a duplicate retry.
  const routing = saved.order.routing;
  if (routing?.quote === "unconfirmed") {
    try {
      const {data, error} = await db.from("email_log").select("docket_id")
        .eq("docket_id", docketId).eq("email_type", "quote_exact_estimate").limit(1);
      if (!error && data?.length) routing.quote = "sent";
    } catch { /* Keep unconfirmed until refresh. */ }
  }
  if (routing?.mode === "live" && (saved.order.ready || routing.returnTo)) {
    try {
      routing.alert = (await (await import("./alerts")).alertStatuses()).get(docketId);
    } catch { routing.alert = "unavailable"; }
  }
  return saved;
}

export type Loaded = Awaited<ReturnType<typeof load>>[number];

export async function appendEvent(
  db: DB, docket: Loaded, action: PipelineEvent["action"],
  actor: { role: Role; id: string } | { role: "Relay" | "CustomerLink"; id: null },
) {
  const { row, signed, events } = docket;
  const { order, revision: latest } = mapRecord(row, signed, events);
  const docketId = row.id;
  const scope = action.type === "inbound" && actor.role === "Relay" && order.routing?.mode === "live"
    ? optOutScope(action.text) : undefined;
  if (action.type === "inbound" && scope) {
    action = {...action,optOut:scope};
  } else if (action.type === "inbound" && actor.role === "Relay" && order.routing?.mode === "live" && order.archived) {
    action = returning(order, action, Date.now());
  } else if (action.type === "inbound" && actor.role === "Relay" && order.routing?.mode === "live" && order.rush) {
    // Held messages use this same entry point. Derive the decision on the server.
    const result = extractEvidence(action.text,previousQuestion(order,action.channel));
    const assessment = evaluate(order,result,Date.now());
    const checkinConsent = process.env.PIPELINE_CHECKINS_ENABLED === "true" && !row.marketing_unsubscribed_at
      && !events.some(e => e.action.type === "inbound" && (e.action.optOut || e.action.checkinConsent))
      ? permission(order,events,action) : undefined;
    action = {...action,assessment,signal:assessment.signal,checkinConsent};
  }
  const { data, error } = await db
    .from("pipeline_events")
    .insert({
      docket_id: docketId,
      revision: latest + 1,
      actor_id: actor.id,
      actor_role: actor.role,
      action,
      baseline: latest
        ? null
        : { stage: order.stage, archived: order.archived, reviewed: order.reviewed, rush: order.rush },
    })
    .select("revision,actor_role,action,created_at,baseline")
    .single();
  // A competing insert at the same revision fails the unique key.
  if (error?.code === "23505") throw conflict();
  if (error || !data) throw unavailable();
  const saved = mapRecord(row, signed, [...events, data as unknown as PipelineEvent]);
  if (((action.type === "qualification" || action.type === "inbound") && action.signal === "ready" ||
      (action.type === "inbound" && action.reopen && action.reopen.owner !== "Rush")) &&
      process.env.HANDOVER_EMAIL_ENABLED === "true" && routingMode() === "live") {
    // The INSERT trigger already queued a durable alert. Cron can recover a missed wake-up.
    try {
      const { after } = await import("next/server");
      after(async () => { const { dispatchAlerts } = await import("./alerts"); await dispatchAlerts(); });
    } catch { console.warn("Handover wake-up deferred to scheduler."); }
  }
  return saved;
}

export async function readOrder(docketId: string) {
  const [docket] = await load(createServerClient(), docketId);
  return docket && mapRecord(docket.row, docket.signed, docket.events).order;
}
