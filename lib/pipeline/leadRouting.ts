import { assess, extractEvidence, FORM_READY_INTENT } from "./qualification";
import type { Assessment, Evidence, Routing } from "./routingState";
import type { Order } from "./types";
import type { LegacyRow } from "./mapping";
import type { PipelineEvent } from "./contract";

export function routingMode() {
  const mode = process.env.PIPELINE_QUALIFICATION_MODE;
  if (mode === "live" && (!prospective(Date.now()) || process.env.DOCKET_PIPELINE_ENABLED !== "true" ||
      process.env.PIPELINE_COMMS_ENABLED !== "true"))
    return "observe";
  return mode === "live" || mode === "observe" ? mode : undefined;
}

type Brief = Pick<LegacyRow, "lead_source" | "lead_source_detail" | "timeline" | "additional_notes">;

// The validated website question asks when the buyer could proceed if the right
// vehicle fits their budget. Older timelines and conversational text differ.
export function intakeEvidence(row: Brief): ReturnType<typeof extractEvidence> {
  const notes = extractEvidence(row.additional_notes ?? "");
  if (row.lead_source !== "find_my_jdm" || row.lead_source_detail?.brief_version !== "2" ||
      row.timeline !== "Ready now") return notes;
  return {
    facts: { ...notes.facts, timing: row.timeline, intent: FORM_READY_INTENT },
    signal: "ready",
    reason: "Customer selected “Ready now” on Find My JDM. Ready to Buy · hand over to Adam.",
  };
}

// Existing opportunities stay put until individually reviewed or explicitly migrated.
export function prospective(created: number) {
  const start = Date.parse(process.env.PIPELINE_QUALIFICATION_FROM || "");
  return Number.isFinite(start) && created >= start;
}

export function initialRouting(row: LegacyRow, order: Order): Routing {
  const source = row.lead_source || (row.selected_path === "quote-endpoint" ? "exact_quote" : "other");
  const quote = source === "exact_quote";
  const facts: Evidence = {};
  if (!quote && row.budget_bracket) facts.budget = row.budget_bracket;
  if (!quote && row.timeline) facts.timing = row.timeline;
  const intent = quote ? undefined : intakeEvidence(row);
  if (intent) Object.assign(facts,intent.facts);
  const {missing,qualified} = assess(order, facts, order.created);
  const protectedSale = order.stage > 0 || row.deposit_paid || row.agreement_signed || order.agreement !== "Not sent";
  const proposed = qualified || protectedSale || intent?.signal === "ready" ? "sales" : "nurturing";
  return {
    mode: routingMode() ?? "observe", source, facts, missing, proposed,
    workspace: routingMode() === "live" && prospective(order.created) ? proposed : "sales",
    customerKey: row.customer_id ? "customer:"+row.customer_id : "docket:"+row.id,
    engaged: false, signal: intent?.signal ?? "none", reason: intent?.reason ?? "",
    ...(quote ? {quote: row.additional_notes?.startsWith("[EMAIL FAILED]") ? "failed" :
      row.quoteSent ? "sent" : "unconfirmed"} : {}),
  };
}

export function previousQuestion(order: Order, channel: string) {
  const last = order.msgs.findLast(m => m.dir !== "note");
  return last?.channel === channel && last.dir === "out" && last.who === "Rush" ? last.text : "";
}

export function evaluate(order: Order, result: ReturnType<typeof extractEvidence>, now: number): Assessment {
  const facts = {...order.routing?.facts, ...result.facts};
  const {qualified} = assess(order, facts, now);
  const signal = order.ready && !order.rush && result.signal === "ready" ? "none" : result.signal;
  const promote = signal === "ready" || (qualified && signal !== "human" && signal !== "unclear" &&
    Object.keys(result.facts).length > 0 && order.routing?.proposed === "nurturing");
  return {facts:result.facts, signal, reason: signal === "none" ? "" : result.reason, promote,
    fromNurturing:order.routing?.workspace === "nurturing"};
}

