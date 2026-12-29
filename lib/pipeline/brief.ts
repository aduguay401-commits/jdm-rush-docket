import { bounceNotice } from "./channels";
import type { Order } from "./types";

const actions = {
  "Phone call": "Call",
  "Text message": "Text",
  WhatsApp: "Message on WhatsApp",
  Email: "Email",
};

export function contactPreference(method: unknown, time: unknown) {
  const contact = typeof method === "string" && Object.hasOwn(actions, method) ? method : "";
  const when = typeof time === "string" ? time.trim() : "";
  return { contact, when };
}

function excerpt(text: string, size = 180) {
  const line = text.replace(/\s+/g, " ").trim();
  return line.length <= size ? line : line.slice(0, size - 1).trimEnd() + "…";
}

// Match context is recorded immediately before its inbound message. A digest
// may describe several cars. Only surface the one explicitly identified.
function customerContext(order: Order) {
  const messages = order.msgs ?? [];
  const i = messages.findLastIndex(m => m.dir === "in");
  if (i < 0) return [];
  const inbound = messages[i];
  const context = messages[i - 1];
  const lines: string[] = [];
  if (context?.dir === "sys" && context.at === inbound.at && context.text.startsWith("Weekly Japan Matches")) {
    const parts = context.text.split("\n");
    const ref = parts[1]?.match(/^Customer asked about (JRM-[A-Z0-9]+)$/)?.[1];
    const car = ref && parts.find(s => s.replace(/^\d+\. /, "").startsWith(ref + " "));
    lines.push(car ? "Weekly match · " + excerpt(car.replace(/^\d+\. /, "").split(" (listed now")[0])
      : "Weekly Matches · Confirm the vehicle reference before quoting.");
  }
  const text = excerpt(inbound.text.split(/\n(?:>|On .+ wrote:)/)[0]);
  if (text) lines.push("Latest customer message · “" + text + "”");
  return lines;
}

export function attentionBrief(order: Order) {
  const { contact, when, budget } = order.intake ?? {};
  const routing = order.routing;
  const reason = order.attn || routing?.reason || "";
  const outdated = !order.ready && reason.includes("Ready to Buy") && routing?.signal === "none";
  const why = outdated ? "Previously marked Ready to Buy. The current status is Not ready yet." : reason;
  const handover = !!routing && (routing.returnTo || routing.reason === why && ["ready","human"].includes(routing.signal));
  const details: string[] = [];
  if (handover) {
    details.push(...customerContext(order));
    if (budget) details.push("Stated budget · " + excerpt(budget));
    if (contact || when) details.push([contact && "Preferred contact · " + contact, when && "Best time · " + excerpt(when, 90)].filter(Boolean).join("   ·   "));
  }
  const action = contact && Object.hasOwn(actions, contact) ? actions[contact as keyof typeof actions] : "";
  let next = outdated ? "Review the latest timing before proceeding." : "";
  if (handover) {
    if (routing.optedOut) next = "Review contact permissions before following up.";
    else if (order.rush) next = "Rush is active. Review the conversation before taking over.";
    else if (routing.signal === "ready" && !order.ready) next = "Readiness changed. Confirm timing before proceeding.";
    else if (order.archived != null) next = "Review the archived conversation.";
    else if (routing.returnTo) next = "Review the previous conversation and respond to the new request.";
    else if (action && !(contact === "Email" ? order.email : order.phone)?.trim())
      next = "Confirm the customer’s contact details before following up.";
    else {
      const follow = action ? action + (contact === "WhatsApp" ? "" : " the customer") : "Follow up directly";
      const last = order.msgs?.findLast(m => m.dir === "in");
      if (last && /\bdeposit\b/i.test(last.text)) next = follow + " to address the deposit question.";
      else if (details[0]?.startsWith("Weekly match ·")) next = follow + " after rechecking availability and delivered pricing.";
      else next = follow + (order.ready ? " to confirm the vehicle and landed budget." : " to address the request.");
    }
  }
  if (order.mailbox === "bounced") {
    if (order.attn) details.unshift(bounceNotice);
    if (routing?.optedOut) next = "Review contact permissions before following up.";
    else if (order.archived == null) {
      next = contact === "Phone call" && order.phone.trim()
        ? "Call the customer and confirm the correct email address."
        : "Confirm the email address through another permitted channel.";
    }
    return {why: order.attn ? why : bounceNotice, details, next};
  }
  return { why, details, next };
}
