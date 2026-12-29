import { channelStatus } from "./channels";
import { PipelineError, type Medium, type PipelineEvent, type Receipt, type Traffic } from "./contract";
import { decisionAllowed } from "./purchaseRules";
import { applyAction } from "./logic";
import { normalizeContact } from "./routing";
import type { Order, Role } from "./types";

export const commsEnabled = () => process.env.PIPELINE_COMMS_ENABLED === "true";
export function address(order: Order, channel: Medium) {
  return normalizeContact(channel, channel === "Email" ? order.email : order.phone);
}

export function checkDestination(order: Order, channel: Medium, original?: string) {
  const contact = address(order, channel);
  if (!contact || (original && contact !== original))
    throw new PipelineError("Check the customer’s current contact details before sending.", 400);
  if (channel === "Email" && order.mailbox)
    throw new PipelineError(order.mailbox === "bounced" ? "Email bounced. Confirm the address." : "Email status unavailable.", 409);
  if (order.routing?.optedOut === true || (order.routing?.optedOut === "email" && channel === "Email"))
    throw new PipelineError("The customer opted out of this channel.", 403);
  if (channel === "WhatsApp" && channelStatus(order, Date.now()).blocked.WhatsApp)
    throw new PipelineError("The WhatsApp reply window is closed. Use email or wait for a new WhatsApp message.", 400);
  return contact;
}

export function sender(role: Role, channel: Medium) {
  if (channel !== "Email") return channel;
  return role === "Adam" ? "adam@jdmrushimports.ca" : "support@jdmrushimports.ca";
}

export function recordDelivery(order: Order, receipt: Receipt): Order {
  const message = order.msgs.find(m => m.messageId === receipt.messageId && m.dir === "out");
  // Only an authenticated provider callback can reconcile an uncertain
  // SMS handoff. The relay checks that this is still the same attempt.
  const reconciled = message?.channel === "SMS" && message.deliveryStatus === "unknown" &&
    !!receipt.providerId && (receipt.status === "sent" || receipt.status === "failed");
  if (!message || (!reconciled && (receipt.status === "sending" ? message.deliveryStatus !== "queued" :
    message.deliveryStatus !== "sending" && !(message.deliveryStatus === "queued" && receipt.status === "failed"))))
    throw new PipelineError("Delivery already handled.", 409);
  return { ...order, msgs: order.msgs.map(m => m === message ? { ...m, deliveryStatus: receipt.status } : m) };
}

export function recordTraffic(order: Order, action: Traffic): Order {
  const inbound = action.type === "inbound";
  return {
    ...order,
    ...(inbound ? {
      unread: order.unread + 1,
      ...(!action.optOut && order.archived !== null ? { archived: null, stage: 0 as const, reviewed: false, readBy: "" as const, rush: false } : {}),
    } : {}),
    msgs: [...order.msgs, ...(action.matchContext ? [{ who: "System", dir: "sys" as const, at: action.at,
      channel: null, text: action.matchContext }] : []), {
      ...(inbound ? { messageId: action.channel + ":" + action.providerId } : {}),
      who: inbound ? order.name || action.contact : action.receipt ? "System" : "Rush",
      at: action.at, channel: action.channel, text: action.text,
      dir: inbound ? "in" : "out",
      sender: inbound ? action.contact : sender("Marcus", action.channel),
    }],
  };
}

// The relay can report traffic and delivery results only. It never supplies staff actions.
export function replayCommunication(order: Order, event: PipelineEvent, at: number): Order | null {
  const { action, actor_role: role } = event;
  if (role === "Relay") {
    if (action.type === "inbound" || action.type === "rush") return recordTraffic(order, action);
    if (action.type === "handoff") {
      if (!order.rush || order.archived !== null) throw new PipelineError("Invalid Rush update.", 503);
      return { ...order, ...action.fields, msgs: [...order.msgs, {
        who: "System", dir: "sys", at, channel: null,
        text: "Rush filled missing order details from the conversation.",
      }] };
    }
    if (action.type === "attachment") {
      const parent = order.msgs.find(m => m.dir === "in" &&
        m.messageId === action.channel + ":" + action.providerId);
      if (!parent) throw new PipelineError("Missing inbound message.", 503);
      return { ...order, msgs: order.msgs.map(m => m === parent
        ? { ...m, files: [...(m.files ?? []), action.file] } : m) };
    }
    if (action.type === "delivery") return recordDelivery(order, action);
    throw new PipelineError("Invalid relay history.", 503);
  }
  if (role === "CustomerLink") {
    const a = order.approval;
    if (action.type !== "decision" || !a || !decisionAllowed(order, action.approvalId, at) ||
        !["authorized", "declined"].includes(action.decision) ||
        !(["vehicle","identifier","method","jpy","expiresAt","photoId"] as const)
          .every(key => a[key] === action.offer?.[key]))
      throw new PipelineError("Invalid authorization history.", 503);
    return { ...order, approval: { ...a, status: action.decision, decidedAt: at },
      unread: order.unread + 1, msgs: [...order.msgs, {
        who: "System", dir: "sys", at, channel: null,
        text: "Customer link response — " + action.decision + " " + a.vehicle + " (" +
          a.identifier + "), " + a.method + ", " + a.jpy.toLocaleString("en-CA") + " JPY.",
      }] };
  }
  if (action.type !== "dispatch") return null;
  const { requestId, files, channel, text, sender } = action;
  const next = applyAction(order, { type: "send", channel, text, requestId, fileIds: files.map(f => f.id) }, role, at).order;
  if (next === order) throw new PipelineError("Invalid dispatch history.", 503);
  return { ...next,
    ...(action.invitation && order.agreement !== "Signed" ? { agreement: "Sent" as const } : {}),
    ...(action.offer ? { selected: action.offer.vehicle, approval: {
      ...action.offer, id: requestId, status: "pending" as const, requestedAt: at,
    } } : {}),
    msgs: next.msgs.map(m => m.messageId === requestId ? { ...m, files, sender } : m) };
}