// The stored outcome is authoritative on replay, even after thresholds or flags change.
function applyAssessment(order: Order, decision: Assessment, at: number, live: boolean, intake=false): Order {
  const r = order.routing!;
  const facts = {...r.facts, ...decision.facts};
  const {missing} = assess(order, facts, at);
  const {signal, reason, promote} = decision;
  const stop = signal === "ready" || signal === "human";
  const promoted = promote && decision.fromNurturing;
  const routing: Routing = {
    ...r, facts, missing,
    ...(signal !== "none" ? {signal,reason} : {}),
    ...(promote ? {proposed:"sales" as const} : {}),
    ...(live && promote ? {workspace:"sales" as const} : {}),
    ...(live && promoted ? {promotedAt:at} : {}),
  };
  if (!live) return {...order,routing};
  return {
    ...order, routing,
    ...(promoted && !intake && signal !== "ready" && order.stage === 0 ? {stage:1 as const} : {}),
    ...(promoted || stop ? {reviewed:false,readBy:"" as const} : {}),
    ...(signal === "ready" ? {ready:true} : {}),
    ...(stop ? {rush:false,attn:reason, msgs:[...order.msgs,
      {who:"System",channel:null,text:reason,at,dir:"sys" as const}]} : {}),
  };
}

export function routeEvent(before: Order, updated: Order, event: PipelineEvent, at: number): Order {
  const a = event.action;
  const routing = updated.routing;
  if (!routing) return updated;
  if ((a.type === "take" || a.type === "dispatch") &&
      (event.actor_role === "Adam" || event.actor_role === "Marcus")) {
    return {...updated,routing:{...routing,owner:event.actor_role,returnTo:undefined,
      proposed:"sales",workspace:"sales"}};
  }
  if (a.type === "resume")
    return {...updated,routing:{...routing,owner:undefined,returnTo:undefined}};
  if (a.type === "resolve" && routing.returnTo)
    return {...updated,routing:{...routing,returnTo:undefined,signal:"none",reason:""}};
  if (a.type === "qualification") return applyAssessment(updated,a,at,true,a.origin === "intake");
  if (a.type === "inbound") {
    if (a.optOut) {
      const optedOut = routing.optedOut === true ? true : a.optOut;
      return {...updated, rush:updated.rush && optedOut !== true, routing:{...routing, optedOut}};
    }
    let engaged: Order = {...updated, routing:{...routing, engaged:true}};
    if (a.reopen && before.archived) {
      const {owner,protectedSale} = a.reopen;
      if (owner !== "Rush") {
        const reason = "Returning customer · " + owner + " to follow up.";
        return {...engaged,stage:before.stage,rush:false,attn:reason,
          routing:{...routing, engaged:true,owner,returnTo:owner,workspace:"sales",proposed:"sales",
            signal:"human",reason},
          msgs:[...engaged.msgs,{who:"System",at,dir:"sys",channel:null,text:reason}]};
      }
      if (!protectedSale && a.assessment) {
        const facts = {...routing.facts};
        delete facts.timing;
        delete facts.intent;
        engaged = {...engaged,rush:true,ready:false,timeline:"",routing:{...routing,facts,engaged:true,
          promotedAt:undefined,workspace:"nurturing",proposed:"nurturing",signal:"none",reason:""}};
      }
    }
    if (a.assessment) return applyAssessment(engaged,a.assessment,at,true);
    // Past messages are suggestions only. Replaying history must never notify staff.
    if (routing.mode === "observe" && before.rush)
      return applyAssessment(engaged,evaluate(before, extractEvidence(a.text,previousQuestion(before,a.channel)),at),at,false);
    return engaged;
  }
  if (a.type === "edit" || a.type === "handoff") {
    const f = a.fields;
    const facts = {...routing.facts};
    if (f.vehicle !== undefined && f.vehicle !== before.vehicle) {
      delete facts.vehicle; delete facts.intent; delete facts.budget;
    }
    if (f.city !== undefined || f.province !== undefined) { delete facts.destination; delete facts.budget; }
    if (f.max !== undefined || f.target !== undefined) delete facts.budget;
    if (f.timeline !== undefined) delete facts.timing;
    const {missing} = assess(updated,facts,at);
    return {...updated,routing:{...routing,facts,missing}};
  }
  if ((a.type === "resolve" && routing.signal === "human") || (a.type === "readiness" && !a.ready))
    return {...updated,routing:{...routing,signal:"none",reason:""}};
  if (a.type === "move" || (a.type === "readiness" && a.ready))
    return {...updated,routing:{...routing,workspace:"sales",proposed:"sales"}};
  return updated;
}
