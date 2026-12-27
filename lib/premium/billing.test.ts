import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { setupSession, collect, signedEvent, stripeEnabled } from "./stripe";
import { reconcile, closeDue } from "./billing";
const rpc = vi.hoisted(() => vi.fn());
const from = vi.hoisted(() => vi.fn());
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({
  createServerClient: () => ({ rpc, from }),
}));
beforeEach(() => {
  vi.stubEnv("PREMIUM_BILLING_ENABLED", "true");
  vi.stubEnv("WEEKLY_STRIPE_SECRET_KEY", "sk_test_example");
  vi.stubEnv("WEEKLY_STRIPE_WEBHOOK_SECRET", "whsec_fixture");
  vi.stubEnv("WEEKLY_MATCHES_TAX_MODE", "none");
  vi.stubGlobal("fetch", vi.fn());
  rpc.mockResolvedValue({ error: null });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});
describe("Premium test billing", () => {
  it("pins an approved Canadian merchant and rejects mixed environments", async () => {
    vi.stubEnv("VERCEL_ENV", "production");
    expect(stripeEnabled()).toBe(false);
    vi.stubEnv("WEEKLY_STRIPE_MODE", "live");
    vi.stubEnv("WEEKLY_STRIPE_SECRET_KEY", "sk_live_fixture");
    vi.stubEnv("WEEKLY_STRIPE_ACCOUNT", "acct_fixture");
    vi.stubEnv("DEV_MODE", "false");
    expect(stripeEnabled()).toBe(false);
    vi.stubEnv("WEEKLY_LIVE_BILLING_APPROVED", "true");
    const account = {
      id: "acct_fixture",
      country: "CA",
      charges_enabled: true,
      payouts_enabled: true,
    };
    for (const change of [
      { id: "acct_other" },
      { country: "US" },
      { charges_enabled: false },
      { payouts_enabled: false },
    ]) {
      vi.mocked(fetch).mockResolvedValueOnce(
        Response.json({ ...account, ...change }),
      );
      await expect(collect("bill", "cus", "pm")).rejects.toThrow("Merchant");
    }
    expect(fetch).toHaveBeenCalledTimes(4);
    for (const livemode of [false, true]) {
      vi.mocked(fetch)
        .mockResolvedValueOnce(Response.json(account))
        .mockResolvedValueOnce(Response.json({ id: "pi_fixture", livemode }));
      const payment = collect("bill", "cus", "pm");
      if (livemode)
        await expect(payment).resolves.toMatchObject({ id: "pi_fixture" });
      else await expect(payment).rejects.toThrow("Invalid payment");
    }
    vi.stubEnv("VERCEL_ENV", "preview");
    expect(stripeEnabled()).toBe(false);
  });
  it("refuses production keys and unsupported tax settings", async () => {
    vi.stubEnv("WEEKLY_MATCHES_TAX_MODE", "stripe_tax");
    expect(stripeEnabled()).toBe(false);
    vi.stubEnv("WEEKLY_MATCHES_TAX_MODE", "none");
    vi.stubEnv("WEEKLY_STRIPE_SECRET_KEY", "sk_live_example");
    await expect(collect("bill", "cus", "pm")).rejects.toThrow();
    expect(fetch).not.toHaveBeenCalled();
  });
  it("authenticates raw bodies with freshness, rotation and mode checks", () => {
    const raw = JSON.stringify({
      type: "payment_intent.succeeded",
      livemode: false,
      id: "evt_1",
      data: { object: { id: "pi_1" } },
    });
    const sign = (body: string) =>
      "t=1000,v1=old,v1=" +
      createHmac("sha256", "secret")
        .update("1000." + body)
        .digest("hex");
    expect(signedEvent(raw, sign(raw), "secret", 1000000)?.id).toBe("evt_1");
    expect(signedEvent(raw + " ", sign(raw), "secret", 1000000)).toBeNull();
    expect(signedEvent(raw, sign(raw), "secret", 1400000)).toBeNull();
    const live = raw.replace("false", "true");
    expect(signedEvent(live, sign(live), "secret", 1000000)).toBeNull();
  });
  it("uses setup only and never collects at signup", async () => {
    vi.mocked(fetch).mockResolvedValue(
      Response.json({
        id: "cs_1",
        url: "https://checkout.stripe.com/setup",
        livemode: false,
      }),
    );
    await setupSession("cus", "attempt", "https://example.test");
    const body = vi.mocked(fetch).mock.calls[0][1]?.body as URLSearchParams;
    expect(body.get("mode")).toBe("setup");
    expect(body.has("amount")).toBe(false);
  });
  it("uses a stable single fee with the correct currency", async () => {
    vi.mocked(fetch).mockImplementation(async () =>
      Response.json({ livemode: false, id: "pi_1" }),
    );
    await collect("bill", "cus", "pm");
    await collect("bill", "cus", "pm");
    for (const [, opts] of vi.mocked(fetch).mock.calls) {
      expect(new Headers(opts?.headers).get("Idempotency-Key")).toBe(
        "weekly-close-bill",
      );
      expect(Object.fromEntries(opts?.body as URLSearchParams)).toMatchObject({
        amount: "799",
        currency: "cad",
        off_session: "true",
      });
    }
  });
  it("does not credit after a timeout or retry a pending charge", async () => {
    const q = {
      select: () => q,
      eq: () => q,
      lte: () => q,
      order: () => q,
      limit: () => ({ data: [{ id: "s" }] }),
    };
    from.mockReturnValue(q);
    rpc.mockResolvedValueOnce({
      data: { id: "bill", customer: "cus", method: "pm" },
    });
    vi.mocked(fetch).mockRejectedValue(new Error("timeout"));
    expect((await closeDue()).held).toBe(1);
    await closeDue();
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(rpc.mock.calls.map((call) => call[0])).toEqual([
      "premium_close_period",
      "premium_close_period",
    ]);
  });
  it.each([
    ["payment_intent.succeeded", 799, true],
    ["payment_intent.succeeded", 798, false],
    ["payment_intent.requires_action", 799, false],
    ["charge.refunded", 799, false],
    ["charge.dispute.created", 799, false],
  ] as const)("reconciles %s at %s cents", async (type, amount, success) => {
    vi.mocked(fetch)
      .mockResolvedValueOnce(
        Response.json({
          id: "pi_1",
          customer: "cus",
          livemode: false,
          status: "succeeded",
          amount_received: amount,
          currency: "cad",
          metadata: { settlement: "bill" },
          latest_charge: "ch_1",
        }),
      )
      .mockResolvedValueOnce(
        Response.json({
          id: "ch_1",
          livemode: false,
          payment_intent: "pi_1",
          status: "succeeded",
          refunded: false,
          amount_refunded: 0,
          disputed: false,
        }),
      );
    await reconcile("evt_1", type, { id: "pi_1", payment_intent: "pi_1" });
    expect(rpc).toHaveBeenCalledWith(
      "premium_payment",
      expect.objectContaining({ p_success: success, p_payment: "pi_1" }),
    );
  });
});

