import { readFileSync } from "node:fs";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Campaign } from "./preferences";
import type { Listing, Snapshot } from "./weeklyTypes";

vi.mock("./ready", () => ({
  readyUrl: async () => "https://example.test/nurture/ready/fixture",
}));
vi.mock("@/lib/nurture/weeklyPhotoReview", async (original) => ({
  ...await original<typeof import("@/lib/nurture/weeklyPhotoReview")>(),
  detectRegions: async () => [],
}));
vi.mock("server-only", () => ({}));
const mock = vi.hoisted(() => ({
  load: vi.fn(),
  inventory: vi.fn(),
  send: vi.fn(),
}));
vi.mock("@/lib/email", () => ({ sendEmail: mock.send }));
vi.mock("@/lib/pipeline/store", () => ({ load: mock.load }));
vi.mock("./weeklyInventory", () => ({ inventory: mock.inventory }));

import { PrimaryUnavailable } from "./weeklySources";
import { currentSearch, inferCriteria } from "./preferences";
import { identify, replyContext } from "./replies";
import { runSubscription, shortlist, weeklyCron } from "./weekly";
import { mapRecord, type LegacyRow } from "../pipeline/mapping";

const search = { make: "Toyota", model: "Chaser", destination: "Winnipeg" };
const car: Listing = {
  ...search,
  source: "japan_stock",
  ref: "secret-id",
  year: 1999,
  available: true,
  eligible: true,
  deliveredCad: 22500,
  basis: "fixture",
  photoAllowed: true,
  photoUrl: "https://photos.example.test/car.jpg",
};
const sub = {
  started_at: "2026-12-01T00:00:00Z",
  search_id: "search",
  delivered: 0,
  lead_saved_searches: { anchor_ref: null },
  docket_id: "11111111-1111-4111-8111-111111111111",
  email: "buyer@example.test",
};
const row = {
  id: sub.docket_id,
  status: "new",
  created_at: "2026-12-01T00:00:00Z",
  lead_source: "exact_quote",
  customer_email: sub.email,
  vehicle_make: search.make,
  vehicle_model: search.model,
  destination_city: search.destination,
  marketing_consent: true,
} as LegacyRow;
const item = { row, events: [], signed: false };

const query = {
  select: () => query,
  eq: () => query,
  is: () => query,
  maybeSingle: async () => ({
    data: { marketing_unsubscribe_token: "fixture" },
  }),
  single: async () => ({ data: { id: "claim" } }),
};
const rpc = vi.fn();
const db = { from: () => query, rpc } as unknown as Parameters<
  typeof runSubscription
