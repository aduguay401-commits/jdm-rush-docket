import "server-only";
import { uuid } from "@/lib/dockets/workServer";
import { createServerClient } from "@/lib/supabase/server";
import { PipelineError } from "./contract";
import { mapRecord } from "./mapping";
import { normalizeContact, routeInbound } from "./routing";
import { threads } from "./relay";
import { appendEvent, load } from "./store";
import type { Edits, Order } from "./types";

// Mirrors session_for in the relay. Never trust a docket ID in model-generated text.
export function emailSession(session: string) {
  if (!/^emaillead[a-pz]{36}$/.test(session)) return null;
  const id = session.slice(9).replace(/[g-pz]/g, letter =>
    letter === "z" ? "-" : String(letter.charCodeAt(0) - 103));
  return uuid.test(id) ? id : null;
}

export function gaps(order: Order, input: Record<string, unknown>, locked: Set<string>): Edits {
  const value = (key: string) => typeof input[key] === "string" ? input[key].trim() : "";
  const join = (...keys: string[]) => keys.map(value).filter(Boolean).join(" ");
  const budget = value("budget_bracket");
  const proposed = {
    name: join("customer_first_name", "customer_last_name"),
    email: normalizeContact("Email", value("customer_email")) ?? "",
    vehicle: join("vehicle_year", "vehicle_make", "vehicle_model") || value("vehicle_description"),
    city: value("destination_city"), province: value("destination_province"), timeline: value("timeline"),
    notes: [value("additional_notes"), value("vehicle_description"), budget && "Stated budget: " + budget]
      .filter(Boolean).join("\n"),
  };
  return Object.fromEntries(Object.entries(proposed).filter(([k, v]) =>
    v && !locked.has(k) && !v.includes("\0") && v.length <= (k === "notes" ? 8000 : 500) &&
    (!order[k as keyof typeof proposed] || (k === "name" && order.name === "WhatsApp"))));
}

export async function saveHandoff(session: string, input: Record<string, unknown>) {
  const db = createServerClient();
  const emailId = emailSession(session);
  const dockets = await load(db, emailId ?? undefined);
  const records = dockets.map(d => mapRecord(d.row, d.signed, d.events));
  const id = emailId ?? routeInbound(records.map(r => ({
    docketId: r.docketId, email: r.order.email, phone: r.order.phone,
  })), dockets.flatMap(threads), { channel: "WhatsApp", contact: session, threadId: session });
  const index = dockets.findIndex(d => d.row.id === id);
  if (index < 0) throw new PipelineError("Order needs review.", 409);
  const docket = dockets[index];
  const { order } = records[index];
  if (!order.rush || order.archived !== null) throw new PipelineError("Staff have this order.", 409);
  const locked = new Set(docket.events.flatMap(({ action }) =>
    action.type === "edit" ? Object.keys(action.fields) : []));
  const fields = gaps(order, input, locked);
  if (Object.keys(fields).length)
    await appendEvent(db, docket, { type: "handoff", fields }, { role: "Relay", id: null });
  return docket.row.id;
}