const role = vi.hoisted(() => vi.fn());
vi.mock("@/lib/admin/auth", () => ({
  getCurrentUserRole: role,
  requireAdminOrAgent: async () =>
    ["agent", "admin"].includes((await role()).role),
}));

describe("Private credit controls", () => {
  const id = "11111111-1111-4111-8111-111111111111";
  const req = () =>
    new Request("https://app.test/api/premium/billing/order?docketId=" + id, {
      method: "POST",
      headers: {
        origin: "https://app.test",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ docketId: id, exportFeeCents: 120000 }),
    });
  it.each(["agent", "customer", null])(
    "prevents %s from issuing a credit invoice",
    async (current) => {
      vi.stubEnv("PREMIUM_ENABLED", "true");
      vi.stubEnv("PREMIUM_FEE_INVOICES_ENABLED", "true");
      role.mockResolvedValue({ role: current, user: { id } });
      const route = await import("@/app/api/premium/billing/order/route");
      expect((await route.POST(req())).status).toBe(403);
      if (current !== "agent")
        expect((await route.GET(req())).status).toBe(403);
      expect(rpc).not.toHaveBeenCalled();
      expect(from).not.toHaveBeenCalled();
    },
  );
  it("requires invoice activation separately", async () => {
    role.mockResolvedValue({ role: "admin", user: { id } });
    vi.stubEnv("PREMIUM_ENABLED", "true");
    vi.stubEnv("PREMIUM_FEE_INVOICES_ENABLED", "false");
    const route = await import("@/app/api/premium/billing/order/route");
    expect((await route.POST(req())).status).toBe(404);
    vi.stubEnv("PREMIUM_FEE_INVOICES_ENABLED", "true");
    rpc.mockResolvedValue({ data: true });
    expect((await route.POST(req())).status).toBe(200);
    expect(rpc).toHaveBeenCalledWith("premium_issue_fee", {
      p_order: id,
      p_export_fee: 120000,
      p_actor: id,
    });
  });
  it("requires a verified checkout and successful off-session setup", async () => {
    vi.mocked(fetch).mockImplementation(async (url) =>
      Response.json(
        String(url).includes("checkout")
          ? {
              id: "cs_1",
              customer: "cus",
              mode: "setup",
              setup_intent: "seti_1",
              status: "complete",
              metadata: { attempt: id },
              livemode: false,
            }
          : {
              id: "seti_1",
              status: "succeeded",
              customer: "cus",
              usage: "off_session",
              payment_method: "pm_1",
              metadata: { attempt: id },
              livemode: false,
            },
      ),
    );
    await reconcile("evt_1", "checkout.session.completed", {
      id: "cs_1",
      metadata: { attempt: id },
    });
    expect(rpc).toHaveBeenCalledWith("premium_finish_setup", {
      p_attempt: id,
      p_event: "evt_1",
      p_method: "pm_1",
      p_stripe: "cus",
    });
  });
});
