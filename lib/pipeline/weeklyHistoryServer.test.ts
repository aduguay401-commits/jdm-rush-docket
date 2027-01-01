import { afterEach, expect, it, vi } from "vitest";
import { identify, replyContext } from "../nurture/replies";
import { inventory } from "../nurture/weeklyInventory";
import type { Snapshot } from "../nurture/weeklyTypes";
import { weeklyMessage } from "./weeklyHistory";
import { loadPremiumHistory, premiumCampaigns } from "./weeklyHistoryServer";
vi.mock("server-only", () => ({}));
vi.mock("../nurture/weeklyInventory", () => ({ inventory: vi.fn() }));
afterEach(() => {
  vi.resetAllMocks();
  vi.unstubAllEnvs();
});
const search = { make: "Toyota", model: "Chaser", destination: "Winnipeg" };
function car(tag: string): Snapshot {
  return {
    ...search,
    source: "asnet",
    ref: "private-" + tag,
    photoAllowed: false,
    year: 2000,
    sources: [],
    available: true,
    eligible: true,
    basis: "JPY/CAD",
    deliveredCad: 18500,
    reference: "JRM-" + tag,
  };
}
const customer = { customer_id: "c", recipient_email: "adam@example.test" };
const subs = [
  { ...customer, id: "a", docket_id: "one" },
  { ...customer, id: "b", docket_id: "two" },
];
const send = {
  ...customer,
  message_id: "<premium-123@example.test>",
  finished_at: "2026-12-10",
  sections: [
    { id: "a", search, items: [car("A1"), car("A2")] },
    {
      id: "b",
      search,
      items: [car("B1"), car("B2"), car("B3"), car("B4"), car("B5")],
    },
  ],
};
const replyTo = send.message_id;
const history = () => premiumCampaigns(subs, [send], new Set(["JRM-A1"]));
it("projects only the owned digest section and its favourites without private refs", () => {
  const first = weeklyMessage(history().get("one")![0]);
  expect(first.weeklyMatches).toHaveLength(2);
  expect(first.weeklyMatches![0]).toContain("Favourite · JRM-A1");
  expect(JSON.stringify(first)).not.toMatch(/JRM-B|private-|asnet/i);
  expect(
    premiumCampaigns(subs, [{ ...send, customer_id: "other" }], new Set()).size,
  ).toBe(0);
  expect(
    premiumCampaigns(
      subs,
      [{ ...send, recipient_email: "other@example.test" }],
      new Set(),
    ).size,
  ).toBe(0);
});
it("never reads premium storage with the feature disabled", async () => {
  vi.stubEnv("PREMIUM_ENABLED", "false");
  const from = vi.fn();
  expect((await loadPremiumHistory({ from } as never, ["one"])).size).toBe(0);
  expect(from).not.toHaveBeenCalled();
});
it("requires disambiguation of repeated positions and respects explicit selection", () => {
  const all = [...history().values()].flat();
  expect(identify(all, { replyTo, text: "second" })).toMatch(/which JRM/);
  expect(identify(all, { replyTo, text: "JRM-B2" })).toMatchObject({
    selected: { reference: "JRM-B2" },
  });
  expect(
    identify(all, { replyTo, text: "How about the fifth one?" }),
  ).toMatchObject({ selected: { reference: "JRM-B5" } });
  expect(
    identify(all, { replyTo, text: "option 4", subject: "Ask about JRM-B1" }),
  ).toMatch(/which JRM/);
  expect(identify(all, { replyTo: "<premium-wrong>", text: "JRM-A2" })).toMatch(
    /which JRM/,
  );
});
it("attaches the checked estimate for staff without claiming that missing cars are sold", async () => {
  vi.mocked(inventory).mockResolvedValue([
    { ...car("A1"), deliveredCad: 19900 },
  ]);
  const context = await replyContext(
    history().get("one")!,
    { text: "JRM-A1" },
    false,
  );
  expect(inventory).toHaveBeenCalledWith(search, true, true);
  expect(context).toContain("$18,500");
  expect(context).toContain("$19,900");
  expect(context).toContain("availability unconfirmed");
  expect(context).not.toMatch(/private-|asnet|sold/i);
});
it("withholds supplier labels embedded in snapshot fields or refreshed evidence", async () => {
  const section = history().get("one")![0];
  section.inventory_refs[0] = { ...car("A1"), trim: "AS-NET" };
  expect(weeklyMessage(section).weeklyMatches![0]).toContain("withheld");
  vi.mocked(inventory).mockRejectedValue(new Error("offline"));
  expect(await replyContext([section], { text: "JRM-A1" }, true)).not.toContain(
    "AS-NET",
  );
});

it("rechecks the provider of an earlier backup vehicle on a later reply",async()=>{
  vi.stubEnv("WEEKLY_INVENTORY_MODE","automatic");
  try {
    const section = history().get("one")![0];
    section.inventory_refs = section.inventory_refs.map(item=>({...item, source:"japan_stock"}));
    vi.mocked(inventory).mockResolvedValue([]);
    const answer = await replyContext([section],{text:"JRM-A1"},true);
    expect(inventory).toHaveBeenLastCalledWith(search,true,true,"beforward");
    expect(answer).toContain("availability unconfirmed");
    expect(answer).not.toMatch(/asnet|beforward|private-/i);
  } finally {
    vi.unstubAllEnvs();
  }
});

it("pins a reply to the original ASNET car and withholds unverifiable replacements", async () => {
  vi.stubEnv("WEEKLY_INVENTORY_MODE", "automatic");
  const section = history().get("one")![0];
  const original = { ...car("A2"), chassis: "JZX100-001" };
  section.inventory_refs[1] = original;
  const enquiry = { text: "Is the second one still available?", replyTo };
  for (const change of [
    { available: false }, { eligible: false }, { chassis: "JZX100-002" },
    { ref: "private-replacement" }, { source: "japan_stock" as const },
    { year: 1999 }, { deliveredCad: 0 }, { deliveredCad: Number.NaN },
  ]) {
    vi.mocked(inventory).mockResolvedValueOnce([{ ...original, ...change }]);
    const answer = await replyContext([section], enquiry, true);
    expect(inventory).toHaveBeenLastCalledWith(search, true, true, "asnet");
    expect(answer).toContain("Customer asked about JRM-A2");
    expect(answer).toContain("availability unconfirmed");
    expect(answer).not.toMatch(/listed now|private-|asnet|sold/i);
  }
});

it.each([false, true])("keeps the selection when verification times out, long wait %s", async (longWait) => {
  vi.useFakeTimers();
  try {
    vi.mocked(inventory).mockImplementationOnce(() => new Promise(() => {}));
    const pending = replyContext(history().get("one")!, { text: "JRM-A2" }, true, longWait);
    await vi.dynamicImportSettled();
    await vi.advanceTimersByTimeAsync(longWait ? 95000 : 3500);
    const answer = await pending;
    expect(answer).toContain("Customer asked about JRM-A2");
    expect(answer).toContain("availability unconfirmed");
    expect(answer).not.toMatch(/listed now|sold/i);
  } finally {
    vi.useRealTimers();
  }
});
