import { displayDestination } from "../importCalculator";
import type { Order } from "@/lib/pipeline/types";
import type { Search, Snapshot } from "./weeklyTypes";

export type Criteria = Omit<Search,"destination"|"targetCad"|"maxCad"|"minYear"|"maxYear"|"maxKm">;
export interface Campaign {
  message_id: string;
  sent_at: string;
  inventory_refs: Snapshot[];
  match_config: { search: Search; expired?: boolean };
}
export function weeklyEnabled() {
  return process.env.WEEKLY_MATCHES_ENABLED === "true" && process.env.DOCKET_PIPELINE_ENABLED === "true"
    && process.env.PIPELINE_COMMS_ENABLED === "true";
}

export function validCriteria(value: unknown): value is Criteria {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const obj = value as Record<string, unknown>;
  return !!obj.make && !!obj.model && Object.entries(obj).every(([key, item]) =>
    key === "preferredYear" ? typeof item === "number" && Number.isInteger(item) && item >= 1900 && item <= 2100 :
    ["make","model","trim","transmission","colour"].includes(key) && typeof item === "string" &&
      !!item.trim() && item.length <= 100 && !/[\p{Cc}<>]/u.test(item));
}

function money(text: string) {
  const m = /^\s*\$?\s*(\d+(?:,\d{3})*(?:\.\d{1,2})?)\s*(k)?\s*(?:CAD)?\s*$/i.exec(text);
  if (!m) return undefined;
  const n = Number(m[1].replaceAll(",","")) * (m[2] ? 1000 : 1);
  return n > 0 && Number.isFinite(n) ? n : undefined;
}

export function currentSearch(order: Order, criteria: Criteria, bracket?: string | null): Search | null {
  const destination = order.city.trim();
  if (!destination || !validCriteria(criteria)) return null;
  let maxCad = money(order.max);
  if (order.max.trim() && !maxCad) return null;
  if (!maxCad && bracket && !/guidance|\+\s*$/i.test(bracket)) {
    const parts = bracket.split(/[–—-]/);
    maxCad = money(parts.at(-1)!.replace(/^under\s+/i,""));
    if (!maxCad) return null;
    if (/^under/i.test(bracket)) maxCad -= 1;
  }
  const targetCad = money(order.target);
  return { ...criteria, destination, ...(maxCad ? {maxCad} : {}), ...(targetCad ? {targetCad} : {}) };
}

export function intakeLimits(search: Search | null, year?: string | number | null, mileage?: string) {
  if (!search) return null;
  const range = /^(\d{4})\s*[-–—]\s*(\d{4})$/.exec(String(year ?? "").trim());
  if (range) {
    search.minYear = Number(range[1]);
    search.maxYear = Number(range[2]);
  }
  if (mileage?.trim()) {
    const maxKm = money(mileage.replace(/\s*km$/i,""));
    if (!maxKm) return null;
    search.maxKm = maxKm;
  }
  return search;
}

export function inferCriteria(vehicle: string, transmission?: string): Criteria | null {
  // Keep extra words as required trim. Ambiguous descriptions wait for staff review.
  const parts = vehicle.trim().split(/\s+/);
  const preferredYear = /^\d{4}$/.test(parts[0]) ? Number(parts.shift()) : undefined;
  if (parts.length < 2 || /[,/;]|\bor\b/i.test(vehicle)) return null;
  const [make,model,...rest] = parts;
  const criteria = { make, model, ...(preferredYear ? {preferredYear} : {}),
    ...(rest.length ? {trim: rest.join(" ")} : {}),
    ...(transmission && !/^either$/i.test(transmission) ? {transmission} : {}) };
  return validCriteria(criteria) ? criteria : null;
}

export function describe(m: Snapshot) {
  return [m.reference, m.year, m.make, m.model, m.trim, m.transmission, m.colour,
    m.km != null ? m.km + " km" : "", "— estimated $" + m.deliveredCad.toLocaleString("en-CA") +
      " CAD delivered to " + displayDestination(m.destination), m.basis].filter(Boolean).join(" ");
}
