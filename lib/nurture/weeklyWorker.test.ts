import { spawnSync } from "node:child_process";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { weeklyCron } from "./weekly";

const mock = vi.hoisted(() => ({ db: vi.fn(), digest: vi.fn(), health: vi.fn(), rpc: vi.fn(), queue: vi.fn(), ready: vi.fn() }));
vi.mock("@/lib/inventory/japanStock", () => ({ weeklyStockHealth: mock.health }));
vi.mock("./weeklyPhotoReview", () => ({ photoReviewReady: mock.ready }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createServerClient: mock.db }));
vi.mock("./trial", () => ({ trialEnabled: () => true }));
vi.mock("./activation", () => ({ trialAvailable: () => true }));
vi.mock("@/lib/premium/dispatch", () => ({
  premiumDelivery: () => true,
  readyGroups: async function* () {
    yield ["first"];
    yield ["second"];
    yield ["next pass"];
  },
  runDigest: mock.digest,
}));

beforeEach(() => {
  vi.useFakeTimers();
  mock.ready.mockResolvedValue(true);
  vi.stubEnv("WEEKLY_INVENTORY_MODE", "catalog");
  vi.stubEnv("WEEKLY_WORKER_MODE", "external");
  vi.stubEnv("WEEKLY_WORKER_RUN_ENABLED", "true");
  vi.stubEnv("PREMIUM_ENABLED", "true");
  vi.stubEnv("WEEKLY_DELIVERY_ENABLED", "true");
  vi.stubEnv("DEV_MODE", "false");
  vi.stubEnv("VERCEL", undefined);
  vi.stubGlobal("fetch", () => {
    throw Error("Network forbidden");
  });
  mock.queue.mockResolvedValue({ data: [] });
  const chain = {
    rpc: mock.rpc,
    from: () => chain,
    select: () => chain,
    eq: () => chain,
    lt: () => chain,
    lte: () => chain,
    or: () => chain,
    order: () => chain,
    limit: () => chain,
    returns: mock.queue,
  };
  mock.db.mockReturnValue(chain);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.resetAllMocks();
});

it("defers scheduled and opt-in wake-ups to the same external worker", async () => {
  for (const id of [undefined, "order"])
    expect(await (await weeklyCron(id)).json()).toEqual({ disabled: true });
  expect(mock.db).not.toHaveBeenCalled();
});
it.each([
  ["WEEKLY_WORKER_RUN_ENABLED", "false"],
  ["WEEKLY_WORKER_MODE", "vercel"],
  ["WEEKLY_WORKER_MODE", "typo"],
  ["VERCEL", "1"],
  ["WEEKLY_DELIVERY_ENABLED", "false"],
])("refuses external work with %s=%s", async (key, value) => {
  vi.stubEnv(key, value);
  expect(await (await weeklyCron(undefined, "external")).json()).toEqual({
    disabled: true,
  });
  expect(mock.db).not.toHaveBeenCalled();
});
it("allows slow accounts to finish past 300s and defers the next account after the start window", async () => {
  mock.digest.mockImplementation(async () => {
    vi.advanceTimersByTime(510000);
    return "sent";
  });
  expect(await (await weeklyCron(undefined, "external")).json()).toMatchObject({
    sent: 2,
  });
  expect(mock.digest).toHaveBeenCalledTimes(2);
});
it("loads the private server runtime offline and rejects accidental execution", () => {
  const cli = (args: string[], env = {}) =>
    spawnSync(process.execPath, ["scripts/weekly-worker.mjs", ...args], {
      env: { NODE_ENV: "test", ...env },
      encoding: "utf8",
      timeout: 5000,
    });
  const check = cli([]);
  expect(check.status, check.stderr).toBe(0);
  expect(check.stdout).toContain("No database connection");
  const missing = cli(["--check"], { WEEKLY_WORKER_MODE: "external" });
  expect(missing.status).toBe(1);
  expect(missing.stdout).toContain("Delivery will be held");
  expect(cli(["--run"]).status).toBe(1);
  expect(cli(["--status", "--run"]).status).toBe(1);
});

