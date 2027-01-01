import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { readOffer } from "./activation";
import { POST } from "@/app/api/nurture/opt-in/[token]/route";

const f = vi.hoisted(() => ({
  load: vi.fn(),
  rpc: vi.fn(),
  after: vi.fn(),
  cron: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("next/server", async (original) => ({
  ...(await original<typeof import("next/server")>()),
  after: f.after,
}));
vi.mock("./weekly", () => ({ weeklyCron: f.cron }));
vi.mock("@/lib/pipeline/store", () => ({ load: f.load }));
const email = "fixture@example.test",
  id = "11111111-1111-4111-8111-111111111111";
const token = "22222222-2222-4222-8222-222222222222";
const query = {
  select: () => query,
  eq: () => query,
  gt: () => query,
  maybeSingle: async () => ({ data: { email, docket_id: id, active: false } }),
};
vi.mock("@/lib/supabase/server", () => ({
  createServerClient: () => ({ from: () => query, rpc: f.rpc }),
}));
const item = {
  row: {
    id,
    created_at: "2026-12-01T00:00:00Z",
    customer_email: email,
    lead_source: "exact_quote",
    status: "new",
    destination_city: "Winnipeg",
    vehicle_make: "Toyota",
    vehicle_model: "Chaser",
  },
  signed: false,
  events: [],
};
const submit = (origin = "https://example.test") =>
  POST(
    new Request("https://example.test/api/nurture/opt-in/" + token, {
      method: "POST",
      headers: { origin },
    }),
    { params: Promise.resolve({ token }) },
  );
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("WEEKLY_INVENTORY_MODE", "catalog");
  for (const key of [
    "DOCKET_PIPELINE_ENABLED",
    "PIPELINE_COMMS_ENABLED",
    "WEEKLY_MATCHES_ENABLED",
    "WEEKLY_DELIVERY_ENABLED",
    "WEEKLY_TRIALS_ENABLED",
  ])
    vi.stubEnv(key, "true");
  for (const key of [
    "WEEKLY_ASNET_KEY",
    "SMTP_USER",
    "SMTP_PASS",
    "WEEKLY_READY_SECRET",
  ])
    vi.stubEnv(key, "x".repeat(40));
  vi.stubEnv("WEEKLY_ASNET_URL", "https://relay.example.test/weekly");
  vi.stubEnv("WEEKLY_STOCK_URL", "https://photos.example.test/weekly/inventory.json");
  vi.stubEnv("WEEKLY_PHOTO_ORIGINS", "https://photos.example.test");
  vi.stubEnv("CRON_SECRET", "fixture-cron");
  vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://example.test");
  vi.stubEnv("DEV_MODE", "false");
  vi.stubEnv("PIPELINE_QUALIFICATION_MODE", "live");
  vi.stubEnv("PIPELINE_QUALIFICATION_FROM", "2020-01-01T00:00:00Z");
  f.load.mockResolvedValue([item]);
  f.rpc.mockResolvedValue({ data: true });
});
afterEach(() => vi.unstubAllEnvs());
it("never activates during preview, starts once confirmed on the site", async () => {
  expect(await readOffer(token)).toMatchObject({ vehicle: "Toyota Chaser" });
  await submit("https://elsewhere.test");
  expect(f.rpc).not.toHaveBeenCalled();
  expect((await submit()).status).toBe(303);
  expect(f.rpc).toHaveBeenCalledWith(
    "start_free_trial",
    expect.objectContaining({ p_token: token }),
  );
  expect(f.after).toHaveBeenCalledOnce();
  await f.after.mock.calls[0][0]();
  expect(f.cron).toHaveBeenCalledWith(id);
});
it("does not start when delivery is disabled, recipient changed or destination unsupported", async () => {
  for (const patch of [
    { customer_email: "other@example.test" },
    { destination_city: "Halifax" },
    { marketing_unsubscribed_at: "2026-12-03" },
  ]) {
    f.load.mockResolvedValueOnce([{ ...item, row: { ...item.row, ...patch } }]);
    await submit();
  }
  vi.stubEnv("WEEKLY_DELIVERY_ENABLED", "false");
  await submit();
  expect(f.rpc).not.toHaveBeenCalled();
  expect(f.after).not.toHaveBeenCalled();
});
it("does not schedule rejected claims", async () => {
  f.rpc.mockResolvedValue({ data: false });
  expect((await submit()).headers.get("location")).toContain("error=1");
  expect(f.after).not.toHaveBeenCalled();
});

it.each([
  ["WEEKLY_STOCK_URL", ""],
  ["WEEKLY_STOCK_URL", "http://feed.example.test/stock.json"],
  ["WEEKLY_PHOTO_ORIGINS", "https://photos.example.test/inventory"],
  ["WEEKLY_ASNET_KEY", "short"],
  ["WEEKLY_ASNET_URL", "https://user:password@example.test"],
  ["CRON_SECRET", "  "],
  ["VERCEL_ENV", "preview"],
  ["NEXT_PUBLIC_APP_URL", "https://example.test/path"],
])("holds trial enrolment when %s is unusable", async (key, value) => {
  vi.stubEnv(key, value);
  expect(await readOffer(token)).toBeNull();
  await submit();
  expect(f.load).not.toHaveBeenCalled();
  expect(f.rpc).not.toHaveBeenCalled();
  expect(f.after).not.toHaveBeenCalled();
});

it("keeps hosted confirmation scoped to the pilot mailbox with all public switches off", async () => {
  for (const name of ["WEEKLY_MATCHES_ENABLED", "WEEKLY_TRIALS_ENABLED", "WEEKLY_DELIVERY_ENABLED"])
    vi.stubEnv(name, "false");
  vi.stubEnv("WEEKLY_PILOT_EMAIL", "other@example.test");
  vi.stubEnv("WEEKLY_PILOT_TOKEN", "a".repeat(64));
  expect(await readOffer(token)).toBeNull();
  await submit();
  expect(f.rpc).not.toHaveBeenCalled();
  vi.stubEnv("WEEKLY_PILOT_EMAIL", email);
  expect(await readOffer(token)).toMatchObject({ vehicle: "Toyota Chaser" });
  await submit();
  expect(f.rpc).toHaveBeenCalledOnce();
  expect(f.after).toHaveBeenCalledOnce();
});