>[0];

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("PIPELINE_QUALIFICATION_MODE", "live");
  vi.stubEnv("PIPELINE_QUALIFICATION_FROM", "2026-06-01T00:00:00Z");
  vi.stubEnv("WEEKLY_PHOTO_ORIGINS", "https://photos.example.test");
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(readFileSync("public/pipeline/logo.png"))),
  );
  for (const key of [
    "WEEKLY_TRIALS_ENABLED",
    "DOCKET_PIPELINE_ENABLED",
    "PIPELINE_COMMS_ENABLED",
    "WEEKLY_MATCHES_ENABLED",
  ])
    vi.stubEnv(key, "true");
  vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://example.test");
  mock.load.mockResolvedValue([item]);
  mock.inventory.mockResolvedValue([car]);
  rpc.mockImplementation(async (name) => ({
    data: ["finish_free_trial","check_trial_dispatch"].includes(name) ? true : "claim",
  }));
  mock.send.mockResolvedValue({ data: { accepted: [sub.email] } });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it("disables the scheduler without the delivery flag", async () => {
  vi.stubEnv("WEEKLY_DELIVERY_ENABLED", "false");
  expect(await (await weeklyCron()).json()).toEqual({ disabled: true });
});
it("sends an honest search update after successful queries with no remaining stock", async () => {
  mock.inventory.mockResolvedValueOnce([car]).mockResolvedValue([]);
  expect(await shortlist(search, [])).toEqual([]);
  expect(await runSubscription(db, sub)).toBe("sent");
  expect(rpc.mock.calls[1][1].p_snapshots).toEqual([]);
  expect(mock.send).toHaveBeenCalledOnce();
});
it("consent withdrawn during a search prevents sending", async () => {
  mock.load
    .mockResolvedValueOnce([item])
    .mockResolvedValue([
      { ...item, row: { ...row, marketing_consent: false } },
    ]);
  expect(await runSubscription(db, sub)).toBe("skipped");
  expect(mock.send).not.toHaveBeenCalled();
});
it("preserves manual takeover even on an archived subscription", async () => {
  mock.load.mockResolvedValue([
    {
      ...item,
      events: [
        {
          actor_role: "Adam",
          created_at: new Date().toISOString(),
          revision: 1,
          baseline: { stage: 0, archived: null, reviewed: true, rush: false },
          action: { type: "archive", reason: "later" },
        },
      ],
    },
  ]);
  expect(await runSubscription(db, sub)).toBe("skipped");
  expect(mock.inventory).not.toHaveBeenCalled();
});
it.each([
  { type: "archive", reason: "later" },
  { type: "take" },
  { type: "route", workspace: "sales" },
  { type: "readiness", ready: true },
])("stops before inventory on $type", async (action) => {
  mock.load.mockResolvedValue([{ ...item, events: [{
    actor_role: "Adam",
    created_at: new Date().toISOString(),
    revision: 1,
    baseline: { stage: 0, archived: null, reviewed: true, rush: true },
    action,
  }] }]);
  expect(await runSubscription(db, sub)).toBe("skipped");
  expect(mock.inventory).not.toHaveBeenCalled();
  expect(mock.send).not.toHaveBeenCalled();
});
it("drops a search in progress when the recipient confirms ready", async () => {
  mock.load.mockResolvedValueOnce([item]).mockResolvedValue([{ ...item, events: [{
    actor_role: "Relay",
    created_at: new Date().toISOString(),
    revision: 1,
    baseline: { stage: 0, archived: null, reviewed: true, rush: true },
    action: { type: "qualification", live: true, origin: "confirmation",
      signal: "ready", promote: true, fromNurturing: true, facts: {}, reason: "Ready" },
  }] }]);
  expect(await runSubscription(db, sub)).toBe("skipped");
  expect(mock.inventory).toHaveBeenCalled();
  expect(mock.send).not.toHaveBeenCalled();
});
it("checks for handover after reservation before SMTP", async () => {
  rpc.mockResolvedValueOnce({data:"lease"}).mockResolvedValueOnce({data:"slot"})
    .mockResolvedValueOnce({data:false});
  expect(await runSubscription(db, sub)).toBe("skipped");
  expect(rpc).toHaveBeenLastCalledWith("check_trial_dispatch",{p_id:"slot",p_lease:"lease"});
  expect(mock.send).not.toHaveBeenCalled();
});
it("reserves a snapshot for a nurturing subscriber, binds message ID and suppresses retries", async () => {
  expect(await runSubscription(db, sub)).toBe("sent");
  const claim = rpc.mock.calls[1][1];
  const sent = mock.send.mock.calls[0][0];
  expect(sent.headers["Message-ID"]).toBe(claim.p_message);
  expect(sent.text).toContain(claim.p_snapshots[0].reference);
  expect(sent.html).not.toContain(car.ref);
  expect(sent.attachments).toHaveLength(1);
  expect(sent.html).toContain("cid:" + sent.attachments[0].cid);
  expect(sent.html).not.toContain(car.photoUrl);
  expect(sent.attachments[0].contentDisposition).toEqual("inline");
  expect(JSON.stringify(claim.p_snapshots)).not.toContain("Buffer");
  expect(sent.listUnsubscribe.url).toBe(
    "https://example.test/api/nurture/unsubscribe/fixture",
  );
  rpc.mockResolvedValue({ data: null });
  expect(await runSubscription(db, sub)).toBe("skipped");
  expect(mock.send).toHaveBeenCalledOnce();
});
it("persists an uncertain SMTP result for reconciliation", async () => {
  mock.send.mockRejectedValue(new Error("timeout"));
  expect(await runSubscription(db, sub)).toBe("unknown");
  expect(rpc).toHaveBeenCalledWith("finish_free_trial", {
    p_id: "claim",
    p_sent: false,
  });
});
it("respects manual limits and rejects an unreadable ceiling", () => {
  const order = mapRecord(row, false, []).order;
  expect(
    currentSearch(order, { make: "Toyota", model: "Chaser" }, "$20,000–$29,999")
      ?.maxCad,
  ).toBe(29999);
  expect(
    currentSearch({ ...order, max: "25k" }, { make: "Toyota", model: "Chaser" })
      ?.maxCad,
  ).toBe(25000);
  expect(
    currentSearch(
      { ...order, max: "unknown" },
      { make: "Toyota", model: "Chaser" },
    ),
  ).toBeNull();
  expect(inferCriteria("Toyota Chaser Tourer V", "Manual")).toMatchObject({
    trim: "Tourer V",
    transmission: "Manual",
  });
});

const snap = (reference: string): Snapshot => ({
  ...car,
  reference,
  sources: [{ source: car.source, ref: car.ref }],
});
const campaigns: Campaign[] = ["old", "new"].map((id) => ({
  message_id: "<weekly-" + id + ">",
  sent_at: "2026-12-01",
  match_config: { search },
  inventory_refs: [
    snap("JRM-A" + id.toUpperCase()),
    snap("JRM-B" + id.toUpperCase()),
  ],
}));
it("resolves an ordinal against its original email and asks when ambiguous", async () => {
  const text = "What about the second one?";
  expect(identify(campaigns, { text })).toMatch(/ask which/i);
  expect(identify(campaigns, { text, replyTo: "<weekly-old>" })).toMatchObject({
    selected: { reference: "JRM-BOLD" },
  });
  expect(identify(campaigns, { text, subject: "JRM-ANEW" })).toMatch(
    /ask which/i,
  );
  expect(
    await replyContext(campaigns, { text, replyTo: "<weekly-old>" }, false),
  ).toContain("JRM-BOLD");
  expect(mock.inventory).not.toHaveBeenCalled();
  mock.inventory.mockRejectedValue(new Error("offline"));
  const result = await replyContext(
    campaigns,
    { text: "Is JRM-ANEW available?" },
    true,
  );
  expect(result).toContain("availability unconfirmed");
  expect(result).not.toContain(car.ref);
});

