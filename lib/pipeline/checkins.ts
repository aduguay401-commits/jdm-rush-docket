import type { PipelineEvent, Traffic } from "./contract";
import type { Order } from "./types";

export const day = 86_400_000;
export type Checkin = {
  type: "checkin";
  step: 1 | 2;
  status: "claim" | "sent" | "unknown" | "failed" | "archive";
  text?: string;
};

export function checkinDays(value: string) {
  const timing = value.trim().toLowerCase();
  if (/^(?:in )?1[–-]3 months$|^over the next 3 months$/.test(timing)) return 60;
  if (/^(?:in )?3[–-]6 months$/.test(timing)) return 150;
  const months = /^(?:(?:i|we) (?:can|will|plan to) (?:buy|purchase|proceed) )?(?:in |within |in about )?([2-9]|1[0-2]) months[.!]?$/.exec(timing);
  return months ? (+months[1]-1)*30 : 0;
}

export function offer(days: number) {
  return `May I email you in ${days / 30} ${days === 30 ? "month" : "months"} about your search, with one reminder if you don’t reply? You can reply STOP anytime.`;
}

export function safeLead(order: Order) {
  return order.routing?.mode === "live" && order.routing.workspace === "nurturing" &&
    !order.routing.optedOut && !order.routing.owner && order.rush && !order.archived && !order.ready && !order.attn &&
    order.stage <= 1 && !order.deposit && order.agreement === "Not sent";
}

export function permission(order: Order, events: PipelineEvent[], action: Traffic) {
  if (!safeLead(order) || action.channel !== "Email" || !action.threadId || action.reopen ||
      !/^(yes|yes please|sure|absolutely)[.!]?$/i.test(action.text.split(/^(?:>|On .+ wrote:)/im)[0].trim())) return;
  const previous = events.findLast(e => e.action.type !== "read");
  const a = previous?.action;
  const days = checkinDays(order.routing?.facts.timing || order.timeline);
  if (!days || a?.type !== "rush" || a.text.split("?").length !== 2 || a.channel !== "Email" || a.contact !== action.contact ||
      a.threadId !== action.threadId || action.at < a.at || action.at - a.at > 7*day ||
      a.text.trim().split("\n").at(-1)?.trim() !== offer(days)) return;
  return {days, email:action.contact};
}

export function nextCheckin(order: Order, events: PipelineEvent[], now: number) {
  if (!safeLead(order)) return;
  const grant = events.findLast(e => e.action.type === "inbound");
  if (grant?.action.type !== "inbound" || !grant.action.checkinConsent) return;
  const {email,days} = grant.action.checkinConsent;
  if (!email || order.email.trim().toLowerCase() !== email || !days ||
      days !== checkinDays(order.routing?.facts.timing || order.timeline)) return;
  const later = events.filter(e => e.revision > grant.revision);
  if (later.some(e => !["read","rush","checkin","attachment","handoff"].includes(e.action.type))) return;
  const last = later.findLast(e => e.action.type === "checkin");
  if (last && (last.action.type !== "checkin" || last.action.status !== "sent")) return;
  const sent = last?.action.type === "checkin" ? last.action.step : 0;
  const due = Date.parse((last ?? grant).created_at) + (sent ? 14 : days)*day;
  if (now < due || (sent < 2 && now > due + 7*day)) return;
  return {email, step:sent === 0 ? 1 as const : 2 as const, archive:sent === 2};
}

export function replayCheckin(order: Order, event: Checkin, at: number): Order {
  if (event.status === "archive") return {...order, archived:"No reply after two check-ins",
    msgs:[...order.msgs,{dir:"sys",channel:null,who:"System",at,text:"Archived after two unanswered check-ins."}]};
  if (event.status === "sent") return {...order,msgs:[...order.msgs,{
    dir:"out",channel:"Email",who:"Rush",at,text:event.text || "Vehicle search check-in",
  }]};
  if (event.status === "claim") return order;
  return {...order,attn:"Check-in delivery needs review. Check the mailbox before resending."};
}
