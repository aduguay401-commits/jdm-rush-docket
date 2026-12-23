import type { Approval, Offer, Order } from "./types";

const offerKeys = ["vehicle", "identifier", "method", "jpy", "photoId", "expiresAt"];
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;

function singleLine(value: unknown, max: number): string | null {
  if (typeof value !== "string" || value.length > max || /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/u.test(value))
    return null;
  return value.trim() || null;
}

export function parseOffer(input: unknown, now: number): Offer | null {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const prototype = Object.getPrototypeOf(input);
  if (prototype !== Object.prototype && prototype !== null) return null;
  if (Reflect.ownKeys(input).some(key => typeof key !== "string" || !offerKeys.includes(key))) return null;

  const { vehicle: rawVehicle, identifier: rawIdentifier, method, jpy, photoId, expiresAt } = input as Record<string, unknown>;
  const vehicle = singleLine(rawVehicle, 500);
  const identifier = singleLine(rawIdentifier, 200);
  if (!vehicle || !identifier || (method !== "auction" && method !== "dealer") ||
      typeof jpy !== "number" || !Number.isSafeInteger(jpy) || jpy <= 0) return null;

  if (photoId !== undefined && (typeof photoId !== "string" || !uuid.test(photoId))) return null;
  if (expiresAt !== undefined) {
    if (typeof expiresAt !== "string") return null;
    const expiry = Date.parse(expiresAt);
    if (!(expiry > now) || new Date(expiry).toISOString() !== expiresAt) return null;
  }

  return {
    vehicle,
    identifier,
    method,
    jpy,
    ...(photoId !== undefined ? { photoId } : {}),
    ...(expiresAt !== undefined ? { expiresAt } : {}),
  };
}

function eligibleApproval(order: Order): Approval | undefined {
  if (order.archived !== null || order.stage !== 3 || order.agreement !== "Signed" || !order.deposit ||
      order.selected !== order.approval?.vehicle) return undefined;
  return order.approval;
}

// Expiry limits when a customer may respond. Existing authorizations remain valid.
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function canPurchase(order: Order, now: number): boolean {
  return eligibleApproval(order)?.status === "authorized";
}

export function decisionAllowed(order: Order, id: string, now: number): boolean {
  const approval = eligibleApproval(order);
  return approval?.id === id && approval.status === "pending" &&
    (approval.expiresAt === undefined || Date.parse(approval.expiresAt) > now);
}