it("keeps the Find My JDM description, year range, mileage and transmission together", async () => {
  const { order } = mapRecord(
    {
      ...row,
      vehicle_make: null,
      vehicle_model: null,
      vehicle_description: "Toyota Chaser",
      vehicle_year: "1998–2001",
      weekly_mileage: "120,000 km",
      weekly_transmission: "Manual",
    },
    false,
    [],
  );
  expect(order.weekly?.search).toMatchObject({
    make: "Toyota",
    model: "Chaser",
    minYear: 1998,
    maxYear: 2001,
    maxKm: 120000,
    transmission: "Manual",
  });
  mock.inventory.mockResolvedValue([
    { ...car, transmission: "Manual", km: 132001 },
  ]);
  expect(await shortlist(order.weekly!.search!, [])).toEqual([]);
});

it("does not count supplier failures or run an expired trial", async () => {
  expect(await runSubscription(db, { ...sub, delivered: 3 })).toBe("skipped");
  expect(rpc).not.toHaveBeenCalled();
  mock.inventory.mockRejectedValue(new Error("supplier failed"));
  await expect(runSubscription(db, sub)).rejects.toThrow("supplier failed");
  expect(rpc).toHaveBeenCalledTimes(1);
  expect(mock.send).not.toHaveBeenCalled();
});

it("shows the final expiry and no paid CTA", async () => {
  expect(await runSubscription(db, { ...sub, delivered: 2 })).toBe("sent");
  expect(rpc.mock.calls[1][1].p_config.edition).toBe(3);
  expect(mock.send.mock.calls[0][0].text).not.toContain("7.99");
});

it("holds a search with no usable vehicle photos before claiming SMTP", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response("not an image")),
  );
  await expect(runSubscription(db, sub)).rejects.toThrow("photos unavailable");
  expect(mock.send).not.toHaveBeenCalled();
  expect(rpc).toHaveBeenCalledTimes(1);
});

it("routes an expired reference without quoting or doing a fresh search", async () => {
  const old = {...campaigns[0], match_config:{ search, expired:true }};
  const enquiry = { text: "Is JRM-BOLD still available?" };
  expect(identify([old],enquiry)).toMatchObject({selected:{reference:"JRM-BOLD"}});
  expect(await replyContext([old],enquiry,true)).toContain("history expired");
  expect(mock.inventory).not.toHaveBeenCalled();
  const {weeklyMessage} = await import("../pipeline/weeklyHistory");
  expect(weeklyMessage(old).text).toBe("Match details expired.");
  expect(weeklyMessage(old).weeklyMatches).toBeUndefined();
});

it("does not claim or send a trial if both providers fail", async () => {
  vi.stubEnv("WEEKLY_INVENTORY_MODE","automatic");
  mock.inventory.mockRejectedValueOnce(new PrimaryUnavailable()).mockRejectedValueOnce(Error("backup offline"));
  await expect(runSubscription(db,sub)).rejects.toThrow("backup offline");
  expect(rpc.mock.calls.map(([name])=>name)).toEqual(["lease_free_trial"]);
  expect(mock.send).not.toHaveBeenCalled();
});

it("does not dispatch a successful backup search after a human takes over", async () => {
  vi.stubEnv("WEEKLY_INVENTORY_MODE","automatic");
  mock.inventory.mockRejectedValueOnce(new PrimaryUnavailable()).mockResolvedValue([car]);
  mock.load.mockResolvedValueOnce([item]).mockResolvedValue([]);
  expect(await runSubscription(db,sub)).toBe("skipped");
  expect(mock.inventory).toHaveBeenCalledTimes(3);
  expect(mock.send).not.toHaveBeenCalled();
});

it("does not illustrate a car whose colour changed on recheck", async () => {
  mock.inventory.mockResolvedValueOnce([{...car, colour: "White"}])
    .mockResolvedValueOnce([{...car, colour: "Red"}]);
  await expect(shortlist(search, [])).rejects.toThrow("colour requires review");
  expect(fetch).not.toHaveBeenCalled();
});

it("leaves availability unconfirmed when a reply recheck finds a different colour", async () => {
  const campaign = {...campaigns[0], inventory_refs: [{...snap("JRM-TEST"), colour: "White"}]};
  mock.inventory.mockResolvedValueOnce([{...car, colour: "Red"}]);
  const context = await replyContext([campaign], {text: "Is JRM-TEST available?"}, true);
  expect(context).toContain("availability unconfirmed");
  expect(context).not.toContain("listed now");
});
