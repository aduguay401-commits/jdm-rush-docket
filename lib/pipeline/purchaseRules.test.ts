import { describe, expect, it } from "vitest";
import { order } from "./fixtures";
import { canPurchase, decisionAllowed, parseOffer } from "./purchaseRules";
import type { Approval, Offer, Order } from "./types";

const now = Date.UTC(2026, 11, 23, 15);
const offer: Offer = {
  vehicle: "1998 Toyota Chaser Tourer V",
  identifier: "JZX100-0123456",
  method: "auction",
  jpy: 2_500_000,
};
const approval: Approval = {
  ...offer,
  id: "be5b3236-b0bc-47b8-939e-a9df22ea974b",
  status: "pending",
  requestedAt: now - 60_000,
};
const photoId = "d4c7698b-472f-4f69-84f1-6bb257555216";
const expiresAt = new Date(now + 60_000).toISOString();

function active(overrides: Partial<Order> = {}): Order {
  return order({
    id: 1,
    name: "John Kowalchuk",
    created: now - 120_000,
    vehicle: offer.vehicle,
    stage: 3,
    agreement: "Signed",
    deposit: { amount: "2500", date: "2026-12-22", by: "Adam" },
    selected: offer.vehicle,
    approval,
    ...overrides,
  });
}

describe("parseOffer", () => {
  it("accepts auction and dealer offers, trims text and preserves valid optional fields", () => {
    expect(parseOffer(offer, now)).toEqual(offer);
    expect(parseOffer({
      ...offer,
      vehicle: `  ${offer.vehicle}  `,
      identifier: ` ${offer.identifier} `,
      method: "dealer",
      photoId,
      expiresAt,
    }, now)).toEqual({ ...offer, method: "dealer", photoId, expiresAt });
    expect(parseOffer({ ...offer, jpy: Number.MAX_SAFE_INTEGER }, now)?.jpy).toBe(Number.MAX_SAFE_INTEGER);
  });

  it.each([
    null,
    [],
    "offer",
    {},
    { ...offer, amount: 2_500_000 },
    { ...offer, status: "authorized" },
    { ...offer, method: "private" },
    { ...offer, jpy: "2500000" },
    { ...offer, jpy: 0 },
    { ...offer, jpy: -1 },
    { ...offer, jpy: 1.5 },
    { ...offer, jpy: Number.MAX_SAFE_INTEGER + 1 },
    { ...offer, jpy: NaN },
    { ...offer, jpy: Infinity },
    { ...offer, vehicle: " " },
    { ...offer, vehicle: "車\n車" },
    { ...offer, vehicle: "car\r" },
    { ...offer, vehicle: "a".repeat(501) },
    { ...offer, identifier: "" },
    { ...offer, identifier: "lot\u0000number" },
    { ...offer, identifier: "lot\u2028number" },
    { ...offer, identifier: "i".repeat(201) },
    { ...offer, photoId: null },
    { ...offer, photoId: "photo.jpg" },
    { ...offer, expiresAt: null },
    { ...offer, expiresAt: "tomorrow" },
    { ...offer, expiresAt: "2026-12-23T16:00:00Z" },
    { ...offer, expiresAt: "2026-12-23T16:00:00.000+00:00" },
    { ...offer, expiresAt: "2027-02-30T16:00:00.000Z" },
    { ...offer, expiresAt: new Date(now).toISOString() },
    { ...offer, expiresAt: new Date(now - 1).toISOString() },
  ])("rejects invalid input %j", (input) => {
    expect(parseOffer(input, now)).toBeNull();
  });
});

describe("purchase and response eligibility", () => {
  const authorized: Approval = { ...approval, status: "authorized", decidedAt: now };

  it("allows a purchase with an authorization even after its response deadline", () => {
    expect(canPurchase(active({ approval: authorized }), now)).toBe(true);
    expect(canPurchase(active({ approval: { ...authorized, method: "dealer", expiresAt } }), now + 120_000)).toBe(true);
  });

  it.each<Approval["status"]>(["pending", "declined", "lost", "superseded"])(
    "blocks purchases with %s approval", status => {
      expect(canPurchase(active({ approval: { ...approval, status } }), now)).toBe(false);
    },
  );

  it.each<Partial<Order>>([
    { stage: 2 },
    { stage: 4 },
    { agreement: "Not sent" },
    { agreement: "Sent" },
    { deposit: null },
    { archived: "No reply" },
    { selected: "" },
    { selected: offer.vehicle.toLowerCase() },
    { selected: `${offer.vehicle} ` },
    { approval: undefined },
  ])("requires an eligible active order for either operation (%j)", overrides => {
    expect(canPurchase(active({ approval: authorized, ...overrides }), now)).toBe(false);
    expect(decisionAllowed(active(overrides), approval.id, now)).toBe(false);
  });

  it("allows only a current pending approval to receive a response", () => {
    expect(decisionAllowed(active(), approval.id, now)).toBe(true);
    expect(decisionAllowed(active(), "other-approval", now)).toBe(false);
    for (const status of ["authorized", "declined", "lost", "superseded"] as const) {
      expect(decisionAllowed(active({ approval: { ...approval, status } }), approval.id, now)).toBe(false);
    }
  });

  it("enforces an exclusive response deadline", () => {
    const expiring = active({ approval: { ...approval, expiresAt } });
    expect(decisionAllowed(expiring, approval.id, now + 59_999)).toBe(true);
    expect(decisionAllowed(expiring, approval.id, now + 60_000)).toBe(false);
    expect(decisionAllowed(expiring, approval.id, now + 60_001)).toBe(false);
    expect(decisionAllowed(active({ approval: { ...approval, expiresAt: "invalid" } }), approval.id, now)).toBe(false);
  });
});
