import { contactPreference } from "./brief";
import { displayDestination } from "../importCalculator";
import { isPilot } from "../nurture/pilot";
import { weeklyMessage } from "./weeklyHistory";
import { replayCheckin } from "./checkins";
import { initialRouting, routingMode, routeEvent, prospective } from "./leadRouting";
import { PipelineError, type PipelineEvent, type StaffRecord } from "./contract";
import { commsEnabled, replayCommunication } from "./history";
import { trialEnabled } from "../nurture/trial";
import { currentSearch, intakeLimits, inferCriteria, weeklyEnabled, type Campaign, type Criteria } from "../nurture/preferences";
import { purchasesEnabled } from "./purchaseFlags";
import { parseChange } from "./input";
import { applyAction } from "./logic";
import type { Order, Stage } from "./types";

export interface LegacyRow {
  checkMailbox?: import("./mailboxes").MailboxCheck;
  customer_id?: string | null;
  is_paused?: boolean | null;
  lead_source?: string | null;
  lead_source_detail?: { brief_version?: string; preferred_contact?: string; best_contact_time?: string; transmission?: string; desired_mileage?: string } | null;
  selected_path?: string | null;
  quoteSent?: boolean;
  marketing_consent?: boolean;
  marketing_unsubscribed_at?: string | null;
  weekly_transmission?: string;
  weekly_mileage?: string;
  campaigns?: Campaign[];
  trial?: import("./types").WeeklyTrial | null;
  id: string;
  created_at: string | null;
  status: string | null;
  customer_first_name: string | null;
  customer_last_name: string | null;
  customer_email: string | null;
  customer_phone: string | null;
  vehicle_year: string | number | null;
  vehicle_make: string | null;
  vehicle_model: string | null;
  vehicle_description: string | null;
  destination_city: string | null;
  destination_province: string | null;
  budget_bracket: string | null;
  timeline: string | null;
  additional_notes: string | null;
  is_archived: boolean | null;
  is_flagged: boolean | null;
  lost_reason: string | null;
  agreement_signed: boolean | null;
  agreement_sent_at: string | null;
  deposit_paid: boolean | null;
}

export const LEGACY_COLUMNS = ([
  "id", "created_at", "status", "customer_first_name", "customer_last_name",
  "customer_email", "customer_phone", "vehicle_year", "vehicle_make",
  "vehicle_model", "vehicle_description", "destination_city", "destination_province",
  "budget_bracket", "timeline", "additional_notes", "is_archived", "is_flagged",
  "lost_reason", "agreement_signed", "agreement_sent_at", "deposit_paid",
] satisfies (keyof LegacyRow)[]).join(",");

const value = (text: string | number | null | undefined) => String(text ?? "").trim();
const invalidHistory = () => new PipelineError("Pipeline event history is invalid.", 503);

function legacyStage(status: string | null): Stage {
  switch (status) {
    case "new":
      return 0;
    case "questions_sent":
    case "answers_received":
    case "research_in_progress":
    case "report_sent":
      return 1;
    case "decision_made":
      return 2;
    case "sold_in_delivery":
    case "cleared":
      return 4;
    default:
      return 0;
  }
}

function legacyOrder(row: LegacyRow, signed: boolean): { order: Order; review: string | null } {
  const status = row.status;
  const stage = legacyStage(status);
  const review: string[] = [];
  const closed = status === "lost" || status === "paused" || status === "unresponsive";
  if (stage === 4) review.push("Historical purchase: review agreement and deposit evidence.");
  if (closed) review.push("Review prior stage before restoring this historical docket.");
  if (stage === 0 && status !== "new" && !closed) review.push("Review unrecognized legacy status.");
  if (row.deposit_paid === true) review.push("Legacy deposit marked paid: confirm amount and date.");
  if (row.agreement_signed === true && !signed) review.push("Legacy signature flag requires verified signature evidence.");

  const created = Date.parse(row.created_at ?? "");
  const sent = Date.parse(row.agreement_sent_at ?? "");
  const agreement = signed && row.agreement_signed === true ? "Signed" : Number.isFinite(sent) ? "Sent" : "Not sent";
  const description = value(row.vehicle_description);
  const vehicle = row.vehicle_make || row.vehicle_model
    ? [row.vehicle_year, row.vehicle_make, row.vehicle_model].map(value).filter(Boolean).join(" ") : "";
  const budget = value(row.budget_bracket);
  // The legacy budget can be a range or free text. Keep the stated value in
  // the requirements until staff confirm a specific target or maximum.
  const notes = [
    value(row.additional_notes),
    vehicle && description && description !== vehicle ? `Vehicle details: ${description}` : "",
    budget ? `Stated budget: ${budget}` : "",
  ].filter(Boolean).join("\n");

  return {
    review: review.join(" ") || null,
    order: {
      id: 0,
      created: Number.isFinite(created) ? created : 0,
      stage,
      name: [row.customer_first_name, row.customer_last_name].map(value).filter(Boolean).join(" "),
      email: value(row.customer_email),
      phone: value(row.customer_phone),
      vehicle: vehicle || description,
      alts: [],
      city: displayDestination(value(row.destination_city)),
      province: value(row.destination_province),
      country: "",
      street: "",
      postal: "",
      unit: "",
      intake: {
        ...contactPreference(row.lead_source_detail?.preferred_contact, row.lead_source_detail?.best_contact_time),
        budget, timing: value(row.timeline),
      },
      target: "",
      max: "",
      timeline: value(row.timeline),
      notes,
      selected: "",
      delivery: stage === 4 ? value(status) : "",
      rush: false,
      reviewed: stage !== 0 && review.length === 0,
      readBy: "",
      unread: 0,
      ready: false,
      attn: [row.is_flagged === true ? "Flagged in legacy docket." : "", ...review].filter(Boolean).join(" "),
      archived: closed ? value(row.lost_reason) || `Legacy status: ${status}` : row.is_archived === true ? "Archived in legacy docket" : null,
      agreement,
      deposit: null,
      msgs: [],
    },
  };
}

