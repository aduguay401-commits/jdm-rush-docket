import { it, beforeEach, vi, expect } from "vitest";
import { trialAction, trialHistory } from "./trialHistory";

const mock = vi.hoisted(() => ({
  rpc: vi.fn(),
  load: vi.fn(),
  confirm: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({
  createServerClient: () => ({ rpc: mock.rpc }),
}));
vi.mock("@/lib/pipeline/store", () => ({ load: mock.load }));
vi.mock("@/lib/pipeline/mapping", () => ({
  mapRecord: () => ({
    order: {
      weekly: {
        search: { make: "Toyota", model: "Chaser", destination: "Winnipeg" },
      },
    },
  }),
}));
vi.mock("@/lib/nurture/ready", () => ({
  readyUrl: async () => "https://test.invalid/verify/token",
  confirmReady: mock.confirm,
}));
const reference = "JRM-ABCDEF123456";
const id = "trial-11111111-1111-4111-8111-111111111111-" + reference;
const c = { id: "owner", email: "buyer@example.test" };
beforeEach(() => {
  vi.resetAllMocks();
  mock.rpc.mockResolvedValue({
    data: {
      id: "trial",
      docket: "linked",
      status: "complete",
      edition: 3,
      history: [
        {
          id,
          reference,
          snapshot: {
            ref: "private",
            make: "Toyota",
            year: 1998,
            deliveredCad: 19000,
            model: "Chaser",
            destination: "Winnipeg",
            source: "asnet",
          },
          favourite: true,
        },
      ],
    },
  });
  mock.load.mockResolvedValue([
    { row: { customer_id: c.id, customer_email: c.email } },
  ]);
  mock.confirm.mockResolvedValue(true);
});
it("presents account-scoped completed history without internal fields", async () => {
  const result = await trialHistory(c);
  expect(result.trials[0]).toMatchObject({
    id: "trial",
    status: "complete",
    edition: 3,
  });
  expect(result.history[0]).toMatchObject({
    id,
    reference,
    favourite: true,
    vehicle: { model: "Chaser" },
  });
  expect(JSON.stringify(result)).not.toMatch(/asnet|private/);
});
it("holds reassigned records even if email still matches", async () => {
  mock.load.mockResolvedValue([
    { row: { customer_id: "other", customer_email: c.email } },
  ]);
  expect(await trialHistory(c)).toEqual({ history: [], trials: [] });
});
it("only toggles the requested presentation and never promotes it", async () => {
  expect(await trialAction(c, "favourite", id)).toBe(true);
  expect(mock.rpc).toHaveBeenCalledWith("trial_garage", {
    p_customer: c.id,
    p_email: c.email,
    p_toggle: id,
  });
  expect(mock.confirm).not.toHaveBeenCalled();
});
it("ignores unknown references and promotes an owned result only on explicit request", async () => {
  expect(await trialAction(c, "ready", "bogus")).toBe(false);
  expect(await trialAction(c, "ready", id.slice(0, -1) + "B")).toBe(false);
  expect(mock.confirm).not.toHaveBeenCalled();
  expect(await trialAction(c, "ready", id)).toBe(true);
  expect(mock.confirm).toHaveBeenCalledOnce();
});