it("disables scheduled processing during a single-address pilot", async () => {
  vi.stubEnv("DOCKET_PIPELINE_ENABLED", "true");
  vi.stubEnv("PIPELINE_COMMS_ENABLED", "true");
  vi.stubEnv("WEEKLY_DELIVERY_ENABLED", "false");
  vi.stubEnv("WEEKLY_PILOT_EMAIL", "pilot@example.test");
  vi.stubEnv("WEEKLY_PILOT_TOKEN", "a".repeat(64));
  expect(await (await weeklyCron(undefined, "external")).json()).toEqual({ disabled: true });
  expect(mock.db).not.toHaveBeenCalled();
});

it.each(["stale", "unavailable", "unconfigured"])(
  "holds the due queue before any lease or digest when stock is %s", async (state) => {
    mock.queue.mockResolvedValue({ data: [{ search_id: "due", delivered: 1 }] });
    mock.health.mockResolvedValue({ state });
    expect(await (await weeklyCron(undefined, "external")).json()).toMatchObject({
      inventoryHeld: true, sent: 0, skipped: 1, failed: 0,
    });
    expect(mock.health).toHaveBeenCalledOnce();
    expect(mock.rpc).not.toHaveBeenCalled();
    expect(mock.digest).not.toHaveBeenCalled();
  },
);

it("does not check the feed for an empty free queue", async () => {
  vi.stubEnv("PREMIUM_ENABLED", "false");
  expect((await weeklyCron(undefined, "external")).status).toBe(200);
  expect(mock.health).not.toHaveBeenCalled();
});

it("resumes on recovery and stops starting trials when inventory expires mid-batch", async () => {
  vi.stubEnv("PREMIUM_ENABLED", "false");
  mock.queue.mockResolvedValue({ data: [
    { search_id: "first", delivered: 1 }, { search_id: "second", delivered: 1 },
  ] });
  mock.health.mockResolvedValue({ state: "fresh", expiresAt: Date.now() + 1000 });
  mock.rpc.mockImplementation(async () => {
    vi.advanceTimersByTime(2000);
    return { data: null };
  });
  expect(await (await weeklyCron(undefined, "external")).json()).toMatchObject({
    inventoryHeld: true, sent: 0, skipped: 1,
  });
  expect(mock.rpc).toHaveBeenCalledExactlyOnceWith("lease_free_trial", { p_search: "first" });
});

it.each(["asnet","automatic","combined","beforward"])(
  "does not gate %s searches on the old full catalog", async (mode) => {
    vi.stubEnv("WEEKLY_INVENTORY_MODE",mode);
    vi.stubEnv("PREMIUM_ENABLED","false");
    mock.queue.mockResolvedValue({data:[{search_id:"due", delivered:0}]});
    mock.rpc.mockResolvedValue({data:null});
    expect(await (await weeklyCron(undefined,"external")).json()).toMatchObject({skipped:1});
    expect(mock.rpc).toHaveBeenCalledWith("lease_free_trial",{p_search:"due"});
    expect(mock.health).not.toHaveBeenCalled();
  },
);

it.each([true,false])("holds accounts before leasing when photo checks fail, free due = %s", async free => {
  if (free) mock.queue.mockResolvedValue({data:[{search_id:"due", delivered:0}]});
  vi.stubEnv("WEEKLY_INVENTORY_MODE","asnet");
  mock.ready.mockResolvedValue(false);
  const response = await weeklyCron(undefined,"external");
  expect(response.status).toBe(503);
  expect(await response.json()).toMatchObject({photoReviewHeld:true,sent:0});
  expect(mock.rpc).not.toHaveBeenCalled();
  expect(mock.digest).not.toHaveBeenCalled();
});
