import { canPurchase } from "./purchaseRules";
import {
  STAGES,
  type Action,
  type Edits,
  type Filter,
  type Message,
  type Order,
  type Role,
  type Stage,
} from "./types";

type ActionResult = { order: Order; status: string };

export function blocker(order: Order, stage: Stage, role: Role): string {
  if (order.archived !== null) return "Restore the order before moving it.";
  if (!Number.isInteger(stage) || stage < 0 || stage >= STAGES.length)
    return "Invalid pipeline stage.";

  if (stage === 3) {
    if (role !== "Adam") return "Only Adam can move an order to Active Orders.";
    const needed = [];
    if (order.agreement !== "Signed") needed.push("a signed agreement");
    if (!order.deposit) needed.push("a confirmed deposit");
    if (needed.length) return `Active Orders needs ${needed.join(" and ")}.`;
  }
  if (stage === 4 && order.stage !== 3)
    return "Only an Active Order can be recorded as Purchased.";
  if (stage === 4 && (order.purchases || order.approval) && !canPurchase(order, Date.now()))
    return "The customer must authorize this exact vehicle and price first.";
  return "";
}

function append(order: Order, message: Message): Order {
  return { ...order, msgs: [...order.msgs, message] };
}

function systemMessage(order: Order, text: string, now: number): Order {
  return append(order, {
    who: "System",
    channel: null,
    text,
    at: now,
    dir: "sys",
  });
}

function pause(order: Order, role: Role, now: number): Order {
  if (!order.rush) return order;
  return systemMessage(
    { ...order, rush: false },
    `${role} took over. Rush paused for this order.`,
    now,
  );
}

export const EDITABLE_TEXT_FIELDS = [
  "name",
  "email",
  "phone",
  "vehicle",
  "city",
  "province",
  "country",
  "street",
  "postal",
  "unit",
  "target",
  "max",
  "timeline",
  "notes",
  "selected",
] as const satisfies readonly (keyof Edits)[];

function edit(order: Order, fields: Edits): Order {
  const updated = { ...order };
  for (const key of EDITABLE_TEXT_FIELDS) {
    const value = fields[key];
    if (typeof value === "string") updated[key] = value;
  }
  if (
    Array.isArray(fields.alts) &&
    fields.alts.every((alt) => typeof alt === "string")
  ) {
    updated.alts = [...fields.alts];
  }
  return updated;
}

function invalidate(order: Order): Partial<Order> {
  if (order.stage === 4) return {};
  const a = order.approval;
  if (!a || (a.status !== "pending" && a.status !== "authorized")) return {};
  return { approval: { ...a, status: "superseded" } };
}

