import sharp from "sharp";
import { afterEach, expect, it, vi } from "vitest";

import type { Match } from "@/lib/nurture/weeklyTypes";
import { PrimaryUnavailable } from "@/lib/nurture/weeklySources";
import { inventory } from "@/lib/nurture/weeklyInventory";
import { assignMatches, matchBriefs, type Brief } from "./matching";
import { renderDigest } from "./digest";

vi.mock("@/lib/nurture/weeklyPhotoReview", async (original) => ({
  ...await original<typeof import("@/lib/nurture/weeklyPhotoReview")>(),
  detectRegions: async () => [],
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/nurture/weeklyInventory", () => ({ inventory: vi.fn() }));
vi.mock("@/lib/nurture/consent", () => ({
  CASL_SENDER_IDENTITY: "JDM Rush Imports",
}));
const read = vi.mocked(inventory);
afterEach(() => {
  read.mockReset();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

function brief(id: string, model = "Chaser"): Brief {
  return {
    id,
    createdAt: "2026-12-01",
    tier: "premium",
    search: { make: "Toyota", model, destination: "Winnipeg" },
  };
}
function car(i: number, model = "Chaser"): Match {
  const ref = model + i;
  return {
    source: "asnet",
    ref,
    sources: [{ source: "asnet", ref }],
    chassis: "JZX100-" + (100000 + i),
    year: 2000,
    make: "Toyota",
    model,
    destination: "Winnipeg",
    deliveredCad: 22000 + i,
    eligible: true,
    available: true,
    basis: "test",
    photoAllowed: true,
    photoUrl: "https://example.org/" + i,
    colour: "Black",
  };
}
function photos() {
  vi.stubEnv("WEEKLY_PHOTO_ORIGINS", "https://example.org");
  vi.stubGlobal("fetch", async (url: string) => {
    const image = await sharp({
      create: {
        width: 320,
        height: 210,
        channels: 3,
        background: { r: Number(url.split("/").pop()), g: 10, b: 40 },
      },
    })
      .png()
      .toBuffer();
    return new Response(new Uint8Array(image));
  });
}
const settings = {
  firstName: "Adam",
  readyUrl: "https://docket.example/ready",
  unsubscribeUrl: "https://docket.example/unsub",
  manageUrl: "https://docket.example/manage",
};

it("confirms five plus five plus three once in one digest, with private IDs omitted", async () => {
  photos();
  const briefs = [
    brief("a"),
    brief("b", "Vitz"),
    { ...brief("c", "Supra"), tier: "trial" as const, edition: 3 },
  ];
  read.mockImplementation(async (s) =>
    Array.from({ length: 7 }, (_, i) =>
      car(
        i + 10 * briefs.findIndex((b) => b.search.model === s.model),
        s.model,
      ),
    ),
  );
  const sections = await matchBriefs(briefs, []);
  expect(sections.map((s) => s.items.length)).toEqual([5, 5, 3]);
  expect(read).toHaveBeenCalledTimes(6);
  const digest = renderDigest({ ...settings, sections });
  expect(digest.html.match(/>Enquire &nbsp;↗</g)).toHaveLength(13);
  expect(digest.html.match(/src="cid:vehicle-/g)).toHaveLength(13);
  const readyUrls = ["a", "b", "c"].map((k) => settings.readyUrl + "/" + k);
  const multi = renderDigest({ ...settings, sections, readyUrls });
  for (const url of readyUrls) expect(multi.html.split(url)).toHaveLength(2);
  expect(multi.text.match(/I’m ready to buy now/g)).toHaveLength(3);
  expect(digest.text).toContain("Continue my search");
  expect(digest.text).toContain("I’m ready to buy now");
  expect(JSON.stringify(digest)).not.toMatch(/asnet|example.org|JZX100/i);
  expect(new Set(digest.text.match(/JRM-[A-F0-9]+/g)).size).toBe(13);
  expect(() =>
    renderDigest({ ...settings, sections, firstName: "be forward" }),
  ).toThrow("Private");
  expect(() =>
    renderDigest({ ...settings, sections, readyUrl: "https://other.example" }),
  ).toThrow("actions");
});

it("assigns the overlap once to the closer search and breaks ties by age", async () => {
  photos();
  const old = brief("a"),
    newer = { ...brief("b"), createdAt: "2026-12-10" };
  old.search.colour = "White";
  read.mockResolvedValue([car(1)]);
  const sections = await matchBriefs([old, newer], []);
  expect(sections.map((s) => s.items.length)).toEqual([0, 1]);
  expect(read).toHaveBeenCalledTimes(2);
  expect(renderDigest({ ...settings, sections }).text).toContain(
    "No new matches",
  );
  expect(
    assignMatches([newer, old], [[car(1)], [car(1)]]).map((a) => a.length),
  ).toEqual([0, 1]);
});

it("suppresses ambiguous duplicates and quote anchors across briefs", () => {
  const a = car(1),
    b = car(2);
  delete a.chassis;
  delete b.chassis;
  expect(assignMatches([brief("a"), brief("b")], [[a], [b]])).toEqual([[], []]);
  expect(
    assignMatches([{ ...brief("a"), anchorRef: a.ref }, brief("b")], [[], [a]]),
  ).toEqual([[], []]);
});

it("rechecks restrictions, suppresses history, applies favourite tie breaks and backfills", async () => {
  photos();
  const cars = Array.from({ length: 10 }, (_, i) => car(i));
  const fav = { ...car(99), trim: "S" };
  cars[9].trim = "S";
  const b = brief("a");
  b.search.maxCad = 30000;
  read
    .mockResolvedValueOnce(cars)
    .mockResolvedValueOnce([
      { ...cars[0], available: false },
      { ...cars[1], deliveredCad: 30001 },
      ...cars.slice(2),
      car(50),
    ]);
  const sections = await matchBriefs([b], [car(2)], [fav]);
  expect(sections[0].items.map((i) => i.snapshot.ref)).toEqual([
    "Chaser9",
    "Chaser3",
    "Chaser4",
    "Chaser5",
    "Chaser6",
  ]);
});

it("holds unverifiable notes and failed searches", async () => {
  const b = brief("a");
  b.search.notes = "Must have sunroof";
  await expect(matchBriefs([b], [])).rejects.toThrow("review");
  expect(read).not.toHaveBeenCalled();
  read.mockRejectedValue(new Error("offline"));
  await expect(matchBriefs([brief("b")], [])).rejects.toThrow("offline");
});

it("restarts both premium passes on a single backup and shares the pair across identical briefs", async () => {
  vi.stubEnv("WEEKLY_INVENTORY_MODE", "automatic");
  photos();
  const stock = { ...car(2), source: "japan_stock" as const };
  read.mockResolvedValueOnce([car(1)]).mockRejectedValueOnce(new PrimaryUnavailable())
    .mockResolvedValueOnce([stock]).mockResolvedValueOnce([stock]);
  const result = await matchBriefs([brief("a"),brief("b")],[]);
  expect(read.mock.calls.map(([,refresh,,source])=>[source,refresh])).toEqual([
    ["asnet",false],["asnet",true],["beforward",false],["beforward",true],
  ]);
  expect(result.flatMap(section=>section.items)).toHaveLength(1);
});

it("holds a digest if the automatic backup cannot verify the original candidate", async () => {
  vi.stubEnv("WEEKLY_INVENTORY_MODE", "automatic");
  read.mockRejectedValueOnce(new PrimaryUnavailable()).mockResolvedValueOnce([car(1)]).mockResolvedValueOnce([]);
  await expect(matchBriefs([brief("a")],[])).rejects.toThrow("Backup");
});

it("holds an all-conflict digest and keeps verified alternatives when available", async () => {
  photos();
  const changed = { ...car(1), colour: "Red" };
  read.mockResolvedValueOnce([car(1)]).mockResolvedValueOnce([changed]);
  await expect(matchBriefs([brief("a")], [])).rejects.toThrow("colour requires review");
  read.mockResolvedValueOnce([car(1), car(2)]).mockResolvedValueOnce([changed, car(2)]);
  const [section] = await matchBriefs([brief("a")], []);
  expect(section.items.map(item => item.snapshot.ref)).toEqual([car(2).ref]);
});
