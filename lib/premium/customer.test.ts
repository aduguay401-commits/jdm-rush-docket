import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { premiumCustomer } from "./customer";
const session = vi.hoisted(() => vi.fn());
const from = vi.hoisted(() => vi.fn());
vi.mock("server-only", () => ({}));
vi.mock("@/lib/customer/auth", () => ({ getCurrentCustomerSession: session }));
vi.mock("@/lib/supabase/server", () => ({
  createServerClient: () => ({ from }),
}));
const req = new Request("https://app.test/api/premium");
const buyer = {
  isCustomer: true,
  disabled: false,
  user: {
    email_confirmed_at: "2026-01-01",
    email: "Buyer@example.test",
    id: "auth",
  },
};
const record = {
  id: "customer",
  email: "buyer@example.test",
  deleted_at: null,
};
function fixture(row: unknown, stale: unknown[] | null) {
  const query = {
    select: () => query,
    eq: () => query,
    neq: vi.fn(() => query),
    limit: () => ({ data: stale }),
    maybeSingle: () => ({ data: row }),
  };
  from.mockReturnValue(query);
  return query;
}
beforeEach(() => {
  vi.stubEnv("PREMIUM_ENABLED", "true");
  session.mockResolvedValue(buyer);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetAllMocks();
});
it("rejects anonymous, disabled, unverified and non-customer sessions before touching billing", async () => {
  for (const item of [
    { user: null },
    { ...buyer, disabled: true },
    { ...buyer, isCustomer: false },
    { ...buyer, user: { ...buyer.user, email_confirmed_at: null } },
  ]) {
    session.mockResolvedValue(item);
    expect(await premiumCustomer(req)).toBeNull();
  }
  expect(from).not.toHaveBeenCalled();
});
it("isolates verified customers from reassigned and unavailable histories", async () => {
  for (const item of [
    null,
    { ...record, deleted_at: "2026-01-01" },
    { ...record, email: "other@example.test" },
  ]) {
    fixture(item, []);
    expect(await premiumCustomer(req)).toBeNull();
  }
  for (const mismatch of [null, [{ id: "other" }]]) {
    fixture(record, mismatch);
    expect(await premiumCustomer(req)).toBeNull();
  }
  const query = fixture(record, []);
  expect(await premiumCustomer(req)).toEqual({
    id: "customer",
    email: "buyer@example.test",
  });
  expect(query.neq).toHaveBeenCalledWith("owner_auth", "auth");
});
it("rejects cross-origin writes and non-JSON posts", async () => {
  for (const headers of [
    { "Content-Type": "application/json", origin: "https://other.test" },
    { "Content-Type": "text/plain", origin: "https://app.test" },
  ]) {
    expect(
      await premiumCustomer(new Request(req.url, { method: "POST", headers })),
    ).toBeNull();
  }
  expect(session).not.toHaveBeenCalled();
});