export function applyAction(
  order: Order,
  action: Action,
  role: Role,
  now: number,
): ActionResult {
  if (
    order.archived !== null &&
    action.type !== "restore" &&
    action.type !== "reply"
  ) {
    return { order, status: "Restore the order before making changes." };
  }

  switch (action.type) {
    case "route": {
      if (!order.routing || order.stage > 1 || order.ready)
        return {order, status:"Resolve readiness or active purchase details before changing workspace."};
      const promote = action.workspace === "sales";
      const next = {...order, routing:{...order.routing,workspace:action.workspace,proposed:action.workspace,
        ...(promote ? {promotedAt:now} : {})}};
      return {order:systemMessage(next, role + (promote ? " promoted this lead to Sales." :
        " returned this lead to Nurturing."), now), status:promote ? "Moved to Sales." : "Moved to Nurturing."};
    }
    case "weekly":
      if (!order.weekly || !order.city.trim() || (action.invite && (order.weekly.subscribed || !order.email.trim())))
        return { order, status: "Check delivery city, email and subscription first." };
      return { order: systemMessage({ ...order, weekly: { ...order.weekly,
        search: { ...action.search, destination: order.city } } }, role + " updated Weekly Japan Matches.", now),
        status: action.invite ? "Confirmation link queued." : "Weekly search saved." };
    case "invite":
      if (!order.purchases || order.stage !== 2 || order.agreement !== "Not sent")
        return { order, status: "Send the agreement once from Awaiting Deposit." };
      return { order: { ...order, agreement: "Sent" }, status: "Agreement and deposit instructions queued." };
    case "offer":
      if (!order.purchases || order.stage !== 3 || order.agreement !== "Signed" || !order.deposit)
        return { order, status: "Approval requires a signed, funded Active Order." };
      return {
        order: { ...order, selected: action.offer.vehicle, approval: {
          ...action.offer, id: action.requestId, status: "pending", requestedAt: now,
        } },
        status: "Approval request queued.",
      };
    case "lost":
      if (order.stage !== 3 || order.approval?.id !== action.approvalId ||
          order.approval.method !== "auction" || order.approval.status !== "authorized")
        return { order, status: "Only an authorized auction can be recorded as lost." };
      return {
        order: systemMessage({ ...order, approval: { ...order.approval, status: "lost" } },
          role + " recorded a lost auction for " + order.approval.identifier + ". Search continues.", now),
        status: "Auction lost. Order stays active.",
      };
    case "move": {
      if (action.stage === order.stage) return { order, status: "" };
      const why = blocker(order, action.stage, role);
      if (why) return { order, status: why };
      return {
        order: systemMessage(
          { ...order, stage: action.stage, ...(action.stage !== 4 ? invalidate({ ...order, stage: action.stage }) : {}) },
          `${role} moved ${STAGES[order.stage]} → ${STAGES[action.stage]}.`,
          now,
        ),
        status: `${order.name} moved to ${STAGES[action.stage]}.`,
      };
    }
    case "edit": {
      const updated = edit(order, action.fields);
      if (updated.selected !== order.selected && order.stage === 4 && order.approval)
        return { order, status: "Purchased vehicle details are locked." };
      if (updated.selected !== order.selected || updated.email !== order.email ||
          updated.phone !== order.phone || updated.name !== order.name)
        Object.assign(updated, invalidate(order));
      return { order: updated, status: "" };
    }
    case "read":
      return {
        order: { ...order, reviewed: true, unread: 0, readBy: role },
        status: "",
      };
    case "resolve":
      if (!order.attn) return { order, status: "" };
      return {
        order: systemMessage(
          { ...order, attn: "" },
          `${role} resolved the attention flag.`,
          now,
        ),
        status: "",
      };
    case "readiness": {
      if (typeof action.ready !== "boolean" || action.ready === order.ready)
        return { order, status: "" };
      const readiness = action.ready ? "Ready to Buy" : "Not ready yet";
      return {
        order: systemMessage(
          { ...order, ready: action.ready },
          `${role} marked readiness: ${readiness}.`,
          now,
        ),
        status: `${order.name} marked ${readiness}.`,
      };
    }
    case "take":
      return { order: pause(order, role, now), status: "Rush paused." };
    case "resume":
      if (order.rush) return { order, status: "" };
      return {
        order: systemMessage(
          { ...order, rush: true },
          `${role} resumed Rush.`,
          now,
        ),
        status: "Rush resumed. Private notes are excluded from his context.",
      };
    case "retry": {
      const target = order.msgs.find(m => m.messageId === action.messageId);
      if (!target || target.deliveryStatus !== "failed" || target.who !== role)
        return { order, status: "Only the original sender can retry a failed message." };
      const paused = pause(order, role, now);
      return {
        order: { ...paused, msgs: paused.msgs.map(m => m === target ? { ...m, deliveryStatus: "queued" } : m) },
        status: "Retry queued.",
      };
    }
    case "send": {
      const text = action.text.trim();
      if (!text && !action.fileIds?.length) return { order, status: "Write a message first." };
      if (action.channel === "Note") {
        return {
          order: append(order, {
            who: role,
            channel: null,
            text,
            at: now,
            dir: "note",
          }),
          status: "Private note saved.",
        };
      }
      if (action.channel !== "Email" && action.channel !== "WhatsApp" && action.channel !== "SMS")
        return { order, status: "Invalid channel." };
      return {
        order: append(pause(order, role, now), {
          who: role,
          channel: action.channel,
          ...(action.requestId ? { messageId: action.requestId, deliveryStatus: "queued" as const } : {}),
          text,
          at: now,
          dir: "out",
        }),
        status: action.requestId ? "Message queued. Rush paused." : `Simulated ${action.channel} send. Nothing left this page.`,
      };
    }
    case "agreement":
      if (order.agreement !== "Not sent")
        return { order, status: "Agreement already sent." };
      return {
        order: pause(
          systemMessage(
            { ...order, agreement: "Sent" },
            "Agreement and deposit instructions sent (simulated).",
            now,
          ),
          role,
          now,
        ),
        status: "",
      };
    case "sign":
      if (order.agreement !== "Sent")
        return { order, status: "The agreement must be sent before signing." };
      return {
        order: systemMessage(
          { ...order, agreement: "Signed" },
          "Customer signed the agreement (simulated).",
          now,
        ),
        status: "",
      };
    case "deposit": {
      if (role !== "Adam")
        return { order, status: "Only Adam can confirm a deposit." };
      if (order.deposit) return { order, status: "Deposit already confirmed." };
      const amount = action.amount.trim();
      const numericAmount = Number(amount);
      const cents = numericAmount * 100;
      if (
        !/^\d+(?:\.\d+)?(?:e[+-]?\d+)?$/i.test(amount) ||
        !Number.isFinite(cents) ||
        numericAmount < 1 ||
        Math.abs(cents - Math.round(cents)) > 0.000001
      ) {
        return {
          order,
          status: "Enter a valid deposit amount of at least $1 CAD.",
        };
      }
      const date = action.date.trim();
      const timestamp = Date.parse(date);
      if (
        !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
        !Number.isFinite(timestamp) ||
        new Date(timestamp).toISOString().slice(0, 10) !== date
      ) {
        return { order, status: "Enter a valid date received." };
      }
      return {
        order: systemMessage(
          { ...order, deposit: { amount, date, by: role } },
          "Adam confirmed the deposit.",
          now,
        ),
        status: "Deposit confirmed.",
      };
    }
    case "archive": {
      const reason = action.reason.trim();
      if (!reason) return { order, status: "Enter a reason for archiving." };
      return {
        order: systemMessage(
          { ...order, ...invalidate(order), archived: reason },
          `${role} archived: ${reason}`,
          now,
        ),
        status: `${order.name} archived. Open Archive to restore.`,
      };
    }
    case "restore":
      if (order.archived === null) return { order, status: "" };
      return {
        order: systemMessage(
          { ...order, archived: null },
          `${role} restored the order.`,
          now,
        ),
        status: `${order.name} restored to ${STAGES[order.stage]}.`,
      };
    case "reply": {
      const lastIn = order.msgs
        .filter((message) => message.dir === "in")
        .at(-1);
      const channel = lastIn?.channel === "WhatsApp" ? "Email" : "WhatsApp";
      let updated = append(
        { ...order, unread: order.unread + 1 },
        {
          who: order.name.split(" ")[0],
          channel,
          text: "Just checking in. Is there anything new?",
          at: now,
          dir: "in",
        },
      );
      if (order.archived !== null) {
        updated = systemMessage(
          { ...updated, archived: null, stage: 0, reviewed: false, readBy: "" },
          "Customer replied. Restored to New Leads.",
          now,
        );
      }
      return {
        order: updated,
        status: `Simulated ${channel} reply from ${order.name}.`,
      };
    }
  }
}

export function matches(order: Order, filter: Filter, query: string): boolean {
  if (filter === "ready" && !order.ready) return false;
  if (filter === "attn" && !order.attn && order.mailbox !== "bounced") return false;
  const search = query.trim().toLowerCase();
  if (!search) return true;
  const digits = search.replace(/\D/g, "");
  return (
    [order.name, order.vehicle, ...order.alts, order.email, order.phone]
      .join(" ")
      .toLowerCase()
      .includes(search) ||
    (digits.length > 2 &&
      !/[a-z@]/.test(search) &&
      order.phone.replace(/\D/g, "").includes(digits))
  );
}