export function mapRecord(row: LegacyRow, signed: boolean, events: PipelineEvent[]): StaffRecord {
  const legacy = legacyOrder(row, signed);
  let order: Order = {
    ...legacy.order,
    comms: commsEnabled(),
    rush: events.length ? events[0]?.baseline?.rush === true :
      commsEnabled() && row.status === "new" && !legacy.order.archived && !(routingMode() === "live" && row.is_paused),
  };
  const mode = routingMode();
  if (mode || events.some(e => e?.action?.type === "qualification" || e?.action?.type === "route" ||
        (e?.action?.type === "inbound" && (e.action.assessment || e.action.reopen)))) order.routing = initialRouting(row,order);
  let revision = 0;
  let criteria: Criteria | null = null;
  const initialVehicle = order.vehicle;
  const subscribed = row.marketing_consent === true && !row.marketing_unsubscribed_at;
  order.weekly = { subscribed, search: null };

  // The first write records the original stage and archive/review state.
  // Later changes in the legacy workflow must not rewrite that event history.
  for (const event of events) {
    if (!event || typeof event.created_at !== "string") throw invalidHistory();
    const at = Date.parse(event.created_at);
    if (event.revision !== revision + 1 || !Number.isFinite(at) ||
        (event.actor_role !== "Adam" && event.actor_role !== "Marcus" && event.actor_role !== "Relay" && event.actor_role !== "CustomerLink")) {
      throw invalidHistory();
    }
    if (revision === 0) {
      const baseline = event.baseline;
      if (!baseline || ![0, 1, 2, 4].includes(baseline.stage) ||
          typeof baseline.reviewed !== "boolean" ||
          !(baseline.archived === null || (typeof baseline.archived === "string" && baseline.archived.trim()))) {
        throw invalidHistory();
      }
      order = { ...order, stage: baseline.stage, archived: baseline.archived, reviewed: baseline.reviewed };
    } else if (event.baseline !== null) {
      throw invalidHistory();
    }
    const action = event.action;
    if (action.type === "dispatch" && action.weekly) criteria = action.weekly;
    if (action.type === "weekly") criteria = action.search;
    if (action.type === "edit" && action.fields?.vehicle !== undefined && action.fields.vehicle !== order.vehicle)
      criteria = null;
    if (action.type === "checkin") {
      if (event.actor_role !== "Relay") throw invalidHistory();
      order = replayCheckin(order,action,at);
      revision = event.revision;
      continue;
    }
    if (action.type === "qualification") {
      if (event.actor_role !== "Relay" || !action.live) throw invalidHistory();
      order = routeEvent(order,order,event,at);
      revision = event.revision;
      continue;
    }
    const communication = replayCommunication(order, event, at);
    if (communication) {
      order = routeEvent(order,communication,event,at);
      revision = event.revision;
      continue;
    }
    const change = parseChange({ docketId: row.id, revision, action: event.action }, true);
    if (event.actor_role === "Relay" || event.actor_role === "CustomerLink" ||
        change?.action.type === "invite" || change?.action.type === "offer" || (change?.action.type === "send" && change.action.channel !== "Note"))
      throw invalidHistory();
    if (!change) throw invalidHistory();
    const result = applyAction(order, change.action, event.actor_role, at);
    // A legacy attention flag can be cleared outside the board after a valid
    // resolution was saved. Replaying that resolution is then a safe no-op.
    if (result.order === order && !(change.action.type === "resolve" && order.archived === null)) {
      throw invalidHistory();
    }
    order = routeEvent(order,result.order,event,at);
    revision = event.revision;
  }

  if (weeklyEnabled() || isPilot(order.email)) {
    if (!criteria && order.vehicle === initialVehicle && row.vehicle_make && row.vehicle_model)
      criteria = { make: row.vehicle_make, model: row.vehicle_model,
        ...(Number(row.vehicle_year) ? { preferredYear: Number(row.vehicle_year) } : {}),
        ...(row.weekly_transmission ? { transmission: row.weekly_transmission } : {}) };
    criteria ??= inferCriteria(order.vehicle, row.weekly_transmission);
    const search = criteria ? currentSearch(order, criteria, row.budget_bracket) : null;
    order.weekly = { subscribed, search: intakeLimits(search, row.vehicle_year, row.weekly_mileage) };
    if (trialEnabled()) order.weekly.trial = row.trial ?? null;
    for (const c of row.campaigns ?? []) order.msgs.push(weeklyMessage(c));
    if (row.campaigns?.length) order.msgs.sort((a,b) => a.at - b.at);
  } else delete order.weekly;
  // Recover a saved form whose follow-on event could not be persisted. Never restart
  // automation or drop the handover just because a queue write failed.
  if (mode === "live" && prospective(order.created) && row.lead_source === "find_my_jdm" &&
      (order.routing?.signal === "ready" || order.routing?.signal === "human") &&
      !events.some(e => e.action.type === "qualification" || e.action.type === "inbound" ||
        ["take","resume","resolve","readiness","dispatch"].includes(e.action.type))) {
    order.rush = false;
    order.ready = order.routing.signal === "ready";
    order.attn = order.routing.reason;
  }
  if (row.checkMailbox) order.mailbox = row.checkMailbox(order.email);
  if (!mode) delete order.routing;
  return { docketId: row.id, revision, order: { ...order, purchases: purchasesEnabled() }, review: legacy.review };
}
